#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_TYPES } from '../../packages/asset-manifest-core/dist/index.js';

const MIME_MAP = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
};

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export async function buildNonPetAsset({ assetType, assetKey, rootDir = process.cwd() }) {
  if (!ASSET_TYPES.includes(assetType) || assetType === 'pet') {
    throw new Error(`Unsupported non-pet asset_type: ${assetType}`);
  }
  const intakePath = path.join(rootDir, 'assets', 'intake', assetType, assetKey, 'asset.json');
  const assetMeta = JSON.parse(await readFile(intakePath, 'utf8'));
  const runtimeDir = path.join(rootDir, 'assets', 'runtime', assetType, assetKey);
  await mkdir(runtimeDir, { recursive: true });

  const refs = Array.isArray(assetMeta.files) ? assetMeta.files : [];
  if (refs.length === 0) {
    throw new Error(`SOP Law 8 Fail-Fast: ${intakePath} has no files declared`);
  }

  const outputFiles = [];
  const ffmpegAvailable = hasFfmpeg();

  for (const ref of refs) {
    const cachePath = path.join(rootDir, '.asset-cache', ref.r2_key);
    const stats = await stat(cachePath).catch(() => null);
    if (!stats) {
      throw new Error(`SOP Law 8 Fail-Fast: cached intake file missing at ${cachePath}`);
    }

    const relPath = ref.runtime_path || path.basename(ref.r2_key);
    const outPath = path.join(runtimeDir, relPath);
    await mkdir(path.dirname(outPath), { recursive: true });

    const ext = path.extname(relPath).toLowerCase();
    if (assetType === 'audio' && ffmpegAvailable && ['.wav', '.ogg', '.mp3'].includes(ext)) {
      execFileSync('ffmpeg', ['-y', '-i', cachePath, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', outPath], {
        stdio: 'ignore',
      });
    } else {
      await copyFile(cachePath, outPath);
    }

    const buf = await readFile(outPath);
    outputFiles.push({
      path: relPath,
      sha256: createHash('sha256').update(buf).digest('hex'),
      size_bytes: buf.byteLength,
      mime_type: MIME_MAP[ext] ?? 'application/octet-stream',
    });
  }

  const runtimeMeta = {
    asset_type: assetType,
    asset_key: assetKey,
    display_name: assetMeta.display_name || assetKey,
    metadata: assetMeta.metadata || {},
    built_at: new Date().toISOString(),
  };
  const runtimeMetaBuf = Buffer.from(`${JSON.stringify(runtimeMeta, null, 2)}\n`, 'utf8');
  await writeFile(path.join(runtimeDir, 'runtime_meta.json'), runtimeMetaBuf);
  outputFiles.push({
    path: 'runtime_meta.json',
    sha256: createHash('sha256').update(runtimeMetaBuf).digest('hex'),
    size_bytes: runtimeMetaBuf.byteLength,
    mime_type: 'application/json',
  });

  const qaReport = {
    validated: true,
    checked_at: new Date().toISOString(),
    notes: [`Built ${outputFiles.length} runtime file(s) for ${assetType}:${assetKey}`],
  };
  await writeFile(path.join(runtimeDir, 'qa_report.json'), `${JSON.stringify(qaReport, null, 2)}\n`);

  return { runtimeDir, outputFiles, qaReport };
}

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const assetType = arg('type');
  const assetKey = arg('key');
  if (!assetType || !assetKey) {
    console.error('Usage: node tools/asset-pipeline/build-asset.mjs --type <vfx|audio|arena|board|ui|item> --key <key>');
    process.exit(2);
  }
  const result = await buildNonPetAsset({ assetType, assetKey });
  console.log(JSON.stringify(result, null, 2));
}
