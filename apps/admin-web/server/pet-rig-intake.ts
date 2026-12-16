import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  checkMotionSources, RIG_JSON_PATH, rigIntakeKey, validRigAssetRef, validatePetLayerRig,
  type RigAssetRef, type RigDraftBundle, type RigIntakeRefs, type RigRole,
} from '@aetheria/pet-layer-rig';

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const PNG_PREFIX = 'data:image/png;base64,';
const MAX_PART_BYTES = 2 * 1024 * 1024;
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function readPart(data: unknown, width: number, height: number, role: RigRole): Buffer {
  if (typeof data !== 'string' || !data.startsWith(PNG_PREFIX) || data.length > MAX_PART_BYTES * 4 / 3 + PNG_PREFIX.length) {
    throw new Error('Thiếu PNG hợp lệ cho lớp ' + role);
  }
  const bytes = Buffer.from(data.slice(PNG_PREFIX.length), 'base64');
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(PNG_MAGIC) || bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) {
    throw new Error('Kích thước PNG của lớp ' + role + ' phải khớp khung rig');
  }
  return bytes;
}

export async function stagePetRig(
  repoRoot: string,
  petKey: string,
  payload: unknown,
  allowsWings: boolean,
  upload?: (key: string, bytes: Buffer, type: string) => Promise<void>,
): Promise<RigIntakeRefs> {
  if (!payload || typeof payload !== 'object') throw new Error('Thiếu gói rig');
  const { rig, parts } = payload as Partial<RigDraftBundle>;
  const checked = validatePetLayerRig(rig);
  if (!checked.valid) throw new Error(checked.errors.join('; '));
  if (!parts || typeof parts !== 'object') throw new Error('Thiếu các lớp PNG của rig');
  if (!allowsWings && checked.rig.layers.some(({ role }) => role === 'wing_l' || role === 'wing_r')) {
    throw new Error('Lớp cánh yêu cầu silhouette_anchor winged_majesty trong Blueprint.');
  }
  // Validate every layer before writing or uploading the first object.
  const images = checked.rig.layers.map(({ role, file }) => ({
    role, file, bytes: readPart(parts[role], checked.rig.width, checked.rig.height, role),
  }));
  checkMotionSources(checked.rig.performance, Object.fromEntries(images.map(image => [image.role, hash(image.bytes)])));
  const descriptor = Buffer.from(JSON.stringify(checked.rig, null, 2) + '\n');
  if (descriptor.length > 4 * 1024 * 1024) throw new Error('Cấu hình chuyển động vượt 4 MiB');
  async function stage(filename: string, bytes: Buffer, type: string): Promise<RigAssetRef> {
    const sha256 = hash(bytes);
    const r2_key = rigIntakeKey(petKey, sha256, filename);
    const destination = path.join(repoRoot, '.asset-cache', r2_key);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, bytes);
    await upload?.(r2_key, bytes, type);
    return { r2_key, sha256 };
  }

  const refs: RigIntakeRefs['parts'] = {};
  for (const { role, file, bytes } of images) refs[role] = await stage(file, bytes, 'image/png');
  const config = await stage(RIG_JSON_PATH, descriptor, 'application/json');
  return { config, parts: refs };
}

export async function readCachedPetRig(repoRoot: string, petKey: string, value: unknown): Promise<RigDraftBundle> {
  if (!value || typeof value !== 'object') throw new Error('Thiếu tham chiếu rig');
  const refs = value as Partial<RigIntakeRefs>;
  async function read(ref: unknown, filename: string) {
    if (!validRigAssetRef(ref, petKey, filename)) throw new Error('Tham chiếu rig không hợp lệ: ' + filename);
    const bytes = await readFile(path.join(repoRoot, '.asset-cache', ref.r2_key));
    if (hash(bytes) !== ref.sha256) throw new Error('SHA-256 rig không khớp: ' + filename);
    return bytes;
  }
  const config = await read(refs.config, RIG_JSON_PATH);
  const checked = validatePetLayerRig(JSON.parse(config.toString('utf8')));
  if (!checked.valid) throw new Error(checked.errors.join('; '));
  const parts: RigDraftBundle['parts'] = {};
  for (const { role, file } of checked.rig.layers) {
    const image = await read(refs.parts?.[role], file);
    parts[role] = PNG_PREFIX + image.toString('base64');
  }
  checkMotionSources(checked.rig.performance, Object.fromEntries(checked.rig.layers.map(({ role }) => [role, refs.parts?.[role]?.sha256])));
  return { rig: checked.rig, parts };
}
