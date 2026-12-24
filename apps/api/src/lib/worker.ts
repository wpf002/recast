import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { PrismaClient } from '@recast/db';
import {
  isFormatId,
  jobOptionsSchema,
  planConversion,
  type Capabilities,
  type JobOptions,
} from '@recast/formats';
import { ENGINES } from '../engines/index';
import type { Config } from './config';
import { GENERIC_FAILURE, UserError } from './errors';
import { killRunningTools, ToolError } from './exec';
import { outputNameFor } from './names';
import { fileSize, type Storage } from './storage';

interface Deps {
  db: PrismaClient;
  storage: Storage;
  config: Config;
  capabilities: Capabilities;
  log: FastifyBaseLogger;
}

const POLL_MS = 1000;
const SWEEP_MS = 60_000;
const PROGRESS_WRITE_MS = 700;
const STOP_GRACE_MS = 15_000;

/**
 * In-process job runner. Postgres is the queue: a job is claimed with
 * FOR UPDATE SKIP LOCKED, so two workers never take the same row.
 */
export class Worker {
  private active = 0;
  private stopped = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly deps: Deps) {}

  async start(): Promise<void> {
    // This process owns the queue. Anything still marked PROCESSING was cut off by a restart.
    const { count } = await this.deps.db.job.updateMany({
      where: { status: 'PROCESSING' },
      data: { status: 'QUEUED', progress: 0, startedAt: null },
    });
    if (count > 0) this.deps.log.warn({ count }, 'requeued jobs interrupted by restart');

    this.timers.push(setInterval(() => void this.tick(), POLL_MS));
    this.timers.push(setInterval(() => void this.sweep(), SWEEP_MS));
    void this.sweep();
    void this.tick();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const timer of this.timers) clearInterval(timer);
    const deadline = Date.now() + STOP_GRACE_MS;
    while (this.active > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
    killRunningTools();
  }

  /** Wake the worker right after an upload instead of waiting for the next poll. */
  nudge(): void {
    void this.tick();
  }

  private async tick(): Promise<void> {
    while (!this.stopped && this.active < this.deps.config.workerConcurrency) {
      this.active += 1;
      let id: string | undefined;
      try {
        id = await this.claim();
      } catch (err) {
        this.deps.log.error({ err }, 'queue claim failed');
      }
      if (!id) {
        this.active -= 1;
        return;
      }
      const jobId = id;
      void this.process(jobId)
        .catch((err) => this.deps.log.error({ err, jobId }, 'job crashed outside its handler'))
        .finally(() => {
          this.active -= 1;
          void this.tick();
        });
    }
  }

  private async claim(): Promise<string | undefined> {
    const rows = await this.deps.db.$queryRaw<{ id: string }[]>`
      UPDATE "Job" SET "status" = 'PROCESSING'::"JobStatus"
      WHERE "id" = (
        SELECT "id" FROM "Job"
        WHERE "status" = 'QUEUED'::"JobStatus"
        ORDER BY "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING "id"`;
    return rows[0]?.id;
  }

  private async process(id: string): Promise<void> {
    const { db, storage, config, capabilities, log } = this.deps;
    const job = await db.job.update({ where: { id }, data: { startedAt: new Date() } });
    const started = Date.now();

    try {
      const { sourceFormat: from, targetFormat: to } = job;
      if (!isFormatId(from) || !isFormatId(to)) throw new Error('job has an unknown format');
      const plan = planConversion(from, to, capabilities);
      if (!plan) throw new UserError('This conversion is not available right now.');
      const parsed = jobOptionsSchema.safeParse(job.options);
      const options: JobOptions = parsed.success ? parsed.data : {};

      let lastWrite = 0;
      let lastPercent = 0;
      const report = (fraction: number) => {
        const percent = Math.max(lastPercent, Math.min(99, Math.round(fraction * 100)));
        if (percent === lastPercent || Date.now() - lastWrite < PROGRESS_WRITE_MS) return;
        lastPercent = percent;
        lastWrite = Date.now();
        db.job
          .updateMany({ where: { id, status: 'PROCESSING' }, data: { progress: percent } })
          .catch((err) => log.warn({ err, jobId: id }, 'could not record progress'));
      };

      let current = storage.inputPath(id, from);
      let finalExt: string = to;
      let nameSuffix = '';

      for (const [index, step] of plan.entries()) {
        const dir = join(storage.workDir(id), `step-${index}`);
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const isFinal = index === plan.length - 1;
        report(index / plan.length);

        const result = await ENGINES[step.engine].run({
          input: current,
          dir,
          from: step.from,
          to: step.to,
          options,
          timeoutMs: config.stepTimeoutMs,
          isFinal,
          onProgress: (f) => report((index + Math.max(0, Math.min(1, f))) / plan.length),
        });

        if (isFinal) {
          finalExt = result.ext;
          nameSuffix = result.nameSuffix ?? '';
          current = result.path;
        } else {
          if (result.ext !== step.to)
            throw new Error(`step ${index} produced ${result.ext}, expected ${step.to}`);
          // Engines expect their input to be called input.<format>.
          current = join(dir, `input.${step.to}`);
          await rename(result.path, current);
        }
      }

      const output = storage.outputPath(id, finalExt);
      await rename(current, output);
      const outputBytes = await fileSize(output);
      if (outputBytes === 0) throw new Error('conversion produced an empty file');

      const { count } = await db.job.updateMany({
        where: { id, status: 'PROCESSING' },
        data: {
          status: 'DONE',
          progress: 100,
          outputBytes: BigInt(outputBytes),
          outputExt: finalExt,
          outputName: outputNameFor(job.originalName, finalExt, nameSuffix),
          finishedAt: new Date(),
        },
      });
      if (count === 0) {
        await storage.removeJob(id);
        log.info({ jobId: id }, 'job deleted while converting');
        return;
      }
      log.info(
        { jobId: id, from, to, plan: plan.map((s) => s.engine), ms: Date.now() - started },
        'job done',
      );
    } catch (err) {
      const timedOut = err instanceof ToolError && err.timedOut;
      const message =
        err instanceof UserError
          ? err.message
          : timedOut
            ? 'The conversion took too long and was stopped.'
            : GENERIC_FAILURE;
      // Tool output can contain paths and file contents. It stays in the server log.
      log.warn(
        {
          jobId: id,
          err: err instanceof Error ? err.message : String(err),
          stderr: err instanceof ToolError ? err.stderr : undefined,
        },
        'job failed',
      );
      await db.job
        .updateMany({
          where: { id, status: 'PROCESSING' },
          data: { status: 'FAILED', error: message, finishedAt: new Date() },
        })
        .catch((e) => log.error({ err: e, jobId: id }, 'could not record job failure'));
    } finally {
      // Keep only the result. The upload and scratch files go as soon as the job ends.
      await storage
        .removeWork(id, job.sourceFormat)
        .catch((err) => log.error({ err, jobId: id }, 'could not delete upload'));
    }
  }

  /** Delete files for jobs past their expiry. */
  private async sweep(): Promise<void> {
    const { db, storage, log } = this.deps;
    try {
      const expired = await db.job.findMany({
        where: { expiresAt: { lt: new Date() }, status: { in: ['DONE', 'FAILED', 'QUEUED'] } },
        select: { id: true },
        take: 500,
      });
      for (const { id } of expired) {
        await storage.removeJob(id);
        await db.job.update({ where: { id }, data: { status: 'EXPIRED', outputName: null } });
      }
      if (expired.length > 0) log.info({ count: expired.length }, 'expired jobs removed');
    } catch (err) {
      log.error({ err }, 'sweep failed');
    }
  }
}
