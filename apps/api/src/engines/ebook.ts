import { join } from 'node:path';
import { firstTool, run } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

const CANDIDATES = ['ebook-convert', '/Applications/calibre.app/Contents/MacOS/ebook-convert'];
let binary = 'ebook-convert';

export const ebookEngine: Engine = {
  id: 'ebook',

  async probe(scratchDir): Promise<ProbeResult> {
    const found = await firstTool(CANDIDATES, ['--version'], scratchDir);
    if (!found || !/calibre/i.test(found.output)) return { available: false };
    binary = found.tool;
    return { available: true, detail: found.output.trim().split('\n')[0] };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const output = join(ctx.dir, `output.${ctx.to}`);
    await run(binary, [ctx.input, output], {
      cwd: ctx.dir,
      timeoutMs: ctx.timeoutMs,
      // Calibre wants a writable config dir; keep it inside the scratch directory.
      env: {
        CALIBRE_CONFIG_DIRECTORY: join(ctx.dir, 'calibre-config'),
        QT_QPA_PLATFORM: 'offscreen',
      },
    });
    return { path: output, ext: ctx.to };
  },
};
