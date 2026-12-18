import type { PetForm, PetRank } from '../combat/catalog'
import type { Element } from '../combat/wire'

export type RuneSetKind =
  | 'loi_sat'
  | 'huyet_ma'
  | 'ban_thach'
  | 'thien_co'
  | 'pha_quan'
  | 'truong_sinh'

export type RuneStatKind =
  | 'hp_pct'
  | 'atk_pct'
  | 'def_pct'
  | 'speed_flat'
  | 'crit_rate_pm'
  | 'crit_dmg_pm'
  | 'armor_pierce_pm'
  | 'lifesteal_pm'
  | 'heal_shield_pm'
  | 'thorns_pm'
  | 'mana_eff_pm'

export interface OwnedRune {
  uid: string
  set: RuneSetKind
  slot: number
  rarity: number
  level: number
  main_stat: RuneStatKind
  main_value: number
  substats: { stat: RuneStatKind; value: number }[]
}

export interface BannerPityState {
  pulls_since_ssr: number
  guaranteed_featured: boolean
  total_pulls: number
  spark_tokens: number
  wishlist_pet_ids: string[]
}

export interface PullHistoryEntry {
  banner_id: string
  pet_id: string
  pet_name: string
  rank: PetRank
  form: PetForm
  was_featured: boolean
  was_pity: boolean
  converted_shards: number
  pull_index: number
}

export interface TowerProgressState {
  highest_spire_floor: number
  elemental_floors: Record<string, number>
  last_sweep_bucket: number
}

export interface ExpeditionSlot {
  slot_id: string
  title: string
  pet_ids: string[]
  started_at_epoch: number
  duration_secs: number
  reward_beri: number
  reward_exp_books: number
  reward_element: Element
  reward_stones: number
}

export interface MailReward {
  beri: number
  exp_books: number
  astral_tickets: number
  spirit_essence: number
  guardian_soul: number
  tower_emblems: number
  arena_medals: number
  friendship_points: number
}

export interface MailEntry {
  id: string
  title: string
  body: string
  sender: string
  sent_at_epoch: number
  claimed: boolean
  rewards: MailReward
}

export interface SanctuaryState {
  checkin_day: number
  last_checkin_bucket: number
  expeditions: ExpeditionSlot[]
  mail: MailEntry[]
  claimed_bonds: string[]
}

export interface PetMeritBreakdown {
  pet_id: string
  pet_name: string
  level: number
  star_rank: number
  equipped_runes: number
  base_stat_score: number
  multiplier_score: number
  total_merit: number
}

export interface AccountMeritSummary {
  account_merit: number
  rank_title: string
  owned_pet_count: number
  completed_lines: number
  highest_spire_floor: number
  top_pets: PetMeritBreakdown[]
}

export interface BossMeritSuppression {
  player_merit: number
  required_merit: number
  player_power_pm: number
  boss_pressure_pm: number
  suppressed: boolean
  recommend_coop: boolean
}

export interface BannerInfo {
  id: string
  name: string
  subtitle: string
  badge: string
  pity_pool: string
  currency: 'astral_or_beri' | 'friendship_points'
  ticket_cost: number
  beri_fallback_cost: number
  friendship_cost: number
  featured_pet_id: string
  featured_pet_name: string
  featured_pet_element: Element
  featured_pet_rank: PetRank
  featured_pet_form: PetForm
  exclusive_featured: boolean
  rate_up_s_pet_ids: string[]
  soft_pity_start: number
  hard_pity: number
  max_lifetime_pulls: number | null
  has_50_50_guarantee: boolean
  supports_wishlist: boolean
  spark_cost: number
  pity_state: BannerPityState
  base_ssr_rate_pm: number
  current_ssr_rate_pm: number
}

export interface BannerPullItem {
  pet_id: string
  pet_name: string
  element: Element
  rank: PetRank
  form: PetForm
  was_featured: boolean
  was_pity: boolean
  grant:
    | { kind: 'unlocked_new'; pet_id: string }
    | { kind: 'converted_duplicate_to_shards'; pet_id: string; evolution_line: string; shards_awarded: number }
  pull_index: number
}

export interface BannerPullOutcome {
  banner_id: string
  count: number
  tickets_spent: number
  beri_spent: number
  friendship_spent: number
  spark_tokens_gained: number
  pity_state: BannerPityState
  items: BannerPullItem[]
}

export type ShopTab =
  | 'beri_general'
  | 'arena_medal'
  | 'tower_emblem'
  | 'spark_exchange'
  | 'friendship_shop'

export type ShopCurrency =
  | 'beri'
  | 'arena_medals'
  | 'tower_emblems'
  | 'spark_tokens'
  | 'friendship_points'

export interface ShopItemView {
  id: string
  tab: ShopTab
  name: string
  description: string
  reward_resource: string
  reward_amount: number
  currency: ShopCurrency
  unit_price: number
  daily_limit: number
  purchased_today: number
  remaining_today: number
}

export interface SynthesizeRecipe {
  id: string
  name: string
  input_resource: string
  input_amount: number
  output_resource: string
  output_amount: number
  beri_fee: number
}

export interface StageDropSource {
  stage_id: string
  stage_name: string
  region_id: string
  unlocked: boolean
  can_sweep: boolean
  reward_preview: string
}

export interface ItemSourceReport {
  resource_key: string
  display_name: string
  current_balance: number
  deficit: number
  shop_offers: ShopItemView[]
  synthesis_recipes: SynthesizeRecipe[]
  stage_drops: StageDropSource[]
  hint: string
}

export interface TowerFloorView {
  tower_id: string
  floor: number
  title: string
  enemy_pet_id: string
  enemy_pet_name: string
  enemy_element: Element
  enemy_level: number
  archetype: string
  mechanic_badge: string
  counter_tip: string
  required_merit: number
  required_element: Element | null
  unlocked: boolean
  cleared: boolean
  reward_beri: number
  reward_tower_emblems: number
  reward_exp_books: number
  reward_guardian_soul: number
}

export interface TowerOverviewPayload {
  tower_id: string
  highest_spire_floor: number
  swept_today: boolean
  floors: TowerFloorView[]
}

export interface StartTowerResponse {
  match_id: string
  seed: number | string
  tower_id: string
  floor: TowerFloorView
  suppression: BossMeritSuppression
  combat_config: Record<string, unknown>
}

export interface CheckInDayDef {
  day: number
  label: string
  rewards: MailReward
}

export interface FriendEntry {
  friend_player_id: string
  display_name: string
  support_pet_id: string
  support_pet_name: string
  support_pet_role: string
  gifted_today: boolean
  is_guild_ally: boolean
}

export interface CoopBossDef {
  id: string
  name: string
  title: string
  boss_pet_id: string
  element: Element
  archetype: string
  mechanic_badge: string
  counter_tip: string
  required_merit: number
  solo_warning: string
  max_hp: number
  reward_beri: number
  reward_tower_emblems: number
  reward_friendship_points: number
  reward_guardian_soul: number
}

export interface CoopMember {
  player_id: string
  display_name: string
  pet_id: string
  pet_name: string
  combat_role: string
  merit: number
  damage_dealt: number
  is_ally_bot: boolean
}

export interface CoopPingEntry {
  sender: string
  cell: number | null
  message: string
  at_epoch: number
}

export interface CoopRaidRoom {
  room_id: string
  invite_code: string
  boss: CoopBossDef
  host_player_id: string
  members: CoopMember[]
  current_hp: number
  max_hp: number
  party_merit: number
  synergy_aura_active: boolean
  synergy_label: string
  defeated: boolean
  pings: CoopPingEntry[]
  created_at_epoch: number
}

export interface StartCoopBattleResponse {
  match_id: string
  seed: number | string
  room: CoopRaidRoom
  suppression: BossMeritSuppression
  combat_config: Record<string, unknown>
}

export const RUNE_SET_LABELS: Record<RuneSetKind, { name: string; set2: string; set4: string }> = {
  loi_sat: { name: 'Lôi Sát', set2: '+8% Tỷ Lệ Bạo', set4: '+25% ST Bạo & +8% Công' },
  huyet_ma: { name: 'Huyết Ma', set2: '+6% Hút Máu', set4: '+10% Hút Máu & +10% Nộ' },
  ban_thach: { name: 'Bàn Thạch', set2: '+12% HP', set4: '+15% Hiệu Quả Thủ & +8% Phản Đòn' },
  thien_co: { name: 'Thiên Cơ', set2: '+12% Hiệu Quả Mana', set4: '+12% ST Ngũ Hành & +8 Tốc' },
  pha_quan: { name: 'Phá Quân', set2: '+10% Xuyên Giáp', set4: '+12% Công & +12% ST Kỹ Năng' },
  truong_sinh: { name: 'Trường Sinh', set2: '+14% Hồi Máu & Khiên', set4: '+15% HP & +12% Kháng Bạo' },
}

export const RUNE_STAT_LABELS: Record<RuneStatKind, string> = {
  hp_pct: 'HP',
  atk_pct: 'Công',
  def_pct: 'Thủ',
  speed_flat: 'Tốc Độ',
  crit_rate_pm: 'Tỷ Lệ Bạo',
  crit_dmg_pm: 'ST Bạo',
  armor_pierce_pm: 'Xuyên Giáp',
  lifesteal_pm: 'Hút Máu',
  heal_shield_pm: 'Hồi/Khiên',
  thorns_pm: 'Phản Đòn',
  mana_eff_pm: 'Hiệu Quả Mana',
}

export function formatRuneStatValue(stat: RuneStatKind, value: number): string {
  if (stat === 'speed_flat') return `+${value}`
  return `+${(value / 10).toFixed(1).replace(/\.0$/, '')}%`
}
