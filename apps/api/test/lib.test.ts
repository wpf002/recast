import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UserError } from '../src/lib/errors';
import { killRunningTools, run, ToolError } from '../src/lib/exec';
import { cleanDisplayName, contentDisposition, isUuid, outputNameFor } from '../src/lib/names';
import { assertContentMatches } from '../src/lib/sniff';
import { Storage } from '../src/lib/storage';
import { writeZip } from '../src/lib/zip';

const dir = mkdtempSync(join(tmpdir(), 'recast-test-'));
const file = (name: string, data: string | Buffer) => {
  const path = join(dir, name);
  writeFileSync(path, data);
  return path;
};

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('names', () => {
  it('strips paths, control characters, and leading dots', () => {
    expect(cleanDisplayName('../../etc/passwd.png')).toBe('passwd.png');
    expect(cleanDisplayName('C:\\Users\\me\\shot.png')).toBe('shot.png');
    expect(cleanDisplayName('a\u0000b\r\n.png')).toBe('ab.png');
    expect(cleanDisplayName('...hidden')).toBe('hidden');
    expect(cleanDisplayName('')).toBe('file');
    expect(cleanDisplayName('x'.repeat(500)).length).toBeLessThanOrEqual(180);
  });

  it('builds download names and headers that cannot break out', () => {
    expect(outputNameFor('report.final.docx', 'pdf')).toBe('report.final.pdf');
    expect(outputNameFor('scan.pdf', 'zip', '-png')).toBe('scan-png.zip');
    const header = contentDisposition('a"b\r\nSet-Cookie: x=1.png');
    expect(header).not.toMatch(/[\r\n]/);
    expect(header.match(/"/g)).toHaveLength(2);
    expect(contentDisposition('r\u00e9sum\u00e9.pdf')).toContain(
      "filename*=UTF-8''r%C3%A9sum%C3%A9.pdf",
    );
  });

  it('accepts only real UUIDs', () => {
    expect(isUuid('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b')).toBe(true);
    expect(isUuid('../../etc')).toBe(false);
    expect(isUuid('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b/..')).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe('storage', () => {
  const storage = new Storage(dir);
  it('refuses ids and extensions that could leave the data directory', () => {
    expect(() => storage.jobDir('../x')).toThrow();
    expect(() => storage.inputPath('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b', '../../x')).toThrow();
    expect(() => storage.outputPath('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b', 'png/..')).toThrow();
    expect(storage.inputPath('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b', 'tar.gz')).toBe(
      join(dir, 'jobs', '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b', 'input.tar.gz'),
    );
  });
});

describe('content sniffing', () => {
  it('accepts a file whose bytes match its name', async () => {
    await expect(assertContentMatches(file('ok.png', PNG), 'png')).resolves.toBeUndefined();
    await expect(
      assertContentMatches(file('ok.csv', 'a,b\n1,2\n'), 'csv'),
    ).resolves.toBeUndefined();
  });

  it('rejects a file dressed up as another format', async () => {
    await expect(assertContentMatches(file('fake.jpg', PNG), 'jpg')).rejects.toBeInstanceOf(
      UserError,
    );
    await expect(
      assertContentMatches(file('fake.mp4', '#EXTM3U\n/etc/passwd\n'), 'mp4'),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      assertContentMatches(file('fake.docx', 'plain text'), 'docx'),
    ).rejects.toBeInstanceOf(UserError);
    await expect(assertContentMatches(file('fake.csv', PNG), 'csv')).rejects.toBeInstanceOf(
      UserError,
    );
    await expect(assertContentMatches(file('fake.tga', PNG), 'tga')).rejects.toBeInstanceOf(
      UserError,
    );
  });
});

describe('zip writer', () => {
  it('produces an archive standard tools can read', async () => {
    const a = file('a.txt', 'alpha\n'.repeat(100));
    const b = file('b.bin', PNG);
    const zip = join(dir, 'out.zip');
    await writeZip(zip, [
      { name: 'page-001.txt', path: a },
      { name: 'page-002.png', path: b },
    ]);
    const listing = execFileSync('python3', [
      '-c',
      'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), sorted(z.namelist()))',
      zip,
    ]).toString();
    expect(listing.trim()).toBe("None ['page-001.txt', 'page-002.png']");
  });
});

describe('killRunningTools', () => {
  it('ends a tool that is still running', async () => {
    const sleeping = run('sleep', ['30'], { cwd: dir, timeoutMs: 60_000 });
    killRunningTools();
    await expect(sleeping).rejects.toBeInstanceOf(ToolError);
  });
});
