import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATA_DIR,
  loadAndValidateCatalog,
  loadCatalogBundle,
  validateCatalog,
  type CatalogBundle,
} from '../src/index.js';

function cloneBundle(bundle: CatalogBundle): CatalogBundle {
  return structuredClone(bundle);
}

describe('pokiwar-catalog validator', () => {
  it('validates the live approved 3-form pet catalog bundle cleanly', async () => {
    const bundle = await loadAndValidateCatalog(DEFAULT_DATA_DIR);
    const evolvablePets = bundle.petsFile.pets.filter((pet) => !pet.fixed_legendary);
    const nonBasicCount = bundle.petsFile.pets.filter((pet) => pet.tier !== 'basic').length;
    expect(bundle.petsFile.pets.length).toBeGreaterThanOrEqual(6);
    expect(evolvablePets.length % 3).toBe(0);
    expect(bundle.skillsFile.passives).toHaveLength(bundle.petsFile.pets.length);
    expect(bundle.skillsFile.rage_skills).toHaveLength(bundle.petsFile.pets.length);
    expect(bundle.cardsFile.cards).toHaveLength(nonBasicCount);
    expect(bundle.loadoutsFile.schema_version).toBe(2);
    expect(bundle.loadoutsFile.loadouts).toHaveLength(bundle.petsFile.pets.length);
    const basicLoadouts = bundle.loadoutsFile.loadouts.filter((entry) => {
      const pet = bundle.petsFile.pets.find((p) => p.id === entry.pet_id);
      return pet?.tier === 'basic';
    });
    expect(basicLoadouts.every((entry) => entry.ultimate_card_id === null)).toBe(true);
    expect(bundle.campaignsFile.regions).toHaveLength(3);
    expect(bundle.campaignsFile.stages).toHaveLength(18);
    expect(
      bundle.campaignsFile.stages.filter((stage) => stage.stage_kind === 'boss'),
    ).toHaveLength(3);
    expect(bundle.progressionFile.levels).toHaveLength(30);
    expect(bundle.progressionFile.capture_orbs).toHaveLength(3);
  });

  it('rejects too few pets / wrong pet count multiple', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets = [];
    const emptyPets = validateCatalog(bundle);
    expect(emptyPets.valid).toBe(false);
    expect(emptyPets.errors.some((err) => err.includes('at least 3 pets'))).toBe(true);

    const badCountBundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const evolvableIdx = badCountBundle.petsFile.pets.findIndex((p) => !p.fixed_legendary);
    badCountBundle.petsFile.pets.splice(evolvableIdx, 1);
    const badCount = validateCatalog(badCountBundle);
    expect(badCount.valid).toBe(false);
    expect(badCount.errors.some((err) => err.includes('multiple of 3'))).toBe(true);
  });

  it('rejects duplicate pet IDs and duplicate card IDs', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets[1].id = bundle.petsFile.pets[0].id;
    bundle.cardsFile.cards[1].id = bundle.cardsFile.cards[0].id;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Duplicate pet id'))).toBe(true);
    expect(result.errors.some((err) => err.includes('Duplicate card id'))).toBe(true);
  });

  it('rejects evolution cycles in evolves_from', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const basic = bundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_01')!;
    const mega = bundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_03')!;
    basic.evolves_from = mega.id;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Evolution cycle detected'))).toBe(true);
  });

  it('rejects stat regression across evolution tiers', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const basic = bundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_01')!;
    const stageS = bundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_02')!;
    stageS.atk = basic.atk;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Stat "atk" must strictly increase'))).toBe(
      true,
    );
  });

  it('rejects float, negative, and NaN stats', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets[0].max_hp = 1200.5;
    bundle.petsFile.pets[0].atk = -10;
    bundle.petsFile.pets[0].def = Number.NaN;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('max_hp'))).toBe(true);
    expect(result.errors.some((err) => err.includes('atk'))).toBe(true);
    expect(result.errors.some((err) => err.includes('def'))).toBe(true);
  });

  it('enforces Basic=null ultimate card, unique S/Mega ultimate card, and valid skill references', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const basicEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'earth_thach_long_01')!;
    const sEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'earth_thach_long_02')!;
    const megaEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'earth_thach_long_03')!;
    basicEntry.ultimate_card_id = 'prism_geode_quake';
    sEntry.ultimate_card_id = null;
    megaEntry.passive_id = 'missing_passive';
    megaEntry.rage_skill_id = 'missing_rage';
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('must be null for basic pet "earth_thach_long_01"'))).toBe(
      true,
    );
    expect(
      result.errors.some((err) => err.includes('ultimate_card_id is required for non-basic pet "earth_thach_long_02"')),
    ).toBe(true);
    expect(result.errors.some((err) => err.includes('unknown passive "missing_passive"'))).toBe(
      true,
    );
    expect(result.errors.some((err) => err.includes('unknown rage_skill "missing_rage"'))).toBe(
      true,
    );
  });

  it('rejects wrong region count, missing boss stage, and stage unlock cycles', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.campaignsFile.regions.pop();
    bundle.campaignsFile.stages[5].stage_kind = 'pet';
    bundle.campaignsFile.stages[0].unlock_after_stage_id = 'r1_s2';
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('exactly 3 regions'))).toBe(true);
    expect(result.errors.some((err) => err.includes('exactly 3 boss stages'))).toBe(true);
    expect(result.errors.some((err) => err.includes('Stage unlock cycle detected'))).toBe(true);
  });

  it('rejects invalid campaign pet/element refs and float/negative rewards', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.campaignsFile.stages[0].enemy_pet_id = 'ghost_pet';
    bundle.campaignsFile.stages[0].per_win_rewards.element_stones.element = 'void' as never;
    bundle.campaignsFile.stages[0].per_win_rewards.beri = -50;
    bundle.campaignsFile.stages[1].per_win_rewards.exp = 12.5;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('unknown pet "ghost_pet"'))).toBe(true);
    expect(result.errors.some((err) => err.includes('element_stones.element is invalid'))).toBe(true);
    expect(result.errors.some((err) => err.includes('per_win_rewards.beri'))).toBe(true);
    expect(result.errors.some((err) => err.includes('per_win_rewards.exp'))).toBe(true);
  });

  it('rejects capture orb drop tables whose weights do not sum to 1000', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.progressionFile.capture_orbs[0].drop_table[0].weight_pm += 25;
    bundle.progressionFile.levels[0].exp_to_next = -1;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('weights must sum to 1000'))).toBe(true);
    expect(result.errors.some((err) => err.includes('levels[0].exp_to_next'))).toBe(true);
  });

  it('supports standalone fixed_legendary S/Mega bosses and rejects invalid fixed_legendary shapes', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets.push({
      id: 'boss_test_valkyrie',
      name: 'Test Valkyrie',
      element: 'metal',
      tier: 's',
      evolution_line: 'boss_test_valkyrie_line',
      evolves_from: null,
      rig_archetype: 'walker',
      vfx_profile: 'vfx_boss_test_valkyrie',
      fixed_legendary: true,
      max_hp: 1620,
      atk: 78,
      def: 46,
      speed: 106,
      max_shield: 520,
      max_mana: 100,
      max_rage: 100,
      max_elemental_charge: 100,
    });
    bundle.skillsFile.passives.push({
      id: 'boss_test_valkyrie_passive',
      name: 'Lôi Giáp',
      element: 'metal',
      description: 'Tăng 15% sát thương Kim.',
      effect: { type: 'elemental_mastery', bonus_pm: 150 },
    });
    bundle.skillsFile.rage_skills.push({
      id: 'boss_test_valkyrie_rage',
      name: 'Lôi Trảm',
      element: 'metal',
      description: 'Đòn nộ hệ Kim.',
      rage_cost: 100,
      ends_turn: true,
      effect: { type: 'power_strike', base: 120, self_status: null, target_status: null },
    });
    bundle.cardsFile.cards.push({
      id: 'boss_test_valkyrie_decree',
      name: 'Thiên Lôi Phán Quyết',
      element: 'metal',
      pet_tier: 's',
      description: 'Tuyệt kỹ Boss thử nghiệm.',
      cost: { mana: 35, rage: 0, elemental_charge: 10 },
      cooldown: 3,
      ends_turn: true,
      effect: { type: 'power_strike', base: 140, self_status: null, target_status: null },
    });
    bundle.loadoutsFile.loadouts.push({
      pet_id: 'boss_test_valkyrie',
      element: 'metal',
      passive_id: 'boss_test_valkyrie_passive',
      rage_skill_id: 'boss_test_valkyrie_rage',
      ultimate_card_id: 'boss_test_valkyrie_decree',
    });

    const validBoss = validateCatalog(bundle);
    expect(validBoss).toEqual({ valid: true, errors: [] });

    // Reject basic tier, non-null evolves_from, and shared evolution_line for fixed_legendary
    const invalid = cloneBundle(bundle);
    const boss = invalid.petsFile.pets.find((p) => p.id === 'boss_test_valkyrie')!;
    boss.tier = 'basic';
    boss.evolves_from = 'earth_thach_long_01';
    const invalidRes = validateCatalog(invalid);
    expect(invalidRes.valid).toBe(false);
    expect(
      invalidRes.errors.some((err) => err.includes('Fixed-legendary pet "boss_test_valkyrie" must have tier')),
    ).toBe(true);
    expect(
      invalidRes.errors.some((err) =>
        err.includes('Fixed-legendary pet "boss_test_valkyrie" must have evolves_from === null'),
      ),
    ).toBe(true);

    const sharedLine = cloneBundle(bundle);
    const sharedBoss = sharedLine.petsFile.pets.find((p) => p.id === 'boss_test_valkyrie')!;
    sharedBoss.element = 'earth';
    sharedBoss.evolution_line = 'thach_long_line';
    const sharedLineRes = validateCatalog(sharedLine);
    expect(sharedLineRes.valid).toBe(false);
    expect(
      sharedLineRes.errors.some((err) => err.includes('Fixed-legendary line "thach_long_line"')),
    ).toBe(true);
  });
});
