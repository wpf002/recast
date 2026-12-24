import { join } from 'node:path';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { LogController, type FastifyInstance } from 'fastify';
import { createDb, type PrismaClient } from '@recast/db';
import type { ApiError, Capabilities } from '@recast/formats';
import { probeEngines } from './engines/index';
import type { Config } from './lib/config';
import { UserError } from './lib/errors';
import { Storage } from './lib/storage';
import { Worker } from './lib/worker';
import { registerJobRoutes } from './routes/jobs';
import { registerMetaRoutes } from './routes/meta';

export interface AppContext {
  config: Config;
  db: PrismaClient;
  storage: Storage;
  capabilities: Capabilities;
  worker: Worker;
}

export async function buildApp(config: Config): Promise<{ app: FastifyInstance; ctx: AppContext }> {
  const app = Fastify({
    trustProxy: config.trustProxy,
    // The UI polls job status every second; per-request lines would bury the job log.
    logController: new LogController({ disableRequestLogging: true }),
    logger:
      config.env === 'development'
        ? {
            level: 'info',
            transport: {
              target: 'pino-pretty',
              options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
            },
          }
        : { level: config.env === 'test' ? 'silent' : 'info' },
    // Uploads are multipart and limited separately; nothing else needs a big body.
    bodyLimit: 64 * 1024,
  });

  const db = createDb(config.databaseUrl);
  const storage = new Storage(config.dataDir);
  await storage.init();

  const { capabilities, details } = await probeEngines(join(config.dataDir, 'probe'));
  app.log.info({ engines: details }, 'conversion engines');

  const worker = new Worker({ db, storage, config, capabilities, log: app.log });
  const ctx: AppContext = { config, db, storage, capabilities, worker };

  await app.register(helmet, {
    // JSON and file downloads only; nothing here is meant to be framed or embedded.
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  await app.register(cors, {
    origin: config.webOrigins,
    methods: ['GET', 'POST', 'DELETE'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  });
  await app.register(rateLimit, { global: true, max: 600, timeWindow: '1 minute' });
  await app.register(multipart, {
    limits: {
      fileSize: config.maxUploadBytes,
      files: 1,
      fields: 4,
      fieldSize: 16 * 1024,
      parts: 6,
    },
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    let status = 500;
    let message = 'Something went wrong on our side.';
    if (err instanceof UserError) {
      status = err.statusCode;
      message = err.message;
    } else if (err.code === 'FST_REQ_FILE_TOO_LARGE') {
      status = 413;
      message = `Files are limited to ${Math.round(config.maxUploadBytes / 1048576)} MB.`;
    } else if (err.statusCode === 429) {
      status = 429;
      message = 'Too many requests. Wait a minute and try again.';
    } else if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      status = err.statusCode;
      message = 'The request was not valid.';
    }
    if (status >= 500) req.log.error({ err }, 'request failed');
    const body: ApiError = { error: status >= 500 ? 'internal' : 'rejected', message };
    return reply.code(status).send(body);
  });
  app.setNotFoundHandler((_req, reply) =>
    reply.code(404).send({ error: 'rejected', message: 'Not found.' } satisfies ApiError),
  );

  registerMetaRoutes(app, ctx);
  registerJobRoutes(app, ctx);

  app.addHook('onClose', async () => {
    await worker.stop();
    await db.$disconnect();
  });

  return { app, ctx };
}
