export const CATEGORIES = [
  { id: 'image', label: 'Images' },
  { id: 'vector', label: 'Vectors' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'spreadsheet', label: 'Spreadsheets' },
  { id: 'presentation', label: 'Presentations' },
  { id: 'ebook', label: 'Ebooks' },
  { id: 'archive', label: 'Archives' },
  { id: 'data', label: 'Data' },
  { id: 'font', label: 'Fonts' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

export interface FormatDef {
  /** Canonical id. Doubles as the stored file extension. */
  readonly id: string;
  /** Short label shown on chips. */
  readonly label: string;
  readonly name: string;
  readonly category: CategoryId;
  /** Other file extensions that mean the same format. */
  readonly aliases?: readonly string[];
  readonly mime: string;
  /** Plain bytes with no signature; checked as text instead of by magic number. */
  readonly text?: boolean;
  readonly about: string;
}

const f = (def: FormatDef): FormatDef => def;

export const FORMATS = [
  // Images
  f({
    id: 'png',
    label: 'PNG',
    name: 'Portable Network Graphics',
    category: 'image',
    mime: 'image/png',
    about:
      'Lossless and supports transparency. The safe choice for screenshots, logos, and anything with sharp edges or text.',
  }),
  f({
    id: 'jpg',
    label: 'JPG',
    name: 'JPEG Image',
    category: 'image',
    aliases: ['jpeg', 'jpe'],
    mime: 'image/jpeg',
    about:
      'Lossy compression tuned for photos. Small files that open everywhere, with no transparency.',
  }),
  f({
    id: 'webp',
    label: 'WEBP',
    name: 'WebP Image',
    category: 'image',
    mime: 'image/webp',
    about:
      'Built for the web. Smaller than JPG or PNG at similar quality, with transparency and animation.',
  }),
  f({
    id: 'gif',
    label: 'GIF',
    name: 'Graphics Interchange Format',
    category: 'image',
    mime: 'image/gif',
    about: 'Limited to 256 colors but plays as a loop anywhere without a video player.',
  }),
  f({
    id: 'heic',
    label: 'HEIC',
    name: 'High Efficiency Image',
    category: 'image',
    aliases: ['heif'],
    mime: 'image/heic',
    about:
      'What iPhones shoot by default. Roughly half the size of a JPG, but many apps and sites still refuse it.',
  }),
  f({
    id: 'avif',
    label: 'AVIF',
    name: 'AV1 Image',
    category: 'image',
    mime: 'image/avif',
    about:
      'The smallest of the modern image formats at a given quality. Supported by current browsers.',
  }),
  f({
    id: 'tiff',
    label: 'TIFF',
    name: 'Tagged Image File',
    category: 'image',
    aliases: ['tif'],
    mime: 'image/tiff',
    about:
      'Lossless and large. Used in print, scanning, and archiving where nothing can be thrown away.',
  }),
  f({
    id: 'bmp',
    label: 'BMP',
    name: 'Windows Bitmap',
    category: 'image',
    mime: 'image/bmp',
    about: 'Uncompressed pixels. Huge files, read by nearly every piece of software ever written.',
  }),
  f({
    id: 'ico',
    label: 'ICO',
    name: 'Icon File',
    category: 'image',
    mime: 'image/x-icon',
    about: 'Holds an icon at several sizes in one file. Used for favicons and Windows app icons.',
  }),
  f({
    id: 'psd',
    label: 'PSD',
    name: 'Photoshop Document',
    category: 'image',
    mime: 'image/vnd.adobe.photoshop',
    about: 'Photoshop’s working file. Converting flattens the layers into a single image.',
  }),
  f({
    id: 'tga',
    label: 'TGA',
    name: 'Truevision Targa',
    category: 'image',
    mime: 'image/x-tga',
    about: 'An older raster format still common in game textures and 3D pipelines.',
  }),

  // Vectors
  f({
    id: 'svg',
    label: 'SVG',
    name: 'Scalable Vector Graphics',
    category: 'vector',
    mime: 'image/svg+xml',
    text: true,
    about:
      'Shapes described as text, so it stays sharp at any size. Standard for icons and logos on the web.',
  }),
  f({
    id: 'eps',
    label: 'EPS',
    name: 'Encapsulated PostScript',
    category: 'vector',
    mime: 'application/postscript',
    about: 'A print-era vector format that older design and prepress tools still ask for.',
  }),

  // Video
  f({
    id: 'mp4',
    label: 'MP4',
    name: 'MPEG-4 Video',
    category: 'video',
    mime: 'video/mp4',
    about:
      'Plays on every phone, browser, and TV. The default answer when someone asks for a video file.',
  }),
  f({
    id: 'mov',
    label: 'MOV',
    name: 'QuickTime Movie',
    category: 'video',
    aliases: ['qt'],
    mime: 'video/quicktime',
    about: 'Apple’s container. Common from iPhones and in editing software.',
  }),
  f({
    id: 'mkv',
    label: 'MKV',
    name: 'Matroska Video',
    category: 'video',
    mime: 'video/x-matroska',
    about: 'Holds any number of video, audio, and subtitle tracks. Popular for archiving.',
  }),
  f({
    id: 'webm',
    label: 'WEBM',
    name: 'WebM Video',
    category: 'video',
    mime: 'video/webm',
    about:
      'Open format made for browsers. Good quality at small sizes with VP9 video and Opus audio.',
  }),
  f({
    id: 'avi',
    label: 'AVI',
    name: 'Audio Video Interleave',
    category: 'video',
    mime: 'video/x-msvideo',
    about: 'A 1990s Windows container. Large files, but old hardware and software still expect it.',
  }),
  f({
    id: 'm4v',
    label: 'M4V',
    name: 'iTunes Video',
    category: 'video',
    mime: 'video/x-m4v',
    about: 'Apple’s variant of MP4, used by iTunes and Apple TV.',
  }),
  f({
    id: 'wmv',
    label: 'WMV',
    name: 'Windows Media Video',
    category: 'video',
    mime: 'video/x-ms-wmv',
    about: 'Microsoft’s older video format, still found in corporate archives.',
  }),
  f({
    id: 'flv',
    label: 'FLV',
    name: 'Flash Video',
    category: 'video',
    mime: 'video/x-flv',
    about: 'The format behind Flash-era web video. Mostly something to convert away from.',
  }),
  f({
    id: 'mpg',
    label: 'MPG',
    name: 'MPEG Video',
    category: 'video',
    aliases: ['mpeg'],
    mime: 'video/mpeg',
    about: 'MPEG-1 and MPEG-2 video, the format of DVDs and older camcorders.',
  }),
  f({
    id: '3gp',
    label: '3GP',
    name: '3GPP Video',
    category: 'video',
    mime: 'video/3gpp',
    about: 'Small, low-bitrate video from older mobile phones.',
  }),
  f({
    id: 'ogv',
    label: 'OGV',
    name: 'Ogg Video',
    category: 'video',
    mime: 'video/ogg',
    about: 'Open video container using Theora, common on wikis and Linux.',
  }),

  // Audio
  f({
    id: 'mp3',
    label: 'MP3',
    name: 'MP3 Audio',
    category: 'audio',
    mime: 'audio/mpeg',
    about: 'Lossy audio that plays on everything. The usual choice for sharing.',
  }),
  f({
    id: 'wav',
    label: 'WAV',
    name: 'Waveform Audio',
    category: 'audio',
    mime: 'audio/wav',
    about: 'Uncompressed audio. Large, exact, and what editors and DAWs work in.',
  }),
  f({
    id: 'flac',
    label: 'FLAC',
    name: 'Free Lossless Audio',
    category: 'audio',
    mime: 'audio/flac',
    about: 'Lossless audio at about half the size of WAV.',
  }),
  f({
    id: 'aac',
    label: 'AAC',
    name: 'Advanced Audio Coding',
    category: 'audio',
    mime: 'audio/aac',
    about: 'Lossy audio that sounds better than MP3 at the same bitrate.',
  }),
  f({
    id: 'm4a',
    label: 'M4A',
    name: 'MPEG-4 Audio',
    category: 'audio',
    mime: 'audio/mp4',
    about: 'AAC audio in an MP4 container. What Apple devices record and play natively.',
  }),
  f({
    id: 'ogg',
    label: 'OGG',
    name: 'Ogg Vorbis',
    category: 'audio',
    aliases: ['oga'],
    mime: 'audio/ogg',
    about: 'Open lossy audio, widely used in games and on Linux.',
  }),
  f({
    id: 'opus',
    label: 'OPUS',
    name: 'Opus Audio',
    category: 'audio',
    mime: 'audio/opus',
    about: 'The most efficient lossy codec in common use, especially for speech.',
  }),
  f({
    id: 'wma',
    label: 'WMA',
    name: 'Windows Media Audio',
    category: 'audio',
    mime: 'audio/x-ms-wma',
    about: 'Microsoft’s older audio format.',
  }),
  f({
    id: 'aiff',
    label: 'AIFF',
    name: 'Audio Interchange File',
    category: 'audio',
    aliases: ['aif'],
    mime: 'audio/aiff',
    about: 'Apple’s uncompressed audio format, equivalent to WAV.',
  }),

  // Documents
  f({
    id: 'pdf',
    label: 'PDF',
    name: 'Portable Document Format',
    category: 'document',
    mime: 'application/pdf',
    about: 'Looks the same on every screen and printer. Easy to share, hard to edit.',
  }),
  f({
    id: 'docx',
    label: 'DOCX',
    name: 'Word Document',
    category: 'document',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    about: 'The current Microsoft Word format. Opens in Word, Google Docs, and Pages.',
  }),
  f({
    id: 'doc',
    label: 'DOC',
    name: 'Word 97–2003 Document',
    category: 'document',
    mime: 'application/msword',
    about: 'The Word format from before 2007. Convert it to DOCX for anything modern.',
  }),
  f({
    id: 'odt',
    label: 'ODT',
    name: 'OpenDocument Text',
    category: 'document',
    mime: 'application/vnd.oasis.opendocument.text',
    about: 'The open standard for text documents, native to LibreOffice.',
  }),
  f({
    id: 'rtf',
    label: 'RTF',
    name: 'Rich Text Format',
    category: 'document',
    mime: 'application/rtf',
    text: true,
    about: 'Basic formatted text that almost any word processor can read.',
  }),
  f({
    id: 'txt',
    label: 'TXT',
    name: 'Plain Text',
    category: 'document',
    aliases: ['text'],
    mime: 'text/plain',
    text: true,
    about: 'Just the characters. No fonts, no layout, opens anywhere.',
  }),
  f({
    id: 'html',
    label: 'HTML',
    name: 'Web Page',
    category: 'document',
    aliases: ['htm'],
    mime: 'text/html',
    text: true,
    about:
      'The markup browsers render. Conversions keep the content, not external stylesheets or scripts.',
  }),
  f({
    id: 'md',
    label: 'MD',
    name: 'Markdown',
    category: 'document',
    aliases: ['markdown'],
    mime: 'text/markdown',
    text: true,
    about: 'Plain text with light formatting marks. The working format for READMEs and notes.',
  }),
  f({
    id: 'rst',
    label: 'RST',
    name: 'reStructuredText',
    category: 'document',
    mime: 'text/x-rst',
    text: true,
    about: 'Plain-text markup used across Python documentation.',
  }),
  f({
    id: 'tex',
    label: 'TEX',
    name: 'LaTeX Source',
    category: 'document',
    aliases: ['latex'],
    mime: 'application/x-tex',
    text: true,
    about: 'Typesetting source for papers and math.',
  }),
  f({
    id: 'org',
    label: 'ORG',
    name: 'Org Mode',
    category: 'document',
    mime: 'text/org',
    text: true,
    about: 'Emacs outline and notes format.',
  }),

  // Spreadsheets
  f({
    id: 'xlsx',
    label: 'XLSX',
    name: 'Excel Workbook',
    category: 'spreadsheet',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    about: 'The current Excel format, with formulas, formatting, and multiple sheets.',
  }),
  f({
    id: 'xls',
    label: 'XLS',
    name: 'Excel 97–2003 Workbook',
    category: 'spreadsheet',
    mime: 'application/vnd.ms-excel',
    about: 'The Excel format from before 2007, capped at 65,536 rows.',
  }),
  f({
    id: 'ods',
    label: 'ODS',
    name: 'OpenDocument Spreadsheet',
    category: 'spreadsheet',
    mime: 'application/vnd.oasis.opendocument.spreadsheet',
    about: 'The open standard for spreadsheets, native to LibreOffice.',
  }),
  f({
    id: 'csv',
    label: 'CSV',
    name: 'Comma-Separated Values',
    category: 'spreadsheet',
    mime: 'text/csv',
    text: true,
    about:
      'One table as plain text. Every database and spreadsheet reads it; only the first sheet survives.',
  }),
  f({
    id: 'tsv',
    label: 'TSV',
    name: 'Tab-Separated Values',
    category: 'spreadsheet',
    aliases: ['tab'],
    mime: 'text/tab-separated-values',
    text: true,
    about: 'CSV with tabs between columns, which avoids trouble with commas in the data.',
  }),

  // Presentations
  f({
    id: 'pptx',
    label: 'PPTX',
    name: 'PowerPoint Presentation',
    category: 'presentation',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    about: 'The current PowerPoint format. Opens in PowerPoint, Keynote, and Google Slides.',
  }),
  f({
    id: 'ppt',
    label: 'PPT',
    name: 'PowerPoint 97–2003',
    category: 'presentation',
    mime: 'application/vnd.ms-powerpoint',
    about: 'The PowerPoint format from before 2007.',
  }),
  f({
    id: 'odp',
    label: 'ODP',
    name: 'OpenDocument Presentation',
    category: 'presentation',
    mime: 'application/vnd.oasis.opendocument.presentation',
    about: 'The open standard for slides, native to LibreOffice.',
  }),

  // Ebooks
  f({
    id: 'epub',
    label: 'EPUB',
    name: 'EPUB Ebook',
    category: 'ebook',
    mime: 'application/epub+zip',
    about: 'The open ebook standard. Reflows to fit any screen and works on nearly every reader.',
  }),
  f({
    id: 'mobi',
    label: 'MOBI',
    name: 'Mobipocket Ebook',
    category: 'ebook',
    mime: 'application/x-mobipocket-ebook',
    about: 'The older Kindle format.',
  }),
  f({
    id: 'azw3',
    label: 'AZW3',
    name: 'Kindle Format 8',
    category: 'ebook',
    mime: 'application/vnd.amazon.ebook',
    about: 'The current Kindle format for sideloaded books.',
  }),
  f({
    id: 'fb2',
    label: 'FB2',
    name: 'FictionBook',
    category: 'ebook',
    mime: 'application/x-fictionbook+xml',
    text: true,
    about: 'An XML ebook format popular in Eastern Europe.',
  }),

  // Archives
  f({
    id: 'zip',
    label: 'ZIP',
    name: 'ZIP Archive',
    category: 'archive',
    mime: 'application/zip',
    about: 'Opens on every operating system with no extra software.',
  }),
  f({
    id: '7z',
    label: '7Z',
    name: '7-Zip Archive',
    category: 'archive',
    mime: 'application/x-7z-compressed',
    about: 'Compresses tighter than ZIP. Needs 7-Zip or a similar tool to open.',
  }),
  f({
    id: 'tar',
    label: 'TAR',
    name: 'Tape Archive',
    category: 'archive',
    mime: 'application/x-tar',
    about: 'Bundles files with no compression. The Unix standard.',
  }),
  f({
    id: 'tar.gz',
    label: 'TAR.GZ',
    name: 'Gzipped Tarball',
    category: 'archive',
    aliases: ['tgz'],
    mime: 'application/gzip',
    about: 'A tar bundle compressed with gzip. How most source code is shipped.',
  }),
  f({
    id: 'tar.bz2',
    label: 'TAR.BZ2',
    name: 'Bzip2 Tarball',
    category: 'archive',
    aliases: ['tbz2', 'tbz'],
    mime: 'application/x-bzip2',
    about: 'A tar bundle compressed with bzip2. Smaller than gzip, slower to make.',
  }),
  f({
    id: 'tar.xz',
    label: 'TAR.XZ',
    name: 'XZ Tarball',
    category: 'archive',
    aliases: ['txz'],
    mime: 'application/x-xz',
    about: 'A tar bundle compressed with xz. The smallest of the tarballs.',
  }),
  f({
    id: 'rar',
    label: 'RAR',
    name: 'RAR Archive',
    category: 'archive',
    mime: 'application/vnd.rar',
    about: 'A proprietary archive format. Recast can open it but not create it.',
  }),

  // Data
  f({
    id: 'json',
    label: 'JSON',
    name: 'JSON',
    category: 'data',
    mime: 'application/json',
    text: true,
    about: 'The data format of web APIs. Strict, compact, read by every language.',
  }),
  f({
    id: 'yaml',
    label: 'YAML',
    name: 'YAML',
    category: 'data',
    aliases: ['yml'],
    mime: 'application/yaml',
    text: true,
    about: 'Indentation-based data that is easy to read and edit by hand. Common in config files.',
  }),
  f({
    id: 'toml',
    label: 'TOML',
    name: 'TOML',
    category: 'data',
    mime: 'application/toml',
    text: true,
    about: 'A config format with explicit sections and types.',
  }),
  f({
    id: 'xml',
    label: 'XML',
    name: 'XML',
    category: 'data',
    mime: 'application/xml',
    text: true,
    about: 'Tagged, nested data. Verbose, and still everywhere in enterprise systems and feeds.',
  }),

  // Fonts
  f({
    id: 'ttf',
    label: 'TTF',
    name: 'TrueType Font',
    category: 'font',
    mime: 'font/ttf',
    about: 'A desktop font file that installs on any operating system.',
  }),
  f({
    id: 'otf',
    label: 'OTF',
    name: 'OpenType Font',
    category: 'font',
    mime: 'font/otf',
    about: 'A desktop font with PostScript outlines and richer typographic features.',
  }),
  f({
    id: 'woff',
    label: 'WOFF',
    name: 'Web Open Font Format',
    category: 'font',
    mime: 'font/woff',
    about: 'A compressed font for websites, supported by old and new browsers.',
  }),
  f({
    id: 'woff2',
    label: 'WOFF2',
    name: 'Web Open Font Format 2',
    category: 'font',
    mime: 'font/woff2',
    about: 'The smallest web font format. What a site should serve today.',
  }),
] as const satisfies readonly FormatDef[];

export type FormatId = (typeof FORMATS)[number]['id'];

const BY_ID = new Map<string, FormatDef>(FORMATS.map((d) => [d.id, d]));
const BY_EXT = new Map<string, FormatDef>();
for (const def of FORMATS as readonly FormatDef[]) {
  BY_EXT.set(def.id, def);
  for (const alias of def.aliases ?? []) BY_EXT.set(alias, def);
}

/** Extensions with a dot in them, longest first, so "x.tar.gz" resolves to tar.gz and not gz. */
const COMPOUND_EXTS = [...BY_EXT.keys()].filter((e) => e.includes('.'));

export function isFormatId(value: unknown): value is FormatId {
  return typeof value === 'string' && BY_ID.has(value);
}

export function getFormat(id: FormatId): FormatDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown format: ${id}`);
  return def;
}

/** Resolve a file name to a catalog format by its extension. Returns null if unknown. */
export function formatFromFilename(filename: string): FormatDef | null {
  const lower = filename.toLowerCase();
  for (const ext of COMPOUND_EXTS) {
    if (lower.endsWith(`.${ext}`)) return BY_EXT.get(ext) ?? null;
  }
  const dot = lower.lastIndexOf('.');
  if (dot < 0 || dot === lower.length - 1) return null;
  return BY_EXT.get(lower.slice(dot + 1)) ?? null;
}

/** File name without its (possibly compound) extension. */
export function stripExtension(filename: string): string {
  const lower = filename.toLowerCase();
  for (const ext of COMPOUND_EXTS) {
    if (lower.endsWith(`.${ext}`)) return filename.slice(0, -(ext.length + 1));
  }
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function formatsInCategory(category: CategoryId): FormatDef[] {
  return (FORMATS as readonly FormatDef[]).filter((d) => d.category === category);
}
