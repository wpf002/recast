import { mkdir, rename, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FormatId } from '@recast/formats';
import { repairDocxLayout } from '../lib/docx-layout';
import { firstTool, run } from '../lib/exec';
import type { Engine, ProbeResult, StepContext, StepResult } from './types';

type Family = 'writer' | 'calc' | 'impress';

const FAMILY: Partial<Record<FormatId, Family>> = {
  docx: 'writer',
  doc: 'writer',
  odt: 'writer',
  rtf: 'writer',
  txt: 'writer',
  html: 'writer',
  pdf: 'writer',
  xlsx: 'calc',
  xls: 'calc',
  ods: 'calc',
  csv: 'calc',
  tsv: 'calc',
  pptx: 'impress',
  ppt: 'impress',
  odp: 'impress',
};

/** LibreOffice export filter per document family and target, as "<ext>:<filter>[:<options>]". */
const EXPORT: Record<Family, Partial<Record<FormatId, string>>> = {
  writer: {
    pdf: 'pdf:writer_pdf_Export',
    docx: 'docx:MS Word 2007 XML',
    doc: 'doc:MS Word 97',
    odt: 'odt:writer8',
    rtf: 'rtf:Rich Text Format',
    html: 'html:HTML (StarWriter)',
  },
  calc: {
    pdf: 'pdf:calc_pdf_Export',
    xlsx: 'xlsx:Calc MS Excel 2007 XML',
    xls: 'xls:MS Excel 97',
    ods: 'ods:calc8',
    csv: 'csv:Text - txt - csv (StarCalc):44,34,76,1',
    tsv: 'csv:Text - txt - csv (StarCalc):9,34,76,1',
    html: 'html:HTML (StarCalc)',
  },
  impress: {
    pdf: 'pdf:impress_pdf_Export',
    pptx: 'pptx:Impress MS PowerPoint 2007 XML',
    ppt: 'ppt:MS PowerPoint 97',
    odp: 'odp:impress8',
  },
};

/** Import filters for inputs LibreOffice would otherwise open in the wrong component. */
const IMPORT: Partial<Record<FormatId, string>> = {
  html: 'HTML (StarWriter)',
  txt: 'Text (encoded):UTF8',
  csv: 'Text - txt - csv (StarCalc):44,34,76,1',
  tsv: 'Text - txt - csv (StarCalc):9,34,76,1',
  pdf: 'writer_pdf_import',
};

/**
 * Seeded into a throwaway profile for every run: macros never execute and
 * documents cannot pull in linked content from untrusted locations.
 */
const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Misc"><prop oor:name="FirstRun" oor:op="fuse"><value>false</value></prop></item>
</oor:items>
`;

const CANDIDATES = ['soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'];
let binary = 'soffice';

export const officeEngine: Engine = {
  id: 'office',

  async probe(scratchDir): Promise<ProbeResult> {
    const found = await firstTool(CANDIDATES, ['--version'], scratchDir);
    if (!found || !/LibreOffice/i.test(found.output)) return { available: false };
    binary = found.tool;
    return { available: true, detail: found.output.trim().split('\n')[0] };
  },

  async run(ctx: StepContext): Promise<StepResult> {
    const family = FAMILY[ctx.from];
    const spec = family && EXPORT[family][ctx.to];
    if (!family || !spec) throw new Error(`office engine cannot handle ${ctx.from} -> ${ctx.to}`);

    const profile = join(ctx.dir, 'profile');
    await mkdir(join(profile, 'user'), { recursive: true });
    await writeFile(join(profile, 'user', 'registrymodifications.xcu'), PROFILE, { mode: 0o600 });

    const outDir = join(ctx.dir, 'out');
    await mkdir(outDir);
    const args = [
      '--headless',
      '--norestore',
      '--nolockcheck',
      '--nodefault',
      '--nofirststartwizard',
      '--nologo',
      `-env:UserInstallation=${pathToFileURL(profile).href}`,
    ];
    const infilter = IMPORT[ctx.from];
    if (infilter) args.push(`--infilter=${infilter}`);
    args.push('--convert-to', spec, '--outdir', outDir, ctx.input);

    await run(binary, args, { cwd: ctx.dir, timeoutMs: ctx.timeoutMs });

    // LibreOffice exits 0 even when it produced nothing, so check for the file.
    const producedExt = spec.split(':')[0] as string;
    const produced = join(outDir, `input.${producedExt}`);
    await access(produced).catch(() => {
      throw new Error('LibreOffice produced no output');
    });
    const output = join(ctx.dir, `output.${ctx.to}`);
    await rename(produced, output);
    if (ctx.from === 'pdf' && ctx.to === 'docx') await repairDocxLayout(output);
    return { path: output, ext: ctx.to };
  },
};
