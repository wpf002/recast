import { spawn } from 'node:child_process';

export interface RunOptions {
  /** Working directory. Always a per-job scratch directory. */
  cwd: string;
  timeoutMs: number;
  env?: Record<string, string>;
  /** Called with raw stdout chunks, for tools that report progress there. */
  onStdout?: (chunk: string) => void;
  /** Exit codes other than 0 that still count as success. */
  okCodes?: number[];
}

export class ToolError extends Error {
  constructor(
    readonly tool: string,
    readonly code: number | null,
    readonly stderr: string,
    readonly timedOut: boolean,
  ) {
    super(timedOut ? `${tool} timed out` : `${tool} exited with code ${code}`);
    this.name = 'ToolError';
  }
}

/** Kill functions for tools running now. They have their own process groups, so they outlive us. */
const running = new Set<() => void>();

export function killRunningTools(): void {
  for (const kill of running) kill();
}

const MAX_STDOUT = 4 * 1024 * 1024;
const MAX_STDERR = 16 * 1024;

/**
 * Run an external tool. No shell is ever involved: the tool gets an argument
 * array, a scrubbed environment, its own process group, and a hard timeout.
 */
export function run(
  tool: string,
  args: readonly string[],
  opts: RunOptions,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      cwd: opts.cwd,
      shell: false,
      detached: true, // own process group, so a timeout kills helpers too (soffice.bin, gs)
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
        HOME: opts.cwd,
        TMPDIR: opts.cwd,
        LANG: 'C.UTF-8',
        LC_ALL: 'C.UTF-8',
        ...opts.env,
      },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const killGroup = () => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    };
    running.add(killGroup);
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, opts.timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      opts.onStdout?.(chunk);
      if (stdout.length < MAX_STDOUT) stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-MAX_STDERR);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      running.delete(killGroup);
      reject(new ToolError(tool, null, String(err), false));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      running.delete(killGroup);
      // Anything the tool left running in its group dies with it.
      killGroup();
      if (!timedOut && (code === 0 || opts.okCodes?.includes(code ?? -1)))
        resolve({ stdout, stderr });
      else reject(new ToolError(tool, code, stderr, timedOut));
    });
  });
}

/** True if a tool exists and answers a version-style call. Used by engine probes. */
export async function toolAnswers(
  tool: string,
  args: readonly string[],
  cwd: string,
): Promise<string | null> {
  try {
    const { stdout, stderr } = await run(tool, args, { cwd, timeoutMs: 20_000 });
    // Poppler and a few others print their version to stderr.
    return stdout.trim() || stderr.trim() || 'ok';
  } catch (err) {
    // Some tools print their version to stderr and exit non-zero.
    if (err instanceof ToolError && err.code !== null && err.stderr) return err.stderr;
    return null;
  }
}

/** First tool in the list that answers, or null. */
export async function firstTool(
  candidates: readonly string[],
  args: readonly string[],
  cwd: string,
): Promise<{ tool: string; output: string } | null> {
  for (const tool of candidates) {
    const output = await toolAnswers(tool, args, cwd);
    if (output !== null) return { tool, output };
  }
  return null;
}
