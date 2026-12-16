import { describe, expect, it } from 'vitest'
import { Duel } from '../combat/duel'
import type { CombatEngineAdapter } from '../combat/adapter'
import type { BattleDirector } from '../combat/director'
import { freshTiming, playback } from '../combat/timing'
import type { Action, Resolution, ViewState } from '../combat/wire'
import type { PlayerProfile, StorageLike } from './adapter'
import {
  SERVER_PROFILE_ID_KEY,
  ServerClientError,
  ServerProgressionClient,
  generatePlayerId,
} from './server-client'

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

function makeProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    beri: 120,
    spirit_essence: 1,
    guardian_soul: 0,
    element_stones: { metal: 0, wood: 2, water: 0, fire: 1, earth: 0 },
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
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('ServerProgressionClient', () => {
  it('generates valid ASCII player_id values', () => {
    const id = generatePlayerId()
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
  })

  it('persists player_id and restores full profile state after reload', async () => {
    const storage = makeMemoryStorage()
    const createdProfile = makeProfile({ beri: 0, stage_progress: {} })
    const progressedProfile = makeProfile({
      beri: 320,
      owned_pets: {
        fire_hac_viem_dao_01: { pet_id: 'fire_hac_viem_dao_01', level: 2, exp: 10 },
        earth_thach_long_01: { pet_id: 'earth_thach_long_01', level: 1, exp: 0 },
      },
      stage_progress: {
        r1_s1: { wins: 3, milestone_claimed: true },
      },
    })

    const calls: string[] = []
    const fetchMock: typeof fetch = async (input, init) => {
      const url = String(input)
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.endsWith('/api/pokiwar/v1/profiles') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { player_id: string }
        return jsonResponse({ player_id: body.player_id, profile: createdProfile }, 201)
      }
      if (url.includes('/api/pokiwar/v1/profiles/') && (!init?.method || init.method === 'GET')) {
        const playerId = decodeURIComponent(url.split('/').pop() ?? '')
        return jsonResponse({ player_id: playerId, profile: progressedProfile }, 200)
      }
      throw new Error(`Unexpected fetch: ${url}`)
    }

    const firstSession = new ServerProgressionClient({
      baseUrl: '/api/pokiwar',
      storage,
      fetchImpl: fetchMock,
    })
    const created = await firstSession.ensureProfile('fire_hac_viem_dao_01')
    expect(created.profile).toEqual(createdProfile)
    expect(storage.getItem(SERVER_PROFILE_ID_KEY)).toBe(created.player_id)

    // Simulate browser F5 reload with new client instance backed by the same storage.
    const reloadedSession = new ServerProgressionClient({
      baseUrl: '/api/pokiwar',
      storage,
      fetchImpl: fetchMock,
    })
    const restored = await reloadedSession.ensureProfile('fire_hac_viem_dao_01')
    expect(restored.player_id).toBe(created.player_id)
    expect(restored.profile.beri).toBe(320)
    expect(restored.profile.stage_progress.r1_s1).toEqual({ wins: 3, milestone_claimed: true })
    expect(Object.keys(restored.profile.owned_pets)).toEqual([
      'fire_hac_viem_dao_01',
      'earth_thach_long_01',
    ])
    expect(calls[1]).toBe(`GET /api/pokiwar/v1/profiles/${created.player_id}`)
  })

  it('creates a new profile automatically when stored player_id returns 404 on server', async () => {
    const storage = makeMemoryStorage()
    storage.setItem(SERVER_PROFILE_ID_KEY, 'pkw_stale_id')
    const freshProfile = makeProfile({ beri: 0, stage_progress: {} })

    const client = new ServerProgressionClient({
      baseUrl: 'http://127.0.0.1:4410',
      storage,
      fetchImpl: async (input, init) => {
        const url = String(input)
        if (init?.method === 'GET' && url.endsWith('/pkw_stale_id')) {
          return jsonResponse({ error: 'profile not found' }, 404)
        }
        if (init?.method === 'POST' && url.endsWith('/api/pokiwar/v1/profiles')) {
          const parsed = JSON.parse(String(init.body)) as { player_id: string }
          return jsonResponse({ player_id: parsed.player_id, profile: freshProfile }, 201)
        }
        throw new Error(`Unexpected URL ${url}`)
      },
    })

    const ensured = await client.ensureProfile('fire_hac_viem_dao_01')
    expect(ensured.player_id).not.toBe('pkw_stale_id')
    expect(storage.getItem(SERVER_PROFILE_ID_KEY)).toBe(ensured.player_id)
  })

  it('executes full PvE replay lifecycle (pve/start -> pve/complete) and progression mutations', async () => {
    const storage = makeMemoryStorage()
    const updatedProfile = makeProfile({ beri: 250 })
    const sentPayloads: Record<string, unknown> = {}

    const client = new ServerProgressionClient({
      baseUrl: '/api/pokiwar',
      storage,
      fetchImpl: async (input, init) => {
        const url = String(input)
        const body = init?.body ? JSON.parse(String(init.body)) : null
        if (url.endsWith('/health')) {
          return jsonResponse({ status: 'ok', service: 'aetheria-game-runtime', pets: 6, stages: 18 })
        }
        if (url.endsWith('/pve/start')) {
          sentPayloads.start = body
          return jsonResponse({
            match_id: '11111111-1111-4111-8111-111111111111',
            stage_id: 'r1_s1',
            player_pet_id: 'fire_hac_viem_dao_01',
            seed: '9007199254740993123',
            config: { player: { id: 'fire_hac_viem_dao_01' } },
          })
        }
        if (url.endsWith('/pve/complete')) {
          sentPayloads.complete = body
          return jsonResponse({
            match_id: '11111111-1111-4111-8111-111111111111',
            verified: true,
            won: true,
            reason: 'knockout',
            final_state_hash: '9999999',
            profile: updatedProfile,
            outcome: {
              stage_id: 'r1_s1',
              total_wins: 1,
              beri_gained: 120,
              exp_gained: 45,
              element_stone_element: 'wood',
              element_stones_gained: 2,
              spirit_essence_gained: 1,
              guardian_soul_gained: 0,
              capture_orbs_gained: { tier1: 1, tier2: 0, tier3: 0 },
              milestone_pet: null,
              unlocked_stage_ids: ['r1_s2'],
            },
          })
        }
        if (url.endsWith('/active-pet')) {
          return jsonResponse({ player_id: 'p1', profile: updatedProfile })
        }
        if (url.endsWith('/level-up')) {
          return jsonResponse({
            player_id: 'p1',
            profile: updatedProfile,
            outcome: { pet_id: 'fire_hac_viem_dao_01', previous_level: 1, new_level: 2, exp_spent: 40, beri_spent: 50, remaining_exp: 5 },
          })
        }
        if (url.endsWith('/open-orb')) {
          return jsonResponse({
            player_id: 'p1',
            profile: updatedProfile,
            outcome: { orb_tier: 1, roll_index: 1, roll_pm: 500, beri_spent: 50, reward: { kind: 'beri', amount: 150 } },
          })
        }
        return jsonResponse({ error: 'nope' }, 400)
      },
    })

    const health = await client.checkHealth()
    expect(health?.service).toBe('aetheria-game-runtime')

    const started = await client.startPveSession('p1', 'r1_s1', 'fire_hac_viem_dao_01')
    expect(started.seed).toBe('9007199254740993123')
    expect(BigInt(started.seed)).toBe(9007199254740993123n)
    expect(sentPayloads.start).toEqual({
      player_id: 'p1',
      stage_id: 'r1_s1',
      pet_id: 'fire_hac_viem_dao_01',
    })

    const actions: Action[] = [
      { type: 'swap', actor: 'player', from: 0, to: 1 },
      { type: 'use_card', actor: 'player', slot_index: 0 },
    ]
    const completed = await client.completePveSession(started.match_id, actions)
    expect(completed.verified).toBe(true)
    expect(completed.won).toBe(true)
    expect(completed.profile).toEqual(updatedProfile)
    expect(sentPayloads.complete).toEqual({
      match_id: '11111111-1111-4111-8111-111111111111',
      actions,
    })

    const active = await client.setActivePet('p1', 'fire_hac_viem_dao_01')
    expect(active.profile).toEqual(updatedProfile)
    const lv = await client.levelUpPet('p1', 'fire_hac_viem_dao_01')
    expect(lv.outcome.new_level).toBe(2)
    const orb = await client.openOrb('p1', 1)
    expect(orb.outcome.orb_tier).toBe(1)
  })

  it('throws ServerClientError on error HTTP responses and returns null on offline health check', async () => {
    const client = new ServerProgressionClient({
      baseUrl: '/api/pokiwar',
      storage: makeMemoryStorage(),
      fetchImpl: async () => jsonResponse({ error: 'replay rejected' }, 422),
    })

    await expect(client.completePveSession('bad', [])).rejects.toMatchObject({
      name: 'ServerClientError',
      status: 422,
      message: 'replay rejected',
    } satisfies Partial<ServerClientError>)

    const offlineClient = new ServerProgressionClient({
      baseUrl: '/api/pokiwar',
      storage: makeMemoryStorage(),
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED')
      },
    })
    expect(await offlineClient.checkHealth()).toBeNull()
  })
})

describe('Duel action recording for replay verification', () => {
  it('records only accepted player actions and skips swap_rejected events', async () => {
    const playingState: ViewState = {
      board: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 'sword')),
      pets: [
        {
          hp: 100,
          mana: 10,
          rage: 10,
          elemental_charge: 10,
          shield: 0,
          stats: {
            id: 'fire_hac_viem_dao_01',
            name: 'Kuroba',
            element: 'fire',
            max_hp: 100,
            max_shield: 50,
            max_mana: 30,
            max_rage: 30,
            max_elemental_charge: 30,
          },
          statuses: [],
        },
        {
          hp: 100,
          mana: 10,
          rage: 10,
          elemental_charge: 10,
          shield: 0,
          stats: {
            id: 'earth_thach_long_01',
            name: 'Ameton',
            element: 'earth',
            max_hp: 100,
            max_shield: 50,
            max_mana: 30,
            max_rage: 30,
            max_elemental_charge: 30,
          },
          statuses: [],
        },
      ],
      active_side: 'player',
      turn_number: 1,
      phase: { type: 'playing' },
    }

    const res: (rejected: boolean) => Resolution = (rejected) => ({
      state_json: JSON.stringify(playingState),
      state_hash: '1',
      events: rejected
        ? [
            {
              seq: 0,
              group: 1,
              blocking: true,
              event: { type: 'swap_rejected', actor: 'player', from: 0, to: 1, reason: 'no_match' },
            },
          ]
        : [{ seq: 0, group: 1, blocking: true, event: { type: 'gems_swapped', actor: 'player', from: 1, to: 2 } }],
      cards: [],
    })

    let callIndex = 0
    const engine: CombatEngineAdapter = {
      start: async () => res(false),
      apply: async () => res(callIndex++ === 0),
      chooseAi: async () => ({ type: 'swap', actor: 'opponent', from: 0, to: 1 }),
    }
    const director = {
      running: false,
      played: [],
      play: async () => undefined,
    } as unknown as BattleDirector

    const duel = new Duel(engine, director, {
      timing: () => playback(freshTiming(), 1),
      changed: () => undefined,
      present: () => undefined,
      started: () => undefined,
      error: () => undefined,
    })

    await duel.start(42n)
    await duel.play({ type: 'swap', actor: 'player', from: 0, to: 1 }) // rejected
    await duel.play({ type: 'swap', actor: 'player', from: 1, to: 2 }) // accepted
    await duel.play({ type: 'use_rage_skill', actor: 'player' }) // accepted
    await duel.play({ type: 'use_card', actor: 'player', slot_index: 0 }) // accepted

    expect(duel.playerActions).toEqual([
      { type: 'swap', actor: 'player', from: 1, to: 2 },
      { type: 'use_rage_skill', actor: 'player' },
      { type: 'use_card', actor: 'player', slot_index: 0 },
    ])
  })

  it('persists JWT token, attaches Bearer header, and supports auth, cards, squads, and PvP queries', async () => {
    const storage = makeMemoryStorage()
    const seenHeaders: Record<string, string>[] = []
    const fetchMock: typeof fetch = async (input, init) => {
      const url = String(input)
      seenHeaders.push((init?.headers ?? {}) as Record<string, string>)
      if (url.endsWith('/auth/register')) {
        return jsonResponse(
          {
            token: 'jwt_tok_123',
            account: { player_id: 'pkw_1', username: 'alice', display_name: 'Alice', is_guest: false },
            profile: makeProfile({ beri: 500 }),
            rating: {
              player_id: 'pkw_1',
              display_name: 'Alice',
              rating_1v1: 1000,
              wins_1v1: 0,
              losses_1v1: 0,
              rating_3v3: 1000,
              wins_3v3: 0,
              losses_3v3: 0,
              rating_5v5: 1000,
              wins_5v5: 0,
              losses_5v5: 0,
            },
          },
          201,
        )
      }
      if (url.endsWith('/cards/upgrade')) {
        return jsonResponse({
          player_id: 'pkw_1',
          profile: makeProfile({ beri: 300 }),
          outcome: { card_id: 'obsidian_crescent_rend', new_level: 2 },
        })
      }
      if (url.includes('/pvp/leaderboard')) {
        return jsonResponse({ mode: '1v1', entries: [] })
      }
      if (url.endsWith('/pvp/5v5/targets')) {
        return jsonResponse({ targets: [] })
      }
      if (url.endsWith('/replays/match_99')) {
        return jsonResponse({
          match_id: 'match_99',
          match_kind: 'pve',
          player_a_id: 'pkw_1',
          player_b_id: 'npc_stage_1',
          player_a_name: 'Alice',
          player_b_name: 'Thạch Long',
          winner_side: 'player',
          end_reason: 'knockout',
          turns_played: 4,
          final_state_hash: '12345',
          created_at: '2026-12-15T12:00:00Z',
          rounds: [{ seed: '42', config: {}, actions: [] }],
        })
      }
      if (url.endsWith('/replays/player/pkw_1')) {
        return jsonResponse({ player_id: 'pkw_1', replays: [] })
      }
      if (url.endsWith('/profiles/pkw_1/quests')) {
        return jsonResponse({
          player_id: 'pkw_1',
          quests: [{
            id: 'daily_win_1',
            scope: 'daily',
            title: 'Chiến thắng đầu ngày',
            description: 'Thắng 1 trận PvE hoặc PvP',
            progress: 1,
            target: 1,
            completed: true,
            claimed: false,
            reward_beri: 120,
            reward_spirit_essence: 5,
            reward_guardian_soul: 0,
            reward_tier1_orbs: 1,
            reward_tier2_orbs: 0,
          }],
        })
      }
      if (url.endsWith('/profiles/pkw_1/quests/claim')) {
        return jsonResponse({
          player_id: 'pkw_1',
          profile: makeProfile({ beri: 420 }),
          outcome: {
            quest_id: 'daily_win_1',
            reward_beri: 120,
            reward_spirit_essence: 5,
            reward_guardian_soul: 0,
            reward_tier1_orbs: 1,
            reward_tier2_orbs: 0,
          },
        })
      }
      if (url.endsWith('/auth/ws-ticket') && init?.method === 'POST') {
        return jsonResponse({ ticket: 'wst_single_use_123', expires_in_secs: 60 }, 200)
      }
      if (url.endsWith('/pvp/season')) {
        return jsonResponse({
          season_id: 's1',
          name: 'Mùa 1: Khởi Nguyên',
          ends_at_iso: '2027-01-31T00:00:00Z',
          tiers: [
            { id: 'bronze', name: 'Đồng', min_rating: 0, reward_beri: 100, reward_tier2_orbs: 0, reward_tier3_orbs: 0 },
            { id: 'gold', name: 'Vàng', min_rating: 1200, reward_beri: 500, reward_tier2_orbs: 2, reward_tier3_orbs: 1 },
          ],
        })
      }
      return jsonResponse({ error: 'not_found', message: 'missing' }, 404)
    }

    const client = new ServerProgressionClient({
      baseUrl: 'http://127.0.0.1:4400',
      storage,
      fetchImpl: fetchMock,
    })
    const reg = await client.register('alice', 'secret123', 'fire_hac_viem_dao_01', 'Alice')
    expect(reg.token).toBe('jwt_tok_123')
    expect(client.getWebSocketUrl()).toBe('ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?token=jwt_tok_123')
    expect(await client.resolveWebSocketUrl()).toBe(
      'ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?ticket=wst_single_use_123',
    )

    await client.upgradeCard('pkw_1', 'obsidian_crescent_rend')
    expect(seenHeaders[1].authorization).toBe('Bearer jwt_tok_123')

    const lb = await client.getLeaderboard('1v1')
    expect(lb.mode).toBe('1v1')
    const targets = await client.get5v5Targets()
    expect(targets.targets).toEqual([])

    const replay = await client.getReplay('match_99')
    expect(replay.match_id).toBe('match_99')
    expect(replay.rounds).toHaveLength(1)
    const playerReplays = await client.getPlayerReplays('pkw_1')
    expect(playerReplays.replays).toEqual([])

    const quests = await client.getQuests('pkw_1')
    expect(quests.quests[0].id).toBe('daily_win_1')
    const claimed = await client.claimQuest('pkw_1', 'daily_win_1')
    expect(claimed.outcome.reward_beri).toBe(120)
    const season = await client.getPvpSeason()
    expect(season.season_id).toBe('s1')

    client.logout()
    expect(client.getAuthToken()).toBeNull()
    expect(client.getWebSocketUrl()).toBeNull()
  })

  it('fetches World Boss status, starts/completes raid sessions, and claims milestones', async () => {
    const storage = makeMemoryStorage()
    const updatedProfile = makeProfile({ beri: 1100 })
    const requests: string[] = []

    const mockStatus = {
      day_bucket: 20400,
      boss_pet_id: 'boss_r5_void_titan',
      boss_name: 'Chronos',
      boss_element: 'earth',
      boss_max_hp: 12000,
      max_turns: 20,
      max_daily_attempts: 3,
      golden_hour_active: true,
      server_time_epoch: 1765000000,
      next_reset_epoch_secs: 1765065600,
      milestones: [
        {
          threshold: 2500,
          reward_beri: 600,
          reward_spirit_essence: 4,
          reward_guardian_soul: 0,
          reward_tier2_orbs: 1,
          reward_tier3_orbs: 0,
          claimed: false,
          claimable: true,
        },
      ],
      player_cycle: {
        day_bucket: 20400,
        player_id: 'pkw_1',
        attempts_used: 1,
        best_single_damage: 3200,
        total_damage: 3200,
        claimed_milestones: [],
      },
      leaderboard: [],
    }

    const client = new ServerProgressionClient({
      baseUrl: 'http://127.0.0.1:4400',
      storage,
      fetchImpl: async (input, init) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        requests.push(`${method} ${url}`)
        if (url.includes('/world-boss/start')) {
          return jsonResponse({
            match_id: 'wb_match_1',
            day_bucket: 20400,
            boss_pet_id: 'boss_r5_void_titan',
            player_pet_id: 'fire_hac_viem_dao_01',
            seed: '777',
            config: { pets: [] },
          })
        }
        if (url.includes('/world-boss/complete')) {
          return jsonResponse({
            match_id: 'wb_match_1',
            verified: true,
            damage_dealt: 3200,
            boss_remaining_hp: 8800,
            defeated_boss: false,
            turns_played: 2,
            final_state_hash: '999',
            rewards: {
              damage_dealt: 3200,
              defeated_boss: false,
              golden_hour: true,
              beri_gained: 417,
              spirit_essence_gained: 4,
              guardian_soul_gained: 0,
            },
            cycle: mockStatus.player_cycle,
            profile: updatedProfile,
            status: mockStatus,
          })
        }
        if (url.includes('/world-boss/claim-milestone')) {
          return jsonResponse({
            player_id: 'pkw_1',
            outcome: {
              threshold: 2500,
              beri_gained: 600,
              spirit_essence_gained: 4,
              guardian_soul_gained: 0,
              tier2_orbs_gained: 1,
              tier3_orbs_gained: 0,
            },
            cycle: { ...mockStatus.player_cycle, claimed_milestones: [2500] },
            profile: updatedProfile,
            status: mockStatus,
          })
        }
        return jsonResponse(mockStatus)
      },
    })

    const st = await client.getWorldBossStatus('pkw_1')
    expect(st.boss_max_hp).toBe(12000)
    const started = await client.startWorldBossSession('pkw_1', 'fire_hac_viem_dao_01')
    expect(started.match_id).toBe('wb_match_1')
    const completed = await client.completeWorldBossSession('wb_match_1', [
      { type: 'swap', actor: 'player', from: 0, to: 1 },
    ])
    expect(completed.damage_dealt).toBe(3200)
    const claimed = await client.claimWorldBossMilestone('pkw_1', 2500)
    expect(claimed.outcome.beri_gained).toBe(600)
    expect(requests.map((r) => r.replace('http://127.0.0.1:4400', ''))).toEqual([
      'GET /api/pokiwar/v1/world-boss?player_id=pkw_1',
      'POST /api/pokiwar/v1/world-boss/start',
      'POST /api/pokiwar/v1/world-boss/complete',
      'POST /api/pokiwar/v1/world-boss/claim-milestone',
    ])
  })
})
