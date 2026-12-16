import { describe, expect, it } from 'vitest'
import { getStage } from '../combat/catalog'
import {
  ProfileStore,
  formatOrbOutcome,
  formatStageWinSummary,
  isStageUnlocked,
  nextEvolutionTarget,
  type PlayerProfile,
  type StorageLike,
} from './adapter'

function makeMemoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

function makeSampleProfile(): PlayerProfile {
  return {
    beri: 500,
    spirit_essence: 2,
    guardian_soul: 0,
    element_stones: { metal: 0, wood: 2, water: 0, fire: 4, earth: 0 },
    capture_orbs: { tier1: 1, tier2: 0, tier3: 0 },
    pet_shards: {},
    owned_pets: {
      fire_hac_viem_dao_01: { pet_id: 'fire_hac_viem_dao_01', level: 1, exp: 45 },
    },
    stage_progress: {
      r1_s1: { wins: 1, milestone_claimed: false },
    },
    active_pet_id: 'fire_hac_viem_dao_01',
    orb_rolls_count: 0,
  }
}

describe('pokiwar-web progression helpers & ProfileStore', () => {
  it('persists, reloads, handles corrupt JSON, and clears profile state', () => {
    const rawStorage = makeMemoryStorage()
    const store = new ProfileStore(rawStorage, 'test.profile')
    expect(store.load()).toBeNull()

    const profile = makeSampleProfile()
    store.save(profile)
    expect(store.load()).toEqual(profile)

    rawStorage.setItem('test.profile', '{not valid json')
    expect(store.load()).toBeNull()

    store.save(profile)
    store.clear()
    expect(store.load()).toBeNull()
  })

  it('checks stage unlock prerequisites and evolution targets from catalog', () => {
    const profile = makeSampleProfile()
    expect(isStageUnlocked(profile, getStage('r1_s1'))).toBe(true)
    expect(isStageUnlocked(profile, getStage('r1_s2'))).toBe(true)
    expect(isStageUnlocked(profile, getStage('r1_s3'))).toBe(false)

    const step1 = nextEvolutionTarget('fire_hac_viem_dao_01')
    expect(step1?.target.id).toBe('fire_hac_viem_dao_02')
    expect(step1?.recipe.min_pet_level).toBe(10)

    const step2 = nextEvolutionTarget('fire_hac_viem_dao_02')
    expect(step2?.target.id).toBe('fire_hac_viem_dao_03')
    expect(step2?.recipe.min_pet_level).toBe(20)

    expect(nextEvolutionTarget('fire_hac_viem_dao_03')).toBeNull()
  })

  it('formats stage victory summaries and capture orb outcomes cleanly', () => {
    const summary = formatStageWinSummary({
      stage_id: 'r1_s1',
      total_wins: 3,
      beri_gained: 120,
      exp_gained: 45,
      element_stone_element: 'wood',
      element_stones_gained: 2,
      spirit_essence_gained: 1,
      guardian_soul_gained: 0,
      capture_orbs_gained: { tier1: 1, tier2: 0, tier3: 0 },
      milestone_pet: { kind: 'unlocked_new', pet_id: 'earth_thach_long_01' },
      unlocked_stage_ids: ['r1_s2'],
    })
    expect(summary).toContain('+120 Beri')
    expect(summary).toContain('+45 EXP')
    expect(summary).toContain('Mộc')
    expect(summary).toContain('+1 Tinh cầu C1')
    expect(summary).toContain('Ameton')
    expect(summary).toContain(getStage('r1_s2').name)

    const orbPetText = formatOrbOutcome({
      orb_tier: 1,
      roll_index: 1,
      roll_pm: 15,
      beri_spent: 100,
      reward: { kind: 'pet', grant: { kind: 'unlocked_new', pet_id: 'fire_hac_viem_dao_01' } },
    })
    expect(orbPetText).toContain('Kuroba')

    const orbDupText = formatOrbOutcome({
      orb_tier: 2,
      roll_index: 2,
      roll_pm: 20,
      beri_spent: 350,
      reward: {
        kind: 'pet',
        grant: {
          kind: 'converted_duplicate_to_shards',
          pet_id: 'fire_hac_viem_dao_01',
          evolution_line: 'hac_viem_line',
          shards_awarded: 10,
        },
      },
    })
    expect(orbDupText).toContain('+10 Mảnh')
  })
})
