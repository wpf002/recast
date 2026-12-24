import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FormatId } from '@recast/formats';
import { UserError } from '../lib/errors';
import { run, toolAnswers } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/** Refuse archives that expand past this, whatever their compressed size. */
const MAX_EXPANDED_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_ENTRIES = 50_000;

const CREATE: Partial<Record<FormatId, string[]>> = {
  zip: ['--format', 'zip'],
  '7z': ['--format', '7zip'],
  tar: ['--format', 'pax'],
  'tar.gz': ['--format', 'pax', '--gzip'],
  'tar.bz2': ['--format', 'pax', '--bzip2'],
  'tar.xz': ['--format', 'pax', '--xz'],
};

let binary = 'bsdtar';

/**
 * Count entries and expanded bytes from the archive's own listing. Lines are
 * read as they stream in, because run() keeps only the first part of a long
 * listing. Owners are printed as numbers: a stored owner name can contain
 * spaces, which would push the size out of its column.
 */
export async function measureArchive(
  ctx: Pick<StepContext, 'input' | 'dir' | 'timeoutMs'>,
): Promise<{ entries: number; total: number }> {
  let entries = 0;
  let total = 0;
  let partial = '';
  const countLine = (line: string) => {
    if (!line.trim()) return;
    entries += 1;
    // "-rw-r--r--  0 501 20  1234 Jan  1 00:00 name"
    const size = Number(line.trim().split(/\s+/)[4]);
    if (Number.isFinite(size)) total += size;
  };
  await run(binary, ['--numeric-owner', '-tvf', ctx.input], {
    cwd: ctx.dir,
    timeoutMs: ctx.timeoutMs,
    onStdout: (chunk) => {
      const lines = (partial + chunk).split('\n');
      partial = lines.pop() ?? '';
      lines.forEach(countLine);
    },
  });
  countLine(partial);
  return { entries, total };
}

export const archiveEngine: Engine = {
  id: 'archive',

  async probe(scratchDir): Promise<ProbeResult> {
    // libarchive's tar is "bsdtar" on Linux and plain "tar" on macOS. GNU tar will not do.
    for (const tool of ['bsdtar', 'tar']) {
      const out = await toolAnswers(tool, ['--version'], scratchDir);
      if (out && /bsdtar|libarchive/i.test(out)) {
        binary = tool;
        return { available: true, detail: out.trim().split('\n')[0] };
      }
    }
    return { available: false };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const create = CREATE[ctx.to];
    if (!create) throw new Error(`archive engine cannot write ${ctx.to}`);
    const opts = { cwd: ctx.dir, timeoutMs: ctx.timeoutMs };

    // Size it up before extracting anything.
    const { entries, total } = await measureArchive(ctx);
    if (entries === 0) throw new UserError('This archive is empty.');
    if (entries > MAX_ENTRIES || total > MAX_EXPANDED_BYTES) {
      throw new UserError('This archive expands to more than Recast will unpack.', 413);
    }

    // bsdtar refuses absolute paths and ".." on extract unless -P is given, and we never give it.
    const tree = join(ctx.dir, 'tree');
    await mkdir(tree);
    await run(
      binary,
      [
        '-xf',
        ctx.input,
        '-C',
        tree,
        '--no-same-owner',
        '--no-same-permissions',
        '--no-acls',
        '--no-xattrs',
      ],
      opts,
    );
    ctx.onProgress(0.5);

    // Entry names come from the uploader. Hand them over in a NUL-separated file,
    // never as arguments, so a name like "-P" or "@other.tar" is just a name.
    const names = await readdir(tree);
    if (names.length === 0) throw new UserError('This archive is empty.');
    const list = join(ctx.dir, 'names.list');
    await writeFile(list, names.join('\0') + '\0', { mode: 0o600 });

    const output = join(ctx.dir, `output.${ctx.to}`);
    await run(binary, ['-cf', output, ...create, '-C', tree, '--null', '-T', list], opts);
    return { path: output, ext: ctx.to };
  },
};
