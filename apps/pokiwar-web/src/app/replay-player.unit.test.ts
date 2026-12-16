import { describe, expect, it, vi } from 'vitest'
import { freshTiming } from '../combat/timing'
import type { Action, Resolution, ViewState } from '../combat/wire'
import type { ReplayRecord } from '../progression/server-client'
import { buildReplayShareUrl, ReplayPlayer } from './replay-player'

function makeView(activeSide: 'player' | 'opponent', ended = false): ViewState {
  return {
    turn_number: 1,
    active_side: activeSide,
    phase: ended ? { type: 'ended', winner: 'player', reason: 'knockout' } : { type: 'playing' },
    board: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 'fire')),
    pets: [],
  } as unknown as ViewState
}

function makeResolution(activeSide: 'player' | 'opponent', ended = false): Resolution {
  return {
    events: [],
    state_json: JSON.stringify(makeView(activeSide, ended)),
    state_hash: '1',
    cards: [],
    rage_skill: null,
    passives: [null, null],
  }
}

describe('ReplayPlayer', () => {
  it('builds URL-encoded share links', () => {
    expect(buildReplayShareUrl('match 99', 'https://pokiwar.gg', '/play')).toBe(
      'https://pokiwar.gg/play?replay=match%2099',
    )
  })

  it('steps through recorded actions and falls back to chooseAi when opponent turn is unrecorded', async () => {
    const applied: Action[] = []
    let turn = 0
    const adapter = {
      setConfig: vi.fn(),
      start: vi.fn(async () => makeResolution('player')),
      apply: vi.fn(async (_state: string, action: Action) => {
        applied.push(action)
        turn += 1
        if (turn === 1) return makeResolution('opponent')
        return makeResolution('player', true)
      }),
      chooseAi: vi.fn(async (): Promise<Action> => ({ type: 'swap', actor: 'opponent', from: 0, to: 1 })),
    }
    const director = { play: vi.fn(async () => {}) }
    const onPresent = vi.fn()
    const onRoundStart = vi.fn(async () => {})

    const player = new ReplayPlayer(adapter, director, {
      timing: () => freshTiming(),
      onRoundStart,
      onPresent,
      onStateChange: () => {},
      onError: (err) => { throw err },
    })

    const replay: ReplayRecord = {
      match_id: 'm1',
      match_kind: 'pve',
      player_a_id: 'p1',
      player_b_id: 'npc1',
      player_a_name: 'Alice',
      player_b_name: 'Boss',
      winner_side: 'player',
      end_reason: 'knockout',
      turns_played: 2,
      final_state_hash: '99',
      created_at: '2026-12-15T12:00:00Z',
      rounds: [
        {
          seed: '42',
          config: { pets: [{ id: 'fire_hac_viem_dao_01' }, { id: 'earth_thach_long_01' }] },
          actions: [{ type: 'swap', actor: 'player', from: 2, to: 3 }],
        },
      ],
    }

    await player.start(replay)
    player.togglePlay() // pause auto loop so we can test manual stepping deterministically
    expect(player.getState().playing).toBe(false)
    expect(player.toggleSpeed()).toBe(2)
    expect(player.toggleSpeed()).toBe(1)

    await player.stepNext()
    expect(applied[0]).toEqual({ type: 'swap', actor: 'player', from: 2, to: 3 })

    await player.stepNext()
    expect(adapter.chooseAi).toHaveBeenCalledTimes(1)
    expect(applied[1]).toEqual({ type: 'swap', actor: 'opponent', from: 0, to: 1 })
    expect(player.getState().finished).toBe(true)
    player.stop()
  })
})
