import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import spec from './board-crystal.json' with { type: 'json' };

test('Crystal board keeps six owner tiles, excludes lightning and leaf and uses separate edits', () => {
  const retained = { mana: [1, 0], rage: [2, 0], heart: [0, 1], paw: [2, 1], frost: [1, 2], elemental: [2, 2] };
  for (const [name, [x, y]] of Object.entries(retained)) {
    assert.deepEqual(spec.crops[name], [0, 2 + 132 * x, 2 + 132 * y, 128, 128]);
  }
  const { sword, shield } = spec.crops;
  assert.equal(sword[0], 1);
  assert.equal(shield[0], 1);
  assert.ok(sword[1] + sword[3] <= shield[1]);
  const names = [...Object.keys(retained), 'sword', 'shield'];
  assert.deepEqual(Object.keys(spec.crops).sort(), names.sort());
  assert.deepEqual(Object.keys(spec.outputHashes).sort(), [...names, 'Board-Gems'].map(n => n + '.png').sort());
  for (const hash of Object.values(spec.outputHashes)) assert.match(hash, /^[a-f0-9]{64}$/);
});

const masters = fileURLToPath(new URL('../../artifacts/pokiwar-production/board/' + spec.id + '/masters/', import.meta.url));
test('Repack private masters and compare six decoded images pixel for pixel', {
  skip: !existsSync(masters) && 'Private board masters unavailable',
}, async t => {
  const out = await mkdtemp(path.join(tmpdir(), 'pokiwar-crystal-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const source = path.join(masters, 'source.png');
  const result = execFileSync(process.execPath, [
    'pack-board-icons.mjs', '--recipe', 'board-crystal.json', '--source', source,
    '--edits', path.join(masters, 'edits.png'), '--out', out,
  ], { cwd: new URL('.', import.meta.url) });
  assert.deepEqual(JSON.parse(result), spec.outputHashes);
  for (const [name, [input, left, top, width, height]] of Object.entries(spec.crops)) {
    if (input !== 0) continue;
    const original = await sharp(source).extract({ left, top, width, height }).raw().toBuffer();
    const packed = await sharp(path.join(out, name + '.png')).raw().toBuffer();
    assert.ok(packed.equals(original), name);
  }
});
