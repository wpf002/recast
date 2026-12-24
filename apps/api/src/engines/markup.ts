import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FormatId } from '@recast/formats';
import { run, toolAnswers } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

const READERS: Partial<Record<FormatId, string>> = {
  md: 'markdown',
  html: 'html',
  rst: 'rst',
  tex: 'latex',
  org: 'org',
  docx: 'docx',
  odt: 'odt',
  epub: 'epub',
  fb2: 'fb2',
  txt: 'markdown',
};
const WRITERS: Partial<Record<FormatId, string>> = {
  md: 'gfm',
  html: 'html5',
  rst: 'rst',
  tex: 'latex',
  org: 'org',
  docx: 'docx',
  odt: 'odt',
  epub: 'epub3',
  fb2: 'fb2',
  txt: 'plain',
};
const STANDALONE: ReadonlySet<FormatId> = new Set<FormatId>(['html', 'tex', 'epub', 'fb2']);

export const markupEngine: Engine = {
  id: 'markup',

  async probe(scratchDir): Promise<ProbeResult> {
    const out = await toolAnswers('pandoc', ['--version'], scratchDir);
    if (!out) return { available: false };
    // --sandbox (2.15+) is what keeps readers off the filesystem and network.
    const help = (await toolAnswers('pandoc', ['--help'], scratchDir)) ?? '';
    if (!help.includes('--sandbox'))
      return { available: false, detail: 'pandoc too old (no --sandbox)' };

    // Distro builds of pandoc keep templates and reference documents on disk, where
    // --sandbox cannot reach them, so some writers fail. Find out which, once.
    const sample = join(scratchDir, 'pandoc-probe.md');
    await writeFile(sample, '# Probe\n\nText.\n', { mode: 0o600 });
    const noWrite: FormatId[] = [];
    for (const [id, writer] of Object.entries(WRITERS) as [FormatId, string][]) {
      const args = [
        '--sandbox',
        '--from',
        'markdown',
        '--to',
        writer,
        '--output',
        join(scratchDir, `pandoc-probe.${id}`),
      ];
      if (STANDALONE.has(id)) args.push('--standalone', '--metadata', 'pagetitle=Document');
      try {
        await run('pandoc', [...args, sample], { cwd: scratchDir, timeoutMs: 20_000 });
      } catch {
        noWrite.push(id);
      }
    }
    return { available: true, noWrite, detail: out.split('\n')[0] };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const reader = READERS[ctx.from];
    const writer = WRITERS[ctx.to];
    if (!reader || !writer) throw new Error(`markup engine cannot handle ${ctx.from} -> ${ctx.to}`);
    const output = join(ctx.dir, `output.${ctx.to}`);
    const args = ['--sandbox', '--from', reader, '--to', writer, '--output', output, '--wrap=none'];
    if (STANDALONE.has(ctx.to)) args.push('--standalone', '--metadata', 'pagetitle=Document');
    args.push(ctx.input);
    await run('pandoc', args, { cwd: ctx.dir, timeoutMs: ctx.timeoutMs });
    return { path: output, ext: ctx.to };
  },
};
