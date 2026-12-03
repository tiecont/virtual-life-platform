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
  assert.equal(studies.length, 17);
  assert.ok(studies.every(job => job.requirementIds.includes('REQ-VFX-SABER-BENCHMARK')));
  assert.equal(assets.get('video/saber-ultimate-intro-previs').status, 'optional-enhancement');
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
  assert.equal(catalog.productionOrder[0].assetId, saber.production.vfx);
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

test('phase intake isolates Saber and Tidewren sounds, Warden receivers and board feedback', async () => {
  const {queue: [saber, tide, ...others], wardens, layers} = catalog.combatPresentation;
  assert.equal(tide.petId, 'bird-water-tidewren');
  assert.equal(saber.audioDeliverables.length, 9);
  const tideLance = tide.moves.find(move => move.auditionId);
  assert.equal(tideLance.playVerification.sha256, catalog.reuse.find(row => row.id === tideLance.auditionId).sha256);
  assert.ok(catalog.productionOrder.find(row => row.priority !== 'P0').assetId.includes('/tide-lance-'));
  for (const entry of [saber, tide, ...others].filter(entry => entry.production)) {
    const visual = assets.get(entry.production.vfx);
    assert.equal(visual.referenceHandling, 'local-comparison');
    assert.ok(visual.references.length);
    for (const ref of visual.references) {
      assert.equal(ref.sha256, catalog.reuse.find(source => source.id === ref.assetId).sha256);
    }
    const parent = assets.get(entry.production.sfx);
    assert.equal(parent.presentationRole, 'pet-combat-sfx-brief');
    assert.match(parent.status, /^(blocked|paused)-/);
    if (entry !== saber && entry !== tide) assert.ok(entry.audioDeliverables.every(row => !row.assetId));
  }
  const rows = [...saber.audioDeliverables, ...tide.audioDeliverables, ...wardens.flatMap(w => w.receiverCues), ...layers.board.effects];
  assert.equal(rows.length, new Set(rows.map(row => assets.get(row.assetId).destination)).size);
  for (const row of rows) {
    const cue = assets.get(row.assetId);
    assert.match(cue.destination, /\.wav$/);
    assert.match(cue.status, /blocked-provider-capability|paused-owner-direction/);
    const record = await json(cue.path + '/asset.json');
    assert.match(record.baselinePrompt ?? record.prompt, /One original dry sound/);
  }
  for (const w of wardens) assert.deepEqual(w.receiverCues.map(row => row.phase), ['hp-hit', 'shield-hit', 'phase-change', 'defeat']);
  assert.equal(layers.board.effects.length, 11);
  assert.equal(layers.board.sfx.length, 6);
  assert.ok(layers.board.skillEffects.some(row => row.skillId === 'pet-v3-fire-icarus-fire-zone'));
});
