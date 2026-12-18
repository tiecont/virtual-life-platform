// New series. Only reviewed endpoints may become parent images.
import { constants } from 'node:fs';
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import { evolutionPrompt, referencePrompt, growthPrompt } from './evolution-prompt.mjs';
import sharp from 'sharp';
const batch = process.argv[2];
assert.match(batch, /^lo-\d+$/);
process.chdir(
  path.resolve(import.meta.dirname, '../../artifacts/pokiwar-production/library', batch, 'edition-2k'),
);
for (const dir of ['web', 'art', 'refs', 'receipts']) await mkdir(dir, { recursive: true });
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const project = await json('active-project.json');
assert.match(project, /^https:\/\/flow\.google\.com\/(u\/\d+\/)?project\/[a-f0-9-]+$/);
const catalog = (await json('../../original/catalog.json')).pets;
const direction = (await readFile('direction.txt', 'utf8'))
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split('|'));
const hash = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
const checked = new Map((await json('inspected.json')).map((x) => [x.key, x.sha256]));
// A rejected draft remains in its original receipt. Only the exact SHA can be superseded.
const redo = await json('rework.json').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
const optional = async (file) =>
  readFile(file, 'utf8').catch((e) => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
const targetSize = JSON.parse((await optional('target-size.json')) ?? '2048');
assert([1024, 2048].includes(targetSize));
const routes = JSON.parse((await optional('growth/routes.json')) ?? '{}');
const audit = await optional('growth/audit.txt');
const baseline = new Map(),
  reruns = new Map();
if (audit) {
  const old = await json('growth/baseline.json');
  assert.equal(old.batch, batch);
  for (const r of old.rows) baseline.set(r.key, r);
  const ids = new Set();
  for (const line of audit.trim().split(/\r?\n/)) {
    const [id, stages, ...why] = line.split(' ');
    assert(!ids.has(id) && direction.some((d) => d[0] === id) && why.join(' ').trim(), line);
    ids.add(id);
    if (stages === '-') continue;
    assert.match(stages, /^(1?2?3?)$/);
    for (const stage of stages) {
      const key = id + '-D' + stage;
      assert(baseline.has(key), key);
      reruns.set(key, baseline.get(key).sha256);
    }
  }
  assert.equal(ids.size, direction.length);
}
const archived = new Map(),
  superseded = new Set();
// A later pass may supersede a previously inspected replacement. Keep its
// individual receipt and require the entire chain back to the original audit.
const revisions = JSON.parse((await optional('growth/revisions.json')) ?? '[]');
const retired = new Map();
for (const row of revisions) {
  const previous = reruns.get(row.key);
  if (previous) assert.equal(row.replaces, previous, row.key);
  else assert.equal(row.sha256, baseline.get(row.key)?.sha256, row.key);
  assert(!retired.has(row.sha256), row.key);
  retired.set(row.sha256, row);
  reruns.set(row.key, row.sha256);
}
// A second visual pass can disqualify a local candidate before its first import.
// Retain that receipt and the exact file for provenance.
const excluded = new Map(
  (
    await json('excluded-candidates.json').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    })
  ).map(({ sha256, key }) => [sha256, key]),
);
const styles = await json('style-refs.json').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
const styleAudit = await optional('growth/style-audit.txt');
const poses = JSON.parse((await optional('growth/style-poses.json')) ?? '{}');
const prior = new Map(),
  corrections = new Map(),
  verified = new Set();
if (styleAudit !== null) {
  await mkdir('../../style-review', { recursive: true });
  const snapshot = await json('growth/style-baseline.json');
  assert.equal(snapshot.batch, batch);
  for (const row of snapshot.rows) prior.set(row.key, row);
  assert.equal(prior.size, direction.length * 3);
  const reviewed = new Set();
  for (const line of styleAudit.trim().split(/\r?\n/)) {
    const [id, stages, sample, ...reason] = line.split(' ');
    assert(!reviewed.has(id) && direction.some((d) => d[0] === id) && reason.join(' ').trim(), line);
    reviewed.add(id);
    assert.match(stages, /^(?:-|1|2|3|12|13|23|123)$/);
    if (stages === '-') continue;
    if (stages.includes('1')) assert.match(sample, /^(1951|2997|2510|1367)$/);
    for (const stage of stages) corrections.set(id + '-D' + stage, sample);
  }
  assert.equal(reviewed.size, direction.length, 'Review every trio before scheduling the style pass');
  console.log({ reviewed: reviewed.size, corrections: corrections.size });
}
const seen = new Map(),
  queue = [],
  rows = [],
  originals = [];
for (const file of await readdir('receipts'))
  for (const r of await json('receipts/' + file)) {
    assert.equal(r.sha256, await hash(r.file));
    const m = await sharp(r.file).metadata();
    const actualSize = r.size ?? 2048;
    assert([1024, 2048].includes(actualSize) && m.width === actualSize && m.height === actualSize);
    if (retired.has(r.sha256)) {
      const prior = retired.get(r.sha256);
      assert.equal(prior.key, r.key);
      assert.equal(prior.source.prompt, r.prompt, r.key);
      assert.equal(prior.replaces, r.replaces, r.key);
      retired.delete(r.sha256);
      if (reruns.get(r.key) === r.sha256) superseded.add(r.key);
      continue;
    }
    if (reruns.has(r.key) && baseline.get(r.key)?.sha256 === r.sha256) {
      assert.equal(r.prompt, baseline.get(r.key).source.prompt, r.key);
      superseded.add(r.key);
      continue;
    }
    if (excluded.has(r.sha256)) {
      assert.equal(excluded.get(r.sha256), r.key);
      assert.notEqual(redo[r.key], r.sha256);
      excluded.delete(r.sha256);
      continue;
    }
    const old = prior.get(r.key);
    if (old?.sha256 === r.sha256) {
      assert.equal(r.file, old.relative);
      assert.equal(r.prompt, old.source.prompt);
      assert.equal(r.url, old.source.url);
      assert.deepEqual(r.parents, old.parents);
      assert.equal(r.replaces, old.replaces);
      assert(!verified.has(r.key));
      verified.add(r.key);
      if (corrections.has(r.key)) continue;
    }
    const target = redo[r.key] === r.sha256 ? archived : seen;
    assert(!target.has(r.key), r.key);
    target.set(r.key, r);
  }
assert.equal(verified.size, prior.size, 'Incomplete style baseline');
for (const key of Object.keys(redo)) assert(archived.has(key), key);
assert.equal(superseded.size, reruns.size);
assert.equal(retired.size, 0, 'Missing revision receipt');
assert.equal(excluded.size, 0, 'Missing excluded receipt');
const input = async (key, file) => ({
  key,
  path: path.resolve(file),
  name: path.basename(file),
  sha256: await hash(file),
});
for (const [id, identity, d1, d2, d3, intermediateIdentity, matureIdentity] of direction) {
  const pet = catalog.find((p) => p.pet_id === 'vision-' + id);
  assert(pet && identity && d1 && d2 && d3 && !originals.includes(pet));
  originals.push(pet);
  for (const stage of [1, 3, 2]) {
    const key = id + '-D' + stage;
    const asset = (pet.forms[stage - 1] ?? pet.forms[2] ?? pet.forms[0] ?? pet.forms[1]).images[0].asset;
    const original = await input(asset, '../../original/assets/' + asset + '.png');
    const correcting = corrections.has(key);
    if (prior.size && !correcting) {
      const old = prior.get(key);
      assert.equal(checked.get(key), old.sha256, key);
      assert.equal(seen.get(key).sha256, old.sha256, key);
      assert.deepEqual(old.sources, [{ asset, sha256: original.sha256 }]);
      rows.push(old);
      continue;
    }
    const parents = stage === 1 ? [] : stage === 3 ? [id + '-D1'] : [id + '-D1', id + '-D3'];
    if (!parents.every((k) => seen.has(k) && checked.get(k) === seen.get(k).sha256)) continue;
    const inputs = await Promise.all(
      parents.map(async (k) => {
        const r = seen.get(k);
        const f = 'refs/' + k + '-' + r.sha256.slice(0, 10) + path.extname(r.file);
        await copyFile(r.file, f, constants.COPYFILE_EXCL).catch((e) => {
          if (e.code !== 'EEXIST') throw e;
        });
        assert.equal(await hash(f), r.sha256);
        return input(k, f);
      }),
    );
    if (stage === 1 || (pet.forms[stage - 1] && stage === 3)) inputs.push(original);
    const r = seen.get(key);
    // Existing receipts retain their original prompt and reference contract.
    // New lines must provide an explicit D1 style choice in style-refs.json.
    const guided = correcting || (!prior.size && !audit && (!r || r.styleVersion >= 4));
    const version = guided ? (r?.styleVersion ?? (stage === 1 ? 4 : 5)) : 3;
    if (correcting) assert([4, 5].includes(version));
    if (guided) await mkdir('../../style-review', { recursive: true });
    if (version === 5 && stage === 2) {
      const f = '../../style-review/Valkyron-D2-f0b0721dd7.png';
      await copyFile('../../ke-kien-tao/form-2/concept_raw.png', f, constants.COPYFILE_EXCL).catch((e) => {
        if (e.code !== 'EEXIST') throw e;
      });
      const example = await input('metal_aetherblade_02', f);
      assert.equal(example.sha256, 'f0b0721dd7fb377f86a5c8d5c0b41b95e13777dbc2e910105cfb50ca253d9b3f');
      inputs.push(example);
    }
    const style = stage === 1 && (correcting ? corrections.get(key) + '-D1' : styles[id]);
    if (stage === 1 && guided) {
      assert.match(style ?? '', /^(1951|2997|2510|1367)-D1$/, 'Missing approved D1 style for ' + id);
      const series = style === '1367-D1' ? 'lo-03' : 'lo-02';
      const { decisions } = await json('../../' + series + '/flow/approved.json');
      const match = decisions.find((d) => d.key === style && d.status === 'approved');
      assert.match(match?.sha256, /^[a-f0-9]{64}$/);
      const dir = path.resolve(import.meta.dirname, '../../.asset-cache/intake/flow-library', match.sha256);
      const { extension } = await json(path.join(dir, 'asset.json'));
      assert.match(extension, /^(jpg|png)$/);
      const f = '../../style-review/style-' + style + '.' + extension;
      await copyFile(path.join(dir, 'original.' + extension), f, constants.COPYFILE_EXCL).catch((e) => {
        if (e.code !== 'EEXIST') throw e;
      });
      const sample = await input(style, f);
      assert.equal(sample.sha256, match.sha256);
      inputs.push(sample);
    } else if (style) {
      assert(['1951-D1', '2997-D1'].includes(style));
      const name =
        style === '1951-D1' ? 'Ve_lai_thu_non_2D_70eab24b.png' : 'Vẽ_lại_nhân_vật_pet_ff3daf80.png';
      const sample = await input(style, '../../lo-08/edition-2k/' + name);
      const approved = await json('../../lo-08/redo/audit/d1-v2/source.json');
      assert.equal(sample.sha256, approved.refs[style], style);
      inputs.push(sample);
    }
    const historical = r && (r.styleVersion ?? 1) < 3;
    const prompt = historical
      ? r.prompt
      : (version === 5 ? growthPrompt : guided ? referencePrompt : evolutionPrompt)({
          stage,
          style,
          hasOriginal: inputs.length === 2,
          identity: [null, identity, intermediateIdentity, matureIdentity][stage] || identity,
          pose: (correcting && poses[key]) || [null, d1, d2, d3][stage],
        });
    if (historical && audit) {
      assert.equal(baseline.get(key)?.sha256, r.sha256, key);
      assert.equal(baseline.get(key).source.prompt, prompt, key);
    }
    const job = {
      key,
      id,
      stage,
      inputs,
      prompt,
      project: correcting ? project : (routes[key] ?? project),
      size: targetSize,
      refs: [asset],
      styleVersion: version,
      replaces: correcting ? prior.get(key).sha256 : (reruns.get(key) ?? redo[key]),
    };
    if (!r) {
      assert.match(job.project, /^https:\/\/flow\.google\.com\/(u\/\d+\/)?project\/[a-f0-9-]+$/);
      queue.push(job);
      continue;
    }
    assert.equal(r.prompt, prompt);
    assert.deepEqual(
      r.parents,
      r.inputs.map((x) => x.sha256),
      key,
    );
    if (!historical) assert.equal(r.styleVersion, job.styleVersion);
    assert.equal(r.replaces, job.replaces);
    if (!historical || !audit) assert.deepEqual(r.inputs, inputs);
    else
      assert.deepEqual(
        r.inputs.map((x) => x.sha256),
        baseline.get(key).parents,
        key,
      );
    if (checked.get(key) !== r.sha256) continue;
    rows.push({
      key,
      id,
      stage,
      relative: r.file,
      sha256: r.sha256,
      replaces: r.replaces,
      parents: r.parents,
      rank: pet.rank,
      sources: [{ asset, sha256: original.sha256 }],
      source: { provider: 'Google Flow', model: 'Nano Banana 3', url: r.url, prompt },
    });
  }
}
const save = (f, o) => writeFile(f, JSON.stringify(o, null, 2) + '\n');
await save('../originals.json', originals);
await save('queue.json', queue);
// Keep prior versions visible while new endpoints are still being checked.
const current = new Map(baseline);
for (const row of revisions) current.set(row.key, row);
for (const [key, row] of prior) current.set(key, row);
// Expose only complete, inspected trios. Preserve old parents on retained forms.
for (const r of rows)
  if (!prior.size || rows.filter((x) => x.id === r.id).length === 3) current.set(r.key, r);
await save('review.json', { batch, rows: [...current.values()] });
await writeFile(
  'web/queue.html',
  '<!doctype html><meta charset="utf-8"><pre>' +
    JSON.stringify(queue).replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
    '</pre>',
);
await copyFile(path.join(import.meta.dirname, 'flow-result-sheet.html'), 'web/index.html');
console.log({ waiting: queue.length, received: seen.size, checked: rows.length });
