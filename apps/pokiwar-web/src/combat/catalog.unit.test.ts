import { describe, expect, it } from 'vitest'
import {
  CARD_PRESENTATION,
  CATALOG_BUNDLE_JSON,
  CATALOG_CARDS,
  CATALOG_LOADOUTS,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  CATALOG_REGIONS,
  CATALOG_STAGES,
  buildCatalogMatchConfig,
  getLoadoutCards,
  getPet,
  getStagesForRegion,
} from './catalog'

describe('pokiwar-web catalog bridge', () => {
  it('loads all 15 pets, 9 cards, 5 loadouts, 3 regions/18 stages, and progression rules', () => {
    expect(CATALOG_PETS).toHaveLength(15)
    expect(CATALOG_CARDS).toHaveLength(9)
    expect(CATALOG_LOADOUTS).toHaveLength(5)
    expect(CATALOG_REGIONS).toHaveLength(3)
    expect(CATALOG_STAGES).toHaveLength(18)
    expect(CATALOG_STAGES.filter((s) => s.stage_kind === 'boss')).toHaveLength(3)
    expect(getStagesForRegion('region_1')).toHaveLength(6)
    expect(CATALOG_PROGRESSION.levels).toHaveLength(30)
    expect(CATALOG_PROGRESSION.capture_orbs).toHaveLength(3)
    const bundle = JSON.parse(CATALOG_BUNDLE_JSON)
    expect(bundle.campaigns_file.stages).toHaveLength(18)
    expect(bundle.progression_file.max_level).toBe(30)
    for (const card of CATALOG_CARDS) {
      expect(CARD_PRESENTATION[card.id]).toBeDefined()
    }
  })

  it('builds valid duel config with side_loadouts and second-actor compensation', () => {
    const ferro = getPet('aegisking')
    const titan = getPet('titancrag')
    expect(ferro.rig_archetype).toBe('flyer')
    expect(titan.rig_archetype).toBe('walker')
    expect(getLoadoutCards(ferro).map((c) => c.id)).toContain('iron_edge')
    expect(getLoadoutCards(titan).map((c) => c.id)).toContain('bastion_fortify')

    const parsed = JSON.parse(buildCatalogMatchConfig('aegisking', 'titancrag'))
    expect(parsed.pets).toHaveLength(2)
    expect(parsed.pets[0].id).toBe('aegisking')
    expect(parsed.pets[1].id).toBe('titancrag')
    expect(parsed.side_loadouts[0]).toHaveLength(4)
    expect(parsed.side_loadouts[0][0].id).toBe('iron_edge')
    expect(parsed.side_loadouts[1][1].id).toBe('bastion_fortify')
    expect(parsed.second_actor_bonus_mana).toBe(20)
    expect(parsed.second_actor_bonus_shield).toBe(110)
  })
})
