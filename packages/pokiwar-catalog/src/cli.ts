import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  DEFAULT_DATA_DIR,
  PET_RANKS,
  loadCatalogBundle,
  validateBespokeChoreography,
  validateCatalog,
} from './index.js';

async function main(): Promise<void> {
  const customDir = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_DATA_DIR;
  const bundle = await loadCatalogBundle(customDir);
  const result = validateCatalog(bundle);

  let bespokeCount = 0;
  const bespokePath = resolve(customDir, 'bespoke-choreography.json');
  if (existsSync(bespokePath)) {
    const bespokeRaw = JSON.parse(await readFile(bespokePath, 'utf8')) as { entries?: unknown[] };
    bespokeCount = Array.isArray(bespokeRaw.entries) ? bespokeRaw.entries.length : 0;
    const bespokeResult = validateBespokeChoreography(bespokeRaw, bundle.petsFile, {
      requireFullCoverage: bespokeCount > 0,
      cards: bundle.cardsFile,
      loadouts: bundle.loadoutsFile,
    });
    if (!bespokeResult.valid) {
      result.valid = false;
      result.errors.push(...bespokeResult.errors);
    }
  }

  if (!result.valid) {
    console.error(`Pokiwar catalog validation FAILED (${result.errors.length} error(s)):`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  const rankCounts = PET_RANKS.map((rank) => {
    const count = bundle.petsFile.pets.filter((p) => p.rank === rank).length;
    return count > 0 ? `${rank}:${count}` : null;
  })
    .filter(Boolean)
    .join(', ');

  console.log(
    `Pokiwar catalog valid: ${bundle.petsFile.pets.length} pets (${rankCounts}), ${bundle.skillsFile.passives.length} passives/${bundle.skillsFile.rage_skills.length} rage skills, ${bundle.cardsFile.cards.length} ultimate cards, ${bundle.loadoutsFile.loadouts.length} loadouts, ${bundle.campaignsFile.regions.length} regions/${bundle.campaignsFile.stages.length} stages, ${bundle.progressionFile.levels.length} levels, ${bundle.progressionFile.capture_orbs.length} capture orbs, ${bespokeCount} bespoke choreographies.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
