import { open } from 'node:fs/promises';
import { fileTypeFromFile } from 'file-type';
import { getFormat, type FormatId } from '@recast/formats';
import { UserError } from './errors';

/**
 * What file-type may report for each binary format we accept. An upload whose
 * bytes fall outside its claimed format's family is rejected before any tool
 * sees it. This is the guard against a playlist renamed to .mp4 or a script
 * renamed to .png.
 */
const FAMILIES: Partial<Record<FormatId, readonly string[]>> = {
  png: ['png', 'apng'],
  jpg: ['jpg'],
  webp: ['webp'],
  gif: ['gif'],
  heic: ['heic', 'heif', 'avif'],
  avif: ['avif', 'heic', 'heif'],
  tiff: ['tif'],
  bmp: ['bmp'],
  ico: ['ico', 'cur'],
  psd: ['psd'],

  mp4: ['mp4', 'm4v', 'mov', '3gp', '3g2', 'f4v'],
  mov: ['mov', 'mp4', 'm4v'],
  m4v: ['m4v', 'mp4', 'mov'],
  '3gp': ['3gp', '3g2', 'mp4'],
  mkv: ['mkv', 'webm'],
  webm: ['webm', 'mkv'],
  avi: ['avi'],
  wmv: ['asf', 'wmv'],
  flv: ['flv'],
  mpg: ['mpg', 'mp1', 'mp2'],
  ogv: ['ogv', 'ogg', 'ogx', 'ogm'],

  mp3: ['mp3'],
  wav: ['wav'],
  flac: ['flac'],
  aac: ['aac'],
  m4a: ['m4a', 'mp4', 'm4b'],
  ogg: ['ogg', 'oga', 'ogx', 'opus'],
  opus: ['opus', 'ogg', 'oga'],
  wma: ['asf', 'wma'],
  aiff: ['aif'],

  pdf: ['pdf'],
  docx: ['docx', 'zip'],
  odt: ['odt', 'zip'],
  doc: ['cfb', 'doc'],
  xlsx: ['xlsx', 'zip'],
  ods: ['ods', 'zip'],
  xls: ['cfb', 'xls'],
  pptx: ['pptx', 'zip'],
  odp: ['odp', 'zip'],
  ppt: ['cfb', 'ppt'],
  epub: ['epub', 'zip'],
  mobi: ['mobi'],
  azw3: ['mobi', 'azw3'],

  zip: ['zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'jar', 'apk'],
  '7z': ['7z'],
  tar: ['tar'],
  'tar.gz': ['gz', 'tar.gz'],
  'tar.bz2': ['bz2', 'tar.bz2'],
  'tar.xz': ['xz', 'tar.xz'],
  rar: ['rar'],

  ttf: ['ttf'],
  otf: ['otf'],
  woff: ['woff'],
  woff2: ['woff2'],
};

/** Binary formats with no reliable signature. Their engines pin the decoder instead of probing. */
const SIGNATURE_OPTIONAL: ReadonlySet<FormatId> = new Set<FormatId>(['tga', 'mp3', 'mpg', 'aac']);

/** Text formats file-type may still label (XML-based ones). */
const TEXT_LABELS: readonly string[] = ['xml', 'svg', 'html', 'rtf', 'ics', 'vcf', 'json'];

const TEXT_SAMPLE = 64 * 1024;

async function looksLikeText(path: string): Promise<boolean> {
  const handle = await open(path, 'r');
  try {
    const buf = Buffer.alloc(TEXT_SAMPLE);
    const { bytesRead } = await handle.read(buf, 0, TEXT_SAMPLE, 0);
    return !buf.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}

/** Throws a UserError unless the file's bytes are consistent with the format its name claims. */
export async function assertContentMatches(path: string, claimed: FormatId): Promise<void> {
  const def = getFormat(claimed);
  const detected = (await fileTypeFromFile(path))?.ext;
  const mismatch = new UserError(
    `This file doesn\u2019t look like ${def.label}. Check the extension, or re-export it and try again.`,
    415,
  );

  if (def.text) {
    if (detected && !TEXT_LABELS.includes(detected)) throw mismatch;
    if (!(await looksLikeText(path))) {
      throw new UserError(`${def.label} files must be UTF-8 text.`, 415);
    }
    return;
  }

  if (!detected) {
    if (SIGNATURE_OPTIONAL.has(claimed)) return;
    throw mismatch;
  }
  const family = FAMILIES[claimed];
  if (!family?.includes(detected)) throw mismatch;
}
