import type { PetBlueprintV33 } from '@aetheria/asset-manifest-core';
import {
  ANCHOR_FORMS,
  ANCHOR_FORM_SPECS,
  BODY_PLANS,
  COMPOSITION_GEOMETRY_SPECS,
  CULTURAL_MOTIF_SPECS,
  DEFAULT_TRAIT_REGISTRY,
  DESIGN_MATERIALS,
  ELEMENT_SPECS,
  ENTITY_ARCHETYPE_SPECS,
  EXPRESSION_SPECS,
  EXPRESSION_STYLES,
  MATERIAL_SPECS,
  POSE_ARCHETYPES,
  POSE_ARCHETYPE_SPECS,
  SILHOUETTE_ANCHOR_SPECS,
  SILHOUETTE_ANCHORS,
  TRAIT_CATEGORIES,
  VIBE_TONES,
  compilePetPrompts,
  findTrait,
  getAnchorFormsForSilhouette,
  normalizePetDesignAxes,
  type BodyPlan,
  type CompiledPromptBundle,
  type DesignMaterial,
  type ExpressionStyle,
  type PetDesignAxes,
  type PetDesignTraitsSelection,
  type PetTraitRegistry,
  type PoseArchetype,
  type SilhouetteAnchor,
  type VibeTone,
} from '@aetheria/pet-prompt-compiler';
import { FANTASY_PRESETS } from '../constants';

export interface PetDraftState {
  axes: PetDesignAxes;
  petId: string;
  petName: string;
  attackStyle: 'melee' | 'ranged';
  skillName: string;
  skillDescription: string;
  seedAutoSynced: boolean;
  activePresetId: string | null;
}

const DEFAULT_PRESET = FANTASY_PRESETS[3];

export const DEFAULT_PET_DRAFT: PetDraftState = {
  axes: DEFAULT_PRESET.axes,
  petId: DEFAULT_PRESET.petId,
  petName: DEFAULT_PRESET.petName,
  attackStyle: DEFAULT_PRESET.attackStyle,
  skillName: DEFAULT_PRESET.skillName,
  skillDescription: DEFAULT_PRESET.skillDescription,
  seedAutoSynced: false,
  activePresetId: DEFAULT_PRESET.id,
};

function narrowEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function narrowOptionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/**
 * Shared single-source hydrator from persisted `blueprint.json` -> `PetDraftState`.
 * Safely narrows dynamic JSON fields and normalizes legacy SOP v3.2 `body_plan` data.
 */
export function hydratePetDraftFromBlueprint(
  blueprint: PetBlueprintV33,
  assetKey: string,
): PetDraftState {
  const designAxes = blueprint.pet.design_axes;
  const rawAxes = (designAxes ?? {}) as Record<string, unknown>;
  const silhouetteAnchor: SilhouetteAnchor = narrowEnum(
    rawAxes.silhouette_anchor,
    SILHOUETTE_ANCHORS,
    'asymmetric_limb',
  );
  const rawAnchorForm = narrowOptionalEnum(rawAxes.anchor_form, ANCHOR_FORMS);
  const validAnchorForm =
    rawAnchorForm && getAnchorFormsForSilhouette(silhouetteAnchor).includes(rawAnchorForm)
      ? rawAnchorForm
      : undefined;

  const rawTraits = rawAxes.traits;
  const parsedTraits: PetDesignTraitsSelection = {};
  if (rawTraits && typeof rawTraits === 'object' && !Array.isArray(rawTraits)) {
    const traitObj = rawTraits as Record<string, unknown>;
    for (const category of TRAIT_CATEGORIES) {
      const candidate = traitObj[category];
      if (typeof candidate === 'string' && candidate.trim()) {
        parsedTraits[category] = candidate.trim().toLowerCase();
      }
    }
  }

  const normalizedAxes = normalizePetDesignAxes({
    element: designAxes?.element ?? blueprint.pet.element,
    tier: designAxes?.tier ?? blueprint.pet.tier,
    rank: designAxes?.rank ?? blueprint.pet.rank,
    form: designAxes?.form ?? blueprint.pet.form,
    material: narrowEnum<DesignMaterial>(rawAxes.material, DESIGN_MATERIALS, 'crystal'),
    entity_archetype: designAxes?.entity_archetype,
    motion_rig:
      designAxes?.motion_rig ?? blueprint.choreography.motion_rig,
    cultural_motif: designAxes?.cultural_motif,
    composition_geometry: designAxes?.composition_geometry,
    body_plan: narrowOptionalEnum<BodyPlan>(rawAxes.body_plan, BODY_PLANS),
    silhouette_anchor: silhouetteAnchor,
    anchor_form: validAnchorForm,
    vibe: narrowEnum<VibeTone>(rawAxes.vibe, VIBE_TONES, 'fierce_agile'),
    pose_archetype: narrowOptionalEnum<PoseArchetype>(rawAxes.pose_archetype, POSE_ARCHETYPES),
    expression: narrowOptionalEnum<ExpressionStyle>(rawAxes.expression, EXPRESSION_STYLES),
    ...(Object.keys(parsedTraits).length > 0 ? { traits: parsedTraits } : {}),
    seed: designAxes?.seed,
    concept_brief: designAxes?.concept_brief,
  });

  const firstSkill = blueprint.skill_cards?.[0];
  const skillName =
    typeof firstSkill?.name === 'string' && firstSkill.name.trim()
      ? firstSkill.name.trim()
      : 'Tuyệt Kỹ Nguyên Tố';
  const skillDescription =
    typeof firstSkill?.description === 'string' && firstSkill.description.trim()
      ? firstSkill.description.trim()
      : `Kích hoạt tuyệt kỹ ${ELEMENT_SPECS[normalizedAxes.element].label}.`;
  return {
    axes: normalizedAxes,
    petId: assetKey,
    petName: blueprint.pet.name,
    attackStyle: blueprint.pet.attack_style === 'ranged' ? 'ranged' : 'melee',
    skillName,
    skillDescription,
    seedAutoSynced: false,
    activePresetId: null,
  };
}

export function buildAutoSyncedSeed(
  nextAxes: PetDesignAxes,
  traitRegistry: PetTraitRegistry = DEFAULT_TRAIT_REGISTRY,
): string {
  const archetypeLabel = ENTITY_ARCHETYPE_SPECS[nextAxes.entity_archetype].label;
  const motifLabels = nextAxes.cultural_motif
    .map((m) => CULTURAL_MOTIF_SPECS[m].label)
    .join(' × ');
  const backTrait = findTrait(traitRegistry, 'back_structure', nextAxes.traits?.back_structure);
  const weaponTrait = findTrait(traitRegistry, 'weapon_system', nextAxes.traits?.weapon_system);
  const propTrait = findTrait(traitRegistry, 'body_proportion', nextAxes.traits?.body_proportion);
  const anchorLabel =
    backTrait?.label ??
    (nextAxes.anchor_form
      ? ANCHOR_FORM_SPECS[nextAxes.anchor_form].label
      : SILHOUETTE_ANCHOR_SPECS[nextAxes.silhouette_anchor].label);
  const compositionLabel = COMPOSITION_GEOMETRY_SPECS[nextAxes.composition_geometry].label;
  const poseText = nextAxes.pose_archetype
    ? `, dáng ${POSE_ARCHETYPE_SPECS[nextAxes.pose_archetype].label}`
    : '';
  const expressionText = nextAxes.expression
    ? `, biểu cảm ${EXPRESSION_SPECS[nextAxes.expression].label}`
    : '';
  const weaponText = weaponTrait ? `, trang bị ${weaponTrait.label}` : '';
  const elementLabel = ELEMENT_SPECS[nextAxes.element].label;
  const materialLabel = MATERIAL_SPECS[nextAxes.material].label;
  return `Thực thể hệ ${elementLabel} thuộc nhóm ${propTrait?.label ?? archetypeLabel} (${materialLabel})${weaponText}${poseText}${expressionText}, phối phong cách ${motifLabels}, bố cục ${compositionLabel} và hình thái ${anchorLabel}.`;
}

export function getDraftSignature(draft: PetDraftState): string {
  return JSON.stringify({
    axes: draft.axes,
    petId: draft.petId.trim(),
    petName: draft.petName.trim(),
    attackStyle: draft.attackStyle,
    skillName: draft.skillName.trim(),
    skillDescription: draft.skillDescription.trim(),
  });
}

export function applyDraftConceptToBlueprint(
  saved: PetBlueprintV33 | null,
  compiled: PetBlueprintV33,
): PetBlueprintV33 {
  if (!saved || saved.pet.id !== compiled.pet.id) return compiled;
  const hasConcept = compiled.pet.design_axes.concept_brief || saved.pet.design_axes?.concept_brief;
  if (!hasConcept) return saved;
  return {
    ...saved,
    pet: { ...saved.pet, design_axes: compiled.pet.design_axes },
  };
}

/**
 * Compiles live prompt bundle using the real current timestamp (unless explicitly overridden in tests)
 * and surfaces concrete compilation errors instead of silently swallowing them.
 */
export function compileDraftSafe(
  draft: PetDraftState,
  nowIso?: string,
  traitRegistry?: PetTraitRegistry,
): { bundle: CompiledPromptBundle | null; error: string | null } {
  try {
    const bundle = compilePetPrompts(draft.axes, {
      petId: draft.petId.trim() || undefined,
      petName: draft.petName.trim() || undefined,
      rank: draft.axes.rank,
      form: draft.axes.form,
      attackStyle: draft.attackStyle,
      skillName: draft.skillName.trim() || undefined,
      skillDescription: draft.skillDescription.trim() || undefined,
      nowIso: nowIso ?? new Date().toISOString(),
      ...(traitRegistry ? { traitRegistry } : {}),
    });
    return { bundle, error: null };
  } catch (err) {
    return {
      bundle: null,
      error: err instanceof Error ? err.message : 'Lỗi biên dịch prompt SOP v3.4.',
    };
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
