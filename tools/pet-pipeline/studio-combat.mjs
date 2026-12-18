import { isDeepStrictEqual } from 'node:util'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isSPlusRank, validatePetBlueprintV33 } from '../../packages/asset-manifest-core/dist/index.js'

// The Studio draft owns the card. A loadout must explicitly reserve that card
// for its owner before the local compiler can change combat data.
export function compileUltimate(draft, pet, existing) {
  const check = validatePetBlueprintV33(draft)
  if (!check.valid) throw Error(check.errors.join('; '))
  const p = draft.pet
  const isV34 = draft.schema_version === '3.4.0'
  const rank = isV34 ? p.rank : p.tier
  const form = isV34 ? p.form : null
  const validEvolution = isV34
    ? (form === 3 ? p.evolution === null : Boolean(p.evolution && typeof p.evolution === 'object'))
    : p.evolution === null
  const validProgression = isV34
    ? p.progression_type === 'evolvable'
    : p.progression_type === 'fixed_legendary'

  if (!pet?.studio_key || p.id !== pet.id || p.studio_key !== pet.studio_key ||
      rank !== pet.rank || !isSPlusRank(String(rank)) ||
      (isV34 && form !== pet.form) ||
      p.name !== pet.name || p.element !== pet.element ||
      p.rig_archetype !== pet.rig_archetype || !validProgression ||
      p.progression_type !== pet.progression_type || !validEvolution ||
      p.base_stats.hp !== pet.max_hp || p.base_stats.atk !== pet.atk || p.base_stats.def !== pet.def ||
      draft.choreography.motion_rig !== p.design_axes?.motion_rig)
    throw Error(p.id + ': Studio identity, rank or stats disagree with combat')
  if (draft.skill_cards.length !== 1) throw Error(p.id + ': expected exactly one exclusive Ultimate')
  const {type, rarity, execution_sequence, ...card} = draft.skill_cards[0]
  if (type !== 'ultimate') throw Error(p.id + ': expected exactly one exclusive Ultimate')
  if (rarity !== rank || card.id !== existing?.id || card.owner_pet_id !== p.id ||
      card.pet_rank !== pet.rank || card.pet_form !== pet.form ||
      card.element !== pet.element || !card.description?.trim() ||
      !isDeepStrictEqual(execution_sequence, [{step:1,action:'PLAY_CARD_CUTIN'}]))
    throw Error(p.id + ': invalid Ultimate binding or extra action')
  return card
}

export async function studioCombat(root, key, draft, sync = false) {
  if (draft.pet.id !== key) throw Error('Intake key and pet.id differ')
  const data = resolve(root, 'packages/pokiwar-catalog/data')
  const pets = await readFile(resolve(data,'pets.json'),'utf8').catch(e => {
    if (e.code !== 'ENOENT') throw e
  })
  const pet = pets && JSON.parse(pets).pets.find(p => p.id === key)
  if (!pet?.studio_key && !draft.pet.studio_key && !sync && !draft.skill_cards.some(c=>c.type === 'ultimate')) return {}
  const {loadCatalogBundle, validateCatalog} = await import('../../packages/pokiwar-catalog/dist/index.js')
  const file = resolve(data,'cards.json')
  const initial = await readFile(file,'utf8')
  const bundle = await loadCatalogBundle(data)
  const rows = bundle.cardsFile.cards
  const index = rows.findIndex(c => c.owner_pet_id === key)
  const ultimate = compileUltimate(draft, pet, rows[index])
  const changed = !isDeepStrictEqual(rows[index], ultimate)
  if (changed && !sync) throw Error(key + ': run studio-combat.mjs --sync KEY before building')
  rows[index] = ultimate
  const validation = validateCatalog(bundle)
  if (!validation.valid) throw Error(validation.errors.join('; '))
  if (changed) {
    if (initial !== await readFile(file,'utf8')) throw Error('Concurrent catalog edit')
    const tmp = file + '.' + process.pid + '.tmp'
    await writeFile(tmp, JSON.stringify(bundle.cardsFile,null,2)+'\n', {flag:'wx'})
    await rename(tmp,file)
  }
  return {studio_key:pet.studio_key,ultimate}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode,key] = process.argv.slice(2)
  if (!['--check','--sync'].includes(mode) || !key || !/^[a-z0-9_-]+$/.test(key))
    throw Error('Usage: studio-combat.mjs --check|--sync KEY')
  const draft = JSON.parse(await readFile(resolve('assets/intake/pet',key,'blueprint.json'),'utf8'))
  const {ultimate} = await studioCombat(process.cwd(),key,draft,mode === '--sync')
  if (!ultimate) throw Error('No registered Studio Ultimate')
  console.log(key, ultimate.id, ultimate.name, ultimate.description)
}
