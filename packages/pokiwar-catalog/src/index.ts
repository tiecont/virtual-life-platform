import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CampaignsFile,
  CardsFile,
  CatalogBundle,
  LoadoutsFile,
  PetsFile,
  ProgressionFile,
  SkillsFile,
} from './types.js';
import { validateCatalog } from './validator.js';

export * from './types.js';
export { validateBespokeChoreography, validateCatalog } from './validator.js';

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DATA_DIR = resolve(PACKAGE_DIR, 'data');

export async function loadCatalogBundle(dataDir: string = DEFAULT_DATA_DIR): Promise<CatalogBundle> {
  const [petsRaw, cardsRaw, skillsRaw, loadoutsRaw, campaignsRaw, progressionRaw] = await Promise.all([
    readFile(resolve(dataDir, 'pets.json'), 'utf8'),
    readFile(resolve(dataDir, 'cards.json'), 'utf8'),
    readFile(resolve(dataDir, 'skills.json'), 'utf8'),
    readFile(resolve(dataDir, 'loadouts.json'), 'utf8'),
    readFile(resolve(dataDir, 'campaigns.json'), 'utf8'),
    readFile(resolve(dataDir, 'progression.json'), 'utf8'),
  ]);

  return {
    petsFile: JSON.parse(petsRaw) as PetsFile,
    cardsFile: JSON.parse(cardsRaw) as CardsFile,
    skillsFile: JSON.parse(skillsRaw) as SkillsFile,
    loadoutsFile: JSON.parse(loadoutsRaw) as LoadoutsFile,
    campaignsFile: JSON.parse(campaignsRaw) as CampaignsFile,
    progressionFile: JSON.parse(progressionRaw) as ProgressionFile,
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
