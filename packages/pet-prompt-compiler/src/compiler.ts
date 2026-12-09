import {
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  PET_ELEMENTS,
  ALL_PET_TIERS,
  isFixedLegendaryTier,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
  type PetBlueprintV33,
} from '@aetheria/asset-manifest-core';
import {
  COMPOSITION_GEOMETRY_SPECS,
  CULTURAL_MOTIF_SPECS,
  ELEMENT_SPECS,
  ENTITY_ARCHETYPE_SPECS,
  LEGACY_BODY_PLAN_MAP,
  MATERIAL_SPECS,
  MOTION_RIG_SPECS,
  SILHOUETTE_ANCHOR_SPECS,
  TIER_BUDGET_SPECS,
  VIBE_SPECS,
  WORLD_LOCK_V33_COMMON_1_LIGHT,
  WORLD_LOCK_V33_DARK,
  lookupElementMaterialBlend,
} from './matrices';
import {
  SILHOUETTE_ANCHORS,
  VIBE_TONES,
  type BodyPlan,
  type CompilePetOptions,
  type CompiledPromptBundle,
  type DesignMaterial,
  type PetDesignAxes,
  type PetDesignAxesInput,
  type RandomMutationSuggestion,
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

/**
 * Normalizes SOP v3.3 axes and seamlessly migrates legacy SOP v3.2 `body_plan`
 * inputs to the decoupled `(entity_archetype, motion_rig)` pair + creative axes.
 */
export function normalizePetDesignAxes(input: PetDesignAxesInput): PetDesignAxes {
  const mappedLegacy = input.body_plan ? mapLegacyBodyPlanToV33(input.body_plan) : null;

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

  return {
    element: input.element,
    tier: input.tier,
    material: input.material,
    entity_archetype,
    motion_rig,
    cultural_motif,
    composition_geometry,
    silhouette_anchor: input.silhouette_anchor,
    vibe: input.vibe,
    seed: input.seed,
    ...(input.body_plan ? { body_plan: input.body_plan } : {}),
  };
}

/**
 * Builds SOP v3.3 Dynamic Negative Prompt:
 * - Always injects `NO WINGS` when `silhouette_anchor !== 'winged_majesty'`
 * - Injects `no chibi` when `tier !== 'common_1'`
 * - Restricts giant galaxy halo rings for `common_1..3` and `S`
 */
export function buildDynamicNegative(input: PetDesignAxesInput): string {
  const axes = normalizePetDesignAxes(input);
  const parts = [...BASE_NEGATIVE];
  if (axes.silhouette_anchor !== 'winged_majesty') {
    parts.push('NO WINGS', 'no feathered wings', 'no insect wings', 'no energy wings');
  }
  if (axes.tier !== 'common_1') {
    parts.push('no chibi', 'no baby proportions', 'no oversized cute head', 'no cute round cartoon eyes');
  }
  if (['common_1', 'common_2', 'common_3', 'S'].includes(axes.tier)) {
    parts.push('no giant galaxy halo ring behind back', 'no excessive visual clutter');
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

function defaultPetId(axes: PetDesignAxes): string {
  return `${axes.element}_${axes.entity_archetype}_${axes.tier.toLowerCase()}`
    .replace(/[^a-z0-9_]+/g, '_')
    .slice(0, 64);
}

/**
 * Deterministic Tier-1 Rule Engine (0ms): compiles SOP v3.3 decoupled combinatorial axes
 * into all 5 prompt files plus a valid `blueprint.json` v3.3 draft.
 */
export function compilePetPrompts(
  input: PetDesignAxesInput,
  options: CompilePetOptions = {},
): CompiledPromptBundle {
  const axes = normalizePetDesignAxes(input);
  const petId = (options.petId?.trim() || defaultPetId(axes)).toLowerCase();
  const elementSpec = ELEMENT_SPECS[axes.element];
  const materialSpec = MATERIAL_SPECS[axes.material];
  const archetypeSpec = ENTITY_ARCHETYPE_SPECS[axes.entity_archetype];
  const rigSpec = MOTION_RIG_SPECS[axes.motion_rig];
  const motifSpecs = axes.cultural_motif.map((m) => CULTURAL_MOTIF_SPECS[m]);
  const compositionSpec = COMPOSITION_GEOMETRY_SPECS[axes.composition_geometry];
  const anchorSpec = SILHOUETTE_ANCHOR_SPECS[axes.silhouette_anchor];
  const vibeSpec = VIBE_SPECS[axes.vibe];

  const progressionType = isFixedLegendaryTier(axes.tier) ? 'fixed_legendary' : 'evolvable';
  const worldLock =
    axes.tier === 'common_1' ? WORLD_LOCK_V33_COMMON_1_LIGHT : WORLD_LOCK_V33_DARK;
  const tierBudgetSummary = TIER_BUDGET_SPECS[axes.tier];
  const elementMaterialBlend = lookupElementMaterialBlend(axes.element, axes.material);
  const negativePrompt = buildDynamicNegative(axes);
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

  const isUnarmedLevitation =
    axes.entity_archetype === 'humanoid_avatar' &&
    axes.silhouette_anchor !== 'oversized_weapon' &&
    attackStyle === 'ranged';

  const effectiveNegativePrompt = isUnarmedLevitation
    ? `${negativePrompt}, no handheld sword, no spear, no halberd, no bulky medieval knight armor, no symmetrical circular halo ring behind head, no traditional Xianxia robe, no busy gold trim clutter, no big round anime head, no close-up portrait, no giant human figure filling the frame`
    : negativePrompt;

  const needsBackAura = [
    'legendary',
    'mega_s',
    'galaxy',
    'galaxy_awakened',
    'titan',
    'ancient',
    'special_fantasy',
  ].includes(axes.tier);

  const conceptParts = [
    worldLock,
    `Subject: ${seedSubject}.`,
    `Element & Palette (${elementSpec.label}): ${elementSpec.palette}; motifs: ${elementSpec.motifs}.`,
    `Material Surface Blending: ${elementMaterialBlend} (${materialSpec.visual}).`,
    `Entity Archetype (${axes.entity_archetype}): ${archetypeSpec.prompt}.`,
    `Motion Rig Posture (${axes.motion_rig}): ${rigSpec.prompt}.`,
    `Cultural Motif Blend (${axes.cultural_motif.join(' + ')}): ${motifSpecs.map((s) => s.prompt).join(' fused with ')}.`,
    `Composition & Camera Geometry (${axes.composition_geometry}): ${compositionSpec.prompt}.`,
    `Silhouette Focus: ${anchorSpec.prompt}.`,
    ...(isUnarmedLevitation
      ? [
          'Camera Scale & Pose: wide zoomed-out distant shot — render the slender long-legged figure SMALL in the center-lower middle (tiny head < 1/12 image height, full slender body only ~45-50% of canvas height, never filling 70%+ of height); head gently tilted looking sideways, slender legs tucked/pointed diagonally in stylized high-contrast stockings/heels, delicate hands cradling a floating luminous blossom/prism while colossal fantasy structures tower high above her head and explode wide to both sides — zero handheld weapon, zero upright front-facing stance.',
        ]
      : []),
    `Tier Design Budget (${axes.tier}): ${tierBudgetSummary}.`,
    `Vibe & Expression: ${vibeSpec.prompt}.`,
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
    progressionType === 'evolvable'
      ? [
          `Image-to-Image evolution pass from ${petId} (${axes.tier}) to next common evolution tier.`,
          `Preserve exact facial identity, eyes, and core color palette (${elementSpec.palette}).`,
          'Sharpen armor/crest plates, expand silhouette confidence slightly while maintaining Flash vector gradient DNA.',
          `Negative constraints: ${negativePrompt}.`,
        ].join('\n\n')
      : null;

  const skillCardPrompt = [
    `2010s Asian Flash anime RPG skill card illustration (16:9 / 4:3) featuring the attached ${petName}, preserving exact proportions, color-matched tapered ink lineart, and crisp cel/vector shading of the attached sprite.`,
    `Dynamic action close-up shot unleashing: ${skillDescription}.`,
    `Dramatic angular speed lines and stylized hard-edged ${elementMaterialBlend} energy burst background matching ${axes.cultural_motif.join(' + ')} aesthetics.`,
    'High contrast focal point centered in frame, readable at small UI scale.',
    'Negative constraints: no text, no numbers, no card frame border, no 3D render.',
  ].join('\n\n');

  const audioTimbre =
    axes.material === 'mecha' &&
    ['ethereal_dreamy', 'regal_mystic', 'ancient_divine'].includes(axes.vibe)
      ? 'precision crystalline servo chime, shimmering harmonic prism hum, luminous ethereal resonance'
      : materialSpec.sfx;

  const audioPrompt = [
    `=== 05_audio_sfx.txt for ${petName} (${petId}) ===`,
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
        `Aura Identity (${petName} · ${axes.tier}): concentric geometric sacred rings, curling baroque neon filigree rays, and radiant starlight/rune sigils matching (${elementSpec.palette}; motifs: ${elementSpec.motifs}) and (${axes.cultural_motif.join(' + ')}) motif geometry.`,
        'Centered symmetrically with at least 15% empty margin on all four sides, crisp luminous white-core arcs fading cleanly to pure #000000 black before frame edges so rotation animation loops cleanly.',
        'Negative constraints: no character, no person, no creature, no face, no body, no text, no UI border, no 3D render.',
      ].join('\n\n')
    : null;
  const vfxImpact = `vfx_${axes.element}_${axes.material}_slash`;
  const vfxCardImpact = `vfx_${axes.element}_${axes.material}_burst`;
  const uiFrame = `card_frame_${axes.element}`;

  const blueprintDraft: PetBlueprintV33 = {
    schema_version: '3.3.0',
    pet: {
      id: petId,
      name: petName,
      element: axes.element,
      tier: axes.tier,
      progression_type: progressionType,
      design_axes: {
        element: axes.element,
        tier: axes.tier,
        material: axes.material,
        entity_archetype: axes.entity_archetype,
        motion_rig: axes.motion_rig,
        cultural_motif: [...axes.cultural_motif],
        composition_geometry: axes.composition_geometry,
        silhouette_anchor: axes.silhouette_anchor,
        vibe: axes.vibe,
        has_wings: anchorSpec.hasWings,
        seed: axes.seed.trim() || petName,
      },
      attack_style: attackStyle,
      scale_ratio: axes.tier === 'common_1' ? 0.78 : axes.tier === 'titan' ? 1.05 : 0.9,
      acquisition: {
        methods: ['stage_boss_drop', 'shard_exchange'],
        album_hint: `Thu thập ${petName} qua ải Chiến Dịch hoặc ghép Mảnh.`,
      },
      evolution:
        progressionType === 'evolvable'
          ? { next_pet_id: `${petId}_next`, min_level: 10, stone_cost: 25 }
          : null,
      fixed_upgrade:
        progressionType === 'fixed_legendary'
          ? {
              max_stars: 5,
              breakthrough_levels: [25, 45, 65],
              aura_vfx_by_star: {
                '3': `vfx_aura_${axes.element}_t1`,
                '5': `vfx_aura_${axes.element}_t2`,
              },
            }
          : null,
      base_stats: {
        hp: progressionType === 'fixed_legendary' ? 1580 : 1220,
        atk: progressionType === 'fixed_legendary' ? 195 : 140,
        def: progressionType === 'fixed_legendary' ? 110 : 80,
        crit_rate: 0.15,
      },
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
        hit_stop_ms: 70,
        camera_shake: 'medium',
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
    skill_cards: [
      {
        id: skillId,
        name: skillName,
        type: 'active_card',
        rarity: axes.tier,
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
        cost: { mana: 100, rage: 60 },
        cooldown_turns: 2,
        description: skillDescription,
        execution_sequence: [
          {
            step: 1,
            action: 'PLAY_CARD_CUTIN',
            dim_backdrop: 0.65,
            pet_motion: 'skill_cast_raise',
            duration_ms: 650,
          },
          {
            step: 2,
            action: 'BOARD_MUTATE',
            operation: 'CONVERT_GEMS',
            params: { from: 'earth', to: 'sword', max_count: 3 },
            board_vfx: 'vfx_board_wood_crystal_bloom',
            duration_ms: 380,
          },
          {
            step: 3,
            action: 'DEAL_DAMAGE',
            formula: "atk * 1.45 + COUNT_GEMS('sword') * 55",
            vfx: vfxCardImpact,
            hit_stop_ms: 110,
            camera_shake: 'heavy',
          },
        ],
      },
    ],
    asset_dependencies: [
      { asset_type: 'vfx', asset_key: vfxCardImpact, min_version: 'v1.0.0' },
      { asset_type: 'vfx', asset_key: 'vfx_board_wood_crystal_bloom', min_version: 'v1.0.0' },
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
    progressionType,
    hasWings: anchorSpec.hasWings,
    entityArchetype: axes.entity_archetype,
    motionRig: axes.motion_rig,
    culturalMotifs: [...axes.cultural_motif],
    compositionGeometry: axes.composition_geometry,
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
): RandomMutationSuggestion {
  const effectiveRatioPercent =
    currentWingRatio > 0 && currentWingRatio < 1 ? currentWingRatio * 100 : currentWingRatio;
  const allowWings = effectiveRatioPercent < 25;

  const anchorPool = allowWings
    ? SILHOUETTE_ANCHORS
    : SILHOUETTE_ANCHORS.filter((a) => a !== 'winged_majesty');

  const highTiers = ALL_PET_TIERS.filter((t) => t !== 'common_2' && t !== 'common_3');
  const pair = pick(CONTRASTING_ELEMENT_MATERIAL, rng);
  const tier = pick(highTiers, rng);
  const entity_archetype = pick(ENTITY_ARCHETYPES, rng);
  const rigPool = ARCHETYPE_COMPATIBLE_RIGS[entity_archetype];
  const motion_rig = pick(rigPool, rng);
  const motifPair = pick(CONTRASTING_MOTIF_PAIRS, rng);
  const composition_geometry: CompositionGeometry =
    entity_archetype === 'living_relic' || tier === 'ancient'
      ? pick(['sacred_symmetry', 'spiral_vortex', 'dominant_monolith'] as const, rng)
      : pick(COMPOSITION_GEOMETRIES, rng);
  const silhouette_anchor = pick(anchorPool, rng);
  const vibe =
    tier === 'common_1'
      ? 'playful_bright'
      : pick(VIBE_TONES.filter((v) => v !== 'playful_bright'), rng);

  const archetypeLabel = ENTITY_ARCHETYPE_SPECS[entity_archetype].label;
  const motifLabels = motifPair.map((m) => CULTURAL_MOTIF_SPECS[m].label).join(' × ');
  const anchorLabel = SILHOUETTE_ANCHOR_SPECS[silhouette_anchor].label;
  const compositionLabel = COMPOSITION_GEOMETRY_SPECS[composition_geometry].label;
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
    motion_rig === 'radiant_emblem'
      ? 'ranged'
      : 'melee';

  const seed = `Dị biến ${pair.noun}: thực thể thuộc nhóm ${archetypeLabel} kết hợp đối lập giữa ${motifLabels}, bố cục ${compositionLabel} và điểm nhấn ${anchorLabel} (${materialLabel} hệ ${elementLabel}).`;
  const skillName = `Dị Biến ${elementLabel} Ấn`;
  const skillDescription = `Kích hoạt ${skillName} với ${anchorLabel}, bùng nổ ${elementLabel} theo phong cách ${motifLabels}.`;

  const axes: PetDesignAxes = {
    element: pair.element,
    tier,
    material: pair.material,
    entity_archetype,
    motion_rig,
    cultural_motif: [motifPair[0], motifPair[1]],
    composition_geometry,
    silhouette_anchor,
    vibe,
    seed,
  };

  return {
    axes,
    suggestedPetId,
    suggestedPetName,
    attackStyle,
    skillName,
    skillDescription,
    mutationRationale: `Phối đối lập [${motifLabels}] + [${archetypeLabel}/${motion_rig}] (${allowWings ? 'Wing Quota an toàn' : 'Đã khóa không cánh do Wing Quota >= 25%'})`,
  };
}
