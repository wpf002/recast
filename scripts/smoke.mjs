#!/usr/bin/env node
// End-to-end smoke test. Builds small sample files with the same tools the API
// uses, converts them through a running API, and checks what comes back.
//
//   pnpm dev            (in another terminal; raise RATE_LIMIT_UPLOADS_PER_MINUTE in .env first)
//   node scripts/smoke.mjs [http://localhost:4000]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PARALLEL_CASES = 4;
// Long enough for the interrupted conversion to end and try to record its result.
const DELETE_SETTLE_MS = 10_000;

const API = (process.argv[2] ?? 'http://localhost:4000').replace(/\/$/, '');
const dir = mkdtempSync(join(tmpdir(), 'recast-smoke-'));
const p = (name) => join(dir, name);
const sh = (cmd, args) => execFileSync(cmd, args, { cwd: dir, stdio: 'pipe' });
const attempt = (label, fn) => {
  try {
    fn();
    return true;
  } catch {
    console.log(`  (no sample for ${label})`);
    return false;
  }
};
const magick = (() => {
  try {
    sh('magick', ['-version']);
    return 'magick';
  } catch {
    return 'convert';
  }
})();

console.log(`Samples in ${dir}`);
writeFileSync(
  p('doc.md'),
  '# Recast\n\nA **smoke test** document.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n',
);
writeFileSync(p('table.csv'), 'name,qty,price\nwidget,4,2.5\ngadget,10,0.75\n');
writeFileSync(
  p('data.json'),
  JSON.stringify({
    items: [
      { id: 1, tag: 'a' },
      { id: 2, tag: 'b' },
    ],
  }),
);
writeFileSync(p('notes.txt'), 'Plain text.\nSecond line.\n');
writeFileSync(p('page.html'), '<!doctype html><title>t</title><h1>Hello</h1><p>World</p>');
writeFileSync(
  p('logo.svg'),
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#1b2a41"/><circle cx="100" cy="60" r="40" fill="#f26b21"/></svg>',
);
attempt('png', () => sh(magick, ['-size', '640x480', 'gradient:#f26b21-#1b2a41', 'photo.png']));
attempt('jpg', () => sh(magick, ['photo.png', 'photo.jpg']));
attempt('gif', () =>
  sh(magick, [
    '-delay',
    '20',
    '-size',
    '120x120',
    'xc:#f26b21',
    'xc:#1b2a41',
    'xc:white',
    'anim.gif',
  ]),
);
attempt('heic', () => {
  try {
    sh('sips', ['-s', 'format', 'heic', 'photo.png', '--out', 'photo.heic']);
  } catch {
    sh('python3', [
      '-c',
      'import pillow_heif; from PIL import Image; pillow_heif.register_heif_opener(); Image.open("photo.png").save("photo.heic")',
    ]);
  }
});
attempt('mp4', () =>
  sh('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc=duration=3:size=320x240:rate=24',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=3',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    'clip.mp4',
  ]),
);
attempt('wav', () =>
  sh('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2', 'tone.wav']),
);
attempt('mp3', () => sh('ffmpeg', ['-v', 'error', '-i', 'tone.wav', 'tone.mp3']));
attempt('docx', () => sh('pandoc', ['doc.md', '-o', 'doc.docx']));
attempt('epub', () => sh('pandoc', ['doc.md', '-o', 'book.epub', '--metadata', 'title=Smoke']));
attempt('zip', () => sh('zip', ['-q', 'bundle.zip', 'doc.md', 'table.csv', 'data.json']));
attempt('ttf', () => {
  const font = [
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  ].find(existsSync);
  if (!font) throw new Error('no font');
  writeFileSync(p('font.ttf'), readFileSync(font));
});
writeFileSync(
  p('playlist.mp4'),
  '#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\n/etc/passwd\n#EXT-X-ENDLIST\n',
);
if (existsSync(p('photo.png'))) writeFileSync(p('renamed.jpg'), readFileSync(p('photo.png')));

// [sample, target, options, expected]  expected: output extension, or an HTTP status for refusals
const CASES = [
  ['photo.heic', 'png'],
  ['photo.heic', 'jpg'],
  ['photo.png', 'webp'],
  ['photo.png', 'ico'],
  ['photo.png', 'pdf'],
  ['photo.jpg', 'jpg', { image: { quality: 40, width: 200 } }],
  ['anim.gif', 'webp'],
  ['anim.gif', 'mp4'],
  ['logo.svg', 'png', { image: { width: 800 } }],
  ['logo.svg', 'jpg'],
  ['logo.svg', 'pdf'],
  ['clip.mp4', 'webm'],
  ['clip.mp4', 'gif'],
  ['clip.mp4', 'mp3'],
  ['clip.mp4', 'mkv', { video: { resolution: '360', quality: 'small' } }],
  ['clip.mp4', 'mov'],
  ['clip.mp4', 'avi'],
  ['tone.mp3', 'wav'],
  ['tone.wav', 'flac'],
  ['tone.mp3', 'opus'],
  ['tone.wav', 'm4a', { audio: { bitrate: '96', channels: 'mono' } }],
  ['tone.wav', 'ogg'],
  ['tone.wav', 'aac'],
  ['doc.docx', 'pdf'],
  ['doc.docx', 'png'],
  ['doc.docx', 'md'],
  ['doc.docx', 'odt'],
  ['doc.docx', 'txt'],
  ['doc.docx', 'rtf'],
  ['doc.md', 'docx'],
  ['doc.md', 'pdf'],
  ['doc.md', 'html'],
  ['doc.md', 'epub'],
  ['page.html', 'pdf'],
  ['page.html', 'docx'],
  ['notes.txt', 'pdf'],
  ['notes.txt', 'docx'],
  ['table.csv', 'xlsx'],
  ['table.csv', 'json'],
  ['table.csv', 'pdf'],
  ['table.csv', 'tsv'],
  ['data.json', 'yaml'],
  ['data.json', 'xml'],
  ['data.json', 'csv'],
  ['data.json', 'toml'],
  ['data.json', 'xlsx'],
  ['book.epub', 'mobi'],
  ['book.epub', 'azw3'],
  ['book.epub', 'pdf'],
  ['book.epub', 'docx'],
  ['bundle.zip', 'tar.gz'],
  ['bundle.zip', '7z'],
  ['bundle.zip', 'tar.xz'],
  ['font.ttf', 'woff2'],
  ['font.ttf', 'woff'],
  // Refusals
  ['tone.mp3', 'xlsx', undefined, 422],
  ['playlist.mp4', 'mp3', undefined, 415],
  ['renamed.jpg', 'png', undefined, 415],
  ['photo.png', 'jpg', { image: { quality: 9000 } }, 400],
  ['photo.png', 'jpg', { image: { exec: 'id' } }, 400],
];

// Second-stage samples are produced by earlier conversions.
const CHAINED = [
  [
    'doc.docx',
    'pdf',
    'doc.pdf',
    [
      ['pdf', 'txt'],
      ['pdf', 'png', { render: { dpi: '72' } }],
      ['pdf', 'jpg'],
      ['pdf', 'svg'],
      ['pdf', 'docx'],
      ['pdf', 'html'],
    ],
  ],
  [
    'table.csv',
    'xlsx',
    'table.xlsx',
    [
      ['xlsx', 'csv'],
      ['xlsx', 'json'],
      ['xlsx', 'pdf'],
      ['xlsx', 'ods'],
    ],
  ],
  [
    'bundle.zip',
    'tar.gz',
    'bundle.tar.gz',
    [
      ['tar.gz', 'zip'],
      ['tar.gz', '7z'],
    ],
  ],
  [
    'font.ttf',
    'woff2',
    'font.woff2',
    [
      ['woff2', 'ttf'],
      ['woff2', 'otf', undefined, 'FAILED'],
    ],
  ],
  [
    'photo.png',
    'webp',
    'photo.webp',
    [
      ['webp', 'png'],
      ['webp', 'tiff'],
      ['webp', 'bmp'],
    ],
  ],
  [
    'clip.mp4',
    'webm',
    'clip.webm',
    [
      ['webm', 'mp4'],
      ['webm', 'mp3'],
    ],
  ],
];

async function convert(file, to, options) {
  const form = new FormData();
  form.set('to', to);
  if (options) form.set('options', JSON.stringify(options));
  form.set('file', new Blob([readFileSync(p(file))]), file);
  const res = await fetch(`${API}/v1/jobs`, { method: 'POST', body: form });
  if (res.status !== 201) return { http: res.status, message: (await res.json()).message };
  let job = await res.json();
  const deadline = Date.now() + 180_000;
  while ((job.status === 'QUEUED' || job.status === 'PROCESSING') && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 400));
    job = await (await fetch(`${API}/v1/jobs/${job.id}`)).json();
  }
  if (job.status !== 'DONE') return { job };
  const dl = await fetch(`${API}/v1/jobs/${job.id}/download`);
  return {
    job,
    bytes: Buffer.from(await dl.arrayBuffer()),
    disposition: dl.headers.get('content-disposition'),
  };
}

const startsWith =
  (...signature) =>
  (bytes) =>
    signature.every((byte, i) => bytes[i] === byte);
const hasText = (text, offset) => (bytes) =>
  bytes.subarray(offset, offset + text.length).toString('latin1') === text;
const isZip = hasText('PK', 0);
const isIsoMedia = hasText('ftyp', 4);
const isMatroska = startsWith(0x1a, 0x45, 0xdf, 0xa3);
const isOgg = hasText('OggS', 0);

// Leading bytes each binary result must have, keyed by output extension.
const SIGNATURES = {
  png: startsWith(0x89, 0x50, 0x4e, 0x47),
  jpg: startsWith(0xff, 0xd8, 0xff),
  webp: hasText('WEBP', 8),
  gif: hasText('GIF8', 0),
  ico: startsWith(0, 0, 1, 0),
  bmp: hasText('BM', 0),
  tiff: (bytes) => ['II', 'MM'].includes(bytes.subarray(0, 2).toString('latin1')),
  pdf: hasText('%PDF-', 0),
  mp4: isIsoMedia,
  mov: isIsoMedia,
  m4a: isIsoMedia,
  webm: isMatroska,
  mkv: isMatroska,
  avi: hasText('AVI ', 8),
  mp3: (bytes) => hasText('ID3', 0)(bytes) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0),
  wav: hasText('WAVE', 8),
  flac: hasText('fLaC', 0),
  ogg: isOgg,
  opus: isOgg,
  aac: (bytes) => bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0,
  docx: isZip,
  odt: isZip,
  xlsx: isZip,
  ods: isZip,
  epub: isZip,
  zip: isZip,
  '7z': hasText('7z', 0),
  'tar.gz': startsWith(0x1f, 0x8b),
  'tar.xz': startsWith(0xfd, 0x37, 0x7a, 0x58, 0x5a),
  mobi: hasText('BOOKMOBI', 60),
  azw3: hasText('BOOKMOBI', 60),
  ttf: startsWith(0, 1, 0, 0),
  woff: hasText('wOFF', 0),
  woff2: hasText('wOF2', 0),
};

let pass = 0,
  fail = 0,
  skipped = 0;
const missingEncoder = (to) =>
  Object.values(caps.limits).some((limit) => limit.noWrite.includes(to));

async function check(file, to, options, expected) {
  if (!existsSync(p(file))) {
    skipped += 1;
    return null;
  }
  const label = `${file} -> ${to}${options ? ' ' + JSON.stringify(options) : ''}`;
  const started = Date.now();
  const r = await convert(file, to, options);
  const ms = `${Date.now() - started}ms`.padStart(8);
  let ok, note;
  if (typeof expected === 'number') {
    ok = r.http === expected;
    note = `HTTP ${r.http} ${r.message ?? ''}`;
  } else if (expected === 'FAILED') {
    ok = r.job?.status === 'FAILED';
    note = `${r.job?.status}: ${r.job?.error}`;
  } else if (r.http === 422 && missingEncoder(to)) {
    skipped += 1;
    console.log(`SKIP           ${label.padEnd(58)} the local tools cannot write ${to}`);
    return null;
  } else if (r.http) {
    ok = false;
    note = `HTTP ${r.http} ${r.message}`;
  } else if (!r.bytes) {
    ok = false;
    note = `${r.job.status}: ${r.job.error}`;
  } else {
    const extension = Object.keys(SIGNATURES).find((ext) => r.job.outputName.endsWith(`.${ext}`));
    const wellFormed = !extension || SIGNATURES[extension](r.bytes);
    ok = r.bytes.length > 0 && wellFormed;
    note = `${r.job.outputName} (${r.bytes.length} bytes)${wellFormed ? '' : ' wrong signature'}`;
  }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${ms}  ${label.padEnd(58)} ${note}`);
  ok ? (pass += 1) : (fail += 1);
  return ok ? r : null;
}

const caps = await (await fetch(`${API}/v1/capabilities`)).json();
console.log(
  'Engines:',
  Object.entries(caps.engines)
    .map(([k, v]) => `${k}${v ? '' : ' (off)'}`)
    .join(', '),
  '\n',
);

async function runChain([file, to, saveAs, next]) {
  if (!existsSync(p(file))) {
    skipped += next.length;
    return;
  }
  const r = await check(file, to);
  if (!r) return;
  writeFileSync(p(saveAs), r.bytes);
  for (const [, target, options, expected] of next) await check(saveAs, target, options, expected);
}

async function checkDeleteWhileConverting() {
  if (!existsSync(p('doc.docx'))) {
    skipped += 1;
    return;
  }
  const form = new FormData();
  form.set('to', 'pdf');
  form.set('file', new Blob([readFileSync(p('doc.docx'))]), 'doc.docx');
  let job = await (await fetch(`${API}/v1/jobs`, { method: 'POST', body: form })).json();
  const url = `${API}/v1/jobs/${job.id}`;
  while (job.status === 'QUEUED') {
    await new Promise((r) => setTimeout(r, 100));
    job = await (await fetch(url)).json();
  }
  const seen = job.status;
  const removed = await fetch(url, { method: 'DELETE' });
  await new Promise((r) => setTimeout(r, DELETE_SETTLE_MS));
  job = await (await fetch(url)).json();
  const ok = seen === 'PROCESSING' && removed.status === 204 && job.status === 'EXPIRED';
  console.log(
    `${ok ? 'PASS' : 'FAIL'}           delete while converting: ${seen} -> HTTP ${removed.status} -> ${job.status} (${job.id})`,
  );
  ok ? (pass += 1) : (fail += 1);
}

const queue = [
  checkDeleteWhileConverting,
  ...CHAINED.map((chain) => () => runChain(chain)),
  ...CASES.map((testCase) => () => check(...testCase)),
];
await Promise.all(
  Array.from({ length: PARALLEL_CASES }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await next();
  }),
);

console.log(`\n${pass} passed, ${fail} failed, ${skipped} skipped`);
process.exit(fail ? 1 : 0);
