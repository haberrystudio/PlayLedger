import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

export interface AppEnvConfig {
  port: number;
  host: string;
  corsOrigins: string[];
  databaseUrl: string;
  appMail: string;
  appPassword: string;
  razorpayKeyId: string;
  razorpaySecretKey: string;
  googleClientId: string;
  googleClientSecret: string;
  googleDesktopClientId: string;
  googleDesktopClientSecret: string;
  workerPollMs: number;
  workerBatchSize: number;
  slowQueryMs: number;
}

const DEFAULT_FRONTEND_ORIGIN = 'https://playledger.haberrystudio.com';
const DEV_CORS_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

function normalizeOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/** Resolve deduplicated HTTP(S) CORS origins from defaults and environment variables. */
export function resolveCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = new Set<string>([DEFAULT_FRONTEND_ORIGIN]);

  if (env.NODE_ENV !== 'production') {
    for (const devOrigin of DEV_CORS_ORIGINS) {
      origins.add(devOrigin);
    }
  }

  for (const rawList of [env.CORS_ORIGINS, env.CORS_ORIGIN, env.FRONTEND_URL]) {
    if (!rawList) continue;
    for (const entry of rawList.split(',')) {
      const normalized = normalizeOrigin(entry);
      if (normalized) origins.add(normalized);
    }
  }

  return [...origins];
}

export function loadAppEnv(): AppEnvConfig {
  for (const file of [
    '.env.local',
    '.env',
    'backend/.env.local',
    'backend/.env',
    '../.env.local',
    '../.env',
  ]) {
    if (existsSync(file)) loadEnvFile(file);
  }

  return {
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '127.0.0.1',
    corsOrigins: resolveCorsOrigins(),
    databaseUrl: process.env.DATABASE_URL ?? '',
    appMail: process.env.APP_MAIL?.trim() || 'haberrystudio@gmail.com',
    appPassword: process.env.APP_PASSWORD?.replace(/\s+/g, '').trim() || '',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || '',
    razorpaySecretKey: process.env.RAZORPAY_SECRET_KEY?.trim() || '',
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',
    googleDesktopClientId: process.env.GOOGLE_DESKTOP_CLIENT_ID?.trim() || '',
    googleDesktopClientSecret: process.env.GOOGLE_DESKTOP_CLIENT_SECRET?.trim() || '',
    workerPollMs: Math.max(500, Number(process.env.WORKER_POLL_MS ?? 2500)),
    workerBatchSize: Math.max(1, Math.min(50, Number(process.env.WORKER_BATCH_SIZE ?? 15))),
    slowQueryMs: Math.max(50, Number(process.env.SLOW_QUERY_MS ?? 250)),
  };
}
