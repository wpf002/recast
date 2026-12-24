import { join } from 'node:path';
import { toolAnswers, run } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/** SVG rendering through librsvg, which does not run scripts or fetch remote resources. */
export const svgEngine: Engine = {
  id: 'svg',

  async probe(scratchDir): Promise<ProbeResult> {
    const out = await toolAnswers('rsvg-convert', ['--version'], scratchDir);
    return out ? { available: true, detail: out.trim() } : { available: false };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const output = join(ctx.dir, `output.${ctx.to}`);
    const args = ['--format', ctx.to, '--output', output];
    const { width, height } = ctx.options.image ?? {};
    if (ctx.to === 'png' && ctx.isFinal && (width || height)) {
      if (width) args.push('--width', String(width));
      if (height) args.push('--height', String(height));
      args.push('--keep-aspect-ratio');
    }
    args.push(ctx.input);
    await run('rsvg-convert', args, { cwd: ctx.dir, timeoutMs: ctx.timeoutMs });
    return { path: output, ext: ctx.to };
  },
};
