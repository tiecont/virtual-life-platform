import {studio} from '../studio-config'
const {pets_file:petsFile,cards_file:cardsFile,skills_file:skillsFile,loadouts_file:loadoutsFile,campaigns_file:campaignsFile,progression_file:progressionFile}=studio.catalog
import type { IconName } from '../ui/icons'
import type { Element, Gem, Status } from './wire'

export type PetTier = 'basic' | 's' | 'mega'
export type RigArchetype = 'walker' | 'flyer'

export interface CatalogPet {
  id: string
  name: string
  element: Element
  tier: PetTier
  rank: string
  form: number | null
  progression_type: 'evolvable' | 'fixed_legendary'
  studio_key?: string
  evolution_line: string
  evolves_from: string | null
  rig_archetype: RigArchetype
  vfx_profile: string
  max_hp: number
  atk: number
  def: number
  speed: number
  max_shield: number
  max_mana: number
  max_rage: number
  max_elemental_charge: number
}

export interface CatalogStatus {
  kind: Status
  magnitude_pm: number
  remaining_turns: number
}

export type CatalogCardEffect =
  | { type: 'board_surge'; base: number; per_elemental: number; target_status: CatalogStatus | null }
  | { type: 'guard_buff'; shield: number; self_status: CatalogStatus }
  | { type: 'resource_drain'; mana_limit: number; rage_limit: number; transfer_pm: number }
  | { type: 'gem_transform'; from_gem: Gem; to_gem: Gem }
  | { type: 'power_strike'; base: number; self_status: CatalogStatus | null; target_status: CatalogStatus | null }

export interface CatalogCard {
  id: string
  name: string
  element: Element | null
  owner_pet_id: string
  pet_tier: 's' | 'mega'
  description: string
  cost: { mana: number; rage: number; elemental_charge: number }
  cooldown: number
  ends_turn: boolean
  effect: CatalogCardEffect
}

export type CatalogPassiveEffect =
  | { type: 'turn_start_shield'; amount: number }
  | { type: 'turn_start_resource'; mana: number; rage: number; elemental_charge: number }
  | { type: 'elemental_mastery'; bonus_pm: number }
  | { type: 'damage_mitigation'; reduction_pm: number }
  | { type: 'low_hp_fury'; threshold_pm: number; bonus_pm: number }
  | { type: 'on_elemental_hit_status'; status: CatalogStatus }

export interface CatalogPassive {
  id: string
  name: string
  element: Element
  description: string
  effect: CatalogPassiveEffect
}

export interface CatalogRageSkill {
  id: string
  name: string
  element: Element
  description: string
  rage_cost: number
  ends_turn: boolean
  effect: CatalogCardEffect
}

export interface CatalogLoadout {
  pet_id: string
  element: Element
  passive_id: string
  rage_skill_id: string
  ultimate_card_id: string | null
}

export type StageKind = 'pet' | 'boss'

export interface CatalogRegion {
  id: string
  order: number
  name: string
  recommended_tier: PetTier
  description: string
}

export interface CatalogStage {
  id: string
  region_id: string
  order: number
  name: string
  stage_kind: StageKind
  enemy_pet_id: string
  enemy_level: number
  required_wins: number
  unlock_after_stage_id: string | null
  milestone_pet_id: string
  per_win_rewards: {
    beri: number
    exp: number
    element_stones: { element: Element; amount: number }
    spirit_essence: number
    guardian_soul: number
    capture_orbs: { tier1: number; tier2: number; tier3: number }
  }
}

export interface CatalogLevelEntry {
  level: number
  exp_to_next: number
  beri_to_next: number
  hp_bonus_pm: number
  atk_bonus_pm: number
  def_bonus_pm: number
  speed_bonus_pm: number
}

export interface CatalogEvolutionRecipe {
  from_form: number
  to_form: number
  min_pet_level: number
  element_stones: number
  spirit_essence: number
  guardian_soul: number
  pet_shards: number
  beri_cost: number
}

export type OrbRewardKind =
  | 'pet'
  | 'pet_shard'
  | 'element_stone'
  | 'spirit_essence'
  | 'guardian_soul'
  | 'beri'

export interface CatalogOrbDropEntry {
  reward_kind: OrbRewardKind
  pet_tier: PetTier | null
  amount: number
  weight_pm: number
  label: string
}

export interface CatalogOrbConfig {
  tier: 1 | 2 | 3
  id: string
  name: string
  beri_open_cost: number
  drop_table: readonly CatalogOrbDropEntry[]
}

export interface CatalogProgression {
  schema_version: number
  max_level: number
  levels: readonly CatalogLevelEntry[]
  evolutions: readonly CatalogEvolutionRecipe[]
  duplicate_shard_conversion: Record<PetTier, number>
  capture_orbs: readonly CatalogOrbConfig[]
}

const combat = progressionFile.combat
export const SECOND_ACTOR_BONUS_MANA = combat.second_actor_bonus_mana
export const SECOND_ACTOR_BONUS_SHIELD = combat.second_actor_bonus_shield
export const SECOND_ACTOR_BONUS_RAGE = combat.second_actor_bonus_rage

export const ELEMENT_LABELS: Record<Element, string> = {
  metal: 'Kim',
  wood: 'Mộc',
  water: 'Thủy',
  fire: 'Hỏa',
  earth: 'Thổ',
}

export const TIER_LABELS: Record<PetTier, string> = {
  basic: 'Cơ bản',
  s: 'Bậc S',
  mega: 'Mega',
}

export const RIG_LABELS: Record<RigArchetype, string> = {
  walker: 'Đi bộ',
  flyer: 'Bay',
}

export function petLabel(pet: CatalogPet) {
  return pet.form === null ? TIER_LABELS[pet.tier] : pet.rank + ' · Dạng ' + pet.form
}

function presentCard(card: CatalogCard) {
  const e = card.effect
  const status = 'self_status' in e && e.self_status || 'target_status' in e && e.target_status
  const icon: IconName = status ? status.kind : e.type === 'gem_transform' ? 'elemental' : 'siphon'
  const extra = status ? ' ' + (status.magnitude_pm / 10).toLocaleString('vi-VN') + '% × ' + status.remaining_turns : ''
  const summary = e.type === 'guard_buff' && status && status.kind === 'shield_regen'
    ? '+' + e.shield + ' Khiên · Hồi' + extra + (card.ends_turn ? '' : ' · Giữ lượt')
    : e.type === 'board_surge' && status && status.kind === 'poison'
      ? e.base + ' + ' + e.per_elemental + '/ngọc Hệ · Độc' + extra
      : card.description
  return { name: card.name, summary, icon }
}

export const CATALOG_PETS = petsFile.pets as readonly CatalogPet[]
export const CATALOG_CARDS = cardsFile.cards as readonly CatalogCard[]
export const CARD_PRESENTATION: Record<string, ReturnType<typeof presentCard>> =
  Object.fromEntries(CATALOG_CARDS.map(card => [card.id, presentCard(card)]))
export const CATALOG_PASSIVES = skillsFile.passives as readonly CatalogPassive[]
export const CATALOG_RAGE_SKILLS = skillsFile.rage_skills as readonly CatalogRageSkill[]
export const CATALOG_LOADOUTS = loadoutsFile.loadouts as readonly CatalogLoadout[]
export const CATALOG_REGIONS = campaignsFile.regions as readonly CatalogRegion[]
export const CATALOG_STAGES = campaignsFile.stages as readonly CatalogStage[]
export const CATALOG_PROGRESSION = progressionFile as unknown as CatalogProgression
export const CATALOG_BUNDLE_JSON = JSON.stringify({
  pets_file: petsFile,
  cards_file: cardsFile,
  skills_file: skillsFile,
  loadouts_file: loadoutsFile,
  campaigns_file: campaignsFile,
  progression_file: progressionFile,
})

export const CATALOG_PETS_BY_ID = new Map(CATALOG_PETS.map((pet) => [pet.id, pet]))
export const CATALOG_CARDS_BY_ID = new Map(CATALOG_CARDS.map((card) => [card.id, card]))
export const CATALOG_PASSIVES_BY_ID = new Map(CATALOG_PASSIVES.map((passive) => [passive.id, passive]))
export const CATALOG_RAGE_SKILLS_BY_ID = new Map(CATALOG_RAGE_SKILLS.map((skill) => [skill.id, skill]))
export const CATALOG_LOADOUTS_BY_PET_ID = new Map(
  CATALOG_LOADOUTS.map((loadout) => [loadout.pet_id, loadout]),
)
export const CATALOG_REGIONS_BY_ID = new Map(CATALOG_REGIONS.map((region) => [region.id, region]))
export const CATALOG_STAGES_BY_ID = new Map(CATALOG_STAGES.map((stage) => [stage.id, stage]))

export function getPet(id: string): CatalogPet {
  const pet = CATALOG_PETS_BY_ID.get(id)
  if (!pet) throw new Error(`Không tìm thấy Pet trong catalog: ${id}`)
  return pet
}

export function getRegion(id: string): CatalogRegion {
  const region = CATALOG_REGIONS_BY_ID.get(id)
  if (!region) throw new Error(`Không tìm thấy khu vực trong catalog: ${id}`)
  return region
}

export function getStage(id: string): CatalogStage {
  const stage = CATALOG_STAGES_BY_ID.get(id)
  if (!stage) throw new Error(`Không tìm thấy ải trong catalog: ${id}`)
  return stage
}

export function getStagesForRegion(regionId: string): CatalogStage[] {
  return CATALOG_STAGES.filter((stage) => stage.region_id === regionId).sort((a, b) => a.order - b.order)
}

export function getPetLoadout(petId: string): CatalogLoadout {
  const loadout = CATALOG_LOADOUTS_BY_PET_ID.get(petId)
  if (!loadout) throw new Error(`Thiếu loadout cho Pet: ${petId}`)
  return loadout
}

export function getPetPassive(petId: string): CatalogPassive {
  const loadout = getPetLoadout(petId)
  const passive = CATALOG_PASSIVES_BY_ID.get(loadout.passive_id)
  if (!passive) throw new Error(`Thiếu kỹ năng bị động: ${loadout.passive_id}`)
  return passive
}

export function getPetRageSkill(petId: string): CatalogRageSkill {
  const loadout = getPetLoadout(petId)
  const skill = CATALOG_RAGE_SKILLS_BY_ID.get(loadout.rage_skill_id)
  if (!skill) throw new Error(`Thiếu kỹ năng Nộ: ${loadout.rage_skill_id}`)
  return skill
}

export function getPetUltimateCard(petId: string): CatalogCard | null {
  const loadout = getPetLoadout(petId)
  const pet = getPet(petId)
  if (pet.progression_type === 'evolvable' && loadout.ultimate_card_id === null) return null
  if (!loadout.ultimate_card_id || pet.progression_type !== 'fixed_legendary') throw Error('Sai bậc tuyệt kỹ ' + petId)
  const card = CATALOG_CARDS_BY_ID.get(loadout.ultimate_card_id)
  if (!card) throw new Error(`Thiếu thẻ Ultimate trong catalog: ${loadout.ultimate_card_id}`)
  if (card.owner_pet_id !== petId || card.pet_tier !== pet.tier || card.element !== pet.element)
    throw Error('Tuyệt kỹ không thuộc Pet ' + petId)
  return card
}

export function getLoadoutCards(pet: CatalogPet): CatalogCard[] {
  const ultimate = getPetUltimateCard(pet.id)
  return ultimate ? [ultimate] : []
}

function toRustPetConfig(pet: CatalogPet) {
  return {
    id: pet.id,
    name: pet.name,
    element: pet.element,
    max_hp: pet.max_hp,
    atk: pet.atk,
    def: pet.def,
    speed: pet.speed,
    max_shield: pet.max_shield,
    max_mana: pet.max_mana,
    max_rage: pet.max_rage,
    max_elemental_charge: pet.max_elemental_charge,
  }
}

function toRustLoadoutCard(card: CatalogCard) {
  return {
    id: card.id,
    owner_pet_id: card.owner_pet_id,
    name: card.name,
    cost: card.cost,
    cooldown: card.cooldown,
    ends_turn: card.ends_turn,
    effect: card.effect,
  }
}

export function buildCatalogMatchConfig(
  playerPetId: string, opponentPetId: string, draft?: typeof studio.catalog,
): string {
  function row(id: string, source?: typeof studio.catalog) {
    if (!source) return {
      pet: getPet(id), ultimate: getPetUltimateCard(id), rage: getPetRageSkill(id), passive: getPetPassive(id),
    }
    const pet = source.pets_file.pets.find(p => p.id === id)
    const loadout = source.loadouts_file.loadouts.find(l => l.pet_id === id)
    const passive = source.skills_file.passives.find(p => p.id === loadout?.passive_id)
    const rage = source.skills_file.rage_skills.find(p => p.id === loadout?.rage_skill_id)
    const ultimate = source.cards_file.cards.find(c => c.id === loadout?.ultimate_card_id && c.owner_pet_id === id)
    if (!pet || !loadout || !passive || !rage || (loadout.ultimate_card_id && !ultimate))
      throw Error('Thiếu cấu hình Pet ' + id)
    if ((pet.progression_type === 'fixed_legendary') !== Boolean(ultimate) ||
        (ultimate && (ultimate.pet_tier !== pet.tier || ultimate.element !== pet.element)))
      throw Error('Tuyệt kỹ không thuộc Pet ' + id)
    return { pet, ultimate, rage, passive }
  }
  const { pet: player, ultimate: playerUltimate, rage: playerRage, passive: playerPassive } = row(playerPetId, draft)
  // A mirror rehearsal must not apply the edited stats or shared skills to the reference actor.
  const { pet: opponent, ultimate: opponentUltimate, rage: opponentRage, passive: opponentPassive } =
    row(opponentPetId, draft ? studio.catalog : undefined)
  const rules = draft ? draft.progression_file.combat : combat
  if (!rules) throw Error('Thiếu luật chiến đấu')
  return JSON.stringify({
    pets: [toRustPetConfig(player), toRustPetConfig(opponent)],
    ...rules,
    side_loadouts: null,
    side_ultimate_cards: [
      playerUltimate ? toRustLoadoutCard(playerUltimate) : null,
      opponentUltimate ? toRustLoadoutCard(opponentUltimate) : null,
    ],
    auto_rage: true,
    side_rage_skills: [
      {
        id: playerRage.id,
        name: playerRage.name,
        description: playerRage.description,
        rage_cost: playerRage.rage_cost,
        ends_turn: playerRage.ends_turn,
        effect: playerRage.effect,
      },
      {
        id: opponentRage.id,
        name: opponentRage.name,
        description: opponentRage.description,
        rage_cost: opponentRage.rage_cost,
        ends_turn: opponentRage.ends_turn,
        effect: opponentRage.effect,
      },
    ],
    side_passives: [
      {
        id: playerPassive.id,
        name: playerPassive.name,
        description: playerPassive.description,
        effect: playerPassive.effect,
      },
      {
        id: opponentPassive.id,
        name: opponentPassive.name,
        description: opponentPassive.description,
        effect: opponentPassive.effect,
      },
    ],
    first_actor_override: null,
  })
}
