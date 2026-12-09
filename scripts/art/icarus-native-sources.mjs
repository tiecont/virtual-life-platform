// Verify the exact private build inputs before passing them to the Unity importer.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const manifestUrl = new URL('../../config/icarus-first-playable-sources.json', import.meta.url);
const roles = ['body', 'wings', 'bow'];

export async function verifyNativeSources(selections) {
  const { assets } = JSON.parse(await readFile(manifestUrl, 'utf8'));
  if (assets.length !== roles.length || !roles.every(id => assets.some(asset => asset.id === id))) {
    throw Error('Native source manifest must identify the body, wings and bow');
  }
  const verified = [];
  for (const id of roles) {
    const expected = assets.find(asset => asset.id === id);
    const bytes = await readFile(selections[id]);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== expected.sha256 || bytes.length !== expected.bytes) {
      throw Error(`Selected ${id} differs from the approved native master`);
    }
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const primitives = gltf.meshes.flatMap(mesh => mesh.primitives);
    verified.push({ id, sha256, bytes: bytes.length, meshes: gltf.meshes.length,
      triangles: primitives.reduce((sum, part) => sum + gltf.accessors[part.indices].count / 3, 0),
      joints: new Set(gltf.skins?.flatMap(skin => skin.joints)).size, materials: gltf.materials.length,
      images: gltf.images.length });
  }
  return { scope: 'native-build-inputs', assets: verified };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length !== 1) throw Error('Usage: node scripts/art/icarus-native-sources.mjs SOURCE_CHECKOUT');
  const { assets } = JSON.parse(await readFile(fileURLToPath(manifestUrl), 'utf8'));
  const files = Object.fromEntries(assets.map(asset => [asset.id, resolve(args[0], asset.sourcePath)]));
  console.log(JSON.stringify(await verifyNativeSources(files), null, 2));
}
