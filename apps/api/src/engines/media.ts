import { join } from 'node:path';
import { getFormat, type FormatId, type VideoOptions } from '@recast/formats';
import { UserError } from '../lib/errors';
import { run, ToolError, toolAnswers } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/**
 * Demuxer pinned per source format. FFmpeg never gets to guess the container,
 * so a text playlist or concat script cannot pose as media and pull in other
 * files or URLs.
 */
const DEMUXERS: Partial<Record<FormatId, string>> = {
  mp4: 'mov',
  mov: 'mov',
  m4v: 'mov',
  '3gp': 'mov',
  m4a: 'mov',
  mkv: 'matroska',
  webm: 'matroska',
  avi: 'avi',
  wmv: 'asf',
  wma: 'asf',
  flv: 'flv',
  mpg: 'mpeg',
  ogv: 'ogg',
  ogg: 'ogg',
  opus: 'ogg',
  mp3: 'mp3',
  wav: 'wav',
  flac: 'flac',
  aac: 'aac',
  aiff: 'aiff',
  gif: 'gif',
};

/** Encoders each target needs. Used to hide targets this FFmpeg build cannot write. */
const NEEDS: Partial<Record<FormatId, string[]>> = {
  mp4: ['libx264', 'aac'],
  mov: ['libx264', 'aac'],
  m4v: ['libx264', 'aac'],
  mkv: ['libx264', 'aac'],
  flv: ['libx264', 'aac'],
  '3gp': ['libx264', 'aac'],
  webm: ['libvpx-vp9', 'libopus'],
  avi: ['mpeg4', 'libmp3lame'],
  wmv: ['wmv2', 'wmav2'],
  mpg: ['mpeg2video', 'mp2'],
  ogv: ['libtheora', 'libvorbis'],
  gif: ['gif'],
  mp3: ['libmp3lame'],
  wav: ['pcm_s16le'],
  flac: ['flac'],
  aac: ['aac'],
  m4a: ['aac'],
  ogg: ['libvorbis'],
  opus: ['libopus'],
  wma: ['wmav2'],
  aiff: ['pcm_s16be'],
};

const SAFE_INPUT = ['-hide_banner', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file'];

type Quality = NonNullable<VideoOptions['quality']>;
const X264_CRF: Record<Quality, string> = { high: '18', balanced: '23', small: '28' };
const VP9_CRF: Record<Quality, string> = { high: '24', balanced: '32', small: '40' };
const QSCALE: Record<Quality, string> = { high: '3', balanced: '5', small: '9' };
const THEORA_Q: Record<Quality, string> = { high: '8', balanced: '6', small: '4' };

async function durationSeconds(ctx: StepContext): Promise<number | null> {
  try {
    const { stdout } = await run(
      'ffprobe',
      // ffprobe takes fewer global flags than ffmpeg (no -nostdin), so spell these out.
      [
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-f',
        demuxer(ctx.from),
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        '-i',
        ctx.input,
      ],
      { cwd: ctx.dir, timeoutMs: 30_000 },
    );
    const seconds = Number.parseFloat(stdout.trim());
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

function demuxer(from: FormatId): string {
  const name = DEMUXERS[from];
  if (!name) throw new Error(`No demuxer pinned for ${from}`);
  return name;
}

function audioArgs(to: FormatId, bitrate: string, channels: string | undefined): string[] {
  const args: string[] = [];
  const rate = `${bitrate}k`;
  switch (to) {
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', rate);
      break;
    case 'wav':
      args.push('-c:a', 'pcm_s16le');
      break;
    case 'aiff':
      args.push('-c:a', 'pcm_s16be');
      break;
    case 'flac':
      args.push('-c:a', 'flac');
      break;
    case 'aac':
      args.push('-c:a', 'aac', '-b:a', rate, '-f', 'adts');
      break;
    case 'm4a':
      args.push('-c:a', 'aac', '-b:a', rate, '-f', 'ipod');
      break;
    case 'ogg':
      args.push('-c:a', 'libvorbis', '-b:a', rate);
      break;
    case 'opus':
      args.push('-c:a', 'libopus', '-b:a', rate);
      break;
    case 'wma':
      args.push('-c:a', 'wmav2', '-b:a', rate, '-f', 'asf');
      break;
    default:
      throw new Error(`No audio settings for ${to}`);
  }
  if (channels === 'stereo') args.push('-ac', '2');
  if (channels === 'mono') args.push('-ac', '1');
  return args;
}

function videoArgs(to: FormatId, opts: VideoOptions): string[] {
  const quality = opts.quality ?? 'balanced';
  const filters: string[] = [];
  const height = opts.resolution && opts.resolution !== 'original' ? opts.resolution : null;

  if (to === 'gif') {
    const fps = opts.fps && opts.fps !== 'original' ? opts.fps : '12';
    filters.push(
      `fps=${fps}`,
      `scale=-2:'min(${height ?? '480'},ih)':flags=lanczos`,
      'split[a][b]',
      '[a]palettegen=stats_mode=diff[p]',
      '[b][p]paletteuse=dither=bayer:bayer_scale=4',
    );
    // palettegen/paletteuse need a filtergraph, not a simple chain.
    const graph = `${filters[0]},${filters[1]},${filters[2]};${filters[3]};${filters[4]}`;
    return ['-filter_complex', graph, '-an', '-loop', '0', '-f', 'gif'];
  }

  // Most encoders need even dimensions; never upscale.
  filters.push(height ? `scale=-2:'min(${height},ih)'` : 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
  const args = ['-vf', filters.join(','), '-pix_fmt', 'yuv420p'];
  if (opts.fps && opts.fps !== 'original') args.push('-r', opts.fps);

  const x264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', X264_CRF[quality]];
  const aac = ['-c:a', 'aac', '-b:a', '160k'];
  switch (to) {
    case 'mp4':
    case 'm4v':
      args.push(...x264, ...aac, '-movflags', '+faststart', '-f', 'mp4');
      break;
    case 'mov':
      args.push(...x264, ...aac, '-f', 'mov');
      break;
    case 'mkv':
      args.push(...x264, ...aac, '-f', 'matroska');
      break;
    case 'flv':
      args.push(...x264, ...aac, '-ar', '44100', '-f', 'flv');
      break;
    case '3gp':
      args.push(...x264, '-profile:v', 'baseline', ...aac, '-ar', '44100', '-f', '3gp');
      break;
    case 'webm':
      args.push(
        '-c:v',
        'libvpx-vp9',
        '-crf',
        VP9_CRF[quality],
        '-b:v',
        '0',
        '-row-mt',
        '1',
        '-deadline',
        'good',
        '-cpu-used',
        '4',
        '-c:a',
        'libopus',
        '-b:a',
        '128k',
        '-f',
        'webm',
      );
      break;
    case 'avi':
      args.push(
        '-c:v',
        'mpeg4',
        '-q:v',
        QSCALE[quality],
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        '-f',
        'avi',
      );
      break;
    case 'wmv':
      args.push(
        '-c:v',
        'wmv2',
        '-q:v',
        QSCALE[quality],
        '-c:a',
        'wmav2',
        '-b:a',
        '192k',
        '-f',
        'asf',
      );
      break;
    case 'mpg':
      args.push(
        '-c:v',
        'mpeg2video',
        '-q:v',
        QSCALE[quality],
        '-c:a',
        'mp2',
        '-b:a',
        '192k',
        '-f',
        'mpeg',
      );
      break;
    case 'ogv':
      args.push(
        '-c:v',
        'libtheora',
        '-q:v',
        THEORA_Q[quality],
        '-c:a',
        'libvorbis',
        '-q:a',
        '5',
        '-f',
        'ogg',
      );
      break;
    default:
      throw new Error(`No video settings for ${to}`);
  }
  if (opts.mute) args.push('-an');
  return args;
}

async function convert(ctx: StepContext): Promise<StepResult> {
  const output = join(ctx.dir, `output.${ctx.to}`);
  const targetIsAudio = getFormat(ctx.to).category === 'audio';
  const codec = targetIsAudio
    ? [
        '-vn',
        ...audioArgs(ctx.to, ctx.options.audio?.bitrate ?? '192', ctx.options.audio?.channels),
      ]
    : videoArgs(ctx.to, ctx.options.video ?? {});

  const total = await durationSeconds(ctx);
  let buffered = '';
  const onStdout = (chunk: string) => {
    if (!total) return;
    buffered = (buffered + chunk).slice(-512);
    const matches = [...buffered.matchAll(/out_time_us=(\d+)/g)];
    const last = matches[matches.length - 1]?.[1];
    if (last) ctx.onProgress(Math.min(0.99, Number(last) / 1e6 / total));
  };

  try {
    await run(
      'ffmpeg',
      [
        ...SAFE_INPUT,
        '-y',
        '-f',
        demuxer(ctx.from),
        '-i',
        ctx.input,
        '-map_metadata',
        '-1',
        '-sn',
        '-dn',
        ...codec,
        '-progress',
        'pipe:1',
        '-nostats',
        output,
      ],
      { cwd: ctx.dir, timeoutMs: ctx.timeoutMs, onStdout },
    );
  } catch (err) {
    if (
      err instanceof ToolError &&
      /does not contain any stream|matches no streams/i.test(err.stderr)
    ) {
      throw new UserError(
        targetIsAudio
          ? 'This file has no audio track to extract.'
          : 'This file has no video track.',
      );
    }
    throw err;
  }
  return { path: output, ext: ctx.to };
}

async function probe(scratchDir: string, kind: 'video' | 'audio'): Promise<ProbeResult> {
  const version = await toolAnswers('ffmpeg', ['-hide_banner', '-version'], scratchDir);
  const ffprobe = await toolAnswers('ffprobe', ['-hide_banner', '-version'], scratchDir);
  if (!version || !ffprobe) return { available: false };
  const encoders = (await toolAnswers('ffmpeg', ['-hide_banner', '-encoders'], scratchDir)) ?? '';
  const has = (name: string) =>
    new RegExp(`^\\s*[VA][A-Z.]{5}\\s+${name.replace(/[-+]/g, '\\$&')}\\s`, 'm').test(encoders);
  const noWrite = (Object.keys(NEEDS) as FormatId[]).filter((id) => {
    const isAudio = getFormat(id).category === 'audio';
    if (kind === 'audio' && !isAudio) return false;
    return !(NEEDS[id] ?? []).every(has);
  });
  return { available: true, noWrite, detail: version.split('\n')[0] };
}

export const videoEngine: Engine = {
  id: 'video',
  probe: (dir) => probe(dir, 'video'),
  run: convert,
};
export const audioEngine: Engine = {
  id: 'audio',
  probe: (dir) => probe(dir, 'audio'),
  run: convert,
};
