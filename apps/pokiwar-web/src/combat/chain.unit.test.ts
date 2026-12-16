import { describe, expect, it } from 'vitest'
import { BattleDirector } from './director'
import { freshTiming, playback } from './timing'
import type { BattleEvent, EventOf } from './wire'

const clear = (wave: number): EventOf<'match_cleared'> => ({
  type: 'match_cleared', actor: 'player', wave, combo_index: wave, clusters: [],
})
const action = (action_kind: EventOf<'pet_action_started'>['action_kind']): EventOf<'pet_action_started'> => ({
  type: 'pet_action_started', actor: 'player', target: 'opponent', action_kind, element: 'water', vfx_key: 'ice',
})
const hit: EventOf<'damage_impact'> = {
  type: 'damage_impact', actor: 'player', target: 'opponent', target_hp_after: 12,
  target_shield_after: 0, combo_index: 1, vfx_key: 'ice', hp_damage: 2, raw_damage: 2,
  shield_absorbed: 0, mitigated_damage: 2, hit_stop_tier: 'light', element_relation: 'neutral',
}
const credit: EventOf<'energy_orbs_launched'> = {
  type: 'energy_orbs_launched', actor: 'player', target_resource: 'rage', amount: 10, orb_count: 1, source_cells: [3],
}
const rage: EventOf<'rage_skill_triggered'> = {
  type:'rage_skill_triggered', actor:'player', skill_id:'ice', skill_name:'ice', element:'water', rage_spent:100,
}
const strike = action('sword_strike'), breath = action('elemental_cast')

async function trace(events: BattleEvent[]) {
  const order: string[] = [], paid: number[] = []
  const director = new BattleDirector(async (event, _, p, wave) => {
    const name = event.type === 'pet_action_started' ? event.action_kind : event.type
    order.push([name, wave?.wave, p.chain?.previous, p.chain?.next].join('/'))
  }, () => {}, { connectAttacks: () => true, settled: () => {}, paid: w => paid.push(w.wave) })
  await director.play(events.map((event, seq) => ({ seq, group: seq+1, event, blocking: true })), playback(freshTiming(), 1))
  expect(director.played.map(e => e.seq).sort((a,b) => a-b)).toEqual(events.map((_,i) => i))
  return { order, paid }
}

describe('articulated combo playback', () => {
  it('collects the settled waves in order before connecting a dive, breath and automatic rage', async () => {
    const {order, paid} = await trace([clear(1),credit,strike,hit,clear(2),credit,clear(3),credit,breath,hit,
      rage,action('rage_skill'),hit])
    expect(paid).toEqual([1,2,3])
    expect(order.slice(3)).toEqual([
      'energy_orbs_launched/1//', 'energy_orbs_launched/2//', 'energy_orbs_launched/3//',
      'sword_strike/1//elemental_cast', 'damage_impact/1//elemental_cast',
      'elemental_cast/3/sword_strike/rage_skill', 'damage_impact/3/sword_strike/rage_skill',
      'rage_skill_triggered//elemental_cast/', 'rage_skill//elemental_cast/', 'damage_impact//elemental_cast/',
    ])
  })

  it('does not bridge a change of actor, a KO or a turn boundary', async () => {
    for (const events of [
      [clear(1),strike,hit,clear(2),{...breath,actor:'opponent' as const},hit],
      [clear(1),strike,{...hit,target_hp_after:0},rage,action('rage_skill'),hit],
      [clear(1),strike,hit,{type:'turn_started' as const,side:'player' as const,turn_number:2},rage,action('rage_skill'),hit],
    ]) expect((await trace(events)).order.every(s=>s.endsWith('//'))).toBe(true)
  })

  it('accepts the final knockout without scheduling an extra return between contacts', async () => {
    const {order} = await trace([clear(1),strike,hit,clear(2),strike,{...hit,target_hp_after:0}])
    expect(order.slice(-3)).toEqual(['damage_impact/1//sword_strike','sword_strike/2/sword_strike/','damage_impact/2/sword_strike/'])
  })
})
