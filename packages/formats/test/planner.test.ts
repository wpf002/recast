import { describe, expect, it } from 'vitest';
import {
  ENGINE_IDS,
  FORMATS,
  formatFromFilename,
  jobOptionsSchema,
  optionGroupsFor,
  parsePairSlug,
  planConversion,
  stripExtension,
  targetsFor,
  type Capabilities,
  type EngineId,
} from '../src/index';

const engines = (off: EngineId[] = []) =>
  Object.fromEntries(ENGINE_IDS.map((id) => [id, !off.includes(id)])) as Record<EngineId, boolean>;

describe('planConversion', () => {
  it('converts directly when one engine can', () => {
    expect(planConversion('heic', 'png')).toEqual([{ engine: 'image', from: 'heic', to: 'png' }]);
  });

  it('chains engines across categories', () => {
    expect(planConversion('docx', 'png')?.map((s) => s.engine)).toEqual(['office', 'pdf']);
    expect(planConversion('xlsx', 'json')?.map((s) => s.engine)).toEqual(['office', 'data']);
    expect(planConversion('svg', 'jpg')?.map((s) => s.engine)).toEqual(['svg', 'image']);
    expect(planConversion('md', 'pdf')?.at(-1)).toMatchObject({ engine: 'office', to: 'pdf' });
  });

  it('never exports text through LibreOffice, which hangs on tables', () => {
    for (const from of ['docx', 'doc', 'odt', 'rtf', 'html'] as const) {
      expect(['markup', 'pdf']).toContain(planConversion(from, 'txt')?.at(-1)?.engine);
    }
  });

  it('keeps the page layout when turning a PDF into a word processor file', () => {
    for (const to of ['docx', 'doc', 'odt'] as const) {
      expect(planConversion('pdf', to)).toEqual([{ engine: 'office', from: 'pdf', to }]);
    }
  });

  it('refuses pairs that make no sense', () => {
    expect(planConversion('mp3', 'xlsx')).toBeNull();
    expect(planConversion('png', 'txt')).toBeNull();
    expect(planConversion('zip', 'pdf')).toBeNull();
    expect(planConversion('ttf', 'png')).toBeNull();
  });

  it('allows same-format runs only where they do something', () => {
    expect(planConversion('jpg', 'jpg')).toHaveLength(1);
    expect(planConversion('pdf', 'pdf')).toBeNull();
  });

  it('never exceeds three steps and never loops', () => {
    for (const a of FORMATS) {
      for (const b of FORMATS) {
        const plan = planConversion(a.id, b.id);
        if (!plan) continue;
        expect(plan.length).toBeLessThanOrEqual(3);
        expect(plan[0]?.from).toBe(a.id);
        expect(plan.at(-1)?.to).toBe(b.id);
        const seen = new Set(plan.map((s) => s.from));
        expect(seen.size).toBe(plan.length);
      }
    }
  });

  it('routes around a missing engine or drops the pair', () => {
    const noEbook: Capabilities = { engines: engines(['ebook']), limits: {} };
    expect(planConversion('epub', 'pdf', noEbook)?.map((s) => s.engine)).toEqual([
      'markup',
      'office',
    ]);
    expect(planConversion('epub', 'mobi', noEbook)).toBeNull();

    // Pandoc present but unable to write DOCX: Markdown still reaches DOCX through HTML.
    const weakPandoc: Capabilities = {
      engines: engines(),
      limits: { markup: { noRead: [], noWrite: ['docx', 'odt', 'epub'] } },
    };
    expect(planConversion('md', 'docx')?.map((s) => s.engine)).toEqual(['markup']);
    expect(planConversion('md', 'docx', weakPandoc)?.map((s) => s.engine)).toEqual([
      'markup',
      'office',
    ]);
  });

  it('respects per-format read and write limits', () => {
    const caps: Capabilities = {
      engines: engines(),
      limits: { image: { noRead: [], noWrite: ['heic'] } },
    };
    expect(planConversion('png', 'heic', caps)).toBeNull();
    expect(targetsFor('png', caps)).not.toContain('heic');
  });
});

describe('filenames and slugs', () => {
  it('resolves aliases and compound extensions', () => {
    expect(formatFromFilename('IMG_0042.HEIF')?.id).toBe('heic');
    expect(formatFromFilename('backup.tar.gz')?.id).toBe('tar.gz');
    expect(formatFromFilename('backup.tgz')?.id).toBe('tar.gz');
    expect(formatFromFilename('noext')).toBeNull();
    expect(formatFromFilename('evil.exe')).toBeNull();
    expect(stripExtension('backup.tar.gz')).toBe('backup');
    expect(stripExtension('a.b.jpeg')).toBe('a.b');
  });

  it('parses pair slugs strictly', () => {
    expect(parsePairSlug('heic-to-png')).toEqual({ from: 'heic', to: 'png' });
    expect(parsePairSlug('zip-to-tar.gz')).toEqual({ from: 'zip', to: 'tar.gz' });
    expect(parsePairSlug('heic-to-exe')).toBeNull();
    expect(parsePairSlug('../etc-to-png')).toBeNull();
  });
});

describe('options', () => {
  it('rejects unknown keys and out-of-range values', () => {
    expect(jobOptionsSchema.safeParse({ image: { quality: 80 } }).success).toBe(true);
    expect(jobOptionsSchema.safeParse({ image: { quality: 800 } }).success).toBe(false);
    expect(jobOptionsSchema.safeParse({ image: { exec: 'rm -rf' } }).success).toBe(false);
    expect(jobOptionsSchema.safeParse({ video: { resolution: '1080; rm' } }).success).toBe(false);
  });

  it('offers only the groups that apply', () => {
    expect(optionGroupsFor(planConversion('heic', 'jpg')!, 'jpg')).toEqual(['image']);
    expect(optionGroupsFor(planConversion('pdf', 'png')!, 'png')).toEqual(['render']);
    expect(optionGroupsFor(planConversion('mov', 'mp3')!, 'mp3')).toEqual(['audio']);
    expect(optionGroupsFor(planConversion('docx', 'pdf')!, 'pdf')).toEqual([]);
  });
});
