import { readFileSync } from 'node:fs'
import { initSync, start_match_json, apply_action_json } from '../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar.js'
import { describe, expect, it, vi } from 'vitest'
import { buildCatalogMatchConfig } from './catalog'
import { BattleDirector } from './director'
import { Duel } from './duel'
import { freshTiming, playback } from './timing'
import type { CombatEngineAdapter } from './adapter'
import type { Action, BattleEvent, Envelope, Resolution, ViewState } from './wire'

const timing = () => {
  const settings = freshTiming()
  settings.turn.ai_think_delay_ms = 0
  return playback(settings, 1)
}
const turn = (side: 'player' | 'opponent'): BattleEvent => ({ type: 'turn_started', side, turn_number: 1 })
const lunge: BattleEvent = { type: 'pet_action_started', actor: 'player', target: 'opponent', action_kind: 'sword_strike', element: null, vfx_key: 'slash' }
const impact: BattleEvent = {
  type: 'damage_impact', actor: 'player', target: 'opponent', raw_damage: 100, mitigated_damage: 90, hp_damage: 60,
  shield_absorbed: 30, element_relation: 'neutral', target_hp_after: 940, target_shield_after: 0,
  hit_stop_tier: 'medium', combo_index: 1, vfx_key: 'slash',
}
function signal() {
  let open!: () => void
  const pending = new Promise<void>((resolve) => { open = resolve })
  return { pending, open }
}
function result(side: 'player' | 'opponent', events: Envelope[], cursor: bigint): Resolution {
  const view = { active_side: side, turn_number: 1, phase: { type: 'playing' } } satisfies Partial<ViewState>
  const state = JSON.stringify(view).replace(/}$/, `,"rng_state":${cursor}}`)
  return { state_json: state, state_hash: String(cursor), cards: [], events }
}
const envelope = (seq: number, group: number, blocking: boolean, event: BattleEvent): Envelope => ({ seq, group, blocking, event })

describe('BattleDirector', () => {
  it('counts all cleared waves once before the first strike and never pauses between linked hits', async () => {
    const count = signal(), shown = signal()
    const trace: string[] = []
    const director = new BattleDirector(async e => { trace.push(e.type) }, () => {}, {
      connectAttacks: () => true,
      async settled(waves, attacking, p) {
        trace.push('count')
        expect(waves.map(w => w.wave)).toEqual([1, 2])
        expect(attacking).toBe(true)
        expect(p.settings.cascade.tally_ms).toBeGreaterThan(0)
        shown.open()
        await count.pending
      },
      paid: () => {},
    })
    const events = [1,2].flatMap((wave): BattleEvent[] => [
      { type:'match_cleared', actor:'player', wave, combo_index:wave, clusters:[] },
      lunge, impact, { type:'gems_spawned', wave, spawns:[] },
    ])
    const run = director.play(events.map((e,i) => envelope(i,i+1,true,e)), timing())
    await shown.pending
    expect(trace).toEqual(['match_cleared','gems_spawned','match_cleared','gems_spawned','count'])
    count.open()
    await run
    expect(trace.slice(5)).toEqual(['pet_action_started','damage_impact','pet_action_started','damage_impact'])
  })

  it('pays the final wave before automatic rage and preserves the cast barrier', async () => {
    const trace: string[] = []
    const director = new BattleDirector(async e => { trace.push(e.type) }, () => {}, {
      settled: () => {}, paid: () => trace.push('paid'),
    })
    const events: BattleEvent[] = [
      { type: 'match_cleared', actor: 'player', wave: 1, combo_index: 1, clusters: [] },
      lunge, impact,
      { type: 'gems_spawned', wave: 1, spawns: [] },
      { type: 'rage_skill_triggered', actor: 'player', skill_id: 'r', skill_name: 'r', element: 'wood', rage_spent: 100 },
      { type: 'pet_action_started', actor: 'player', target: 'opponent', action_kind: 'rage_skill', element: 'wood', vfx_key: 'r' },
      impact,
    ]
    await director.play(events.map((e, i) => envelope(i, i + 1, true, e)), timing())
    expect(trace).toEqual([
      'match_cleared', 'gems_spawned', 'pet_action_started', 'damage_impact', 'paid',
      'rage_skill_triggered', 'pet_action_started', 'damage_impact',
    ])
  })

  it('starts peers concurrently, waits for the full group and finishes windup before impact', async () => {
    const trailing = signal(), started = signal(), mid = signal()
    const trace: string[] = []
    const director = new BattleDirector(async (event) => {
      trace.push(event.type)
      if (event.type === 'gems_fell') await trailing.pending
      if (event.type === 'pet_action_started') {
        started.open()
        await mid.pending
      }
    }, (busy) => trace.push(busy ? 'locked' : 'released'))
    const run = director.play([
      envelope(0, 1, false, { type: 'gems_fell', wave: 1, moves: [] }),
      envelope(1, 1, true, { type: 'gems_spawned', wave: 1, spawns: [] }),
      envelope(2, 2, true, lunge),
      envelope(3, 3, true, impact),
    ], timing())
    expect(trace).toEqual(['locked', 'gems_fell', 'gems_spawned'])
    expect(director.running).toBe(true)
    trailing.open()
    await started.pending
    expect(trace.at(-1)).toBe('pet_action_started')
    expect(trace).not.toContain('damage_impact')
    mid.open()
    await run
    expect(trace.slice(-2)).toEqual(['damage_impact', 'released'])
    expect(director.running).toBe(false)
  })

  it('rejects a malformed stream without scheduling animations', async () => {
    const cue = vi.fn(async () => {})
    const director = new BattleDirector(cue, () => {})
    await expect(director.play([envelope(0, 1, false, lunge)], timing())).rejects.toThrow('barrier')
    await expect(director.play([envelope(0, 1, true, lunge), envelope(1, 1, true, impact)], timing())).rejects.toThrow('seq/group')
    expect(cue).not.toHaveBeenCalled()
  })

  it('finishes outstanding group effects before reopening input after an animation error', async () => {
    const slow = signal()
    const director = new BattleDirector(async (event) => {
      if (event.type === 'pet_action_started') throw new Error('failed cue')
      await slow.pending
    }, () => {})
    const pending = director.play([envelope(0, 1, false, lunge), envelope(1, 1, true, impact)], timing())
    expect(director.running).toBe(true)
    slow.open()
    await expect(pending).rejects.toThrow('failed cue')
    expect(director.running).toBe(false)
  })
})

describe('Duel input', () => {
  it('stays locked across playback, AI thinking and AI animation, then reopens only for the player', async () => {
    const enterAi = signal(), ai = signal(), enterFinalCue = signal(), finalCue = signal()
    const state = result('player', [], 18446744073709551615n)
    const awaitingAi = result('opponent', [envelope(0, 1, true, turn('opponent'))], 40n)
    const back = result('player', [envelope(0, 1, true, turn('player'))], 41n)
    const action: Action = { type: 'swap', actor: 'opponent', from: 7, to: 15 }
    const engine: CombatEngineAdapter = {
      start: vi.fn(async () => state),
      apply: vi.fn(async (_state, input) => input.actor === 'player' ? awaitingAi : back),
      chooseAi: vi.fn(async () => { enterAi.open(); await ai.pending; return action }),
    }
    const cue = new BattleDirector(async (event) => {
      if (event.type === 'turn_started' && event.side === 'player') {
        enterFinalCue.open()
        await finalCue.pending
      }
    }, () => {})
    const duel = new Duel(engine, cue, { timing, changed() {}, started() {}, present() {}, error(reason) { throw reason } })
    await duel.start(42n)
    expect(duel.canInput).toBe(true)
    const played = duel.play({ type: 'swap', actor: 'player', from: 0, to: 1 })
    expect(duel.canInput).toBe(false)
    await enterAi.pending
    expect(duel.canInput).toBe(false)
    expect(engine.chooseAi).toHaveBeenCalledWith(awaitingAi.state_json)
    await duel.play({ type: 'use_card', actor: 'player', slot_index: 0 })
    expect(engine.apply).toHaveBeenCalledTimes(1)
    expect(engine.apply).toHaveBeenCalledWith(state.state_json, { type: 'swap', actor: 'player', from: 0, to: 1 })
    ai.open()
    await enterFinalCue.pending
    expect(duel.canInput).toBe(false)
    finalCue.open()
    await played
    expect(engine.apply).toHaveBeenCalledTimes(2)
    expect(duel.canInput).toBe(true)
  })
})

it('receives the actual WASM cut-in tag before windup, impact and Burn', async () => {
  const wasm = new URL('../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar_bg.wasm', import.meta.url)
  initSync({ module: readFileSync(wasm) })
  const initial: Resolution = JSON.parse(start_match_json(10n))
  const setup: Resolution = JSON.parse(apply_action_json(initial.state_json, undefined,
    JSON.stringify({ type: 'swap', actor: 'player', from: 46, to: 47 })))
  expect(setup.cards[0].available).toBe(true)
  const result: Resolution = JSON.parse(apply_action_json(setup.state_json, undefined,
    JSON.stringify({ type: 'use_card', actor: 'player', slot_index: 0 })))
  const order: BattleEvent['type'][] = []
  const director = new BattleDirector(async (event) => { order.push(event.type) }, () => {})
  await director.play(result.events, timing())
  expect(order.slice(0, 5)).toEqual([
    'card_cut_in_triggered', 'resource_updated', 'pet_action_started', 'damage_impact', 'status_applied',
  ] satisfies BattleEvent['type'][])
})

function cascadeFixture(targetHp?: number): Resolution {
  const wasm = new URL('../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar_bg.wasm', import.meta.url)
  initSync({ module: readFileSync(wasm) })
  const initial: Resolution = JSON.parse(start_match_json(4n))
  const state = targetHp === undefined
    ? initial.state_json
    : initial.state_json.replace('"hp":1300', `"hp":${targetHp}`)
  return JSON.parse(apply_action_json(state, undefined,
    JSON.stringify({ type: 'swap', actor: 'player', from: 14, to: 22 })))
}

it('settles all three WASM board waves, freezes once, and then pays their effects in order', async () => {
  const result = cascadeFixture()
  const finalSpawn = signal(), landing = signal()
  const trace: string[] = []
  const settled = vi.fn((waves: readonly Extract<BattleEvent, { type: 'match_cleared' }>[]) => {
    trace.push(`freeze:${waves.map((wave) => wave.wave).join(',')}`)
  })
  const paid = vi.fn((wave: Extract<BattleEvent, { type: 'match_cleared' }>) => {
    trace.push(`paid:${wave.wave}`)
  })
  const director = new BattleDirector(async (event, _, _timing, wave) => {
    trace.push(wave ? `${event.type}:${wave.wave}` : event.type)
    if (event.type === 'gems_spawned' && event.wave === 3) {
      finalSpawn.open()
      await landing.pending
    }
  }, (running) => trace.push(running ? 'locked' : 'released'), { settled, paid })

  const run = director.play(result.events, timing())
  await finalSpawn.pending
  expect(trace).toEqual(['locked', 'gems_swapped',
    'match_cleared', 'gems_fell', 'gems_spawned',
    'match_cleared', 'gems_fell', 'gems_spawned',
    'match_cleared', 'gems_fell', 'gems_spawned'])
  expect(director.running).toBe(true)
  expect(settled).not.toHaveBeenCalled()
  landing.open()
  await run
  expect(trace.slice(11)).toEqual([
    'freeze:1,2,3',
    'energy_orbs_launched:1', 'resource_updated:1', 'pet_action_started:1', 'damage_impact:1', 'paid:1',
    'pet_action_started:2', 'damage_impact:2', 'paid:2',
    'energy_orbs_launched:3', 'resource_updated:3', 'paid:3',
    'turn_ended', 'turn_started', 'released',
  ])
  expect(settled).toHaveBeenCalledTimes(1)
  expect(director.played).toHaveLength(result.events.length)
  expect(director.played.map((entry) => entry.seq).sort((a, b) => a - b))
    .toEqual(result.events.map((entry) => entry.seq))
})

it('plays the committed knockout without inventing a refill or a subsequent payout', async () => {
  const result = cascadeFixture(1)
  const trace: string[] = []
  const director = new BattleDirector(async (event) => { trace.push(event.type) }, () => {}, {
    settled: () => { trace.push('freeze') }, paid: () => { trace.push('paid') },
  })
  await director.play(result.events, timing())
  expect(trace).toEqual([
    'gems_swapped', 'match_cleared', 'freeze', 'energy_orbs_launched', 'resource_updated',
    'pet_action_started', 'damage_impact', 'paid', 'pet_fainted', 'match_ended',
  ])
})

it('exposes 0 cards for Sub-S pet, 1 Ultimate card for S+ pet, plus Rage Skill and Passives via WASM', () => {
  const wasm = new URL('../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar_bg.wasm', import.meta.url)
  initSync({ module: readFileSync(wasm) })

  const basicConfig = buildCatalogMatchConfig('fire_hac_viem_dao_01', 'earth_thach_long_01')
  const basicOpened: Resolution = JSON.parse(start_match_json(42n, basicConfig))
  expect(basicOpened.cards).toHaveLength(0)
  expect(basicOpened.rage_skill?.id).toBe('hac_viem_rage_01')
  expect(basicOpened.passives?.[0]?.id).toBe('hac_viem_passive_01')
  expect(basicOpened.passives?.[1]?.id).toBe('thach_long_passive_01')

  const subSForm2Config = buildCatalogMatchConfig('fire_hac_viem_dao_02', 'earth_thach_long_02')
  const subSForm2Opened: Resolution = JSON.parse(start_match_json(42n, subSForm2Config))
  expect(subSForm2Opened.cards).toHaveLength(0)
  expect(subSForm2Opened.rage_skill?.id).toBe('hac_viem_rage_02')

  const sConfig = buildCatalogMatchConfig('water_tidecrest_02', 'earth_thach_long_02')
  const sOpened: Resolution = JSON.parse(start_match_json(42n, sConfig))
  expect(sOpened.cards).toHaveLength(1)
  expect(sOpened.cards[0].id).toBe('tide_prism_bastion')
  expect(sOpened.rage_skill?.id).toBe('tidecrest_rage_02')
})
