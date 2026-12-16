import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import {
  assertSafeR2Key,
  downloadR2Object,
  r2TargetFromEnv,
  sendR2Request,
  signedR2Request,
} from './r2-client.mjs';

// Only immutable, SHA-pinned inputs from a named board/UI descriptor.
const [type, key] = process.argv.slice(2);
assert(['board', 'ui'].includes(type) && /^[a-z0-9_]+$/.test(key ?? ''));
const prefix = 'intake/' + type + '/' + key + '/';
const { files } = JSON.parse(await readFile('assets/' + prefix + 'asset.json', 'utf8'));
const target = r2TargetFromEnv();
const hash = (body) => createHash('sha256').update(body).digest('hex');
const inputs = await Promise.all(
  files.map(async ({ r2_key: key, sha256 }) => {
    assertSafeR2Key(key);
    assert(key.startsWith(prefix) && key.endsWith('.png'));
    const body = await readFile('.asset-cache/' + key);
    assert.equal(hash(body), sha256, key);
    return { key, body, sha256 };
  }),
);
for (const { key, body, sha256 } of inputs) {
  const { status } = await sendR2Request(
    signedR2Request({
      target,
      key,
      method: 'PUT',
      body,
      headers: { 'content-type': 'image/png', 'if-none-match': '*' },
    }),
  );
  assert([200, 201, 412].includes(status), key + ' PUT ' + status);
  assert.equal(hash(await downloadR2Object(target, key)), sha256, key);
  console.log(key, sha256);
}
