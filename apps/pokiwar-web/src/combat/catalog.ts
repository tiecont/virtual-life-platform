import petsFile from '../../../../packages/pokiwar-catalog/data/pets.json'
import cardsFile from '../../../../packages/pokiwar-catalog/data/cards.json'
import loadoutsFile from '../../../../packages/pokiwar-catalog/data/loadouts.json'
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
  cost: { mana: number; rage: number; elemental_charge: number }
  cooldown: number
  ends_turn: boolean
  effect: CatalogCardEffect
}

export interface CatalogLoadout {
  evolution_line: string
  element: Element
  card_ids: readonly string[]
}

export const SECOND_ACTOR_BONUS_MANA = 20
export const SECOND_ACTOR_BONUS_SHIELD = 110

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
  aegis_ward: { name: 'Hộ Thuẫn Linh Giáp', summary: 'Khiên & giảm 40% sát thương', icon: 'shield' },
  siphon_fang: { name: 'Hấp Tinh Đoạt Nộ', summary: 'Hút Mana và Nộ đối thủ', icon: 'siphon' },
  prism_shift: { name: 'Chuyển Hóa Ngũ Hành', summary: 'Đổi Khiên thành ngọc Hệ', icon: 'elemental' },
  iron_edge: { name: 'Kim Phong Sắc Kiếm', summary: 'Chém mạnh & tăng công', icon: 'atk_up' },
  venom_bloom: { name: 'Độc Đằng Nở Hoa', summary: 'Nổ theo ngọc Hệ & trúng độc', icon: 'poison' },
  tide_sanctuary: { name: 'Thủy Linh Hộ Giới', summary: 'Khiên & hồi khiên mỗi lượt', icon: 'shield_regen' },
  ember_lance: { name: 'Hỏa Thương Xuyên Giáp', summary: 'Đâm xuyên & thiêu đốt', icon: 'burn' },
  bastion_fortify: { name: 'Thổ Bích Kiên Thành', summary: 'Khiên & tăng thủ vững chắc', icon: 'def_up' },
}

export const CATALOG_PETS = petsFile.pets as readonly CatalogPet[]
export const CATALOG_CARDS = cardsFile.cards as readonly CatalogCard[]
export const CATALOG_LOADOUTS = loadoutsFile.loadouts as readonly CatalogLoadout[]

export const CATALOG_PETS_BY_ID = new Map(CATALOG_PETS.map((pet) => [pet.id, pet]))
export const CATALOG_CARDS_BY_ID = new Map(CATALOG_CARDS.map((card) => [card.id, card]))
export const CATALOG_LOADOUTS_BY_LINE = new Map(
  CATALOG_LOADOUTS.map((loadout) => [loadout.evolution_line, loadout]),
)

export function getPet(id: string): CatalogPet {
  const pet = CATALOG_PETS_BY_ID.get(id)
  if (!pet) throw new Error(`Không tìm thấy Pet trong catalog: ${id}`)
  return pet
}

export function getLoadoutCards(pet: CatalogPet): [CatalogCard, CatalogCard, CatalogCard, CatalogCard] {
  const loadout = CATALOG_LOADOUTS_BY_LINE.get(pet.evolution_line)
  if (!loadout) throw new Error(`Thiếu loadout cho dòng tiến hóa: ${pet.evolution_line}`)
  return loadout.card_ids.map((cardId) => {
    const card = CATALOG_CARDS_BY_ID.get(cardId)
    if (!card) throw new Error(`Thiếu thẻ bài trong catalog: ${cardId}`)
    return card
  }) as [CatalogCard, CatalogCard, CatalogCard, CatalogCard]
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
  const playerCards = getLoadoutCards(player).map(toRustLoadoutCard)
  const opponentCards = getLoadoutCards(opponent).map(toRustLoadoutCard)

  return JSON.stringify({
    pets: [toRustPetConfig(player), toRustPetConfig(opponent)],
    cards: PHASE1_CARDS_FALLBACK,
    side_loadouts: [playerCards, opponentCards],
    first_actor_override: null,
    second_actor_bonus_mana: SECOND_ACTOR_BONUS_MANA,
    second_actor_bonus_shield: SECOND_ACTOR_BONUS_SHIELD,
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
