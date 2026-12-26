import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import * as QRCode from 'qrcode';
import { UnauthorizedException } from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service';

const devIdentityKey = randomBytes(32);

function key(): Buffer {
  const value = process.env.IDENTITY_KEY?.trim() || '';
  if (/^[a-f0-9]{64}$/i.test(value)) {
    return Buffer.from(value, 'hex');
  }
  if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') {
    throw Error('IDENTITY_KEY must be 32 random bytes encoded as hex');
  }
  return devIdentityKey;
}

export function seal(context: string, value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function unseal(context: string, encoded: string): string {
  const data = Buffer.from(encoded, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString();
}

export function setupKey(secret: Buffer): string {
  const bits = Array.from(secret, (b) => b.toString(2).padStart(8, '0')).join(
    '',
  );
  return bits
    .match(/.{5}/g)!
    .map((group) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(group, 2)])
    .join('');
}

export function totp(secret: Buffer, counter: number): string {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(bytes).digest();
  const value = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(value % 1000000).padStart(6, '0');
}

function validCounter(secret: Buffer, code: string): number {
  const step = Math.floor(Date.now() / 30000);
  if (!/^\d{6}$/.test(code)) return -1;
  return (
    [step, step - 1, step + 1].find((n) =>
      timingSafeEqual(Buffer.from(totp(secret, n)), Buffer.from(code)),
    ) ?? -1
  );
}

function digest(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export function generateRecoveryCodes(): {
  codes: string[];
  hashes: string[];
} {
  const codes = Array.from({ length: 8 }, () =>
    randomBytes(12).toString('hex'),
  );
  return { codes, hashes: codes.map(digest) };
}

export async function enrollment(subject: string, accountLabel?: string) {
  const secret = randomBytes(20);
  const manualKey = setupKey(secret);
  const label = encodeURIComponent(
    `PlayLedger:${accountLabel || subject}`,
  );
  const otpauthUri = `otpauth://totp/${label}?secret=${manualKey}&issuer=PlayLedger&algorithm=SHA1&digits=6&period=30`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: { dark: '#09090b', light: '#ffffff' },
  });
  return {
    manualKey,
    qrDataUrl,
    ticket: seal(
      'enroll:' + subject,
      JSON.stringify({
        secret: secret.toString('hex'),
        expires: Date.now() + 300000,
      }),
    ),
  };
}

export function confirmEnrollment(
  subject: string,
  ticket: string,
  code: string,
) {
  let draft;
  try {
    draft = JSON.parse(unseal('enroll:' + subject, ticket));
  } catch {
    throw new UnauthorizedException('Restart setup.');
  }
  const counter = validCounter(Buffer.from(draft.secret, 'hex'), code);
  if (counter < 0 || Date.now() >= draft.expires)
    throw new UnauthorizedException('Invalid or expired setup.');
  const { codes, hashes } = generateRecoveryCodes();
  return {
    codes,
    data: {
      subject,
      secret: seal(subject, draft.secret),
      counter,
      recovery: hashes,
    },
  };
}

export async function verifyFactorDetailed(
  db: PrismaService,
  subject: string,
  input: unknown,
): Promise<{ usedRecovery: boolean }> {
  const row = await db.loginFactor.findUnique({ where: { subject } });
  if (!row && !subject.startsWith('platform:')) return { usedRecovery: false };
  const code = typeof input === 'string' ? input.trim() : '';
  if (row && code) {
    const counter = validCounter(
      Buffer.from(unseal(subject, row.secret), 'hex'),
      code,
    );
    if (counter > row.counter) {
      const result = await db.loginFactor.updateMany({
        where: { subject, secret: row.secret, counter: { lt: counter } },
        data: { counter },
      });
      if (result.count === 1) return { usedRecovery: false };
    } else if (/^[a-f0-9]{24}$/.test(code)) {
      const hash = digest(code);
      if (row.recovery.includes(hash)) {
        const result = await db.loginFactor.updateMany({
          where: {
            subject,
            secret: row.secret,
            recovery: { equals: row.recovery },
          },
          data: { recovery: row.recovery.filter((x) => x !== hash) },
        });
        if (result.count === 1) return { usedRecovery: true };
      }
    }
  }
  throw new UnauthorizedException('Authenticator or recovery code required.');
}

export async function verifyFactor(
  db: PrismaService,
  subject: string,
  input: unknown,
): Promise<void> {
  await verifyFactorDetailed(db, subject, input);
}
