import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  formatAssetVersion,
  type AssetManifestV32,
  type EngineCapabilities,
  type PetBlueprintV32,
} from '../../packages/asset-manifest-core/src/index';
import { createApp } from '../../apps/platform-api/src/app';
import type { CatalogCachePort } from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/application/service';
import {
  CATALOG_VERSION_KEY,
  catalogManifestCacheKey,
} from '../../apps/platform-api/src/features/gameplay/modules/asset-releases/domain/catalog-cache';
import { totp } from '../../apps/platform-api/src/features/identity/modules/operators/infrastructure/operator-crypto';
import { OperatorService } from '../../apps/platform-api/src/features/identity/modules/operators/application/operator-service';
import { readConfig } from '../../apps/platform-api/src/shared/config/environment';
import { migrate } from '../../apps/platform-api/src/shared/database/migrations';

const SHA_VFX = '1111111111111111111111111111111111111111111111111111111111111111';
const SHA_PET_V1 = '2222222222222222222222222222222222222222222222222222222222222222';
const SHA_PET_V2 = '3333333333333333333333333333333333333333333333333333333333333333';

const origin = 'http://127.0.0.1:3400';
const factor = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const password = 'synthetic-asset-release-operator-pw';

let admin: Pool;
let pool: Pool;
let server: Awaited<ReturnType<typeof createApp>>;
let schema: string;
let now: number;
let opKey: string;
let mantisBlueprint: PetBlueprintV32;
let capabilities: EngineCapabilities;
let existingR2Keys: Set<string>;
let redisMap: Map<string, string>;

function makeVfxManifest(): AssetManifestV32 {
  const version = formatAssetVersion(1, 0, 0, SHA_VFX);
  const key = 'vfx_wood_emerald_cross_slash';
  return {
    manifest_version: '3.2.0',
    asset_type: 'vfx',
    asset_key: key,
    display_name: 'Emerald Cross Slash VFX',
    version,
    content_sha256: SHA_VFX,
    r2_prefix: `bundles/vfx/${key}/${version}/`,
    files: [
      {
        path: 'vfx.json',
        r2_key: `bundles/vfx/${key}/${version}/vfx.json`,
        sha256: SHA_VFX,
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

function makePetManifest(minor: number, sha: string, displayName: string): AssetManifestV32 {
  const version = formatAssetVersion(1, minor, 0, sha);
  const key = mantisBlueprint.pet.id;
  return {
    manifest_version: '3.2.0',
    asset_type: 'pet',
    asset_key: key,
    display_name: displayName,
    version,
    content_sha256: sha,
    r2_prefix: `bundles/pet/${key}/${version}/`,
    files: [
      {
        path: 'runtime_meta.json',
        r2_key: `bundles/pet/${key}/${version}/runtime_meta.json`,
        sha256: sha,
        size_bytes: 1024,
        mime_type: 'application/json',
      },
    ],
    required_capabilities: {
      min_engine_schema: '3.2.0',
      board_ops: ['CONVERT_GEMS'],
      motion_presets: [mantisBlueprint.choreography.motion_preset],
      statuses: [],
    },
    asset_dependencies: [
      {
        asset_type: 'vfx',
        asset_key: 'vfx_wood_emerald_cross_slash',
        min_version: 'v1.0.0',
      },
    ],
    qa_report: {
      validated: true,
      sim_matches: 20,
      sim_crashes: 0,
      checked_at: '2026-12-09T05:00:00Z',
    },
    payload: {
      blueprint: {
        ...mantisBlueprint,
        pet: {
          ...mantisBlueprint.pet,
          name: displayName,
        },
      },
    },
    published_at: '2026-12-09T05:05:00Z',
    published_by: 'local-studio',
  };
}

beforeAll(async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '');
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^aetheria_soulbound_test(?:_|$)/.test(url.pathname.slice(1))) {
    throw new Error('Disposable TEST_DATABASE_URL required');
  }
  admin = new Pool({ connectionString: url.toString() });

  const bpRaw = await readFile(resolve('assets/intake/pet/wood_jade_mantis_s/blueprint.json'), 'utf8');
  mantisBlueprint = JSON.parse(bpRaw) as PetBlueprintV32;
  const capRaw = await readFile(resolve('assets/style-guide/registries/capabilities.json'), 'utf8');
  capabilities = JSON.parse(capRaw) as EngineCapabilities;
});

beforeEach(async () => {
  schema = `asset_releases_${randomUUID().replaceAll('-', '')}`;
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.searchParams.set('options', `-c search_path=${schema}`);
  pool = new Pool({ connectionString: url.toString() });
  await migrate(pool);

  now = Date.now();
  opKey = randomBytes(32).toString('hex');
  await new OperatorService(pool, opKey, () => now - 60000).bootstrap({
    password,
    totpSecret: factor,
    code: totp(factor, now - 60000),
  });

  const vfxV1 = makeVfxManifest();
  const petV1 = makePetManifest(0, SHA_PET_V1, 'Bọ Ngựa Ngọc Bích v1');
  const petV2 = makePetManifest(1, SHA_PET_V2, 'Bọ Ngựa Ngọc Bích v2');
  const allManifests = [vfxV1, petV1, petV2];
  existingR2Keys = new Set(allManifests.flatMap((m) => m.files.map((f) => f.r2_key)));

  redisMap = new Map<string, string>();
  const redisSpy: CatalogCachePort = {
    async get(key) {
      return redisMap.get(key) ?? null;
    },
    async set(key, value) {
      redisMap.set(key, value);
    },
    async delete(key) {
      redisMap.delete(key);
    },
  };

  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_URL: url.toString(),
    SESSION_SECRET: 'synthetic-runtime-player-secret-'.repeat(2),
    ADMIN_ORIGIN: origin,
    OPERATOR_AUTH_KEY: opKey,
  });

  server = await createApp(config, pool, false, {
    now: () => now,
    universalAssets: {
      capabilities,
      bundles: {
        async listPublishedManifests() {
          return { manifests: allManifests, existingR2Keys };
        },
      },
      redis: redisSpy,
    },
  });
});

afterEach(async () => {
  await server?.app.close();
  await pool?.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
});

afterAll(async () => {
  await admin.end();
});

async function operatorLogin(): Promise<{ cookie: string; csrf: string }> {
  const res = await server.http.inject({
    method: 'POST',
    url: '/v1/operator/login',
    headers: { origin },
    payload: { password, code: totp(factor, now) },
  });
  expect(res.statusCode).toBe(200);
  return {
    cookie: String(res.headers['set-cookie']).split(';')[0],
    csrf: res.json().csrfToken as string,
  };
}

it('blocks releasing a pet in PostgreSQL when its VFX dependency is missing from live catalog', async () => {
  const op = await operatorLogin();
  const petV1 = makePetManifest(0, SHA_PET_V1, 'Bọ Ngựa Ngọc Bích v1');

  const blockedRes = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/execute',
    headers: { origin, cookie: op.cookie, 'x-csrf-token': op.csrf },
    payload: {
      items: [{ asset_type: 'pet', asset_key: petV1.asset_key, version: petV1.version }],
    },
  });
  expect(blockedRes.statusCode).toBe(422);

  const state = await pool.query<{ active_catalog_version: string | number }>(
    'SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE',
  );
  expect(Number(state.rows[0].active_catalog_version)).toBe(0);
  expect((await pool.query('SELECT 1 FROM game_assets')).rowCount).toBe(0);
  expect((await pool.query('SELECT 1 FROM pets')).rowCount).toBe(0);
  expect((await pool.query('SELECT 1 FROM pet_skill_cards')).rowCount).toBe(0);
});

it('executes atomic batch release into PostgreSQL, projects pets/cards, invalidates Redis, and supports delta manifest sync', async () => {
  const op = await operatorLogin();
  const vfxV1 = makeVfxManifest();
  const petV1 = makePetManifest(0, SHA_PET_V1, 'Bọ Ngựa Ngọc Bích v1');

  await redisMap.set(CATALOG_VERSION_KEY, '0');
  await redisMap.set(catalogManifestCacheKey(0), '{"stale":true}');

  const batchRes = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/execute',
    headers: { origin, cookie: op.cookie, 'x-csrf-token': op.csrf },
    payload: {
      items: [
        { asset_type: 'vfx', asset_key: vfxV1.asset_key, version: vfxV1.version },
        { asset_type: 'pet', asset_key: petV1.asset_key, version: petV1.version },
      ],
      release_notes: 'Atomic VFX + Mantis S release',
    },
  });
  expect(batchRes.statusCode).toBe(200);
  expect(batchRes.json()).toMatchObject({
    catalog_version: 1,
    action: 'BATCH_RELEASE',
  });

  expect((await pool.query('SELECT 1 FROM game_assets')).rowCount).toBe(2);
  expect((await pool.query('SELECT 1 FROM game_asset_versions')).rowCount).toBe(2);
  expect((await pool.query('SELECT 1 FROM asset_release_batches')).rowCount).toBe(1);

  const petRows = await pool.query<{ pet_id: string; active_version: string; progression_type: string }>(
    'SELECT pet_id, active_version, progression_type FROM pets',
  );
  expect(petRows.rows).toEqual([
    {
      pet_id: 'wood_jade_mantis_s',
      active_version: petV1.version,
      progression_type: 'fixed_legendary',
    },
  ]);
  expect((await pool.query('SELECT card_id FROM pet_skill_cards WHERE pet_id = $1', ['wood_jade_mantis_s'])).rowCount).toBe(
    mantisBlueprint.skill_cards.length,
  );

  expect(redisMap.get(CATALOG_VERSION_KEY)).toBe('1');
  expect(redisMap.has(catalogManifestCacheKey(0))).toBe(false);

  const manifestFull = await server.http.inject({ url: '/api/catalog/manifest' });
  expect(manifestFull.statusCode).toBe(200);
  expect(manifestFull.headers['x-catalog-version']).toBe('1');
  expect(manifestFull.json().unchanged).toBe(false);
  expect(manifestFull.json().assets).toHaveLength(2);

  const manifestDelta = await server.http.inject({ url: '/api/catalog/manifest?since=1' });
  expect(manifestDelta.statusCode).toBe(200);
  expect(manifestDelta.json()).toMatchObject({
    catalog_version: 1,
    unchanged: true,
    assets: [],
  });
});

it('supports immutable version timeline, 1-click PostgreSQL rollback, and release status toggling', async () => {
  const op = await operatorLogin();
  const vfxV1 = makeVfxManifest();
  const petV1 = makePetManifest(0, SHA_PET_V1, 'Bọ Ngựa Ngọc Bích v1');
  const petV2 = makePetManifest(1, SHA_PET_V2, 'Bọ Ngựa Ngọc Bích v2');

  const res1 = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/execute',
    headers: { origin, cookie: op.cookie, 'x-csrf-token': op.csrf },
    payload: {
      items: [
        { asset_type: 'vfx', asset_key: vfxV1.asset_key, version: vfxV1.version },
        { asset_type: 'pet', asset_key: petV1.asset_key, version: petV1.version },
      ],
    },
  });
  expect(res1.statusCode).toBe(200);

  const res2 = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/execute',
    headers: { origin, cookie: op.cookie, 'x-csrf-token': op.csrf },
    payload: {
      items: [{ asset_type: 'pet', asset_key: petV2.asset_key, version: petV2.version }],
    },
  });
  expect(res2.statusCode).toBe(200);
  expect(res2.json().catalog_version).toBe(2);

  const timelineRes = await server.http.inject({
    url: '/api/admin/releases/pet/wood_jade_mantis_s/versions',
    headers: { cookie: op.cookie },
  });
  expect(timelineRes.statusCode).toBe(200);
  expect(timelineRes.json().versions.map((v: { version: string }) => v.version)).toEqual([
    petV2.version,
    petV1.version,
  ]);

  const rollbackRes = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/pet/wood_jade_mantis_s/rollback',
    headers: { origin, cookie: op.cookie, 'x-csrf-token': op.csrf },
    payload: { target_version: petV1.version, reason: 'Revert to v1' },
  });
  expect(rollbackRes.statusCode).toBe(200);
  expect(rollbackRes.json()).toMatchObject({
    catalog_version: 3,
    previous_version: petV2.version,
    active_version: petV1.version,
  });

  const petAfterRollback = await pool.query<{ active_version: string; name: string }>(
    'SELECT active_version, name FROM pets WHERE pet_id = $1',
    ['wood_jade_mantis_s'],
  );
  expect(petAfterRollback.rows[0]).toEqual({
    active_version: petV1.version,
    name: 'Bọ Ngựa Ngọc Bích v1',
  });

  const disableRes = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/pet/wood_jade_mantis_s/status',
    headers: { origin, cookie: op.cookie, 'x-csrf-token': op.csrf },
    payload: { status: 'disabled', reason: 'Emergency kill switch' },
  });
  expect(disableRes.statusCode).toBe(200);
  expect(disableRes.json().catalog_version).toBe(4);

  const manifestWhileDisabled = await server.http.inject({ url: '/api/catalog/manifest' });
  expect(manifestWhileDisabled.json().assets.map((a: { asset_key: string }) => a.asset_key)).toEqual([
    'vfx_wood_emerald_cross_slash',
  ]);
});

it('fails closed on missing operator auth or CSRF while keeping catalog manifest readable', async () => {
  const op = await operatorLogin();
  const vfxV1 = makeVfxManifest();

  const noAuthQueue = await server.http.inject({ url: '/api/admin/releases/queue' });
  expect(noAuthQueue.statusCode).toBe(401);

  const noCsrfRelease = await server.http.inject({
    method: 'POST',
    url: '/api/admin/releases/execute',
    headers: { origin, cookie: op.cookie },
    payload: {
      items: [{ asset_type: 'vfx', asset_key: vfxV1.asset_key, version: vfxV1.version }],
    },
  });
  expect(noCsrfRelease.statusCode).toBe(403);

  const publicManifest = await server.http.inject({ url: '/api/catalog/manifest' });
  expect(publicManifest.statusCode).toBe(200);
  expect(publicManifest.json()).toMatchObject({ catalog_version: 0, assets: [] });
});
