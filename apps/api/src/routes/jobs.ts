import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import {
  formatFromFilename,
  getFormat,
  isFormatId,
  jobOptionsSchema,
  planConversion,
  type FormatId,
  type JobOptions,
} from '@recast/formats';
import type { AppContext } from '../app';
import { toDto } from '../lib/dto';
import { UserError } from '../lib/errors';
import { cleanDisplayName, contentDisposition, isUuid } from '../lib/names';
import { assertContentMatches } from '../lib/sniff';

const MAX_BATCH = 50;

function jobId(params: unknown): string {
  const id = (params as { id?: unknown }).id;
  if (!isUuid(id)) throw new UserError('Job not found.', 404);
  return id;
}

export function registerJobRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, storage, config } = ctx;

  /**
   * Upload one file and queue its conversion. Multipart fields "to" and
   * "options" must come before the file, so the request can be refused before
   * any bytes are written.
   */
  app.post(
    '/v1/jobs',
    { config: { rateLimit: { max: config.uploadsPerMinute, timeWindow: '1 minute' } } },
    async (req, reply) => {
      if (!req.isMultipart()) throw new UserError('Send the file as multipart/form-data.', 415);

      let to: FormatId | undefined;
      let options: JobOptions = {};
      let created:
        { id: string; from: FormatId; to: FormatId; name: string; options: JobOptions } | undefined;

      for await (const part of req.parts()) {
        if (part.type === 'field') {
          if (part.fieldname === 'to' && isFormatId(part.value)) to = part.value;
          if (part.fieldname === 'options' && typeof part.value === 'string') {
            let raw: unknown;
            try {
              raw = JSON.parse(part.value);
            } catch {
              throw new UserError('Options are not valid JSON.', 400);
            }
            const parsed = jobOptionsSchema.safeParse(raw);
            if (!parsed.success)
              throw new UserError('One of the conversion options is not valid.', 400);
            options = parsed.data;
          }
          continue;
        }

        if (created || part.fieldname !== 'file') {
          part.file.resume();
          continue;
        }

        const name = cleanDisplayName(part.filename ?? '');
        const source = formatFromFilename(name);
        const refuse = (message: string, status: number): never => {
          part.file.resume();
          throw new UserError(message, status);
        };
        if (!to) return refuse('Pick a target format.', 400);
        if (!source) return refuse('Recast doesn’t recognize this file type.', 415);
        const from = source.id as FormatId;
        if (!planConversion(from, to, ctx.capabilities)) {
          return refuse(`${source.label} to ${getFormat(to).label} isn’t available.`, 422);
        }

        const id = randomUUID();
        await storage.createJobDir(id);
        try {
          await pipeline(
            part.file,
            createWriteStream(storage.inputPath(id, from), { flags: 'wx', mode: 0o600 }),
          );
          if (part.file.truncated) {
            throw new UserError(
              `Files are limited to ${Math.round(config.maxUploadBytes / 1048576)} MB.`,
              413,
            );
          }
          created = { id, from, to, name, options };
        } catch (err) {
          await storage.removeJob(id);
          throw err;
        }
      }

      if (!created) throw new UserError('No file was sent.', 400);
      const { id, from } = created;

      try {
        const { size } = await stat(storage.inputPath(id, from));
        if (size === 0) throw new UserError('This file is empty.', 400);
        await assertContentMatches(storage.inputPath(id, from), from);

        const plan = planConversion(from, created.to, ctx.capabilities) ?? [];
        const job = await db.job.create({
          data: {
            id,
            sourceFormat: from,
            targetFormat: created.to,
            originalName: created.name,
            inputBytes: BigInt(size),
            options: created.options,
            plan: plan.map((s) => s.engine),
            expiresAt: new Date(Date.now() + config.fileTtlMinutes * 60_000),
          },
        });
        ctx.worker.nudge();
        return reply.code(201).send(toDto(job));
      } catch (err) {
        await storage.removeJob(id);
        throw err;
      }
    },
  );

  /** Status for several jobs at once, so the UI polls with one request. */
  app.get('/v1/jobs', async (req) => {
    const raw = (req.query as { ids?: unknown }).ids;
    const ids = typeof raw === 'string' ? raw.split(',').filter(isUuid).slice(0, MAX_BATCH) : [];
    if (ids.length === 0) return { jobs: [] };
    const jobs = await db.job.findMany({ where: { id: { in: ids } } });
    return { jobs: jobs.map(toDto) };
  });

  app.get('/v1/jobs/:id', async (req) => {
    const job = await db.job.findUnique({ where: { id: jobId(req.params) } });
    if (!job) throw new UserError('Job not found.', 404);
    return toDto(job);
  });

  app.get('/v1/jobs/:id/download', async (req, reply) => {
    const job = await db.job.findUnique({ where: { id: jobId(req.params) } });
    if (!job) throw new UserError('Job not found.', 404);
    if (job.status === 'EXPIRED') throw new UserError('This file has been deleted.', 410);
    if (job.status !== 'DONE' || !job.outputExt || !job.outputName) {
      throw new UserError('This file isn’t ready yet.', 409);
    }

    const path = storage.outputPath(job.id, job.outputExt);
    const info = await stat(path).catch(() => null);
    if (!info) throw new UserError('This file has been deleted.', 410);

    const mime = isFormatId(job.outputExt)
      ? getFormat(job.outputExt).mime
      : 'application/octet-stream';
    return (
      reply
        .header('Content-Type', mime)
        .header('Content-Length', info.size)
        // Always a download, never rendered in the API's origin.
        .header('Content-Disposition', contentDisposition(job.outputName))
        .header('Cache-Control', 'private, no-store')
        .send(createReadStream(path))
    );
  });

  /**
   * Delete a job's files now instead of waiting for expiry. A job that is still
   * converting is marked expired here, and the worker deletes its files when
   * the running tool ends.
   */
  app.delete('/v1/jobs/:id', async (req, reply) => {
    const id = jobId(req.params);
    const expired = { status: 'EXPIRED', outputName: null } as const;
    const interrupted = await db.job.updateMany({
      where: { id, status: 'PROCESSING' },
      data: expired,
    });
    if (interrupted.count === 0) {
      const { count } = await db.job.updateMany({ where: { id }, data: expired });
      if (count === 0) throw new UserError('Job not found.', 404);
      await storage.removeJob(id);
    }
    return reply.code(204).send();
  });
}
