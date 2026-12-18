import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PET_FORMS,
  PET_RANKS,
  SUB_S_RANKS,
  S_PLUS_RANKS,
  isSPlusRank,
  validatePetBlueprintV33,
  validatePetBlueprintV34,
} from '@aetheria/asset-manifest-core';
import {
  ANCHOR_FORMS,
  ANCHOR_FORMS_BY_SILHOUETTE,
  ANCHOR_FORM_SPECS,
  BODY_PLANS,
  DEFAULT_TRAIT_REGISTRY,
  EXPRESSION_STYLES,
  POSE_ARCHETYPES,
  SILHOUETTE_ANCHORS,
  TRAIT_CATEGORIES,
  buildDynamicNegative,
  compilePetPrompts,
  computeWingQuota,
  generateRandomMutation,
  getAnchorFormsForSilhouette,
  mapLegacyBodyPlanToV33,
  mergeTraitRegistry,
  resolveExpressionStyle,
  resolvePoseArchetype,
  validateTraitEntry,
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

describe('pet-prompt-compiler (SOP v3.4)', () => {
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

  it('enforces SOP v3.4 3-form evolvable compilation, Ultimate gate, and rank-tiered budgets across ALL 11 ranks × 3 forms', () => {
    for (const rank of PET_RANKS) {
      let prevHp = 0;
      for (const form of PET_FORMS) {
        const bundle = compilePetPrompts(
          { ...BASE_AXES, tier: rank, rank, form },
          { petId: `test_${rank.toLowerCase()}_0${form}`, petName: `Pet ${rank} F${form}` },
        );
        expect(bundle.rank).toBe(rank);
        expect(bundle.form).toBe(form);
        expect(bundle.hasUltimate).toBe(isSPlusRank(rank));
        expect(bundle.progressionType).toBe('evolvable');
        expect(bundle.blueprintDraft.schema_version).toBe('3.4.0');
        expect(bundle.blueprintDraft.pet.rank).toBe(rank);
        expect(bundle.blueprintDraft.pet.form).toBe(form);
        expect(bundle.blueprintDraft.pet.progression_type).toBe('evolvable');
        expect(bundle.blueprintDraft.choreography.battle_entry).toBe('simultaneous_idle');
        expect(bundle.blueprintDraft.choreography.motion_rig).toBe('grounded_agile');

        if (form === 1) {
          expect(bundle.prompts['03_evolution.txt']).toContain('Form 1 -> Form 2 at Lv 10');
          expect(bundle.blueprintDraft.pet.evolution).toMatchObject({ min_level: 10 });
        } else if (form === 2) {
          expect(bundle.prompts['03_evolution.txt']).toContain('Form 2 -> Form 3 apex form at Lv 20');
          expect(bundle.blueprintDraft.pet.evolution).toMatchObject({ min_level: 20 });
        } else {
          expect(bundle.prompts['03_evolution.txt']).toBeNull();
          expect(bundle.blueprintDraft.pet.evolution).toBeNull();
        }

        if (isSPlusRank(rank)) {
          expect(bundle.blueprintDraft.skill_cards.length).toBeGreaterThanOrEqual(1);
          expect(bundle.blueprintDraft.skill_cards[0]?.type).toBe('ultimate');
        } else {
          expect(bundle.blueprintDraft.skill_cards).toEqual([]);
          expect(bundle.negativePrompt).toContain('no cosmic sky-dome backdrop');
        }

        expect(bundle.blueprintDraft.pet.base_stats.hp).toBeGreaterThan(prevHp);
        prevHp = bundle.blueprintDraft.pet.base_stats.hp;

        expect(validatePetBlueprintV34(bundle.blueprintDraft)).toEqual({
          valid: true,
          errors: [],
        });
        expect(validatePetBlueprintV33(bundle.blueprintDraft)).toEqual({
          valid: true,
          errors: [],
        });
      }
    }

    // Verify humble Sub-S vs divine S+ visual budgets explicitly
    for (const subRank of SUB_S_RANKS) {
      const subBundle = compilePetPrompts({ ...BASE_AXES, tier: subRank, rank: subRank, form: 2 });
      expect(subBundle.prompts['06_back_aura.txt']).toBeNull();
      expect(subBundle.hasUltimate).toBe(false);
    }
    for (const highRank of S_PLUS_RANKS) {
      const apex = compilePetPrompts({ ...BASE_AXES, tier: highRank, rank: highRank, form: 3 });
      expect(apex.hasUltimate).toBe(true);
      if (highRank === 'S') {
        expect(apex.prompts['06_back_aura.txt']).toBeNull();
      } else {
        expect(apex.prompts['06_back_aura.txt']).toContain('#000000');
      }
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
      expect(bundle.prompts['01_concept.txt']).toContain('#0B0A18');
      expect(bundle.prompts['01_concept.txt']).toContain('one recognizable elemental form');
      expect(bundle.prompts['02_clean_pass.txt']).toContain('#FFFFFF');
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
    expect(concept).toContain('Camera Scale Law: wide zoomed-out distant full-stage shot');
    expect(concept).toContain('Pose & Body Language (serene_drift):');
    expect(concept).toContain('no close-up portrait, no giant human figure filling the frame');
    expect(concept).toContain('no symmetrical circular halo ring behind head');
    expect(concept).toContain('no busy gold trim clutter');
    expect(concept).not.toContain('oversized weapon');
    expect(concept).not.toContain('halberd/scepter');
    expect(concept).not.toContain('legs tucked/pointed diagonally');
    expect(concept).not.toContain('stockings/heels');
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

    const wingedSeraphBundle = compilePetPrompts(
      {
        element: 'light',
        tier: 'galaxy',
        material: 'mecha',
        entity_archetype: 'humanoid_avatar',
        motion_rig: 'floating_hover',
        cultural_motif: ['royal_celestial', 'cyber_mecha'],
        composition_geometry: 'asymmetric_dynamic',
        silhouette_anchor: 'winged_majesty',
        vibe: 'ethereal_dreamy',
        seed: 'Small slender cyber-seraph spirit dwarfed by colossal articulated prism blade-wings',
      },
      {
        petId: 'light_lumina_seraph_galaxy',
        petName: 'Thiên Cơ Lưu Quang',
        attackStyle: 'ranged',
      },
    );
    const wingedConcept = wingedSeraphBundle.prompts['01_concept.txt'];
    expect(wingedConcept).toContain('multi-tiered mechanical-crystal blade-wing arrays');
    expect(wingedConcept).not.toContain('NO WINGS');
    expect(wingedConcept).not.toContain('oversized weapon');
    expect(wingedConcept).toContain('no close-up portrait');
  });

  it('supports all 10 diverse Pose Archetypes and smart pose auto-resolution without locking humanoid avatars to one stance', () => {
    const seenPoseSections = new Set<string>();
    for (const pose of POSE_ARCHETYPES) {
      const bundle = compilePetPrompts(
        {
          element: 'light',
          tier: 'galaxy',
          material: 'mecha',
          entity_archetype: 'humanoid_avatar',
          motion_rig: 'floating_hover',
          cultural_motif: ['royal_celestial', 'cyber_mecha'],
          composition_geometry: 'asymmetric_dynamic',
          silhouette_anchor: 'winged_majesty',
          vibe: 'ethereal_dreamy',
          pose_archetype: pose,
          seed: 'Small slender cyber-seraph fantasy spirit surrounded by monumental prism wings',
        },
        { petId: `seraph_${pose}`, petName: `Seraph ${pose}`, attackStyle: 'ranged' },
      );

      expect(bundle.poseArchetype).toBe(pose);
      const concept = bundle.prompts['01_concept.txt'];
      const poseLine = concept
        .split('\n')
        .find((line) => line.startsWith(`Pose & Body Language (${pose}):`));
      expect(poseLine).toBeDefined();
      seenPoseSections.add(poseLine!);

      expect(concept).toContain('Camera Scale Law: wide zoomed-out distant full-stage shot');
      expect(concept).not.toContain('cradling a floating luminous blossom');
      expect(concept).not.toContain('stockings/heels');
      expect(concept).not.toContain('legs tucked/pointed diagonally');
      expect(validatePetBlueprintV33(bundle.blueprintDraft)).toEqual({
        valid: true,
        errors: [],
      });
    }
    expect(seenPoseSections.size).toBe(POSE_ARCHETYPES.length);

    expect(
      resolvePoseArchetype({
        ...BASE_AXES,
        composition_geometry: 'sacred_symmetry',
      }),
    ).toBe('sacred_meditation');
    expect(
      resolvePoseArchetype({
        ...BASE_AXES,
        motion_rig: 'grounded_heavy',
      }),
    ).toBe('colossus_guard');
    expect(
      resolvePoseArchetype({
        ...BASE_AXES,
        motion_rig: 'floating_hover',
        vibe: 'ethereal_dreamy',
      }),
    ).toBe('serene_drift');
    expect(
      resolvePoseArchetype({
        ...BASE_AXES,
        motion_rig: 'grounded_agile',
        vibe: 'fierce_agile',
      }),
    ).toBe('predator_prowl');

    expect(() =>
      compilePetPrompts({
        ...BASE_AXES,
        pose_archetype: 'invalid_pose' as never,
      }),
    ).toThrow(/Invalid pose_archetype/);

    const mutated = generateRandomMutation(10, () => 0.42);
    expect(POSE_ARCHETYPES).toContain(mutated.axes.pose_archetype!);
    expect(EXPRESSION_STYLES).toContain(mutated.axes.expression!);
    expect(getAnchorFormsForSilhouette(mutated.axes.silhouette_anchor)).toContain(
      mutated.axes.anchor_form!,
    );
  });

  it('supports all 6 Expression Styles and 22 contextual Anchor Forms with zero prompt contradiction', () => {
    const seenExpr = new Set<string>();
    for (const expr of EXPRESSION_STYLES) {
      const bundle = compilePetPrompts(
        {
          ...BASE_AXES,
          entity_archetype: 'humanoid_avatar',
          tier: 'galaxy',
          vibe: 'ethereal_dreamy',
          expression: expr,
          seed: 'Small slender celestial spirit maiden',
        },
        { petId: `expr_${expr}`, attackStyle: 'ranged' },
      );
      expect(bundle.expressionStyle).toBe(expr);
      const exprLine = bundle.prompts['01_concept.txt']
        .split('\n')
        .find((line) => line.startsWith(`Face & Expression (${expr}):`));
      expect(exprLine).toBeDefined();
      seenExpr.add(exprLine!);
    }
    expect(seenExpr.size).toBe(EXPRESSION_STYLES.length);

    // Closed eyes must never fight open-eye vibe descriptors
    const closedEyesPrompt = compilePetPrompts({
      ...BASE_AXES,
      entity_archetype: 'humanoid_avatar',
      tier: 'galaxy',
      vibe: 'ethereal_dreamy',
      expression: 'eyes_closed_serene',
    }).prompts['01_concept.txt'];
    expect(closedEyesPrompt).toContain('eyes peacefully closed');
    expect(closedEyesPrompt).not.toContain('cool aloof narrow almond eyes');

    // All 22 contextual anchor_forms compile cleanly with their parent silhouette_anchor
    const seenForms = new Set<string>();
    for (const anchor of SILHOUETTE_ANCHORS) {
      const forms = ANCHOR_FORMS_BY_SILHOUETTE[anchor];
      expect(forms.length).toBeGreaterThanOrEqual(3);
      for (const form of forms) {
        const bundle = compilePetPrompts({
          ...BASE_AXES,
          silhouette_anchor: anchor,
          anchor_form: form,
        });
        expect(bundle.anchorForm).toBe(form);
        expect(bundle.prompts['01_concept.txt']).toContain(
          `Silhouette Focus (${anchor} · ${form}):`,
        );
        seenForms.add(form);
      }
    }
    expect(seenForms.size).toBe(ANCHOR_FORMS.length);

    // Compact mantle wrap wings avoid forced 3.5-4x wide spread contradiction in Camera Scale Law
    const wrappedWings = compilePetPrompts(
      {
        element: 'light',
        tier: 'galaxy',
        material: 'mecha',
        entity_archetype: 'humanoid_avatar',
        motion_rig: 'floating_hover',
        silhouette_anchor: 'winged_majesty',
        anchor_form: 'wings_mantle_wrap',
        vibe: 'ethereal_dreamy',
        expression: 'eyes_closed_serene',
        seed: 'Small slender cyber-seraph spirit wrapped in luminous crystal cloak-wings',
      },
      { attackStyle: 'ranged' },
    );
    expect(ANCHOR_FORM_SPECS.wings_mantle_wrap.compactWrap).toBe(true);
    expect(wrappedWings.prompts['01_concept.txt']).toContain('enveloping royal cloak-mantle');
    expect(wrappedWings.prompts['01_concept.txt']).toContain('enveloping cleanly around the figure');

    // Mismatched anchor_form fails fast
    expect(() =>
      compilePetPrompts({
        ...BASE_AXES,
        silhouette_anchor: 'flowing_ribbons_tails',
        anchor_form: 'wings_mantle_wrap',
      }),
    ).toThrow(/does not belong to silhouette_anchor/);

    expect(resolveExpressionStyle({ ...BASE_AXES, vibe: 'ancient_divine' })).toBe('divine_stoic');
    expect(resolveExpressionStyle({ ...BASE_AXES, vibe: 'mischievous_dark' })).toBe(
      'mischievous_smirk',
    );
  });

  it('validates all 392 built-in traits across 12 categories and matches pet-design-traits.json', () => {
    expect(TRAIT_CATEGORIES).toHaveLength(12);
    let totalCount = 0;
    for (const category of TRAIT_CATEGORIES) {
      const list = DEFAULT_TRAIT_REGISTRY.categories[category];
      expect(list.length).toBeGreaterThanOrEqual(20);
      const seenIds = new Set<string>();
      for (const entry of list) {
        const res = validateTraitEntry(entry);
        expect(res.valid).toBe(true);
        expect(seenIds.has(entry.id)).toBe(false);
        seenIds.add(entry.id);
        totalCount += 1;
      }
    }
    expect(totalCount).toBe(392);

    const jsonPath = path.resolve(
      __dirname,
      '../../../assets/style-guide/registries/pet-design-traits.json',
    );
    expect(existsSync(jsonPath)).toBe(true);
    const diskRegistry = JSON.parse(readFileSync(jsonPath, 'utf8'));
    expect(diskRegistry).toEqual(DEFAULT_TRAIT_REGISTRY);
  });

  it('compiles Lục Dực Thần Hộ Vệ (12-category Stand + 6-tiered wings) cleanly', () => {
    const seraphStand = compilePetPrompts(
      {
        element: 'water',
        tier: 'galaxy',
        material: 'armored_metal',
        entity_archetype: 'duo_swarm',
        motion_rig: 'floating_hover',
        cultural_motif: ['royal_celestial'],
        composition_geometry: 'asymmetric_dynamic',
        silhouette_anchor: 'winged_majesty',
        vibe: 'regal_mystic',
        traits: {
          body_proportion: 'commander_and_guardian',
          species_motif: 'valkyrie_seraph_angel',
          weapon_system: 'unarmed_arcane',
          back_structure: 'wings_six_tiered_seraph',
          companion_summon: 'spectral_guardian_stand',
          headgear_crest: 'dragon_antler_crown',
          outfit_armor: 'royal_paladin_mantle',
          elemental_fx_motif: 'solar_white_gold_flare',
          palette_mode: 'sapphire_white_navy_seraph',
          pose_trait: 'unleashing_stand_command',
          expression_trait: 'aloof_regal',
          style_subtheme: 'valkyrie_cathedral_holy',
        },
        seed: 'Thánh kỵ sĩ giáp bạc-xanh triệu hồi Thần Hộ Vệ bán trong suốt với lục dực 3 tầng.',
      },
      { petId: 'water_seraph_stand_galaxy', petName: 'Lục Dực Thần Hộ Vệ', attackStyle: 'ranged' },
    );

    const concept = seraphStand.prompts['01_concept.txt'];
    expect(concept).toContain('Species & Lineage Motif (valkyrie_seraph_angel):');
    expect(concept).toContain('Companion / Spectral Summon (spectral_guardian_stand):');
    expect(concept).toContain('Elemental Surface & FX Motif (solar_white_gold_flare):');
    expect(concept).toContain('six-winged multi-tiered seraphic plumes');
    expect(concept).not.toContain('NO WINGS');
    expect(seraphStand.hasWings).toBe(true);
    expect(validatePetBlueprintV33(seraphStand.blueprintDraft)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it('compiles compact SD Quad-Cannon X-Arsenal warrior orthogonally without slender 7-head or wing/sword contradictions', () => {
    const bundle = compilePetPrompts(
      {
        element: 'fire',
        tier: 'mega_s',
        material: 'mecha',
        entity_archetype: 'humanoid_avatar',
        motion_rig: 'floating_hover',
        cultural_motif: ['cyber_mecha'],
        composition_geometry: 'asymmetric_dynamic',
        silhouette_anchor: 'oversized_weapon',
        vibe: 'fierce_agile',
        traits: {
          body_proportion: 'compact_sd_warrior',
          weapon_system: 'quad_x_cannon_arsenal',
          back_structure: 'mecha_thruster_backpack',
          headgear_crest: 'spiky_flame_mane',
          outfit_armor: 'sleek_mecha_exosuit',
          palette_mode: 'dual_hot_cold_contrast',
          pose_trait: 'hover_gunner_salvo',
          expression_trait: 'masked_glowing_visor',
          style_subtheme: 'cyber_neon_mecha',
        },
        seed: 'Chiến binh SD mecha giáp bạc tóc lửa đỏ điều khiển 4 trọng pháo xếp chữ X cam magma và xanh điện tử.',
      },
      {
        petId: 'fire_x_arsenal_mega_s',
        petName: 'Chiến Binh Tứ Pháo X',
        attackStyle: 'ranged',
      },
    );

    const concept = bundle.prompts['01_concept.txt'];
    expect(concept).toContain('2.5-3.5 head sharp-edged anime SD');
    expect(concept).toContain('four colossal oversized articulated heavy energy cannons/rail-pods');
    expect(concept).toContain('high-impact dual-polarity color contrast');
    expect(concept).toContain('NO WINGS');
    expect(concept).not.toContain('no chibi');
    expect(concept).not.toContain('6.5-7 head');
    expect(concept).not.toContain('no handheld sword');
    expect(bundle.hasWings).toBe(false);
    expect(bundle.blueprintDraft.pet.design_axes.has_wings).toBe(false);
    expect(bundle.blueprintDraft.pet.design_axes.traits?.weapon_system).toBe('quad_x_cannon_arsenal');
    expect(validatePetBlueprintV33(bundle.blueprintDraft)).toEqual({
      valid: true,
      errors: [],
    });
  });

  it('merges custom AI-learned traits cleanly via traitRegistry without code updates', () => {
    const customRegistry = mergeTraitRegistry(DEFAULT_TRAIT_REGISTRY, {
      categories: {
        weapon_system: [
          {
            id: 'tail_mounted_rail_rifle',
            label: 'Súng Trường Gắn Đuôi Cơ Khí',
            group: 'Đa vũ khí & Giàn pháo',
            prompt: 'articulated precision plasma rifle mounted seamlessly onto an armored cybernetic tail',
          },
        ],
      },
    });
    const mergedEntry = customRegistry.categories.weapon_system.find(
      (t) => t.id === 'tail_mounted_rail_rifle',
    );
    expect(mergedEntry?.builtin).toBe(false);

    const compiled = compilePetPrompts(
      {
        ...BASE_AXES,
        traits: {
          body_proportion: 'sleek_quadruped_beast',
          weapon_system: 'tail_mounted_rail_rifle',
          back_structure: 'none_clean_silhouette',
        },
      },
      { traitRegistry: customRegistry },
    );
    expect(compiled.prompts['01_concept.txt']).toContain(
      'Weapon & Equipment System (tail_mounted_rail_rifle):',
    );
    expect(compiled.hasWings).toBe(false);
  });
});
