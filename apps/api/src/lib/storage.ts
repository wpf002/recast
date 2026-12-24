import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { isUuid } from './names';

/**
 * On-disk layout. Every path is built from a validated UUID and a catalog
 * extension, never from anything the client typed.
 *
 *   <dataDir>/jobs/<id>/input.<ext>
 *   <dataDir>/jobs/<id>/work/step-<n>/...
 *   <dataDir>/jobs/<id>/output.<ext>
 */
export class Storage {
  constructor(private readonly dataDir: string) {}

  async init(): Promise<void> {
    await mkdir(join(this.dataDir, 'jobs'), { recursive: true, mode: 0o700 });
  }

  jobDir(id: string): string {
    if (!isUuid(id)) throw new Error('Invalid job id');
    return join(this.dataDir, 'jobs', id);
  }

  inputPath(id: string, ext: string): string {
    return join(this.jobDir(id), `input.${safeExt(ext)}`);
  }

  outputPath(id: string, ext: string): string {
    return join(this.jobDir(id), `output.${safeExt(ext)}`);
  }

  workDir(id: string): string {
    return join(this.jobDir(id), 'work');
  }

  async createJobDir(id: string): Promise<void> {
    await mkdir(this.jobDir(id), { recursive: false, mode: 0o700 });
  }

  async removeJob(id: string): Promise<void> {
    await rm(this.jobDir(id), { recursive: true, force: true });
  }

  async removeWork(id: string, inputExt: string): Promise<void> {
    await rm(this.workDir(id), { recursive: true, force: true });
    await rm(this.inputPath(id, inputExt), { force: true });
  }
}

function safeExt(ext: string): string {
  if (!/^[a-z0-9]+(\.[a-z0-9]+)?$/.test(ext)) throw new Error('Invalid extension');
  return ext;
}

export async function fileSize(path: string): Promise<number> {
  return (await stat(path)).size;
}
