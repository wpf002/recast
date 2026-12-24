import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { measureArchive } from '../src/engines/archive';

const BLOCK = 512;
const dir = mkdtempSync(join(tmpdir(), 'recast-archive-'));

function tarEntry(name: string, size: number, owner: string): Buffer {
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100);
  header.write('0000644\0', 100);
  header.write('0000765\0', 108);
  header.write('0000024\0', 116);
  header.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  header.write('00000000000\0', 136);
  header.write('        ', 148);
  header.write('0', 156);
  header.write('ustar\u000000', 257);
  header.write(owner, 265, 32);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
  return Buffer.concat([header, Buffer.alloc(Math.ceil(size / BLOCK) * BLOCK)]);
}

function measure(fileName: string, entries: Buffer[]) {
  const input = join(dir, fileName);
  writeFileSync(input, Buffer.concat([...entries, Buffer.alloc(2 * BLOCK)]));
  return measureArchive({ input, dir, timeoutMs: 30_000 });
}

describe('measureArchive', () => {
  it('reads sizes when the stored owner name contains spaces', async () => {
    const result = await measure('owner.tar', [tarEntry('big.bin', 5000, 'a 1 1 1')]);
    expect(result).toEqual({ entries: 1, total: 5000 });
  });

  it('counts entries past the point where captured output is cut off', async () => {
    const fillerCount = 40_000;
    const filler = Array.from({ length: fillerCount }, (_, i) =>
      tarEntry(String(i).padStart(99, 'f'), 0, 'user'),
    );
    const result = await measure('long.tar', [...filler, tarEntry('last.bin', 7000, 'user')]);
    expect(result).toEqual({ entries: fillerCount + 1, total: 7000 });
  });
});
