import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { createPetLayerRig, type RigDraftBundle } from '@aetheria/pet-layer-rig';
import { readCachedPetRig, stagePetRig } from './pet-rig-intake';

const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(scratch.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function png(size: number) {
  function chunk(type: string, payload: Buffer) {
    const data = Buffer.concat([Buffer.from(type), payload]);
    const out = Buffer.alloc(data.length + 8);
    out.writeUInt32BE(payload.length, 0);
    data.copy(out, 4);
    let crc = 0xffffffff;
    for (const value of data) {
      crc ^= value;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, data.length + 4);
    return out;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const scanlines = Buffer.alloc(size * (1 + size * 4));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dataUri = (size: number) => 'data:image/png;base64,' + png(size).toString('base64');
function bundle(): RigDraftBundle {
  const preset = createPetLayerRig('walker');
  return {
    rig: { ...preset, width: 16, height: 16, layers: preset.layers.filter(({ role }) => role === 'head' || role === 'body') },
    parts: { body: dataUri(16), head: dataUri(16) },
  };
}

describe('local rig intake', () => {
  it('checks every part before staging and round trips hashed intake references', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'pet-rig-intake-'));
    scratch.push(root);
    const uploaded: string[] = [];
    const upload = async (key: string) => { uploaded.push(key); };
    const draft = bundle();
    await expect(stagePetRig(root, 'pyreclaw', { ...draft, parts: { body: dataUri(16), head: dataUri(32) } }, false, upload))
      .rejects.toThrow('lớp head');
    expect(uploaded).toEqual([]);

    const refs = await stagePetRig(root, 'pyreclaw', draft, false, upload);
    expect(uploaded).toEqual([refs.parts.body?.r2_key, refs.parts.head?.r2_key, refs.config.r2_key]);
    expect(await readCachedPetRig(root, 'pyreclaw', refs)).toEqual(draft);
    expect(refs.config.r2_key).toMatch(/^intake\/pet\/pyreclaw\/rig\/[a-f0-9]{64}\/pet-rig\.json$/);
    await expect(readCachedPetRig(root, 'another_pet', refs)).rejects.toThrow('không hợp lệ');
    await writeFile(path.join(root, '.asset-cache', refs.config.r2_key), '{}');
    await expect(readCachedPetRig(root, 'pyreclaw', refs)).rejects.toThrow('SHA-256');
  });

  it('copies registered layers to runtime and includes them in publish dry-run', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'pet-rig-publish-'));
    scratch.push(root);
    const key = 'pyreclaw';
    const draft = bundle();
    const refs = await stagePetRig(root, key, draft, false);
    const dir = path.join(root, 'assets', 'intake', 'pet', key);
    await mkdir(dir, { recursive: true });
    await mkdir(path.join(root, 'assets', 'style-guide', 'registries'), { recursive: true });
    await writeFile(path.join(root, 'assets', 'style-guide', 'registries', 'capabilities.json'), JSON.stringify({
      motion_presets: ['grounded_agile'], motion_rigs: ['grounded_agile'], board_ops: ['CONVERT_GEMS'],
    }));
    await writeFile(path.join(dir, 'blueprint.json'), JSON.stringify({
      schema_version: '3.2.0',
      pet: { id: key, name: 'Hỏa Sư', element: 'fire', tier: 'common_1', progression_type: 'evolvable', evolution: null,
        base_stats: { hp: 100, atk: 10, def: 10 } },
      rendering: { layer_rig: refs },
      choreography: { battle_entry: 'simultaneous_idle', motion_preset: 'grounded_agile' },
      audio: { fallback_element: 'fire', fallback_material: 'organic' },
      skill_cards: [{ id: 'slash', execution_sequence: [{ action: 'BOARD_MUTATE', operation: 'CONVERT_GEMS' }] }],
    }));
    const script = [
      "import { buildPetLocal } from './tools/pet-pipeline/build-pet.mjs';",
      "import { publishBundle } from './tools/asset-pipeline/publish-bundle.mjs';",
      'const [rootDir, petKey] = process.argv.slice(1);',
      'await buildPetLocal({ rootDir, petKey, skipSync: true, allowMissingRaw: true, runSim: async () => {}, log: () => {} });',
      "const { manifest } = await publishBundle({ rootDir, assetType: 'pet', assetKey: petKey, dryRun: true });",
      "console.log(JSON.stringify(manifest.files.map(({ path }) => path)));",
    ].join('\n');
    const files = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script, root, key], { encoding: 'utf8' }));
    expect(files).toEqual(expect.arrayContaining(['pet-rig.json', 'parts/body.png', 'parts/head.png']));
    const runtime = path.join(root, 'assets', 'runtime', 'pet', key);
    expect(JSON.parse(await readFile(path.join(runtime, 'pet-rig.json'), 'utf8'))).toEqual(draft.rig);
    expect(await readFile(path.join(runtime, 'parts', 'head.png'))).toEqual(png(16));
  });
});
