// Local draft only. Reuse the exact Pet Studio intake, validation and cache keys.
import { readFile, rename, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createPetLayerRig } from '../../../packages/pet-layer-rig/src/schema'
import path from 'node:path'
import { readCachedPetRig, stagePetRig } from '../../../apps/admin-web/server/pet-rig-intake'

async function bind(key: string, file: string) {
  if (!key || !/^[a-z0-9_-]+$/.test(key) || !file) throw Error('Usage: bind.ts PET_KEY PERFORMANCE.json')
  const root = process.cwd()
  const blueprint = path.join(root, 'assets/intake/pet', key, 'blueprint.json')
  const source = await readFile(blueprint, 'utf8')
  const draft = JSON.parse(source)
  const refs = draft.rendering.layer_rig
  async function atlasBundle() {
    if (!process.argv.includes('--atlas') || draft.pet.id !== key ||
        !['walker','flyer'].includes(draft.pet.rig_archetype)) throw Error('Missing layer rig or explicit atlas binding')
    const bytes = await readFile(path.join(root, '.asset-cache/intake/pet', key, 'core_body_raw.png'))
    if (createHash('sha256').update(bytes).digest('hex') !== draft.rendering.core_body_source.sha256)
      throw Error('Atlas does not match intake')
    const rig = createPetLayerRig(draft.pet.rig_archetype)
    rig.layers = rig.layers.filter(l => l.role === 'head' || l.role === 'body')
    const png = 'data:image/png;base64,' + bytes.toString('base64')
    return { rig, parts: { body: png, head: png } }
  }
  const bundle = refs ? await readCachedPetRig(root, key, refs) : await atlasBundle()
  const raw = await readFile(file)
  if (raw.length > 4 * 1024 * 1024) throw Error('Motion exceeds 4 MiB')
  bundle.rig.performance = JSON.parse(raw.toString())
  const next = await stagePetRig(root, key, bundle, draft.pet.design_axes?.silhouette_anchor === 'winged_majesty')
  const check = await readCachedPetRig(root, key, next)
  if (!check.rig.performance) throw Error('Missing motion after cache read')
  if (await readFile(blueprint, 'utf8') !== source) throw Error('Draft changed. Reload the intake first.')
  const output = !refs ? JSON.stringify({ ...draft, rendering: { ...draft.rendering, layer_rig: next } }, null, 2) + '\n' : source.replace(refs.config.r2_key, next.config.r2_key)
    .replace('"' + refs.config.sha256 + '"', '"' + next.config.sha256 + '"')
  if (JSON.stringify(JSON.parse(output).rendering.layer_rig.config) !== JSON.stringify(next.config))
    throw Error('Cannot bind the motion without changing another field')
  if (source !== output) {
    const tmp = blueprint + '.' + process.pid + '.tmp'
    await writeFile(tmp, output, {flag:'wx'})
    await rename(tmp, blueprint)
  }
  console.log(key, 'local config', refs?.config.sha256, '->', next.config.sha256)
}
bind(process.argv[2],process.argv[3]).catch(error => { console.error(error); process.exitCode = 1 })
