import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import {
  initSync,
  progression_build_pve_match_json,
  progression_merge_blueprints_json,
  progression_new_starter_json,
} from '../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar.js'
import {
  CARD_PRESENTATION,
  CATALOG_BUNDLE_JSON,
  CATALOG_CARDS,
  CATALOG_LOADOUTS,
  CATALOG_PASSIVES,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  CATALOG_RAGE_SKILLS,
  CATALOG_REGIONS,
  CATALOG_STAGES,
  PET_RANKS,
  applyMergedBlueprintJson,
  buildCatalogMatchConfig,
  getCardPresentation,
  getCatalogBundleJson,
  getEvolutionLineTrios,
  getLoadoutCards,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  getStagesForRegion,
  petHasUltimate,
  resetCatalogToBaseline,
  subscribeCatalog,
} from './catalog'

afterEach(() => {
  resetCatalogToBaseline()
})

describe('pokiwar-web catalog bridge', () => {
  it('loads 64 3-form lines (192 pets), passives/rage skills, S+ ultimate cards, and 11-rank progression rules', () => {
    const evolvableLines = new Set(CATALOG_PETS.map((p) => p.evolution_line))
    expect(CATALOG_PETS).toHaveLength(192)
    expect(evolvableLines.size).toBe(64)
    expect(CATALOG_PETS.every((p) => p.progression_type === 'evolvable')).toBe(true)
    expect(CATALOG_PASSIVES).toHaveLength(CATALOG_PETS.length)
    expect(CATALOG_RAGE_SKILLS).toHaveLength(CATALOG_PETS.length)
    const sPlusCount = CATALOG_PETS.filter((p) => petHasUltimate(p.rank)).length
    expect(sPlusCount).toBe(33)
    expect(CATALOG_CARDS).toHaveLength(sPlusCount)
    expect(CATALOG_LOADOUTS).toHaveLength(CATALOG_PETS.length)
    expect(getEvolutionLineTrios()).toHaveLength(64)
    expect(PET_RANKS).toHaveLength(11)
    expect(CATALOG_REGIONS).toHaveLength(5)
    expect(CATALOG_STAGES).toHaveLength(30)
    expect(CATALOG_STAGES.filter((s) => s.stage_kind === 'boss')).toHaveLength(5)
    expect(getStagesForRegion('region_1')).toHaveLength(6)
    expect(CATALOG_PROGRESSION.levels).toHaveLength(30)
    expect(CATALOG_PROGRESSION.capture_orbs).toHaveLength(3)
    const bundle = JSON.parse(getCatalogBundleJson())
    expect(bundle.skills_file.passives).toHaveLength(CATALOG_PETS.length)
    expect(bundle.skills_file.rage_skills).toHaveLength(CATALOG_PETS.length)
    expect(bundle.campaigns_file.stages).toHaveLength(30)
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
      element: 'earth',
    })
  })

  it('isolates a mirror rehearsal from the reference actor and rejects an incomplete edit', () => {
    const draft = JSON.parse(CATALOG_BUNDLE_JSON)
    draft.progression_file.combat = {
      second_actor_bonus_mana: 20,
      second_actor_bonus_shield: 110,
      second_actor_bonus_rage: 20,
      max_turns_per_match: 60,
      max_extra_turns_per_turn: 2,
      advantage_mult_pm: 1250,
      neutral_mult_pm: 1000,
      disadvantage_mult_pm: 800,
      def_scale: 10,
      sword_atk_pm: 400,
      shield_per_gem: 18,
      mana_per_gem: 10,
      rage_per_gem: 10,
      elemental_charge_per_gem: 10,
      elemental_atk_pm: 380,
    }
    const left = draft.pets_file.pets[0]
    const previous = left.max_hp
    left.max_hp += 101
    const cfg = JSON.parse(buildCatalogMatchConfig(left.id, left.id, draft))
    expect(cfg.pets.map((p: { max_hp: number }) => p.max_hp)).toEqual([previous + 101, previous])
    delete draft.progression_file.combat
    expect(() => buildCatalogMatchConfig(left.id, left.id, draft)).toThrow('Thiếu luật')
  })

  it('enforces SOP v3.4 Ultimate Gate: 1 Ultimate for every S+ pet and 0 for Sub-S (D..A)', () => {
    for (const pet of CATALOG_PETS) {
      const cfg = JSON.parse(buildCatalogMatchConfig(pet.id, pet.id))
      const expectedCard = getPetUltimateCard(pet.id)
      for (const slot of cfg.side_ultimate_cards) {
        if (!petHasUltimate(pet.rank)) {
          expect(slot).toBeNull()
          expect(expectedCard).toBeNull()
        } else {
          expect(slot.id).toBe(expectedCard?.id)
          expect(slot.effect).toEqual(expectedCard?.effect)
          expect(slot.name).toBe(expectedCard?.name)
          expect(CARD_PRESENTATION[slot.id].name).toBe(slot.name)
        }
      }
    }
  })

  it('builds valid 4-layer duel config: Sub-S=0 Ultimate cards, S+=1 Ultimate Card + Rage Skill + Passive', () => {
    const subS = getPet('fire_hac_viem_dao_01')
    const subSForm3 = getPet('earth_thach_long_03')
    const rankSPet = getPet('tidecrest')
    expect(subS.rank).toBe('B')
    expect(subSForm3.rank).toBe('B')
    expect(rankSPet.rank).toBe('S')
    expect(rankSPet.form).toBe(3)

    expect(getPetUltimateCard('fire_hac_viem_dao_01')).toBeNull()
    expect(getPetUltimateCard('earth_thach_long_03')).toBeNull()
    expect(getLoadoutCards(subS)).toHaveLength(0)
    expect(getLoadoutCards(subSForm3)).toHaveLength(0)
    expect(getPetRageSkill('fire_hac_viem_dao_01').id).toBe('hac_viem_rage_01')
    expect(getPetPassive('fire_hac_viem_dao_01').id).toBe('hac_viem_passive_01')

    expect(getLoadoutCards(rankSPet).map((c) => c.id)).toEqual(['tide_sanctuary'])

    const parsed = JSON.parse(buildCatalogMatchConfig('fire_hac_viem_dao_01', 'tidecrest'))
    expect(parsed.pets).toHaveLength(2)
    expect(parsed.pets[0].id).toBe('fire_hac_viem_dao_01')
    expect(parsed.pets[1].id).toBe('tidecrest')
    expect(parsed.side_loadouts).toBeNull()
    expect(parsed.side_ultimate_cards[0]).toBeNull()
    expect(parsed.side_ultimate_cards[1].id).toBe('tide_sanctuary')
    expect(parsed.side_rage_skills[0].id).toBe('hac_viem_rage_01')
    expect(parsed.side_passives[0].id).toBe('hac_viem_passive_01')
    expect(parsed.second_actor_bonus_mana).toBe(20)
    expect(parsed.second_actor_bonus_shield).toBe(110)
    expect(parsed.second_actor_bonus_rage).toBe(20)
    expect(parsed.pets[1].crit_rate_pm).toBeGreaterThan(0)
    expect(parsed.pets[1].normal_atk_pm).toBeGreaterThan(0)
    expect(parsed.side_ultimate_cards[1].effect.type).toBe('guard_buff')
    expect(parsed.side_ultimate_cards[1].effect.shield).toBe(55)
    expect(getPetUltimateCard('tidecrest')?.pet_rank).toBe('S')
    expect(getPetUltimateCard('tidecrest')?.pet_form).toBe(3)
    expect(parsed.side_rage_skills[0].board_impact).toBeUndefined()
  })

  it('hot-reloads a newly released 3-form SOP v3.4 Pet Studio line into live catalog & compiled WASM without rebuilding WASM', () => {
    const mkBlueprint = (
      id: string,
      name: string,
      form: 1 | 2 | 3,
      evolvesFrom: string | null,
      nextPetId: string | null,
      hp: number,
      atk: number,
      def: number,
      cardId: string,
    ) => ({
      schema_version: '3.4.0',
      pet: {
        id,
        name,
        element: 'metal',
        rank: 'S',
        form,
        tier: 'S',
        evolution_line: 'metal_aegis_hotload_line',
        evolves_from: evolvesFrom,
        progression_type: 'evolvable',
        design_axes: { motion_rig: 'grounded_agile' },
        evolution: nextPetId ? { next_pet_id: nextPetId, min_level: form === 1 ? 10 : 20 } : null,
        base_stats: { hp, atk, def, speed: 105 + form * 5, max_shield: 520 + form * 70 },
      },
      choreography: {
        motion_rig: 'grounded_agile',
        normal_attack: { impact_vfx: `vfx_${id}` },
      },
      skill_cards: [
        {
          id: cardId,
          name: `${name} Ultimate`,
          type: 'ultimate',
          cost: { mana: 40, rage: 0, elemental_charge: 10 },
          cooldown_turns: 3,
          description: `Tuyệt kỹ của ${name}`,
          execution_sequence: [],
        },
      ],
    })

    const wasm = new URL('../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar_bg.wasm', import.meta.url)
    initSync({ module: readFileSync(wasm) })

    let notifications = 0
    const unsubscribe = subscribeCatalog(() => {
      notifications += 1
    })

    const blueprints = [
      mkBlueprint('metal_aegis_01', 'Ferron', 1, null, 'metal_aegis_02', 1480, 76, 51, 'ferron_ult_01'),
      mkBlueprint('metal_aegis_02', 'Aegiron', 2, 'metal_aegis_01', 'metal_aegis_03', 1730, 88, 58, 'aegis_steel_flash'),
      mkBlueprint('metal_aegis_03', 'Chronometal', 3, 'metal_aegis_02', null, 2000, 102, 67, 'chrono_blade_storm'),
      // 1-form incomplete draft must be ignored cleanly.
      mkBlueprint('water_draft_01', 'Drafty', 1, null, null, 1200, 55, 35, 'draft_ult'),
    ]

    const baselinePetCount = CATALOG_PETS.length
    const baselineCardCount = CATALOG_CARDS.length

    const mergedJson = progression_merge_blueprints_json(
      getCatalogBundleJson(),
      JSON.stringify(blueprints),
      '[]',
    )
    const changed = applyMergedBlueprintJson(mergedJson)
    expect(changed).toBe(true)
    expect(notifications).toBe(1)

    // Repeat identical merge must be a no-op and avoid redundant subscriber work.
    const unchanged = applyMergedBlueprintJson(mergedJson)
    expect(unchanged).toBe(false)
    expect(notifications).toBe(1)
    unsubscribe()

    expect(CATALOG_PETS).toHaveLength(baselinePetCount + 3)
    expect(CATALOG_CARDS).toHaveLength(baselineCardCount + 3)
    expect(() => getPet('metal_aegis_01')).not.toThrow()
    expect(() => getPet('water_draft_01')).toThrow()

    const liveBundleJson = getCatalogBundleJson()
    const starterProfileJson = progression_new_starter_json(liveBundleJson, 'metal_aegis_01')
    const starterProfile = JSON.parse(starterProfileJson)
    expect(starterProfile.active_pet_id).toBe('metal_aegis_01')

    const matchCfgJson = progression_build_pve_match_json(
      liveBundleJson,
      starterProfileJson,
      'r1_s1',
      'metal_aegis_01',
    )
    const matchCfg = JSON.parse(matchCfgJson)
    expect(matchCfg.pets[0].id).toBe('metal_aegis_01')
  })
})
