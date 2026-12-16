import petsFile from '../../../packages/pokiwar-catalog/data/pets.json'
import cardsFile from '../../../packages/pokiwar-catalog/data/cards.json'
import skillsFile from '../../../packages/pokiwar-catalog/data/skills.json'
import loadoutsFile from '../../../packages/pokiwar-catalog/data/loadouts.json'
import campaignsFile from '../../../packages/pokiwar-catalog/data/campaigns.json'
import progressionFile from '../../../packages/pokiwar-catalog/data/progression.json'
import { install, type StudioConfig } from './studio-config'
import timing from '../../../specs/pokiwar/animation-timing.json'
import recipe from '../../../config/gameplay/pokiwar-r18.json'
import { seedCadence } from '../../../tools/asset-pipeline/seed-cadence'
const config = {
  ...recipe,
  timing,
  catalog: {
    pets_file: petsFile,
    cards_file: cardsFile,
    skills_file: skillsFile,
    loadouts_file: loadoutsFile,
    campaigns_file: campaignsFile,
    progression_file: progressionFile,
  },
  profiles: {},
} as unknown as StudioConfig
install(config)
for (const pet of config.catalog.pets_file.pets) {
  config.profiles[pet.id] = { idle: 1 } as StudioConfig['profiles'][string]
  for (const kind of ['sword_strike', 'elemental_cast', 'rage_skill', 'card_cast', 'guard_buff'] as const)
    config.profiles[pet.id][kind] = {
      ...seedCadence(pet, kind, false, false),
      effect: null,
      tint: recipe.colors[pet.element],
      shake: 1,
      opacity: 1,
      linger: 1,
    }
}
