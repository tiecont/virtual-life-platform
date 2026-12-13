import { describe, expect, it } from 'vitest'
import {
  CATALOG_BUNDLE_JSON,
  CATALOG_CARDS,
  CATALOG_LOADOUTS,
  CATALOG_PASSIVES,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  CATALOG_RAGE_SKILLS,
  CATALOG_REGIONS,
  CATALOG_STAGES,
  buildCatalogMatchConfig,
  getCardPresentation,
  getEvolutionLineTrios,
  getLoadoutCards,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  getStagesForRegion,
} from './catalog'

describe('pokiwar-web catalog bridge', () => {
  it('loads multi-line pets, passives/rage skills, S+ ultimate cards, and progression rules dynamically', () => {
    expect(CATALOG_PETS.length).toBeGreaterThanOrEqual(15)
    expect(CATALOG_PETS.length % 3).toBe(0)
    expect(CATALOG_PASSIVES).toHaveLength(CATALOG_PETS.length)
    expect(CATALOG_RAGE_SKILLS).toHaveLength(CATALOG_PETS.length)
    const nonBasicCount = CATALOG_PETS.filter((p) => p.tier !== 'basic').length
    expect(CATALOG_CARDS).toHaveLength(nonBasicCount)
    expect(CATALOG_LOADOUTS).toHaveLength(CATALOG_PETS.length)
    expect(getEvolutionLineTrios()).toHaveLength(CATALOG_PETS.length / 3)
    expect(CATALOG_REGIONS).toHaveLength(3)
    expect(CATALOG_STAGES).toHaveLength(18)
    expect(CATALOG_STAGES.filter((s) => s.stage_kind === 'boss')).toHaveLength(3)
    expect(getStagesForRegion('region_1')).toHaveLength(6)
    expect(CATALOG_PROGRESSION.levels).toHaveLength(30)
    expect(CATALOG_PROGRESSION.capture_orbs).toHaveLength(3)
    const bundle = JSON.parse(CATALOG_BUNDLE_JSON)
    expect(bundle.skills_file.passives).toHaveLength(CATALOG_PETS.length)
    expect(bundle.skills_file.rage_skills).toHaveLength(CATALOG_PETS.length)
    expect(bundle.campaigns_file.stages).toHaveLength(18)
    expect(bundle.progression_file.max_level).toBe(30)
    for (const card of CATALOG_CARDS) {
      const pres = getCardPresentation(card)
      expect(pres.name.length).toBeGreaterThan(0)
      expect(pres.icon.length).toBeGreaterThan(0)
    }
    expect(
      getCardPresentation({
        id: 'custom_unknown_card',
        name: 'Kỹ năng thử nghiệm',
        description: 'Mô tả',
        element: 'earth',
        effect: { type: 'board_surge', base: 100, per_elemental: 18, target_status: null },
      }),
    ).toEqual({
      name: 'Kỹ năng thử nghiệm',
      summary: 'Mô tả',
      icon: 'elemental',
    })
  })

  it('builds valid 4-layer duel config: Basic=0 cards, S+=1 Ultimate Card + Rage Skill + Passive', () => {
    const basicPet = getPet('pyreclaw')
    const megaMetal = getPet('aegisking')
    const megaEarth = getPet('titancrag')
    expect(megaMetal.rig_archetype).toBe('flyer')
    expect(megaEarth.rig_archetype).toBe('walker')

    expect(getPetUltimateCard('pyreclaw')).toBeNull()
    expect(getLoadoutCards(basicPet)).toHaveLength(0)
    expect(getPetRageSkill('pyreclaw').id).toBe('fire_rage_basic')
    expect(getPetPassive('pyreclaw').id).toBe('fire_fury_basic')

    expect(getLoadoutCards(megaMetal).map((c) => c.id)).toEqual(['aegis_ward'])
    expect(getLoadoutCards(megaEarth).map((c) => c.id)).toEqual(['terra_cataclysm'])

    const parsed = JSON.parse(buildCatalogMatchConfig('pyreclaw', 'aegisking'))
    expect(parsed.pets).toHaveLength(2)
    expect(parsed.pets[0].id).toBe('pyreclaw')
    expect(parsed.pets[1].id).toBe('aegisking')
    expect(parsed.side_loadouts).toBeNull()
    expect(parsed.side_ultimate_cards[0]).toBeNull()
    expect(parsed.side_ultimate_cards[1].id).toBe('aegis_ward')
    expect(parsed.side_rage_skills[0].id).toBe('fire_rage_basic')
    expect(parsed.side_rage_skills[1].id).toBe('ferro_rage_mega')
    expect(parsed.side_passives[0].id).toBe('fire_fury_basic')
    expect(parsed.side_passives[1].id).toBe('metal_precision_mega')
    expect(parsed.second_actor_bonus_mana).toBe(20)
    expect(parsed.second_actor_bonus_shield).toBe(110)
    expect(parsed.second_actor_bonus_rage).toBe(20)
  })
})
