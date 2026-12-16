import { downloadR2Object, listR2Keys, r2TargetFromEnv, sendR2Request, signedR2Request } from '@aetheria/asset-manifest-core/r2.cjs';
import { validateAssetManifest, type AssetManifestV32 } from '@aetheria/asset-manifest-core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { R2BundleInventoryPort } from '../application/service';

export function r2Inventory(): R2BundleInventoryPort | undefined {
  if (!process.env.S3_ENDPOINT) return;
  const target = r2TargetFromEnv();
  const cache = new Map<string, AssetManifestV32>();
  return {
    async listPublishedManifests() {
      const existingR2Keys = new Set(await listR2Keys(target, 'bundles/'));
      const keys = [...existingR2Keys].filter((k) => k.endsWith('/manifest.json'));
      const manifests: AssetManifestV32[] = [];
      const worker = async () => {
        for (let key = keys.pop(); key; key = keys.pop()) {
          const manifest: AssetManifestV32 =
            cache.get(key) ?? JSON.parse((await downloadR2Object(target, key)).toString());
          if (manifest.r2_prefix + 'manifest.json' !== key || !validateAssetManifest(manifest).valid)
            throw Error('Invalid published bundle ' + key);
          cache.set(key, manifest);
          manifests.push(manifest);
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      return { manifests, existingR2Keys };
    },
  };
}

export async function checkedMedia(key: string, sha256: string) {
  // The manifest was authorized in PostgreSQL. Only byte-identical local files can satisfy it.
  const root = process.env.POKIWAR_MEDIA_CACHE;
  if (
    root &&
    /^bundles\/[a-z]+\/[a-z0-9_-]+\/v[\d.]+-[a-f0-9]{8}\/[\w./-]+$/.test(key) &&
    !key.includes('..')
  ) {
    const [, type, asset, , ...file] = key.split('/');
    const bytes = await readFile(join(root, type, asset, ...file)).catch(() => undefined);
    if (bytes && createHash('sha256').update(bytes).digest('hex') === sha256) return bytes;
  }
  const data = await downloadR2Object(r2TargetFromEnv(), key);
  if (createHash('sha256').update(data).digest('hex') !== sha256) throw Error('Invalid bundle digest');
  return data;
}

// Review assets stay private even after the owner approves their design.
export async function readReviewObject(key:string) {
  if(!key.startsWith('intake/pet-review/'))throw Error('Invalid review key');
  return downloadR2Object(r2TargetFromEnv(),key);
}

export async function putReviewObject(key:string,body:Buffer,contentType:string) {
  if(!key.startsWith('intake/pet-review/'))throw Error('Invalid review key');
  const res=await sendR2Request(signedR2Request({target:r2TargetFromEnv(),key,method:'PUT',body,
    headers:{'content-type':contentType,'if-none-match':'*'}}));
  if(![200,201,412].includes(res.status))throw Error('R2 PUT '+res.status);
}
