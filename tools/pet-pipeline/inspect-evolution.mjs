// Compare original and current concepts at battle scale. Only packs existing assets.
import sharp from 'sharp';
import { readFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const [batch, filter, wave] = process.argv.slice(2);
assert.match(batch, /^lo-\d\d$/);
process.chdir(
  resolve(import.meta.dirname, '../../artifacts/pokiwar-production/library', batch, 'edition-2k'),
);
const json = async (f) => JSON.parse(await readFile(f, 'utf8'));
const originals = await json('../originals.json');
const rows = new Map((await json('review.json')).rows.map((r) => [r.key, r]));
// The public review snapshot holds the previous trio until the last correction.
// Compare the new candidate to the actual checked parents used by Flow.
if (wave && !filter.startsWith('--')) {
  for (const job of await json('results' + wave + '.json')) {
    if (![4, 5].includes(job.styleVersion)) continue;
    for (const parent of job.inputs) {
      if (!parent.key.startsWith(job.id + '-D')) continue;
      const relative = resolve('refs', parent.name);
      assert.equal(relative, parent.path);
      assert.equal(
        createHash('sha256')
          .update(await readFile(relative))
          .digest('hex'),
        parent.sha256,
      );
      rows.set(parent.key, { relative, sha256: parent.sha256 });
    }
  }
}
if (filter === '--downloads') {
  assert.match(wave, /^\d+$/);
  const paths = (await readFile('paths' + wave, 'utf8')).trim().split('\n');
  const tiles = [];
  for (const [i, f] of paths.entries()) {
    const left = (i % 6) * 185,
      top = Math.floor(i / 6) * 201;
    tiles.push({ left, top, input: await sharp(f).resize(182, 178, { fit: 'contain' }).png().toBuffer() });
    tiles.push({
      left,
      top: top + 179,
      input: Buffer.from(
        `<svg width="180" height="22"><text x="5" y="16" font-size="15" fill="white">${i}</text></svg>`,
      ),
    });
  }
  await sharp({
    create: { width: 1110, height: 201 * Math.ceil(paths.length / 6), channels: 3, background: '#233345' },
  })
    .composite(tiles)
    .jpeg({ quality: 94 })
    .toFile('growth/downloads' + wave + '.jpg');
  process.exit(0);
}
const sourceOnly = filter === '--originals';
let pets = originals;
if (filter && !sourceOnly) {
  const ids = filter.split(',');
  assert(ids.every((id) => /^\d{4}$/.test(id)));
  pets = ids.map((id) => originals.find((p) => p.pet_id === 'vision-' + id));
  assert(pets.every(Boolean));
}
if (wave) {
  assert.match(wave, /^\d+$/);
  const paths = (await readFile('paths' + wave, 'utf8')).trim().split('\n');
  const results = await json('results' + wave + '.json');
  assert.equal(paths.length, results.length);
  const mapped = await json('overrides' + wave + '.json').catch((e) => {
    if (e.code !== 'ENOENT') throw e;
    return {};
  });
  for (const [i, r] of results.entries()) {
    const index = mapped[r.key]?.index ?? i;
    const relative = paths[index];
    const sha256 = createHash('sha256')
      .update(await readFile(relative))
      .digest('hex');
    console.log(index, r.key, sha256.slice(0, 12));
    rows.set(r.key, { ...r, relative, sha256 });
  }
}
const detailed = filter && !sourceOnly && !process.argv.includes('--compact');
const size = detailed ? 256 : 128;
const width = sourceOnly ? size : 4 * size + 88,
  height = sourceOnly ? size + 28 : size + 6;
const cols = sourceOnly ? 5 : detailed ? 1 : 2,
  per = cols * (sourceOnly ? 4 : detailed ? 5 : 10);
await mkdir('growth', { recursive: true });
for (let i = 0; i < pets.length; i += per) {
  const subset = pets.slice(i, i + per),
    tiles = [];
  for (const [j, p] of subset.entries()) {
    const id = p.pet_id.slice(-4);
    const left = (j % cols) * width,
      top = Math.floor(j / cols) * height;
    const src = (p.forms[2] ?? p.forms[1] ?? p.forms[0]).images[0].asset;
    tiles.push({
      left,
      top: sourceOnly ? top + size - 12 : top,
      input: Buffer.from(
        `<svg width="88" height="60"><text x="6" y="34" font-size="20" fill="white">#${id}</text></svg>`,
      ),
    });
    for (const stage of sourceOnly ? [0] : [0, 1, 2, 3]) {
      const r = rows.get(id + '-D' + stage);
      if (stage && !r) continue;
      const data = await readFile(stage ? r.relative : '../../original/assets/' + src + '.png');
      if (stage) assert.equal(createHash('sha256').update(data).digest('hex'), r.sha256);
      const input = await sharp(data)
        .resize(size - 3, size, { fit: 'contain', background: '#e5ebf1' })
        .flatten({ background: '#e5ebf1' })
        .png()
        .toBuffer();
      tiles.push({ left: sourceOnly ? left : left + 88 + stage * size, top, input });
    }
  }
  const prefix = sourceOnly ? 'original' : wave ? 'wave' + wave : filter ? 'detail' : 'page';
  const file = 'growth/' + prefix + '-' + (i / per + 1) + '.jpg';
  await sharp({
    create: {
      width: width * cols,
      height: height * Math.ceil(subset.length / cols),
      channels: 3,
      background: '#233345',
    },
  })
    .composite(tiles)
    .jpeg({ quality: 94 })
    .toFile(file);
  console.log(file);
}
