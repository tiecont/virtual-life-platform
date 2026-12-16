import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import rigTools from '../../packages/pet-layer-rig/dist/index.js';

const { RIG_JSON_PATH, RIG_ROLES, rigPartPath, validRigAssetRef, validatePetLayerRig } = rigTools;

export async function buildLayerRig({ rootDir, runtimeDir, petKey, refs, allowsWings }) {
  const descriptor = path.join(runtimeDir, RIG_JSON_PATH);
  if (refs === undefined) {
    await rm(descriptor, { force: true });
    for (const role of RIG_ROLES) await rm(path.join(runtimeDir, rigPartPath(role)), { force: true });
    return [];
  }
  async function read(ref, filename) {
    if (!validRigAssetRef(ref, petKey, filename)) throw new Error('Invalid rig intake reference: ' + filename);
    const bytes = await readFile(path.join(rootDir, '.asset-cache', ref.r2_key));
    if (createHash('sha256').update(bytes).digest('hex') !== ref.sha256) {
      throw new Error('SHA-256 mismatch for rig file: ' + filename);
    }
    return bytes;
  }
  const raw = await read(refs?.config, RIG_JSON_PATH);
  if (raw.length > 4 * 1024 * 1024) throw new Error('Pet rig exceeds 4 MiB');
  const checked = validatePetLayerRig(JSON.parse(raw));
  if (!checked.valid) throw new Error('Invalid pet-rig.json: ' + checked.errors.join('; '));
  if (!allowsWings && checked.rig.layers.some(({ role }) => role === 'wing_l' || role === 'wing_r')) {
    throw new Error('Rig wings require silhouette_anchor winged_majesty');
  }

  const layers = await Promise.all(checked.rig.layers.map(async ({ role, file }) => ({
    file, bytes: await read(refs.parts?.[role], file),
  })));
  rigTools.checkMotionSources(checked.rig.performance, Object.fromEntries(
    checked.rig.layers.map(({ role }) => [role, refs.parts[role].sha256]),
  ));
  const wanted = new Set(layers.map(({ file }) => file));
  await mkdir(path.join(runtimeDir, 'parts'), { recursive: true });
  await rm(descriptor, { force: true });
  for (const role of RIG_ROLES) {
    const file = rigPartPath(role);
    if (!wanted.has(file)) await rm(path.join(runtimeDir, file), { force: true });
  }
  for (const { file, bytes } of layers) await writeFile(path.join(runtimeDir, file), bytes);
  await writeFile(descriptor, raw);
  return [RIG_JSON_PATH, ...wanted];
}
