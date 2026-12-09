import type { PetBlueprintV32, PetElement, PetTier } from '@aetheria/asset-manifest-core';

export const DESIGN_MATERIALS = [
  'crystal',
  'organic',
  'armored_metal',
  'pure_energy',
  'mecha',
  'shadow_cloth',
] as const;
export type DesignMaterial = (typeof DESIGN_MATERIALS)[number];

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
  body_plan: BodyPlan;
  silhouette_anchor: SilhouetteAnchor;
  vibe: VibeTone;
  seed: string;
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
  motionPreset: string;
  tierBudgetSummary: string;
  elementMaterialBlend: string;
  negativePrompt: string;
  prompts: CompiledPromptFiles;
  blueprintDraft: PetBlueprintV32;
}
