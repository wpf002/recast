import { z } from 'zod';
import { getFormat, type FormatId } from './catalog';
import type { Step } from './planner';

export const VIDEO_RESOLUTIONS = ['original', '2160', '1080', '720', '480', '360'] as const;
export const VIDEO_FPS = ['original', '60', '30', '24', '15'] as const;
export const VIDEO_QUALITIES = ['high', 'balanced', 'small'] as const;
export const AUDIO_BITRATES = ['320', '256', '192', '128', '96', '64'] as const;
export const AUDIO_CHANNELS = ['original', 'stereo', 'mono'] as const;
export const RENDER_DPI = ['72', '150', '300'] as const;

const dimension = z.number().int().min(1).max(16000);

export const imageOptionsSchema = z.strictObject({
  quality: z.number().int().min(1).max(100).optional(),
  width: dimension.optional(),
  height: dimension.optional(),
  stripMetadata: z.boolean().optional(),
});

export const videoOptionsSchema = z.strictObject({
  resolution: z.enum(VIDEO_RESOLUTIONS).optional(),
  fps: z.enum(VIDEO_FPS).optional(),
  quality: z.enum(VIDEO_QUALITIES).optional(),
  mute: z.boolean().optional(),
});

export const audioOptionsSchema = z.strictObject({
  bitrate: z.enum(AUDIO_BITRATES).optional(),
  channels: z.enum(AUDIO_CHANNELS).optional(),
});

export const renderOptionsSchema = z.strictObject({
  dpi: z.enum(RENDER_DPI).optional(),
});

export const jobOptionsSchema = z.strictObject({
  image: imageOptionsSchema.optional(),
  video: videoOptionsSchema.optional(),
  audio: audioOptionsSchema.optional(),
  render: renderOptionsSchema.optional(),
});

export type ImageOptions = z.infer<typeof imageOptionsSchema>;
export type VideoOptions = z.infer<typeof videoOptionsSchema>;
export type AudioOptions = z.infer<typeof audioOptionsSchema>;
export type RenderOptions = z.infer<typeof renderOptionsSchema>;
export type JobOptions = z.infer<typeof jobOptionsSchema>;
export type OptionGroup = keyof JobOptions;

/** Which option groups have any effect for a given plan. Drives the options panel. */
export function optionGroupsFor(plan: readonly Step[], target: FormatId): OptionGroup[] {
  const last = plan[plan.length - 1];
  if (!last) return [];
  const category = getFormat(target).category;
  const groups: OptionGroup[] = [];
  const engines = new Set(plan.map((s) => s.engine));

  if (last.engine === 'image' && category === 'image') groups.push('image');
  if (last.engine === 'svg' && target === 'png') groups.push('image');
  if (engines.has('pdf') && category === 'image') groups.push('render');
  if (last.engine === 'video' && (category === 'video' || target === 'gif')) groups.push('video');
  if (category === 'audio') groups.push('audio');
  return groups;
}
