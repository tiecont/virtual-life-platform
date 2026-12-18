import {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  PET_ELEMENTS,
  PET_FORMS,
  PET_RANKS,
  RANK_VISUAL_TIERS,
  getRankIndex,
  isPetConceptBrief,
  isPetForm,
  isPetRank,
  isSPlusRank,
  normalizePetRank,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
  type PetBlueprintV34,
  type PetForm,
  type PetRank,
} from '@aetheria/asset-manifest-core';
import {
  ANCHOR_FORMS_BY_SILHOUETTE,
  ANCHOR_FORM_SPECS,
  COMPOSITION_GEOMETRY_SPECS,
  CULTURAL_MOTIF_SPECS,
  ELEMENT_SPECS,
  ENTITY_ARCHETYPE_SPECS,
  EXPRESSION_SPECS,
  FORM_PROGRESSION_SPECS,
  LEGACY_BODY_PLAN_MAP,
  MATERIAL_SPECS,
  MOTION_RIG_SPECS,
  POSE_ARCHETYPE_SPECS,
  RANK_BUDGET_SPECS,
  SILHOUETTE_ANCHOR_SPECS,
  TIER_BUDGET_SPECS,
  VIBE_SPECS,
  WORLD_LOCK_V33_COMMON_1_DARK,
  WORLD_LOCK_V33_DARK,
  lookupElementMaterialBlend,
} from './matrices';
import {
  DEFAULT_TRAIT_REGISTRY,
  TRAIT_CATEGORIES,
  findTrait,
  randomizeTraitBundle,
  traitHasWings,
  type PetDesignTraitsSelection,
  type PetTraitRegistry,
} from './traits';
import {
  ANCHOR_FORMS,
  EXPRESSION_STYLES,
  POSE_ARCHETYPES,
  SILHOUETTE_ANCHORS,
  VIBE_TONES,
  type AnchorForm,
  type BodyPlan,
  type CompilePetOptions,
  type CompiledPromptBundle,
  type DesignMaterial,
  type ExpressionStyle,
  type PetDesignAxes,
  type PetDesignAxesInput,
  type PoseArchetype,
  type RandomMutationSuggestion,
  type SilhouetteAnchor,
  type WingQuotaReport,
} from './types';

const BASE_NEGATIVE = [
  'no 3D render',
  'no Blender',
  'no Unreal Engine',
  'no plastic/clay texture',
  'no photorealism',
  'no Western comic grit or rusty metal scratches',
  'no painterly oil brushstrokes',
  'no floor',
  'no cast shadow',
  'no skill-buff hexagonal shield overlay',
  'no text',
  'no UI border',
  'no cropped limbs/weapons',
];

export function mapLegacyBodyPlanToV33(bodyPlan: BodyPlan): {
  entity_archetype: EntityArchetype;
  motion_rig: MotionRig;
} {
  return LEGACY_BODY_PLAN_MAP[bodyPlan] ?? {
    entity_archetype: 'beast_mythic',
    motion_rig: 'grounded_agile',
  };
}

export function resolvePetRankAndForm(
  input: Pick<PetDesignAxesInput, 'tier' | 'rank' | 'form'>,
  overrides?: Pick<CompilePetOptions, 'rank' | 'form'>,
): { rank: PetRank; form: PetForm } {
  const rawRank = overrides?.rank ?? input.rank;
  let rank: PetRank;
  if (rawRank !== undefined) {
    if (!isPetRank(rawRank)) {
      throw new Error(`Invalid rank "${String(rawRank)}" (expected one of ${PET_RANKS.join(', ')})`);
    }
    rank = rawRank;
  } else {
    const derived = normalizePetRank(input.tier);
    if (!derived) {
      throw new Error(`Unable to derive PetRank from tier "${String(input.tier)}"`);
    }
    rank = derived;
  }

  const rawForm = overrides?.form ?? input.form;
  let form: PetForm;
  if (rawForm !== undefined) {
    if (!isPetForm(rawForm)) {
      throw new Error(`Invalid form "${String(rawForm)}" (expected 1, 2, or 3)`);
    }
    form = rawForm;
  } else if (input.tier === 'common_1') {
    form = 1;
  } else if (input.tier === 'common_2') {
    form = 2;
  } else {
    form = 3;
  }

  return { rank, form };
}

/**
 * Normalizes SOP v3.4 axes (11-Rank × 3-Form evolvable + SOP v3.3 decoupled combinatorial axes)
 * and seamlessly migrates legacy SOP v3.2 `body_plan` / `common_1..3` inputs.
 */
export function normalizePetDesignAxes(input: PetDesignAxesInput): PetDesignAxes {
  const mappedLegacy = input.body_plan ? mapLegacyBodyPlanToV33(input.body_plan) : null;
  const { rank, form } = resolvePetRankAndForm(input);

  const entity_archetype: EntityArchetype =
    input.entity_archetype ?? mappedLegacy?.entity_archetype ?? 'beast_mythic';
  if (!(ENTITY_ARCHETYPES as readonly string[]).includes(entity_archetype)) {
    throw new Error(`Invalid entity_archetype "${String(entity_archetype)}"`);
  }

  const motion_rig: MotionRig =
    input.motion_rig ?? mappedLegacy?.motion_rig ?? 'grounded_agile';
  if (!(MOTION_RIGS as readonly string[]).includes(motion_rig)) {
    throw new Error(`Invalid motion_rig "${String(motion_rig)}"`);
  }
  const concept_brief = input.concept_brief;
  if (concept_brief !== undefined &&
    (!isPetConceptBrief(concept_brief) || concept_brief.motion_rig !== motion_rig)) {
    throw new Error('Concept brief is incomplete or uses a different motion rig. Select a matching direction.');
  }

  let rawMotifs: string[];
  if (input.cultural_motif === undefined) {
    rawMotifs = ['xuanhuan'];
  } else if (Array.isArray(input.cultural_motif)) {
    rawMotifs = [...new Set(input.cultural_motif)];
  } else {
    rawMotifs = [input.cultural_motif];
  }

  if (rawMotifs.length < 1 || rawMotifs.length > 2) {
    throw new Error('cultural_motif must contain 1 or 2 unique motifs');
  }
  for (const motif of rawMotifs) {
    if (!(CULTURAL_MOTIFS as readonly string[]).includes(motif)) {
      throw new Error(`Invalid cultural_motif "${motif}"`);
    }
  }
  const cultural_motif = rawMotifs as CulturalMotif[];

  const composition_geometry: CompositionGeometry =
    input.composition_geometry ?? 'asymmetric_dynamic';
  if (!(COMPOSITION_GEOMETRIES as readonly string[]).includes(composition_geometry)) {
    throw new Error(`Invalid composition_geometry "${String(composition_geometry)}"`);
  }

  let pose_archetype: PoseArchetype | undefined;
  if (input.pose_archetype !== undefined) {
    if (!(POSE_ARCHETYPES as readonly string[]).includes(input.pose_archetype)) {
      throw new Error(`Invalid pose_archetype "${String(input.pose_archetype)}"`);
    }
    pose_archetype = input.pose_archetype;
  }

  let expression: ExpressionStyle | undefined;
  if (input.expression !== undefined) {
    if (!(EXPRESSION_STYLES as readonly string[]).includes(input.expression)) {
      throw new Error(`Invalid expression "${String(input.expression)}"`);
    }
    expression = input.expression;
  }

  let anchor_form: AnchorForm | undefined;
  if (input.anchor_form !== undefined) {
    if (!(ANCHOR_FORMS as readonly string[]).includes(input.anchor_form)) {
      throw new Error(`Invalid anchor_form "${String(input.anchor_form)}"`);
    }
    const allowedForms = ANCHOR_FORMS_BY_SILHOUETTE[input.silhouette_anchor];
    if (!allowedForms.includes(input.anchor_form)) {
      throw new Error(
        `anchor_form "${input.anchor_form}" does not belong to silhouette_anchor "${input.silhouette_anchor}"`,
      );
    }
    anchor_form = input.anchor_form;
  }

  let traits: PetDesignTraitsSelection | undefined;
  if (input.traits && typeof input.traits === 'object') {
    const cleaned: PetDesignTraitsSelection = {};
    for (const category of TRAIT_CATEGORIES) {
      const val = input.traits[category];
      if (typeof val === 'string' && val.trim().length > 0) {
        cleaned[category] = val.trim().toLowerCase();
      }
    }
    if (Object.keys(cleaned).length > 0) {
      traits = cleaned;
    }
  }

  return {
    element: input.element,
    tier: input.tier,
    rank,
    form,
    material: input.material,
    entity_archetype,
    motion_rig,
    cultural_motif,
    composition_geometry,
    silhouette_anchor: input.silhouette_anchor,
    ...(anchor_form ? { anchor_form } : {}),
    vibe: input.vibe,
    ...(pose_archetype ? { pose_archetype } : {}),
    ...(expression ? { expression } : {}),
    ...(traits ? { traits } : {}),
    seed: input.seed,
    ...(concept_brief ? { concept_brief } : {}),
    ...(input.body_plan ? { body_plan: input.body_plan } : {}),
  };
}

export function getAnchorFormsForSilhouette(anchor: SilhouetteAnchor): readonly AnchorForm[] {
  return ANCHOR_FORMS_BY_SILHOUETTE[anchor];
}

export function resolveExpressionStyle(axes: PetDesignAxes): ExpressionStyle {
  if (axes.expression) {
    return axes.expression;
  }
  switch (axes.vibe) {
    case 'ethereal_dreamy':
    case 'regal_mystic':
      return 'aloof_regal';
    case 'fierce_agile':
    case 'brutal_heavy':
      return 'fierce_battle';
    case 'mischievous_dark':
      return 'mischievous_smirk';
    case 'ancient_divine':
      return 'divine_stoic';
    case 'playful_bright':
      return 'gentle_dreamy';
  }
}

/**
 * Resolves an explicit `pose_archetype` or chooses an expressive default derived
 * from `(motion_rig, composition_geometry, silhouette_anchor, vibe)` so Pet avatars
 * naturally exhibit varied silhouettes instead of locking onto a single stance.
 */
export function resolvePoseArchetype(axes: PetDesignAxes): PoseArchetype {
  if (axes.pose_archetype) {
    return axes.pose_archetype;
  }
  if (axes.composition_geometry === 'sacred_symmetry' || axes.motion_rig === 'radiant_emblem') {
    return 'sacred_meditation';
  }
  if (
    axes.motion_rig === 'grounded_heavy' ||
    axes.composition_geometry === 'dominant_monolith' ||
    axes.vibe === 'brutal_heavy'
  ) {
    return 'colossus_guard';
  }
  if (
    axes.silhouette_anchor === 'low_predator_coil' ||
    (axes.motion_rig === 'grounded_agile' && axes.vibe === 'fierce_agile')
  ) {
    return 'predator_prowl';
  }
  if (axes.vibe === 'fierce_agile' || axes.silhouette_anchor === 'oversized_weapon') {
    return 'dynamic_strike';
  }
  if (axes.vibe === 'mischievous_dark' || axes.composition_geometry === 'spiral_vortex') {
    return 'acrobatic_twist';
  }
  if (axes.vibe === 'ancient_divine') {
    return 'sovereign_command';
  }
  if (axes.vibe === 'regal_mystic') {
    return axes.motion_rig === 'floating_hover' ? 'perched_leisure' : 'sovereign_command';
  }
  if (axes.vibe === 'ethereal_dreamy') {
    return axes.motion_rig === 'floating_hover' ? 'serene_drift' : 'gentle_grace';
  }
  if (axes.vibe === 'playful_bright') {
    return 'gentle_grace';
  }
  return 'mighty_surge';
}

/**
 * Builds SOP v3.4 Dynamic Negative Prompt:
 * - Always injects `NO WINGS` when `silhouette_anchor !== 'winged_majesty'`
 * - Injects `no chibi` when not starter Form 1 / compact SD scale
 * - Restricts giant galaxy halo rings for Sub-S (`D..A`) and `S`, and blocks cosmic sky-domes for Sub-S (`D..A`)
 */
export function buildDynamicNegative(
  input: PetDesignAxesInput,
  traitRegistry: PetTraitRegistry = DEFAULT_TRAIT_REGISTRY,
): string {
  const axes = normalizePetDesignAxes(input);
  const { rank, form } = resolvePetRankAndForm(axes);
  const parts = [...BASE_NEGATIVE];
  const hasWings = traitHasWings(traitRegistry, axes.traits, axes.silhouette_anchor);
  const bodyPropTrait = findTrait(traitRegistry, 'body_proportion', axes.traits?.body_proportion);
  const isCompactScale = bodyPropTrait?.compactScale === true;
  const isSubS = !isSPlusRank(rank);

  if (!hasWings) {
    parts.push('NO WINGS', 'no feathered wings', 'no insect wings', 'no energy wings');
  }
  if (axes.tier !== 'common_1' && !(isSubS && form === 1) && !isCompactScale) {
    parts.push('no chibi', 'no baby proportions', 'no oversized cute head', 'no cute round cartoon eyes');
  }
  if (isSubS || rank === 'S' || ['common_1', 'common_2', 'common_3', 'S'].includes(axes.tier)) {
    parts.push('no giant galaxy halo ring behind back', 'no excessive visual clutter');
  }
  if (isSubS) {
    parts.push('no cosmic sky-dome backdrop');
  }
  if (axes.traits) {
    for (const category of TRAIT_CATEGORIES) {
      const trait = findTrait(traitRegistry, category, axes.traits[category]);
      if (trait?.negative) {
        for (const neg of trait.negative) {
          if (!parts.includes(neg)) {
            parts.push(neg);
          }
        }
      }
    }
  }
  return parts.join(', ');
}

/** Computes live Catalog Wing Quota against SOP Law 4 (`<= 25%` ceiling). */
export function computeWingQuota(
  entries: ReadonlyArray<{ has_wings?: boolean; silhouette_anchor?: string }>,
): WingQuotaReport {
  const totalCount = entries.length;
  if (totalCount === 0) {
    return { wingedCount: 0, totalCount: 0, ratioPercent: 0, limitPercent: 25, exceedsLimit: false };
  }
  const wingedCount = entries.filter(
    (item) => item.has_wings === true || item.silhouette_anchor === 'winged_majesty',
  ).length;
  const ratioPercent = Math.round((wingedCount * 1000) / totalCount) / 10;
  return {
    wingedCount,
    totalCount,
    ratioPercent,
    limitPercent: 25,
    exceedsLimit: ratioPercent > 25,
  };
}

function trimTrailingDots(value: string): string {
  return value.trim().replace(/\.+$/, '');
}

function defaultPetId(axes: PetDesignAxes, rank: PetRank, form: PetForm): string {
  return `${axes.element}_${axes.entity_archetype}_${rank.toLowerCase()}_0${form}`
    .replace(/[^a-z0-9_]+/g, '_')
    .slice(0, 64);
}

function nextEvolutionPetId(petId: string, form: 1 | 2): string {
  if (form === 1) {
    return /_0?1$/.test(petId) ? petId.replace(/_0?1$/, '_02') : `${petId}_02`;
  }
  return /_0?2$/.test(petId) ? petId.replace(/_0?2$/, '_03') : `${petId}_03`;
}

function computeDraftBaseStats(rank: PetRank, form: PetForm): {
  hp: number;
  atk: number;
  def: number;
  crit_rate: number;
} {
  const rankIdx = Math.max(0, getRankIndex(rank));
  const formMul = form === 1 ? 0.84 : form === 2 ? 0.95 : 1.08;
  return {
    hp: Math.round((860 + rankIdx * 140) * formMul),
    atk: Math.round((52 + rankIdx * 14) * formMul),
    def: Math.round((32 + rankIdx * 9) * formMul),
    crit_rate: Math.round((0.1 + rankIdx * 0.01 + (form - 1) * 0.01) * 1000) / 1000,
  };
}

function computeUltimateSpec(rank: PetRank, form: PetForm): {
  mana: number;
  cooldownTurns: number;
  boardGemCount: number;
  atkMultiplier: number;
} {
  const sIdx = Math.max(0, getRankIndex(rank) - 4); // 0 (S) .. 6 (ancient)
  const manaCurve = [40, 44, 48, 52, 56, 60, 65] as const;
  const gemCurve = [5, 7, 9, 11, 13, 15, 16] as const;
  const formScale = form === 1 ? 0.85 : form === 2 ? 0.95 : 1.08;
  return {
    mana: manaCurve[Math.min(sIdx, manaCurve.length - 1)] ?? 40,
    cooldownTurns: sIdx >= 4 ? 4 : 3,
    boardGemCount: Math.max(
      4,
      Math.min(16, Math.round((gemCurve[Math.min(sIdx, gemCurve.length - 1)] ?? 5) - (3 - form))),
    ),
    atkMultiplier: Math.round((1.35 + sIdx * 0.14) * formScale * 100) / 100,
  };
}

/**
 * Deterministic Tier-1 Rule Engine (0ms): compiles SOP v3.4 unified 11-Rank × 3-Form
 * decoupled combinatorial axes into all prompt files plus a valid `blueprint.json` v3.4 draft.
 */
export function compilePetPrompts(
  input: PetDesignAxesInput,
  options: CompilePetOptions = {},
): CompiledPromptBundle {
  const { rank, form } = resolvePetRankAndForm(input, options);
  const axes = normalizePetDesignAxes({ ...input, rank, form });
  const petId = (options.petId?.trim() || defaultPetId(axes, rank, form)).toLowerCase();
  const elementSpec = ELEMENT_SPECS[axes.element];
  const materialSpec = MATERIAL_SPECS[axes.material];
  const archetypeSpec = ENTITY_ARCHETYPE_SPECS[axes.entity_archetype];
  const rigSpec = MOTION_RIG_SPECS[axes.motion_rig];
  const motifSpecs = axes.cultural_motif.map((m) => CULTURAL_MOTIF_SPECS[m]);
  const compositionSpec = COMPOSITION_GEOMETRY_SPECS[axes.composition_geometry];
  const anchorSpec = SILHOUETTE_ANCHOR_SPECS[axes.silhouette_anchor];
  const vibeSpec = VIBE_SPECS[axes.vibe];
  const formSpec = FORM_PROGRESSION_SPECS[form];
  const visualTier = RANK_VISUAL_TIERS[rank];

  const registry = options.traitRegistry ?? DEFAULT_TRAIT_REGISTRY;
  const traitSel = axes.traits;
  const bodyPropTrait = findTrait(registry, 'body_proportion', traitSel?.body_proportion);
  const speciesTrait = findTrait(registry, 'species_motif', traitSel?.species_motif);
  const weaponTrait = findTrait(registry, 'weapon_system', traitSel?.weapon_system);
  const backTrait = findTrait(registry, 'back_structure', traitSel?.back_structure);
  const summonTrait = findTrait(registry, 'companion_summon', traitSel?.companion_summon);
  const headgearTrait = findTrait(registry, 'headgear_crest', traitSel?.headgear_crest);
  const outfitTrait = findTrait(registry, 'outfit_armor', traitSel?.outfit_armor);
  const fxTrait = findTrait(registry, 'elemental_fx_motif', traitSel?.elemental_fx_motif);
  const paletteTrait = findTrait(registry, 'palette_mode', traitSel?.palette_mode);
  const poseTrait = findTrait(registry, 'pose_trait', traitSel?.pose_trait);
  const exprTrait = findTrait(registry, 'expression_trait', traitSel?.expression_trait);
  const subthemeTrait = findTrait(registry, 'style_subtheme', traitSel?.style_subtheme);
  const hasWings = traitHasWings(registry, traitSel, axes.silhouette_anchor);

  // SOP v3.4: ALL 11 ranks (D..ancient) are 3-form evolvable (`form: 1 -> 2 -> 3`).
  const progressionType = 'evolvable' as const;
  const hasUltimate = isSPlusRank(rank);
  const isStarterForm = axes.tier === 'common_1' || (!hasUltimate && form === 1);
  const worldLock = axes.tier === 'common_1' ? WORLD_LOCK_V33_COMMON_1_DARK : WORLD_LOCK_V33_DARK;
  const tierBudgetSummary = TIER_BUDGET_SPECS[axes.tier] ?? RANK_BUDGET_SPECS[rank];
  const elementMaterialBlend = lookupElementMaterialBlend(axes.element, axes.material);
  const negativePrompt = buildDynamicNegative(axes, registry);
  const petName = options.petName?.trim() || `${petId}`;
  const attackStyle = options.attackStyle ?? 'melee';
  const skillId = options.skillId?.trim() || `${petId}_signature_skill`;
  const skillName = options.skillName?.trim() || 'Tuyệt Kỹ Nguyên Tố';
  const rawSkillDescription =
    options.skillDescription?.trim() ||
    `Unleashing ${skillName} (${elementSpec.label} / ${materialSpec.label})`;
  const skillDescription = trimTrailingDots(rawSkillDescription);
  const seedSubject = trimTrailingDots(axes.seed) || petName;
  const nowIso = options.nowIso ?? new Date().toISOString();
  const resolvedPose = resolvePoseArchetype(axes);
  const poseSpec = POSE_ARCHETYPE_SPECS[resolvedPose];
  const resolvedExpression = resolveExpressionStyle(axes);
  const expressionSpec = EXPRESSION_SPECS[resolvedExpression];
  const anchorFormSpec = axes.anchor_form ? ANCHOR_FORM_SPECS[axes.anchor_form] : null;
  const isCompactWrap = anchorFormSpec?.compactWrap === true;

  const isSlenderHumanoidProportion =
    !bodyPropTrait ||
    bodyPropTrait.id === 'slender_epic_humanoid' ||
    bodyPropTrait.id === 'mystic_doll_caster';
  const isZoomedHumanoid =
    axes.entity_archetype === 'humanoid_avatar' &&
    axes.tier !== 'common_1' &&
    !isStarterForm &&
    bodyPropTrait?.compactScale !== true &&
    isSlenderHumanoidProportion;
  const isExplicitlyArmed = Boolean(weaponTrait && weaponTrait.id !== 'unarmed_arcane');
  const isUnarmedRangedHumanoid =
    isZoomedHumanoid &&
    axes.silhouette_anchor !== 'oversized_weapon' &&
    !isExplicitlyArmed &&
    attackStyle === 'ranged';

  const effectiveNegativePrompt = isUnarmedRangedHumanoid
    ? `${negativePrompt}, no handheld sword, no spear, no halberd, no bulky medieval knight armor, no symmetrical circular halo ring behind head, no traditional Xianxia robe, no busy gold trim clutter, no big round anime head, no close-up portrait, no giant human figure filling the frame`
    : isZoomedHumanoid
      ? `${negativePrompt}, no big round anime head, no close-up portrait, no giant human figure filling the frame`
      : negativePrompt;

  const needsBackAura = visualTier.backAuraRecommended && form >= 2;

  const silhouetteFocusLine = backTrait
    ? `Silhouette Focus (${backTrait.id}): ${backTrait.prompt} (crisp Big-Medium-Small contrast, balanced readable outer shape).`
    : anchorFormSpec
      ? `Silhouette Focus (${axes.silhouette_anchor} · ${axes.anchor_form}): ${anchorFormSpec.prompt} (bold graphic cel-vector shapes, crisp Big-Medium-Small contrast, strictly no symmetrical circular halo ring and no close-up portrait framing).`
      : `Silhouette Focus: ${anchorSpec.prompt}.`;

  const expressionLine = exprTrait
    ? `Face & Expression (${exprTrait.id}): ${exprTrait.prompt}.`
    : isStarterForm && !axes.expression
      ? `Face & Expression: expressive bright starter creature charm (${vibeSpec.prompt}).`
      : `Face & Expression (${resolvedExpression}): ${expressionSpec.prompt}.`;

  const poseLine = poseTrait
    ? `Pose & Body Language (${poseTrait.id}): ${poseTrait.prompt}.`
    : `Pose & Body Language (${resolvedPose}): ${poseSpec.prompt}.`;

  const cameraScaleLine = isCompactWrap
    ? `Camera Scale Law: wide zoomed-out distant full-stage shot — render the slender humanoid figure SMALL in the center-lower middle (tiny head < 1/12 image height, full humanoid body only ~45-50% of canvas height, never filling 70%+ of canvas height) framed dramatically by colossal wrapping fantasy structures towering high above and enveloping cleanly around the figure${isUnarmedRangedHumanoid ? ' — strictly zero handheld weapon' : ''}.`
    : `Camera Scale Law: wide zoomed-out distant full-stage shot — render the slender humanoid figure SMALL in the center-lower middle (tiny head < 1/12 image height, full humanoid body only ~45-50% of canvas height, never filling 70%+ of canvas height) while colossal surrounding fantasy structures tower high above the head and explode 3.5-4x wider to both sides${isUnarmedRangedHumanoid ? ' — strictly zero handheld weapon' : ''}.`;

  const compactFighterFramingLine = bodyPropTrait?.compactScale
    ? 'Scale & Framing Law: full-body compact fantasy fighter framed completely inside the canvas with clean 15% breathing margin around both the armored core figure and surrounding weapon/prop silhouettes.'
    : null;

  const archetypeOrProportionLines = bodyPropTrait
    ? [`Body Proportion & Anatomy (${bodyPropTrait.id}): ${bodyPropTrait.prompt}.`]
    : [`Entity Archetype (${axes.entity_archetype}): ${archetypeSpec.prompt}.`];

  const brief = axes.concept_brief;
  const conceptParts = brief ? [
    `Draw one original ${elementSpec.label}-element fantasy creature for a 2D game. ${seedSubject}.`,
    ...(axes.tier === 'common_1' || (!hasUltimate && form === 1) ? [
      'Art direction: a lovable collectible creature drawn as a hand-inked 2010s Flash RPG sprite. Give its face room to act at gameplay scale. Use an oversized expressive head or face area, a compact body, short springy limbs where applicable, and a clear tilt or weight shift.',
    ] : []),
    `Signature silhouette: ${brief.signature}`,
    `Pose: ${brief.pose}`,
    `Expression: ${brief.expression}`,
    `Palette and materials: ${brief.palette}`,
    'Use tapered dark colored contours, sharp-edged cel shadows, and short luminous color gradients inside the main shapes. Keep the face and the elemental feature clear at 128 pixels. Place the brightest highlights selectively around the face and the defining feature.',
    axes.composition_geometry === 'asymmetric_dynamic' ? 'Full-body three-quarter view facing right.' : 'Full-body composition with a clear central axis.',
    'Center the complete silhouette with a 15% clear margin on every side against flat midnight navy (#0B0A18). No lettering, floor, cast shadow, or UI.',
    `Rank & Form (${rank} · Form ${form}/3): ${formSpec.prompt}.`,
    `Tier budget: ${tierBudgetSummary}.`,
    `Avoid: ${effectiveNegativePrompt}.`,
  ] : [
    worldLock,
    `Subject: ${seedSubject}.`,
    ...(axes.tier === 'common_1'
      ? ['Fantasy silhouette: integrate one recognizable elemental form into the body and read it at 128 pixels before adding surface detail. Avoid a real-world animal in costume or armor.']
      : []),
    `Element & Palette (${elementSpec.label}): ${elementSpec.palette}; motifs: ${elementSpec.motifs}.`,
    ...(paletteTrait && paletteTrait.id !== 'element_signature'
      ? [`Color Contrast Mode (${paletteTrait.id}): ${paletteTrait.prompt}.`]
      : []),
    axes.tier === 'common_1'
      ? `Material Finish: ${materialSpec.label}. Use only enough texture to describe the signature shape and two or three large tonal planes. Keep the starter surface free of dense ornament.`
      : `Material Surface Blending: ${elementMaterialBlend} (${materialSpec.visual}).`,
    ...archetypeOrProportionLines,
    ...(speciesTrait ? [`Species & Lineage Motif (${speciesTrait.id}): ${speciesTrait.prompt}.`] : []),
    `Motion Rig Posture (${axes.motion_rig}): ${rigSpec.prompt}.`,
    poseLine,
    expressionLine,
    ...(headgearTrait && headgearTrait.id !== 'none_natural_hair'
      ? [`Headgear & Crest (${headgearTrait.id}): ${headgearTrait.prompt}.`]
      : []),
    ...(outfitTrait ? [`Armor & Outfit (${outfitTrait.id}): ${outfitTrait.prompt}.`] : []),
    ...(weaponTrait
      ? [`Weapon & Equipment System (${weaponTrait.id}): ${weaponTrait.prompt}.`]
      : []),
    ...(backTrait ? [`Back Structure & Frame (${backTrait.id}): ${backTrait.prompt}.`] : []),
    ...(summonTrait && summonTrait.id !== 'none_solo_entity'
      ? [`Companion / Spectral Summon (${summonTrait.id}): ${summonTrait.prompt}.`]
      : []),
    ...(fxTrait && fxTrait.id !== 'none_clean_surface'
      ? [`Elemental Surface & FX Motif (${fxTrait.id}): ${fxTrait.prompt}.`]
      : []),
    `Cultural Motif Blend (${axes.cultural_motif.join(' + ')}): ${motifSpecs.map((s) => s.prompt).join(' fused with ')}.`,
    ...(subthemeTrait && subthemeTrait.id !== 'none'
      ? [`Aesthetic Sub-theme (${subthemeTrait.id}): ${subthemeTrait.prompt}.`]
      : []),
    `Composition & Camera Geometry (${axes.composition_geometry}): ${compositionSpec.prompt}.`,
    silhouetteFocusLine,
    ...(isZoomedHumanoid
      ? [cameraScaleLine]
      : compactFighterFramingLine
        ? [compactFighterFramingLine]
        : []),
    `Evolutionary Form (${formSpec.label} · Unified Rank ${rank} · ${visualTier.frameStyle}): ${formSpec.prompt}.`,
    `Tier Design Budget (${axes.tier} · Rank ${rank}): ${tierBudgetSummary}.`,
    `Vibe & Atmosphere: ${vibeSpec.prompt}.`,
    `Negative constraints: ${effectiveNegativePrompt}.`,
  ];

  const conceptPrompt = conceptParts.join('\n\n');

  const cleanPassPrompt = [
    'Clean production sprite pass based strictly on the attached concept art.',
    "Preserve 100% of the creature's exact design, pose, composition geometry, face/core, two-tone cel/vector color blocking, colored ink lineart, ribbons, horns, and filigree.",
    axes.tier === 'common_1'
      ? 'Keep clean crisp edges on a flat pure white (#FFFFFF) background with zero cast floor shadow or floating dust.'
      : needsBackAura
        ? 'Remove any cast shadow, detached floating dust, soft foggy circular halo/mist behind the character (so an additive back_aura_raw.png layer can be composited cleanly in-engine), and floor rings while keeping all solid attached ribbons, hair, horns, and filigree razor-sharp on a flat solid deep midnight-navy (#0B0A18) background for lossless AI alpha matting.'
        : 'Remove any cast shadow, floating detached dust, soft foggy outer glow/mist bleeding into the background, and detached floor rings so the character has razor-clean solid outer silhouette edges on a flat solid deep midnight-navy (#0B0A18) background for lossless AI alpha matting.',
    'Do not redesign or alter proportions.',
    `Negative constraints: ${effectiveNegativePrompt}.`,
  ].join('\n');

  const evolutionPrompt =
    form === 1
      ? [
          `Image-to-Image evolution pass from ${petId} (Rank ${rank}, Form 1 -> Form 2 at Lv 10).`,
          `Preserve exact facial identity, eyes, unified Rank ${rank} frame language (${visualTier.frameStyle}), and core color palette (${elementSpec.palette}).`,
          `Sharpen armor/crest plates and expand silhouette confidence cleanly into Form 2 while keeping room for Form 3 apex escalation and maintaining Flash vector gradient DNA.`,
          `Negative constraints: ${negativePrompt}.`,
        ].join('\n\n')
      : form === 2
        ? [
            `Image-to-Image evolution pass from ${petId} (Rank ${rank}, Form 2 -> Form 3 apex form at Lv 20).`,
            `Preserve exact facial identity, eyes, unified Rank ${rank} frame language (${visualTier.frameStyle}), and core color palette (${elementSpec.palette}).`,
            `Elevate silhouette to full Form 3 mastery expressing the complete ${rank} visual budget (${RANK_BUDGET_SPECS[rank]}) while maintaining Flash vector gradient DNA.`,
            `Negative constraints: ${negativePrompt}.`,
          ].join('\n\n')
        : null;

  const skillCardPrompt = [
    `2010s Asian Flash anime RPG ${hasUltimate ? `Rank ${rank} Ultimate` : `Rank ${rank} Elemental/Rage`} skill illustration (16:9 / 4:3) featuring the attached ${petName} (Form ${form}/3), preserving exact proportions, color-matched tapered ink lineart, and crisp cel/vector shading of the attached sprite.`,
    `Dynamic action close-up shot unleashing: ${skillDescription}.`,
    `Dramatic angular speed lines and stylized hard-edged ${elementMaterialBlend} energy burst background matching ${axes.cultural_motif.join(' + ')} aesthetics${hasUltimate ? ` (${visualTier.frameStyle} · ${visualTier.atmosphereAllowance} atmosphere)` : ' (restrained grounded impact, zero cosmic sky-dome)'}.`,
    'High contrast focal point centered in frame, readable at small UI scale.',
    'Negative constraints: no text, no numbers, no card frame border, no 3D render.',
  ].join('\n\n');

  const audioTimbre =
    axes.material === 'mecha' &&
    ['ethereal_dreamy', 'regal_mystic', 'ancient_divine'].includes(axes.vibe)
      ? 'precision crystalline servo chime, shimmering harmonic prism hum, luminous ethereal resonance'
      : materialSpec.sfx;

  const audioPrompt = [
    `=== 05_audio_sfx.txt for ${petName} (${petId} · Rank ${rank} · Form ${form}/3) ===`,
    `Element fallback: ${elementSpec.fallbackAudioVfx} | Material timbre: ${audioTimbre} | Rig: ${axes.motion_rig}`,
    `4A. attack_normal.wav (0.4s-0.8s): Punchy ${attackStyle} strike with ${audioTimbre} and crisp ${axes.element} impact burst, clean -14 LUFS target.`,
    `4B. skill_${skillId}.wav (1.0s-1.8s): Dramatic charge-up chime + unleashed ${skillName} burst combining ${audioTimbre} + ${vibeSpec.label} resonance.`,
    `4C. hit_voice.wav (0.25s-0.5s): Sharp metallic/crystalline recoil hit reaction matching ${materialSpec.label}.`,
    `4D. faint.wav (0.6s-1.2s): Descending resonant power-down dissipate effect in ${axes.element} tone.`,
    `4E. victory.wav (0.7s-1.3s): Bright triumphant crystalline/fanfare flourish in ${elementSpec.label} timbre.`,
  ].join('\n');

  const backAuraPrompt = needsBackAura
    ? [
        '2010s Asian Flash webgame RPG additive back-aura VFX sprite (AoQi Legend / Aola Star / Pokiwar aesthetic), 2D graphic cel-vector glow geometry isolated completely on a pure pitch-black background (#000000) for additive screen blending behind the pet.',
        `Aura Identity (${petName} · Rank ${rank} · Form ${form}/3 · ${visualTier.frameStyle}): concentric geometric sacred rings, curling baroque neon filigree rays, and radiant starlight/rune sigils matching (${elementSpec.palette}; motifs: ${elementSpec.motifs}) and (${axes.cultural_motif.join(' + ')}) motif geometry.`,
        'Centered symmetrically with at least 15% empty margin on all four sides, crisp luminous white-core arcs fading cleanly to pure #000000 black before frame edges so rotation animation loops cleanly.',
        'Negative constraints: no character, no person, no creature, no face, no body, no text, no UI border, no 3D render.',
      ].join('\n\n')
    : null;
  const vfxImpact = `vfx_${axes.element}_${axes.material}_slash`;
  const vfxCardImpact = `vfx_${axes.element}_${axes.material}_burst`;
  const uiFrame = visualTier.frameKey;
  const ultSpec = hasUltimate ? computeUltimateSpec(rank, form) : null;
  const baseScale = rank === 'titan' ? 0.98 : rank === 'ancient' ? 1.0 : 0.88;
  const scaleRatio = Math.round((baseScale + formSpec.scaleOffset) * 100) / 100;

  const blueprintDraft: PetBlueprintV34 = {
    schema_version: '3.4.0',
    pet: {
      id: petId,
      name: petName,
      element: axes.element,
      tier: axes.tier,
      rank,
      form,
      progression_type: progressionType,
      design_axes: {
        element: axes.element,
        tier: axes.tier,
        rank,
        form,
        material: axes.material,
        entity_archetype: axes.entity_archetype,
        motion_rig: axes.motion_rig,
        cultural_motif: [...axes.cultural_motif],
        composition_geometry: axes.composition_geometry,
        silhouette_anchor: axes.silhouette_anchor,
        vibe: axes.vibe,
        has_wings: hasWings,
        seed: axes.seed.trim() || petName,
        ...(brief ? { concept_brief: brief } : {}),
        ...(axes.traits ? { traits: axes.traits } : {}),
      },
      attack_style: attackStyle,
      scale_ratio: scaleRatio,
      acquisition: {
        methods: hasUltimate ? ['stage_boss_drop', 'shard_exchange'] : ['capture_orb', 'shard_exchange'],
        album_hint: `Thu thập ${petName} (Hạng ${rank} · Dạng ${form}/3) và tiến hóa theo lộ trình Lv 10 / Lv 20.`,
      },
      evolution:
        form === 1
          ? { next_pet_id: nextEvolutionPetId(petId, 1), min_level: 10, stone_cost: 25 }
          : form === 2
            ? { next_pet_id: nextEvolutionPetId(petId, 2), min_level: 20, stone_cost: 50 }
            : null,
      fixed_upgrade: hasUltimate
        ? {
            max_stars: 5,
            breakthrough_levels: [10, 20, 30],
            aura_vfx_by_star: {
              '3': `vfx_aura_${axes.element}_t1`,
              '5': `vfx_aura_${axes.element}_t2`,
            },
          }
        : null,
      base_stats: computeDraftBaseStats(rank, form),
    },
    rendering: {
      animation_mode: needsBackAura ? 'layered_parts' : 'procedural_single',
      segmentation_engine: 'birefnet',
      concept_source: {
        r2_key: `intake/pet/${petId}/concept_raw.png`,
        sha256: '',
        updated_at: nowIso,
      },
      core_body_source: {
        r2_key: `intake/pet/${petId}/core_body_raw.png`,
        sha256: '',
        updated_at: nowIso,
      },
      back_aura: {
        enabled: needsBackAura,
        source: needsBackAura
          ? {
              r2_key: `intake/pet/${petId}/back_aura_raw.png`,
              sha256: '',
              updated_at: nowIso,
            }
          : null,
        blend_mode: 'additive',
        rotation_deg_per_sec: needsBackAura ? 18 : 0,
      },
    },
    choreography: {
      battle_entry: 'simultaneous_idle',
      motion_rig: axes.motion_rig,
      motion_preset: axes.motion_rig,
      idle: { motion: rigSpec.defaultIdleMotion, ambient_vfx: vfxImpact },
      normal_attack: {
        trigger: 'sword_match',
        motion: attackStyle === 'melee' ? 'melee_dash_strike' : 'ranged_cast_bolt',
        impact_vfx: vfxImpact,
        hit_stop_ms: visualTier.hitstopMs,
        camera_shake: hasUltimate ? 'medium' : 'light',
      },
      resource_absorb: { flash_color: elementSpec.absorbColor, vfx: 'vfx_absorb_spark' },
      hit_reaction: { motion: 'recoil_flash_white' },
      faint: { motion: 'fade_collapse' },
      victory: { motion: 'victory_salute' },
    },
    audio: {
      attack_normal: {
        r2_key: `intake/pet/${petId}/audio/attack_normal.wav`,
        sha256: '',
        updated_at: nowIso,
      },
      hit_voice: {
        r2_key: `intake/pet/${petId}/audio/hit_voice.wav`,
        sha256: '',
        updated_at: nowIso,
      },
      faint: {
        r2_key: `intake/pet/${petId}/audio/faint.wav`,
        sha256: '',
        updated_at: nowIso,
      },
      victory: {
        r2_key: `intake/pet/${petId}/audio/victory.wav`,
        sha256: '',
        updated_at: nowIso,
      },
      fallback_element: elementSpec.fallbackAudioVfx,
      fallback_material: axes.material,
    },
    skill_cards:
      hasUltimate && ultSpec
        ? [
            {
              id: skillId,
              name: skillName,
              type: 'ultimate',
              rarity: rank,
              pet_rank: rank,
              pet_form: form,
              card_art: {
                r2_key: `intake/pet/${petId}/cards/${skillId}_art.png`,
                sha256: '',
                updated_at: nowIso,
              },
              sfx: {
                r2_key: `intake/pet/${petId}/audio/skill_${skillId}.wav`,
                sha256: '',
                updated_at: nowIso,
              },
              cost: { mana: ultSpec.mana, rage: 0 },
              cooldown_turns: ultSpec.cooldownTurns,
              description: skillDescription,
              execution_sequence: [
                {
                  step: 1,
                  action: 'PLAY_CARD_CUTIN',
                  dim_backdrop: visualTier.dimAlpha,
                  pet_motion: 'skill_cast_raise',
                  duration_ms: 650,
                },
                {
                  step: 2,
                  action: 'BOARD_MUTATE',
                  operation: 'CONVERT_GEMS',
                  params: { from: 'earth', to: 'sword', max_count: ultSpec.boardGemCount },
                  board_vfx: 'vfx_board_wood_crystal_bloom',
                  duration_ms: 380,
                },
                {
                  step: 3,
                  action: 'DEAL_DAMAGE',
                  formula: `atk * ${ultSpec.atkMultiplier} + COUNT_GEMS('sword') * 55`,
                  vfx: vfxCardImpact,
                  hit_stop_ms: visualTier.hitstopMs,
                  camera_shake: 'heavy',
                },
              ],
            },
          ]
        : [],
    asset_dependencies: [
      { asset_type: 'vfx', asset_key: vfxCardImpact, min_version: 'v1.0.0' },
      ...(hasUltimate
        ? [{ asset_type: 'vfx' as const, asset_key: 'vfx_board_wood_crystal_bloom', min_version: 'v1.0.0' }]
        : []),
      { asset_type: 'ui', asset_key: uiFrame, min_version: 'v1.0.0' },
    ],
    publishing: {
      asset_type: 'pet',
      current_bundle_version: null,
      last_published_r2_prefix: null,
      last_published_at: null,
    },
  };

  return {
    petId,
    rank,
    form,
    hasUltimate,
    progressionType,
    hasWings,
    entityArchetype: axes.entity_archetype,
    motionRig: axes.motion_rig,
    culturalMotifs: [...axes.cultural_motif],
    compositionGeometry: axes.composition_geometry,
    poseArchetype: resolvedPose,
    expressionStyle: resolvedExpression,
    anchorForm: axes.anchor_form ?? null,
    ...(axes.traits ? { appliedTraits: axes.traits } : {}),
    motionPreset: axes.motion_rig,
    tierBudgetSummary,
    elementMaterialBlend,
    negativePrompt: effectiveNegativePrompt,
    prompts: {
      '01_concept.txt': conceptPrompt,
      '02_clean_pass.txt': cleanPassPrompt,
      '03_evolution.txt': evolutionPrompt,
      '04_skill_card.txt': skillCardPrompt,
      '05_audio_sfx.txt': audioPrompt,
      '06_back_aura.txt': backAuraPrompt,
    },
    blueprintDraft,
  };
}

const CONTRASTING_MOTIF_PAIRS: ReadonlyArray<readonly [CulturalMotif, CulturalMotif]> = [
  ['xuanhuan', 'cyber_mecha'],
  ['gothic_abyss', 'royal_celestial'],
  ['tribal_primal', 'cyber_mecha'],
  ['mythic_ancient', 'cyber_mecha'],
  ['xuanhuan', 'gothic_abyss'],
  ['tribal_primal', 'royal_celestial'],
];

const ARCHETYPE_COMPATIBLE_RIGS: Record<EntityArchetype, readonly MotionRig[]> = {
  beast_mythic: ['grounded_small', 'grounded_agile', 'grounded_heavy', 'floating_hover', 'serpentine_coil'],
  humanoid_avatar: ['grounded_agile', 'grounded_heavy', 'floating_hover'],
  elemental_cosmic: ['floating_hover', 'serpentine_coil', 'radiant_emblem', 'grounded_small'],
  living_relic: ['radiant_emblem', 'floating_hover', 'grounded_heavy'],
  duo_swarm: ['grounded_agile', 'floating_hover', 'grounded_small'],
};

const CONTRASTING_ELEMENT_MATERIAL: ReadonlyArray<{
  element: (typeof PET_ELEMENTS)[number];
  material: DesignMaterial;
  noun: string;
}> = [
  { element: 'wood', material: 'mecha', noun: 'Cơ Giáp Sinh Học Ngũ Mộc' },
  { element: 'fire', material: 'shadow_cloth', noun: 'Lụa Hỏa Hồn Ma Mị' },
  { element: 'water', material: 'crystal', noun: 'Tinh Băng Thâm Hải' },
  { element: 'earth', material: 'pure_energy', noun: 'Cự Thạch Năng Lượng Địa Mạch' },
  { element: 'metal', material: 'organic', noun: 'Linh Thú Kim Tiêm Sinh Thể' },
  { element: 'light', material: 'armored_metal', noun: 'Thánh Khí Nhật Luân Cổ' },
  { element: 'dark', material: 'crystal', noun: 'Hư Không Tử Tinh Đoạt Hồn' },
];

function pick<T>(items: readonly T[], rng: () => number): T {
  const idx = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[idx] as T;
}

/**
 * Generates an unexpected combinatorial SOP v3.3 mutation pairing contrasting motifs,
 * materials, and composition geometries while respecting SOP Law 4 (`currentWingRatio >= 25%`
 * automatically excludes `winged_majesty`).
 */
export function generateRandomMutation(
  currentWingRatio = 0,
  rng: () => number = Math.random,
  traitRegistry: PetTraitRegistry = DEFAULT_TRAIT_REGISTRY,
): RandomMutationSuggestion {
  const effectiveRatioPercent =
    currentWingRatio > 0 && currentWingRatio < 1 ? currentWingRatio * 100 : currentWingRatio;
  const allowWings = effectiveRatioPercent < 25;

  const anchorPool = allowWings
    ? SILHOUETTE_ANCHORS
    : SILHOUETTE_ANCHORS.filter((a) => a !== 'winged_majesty');

  const pair = pick(CONTRASTING_ELEMENT_MATERIAL, rng);
  const rank = pick(PET_RANKS, rng);
  const form = pick(PET_FORMS, rng);
  const tier = rank;
  const entity_archetype = pick(ENTITY_ARCHETYPES, rng);
  const rigPool = ARCHETYPE_COMPATIBLE_RIGS[entity_archetype];
  const motion_rig = pick(rigPool, rng);
  const motifPair = pick(CONTRASTING_MOTIF_PAIRS, rng);
  const composition_geometry: CompositionGeometry =
    entity_archetype === 'living_relic' || rank === 'ancient'
      ? pick(['sacred_symmetry', 'spiral_vortex', 'dominant_monolith'] as const, rng)
      : pick(COMPOSITION_GEOMETRIES, rng);
  const silhouette_anchor = pick(anchorPool, rng);
  const vibe =
    !isSPlusRank(rank) && form === 1
      ? 'playful_bright'
      : pick(VIBE_TONES.filter((v) => v !== 'playful_bright'), rng);

  const compatiblePosePool: readonly PoseArchetype[] =
    composition_geometry === 'sacred_symmetry' || motion_rig === 'radiant_emblem'
      ? ['sacred_meditation', 'sovereign_command', 'gentle_grace']
      : motion_rig === 'grounded_heavy'
        ? ['colossus_guard', 'mighty_surge', 'sovereign_command']
        : motion_rig === 'floating_hover'
          ? [
              'serene_drift',
              'gentle_grace',
              'perched_leisure',
              'sovereign_command',
              'mighty_surge',
              'dynamic_strike',
              'acrobatic_twist',
            ]
          : [
              'predator_prowl',
              'dynamic_strike',
              'mighty_surge',
              'sovereign_command',
              'acrobatic_twist',
              'gentle_grace',
            ];
  const pose_archetype = pick(compatiblePosePool, rng);
  const anchor_form = pick(ANCHOR_FORMS_BY_SILHOUETTE[silhouette_anchor], rng);
  const expressionPool: readonly ExpressionStyle[] =
    !isSPlusRank(rank) && form === 1
      ? ['gentle_dreamy', 'mischievous_smirk', 'fierce_battle']
      : EXPRESSION_STYLES;
  const expression = pick(expressionPool, rng);

  const propPoolByArchetype: Record<EntityArchetype, readonly string[]> = {
    humanoid_avatar: [
      'slender_epic_humanoid',
      'compact_sd_warrior',
      'heroic_martial_avatar',
      'colossal_armored_titan',
      'mystic_doll_caster',
      'chibi_mecha_frame',
      'winged_centaur_hybrid',
    ],
    beast_mythic: [
      'sleek_quadruped_beast',
      'eastern_serpent_dragon',
      'western_wyvern_drake',
      'avian_mythic_phoenix',
      'armored_insectoid',
      'abyssal_leviathan',
      'colossal_behemoth',
      'arachnid_multi_limbed',
    ],
    elemental_cosmic: [
      'legless_elemental_spirit',
      'geometric_core_golem',
      'amorphous_slime_wisp',
      'floating_bust_colossus',
    ],
    living_relic: ['sentient_sacred_relic', 'geometric_core_golem'],
    duo_swarm: ['commander_and_guardian', 'compact_sd_warrior'],
  };

  const traits = randomizeTraitBundle(
    traitRegistry,
    allowWings,
    rng,
    propPoolByArchetype[entity_archetype],
    silhouette_anchor === 'winged_majesty',
  );
  const selectedBack =
    findTrait(traitRegistry, 'back_structure', traits.back_structure) ??
    traitRegistry.categories.back_structure[0];
  const weaponTrait =
    findTrait(traitRegistry, 'weapon_system', traits.weapon_system) ??
    traitRegistry.categories.weapon_system[0];
  const poseTrait =
    findTrait(traitRegistry, 'pose_trait', traits.pose_trait) ??
    traitRegistry.categories.pose_trait[0];
  const exprTrait =
    findTrait(traitRegistry, 'expression_trait', traits.expression_trait) ??
    traitRegistry.categories.expression_trait[0];
  const speciesTrait =
    findTrait(traitRegistry, 'species_motif', traits.species_motif) ??
    traitRegistry.categories.species_motif[0];
  const bodyPropId = traits.body_proportion ?? 'compact_sd_warrior';

  const motifLabels = motifPair.map((m) => CULTURAL_MOTIF_SPECS[m].label).join(' × ');
  const anchorLabel = selectedBack.label;
  const compositionLabel = COMPOSITION_GEOMETRY_SPECS[composition_geometry].label;
  const poseLabel = poseTrait.label;
  const expressionLabel = exprTrait.label;
  const elementLabel = ELEMENT_SPECS[pair.element].label;
  const materialLabel = MATERIAL_SPECS[pair.material].label;

  const suffix = Math.floor(rng() * 900 + 100);
  const suggestedPetId = `${pair.element}_${entity_archetype}_${motifPair[0]}_${suffix}`
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .slice(0, 64);

  const suggestedPetName = `${pair.noun} (${motifLabels})`;
  const attackStyle: 'melee' | 'ranged' =
    entity_archetype === 'living_relic' ||
    entity_archetype === 'elemental_cosmic' ||
    motion_rig === 'radiant_emblem' ||
    ['quad_x_cannon_arsenal', 'dual_heavy_cannons', 'astral_bow_greatbow', 'railgun_sniper_lance', 'grimoire_orbs_lantern', 'orbital_funnel_bits', 'guzheng_zither_strings', 'celestial_pipa_lute', 'floating_tarot_deck', 'orbital_laser_ring'].includes(weaponTrait.id)
      ? 'ranged'
      : 'melee';

  const seed = `Dị biến ${pair.noun}: chủng loài ${speciesTrait.label}, hệ ${elementLabel} (${materialLabel}), vũ khí ${weaponTrait.label}, dáng ${poseLabel}, thần thái ${expressionLabel}, phối đối lập giữa ${motifLabels}, bố cục ${compositionLabel} và khung ${anchorLabel}.`;
  const skillName = `Dị Biến ${elementLabel} Ấn`;
  const skillDescription = `Kích hoạt ${skillName} với ${weaponTrait.label} & ${anchorLabel}, bùng nổ ${elementLabel} theo phong cách ${motifLabels}.`;

  const axes: PetDesignAxes = {
    element: pair.element,
    tier,
    rank,
    form,
    material: pair.material,
    entity_archetype,
    motion_rig,
    cultural_motif: [motifPair[0], motifPair[1]],
    composition_geometry,
    silhouette_anchor,
    anchor_form,
    vibe,
    pose_archetype,
    expression,
    traits,
    seed,
  };

  return {
    axes,
    suggestedPetId,
    suggestedPetName,
    attackStyle,
    skillName,
    skillDescription,
    mutationRationale: `Phối đối lập [${motifLabels}] + [${bodyPropId} / ${speciesTrait.id} / ${weaponTrait.id} / ${selectedBack.id}] (${allowWings ? 'Wing Quota an toàn' : 'Đã khóa không cánh do Wing Quota >= 25%'})`,
  };
}
