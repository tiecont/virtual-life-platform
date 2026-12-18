export const labels = {
  sword_strike: 'Đánh thường',
  elemental_cast: 'Chiêu hệ',
  rage_skill: 'Nộ',
  card_cast: 'Ultimate',
  guard_buff: 'Phòng thủ',
};
export type Strike = keyof typeof labels;
export type Joint = { at: number; angle: number; x: number; y: number };
export type Cue = {
  soundSlot?: string;
  sound?: number;
  soundAt?: number;
  flash?: number;
  joints?: Record<string, Joint>;
  tint: string;
  effect: string | null;
} & Record<'focus' | 'load' | 'release' | 'recover' | 'settle' | 'opacity' | 'linger' | 'shake', number>;
export type Profile = Record<Strike, Cue> & { idle: number };
export type BoardImpact = {
  shape: string;
  anchor: string;
  mode: string;
  focus_gem: string;
  radius: number;
  count: number;
  bonus_per_gem: number;
};
export type SkillChoreographySummary = {
  deliveryMode: 'dash' | 'wave' | 'field';
  motif: string;
  trajectory: string;
  impactArchetype: string;
  salvoCount: number;
  scaleMul: number;
};
export type BespokeBadgeInfo = {
  stance?: string;
  facingInArt?: string;
  satCount: number;
  motif?: string;
  atmosphereKind?: string;
  hasRankPreviewUltimate?: boolean;
  previewMotif?: string;
  previewAtmosphereKind?: string;
  skills?: {
    basic?: SkillChoreographySummary | null;
    elemental?: SkillChoreographySummary | null;
    rage?: SkillChoreographySummary | null;
    ultimate?: SkillChoreographySummary | null;
  };
};
export type Pet = {
  id: string;
  name: string;
  rank?: string;
  tier?: string;
  element: string;
  form: number | null;
  rig_archetype: string;
  evolves_from: string | null;
  combat_role?: string;
  max_hp?: number;
  atk?: number;
  def?: number;
  speed?: number;
  max_shield?: number;
  max_mana?: number;
  max_rage?: number;
  max_elemental_charge?: number;
  normal_atk_pm?: number;
  elemental_atk_pm?: number;
  skill_power_pm?: number;
  def_efficiency_pm?: number;
  armor_pierce_pm?: number;
  crit_rate_pm?: number;
  crit_dmg_pm?: number;
  crit_resist_pm?: number;
  lifesteal_pm?: number;
  heal_shield_pm?: number;
  thorns_pm?: number;
  mana_efficiency_pm?: number;
  rage_efficiency_pm?: number;
  board_yield_pm?: number;
  no_heal?: boolean;
};
export type CardEntry = {
  id: string;
  name?: string;
  owner_pet_id?: string;
  pet_rank?: string;
  pet_form?: number;
  description: string;
  effect: { type: string };
  board_impact?: BoardImpact | null;
  ultimate_rule?: { kind: string; [key: string]: unknown } | null;
  cinema_style?: string | null;
  atk_scale_pm?: number;
  armor_pierce_pm?: number;
  heal_max_hp_pm?: number;
  bypass_shield?: boolean;
};
export type RageSkillEntry = {
  id: string;
  name?: string;
  description?: string;
  effect: { type: string };
  board_impact?: BoardImpact | null;
  atk_scale_pm?: number;
  armor_pierce_pm?: number;
  heal_max_hp_pm?: number;
  bypass_shield?: boolean;
};
export type PassiveEntry = {
  id: string;
  name?: string;
  description?: string;
  effect?: { type: string };
};
export type Body = {
  catalog: {
    pets_file: { pets: Pet[] };
    cards_file: {
      cards: CardEntry[];
    };
    loadouts_file: {
      loadouts: { pet_id: string; rage_skill_id: string; passive_id: string; ultimate_card_id?: string | null }[];
    };
    skills_file: { rage_skills: RageSkillEntry[]; passives: PassiveEntry[] };
    progression_file: Record<string, unknown>;
    campaigns_file: Record<string, unknown>;
  };
  profiles: Record<string, Profile>;
  timing: Record<string, Record<string, unknown>>;
  defaults: Record<string, string>;
  board: string;
  frames: Record<string, string | null>;
};
export type Workspace = {
  soundSlots?: string[];
  revision: number;
  published: number | null;
  body: Body | null;
  baseline?: Body | null;
  assets: { type: string; key: string; version: string; portrait?: string | null }[] | null;
  history: { id: number; actor: string; action: string; created_at: string }[] | null;
};
export const stages = {
  focus: 'Lấy đà',
  load: 'Tích lực',
  release: 'Ra đòn',
  recover: 'Thu đòn',
  settle: 'Về tư thế',
  opacity: 'Độ sáng',
  linger: 'Dư ảnh',
  shake: 'Rung màn hình',
};
export const groups: Record<string, string> = {
  playback: 'Tốc độ',
  swap: 'Đổi ngọc',
  match_clear: 'Ăn ngọc',
  board_refill: 'Rơi ngọc',
  cascade: 'Liên kích',
  turn: 'Đổi lượt',
  impact: 'Va chạm',
  pet_idle: 'Nhịp thở',
  pet_action: 'Ra đòn',
  card_cutin: 'Thẻ bài',
  audio: 'Âm thanh',
  energy_orb: 'Tài nguyên',
  gem_transform: 'Đổi loại ngọc',
  resource_drain: 'Hút năng lượng',
  deadlock: 'Xáo bàn',
};
export const tabs = ['Chuyển động', 'Timing', 'Catalog', 'Tài nguyên', 'Lịch sử'];

export type Clip = {
  frames: number;
  wind: number;
  release?: number;
  contact: number;
  kind?: 'body' | 'dash' | 'wave' | 'field';
};
export type Rig = { joints: string[]; fps: number; clips: Record<Strike, Clip> };
export type Result = {
  seed: number;
  hash: string;
  changes: number;
  transforms: number;
  fps: number;
  sides: Record<string, number>[];
  statuses: string[];
};
export function differences(a: unknown, b: unknown, path = '', out: string[] = []) {
  if (a === b) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      differences(Reflect.get(a, key), Reflect.get(b, key), path ? path + ' / ' + key : key, out);
    }
  } else {
    const display = (value: unknown) =>
      value == null ? '—' : typeof value === 'object' ? JSON.stringify(value).slice(0, 120) : String(value);
    out.push(path + ' · ' + display(a) + ' → ' + display(b));
  }
  return out;
}
