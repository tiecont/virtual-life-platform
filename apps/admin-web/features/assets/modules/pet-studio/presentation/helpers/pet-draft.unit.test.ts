import { describe, expect, it } from 'vitest';
import { compilePetPrompts } from '@aetheria/pet-prompt-compiler';
import { catalogPetDraft } from './pokiwar-catalog';
import catalog from '../../../../../../../../packages/pokiwar-catalog/data/pets.json';
import {
  DEFAULT_PET_DRAFT,
  buildAutoSyncedSeed,
  compileDraftSafe,
  getDraftSignature,
  hydratePetDraftFromBlueprint,
} from './pet-draft';

describe('pet-draft helpers (Pet Studio)', () => {
  it('compiles all catalog identities while keeping the v3.3 tier and wing rules', () => {
    const evolvablePets = catalog.pets.filter((pet) => !('fixed_legendary' in pet && pet.fixed_legendary));
    expect(evolvablePets.length).toBeGreaterThanOrEqual(3);
    expect(evolvablePets.length % 3).toBe(0);
    for (const pet of catalog.pets as Parameters<typeof catalogPetDraft>[0][]) {
      const draft = catalogPetDraft(pet);
      const { bundle, error } = compileDraftSafe(draft);
      expect(error, pet.id).toBeNull();
      expect(bundle?.blueprintDraft.pet).toMatchObject({
        id: pet.id, name: pet.name, element: pet.element,
        tier: { basic: 'common_1', s: 'S', mega: 'mega' }[pet.tier],
        progression_type: pet.tier === 'basic' ? 'evolvable' : 'fixed_legendary',
        ...(pet.tier === 'basic' ? {} : { evolution: null }),
      });
      expect(draft.axes.motion_rig).toBe(pet.rig_archetype === 'flyer' ? 'floating_hover' : 'grounded_agile');
      expect(bundle?.hasWings).toBe(false);
    }
  });
  it('hydrates draft cleanly from a v3.3 blueprint without raw cast drift', () => {
    const compiled = compilePetPrompts(
      {
        element: 'light',
        tier: 'galaxy',
        material: 'mecha',
        entity_archetype: 'humanoid_avatar',
        motion_rig: 'floating_hover',
        cultural_motif: ['royal_celestial', 'cyber_mecha'],
        composition_geometry: 'asymmetric_dynamic',
        silhouette_anchor: 'winged_majesty',
        vibe: 'regal_mystic',
        seed: 'Cyber-seraph test seed',
      },
      {
        petId: 'light_seraph_test',
        petName: 'Seraph Test',
        attackStyle: 'ranged',
        skillName: 'Solar Flare',
        skillDescription: 'Sweeping prism beam',
      },
    );

    const hydrated = hydratePetDraftFromBlueprint(compiled.blueprintDraft, 'light_seraph_test');
    expect(hydrated.petId).toBe('light_seraph_test');
    expect(hydrated.petName).toBe('Seraph Test');
    expect(hydrated.attackStyle).toBe('ranged');
    expect(hydrated.skillName).toBe('Solar Flare');
    expect(hydrated.skillDescription).toBe('Sweeping prism beam');
    expect(hydrated.axes.element).toBe('light');
    expect(hydrated.axes.silhouette_anchor).toBe('winged_majesty');
  });

  it('opens a legacy v3.2 Pet whose optional design axes were never authored', () => {
    const baseline = compileDraftSafe(DEFAULT_PET_DRAFT).bundle!.blueprintDraft;
    const legacy = structuredClone(baseline);
    delete (legacy.pet as Partial<typeof legacy.pet>).design_axes;
    delete (legacy.pet as Partial<typeof legacy.pet>).attack_style;
    legacy.schema_version = '3.2.0';
    const hydrated = hydratePetDraftFromBlueprint(legacy, 'legacy_pet');
    expect(hydrated.petId).toBe('legacy_pet');
    expect(hydrated.axes.element).toBe(legacy.pet.element);
    expect(hydrated.axes.tier).toBe(legacy.pet.tier);
    expect(hydrated.attackStyle).toBe('melee');
  });

  it('compiles with a real timestamp and surfaces compiler errors instead of swallowing them', () => {
    const beforeMs = Date.now();
    const ok = compileDraftSafe(DEFAULT_PET_DRAFT);
    const afterMs = Date.now();

    expect(ok.error).toBeNull();
    expect(ok.bundle).not.toBeNull();
    const conceptSource = ok.bundle!.blueprintDraft.rendering.concept_source;
    const updatedAt =
      typeof conceptSource === 'object' &&
      conceptSource !== null &&
      'updated_at' in conceptSource &&
      typeof (conceptSource as { updated_at?: unknown }).updated_at === 'string'
        ? (conceptSource as { updated_at: string }).updated_at
        : '';
    const stamped = Date.parse(updatedAt);
    expect(stamped).toBeGreaterThanOrEqual(beforeMs - 1000);
    expect(stamped).toBeLessThanOrEqual(afterMs + 1000);

    const broken = compileDraftSafe({
      ...DEFAULT_PET_DRAFT,
      axes: {
        ...DEFAULT_PET_DRAFT.axes,
        cultural_motif: [],
      },
    });
    expect(broken.bundle).toBeNull();
    expect(broken.error).toContain('cultural_motif');
  });

  it('changes draft signature whenever prompt inputs change and builds auto-synced seeds', () => {
    const sigA = getDraftSignature(DEFAULT_PET_DRAFT);
    const sigB = getDraftSignature({
      ...DEFAULT_PET_DRAFT,
      petName: 'Renamed Pet',
    });
    expect(sigA).not.toBe(sigB);
    expect(buildAutoSyncedSeed(DEFAULT_PET_DRAFT.axes)).toContain('Thần Thú / Linh Điểu / Côn Trùng');
    expect(buildAutoSyncedSeed(DEFAULT_PET_DRAFT.axes)).toContain('Càng lưỡi liềm ngoại cỡ');
  });

  it('hydrates and compiles orthogonal traits including SD Quad-Cannon X-Arsenal cleanly', () => {
    const compiled = compilePetPrompts(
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
          palette_mode: 'dual_hot_cold_contrast',
        },
        seed: 'Chiến binh SD 4 trọng pháo chữ X',
      },
      { petId: 'fire_x_arsenal_mega_s', petName: 'Chiến Binh Tứ Pháo X', attackStyle: 'ranged' },
    );

    const hydrated = hydratePetDraftFromBlueprint(compiled.blueprintDraft, 'fire_x_arsenal_mega_s');
    expect(hydrated.axes.traits?.body_proportion).toBe('compact_sd_warrior');
    expect(hydrated.axes.traits?.weapon_system).toBe('quad_x_cannon_arsenal');

    const recompiled = compileDraftSafe(hydrated);
    expect(recompiled.error).toBeNull();
    expect(recompiled.bundle?.hasWings).toBe(false);
    expect(recompiled.bundle?.prompts['01_concept.txt']).toContain('2.5-3.5 head');
    expect(recompiled.bundle?.prompts['01_concept.txt']).toContain('NO WINGS');
    expect(recompiled.bundle?.prompts['01_concept.txt']).not.toContain('no chibi');
  });
});
