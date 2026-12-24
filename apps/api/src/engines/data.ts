import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import Papa from 'papaparse';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import type { FormatId } from '@recast/formats';
import { UserError } from '../lib/errors';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

/** These are parsed in memory, in process, so keep them modest. */
const MAX_BYTES = 64 * 1024 * 1024;

type Row = Record<string, unknown>;

const isPlainObject = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function parse(text: string, from: FormatId): unknown {
  switch (from) {
    case 'json':
      return JSON.parse(text);
    // maxAliasCount bounds alias expansion ("billion laughs").
    case 'yaml':
      return parseYaml(text, { maxAliasCount: 100 });
    case 'toml':
      return parseToml(text);
    case 'xml':
      // Entities are left unexpanded, and there is no DTD or external entity support at all.
      return new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@',
        processEntities: false,
      }).parse(text);
    case 'csv':
    case 'tsv': {
      const result = Papa.parse<Row>(text, {
        header: true,
        skipEmptyLines: 'greedy',
        dynamicTyping: true,
        delimiter: from === 'tsv' ? '\t' : ',',
      });
      return result.data;
    }
    default:
      throw new Error(`data engine cannot read ${from}`);
  }
}

/** Find the list of records in a value so it can become a table. */
function toRows(value: unknown): Row[] {
  let list: unknown = value;
  if (isPlainObject(value)) {
    const arrays = Object.values(value).filter(Array.isArray);
    list = arrays.length === 1 && Object.keys(value).length === 1 ? arrays[0] : [value];
  }
  if (!Array.isArray(list)) list = [{ value: list }];
  return (list as unknown[]).map((item) => {
    const row = isPlainObject(item) ? item : { value: item };
    return Object.fromEntries(
      Object.entries(row).map(([k, v]) => [
        k,
        typeof v === 'object' && v !== null ? JSON.stringify(v) : v,
      ]),
    );
  });
}

function serialize(value: unknown, to: FormatId): string {
  switch (to) {
    case 'json':
      return `${JSON.stringify(value, null, 2)}\n`;
    case 'yaml':
      return stringifyYaml(value);
    case 'toml':
      return stringifyToml(isPlainObject(value) ? value : { items: value });
    case 'xml': {
      const keys = isPlainObject(value) ? Object.keys(value) : [];
      const wrapped =
        keys.length === 1 && !Array.isArray((value as Row)[keys[0] as string])
          ? value
          : { root: Array.isArray(value) ? { item: value } : value };
      const body = new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@',
        format: true,
      }).build(wrapped) as string;
      return `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;
    }
    case 'csv':
    case 'tsv':
      return `${Papa.unparse(toRows(value), { delimiter: to === 'tsv' ? '\t' : ',', newline: '\n' })}\n`;
    default:
      throw new Error(`data engine cannot write ${to}`);
  }
}

export const dataEngine: Engine = {
  id: 'data',

  async probe(): Promise<ProbeResult> {
    return { available: true, detail: 'built in' };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    if ((await stat(ctx.input)).size > MAX_BYTES) {
      throw new UserError('Data files are limited to 64 MB.', 413);
    }
    const raw = await readFile(ctx.input, 'utf8');
    // Drop a leading byte-order mark; JSON.parse and friends choke on it.
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    let value: unknown;
    try {
      value = parse(text, ctx.from);
    } catch {
      throw new UserError(`This file isn’t valid ${ctx.from.toUpperCase()}.`);
    }
    let out: string;
    try {
      out = serialize(value, ctx.to);
    } catch {
      throw new UserError(`This data can’t be represented as ${ctx.to.toUpperCase()}.`);
    }
    const output = join(ctx.dir, `output.${ctx.to}`);
    await writeFile(output, out, { mode: 0o600 });
    return { path: output, ext: ctx.to };
  },
};
