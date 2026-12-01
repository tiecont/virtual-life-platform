/* global File, FormData, Request */
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
const coveragePath = path.join(repoRoot, 'config/mvp-asset-coverage.json');
const coverage = JSON.parse(await readFile(coveragePath, 'utf8'));

const slug = /^[a-z0-9][a-z0-9_-]{0,63}$/;

test('library.list discovers seeded nested creative assets and preserves meta', async () => {
  const library = createLibrary({ root: creativeRoot, env: {} });
  const result = await library.list();
  assert.equal(result.assets.length, coverage.counts.generationJobs);
  assert.ok(result.folders.includes('pets/pilot-rank-b'));
  assert.ok(result.folders.includes('pets/map-regular'));
  assert.ok(result.assets.every(asset => !asset.path.startsWith('pets/race-bases/')));
  assert.ok(result.folders.includes('maps'));
  assert.ok(result.folders.includes('audio'));
  assert.ok(result.folders.includes('video'));

  for (const asset of result.assets) {
    const segments = asset.path.split('/');
    assert.ok(segments.length >= 2 && segments.length <= 8, `Invalid path depth: ${asset.path}`);
    assert.ok(segments.every(segment => slug.test(segment)), `Invalid slug in path: ${asset.path}`);
    assert.ok(asset.name.length >= 1 && asset.name.length <= 200, `Invalid name length: ${asset.path}`);
    assert.ok(asset.prompt.length >= 700 && asset.prompt.length <= 25000, `Prompt too short/long: ${asset.path} (${asset.prompt.length})`);
    assert.ok(!asset.prompt.includes('AETHERIA ASSET ID'), `Forbidden ID prefix in ${asset.path}`);
    assert.ok(asset.meta && typeof asset.meta === 'object', `Missing meta in ${asset.path}`);

    for (const ref of asset.meta.references ?? []) {
      assert.match(ref.path, /^(artifacts|assets)\/[a-zA-Z0-9_./-]+$/);
      assert.ok(!ref.path.includes('..'));
      assert.ok(asset.prompt.includes(ref.path));
    }

    for (const hex of asset.meta.palette ?? []) {
      assert.match(hex, /^#[0-9a-fA-F]{6}$/);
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
    coveragePath,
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
    assert.equal(libRes.body.assets.length, coverage.counts.generationJobs);
    assert.equal(libRes.body.reuse.length, coverage.counts.reuseAssets);
    assert.ok(libRes.body.assets[0].meta);
    const exported = await getWithHost(port, '/api/export', '127.0.0.1:8769');
    assert.deepEqual(exported.body.requirements, coverage.requirements);
    assert.equal(exported.body.counts.unboundRequirements, 0);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('local media round trips, preserves originals and resets prior approval on revisions', async () => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'aetheria-dashboard-media-'));
  try {
    const transport = () => assert.fail('local actions must not send media to S3');
    const library = createLibrary({ root: sandbox, env: {}, transport });
    const fixture = 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/PrivateDuelAudio/';
    const clip = async name => new File([await readFile(path.join(repoRoot, name))], path.basename(name));
    const png = 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_mana.png';
    const files = [
      ['image', png, 'image/png'],
      ['audio', fixture + 'attack.ogg', 'audio/ogg'],
      ['video', 'assets/characters/icarus/white-gold-study/reduced-motion.mp4', 'video/mp4'],
    ];
    for (const [id, file, contentType] of files) {
      const { asset } = await library.create({ folder: '', id, name: id, prompt: 'fixture', file: await clip(file), provenance: 'fixture source' });
      assert.equal(asset.uploads[0].provenance, 'fixture source');
      assert.equal((await library.image(id)).contentType, contentType);
      const { asset: reviewed } = await library.review(id, { status: 'approved', note: 'checked', revision: asset.revision });
      assert.equal(reviewed.review.sha256, reviewed.image.sha256);
      assert.equal(reviewed.image.status, 'pending');
    }
    const { asset: prior } = await library.comment('audio', 'Keep the transient', (await library.list()).assets[0].revision);
    const { asset: replacement } = await library.update('audio', {
      name: 'audio', prompt: 'revised', revision: prior.revision, file: await clip(fixture + 'impact.ogg'),
    });
    assert.equal(replacement.review.status, 'pending');
    assert.equal(replacement.uploads.length, 2);
    assert.equal(replacement.ownerComments[0].text, 'Keep the transient');
    assert.notEqual(replacement.image.sha256, prior.image.sha256);
    assert.deepEqual(await readFile(path.join(sandbox, 'audio', prior.uploads[0].file)), await readFile(path.join(repoRoot, fixture + 'attack.ogg')));
    const mislabeled = new File([await readFile(path.join(repoRoot, fixture + 'attack.ogg'))], 'fake.mp4');
    await assert.rejects(library.create({ folder: '', id: 'wrong', name: 'wrong', prompt: 'fixture', file: mislabeled }), /khớp định dạng/);
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

test('reuse approval unlocks dependent prompts and reference playback supports ranges', async () => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'aetheria-dashboard-queue-'));
  const mediaRoot = path.join(repoRoot, 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/PrivateDuelAudio');
  const input = 'artifacts/test/attack.ogg';
  const manifestPath = path.join(sandbox, 'coverage.json');
  await writeFile(manifestPath, JSON.stringify({
    reuse: [{ id: 'reference/master', path: input, name: 'Master', status: 'reuse-review', kind: 'reuse' }],
    assets: [{ id: 'dependent', references: [{ path: input }], order: 1, dependsOn: ['reference/master'], status: 'required-generation', kind: 'generation' }],
  }));
  const local = createLibrary({ root: sandbox, env: {} });
  await local.create({ folder: '', id: 'dependent', name: 'Dependent', prompt: 'Attached exact master' });
  const origin = 'http://127.0.0.1:8769';
  const server = createDashboard({ root: sandbox, coveragePath: manifestPath, referenceRoots: { 'artifacts/test/': mediaRoot }, origin });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port;
    const request = (pathname, options = {}) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: pathname, ...options,
        headers: { Host: '127.0.0.1:8769', ...options.headers },
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end(options.body);
    });
    let listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.equal(listed.body.assets[0].productionState, 'blocked-dependency');
    const form = new FormData();
    form.set('revision', '');
    form.set('status', 'approved');
    const encoded = new Request(origin, { method: 'POST', body: form });
    const result = await request('/api/reuse-review?path=reference/master', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': encoded.headers.get('Content-Type') }, body: Buffer.from(await encoded.arrayBuffer()),
    });
    assert.equal(result.status, 200);
    assert.match(JSON.parse(result.body).asset.review.sha256, /^[0-9a-f]{64}$/);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.equal(listed.body.assets[0].productionState, 'ready');
    const range = await request('/api/reference?path=' + encodeURIComponent(input), { headers: { Range: 'bytes=0-3' } });
    assert.equal(range.status, 206);
    assert.equal(range.body.toString(), 'OggS');
    assert.equal((await request('/api/reference?path=artifacts/test/impact.ogg')).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(sandbox, { recursive: true, force: true });
  }
});
