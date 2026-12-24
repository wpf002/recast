import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { FormatId } from '@recast/formats';
import { firstTool, run } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/** Our format id -> ImageMagick coder name. Inputs are always passed as "CODER:path". */
const CODERS: Partial<Record<FormatId, string>> = {
  png: 'PNG',
  jpg: 'JPEG',
  webp: 'WEBP',
  gif: 'GIF',
  heic: 'HEIC',
  avif: 'AVIF',
  tiff: 'TIFF',
  bmp: 'BMP',
  ico: 'ICO',
  psd: 'PSD',
  tga: 'TGA',
  pdf: 'PDF',
};

const READ: FormatId[] = [
  'png',
  'jpg',
  'webp',
  'gif',
  'heic',
  'avif',
  'tiff',
  'bmp',
  'ico',
  'psd',
  'tga',
];
const WRITE: FormatId[] = [
  'png',
  'jpg',
  'webp',
  'gif',
  'heic',
  'avif',
  'tiff',
  'bmp',
  'ico',
  'tga',
  'pdf',
];

const MULTI_FRAME_IN: ReadonlySet<FormatId> = new Set<FormatId>([
  'gif',
  'webp',
  'tiff',
  'ico',
  'psd',
  'heic',
  'avif',
]);
const ANIMATED_OUT: ReadonlySet<FormatId> = new Set<FormatId>(['gif', 'webp']);
const MULTI_PAGE_OUT: ReadonlySet<FormatId> = new Set<FormatId>(['tiff', 'pdf']);
const LOSSY_QUALITY: ReadonlySet<FormatId> = new Set<FormatId>(['jpg', 'webp', 'avif', 'heic']);

/**
 * Tight ImageMagick policy, applied through MAGICK_CONFIGURE_PATH in addition
 * to whatever the system policy says. Blocks the coders that read other files,
 * run delegates, or fetch URLs, and caps resources.
 */
const POLICY = `<?xml version="1.0" encoding="UTF-8"?>
<policymap>
  <policy domain="resource" name="memory" value="1GiB"/>
  <policy domain="resource" name="map" value="2GiB"/>
  <policy domain="resource" name="area" value="256MP"/>
  <policy domain="resource" name="disk" value="4GiB"/>
  <policy domain="resource" name="width" value="32KP"/>
  <policy domain="resource" name="height" value="32KP"/>
  <policy domain="resource" name="time" value="600"/>
  <policy domain="delegate" rights="none" pattern="*"/>
  <policy domain="filter" rights="none" pattern="*"/>
  <policy domain="path" rights="none" pattern="@*"/>
  <policy domain="coder" rights="none" pattern="{MSL,MVG,MSVG,SVG,RSVG,URL,HTTP,HTTPS,FTP,EPHEMERAL,TEXT,LABEL,CAPTION,PANGO,SCRIPT,PS,PS2,PS3,EPS,EPSF,EPSI,XPS,PCL,HTML,X,SCAN,SCREENSHOT,VID,WMF,EMF,DOT,GV,FILE,CLIPBOARD}"/>
</policymap>
`;

let binary = 'convert';
let policyDir = '';

function parseFormatModes(listing: string): Map<string, string> {
  const modes = new Map<string, string>();
  for (const line of listing.split('\n')) {
    const match = /^\s*([A-Z0-9-]+)\*?\s+(?:[A-Z0-9-]+\s+)?([r-][w-][+-])\s/.exec(line);
    if (match?.[1] && match[2]) modes.set(match[1], match[2]);
  }
  return modes;
}

const env = (tmp: string = policyDir) => ({
  MAGICK_CONFIGURE_PATH: policyDir,
  MAGICK_TEMPORARY_PATH: tmp,
});

export const imageEngine: Engine = {
  id: 'image',

  async probe(scratchDir): Promise<ProbeResult> {
    // ImageMagick 7 ships "magick"; 6 ships "convert".
    const found = await firstTool(['magick', 'convert'], ['-version'], scratchDir);
    if (!found || !/ImageMagick/.test(found.output)) return { available: false };
    binary = found.tool;

    policyDir = join(scratchDir, 'imagemagick');
    await mkdir(policyDir, { recursive: true });
    await writeFile(join(policyDir, 'policy.xml'), POLICY, { mode: 0o600 });

    const { stdout } = await run(binary, ['-list', 'format'], {
      cwd: scratchDir,
      timeoutMs: 20_000,
      env: env(),
    });
    const modes = parseFormatModes(stdout);
    const noRead = READ.filter((id) => modes.get(CODERS[id] ?? '')?.[0] !== 'r');
    const noWrite = WRITE.filter((id) => modes.get(CODERS[id] ?? '')?.[1] !== 'w');

    // The format list can say PDF is writable while a system policy forbids it. Try it.
    if (!noWrite.includes('pdf')) {
      try {
        await run(binary, ['xc:white', `PDF:${join(policyDir, 'probe.pdf')}`], {
          cwd: scratchDir,
          timeoutMs: 20_000,
          env: env(),
        });
      } catch {
        noWrite.push('pdf');
      }
    }
    return { available: true, noRead, noWrite, detail: found.output.split('\n')[0] };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const inCoder = CODERS[ctx.from];
    const outCoder = CODERS[ctx.to];
    if (!inCoder || !outCoder)
      throw new Error(`image engine cannot handle ${ctx.from} -> ${ctx.to}`);
    const opts = ctx.options.image ?? {};
    const output = join(ctx.dir, `output.${ctx.to}`);

    const keepFrames =
      MULTI_FRAME_IN.has(ctx.from) &&
      (ANIMATED_OUT.has(ctx.to) || MULTI_PAGE_OUT.has(ctx.to)) &&
      ctx.to !== 'ico';
    const source = `${inCoder}:${ctx.input}${MULTI_FRAME_IN.has(ctx.from) && !keepFrames ? '[0]' : ''}`;

    const args: string[] = [source];
    if (keepFrames && ANIMATED_OUT.has(ctx.from) && ANIMATED_OUT.has(ctx.to))
      args.push('-coalesce');
    args.push('-auto-orient');
    if (opts.stripMetadata) args.push('-strip');

    if (ctx.to === 'ico') {
      args.push(
        '-background',
        'none',
        '-resize',
        '256x256',
        '-gravity',
        'center',
        '-extent',
        '256x256',
        '-define',
        'icon:auto-resize=256,128,64,48,32,16',
      );
    } else if (opts.width || opts.height) {
      args.push('-resize', `${opts.width ?? ''}x${opts.height ?? ''}`);
    }

    if (ctx.to === 'jpg' || ctx.to === 'bmp' || ctx.to === 'pdf') {
      args.push('-background', 'white', '-alpha', 'remove', '-alpha', 'off');
    }
    if (ctx.to === 'jpg') args.push('-colorspace', 'sRGB');
    if (LOSSY_QUALITY.has(ctx.to)) args.push('-quality', String(opts.quality ?? 88));
    if (ctx.to === 'png') args.push('-define', 'png:compression-level=9');
    if (ctx.to === 'tiff') args.push('-compress', 'zip');

    args.push(`${outCoder}:${output}`);
    await run(binary, args, { cwd: ctx.dir, timeoutMs: ctx.timeoutMs, env: env(ctx.dir) });
    return { path: output, ext: ctx.to };
  },
};
