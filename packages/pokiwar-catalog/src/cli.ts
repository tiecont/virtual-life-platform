import { resolve } from 'node:path';
import { DEFAULT_DATA_DIR, loadCatalogBundle, validateCatalog } from './index.js';

async function main(): Promise<void> {
  const customDir = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_DATA_DIR;
  const bundle = await loadCatalogBundle(customDir);
  const result = validateCatalog(bundle);

  if (!result.valid) {
    console.error(`Pokiwar catalog validation FAILED (${result.errors.length} error(s)):`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `Pokiwar catalog valid: ${bundle.petsFile.pets.length} pets, ${bundle.skillsFile.passives.length} passives/${bundle.skillsFile.rage_skills.length} rage skills, ${bundle.cardsFile.cards.length} ultimate cards, ${bundle.loadoutsFile.loadouts.length} loadouts, ${bundle.campaignsFile.regions.length} regions/${bundle.campaignsFile.stages.length} stages, ${bundle.progressionFile.levels.length} levels, ${bundle.progressionFile.capture_orbs.length} capture orbs.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
