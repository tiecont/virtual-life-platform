import { describe, expect, it } from 'vitest'
import {
  toLocalResolution,
  toLocalSwitches,
  toServerAction,
  type TeamBattleView,
} from './perspective'
import type { Envelope, Pet } from '../combat/wire'

function mockPet(id: string, name: string, hp: number): Pet {
  return {
    hp,
    shield: 0,
    mana: 20,
    rage: 40,
    elemental_charge: 10,
    statuses: [],
    stats: {
      id,
      name,
      element: 'fire',
      max_hp: 1200,
      max_shield: 400,
      max_mana: 100,
      max_rage: 100,
      max_elemental_charge: 100,
    },
  }
}

describe('PvP canonical-to-local perspective mirroring', () => {
  it('mirrors Opponent viewer so local player is always on the left side', () => {
    const serverBattle: TeamBattleView = {
      mode: '3v3',
      round_number: 2,
      total_turns: 7,
      active_indices: [1, 0],
      rosters: [
        [
          { pet_id: 'fire_hac_viem_dao_01', name: 'Kuroba', element: 'fire', level: 5, hp: 0, max_hp: 1245, alive: false },
          { pet_id: 'fire_hac_viem_dao_02', name: 'Enjinmaru', element: 'fire', level: 5, hp: 900, max_hp: 1370, alive: true },
        ],
        [
          { pet_id: 'earth_thach_long_01', name: 'Ameton', element: 'earth', level: 6, hp: 1100, max_hp: 1235, alive: true },
          { pet_id: 'earth_thach_long_02', name: 'Krystagon', element: 'earth', level: 6, hp: 1525, max_hp: 1525, alive: true },
        ],
      ],
      state: {
        board: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 'sword')),
        pets: [
          mockPet('fire_hac_viem_dao_02', 'Enjinmaru', 900),
          mockPet('earth_thach_long_01', 'Ameton', 1100),
        ],
        active_side: 'opponent',
        turn_number: 3,
        phase: { type: 'ended', winner: 'opponent', reason: 'knockout' },
      },
      state_hash: '999',
      action_views: {
        cards: [],
        rage_skill: null,
        passives: [
          { id: 'p_left', name: 'Left', description: 'L' },
          { id: 'p_right', name: 'Right', description: 'R' },
        ],
      },
      finished: { winner: 'opponent', reason: 'team_knockout' },
    }

    const serverEvents: Envelope[] = [
      {
        seq: 1,
        group: 1,
        blocking: true,
        event: {
          type: 'damage_impact',
          actor: 'opponent',
          target: 'player',
          raw_damage: 120,
          mitigated_damage: 100,
          shield_absorbed: 0,
          hp_damage: 100,
          target_hp_after: 900,
          target_shield_after: 0,
          element_relation: 'advantage',
          vfx_key: 'vfx_water',
          hit_stop_tier: 'medium',
          combo_index: 1,
        },
      },
      {
        seq: 2,
        group: 2,
        blocking: false,
        event: { type: 'turn_ended', side: 'opponent', next_side: 'player', turn_number: 3 },
      },
    ]

    const { view, resolution, localBattle } = toLocalResolution(serverBattle, serverEvents, 'opponent')
    expect(view.active_side).toBe('player')
    expect(view.pets[0].stats.id).toBe('earth_thach_long_01')
    expect(view.pets[1].stats.id).toBe('fire_hac_viem_dao_02')
    expect(view.phase).toEqual({ type: 'ended', winner: 'player', reason: 'knockout' })
    expect(localBattle.rosters[0][0].pet_id).toBe('earth_thach_long_01')
    expect(localBattle.active_indices).toEqual([0, 1])
    expect(localBattle.action_views.passives[0]?.id).toBe('p_right')

    expect(resolution.events[0].event).toMatchObject({
      type: 'damage_impact',
      actor: 'player',
      target: 'opponent',
    })
    expect(resolution.events[1].event).toMatchObject({
      type: 'turn_ended',
      side: 'player',
      next_side: 'opponent',
    })

    const serverAction = toServerAction({ type: 'swap', actor: 'player', from: 0, to: 1 }, 'opponent')
    expect(serverAction.actor).toBe('opponent')

    const switches = toLocalSwitches(
      [
        {
          side: 'player',
          defeated_pet_id: 'fire_hac_viem_dao_01',
          next_pet_id: 'fire_hac_viem_dao_02',
          next_index: 1,
          round_number: 2,
        },
      ],
      'opponent',
    )
    expect(switches[0].side).toBe('opponent')
  })
})
