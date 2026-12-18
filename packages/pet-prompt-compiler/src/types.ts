import {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  PET_FORMS,
  PET_RANKS,
  RANK_VISUAL_TIERS,
  S_PLUS_RANKS,
  SUB_S_RANKS,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
  type PetBlueprintV33,
  type PetBlueprintV34,
  type PetConceptBrief,
  type PetElement,
  type PetForm,
  type PetRank,
  type PetTier,
  type RankVisualTierSpec,
  type SPlusPetRank,
  type SubSPetRank,
} from '@aetheria/asset-manifest-core';
import type { PetDesignTraitsSelection, PetTraitRegistry } from './traits';

export {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  PET_FORMS,
  PET_RANKS,
  RANK_VISUAL_TIERS,
  S_PLUS_RANKS,
  SUB_S_RANKS,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
  type PetForm,
  type PetRank,
  type RankVisualTierSpec,
  type SPlusPetRank,
  type SubSPetRank,
};

export const DESIGN_MATERIALS = [
  'crystal',
  'organic',
  'armored_metal',
  'pure_energy',
  'mecha',
  'shadow_cloth',
] as const;
export type DesignMaterial = (typeof DESIGN_MATERIALS)[number];

/** @deprecated Legacy SOP v3.2 collapsed axis. Prefer `entity_archetype` + `motion_rig`. */
export const BODY_PLANS = [
  'starter_critter',
  'agile_quadruped',
  'insectoid_armored',
  'celestial_humanoid',
  'xuanhuan_avatar',
  'mystic_puppeteer',
  'heavy_titan',
  'serpentine_dragon',
  'floating_entity',
  'duo_rider',
] as const;
/** @deprecated Legacy SOP v3.2 collapsed axis. Prefer `EntityArchetype` + `MotionRig`. */
export type BodyPlan = (typeof BODY_PLANS)[number];

export const SILHOUETTE_ANCHORS = [
  'oversized_weapon',
  'asymmetric_limb',
  'flowing_ribbons_tails',
  'orbiting_relics',
  'low_predator_coil',
  'spectral_vortex',
  'winged_majesty',
] as const;
export type SilhouetteAnchor = (typeof SILHOUETTE_ANCHORS)[number];

export const VIBE_TONES = [
  'fierce_agile',
  'regal_mystic',
  'ethereal_dreamy',
  'brutal_heavy',
  'mischievous_dark',
  'ancient_divine',
  'playful_bright',
] as const;
export type VibeTone = (typeof VIBE_TONES)[number];

export const POSE_ARCHETYPES = [
  'serene_drift',
  'gentle_grace',
  'perched_leisure',
  'sovereign_command',
  'mighty_surge',
  'dynamic_strike',
  'acrobatic_twist',
  'sacred_meditation',
  'predator_prowl',
  'colossus_guard',
] as const;
export type PoseArchetype = (typeof POSE_ARCHETYPES)[number];

export const EXPRESSION_STYLES = [
  'aloof_regal',
  'gentle_dreamy',
  'fierce_battle',
  'mischievous_smirk',
  'eyes_closed_serene',
  'divine_stoic',
] as const;
export type ExpressionStyle = (typeof EXPRESSION_STYLES)[number];

export const ANCHOR_FORMS = [
  // winged_majesty
  'wings_wide_spread',
  'wings_mantle_wrap',
  'wings_asymmetric_pair',
  'wings_floating_shards',
  // flowing_ribbons_tails
  'ribbons_s_curve',
  'ribbons_wide_fan',
  'ribbons_crown_arch',
  // orbiting_relics
  'relics_concentric_ring',
  'relics_blade_fan',
  'relics_hanging_chains',
  // oversized_weapon
  'weapon_back_cross',
  'weapon_planted_ground',
  'weapon_forward_sweep',
  // asymmetric_limb
  'limb_giant_scythe',
  'limb_colossal_gauntlet',
  'limb_spectral_arm',
  // low_predator_coil
  'coil_tight_ambush',
  'coil_serpent_spiral',
  'coil_pounce_arch',
  // spectral_vortex
  'vortex_rising_cyclone',
  'vortex_twin_streams',
  'vortex_crescent_surge',
] as const;
export type AnchorForm = (typeof ANCHOR_FORMS)[number];

export interface PetDesignAxes {
  element: PetElement;
  tier: PetTier;
  /** SOP v3.4 canonical 11-rank value (`D`..`ancient`), auto-derived from `tier` when omitted. */
  rank?: PetRank;
  /** SOP v3.4 evolutionary form (`1 | 2 | 3`), defaults to `1/2/3` for `common_1..3` or `3` for apex forms. */
  form?: PetForm;
  material: DesignMaterial;
  entity_archetype: EntityArchetype;
  motion_rig: MotionRig;
  cultural_motif: CulturalMotif[];
  composition_geometry: CompositionGeometry;
  silhouette_anchor: SilhouetteAnchor;
  anchor_form?: AnchorForm;
  vibe: VibeTone;
  pose_archetype?: PoseArchetype;
  expression?: ExpressionStyle;
  traits?: PetDesignTraitsSelection;
  seed: string;
  concept_brief?: PetConceptBrief;
  body_plan?: BodyPlan;
}

export interface PetDesignAxesInput {
  element: PetElement;
  tier: PetTier;
  rank?: PetRank;
  form?: PetForm;
  material: DesignMaterial;
  entity_archetype?: EntityArchetype;
  motion_rig?: MotionRig;
  cultural_motif?: CulturalMotif | CulturalMotif[];
  composition_geometry?: CompositionGeometry;
  body_plan?: BodyPlan;
  silhouette_anchor: SilhouetteAnchor;
  anchor_form?: AnchorForm;
  vibe: VibeTone;
  pose_archetype?: PoseArchetype;
  expression?: ExpressionStyle;
  traits?: PetDesignTraitsSelection;
  seed: string;
  concept_brief?: PetConceptBrief;
}

export interface RandomMutationSuggestion {
  axes: PetDesignAxes;
  suggestedPetId: string;
  suggestedPetName: string;
  attackStyle: 'melee' | 'ranged';
  skillName: string;
  skillDescription: string;
  mutationRationale: string;
}

export interface CompilePetOptions {
  petId?: string;
  petName?: string;
  rank?: PetRank;
  form?: PetForm;
  attackStyle?: 'melee' | 'ranged';
  skillId?: string;
  skillName?: string;
  skillDescription?: string;
  nowIso?: string;
  traitRegistry?: PetTraitRegistry;
}

export interface CompiledPromptFiles {
  '01_concept.txt': string;
  '02_clean_pass.txt': string;
  '03_evolution.txt': string | null;
  '04_skill_card.txt': string;
  '05_audio_sfx.txt': string;
  '06_back_aura.txt': string | null;
}

export interface WingQuotaReport {
  wingedCount: number;
  totalCount: number;
  ratioPercent: number;
  limitPercent: 25;
  exceedsLimit: boolean;
}

export interface CompiledPromptBundle {
  petId: string;
  rank: PetRank;
  form: PetForm;
  hasUltimate: boolean;
  progressionType: 'evolvable' | 'fixed_legendary';
  hasWings: boolean;
  entityArchetype: EntityArchetype;
  motionRig: MotionRig;
  culturalMotifs: CulturalMotif[];
  compositionGeometry: CompositionGeometry;
  poseArchetype: PoseArchetype;
  expressionStyle: ExpressionStyle;
  anchorForm: AnchorForm | null;
  appliedTraits?: PetDesignTraitsSelection;
  motionPreset: string;
  tierBudgetSummary: string;
  elementMaterialBlend: string;
  negativePrompt: string;
  prompts: CompiledPromptFiles;
  blueprintDraft: PetBlueprintV34 & PetBlueprintV33;
}
