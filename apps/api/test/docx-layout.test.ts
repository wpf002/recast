import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { repairDocxLayout, repairPageLayout } from '../src/lib/docx-layout';

const fill = (id: string) => `<v:shape id="${id}" style="position:absolute"><v:fill/></v:shape>`;
const label = '<v:shape id="t" style="position:absolute"><v:textbox>Hi</v:textbox></v:shape>';

describe('repairPageLayout', () => {
  it('puts backgrounds behind text in the order they were drawn', () => {
    const repaired = repairPageLayout(`${fill('a')}${label}${fill('b')}`);
    const layers = [...repaired.matchAll(/z-index:(-?\d+)/g)].map((match) => Number(match[1]));
    expect(layers).toHaveLength(2);
    expect(layers[0]).toBeLessThan(layers[1] as number);
    expect(layers[1]).toBeLessThan(0);
    expect(repaired).toContain(label);
  });

  it('draws a row of dots as one dotted line and leaves other shapes alone', () => {
    const square = (left: number, top: number, size = 0.7) =>
      `<w:pict><v:shape id="s" fillcolor="#d8d0c3" stroked="f" style="position:absolute;margin-left:${left}pt;margin-top:${top}pt;width:${size}pt;height:${size}pt"><v:fill type="solid"/></v:shape></w:pict>`;
    const row = (top: number) => [84, 85.5, 87, 88.5].map((left) => square(left, top)).join('');

    const repaired = repairPageLayout(`${row(10)}${row(30)}${square(84, 50)}${square(84, 60, 20)}`);
    expect(repaired.match(/<v:line /g)).toHaveLength(2);
    expect(repaired.match(/<v:shape /g)).toHaveLength(2);
    expect(repaired).toContain('from="84pt,10.35pt" to="89.20pt,10.35pt"');
    expect(repaired).toContain('dashstyle="1 1"');
  });

  it('stops shapes from pushing text around', () => {
    expect(repairPageLayout('<wp:wrapSquare wrapText="bothSides"/><w10:wrap type="square"/>')).toBe(
      '<wp:wrapNone/><w10:wrap type="none"/>',
    );
  });

  it('turns off line wrapping and removes the page margin', () => {
    expect(repairPageLayout('<wps:bodyPr wrap="square" lIns="0"/>')).toBe(
      '<wps:bodyPr wrap="none" lIns="0"/>',
    );
    expect(repairPageLayout('<w:pgMar w:left="567" w:top="567" w:header="0"/>')).toBe(
      '<w:pgMar w:left="0" w:top="0" w:header="0"/>',
    );
  });
});

describe('repairDocxLayout', () => {
  it('rewrites the document and keeps every other part', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'recast-docx-')), 'a.docx');
    writeFileSync(
      path,
      zipSync({ 'word/document.xml': strToU8(fill('a')), 'word/styles.xml': strToU8('<s/>') }),
    );
    await repairDocxLayout(path);
    const parts = unzipSync(readFileSync(path));
    expect(strFromU8(parts['word/document.xml'] as Uint8Array)).toContain('z-index:-1;');
    expect(strFromU8(parts['word/styles.xml'] as Uint8Array)).toBe('<s/>');
  });
});
