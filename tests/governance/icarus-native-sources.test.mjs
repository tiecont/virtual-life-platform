import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { verifyNativeSources } from '../../scripts/art/icarus-native-sources.mjs';

const root = new URL('../../', import.meta.url);
const { assets } = JSON.parse(await readFile(new URL('config/icarus-first-playable-sources.json', root)));
const body = new URL(assets.find(asset => asset.id === 'body').sourcePath, root);

test('first-playable manifest ties each native role to the preserved owner decision record', () => {
  assert.deepEqual(assets.map(asset => asset.id).sort(), ['body', 'bow', 'wings']);
  assert.equal(new Set(assets.map(asset => asset.sha256)).size, 3);
  for (const asset of assets) {
    assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    assert.match(asset.approvalReceiptRevision, /^[a-f0-9]{40}$/);
    const receipt = execFileSync('git', ['show', asset.approvalReceiptRevision + ':' + asset.approvalReceiptPath], { cwd: root });
    assert.equal(createHash('sha256').update(receipt).digest('hex'), asset.approvalReceiptSha256);
  }
});

test('full resolution VRM can pass input selection without LODs, but cannot stand in for native wings', async () => {
  await assert.rejects(verifyNativeSources({ body, wings: body, bow: body }), /Selected wings differs/);
});
