import type { EngineId, FormatId, JobOptions } from '@recast/formats';

export interface StepContext {
  /** Absolute path of the file to convert. Named input.<from>. */
  input: string;
  /** Empty scratch directory owned by this step. Write the result here. */
  dir: string;
  from: FormatId;
  to: FormatId;
  options: JobOptions;
  timeoutMs: number;
  /** True when this step produces the file the user downloads. */
  isFinal: boolean;
  /** Report progress within this step, 0 to 1. */
  onProgress: (fraction: number) => void;
}

export interface StepResult {
  path: string;
  /** Extension of the produced file. Usually ctx.to; "zip" when pages were bundled. */
  ext: string;
  /** Appended to the download name, e.g. "-pages". */
  nameSuffix?: string;
}

export interface ProbeResult {
  available: boolean;
  noRead?: FormatId[];
  noWrite?: FormatId[];
  /** Tool and version, for the startup log. */
  detail?: string;
}

export interface Engine {
  id: EngineId;
  /** Find the tool and work out what this build of it can do. Runs once at startup. */
  probe(scratchDir: string): Promise<ProbeResult>;
  run(ctx: StepContext): Promise<StepResult>;
}
