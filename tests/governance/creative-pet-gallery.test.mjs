import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const json = async file => JSON.parse(await readFile(new URL(file, root), 'utf8'));
const catalog = await json('config/mvp-asset-coverage.json');
const roster = await json('specs/pet-arena/wave-a-canonical-roster-v1.json');
const assets = new Map(catalog.assets.map(job => [job.id, job]));

test('each map Pet without an individual gallery entry has an owner hold and no provider prompt', async () => {
  const pets = roster.pets.filter(pet => pet.rosterState === 'ACTIVE' && pet.sourceCategory === 'map_regular');
  assert.equal(pets.length, 30);
  for (const pet of pets) {
    const requirement = 'REQ-PET-' + pet.id;
    const holds = catalog.assets.filter(job => job.kind === 'identity-hold' && job.requirementIds.includes(requirement));
    assert.equal(holds.length, 1, pet.id);
    const [hold] = holds;
    assert.equal(hold.status, 'blocked-missing-gallery-identity');
    assert.equal(hold.provider, null);
    assert.equal(hold.destination, null);
    assert.deepEqual(hold.references, []);
    const record = await json(hold.path + '/asset.json');
    const baseline = record.baselinePrompt ?? record.prompt;
    assert.match(baseline, /individual gallery entry/);
    assert.doesNotMatch(baseline, /PRODUCTION CONTRACT|batch-v1|design sheet/i);
    const reachesHold = job => job.dependsOn.some(id => id === hold.id || (assets.has(id) && reachesHold(assets.get(id))));
    const derivatives = catalog.assets.filter(job =>
      job.id.startsWith(hold.id + '-') || (job.category === 'video' && job.requirementIds.includes(requirement)));
    assert.ok(derivatives.length > 0, pet.id);
    for (const job of derivatives) assert.ok(reachesHold(job), job.id);
  }
  assert.doesNotMatch(JSON.stringify(catalog.assets), /pet-design-images\/batch-v1/);
});

test('shared pilot morphology is retained separately from all named production dependencies', () => {
  const bases = catalog.reuse.filter(asset => asset.presentationRole === 'shared-morphology');
  assert.deepEqual(bases.map(base => base.id).sort(), ['reference/base-rig-aquatic', 'reference/base-rig-spectral']);
  for (const base of bases) {
    assert.equal(base.status, 'historical-reference');
    assert.match(base.sha256, /^[0-9a-f]{64}$/);
    for (const job of assets.values()) {
      assert.ok(!job.dependsOn.includes(base.id), job.id);
      assert.ok(!job.references.some(ref => ref.path === base.path || ref.path.includes('/01_REFERENCES/pilot/')), job.id);
    }
  }
});

test('private rank S Saber visual studies lead the queue with their retained references', () => {
  const studies = catalog.assets.filter(job => job.priority === 'P0');
  assert.equal(studies.length, 7);
  assert.ok(studies.every(job => job.requirementIds.includes('REQ-VFX-SABER-BENCHMARK')));
  assert.ok(studies.some(job => job.id === 'video/saber-ultimate-intro-previs'));
  assert.deepEqual(catalog.productionOrder.slice(0, studies.length).map(job => job.assetId).sort(), studies.map(job => job.id).sort());
  const order = new Map(catalog.productionOrder.map(job => [job.assetId, job.order]));
  for (const job of catalog.assets) {
    for (const id of job.dependsOn) {
      if (order.has(id)) assert.ok(order.get(id) < job.order, job.id);
    }
  }
});
