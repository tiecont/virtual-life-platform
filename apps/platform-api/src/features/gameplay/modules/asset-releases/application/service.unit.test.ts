import { describe, expect, it } from 'vitest';
import {
  formatAssetVersion,
  type AssetManifestV32,
  type EngineCapabilities,
} from '@aetheria/asset-manifest-core';
import type { Pool, PoolClient } from 'pg';
import {
  InMemoryAssetReleaseStore,
  PostgresAssetReleaseStore,
} from '../infrastructure/store';
import { UniversalAssetReleaseService } from './service';
import { CATALOG_VERSION_KEY, catalogManifestCacheKey } from '../domain/catalog-cache';

const SHA_1 = '1111111111111111111111111111111111111111111111111111111111111111';
const SHA_2 = '2222222222222222222222222222222222222222222222222222222222222222';
const SHA_3 = '3333333333333333333333333333333333333333333333333333333333333333';

const CAPABILITIES: EngineCapabilities = {
  schema_version: '3.2.0',
  engine_schema_version: '3.2.0',
  board_ops: ['CONVERT_GEMS'],
  motion_presets: ['motion_insect_dart'],
  statuses: ['burn'],
};

function makeVfxManifest(): AssetManifestV32 {
  const version = formatAssetVersion(1, 0, 0, SHA_1);
  return {
    manifest_version: '3.2.0',
    asset_type: 'vfx',
    asset_key: 'vfx_wood_emerald_cross_slash',
    display_name: 'Ngọc Liềm Trảm VFX',
    version,
    content_sha256: SHA_1,
    r2_prefix: `bundles/vfx/vfx_wood_emerald_cross_slash/${version}/`,
    files: [
      {
        path: 'vfx.json',
        r2_key: `bundles/vfx/vfx_wood_emerald_cross_slash/${version}/vfx.json`,
        sha256: SHA_2,
        size_bytes: 512,
        mime_type: 'application/json',
      },
    ],
    required_capabilities: {
      min_engine_schema: '3.2.0',
      board_ops: [],
      motion_presets: [],
      statuses: [],
    },
    asset_dependencies: [],
    qa_report: { validated: true, checked_at: '2026-12-09T05:00:00Z' },
    payload: {},
    published_at: '2026-12-09T05:05:00Z',
    published_by: 'local-studio',
  };
}

function makePetManifest(
  sha: string,
  minor = 0,
  displayName = 'Bọ Ngựa Ngọc Bích',
): AssetManifestV32 {
  const version = formatAssetVersion(1, minor, 0, sha);
  return {
    manifest_version: '3.2.0',
    asset_type: 'pet',
    asset_key: 'wood_jade_mantis_s',
    display_name: displayName,
    version,
    content_sha256: sha,
    r2_prefix: `bundles/pet/wood_jade_mantis_s/${version}/`,
    files: [
      {
        path: 'sprite.webp',
        r2_key: `bundles/pet/wood_jade_mantis_s/${version}/sprite.webp`,
        sha256: SHA_1,
        size_bytes: 40000,
        mime_type: 'image/webp',
      },
    ],
    required_capabilities: {
      min_engine_schema: '3.2.0',
      board_ops: ['CONVERT_GEMS'],
      motion_presets: ['motion_insect_dart'],
      statuses: [],
    },
    asset_dependencies: [
      { asset_type: 'vfx', asset_key: 'vfx_wood_emerald_cross_slash', min_version: 'v1.0.0' },
    ],
    qa_report: {
      validated: true,
      sim_matches: 20,
      sim_crashes: 0,
      checked_at: '2026-12-09T05:00:00Z',
    },
    payload: {
      blueprint: {
        schema_version: '3.2.0',
        pet: {
          id: 'wood_jade_mantis_s',
          name: displayName,
          element: 'wood',
          tier: 'S',
          progression_type: 'fixed_legendary',
        },
        skill_cards: [{ id: 'ngoc_liem_doat_menh', name: 'Ngọc Liềm Đoạt Mệnh', rarity: 'S' }],
      },
    },
    published_at: '2026-12-09T05:05:00Z',
    published_by: 'local-studio',
  };
}

function createFakeRedis() {
  const map = new Map<string, string>();
  return {
    map,
    async get(key: string) {
      return map.get(key) ?? null;
    },
    async set(key: string, value: string) {
      map.set(key, value);
    },
    async delete(key: string) {
      return map.delete(key);
    },
  };
}

describe('UniversalAssetReleaseService (Release Control Tower & Redis/Postgres)', () => {
  it('uses the database version even with an old Redis pointer and survives a cache outage', async () => {
    const store = new InMemoryAssetReleaseStore();
    const cache = createFakeRedis();
    const service = new UniversalAssetReleaseService(store, CAPABILITIES, undefined, cache);
    const first = await service.getRuntimeManifest();
    cache.map.set(CATALOG_VERSION_KEY, String(first.catalog_version));

    const manifest = makeVfxManifest();
    await store.executeBatchRelease({ manifests: [manifest], actor: 'admin-1', releaseNotes: '', engineCapabilities: CAPABILITIES });
    expect((await service.getRuntimeManifest(first.catalog_version)).assets).toHaveLength(1);

    const unavailable = async () => { throw Error('Redis unavailable'); };
    const uncached = new UniversalAssetReleaseService(store, CAPABILITIES, undefined, {
      get: unavailable, set: unavailable, delete: unavailable,
    });
    const disabled = await uncached.setStatus({ assetType: 'vfx', assetKey: manifest.asset_key, status: 'disabled', actor: 'admin-1' });
    expect(await uncached.getRuntimeManifest()).toMatchObject({ catalog_version: disabled.catalog_version, unchanged: false, assets: [] });
  });

  it('blocks unreleased dependencies singly, succeeds with atomic Batch Release, invalidates Redis, and supports 1-Click Rollback', async () => {
    const store = new InMemoryAssetReleaseStore();
    const redis = createFakeRedis();
    const vfx = makeVfxManifest();
    const petV1 = makePetManifest(SHA_2, 0, 'Bọ Ngựa Ngọc Bích');
    const petV2 = makePetManifest(SHA_3, 1, 'Bọ Ngựa Ngọc Bích v2');

    const service = new UniversalAssetReleaseService(
      store,
      CAPABILITIES,
      {
        async listPublishedManifests() {
          return { manifests: [vfx, petV1, petV2] };
        },
      },
      redis,
    );

    // 1. Release Queue detects NEW items and blocks petV1 singly because VFX isn't released yet.
    const queue1 = await service.getReleaseQueue();
    const queuedPet = queue1.queue.find((q) => q.asset_key === 'wood_jade_mantis_s' && q.version === petV1.version);
    expect(queuedPet?.tag).toBe('NEW');
    expect(queuedPet?.gate.status).toBe('BLOCKED');

    await expect(
      service.executeRelease({
        items: [{ asset_type: 'pet', asset_key: petV1.asset_key, version: petV1.version }],
        actor: 'admin-1',
      }),
    ).rejects.toThrow(/BLOCKED/);

    // 2. Atomic Batch Release (VFX + Pet v1) passes Compatibility Gate and updates catalog_version + Redis + domain projection.
    const batchRes = await service.executeRelease({
      items: [
        { asset_type: 'vfx', asset_key: vfx.asset_key, version: vfx.version },
        { asset_type: 'pet', asset_key: petV1.asset_key, version: petV1.version },
      ],
      actor: 'admin-1',
      releaseNotes: 'Initial mantis batch',
    });
    expect(batchRes.catalog_version).toBe(1);
    expect(batchRes.action).toBe('BATCH_RELEASE');
    expect(redis.map.get(CATALOG_VERSION_KEY)).toBe('1');
    expect(store.projectedPets.get('wood_jade_mantis_s')?.active_version).toBe(petV1.version);

    // 3. Runtime catalog manifest endpoint serves delta changes cleanly and caches by catalog_version.
    const snap1 = await service.getRuntimeManifest(0);
    expect(snap1.unchanged).toBe(false);
    expect(snap1.catalog_version).toBe(1);
    expect(snap1.assets).toHaveLength(2);
    expect(redis.map.has(catalogManifestCacheKey(1))).toBe(true);

    const unchanged = await service.getRuntimeManifest(1);
    expect(unchanged.unchanged).toBe(true);
    expect(unchanged.assets).toEqual([]);

    // 4. Release Pet v2 -> supersedes v1, invalidates v1 cache key, advances catalog_version to 2.
    const releaseV2 = await service.executeRelease({
      items: [{ asset_type: 'pet', asset_key: petV2.asset_key, version: petV2.version }],
      actor: 'admin-1',
    });
    expect(releaseV2.catalog_version).toBe(2);
    expect(redis.map.get(CATALOG_VERSION_KEY)).toBe('2');
    expect(redis.map.has(catalogManifestCacheKey(1))).toBe(false);

    // 5. 1-Click Rollback back to v1 restores active_version & domain projection atomically at catalog_version 3.
    const rollback = await service.rollback({
      assetType: 'pet',
      assetKey: 'wood_jade_mantis_s',
      targetVersion: petV1.version,
      actor: 'admin-1',
      reason: 'Hotfix rollback',
    });
    expect(rollback.catalog_version).toBe(3);
    expect(rollback.previous_version).toBe(petV2.version);
    expect(rollback.active_version).toBe(petV1.version);
    expect(store.projectedPets.get('wood_jade_mantis_s')?.active_version).toBe(petV1.version);

    // 6. Emergency disable removes asset from runtime released manifest.
    await service.setStatus({
      assetType: 'pet',
      assetKey: 'wood_jade_mantis_s',
      status: 'disabled',
      actor: 'admin-1',
    });
    const afterDisable = await service.getRuntimeManifest(0);
    expect(afterDisable.catalog_version).toBe(4);
    expect(afterDisable.assets.map((a) => a.asset_key)).toEqual(['vfx_wood_emerald_cross_slash']);
  });

  it('executes PostgresAssetReleaseStore within SQL BEGIN/FOR UPDATE/COMMIT and rolls back on blocked release', async () => {
    const queries: string[] = [];
    const fakeClient = {
      async query(sql: string) {
        queries.push(sql.trim().split(/\s+/).slice(0, 4).join(' '));
        if (sql.includes('SELECT active_catalog_version')) {
          return { rows: [{ active_catalog_version: 5 }] };
        }
        if (sql.includes('FROM game_assets')) {
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO asset_release_batches')) {
          return { rows: [{ id: 42 }] };
        }
        return { rows: [] };
      },
      release() {},
    } as unknown as PoolClient;

    const fakePool = {
      async query() {
        return { rows: [] };
      },
      async connect() {
        return fakeClient;
      },
    } as unknown as Pool;

    const pgStore = new PostgresAssetReleaseStore(fakePool);

    // Blocked Pet release must issue ROLLBACK without committing.
    await expect(
      pgStore.executeBatchRelease({
        manifests: [makePetManifest(SHA_2)],
        actor: 'admin-pg',
        releaseNotes: 'blocked',
        engineCapabilities: CAPABILITIES,
      }),
    ).rejects.toThrow(/BLOCKED/);
    expect(queries[0]).toBe('BEGIN');
    expect(queries).toContain('ROLLBACK');
    expect(queries).not.toContain('COMMIT');

    // Valid VFX release must COMMIT atomically.
    queries.length = 0;
    const res = await pgStore.executeBatchRelease({
      manifests: [makeVfxManifest()],
      actor: 'admin-pg',
      releaseNotes: 'vfx go live',
      engineCapabilities: CAPABILITIES,
    });
    expect(res.catalog_version).toBe(6);
    expect(res.batch_id).toBe(42);
    expect(queries).toContain('BEGIN');
    expect(queries).toContain('COMMIT');
    expect(queries).not.toContain('ROLLBACK');
  });
});
