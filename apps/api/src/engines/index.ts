import { mkdir } from 'node:fs/promises';
import { ENGINE_IDS, type Capabilities, type EngineId, type FormatId } from '@recast/formats';
import { archiveEngine } from './archive';
import { dataEngine } from './data';
import { ebookEngine } from './ebook';
import { fontEngine } from './font';
import { imageEngine } from './image';
import { markupEngine } from './markup';
import { audioEngine, videoEngine } from './media';
import { officeEngine } from './office';
import { pdfEngine } from './pdf';
import { svgEngine } from './svg';
import type { Engine } from './types';

export const ENGINES: Readonly<Record<EngineId, Engine>> = {
  image: imageEngine,
  svg: svgEngine,
  video: videoEngine,
  audio: audioEngine,
  office: officeEngine,
  markup: markupEngine,
  pdf: pdfEngine,
  ebook: ebookEngine,
  archive: archiveEngine,
  data: dataEngine,
  font: fontEngine,
};

export interface ProbeReport {
  capabilities: Capabilities;
  details: Record<EngineId, string>;
}

/** Ask every engine what it can do on this machine. */
export async function probeEngines(scratchDir: string): Promise<ProbeReport> {
  await mkdir(scratchDir, { recursive: true, mode: 0o700 });
  const engines = {} as Record<EngineId, boolean>;
  const limits: Partial<Record<EngineId, { noRead: FormatId[]; noWrite: FormatId[] }>> = {};
  const details = {} as Record<EngineId, string>;

  await Promise.all(
    ENGINE_IDS.map(async (id) => {
      try {
        const result = await ENGINES[id].probe(scratchDir);
        engines[id] = result.available;
        details[id] = result.available ? (result.detail ?? 'ok') : (result.detail ?? 'not found');
        if (result.available && (result.noRead?.length || result.noWrite?.length)) {
          limits[id] = { noRead: result.noRead ?? [], noWrite: result.noWrite ?? [] };
        }
      } catch (err) {
        engines[id] = false;
        details[id] = `probe failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    }),
  );
  return { capabilities: { engines, limits }, details };
}
