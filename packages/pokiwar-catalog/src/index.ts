import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CardsFile, CatalogBundle, LoadoutsFile, PetsFile } from './types.js';
import { validateCatalog } from './validator.js';

export * from './types.js';
export { validateCatalog } from './validator.js';

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DATA_DIR = resolve(PACKAGE_DIR, 'data');

export async function loadCatalogBundle(dataDir: string = DEFAULT_DATA_DIR): Promise<CatalogBundle> {
  const [petsRaw, cardsRaw, loadoutsRaw] = await Promise.all([
    readFile(resolve(dataDir, 'pets.json'), 'utf8'),
    readFile(resolve(dataDir, 'cards.json'), 'utf8'),
    readFile(resolve(dataDir, 'loadouts.json'), 'utf8'),
  ]);

  return {
    petsFile: JSON.parse(petsRaw) as PetsFile,
    cardsFile: JSON.parse(cardsRaw) as CardsFile,
    loadoutsFile: JSON.parse(loadoutsRaw) as LoadoutsFile,
  };
}

export async function loadAndValidateCatalog(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<CatalogBundle> {
  const bundle = await loadCatalogBundle(dataDir);
  const result = validateCatalog(bundle);
  if (!result.valid) {
    throw new Error(`Pokiwar catalog validation failed:\n- ${result.errors.join('\n- ')}`);
  }
  return bundle;
}
