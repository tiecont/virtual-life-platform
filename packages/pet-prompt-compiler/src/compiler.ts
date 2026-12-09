import {
  isFixedLegendaryTier,
  type PetBlueprintV32,
} from '@aetheria/asset-manifest-core';
import {
  BODY_PLAN_SPECS,
  ELEMENT_SPECS,
  MATERIAL_SPECS,
  SILHOUETTE_ANCHOR_SPECS,
  TIER_BUDGET_SPECS,
  VIBE_SPECS,
  WORLD_LOCK_COMMON_1_LIGHT,
  WORLD_LOCK_V3_DARK,
  lookupElementMaterialBlend,
} from './matrices';
import type {
  CompilePetOptions,
  CompiledPromptBundle,
  PetDesignAxes,
  WingQuotaReport,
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

/**
 * Builds SOP v3.2 Dynamic Negative Prompt:
 * - Always injects `NO WINGS` when `silhouette_anchor !== 'winged_majesty'`
 * - Injects `no chibi` when `tier !== 'common_1'`
 * - Restricts giant galaxy halo rings for `common_1..3` and `S`
 */
export function buildDynamicNegative(axes: PetDesignAxes): string {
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

function defaultPetId(axes: PetDesignAxes): string {
  return `${axes.element}_${axes.material}_${axes.tier.toLowerCase()}`
    .replace(/[^a-z0-9_]+/g, '_')
    .slice(0, 64);
}

/**
 * Deterministic Tier-1 Rule Engine (0ms): compiles 7 design axes into all 5 SOP v3.2
 * prompt files plus a valid `blueprint.json` v3.2 draft.
 */
export function compilePetPrompts(
  axes: PetDesignAxes,
  options: CompilePetOptions = {},
): CompiledPromptBundle {
  const petId = (options.petId?.trim() || defaultPetId(axes)).toLowerCase();
  const elementSpec = ELEMENT_SPECS[axes.element];
  const materialSpec = MATERIAL_SPECS[axes.material];
  const bodySpec = BODY_PLAN_SPECS[axes.body_plan];
  const anchorSpec = SILHOUETTE_ANCHOR_SPECS[axes.silhouette_anchor];
  const vibeSpec = VIBE_SPECS[axes.vibe];

  const progressionType = isFixedLegendaryTier(axes.tier) ? 'fixed_legendary' : 'evolvable';
  const worldLock = axes.tier === 'common_1' ? WORLD_LOCK_COMMON_1_LIGHT : WORLD_LOCK_V3_DARK;
  const tierBudgetSummary = TIER_BUDGET_SPECS[axes.tier];
  const elementMaterialBlend = lookupElementMaterialBlend(axes.element, axes.material);
  const negativePrompt = buildDynamicNegative(axes);
  const petName = options.petName?.trim() || `${petId}`;
  const attackStyle = options.attackStyle ?? 'melee';
  const skillId = options.skillId?.trim() || `${petId}_signature_skill`;
  const skillName = options.skillName?.trim() || 'Tuyệt Kỹ Nguyên Tố';
  const skillDescription =
    options.skillDescription?.trim() ||
    `Unleashing ${skillName} (${elementSpec.label} / ${materialSpec.label})`;
  const nowIso = options.nowIso ?? new Date().toISOString();

  const conceptPrompt = [
    worldLock,
    `Subject: ${axes.seed.trim() || petName}.`,
    `Element & Palette (${elementSpec.label}): ${elementSpec.palette}; motifs: ${elementSpec.motifs}.`,
    `Material Surface Blending: ${elementMaterialBlend} (${materialSpec.visual}).`,
    `Anatomy & Stance: ${bodySpec.prompt}.`,
    `Silhouette Focus: ${anchorSpec.prompt}.`,
    `Tier Design Budget (${axes.tier}): ${tierBudgetSummary}.`,
    `Vibe & Expression: ${vibeSpec.prompt}.`,
    `Negative constraints: ${negativePrompt}.`,
  ].join('\n\n');

  const cleanPassPrompt = [
    'Clean production sprite pass based strictly on the attached concept art.',
    'Preserve 100% of the creature\'s exact design, pose, face, armor, weapons, dynamic tapered lineart, and glossy Flash vector gradients.',
    axes.tier === 'common_1'
      ? 'Keep clean crisp edges on a flat pure white (#FFFFFF) background with zero cast floor shadow or floating dust.'
      : 'Remove any cast shadow, floating detached dust, soft foggy outer glow/mist bleeding into the background, and background magic rings so the character has razor-clean solid outer silhouette edges on a flat solid deep midnight-navy (#0B0A18) background for lossless AI alpha matting.',
    'Do not redesign or alter proportions.',
    `Negative constraints: ${negativePrompt}.`,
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
    `2010s Asian Flash anime RPG skill card illustration (16:9 / 4:3) featuring the attached ${petName}, preserving exact proportions, tapered lineart, and glossy vector gradient shading of the attached sprite.`,
    `Dynamic action close-up shot unleashing: ${skillDescription}.`,
    `Dramatic angular speed lines and stylized hard-edged ${elementMaterialBlend} energy burst background.`,
    'High contrast focal point centered in frame, readable at small UI scale.',
    'Negative constraints: no text, no numbers, no card frame border, no 3D render.',
  ].join('\n\n');

  const audioPrompt = [
    `=== 05_audio_sfx.txt for ${petName} (${petId}) ===`,
    `Element fallback: ${elementSpec.fallbackAudioVfx} | Material timbre: ${materialSpec.sfx}`,
    `4A. attack_normal.wav (0.4s-0.8s): Punchy ${attackStyle} strike with ${materialSpec.sfx} and crisp ${axes.element} impact burst, clean -14 LUFS target.`,
    `4B. skill_${skillId}.wav (1.0s-1.8s): Dramatic charge-up chime + unleashed ${skillName} burst combining ${materialSpec.sfx} + ${vibeSpec.label} resonance.`,
    `4C. hit_voice.wav (0.25s-0.5s): Sharp metallic/crystalline recoil hit reaction matching ${materialSpec.label}.`,
    `4D. faint.wav (0.6s-1.2s): Descending resonant power-down dissipate effect in ${axes.element} tone.`,
    `4E. victory.wav (0.7s-1.3s): Bright triumphant crystalline/fanfare flourish in ${elementSpec.label} timbre.`,
  ].join('\n');

  const needsBackAura = ['galaxy', 'galaxy_awakened', 'titan', 'ancient', 'legendary'].includes(
    axes.tier,
  );
  const vfxImpact = `vfx_${axes.element}_${axes.material}_slash`;
  const vfxCardImpact = `vfx_${axes.element}_${axes.material}_burst`;
  const uiFrame = `card_frame_${axes.element}`;

  const blueprintDraft: PetBlueprintV32 = {
    schema_version: '3.2.0',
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
        body_plan: axes.body_plan,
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
      motion_preset: bodySpec.motionPreset,
      idle: { motion: `${bodySpec.motionPreset}_idle`, ambient_vfx: vfxImpact },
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
    motionPreset: bodySpec.motionPreset,
    tierBudgetSummary,
    elementMaterialBlend,
    negativePrompt,
    prompts: {
      '01_concept.txt': conceptPrompt,
      '02_clean_pass.txt': cleanPassPrompt,
      '03_evolution.txt': evolutionPrompt,
      '04_skill_card.txt': skillCardPrompt,
      '05_audio_sfx.txt': audioPrompt,
    },
    blueprintDraft,
  };
}
