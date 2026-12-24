import { FORMATS, type FormatId } from './catalog';
import { EDGES, type Edge, type EngineId, isSensiblePair } from './graph';

export interface Step {
  readonly engine: EngineId;
  readonly from: FormatId;
  readonly to: FormatId;
}

/** What the running API can actually do. The web app fetches this from /v1/capabilities. */
export interface Capabilities {
  readonly engines: Readonly<Record<EngineId, boolean>>;
  /** Formats a present engine still cannot read or write (depends on how the tool was built). */
  readonly limits: Readonly<
    Partial<Record<EngineId, { noRead: readonly FormatId[]; noWrite: readonly FormatId[] }>>
  >;
}

export const MAX_STEPS = 3;

function stepAllowed(edge: Edge, from: FormatId, to: FormatId, caps?: Capabilities): boolean {
  if (!caps) return true;
  if (!caps.engines[edge.engine]) return false;
  const limit = caps.limits[edge.engine];
  if (!limit) return true;
  return !limit.noRead.includes(from) && !limit.noWrite.includes(to);
}

interface Node {
  readonly format: FormatId;
  readonly steps: readonly Step[];
  readonly cost: number;
}

/**
 * Cheapest chain of engine steps from one format to another, or null.
 * Uniform-cost search bounded to MAX_STEPS. The graph is tiny, so no heap.
 */
export function planConversion(from: FormatId, to: FormatId, caps?: Capabilities): Step[] | null {
  if (!isSensiblePair(from, to)) return null;

  if (from === to) {
    const edge = EDGES.find(
      (e) => e.from.includes(from) && e.to.includes(to) && stepAllowed(e, from, to, caps),
    );
    return edge ? [{ engine: edge.engine, from, to }] : null;
  }

  const frontier: Node[] = [{ format: from, steps: [], cost: 0 }];
  const best = new Map<string, number>([[`${from}:0`, 0]]);

  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const node = frontier.shift() as Node;
    if (node.format === to) return [...node.steps];
    if (node.steps.length >= MAX_STEPS) continue;

    for (const edge of EDGES) {
      if (!edge.from.includes(node.format)) continue;
      for (const next of edge.to) {
        if (next === node.format || next === from) continue;
        if (!stepAllowed(edge, node.format, next, caps)) continue;
        // Never route through a lossy or approximate hop unless it is the destination.
        if (next !== to && !isGoodIntermediate(next)) continue;
        const cost = node.cost + edge.cost;
        const key = `${next}:${node.steps.length + 1}`;
        const known = best.get(key);
        if (known !== undefined && known <= cost) continue;
        best.set(key, cost);
        frontier.push({
          format: next,
          steps: [...node.steps, { engine: edge.engine, from: node.format, to: next }],
          cost,
        });
      }
    }
  }
  return null;
}

/** Formats that are safe to pass through on the way to something else. */
const INTERMEDIATES: ReadonlySet<FormatId> = new Set<FormatId>([
  'png',
  'pdf',
  'docx',
  'odt',
  'html',
  'epub',
  'csv',
  'json',
  'wav',
  'tar',
]);

function isGoodIntermediate(format: FormatId): boolean {
  return INTERMEDIATES.has(format);
}

/** Every format reachable from a source, in catalog order. */
export function targetsFor(from: FormatId, caps?: Capabilities): FormatId[] {
  const out: FormatId[] = [];
  for (const def of FORMATS) {
    if (planConversion(from, def.id, caps)) out.push(def.id);
  }
  return out;
}

/** Every format that can be converted into something. */
export function sourceFormats(caps?: Capabilities): FormatId[] {
  return FORMATS.map((d) => d.id).filter((id) => targetsFor(id, caps).length > 0);
}
