import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createLibrary } from './library.mjs';
import { createDashboard } from './server.mjs';

const dashboardDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dashboardDir, '../..');
const creativeRoot = path.join(repoRoot, 'assets/creative');
const factoryRoot = path.join(repoRoot, 'artifacts/asset-factory');
const cssPath = path.join(dashboardDir, 'public/dashboard.css');

const slug = /^[a-z0-9][a-z0-9_-]{0,63}$/;

test('library.list discovers seeded nested creative assets and preserves meta', async () => {
  const library = createLibrary({ root: creativeRoot, env: {} });
  const result = await library.list();
  assert.ok(result.assets.length >= 343, `Expected >= 343 assets, got ${result.assets.length}`);
  assert.ok(result.folders.includes('pets/pilot-rank-b'));
  assert.ok(result.folders.includes('pets/map-regular'));
  assert.ok(result.folders.includes('pets/race-bases'));
  assert.ok(result.folders.includes('maps'));
  assert.ok(result.folders.includes('audio'));
  assert.ok(result.folders.includes('video'));

  const cssText = await readFile(cssPath, 'utf8');
  const cssSwatches = new Set([...cssText.matchAll(/\.swatch-([0-9a-f]{6})\b/g)].map(m => m[1]));

  for (const asset of result.assets) {
    const segments = asset.path.split('/');
    assert.ok(segments.length >= 2 && segments.length <= 8, `Invalid path depth: ${asset.path}`);
    assert.ok(segments.every(segment => slug.test(segment)), `Invalid slug in path: ${asset.path}`);
    assert.ok(asset.name.length >= 1 && asset.name.length <= 200, `Invalid name length: ${asset.path}`);
    assert.ok(asset.prompt.length >= 700 && asset.prompt.length <= 25000, `Prompt too short/long: ${asset.path} (${asset.prompt.length})`);
    assert.ok(!asset.prompt.includes('AETHERIA ASSET ID'), `Forbidden ID prefix in ${asset.path}`);
    assert.ok(asset.meta && typeof asset.meta === 'object', `Missing meta in ${asset.path}`);

    for (const ref of asset.meta.references ?? []) {
      assert.match(ref.path, /^01_REFERENCES\/[a-zA-Z0-9_./-]+$/);
      assert.ok(!ref.path.includes('..'));
      const onDisk = await readFile(path.join(factoryRoot, ref.path));
      assert.ok(onDisk.length > 0, `Empty reference file: ${ref.path}`);
    }

    for (const hex of asset.meta.palette ?? []) {
      assert.match(hex, /^#[0-9a-fA-F]{6}$/);
      assert.ok(cssSwatches.has(hex.slice(1).toLowerCase()), `Missing CSS class .swatch-${hex.slice(1).toLowerCase()} for ${asset.path}`);
    }
  }
});

test('library.update preserves meta and rejects stale revisions with 409', async () => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'aetheria-dashboard-test-'));
  try {
    const sampleDir = path.join(sandbox, 'brand/title-logo');
    await cp(path.join(creativeRoot, 'brand/title-logo'), sampleDir, { recursive: true });

    const library = createLibrary({ root: sandbox, env: {} });
    const initial = await library.list();
    assert.equal(initial.assets.length, 1);
    const asset = initial.assets[0];
    assert.ok(asset.meta?.palette?.length > 0);

    const updated = await library.update('brand/title-logo', {
      name: asset.name,
      prompt: asset.prompt + ' Verified update.',
      file: null,
      revision: asset.revision,
    });
    assert.deepEqual(updated.asset.meta, asset.meta);
    assert.notEqual(updated.asset.revision, asset.revision);

    await assert.rejects(
      () => library.update('brand/title-logo', {
        name: asset.name,
        prompt: asset.prompt,
        file: null,
        revision: asset.revision,
      }),
      error => error.status === 409,
    );
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

function getWithHost(port, pathname, host) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method: 'GET', headers: { Host: host } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('createDashboard enforces 127.0.0.1 Host header and serves /health and /api/library', async () => {
  const server = createDashboard({
    root: creativeRoot,
    archiveRoot: factoryRoot,
    origin: 'http://127.0.0.1:8769',
    env: {},
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();

    const badHost = await getWithHost(port, '/health', 'localhost:8769');
    assert.equal(badHost.status, 403);

    const health = await getWithHost(port, '/health', '127.0.0.1:8769');
    assert.equal(health.status, 200);
    assert.deepEqual(health.body, { ok: true });

    const libRes = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.equal(libRes.status, 200);
    assert.ok(libRes.body.assets.length >= 343);
    assert.ok(libRes.body.assets[0].meta);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
