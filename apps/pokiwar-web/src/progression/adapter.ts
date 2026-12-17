import init, * as pokiwarWasm from '../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar.js'
const {
  progression_build_pve_match_json,
  progression_craft_card_json,
  progression_equip_card_json,
  progression_evolve_pet_json,
  progression_level_up_json,
  progression_merge_blueprints_json,
  progression_new_starter_json,
  progression_open_orb_json,
  progression_record_victory_json,
  progression_unequip_card_json,
  progression_update_squads_json,
  progression_upgrade_card_json,
} = pokiwarWasm
import { applyMergedBlueprintJson } from '../combat/catalog'
import {
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  CATALOG_STAGES_BY_ID,
  ELEMENT_LABELS,
  getCatalogBundleJson,
  getPet,
  type CatalogEvolutionRecipe,
  type CatalogPet,
  type CatalogStage,
} from '../combat/catalog'
import type { Element } from '../combat/wire'
import type {
  BannerPityState,
  OwnedRune,
  PullHistoryEntry,
  SanctuaryState,
  TowerProgressState,
} from './commercial-types'

export * from './commercial-types'

export interface ElementStoneInventory {
  metal: number
  wood: number
  water: number
  fire: number
  earth: number
}

export interface CaptureOrbInventory {
  tier1: number
  tier2: number
  tier3: number
}

export interface OwnedPet {
  pet_id: string
  level: number
  exp: number
  equipped_card_id?: string | null
  star_rank?: number
  equipped_runes?: Record<string, string>
}

export interface OwnedCard {
  card_id: string
  level: number
  copies: number
}

export interface PlayerSquads {
  pve_pet_id: string | null
  pvp_1v1: string[]
  pvp_3v3: string[]
  pvp_5v5_attack: string[]
  pvp_5v5_defense: string[]
}

export interface StageProgress {
  wins: number
  milestone_claimed: boolean
}

export interface PlayerProfile {
  beri: number
  spirit_essence: number
  guardian_soul: number
  element_stones: ElementStoneInventory
  capture_orbs: CaptureOrbInventory
  pet_shards: Record<string, number>
  owned_pets: Record<string, OwnedPet>
  owned_cards?: Record<string, OwnedCard>
  squads?: PlayerSquads
  stage_progress: Record<string, StageProgress>
  active_pet_id: string | null
  orb_rolls_count: number
  exp_books?: number
  astral_tickets?: number
  arena_medals?: number
  tower_emblems?: number
  friendship_points?: number
  universal_shards_s?: number
  universal_shards_mega?: number
  runes?: Record<string, OwnedRune>
  banner_pity?: Record<string, BannerPityState>
  pull_history?: PullHistoryEntry[]
  shop_purchases?: Record<string, number>
  tower_progress?: TowerProgressState
  sanctuary?: SanctuaryState
}

export type PetGrantOutcome =
  | { kind: 'unlocked_new'; pet_id: string }
  | {
      kind: 'converted_duplicate_to_shards'
      pet_id: string
      evolution_line: string
      shards_awarded: number
    }

export interface StageWinOutcome {
  stage_id: string
  total_wins: number
  beri_gained: number
  exp_gained: number
  element_stone_element: Element
  element_stones_gained: number
  spirit_essence_gained: number
  guardian_soul_gained: number
  capture_orbs_gained: CaptureOrbInventory
  milestone_pet: PetGrantOutcome | null
  unlocked_stage_ids: string[]
}

export interface LevelUpOutcome {
  pet_id: string
  previous_level: number
  new_level: number
  exp_spent: number
  beri_spent: number
  remaining_exp: number
}

export interface EvolutionOutcome {
  from_pet_id: string
  to_pet_id: string
  from_tier: 'basic' | 's' | 'mega'
  to_tier: 'basic' | 's' | 'mega'
  level_preserved: number
  element_stones_spent: number
  spirit_essence_spent: number
  guardian_soul_spent: number
  pet_shards_spent: number
  beri_spent: number
}

export type OrbRewardOutcome =
  | { kind: 'pet'; grant: PetGrantOutcome }
  | { kind: 'pet_shard'; pet_id: string; evolution_line: string; amount: number }
  | { kind: 'element_stone'; element: Element; amount: number }
  | { kind: 'spirit_essence'; amount: number }
  | { kind: 'guardian_soul'; amount: number }
  | { kind: 'beri'; amount: number }

export interface OrbOpenOutcome {
  orb_tier: 1 | 2 | 3
  roll_index: number
  roll_pm: number
  beri_spent: number
  reward: OrbRewardOutcome
}

export interface BatchOrbOpenOutcome {
  orb_tier: 1 | 2 | 3
  count: number
  total_beri_spent: number
  results: OrbOpenOutcome[]
}

export interface CardEquipOutcome {
  pet_id: string
  card_id: string | null
}

export interface CardUpgradeOutcome {
  card_id: string
  previous_level: number
  new_level: number
  element: Element
  element_stones_spent: number
  spirit_essence_spent: number
  beri_spent: number
}

export interface CardCraftOutcome {
  card_id: string
  unlocked_new: boolean
  copies: number
  element: Element
  element_stones_spent: number
  spirit_essence_spent: number
  guardian_soul_spent: number
  beri_spent: number
}

export interface SquadUpdateOutcome {
  squads: PlayerSquads
}

export interface ProgressionMutation<T> {
  profile: PlayerProfile
  outcome: T
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const PROFILE_STORAGE_KEY = 'pokiwar.pve.profile.v2'

export class ProfileStore {
  constructor(
    private readonly storage: StorageLike | null = typeof window !== 'undefined'
      ? window.localStorage
      : null,
    private readonly key: string = PROFILE_STORAGE_KEY,
  ) {}

  load(): PlayerProfile | null {
    if (!this.storage) return null
    try {
      const raw = this.storage.getItem(this.key)
      if (!raw) return null
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.beri !== 'number' ||
        !parsed.owned_pets ||
        !parsed.element_stones ||
        !parsed.capture_orbs
      ) {
        return null
      }
      return parsed as PlayerProfile
    } catch {
      return null
    }
  }

  save(profile: PlayerProfile): void {
    if (!this.storage) return
    try {
      this.storage.setItem(this.key, JSON.stringify(profile))
    } catch {
      // Ignore storage quota/private browsing write failures safely.
    }
  }

  clear(): void {
    if (!this.storage) return
    try {
      this.storage.removeItem(this.key)
    } catch {
      // Ignore storage errors safely.
    }
  }
}

export class WasmProgressionAdapter {
  #ready = init()

  async newStarter(starterPetId: string): Promise<PlayerProfile> {
    await this.#ready
    return JSON.parse(
      progression_new_starter_json(getCatalogBundleJson(), starterPetId),
    ) as PlayerProfile
  }

  async buildPveMatchConfig(
    profile: PlayerProfile,
    stageId: string,
    playerPetId: string,
  ): Promise<string> {
    await this.#ready
    return progression_build_pve_match_json(
      getCatalogBundleJson(),
      JSON.stringify(profile),
      stageId,
      playerPetId,
    )
  }

  async recordVictory(
    profile: PlayerProfile,
    stageId: string,
    victorPetId: string,
  ): Promise<ProgressionMutation<StageWinOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_record_victory_json(
        getCatalogBundleJson(),
        JSON.stringify(profile),
        stageId,
        victorPetId,
      ),
    ) as ProgressionMutation<StageWinOutcome>
  }

  async levelUpPet(
    profile: PlayerProfile,
    petId: string,
  ): Promise<ProgressionMutation<LevelUpOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_level_up_json(getCatalogBundleJson(), JSON.stringify(profile), petId),
    ) as ProgressionMutation<LevelUpOutcome>
  }

  async evolvePet(
    profile: PlayerProfile,
    petId: string,
  ): Promise<ProgressionMutation<EvolutionOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_evolve_pet_json(getCatalogBundleJson(), JSON.stringify(profile), petId),
    ) as ProgressionMutation<EvolutionOutcome>
  }

  async openOrb(
    profile: PlayerProfile,
    orbTier: 1 | 2 | 3,
    seed: bigint,
  ): Promise<ProgressionMutation<OrbOpenOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_open_orb_json(getCatalogBundleJson(), JSON.stringify(profile), orbTier, seed),
    ) as ProgressionMutation<OrbOpenOutcome>
  }

  async equipCard(
    profile: PlayerProfile,
    petId: string,
    cardId: string,
  ): Promise<ProgressionMutation<CardEquipOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_equip_card_json(getCatalogBundleJson(), JSON.stringify(profile), petId, cardId),
    ) as ProgressionMutation<CardEquipOutcome>
  }

  async unequipCard(
    profile: PlayerProfile,
    petId: string,
  ): Promise<ProgressionMutation<CardEquipOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_unequip_card_json(JSON.stringify(profile), petId),
    ) as ProgressionMutation<CardEquipOutcome>
  }

  async upgradeCard(
    profile: PlayerProfile,
    cardId: string,
  ): Promise<ProgressionMutation<CardUpgradeOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_upgrade_card_json(getCatalogBundleJson(), JSON.stringify(profile), cardId),
    ) as ProgressionMutation<CardUpgradeOutcome>
  }

  async craftCard(
    profile: PlayerProfile,
    cardId: string,
  ): Promise<ProgressionMutation<CardCraftOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_craft_card_json(getCatalogBundleJson(), JSON.stringify(profile), cardId),
    ) as ProgressionMutation<CardCraftOutcome>
  }

  async updateSquads(
    profile: PlayerProfile,
    squads: PlayerSquads,
  ): Promise<ProgressionMutation<SquadUpdateOutcome>> {
    await this.#ready
    return JSON.parse(
      progression_update_squads_json(JSON.stringify(profile), JSON.stringify(squads)),
    ) as ProgressionMutation<SquadUpdateOutcome>
  }

  async mergeBlueprintsIntoCatalog(
    releasedBlueprints: readonly Record<string, unknown>[],
    disabledPetIds: readonly string[] = [],
  ): Promise<boolean> {
    await this.#ready
    const mergedJson = progression_merge_blueprints_json(
      getCatalogBundleJson(),
      JSON.stringify(releasedBlueprints),
      JSON.stringify(disabledPetIds),
    )
    return applyMergedBlueprintJson(mergedJson)
  }

  async listQuests(profile: PlayerProfile): Promise<unknown[] | null> {
    await this.#ready
    const fn = lookupOptionalWasmFn('progression_list_quests_json')
    if (!fn) return null
    const raw = fn(JSON.stringify(profile), getCatalogBundleJson())
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) return parsed
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { quests?: unknown[] }).quests)) {
      return (parsed as { quests: unknown[] }).quests
    }
    return null
  }

  async claimQuest(
    profile: PlayerProfile,
    questId: string,
  ): Promise<{ profile: PlayerProfile; outcome: unknown } | null> {
    await this.#ready
    const fn = lookupOptionalWasmFn('progression_claim_quest_json')
    if (!fn) return null
    return JSON.parse(fn(JSON.stringify(profile), questId, getCatalogBundleJson())) as {
      profile: PlayerProfile
      outcome: unknown
    }
  }

  async commercialQuery<T>(
    profile: PlayerProfile,
    query: Record<string, unknown>,
    nowEpochSecs = Math.floor(Date.now() / 1000),
  ): Promise<T> {
    await this.#ready
    const fn = Reflect.get(pokiwarWasm, 'progression_commercial_query_json') as
      | ((cat: string, prof: string, q: string, now: number) => string)
      | undefined
    if (typeof fn !== 'function') throw new Error('WASM commercial query unavailable')
    return JSON.parse(fn(getCatalogBundleJson(), JSON.stringify(profile), JSON.stringify(query), nowEpochSecs)) as T
  }

  async commercialMutate<T>(
    profile: PlayerProfile,
    action: Record<string, unknown>,
    seed = BigInt(Date.now()),
    nowEpochSecs = Math.floor(Date.now() / 1000),
  ): Promise<ProgressionMutation<T>> {
    await this.#ready
    const fn = Reflect.get(pokiwarWasm, 'progression_commercial_mutate_json') as
      | ((cat: string, prof: string, act: string, seed: bigint, now: number) => string)
      | undefined
    if (typeof fn !== 'function') throw new Error('WASM commercial mutate unavailable')
    return JSON.parse(
      fn(getCatalogBundleJson(), JSON.stringify(profile), JSON.stringify(action), seed, nowEpochSecs),
    ) as ProgressionMutation<T>
  }
}

function lookupOptionalWasmFn(name: string): ((...args: string[]) => string) | null {
  const candidate = Reflect.get(pokiwarWasm, name)
  return typeof candidate === 'function' ? (candidate as (...args: string[]) => string) : null
}

export function isStageUnlocked(profile: PlayerProfile, stage: CatalogStage): boolean {
  if (stage.unlock_after_stage_id === null) return true
  return (profile.stage_progress[stage.unlock_after_stage_id]?.wins ?? 0) >= 1
}

export function nextEvolutionTarget(
  petId: string,
): { target: CatalogPet; recipe: CatalogEvolutionRecipe } | null {
  const current = CATALOG_PETS.find((pet) => pet.id === petId)
  if (!current || current.fixed_legendary || current.progression_type === 'fixed_legendary') return null
  const target = CATALOG_PETS.find((pet) => pet.evolves_from === petId)
  if (!target) return null
  const recipe = CATALOG_PROGRESSION.evolutions.find(
    (entry) =>
      (entry.from_tier !== undefined && entry.from_tier === current.tier && entry.to_tier === target.tier) ||
      (entry.from_form !== undefined && current.form != null && entry.from_form === current.form && entry.to_form === target.form),
  )
  if (!recipe) return null
  return { target, recipe }
}

function petDisplayName(petId: string): string {
  try {
    return getPet(petId).name
  } catch {
    return petId
  }
}

export function formatPetGrant(grant: PetGrantOutcome, name = petDisplayName): string {
  if (grant.kind === 'unlocked_new') {
    return `Nhận Pet mới: ${name(grant.pet_id)}`
  }
  return `Pet trùng (${name(grant.pet_id)}) → +${grant.shards_awarded} Mảnh (${grant.evolution_line})`
}

export function formatStageWinSummary(outcome: StageWinOutcome, name = petDisplayName): string {
  const parts: string[] = [
    `+${outcome.beri_gained} Beri`,
    `+${outcome.exp_gained} EXP`,
    `+${outcome.element_stones_gained} Đá ${ELEMENT_LABELS[outcome.element_stone_element]}`,
  ]
  if (outcome.spirit_essence_gained > 0) parts.push(`+${outcome.spirit_essence_gained} Linh Thể`)
  if (outcome.guardian_soul_gained > 0) parts.push(`+${outcome.guardian_soul_gained} Hồn Hộ Vệ`)
  if (outcome.capture_orbs_gained.tier1 > 0) {
    parts.push(`+${outcome.capture_orbs_gained.tier1} Tinh cầu C1`)
  }
  if (outcome.capture_orbs_gained.tier2 > 0) {
    parts.push(`+${outcome.capture_orbs_gained.tier2} Tinh cầu C2`)
  }
  if (outcome.capture_orbs_gained.tier3 > 0) {
    parts.push(`+${outcome.capture_orbs_gained.tier3} Tinh cầu C3`)
  }
  if (outcome.milestone_pet) parts.push(formatPetGrant(outcome.milestone_pet, name))
  if (outcome.unlocked_stage_ids.length > 0) {
    parts.push(`Mở khóa: ${outcome.unlocked_stage_ids.map(id => CATALOG_STAGES_BY_ID.get(id)?.name ?? id).join(', ')}`)
  }
  return parts.join(' · ')
}

export function formatOrbOutcome(outcome: OrbOpenOutcome, name = petDisplayName): string {
  const { reward } = outcome
  switch (reward.kind) {
    case 'pet':
      return formatPetGrant(reward.grant, name)
    case 'pet_shard':
      return `+${reward.amount} Mảnh ${name(reward.pet_id)}`
    case 'element_stone':
      return `+${reward.amount} Đá ${ELEMENT_LABELS[reward.element]}`
    case 'spirit_essence':
      return `+${reward.amount} Linh Thể`
    case 'guardian_soul':
      return `+${reward.amount} Hồn Hộ Vệ`
    case 'beri':
      return `+${reward.amount} Beri`
  }
}
