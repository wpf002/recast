import type { FormatId } from './catalog';
import type { JobOptions } from './options';
import type { Capabilities } from './planner';

export type JobStatus = 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED' | 'EXPIRED';

/** A job as the API returns it. */
export interface JobDto {
  id: string;
  status: JobStatus;
  sourceFormat: FormatId;
  targetFormat: FormatId;
  originalName: string;
  inputBytes: number;
  outputBytes: number | null;
  outputName: string | null;
  options: JobOptions;
  progress: number;
  error: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface CapabilitiesDto extends Capabilities {
  maxUploadBytes: number;
  fileTtlMinutes: number;
}

export interface ApiError {
  error: string;
  message: string;
}
