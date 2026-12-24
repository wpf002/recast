import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { UserError } from '../lib/errors';
import { run, toolAnswers } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/** "OTTO" marks PostScript (CFF) outlines; anything else here is TrueType. */
async function outlineKind(path: string): Promise<'otf' | 'ttf'> {
  const handle = await open(path, 'r');
  try {
    const head = Buffer.alloc(4);
    await handle.read(head, 0, 4, 0);
    return head.toString('latin1') === 'OTTO' ? 'otf' : 'ttf';
  } finally {
    await handle.close();
  }
}

export const fontEngine: Engine = {
  id: 'font',

  async probe(scratchDir): Promise<ProbeResult> {
    const help = await toolAnswers('fonttools', ['ttLib', '--help'], scratchDir);
    if (!help?.includes('--flavor')) return { available: false };
    return { available: true, detail: 'fonttools' };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const output = join(ctx.dir, `output.${ctx.to}`);
    const args = ['ttLib', '-o', output];
    // An empty flavor writes a plain sfnt (TTF or OTF).
    args.push('--flavor', ctx.to === 'woff' || ctx.to === 'woff2' ? ctx.to : '');
    args.push(ctx.input);
    await run('fonttools', args, { cwd: ctx.dir, timeoutMs: ctx.timeoutMs });

    // Unwrapping a web font gives back whatever outlines it had. Converting
    // between TrueType and PostScript outlines is a redraw, which we don't do.
    if (ctx.to === 'ttf' || ctx.to === 'otf') {
      const kind = await outlineKind(output);
      if (kind !== ctx.to) {
        throw new UserError(
          `This font has ${kind === 'otf' ? 'PostScript' : 'TrueType'} outlines. Convert it to ${kind.toUpperCase()} instead.`,
        );
      }
    }
    return { path: output, ext: ctx.to };
  },
};
