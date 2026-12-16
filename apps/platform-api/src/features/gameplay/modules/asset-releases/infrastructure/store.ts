import type { Pool, PoolClient } from 'pg';
import {
  evaluateBatchCompatibilityGate,
  type ActiveAssetRecord,
  type AssetManifestV32,
  type AssetType,
  type BatchCompatibilityReport,
  type EngineCapabilities,
  type PetBlueprintV32,
} from '@aetheria/asset-manifest-core';
import { DomainError } from '../../../../../shared/common/errors';

export interface AssetVersionHistoryRecord {
  asset_type: AssetType;
  asset_key: string;
  version: string;
  r2_prefix: string;
  content_sha256: string;
  manifest: AssetManifestV32;
  state: 'released' | 'superseded' | 'rolled_back';
  release_batch_id: number | null;
  released_at: string;
  released_by: string;
  release_notes: string;
}

export interface CatalogSnapshotResponse {
  catalog_version: number;
  unchanged: boolean;
  assets: ActiveAssetRecord[];
  updated_at: string;
}

export interface ReleaseExecuteResult {
  catalog_version: number;
  batch_id: number;
  action: 'RELEASE' | 'BATCH_RELEASE';
  released: Array<{ asset_type: AssetType; asset_key: string; version: string }>;
  gate: BatchCompatibilityReport;
}

export interface RollbackResult {
  catalog_version: number;
  batch_id: number;
  asset_type: AssetType;
  asset_key: string;
  previous_version: string | null;
  active_version: string;
}

export interface AssetStatusResult {
  catalog_version: number;
  batch_id: number;
  asset_type: AssetType;
  asset_key: string;
  status: 'released' | 'disabled';
}

export interface AssetReleaseStorePort {
  getCatalogState(): Promise<{ catalog_version: number; updated_at: string }>;
  listCatalog(): Promise<{ catalog_version: number; assets: ActiveAssetRecord[]; updated_at: string }>;
  getCatalogManifest(sinceVersion?: number): Promise<CatalogSnapshotResponse>;
  listVersions(assetType: AssetType, assetKey: string): Promise<AssetVersionHistoryRecord[]>;
  executeBatchRelease(input: {
    manifests: readonly AssetManifestV32[];
    actor: string;
    releaseNotes: string;
    engineCapabilities: EngineCapabilities;
    existingR2Keys?: ReadonlySet<string>;
  }): Promise<ReleaseExecuteResult>;
  rollbackAsset(input: {
    assetType: AssetType;
    assetKey: string;
    targetVersion: string;
    actor: string;
    reason: string;
  }): Promise<RollbackResult>;
  setAssetStatus(input: {
    assetType: AssetType;
    assetKey: string;
    status: 'released' | 'disabled';
    actor: string;
    reason: string;
  }): Promise<AssetStatusResult>;
}

function asPetBlueprint(manifest: AssetManifestV32): PetBlueprintV32 | null {
  if (manifest.asset_type !== 'pet') return null;
  const candidate = manifest.payload?.blueprint;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  const bp = candidate as Partial<PetBlueprintV32>;
  if (!bp.pet?.id) return null;
  return bp as PetBlueprintV32;
}

async function projectPetDomainPostgres(
  client: PoolClient,
  manifest: AssetManifestV32,
): Promise<void> {
  const bp = asPetBlueprint(manifest);
  if (!bp) return;

  await client.query(
    `INSERT INTO pets (pet_id, name, element, tier, progression_type, active_version, r2_prefix, blueprint, status, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text::jsonb, 'released', NOW())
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
      bp.pet.id,
      bp.pet.name,
      bp.pet.element,
      bp.pet.tier,
      bp.pet.progression_type,
      manifest.version,
      manifest.r2_prefix,
      JSON.stringify(bp),
    ],
  );

  await client.query('DELETE FROM pet_skill_cards WHERE pet_id = $1', [bp.pet.id]);
  for (const rawCard of bp.skill_cards ?? []) {
    const cardId = typeof rawCard.id === 'string' ? rawCard.id : '';
    const cardName = typeof rawCard.name === 'string' ? rawCard.name : cardId;
    const rarity = typeof rawCard.rarity === 'string' ? rawCard.rarity : bp.pet.tier;
    if (!cardId) continue;
    await client.query(
      `INSERT INTO pet_skill_cards (card_id, pet_id, name, rarity, card_json, updated_at)
       VALUES ($1, $2, $3, $4, $5::text::jsonb, NOW())
       ON CONFLICT (card_id) DO UPDATE SET
         pet_id = EXCLUDED.pet_id,
         name = EXCLUDED.name,
         rarity = EXCLUDED.rarity,
         card_json = EXCLUDED.card_json,
         updated_at = NOW()`,
      [cardId, bp.pet.id, cardName, rarity, JSON.stringify(rawCard)],
    );
  }
}

export class PostgresAssetReleaseStore implements AssetReleaseStorePort {
  constructor(private readonly db: Pick<Pool, 'query' | 'connect'>) {}

  async getCatalogState() {
    const result = await this.db.query<{ active_catalog_version: string | number; updated_at: Date | string }>(
      'SELECT active_catalog_version, updated_at FROM game_catalog_state WHERE singleton = TRUE',
    );
    const row = result.rows[0];
    return {
      catalog_version: row ? Number(row.active_catalog_version) : 0,
      updated_at: row ? new Date(row.updated_at).toISOString() : new Date(0).toISOString(),
    };
  }

  async listCatalog(): Promise<{
    catalog_version: number;
    assets: ActiveAssetRecord[];
    updated_at: string;
  }> {
    const result = await this.db.query<{
      active_catalog_version: string | number;
      updated_at: Date | string;
      asset: ActiveAssetRecord | null;
    }>(`SELECT s.active_catalog_version, s.updated_at, to_jsonb(a) AS asset
         FROM game_catalog_state s
         LEFT JOIN (
           SELECT asset_type, asset_key, status, active_version, active_r2_prefix, active_manifest
           FROM game_assets
         ) a ON TRUE
         WHERE s.singleton = TRUE
         ORDER BY a.asset_type ASC, a.asset_key ASC`);
    const row = result.rows[0];
    return {
      catalog_version: row ? Number(row.active_catalog_version) : 0,
      assets: result.rows.flatMap(({ asset }) => asset ? [asset] : []),
      updated_at: row ? new Date(row.updated_at).toISOString() : new Date(0).toISOString(),
    };
  }

  async getCatalogManifest(sinceVersion?: number): Promise<CatalogSnapshotResponse> {
    const catalog = await this.listCatalog();
    if (
      typeof sinceVersion === 'number' &&
      Number.isInteger(sinceVersion) &&
      sinceVersion === catalog.catalog_version
    ) {
      return {
        catalog_version: catalog.catalog_version,
        unchanged: true,
        assets: [],
        updated_at: catalog.updated_at,
      };
    }
    return {
      catalog_version: catalog.catalog_version,
      unchanged: false,
      assets: catalog.assets.filter((asset) => asset.status === 'released'),
      updated_at: catalog.updated_at,
    };
  }

  async listVersions(assetType: AssetType, assetKey: string): Promise<AssetVersionHistoryRecord[]> {
    const res = await this.db.query<{
      asset_type: AssetType;
      asset_key: string;
      version: string;
      r2_prefix: string;
      content_sha256: string;
      manifest: AssetManifestV32;
      state: 'released' | 'superseded' | 'rolled_back';
      release_batch_id: string | number | null;
      released_at: Date | string;
      released_by: string;
      release_notes: string;
    }>(
      `SELECT asset_type, asset_key, version, r2_prefix, content_sha256, manifest, state,
              release_batch_id, released_at, released_by, release_notes
       FROM game_asset_versions
       WHERE asset_type = $1 AND asset_key = $2
       ORDER BY released_at DESC, id DESC`,
      [assetType, assetKey],
    );
    return res.rows.map((row) => ({
      ...row,
      release_batch_id: row.release_batch_id === null ? null : Number(row.release_batch_id),
      released_at: new Date(row.released_at).toISOString(),
    }));
  }

  async executeBatchRelease(input: {
    manifests: readonly AssetManifestV32[];
    actor: string;
    releaseNotes: string;
    engineCapabilities: EngineCapabilities;
    existingR2Keys?: ReadonlySet<string>;
  }): Promise<ReleaseExecuteResult> {
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const stateRow = await client.query<{ active_catalog_version: string | number }>(
        'SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE FOR UPDATE',
      );
      const currentCatalogVersion = stateRow.rows[0]
        ? Number(stateRow.rows[0].active_catalog_version)
        : 0;

      const existingRows = await client.query<ActiveAssetRecord>(
        'SELECT asset_type, asset_key, status, active_version, active_r2_prefix, active_manifest FROM game_assets',
      );

      const gate = evaluateBatchCompatibilityGate(input.manifests, {
        engineCapabilities: input.engineCapabilities,
        releasedAssets: existingRows.rows,
        existingR2Keys: input.existingR2Keys,
      });
      if (gate.status === 'BLOCKED') {
        throw new DomainError('INVALID_REQUEST', 422, gate.blocking_reasons.join('; '));
      }

      const nextCatalogVersion = currentCatalogVersion + 1;
      const action = input.manifests.length > 1 ? 'BATCH_RELEASE' : 'RELEASE';
      const batchItems = input.manifests.map((item) => ({
        asset_type: item.asset_type,
        asset_key: item.asset_key,
        version: item.version,
      }));

      const batchRes = await client.query<{ id: string | number }>(
        `INSERT INTO asset_release_batches (catalog_version, action, actor, summary, items_json)
         VALUES ($1, $2, $3, $4, $5::text::jsonb)
         RETURNING id`,
        [
          nextCatalogVersion,
          action,
          input.actor,
          input.releaseNotes || `${action} (${batchItems.length} asset(s))`,
          JSON.stringify(batchItems),
        ],
      );
      const batchId = Number(batchRes.rows[0].id);

      for (const manifest of input.manifests) {
        await client.query(
          `UPDATE game_asset_versions
           SET state = 'superseded'
           WHERE asset_type = $1 AND asset_key = $2 AND state = 'released'`,
          [manifest.asset_type, manifest.asset_key],
        );

        await client.query(
          `INSERT INTO game_asset_versions
           (asset_type, asset_key, version, r2_prefix, content_sha256, manifest, state, release_batch_id, released_by, release_notes)
           VALUES ($1, $2, $3, $4, $5, $6::text::jsonb, 'released', $7, $8, $9)
           ON CONFLICT (asset_type, asset_key, version) DO UPDATE SET
             r2_prefix = EXCLUDED.r2_prefix,
             content_sha256 = EXCLUDED.content_sha256,
             manifest = EXCLUDED.manifest,
             state = 'released',
             release_batch_id = EXCLUDED.release_batch_id,
             released_by = EXCLUDED.released_by,
             release_notes = EXCLUDED.release_notes,
             released_at = NOW()`,
          [
            manifest.asset_type,
            manifest.asset_key,
            manifest.version,
            manifest.r2_prefix,
            manifest.content_sha256,
            JSON.stringify(manifest),
            batchId,
            input.actor,
            input.releaseNotes,
          ],
        );

        await client.query(
          `INSERT INTO game_assets
           (asset_type, asset_key, display_name, status, active_version, active_r2_prefix, active_manifest, updated_at, updated_by)
           VALUES ($1, $2, $3, 'released', $4, $5, $6::text::jsonb, NOW(), $7)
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
            input.actor,
          ],
        );

        await projectPetDomainPostgres(client, manifest);
      }

      await client.query(
        'UPDATE game_catalog_state SET active_catalog_version = $1, updated_at = NOW() WHERE singleton = TRUE',
        [nextCatalogVersion],
      );

      await client.query('COMMIT');
      return {
        catalog_version: nextCatalogVersion,
        batch_id: batchId,
        action,
        released: batchItems,
        gate,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async rollbackAsset(input: {
    assetType: AssetType;
    assetKey: string;
    targetVersion: string;
    actor: string;
    reason: string;
  }): Promise<RollbackResult> {
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const stateRow = await client.query<{ active_catalog_version: string | number }>(
        'SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE FOR UPDATE',
      );
      const currentCatalogVersion = stateRow.rows[0]
        ? Number(stateRow.rows[0].active_catalog_version)
        : 0;

      const targetRes = await client.query<{
        r2_prefix: string;
        manifest: AssetManifestV32;
      }>(
        `SELECT r2_prefix, manifest FROM game_asset_versions
         WHERE asset_type = $1 AND asset_key = $2 AND version = $3`,
        [input.assetType, input.assetKey, input.targetVersion],
      );
      const targetRow = targetRes.rows[0];
      if (!targetRow) {
        throw new DomainError(
          'NOT_FOUND',
          404,
          `Target version "${input.targetVersion}" not found for ${input.assetType}:${input.assetKey}`,
        );
      }

      const activeRes = await client.query<{ active_version: string }>(
        'SELECT active_version FROM game_assets WHERE asset_type = $1 AND asset_key = $2',
        [input.assetType, input.assetKey],
      );
      const previousVersion = activeRes.rows[0]?.active_version ?? null;
      const nextCatalogVersion = currentCatalogVersion + 1;

      const batchRes = await client.query<{ id: string | number }>(
        `INSERT INTO asset_release_batches (catalog_version, action, actor, summary, items_json)
         VALUES ($1, 'ROLLBACK', $2, $3, $4::text::jsonb)
         RETURNING id`,
        [
          nextCatalogVersion,
          input.actor,
          input.reason || `Rollback ${input.assetType}:${input.assetKey} to ${input.targetVersion}`,
          JSON.stringify([
            {
              asset_type: input.assetType,
              asset_key: input.assetKey,
              from_version: previousVersion,
              to_version: input.targetVersion,
            },
          ]),
        ],
      );
      const batchId = Number(batchRes.rows[0].id);

      await client.query(
        `UPDATE game_asset_versions
         SET state = 'rolled_back'
         WHERE asset_type = $1 AND asset_key = $2 AND version <> $3 AND state = 'released'`,
        [input.assetType, input.assetKey, input.targetVersion],
      );

      await client.query(
        `UPDATE game_asset_versions
         SET state = 'released'
         WHERE asset_type = $1 AND asset_key = $2 AND version = $3`,
        [input.assetType, input.assetKey, input.targetVersion],
      );

      await client.query(
        `INSERT INTO game_assets
         (asset_type, asset_key, display_name, status, active_version, active_r2_prefix, active_manifest, updated_at, updated_by)
         VALUES ($1, $2, $3, 'released', $4, $5, $6::text::jsonb, NOW(), $7)
         ON CONFLICT (asset_type, asset_key) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           status = 'released',
           active_version = EXCLUDED.active_version,
           active_r2_prefix = EXCLUDED.active_r2_prefix,
           active_manifest = EXCLUDED.active_manifest,
           updated_at = NOW(),
           updated_by = EXCLUDED.updated_by`,
        [
          input.assetType,
          input.assetKey,
          targetRow.manifest.display_name,
          input.targetVersion,
          targetRow.r2_prefix,
          JSON.stringify(targetRow.manifest),
          input.actor,
        ],
      );

      await projectPetDomainPostgres(client, targetRow.manifest);

      await client.query(
        'UPDATE game_catalog_state SET active_catalog_version = $1, updated_at = NOW() WHERE singleton = TRUE',
        [nextCatalogVersion],
      );

      await client.query('COMMIT');
      return {
        catalog_version: nextCatalogVersion,
        batch_id: batchId,
        asset_type: input.assetType,
        asset_key: input.assetKey,
        previous_version: previousVersion,
        active_version: input.targetVersion,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async setAssetStatus(input: {
    assetType: AssetType;
    assetKey: string;
    status: 'released' | 'disabled';
    actor: string;
    reason: string;
  }): Promise<AssetStatusResult> {
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const stateRow = await client.query<{ active_catalog_version: string | number }>(
        'SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE FOR UPDATE',
      );
      const currentCatalogVersion = stateRow.rows[0]
        ? Number(stateRow.rows[0].active_catalog_version)
        : 0;

      const updated = await client.query<{ active_version: string }>(
        `UPDATE game_assets
         SET status = $3, updated_at = NOW(), updated_by = $4
         WHERE asset_type = $1 AND asset_key = $2
         RETURNING active_version`,
        [input.assetType, input.assetKey, input.status, input.actor],
      );
      if (updated.rows.length === 0) {
        throw new DomainError(
          'NOT_FOUND',
          404,
          `Asset not found: ${input.assetType}:${input.assetKey}`,
        );
      }

      if (input.assetType === 'pet') {
        await client.query('UPDATE pets SET status = $2, updated_at = NOW() WHERE pet_id = $1', [
          input.assetKey,
          input.status,
        ]);
      }

      const nextCatalogVersion = currentCatalogVersion + 1;
      const action = input.status === 'disabled' ? 'UNPUBLISH' : 'RELEASE';
      const batchRes = await client.query<{ id: string | number }>(
        `INSERT INTO asset_release_batches (catalog_version, action, actor, summary, items_json)
         VALUES ($1, $2, $3, $4, $5::text::jsonb)
         RETURNING id`,
        [
          nextCatalogVersion,
          action,
          input.actor,
          input.reason || `${action} ${input.assetType}:${input.assetKey}`,
          JSON.stringify([
            {
              asset_type: input.assetType,
              asset_key: input.assetKey,
              version: updated.rows[0].active_version,
              status: input.status,
            },
          ]),
        ],
      );

      await client.query(
        'UPDATE game_catalog_state SET active_catalog_version = $1, updated_at = NOW() WHERE singleton = TRUE',
        [nextCatalogVersion],
      );
      await client.query('COMMIT');
      return {
        catalog_version: nextCatalogVersion,
        batch_id: Number(batchRes.rows[0].id),
        asset_type: input.assetType,
        asset_key: input.assetKey,
        status: input.status,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

/**
 * Deterministic in-memory transactional store matching `PostgresAssetReleaseStore`
 * for fast isolated unit tests without requiring a live PostgreSQL server.
 */
export class InMemoryAssetReleaseStore implements AssetReleaseStorePort {
  private catalogVersion = 0;
  private batchCounter = 0;
  private updatedAt = new Date(0).toISOString();
  private assets = new Map<string, ActiveAssetRecord>();
  private versions = new Map<string, AssetVersionHistoryRecord[]>();
  readonly projectedPets = new Map<string, { pet_id: string; active_version: string; status: string; cards: string[] }>();
  readonly auditBatches: Array<{ id: number; catalog_version: number; action: string; actor: string; summary: string }> = [];

  private key(type: AssetType, assetKey: string): string {
    return `${type}:${assetKey}`;
  }

  async getCatalogState() {
    return { catalog_version: this.catalogVersion, updated_at: this.updatedAt };
  }

  async listCatalog() {
    return {
      catalog_version: this.catalogVersion,
      assets: [...this.assets.values()].map((entry) => structuredClone(entry)),
      updated_at: this.updatedAt,
    };
  }

  async getCatalogManifest(sinceVersion?: number): Promise<CatalogSnapshotResponse> {
    if (
      typeof sinceVersion === 'number' &&
      Number.isInteger(sinceVersion) &&
      sinceVersion === this.catalogVersion
    ) {
      return {
        catalog_version: this.catalogVersion,
        unchanged: true,
        assets: [],
        updated_at: this.updatedAt,
      };
    }
    return {
      catalog_version: this.catalogVersion,
      unchanged: false,
      assets: [...this.assets.values()]
        .filter((asset) => asset.status === 'released')
        .map((entry) => structuredClone(entry)),
      updated_at: this.updatedAt,
    };
  }

  async listVersions(assetType: AssetType, assetKey: string): Promise<AssetVersionHistoryRecord[]> {
    return structuredClone(this.versions.get(this.key(assetType, assetKey)) ?? []);
  }

  async executeBatchRelease(input: {
    manifests: readonly AssetManifestV32[];
    actor: string;
    releaseNotes: string;
    engineCapabilities: EngineCapabilities;
    existingR2Keys?: ReadonlySet<string>;
  }): Promise<ReleaseExecuteResult> {
    const gate = evaluateBatchCompatibilityGate(input.manifests, {
      engineCapabilities: input.engineCapabilities,
      releasedAssets: [...this.assets.values()],
      existingR2Keys: input.existingR2Keys,
    });
    if (gate.status === 'BLOCKED') {
      throw new DomainError('INVALID_REQUEST', 422, gate.blocking_reasons.join('; '));
    }

    const nextCatalogVersion = this.catalogVersion + 1;
    const batchId = ++this.batchCounter;
    const action = input.manifests.length > 1 ? 'BATCH_RELEASE' : 'RELEASE';
    const nowIso = new Date().toISOString();

    for (const manifest of input.manifests) {
      const id = this.key(manifest.asset_type, manifest.asset_key);
      const history = this.versions.get(id) ?? [];
      for (const item of history) {
        if (item.state === 'released') item.state = 'superseded';
      }
      const filtered = history.filter((item) => item.version !== manifest.version);
      filtered.unshift({
        asset_type: manifest.asset_type,
        asset_key: manifest.asset_key,
        version: manifest.version,
        r2_prefix: manifest.r2_prefix,
        content_sha256: manifest.content_sha256,
        manifest: structuredClone(manifest),
        state: 'released',
        release_batch_id: batchId,
        released_at: nowIso,
        released_by: input.actor,
        release_notes: input.releaseNotes,
      });
      this.versions.set(id, filtered);

      this.assets.set(id, {
        asset_type: manifest.asset_type,
        asset_key: manifest.asset_key,
        status: 'released',
        active_version: manifest.version,
        active_r2_prefix: manifest.r2_prefix,
        active_manifest: structuredClone(manifest),
      });

      const bp = asPetBlueprint(manifest);
      if (bp) {
        this.projectedPets.set(bp.pet.id, {
          pet_id: bp.pet.id,
          active_version: manifest.version,
          status: 'released',
          cards: (bp.skill_cards ?? [])
            .map((card) => (typeof card.id === 'string' ? card.id : ''))
            .filter(Boolean),
        });
      }
    }

    this.catalogVersion = nextCatalogVersion;
    this.updatedAt = nowIso;
    this.auditBatches.push({
      id: batchId,
      catalog_version: nextCatalogVersion,
      action,
      actor: input.actor,
      summary: input.releaseNotes || `${action} (${input.manifests.length} asset(s))`,
    });

    return {
      catalog_version: nextCatalogVersion,
      batch_id: batchId,
      action,
      released: input.manifests.map((item) => ({
        asset_type: item.asset_type,
        asset_key: item.asset_key,
        version: item.version,
      })),
      gate,
    };
  }

  async rollbackAsset(input: {
    assetType: AssetType;
    assetKey: string;
    targetVersion: string;
    actor: string;
    reason: string;
  }): Promise<RollbackResult> {
    const id = this.key(input.assetType, input.assetKey);
    const history = this.versions.get(id) ?? [];
    const target = history.find((item) => item.version === input.targetVersion);
    if (!target) {
      throw new DomainError(
        'NOT_FOUND',
        404,
        `Target version "${input.targetVersion}" not found for ${id}`,
      );
    }

    const previousVersion = this.assets.get(id)?.active_version ?? null;
    for (const item of history) {
      if (item.version === input.targetVersion) item.state = 'released';
      else if (item.state === 'released') item.state = 'rolled_back';
    }

    this.assets.set(id, {
      asset_type: input.assetType,
      asset_key: input.assetKey,
      status: 'released',
      active_version: target.version,
      active_r2_prefix: target.r2_prefix,
      active_manifest: structuredClone(target.manifest),
    });

    const bp = asPetBlueprint(target.manifest);
    if (bp) {
      this.projectedPets.set(bp.pet.id, {
        pet_id: bp.pet.id,
        active_version: target.version,
        status: 'released',
        cards: (bp.skill_cards ?? [])
          .map((card) => (typeof card.id === 'string' ? card.id : ''))
          .filter(Boolean),
      });
    }

    const nextCatalogVersion = ++this.catalogVersion;
    const batchId = ++this.batchCounter;
    this.updatedAt = new Date().toISOString();
    this.auditBatches.push({
      id: batchId,
      catalog_version: nextCatalogVersion,
      action: 'ROLLBACK',
      actor: input.actor,
      summary: input.reason || `Rollback ${id} to ${target.version}`,
    });

    return {
      catalog_version: nextCatalogVersion,
      batch_id: batchId,
      asset_type: input.assetType,
      asset_key: input.assetKey,
      previous_version: previousVersion,
      active_version: target.version,
    };
  }

  async setAssetStatus(input: {
    assetType: AssetType;
    assetKey: string;
    status: 'released' | 'disabled';
    actor: string;
    reason: string;
  }): Promise<AssetStatusResult> {
    const id = this.key(input.assetType, input.assetKey);
    const current = this.assets.get(id);
    if (!current) {
      throw new DomainError('NOT_FOUND', 404, `Asset not found: ${id}`);
    }
    current.status = input.status;
    if (input.assetType === 'pet') {
      const pet = this.projectedPets.get(input.assetKey);
      if (pet) pet.status = input.status;
    }

    const nextCatalogVersion = ++this.catalogVersion;
    const batchId = ++this.batchCounter;
    this.updatedAt = new Date().toISOString();
    this.auditBatches.push({
      id: batchId,
      catalog_version: nextCatalogVersion,
      action: input.status === 'disabled' ? 'UNPUBLISH' : 'RELEASE',
      actor: input.actor,
      summary: input.reason || `${input.status} ${id}`,
    });

    return {
      catalog_version: nextCatalogVersion,
      batch_id: batchId,
      asset_type: input.assetType,
      asset_key: input.assetKey,
      status: input.status,
    };
  }
}
