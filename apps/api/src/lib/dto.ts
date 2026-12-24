import type { Job } from '@recast/db';
import { jobOptionsSchema, type FormatId, type JobDto } from '@recast/formats';

export function toDto(job: Job): JobDto {
  const options = jobOptionsSchema.safeParse(job.options);
  return {
    id: job.id,
    status: job.status,
    sourceFormat: job.sourceFormat as FormatId,
    targetFormat: job.targetFormat as FormatId,
    originalName: job.originalName,
    inputBytes: Number(job.inputBytes),
    outputBytes: job.outputBytes === null ? null : Number(job.outputBytes),
    outputName: job.outputName,
    options: options.success ? options.data : {},
    progress: job.progress,
    error: job.error,
    createdAt: job.createdAt.toISOString(),
    expiresAt: job.expiresAt.toISOString(),
  };
}
