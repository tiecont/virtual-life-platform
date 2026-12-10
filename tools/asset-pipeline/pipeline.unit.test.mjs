import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { validateAssetManifest } from '../../packages/asset-manifest-core/dist/index.js';
import { buildNonPetAsset } from './build-asset.mjs';
import { publishBundle } from './publish-bundle.mjs';
import { syncIntake } from './sync-intake.mjs';
import { buildPetLocal } from '../pet-pipeline/build-pet.mjs';

test('asset-pipeline & pet-pipeline enforce SHA-256 sync, Fail-Fast QA, and immutable manifest generation', async () => {
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'pokiwar-pipeline-test-'));
  try {
    const sampleRaw = await sharp({ create: { width: 16, height: 8, channels: 4, background: '#E4653840' } }).png().toBuffer();
    const sampleSha = createHash('sha256').update(sampleRaw).digest('hex');

    await mkdir(path.join(tempRoot, 'assets', 'style-guide', 'registries'), { recursive: true });
    await writeFile(
      path.join(tempRoot, 'assets', 'style-guide', 'registries', 'capabilities.json'),
      JSON.stringify({
        schema_version: '3.3.0',
        engine_schema_version: '3.3.0',
        board_ops: ['CONVERT_GEMS'],
        motion_rigs: ['grounded_agile', 'radiant_emblem'],
        motion_presets: ['motion_insect_dart', 'grounded_agile', 'radiant_emblem'],
        statuses: ['burn'],
      }),
    );

    await mkdir(path.join(tempRoot, 'assets', 'intake', 'vfx', 'vfx_test_slash'), { recursive: true });
    await writeFile(
      path.join(tempRoot, 'assets', 'intake', 'vfx', 'vfx_test_slash', 'asset.json'),
      JSON.stringify({
        schema_version: '3.2.0',
        display_name: 'Test Slash VFX',
        files: [
          {
            r2_key: 'intake/vfx/vfx_test_slash/slash.webp',
            sha256: sampleSha,
            runtime_path: 'slash.webp',
          },
        ],
        required_capabilities: {
          min_engine_schema: '3.2.0',
          board_ops: [],
          motion_presets: [],
          statuses: [],
        },
        asset_dependencies: [],
      }),
    );

    // 1. sync-intake downloads once and skips unchanged on second pass
    let fetches = 0;
    const fakeFetch = async () => {
      fetches += 1;
      return sampleRaw;
    };
    const firstSync = await syncIntake({
      assetType: 'vfx',
      assetKey: 'vfx_test_slash',
      rootDir: tempRoot,
      r2Fetch: fakeFetch,
    });
    assert.equal(firstSync.downloadedCount, 1);
    assert.equal(fetches, 1);

    const secondSync = await syncIntake({
      assetType: 'vfx',
      assetKey: 'vfx_test_slash',
      rootDir: tempRoot,
      r2Fetch: fakeFetch,
    });
    assert.equal(secondSync.skippedCount, 1);
    assert.equal(fetches, 1);

    // 2. build-asset + publish-bundle (--dry-run) produce valid immutable manifest v3.2
    await buildNonPetAsset({ assetType: 'vfx', assetKey: 'vfx_test_slash', rootDir: tempRoot, atlas: true });
    const pubVfx = await publishBundle({
      assetType: 'vfx',
      assetKey: 'vfx_test_slash',
      rootDir: tempRoot,
      dryRun: true,
    });
    assert.match(pubVfx.version, /^v1\.0\.0-[a-f0-9]{8}$/);
    assert.deepEqual(validateAssetManifest(pubVfx.manifest), { valid: true, errors: [] });
    assert.deepEqual(pubVfx.manifest.files.map(({ path }) => path),
      ['atlas.json', 'atlas.png', 'atlas.webp', 'atlas.webp.json', 'runtime_meta.json', 'slash.png', 'slash.webp']);

    // 3. Pet pipeline fails fast on invalid blueprint (spawn / evolvable S+)
    await mkdir(path.join(tempRoot, 'assets', 'intake', 'pet', 'mantis_test'), { recursive: true });
    const bpPath = path.join(tempRoot, 'assets', 'intake', 'pet', 'mantis_test', 'blueprint.json');
    await writeFile(
      bpPath,
      JSON.stringify({
        schema_version: '3.2.0',
        pet: {
          id: 'mantis_test',
          name: 'Mantis Test',
          element: 'wood',
          tier: 'S',
          progression_type: 'fixed_legendary',
          evolution: null,
          base_stats: { hp: 1500, atk: 180, def: 100 },
        },
        rendering: {
          core_body_source: { r2_key: 'intake/pet/mantis_test/core.png', sha256: sampleSha },
        },
        choreography: { battle_entry: 'spawn', motion_preset: 'motion_insect_dart' },
        audio: { fallback_element: 'wood', fallback_material: 'crystal' },
        skill_cards: [{ id: 'slash', execution_sequence: [{ action: 'BOARD_MUTATE', operation: 'CONVERT_GEMS' }] }],
      }),
    );

    await assert.rejects(
      () =>
        buildPetLocal({
          petKey: 'mantis_test',
          rootDir: tempRoot,
          skipSync: true,
          allowMissingRaw: true,
          runSim: async () => {},
          log: () => {},
        }),
      /SOP Law 2/,
    );

    // Fix battle_entry -> simultaneous_idle and verify Steps 1-7 + dry-run publish
    const fixedBp = JSON.parse(await readFile(bpPath, 'utf8'));
    fixedBp.choreography.battle_entry = 'simultaneous_idle';
    await writeFile(bpPath, JSON.stringify(fixedBp));

    await buildPetLocal({
      petKey: 'mantis_test',
      rootDir: tempRoot,
      skipSync: true,
      allowMissingRaw: true,
      runSim: async () => {},
      log: () => {},
    });
    const pubPet = await publishBundle({
      assetType: 'pet',
      assetKey: 'mantis_test',
      rootDir: tempRoot,
      dryRun: true,
    });
    assert.equal(pubPet.manifest.qa_report.sim_matches, 20);
    assert.deepEqual(validateAssetManifest(pubPet.manifest), { valid: true, errors: [] });

    // 4. SOP v3.3 Pet blueprint with living_relic + radiant_emblem + sacred_symmetry
    await mkdir(path.join(tempRoot, 'assets', 'intake', 'pet', 'solar_relic_v33'), { recursive: true });
    await writeFile(
      path.join(tempRoot, 'assets', 'intake', 'pet', 'solar_relic_v33', 'blueprint.json'),
      JSON.stringify({
        schema_version: '3.3.0',
        pet: {
          id: 'solar_relic_v33',
          name: 'Nhật Luân Thánh Vật',
          element: 'light',
          tier: 'ancient',
          progression_type: 'fixed_legendary',
          design_axes: {
            element: 'light',
            tier: 'ancient',
            material: 'armored_metal',
            entity_archetype: 'living_relic',
            motion_rig: 'radiant_emblem',
            cultural_motif: ['mythic_ancient', 'royal_celestial'],
            composition_geometry: 'sacred_symmetry',
            silhouette_anchor: 'orbiting_relics',
            vibe: 'ancient_divine',
            has_wings: false,
            seed: 'Thánh vật nhật luân đối xứng Mandala',
          },
          evolution: null,
          base_stats: { hp: 1600, atk: 200, def: 120 },
        },
        rendering: {
          core_body_source: { r2_key: 'intake/pet/solar_relic_v33/core.png', sha256: sampleSha },
        },
        choreography: {
          battle_entry: 'simultaneous_idle',
          motion_rig: 'radiant_emblem',
          motion_preset: 'radiant_emblem',
        },
        audio: { fallback_element: 'metal', fallback_material: 'armored_metal' },
        skill_cards: [{ id: 'mandala_pulse', execution_sequence: [{ action: 'BOARD_MUTATE', operation: 'CONVERT_GEMS' }] }],
      }),
    );

    const cachedCore = path.join(tempRoot, '.asset-cache', 'intake', 'pet', 'solar_relic_v33');
    await mkdir(cachedCore, { recursive: true });
    await writeFile(path.join(cachedCore, 'core.png'), sampleRaw);
    const buildV33 = await buildPetLocal({
      petKey: 'solar_relic_v33',
      rootDir: tempRoot,
      skipSync: true,
      runSim: async () => {},
      log: () => {},
    });
    assert.equal(buildV33.runtimeMeta.motion_rig, 'radiant_emblem');
    for (const [stem, size] of [['sprite', 512], ['portrait_128', 128], ['silhouette', 200]]) {
      for (const ext of ['png', 'webp']) {
        const image = await sharp(path.join(buildV33.runtimeDir, stem + '.' + ext)).metadata();
        assert.equal(image.width, size);
        assert.equal(image.height, size / 2);
        assert.equal(image.hasAlpha, true);
      }
    }
    assert.deepEqual(await readFile(path.join(cachedCore, 'core.png')), sampleRaw);
    const pubV33 = await publishBundle({
      assetType: 'pet',
      assetKey: 'solar_relic_v33',
      rootDir: tempRoot,
      dryRun: true,
    });
    assert.equal(pubV33.manifest.manifest_version, '3.3.0');
    assert.deepEqual(pubV33.manifest.required_capabilities.motion_rigs, ['radiant_emblem']);
    assert.deepEqual(validateAssetManifest(pubV33.manifest), { valid: true, errors: [] });
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
