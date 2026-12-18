import { readInBatches } from './local-read';
import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { putImmutableFlowIntakeObject, resolveR2Target } from './local-studio';

export const FLOW_IMAGE_LIMIT = 16 * 1024 * 1024;
const PREFIX = 'intake/flow-library';
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const kinds = z.enum(['pet', 'vfx', 'arena', 'board', 'ui', 'item']);
const stages = z.enum(['concept', 'clean-pass', 'master']);
const petName = z.string().trim().normalize().min(1).max(96).nullable();

const classificationFields = {
  title: z.string().trim().min(1).max(120),
  kind: kinds,
  stage: stages,
  theme: z.string().trim().normalize().max(48).optional(),
  rank: z.string().trim().normalize().min(1).max(24).optional(),
  form: z.enum(['1', '2', '3']).optional(),
};

const classification = z.object({ ...classificationFields, petName }).superRefine((value, ctx) => {
  if (value.petName !== null && value.kind !== 'pet') {
    ctx.addIssue({ code: 'custom', path: ['petName'], message: 'Tên Pet chỉ áp dụng cho ảnh Pet.' });
  }
  if (value.rank && value.kind !== 'pet') {
    ctx.addIssue({ code: 'custom', path: ['rank'], message: 'Bậc thư viện chỉ áp dụng cho ảnh Pet.' });
  }
  if (value.form && value.petName === null) {
    ctx.addIssue({ code: 'custom', path: ['form'], message: 'Nhập tên Pet trước khi chọn dạng.' });
  }
});
const legacyClassification = z.object({ ...classificationFields, petKey: petName })
  .transform(({ petKey, ...fields }) => ({ ...fields, petName: petKey }))
  .pipe(classification);

const source = z.object({
  provider: z.literal('Google Flow'),
  model: z.string().trim().min(1).max(80),
  url: z.string().url().max(400).refine((raw) => {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password &&
      ((url.hostname === 'flow.google.com' && /^\/(?:u\/\d+\/)?project\//.test(url.pathname)) ||
       (url.hostname === 'labs.google' && url.pathname.includes('/tools/flow/project/')));
  }, 'Nhập liên kết project hoặc ảnh Google Flow.'),
  prompt: z.string().trim().max(12_000),
  referenceUrl: z.url({ protocol: /^https$/ }).max(400).optional(),
});

const record = z.object({
  sha256: digest,
  extension: z.enum(['png', 'jpg', 'webp']),
  byteLength: z.number().int().min(1).max(FLOW_IMAGE_LIMIT),
  originalName: z.string().min(1).max(255),
  createdAt: z.iso.datetime(),
  classification: z.union([classification, legacyClassification]),
  source,
});

export type FlowAsset = z.output<typeof record>;
export type FlowAssetClassification = z.output<typeof classification>;
export type FlowAssetRow = FlowAsset & { storageSynced: boolean };
export interface FlowLibraryListing {
  assets: FlowAssetRow[];
  pets: Array<{ name: string; forms: string[] }>;
  storage: { configured: boolean; bucket: string | null };
}

const FLOW_LIST_CACHE_TTL_MS = 4_000;
const flowListCache = new Map<string, { value: FlowLibraryListing; expiresAt: number }>();
const inflightFlowList = new Map<string, Promise<FlowLibraryListing>>();

export function invalidateFlowListCache(): void {
  flowListCache.clear();
}

const CONTENT_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const;

function imageExtension(bytes: Buffer): FlowAsset['extension'] {
  if (bytes.length >= 33 &&
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      bytes.subarray(12, 16).toString('ascii') === 'IHDR' &&
      bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0) return 'png';
  if (bytes.length >= 12 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
      bytes[2] === 0xff && bytes[bytes.length - 2] === 0xff &&
      bytes[bytes.length - 1] === 0xd9) return 'jpg';
  if (bytes.length >= 20 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP' &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.subarray(12, 16).toString('ascii'))) return 'webp';
  throw new Error('Tệp phải là ảnh PNG, JPEG hoặc WebP.');
}

function sha(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex');
}

function directory(root: string, id: string) {
  return path.join(root, '.asset-cache', PREFIX, digest.parse(id));
}

async function optional<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function atomicWrite(file: string, value: string | Buffer, existing: 'keep' | 'replace') {
  const temporary = file + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, value, { flag: 'wx', mode: 0o600 });
  try {
    if (existing === 'replace') {
      await rename(temporary, file);
      return true;
    }
    try {
      await link(temporary, file);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw error;
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

function metadata(asset: FlowAsset) {
  return JSON.stringify(asset, null, 2) + '\n';
}

async function readFlowAsset(root: string, id: string) {
  const raw = await optional(readFile(path.join(directory(root, id), 'asset.json'), 'utf8'));
  if (raw === undefined) return undefined;
  const asset = record.parse(JSON.parse(raw));
  if (asset.sha256 !== id) throw new Error('Mã SHA-256 của metadata lưu local không khớp.');
  return asset;
}

export async function addFlowAsset(
  root: string,
  bytes: Buffer,
  input: { originalName: string; classification: unknown; source: unknown },
) {
  const asset = record.parse({
    ...input,
    classification: classification.parse(input.classification),
    sha256: sha(bytes),
    extension: imageExtension(bytes),
    byteLength: bytes.length,
    createdAt: new Date().toISOString(),
  });
  const dir = directory(root, asset.sha256);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await atomicWrite(path.join(dir, 'original.' + asset.extension), bytes, 'keep');
  const created = await atomicWrite(path.join(dir, 'asset.json'), metadata(asset), 'keep');
  invalidateFlowListCache();
  return { sha256: asset.sha256, created };
}

export async function updateFlowAsset(root: string, id: string, input: unknown) {
  const current = await readFlowAsset(root, id);
  if (!current) return undefined;
  const asset = { ...current, classification: classification.parse(input) };
  await atomicWrite(path.join(directory(root, id), 'asset.json'), metadata(asset), 'replace');
  invalidateFlowListCache();
  return asset;
}

export async function readFlowImage(root: string, id: string) {
  const asset = await readFlowAsset(root, id);
  if (!asset) return undefined;
  const bytes = await readFile(path.join(directory(root, id), 'original.' + asset.extension));
  if (asset.byteLength !== bytes.length || sha(bytes) !== asset.sha256) {
    throw new Error('Ảnh local không khớp SHA-256 đã lưu.');
  }
  return { asset, bytes, contentType: CONTENT_TYPES[asset.extension] };
}

type StorageTarget = NonNullable<ReturnType<typeof resolveR2Target>>;

function receiptPath(root: string, asset: FlowAsset, target: StorageTarget) {
  const targetId = sha(JSON.stringify([target.endpoint, target.bucket, target.region, target.forcePathStyle]));
  return path.join(directory(root, asset.sha256), `sync-${targetId}-${sha(metadata(asset))}`);
}

export async function listFlowAssets(root: string, env = process.env): Promise<FlowLibraryListing> {
  const target = resolveR2Target(env);
  const cacheKey = `${root}:${target?.endpoint ?? ''}:${target?.bucket ?? ''}`;
  const now = Date.now();
  const cached = flowListCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const existing = inflightFlowList.get(cacheKey);
  if (existing) {
    return existing;
  }

  const job = (async (): Promise<FlowLibraryListing> => {
    const base = path.join(root, '.asset-cache', PREFIX);
    const entries = (await optional(readdir(base, { withFileTypes: true }))) ?? [];
    const assets: FlowAssetRow[] = [];
    const petForms = new Map<string, Set<string>>();
    const rows = await readInBatches(entries, 16, async entry => {
      if (!entry.isDirectory() || !digest.safeParse(entry.name).success) return;
      const asset = await readFlowAsset(root, entry.name);
      if (!asset) return;
      const receipt = target && await optional(readFile(receiptPath(root, asset, target)));
      return { ...asset, storageSynced: Boolean(receipt) };
    });
    for (const asset of rows) {
      if (asset) {
        assets.push(asset);
        const { petName, form } = asset.classification;
        if (petName) {
          const forms = petForms.get(petName) ?? new Set<string>();
          if (form) forms.add(form);
          petForms.set(petName, forms);
        }
      }
    }
    const result: FlowLibraryListing = {
      assets: assets.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      pets: [...petForms].sort(([a], [b]) => a.localeCompare(b, 'vi'))
        .map(([name, forms]) => ({ name, forms: [...forms].sort() })),
      storage: { configured: Boolean(target), bucket: target?.bucket ?? null },
    };
    flowListCache.set(cacheKey, { value: result, expiresAt: Date.now() + FLOW_LIST_CACHE_TTL_MS });
    return result;
  })().finally(() => {
    inflightFlowList.delete(cacheKey);
  });

  inflightFlowList.set(cacheKey, job);
  return job;
}

export async function syncFlowAsset(root: string, id: string, env = process.env) {
  const target = resolveR2Target(env);
  if (!target) throw new Error('Cấu hình S3_ENDPOINT, S3_BUCKET và cặp khóa S3 trên server trước khi sync.');
  const image = await readFlowImage(root, id);
  if (!image) return undefined;
  const { asset, contentType, bytes } = image;
  const receipt = receiptPath(root, asset, target);
  if (await optional(readFile(receipt))) return { alreadySynced: true };
  const document = Buffer.from(metadata(asset));
  const prefix = `${PREFIX}/${asset.sha256}`;
  await putImmutableFlowIntakeObject(target, prefix + '/original.' + asset.extension, bytes, contentType);
  await putImmutableFlowIntakeObject(
    target, prefix + '/metadata/' + sha(document) + '.json', document, 'application/json',
  );
  await atomicWrite(receipt, new Date().toISOString(), 'keep');
  invalidateFlowListCache();
  return { alreadySynced: false };
}
