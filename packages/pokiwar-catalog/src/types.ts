export const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth'] as const;
export type Element = (typeof ELEMENTS)[number];

export const PET_TIERS = ['basic', 's', 'mega'] as const;
export type PetTier = (typeof PET_TIERS)[number];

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
  tier: PetTier;
  rank: string;
  form: number | null;
  progression_type: 'evolvable' | 'fixed_legendary';
  studio_key?: string;
  evolution_line: string;
  evolves_from: string | null;
  rig_archetype: RigArchetype;
  vfx_profile: string;
  native_facing?: 'left' | 'right';
  fixed_legendary?: boolean;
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
  pet_tier: PetTier;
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
  recommended_tier: PetTier;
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
  from_form: number;
  to_form: number;
  min_pet_level: number;
  element_stones: number;
  spirit_essence: number;
  guardian_soul: number;
  pet_shards: number;
  beri_cost: number;
}

export type DuplicateShardConversion = Record<PetTier, number>;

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
  pet_tier: PetTier | null;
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
  rageBoardShape: BoardPatternShape;
  rageFocusGem: GemKind;
  ultimateCard: BespokeGameplayUltimateCard | null;
}

export interface BespokePetEntry {
  petId: string;
  evolutionLine: string;
  formIndex: number;
  visualAudit: string;
  rig: BespokeRigSpec;
  vfx: {
    basic: TierActionSpec;
    elemental: TierActionSpec;
    rage: TierActionSpec;
    ultimate: UltimateGrandFinaleSpec | null;
  };
  gameplay: BespokeGameplaySpec;
}

export interface BespokeChoreographyFile {
  schema_version: '1.0.0';
  entries: BespokePetEntry[];
}
