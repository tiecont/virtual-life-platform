import {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
  type PetBlueprintV33,
  type PetElement,
  type PetTier,
} from '@aetheria/asset-manifest-core';

export {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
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

export interface PetDesignAxes {
  element: PetElement;
  tier: PetTier;
  material: DesignMaterial;
  entity_archetype: EntityArchetype;
  motion_rig: MotionRig;
  cultural_motif: CulturalMotif[];
  composition_geometry: CompositionGeometry;
  silhouette_anchor: SilhouetteAnchor;
  vibe: VibeTone;
  seed: string;
  body_plan?: BodyPlan;
}

export interface PetDesignAxesInput {
  element: PetElement;
  tier: PetTier;
  material: DesignMaterial;
  entity_archetype?: EntityArchetype;
  motion_rig?: MotionRig;
  cultural_motif?: CulturalMotif | CulturalMotif[];
  composition_geometry?: CompositionGeometry;
  body_plan?: BodyPlan;
  silhouette_anchor: SilhouetteAnchor;
  vibe: VibeTone;
  seed: string;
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
  attackStyle?: 'melee' | 'ranged';
  skillId?: string;
  skillName?: string;
  skillDescription?: string;
  nowIso?: string;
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
  progressionType: 'evolvable' | 'fixed_legendary';
  hasWings: boolean;
  entityArchetype: EntityArchetype;
  motionRig: MotionRig;
  culturalMotifs: CulturalMotif[];
  compositionGeometry: CompositionGeometry;
  motionPreset: string;
  tierBudgetSummary: string;
  elementMaterialBlend: string;
  negativePrompt: string;
  prompts: CompiledPromptFiles;
  blueprintDraft: PetBlueprintV33;
}
