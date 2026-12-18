import {
  RANK_VISUAL_TIERS,
  normalizePetRank,
  type RankVisualTierSpec,
} from '@aetheria/asset-manifest-core'
import {
  ATMOSPHERE_ALLOWANCES,
  PET_FORMS,
  PET_RANKS,
  RANK_PROFILES,
  S_PLUS_RANKS,
  SUB_S_RANKS,
  getRankIndex,
  isPetForm,
  isPetRank,
  isSPlusRank,
  isSubSRank,
  type AtmosphereAllowance,
  type PetForm,
  type PetRank,
  type RankProfile,
  type SPlusPetRank,
  type SubSPetRank,
} from '../../../../packages/pokiwar-catalog/src/types'
import {studio} from '../studio-config'
const {pets_file:petsFile,cards_file:cardsFile,skills_file:skillsFile,loadouts_file:loadoutsFile,campaigns_file:campaignsFile,progression_file:progressionFile}=studio.catalog
import type { IconName } from '../ui/icons'
import type { Element, Gem, Status } from './wire'

export {
  ATMOSPHERE_ALLOWANCES,
  PET_FORMS,
  PET_RANKS,
  RANK_PROFILES,
  RANK_VISUAL_TIERS,
  S_PLUS_RANKS,
  SUB_S_RANKS,
  getRankIndex,
  isPetForm,
  isPetRank,
  isSPlusRank,
  isSubSRank,
  normalizePetRank,
  type AtmosphereAllowance,
  type PetForm,
  type PetRank,
  type RankProfile,
  type RankVisualTierSpec,
  type SPlusPetRank,
  type SubSPetRank,
}
export type RigArchetype = 'walker' | 'flyer'
export type CombatRole =
  | 'vanguard'
  | 'striker'
  | 'assassin'
  | 'arcanist'
  | 'controller'
  | 'warden'
  | 'vampiric'
  | 'juggernaut'

export type BoardPatternShape =
  | 'row_sweep'
  | 'col_pierce'
  | 'cross_plus'
  | 'x_slash'
  | 'slash_main'
  | 'slash_anti'
  | 'diamond_burst'
  | 'square_crater'
  | 'hollow_ring'
  | 'v_chevron'
  | 'caret_fang'
  | 'corner_sigils'
  | 'border_vortex'
  | 'checker_web'
  | 'spiral_coil'
  | 'meteor_rain'
  | 'starburst8'
  | 'gem_hunt'

export type BoardPatternAnchor =
  | 'center'
  | 'richest_gem'
  | 'richest_attack'
  | 'top_sky'
  | 'bottom_earth'
  | 'caster_flank'
  | 'enemy_flank'

export type BoardPatternMode =
  | 'devour'
  | 'devour_focus'
  | 'transmute'
  | 'devour_and_seed'
  | 'siphon_devour'

export interface BoardImpact {
  shape: BoardPatternShape
  anchor: BoardPatternAnchor
  mode: BoardPatternMode
  focus_gem: Gem
  radius: number
  count: number
  bonus_per_gem: number
}

export interface CatalogPet {
  id: string
  name: string
  element: Element
  rank: PetRank
  form: PetForm
  progression_type: 'evolvable'
  studio_key?: string
  evolution_line: string
  evolves_from: string | null
  rig_archetype: RigArchetype
  native_facing?: 'left' | 'right'
  vfx_profile: string
  combat_role?: CombatRole
  max_hp: number
  atk: number
  def: number
  speed: number
  max_shield: number
  max_mana: number
  max_rage: number
  max_elemental_charge: number
  normal_atk_pm?: number
  elemental_atk_pm?: number
  skill_power_pm?: number
  def_efficiency_pm?: number
  armor_pierce_pm?: number
  crit_rate_pm?: number
  crit_dmg_pm?: number
  crit_resist_pm?: number
  lifesteal_pm?: number
  heal_shield_pm?: number
  thorns_pm?: number
  mana_efficiency_pm?: number
  rage_efficiency_pm?: number
  board_yield_pm?: number
  no_heal?: boolean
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

export type UltimateRule =
  | { kind: 'auto_pattern' }
  | { kind: 'auto_gem_hunt' }
  | { kind: 'select_row' }
  | { kind: 'select_col' }
  | { kind: 'select_zone' }
  | {
      kind: 'inner_qi_stance'
      favored_gem: Gem
      alt_gem: Gem
      stacks_needed: number
      atk_per_gem_pm: number
      charge_boost_pm: number
      finisher_atk_pm: number
      finisher_pierce_pm: number
      finisher_status?: CatalogStatus | null
      duration_turns: number
    }
  | {
      kind: 'runic_gem_bounty'
      favored_gem: Gem
      alt_gem: Gem
      stacks_needed: number
      atk_per_gem_pm: number
      shield_per_gem: number
      follow_up_atk_pm: number
      finisher_atk_pm: number
      duration_turns: number
    }
  | {
      kind: 'astral_seal'
      favored_gem: Gem
      stacks_needed: number
      amplify_per_gem_pm: number
      base_finisher_atk_pm: number
      finisher_pierce_pm: number
      finisher_status?: CatalogStatus | null
      countdown_turns: number
    }

export type UltimateCinemaStyle =
  | 'apocalypse_meteor_rain'
  | 'megiddo_water_lasers'
  | 'crescendo_multi_laser'
  | 'gate_of_blades'
  | 'dimensional_judgment_cut'
  | 'nine_heavens_thunder_cage'
  | 'abyssal_leviathan_maelstrom'
  | 'worldtree_thorn_supernova'
  | 'eclipse_singularity'
  | 'tectonic_cataclysm_spires'
  | 'phantom_clone_blitz'
  | 'seraphim_prism_pillar'

export interface CatalogCard {
  id: string
  name: string
  element: Element | null
  owner_pet_id: string
  pet_rank: SPlusPetRank
  pet_form: PetForm
  description: string
  cost: { mana: number; rage: number; elemental_charge: number }
  cooldown: number
  ends_turn: boolean
  effect: CatalogCardEffect
  board_impact?: BoardImpact | null
  ultimate_rule?: UltimateRule | null
  cinema_style?: UltimateCinemaStyle | null
  atk_scale_pm?: number
  armor_pierce_pm?: number
  heal_max_hp_pm?: number
  bypass_shield?: boolean
}

export type CatalogPassiveEffect =
  | { type: 'turn_start_shield'; amount: number }
  | { type: 'turn_start_resource'; mana: number; rage: number; elemental_charge: number }
  | { type: 'elemental_mastery'; bonus_pm: number }
  | { type: 'damage_mitigation'; reduction_pm: number }
  | { type: 'low_hp_fury'; threshold_pm: number; bonus_pm: number }
  | { type: 'on_elemental_hit_status'; status: CatalogStatus }
  | { type: 'crit_precision'; crit_rate_pm: number; crit_dmg_pm: number }
  | { type: 'lifesteal_aura'; lifesteal_pm: number; turn_heal_pm: number }
  | { type: 'thorns_carapace'; thorns_pm: number; turn_shield: number }
  | { type: 'board_alchemy'; yield_pm: number; turn_mana: number; turn_rage: number }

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
  board_impact?: BoardImpact | null
  atk_scale_pm?: number
  armor_pierce_pm?: number
  heal_max_hp_pm?: number
  bypass_shield?: boolean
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
  recommended_rank: PetRank
  recommended_form: PetForm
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
  from_form: 1 | 2
  to_form: 2 | 3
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
  pet_rank: PetRank | null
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
  rank_evolution_cost_pm: Record<PetRank, number>
  duplicate_shard_conversion: Record<PetRank, number>
  capture_orbs: readonly CatalogOrbConfig[]
}

const combat = (progressionFile as { combat?: { second_actor_bonus_mana: number; second_actor_bonus_shield: number; second_actor_bonus_rage: number } }).combat
export const SECOND_ACTOR_BONUS_MANA = combat?.second_actor_bonus_mana ?? 20
export const SECOND_ACTOR_BONUS_SHIELD = combat?.second_actor_bonus_shield ?? 110
export const SECOND_ACTOR_BONUS_RAGE = combat?.second_actor_bonus_rage ?? 20

export const ELEMENT_LABELS: Record<Element, string> = {
  metal: 'Kim',
  wood: 'Mộc',
  water: 'Thủy',
  fire: 'Hỏa',
  earth: 'Thổ',
}

export const RANK_LABELS: Record<PetRank, string> = Object.fromEntries(
  PET_RANKS.map((rank) => [rank, RANK_PROFILES[rank].shortLabel]),
) as Record<PetRank, string>

export const RANK_FULL_LABELS: Record<PetRank, string> = Object.fromEntries(
  PET_RANKS.map((rank) => [rank, RANK_PROFILES[rank].labelVi]),
) as Record<PetRank, string>

export function formatRankBadge(rank: PetRank): string {
  return RANK_VISUAL_TIERS[rank]?.labelVi ?? RANK_PROFILES[rank].shortLabel
}

export function formatRankShort(rank: PetRank): string {
  return RANK_PROFILES[rank].shortLabel
}

export function petHasUltimate(petOrRank: Pick<CatalogPet, 'rank'> | PetRank): boolean {
  const rank = typeof petOrRank === 'string' ? petOrRank : petOrRank.rank
  return RANK_PROFILES[rank].hasUltimate
}

export function getRankProfile(rank: PetRank): RankProfile {
  return RANK_PROFILES[rank]
}

export function scaleEvolutionRecipeForRank(
  recipe: CatalogEvolutionRecipe,
  rank: PetRank,
): CatalogEvolutionRecipe {
  const mulPm = CATALOG_PROGRESSION.rank_evolution_cost_pm?.[rank] ?? RANK_PROFILES[rank].evolutionCostPm
  const scaleCost = (base: number) => Math.floor((base * mulPm + 500) / 1000)
  return {
    ...recipe,
    element_stones: scaleCost(recipe.element_stones),
    spirit_essence: scaleCost(recipe.spirit_essence),
    guardian_soul: scaleCost(recipe.guardian_soul),
    pet_shards: scaleCost(recipe.pet_shards),
    beri_cost: scaleCost(recipe.beri_cost),
  }
}

export const RIG_LABELS: Record<RigArchetype, string> = {
  walker: 'Đi bộ',
  flyer: 'Bay',
}

export function petLabel(pet: Pick<CatalogPet, 'rank' | 'form'>): string {
  return `${formatRankShort(pet.rank)} · Dạng ${pet.form}`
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
): { name: string; summary: string; icon: IconName; element: Element | null } {
  const id = typeof cardOrId === 'string' ? cardOrId : cardOrId.id
  const catalogCard = CATALOG_CARDS_BY_ID.get(id)
  const inputObj = typeof cardOrId === 'string' ? undefined : cardOrId
  const name = inputObj?.name ?? catalogCard?.name ?? id
  const summary = inputObj?.description ?? catalogCard?.description ?? ''
  const effect = inputObj?.effect ?? catalogCard?.effect
  const element = inputObj?.element ?? catalogCard?.element ?? null
  return { name, summary, icon: inferCardIcon(effect, element), element }
}

export function isKnownCatalogCard(cardId: string): boolean {
  return CATALOG_CARDS_BY_ID.has(cardId)
}

export interface EvolutionLineTrio {
  lineId: string
  element: Element
  rank: PetRank
  form1: CatalogPet
  form2: CatalogPet
  form3: CatalogPet
  forms: readonly [CatalogPet, CatalogPet, CatalogPet]
}

export function getEvolutionLineTrios(): EvolutionLineTrio[] {
  const grouped = new Map<string, Partial<Record<PetForm, CatalogPet>>>()
  for (const pet of CATALOG_PETS) {
    const entry = grouped.get(pet.evolution_line) ?? {}
    entry[pet.form] = pet
    grouped.set(pet.evolution_line, entry)
  }
  const trios: EvolutionLineTrio[] = []
  for (const [lineId, entry] of grouped) {
    if (entry[1] && entry[2] && entry[3]) {
      trios.push({
        lineId,
        element: entry[1].element,
        rank: entry[1].rank,
        form1: entry[1],
        form2: entry[2],
        form3: entry[3],
        forms: [entry[1], entry[2], entry[3]],
      })
    }
  }
  return trios
}

export function getEvolutionChainForPet(petId: string): CatalogPet[] {
  const pet = CATALOG_PETS_BY_ID.get(petId)
  if (!pet) return []
  return CATALOG_PETS.filter((p) => p.evolution_line === pet.evolution_line).sort((a, b) => a.form - b.form)
}

export function toPetVisualSpec(pet: CatalogPet) {
  return {
    id: pet.id,
    element: pet.element,
    rank: pet.rank,
    form: pet.form,
    speed: pet.speed,
    rig_archetype: pet.rig_archetype,
    nativeFacing: pet.native_facing,
    combatRole: pet.combat_role,
    vfxProfile: pet.vfx_profile,
  }
}

export interface LiveCatalogBundleWire {
  catalog_version?: number
  pets_file: { schema_version: number; pets: CatalogPet[] }
  cards_file: { schema_version: number; cards: CatalogCard[] }
  skills_file: {
    schema_version: number
    passives: CatalogPassive[]
    rage_skills: CatalogRageSkill[]
  }
  loadouts_file: { schema_version: number; loadouts: CatalogLoadout[] }
  campaigns_file: {
    schema_version: number
    regions: CatalogRegion[]
    stages: CatalogStage[]
  }
  progression_file: CatalogProgression
}

const BASELINE_BUNDLE: LiveCatalogBundleWire = {
  pets_file: petsFile as unknown as LiveCatalogBundleWire['pets_file'],
  cards_file: cardsFile as unknown as LiveCatalogBundleWire['cards_file'],
  skills_file: skillsFile as unknown as LiveCatalogBundleWire['skills_file'],
  loadouts_file: loadoutsFile as unknown as LiveCatalogBundleWire['loadouts_file'],
  campaigns_file: campaignsFile as unknown as LiveCatalogBundleWire['campaigns_file'],
  progression_file: progressionFile as unknown as CatalogProgression,
}

let activeBundle: LiveCatalogBundleWire = structuredClone(BASELINE_BUNDLE)
let activeCatalogVersion = 0
let activeBundleJson = JSON.stringify(activeBundle)
let activeContentJson = normalizeBundleContentJson(activeBundle)
const catalogListeners = new Set<() => void>()

function normalizeBundleContentJson(bundle: LiveCatalogBundleWire): string {
  return JSON.stringify({
    pets_file: bundle.pets_file,
    cards_file: bundle.cards_file,
    skills_file: bundle.skills_file,
    loadouts_file: bundle.loadouts_file,
    campaigns_file: bundle.campaigns_file,
    progression_file: bundle.progression_file,
  })
}

export function subscribeCatalog(listener: () => void): () => void {
  catalogListeners.add(listener)
  return () => {
    catalogListeners.delete(listener)
  }
}

export const CATALOG_PETS: CatalogPet[] = [...activeBundle.pets_file.pets]
export const CATALOG_CARDS: CatalogCard[] = [...activeBundle.cards_file.cards]
export const CATALOG_PASSIVES: CatalogPassive[] = [...activeBundle.skills_file.passives]
export const CATALOG_RAGE_SKILLS: CatalogRageSkill[] = [...activeBundle.skills_file.rage_skills]
export const CATALOG_LOADOUTS: CatalogLoadout[] = [...activeBundle.loadouts_file.loadouts]
export const CATALOG_REGIONS: CatalogRegion[] = [...activeBundle.campaigns_file.regions]
export const CATALOG_STAGES: CatalogStage[] = [...activeBundle.campaigns_file.stages]
export const CATALOG_PROGRESSION: CatalogProgression = structuredClone(activeBundle.progression_file)
export const CATALOG_BUNDLE_JSON = activeBundleJson
export const CARD_PRESENTATION: Record<string, { name: string; summary: string; icon: IconName }> =
  Object.fromEntries(CATALOG_CARDS.map((card) => [card.id, { name: card.name, summary: card.description, icon: inferCardIcon(card.effect, card.element) }]))

export const CATALOG_PETS_BY_ID = new Map(CATALOG_PETS.map((pet) => [pet.id, pet]))
export const CATALOG_CARDS_BY_ID = new Map(CATALOG_CARDS.map((card) => [card.id, card]))
export const CATALOG_PASSIVES_BY_ID = new Map(CATALOG_PASSIVES.map((passive) => [passive.id, passive]))
export const CATALOG_RAGE_SKILLS_BY_ID = new Map(CATALOG_RAGE_SKILLS.map((skill) => [skill.id, skill]))
export const CATALOG_LOADOUTS_BY_PET_ID = new Map(
  CATALOG_LOADOUTS.map((loadout) => [loadout.pet_id, loadout]),
)
export const CATALOG_REGIONS_BY_ID = new Map(CATALOG_REGIONS.map((region) => [region.id, region]))
export const CATALOG_STAGES_BY_ID = new Map(CATALOG_STAGES.map((stage) => [stage.id, stage]))

function syncExportedCatalogState(bundle: LiveCatalogBundleWire, version: number): void {
  activeBundle = bundle
  activeCatalogVersion = version
  activeBundleJson = JSON.stringify(bundle)
  activeContentJson = normalizeBundleContentJson(bundle)

  CATALOG_PETS.splice(0, CATALOG_PETS.length, ...bundle.pets_file.pets)
  CATALOG_CARDS.splice(0, CATALOG_CARDS.length, ...bundle.cards_file.cards)
  CATALOG_PASSIVES.splice(0, CATALOG_PASSIVES.length, ...bundle.skills_file.passives)
  CATALOG_RAGE_SKILLS.splice(0, CATALOG_RAGE_SKILLS.length, ...bundle.skills_file.rage_skills)
  CATALOG_LOADOUTS.splice(0, CATALOG_LOADOUTS.length, ...bundle.loadouts_file.loadouts)
  CATALOG_REGIONS.splice(0, CATALOG_REGIONS.length, ...bundle.campaigns_file.regions)
  CATALOG_STAGES.splice(0, CATALOG_STAGES.length, ...bundle.campaigns_file.stages)
  Object.assign(CATALOG_PROGRESSION, bundle.progression_file)

  CATALOG_PETS_BY_ID.clear()
  for (const pet of CATALOG_PETS) CATALOG_PETS_BY_ID.set(pet.id, pet)
  CATALOG_CARDS_BY_ID.clear()
  for (const card of CATALOG_CARDS) CATALOG_CARDS_BY_ID.set(card.id, card)
  CATALOG_PASSIVES_BY_ID.clear()
  for (const passive of CATALOG_PASSIVES) CATALOG_PASSIVES_BY_ID.set(passive.id, passive)
  CATALOG_RAGE_SKILLS_BY_ID.clear()
  for (const skill of CATALOG_RAGE_SKILLS) CATALOG_RAGE_SKILLS_BY_ID.set(skill.id, skill)
  CATALOG_LOADOUTS_BY_PET_ID.clear()
  for (const loadout of CATALOG_LOADOUTS) CATALOG_LOADOUTS_BY_PET_ID.set(loadout.pet_id, loadout)
  CATALOG_REGIONS_BY_ID.clear()
  for (const region of CATALOG_REGIONS) CATALOG_REGIONS_BY_ID.set(region.id, region)
  CATALOG_STAGES_BY_ID.clear()
  for (const stage of CATALOG_STAGES) CATALOG_STAGES_BY_ID.set(stage.id, stage)

  for (const listener of catalogListeners) {
    listener()
  }
}

export function getCatalogBundleJson(): string {
  return activeBundleJson
}

export function getCatalogVersion(): number {
  return activeCatalogVersion
}

export function getDefaultStarterPetId(): string {
  const starter =
    CATALOG_PETS.find((pet) => pet.form === 1 && pet.evolves_from === null && !petHasUltimate(pet)) ??
    CATALOG_PETS.find((pet) => pet.form === 1 && pet.evolves_from === null) ??
    CATALOG_PETS[0]
  if (!starter) throw new Error('Catalog không có Pet khởi đầu nào')
  return starter.id
}

export function getDefaultRivalPetId(excludePetId?: string): string {
  const rival =
    CATALOG_PETS.find((pet) => pet.form === 1 && pet.evolves_from === null && pet.id !== excludePetId) ??
    CATALOG_PETS.find((pet) => pet.id !== excludePetId) ??
    CATALOG_PETS[0]
  if (!rival) throw new Error('Catalog không có Pet đối thủ nào')
  return rival.id
}

export function applyLiveCatalogBundle(bundle: LiveCatalogBundleWire, version?: number): boolean {
  if (!bundle?.pets_file?.pets?.length) return false
  const nextVersion = version ?? bundle.catalog_version ?? activeCatalogVersion
  if (
    nextVersion === activeCatalogVersion &&
    normalizeBundleContentJson(bundle) === activeContentJson
  ) {
    return false
  }
  syncExportedCatalogState(bundle, nextVersion)
  return true
}

export function applyMergedBlueprintJson(mergedBundleJson: string): boolean {
  const next = JSON.parse(mergedBundleJson) as LiveCatalogBundleWire
  if (!next?.pets_file?.pets?.length) return false
  if (normalizeBundleContentJson(next) === activeContentJson) return false
  syncExportedCatalogState(next, activeCatalogVersion)
  return true
}

export function resetCatalogToBaseline(): void {
  syncExportedCatalogState(structuredClone(BASELINE_BUNDLE), 0)
}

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
  if (!petHasUltimate(pet.rank) || !loadout.ultimate_card_id) return null
  const card = CATALOG_CARDS_BY_ID.get(loadout.ultimate_card_id)
  if (!card) throw new Error(`Thiếu thẻ Ultimate trong catalog: ${loadout.ultimate_card_id}`)
  if (
    (card.owner_pet_id && card.owner_pet_id !== petId) ||
    card.pet_rank !== pet.rank ||
    card.pet_form !== pet.form
  ) {
    throw Error('Tuyệt kỹ không thuộc Pet ' + petId)
  }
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
    ...(pet.normal_atk_pm != null ? { normal_atk_pm: pet.normal_atk_pm } : {}),
    ...(pet.elemental_atk_pm != null ? { elemental_atk_pm: pet.elemental_atk_pm } : {}),
    ...(pet.skill_power_pm != null ? { skill_power_pm: pet.skill_power_pm } : {}),
    ...(pet.def_efficiency_pm != null ? { def_efficiency_pm: pet.def_efficiency_pm } : {}),
    ...(pet.armor_pierce_pm != null ? { armor_pierce_pm: pet.armor_pierce_pm } : {}),
    ...(pet.crit_rate_pm != null ? { crit_rate_pm: pet.crit_rate_pm } : {}),
    ...(pet.crit_dmg_pm != null ? { crit_dmg_pm: pet.crit_dmg_pm } : {}),
    ...(pet.crit_resist_pm != null ? { crit_resist_pm: pet.crit_resist_pm } : {}),
    ...(pet.lifesteal_pm != null ? { lifesteal_pm: pet.lifesteal_pm } : {}),
    ...(pet.heal_shield_pm != null ? { heal_shield_pm: pet.heal_shield_pm } : {}),
    ...(pet.thorns_pm != null ? { thorns_pm: pet.thorns_pm } : {}),
    ...(pet.mana_efficiency_pm != null ? { mana_efficiency_pm: pet.mana_efficiency_pm } : {}),
    ...(pet.rage_efficiency_pm != null ? { rage_efficiency_pm: pet.rage_efficiency_pm } : {}),
    ...(pet.board_yield_pm != null ? { board_yield_pm: pet.board_yield_pm } : {}),
    ...(pet.no_heal ? { no_heal: true } : {}),
  }
}

function toRustLoadoutCard(card: CatalogCard) {
  return {
    id: card.id,
    ...(card.owner_pet_id ? { owner_pet_id: card.owner_pet_id } : {}),
    name: card.name,
    cost: card.cost,
    cooldown: card.cooldown,
    ends_turn: card.ends_turn,
    effect: card.effect,
    ...(card.board_impact != null ? { board_impact: card.board_impact } : {}),
    ...(card.ultimate_rule != null ? { ultimate_rule: card.ultimate_rule } : {}),
    ...(card.cinema_style != null ? { cinema_style: card.cinema_style } : {}),
    ...(card.atk_scale_pm != null ? { atk_scale_pm: card.atk_scale_pm } : {}),
    ...(card.armor_pierce_pm != null ? { armor_pierce_pm: card.armor_pierce_pm } : {}),
    ...(card.heal_max_hp_pm != null ? { heal_max_hp_pm: card.heal_max_hp_pm } : {}),
    ...(card.bypass_shield != null ? { bypass_shield: card.bypass_shield } : {}),
  }
}

function toRustRageSkill(skill: CatalogRageSkill) {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    rage_cost: skill.rage_cost,
    ends_turn: skill.ends_turn,
    effect: skill.effect,
    ...(skill.board_impact != null ? { board_impact: skill.board_impact } : {}),
    ...(skill.atk_scale_pm != null ? { atk_scale_pm: skill.atk_scale_pm } : {}),
    ...(skill.armor_pierce_pm != null ? { armor_pierce_pm: skill.armor_pierce_pm } : {}),
    ...(skill.heal_max_hp_pm != null ? { heal_max_hp_pm: skill.heal_max_hp_pm } : {}),
    ...(skill.bypass_shield != null ? { bypass_shield: skill.bypass_shield } : {}),
  }
}

const DEFAULT_COMBAT_RULES = {
  cards: [] as unknown[],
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
    const ultimate = loadout?.ultimate_card_id
      ? source.cards_file.cards.find(c => c.id === loadout.ultimate_card_id && (!c.owner_pet_id || c.owner_pet_id === id))
      : undefined
    if (!pet || !loadout || !passive || !rage || (loadout.ultimate_card_id && !ultimate))
      throw Error('Thiếu cấu hình Pet ' + id)
    if (ultimate && (!petHasUltimate(pet.rank) || ultimate.pet_rank !== pet.rank || ultimate.pet_form !== pet.form))
      throw Error('Tuyệt kỹ không thuộc Pet ' + id)
    return { pet, ultimate: ultimate ?? null, rage, passive }
  }
  const { pet: player, ultimate: playerUltimate, rage: playerRage, passive: playerPassive } = row(playerPetId, draft)
  // A mirror rehearsal must not apply the edited stats or shared skills to the reference actor.
  const { pet: opponent, ultimate: opponentUltimate, rage: opponentRage, passive: opponentPassive } =
    row(opponentPetId, draft ? studio.catalog : undefined)
  const draftRules = draft
    ? (draft.progression_file as { combat?: Record<string, unknown> }).combat
    : (combat as Record<string, unknown> | undefined)
  if (draft && !draftRules) throw Error('Thiếu luật chiến đấu')
  return JSON.stringify({
    pets: [toRustPetConfig(player), toRustPetConfig(opponent)],
    ...DEFAULT_COMBAT_RULES,
    ...(draftRules ?? {}),
    cards: [],
    side_loadouts: null,
    side_ultimate_cards: [
      playerUltimate ? toRustLoadoutCard(playerUltimate) : null,
      opponentUltimate ? toRustLoadoutCard(opponentUltimate) : null,
    ],
    auto_rage: true,
    side_rage_skills: [
      toRustRageSkill(playerRage as CatalogRageSkill),
      toRustRageSkill(opponentRage as CatalogRageSkill),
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
