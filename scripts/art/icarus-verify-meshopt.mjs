// Reproduce the only accessory adaptation used by the native first-playable build.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const [role, source, candidate, decoder, output] = process.argv.slice(2);
if (!['wings', 'bow'].includes(role) || !output || process.argv.length !== 7)
  throw Error('Usage: node scripts/art/icarus-verify-meshopt.mjs wings|bow ORIGINAL_GLB EXPANDED_GLB DECODER_MODULE NEW_RECEIPT');
const manifest = JSON.parse(await readFile(new URL('../../config/icarus-first-playable-sources.json', import.meta.url)));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(source);
const sourceSha256 = digest(original);
if (sourceSha256 !== manifest.assets.find(asset => asset.id === role)?.sha256) throw Error('Unexpected native source');
const directory = await mkdtemp(join(tmpdir(), 'icarus-meshopt-'));
try {
  const expanded = join(directory, 'expanded.glb');
  execFileSync(process.execPath, [fileURLToPath(new URL('./decode_tripo_meshopt.mjs', import.meta.url)),
    resolve(source), expanded, resolve(decoder)]);
  const bytes = await readFile(candidate);
  if (!bytes.equals(await readFile(expanded))) throw Error('Candidate differs from lossless buffer expansion');
  const metadata = data => JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
  const before = metadata(original);
  const after = metadata(bytes);
  for (const key of ['meshes', 'nodes', 'skins', 'scenes', 'accessors', 'materials', 'textures', 'images', 'samplers', 'animations']) {
    if (!isDeepStrictEqual(before[key], after[key])) throw Error('Changed glTF property: ' + key);
  }
  const receipt = { schemaVersion: 1, sourceSha256, outputSha256: digest(bytes), method: 'meshopt-buffer-expansion',
    verified: { topology: true, uvs: true, normals: true, materialAssignments: true, textureContent: true, restPose: true } };
  await writeFile(output, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
} finally {
  await rm(directory, { recursive: true, force: true });
}
