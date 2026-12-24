'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES,
  getFormat,
  type CategoryId,
  type FormatDef,
  type FormatId,
} from '@recast/formats';
import { ChevronDown, Search } from './Icons';
import styles from './FormatPicker.module.css';

interface Props {
  value: FormatId | null;
  /** Formats the user may pick, in catalog order. */
  options: readonly FormatId[];
  onChange: (id: FormatId) => void;
  /** Accessible name, e.g. "Target format". */
  label: string;
  placeholder?: string;
  /** "hero" sits on the dark band; "row" is the compact control in a file row. */
  variant?: 'hero' | 'row';
  align?: 'start' | 'end';
  disabled?: boolean;
}

function matches(def: FormatDef, query: string): boolean {
  const q = query.toLowerCase();
  return (
    def.id.includes(q) ||
    def.name.toLowerCase().includes(q) ||
    (def.aliases ?? []).some((a) => a.includes(q))
  );
}

export function FormatPicker({
  value,
  options,
  onChange,
  label,
  placeholder = 'Choose',
  variant = 'row',
  align = 'start',
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  const defs = useMemo(() => options.map((id) => getFormat(id)), [options]);
  const categories = useMemo(
    () => CATEGORIES.filter((c) => defs.some((d) => d.category === c.id)),
    [defs],
  );
  const trimmed = query.trim();
  const visible = useMemo(() => {
    if (trimmed) return defs.filter((d) => matches(d, trimmed));
    return category === 'all' ? defs : defs.filter((d) => d.category === category);
  }, [defs, trimmed, category]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const toggle = () => {
    if (!open) {
      setQuery('');
      setCategory(value && categories.length > 1 ? getFormat(value).category : 'all');
    }
    setOpen(!open);
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const pick = (id: FormatId) => {
    onChange(id);
    close(true);
  };

  const current = value ? getFormat(value) : null;
  const empty = options.length === 0;

  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${styles[variant]}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close(true);
        }
      }}
      onBlur={(e) => {
        if (open && e.relatedTarget && !rootRef.current?.contains(e.relatedTarget as Node))
          setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${label}: ${current ? current.label : 'none chosen'}`}
        disabled={disabled || empty}
        onClick={toggle}
      >
        <span className={current ? styles.value : styles.placeholder}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown size={variant === 'hero' ? 20 : 16} className={styles.chevron} />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          className={`${styles.panel} ${align === 'end' ? styles.end : ''}`}
        >
          <div className={styles.search}>
            <Search size={16} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              placeholder="Search Formats"
              aria-label="Search formats"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                const first = visible[0];
                if (e.key === 'Enter') {
                  // Without this, the keypress lands on the trigger we refocus and reopens the panel.
                  e.preventDefault();
                  if (first) pick(first.id as FormatId);
                }
              }}
            />
          </div>

          <div className={styles.body}>
            {categories.length > 1 && !trimmed && (
              <div className={styles.categories} role="tablist" aria-label="Format categories">
                {[{ id: 'all' as const, label: 'All' }, ...categories].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={category === c.id}
                    className={styles.category}
                    onClick={() => setCategory(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}

            <div className={styles.grid}>
              {visible.map((def) => (
                <button
                  key={def.id}
                  type="button"
                  className={styles.option}
                  aria-pressed={def.id === value}
                  title={def.name}
                  onClick={() => pick(def.id as FormatId)}
                >
                  {def.label}
                </button>
              ))}
              {visible.length === 0 && (
                <p className={styles.none}>No format matches &ldquo;{trimmed}&rdquo;.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
