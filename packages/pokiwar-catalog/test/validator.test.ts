import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATA_DIR,
  PET_RANKS,
  RANK_PROFILES,
  S_PLUS_RANKS,
  SUB_S_RANKS,
  isSPlusRank,
  isSubSRank,
  loadAndValidateCatalog,
  loadCatalogBundle,
  validateBespokeChoreography,
  validateCatalog,
  type CatalogBundle,
} from '../src/index.js';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

function cloneBundle(bundle: CatalogBundle): CatalogBundle {
  return structuredClone(bundle);
}

describe('pokiwar-catalog 11-Rank x 3-Form validator', () => {
  it('exposes complete monotonic RANK_PROFILES across all 11 ranks and 3 forms', () => {
    expect(PET_RANKS).toEqual([
      'D',
      'C',
      'B',
      'A',
      'S',
      'legendary',
      'mega',
      'mega_s',
      'galaxy',
      'titan',
      'ancient',
    ]);
    expect(SUB_S_RANKS).toEqual(['D', 'C', 'B', 'A']);
    expect(S_PLUS_RANKS).toEqual(['S', 'legendary', 'mega', 'mega_s', 'galaxy', 'titan', 'ancient']);

    for (let i = 0; i < PET_RANKS.length; i++) {
      const rank = PET_RANKS[i];
      const profile = RANK_PROFILES[rank];
      expect(profile.order).toBe(i);
      expect(profile.hasUltimate).toBe(isSPlusRank(rank));
      if (isSubSRank(rank)) {
        expect(profile.ultimateBudget).toBeNull();
        expect(profile.atmosphereAllowance).toBe('none');
      } else {
        expect(profile.ultimateBudget).not.toBeNull();
        expect(profile.atmosphereAllowance).not.toBe('none');
      }
      // Strictly increasing stat bands across Forms 1 < 2 < 3
      for (const stat of ['hp', 'atk', 'def', 'speed', 'shield'] as const) {
        expect(profile.statBands[1][stat][1]).toBeLessThan(profile.statBands[2][stat][0]);
        expect(profile.statBands[2][stat][1]).toBeLessThan(profile.statBands[3][stat][0]);
      }
      if (i > 0) {
        const prev = RANK_PROFILES[PET_RANKS[i - 1]];
        expect(profile.evolutionCostPm).toBeGreaterThan(prev.evolutionCostPm);
        expect(profile.duplicateShards).toBeGreaterThan(prev.duplicateShards);
        expect(profile.vfxScale).toBeGreaterThan(prev.vfxScale);
        expect(profile.shakeMul).toBeGreaterThan(prev.shakeMul);
        expect(profile.hitstopMs).toBeGreaterThan(prev.hitstopMs);
        for (const form of [1, 2, 3] as const) {
          for (const stat of ['hp', 'atk', 'def', 'shield'] as const) {
            expect(profile.statBands[form][stat][0]).toBeGreaterThan(prev.statBands[form][stat][1]);
          }
        }
      }
    }
  });

  it('validates the live 192-pet 64x3 catalog bundle and bespoke choreography cleanly', async () => {
    const bundle = await loadAndValidateCatalog(DEFAULT_DATA_DIR);
    expect(bundle.petsFile.pets).toHaveLength(192);
    expect(bundle.petsFile.pets.every((p) => p.progression_type === 'evolvable')).toBe(true);
    expect(bundle.petsFile.pets.filter((p) => p.rank === 'D')).toHaveLength(3);
    expect(bundle.petsFile.pets.filter((p) => p.rank === 'C')).toHaveLength(24);
    expect(bundle.petsFile.pets.filter((p) => p.rank === 'B')).toHaveLength(60);
    expect(bundle.petsFile.pets.filter((p) => p.rank === 'A')).toHaveLength(72);
    expect(bundle.petsFile.pets.filter((p) => p.rank === 'S')).toHaveLength(33);

    expect(bundle.skillsFile.passives).toHaveLength(192);
    expect(bundle.skillsFile.rage_skills).toHaveLength(192);
    expect(bundle.skillsFile.rage_skills.every((r) => r.board_impact == null)).toBe(true);
    expect(
      bundle.skillsFile.rage_skills.every(
        (r) => r.effect.type !== 'gem_transform' && r.effect.type !== 'board_surge',
      ),
    ).toBe(true);
    expect(bundle.cardsFile.cards).toHaveLength(33);
    expect(bundle.loadoutsFile.schema_version).toBe(2);
    expect(bundle.loadoutsFile.loadouts).toHaveLength(192);

    const subSLoadouts = bundle.loadoutsFile.loadouts.filter((entry) => {
      const pet = bundle.petsFile.pets.find((p) => p.id === entry.pet_id);
      return pet && isSubSRank(pet.rank);
    });
    expect(subSLoadouts).toHaveLength(159);
    expect(subSLoadouts.every((entry) => entry.ultimate_card_id === null)).toBe(true);

    const sPlusLoadouts = bundle.loadoutsFile.loadouts.filter((entry) => {
      const pet = bundle.petsFile.pets.find((p) => p.id === entry.pet_id);
      return pet && isSPlusRank(pet.rank);
    });
    expect(sPlusLoadouts).toHaveLength(33);
    expect(sPlusLoadouts.every((entry) => typeof entry.ultimate_card_id === 'string')).toBe(true);

    expect(bundle.campaignsFile.regions).toHaveLength(5);
    expect(bundle.campaignsFile.stages).toHaveLength(30);
    expect(
      bundle.campaignsFile.stages.filter((stage) => stage.stage_kind === 'boss'),
    ).toHaveLength(5);
    for (const stage of bundle.campaignsFile.stages) {
      const milestonePet = bundle.petsFile.pets.find((p) => p.id === stage.milestone_pet_id);
      expect(milestonePet?.form).toBe(1);
    }

    expect(bundle.progressionFile.levels).toHaveLength(30);
    expect(bundle.progressionFile.capture_orbs).toHaveLength(3);

    const bespokeRaw = JSON.parse(
      await readFile(resolve(DEFAULT_DATA_DIR, 'bespoke-choreography.json'), 'utf8'),
    );
    const bespokeCheck = validateBespokeChoreography(bespokeRaw, bundle.petsFile, {
      requireFullCoverage: true,
      cards: bundle.cardsFile,
      loadouts: bundle.loadoutsFile,
    });
    expect(bespokeCheck).toEqual({ valid: true, errors: [] });
  });

  it('rejects too few pets, single-form lines, and deprecated tier/fixed_legendary fields', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets = [];
    const emptyPets = validateCatalog(bundle);
    expect(emptyPets.valid).toBe(false);
    expect(emptyPets.errors.some((err) => err.includes('at least 3 pets'))).toBe(true);

    const badCountBundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    badCountBundle.petsFile.pets.splice(0, 1);
    const badCount = validateCatalog(badCountBundle);
    expect(badCount.valid).toBe(false);
    expect(badCount.errors.some((err) => err.includes('multiple of 3'))).toBe(true);

    const legacyBundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    (legacyBundle.petsFile.pets[0] as unknown as Record<string, unknown>).tier = 'basic';
    (legacyBundle.petsFile.pets[0] as unknown as Record<string, unknown>).fixed_legendary = true;
    const legacyRes = validateCatalog(legacyBundle);
    expect(legacyRes.valid).toBe(false);
    expect(legacyRes.errors.some((err) => err.includes('tier is deprecated'))).toBe(true);
    expect(legacyRes.errors.some((err) => err.includes('fixed_legendary is deprecated'))).toBe(true);
  });

  it('rejects duplicate pet IDs, duplicate card IDs, and mixed ranks within a line', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets[1].id = bundle.petsFile.pets[0].id;
    bundle.cardsFile.cards[1].id = bundle.cardsFile.cards[0].id;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Duplicate pet id'))).toBe(true);
    expect(result.errors.some((err) => err.includes('Duplicate card id'))).toBe(true);

    const mixedRankBundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const f2 = mixedRankBundle.petsFile.pets.find((p) => p.id === 'fire_hac_viem_dao_02')!;
    f2.rank = 'A';
    const mixedRes = validateCatalog(mixedRankBundle);
    expect(mixedRes.valid).toBe(false);
    expect(mixedRes.errors.some((err) => err.includes('must share ONE unified rank'))).toBe(true);
  });

  it('rejects evolution cycles and stat regression across forms', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const f1 = bundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_01')!;
    const f3 = bundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_03')!;
    f1.evolves_from = f3.id;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Evolution cycle detected'))).toBe(true);

    const regBundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const pet1 = regBundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_01')!;
    const pet2 = regBundle.petsFile.pets.find((pet) => pet.id === 'fire_hac_viem_dao_02')!;
    pet2.atk = pet1.atk;
    const regResult = validateCatalog(regBundle);
    expect(regResult.valid).toBe(false);
    expect(regResult.errors.some((err) => err.includes('Stat "atk" must strictly increase'))).toBe(
      true,
    );
  });

  it('rejects float, negative, NaN, and out-of-band stats', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets[0].max_hp = 1200.5;
    bundle.petsFile.pets[0].atk = -10;
    bundle.petsFile.pets[0].def = Number.NaN;
    bundle.petsFile.pets[1].max_hp = 9999;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('max_hp'))).toBe(true);
    expect(result.errors.some((err) => err.includes('atk'))).toBe(true);
    expect(result.errors.some((err) => err.includes('def'))).toBe(true);
    expect(result.errors.some((err) => err.includes('outside canonical'))).toBe(true);
  });

  it('enforces Sub-S=null ultimate card and unique S+ ultimate card matching (rank, form)', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const subSEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'earth_thach_long_02')!;
    const sEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'water_tidecrest_01')!;
    const anotherEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'earth_thach_long_03')!;
    subSEntry.ultimate_card_id = 'tide_sanctuary';
    sEntry.ultimate_card_id = null;
    anotherEntry.passive_id = 'missing_passive';
    anotherEntry.rage_skill_id = 'missing_rage';
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((err) => err.includes('must be null for Sub-S pet "earth_thach_long_02"')),
    ).toBe(true);
    expect(
      result.errors.some((err) => err.includes('ultimate_card_id is required for S+ pet "water_tidecrest_01"')),
    ).toBe(true);
    expect(result.errors.some((err) => err.includes('unknown passive "missing_passive"'))).toBe(
      true,
    );
    expect(result.errors.some((err) => err.includes('unknown rage_skill "missing_rage"'))).toBe(
      true,
    );
  });

  it('enforces Form 1 milestone_pet_id and valid campaign region ranks', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.campaignsFile.stages[5].milestone_pet_id = 'boss_r1_raijin';
    bundle.campaignsFile.regions[0].recommended_rank = 'invalid_rank' as never;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('must grant Form 1'))).toBe(true);
    expect(result.errors.some((err) => err.includes('recommended_rank is invalid'))).toBe(true);
  });

  it('rejects capture orb drop tables whose weights do not sum to 1000 and invalid progression tables', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.progressionFile.capture_orbs[0].drop_table[0].weight_pm += 25;
    bundle.progressionFile.levels[0].exp_to_next = -1;
    bundle.progressionFile.rank_evolution_cost_pm.ancient = 100;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('weights must sum to 1000'))).toBe(true);
    expect(result.errors.some((err) => err.includes('levels[0].exp_to_next'))).toBe(true);
    expect(result.errors.some((err) => err.includes('rank_evolution_cost_pm.ancient'))).toBe(true);
  });

  it('enforces Sub-S vfx.ultimate === null and S+ vfx.ultimate !== null in bespoke choreography', async () => {
    const bundle = await loadCatalogBundle(DEFAULT_DATA_DIR);
    const bespokeRaw = JSON.parse(
      await readFile(resolve(DEFAULT_DATA_DIR, 'bespoke-choreography.json'), 'utf8'),
    );
    const broken = structuredClone(bespokeRaw);
    const subS = broken.entries.find((e: { petId: string }) => e.petId === 'earth_thach_long_03');
    const sPet = broken.entries.find((e: { petId: string }) => e.petId === 'tidecrest');
    subS.vfx.ultimate = structuredClone(sPet.vfx.ultimate);
    sPet.vfx.ultimate = null;
    const result = validateBespokeChoreography(broken, bundle.petsFile, {
      requireFullCoverage: true,
      cards: bundle.cardsFile,
      loadouts: bundle.loadoutsFile,
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('vfx.ultimate must be null for Sub-S pet'))).toBe(true);
    expect(result.errors.some((err) => err.includes('vfx.ultimate must not be null for S+ pet'))).toBe(true);
  });
});
