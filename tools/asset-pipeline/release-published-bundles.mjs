#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  ASSET_TYPES,
  evaluateCompatibilityGate,
  isFixedLegendaryTier,
  validateAssetManifest,
} from '../../packages/asset-manifest-core/dist/index.js';

const { Pool } = pg;

const WING_QUOTA_MAX_RATIO = 0.25;

function assetIdentity(type, key) {
  return `${type}:${key}`;
}

export function isWingedPetManifest(manifest) {
  if (manifest?.asset_type !== 'pet') return false;
  const axes = manifest?.payload?.blueprint?.pet?.design_axes;
  return Boolean(axes?.has_wings === true || axes?.silhouette_anchor === 'winged_majesty');
}

export async function collectRuntimeBundleManifests({
  rootDir = process.cwd(),
  keysFilter = null,
} = {}) {
  const runtimeRoot = path.join(rootDir, 'assets', 'runtime');
  const manifests = [];

  for (const assetType of ASSET_TYPES) {
    const typeDir = path.join(runtimeRoot, assetType);
    let entries;
    try {
      entries = await readdir(typeDir, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const assetKey = entry.name;
      if (keysFilter && !keysFilter.has(assetIdentity(assetType, assetKey)) && !keysFilter.has(assetKey)) {
        continue;
      }
      const manifestPath = path.join(typeDir, assetKey, 'manifest.json');
      try {
        const raw = await readFile(manifestPath, 'utf8');
        const parsed = JSON.parse(raw);
        manifests.push(parsed);
      } catch {
        // Ignore unbuilt directories lacking manifest.json
      }
    }
  }

  return manifests;
}

export async function loadEngineCapabilities(rootDir = process.cwd()) {
  const registryPath = path.join(rootDir, 'assets', 'style-guide', 'registries', 'capabilities.json');
  return JSON.parse(await readFile(registryPath, 'utf8'));
}

export function evaluateBatchReleasePlan({
  manifests,
  engineCapabilities,
  releasedAssets = [],
}) {
  const petManifests = manifests.filter((m) => m.asset_type === 'pet');
  const existingPets = releasedAssets.filter(
    (r) =>
      r.asset_type === 'pet' &&
      r.status === 'released' &&
      !petManifests.some((c) => c.asset_key === r.asset_key),
  );

  let wingedCount = 0;
  for (const m of petManifests) {
    if (isWingedPetManifest(m)) wingedCount += 1;
  }
  for (const r of existingPets) {
    if (isWingedPetManifest(r.active_manifest)) wingedCount += 1;
  }
  const totalPets = petManifests.length + existingPets.length;
  const wingedRatio = totalPets > 0 ? wingedCount / totalPets : 0;
  const wingQuotaOk = wingedRatio <= WING_QUOTA_MAX_RATIO;

  const ready = [];
  const blocked = [];

  for (const manifest of manifests) {
    const schemaCheck = validateAssetManifest(manifest);
    if (!schemaCheck.valid) {
      blocked.push({
        asset_type: manifest?.asset_type ?? 'unknown',
        asset_key: manifest?.asset_key ?? 'unknown',
        version: manifest?.version ?? 'unknown',
        reasons: schemaCheck.errors,
      });
      continue;
    }

    const report = evaluateCompatibilityGate(manifest, {
      engineCapabilities,
      releasedAssets,
      batchManifests: manifests,
    });
    if (report.status === 'READY') {
      ready.push({ manifest, report });
    } else {
      blocked.push({
        asset_type: manifest.asset_type,
        asset_key: manifest.asset_key,
        version: manifest.version,
        reasons: report.blocking_reasons ?? [],
      });
    }
  }

  return {
    totalBundles: manifests.length,
    totalPets,
    wingedCount,
    wingedRatio,
    wingQuotaOk,
    ready,
    blocked,
    allPassed: wingQuotaOk && blocked.length === 0 && ready.length > 0,
  };
}

async function applyAtomicPostgresRelease(client, { plan, actor, releaseNotes }) {
  await client.query('BEGIN');
  try {
    const stateRes = await client.query(
      'SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE FOR UPDATE',
    );
    const currentVersion =
      stateRes.rows.length > 0 ? Number(stateRes.rows[0].active_catalog_version) : 0;
    const nextVersion = currentVersion + 1;

    if (stateRes.rows.length === 0) {
      await client.query(
        'INSERT INTO game_catalog_state (singleton, active_catalog_version) VALUES (TRUE, $1)',
        [nextVersion],
      );
    }

    const batchItems = plan.ready.map(({ manifest }) => ({
      asset_type: manifest.asset_type,
      asset_key: manifest.asset_key,
      version: manifest.version,
      r2_prefix: manifest.r2_prefix,
      content_sha256: manifest.content_sha256,
    }));

    const batchAction = plan.ready.length === 1 ? 'RELEASE' : 'BATCH_RELEASE';
    const batchRes = await client.query(
      `INSERT INTO asset_release_batches (catalog_version, action, actor, summary, items_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id`,
      [
        nextVersion,
        batchAction,
        actor,
        `CLI Release (${plan.ready.length} bundles, v${nextVersion})`,
        JSON.stringify(batchItems),
      ],
    );
    const batchId = Number(batchRes.rows[0].id);

    for (const { manifest } of plan.ready) {
      await client.query(
        `UPDATE game_asset_versions
         SET state = 'superseded'
         WHERE asset_type = $1 AND asset_key = $2 AND state = 'released'`,
        [manifest.asset_type, manifest.asset_key],
      );

      await client.query(
        `INSERT INTO game_asset_versions
         (asset_type, asset_key, version, r2_prefix, content_sha256, manifest, state, release_batch_id, released_by, release_notes)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'released', $7, $8, $9)
         ON CONFLICT (asset_type, asset_key, version) DO UPDATE SET
           state = 'released',
           release_batch_id = EXCLUDED.release_batch_id,
           released_at = NOW(),
           released_by = EXCLUDED.released_by,
           release_notes = EXCLUDED.release_notes`,
        [
          manifest.asset_type,
          manifest.asset_key,
          manifest.version,
          manifest.r2_prefix,
          manifest.content_sha256,
          JSON.stringify(manifest),
          batchId,
          actor,
          releaseNotes,
        ],
      );

      await client.query(
        `INSERT INTO game_assets
         (asset_type, asset_key, display_name, status, active_version, active_r2_prefix, active_manifest, updated_at, updated_by)
         VALUES ($1, $2, $3, 'released', $4, $5, $6::jsonb, NOW(), $7)
         ON CONFLICT (asset_type, asset_key) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           status = 'released',
           active_version = EXCLUDED.active_version,
           active_r2_prefix = EXCLUDED.active_r2_prefix,
           active_manifest = EXCLUDED.active_manifest,
           updated_at = NOW(),
           updated_by = EXCLUDED.updated_by`,
        [
          manifest.asset_type,
          manifest.asset_key,
          manifest.display_name,
          manifest.version,
          manifest.r2_prefix,
          JSON.stringify(manifest),
          actor,
        ],
      );

      if (manifest.asset_type === 'pet' && manifest.payload?.blueprint) {
        const bp = manifest.payload.blueprint;
        const pet = bp.pet ?? {};
        const petId = pet.id || manifest.asset_key;
        const progressionType =
          pet.progression_type ?? (isFixedLegendaryTier(String(pet.tier)) ? 'fixed_legendary' : 'evolvable');
        await client.query(
          `INSERT INTO pets
           (pet_id, name, element, tier, progression_type, active_version, r2_prefix, blueprint, status, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'released', NOW())
           ON CONFLICT (pet_id) DO UPDATE SET
             name = EXCLUDED.name,
             element = EXCLUDED.element,
             tier = EXCLUDED.tier,
             progression_type = EXCLUDED.progression_type,
             active_version = EXCLUDED.active_version,
             r2_prefix = EXCLUDED.r2_prefix,
             blueprint = EXCLUDED.blueprint,
             status = 'released',
             updated_at = NOW()`,
          [
            petId,
            pet.name || manifest.display_name,
            pet.element || 'metal',
            pet.tier || 'common_1',
            progressionType,
            manifest.version,
            manifest.r2_prefix,
            JSON.stringify(bp),
          ],
        );

        for (const card of bp.skill_cards ?? []) {
          if (!card?.id) continue;
          await client.query(
            `INSERT INTO pet_skill_cards (card_id, pet_id, name, rarity, card_json, updated_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
             ON CONFLICT (card_id) DO UPDATE SET
               pet_id = EXCLUDED.pet_id,
               name = EXCLUDED.name,
               rarity = EXCLUDED.rarity,
               card_json = EXCLUDED.card_json,
               updated_at = NOW()`,
            [
              card.id,
              petId,
              card.name || card.id,
              card.rarity || pet.tier || 'common_1',
              JSON.stringify(card),
            ],
          );
        }
      }
    }

    await client.query(
      'UPDATE game_catalog_state SET active_catalog_version = $1, updated_at = NOW() WHERE singleton = TRUE',
      [nextVersion],
    );
    await client.query('COMMIT');

    return {
      committed: true,
      batchId,
      catalogVersion: nextVersion,
      releasedCount: plan.ready.length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

export async function releasePublishedBundles({
  rootDir = process.cwd(),
  dryRun = true,
  execute = false,
  strict = false,
  releaseReady = false,
  databaseUrl = '',
  keysFilter = null,
  actor = 'release-cli',
  releaseNotes = 'SOP v3.3 Control Tower Stage 2 Promotion',
  pgClient = null,
} = {}) {
  const manifests = await collectRuntimeBundleManifests({ rootDir, keysFilter });
  if (manifests.length === 0) {
    throw new Error('No built runtime manifest.json files found under assets/runtime/');
  }
  const engineCapabilities = await loadEngineCapabilities(rootDir);

  let pool = null;
  let client = pgClient;
  let releasedAssets = [];

  try {
    if (!dryRun && execute) {
      if (!client) {
        if (!databaseUrl) {
          throw new Error('SOP Law 13 violation: --database-url is required with --execute');
        }
        pool = new Pool({ connectionString: databaseUrl, max: 2 });
        client = await pool.connect();
      }
      const res = await client.query(
        'SELECT asset_type, asset_key, status, active_version, active_r2_prefix, active_manifest FROM game_assets',
      );
      releasedAssets = res.rows;
    }

    const plan = evaluateBatchReleasePlan({
      manifests,
      engineCapabilities,
      releasedAssets,
    });

    const batchDigest = createHash('sha256')
      .update(
        plan.ready
          .map((r) => `${r.manifest.asset_type}:${r.manifest.asset_key}@${r.manifest.version}`)
          .join('\n'),
      )
      .digest('hex')
      .slice(0, 12);

    if (!plan.wingQuotaOk) {
      throw new Error(
        `SOP Law 4 Wing Quota exceeded: ${plan.wingedCount}/${plan.totalPets} (${(plan.wingedRatio * 100).toFixed(2)}% > 25%)`,
      );
    }

    if (strict && !releaseReady && plan.blocked.length > 0) {
      const sample = plan.blocked
        .slice(0, 5)
        .map((b) => `${b.asset_type}:${b.asset_key} -> ${b.reasons.join('; ')}`)
        .join(' | ');
      throw new Error(`Compatibility Gate blocked ${plan.blocked.length} bundle(s): ${sample}`);
    }

    if (dryRun || !execute) {
      return {
        mode: 'dry-run',
        batchDigest,
        releaseReady,
        ...plan,
      };
    }

    if (plan.blocked.length > 0 && !releaseReady) {
      const sample = plan.blocked
        .slice(0, 5)
        .map((b) => `${b.asset_type}:${b.asset_key} -> ${b.reasons.join('; ')}`)
        .join(' | ');
      throw new Error(
        `SOP Law 14 Compatibility Gate blocked execution (${plan.blocked.length} blocked): ${sample}`,
      );
    }

    if (plan.ready.length === 0) {
      throw new Error('No compatibility-ready bundles available to release');
    }

    if (releaseReady && plan.blocked.length > 0) {
      const readyPets = plan.ready.filter((r) => r.manifest.asset_type === 'pet');
      const readyWinged = readyPets.filter((r) => r.manifest.payload?.blueprint?.pet?.design_axes?.has_wings === true).length;
      if (readyPets.length > 0 && readyWinged / readyPets.length > 0.25) {
        throw new Error(
          `SOP Law 4 Wing Quota exceeded in ready subset: ${readyWinged}/${readyPets.length}`,
        );
      }
    }

    const txResult = await applyAtomicPostgresRelease(client, {
      plan,
      actor,
      releaseNotes:
        releaseReady && plan.blocked.length > 0
          ? `${releaseNotes} (--release-ready: skipped ${plan.blocked.length} blocked)`
          : releaseNotes,
    });

    return {
      mode: 'executed',
      batchDigest,
      releaseReady,
      skippedBlockedCount: releaseReady ? plan.blocked.length : 0,
      ...plan,
      ...txResult,
    };
  } finally {
    if (pool && client) client.release();
    if (pool) await pool.end();
  }
}

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const execute = process.argv.includes('--execute');
  const dryRun = process.argv.includes('--dry-run') || !execute;
  const strict = process.argv.includes('--strict');
  const releaseReady = process.argv.includes('--release-ready');
  const databaseUrl = arg('database-url') ?? '';
  const keysRaw = arg('keys');
  const keysFilter = keysRaw ? new Set(keysRaw.split(',').map((s) => s.trim()).filter(Boolean)) : null;

  const summary = await releasePublishedBundles({
    dryRun,
    execute,
    strict,
    releaseReady,
    databaseUrl,
    keysFilter,
  });

  console.log(
    JSON.stringify(
      {
        mode: summary.mode,
        release_ready: Boolean(summary.releaseReady),
        batch_digest: summary.batchDigest,
        total_bundles: summary.totalBundles,
        ready_count: summary.ready.length,
        blocked_count: summary.blocked.length,
        ...(summary.skippedBlockedCount ? { skipped_blocked_count: summary.skippedBlockedCount } : {}),
        winged_pets: `${summary.wingedCount}/${summary.totalPets} (${(summary.wingedRatio * 100).toFixed(2)}%)`,
        wing_quota_ok: summary.wingQuotaOk,
        blocked: summary.blocked,
        ...(summary.committed ? { catalog_version: summary.catalogVersion, batch_id: summary.batchId } : {}),
      },
      null,
      2,
    ),
  );

  if (strict && summary.blocked.length > 0) {
    process.exit(1);
  }
}
