import { isFormatId, type FormatId } from './catalog';

/** "/heic-to-png" style slugs. Format ids never contain "-to-". */
export function pairSlug(from: FormatId, to: FormatId): string {
  return `${from}-to-${to}`;
}

export function parsePairSlug(slug: string): { from: FormatId; to: FormatId } | null {
  const parts = slug.toLowerCase().split('-to-');
  if (parts.length !== 2) return null;
  const [from, to] = parts;
  if (!isFormatId(from) || !isFormatId(to)) return null;
  return { from, to };
}
