import { readInBatches } from './local-read';
import { createHash, createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ASSET_TYPES,
  validateAssetManifest,
  validatePetBlueprintV33,
  type AssetManifestV32,
  type AssetType,
  type EngineCapabilities,
  type PetBlueprintV32,
} from '@aetheria/asset-manifest-core';
import {
  DEFAULT_TRAIT_REGISTRY,
  TRAIT_CATEGORIES,
  computeWingQuota,
  mergeTraitRegistry,
  validateTraitEntry,
  type PetTraitRegistry,
  type TraitCategory,
  type TraitEntry,
  type WingQuotaReport,
} from '@aetheria/pet-prompt-compiler';

import { stagePetRig } from './pet-rig-intake';

// SOP Law 13: Local Studio operates exclusively on local repo workspace files,
// gitignored .asset-cache/ & assets/runtime/, and Cloudflare R2 intake/bundles.
const ASSET_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{1,95}$/;
const SLOT_NAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{1,64}$/i;

export interface LocalAssetSummary {
  asset_type: AssetType;
  asset_key: string;
  display_name: string;
  intake_path: string;
  blueprint_valid: boolean;
  validation_errors: string[];
  has_prompts: boolean;
  prompt_files: string[];
  intake_files: Record<string, { r2_key: string; sha256: string; updated_at: string; r2_uploaded: boolean }>;
  runtime_built: boolean;
  qa_report: Record<string, unknown> | null;
  runtime_meta: Record<string, unknown> | null;
  manifest: AssetManifestV32 | null;
  blueprint: PetBlueprintV32 | null;
  asset_config: Record<string, unknown> | null;
}

export interface LocalOverviewResult {
  repo_root: string;
  r2_status: { configured: boolean; bucket: string | null };
  wing_quota: WingQuotaReport;
  counts_by_type: Record<AssetType, number>;
  assets: LocalAssetSummary[];
}

export interface RawUploadEntry {
  slot: string;
  fileName: string;
  contentBase64: string;
  contentType?: string;
}

export interface SaveIntakePayload {
  blueprint?: unknown;
  assetConfig?: Record<string, unknown>;
  prompts?: Record<string, string | null>;
  rawFiles?: RawUploadEntry[];
  rigBundle?: unknown;
}

interface R2Target {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export function findRepoRoot(startDir = process.cwd()): string {
  let cursor = path.resolve(startDir);
  for (let i = 0; i < 8; i += 1) {
    const workspaceMarker = path.join(cursor, 'pnpm-workspace.yaml');
    const registryMarker = path.join(cursor, 'assets', 'style-guide', 'registries', 'capabilities.json');
    if (existsSync(workspaceMarker) && existsSync(registryMarker)) {
      return cursor;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return path.resolve(startDir);
}

export async function readRegistries(repoRoot = findRepoRoot()): Promise<EngineCapabilities> {
  const registryPath = path.join(repoRoot, 'assets', 'style-guide', 'registries', 'capabilities.json');
  const raw = await readFile(registryPath, 'utf8');
  return JSON.parse(raw) as EngineCapabilities;
}

export function resolveR2Target(
  env: Readonly<Record<string, string | undefined>> = process.env,
): R2Target | null {
  const endpoint = env.S3_ENDPOINT;
  const bucket = env.S3_BUCKET;
  const accessKeyId = env.S3_ACCESS_KEY_ID;
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return {
    endpoint: endpoint.replace(/\/+$/, ''),
    bucket,
    region: env.S3_REGION ?? 'auto',
    accessKeyId,
    secretAccessKey,
    forcePathStyle: env.S3_FORCE_PATH_STYLE !== 'false',
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function encodeRfc3986Path(objectKey: string): string {
  return objectKey
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(
        /[!'()*]/g,
        (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');
}

async function requestR2IntakeObject(
  target: R2Target,
  method: 'PUT' | 'HEAD',
  objectKey: string,
  bytes: Buffer,
  contentType: string,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const baseUrl = new URL(target.endpoint);
  const pathPrefix = baseUrl.pathname.replace(/\/+$/, '');
  const encodedKey = encodeRfc3986Path(objectKey.replace(/^\/+/, ''));
  const host = target.forcePathStyle ? baseUrl.host : `${target.bucket}.${baseUrl.host}`;
  const canonicalUri = target.forcePathStyle
    ? `${pathPrefix}/${target.bucket}/${encodedKey}`
    : `${pathPrefix}/${encodedKey}`;
  const url = `${baseUrl.protocol}//${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(bytes);

  const headers: Record<string, string> = {
    'cache-control': 'no-store',
    'content-type': contentType,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...extraHeaders,
  };
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(';');
  const canonicalHeaders = names.map((name) => `${name}:${headers[name]}\n`).join('');

  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${target.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${target.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, target.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${target.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  // The Fetch runtime derives the Host header from the signed URL.
  delete headers.host;
  return fetch(url, {
    method,
    headers: { ...headers, authorization },
    body: method === 'PUT' ? new Uint8Array(bytes) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
}

async function putR2IntakeObject(
  target: R2Target,
  objectKey: string,
  bytes: Buffer,
  contentType: string,
): Promise<void> {
  const res = await requestR2IntakeObject(target, 'PUT', objectKey, bytes, contentType);
  if (!res.ok) {
    throw new Error(`R2 intake PUT ${objectKey} failed (${res.status}): ${await res.text()}`);
  }
}

export async function putImmutableFlowIntakeObject(
  target: R2Target,
  objectKey: string,
  bytes: Buffer,
  contentType: string,
): Promise<void> {
  const sha = sha256Hex(bytes);
  const headers = { 'if-none-match': '*', 'x-amz-meta-sha256': sha };
  const res = await requestR2IntakeObject(target, 'PUT', objectKey, bytes, contentType, headers);
  if (res.ok) return;
  await res.body?.cancel();
  if (res.status === 412 || res.status === 409) {
    const stored = await requestR2IntakeObject(target, 'HEAD', objectKey, Buffer.alloc(0), contentType);
    if (stored.ok && stored.headers.get('x-amz-meta-sha256') === sha) return;
    throw new Error('Storage đã có object khác nội dung hoặc đang ghi. Hãy kiểm tra rồi sync lại.');
  }
  throw new Error(`Storage từ chối lưu intake (HTTP ${res.status}).`);
}

async function readJsonOptional<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function assertValidAssetCoords(assetType: string, assetKey: string): AssetType {
  if (!ASSET_TYPES.includes(assetType as AssetType)) {
    throw new Error(`Unsupported asset_type "${assetType}". Expected one of ${ASSET_TYPES.join(', ')}`);
  }
  if (!ASSET_KEY_PATTERN.test(assetKey)) {
    throw new Error(`Invalid asset_key "${assetKey}". Must match ${ASSET_KEY_PATTERN.source}`);
  }
  return assetType as AssetType;
}

const LOCAL_OVERVIEW_CACHE_TTL_MS = 4_000;
const localOverviewCache = new Map<string, { value: LocalOverviewResult; expiresAt: number }>();
const inflightLocalOverview = new Map<string, Promise<LocalOverviewResult>>();

export function invalidateLocalOverviewCache(): void {
  localOverviewCache.clear();
}

export async function scanLocalOverview(
  repoRoot = findRepoRoot(),
  env: Readonly<Record<string, string | undefined>> = process.env,
  petsOnly = false,
): Promise<LocalOverviewResult> {
  const r2 = resolveR2Target(env);
  const cacheKey = `${repoRoot}:${petsOnly ? 'pets' : 'all'}:${r2?.bucket ?? ''}`;
  const now = Date.now();
  const cached = localOverviewCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const existing = inflightLocalOverview.get(cacheKey);
  if (existing) {
    return existing;
  }

  const job = (async (): Promise<LocalOverviewResult> => {
    const countsByType = Object.fromEntries(ASSET_TYPES.map((type) => [type, 0])) as Record<
      AssetType,
      number
    >;
    const assets: LocalAssetSummary[] = [];
    const petWingEntries: Array<{ has_wings?: boolean; silhouette_anchor?: string }> = [];

    for (const assetType of ASSET_TYPES) {
      if (petsOnly && assetType !== 'pet') continue;
      const typeDir = path.join(repoRoot, 'assets', 'intake', assetType);
      const entries = await readdir(typeDir, { withFileTypes: true }).catch(() => []);
      await readInBatches(entries, 16, async (entry) => {
        if (!entry.isDirectory() || !ASSET_KEY_PATTERN.test(entry.name)) return;
        const assetKey = entry.name;
        const intakeDir = path.join(typeDir, assetKey);
        const runtimeDir = path.join(repoRoot, 'assets', 'runtime', assetType, assetKey);

        const [blueprint, assetConfig, intake, promptEntries, qaReport, runtimeMeta, rawManifest] =
          await Promise.all([
            assetType === 'pet'
              ? readJsonOptional<PetBlueprintV32>(path.join(intakeDir, 'blueprint.json'))
              : null,
            assetType !== 'pet'
              ? readJsonOptional<Record<string, unknown>>(path.join(intakeDir, 'asset.json'))
              : null,
            readJsonOptional<LocalAssetSummary['intake_files']>(
              path.join(intakeDir, 'intake-files.json'),
            ),
            readdir(path.join(intakeDir, 'prompts')).catch(() => []),
            readJsonOptional<Record<string, unknown>>(path.join(runtimeDir, 'qa_report.json')),
            readJsonOptional<Record<string, unknown>>(path.join(runtimeDir, 'runtime_meta.json')),
            petsOnly ? null : readJsonOptional<unknown>(path.join(runtimeDir, 'manifest.json')),
          ]);
        const intakeFiles = intake ?? {};
        const promptFiles = promptEntries.filter((f) => f.endsWith('.txt')).sort();
        const manifestCheck = rawManifest ? validateAssetManifest(rawManifest) : null;

        let blueprintValid = true;
        let validationErrors: string[] = [];
        let displayName = assetKey;

        if (assetType === 'pet') {
          if (!blueprint) {
            blueprintValid = false;
            validationErrors = ['Missing blueprint.json'];
          } else {
            const check = validatePetBlueprintV33(blueprint);
            blueprintValid = check.valid;
            validationErrors = check.errors;
            displayName = blueprint.pet?.name ?? assetKey;
            petWingEntries.push({
              has_wings: blueprint.pet?.design_axes?.has_wings,
              silhouette_anchor: blueprint.pet?.design_axes?.silhouette_anchor,
            });
          }
        } else if (assetConfig && typeof assetConfig.display_name === 'string') {
          displayName = assetConfig.display_name;
        }

        countsByType[assetType] += 1;
        assets.push({
          asset_type: assetType,
          asset_key: assetKey,
          display_name: displayName,
          intake_path: `assets/intake/${assetType}/${assetKey}`,
          blueprint_valid: blueprintValid,
          validation_errors: validationErrors,
          has_prompts: promptFiles.length > 0,
          prompt_files: promptFiles,
          intake_files: intakeFiles,
          runtime_built: Boolean(qaReport && runtimeMeta),
          qa_report: qaReport,
          runtime_meta: petsOnly ? null : runtimeMeta,
          manifest: manifestCheck?.valid ? (rawManifest as AssetManifestV32) : null,
          blueprint,
          asset_config: assetConfig,
        });
      });
    }

    assets.sort(
      (a, b) => a.asset_type.localeCompare(b.asset_type) || a.asset_key.localeCompare(b.asset_key),
    );
    const result: LocalOverviewResult = {
      repo_root: repoRoot,
      r2_status: { configured: Boolean(r2), bucket: r2?.bucket ?? null },
      wing_quota: computeWingQuota(petWingEntries),
      counts_by_type: countsByType,
      assets,
    };
    localOverviewCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + LOCAL_OVERVIEW_CACHE_TTL_MS,
    });
    return result;
  })().finally(() => {
    inflightLocalOverview.delete(cacheKey);
  });

  inflightLocalOverview.set(cacheKey, job);
  return job;
}

export async function saveAssetIntake(
  repoRoot: string,
  rawType: string,
  rawKey: string,
  payload: SaveIntakePayload,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<{
  saved_files: string[];
  uploaded_r2_keys: string[];
  intake_files: Record<string, { r2_key: string; sha256: string; updated_at: string; r2_uploaded: boolean }>;
  blueprint_valid: boolean;
}> {
  const assetType = assertValidAssetCoords(rawType, rawKey);
  const intakeDir = path.join(repoRoot, 'assets', 'intake', assetType, rawKey);
  await mkdir(intakeDir, { recursive: true });

  const savedFiles: string[] = [];
  const uploadedR2Keys: string[] = [];
  const intakeMetaPath = path.join(intakeDir, 'intake-files.json');
  const intakeFiles =
    (await readJsonOptional<
      Record<string, { r2_key: string; sha256: string; updated_at: string; r2_uploaded: boolean }>
    >(intakeMetaPath)) ?? {};

  let blueprintDoc: PetBlueprintV32 | null = null;
  if (assetType === 'pet') {
    const existing = await readJsonOptional<PetBlueprintV32>(path.join(intakeDir, 'blueprint.json'));
    if (payload.blueprint !== undefined) {
      const check = validatePetBlueprintV33(payload.blueprint);
      if (!check.valid) {
        throw new Error(`Invalid blueprint.json v3.2/v3.3: ${check.errors.join('; ')}`);
      }
      blueprintDoc = structuredClone(payload.blueprint) as PetBlueprintV32;
      // The published rig intake binding is written only by the validated rig upload.
      delete blueprintDoc.rendering.layer_rig;
      if (existing?.rendering.layer_rig) blueprintDoc.rendering.layer_rig = existing.rendering.layer_rig;
    } else {
      blueprintDoc = existing;
    }
  }

  let assetConfigDoc: Record<string, unknown> | null =
    assetType !== 'pet'
      ? (payload.assetConfig ? { ...payload.assetConfig } : await readJsonOptional<Record<string, unknown>>(path.join(intakeDir, 'asset.json')))
      : null;

  const r2 = resolveR2Target(env);
  const nowIso = new Date().toISOString();

  if (payload.rigBundle !== undefined) {
    if (assetType !== 'pet' || !blueprintDoc || blueprintDoc.pet.id !== rawKey) {
      throw new Error('Hãy khởi tạo Blueprint Pet trước khi lưu rig.');
    }
    const oldRig = blueprintDoc.rendering.layer_rig;
    const rig = await stagePetRig(
      repoRoot, rawKey, payload.rigBundle,
      blueprintDoc.pet.design_axes?.silhouette_anchor === 'winged_majesty',
      r2 ? async (key, bytes, type) => {
        await putR2IntakeObject(r2, key, bytes, type);
        uploadedR2Keys.push(key);
      } : undefined,
    );
    blueprintDoc.rendering.layer_rig = rig;
    if (JSON.stringify(rig) !== JSON.stringify(oldRig)) {
      await rm(path.join(repoRoot, 'assets', 'runtime', 'pet', rawKey, 'qa_report.json'), { force: true });
    }
    savedFiles.push('.asset-cache/' + rig.config.r2_key);
  }

  for (const rawFile of payload.rawFiles ?? []) {
    if (!SLOT_NAME_PATTERN.test(rawFile.slot)) {
      throw new Error(`Invalid slot name "${rawFile.slot}"`);
    }
    if (assetType === 'pet' && rawFile.slot.toLowerCase().includes('spawn')) {
      throw new Error('SOP Law 2 violation: spawn raw audio/animation slots are forbidden.');
    }
    const cleanExt = path.extname(path.basename(rawFile.fileName)).toLowerCase() || '.bin';
    if (!/^\.[a-z0-9]{1,8}$/.test(cleanExt)) {
      throw new Error(`Unsupported file extension in "${rawFile.fileName}"`);
    }
    const bytes = Buffer.from(rawFile.contentBase64, 'base64');
    if (bytes.byteLength === 0) {
      throw new Error(`Empty binary upload for slot "${rawFile.slot}"`);
    }

    const r2Key = `intake/${assetType}/${rawKey}/${rawFile.slot}${cleanExt}`;
    const cachePath = path.join(repoRoot, '.asset-cache', r2Key);
    await mkdir(path.dirname(cachePath), { recursive: true });
    await writeFile(cachePath, bytes);
    savedFiles.push(`.asset-cache/${r2Key}`);

    let r2Uploaded = false;
    if (r2) {
      await putR2IntakeObject(
        r2,
        r2Key,
        bytes,
        rawFile.contentType ?? 'application/octet-stream',
      );
      r2Uploaded = true;
      uploadedR2Keys.push(r2Key);
    }

    const digest = sha256Hex(bytes);
    const refRecord = {
      r2_key: r2Key,
      sha256: digest,
      updated_at: nowIso,
      r2_uploaded: r2Uploaded,
    };
    intakeFiles[rawFile.slot] = refRecord;

    if (assetType === 'pet' && blueprintDoc) {
      const assetRef = { r2_key: r2Key, sha256: digest, updated_at: nowIso };
      const rendering = (blueprintDoc.rendering ?? {}) as Record<string, unknown>;
      if (rawFile.slot === 'core_body_raw') {
        rendering.core_body_source = assetRef;
      } else if (rawFile.slot === 'concept_raw') {
        rendering.concept_source = assetRef;
      } else if (rawFile.slot === 'back_aura_raw') {
        const prevAura =
          rendering.back_aura && typeof rendering.back_aura === 'object'
            ? (rendering.back_aura as Record<string, unknown>)
            : {};
        rendering.back_aura = {
          enabled: true,
          blend_mode: 'additive',
          rotation_deg_per_sec: Number(prevAura.rotation_deg_per_sec ?? 12),
          ...prevAura,
          source: assetRef,
        };
      } else if (rawFile.slot === 'card_art_raw' && Array.isArray(blueprintDoc.skill_cards) && blueprintDoc.skill_cards[0]) {
        blueprintDoc.skill_cards[0].card_art = assetRef;
      } else if (rawFile.slot === 'skill_sfx' && Array.isArray(blueprintDoc.skill_cards) && blueprintDoc.skill_cards[0]) {
        blueprintDoc.skill_cards[0].sfx = assetRef;
      } else if (
        rawFile.slot === 'attack_normal' ||
        rawFile.slot === 'hit_voice' ||
        rawFile.slot === 'faint' ||
        rawFile.slot === 'victory'
      ) {
        blueprintDoc.audio[rawFile.slot] = assetRef;
      }
      blueprintDoc.rendering = rendering;
    } else if (assetConfigDoc) {
      const existingFiles = Array.isArray(assetConfigDoc.files)
        ? (assetConfigDoc.files as Array<Record<string, unknown>>).filter(
            (item) => item.slot !== rawFile.slot && item.r2_key !== r2Key,
          )
        : [];
      existingFiles.push({
        slot: rawFile.slot,
        r2_key: r2Key,
        sha256: digest,
        mime_type: rawFile.contentType ?? 'application/octet-stream',
        updated_at: nowIso,
      });
      assetConfigDoc.files = existingFiles;
    }
  }

  await writeFile(intakeMetaPath, `${JSON.stringify(intakeFiles, null, 2)}\n`, 'utf8');
  savedFiles.push(`assets/intake/${assetType}/${rawKey}/intake-files.json`);

  if (payload.prompts && Object.keys(payload.prompts).length > 0) {
    const promptsDir = path.join(intakeDir, 'prompts');
    await mkdir(promptsDir, { recursive: true });
    for (const [fileName, text] of Object.entries(payload.prompts)) {
      if (text === null) continue;
      if (!/^[0-9]{2}_[a-z0-9_]+\.txt$/.test(fileName)) {
        throw new Error(`Invalid prompt filename "${fileName}"`);
      }
      await writeFile(path.join(promptsDir, fileName), `${text.trimEnd()}\n`, 'utf8');
      savedFiles.push(`assets/intake/${assetType}/${rawKey}/prompts/${fileName}`);
    }
  }

  if (assetType === 'pet' && blueprintDoc) {
    const check = validatePetBlueprintV33(blueprintDoc);
    if (!check.valid) {
      throw new Error(`Invalid updated blueprint.json v3.2/v3.3: ${check.errors.join('; ')}`);
    }
    await writeFile(path.join(intakeDir, 'blueprint.json'), `${JSON.stringify(blueprintDoc, null, 2)}\n`, 'utf8');
    savedFiles.push(`assets/intake/pet/${rawKey}/blueprint.json`);
  } else if (assetType !== 'pet') {
    if (!assetConfigDoc) {
      assetConfigDoc = {
        schema_version: '3.2.0',
        asset_type: assetType,
        asset_key: rawKey,
        display_name: rawKey,
        required_capabilities: {
          min_engine_schema: '3.2.0',
          board_ops: [],
          motion_presets: [],
          statuses: [],
        },
        asset_dependencies: [],
        files: [],
        payload: {},
      };
    }
    await writeFile(path.join(intakeDir, 'asset.json'), `${JSON.stringify(assetConfigDoc, null, 2)}\n`, 'utf8');
    savedFiles.push(`assets/intake/${assetType}/${rawKey}/asset.json`);
  }

  invalidateLocalOverviewCache();
  return {
    saved_files: savedFiles,
    uploaded_r2_keys: uploadedR2Keys,
    intake_files: intakeFiles,
    blueprint_valid: true,
  };
}

export async function canSkipSyncForAsset(
  repoRoot: string,
  assetType: AssetType,
  assetKey: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<boolean> {
  if (!resolveR2Target(env)) return true;
  if (assetType === 'pet') {
    const bp = await readJsonOptional<PetBlueprintV32>(
      path.join(repoRoot, 'assets', 'intake', 'pet', assetKey, 'blueprint.json'),
    );
  const rendering = bp?.rendering as Record<string, { r2_key?: string } | undefined> | undefined;
    const key = rendering?.core_body_source?.r2_key;
    if (!key || bp?.rendering.layer_rig) return false;
    return stat(path.join(repoRoot, '.asset-cache', key))
      .then(() => true)
      .catch(() => false);
  }
  return false;
}

export function createCliSseStream(
  repoRoot: string,
  scriptRelPath: string,
  args: string[],
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const scriptPath = path.join(repoRoot, scriptRelPath);

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send('log', { line: `$ node ${scriptRelPath} ${args.join(' ')}` });

      const child = spawn('node', [scriptPath, ...args], {
        cwd: repoRoot,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdoutTail = '';
      let stderrTail = '';

      const flushLines = (chunk: Buffer, stream: 'stdout' | 'stderr') => {
        const text = chunk.toString('utf8');
        if (stream === 'stdout') {
          stdoutTail += text;
          const lines = stdoutTail.split(/\r?\n/);
          stdoutTail = lines.pop() ?? '';
          for (const line of lines) {
            if (line.trim()) send('log', { stream, line });
          }
        } else {
          stderrTail += text;
          const lines = stderrTail.split(/\r?\n/);
          stderrTail = lines.pop() ?? '';
          for (const line of lines) {
            if (line.trim()) send('log', { stream, line });
          }
        }
      };

      child.stdout.on('data', (chunk: Buffer) => flushLines(chunk, 'stdout'));
      child.stderr.on('data', (chunk: Buffer) => flushLines(chunk, 'stderr'));

      child.on('error', (err) => {
        send('error', { message: err.message });
        controller.close();
      });

      child.on('close', (code) => {
        invalidateLocalOverviewCache();
        if (stdoutTail.trim()) send('log', { stream: 'stdout', line: stdoutTail });
        if (stderrTail.trim()) send('log', { stream: 'stderr', line: stderrTail });
        if (code === 0) {
          send('done', { exitCode: 0 });
        } else {
          send('error', { exitCode: code ?? 1, message: `Process exited with code ${code ?? 1}` });
        }
        controller.close();
      });
    },
  });
}

export async function runPublishCli(
  repoRoot: string,
  assetType: AssetType,
  assetKey: string,
  semver: string,
  dryRun = false,
): Promise<Record<string, unknown>> {
  assertValidAssetCoords(assetType, assetKey);
  if (!/^\d+\.\d+\.\d+$/.test(semver)) {
    throw new Error(`Invalid semver "${semver}". Expected X.Y.Z`);
  }
  const args = [
    path.join(repoRoot, 'tools', 'asset-pipeline', 'publish-bundle.mjs'),
    '--type',
    assetType,
    '--key',
    assetKey,
    '--semver',
    semver,
  ];
  if (dryRun) {
    args.push('--dry-run');
  }

  return new Promise((resolve, reject) => {
    const child = spawn('node', args, {
      cwd: repoRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      invalidateLocalOverviewCache();
      if (code !== 0) {
        reject(new Error(stderr.trim() || stdout.trim() || `publish-bundle exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim()) as Record<string, unknown>);
      } catch {
        resolve({ raw: stdout.trim(), dryRun });
      }
    });
  });
}

function traitRegistryPath(repoRoot: string): string {
  return path.join(repoRoot, 'assets', 'style-guide', 'registries', 'pet-design-traits.json');
}

export async function readPetTraitRegistry(
  repoRoot = findRepoRoot(),
): Promise<PetTraitRegistry> {
  try {
    const raw = await readFile(traitRegistryPath(repoRoot), 'utf8');
    const parsed = JSON.parse(raw) as Partial<{
      schema_version: string;
      categories: Partial<Record<TraitCategory, unknown[]>>;
    }>;
    return mergeTraitRegistry(DEFAULT_TRAIT_REGISTRY, parsed);
  } catch {
    return DEFAULT_TRAIT_REGISTRY;
  }
}

export async function upsertPetTrait(
  category: TraitCategory,
  rawEntry: unknown,
  repoRoot = findRepoRoot(),
): Promise<{ registry: PetTraitRegistry; saved: TraitEntry }> {
  if (!(TRAIT_CATEGORIES as readonly string[]).includes(category)) {
    throw new Error(`Invalid trait category "${String(category)}"`);
  }
  const validated = validateTraitEntry(rawEntry);
  if (!validated.valid) {
    throw new Error(validated.errors.join('; '));
  }

  const current = await readPetTraitRegistry(repoRoot);
  const existing = current.categories[category].find((item) => item.id === validated.entry.id);
  const saved: TraitEntry = {
    ...validated.entry,
    builtin: existing?.builtin ?? false,
  };

  const nextList = existing
    ? current.categories[category].map((item) => (item.id === saved.id ? saved : item))
    : [...current.categories[category], saved];

  const nextRegistry: PetTraitRegistry = {
    schema_version: '2.0.0',
    categories: {
      ...current.categories,
      [category]: nextList,
    },
  };

  const filePath = traitRegistryPath(repoRoot);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(nextRegistry, null, 2)}\n`, 'utf8');
  invalidateLocalOverviewCache();
  return { registry: nextRegistry, saved };
}
