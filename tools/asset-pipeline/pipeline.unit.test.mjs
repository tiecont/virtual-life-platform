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
import { releasePublishedBundles } from './release-published-bundles.mjs';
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

    // 5. Stage 2 Control Tower Release CLI enforces Compatibility Gate, Wing Quota, and atomic TX
    const drySummary = await releasePublishedBundles({ rootDir: tempRoot, dryRun: true, strict: true });
    assert.equal(drySummary.mode, 'dry-run');
    assert.equal(drySummary.totalBundles, 3);
    assert.equal(drySummary.ready.length, 3);
    assert.equal(drySummary.wingQuotaOk, true);

    const executedQueries = [];
    const mockPgClient = {
      async query(sql, params = []) {
        executedQueries.push({ sql: sql.trim(), params });
        if (sql.includes('FROM game_assets')) return { rows: [] };
        if (sql.includes('FROM game_catalog_state')) return { rows: [{ active_catalog_version: 4 }] };
        if (sql.includes('INSERT INTO asset_release_batches')) return { rows: [{ id: 19 }] };
        return { rows: [] };
      },
    };
    const execResult = await releasePublishedBundles({
      rootDir: tempRoot,
      dryRun: false,
      execute: true,
      pgClient: mockPgClient,
      actor: 'unit-test-operator',
    });
    assert.equal(execResult.mode, 'executed');
    assert.equal(execResult.committed, true);
    assert.equal(execResult.catalogVersion, 5);
    assert.equal(execResult.batchId, 19);
    assert.equal(execResult.releasedCount, 3);
    assert.equal(executedQueries[1].sql, 'BEGIN');
    assert.equal(executedQueries.at(-1).sql, 'COMMIT');

    // 6. Verify --release-ready promotes ready bundles cleanly while strict default blocks missing dependency
    const blockedManifestPath = path.join(tempRoot, 'assets', 'runtime', 'vfx', 'vfx_test_slash', 'manifest.json');
    const blockedManifest = JSON.parse(await readFile(blockedManifestPath, 'utf8'));
    blockedManifest.asset_dependencies = [{ asset_type: 'ui', asset_key: 'missing_frame' }];
    await writeFile(blockedManifestPath, JSON.stringify(blockedManifest, null, 2));

    await assert.rejects(
      () =>
        releasePublishedBundles({
          rootDir: tempRoot,
          dryRun: false,
          execute: true,
          pgClient: mockPgClient,
        }),
      /Compatibility Gate blocked execution/,
    );

    const partialExec = await releasePublishedBundles({
      rootDir: tempRoot,
      dryRun: false,
      execute: true,
      releaseReady: true,
      pgClient: mockPgClient,
      actor: 'unit-test-partial',
    });
    assert.equal(partialExec.mode, 'executed');
    assert.equal(partialExec.ready.length, 2);
    assert.equal(partialExec.blocked.length, 1);
    assert.equal(partialExec.skippedBlockedCount, 1);
    assert.equal(partialExec.releasedCount, 2);

    // 7. Enforce Wing Quota > 25% block
    const v33ManifestPath = path.join(tempRoot, 'assets', 'runtime', 'pet', 'solar_relic_v33', 'manifest.json');
    const v33Manifest = JSON.parse(await readFile(v33ManifestPath, 'utf8'));
    v33Manifest.payload.blueprint.pet.design_axes.has_wings = true;
    await writeFile(v33ManifestPath, JSON.stringify(v33Manifest, null, 2));
    await assert.rejects(
      () => releasePublishedBundles({ rootDir: tempRoot, dryRun: true }),
      /Wing Quota exceeded/,
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
