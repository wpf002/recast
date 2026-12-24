'use client';

import {
  AUDIO_BITRATES,
  AUDIO_CHANNELS,
  RENDER_DPI,
  VIDEO_FPS,
  VIDEO_QUALITIES,
  VIDEO_RESOLUTIONS,
  type JobOptions,
  type OptionGroup,
} from '@recast/formats';
import styles from './Converter.module.css';

interface Props {
  groups: readonly OptionGroup[];
  value: JobOptions;
  onChange: (next: JobOptions) => void;
  idPrefix: string;
}

const RESOLUTION_LABELS: Record<string, string> = {
  original: 'Original',
  '2160': '4K (2160p)',
  '1080': '1080p',
  '720': '720p',
  '480': '480p',
  '360': '360p',
};
const QUALITY_LABELS: Record<string, string> = {
  high: 'High',
  balanced: 'Balanced',
  small: 'Smallest File',
};
const CHANNEL_LABELS: Record<string, string> = {
  original: 'Original',
  stereo: 'Stereo',
  mono: 'Mono',
};

function clampInt(raw: string, min: number, max: number): number | undefined {
  if (raw.trim() === '') return undefined;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

export function OptionsPanel({ groups, value, onChange, idPrefix }: Props) {
  const id = (name: string) => `${idPrefix}-${name}`;
  const set = <G extends OptionGroup>(group: G, patch: NonNullable<JobOptions[G]>) =>
    onChange({ ...value, [group]: { ...value[group], ...patch } });

  return (
    <div className={styles.options}>
      {groups.includes('image') && (
        <>
          <div className={styles.field}>
            <label htmlFor={id('quality')}>Quality</label>
            <input
              id={id('quality')}
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              placeholder="88"
              value={value.image?.quality ?? ''}
              onChange={(e) => set('image', { quality: clampInt(e.target.value, 1, 100) })}
            />
            <span className={styles.hint}>1 to 100. Lossy formats only.</span>
          </div>
          <div className={styles.field}>
            <label htmlFor={id('width')}>Width</label>
            <input
              id={id('width')}
              type="number"
              inputMode="numeric"
              min={1}
              max={16000}
              placeholder="Auto"
              value={value.image?.width ?? ''}
              onChange={(e) => set('image', { width: clampInt(e.target.value, 1, 16000) })}
            />
            <span className={styles.hint}>Pixels. Keeps proportions.</span>
          </div>
          <div className={styles.field}>
            <label htmlFor={id('height')}>Height</label>
            <input
              id={id('height')}
              type="number"
              inputMode="numeric"
              min={1}
              max={16000}
              placeholder="Auto"
              value={value.image?.height ?? ''}
              onChange={(e) => set('image', { height: clampInt(e.target.value, 1, 16000) })}
            />
            <span className={styles.hint}>Pixels. Keeps proportions.</span>
          </div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={value.image?.stripMetadata ?? false}
              onChange={(e) => set('image', { stripMetadata: e.target.checked })}
            />
            Strip Metadata
            <span className={styles.hint}>Removes location, camera, and date info.</span>
          </label>
        </>
      )}

      {groups.includes('render') && (
        <div className={styles.field}>
          <label htmlFor={id('dpi')}>Resolution</label>
          <select
            id={id('dpi')}
            value={value.render?.dpi ?? '150'}
            onChange={(e) => set('render', { dpi: e.target.value as (typeof RENDER_DPI)[number] })}
          >
            {RENDER_DPI.map((d) => (
              <option key={d} value={d}>
                {d} DPI
              </option>
            ))}
          </select>
          <span className={styles.hint}>Higher is sharper and larger.</span>
        </div>
      )}

      {groups.includes('video') && (
        <>
          <div className={styles.field}>
            <label htmlFor={id('resolution')}>Resolution</label>
            <select
              id={id('resolution')}
              value={value.video?.resolution ?? 'original'}
              onChange={(e) =>
                set('video', { resolution: e.target.value as (typeof VIDEO_RESOLUTIONS)[number] })
              }
            >
              {VIDEO_RESOLUTIONS.map((r) => (
                <option key={r} value={r}>
                  {RESOLUTION_LABELS[r]}
                </option>
              ))}
            </select>
            <span className={styles.hint}>Never scales up.</span>
          </div>
          <div className={styles.field}>
            <label htmlFor={id('fps')}>Frame Rate</label>
            <select
              id={id('fps')}
              value={value.video?.fps ?? 'original'}
              onChange={(e) => set('video', { fps: e.target.value as (typeof VIDEO_FPS)[number] })}
            >
              {VIDEO_FPS.map((f) => (
                <option key={f} value={f}>
                  {f === 'original' ? 'Original' : `${f} fps`}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor={id('vquality')}>Quality</label>
            <select
              id={id('vquality')}
              value={value.video?.quality ?? 'balanced'}
              onChange={(e) =>
                set('video', { quality: e.target.value as (typeof VIDEO_QUALITIES)[number] })
              }
            >
              {VIDEO_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {QUALITY_LABELS[q]}
                </option>
              ))}
            </select>
          </div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={value.video?.mute ?? false}
              onChange={(e) => set('video', { mute: e.target.checked })}
            />
            Remove Audio
          </label>
        </>
      )}

      {groups.includes('audio') && (
        <>
          <div className={styles.field}>
            <label htmlFor={id('bitrate')}>Bitrate</label>
            <select
              id={id('bitrate')}
              value={value.audio?.bitrate ?? '192'}
              onChange={(e) =>
                set('audio', { bitrate: e.target.value as (typeof AUDIO_BITRATES)[number] })
              }
            >
              {AUDIO_BITRATES.map((b) => (
                <option key={b} value={b}>
                  {b} kbps
                </option>
              ))}
            </select>
            <span className={styles.hint}>Ignored by WAV, AIFF, and FLAC.</span>
          </div>
          <div className={styles.field}>
            <label htmlFor={id('channels')}>Channels</label>
            <select
              id={id('channels')}
              value={value.audio?.channels ?? 'original'}
              onChange={(e) =>
                set('audio', { channels: e.target.value as (typeof AUDIO_CHANNELS)[number] })
              }
            >
              {AUDIO_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  );
}
