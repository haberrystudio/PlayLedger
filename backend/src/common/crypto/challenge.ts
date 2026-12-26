import { createHash, createHmac, randomBytes } from 'node:crypto';
import { BadRequestException, HttpException } from '@nestjs/common';
import type { Request } from 'express';
import type { PrismaService } from '../../database/prisma.service';

const developmentKey = randomBytes(32);

function key() {
  const secret = process.env.AUTH_HMAC_SECRET?.trim();
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set AUTH_HMAC_SECRET before starting production.');
  }
  return developmentKey;
}

export function challengeHash(purpose: string, email: string, otp: string) {
  return createHmac('sha256', key())
    .update(JSON.stringify([purpose, email, otp]))
    .digest('hex');
}

export function activeChallenge(id: string) {
  return {
    id,
    usedAt: null,
    expiresAt: { gt: new Date() },
    attempts: { lt: 5 },
  };
}

// A conditional write lost a race. Let the transaction roll back before mapping the error.
export function challengeFailure(error: unknown): never {
  if (['P2025', 'P2002'].includes((error as { code?: string })?.code ?? '')) {
    throw new BadRequestException(
      'Verification could not be completed. Request a new code.',
    );
  }
  throw error;
}

// Bound per-process work even if clients rotate addresses. The database
// independently enforces per-account limits across API replicas.
const windows = new Map<string, { end: number; hits: number }>();

export function limitVolume(flow: string, cap: number) {
  const now = Date.now();
  let window = windows.get(flow);
  if (!window || now >= window.end) {
    window = { end: now + 60_000, hits: 0 };
    windows.set(flow, window);
  }
  if (++window.hits > cap) {
    throw new HttpException('Too many attempts. Please try again later.', 429);
  }
}

export async function throttle(
  db: PrismaService,
  flow: string,
  identifier: string,
  cap: number,
  seconds = 60,
): Promise<number> {
  const now = Date.now();
  limitVolume(flow, flow === 'platform' ? 60 : 120);
  const duration = seconds * 1000;
  const bucket = Math.floor(now / duration);
  const id = challengeHash(flow, identifier, String(bucket));
  const row = await db.authThrottle.upsert({
    where: { key: id },
    create: { key: id, hits: 1, expiresAt: new Date((bucket + 1) * duration) },
    update: { hits: { increment: 1 } },
  });
  if (row.hits > cap) {
    throw new HttpException('Too many attempts. Please try again later.', 429);
  }
  if (Math.random() < 0.01) {
    await db.authThrottle.deleteMany({
      where: { expiresAt: { lt: new Date(now - 60000) } },
    });
  }
  return row.hits;
}

export async function progressiveDelay(hits: number, threshold = 3) {
  if (hits <= threshold || process.env.NODE_ENV === 'test') return;
  const delayMs = Math.min(2000, 150 * 2 ** Math.min(4, hits - threshold - 1));
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

export async function cooldown(
  db: PrismaService,
  purpose: string,
  email: string,
) {
  const keyId = challengeHash('cooldown', email, purpose);
  const now = new Date();
  await db.authThrottle.deleteMany({
    where: { key: keyId, expiresAt: { lte: now } },
  });
  const result = await db.authThrottle.createMany({
    data: [{ key: keyId, hits: 1, expiresAt: new Date(now.getTime() + 60000) }],
    skipDuplicates: true,
  });
  if (!result.count) {
    throw new HttpException(
      'Wait 60 seconds before requesting another code.',
      429,
    );
  }
}

export async function consumeGoogleProof(
  db: PrismaService,
  nonce: unknown,
  proof: unknown,
) {
  const invalid = () =>
    new BadRequestException('Restart Google sign-in in this browser.');
  if (
    typeof proof !== 'string' ||
    !/^[a-f0-9]{64}$/.test(proof) ||
    nonce !== createHash('sha256').update(proof).digest('hex')
  ) {
    throw invalid();
  }
  const result = await db.authThrottle.createMany({
    data: [
      {
        key: 'google:' + nonce,
        hits: 1,
        expiresAt: new Date(Date.now() + 7200000),
      },
    ],
    skipDuplicates: true,
  });
  if (!result.count) throw invalid();
}

export function extractClientIp(req?: Request): string {
  if (!req) return 'unknown';
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '').slice(0, 64);
}

export function maskIpPrefix(ip: string): string | null {
  if (!ip || ip === 'unknown') return null;
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return null;
}

export function summarizeDevice(req?: Request): string {
  const ua = String(req?.headers?.['user-agent'] || '').slice(0, 300);
  if (!ua) return 'Unknown client';
  if (/PlayLedger|Electron/i.test(ua)) return 'PlayLedger Counter · Desktop';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X|Macintosh/i.test(ua)
      ? 'macOS'
      : /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad|iOS/i.test(ua)
          ? 'iOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}`;
}

export interface RequestSecurityContext {
  ip: string;
  ipPrefix: string | null;
  deviceLabel: string;
  requestId: string | null;
}

export function securityContextFromRequest(
  req?: Request & { requestId?: string },
): RequestSecurityContext {
  const ip = extractClientIp(req);
  return {
    ip,
    ipPrefix: maskIpPrefix(ip),
    deviceLabel: summarizeDevice(req),
    requestId: req?.requestId ?? null,
  };
}

export async function recordSecurityEvent(
  db: PrismaService,
  params: {
    subject: string;
    action: string;
    outcome?: 'success' | 'failure' | 'warning' | 'info';
    tenantId?: string | null;
    venueId?: string | null;
    ctx?: RequestSecurityContext;
    riskSignals?: string[];
  },
) {
  if (!db?.loginEvent?.create) return null;
  try {
    return await db.loginEvent.create({
      data: {
        subject: params.subject,
        action: params.action.slice(0, 120),
        outcome: params.outcome ?? 'info',
        tenantId: params.tenantId ?? null,
        venueId: params.venueId ?? null,
        deviceLabel: params.ctx?.deviceLabel ?? null,
        ipPrefix: params.ctx?.ipPrefix ?? null,
        requestId: params.ctx?.requestId ?? null,
        riskSignals:
          params.riskSignals && params.riskSignals.length > 0
            ? params.riskSignals
            : undefined,
      },
    });
  } catch {
    return null;
  }
}
