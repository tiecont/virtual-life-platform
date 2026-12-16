import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { validateAssetManifest } from '../../packages/asset-manifest-core/dist/index.js';
import { r2TargetFromEnv, downloadR2Object, listR2Keys } from './r2-client.mjs';

const target = r2TargetFromEnv();
for (const dir of process.argv.slice(2)) {
  const local = JSON.parse(await readFile(dir + '/manifest.json', 'utf8'));
  const prefix = local.r2_prefix;
  assert(prefix.startsWith('bundles/'));
  const remote = JSON.parse(await downloadR2Object(target, prefix + 'manifest.json'));
  assert.deepEqual(remote, local);
  assert(validateAssetManifest(remote).valid);
  const keys = await listR2Keys(target, prefix);
  assert.deepEqual(keys.sort(), [...local.files.map((f) => f.r2_key), prefix + 'manifest.json'].sort());
  for (const file of local.files) {
    const data = await downloadR2Object(target, file.r2_key);
    assert.equal(data.length, file.size_bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256, file.path);
  }
  console.log(prefix, local.files.length, 'verified');
}
