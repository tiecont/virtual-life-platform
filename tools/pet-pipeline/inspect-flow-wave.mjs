// Record the visual operator's ordered matches after inspecting the contact sheet.
// These are internal checks only. No owner vote.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const [batch, wave, selection] = process.argv.slice(2);
assert.match(batch, /^lo-\d\d$/);
assert.match(wave, /^\d+$/);
process.chdir(
  resolve(import.meta.dirname, '../../artifacts/pokiwar-production/library', batch, 'edition-2k'),
);
const json = async (f) => JSON.parse(await readFile(f, 'utf8'));
const save = (f, o, flag = 'w') => writeFile(f, JSON.stringify(o, null, 2) + '\n', { flag });
const paths = (await readFile('paths' + wave, 'utf8')).trim().split('\n');
const jobs = await json('results' + wave + '.json');
const queue = new Map((await json('queue.json')).map((r) => [r.key, r]));
const urls = new Set(),
  hashes = new Set();
const picks = selection.split(',');
assert.equal(paths.length, jobs.length);
assert.equal(picks.length, jobs.length);
const overrides = {},
  accepted = [],
  excluded = await json('excluded-candidates.json'),
  checked = new Map((await json('inspected.json')).map((x) => [x.key, x]));
for (const [i, r] of jobs.entries()) {
  const [item, short] = picks[i].split(':');
  const key = item.replace(/^-/, '');
  assert.match(key, /^\d{4}-D[123]$/);
  assert.equal(key, r.key);
  // A key may have several earlier prompts. Check the exact queued revision
  // before creating the immutable mapping, so a stale export can be corrected.
  const { url, heading, ...submitted } = r;
  assert.deepEqual(submitted, queue.get(key), key);
  assert(heading?.trim() && url.startsWith(r.project + '/edit/') && !urls.has(url), key);
  urls.add(url);
  const sha256 = createHash('sha256')
    .update(await readFile(paths[i]))
    .digest('hex');
  assert.equal(sha256.slice(0, 12), short, key);
  assert(!overrides[key] && !hashes.has(sha256) && !excluded.some((x) => x.sha256 === sha256));
  hashes.add(sha256);
  overrides[key] = {
    index: i,
    sha256,
    reason: 'Matched displayed Flow prompt, download sequence and visual source comparison',
  };
  if (item.startsWith('-')) excluded.push({ key, sha256 });
  else accepted.push({ key, sha256 });
}
await save('overrides' + wave + '.json', overrides, 'wx');
execFileSync(
  process.execPath,
  [resolve(import.meta.dirname, 'match-concept-downloads.mjs'), batch, wave, 'accept', 'edition-2k'],
  { stdio: 'inherit' },
);
for (const item of accepted) checked.set(item.key, item);
await save('excluded-candidates.json', excluded);
await save('inspected.json', [...checked.values()]);
console.log('Selected', accepted.length, 'of', jobs.length);
