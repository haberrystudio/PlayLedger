import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

export interface AppEnvConfig {
  port: number;
  host: string;
  databaseUrl: string;
  appMail: string;
  appPassword: string;
  razorpayKeyId: string;
  razorpaySecretKey: string;
  workerPollMs: number;
  workerBatchSize: number;
  slowQueryMs: number;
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
    databaseUrl: process.env.DATABASE_URL ?? '',
    appMail: process.env.APP_MAIL?.trim() || 'haberrystudio@gmail.com',
    appPassword: process.env.APP_PASSWORD?.replace(/\s+/g, '').trim() || '',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || '',
    razorpaySecretKey: process.env.RAZORPAY_SECRET_KEY?.trim() || '',
    workerPollMs: Math.max(500, Number(process.env.WORKER_POLL_MS ?? 2500)),
    workerBatchSize: Math.max(1, Math.min(50, Number(process.env.WORKER_BATCH_SIZE ?? 15))),
    slowQueryMs: Math.max(50, Number(process.env.SLOW_QUERY_MS ?? 250)),
  };
}
