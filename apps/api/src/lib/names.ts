import { stripExtension } from '@recast/formats';

const MAX_NAME = 180;

/**
 * Reduce an uploaded file name to something safe to display and to send back
 * in a download header. It is never used to build a path on disk.
 */
export function cleanDisplayName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim()
    .replace(/^\.+/, '');
  return (cleaned || 'file').slice(0, MAX_NAME);
}

export function outputNameFor(originalName: string, ext: string, suffix = ''): string {
  const stem =
    stripExtension(originalName).slice(0, MAX_NAME - ext.length - suffix.length - 1) || 'file';
  return `${stem}${suffix}.${ext}`;
}

/** RFC 6266 Content-Disposition with an ASCII fallback and a UTF-8 name. */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
