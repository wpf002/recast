'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import {
  FORMATS,
  formatFromFilename,
  getFormat,
  optionGroupsFor,
  planConversion,
  sourceFormats,
  targetsFor,
  type CapabilitiesDto,
  type FormatId,
  type JobDto,
  type JobOptions,
} from '@recast/formats';
import {
  deleteJob,
  downloadUrl,
  fetchCapabilities,
  fetchJobs,
  uploadJob,
  type Upload,
} from '@/lib/api';
import { formatBytes } from '@/lib/bytes';
import { FormatPicker } from './FormatPicker';
import {
  Alert,
  ArrowRight,
  Check,
  Close,
  Download,
  Plus,
  Retry,
  Sliders,
  Upload as UploadIcon,
} from './Icons';
import { OptionsPanel } from './OptionsPanel';
import styles from './Converter.module.css';

type Phase = 'ready' | 'uploading' | 'converting' | 'done' | 'failed';

interface Item {
  key: string;
  file: File;
  source: FormatId | null;
  target: FormatId | null;
  options: JobOptions;
  showOptions: boolean;
  phase: Phase;
  uploadFraction: number;
  job: JobDto | null;
  error: string | null;
}

interface Props {
  initialFrom?: FormatId;
  initialTo?: FormatId;
  /** Page title and intro, rendered on the server and shown above the pickers. */
  heading: ReactNode;
}

const MAX_FILES = 20;
const PARALLEL_UPLOADS = 3;
const POLL_MS = 1000;
const RECONNECT_MS = 3000;
const FALLBACK_MAX_BYTES = 250 * 1024 * 1024;

let counter = 0;
const newKey = () => `f${Date.now().toString(36)}${(counter += 1)}`;

/** Drop empty groups and undefined values so the API's strict schema accepts it. */
function cleanOptions(options: JobOptions, groups: readonly string[]): JobOptions {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [group, values] of Object.entries(options)) {
    if (!groups.includes(group) || !values) continue;
    const kept = Object.fromEntries(
      Object.entries(values).filter(([, v]) => v !== undefined && v !== false),
    );
    if (Object.keys(kept).length > 0) out[group] = kept;
  }
  return out as JobOptions;
}

export function Converter({ initialFrom, initialTo, heading }: Props) {
  const [caps, setCaps] = useState<CapabilitiesDto | null>(null);
  const [offline, setOffline] = useState(false);
  const [from, setFrom] = useState<FormatId | null>(initialFrom ?? null);
  const [to, setTo] = useState<FormatId | null>(initialTo ?? null);
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const uploads = useRef(new Map<string, Upload>());
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const loadCaps = useCallback(() => {
    fetchCapabilities().then(
      (loaded) => {
        setCaps(loaded);
        setOffline(false);
      },
      () => setOffline(true),
    );
  }, []);
  useEffect(loadCaps, [loadCaps]);

  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(loadCaps, RECONNECT_MS);
    return () => clearInterval(timer);
  }, [offline, loadCaps]);

  const maxBytes = caps?.maxUploadBytes ?? FALLBACK_MAX_BYTES;
  const planCaps = caps ?? undefined;

  const allSources = useMemo(() => sourceFormats(planCaps), [planCaps]);
  const headerTargets = useMemo<FormatId[]>(() => {
    if (from) return targetsFor(from, planCaps);
    const reachable = new Set(allSources.flatMap((s) => targetsFor(s, planCaps)));
    return FORMATS.map((f) => f.id).filter((id) => reachable.has(id));
  }, [from, allSources, planCaps]);

  const patch = useCallback(
    (key: string, change: Partial<Item> | ((item: Item) => Partial<Item>)) => {
      setItems((prev) =>
        prev.map((item) =>
          item.key === key
            ? { ...item, ...(typeof change === 'function' ? change(item) : change) }
            : item,
        ),
      );
    },
    [],
  );

  /** Why a row can't be converted as it stands, or null. */
  const problemFor = useCallback(
    (item: Item): string | null => {
      if (!item.source) return 'Recast doesn’t recognize this file type.';
      if (item.file.size === 0) return 'This file is empty.';
      if (item.file.size > maxBytes) return `Over the ${formatBytes(maxBytes)} limit.`;
      if (targetsFor(item.source, planCaps).length === 0)
        return 'Nothing to convert this to right now.';
      return null;
    },
    [maxBytes, planCaps],
  );

  const addFiles = useCallback(
    (list: FileList | File[]) => {
      const incoming = Array.from(list);
      if (incoming.length === 0) return;
      const room = MAX_FILES - itemsRef.current.length;
      setNotice(
        incoming.length > room
          ? `You can convert ${MAX_FILES} files at a time. The rest were left out.`
          : null,
      );

      const added = incoming.slice(0, Math.max(0, room)).map<Item>((file) => {
        const source = (formatFromFilename(file.name)?.id as FormatId | undefined) ?? null;
        const target = source && to && planConversion(source, to, planCaps) ? to : null;
        return {
          key: newKey(),
          file,
          source,
          target,
          options: {},
          showOptions: false,
          phase: 'ready',
          uploadFraction: 0,
          job: null,
          error: null,
        };
      });
      setItems((prev) => [...prev, ...added]);
      const first = added.find((a) => a.source)?.source;
      if (!from && first) setFrom(first);
    },
    [from, to, planCaps],
  );

  const changeFrom = (id: FormatId) => {
    setFrom(id);
    if (to && !planConversion(id, to, planCaps)) setTo(null);
  };

  const changeTo = (id: FormatId) => {
    setTo(id);
    // Apply to every waiting file it makes sense for.
    setItems((prev) =>
      prev.map((item) =>
        item.phase === 'ready' && item.source && planConversion(item.source, id, planCaps)
          ? { ...item, target: id }
          : item,
      ),
    );
  };

  const start = useCallback(
    async (item: Item) => {
      if (!item.source || !item.target) return;
      const plan = planConversion(item.source, item.target, planCaps);
      if (!plan) return;
      const options = cleanOptions(item.options, optionGroupsFor(plan, item.target));
      patch(item.key, { phase: 'uploading', uploadFraction: 0, error: null, showOptions: false });
      const upload = uploadJob(item.file, item.target, options, (f) =>
        patch(item.key, { uploadFraction: f }),
      );
      uploads.current.set(item.key, upload);
      try {
        const job = await upload.promise;
        patch(item.key, { phase: 'converting', job });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        patch(item.key, {
          phase: 'failed',
          error: err instanceof Error ? err.message : 'Upload failed.',
        });
      } finally {
        uploads.current.delete(item.key);
      }
    },
    [patch, planCaps],
  );

  const convertAll = async () => {
    const queue = itemsRef.current.filter((i) => i.phase === 'ready' && i.target && !problemFor(i));
    const workers = Array.from({ length: Math.min(PARALLEL_UPLOADS, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await start(next);
    });
    await Promise.all(workers);
  };

  /** Stop an upload in flight and delete whatever the API already holds for this row. */
  const discard = (item: Item) => {
    uploads.current.get(item.key)?.abort();
    if (!item.job) return;
    deleteJob(item.job.id).catch(() =>
      setNotice('Couldn’t delete the file right now. It will be deleted automatically.'),
    );
  };

  const remove = (item: Item) => {
    discard(item);
    setItems((prev) => prev.filter((i) => i.key !== item.key));
  };

  const clearAll = () => {
    setNotice(null);
    itemsRef.current.forEach(discard);
    setItems([]);
  };

  // One request per second covers every file still converting.
  const activeIds = items
    .filter((i) => i.phase === 'converting' && i.job)
    .map((i) => (i.job as JobDto).id)
    .join(',');
  useEffect(() => {
    if (!activeIds) return;
    const ids = activeIds.split(',');
    const tick = async () => {
      try {
        const jobs = await fetchJobs(ids);
        const byId = new Map(jobs.map((j) => [j.id, j]));
        setItems((prev) =>
          prev.map((item) => {
            const job = item.job ? byId.get(item.job.id) : undefined;
            if (!job || item.phase !== 'converting') return item;
            if (job.status === 'DONE') return { ...item, job, phase: 'done' };
            if (job.status === 'FAILED' || job.status === 'EXPIRED') {
              return {
                ...item,
                job,
                phase: 'failed',
                error: job.error ?? 'This file has been deleted.',
              };
            }
            return { ...item, job };
          }),
        );
      } catch {
        // Keep polling; a dropped request is not a failed conversion.
      }
    };
    const timer = setInterval(tick, POLL_MS);
    void tick();
    return () => clearInterval(timer);
  }, [activeIds]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  };

  const readyCount = items.filter((i) => i.phase === 'ready' && i.target && !problemFor(i)).length;
  const busy = items.some((i) => i.phase === 'uploading' || i.phase === 'converting');
  const needsTarget = items.some((i) => i.phase === 'ready' && !i.target && !problemFor(i));
  const hasFiles = items.length > 0;

  return (
    <>
      <section className={styles.band}>
        <div className={styles.bandInner}>
          {heading}
          <div className={styles.pair}>
            <span className={styles.pairWord}>Convert</span>
            <FormatPicker
              variant="hero"
              label="Source format"
              placeholder="Any File"
              value={from}
              options={allSources}
              onChange={changeFrom}
            />
            <span className={styles.pairWord}>To</span>
            <FormatPicker
              variant="hero"
              label="Target format"
              placeholder="Pick Format"
              align="end"
              value={to}
              options={headerTargets}
              onChange={changeTo}
            />
          </div>
        </div>
        <div className={styles.pourLine} aria-hidden="true" />
      </section>

      <section className={styles.stage} aria-label="Converter">
        <div
          className={styles.card}
          data-dragging={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={onDrop}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {offline && (
            <div className={styles.banner} role="alert">
              <Alert size={18} />
              <span>Can&rsquo;t reach the converter right now.</span>
              <button type="button" className={styles.linkButton} onClick={loadCaps}>
                Try Again
              </button>
            </div>
          )}

          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}

          {!hasFiles ? (
            <div className={styles.drop}>
              <span className={styles.dropIcon}>
                <UploadIcon size={28} />
              </span>
              <h2 className={styles.dropTitle}>Drop Files Here</h2>
              <button
                type="button"
                className={styles.primary}
                onClick={() => inputRef.current?.click()}
              >
                Select Files
              </button>
              <p className={styles.dropHint}>
                Up to {formatBytes(maxBytes)} per file.
                {caps ? ` Deleted after ${caps.fileTtlMinutes} minutes.` : ''}
              </p>
            </div>
          ) : (
            <>
              <ul className={styles.list}>
                {items.map((item) => (
                  <FileRow
                    key={item.key}
                    item={item}
                    caps={planCaps}
                    problem={item.phase === 'ready' ? problemFor(item) : null}
                    onTarget={(id) => patch(item.key, { target: id })}
                    onOptions={(options) => patch(item.key, { options })}
                    onToggleOptions={() =>
                      patch(item.key, (i) => ({ showOptions: !i.showOptions }))
                    }
                    onRetry={() => void start({ ...item, phase: 'ready' })}
                    onRemove={() => remove(item)}
                  />
                ))}
              </ul>

              <div className={styles.actions}>
                <div className={styles.actionsStart}>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={items.length >= MAX_FILES}
                    onClick={() => inputRef.current?.click()}
                  >
                    <Plus size={18} /> Add More Files
                  </button>
                  <button type="button" className={styles.linkButton} onClick={clearAll}>
                    Clear All
                  </button>
                </div>
                <div className={styles.actionsEnd}>
                  {needsTarget && (
                    <span className={styles.actionsNote}>Pick a format for each file.</span>
                  )}
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={readyCount === 0 || busy}
                    onClick={() => void convertAll()}
                  >
                    {busy
                      ? 'Converting…'
                      : readyCount > 1
                        ? `Convert ${readyCount} Files`
                        : 'Convert'}
                    {!busy && <ArrowRight size={18} />}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}

interface RowProps {
  item: Item;
  caps: CapabilitiesDto | undefined;
  problem: string | null;
  onTarget: (id: FormatId) => void;
  onOptions: (options: JobOptions) => void;
  onToggleOptions: () => void;
  onRetry: () => void;
  onRemove: () => void;
}

function FileRow({
  item,
  caps,
  problem,
  onTarget,
  onOptions,
  onToggleOptions,
  onRetry,
  onRemove,
}: RowProps) {
  const { file, source, target, phase, job } = item;
  const targets = useMemo(() => (source ? targetsFor(source, caps) : []), [source, caps]);
  const groups = useMemo(() => {
    if (!source || !target) return [];
    const plan = planConversion(source, target, caps);
    return plan ? optionGroupsFor(plan, target) : [];
  }, [source, target, caps]);

  const working = phase === 'uploading' || phase === 'converting';
  const percent =
    phase === 'uploading'
      ? Math.round(item.uploadFraction * 100)
      : phase === 'converting'
        ? (job?.progress ?? 0)
        : 0;
  const indeterminate = phase === 'converting' && percent === 0;

  let status: string;
  if (phase === 'uploading') status = `Uploading ${percent}%`;
  else if (phase === 'converting')
    status =
      job?.status === 'QUEUED' ? 'Waiting' : percent > 0 ? `Converting ${percent}%` : 'Converting';
  else if (phase === 'done')
    status = job?.outputBytes ? `Done · ${formatBytes(job.outputBytes)}` : 'Done';
  else status = formatBytes(file.size);

  const message = phase === 'failed' ? item.error : problem;

  return (
    <li className={styles.row} data-phase={phase}>
      <div className={styles.rowMain}>
        <span className={styles.tag} data-done={phase === 'done' || undefined}>
          {phase === 'done' ? <Check size={18} /> : source ? getFormat(source).label : '?'}
        </span>

        <div className={styles.file}>
          <span className={styles.name} title={file.name}>
            {phase === 'done' && job?.outputName ? job.outputName : file.name}
          </span>
          <span className={styles.meta} aria-live="polite">
            {status}
          </span>
        </div>

        <div className={styles.controls}>
          {phase === 'ready' && !problem && (
            <>
              <span className={styles.toWord}>To</span>
              <FormatPicker
                label={`Target format for ${file.name}`}
                placeholder="Format"
                align="end"
                value={target}
                options={targets}
                onChange={onTarget}
              />
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Options for ${file.name}`}
                aria-expanded={item.showOptions}
                disabled={groups.length === 0}
                title={groups.length === 0 ? 'No options for this conversion' : 'Options'}
                onClick={onToggleOptions}
              >
                <Sliders size={18} />
              </button>
            </>
          )}
          {working && target && <span className={styles.toTag}>{getFormat(target).label}</span>}
          {phase === 'done' && job && (
            <a
              className={styles.download}
              href={downloadUrl(job.id)}
              download={job.outputName ?? true}
            >
              <Download size={18} /> Download
            </a>
          )}
          {phase === 'failed' && (
            <button type="button" className={styles.secondary} onClick={onRetry}>
              <Retry size={18} /> Try Again
            </button>
          )}
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Remove ${file.name}`}
            title="Remove"
            onClick={onRemove}
          >
            <Close size={18} />
          </button>
        </div>
      </div>

      {message && (
        <p className={styles.problem} role={phase === 'failed' ? 'alert' : undefined}>
          <Alert size={16} /> {message}
        </p>
      )}

      {working && (
        <div
          className={styles.progress}
          role="progressbar"
          aria-label={`${phase === 'uploading' ? 'Uploading' : 'Converting'} ${file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={indeterminate ? undefined : percent}
          data-indeterminate={indeterminate || undefined}
        >
          <span
            style={{ transform: `scaleX(${indeterminate ? 1 : Math.max(0.02, percent / 100)})` }}
          />
        </div>
      )}

      {item.showOptions && phase === 'ready' && groups.length > 0 && (
        <OptionsPanel
          groups={groups}
          value={item.options}
          onChange={onOptions}
          idPrefix={item.key}
        />
      )}
    </li>
  );
}
