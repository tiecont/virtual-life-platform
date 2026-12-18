export const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth'] as const;
export type Element = (typeof ELEMENTS)[number];

export const PET_RANKS = [
  'D',
  'C',
  'B',
  'A',
  'S',
  'legendary',
  'mega',
  'mega_s',
  'galaxy',
  'titan',
  'ancient',
] as const;
export type PetRank = (typeof PET_RANKS)[number];

export const SUB_S_RANKS = ['D', 'C', 'B', 'A'] as const;
export type SubSPetRank = (typeof SUB_S_RANKS)[number];

export const S_PLUS_RANKS = [
  'S',
  'legendary',
  'mega',
  'mega_s',
  'galaxy',
  'titan',
  'ancient',
] as const;
export type SPlusPetRank = (typeof S_PLUS_RANKS)[number];

export const PET_FORMS = [1, 2, 3] as const;
export type PetForm = (typeof PET_FORMS)[number];

export const ATMOSPHERE_ALLOWANCES = [
  'none',
  'focal',
  'horizon',
  'field',
  'dome',
  'cosmic',
  'seismic',
  'sacred',
] as const;
export type AtmosphereAllowance = (typeof ATMOSPHERE_ALLOWANCES)[number];

export interface RankFormStatBand {
  hp: readonly [number, number];
  atk: readonly [number, number];
  def: readonly [number, number];
  speed: readonly [number, number];
  shield: readonly [number, number];
}

export interface RankUltimateBudget {
  mana: readonly [number, number];
  cooldown: readonly [number, number];
  boardGems: readonly [number, number];
}

export interface RankProfile {
  rank: PetRank;
  order: number;
  labelVi: string;
  shortLabel: string;
  frameKey: string;
  frameStyleVi: string;
  accentHex: string;
  borderHex: string;
  hasUltimate: boolean;
  ultimateBudget: RankUltimateBudget | null;
  evolutionCostPm: number;
  duplicateShards: number;
  statBands: Record<PetForm, RankFormStatBand>;
  vfxScale: number;
  shakeMul: number;
  dimAlpha: number;
  hitstopMs: number;
  atmosphereAllowance: AtmosphereAllowance;
}

export const RANK_PROFILES: Record<PetRank, RankProfile> = {
  D: {
    rank: 'D',
    order: 0,
    labelVi: 'Hạng D — Sơ Sinh',
    shortLabel: 'D',
    frameKey: 'frame_rank_d_slate',
    frameStyleVi: 'Khung Đá Mộc Thô',
    accentHex: '#94A3B8',
    borderHex: '#64748B',
    hasUltimate: false,
    ultimateBudget: null,
    evolutionCostPm: 600,
    duplicateShards: 8,
    statBands: {
      1: { hp: [880, 960], atk: [44, 49], def: [26, 30], speed: [88, 94], shield: [290, 330] },
      2: { hp: [1020, 1110], atk: [51, 56], def: [31, 35], speed: [95, 101], shield: [340, 385] },
      3: { hp: [1180, 1280], atk: [59, 65], def: [36, 41], speed: [102, 108], shield: [395, 445] },
    },
    vfxScale: 0.72,
    shakeMul: 0.25,
    dimAlpha: 0,
    hitstopMs: 40,
    atmosphereAllowance: 'none',
  },
  C: {
    rank: 'C',
    order: 1,
    labelVi: 'Hạng C — Tinh Nhuệ',
    shortLabel: 'C',
    frameKey: 'frame_rank_c_bronze',
    frameStyleVi: 'Khung Đồng Chạm',
    accentHex: '#34D399',
    borderHex: '#059669',
    hasUltimate: false,
    ultimateBudget: null,
    evolutionCostPm: 800,
    duplicateShards: 10,
    statBands: {
      1: { hp: [990, 1080], atk: [50, 55], def: [31, 35], speed: [92, 98], shield: [335, 380] },
      2: { hp: [1150, 1250], atk: [58, 64], def: [36, 41], speed: [99, 105], shield: [390, 440] },
      3: { hp: [1330, 1440], atk: [67, 73], def: [42, 47], speed: [106, 112], shield: [450, 505] },
    },
    vfxScale: 0.8,
    shakeMul: 0.35,
    dimAlpha: 0,
    hitstopMs: 48,
    atmosphereAllowance: 'none',
  },
  B: {
    rank: 'B',
    order: 2,
    labelVi: 'Hạng B — Dũng Sĩ',
    shortLabel: 'B',
    frameKey: 'frame_rank_b_cobalt',
    frameStyleVi: 'Khung Thép Lam',
    accentHex: '#38BDF8',
    borderHex: '#0284C7',
    hasUltimate: false,
    ultimateBudget: null,
    evolutionCostPm: 1000,
    duplicateShards: 12,
    statBands: {
      1: { hp: [1110, 1210], atk: [56, 62], def: [36, 41], speed: [96, 103], shield: [385, 435] },
      2: { hp: [1290, 1400], atk: [65, 72], def: [42, 47], speed: [104, 110], shield: [445, 500] },
      3: { hp: [1490, 1620], atk: [75, 83], def: [48, 54], speed: [111, 117], shield: [515, 575] },
    },
    vfxScale: 0.88,
    shakeMul: 0.5,
    dimAlpha: 0,
    hitstopMs: 56,
    atmosphereAllowance: 'none',
  },
  A: {
    rank: 'A',
    order: 3,
    labelVi: 'Hạng A — Hào Kiệt',
    shortLabel: 'A',
    frameKey: 'frame_rank_a_amethyst',
    frameStyleVi: 'Khung Bạch Ngân Khảm Ngọc',
    accentHex: '#C084FC',
    borderHex: '#9333EA',
    hasUltimate: false,
    ultimateBudget: null,
    evolutionCostPm: 1250,
    duplicateShards: 15,
    statBands: {
      1: { hp: [1250, 1370], atk: [63, 70], def: [42, 47], speed: [100, 107], shield: [440, 495] },
      2: { hp: [1460, 1590], atk: [74, 82], def: [48, 54], speed: [108, 115], shield: [510, 570] },
      3: { hp: [1690, 1840], atk: [85, 94], def: [55, 62], speed: [116, 123], shield: [585, 655] },
    },
    vfxScale: 0.96,
    shakeMul: 0.65,
    dimAlpha: 0.08,
    hitstopMs: 66,
    atmosphereAllowance: 'none',
  },
  S: {
    rank: 'S',
    order: 4,
    labelVi: 'Hạng S — Thánh Thú',
    shortLabel: 'S',
    frameKey: 'frame_rank_s_gold',
    frameStyleVi: 'Khung Hoàng Kim Huy Hiệu',
    accentHex: '#FACC15',
    borderHex: '#CA8A04',
    hasUltimate: true,
    ultimateBudget: { mana: [35, 42], cooldown: [3, 4], boardGems: [4, 6] },
    evolutionCostPm: 1600,
    duplicateShards: 25,
    statBands: {
      1: { hp: [1420, 1550], atk: [72, 80], def: [48, 54], speed: [105, 112], shield: [505, 565] },
      2: { hp: [1660, 1810], atk: [84, 93], def: [55, 62], speed: [113, 120], shield: [585, 655] },
      3: { hp: [1920, 2090], atk: [97, 107], def: [63, 71], speed: [121, 128], shield: [675, 755] },
    },
    vfxScale: 1.05,
    shakeMul: 0.82,
    dimAlpha: 0.28,
    hitstopMs: 80,
    atmosphereAllowance: 'focal',
  },
  legendary: {
    rank: 'legendary',
    order: 5,
    labelVi: 'Huyền Thoại — Truyền Thuyết',
    shortLabel: 'Huyền Thoại',
    frameKey: 'frame_rank_legendary_amber',
    frameStyleVi: 'Khung Hổ Phách Thần Thoại',
    accentHex: '#FB923C',
    borderHex: '#EA580C',
    hasUltimate: true,
    ultimateBudget: { mana: [42, 46], cooldown: [3, 3], boardGems: [6, 8] },
    evolutionCostPm: 2000,
    duplicateShards: 35,
    statBands: {
      1: { hp: [1610, 1760], atk: [82, 91], def: [55, 62], speed: [110, 117], shield: [580, 650] },
      2: { hp: [1880, 2050], atk: [95, 106], def: [63, 71], speed: [118, 125], shield: [670, 750] },
      3: { hp: [2180, 2370], atk: [110, 122], def: [72, 81], speed: [126, 133], shield: [775, 865] },
    },
    vfxScale: 1.12,
    shakeMul: 0.94,
    dimAlpha: 0.4,
    hitstopMs: 92,
    atmosphereAllowance: 'horizon',
  },
  mega: {
    rank: 'mega',
    order: 6,
    labelVi: 'Mega — Siêu Tiến Hóa',
    shortLabel: 'Mega',
    frameKey: 'frame_rank_mega_platinum',
    frameStyleVi: 'Khung Bạch Kim Kiếm Giáp',
    accentHex: '#F43F5E',
    borderHex: '#E11D48',
    hasUltimate: true,
    ultimateBudget: { mana: [45, 50], cooldown: [3, 3], boardGems: [8, 10] },
    evolutionCostPm: 2500,
    duplicateShards: 45,
    statBands: {
      1: { hp: [1830, 2000], atk: [93, 103], def: [63, 71], speed: [115, 122], shield: [665, 745] },
      2: { hp: [2140, 2330], atk: [108, 120], def: [72, 81], speed: [123, 130], shield: [770, 860] },
      3: { hp: [2480, 2700], atk: [125, 139], def: [82, 92], speed: [131, 138], shield: [890, 995] },
    },
    vfxScale: 1.18,
    shakeMul: 1.05,
    dimAlpha: 0.5,
    hitstopMs: 102,
    atmosphereAllowance: 'field',
  },
  mega_s: {
    rank: 'mega_s',
    order: 7,
    labelVi: 'Mega S — Siêu Thánh',
    shortLabel: 'Mega S',
    frameKey: 'frame_rank_mega_s_astral',
    frameStyleVi: 'Khung Lụa Tinh Tú Bạch Kim',
    accentHex: '#E879F9',
    borderHex: '#C026D3',
    hasUltimate: true,
    ultimateBudget: { mana: [48, 54], cooldown: [3, 4], boardGems: [10, 12] },
    evolutionCostPm: 3000,
    duplicateShards: 55,
    statBands: {
      1: { hp: [2080, 2270], atk: [106, 118], def: [72, 81], speed: [120, 127], shield: [765, 855] },
      2: { hp: [2430, 2650], atk: [123, 137], def: [82, 92], speed: [128, 135], shield: [885, 990] },
      3: { hp: [2820, 3070], atk: [142, 158], def: [93, 105], speed: [136, 143], shield: [1020, 1140] },
    },
    vfxScale: 1.24,
    shakeMul: 1.15,
    dimAlpha: 0.58,
    hitstopMs: 112,
    atmosphereAllowance: 'dome',
  },
  galaxy: {
    rank: 'galaxy',
    order: 8,
    labelVi: 'Thiên Hà — Galaxy',
    shortLabel: 'Galaxy',
    frameKey: 'frame_rank_galaxy_nebula',
    frameStyleVi: 'Khung Tinh Vân Vũ Trụ',
    accentHex: '#60A5FA',
    borderHex: '#2563EB',
    hasUltimate: true,
    ultimateBudget: { mana: [52, 58], cooldown: [3, 4], boardGems: [12, 14] },
    evolutionCostPm: 3800,
    duplicateShards: 70,
    statBands: {
      1: { hp: [2370, 2590], atk: [121, 134], def: [82, 92], speed: [125, 132], shield: [880, 985] },
      2: { hp: [2770, 3020], atk: [140, 156], def: [93, 105], speed: [133, 140], shield: [1015, 1135] },
      3: { hp: [3210, 3500], atk: [162, 180], def: [106, 119], speed: [141, 148], shield: [1170, 1310] },
    },
    vfxScale: 1.32,
    shakeMul: 1.26,
    dimAlpha: 0.68,
    hitstopMs: 122,
    atmosphereAllowance: 'cosmic',
  },
  titan: {
    rank: 'titan',
    order: 9,
    labelVi: 'Khổng Lồ — Titan',
    shortLabel: 'Titan',
    frameKey: 'frame_rank_titan_reactor',
    frameStyleVi: 'Khung Lò Phản Ứng Titan',
    accentHex: '#22D3EE',
    borderHex: '#0891B2',
    hasUltimate: true,
    ultimateBudget: { mana: [56, 62], cooldown: [4, 4], boardGems: [14, 15] },
    evolutionCostPm: 4600,
    duplicateShards: 85,
    statBands: {
      1: { hp: [2700, 2950], atk: [138, 153], def: [93, 105], speed: [130, 137], shield: [1010, 1130] },
      2: { hp: [3150, 3440], atk: [160, 178], def: [106, 119], speed: [138, 145], shield: [1165, 1305] },
      3: { hp: [3650, 3980], atk: [185, 206], def: [120, 135], speed: [146, 153], shield: [1345, 1505] },
    },
    vfxScale: 1.38,
    shakeMul: 1.38,
    dimAlpha: 0.74,
    hitstopMs: 132,
    atmosphereAllowance: 'seismic',
  },
  ancient: {
    rank: 'ancient',
    order: 10,
    labelVi: 'Cổ Đại — Ancient',
    shortLabel: 'Ancient',
    frameKey: 'frame_rank_ancient_mandala',
    frameStyleVi: 'Khung Thánh Ấn Cổ Đại Mandala',
    accentHex: '#FEF08A',
    borderHex: '#D97706',
    hasUltimate: true,
    ultimateBudget: { mana: [60, 65], cooldown: [4, 4], boardGems: [15, 16] },
    evolutionCostPm: 5500,
    duplicateShards: 100,
    statBands: {
      1: { hp: [3080, 3360], atk: [158, 175], def: [106, 119], speed: [135, 142], shield: [1160, 1300] },
      2: { hp: [3600, 3930], atk: [183, 203], def: [120, 135], speed: [143, 150], shield: [1340, 1500] },
      3: { hp: [4180, 4560], atk: [212, 236], def: [136, 153], speed: [151, 158], shield: [1545, 1730] },
    },
    vfxScale: 1.46,
    shakeMul: 1.5,
    dimAlpha: 0.82,
    hitstopMs: 145,
    atmosphereAllowance: 'sacred',
  },
};

export function isPetRank(value: unknown): value is PetRank {
  return typeof value === 'string' && (PET_RANKS as readonly string[]).includes(value);
}

export function isSubSRank(rank: PetRank): rank is SubSPetRank {
  return (SUB_S_RANKS as readonly string[]).includes(rank);
}

export function isSPlusRank(rank: PetRank): rank is SPlusPetRank {
  return (S_PLUS_RANKS as readonly string[]).includes(rank);
}

export function isPetForm(value: unknown): value is PetForm {
  return value === 1 || value === 2 || value === 3;
}

export function getRankIndex(rank: PetRank): number {
  return RANK_PROFILES[rank].order;
}

export const RIG_ARCHETYPES = ['walker', 'flyer'] as const;
export type RigArchetype = (typeof RIG_ARCHETYPES)[number];

export const GEM_KINDS = ['sword', 'shield', 'mana', 'rage', 'elemental'] as const;
export type GemKind = (typeof GEM_KINDS)[number];

export const STATUS_KINDS = [
  'burn',
  'poison',
  'shield_regen',
  'atk_up',
  'def_up',
  'damage_reduction',
  'hp_regen',
  'crit_up',
  'thorns',
  'undying',
  'armor_break',
  'weaken',
  'grievous_wounds',
  'silence',
] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

export const COMBAT_ROLES = [
  'vanguard',
  'striker',
  'assassin',
  'arcanist',
  'controller',
  'warden',
  'vampiric',
  'juggernaut',
] as const;
export type CombatRole = (typeof COMBAT_ROLES)[number];

export const BOARD_PATTERN_SHAPES = [
  'row_sweep',
  'col_pierce',
  'cross_plus',
  'x_slash',
  'slash_main',
  'slash_anti',
  'diamond_burst',
  'square_crater',
  'hollow_ring',
  'v_chevron',
  'caret_fang',
  'corner_sigils',
  'border_vortex',
  'checker_web',
  'spiral_coil',
  'meteor_rain',
  'starburst8',
  'gem_hunt',
] as const;
export type BoardPatternShape = (typeof BOARD_PATTERN_SHAPES)[number];

export const BOARD_PATTERN_ANCHORS = [
  'center',
  'richest_gem',
  'richest_attack',
  'top_sky',
  'bottom_earth',
  'caster_flank',
  'enemy_flank',
] as const;
export type BoardPatternAnchor = (typeof BOARD_PATTERN_ANCHORS)[number];

export const BOARD_PATTERN_MODES = [
  'devour',
  'devour_focus',
  'transmute',
  'devour_and_seed',
  'siphon_devour',
] as const;
export type BoardPatternMode = (typeof BOARD_PATTERN_MODES)[number];

export interface BoardImpact {
  shape: BoardPatternShape;
  anchor: BoardPatternAnchor;
  mode: BoardPatternMode;
  focus_gem: GemKind;
  radius: number;
  count: number;
  bonus_per_gem: number;
}

export const ULTIMATE_RULE_KINDS = [
  'auto_pattern',
  'auto_gem_hunt',
  'select_row',
  'select_col',
  'select_zone',
  'inner_qi_stance',
  'runic_gem_bounty',
  'astral_seal',
] as const;
export type UltimateRuleKind = (typeof ULTIMATE_RULE_KINDS)[number];

export const ULTIMATE_CINEMA_STYLES = [
  'apocalypse_meteor_rain',
  'megiddo_water_lasers',
  'crescendo_multi_laser',
  'gate_of_blades',
  'dimensional_judgment_cut',
  'nine_heavens_thunder_cage',
  'abyssal_leviathan_maelstrom',
  'worldtree_thorn_supernova',
  'eclipse_singularity',
  'tectonic_cataclysm_spires',
  'phantom_clone_blitz',
  'seraphim_prism_pillar',
] as const;
export type UltimateCinemaStyle = (typeof ULTIMATE_CINEMA_STYLES)[number];

export type UltimateRule =
  | { kind: 'auto_pattern' }
  | { kind: 'auto_gem_hunt' }
  | { kind: 'select_row' }
  | { kind: 'select_col' }
  | { kind: 'select_zone' }
  | {
      kind: 'inner_qi_stance';
      favored_gem: GemKind;
      alt_gem: GemKind;
      stacks_needed: number;
      atk_per_gem_pm: number;
      charge_boost_pm: number;
      finisher_atk_pm: number;
      finisher_pierce_pm: number;
      finisher_status?: StatusInstance | null;
      duration_turns: number;
    }
  | {
      kind: 'runic_gem_bounty';
      favored_gem: GemKind;
      alt_gem: GemKind;
      stacks_needed: number;
      atk_per_gem_pm: number;
      shield_per_gem: number;
      follow_up_atk_pm: number;
      finisher_atk_pm: number;
      duration_turns: number;
    }
  | {
      kind: 'astral_seal';
      favored_gem: GemKind;
      stacks_needed: number;
      amplify_per_gem_pm: number;
      base_finisher_atk_pm: number;
      finisher_pierce_pm: number;
      finisher_status?: StatusInstance | null;
      countdown_turns: number;
    };

export interface PetCatalogEntry {
  id: string;
  name: string;
  element: Element;
  rank: PetRank;
  form: PetForm;
  progression_type: 'evolvable';
  studio_key?: string;
  evolution_line: string;
  evolves_from: string | null;
  rig_archetype: RigArchetype;
  vfx_profile: string;
  native_facing?: 'left' | 'right';
  max_hp: number;
  atk: number;
  def: number;
  speed: number;
  max_shield: number;
  max_mana: number;
  max_rage: number;
  max_elemental_charge: number;
  combat_role?: CombatRole;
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
}

export interface PetsFile {
  schema_version: number;
  pets: PetCatalogEntry[];
}

export interface CardCost {
  mana: number;
  rage: number;
  elemental_charge: number;
}

export interface StatusInstance {
  kind: StatusKind;
  magnitude_pm: number;
  remaining_turns: number;
}

export type CardEffectSpec =
  | {
      type: 'board_surge';
      base: number;
      per_elemental: number;
      target_status: StatusInstance | null;
    }
  | {
      type: 'guard_buff';
      shield: number;
      self_status: StatusInstance;
    }
  | {
      type: 'resource_drain';
      mana_limit: number;
      rage_limit: number;
      transfer_pm: number;
    }
  | {
      type: 'gem_transform';
      from_gem: GemKind;
      to_gem: GemKind;
    }
  | {
      type: 'power_strike';
      base: number;
      self_status: StatusInstance | null;
      target_status: StatusInstance | null;
    };

export interface CardCatalogEntry {
  id: string;
  name: string;
  element: Element | null;
  owner_pet_id: string;
  pet_rank: SPlusPetRank;
  pet_form: PetForm;
  description: string;
  cost: CardCost;
  cooldown: number;
  ends_turn: boolean;
  effect: CardEffectSpec;
  board_impact?: BoardImpact | null;
  ultimate_rule?: UltimateRule | null;
  cinema_style?: UltimateCinemaStyle | null;
  atk_scale_pm?: number | null;
  armor_pierce_pm?: number | null;
  heal_max_hp_pm?: number | null;
  bypass_shield?: boolean | null;
}

export interface CardsFile {
  schema_version: number;
  cards: CardCatalogEntry[];
}

export type PassiveEffectSpec =
  | {
      type: 'turn_start_shield';
      amount: number;
    }
  | {
      type: 'turn_start_resource';
      mana: number;
      rage: number;
      elemental_charge: number;
    }
  | {
      type: 'elemental_mastery';
      bonus_pm: number;
    }
  | {
      type: 'damage_mitigation';
      reduction_pm: number;
    }
  | {
      type: 'low_hp_fury';
      threshold_pm: number;
      bonus_pm: number;
    }
  | {
      type: 'on_elemental_hit_status';
      status: StatusInstance;
    }
  | {
      type: 'crit_mastery';
      crit_rate_pm: number;
      crit_dmg_pm: number;
    }
  | {
      type: 'vampiric_soul';
      lifesteal_pm: number;
      low_hp_bonus_pm: number;
    }
  | {
      type: 'bastion_reflect';
      start_shield: number;
      thorns_pm: number;
    }
  | {
      type: 'arcane_harvest';
      mana_bonus: number;
      heal_on_cascade: number;
    };

export interface PassiveCatalogEntry {
  id: string;
  name: string;
  element: Element;
  description: string;
  effect: PassiveEffectSpec;
}

export interface RageSkillCatalogEntry {
  id: string;
  name: string;
  element: Element;
  description: string;
  rage_cost: number;
  ends_turn: boolean;
  effect: CardEffectSpec;
  board_impact?: BoardImpact | null;
  atk_scale_pm?: number | null;
  armor_pierce_pm?: number | null;
  heal_max_hp_pm?: number | null;
  bypass_shield?: boolean | null;
}

export interface SkillsFile {
  schema_version: number;
  passives: PassiveCatalogEntry[];
  rage_skills: RageSkillCatalogEntry[];
}

export interface LoadoutCatalogEntry {
  pet_id: string;
  element: Element;
  passive_id: string;
  rage_skill_id: string;
  ultimate_card_id: string | null;
}

export interface LoadoutsFile {
  schema_version: number;
  loadouts: LoadoutCatalogEntry[];
}

export const STAGE_KINDS = ['pet', 'boss'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];

export interface CampaignRegion {
  id: string;
  order: number;
  name: string;
  recommended_rank: PetRank;
  recommended_form: PetForm;
  description: string;
}

export interface ElementStoneReward {
  element: Element;
  amount: number;
}

export interface CaptureOrbRewards {
  tier1: number;
  tier2: number;
  tier3: number;
}

export interface StageRewards {
  beri: number;
  exp: number;
  element_stones: ElementStoneReward;
  spirit_essence: number;
  guardian_soul: number;
  capture_orbs: CaptureOrbRewards;
}

export interface CampaignStage {
  id: string;
  region_id: string;
  order: number;
  name: string;
  stage_kind: StageKind;
  enemy_pet_id: string;
  enemy_level: number;
  required_wins: number;
  unlock_after_stage_id: string | null;
  milestone_pet_id: string;
  per_win_rewards: StageRewards;
}

export interface CampaignsFile {
  schema_version: number;
  regions: CampaignRegion[];
  stages: CampaignStage[];
}

export interface PetLevelEntry {
  level: number;
  exp_to_next: number;
  beri_to_next: number;
  hp_bonus_pm: number;
  atk_bonus_pm: number;
  def_bonus_pm: number;
  speed_bonus_pm: number;
}

export interface EvolutionRecipe {
  from_form: 1 | 2;
  to_form: 2 | 3;
  min_pet_level: number;
  element_stones: number;
  spirit_essence: number;
  guardian_soul: number;
  pet_shards: number;
  beri_cost: number;
}

export type RankEvolutionCostPm = Record<PetRank, number>;
export type DuplicateShardConversion = Record<PetRank, number>;

export const ORB_REWARD_KINDS = [
  'pet',
  'pet_shard',
  'element_stone',
  'spirit_essence',
  'guardian_soul',
  'beri',
] as const;
export type OrbRewardKind = (typeof ORB_REWARD_KINDS)[number];

export interface CaptureOrbDropEntry {
  reward_kind: OrbRewardKind;
  pet_rank: PetRank | null;
  amount: number;
  weight_pm: number;
  label: string;
}

export interface CaptureOrbConfig {
  tier: 1 | 2 | 3;
  id: string;
  name: string;
  beri_open_cost: number;
  drop_table: CaptureOrbDropEntry[];
}

export interface ProgressionFile {
  schema_version: number;
  max_level: number;
  levels: PetLevelEntry[];
  evolutions: EvolutionRecipe[];
  rank_evolution_cost_pm: RankEvolutionCostPm;
  duplicate_shard_conversion: DuplicateShardConversion;
  capture_orbs: CaptureOrbConfig[];
}

export interface CatalogBundle {
  petsFile: PetsFile;
  cardsFile: CardsFile;
  skillsFile: SkillsFile;
  loadoutsFile: LoadoutsFile;
  campaignsFile: CampaignsFile;
  progressionFile: ProgressionFile;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export const DETACHED_PART_BEHAVIORS = [
  'orbit_cannon',
  'hover_companion',
  'orbit_sigils',
  'floating_mantle',
] as const;
export type DetachedPartBehavior = (typeof DETACHED_PART_BEHAVIORS)[number];

export interface DetachedPartSpec {
  id: string;
  box: [number, number, number, number];
  anchor: [number, number];
  behavior: DetachedPartBehavior;
  phaseOffset?: number;
}

export const BESPOKE_STANCES = [
  'biped_blade',
  'biped_polearm',
  'biped_staff_mage',
  'biped_brawler',
  'quadruped_pounce',
  'quadruped_colossus',
  'quadruped_gallop',
  'winged_predator',
  'winged_seraph',
  'floating_spirit',
  'floating_construct',
  'serpentine_siren',
  'rider_cavalry',
  'companion_summoner',
] as const;
export type BespokeStance = (typeof BESPOKE_STANCES)[number];

export const WEAPON_PROP_MOTIFS = [
  'obsidian_crescent_blade',
  'royal_runesword',
  'cyber_floating_blades',
  'yin_yang_dragon_cannons',
  'ruyi_jingu_staff',
  'crystal_tarot_cards',
  'rhombus_prism_sigils',
  'twin_cavalry_lances',
  'imperial_tassel_spear',
  'jade_tonfa_blades',
  'blazing_dragon_fist',
  'amethyst_crystal_spires',
  'sapphire_spider_web',
  'void_eclipse_feathers',
  'golden_soul_chains',
  'gothic_ribbon_phantom',
  'yeti_chained_glacier',
  'nine_tail_frost_fox',
  'starlight_ice_scepter',
  'prismatic_unicorn_horn',
  'siren_tidal_symphony',
  'crescent_moon_starfall',
  'solar_phoenix_wings',
  'abyssal_imp_trident',
  'fern_razor_vines',
  'royal_blossom_mandala',
  'mecha_pincer_railgun',
  'tectonic_horn_monolith',
  'celestial_star_lance',
] as const;
export type WeaponPropMotif = (typeof WEAPON_PROP_MOTIFS)[number];

export const TRAJECTORY_PATTERNS = [
  'melee_arc_cleave',
  'polearm_pierce_rush',
  'multi_fan_salvo',
  'orbital_converge_beams',
  'sky_drop_colossus',
  'zigzag_phantom_blitz',
  'ground_erupting_wave',
  'refracting_lens_matrix',
  'escalating_cannon_barrage',
  'whirlpool_spiral_surge',
  'clockwork_card_arena',
  'chain_bind_detonation',
] as const;
export type TrajectoryPattern = (typeof TRAJECTORY_PATTERNS)[number];

export const ATMOSPHERE_KINDS = [
  'clockwork_chronosphere',
  'yin_yang_eclipse',
  'heavens_cloud_palace',
  'abyssal_void_eye',
  'crystalline_spider_cathedral',
  'aurora_prism_firmament',
  'nine_tail_blizzard_moon',
  'deep_sea_siren_sanctuary',
  'molten_hellfire_rift',
  'cyber_orbital_grid',
  'ancient_worldtree_canopy',
  'golden_imperial_throne',
] as const;
export type AtmosphereKind = (typeof ATMOSPHERE_KINDS)[number];

export const BESPOKE_ART_FACINGS = ['right', 'left', 'front'] as const;
export type BespokeArtFacing = (typeof BESPOKE_ART_FACINGS)[number];

export interface BespokeRigSpec {
  stance: BespokeStance;
  facingInArt: BespokeArtFacing;
  headAnchor: [number, number];
  chestCore: [number, number];
  weaponGrip: [number, number];
  weaponTip: [number, number];
  castEmitter: [number, number];
  tailTip?: [number, number] | null;
  wingLeftTip?: [number, number] | null;
  wingRightTip?: [number, number] | null;
  detachedParts?: DetachedPartSpec[] | null;
  idleHoverPx: number;
  idleBreathHz: number;
  windupLeanDeg: number;
  strikeArcDeg: number;
  leapHeightPx: number;
  dashGapPx: number;
  weaponSpinDeg: number;
}

export interface TierActionSpec {
  motif: WeaponPropMotif;
  trajectory: TrajectoryPattern;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  salvoCount: number;
  scaleMul: number;
  spinSpeed: number;
}

export interface UltimateGrandFinaleSpec extends TierActionSpec {
  skyBackdropTint: string;
  atmosphereKind: AtmosphereKind;
  climaxMotif: WeaponPropMotif;
  quakeMul: number;
}

export interface BespokeGameplayUltimateCard {
  nameVi: string;
  descVi: string;
  ruleKind: UltimateRuleKind;
  favoredGem: GemKind;
  altGem?: GemKind | null;
  boardShape?: BoardPatternShape | null;
  boardAnchor?: BoardPatternAnchor | null;
  boardMode?: BoardPatternMode | null;
  radius?: number | null;
  count?: number | null;
}

export interface BespokeGameplaySpec {
  passiveNameVi: string;
  passiveDescVi: string;
  rageNameVi: string;
  rageDescVi: string;
  rageBoardShape?: BoardPatternShape | null;
  rageFocusGem?: GemKind | null;
  ultimateCard: BespokeGameplayUltimateCard | null;
}

export interface BespokePetEntry {
  petId: string;
  evolutionLine: string;
  formIndex: PetForm;
  visualAudit: string;
  rig: BespokeRigSpec;
  vfx: {
    basic: TierActionSpec;
    elemental: TierActionSpec;
    rage: TierActionSpec;
    ultimate: UltimateGrandFinaleSpec | null;
  };
  /** Optional non-destructive Combat Studio Rank Feel preview (never used for Sub-S gameplay). */
  rankPreviewUltimate?: UltimateGrandFinaleSpec | null;
  gameplay: BespokeGameplaySpec;
}

export interface BespokeChoreographyFile {
  schema_version: '1.0.0';
  entries: BespokePetEntry[];
}
