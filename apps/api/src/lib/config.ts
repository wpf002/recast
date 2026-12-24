import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';

/** Load the repo-root .env in development. In production the platform sets real env vars. */
function loadEnvFile(): string {
  for (const candidate of [resolve('.env'), resolve('../../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return dirname(candidate);
    }
  }
  return process.cwd();
}

const int = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: int(1, 65535, 4000),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  DATA_DIR: z.string().default('./data'),
  MAX_UPLOAD_MB: int(1, 8192, 250),
  FILE_TTL_MINUTES: int(1, 10080, 60),
  WORKER_CONCURRENCY: int(1, 32, 2),
  STEP_TIMEOUT_SECONDS: int(5, 7200, 600),
  RATE_LIMIT_UPLOADS_PER_MINUTE: int(1, 10000, 30),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
});

export interface Config {
  env: 'development' | 'test' | 'production';
  databaseUrl: string;
  host: string;
  port: number;
  webOrigins: string[];
  dataDir: string;
  maxUploadBytes: number;
  fileTtlMinutes: number;
  workerConcurrency: number;
  stepTimeoutMs: number;
  uploadsPerMinute: number;
  trustProxy: boolean;
}

export function loadConfig(): Config {
  const baseDir = loadEnvFile();
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration. ${problems}`);
  }
  const env = parsed.data;
  const origins = env.WEB_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  for (const origin of origins) {
    if (!/^https?:\/\/[^/*]+$/.test(origin))
      throw new Error(`WEB_ORIGIN entry is not an exact origin: ${origin}`);
  }
  return {
    env: env.NODE_ENV,
    databaseUrl: env.DATABASE_URL,
    host: env.API_HOST,
    port: env.PORT ?? env.API_PORT,
    webOrigins: origins,
    dataDir: isAbsolute(env.DATA_DIR) ? env.DATA_DIR : resolve(baseDir, env.DATA_DIR),
    maxUploadBytes: env.MAX_UPLOAD_MB * 1024 * 1024,
    fileTtlMinutes: env.FILE_TTL_MINUTES,
    workerConcurrency: env.WORKER_CONCURRENCY,
    stepTimeoutMs: env.STEP_TIMEOUT_SECONDS * 1000,
    uploadsPerMinute: env.RATE_LIMIT_UPLOADS_PER_MINUTE,
    trustProxy: env.TRUST_PROXY === 'true',
  };
}
