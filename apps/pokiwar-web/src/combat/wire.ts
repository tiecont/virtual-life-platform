export type Side = 'player' | 'opponent'
export type Gem = 'sword' | 'shield' | 'mana' | 'rage' | 'elemental'
export type Element = 'metal' | 'wood' | 'earth' | 'water' | 'fire'
export type Status =
  | 'burn'
  | 'damage_reduction'
  | 'poison'
  | 'shield_regen'
  | 'atk_up'
  | 'def_up'
  | 'hp_regen'
  | 'crit_up'
  | 'thorns'
  | 'undying'
  | 'armor_break'
  | 'weaken'
  | 'grievous_wounds'
  | 'silence'

export type TileHazard =
  | { type: 'frozen'; durability: number }
  | { type: 'bomb' }
  | { type: 'countdown_bomb'; turns: number; damage: number }
export type Resource = 'mana' | 'rage' | 'elemental_charge' | 'shield'
export type Values = Record<Resource, number>
export type Tier = 'light' | 'medium' | 'heavy'
export type EndReason = 'knockout' | 'turn_limit'
export type Shape = 'line3' | 'line4' | 'line5' | 'shape_l' | 'shape_t'

export interface ActiveDomainView {
  card_id: string
  card_name: string
  cinema_style?: string | null
  rule: {
    kind: string
    favored_gem?: Gem
    alt_gem?: Gem
    stacks_needed?: number
    atk_per_gem_pm?: number
    charge_boost_pm?: number
    duration_turns?: number
    countdown_turns?: number
  }
  stacks: number
  max_stacks: number
  bonus_atk_pm: number
  remaining_turns: number
}

export interface Pet extends Values {
  hp: number
  stats: {
    id: string; name: string; element: Element
    max_hp: number; max_shield: number; max_mana: number; max_rage: number; max_elemental_charge: number
  }
  statuses: { kind: Status; magnitude_pm: number; remaining_turns: number }[]
  active_domain?: ActiveDomainView | null
}

export interface ViewState {
  board: (Gem | null)[][]
  pets: [Pet, Pet]
  active_side: Side
  turn_number: number
  phase: { type: 'playing' } | { type: 'ended'; winner: Side | null; reason: EndReason }
  hazards?: [number, TileHazard][]
}

export type Action =
  | { type: 'swap'; actor: Side; from: number; to: number }
  | { type: 'use_card'; actor: Side; slot_index: number; target_cell?: number }
  | { type: 'use_rage_skill'; actor: Side }

interface EventMap {
  match_started: { first_actor: Side; cells: Gem[] }
  turn_started: { side: Side; turn_number: number }
  gems_swapped: { actor: Side; from: number; to: number }
  swap_rejected: { actor: Side; from: number; to: number; reason: string }
  match_cleared: { actor: Side; wave: number; combo_index: number; clusters: {
    shape: Shape; gem: Gem; cells: number[]; anchor_cell: number
  }[] }
  energy_orbs_launched: { actor: Side; source_cells: number[]; target_resource: Resource; orb_count: number; amount: number }
  resource_updated: Values & { side: Side; delta_mana: number; delta_rage: number; delta_shield: number; delta_elemental: number }
  card_cut_in_triggered: { actor: Side; slot: number; card_id: string; card_name: string; element: Element }
  rage_skill_triggered: { actor: Side; skill_id: string; skill_name: string; element: Element; rage_spent: number }
  passive_triggered: { owner: Side; passive_id: string; passive_name: string }
  board_gems_transformed: { actor: Side; changes: { cell: number; from_gem: Gem; to_gem: Gem }[] }
  board_pattern_resolved: {
    actor: Side
    shape: string
    mode: string
    anchor_cell: number
    cells: number[]
    eaten_gems: Gem[]
    focus_gem: Gem
    bonus_value: number
  }
  domain_rule_activated: {
    actor: Side
    card_id: string
    rule_kind: string
    rule_name: string
    favored_gem: Gem
    alt_gem?: Gem | null
    max_stacks: number
    remaining_turns: number
  }
  domain_rule_progressed: {
    actor: Side
    card_id: string
    stacks: number
    max_stacks: number
    bonus_atk_pm: number
    gained_stacks: number
  }
  domain_finisher_unleashed: {
    actor: Side
    target: Side
    card_id: string
    rule_name: string
    stacks_consumed: number
    total_scale_pm: number
    cinema_style?: string | null
  }
  resource_drained: { actor: Side; target: Side; mana_drained: number; rage_drained: number; mana_gained: number; rage_gained: number }
  status_applied: { target: Side; kind: Status; magnitude_pm: number; remaining_turns: number }
  status_ticked: { target: Side; kind: Status; damage: number; target_hp_after: number }
  status_expired: { target: Side; kind: Status }
  pet_action_started: { actor: Side; target: Side; action_kind: 'sword_strike' | 'elemental_cast' | 'rage_skill' | 'card_cast' | 'guard_buff'; element: Element | null; vfx_key: string }
  damage_impact: { actor: Side; target: Side; raw_damage: number; mitigated_damage: number; shield_absorbed: number; hp_damage: number;
    target_hp_after: number; target_shield_after: number; element_relation: 'advantage' | 'neutral' | 'disadvantage'; vfx_key: string;
    hit_stop_tier: Tier; combo_index: number; is_crit?: boolean; lifesteal_heal?: number; thorns_damage?: number }
  gems_fell: { wave: number; moves: { from: number; to: number; gem: Gem }[] }
  gems_spawned: { wave: number; spawns: { cell: number; gem: Gem; drop_rows: number }[] }
  board_shuffled: { cells: Gem[]; reason: string }
  extra_turn_granted: { side: Side; reason: string; streak_count: number }
  pet_fainted: { side: Side }
  turn_ended: { side: Side; next_side: Side; turn_number: number }
  match_ended: { winner: Side | null; reason: EndReason; turn_number: number }
}

export type BattleEvent = { [K in keyof EventMap]: { type: K } & EventMap[K] }[keyof EventMap]
export type EventOf<K extends keyof EventMap> = Extract<BattleEvent, { type: K }>
export interface Envelope { seq: number; group: number; blocking: boolean; event: BattleEvent }
export interface Card {
  id: string
  name?: string
  cost: Omit<Values, 'shield'>
  cooldown_remaining: number
  available: boolean
}
export interface RageSkillView {
  id: string
  name: string
  description: string
  rage_cost: number
  available: boolean
}
export interface PassiveView {
  id: string
  name: string
  description: string
}
export interface Resolution {
  state_json: string
  state_hash: string
  events: Envelope[]
  cards: Card[]
  rage_skill?: RageSkillView | null
  passives?: [PassiveView | null, PassiveView | null]
}
