#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatAssetVersion, validateAssetManifest } from '../../packages/asset-manifest-core/dist/index.js';
import { r2TargetFromEnv, uploadImmutableBundleObject } from './r2-client.mjs';

/**
 * Step 8A: Publish immutable runtime bundle (`vX.Y.Z-<sha8>` + `manifest.json`)
 * to R2 `bundles/<type>/<key>/<version>/` with immutable Cache-Control headers.
 * Never connects to or writes to PostgreSQL Production.
 */
export async function publishBundle({
  assetType,
  assetKey,
  major = 1,
  minor = 0,
  patch = 0,
  rootDir = process.cwd(),
  dryRun = false,
  publishedBy = 'local-studio',
  r2Upload,
}) {
  const runtimeDir = path.join(rootDir, 'assets', 'runtime', assetType, assetKey);
  const qaReport = JSON.parse(await readFile(path.join(runtimeDir, 'qa_report.json'), 'utf8'));
  if (!qaReport.validated) {
    throw new Error(`QA failed for ${assetType}:${assetKey}: qa_report.validated is false`);
  }
  if (assetType === 'pet' && ((qaReport.sim_matches ?? 0) < 20 || (qaReport.sim_crashes ?? 1) !== 0)) {
    throw new Error(
      `SOP Law 11 violation: Pet ${assetKey} requires sim_matches >= 20 and sim_crashes === 0`,
    );
  }

  const runtimeMeta = JSON.parse(await readFile(path.join(runtimeDir, 'runtime_meta.json'), 'utf8'));
  const intakePath =
    assetType === 'pet'
      ? path.join(rootDir, 'assets', 'intake', 'pet', assetKey, 'blueprint.json')
      : path.join(rootDir, 'assets', 'intake', assetType, assetKey, 'asset.json');
  const intakeDoc = JSON.parse(await readFile(intakePath, 'utf8'));

  const trackedPaths = Array.isArray(qaReport.runtime_files) && qaReport.runtime_files.length > 0
    ? qaReport.runtime_files
    : ['runtime_meta.json'];

  const filesWithDigests = [];
  for (const relPath of trackedPaths) {
    const absPath = path.join(runtimeDir, relPath);
    const bytes = await readFile(absPath);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    filesWithDigests.push({
      path: relPath,
      sha256,
      size_bytes: bytes.byteLength,
      mime_type: relPath.endsWith('.webp')
        ? 'image/webp'
        : relPath.endsWith('.png')
          ? 'image/png'
          : relPath.endsWith('.ogg')
            ? 'audio/ogg'
            : relPath.endsWith('.mp3')
              ? 'audio/mpeg'
              : 'application/json',
      bytes,
    });
  }
  filesWithDigests.sort((a, b) => a.path.localeCompare(b.path));

  const contentSha256 = createHash('sha256')
    .update(filesWithDigests.map((f) => `${f.path}:${f.sha256}`).join('\n'))
    .digest('hex');
  const version = formatAssetVersion(major, minor, patch, contentSha256);
  const r2Prefix = `bundles/${assetType}/${assetKey}/${version}/`;

  const isV33 =
    intakeDoc.schema_version === '3.3.0' ||
    runtimeMeta.schema_version === '3.3.0' ||
    Boolean(intakeDoc.choreography?.motion_rig);
  const targetSchemaVersion = isV33 ? '3.3.0' : '3.2.0';

  const requiredCapabilities =
    assetType === 'pet'
      ? {
          min_engine_schema: targetSchemaVersion,
          board_ops: (intakeDoc.skill_cards ?? []).flatMap((card) =>
            (card.execution_sequence ?? [])
              .filter((step) => step.action === 'BOARD_MUTATE' && typeof step.operation === 'string')
              .map((step) => step.operation),
          ),
          motion_presets: intakeDoc.choreography?.motion_preset
            ? [intakeDoc.choreography.motion_preset]
            : [],
          ...(intakeDoc.choreography?.motion_rig
            ? { motion_rigs: [intakeDoc.choreography.motion_rig] }
            : {}),
          statuses: [],
        }
      : (intakeDoc.required_capabilities ?? {
          min_engine_schema: targetSchemaVersion,
          board_ops: [],
          motion_presets: [],
          statuses: [],
        });

  const manifest = {
    manifest_version: targetSchemaVersion,
    asset_type: assetType,
    asset_key: assetKey,
    display_name:
      (assetType === 'pet' ? intakeDoc.pet?.name : intakeDoc.display_name) || assetKey,
    version,
    content_sha256: contentSha256,
    r2_prefix: r2Prefix,
    files: filesWithDigests.map((entry) => ({
      path: entry.path,
      sha256: entry.sha256,
      size_bytes: entry.size_bytes,
      mime_type: entry.mime_type,
      r2_key: `${r2Prefix}${entry.path}`,
    })),
    required_capabilities: {
      min_engine_schema: requiredCapabilities.min_engine_schema || targetSchemaVersion,
      board_ops: [...new Set(requiredCapabilities.board_ops ?? [])],
      motion_presets: [...new Set(requiredCapabilities.motion_presets ?? [])],
      ...(Array.isArray(requiredCapabilities.motion_rigs) &&
      requiredCapabilities.motion_rigs.length > 0
        ? { motion_rigs: [...new Set(requiredCapabilities.motion_rigs)] }
        : {}),
      statuses: [...new Set(requiredCapabilities.statuses ?? [])],
    },
    asset_dependencies: intakeDoc.asset_dependencies ?? [],
    qa_report: {
      validated: true,
      ...(assetType === 'pet'
        ? { sim_matches: qaReport.sim_matches, sim_crashes: qaReport.sim_crashes }
        : {}),
      checked_at: qaReport.checked_at,
    },
    payload:
      assetType === 'pet'
        ? { blueprint: intakeDoc, runtime_meta: runtimeMeta }
        : { asset: intakeDoc, runtime_meta: runtimeMeta },
    published_at: new Date().toISOString(),
    published_by: publishedBy,
  };

  const schemaCheck = validateAssetManifest(manifest);
  if (!schemaCheck.valid) {
    throw new Error(`Invalid manifest.json v3.2: ${schemaCheck.errors.join('; ')}`);
  }

  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(path.join(runtimeDir, 'manifest.json'), manifestBytes);

  if (!dryRun) {
    let target = null;
    const uploader =
      r2Upload ??
      (async (key, body, mime) => {
        target = target ?? r2TargetFromEnv();
        await uploadImmutableBundleObject(target, key, body, mime);
      });

    for (const item of filesWithDigests) {
      await uploader(`${r2Prefix}${item.path}`, item.bytes, item.mime_type);
    }
    await uploader(`${r2Prefix}manifest.json`, manifestBytes, 'application/json');

    intakeDoc.publishing = {
      asset_type: assetType,
      current_bundle_version: version,
      last_published_r2_prefix: r2Prefix,
      last_published_at: manifest.published_at,
    };
    await writeFile(intakePath, `${JSON.stringify(intakeDoc, null, 2)}\n`);
  }

  return {
    assetType,
    assetKey,
    version,
    r2Prefix,
    dryRun,
    manifest,
  };
}

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const assetType = arg('type');
  const assetKey = arg('key');
  const semver = (arg('semver') ?? '1.0.0').split('.').map(Number);
  const dryRun = process.argv.includes('--dry-run');
  if (!assetType || !assetKey || semver.length !== 3 || semver.some(Number.isNaN)) {
    console.error(
      'Usage: node tools/asset-pipeline/publish-bundle.mjs --type <type> --key <key> [--semver 1.0.0] [--dry-run]',
    );
    process.exit(2);
  }
  const result = await publishBundle({
    assetType,
    assetKey,
    major: semver[0],
    minor: semver[1],
    patch: semver[2],
    dryRun,
  });
  console.log(JSON.stringify({ version: result.version, r2Prefix: result.r2Prefix, dryRun }, null, 2));
}
