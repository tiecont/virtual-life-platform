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
  assert.equal(studies.length, 9);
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

test('Saber leads the private action queue and only named identities have media jobs', async () => {
  const {queue, layers, phases, wardens} = catalog.combatPresentation;
  assert.equal(queue.length, roster.pets.filter(pet => pet.rosterState === 'ACTIVE').length + 1);
  assert.equal(new Set(queue.map(pet => pet.petId)).size, queue.length);
  const [saber] = queue;
  assert.equal(saber.petId, 'saber');
  assert.equal(saber.availability, 'private-study');
  assert.deepEqual(saber.moves.map(move => move.label), ['Đánh thường', 'Kỹ năng', 'Tuyệt kỹ']);
  assert.ok(saber.moves.every(move => !move.skillId && catalog.reuse.some(source => source.id === move.source)));
  assert.deepEqual(catalog.productionOrder.slice(0, 2).map(row => row.assetId), [saber.production.vfx, saber.production.sfx]);
  assert.deepEqual(phases, ['anticipation', 'release', 'travel', 'contact', 'hold', 'recovery']);
  assert.ok(assets.has(layers.board.vfx));
  assert.ok(layers.board.sfx.every(id => assets.has(id)));
  for (const boss of wardens) assert.ok(assets.has(boss.telegraphVfx), boss.bossId);
  const bundle = await json('config/gameplay/arena8-coop-shared-rng-v1.candidate.json');
  for (const pet of queue.slice(1)) {
    const canonical = bundle.pets.find(row => row.id === pet.petId);
    assert.ok(canonical);
    for (const move of pet.moves.filter(move => move.skillId)) {
      assert.equal(canonical[move.slot], move.skillId);
      assert.equal(bundle.skills.find(row => row.id === move.skillId).effect.target, move.target);
    }
    if (pet.availability === 'blocked-missing-gallery-identity') {
      assert.equal(pet.production, undefined);
      assert.equal(assets.get(pet.identity).status, pet.availability);
    } else {
      assert.equal(assets.get(pet.production.vfx).mediaType, 'image');
      assert.equal(assets.get(pet.production.sfx).mediaType, 'audio');
      for (const id of Object.values(pet.production)) {
        assert.ok(assets.get(id).dependsOn.includes(pet.identity));
        if (pet.availability === 'paused-owner-direction') assert.equal(assets.get(id).status, pet.availability);
      }
    }
  }
  const auditions = queue.flatMap(pet => pet.moves.filter(move => move.auditionId));
  assert.equal(auditions.length, 1);
  assert.equal(auditions[0].skillId, 'bird-water-tidewren-tide-lance');
  const audio = catalog.reuse.find(item => item.id === auditions[0].auditionId);
  assert.equal(audio.sha256, 'c856781ffebdab406e9fe685071a92e0d03d4748bd3fd848cb5c8659c7d8f4c0');
  assert.equal(audio.status, 'reuse-review');
});
