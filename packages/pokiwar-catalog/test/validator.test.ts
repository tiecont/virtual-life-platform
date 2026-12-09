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
  it('validates the live 15-pet catalog bundle cleanly', async () => {
    const bundle = await loadAndValidateCatalog(DEFAULT_DATA_DIR);
    expect(bundle.petsFile.pets).toHaveLength(15);
    expect(bundle.cardsFile.cards.length).toBeGreaterThanOrEqual(4);
    expect(bundle.loadoutsFile.loadouts).toHaveLength(5);
    expect(bundle.campaignsFile.regions).toHaveLength(3);
    expect(bundle.campaignsFile.stages).toHaveLength(18);
    expect(
      bundle.campaignsFile.stages.filter((stage) => stage.stage_kind === 'boss'),
    ).toHaveLength(3);
    expect(bundle.progressionFile.levels).toHaveLength(30);
    expect(bundle.progressionFile.capture_orbs).toHaveLength(3);
  });

  it('rejects missing element / wrong pet count', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.petsFile.pets = bundle.petsFile.pets.filter((pet) => pet.element !== 'metal');
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('exactly 15 pets'))).toBe(true);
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
    const mega = bundle.petsFile.pets.find((pet) => pet.id === 'solpyreon')!;
    basic.evolves_from = mega.id;
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Evolution cycle detected'))).toBe(true);
  });

  it('rejects stat regression across evolution tiers', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    const basic = bundle.petsFile.pets.find((pet) => pet.id === 'pyreclaw')!;
    const stageS = bundle.petsFile.pets.find((pet) => pet.id === 'pyremane')!;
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

  it('rejects unknown card references in loadouts and missing Phase 1 anchors', async () => {
    const bundle = cloneBundle(await loadCatalogBundle(DEFAULT_DATA_DIR));
    bundle.loadoutsFile.loadouts[0].card_ids[0] = 'non_existent_card';
    bundle.cardsFile.cards = bundle.cardsFile.cards.filter((card) => card.id !== 'prism_shift');
    const result = validateCatalog(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('unknown card "non_existent_card"'))).toBe(
      true,
    );
    expect(result.errors.some((err) => err.includes('Missing required Phase 1 card: prism_shift'))).toBe(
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
