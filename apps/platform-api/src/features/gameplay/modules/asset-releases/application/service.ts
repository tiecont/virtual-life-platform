import {
  evaluateCompatibilityGate,
  type AssetManifestV32,
  type AssetType,
  type CompatibilityGateReport,
  type EngineCapabilities,
} from '@aetheria/asset-manifest-core';
import {
  CATALOG_VERSION_KEY,
  catalogManifestCacheKey,
  invalidateCatalogCache,
  type CatalogCachePort,
} from '../domain/catalog-cache';
export type { CatalogCachePort };
import type {
  AssetReleaseStorePort,
  AssetStatusResult,
  AssetVersionHistoryRecord,
  CatalogSnapshotResponse,
  ReleaseExecuteResult,
  RollbackResult,
} from '../infrastructure/store';

export interface R2BundleInventoryPort {
  listPublishedManifests(): Promise<{
    manifests: AssetManifestV32[];
    existingR2Keys?: ReadonlySet<string>;
  }>;
}

export interface ReleaseQueueItem {
  asset_type: AssetType;
  asset_key: string;
  version: string;
  tag: 'NEW' | 'UPDATE';
  manifest: AssetManifestV32;
  gate: CompatibilityGateReport;
}

export class UniversalAssetReleaseService {
  constructor(
    private readonly store: AssetReleaseStorePort,
    private readonly capabilities: EngineCapabilities,
    private readonly bundles: R2BundleInventoryPort = {
      async listPublishedManifests() {
        return { manifests: [] };
      },
    },
    private readonly redis?: CatalogCachePort,
  ) {}

  async getReleaseQueue(): Promise<{
    catalog_version: number;
    engine_capabilities: EngineCapabilities;
    queue: ReleaseQueueItem[];
  }> {
    const [catalog, r2] = await Promise.all([
      this.store.listCatalog(),
      this.bundles.listPublishedManifests(),
    ]);
    const activeByKey = new Map(
      catalog.assets.map((asset) => [`${asset.asset_type}:${asset.asset_key}`, asset]),
    );

    const queue: ReleaseQueueItem[] = [];
    for (const manifest of r2.manifests) {
      const current = activeByKey.get(`${manifest.asset_type}:${manifest.asset_key}`);
      if (current && current.active_version === manifest.version) {
        continue;
      }
      const gate = evaluateCompatibilityGate(manifest, {
        engineCapabilities: this.capabilities,
        releasedAssets: catalog.assets,
        existingR2Keys: r2.existingR2Keys,
      });
      queue.push({
        asset_type: manifest.asset_type,
        asset_key: manifest.asset_key,
        version: manifest.version,
        tag: current ? 'UPDATE' : 'NEW',
        manifest,
        gate,
      });
    }

    return {
      catalog_version: catalog.catalog_version,
      engine_capabilities: this.capabilities,
      queue,
    };
  }

  async listCatalog() {
    return this.store.listCatalog();
  }

  async listVersions(assetType: AssetType, assetKey: string): Promise<AssetVersionHistoryRecord[]> {
    return this.store.listVersions(assetType, assetKey);
  }

  async executeRelease(input: {
    items: ReadonlyArray<{ asset_type: AssetType; asset_key: string; version: string }>;
    manifests?: readonly AssetManifestV32[];
    actor: string;
    releaseNotes?: string;
  }): Promise<ReleaseExecuteResult> {
    let manifests = input.manifests ? [...input.manifests] : [];
    let existingR2Keys: ReadonlySet<string> | undefined;

    if (manifests.length === 0) {
      const inventory = await this.bundles.listPublishedManifests();
      existingR2Keys = inventory.existingR2Keys;
      const byId = new Map(
        inventory.manifests.map((m) => [`${m.asset_type}:${m.asset_key}:${m.version}`, m]),
      );
      manifests = input.items.map((ref) => {
        const found = byId.get(`${ref.asset_type}:${ref.asset_key}:${ref.version}`);
        if (!found) {
          throw new Error(
            `Bundle manifest not found on R2 for ${ref.asset_type}:${ref.asset_key}@${ref.version}`,
          );
        }
        return found;
      });
    }

    const result = await this.store.executeBatchRelease({
      manifests,
      actor: input.actor,
      releaseNotes: input.releaseNotes ?? '',
      engineCapabilities: this.capabilities,
      existingR2Keys,
    });
    await invalidateCatalogCache(this.redis, result.catalog_version);
    return result;
  }

  async rollback(input: {
    assetType: AssetType;
    assetKey: string;
    targetVersion: string;
    actor: string;
    reason?: string;
  }): Promise<RollbackResult> {
    const result = await this.store.rollbackAsset({
      assetType: input.assetType,
      assetKey: input.assetKey,
      targetVersion: input.targetVersion,
      actor: input.actor,
      reason: input.reason ?? '',
    });
    await invalidateCatalogCache(this.redis, result.catalog_version);
    return result;
  }

  async setStatus(input: {
    assetType: AssetType;
    assetKey: string;
    status: 'released' | 'disabled';
    actor: string;
    reason?: string;
  }): Promise<AssetStatusResult> {
    const result = await this.store.setAssetStatus({
      assetType: input.assetType,
      assetKey: input.assetKey,
      status: input.status,
      actor: input.actor,
      reason: input.reason ?? '',
    });
    await invalidateCatalogCache(this.redis, result.catalog_version);
    return result;
  }

  async getRuntimeManifest(sinceVersion?: number): Promise<CatalogSnapshotResponse> {
    if (this.redis) {
      const cachedVersionRaw = await this.redis.get(CATALOG_VERSION_KEY);
      if (cachedVersionRaw && /^\d+$/.test(cachedVersionRaw)) {
        const cachedVersion = Number(cachedVersionRaw);
        if (typeof sinceVersion === 'number' && sinceVersion >= cachedVersion) {
          return {
            catalog_version: cachedVersion,
            unchanged: true,
            assets: [],
            updated_at: new Date().toISOString(),
          };
        }
        const cachedPayload = await this.redis.get(catalogManifestCacheKey(cachedVersion));
        if (cachedPayload) {
          return JSON.parse(cachedPayload) as CatalogSnapshotResponse;
        }
      }
    }

    const fresh = await this.store.getCatalogManifest(sinceVersion);
    if (this.redis && !fresh.unchanged) {
      await this.redis.set(CATALOG_VERSION_KEY, String(fresh.catalog_version), { ttlSeconds: 3600 });
      await this.redis.set(
        catalogManifestCacheKey(fresh.catalog_version),
        JSON.stringify(fresh),
        { ttlSeconds: 3600 },
      );
    }
    return fresh;
  }
}
