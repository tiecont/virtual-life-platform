#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_TYPES } from '../../packages/asset-manifest-core/dist/index.js';

import { optimizedImageExtension, spriteSizes, withImageSource, writeImageVariants } from './images.mjs';
import { packPixiAtlas } from './pack-atlas.mjs';
import { runtimeMimeType } from './runtime-files.mjs';

const DEFAULT_IMAGE_SIZE = { board: 128, ui: 200, item: 200, vfx: 512, arena: 512, audio: 512 };

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export async function buildNonPetAsset({
  assetType, assetKey, rootDir = process.cwd(), size = DEFAULT_IMAGE_SIZE[assetType], removeBg = false, atlas = false,
}) {
  if (!ASSET_TYPES.includes(assetType) || assetType === 'pet') {
    throw new Error(`Unsupported non-pet asset_type: ${assetType}`);
  }
  const intakePath = path.join(rootDir, 'assets', 'intake', assetType, assetKey, 'asset.json');
  const assetMeta = JSON.parse(await readFile(intakePath, 'utf8'));
  const runtimeDir = path.join(rootDir, 'assets', 'runtime', assetType, assetKey);
  await mkdir(runtimeDir, { recursive: true });
  const qaPath = path.join(runtimeDir, 'qa_report.json');
  await rm(qaPath, { force: true });

  const refs = Array.isArray(assetMeta.files) ? assetMeta.files : [];
  if (refs.length === 0) {
    throw new Error(`SOP Law 8 Fail-Fast: ${intakePath} has no files declared`);
  }

  if (!spriteSizes.includes(size)) throw new Error('Image size must be 128, 200 or 512 pixels');
  const ffmpegAvailable = assetType === 'audio' && hasFfmpeg();
  const inputs = refs.map((ref) => {
    const input = path.join(rootDir, '.asset-cache', ref.r2_key);
    const relPath = ref.runtime_path || path.basename(ref.r2_key);
    const out = path.resolve(runtimeDir, relPath);
    if (!out.startsWith(path.resolve(runtimeDir) + path.sep)) {
      throw new Error('Runtime asset paths must stay inside the bundle directory');
    }
    const ext = path.extname(out).toLowerCase();
    const stem = optimizedImageExtension(ext) ? out.slice(0, -ext.length) : undefined;
    return { input, out, ext, stem };
  });
  const paths = inputs.flatMap(({ out, stem }) => stem ? [stem + '.png', stem + '.webp'] : [out]);
  const atlasStem = path.resolve(runtimeDir, 'atlas');
  const reserved = ['runtime_meta.json', 'qa_report.json', 'manifest.json'].map((file) => path.resolve(runtimeDir, file));
  if (new Set(paths).size !== paths.length || paths.some((file) =>
    reserved.includes(file) || (atlas && (file.startsWith(atlasStem + '.') || file.startsWith(atlasStem + '-'))),
  )) {
    throw new Error('Runtime output collides with another file in the bundle');
  }

  for (const { input, out, ext, stem } of inputs) {
    const stats = await stat(input).catch(() => null);
    if (!stats?.isFile()) throw new Error(`SOP Law 8 Fail-Fast: cached intake file missing at ${input}`);
    await mkdir(path.dirname(out), { recursive: true });
    if (stem) {
      await withImageSource(input, removeBg, (source) => writeImageVariants(source, stem, size));
    } else if (ffmpegAvailable && ['.wav', '.ogg', '.mp3'].includes(ext)) {
      execFileSync('ffmpeg', ['-y', '-i', input, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', out], {
        stdio: 'ignore',
      });
    } else {
      await copyFile(input, out);
    }
  }
  if (atlas) {
    paths.push(...await packPixiAtlas({
      sources: inputs.flatMap(({ stem }) => stem ? [stem + '.png'] : []),
      outputStem: atlasStem,
    }));
  }

  const runtimeMeta = {
    asset_type: assetType,
    asset_key: assetKey,
    display_name: assetMeta.display_name || assetKey,
    metadata: assetMeta.metadata || {},
    built_at: new Date().toISOString(),
  };
  const runtimeMetaPath = path.join(runtimeDir, 'runtime_meta.json');
  await writeFile(runtimeMetaPath, JSON.stringify(runtimeMeta, null, 2) + '\n');
  paths.push(runtimeMetaPath);
  const outputFiles = await Promise.all(paths.map(async (file) => {
    const buf = await readFile(file);
    const relative = path.relative(runtimeDir, file).split(path.sep).join('/');
    return {
      path: relative,
      sha256: createHash('sha256').update(buf).digest('hex'),
      size_bytes: buf.byteLength,
      mime_type: runtimeMimeType(relative),
    };
  }));

  const qaReport = {
    validated: true,
    runtime_files: outputFiles.map((file) => file.path),
    checked_at: new Date().toISOString(),
    notes: [`Built ${outputFiles.length} runtime file(s) for ${assetType}:${assetKey}`],
  };
  await writeFile(qaPath, `${JSON.stringify(qaReport, null, 2)}\n`);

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
    console.error('Usage: node tools/asset-pipeline/build-asset.mjs --type <vfx|audio|arena|board|ui|item> --key <key> [--size 128|200|512] [--remove-bg] [--atlas]');
    process.exit(2);
  }
  const size = process.argv.includes('--size') ? Number(arg('size')) : undefined;
  const result = await buildNonPetAsset({
    assetType, assetKey, size,
    removeBg: process.argv.includes('--remove-bg'),
    atlas: process.argv.includes('--atlas'),
  });
  console.log(JSON.stringify(result, null, 2));
}
