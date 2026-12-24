import { readFile, writeFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const DOCUMENT_PART = 'word/document.xml';
const SHAPE = /<v:(shape|line) .*?<\/v:\1>/gs;
const FILLED_SHAPE =
  /<w:pict><v:shape [^>]*fillcolor="(#[0-9a-f]{6})" stroked="f"[^>]*margin-left:(-?[\d.]+)pt;margin-top:(-?[\d.]+)pt;width:([\d.]+)pt;height:([\d.]+)pt[^>]*>(?:<v:fill [^>]*\/>|<v:stroke [^>]*\/>|<w10:wrap [^>]*\/>)*<\/v:shape><\/w:pict>/g;
const MAX_DOT_PT = 3;
const MAX_DOT_GAP_PT = 6;
const MIN_DOTS_IN_RULE = 4;

interface Dot {
  start: number;
  end: number;
  color: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

function findDots(documentXml: string): Dot[] {
  return [...documentXml.matchAll(FILLED_SHAPE)]
    .map((match) => ({
      start: match.index,
      end: match.index + match[0].length,
      color: match[1] as string,
      left: Number(match[2]),
      top: Number(match[3]),
      width: Number(match[4]),
      height: Number(match[5]),
    }))
    .filter((dot) => dot.width <= MAX_DOT_PT && dot.height > 0 && dot.height <= MAX_DOT_PT);
}

function continuesRule(previous: Dot, dot: Dot): boolean {
  const gap = dot.left - previous.left - previous.width;
  return (
    dot.start === previous.end &&
    dot.color === previous.color &&
    dot.top === previous.top &&
    gap > 0 &&
    gap <= MAX_DOT_GAP_PT
  );
}

function dottedLine(first: Dot, second: Dot, last: Dot): string {
  const weight = first.height;
  const middle = (first.top + weight / 2).toFixed(2);
  const right = (last.left + last.width).toFixed(2);
  const dash = Math.max(1, Math.round(first.width / weight));
  const gap = Math.max(1, Math.round((second.left - first.left - first.width) / weight));
  return (
    `<w:pict><v:line from="${first.left}pt,${middle}pt" to="${right}pt,${middle}pt" ` +
    `style="position:absolute" strokecolor="${first.color}" strokeweight="${weight}pt">` +
    `<v:stroke dashstyle="${dash} ${gap}"/><w10:wrap type="none"/></v:line></w:pict>`
  );
}

/** Replace each horizontal run of dots with one dotted line. */
function mergeDottedRules(documentXml: string): string {
  const rules: Dot[][] = [];
  for (const dot of findDots(documentXml)) {
    const rule = rules.at(-1);
    const previous = rule?.at(-1);
    if (rule && previous && continuesRule(previous, dot)) rule.push(dot);
    else rules.push([dot]);
  }

  const pieces: string[] = [];
  let copiedTo = 0;
  for (const rule of rules) {
    const [first, second] = rule;
    const last = rule.at(-1);
    if (rule.length < MIN_DOTS_IN_RULE || !first || !second || !last) continue;
    pieces.push(documentXml.slice(copiedTo, first.start), dottedLine(first, second, last));
    copiedTo = last.end;
  }
  return pieces.join('') + documentXml.slice(copiedTo);
}

/**
 * Correct the page layout LibreOffice writes when it turns a PDF into DOCX.
 *
 * - Shaded backgrounds carry no stacking order, so they cover the text. Give
 *   them negative ones, first drawn furthest back.
 * - Each line sits in a box cut to its exact width, so a substitute font that
 *   runs slightly wider wraps the last word out of sight. Turn wrapping off.
 * - A dotted rule becomes one shape per dot, thousands on a page, and the file
 *   takes minutes to open. Draw each rule as a single dotted line.
 * - Every shape is set to push text around it, which moves text off its position
 *   on busy pages. Let them overlap.
 * - Positions are measured from the page edge but declared relative to the
 *   margin. Remove the margin so both mean the same place.
 */
export function repairPageLayout(documentXml: string): string {
  const merged = mergeDottedRules(documentXml);
  let layer = -(merged.match(SHAPE)?.length ?? 0) - 1;
  return merged
    .replace(SHAPE, (shape) => {
      if (shape.includes('<v:textbox')) return shape;
      layer += 1;
      return shape.replace('style="', `style="z-index:${layer};`);
    })
    .replaceAll('<wps:bodyPr wrap="square"', '<wps:bodyPr wrap="none"')
    .replaceAll('<wp:wrapSquare wrapText="bothSides"/>', '<wp:wrapNone/>')
    .replaceAll('<w10:wrap type="square"/>', '<w10:wrap type="none"/>')
    .replace(/<w:pgMar [^>]*>/g, (margins) =>
      margins.replace(/w:(left|right|top|bottom)="\d+"/g, 'w:$1="0"'),
    );
}

export async function repairDocxLayout(path: string): Promise<void> {
  const parts = unzipSync(await readFile(path));
  const documentPart = parts[DOCUMENT_PART];
  if (!documentPart) throw new Error('DOCX has no document part');
  parts[DOCUMENT_PART] = strToU8(repairPageLayout(strFromU8(documentPart)));
  await writeFile(path, zipSync(parts), { mode: 0o600 });
}
