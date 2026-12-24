import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { UserError } from '../lib/errors';
import { run, toolAnswers } from '../lib/exec';
import { writeZip } from '../lib/zip';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/** Pages rendered per job. Keeps one upload from producing gigabytes of images. */
const MAX_PAGES = 200;

async function pageCount(ctx: StepContext): Promise<number> {
  const { stdout } = await run('pdfinfo', [ctx.input], { cwd: ctx.dir, timeoutMs: 60_000 });
  const pages = Number(/^Pages:\s+(\d+)/m.exec(stdout)?.[1]);
  if (!Number.isInteger(pages) || pages < 1)
    throw new UserError('This PDF has no pages to convert.');
  return pages;
}

async function bundle(ctx: StepContext, files: string[], ext: string): Promise<StepResult> {
  if (files.length === 0) throw new Error('No pages were produced');
  if (files.length === 1) return { path: join(ctx.dir, files[0] as string), ext };
  const width = String(files.length).length;
  const entries = files.map((file, i) => ({
    name: `page-${String(i + 1).padStart(Math.max(3, width), '0')}.${ext}`,
    path: join(ctx.dir, file),
  }));
  const zip = join(ctx.dir, 'output.zip');
  await writeZip(zip, entries);
  return { path: zip, ext: 'zip', nameSuffix: `-${ext}` };
}

export const pdfEngine: Engine = {
  id: 'pdf',

  async probe(scratchDir): Promise<ProbeResult> {
    const tools = ['pdftoppm', 'pdftotext', 'pdftocairo', 'pdftohtml', 'pdfinfo'];
    const answers = await Promise.all(tools.map((t) => toolAnswers(t, ['-v'], scratchDir)));
    if (answers.some((a) => a === null)) return { available: false };
    return { available: true, detail: answers[0]?.split('\n')[0] };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const opts = { cwd: ctx.dir, timeoutMs: ctx.timeoutMs };

    if (ctx.to === 'txt') {
      const output = join(ctx.dir, 'output.txt');
      await run('pdftotext', ['-layout', '-enc', 'UTF-8', ctx.input, output], opts);
      return { path: output, ext: 'txt' };
    }

    if (ctx.to === 'html') {
      // -i drops images so the result is one self-contained file.
      await run(
        'pdftohtml',
        ['-s', '-i', '-noframes', '-enc', 'UTF-8', '-q', ctx.input, join(ctx.dir, 'output')],
        opts,
      );
      return { path: join(ctx.dir, 'output.html'), ext: 'html' };
    }

    const pages = Math.min(await pageCount(ctx), MAX_PAGES);

    if (ctx.to === 'svg') {
      const files: string[] = [];
      for (let page = 1; page <= pages; page += 1) {
        const name = `page-${String(page).padStart(4, '0')}.svg`;
        await run(
          'pdftocairo',
          ['-svg', '-f', String(page), '-l', String(page), ctx.input, join(ctx.dir, name)],
          opts,
        );
        files.push(name);
        ctx.onProgress(page / pages);
      }
      return bundle(ctx, files, 'svg');
    }

    const flag = { png: '-png', jpg: '-jpeg', tiff: '-tiff' }[ctx.to as 'png' | 'jpg' | 'tiff'];
    if (!flag) throw new Error(`pdf engine cannot handle ${ctx.from} -> ${ctx.to}`);
    const dpi = ctx.options.render?.dpi ?? '150';
    await run(
      'pdftoppm',
      [flag, '-r', dpi, '-f', '1', '-l', String(pages), ctx.input, join(ctx.dir, 'page')],
      opts,
    );
    // pdftoppm names files page-<n>.<ext> with its own zero padding and extension spelling.
    const files = (await readdir(ctx.dir))
      .filter((f) => /^page-\d+\.(png|jpg|tif)$/.test(f))
      .sort();
    return bundle(ctx, files, ctx.to);
  },
};
