import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import crystal from '../../tools/asset-pipeline/board-crystal.json' with { type: 'json' }
import petsFile from '../../packages/pokiwar-catalog/data/pets.json' with { type: 'json' }

// Local visual bindings only. Keep the immutable combat configuration and save IDs.
const families = {
  hac_viem_line: { runtime: 'fire_hac_viem_dao', concept: '0484' },
  thach_long_line: { runtime: 'earth_thach_long', concept: '0368' },
  ferro_line: { runtime: 'metal_aetherblade' },
  sylva_line: { concept: '1954', facing: 'right', hashes: [
    '6bbe5b76a71af66acceaf04d5b9ab8372b8ebb3058daca5f02b650161e19bbab',
    '041ded622be414915db35d453ed64e2e7ec8e7bdc72fc958cbf6eb96df10708b',
    '7c3db2479484408a50fb306eecea5c3d6e8a1ff052d9e8d4b6a82237b0636f6c',
  ] },
  tide_line: { concept: '2979', facing: 'left', hashes: [
    'cd25f9c341754d6e40963afe0967ecac975d9a9f3a4770e44d03678ef60c0d78',
    'b1718651d58680889677cfa6219f8bdc07f7f1f7d5b0ac13f478ac02044ac2c8',
    '5a01514e5a83d6abd0cb153ccae3005d8e2a107125a558f3983e1118295b53e8',
  ] },
} as const

type Decision = { key: string; status: string; sha256: string }
type Source = { key: string; sha256: string }
const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')

// The local edit is a separate, all-or-nothing set. Never replace the
// approved atlas or expose the provider masters via the asset middleware.
export async function localBoardIcons(root: string, images: Map<string, Buffer>) {
  const dir = path.join(root, 'artifacts/pokiwar-production/board', crystal.id, 'icons')
  const names = ['sword', 'shield', 'mana', 'rage', 'elemental'] as const
  const files = await Promise.all(names.map(async name => {
    const file = `${name}.png` as const
    const bytes = await readFile(path.join(dir, file)).catch(error => {
      if (error.code !== 'ENOENT') throw error
      return null
    })
    if (bytes && digest(bytes) !== crystal.outputHashes[file]) throw Error('Invalid board icon ' + name)
    return { name, bytes, url: '/__pokiwar_assets/board/' + crystal.id + '/' + file }
  }))
  if (files.every(f => !f.bytes)) return undefined
  const missing = files.filter(f => !f.bytes).map(f => f.name)
  if (missing.length) throw Error('Incomplete board icons: ' + missing.join(', '))
  for (const { url, bytes } of files) images.set(url, bytes!)
  return Object.fromEntries(files.map(({ name, url }) => [name, url]))
}

export async function localArt(root: string) {
  const approved = new Map<string, string>()
  const images = new Map<string, Buffer>()
  // The two approved R04 masters are already packed in this read-only atlas.
  const atlasPath = 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/FunctionalTiles/FunctionalGems.png'
  const atlas = await readFile(path.join(root, atlasPath)).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  const boardUrl = '/__pokiwar_assets/approved/r04.png'
  if (atlas && digest(atlas) === '679fb26a1d43bcabe7071324aa83c43b8101d864c0de6e90e3f29bfe5dfaa162') images.set(boardUrl, atlas)
  const aliases = new Map<string, string>()
  const sprites: Record<string, { spriteUrl: string; facing: string; atlasMotion?: unknown; atlasHash?: string }> = {}
  const library = path.join(root, 'artifacts/pokiwar-production/library')
  for (const batch of ['lo-02', 'lo-03']) {
    const dir = path.join(library, batch, 'flow')
    try {
      const { decisions }: { decisions: Decision[] } = JSON.parse(await readFile(path.join(dir, 'approved.json'), 'utf8'))
      const records: Source[] = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'))
      for (const { key, sha256, status } of decisions) {
        if (status === 'approved' && records.some(r => r.key === key && r.sha256 === sha256)) {
          approved.set(batch + '/' + key, sha256)
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  for (const pet of petsFile.pets) {
    const family = families[pet.evolution_line as keyof typeof families]
    const form = pet.tier === 'basic' && pet.progression_type === 'evolvable' ? pet.form : null
    if (!family || !form) continue
    try {
      if ('runtime' in family) {
        const key = family.runtime + '_0' + form
        const base = path.join(root, 'assets/runtime/pet', key)
        const qa = JSON.parse(await readFile(path.join(base, 'qa_report.json'), 'utf8'))
        const meta = await readFile(path.join(base, 'runtime_meta.json'))
        const data = JSON.parse(meta.toString())
        if (qa.validated !== true || !(qa.sim_matches >= 20) || qa.sim_crashes !== 0) continue
        if (digest(JSON.stringify(data)) !== qa.metadata_sha256) continue
        if (data.tier !== 'common_' + form || data.progression_type !== pet.progression_type) continue
        if (data.pet_id !== key || data.element !== pet.element || data.battle_entry !== 'simultaneous_idle') continue
        if ('concept' in family) {
          const blueprint = JSON.parse(await readFile(path.join(root, 'assets/intake/pet', key, 'blueprint.json'), 'utf8'))
          const hash = approved.get('lo-03/' + family.concept + '-D' + form)
          if (!hash || hash !== blueprint.rendering.concept_source.sha256) continue
        }
        aliases.set(key, pet.id)
      } else {
        const key = family.concept + '-D' + form
        if (!approved.has('lo-02/' + key)) continue
        const bytes = await readFile(path.join(library, 'lo-02/flow/layers', key + '.png'))
        if (digest(bytes) !== family.hashes[form - 1]) continue
        const spriteUrl = '/__pokiwar_assets/approved/' + key + '.png'
        images.set(spriteUrl, bytes)
        const atlasHash = digest(bytes)
        // Only an approved, byte-identical source can acquire a local motion sidecar.
        const motion = await readFile(path.join(library, '..', 'motion', atlasHash + '.json')).catch(error => {
          if (error.code !== 'ENOENT') throw error
        })
        if (motion && motion.length > 4 * 1024 * 1024) throw Error('Motion exceeds 4 MiB')
        sprites[pet.id] = { spriteUrl, facing: family.facing, atlasHash,
          atlasMotion: motion ? JSON.parse(motion.toString()) : undefined }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return { images, aliases, sprites, boardIcons: await localBoardIcons(root, images), boardUrl: images.has(boardUrl) ? boardUrl : undefined }
}

// Private audition only. The source records and clips stay outside the build.
export async function duelReviewMedia(root: string) {
  const files = new Map<string, Buffer>()
  const read = async (file: string, digest: string) => {
    const bytes = await readFile(path.join(root, 'artifacts/asset-factory', file))
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Invalid review source ' + file)
    return bytes
  }
  const prefix = '/__pokiwar_assets/audition/'
  const arena = prefix + 'dawn.png'
  files.set(arena, await read('07_MAPS/map-dawn-prism-sanctum-battle/r01-original.png',
    '6b348b69c5377ec1b0c1f8b0cd7733549c953a460e026532153b122e7eb55a02'))
  files.set(prefix + 'theme.mp3', await read('11_MUSIC/music-title/r01-original.mp3',
    '7d82e7d182b65dcac73b28d2c078053c86f75601fbe76997d6906d8a1868bd2e'))
  const segments = JSON.parse((await read('12_SFX/saber-stormdiadem/r01/segments.json',
    '0664e26566667ba13e46a5c48a13fd6bf8c13794dd4b65658c65243bdc200815')).toString())
  for (const name of ['normal', 'invisible-air', 'counter', 'excalibur']) {
    const { file, sha256, sourceFile, sourceSha256 } = segments[name]
    await read(sourceFile, sourceSha256)
    files.set(prefix + name + '.wav', await read(file, sha256))
  }
  return { files, arena, urls: {
    music: prefix + 'theme.mp3', attack_normal: prefix + 'normal.wav',
    card: prefix + 'invisible-air.wav', hit: prefix + 'counter.wav', hit_fire: prefix + 'excalibur.wav',
  } }
}
