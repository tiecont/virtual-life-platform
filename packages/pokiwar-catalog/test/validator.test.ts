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
  it('validates the live 31-pet 4-layer catalog bundle cleanly', async () => {
    const bundle = await loadAndValidateCatalog(DEFAULT_DATA_DIR);
    expect(bundle.petsFile.pets).toHaveLength(31);
    expect(bundle.skillsFile.passives).toHaveLength(21);
    expect(bundle.skillsFile.rage_skills).toHaveLength(21);
    expect(bundle.cardsFile.cards).toHaveLength(10);
    expect(bundle.loadoutsFile.schema_version).toBe(2);
    expect(bundle.loadoutsFile.loadouts).toHaveLength(31);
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

  it('keeps the original roster IDs and fantasy names across forms', async () => {
    const bundle = await loadCatalogBundle(DEFAULT_DATA_DIR);
    const names = Object.fromEntries(bundle.petsFile.pets.map(p => [p.id, p.name]));
    expect(names).toMatchObject({
      ferrokit: 'Ferrokit', ferroblade: 'Ferroblade', aegisking: 'Aegisking',
      sylvabud: 'Sylvabud', sylvathorn: 'Sylvathorn', verdantix: 'Verdantix',
      tidelume: 'Tidelume', tidecrest: 'Tidecrest', abysslume: 'Abysslume',
      pyreclaw: 'Pyreclaw', pyremane: 'Pyremane', solpyreon: 'Solpyreon',
      terrapup: 'Terrapup', terraguard: 'Terraguard', titancrag: 'Titancrag',
      earth_thach_long_01: 'Ameton', earth_thach_long_02: 'Krystagon', earth_thach_long_03: 'Geodraxx',
      fire_hac_viem_dao_01: 'Kuroba', fire_hac_viem_dao_02: 'Enjinmaru', fire_hac_viem_dao_03: 'Kuroenryu',
    });
    bundle.petsFile.pets[0].name = 'Thú Cưng';
    expect(validateCatalog(bundle).errors.join()).toContain('fantasy name');
  });

  it('rejects borrowed Ultimates, reused Studio sources and S+ evolution', async () => {
    const b = await loadCatalogBundle(DEFAULT_DATA_DIR);
    const fixed = b.petsFile.pets.filter(p => p.studio_key);
    fixed[0].form = 2;
    fixed[0].studio_key = fixed[1].studio_key;
    b.cardsFile.cards[0].owner_pet_id = b.cardsFile.cards[1].owner_pet_id;
    const errors = validateCatalog(b).errors.join();
    expect(errors).toContain('owner mismatch');
    expect(errors).toContain('fixed rank');
    expect(errors).toContain('unique Studio source');
  });

  it('rejects missing element / wrong pet count', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets = bundle.petsFile.pets.filter((pet) => pet.element !== 'metal');
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('exactly 31 pets'))).toBe(true);
    expect(result.errors.some((err) => err.includes('Element "metal"'))).toBe(true);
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
    const basic = bundle.petsFile.pets.find((pet) => pet.id === 'pyreclaw')!;
    const mega = bundle.petsFile.pets.find((pet) => pet.id === 'pyreclaw_3')!;
    basic.evolves_from = mega.id;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Evolution cycle detected'))).toBe(true);
  });

  it('rejects stat regression across evolution tiers', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const basic = bundle.petsFile.pets.find((pet) => pet.id === 'pyreclaw')!;
    const stageS = bundle.petsFile.pets.find((pet) => pet.id === 'pyreclaw_2')!;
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
    const basicEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'ferrokit')!;
    const sEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'ferroblade')!;
    const megaEntry = bundle.loadoutsFile.loadouts.find((entry) => entry.pet_id === 'aegisking')!;
    basicEntry.ultimate_card_id = 'iron_edge';
    sEntry.ultimate_card_id = null;
    megaEntry.passive_id = 'missing_passive';
    megaEntry.rage_skill_id = 'missing_rage';
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('must be null for basic pet "ferrokit"'))).toBe(
      true,
    );
    expect(
      result.errors.some((err) => err.includes('ultimate_card_id is required for non-basic pet "ferroblade"')),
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
});
