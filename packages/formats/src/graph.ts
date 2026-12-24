import type { CategoryId, FormatId } from './catalog';
import { getFormat } from './catalog';

export const ENGINE_IDS = [
  'image',
  'svg',
  'video',
  'audio',
  'office',
  'markup',
  'pdf',
  'ebook',
  'archive',
  'data',
  'font',
] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

export interface Edge {
  readonly engine: EngineId;
  readonly from: readonly FormatId[];
  readonly to: readonly FormatId[];
  /** Relative cost. Lower wins when several routes exist. */
  readonly cost: number;
}

const RASTER_IN: FormatId[] = [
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
const VIDEO: FormatId[] = [
  'mp4',
  'mov',
  'mkv',
  'webm',
  'avi',
  'm4v',
  'wmv',
  'flv',
  'mpg',
  '3gp',
  'ogv',
];
const AUDIO: FormatId[] = ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus', 'wma', 'aiff'];
const ARCHIVE_OUT: FormatId[] = ['zip', '7z', 'tar', 'tar.gz', 'tar.bz2', 'tar.xz'];
const MARKUP: FormatId[] = ['md', 'html', 'rst', 'tex', 'org'];

/**
 * Every conversion step any engine can perform. The API disables edges whose
 * tool is missing at runtime; the planner works over whatever is left.
 */
export const EDGES: readonly Edge[] = [
  {
    engine: 'image',
    from: RASTER_IN,
    to: ['png', 'jpg', 'webp', 'gif', 'heic', 'avif', 'tiff', 'bmp', 'ico', 'tga', 'pdf'],
    cost: 1,
  },
  { engine: 'svg', from: ['svg'], to: ['png', 'pdf', 'eps'], cost: 1 },

  { engine: 'video', from: [...VIDEO, 'gif'], to: [...VIDEO, 'gif'], cost: 2 },
  {
    engine: 'video',
    from: VIDEO,
    to: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus'],
    cost: 2,
  },
  { engine: 'audio', from: AUDIO, to: AUDIO, cost: 1 },

  // LibreOffice: text documents, spreadsheets, slides. TXT output is left to Pandoc,
  // because LibreOffice's text export never finishes on a document that has a table.
  {
    engine: 'office',
    from: ['docx', 'doc', 'odt', 'rtf', 'txt', 'html'],
    to: ['pdf', 'docx', 'doc', 'odt', 'rtf', 'html'],
    cost: 3,
  },
  {
    engine: 'office',
    from: ['xlsx', 'xls', 'ods', 'csv', 'tsv'],
    to: ['pdf', 'xlsx', 'xls', 'ods', 'csv', 'tsv', 'html'],
    cost: 3,
  },
  { engine: 'office', from: ['pptx', 'ppt', 'odp'], to: ['pdf', 'pptx', 'ppt', 'odp'], cost: 3 },
  // PDF import places every line in a text box: it keeps the look, but the text does not reflow.
  // It has to stay cheaper than PDF -> HTML -> DOCX, which drops tables, columns, and colors.
  // RTF is left out: LibreOffice stacks its pages on top of each other.
  { engine: 'office', from: ['pdf'], to: ['docx', 'doc', 'odt'], cost: 3 },

  // Pandoc: markup in and out, plus Word/ODT/EPUB at the edges.
  {
    engine: 'markup',
    from: [...MARKUP, 'epub', 'fb2'],
    to: [...MARKUP, 'docx', 'odt', 'epub', 'fb2', 'txt'],
    cost: 2,
  },
  { engine: 'markup', from: ['docx', 'odt'], to: [...MARKUP, 'epub', 'fb2', 'txt'], cost: 2 },
  { engine: 'markup', from: ['txt'], to: ['epub'], cost: 2 },

  { engine: 'pdf', from: ['pdf'], to: ['png', 'jpg', 'tiff', 'svg', 'txt', 'html'], cost: 2 },

  // Calibre. Its PDF output is left out on purpose: it needs a headless browser
  // engine, and ebook -> DOCX -> PDF through LibreOffice gets there without one.
  {
    engine: 'ebook',
    from: ['epub', 'mobi', 'azw3', 'fb2'],
    to: ['epub', 'mobi', 'azw3', 'fb2', 'txt', 'docx'],
    cost: 3,
  },
  { engine: 'ebook', from: ['docx', 'html', 'txt'], to: ['epub', 'mobi', 'azw3'], cost: 3 },

  { engine: 'archive', from: [...ARCHIVE_OUT, 'rar'], to: ARCHIVE_OUT, cost: 2 },

  {
    engine: 'data',
    from: ['json', 'yaml', 'toml', 'xml', 'csv', 'tsv'],
    to: ['json', 'yaml', 'toml', 'xml', 'csv', 'tsv'],
    cost: 1,
  },

  { engine: 'font', from: ['ttf', 'otf', 'woff', 'woff2'], to: ['woff', 'woff2'], cost: 1 },
  { engine: 'font', from: ['woff', 'woff2'], to: ['ttf', 'otf'], cost: 1 },
];

type TargetRule = 'all' | readonly FormatId[];

/**
 * Which target categories make sense for a source category. This is what keeps
 * the planner from offering technically reachable nonsense like PNG -> PDF -> TXT.
 */
const SENSIBLE: Record<CategoryId, Partial<Record<CategoryId, TargetRule>>> = {
  image: { image: 'all', document: ['pdf'] },
  vector: { vector: 'all', image: 'all', document: ['pdf'] },
  video: { video: 'all', audio: 'all', image: ['gif'] },
  audio: { audio: 'all' },
  document: { document: 'all', ebook: 'all', image: ['png', 'jpg', 'tiff'], vector: ['svg'] },
  spreadsheet: {
    spreadsheet: 'all',
    data: 'all',
    document: ['pdf', 'html'],
    image: ['png', 'jpg'],
  },
  presentation: { presentation: 'all', document: ['pdf'], image: ['png', 'jpg'] },
  ebook: { ebook: 'all', document: 'all' },
  archive: { archive: 'all' },
  data: { data: 'all', spreadsheet: 'all' },
  font: { font: 'all' },
};

/** Per-format additions to the category rules. */
const EXTRA_TARGETS: Partial<Record<FormatId, readonly FormatId[]>> = {
  gif: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'],
};

/** Same-format runs that are useful: recompress, resize, re-encode. */
const SELF_CONVERTIBLE: ReadonlySet<CategoryId> = new Set(['image', 'video', 'audio']);

export function isSensiblePair(from: FormatId, to: FormatId): boolean {
  const source = getFormat(from);
  const target = getFormat(to);
  if (from === to) return SELF_CONVERTIBLE.has(source.category);
  if (EXTRA_TARGETS[from]?.includes(to)) return true;
  const rule = SENSIBLE[source.category][target.category];
  if (!rule) return false;
  return rule === 'all' || rule.includes(to);
}
