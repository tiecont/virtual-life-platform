import { describe, expect, it } from 'vitest';
import {
  FIXED_LEGENDARY_TIERS,
  validatePetBlueprintV33,
} from '@aetheria/asset-manifest-core';
import {
  BODY_PLANS,
  SILHOUETTE_ANCHORS,
  buildDynamicNegative,
  compilePetPrompts,
  computeWingQuota,
  generateRandomMutation,
  mapLegacyBodyPlanToV33,
  type PetDesignAxes,
  type PetDesignAxesInput,
} from '../src/index';

const BASE_AXES: PetDesignAxes = {
  element: 'wood',
  tier: 'S',
  material: 'crystal',
  entity_archetype: 'beast_mythic',
  motion_rig: 'grounded_agile',
  cultural_motif: ['xuanhuan', 'tribal_primal'],
  composition_geometry: 'asymmetric_dynamic',
  silhouette_anchor: 'asymmetric_limb',
  vibe: 'fierce_agile',
  seed: 'Bọ ngựa tinh thể ngọc bích rừng cổ với 1 càng lưỡi liềm khổng lồ bất đối xứng',
};

describe('pet-prompt-compiler (SOP v3.3)', () => {
  it('injects NO WINGS dynamically for all non-winged silhouette anchors and omits it only for winged_majesty', () => {
    for (const anchor of SILHOUETTE_ANCHORS) {
      const negative = buildDynamicNegative({ ...BASE_AXES, silhouette_anchor: anchor });
      if (anchor === 'winged_majesty') {
        expect(negative).not.toContain('NO WINGS');
      } else {
        expect(negative).toContain('NO WINGS');
      }
    }
  });

  it('tracks the 25% wing quota warning threshold accurately', () => {
    const safeCatalog = [
      { has_wings: true },
      { has_wings: false },
      { has_wings: false },
      { has_wings: false },
    ];
    expect(computeWingQuota(safeCatalog)).toEqual({
      wingedCount: 1,
      totalCount: 4,
      ratioPercent: 25,
      limitPercent: 25,
      exceedsLimit: false,
    });

    const excessCatalog = [{ has_wings: true }, { has_wings: true }, { has_wings: false }];
    const over = computeWingQuota(excessCatalog);
    expect(over.exceedsLimit).toBe(true);
    expect(over.ratioPercent).toBeGreaterThan(25);
  });

  it('enforces fixed_legendary, simultaneous_idle, and null 03_evolution.txt for all S+ tiers', () => {
    for (const tier of FIXED_LEGENDARY_TIERS) {
      const bundle = compilePetPrompts(
        { ...BASE_AXES, tier },
        { petId: `test_${tier.toLowerCase()}`, petName: `Pet ${tier}` },
      );
      expect(bundle.progressionType).toBe('fixed_legendary');
      expect(bundle.prompts['03_evolution.txt']).toBeNull();
      expect(bundle.blueprintDraft.schema_version).toBe('3.3.0');
      expect(bundle.blueprintDraft.pet.progression_type).toBe('fixed_legendary');
      expect(bundle.blueprintDraft.pet.evolution).toBeNull();
      expect(bundle.blueprintDraft.choreography.battle_entry).toBe('simultaneous_idle');
      expect(bundle.blueprintDraft.choreography.motion_rig).toBe('grounded_agile');
      expect(validatePetBlueprintV33(bundle.blueprintDraft)).toEqual({
        valid: true,
        errors: [],
      });
    }
  });

  it('keeps backward compatibility for all legacy body_plan blueprints and emits valid v3.3 blueprints', () => {
    for (const bodyPlan of BODY_PLANS) {
      const mapped = mapLegacyBodyPlanToV33(bodyPlan);
      const legacyInput: PetDesignAxesInput = {
        element: 'fire',
        tier: 'common_1',
        material: 'organic',
        body_plan: bodyPlan,
        silhouette_anchor: 'asymmetric_limb',
        vibe: 'playful_bright',
        seed: 'Cáo lửa nhỏ đuôi tia lửa',
      };
      const bundle = compilePetPrompts(legacyInput, {
        petId: `legacy_${bodyPlan}`,
        petName: `Legacy ${bodyPlan}`,
      });
      expect(bundle.entityArchetype).toBe(mapped.entity_archetype);
      expect(bundle.motionRig).toBe(mapped.motion_rig);
      expect(bundle.culturalMotifs).toEqual(['xuanhuan']);
      expect(bundle.compositionGeometry).toBe('asymmetric_dynamic');
      expect(bundle.prompts['01_concept.txt']).toContain('#FFFFFF');
      expect(bundle.prompts['03_evolution.txt']).toBeTypeOf('string');
      expect(validatePetBlueprintV33(bundle.blueprintDraft)).toEqual({
        valid: true,
        errors: [],
      });
    }
  });

  it('drops forced facing RIGHT for sacred_symmetry while preserving 2D Flash Vector DNA & constraints', () => {
    const bundle = compilePetPrompts(
      {
        element: 'light',
        tier: 'ancient',
        material: 'armored_metal',
        entity_archetype: 'living_relic',
        motion_rig: 'radiant_emblem',
        cultural_motif: ['mythic_ancient', 'royal_celestial'],
        composition_geometry: 'sacred_symmetry',
        silhouette_anchor: 'orbiting_relics',
        vibe: 'ancient_divine',
        seed: 'Nhật luân thánh vật cổ đại xoay đồng tâm rực rỡ',
      },
      { petId: 'light_solar_astrolabe_ancient', petName: 'Thái Dương Tinh Bàn' },
    );

    const concept = bundle.prompts['01_concept.txt'];
    expect(concept).toContain('#0B0A18');
    expect(concept).toContain('15% empty margin');
    expect(concept).toContain('no 3D render');
    expect(concept).toContain('sacred symmetry');
    expect(concept).not.toContain('facing RIGHT');

    expect(() =>
      compilePetPrompts({
        ...BASE_AXES,
        cultural_motif: ['xuanhuan', 'cyber_mecha', 'gothic_abyss'],
      }),
    ).toThrow(/1 or 2/);
  });

  it('generates contrasting Random Mutation combos and blocks winged_majesty when wing ratio >= 25%', () => {
    for (const ratio of [25, 30, 0.25]) {
      for (let i = 0; i < 50; i += 1) {
        const mutation = generateRandomMutation(ratio);
        expect(mutation.axes.silhouette_anchor).not.toBe('winged_majesty');
        expect(mutation.axes.cultural_motif.length).toBeGreaterThanOrEqual(1);
        expect(mutation.axes.cultural_motif.length).toBeLessThanOrEqual(2);
        const compiled = compilePetPrompts(mutation.axes, {
          petId: mutation.suggestedPetId,
          petName: mutation.suggestedPetName,
        });
        expect(validatePetBlueprintV33(compiled.blueprintDraft)).toEqual({
          valid: true,
          errors: [],
        });
      }
    }

    // Also verifies deterministically that rng hitting winged index is permitted only when ratio < 25%
    const safeWingMutation = generateRandomMutation(10, () => 0.99);
    expect(safeWingMutation.axes.silhouette_anchor).toBe('winged_majesty');
    const blockedWingMutation = generateRandomMutation(25, () => 0.99);
    expect(blockedWingMutation.axes.silhouette_anchor).not.toBe('winged_majesty');
  });

  it('compiles graceful ethereal anime spirit maidens cleanly without combat-only bias or crimson lock', () => {
    const bundle = compilePetPrompts(
      {
        element: 'dark',
        tier: 'mega_s',
        material: 'shadow_cloth',
        entity_archetype: 'humanoid_avatar',
        motion_rig: 'floating_hover',
        cultural_motif: ['gothic_abyss', 'royal_celestial'],
        composition_geometry: 'asymmetric_dynamic',
        silhouette_anchor: 'flowing_ribbons_tails',
        vibe: 'ethereal_dreamy',
        seed: 'Nữ tinh linh đêm trăng mặc đầm dạ hội lam tím, tóc bạc bay bồng bềnh và tay nâng hoa ánh sáng',
      },
      { petId: 'dark_moon_maiden_mega_s', petName: 'Nguyệt Hoa Tinh Linh' },
    );

    const concept = bundle.prompts['01_concept.txt'];
    expect(concept).toContain('fantasy creature/spirit character sprite');
    expect(concept).toContain('ethereal, dreamy, graceful noble elegance');
    expect(concept).toContain('#0B0A18');
    expect(concept).toContain('15% empty margin');
    expect(concept).toContain('NO WINGS');
    expect(concept).not.toContain('combat stance');
    expect(concept).not.toContain('blood crimson');
    expect(bundle.prompts['06_back_aura.txt']).toContain('#000000');
    expect(bundle.prompts['06_back_aura.txt']).toContain('no character');
    expect(validatePetBlueprintV33(bundle.blueprintDraft)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it('enforces 30/70 Pokiwar fantasy macro-silhouette without forced weapons/armor for unarmed ranged avatars and adds 06_back_aura.txt + refined mecha SFX', () => {
    const galaxyBundle = compilePetPrompts(
      {
        element: 'light',
        tier: 'galaxy',
        material: 'mecha',
        entity_archetype: 'humanoid_avatar',
        motion_rig: 'floating_hover',
        cultural_motif: ['royal_celestial', 'cyber_mecha'],
        composition_geometry: 'asymmetric_dynamic',
        silhouette_anchor: 'flowing_ribbons_tails',
        vibe: 'ethereal_dreamy',
        seed: 'Cyber-celestial spirit maiden cradling a prism blossom with giant curling ribbons.',
      },
      {
        petId: 'light_lumina_seraph_galaxy',
        petName: 'Thiên Cơ Lưu Quang',
        attackStyle: 'ranged',
        skillName: 'Lưu Quang Thiên Vũ',
        skillDescription: 'Unleashing sweeping prism ribbons and luminous feather sigils.',
      },
    );

    const concept = galaxyBundle.prompts['01_concept.txt'];
    expect(concept).toContain('wide zoomed-out');
    expect(concept).toContain('1/12');
    expect(concept).toContain('45-50%');
    expect(concept).toContain('6.5-7 head');
    expect(concept).toContain('cel/vector');
    expect(concept).toContain('Camera Scale & Pose: wide zoomed-out distant shot');
    expect(concept).toContain('no close-up portrait, no giant human figure filling the frame');
    expect(concept).toContain('no symmetrical circular halo ring behind head');
    expect(concept).toContain('no busy gold trim clutter');
    expect(concept).not.toContain('oversized weapon');
    expect(concept).not.toContain('halberd/scepter');
    expect(concept).not.toContain('..');

    const skillCard = galaxyBundle.prompts['04_skill_card.txt'];
    expect(skillCard).toContain('royal_celestial + cyber_mecha');
    expect(skillCard).not.toContain('Hoàng Gia');
    expect(skillCard).not.toContain('..');

    const audio = galaxyBundle.prompts['05_audio_sfx.txt'];
    expect(audio).toContain('precision crystalline servo chime');
    expect(audio).not.toContain('heavy bass mechanical slam');

    const aura = galaxyBundle.prompts['06_back_aura.txt'];
    expect(aura).toBeTypeOf('string');
    expect(aura).toContain('#000000');
    expect(aura).toContain('no character');
    expect(galaxyBundle.blueprintDraft.rendering.back_aura.enabled).toBe(true);

    const commonBundle = compilePetPrompts({
      ...BASE_AXES,
      tier: 'common_1',
    });
    expect(commonBundle.prompts['06_back_aura.txt']).toBeNull();
    const sRankBundle = compilePetPrompts({
      ...BASE_AXES,
      tier: 'S',
    });
    expect(sRankBundle.prompts['06_back_aura.txt']).toBeNull();
  });
});
