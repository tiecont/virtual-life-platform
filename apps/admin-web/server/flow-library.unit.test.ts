import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addFlowAsset, listFlowAssets, readFlowImage, syncFlowAsset, updateFlowAsset } from './flow-library';

const roots: string[] = [];
const sample = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jpT8AAAAASUVORK5CYII=',
  'base64',
);
const config = { title: 'Mầm Đèn concept', kind: 'pet', petName: 'Mầm Đèn', stage: 'concept', form: '1', rank: 'B' };
const intake = {
  originalName: 'mam-den.png',
  classification: config,
  source: {
    provider: 'Google Flow', model: 'Nano Banana 3',
    url: 'https://flow.google.com/project/demo/edit/qualified-image', prompt: 'Original lantern spirit.',
    referenceUrl: 'https://www.pinterest.com/pin/798544577726922552/',
  },
};
const localEnv = { NODE_ENV: 'test' } as const;
const env = {
  ...localEnv,
  S3_ENDPOINT: 'https://s3.example.test',
  S3_BUCKET: 'private-intake',
  S3_REGION: 'auto',
  S3_ACCESS_KEY_ID: 'example-key',
  S3_SECRET_ACCESS_KEY: 'example-secret',
};

async function temporaryRoot() {
  const dir = await mkdtemp(path.join(tmpdir(), 'aetheria-flow-library-'));
  roots.push(dir);
  return dir;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('local Google Flow library', () => {
  it('preserves the Google account index for multi-account project links', async () => {
    const root = await temporaryRoot();
    const url = 'https://flow.google.com/u/2/project/demo/edit/qualified-image';
    const { sha256 } = await addFlowAsset(root, sample, { ...intake, source: { ...intake.source, url } });
    expect((await readFlowImage(root, sha256))?.asset.source.url).toBe(url);
    await expect(addFlowAsset(root, sample, {
      ...intake, source: { ...intake.source, url: url.replace('/u/2/', '/u/other/') },
    })).rejects.toThrow('Google Flow');
  });

  it('persists the original, reference and custom Pet names, and skips duplicate bytes', async () => {
    const root = await temporaryRoot();
    const requests = await Promise.all([
      addFlowAsset(root, sample, intake),
      addFlowAsset(root, sample, { ...intake, originalName: 'another-name.png' }),
    ]);
    expect(requests.filter((result) => result.created)).toHaveLength(1);
    const [{ sha256 }] = requests;
    const listing = await listFlowAssets(root, localEnv);
    expect(listing.assets).toHaveLength(1);
    expect(listing.assets[0]).toMatchObject({ sha256, classification: config, storageSynced: false });
    expect(listing.assets[0]?.source.referenceUrl).toBe(intake.source.referenceUrl);
    expect(listing.pets).toEqual([{ name: 'Mầm Đèn', forms: ['1'] }]);
    expect(await readFlowImage(root, sha256)).toMatchObject({ bytes: sample, contentType: 'image/png' });
    await updateFlowAsset(root, sha256, { ...config, petName: ' Đèn Sương ', rank: ' A ', stage: 'clean-pass', theme: '  Tinh Thể  ' });
    expect((await listFlowAssets(root, localEnv)).assets[0]?.classification).toMatchObject({
      petName: 'Đèn Sương', rank: 'A', stage: 'clean-pass', theme: 'Tinh Thể',
    });
    expect((await readFlowImage(root, sha256))?.bytes).toEqual(sample);
  });

  it('tracks all three forms at the same rank and counts each form once', async () => {
    const root = await temporaryRoot();
    for (const [index, form] of ['1', '2', '3', '3'].entries()) {
      await addFlowAsset(root, Buffer.concat([sample, Buffer.from([index])]), {
        ...intake, classification: { ...config, form, rank: 'Huyền thoại' },
      });
    }
    const { assets, pets } = await listFlowAssets(root, localEnv);
    expect(pets).toEqual([{ name: 'Mầm Đèn', forms: ['1', '2', '3'] }]);
    expect(assets.map((asset) => asset.classification.rank)).toEqual(Array(4).fill('Huyền thoại'));
  });

  it('reads existing assignments without a catalog lookup or rewriting the original', async () => {
    const root = await temporaryRoot();
    const { sha256 } = await addFlowAsset(root, sample, intake);
    const file = path.join(root, '.asset-cache', 'intake', 'flow-library', sha256, 'asset.json');
    const raw = JSON.parse(await readFile(file, 'utf8'));
    delete raw.classification.petName;
    raw.classification.petKey = 'old-free-key';
    const legacy = JSON.stringify(raw);
    await writeFile(file, legacy);
    expect((await listFlowAssets(root, localEnv)).pets).toEqual([{ name: 'old-free-key', forms: ['1'] }]);
    expect(await readFile(file, 'utf8')).toBe(legacy);
    expect((await readFlowImage(root, sha256))?.bytes).toEqual(sample);
    await updateFlowAsset(root, sha256, { ...config, petName: 'Pet do tôi đặt' });
    expect(JSON.parse(await readFile(file, 'utf8')).classification).not.toHaveProperty('petKey');
  });

  it('rejects spoofed images and provenance, and requires a name for an assigned form', async () => {
    const root = await temporaryRoot();
    await expect(addFlowAsset(root, Buffer.from('<svg onload=alert(1)>'), intake)).rejects.toThrow('PNG');
    await expect(addFlowAsset(root, sample, {
      ...intake, source: { ...intake.source, url: 'https://flow.google.com.evil.test/project/a' },
    })).rejects.toThrow('Google Flow');
    await expect(addFlowAsset(root, sample, {
      ...intake, source: { ...intake.source, referenceUrl: 'javascript:alert(1)' },
    })).rejects.toThrow();
    await expect(addFlowAsset(root, sample, {
      ...intake, classification: { ...config, petName: null },
    })).rejects.toThrow('Nhập tên Pet');
    await expect(readFlowImage(root, '../other-file')).rejects.toThrow();
    expect((await listFlowAssets(root, localEnv)).assets).toEqual([]);
  });

  it('recovers a partial sync, verifies existing bytes via checksum metadata and updates classification revisions', async () => {
    const root = await temporaryRoot();
    const { sha256 } = await addFlowAsset(root, sample, intake);
    const stored = new Map<string, string>();
    let rejectManifest = true;
    const send = vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      expect(url).toContain('/private-intake/intake/flow-library/');
      expect(headers.get('authorization')).toContain('example-key/');
      expect(init.redirect).toBe('error');
      if (init.method === 'HEAD') {
        const value = stored.get(url);
        return new Response(null, value ? { headers: { 'x-amz-meta-sha256': value } } : { status: 404 });
      }
      expect(headers.get('if-none-match')).toBe('*');
      const bytes = init.body as Uint8Array;
      const hash = createHash('sha256').update(bytes).digest('hex');
      expect(headers.get('x-amz-meta-sha256')).toBe(hash);
      if (stored.has(url)) return new Response(null, { status: 412 });
      if (rejectManifest && url.endsWith('.json')) return new Response(null, { status: 503 });
      stored.set(url, hash);
      return new Response(null);
    });
    vi.stubGlobal('fetch', send);
    await expect(syncFlowAsset(root, sha256, env)).rejects.toThrow('HTTP 503');
    expect((await listFlowAssets(root, env)).assets[0]?.storageSynced).toBe(false);
    expect(stored.size).toBe(1);

    rejectManifest = false;
    await expect(syncFlowAsset(root, sha256, env)).resolves.toEqual({ alreadySynced: false });
    expect((await listFlowAssets(root, env)).assets[0]?.storageSynced).toBe(true);
    const calls = send.mock.calls.length;
    await expect(syncFlowAsset(root, sha256, env)).resolves.toEqual({ alreadySynced: true });
    expect(send).toHaveBeenCalledTimes(calls);

    await updateFlowAsset(root, sha256, { ...config, rank: 'S' });
    expect((await listFlowAssets(root, env)).assets[0]?.storageSynced).toBe(false);
    await syncFlowAsset(root, sha256, env);
    expect(stored.size).toBe(3);
    expect((await listFlowAssets(root, { ...env, S3_BUCKET: 'different' })).assets[0]?.storageSynced).toBe(false);
  });
});
