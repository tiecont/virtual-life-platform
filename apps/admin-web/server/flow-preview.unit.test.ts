import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { addFlowAsset, readFlowImage } from './flow-library';
import { readFlowPreview } from './flow-preview';
import { readInBatches } from './local-read';

it('provides a bounded preview, preserving and rechecking the original even on a cache hit', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'flow-preview-'));
  try {
    const bytes = await sharp({
      create: { width: 1200, height: 600, channels: 4, background: '#123456' },
    })
      .png()
      .toBuffer();
    const { sha256 } = await addFlowAsset(root, bytes, {
      originalName: 'fixture.png',
      classification: { title: 'Test', kind: 'pet', petName: 'Test', stage: 'concept', form: '1', rank: 'B' },
      source: {
        provider: 'Google Flow',
        model: 'Test',
        prompt: 'Preview fixture',
        url: 'https://flow.google.com/project/example',
      },
    });
    const [first, second] = await Promise.all([readFlowPreview(root, sha256), readFlowPreview(root, sha256)]);
    expect(first?.contentType).toBe('image/webp');
    expect(second?.bytes).toBe(first?.bytes);
    expect(await sharp(first!.bytes).metadata()).toMatchObject({ width: 520, height: 260, format: 'webp' });
    expect((await readFlowImage(root, sha256))?.bytes).toEqual(bytes);
    await writeFile(
      path.join(root, '.asset-cache', 'intake', 'flow-library', sha256, 'original.png'),
      Buffer.alloc(bytes.length),
    );
    await expect(readFlowPreview(root, sha256)).rejects.toThrow('SHA-256');
    expect(await readFlowPreview(root, '0'.repeat(64))).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('bounds simultaneous local reads and fails on malformed entries', async () => {
  let active = 0;
  let peak = 0;
  const result = await readInBatches([3, 2, 1], 2, async (value) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return value;
  });
  expect(peak).toBe(2);
  expect(result).toEqual([3, 2, 1]);
  await expect(readInBatches([1], 0, async (n) => n)).rejects.toThrow(RangeError);
  await expect(
    readInBatches([1], 1, async () => {
      throw Error('invalid');
    }),
  ).rejects.toThrow('invalid');
});
