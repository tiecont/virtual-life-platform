import { describe, expect, it } from 'vitest';
import {
  FIXED_LEGENDARY_TIERS,
  validatePetBlueprintV32,
} from '@aetheria/asset-manifest-core';
import {
  SILHOUETTE_ANCHORS,
  buildDynamicNegative,
  compilePetPrompts,
  computeWingQuota,
  type PetDesignAxes,
} from '../src/index';

const BASE_AXES: PetDesignAxes = {
  element: 'wood',
  tier: 'S',
  material: 'crystal',
  body_plan: 'insectoid_armored',
  silhouette_anchor: 'asymmetric_limb',
  vibe: 'fierce_agile',
  seed: 'Bọ ngựa tinh thể ngọc bích rừng cổ với 1 càng lưỡi liềm khổng lồ bất đối xứng',
};

describe('pet-prompt-compiler', () => {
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
      expect(bundle.blueprintDraft.pet.progression_type).toBe('fixed_legendary');
      expect(bundle.blueprintDraft.pet.evolution).toBeNull();
      expect(bundle.blueprintDraft.choreography.battle_entry).toBe('simultaneous_idle');
      expect(validatePetBlueprintV32(bundle.blueprintDraft)).toEqual({
        valid: true,
        errors: [],
      });
    }
  });

  it('generates common_1 light-background concept prompt and evolution prompt for evolvable tiers', () => {
    const bundle = compilePetPrompts(
      {
        ...BASE_AXES,
        element: 'fire',
        tier: 'common_1',
        material: 'organic',
        body_plan: 'starter_critter',
        vibe: 'playful_bright',
        seed: 'Cáo lửa nhỏ đuôi tia lửa',
      },
      { petId: 'fire_fox_common_1', petName: 'Hỏa Hồ Nhỏ' },
    );
    expect(bundle.progressionType).toBe('evolvable');
    expect(bundle.prompts['01_concept.txt']).toContain('#FFFFFF');
    expect(bundle.prompts['03_evolution.txt']).toBeTypeOf('string');
    expect(bundle.blueprintDraft.choreography.motion_preset).toBe('motion_critter_hop');
    expect(validatePetBlueprintV32(bundle.blueprintDraft)).toEqual({
      valid: true,
      errors: [],
    });
  });
});
