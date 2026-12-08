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
  evolution_line: string;
  evolves_from: string | null;
  rig_archetype: RigArchetype;
  vfx_profile: string;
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
  cost: CardCost;
  cooldown: number;
  ends_turn: boolean;
  effect: CardEffectSpec;
}

export interface CardsFile {
  schema_version: number;
  cards: CardCatalogEntry[];
}

export interface LoadoutCatalogEntry {
  evolution_line: string;
  element: Element;
  card_ids: string[];
}

export interface LoadoutsFile {
  schema_version: number;
  loadouts: LoadoutCatalogEntry[];
}

export interface CatalogBundle {
  petsFile: PetsFile;
  cardsFile: CardsFile;
  loadoutsFile: LoadoutsFile;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}
