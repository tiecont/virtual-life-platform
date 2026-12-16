export interface CatalogCachePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { ttlSeconds?: number }): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  close?(): Promise<void>;
}

export const CATALOG_VERSION_KEY = 'pokiwar:catalog:version';

export function catalogManifestCacheKey(catalogVersion: number): string {
  return `pokiwar:catalog:manifest:v${catalogVersion}`;
}

/**
 * Invalidates prior cached catalog manifest and writes the authoritative
 * `active_catalog_version` pointer in Redis immediately after DB commit.
 */
export async function invalidateCatalogCache(
  redis: CatalogCachePort | undefined,
  newCatalogVersion: number,
): Promise<void> {
  if (!redis) return;
  const prevRaw = await redis.get(CATALOG_VERSION_KEY);
  if (prevRaw && /^\d+$/.test(prevRaw)) {
    const prevVersion = Number(prevRaw);
    if (prevVersion !== newCatalogVersion) {
      await redis.delete(catalogManifestCacheKey(prevVersion));
    }
  }
  await redis.delete(catalogManifestCacheKey(newCatalogVersion));
  await redis.set(CATALOG_VERSION_KEY, String(newCatalogVersion), { ttlSeconds: 3600 });
}
