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
] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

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
