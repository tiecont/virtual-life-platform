/* global File, FormData, Request */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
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
  assert.equal(result.assets.length, coverage.counts.catalogJobs);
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
    const brief = asset.baselinePrompt ?? asset.prompt;
    if (asset.meta?.productionStatus === 'blocked-missing-gallery-identity') {
      assert.ok(brief.includes('review-all.html'));
      assert.equal(asset.meta.provider, null);
      assert.deepEqual(asset.meta.references, []);
    } else {
      assert.ok(brief.length >= 700 && brief.length <= 25000, `Invalid catalog prompt length: ${asset.path} (${brief.length})`);
    }
    assert.ok(!asset.prompt.includes('AETHERIA ASSET ID'), `Forbidden ID prefix in ${asset.path}`);
    assert.ok(asset.meta && typeof asset.meta === 'object', `Missing meta in ${asset.path}`);

    for (const [index, ref] of (asset.meta.references ?? []).entries()) {
      assert.match(ref.path, /^(artifacts|assets)\/[a-zA-Z0-9_./-]+$/);
      assert.ok(!ref.path.includes('..'));
      if (asset.meta.saberManual) {
        assert.ok(brief.includes('Reference ' + (index + 1) + ':'), asset.path);
        assert.ok(!brief.includes(ref.path), asset.path);
      } else {
        assert.ok(brief.includes(ref.path), asset.path);
      }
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

test('compiler refreshes the baseline while keeping owner overrides, uploads and decisions', async () => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'aetheria-catalog-owner-'));
  const relative = 'vfx/water-combat-kit';
  const file = 'assets/creative/' + relative + '/asset.json';
  const exec = promisify(execFile);
  try {
    for (const source of ['assets/creative', 'specs/pet-arena', 'config/gameplay', 'config/mvp-asset-coverage.json',
      'scripts/creative-catalog.mjs', 'scripts/saber-manual-catalog.mjs', 'scripts/media/assets-s3.mjs', 'apps/asset-dashboard/library.mjs']) {
      await mkdir(path.dirname(path.join(sandbox, source)), { recursive: true });
      await cp(path.join(repoRoot, source), path.join(sandbox, source), { recursive: true });
    }
    const local = createLibrary({ root: path.join(sandbox, 'assets/creative'), env: {} });
    const recordFile = path.join(sandbox, file);
    const baseline = JSON.parse(await readFile(recordFile, 'utf8'));
    const fixture = await readFile(path.join(repoRoot, 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_mana.png'));
    const prompt = 'Owner revised prompt for Water.';
    const { asset } = await local.update(relative, { name: baseline.name, prompt, revision: baseline.revision, file: new File([fixture], 'candidate.png') });
    await local.review(relative, { status: 'approved', revision: asset.revision, note: 'Preserve this decision' });
    const approved = JSON.parse(await readFile(recordFile, 'utf8'));
    await exec(process.execPath, [path.join(sandbox, 'scripts/creative-catalog.mjs'), '--check']);

    // Simulate an incoming catalog change, independent of the owner override.
    const compilerPath = path.join(sandbox, 'scripts/creative-catalog.mjs');
    const compiler = await readFile(compilerPath, 'utf8');
    await writeFile(compilerPath, compiler.replace('three pearl droplets spiraling inward', 'four pearl droplets spiraling inward'));
    await exec(process.execPath, [compilerPath]);
    await exec(process.execPath, [compilerPath, '--check']);
    const updated = JSON.parse(await readFile(recordFile, 'utf8'));
    assert.equal(updated.prompt, prompt);
    assert.match(updated.baselinePrompt, /four pearl droplets/);
    assert.deepEqual(updated.uploads, approved.uploads);
    assert.deepEqual(updated.review, approved.review);
    assert.equal(updated.revisionHistory.at(-1).revision, approved.revision);
    const snapshot = JSON.parse(await local.revision(relative, approved.revision));
    assert.equal(snapshot.baselinePrompt, baseline.prompt);
    assert.equal(snapshot.prompt, prompt);
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

function requestWithHost(port, pathname, host, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: { ...headers, Host: host } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function getWithHost(port, pathname, host) {
  const result = await requestWithHost(port, pathname, host);
  return { status: result.status, body: JSON.parse(result.body.toString('utf8')) };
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
    assert.equal(libRes.body.assets.length, coverage.counts.catalogJobs);
    assert.equal(libRes.body.reuse.length, coverage.counts.reuseAssets);
    assert.ok(libRes.body.assets[0].meta);
    const exported = await getWithHost(port, '/api/export', '127.0.0.1:8769');
    assert.deepEqual(exported.body.requirements, coverage.requirements);
    assert.equal(exported.body.counts.unboundRequirements, 0);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('dashboard serves only the four allowlisted read-only documents at their canonical bytes', async () => {
  const archiveRoot = await mkdtemp(path.join(tmpdir(), 'aetheria-dashboard-docs-'));
  const archiveDir = path.join(archiveRoot, '00_ART_BIBLE');
  const bible = path.join(archiveDir, 'art-bible.md');
  const host = '127.0.0.1:8769';
  const server = createDashboard({ root: creativeRoot, archiveRoot, coveragePath, origin: 'http://' + host, env: {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const request = (url, method) => requestWithHost(port, url, host, { method });
    await mkdir(archiveDir);
    await writeFile(bible, '# Hướng dẫn mỹ thuật\n<script>document.body.textContent = "unsafe";</script>\n');
    const routes = [
      ['/docs/creative-catalog', path.join(repoRoot, 'specs/pet-arena/mvp-creative-catalog.md'), 'text/plain; charset=utf-8'],
      ['/docs/development-plan', path.join(repoRoot, 'config/development-plan.json'), 'application/json; charset=utf-8'],
      ['/docs/execution', path.join(repoRoot, 'specs/engineering/execution.md'), 'text/plain; charset=utf-8'],
      ['/docs/art-bible', bible, 'text/plain; charset=utf-8'],
    ];
    for (const [url, file, contentType] of routes) {
      const result = await request(url + '?path=ignored');
      const bytes = await readFile(file);
      assert.equal(result.status, 200);
      assert.equal(result.headers['content-type'], contentType);
      assert.equal(result.headers['x-content-type-options'], 'nosniff');
      assert.equal(result.headers['cache-control'], 'no-store');
      assert.deepEqual(result.body, bytes);
      const head = await request(url, 'HEAD');
      assert.equal(head.status, 200);
      assert.equal(Number(head.headers['content-length']), bytes.length);
      assert.equal(head.body.length, 0);
    }

    const root = await request('/?asset=ui%2Fcombat-skill-cards');
    assert.equal(root.status, 200);
    for (const [url] of routes) assert.ok(root.body.toString('utf8').includes('href="' + url + '"'));
    assert.equal((await request('/docs/art-bible', 'POST')).status, 405);
    assert.equal((await request('/docs/00_ART_BIBLE/art-bible.md')).status, 404);
    assert.equal((await request('/archive/00_ART_BIBLE/art-bible.md')).status, 404);
    const legacyQueue = await request('/archive/14_REVIEW/production.html');
    assert.equal(legacyQueue.status, 302);
    assert.equal(legacyQueue.headers.location, '/');
    assert.equal((await request('/archive/03_PROMPTS/manual/catalog.json')).status, 404);
    assert.equal((await request('/archive/01_REFERENCES/current-portraits/cinder-terraces-warden.png')).status, 404);
    assert.equal((await requestWithHost(port, '/docs/art-bible', 'localhost:8769')).status, 403);
    await rm(bible);
    assert.equal((await request('/docs/art-bible')).status, 404);
    const other = path.join(archiveDir, 'other.md');
    await writeFile(other, 'Unlisted material');
    await symlink(other, bible);
    assert.equal((await request('/docs/art-bible')).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(archiveRoot, { recursive: true, force: true });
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
      assert.equal(asset.uploads[0].provider, null);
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

test('upload provider describes the actual file and leaves catalog metadata and prior uploads intact', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'aetheria-dashboard-upload-provider-'));
  const assetPath = 'ui/combat-skill-cards';
  const recordPath = path.join(root, assetPath, 'asset.json');
  const host = '127.0.0.1:8769';
  const origin = 'http://' + host;
  const server = createDashboard({ root, origin, env: {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await mkdir(path.dirname(recordPath), { recursive: true });
    await cp(path.join(creativeRoot, assetPath, 'asset.json'), recordPath);
    const seed = JSON.parse(await readFile(recordPath, 'utf8'));
    assert.equal(seed.meta.provider, 'Gemini Image');
    const png = await readFile(path.join(repoRoot,
      'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_mana.png'));
    const file = () => new File([png], 'master.png', { type: 'image/png' });
    const route = '/api/asset?path=' + encodeURIComponent(assetPath);
    const post = async fields => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      const encoded = new Request(origin, { method: 'POST', body: form });
      return requestWithHost(server.address().port, route, host, {
        method: 'POST', headers: { Origin: origin, 'Content-Type': encoded.headers.get('Content-Type') },
        body: Buffer.from(await encoded.arrayBuffer()),
      });
    };
    const common = { name: seed.name, prompt: seed.prompt };
    for (const actualProvider of ['x'.repeat(121), file()]) {
      const invalid = await post({ ...common, revision: seed.revision, image: file(), actualProvider });
      assert.equal(invalid.status, 400);
      assert.match(JSON.parse(invalid.body).error, /Nhà cung cấp thực tế/);
    }
    const uploaded = await post({ ...common, revision: seed.revision, image: file(),
      actualProvider: '  Meshy  ', provenance: 'Meshy task receipt' });
    assert.equal(uploaded.status, 200);
    const first = JSON.parse(uploaded.body).asset;
    assert.deepEqual(first.uploads.slice(0, -1), seed.uploads ?? []);
    assert.equal(first.uploads.at(-1).provider, 'Meshy');
    assert.equal(first.uploads.at(-1).provenance, 'Meshy task receipt');
    assert.deepEqual(first.meta, seed.meta);
    assert.equal(first.prompt, seed.prompt);

    const revisedPrompt = seed.prompt + '\n\nRevised draft.\nKeep this line too.';
    const edited = await post({ ...common, revision: first.revision, prompt: revisedPrompt,
      actualProvider: 'Unused provider', provenance: 'Unused receipt' });
    assert.equal(edited.status, 200);
    const draft = JSON.parse(edited.body).asset;
    assert.deepEqual(draft.uploads, first.uploads);
    assert.deepEqual(draft.meta, seed.meta);
    assert.equal(draft.prompt, revisedPrompt);
    assert.equal(draft.baselinePrompt, seed.baselinePrompt ?? seed.prompt);

    const digest = value => createHash('sha256').update(value).digest('hex');
    const inputVersions = { promptSha256: digest(draft.prompt), catalogPromptSha256: digest(draft.baselinePrompt), references: [] };
    const fallback = await post({ name: draft.name, prompt: draft.prompt, revision: draft.revision,
      image: file(), inputVersions: JSON.stringify(inputVersions) });
    assert.equal(fallback.status, 200);
    const second = JSON.parse(fallback.body).asset;
    assert.deepEqual(second.uploads.slice(0, -1), first.uploads);
    assert.equal(second.uploads.at(-1).provider, 'Gemini Image');
    assert.equal(second.prompt, draft.prompt);
    assert.equal(second.uploads.at(-1).promptSha256, inputVersions.promptSha256);
    assert.deepEqual(second.uploads.at(-1).inputVersions, inputVersions);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test('approved dependency hashes bind derivatives and same-size replacement makes approval stale', async () => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'aetheria-dashboard-queue-'));
  const mediaRoot = path.join(sandbox, 'references');
  await mkdir(mediaRoot);
  const input = 'artifacts/test/attack.ogg';
  const inputPath = path.join(mediaRoot, 'attack.ogg');
  const fixture = await readFile(path.join(repoRoot, 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/PrivateDuelAudio/attack.ogg'));
  const stamp = new Date('2026-01-01T00:00:00Z');
  await writeFile(inputPath, fixture);
  await utimes(inputPath, stamp, stamp);
  const manifestPath = path.join(sandbox, 'coverage.json');
  await writeFile(manifestPath, JSON.stringify({
    reuse: [{ id: 'reference/master', path: input, name: 'Master', status: 'reuse-review', kind: 'reuse' }],
    assets: [{ id: 'dependent', references: [{ path: input, assetId: 'reference/master' }], order: 1, dependsOn: ['reference/master'], status: 'required-generation', kind: 'generation' }],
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
    const post = async (route, fields) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      const encoded = new Request(origin, { method: 'POST', body: form });
      return request(route, {
        method: 'POST', headers: { Origin: origin, 'Content-Type': encoded.headers.get('Content-Type') },
        body: Buffer.from(await encoded.arrayBuffer()),
      });
    };
    const result = await post('/api/reuse-review?path=reference/master', { revision: '', status: 'approved' });
    assert.equal(result.status, 200);
    const master = JSON.parse(result.body).asset;
    assert.match(master.review.sha256, /^[0-9a-f]{64}$/);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    const derivative = listed.body.assets[0];
    assert.equal(derivative.productionState, 'ready');
    assert.equal(derivative.inputVersions.references[0].sha256, master.review.sha256);
    const upload = await post('/api/asset?path=dependent', { revision: derivative.revision, name: derivative.name,
      prompt: derivative.prompt, inputVersions: JSON.stringify(derivative.inputVersions), image: new File([fixture], 'clip.ogg') });
    assert.equal(upload.status, 200);
    const submitted = JSON.parse(upload.body).asset;
    const reviewed = await post('/api/review?path=dependent', { revision: submitted.revision, status: 'approved' });
    assert.equal(reviewed.status, 200);
    const exactApproval = JSON.parse(reviewed.body).asset;
    assert.deepEqual(exactApproval.review.inputVersions, derivative.inputVersions);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.equal(listed.body.assets[0].productionState, 'approved');
    const range = await request('/api/reference?path=' + encodeURIComponent(input), { headers: { Range: 'bytes=0-3' } });
    assert.equal(range.status, 206);
    assert.equal(range.body.toString(), 'OggS');
    assert.equal((await request('/api/reference?path=artifacts/test/impact.ogg')).status, 404);

    const changed = Buffer.from(fixture);
    changed[changed.length - 1] ^= 1;
    await writeFile(inputPath, changed);
    await utimes(inputPath, stamp, stamp);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.equal(listed.body.reuse[0].sourceChanged, true);
    assert.equal(listed.body.reuse[0].review.status, 'pending');
    assert.equal(listed.body.assets[0].productionState, 'stale-dependency');
    assert.deepEqual(listed.body.assets[0].review, exactApproval.review);
    assert.equal((await request('/api/reference?path=' + encodeURIComponent(input) + '&sha=' + master.review.sha256)).status, 409);

    const approveNew = await post('/api/reuse-review?path=reference/master', { revision: master.revision, status: 'approved' });
    assert.equal(approveNew.status, 200);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.notEqual(listed.body.assets[0].inputVersions.references[0].sha256, master.review.sha256);
    assert.equal(listed.body.assets[0].productionState, 'stale-dependency');
    assert.equal((await post('/api/review?path=dependent', { revision: exactApproval.revision, status: 'approved' })).status, 409);

    // A gallery pin applies even when an old thumbnail URL has no hash query.
    const coverage = JSON.parse(await readFile(manifestPath, 'utf8'));
    coverage.assets[0].references = [{ path: input, sha256: master.review.sha256 }];
    coverage.assets[0].dependsOn = [];
    await writeFile(manifestPath, JSON.stringify(coverage));
    assert.equal((await request('/api/reference?path=' + encodeURIComponent(input))).status, 409);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.deepEqual(listed.body.assets[0].missingReferences, [input]);
    assert.equal(listed.body.assets[0].inputVersions, null);
    await writeFile(inputPath, fixture);
    assert.equal((await request('/api/reference?path=' + encodeURIComponent(input))).status, 200);

    coverage.assets[0].status = 'blocked-missing-gallery-identity';
    coverage.assets[0].references = [];
    await writeFile(manifestPath, JSON.stringify(coverage));
    const attemptedUpload = await post('/api/asset?path=dependent', {
      revision: exactApproval.revision, name: derivative.name, prompt: derivative.prompt, image: new File([fixture], 'clip.ogg'),
    });
    assert.equal(attemptedUpload.status, 409);
    assert.equal((await post('/api/review?path=dependent', { revision: exactApproval.revision, status: 'approved' })).status, 409);
    listed = await getWithHost(port, '/api/library', '127.0.0.1:8769');
    assert.equal(listed.body.assets[0].revision, exactApproval.revision);
    assert.equal(listed.body.assets[0].productionState, 'blocked-missing-gallery-identity');

    coverage.assets.unshift({ id: 'held-master', order: 0, status: 'blocked-missing-gallery-identity', references: [], dependsOn: [] });
    Object.assign(coverage.assets[1], { status: 'required-generation', dependsOn: ['held-master'] });
    await writeFile(manifestPath, JSON.stringify(coverage));
    const dependent = (await getWithHost(port, '/api/library', '127.0.0.1:8769')).body.assets[0];
    assert.equal(dependent.missingGalleryIdentity, true);
    assert.equal((await post('/api/asset?path=dependent', {
      revision: dependent.revision, name: dependent.name, prompt: dependent.prompt, image: new File([fixture], 'clip.ogg'),
    })).status, 409);

  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(sandbox, { recursive: true, force: true });
  }
});
