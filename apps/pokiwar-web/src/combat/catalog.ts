import petsFile from '../../../../packages/pokiwar-catalog/data/pets.json'
import cardsFile from '../../../../packages/pokiwar-catalog/data/cards.json'
import skillsFile from '../../../../packages/pokiwar-catalog/data/skills.json'
import loadoutsFile from '../../../../packages/pokiwar-catalog/data/loadouts.json'
import campaignsFile from '../../../../packages/pokiwar-catalog/data/campaigns.json'
import progressionFile from '../../../../packages/pokiwar-catalog/data/progression.json'
import type { IconName } from '../ui/icons'
import type { Element, Gem, Status } from './wire'

export type PetTier = 'basic' | 's' | 'mega'
export type RigArchetype = 'walker' | 'flyer'

export interface CatalogPet {
  id: string
  name: string
  element: Element
  tier: PetTier
  evolution_line: string
  evolves_from: string | null
  rig_archetype: RigArchetype
  native_facing?: 'left' | 'right'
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
  from_tier: PetTier
  to_tier: PetTier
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

export const SECOND_ACTOR_BONUS_MANA = 20
export const SECOND_ACTOR_BONUS_SHIELD = 110
export const SECOND_ACTOR_BONUS_RAGE = 20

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

export const CARD_PRESENTATION: Record<string, { name: string; summary: string; icon: IconName }> = {
  crimson_nova: { name: 'Bộc Phá Nguyên Tố', summary: 'Nổ theo ngọc Hệ & thiêu đốt', icon: 'burn' },
  aegis_ward: { name: 'Thánh Kim Hộ Vực', summary: 'Chém thánh kiếm & giảm 35% sát thương', icon: 'shield' },
  siphon_fang: { name: 'Hấp Tinh Đoạt Nộ', summary: 'Hút Mana và Nộ đối thủ', icon: 'siphon' },
  prism_shift: { name: 'Thâm Uyên Hoán Hải', summary: 'Đổi Khiên thành ngọc Hệ', icon: 'elemental' },
  iron_edge: { name: 'Kim Phong Sắc Kiếm', summary: 'Chém mạnh & tăng 30% công', icon: 'atk_up' },
  venom_bloom: { name: 'Độc Đằng Nở Hoa', summary: 'Nổ theo ngọc Hệ & trúng độc', icon: 'poison' },
  tide_sanctuary: { name: 'Thủy Linh Hộ Giới', summary: 'Khiên & hồi khiên mỗi lượt', icon: 'shield_regen' },
  ember_lance: { name: 'Hỏa Thương Xuyên Giáp', summary: 'Đâm xuyên & thiêu đốt', icon: 'burn' },
  bastion_fortify: { name: 'Thổ Bích Kiên Thành', summary: 'Khiên & tăng 26% thủ', icon: 'def_up' },
  terra_cataclysm: { name: 'Bát Phương Địa Chấn', summary: 'Đánh mạnh & tăng 28% thủ', icon: 'def_up' },
}

function inferCardIcon(effect?: CatalogCardEffect, element?: Element | null): IconName {
  if (effect) {
    switch (effect.type) {
      case 'guard_buff':
        return effect.self_status.kind === 'shield_regen' || effect.self_status.kind === 'def_up'
          ? effect.self_status.kind
          : 'shield'
      case 'resource_drain':
        return 'siphon'
      case 'gem_transform':
        return 'elemental'
      case 'board_surge':
      case 'power_strike':
        if (effect.target_status?.kind === 'burn' || effect.target_status?.kind === 'poison') {
          return effect.target_status.kind
        }
        if ('self_status' in effect && effect.self_status) {
          return effect.self_status.kind
        }
        return effect.type === 'board_surge' ? 'elemental' : 'sword'
    }
  }
  if (element === 'fire') return 'burn'
  if (element === 'earth') return 'def_up'
  if (element === 'water') return 'mana'
  if (element === 'wood') return 'poison'
  if (element === 'metal') return 'sword'
  return 'brand'
}

export function getCardPresentation(
  cardOrId: string | { id: string; name?: string; description?: string; element?: Element | null; effect?: CatalogCardEffect },
): { name: string; summary: string; icon: IconName } {
  const id = typeof cardOrId === 'string' ? cardOrId : cardOrId.id
  const known = CARD_PRESENTATION[id]
  if (known) return known
  const catalogCard = CATALOG_CARDS_BY_ID.get(id)
  const inputObj = typeof cardOrId === 'string' ? undefined : cardOrId
  const name = inputObj?.name ?? catalogCard?.name ?? id
  const summary = inputObj?.description ?? catalogCard?.description ?? ''
  const effect = inputObj?.effect ?? catalogCard?.effect
  const element = inputObj?.element ?? catalogCard?.element ?? null
  return { name, summary, icon: inferCardIcon(effect, element) }
}

export interface EvolutionLineTrio {
  lineId: string
  element: Element
  basic: CatalogPet
  s: CatalogPet
  mega: CatalogPet
}

export function getEvolutionLineTrios(): EvolutionLineTrio[] {
  const grouped = new Map<string, Partial<Record<PetTier, CatalogPet>>>()
  for (const pet of CATALOG_PETS) {
    const entry = grouped.get(pet.evolution_line) ?? {}
    entry[pet.tier] = pet
    grouped.set(pet.evolution_line, entry)
  }
  const trios: EvolutionLineTrio[] = []
  for (const [lineId, entry] of grouped) {
    if (entry.basic && entry.s && entry.mega) {
      trios.push({
        lineId,
        element: entry.basic.element,
        basic: entry.basic,
        s: entry.s,
        mega: entry.mega,
      })
    }
  }
  return trios
}

export function toPetVisualSpec(pet: CatalogPet) {
  return {
    id: pet.id,
    element: pet.element,
    tier: pet.tier,
    rig_archetype: pet.rig_archetype,
    nativeFacing: pet.native_facing,
  }
}

export const CATALOG_PETS = petsFile.pets as readonly CatalogPet[]
export const CATALOG_CARDS = cardsFile.cards as readonly CatalogCard[]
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
  if (loadout.ultimate_card_id === null) return null
  const card = CATALOG_CARDS_BY_ID.get(loadout.ultimate_card_id)
  if (!card) throw new Error(`Thiếu thẻ Ultimate trong catalog: ${loadout.ultimate_card_id}`)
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
    name: card.name,
    cost: card.cost,
    cooldown: card.cooldown,
    ends_turn: card.ends_turn,
    effect: card.effect,
  }
}

const PHASE1_CARDS_FALLBACK = [
  {
    cost: { mana: 30, rage: 20, elemental_charge: 0 },
    cooldown: 2,
    ends_turn: true,
    effect: {
      type: 'crimson_nova',
      base: 90,
      per_elemental: 18,
      burn: { kind: 'burn', magnitude_pm: 30, remaining_turns: 2 },
    },
  },
  {
    cost: { mana: 25, rage: 0, elemental_charge: 0 },
    cooldown: 3,
    ends_turn: false,
    effect: {
      type: 'aegis_ward',
      shield: 120,
      reduction: { kind: 'damage_reduction', magnitude_pm: 400, remaining_turns: 2 },
    },
  },
  {
    cost: { mana: 20, rage: 0, elemental_charge: 0 },
    cooldown: 2,
    ends_turn: false,
    effect: { type: 'siphon_fang', mana_limit: 25, rage_limit: 25, transfer_pm: 500 },
  },
  {
    cost: { mana: 30, rage: 0, elemental_charge: 0 },
    cooldown: 3,
    ends_turn: true,
    effect: { type: 'prism_shift' },
  },
] as const

export function buildCatalogMatchConfig(playerPetId: string, opponentPetId: string): string {
  const player = getPet(playerPetId)
  const opponent = getPet(opponentPetId)
  const playerUltimate = getPetUltimateCard(playerPetId)
  const opponentUltimate = getPetUltimateCard(opponentPetId)
  const playerRage = getPetRageSkill(playerPetId)
  const opponentRage = getPetRageSkill(opponentPetId)
  const playerPassive = getPetPassive(playerPetId)
  const opponentPassive = getPetPassive(opponentPetId)

  return JSON.stringify({
    pets: [toRustPetConfig(player), toRustPetConfig(opponent)],
    cards: PHASE1_CARDS_FALLBACK,
    side_loadouts: null,
    side_ultimate_cards: [
      playerUltimate ? toRustLoadoutCard(playerUltimate) : null,
      opponentUltimate ? toRustLoadoutCard(opponentUltimate) : null,
    ],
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
    second_actor_bonus_mana: SECOND_ACTOR_BONUS_MANA,
    second_actor_bonus_shield: SECOND_ACTOR_BONUS_SHIELD,
    second_actor_bonus_rage: SECOND_ACTOR_BONUS_RAGE,
    max_turns_per_match: 60,
    max_extra_turns_per_turn: 2,
    advantage_mult_pm: 1250,
    neutral_mult_pm: 1000,
    disadvantage_mult_pm: 800,
    def_scale: 10,
    sword_atk_pm: 400,
    shield_per_gem: 18,
    mana_per_gem: 10,
    rage_per_gem: 10,
    elemental_charge_per_gem: 10,
    elemental_atk_pm: 380,
  })
}
