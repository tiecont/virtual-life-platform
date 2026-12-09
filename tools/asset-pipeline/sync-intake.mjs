#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadR2Object, r2TargetFromEnv } from './r2-client.mjs';

export function collectAssetRefs(node, refs = []) {
  if (!node || typeof node !== 'object') return refs;
  if (Array.isArray(node)) {
    for (const item of node) collectAssetRefs(item, refs);
    return refs;
  }
  if (
    typeof node.r2_key === 'string' &&
    typeof node.sha256 === 'string' &&
    node.r2_key.startsWith('intake/')
  ) {
    refs.push({ r2_key: node.r2_key, sha256: node.sha256 });
    return refs;
  }
  for (const val of Object.values(node)) {
    collectAssetRefs(val, refs);
  }
  return refs;
}

export async function fileSha256(filePath) {
  try {
    const buf = await readFile(filePath);
    return createHash('sha256').update(buf).digest('hex');
  } catch {
    return null;
  }
}

export async function syncIntake({
  assetType,
  assetKey,
  rootDir = process.cwd(),
  dryRun = false,
  r2Fetch,
}) {
  const intakeFile =
    assetType === 'pet'
      ? path.join(rootDir, 'assets', 'intake', 'pet', assetKey, 'blueprint.json')
      : path.join(rootDir, 'assets', 'intake', assetType, assetKey, 'asset.json');

  const metadata = JSON.parse(await readFile(intakeFile, 'utf8'));
  const refs = collectAssetRefs(metadata).filter((ref) => ref.sha256.length === 64);

  const synced = [];
  const skipped = [];
  let target = null;

  for (const ref of refs) {
    const cachePath = path.join(rootDir, '.asset-cache', ref.r2_key);
    const currentHash = await fileSha256(cachePath);
    if (currentHash === ref.sha256) {
      skipped.push({ r2_key: ref.r2_key, sha256: ref.sha256, cachePath });
      continue;
    }

    if (dryRun) {
      synced.push({ r2_key: ref.r2_key, sha256: ref.sha256, cachePath, dryRun: true });
      continue;
    }

    let bytes;
    if (r2Fetch) {
      bytes = await r2Fetch(ref.r2_key);
    } else {
      target = target ?? r2TargetFromEnv();
      bytes = await downloadR2Object(target, ref.r2_key);
    }

    const actualSha = createHash('sha256').update(bytes).digest('hex');
    if (actualSha !== ref.sha256) {
      throw new Error(
        `SHA-256 mismatch for ${ref.r2_key}: expected ${ref.sha256}, got ${actualSha}`,
      );
    }

    await mkdir(path.dirname(cachePath), { recursive: true });
    await writeFile(cachePath, bytes);
    synced.push({ r2_key: ref.r2_key, sha256: actualSha, cachePath });
  }

  return {
    assetType,
    assetKey,
    totalRefs: refs.length,
    skippedCount: skipped.length,
    downloadedCount: synced.length,
    skipped,
    synced,
  };
}

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const assetType = arg('type') ?? 'pet';
  const assetKey = arg('key');
  const dryRun = process.argv.includes('--dry-run');
  if (!assetKey) {
    console.error('Usage: node tools/asset-pipeline/sync-intake.mjs --type <type> --key <key> [--dry-run]');
    process.exit(2);
  }
  const result = await syncIntake({ assetType, assetKey, dryRun });
  console.log(JSON.stringify(result, null, 2));
}
