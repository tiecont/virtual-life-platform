import { describe, expect, it, vi } from 'vitest'
import { Texture } from 'pixi.js'
import { LayeredPetArt } from './layered-pet-art'
import { CUES, createPetLayerRig, type Performance } from '@aetheria/pet-layer-rig'
import { BattleDirector } from '../combat/director'
import { freshTiming, playback, type ChainBeat } from '../combat/timing'
import type { BattleEvent, EventOf } from '../combat/wire'
import { BlenderRig } from './blender-rig'
import { Arena } from './arena'
import { Cues } from './cues'

function performanceRig() {
  const mesh = { vertices: [0,0,4,0,4,4], uv: [0,0,4,0,4,4], triangles: [0,1,2] }
  const clips = Object.fromEntries(CUES.map(cue => [cue, {
    title: cue, kind: 'body', wind: 2, release: 3, contact: 4, gap: 100,
    frames: [0, 4, 8, 6, 0].map(x => [0, 1,0,0,1,x,0, 1,0,0,1,0,x]),
  }])) as Performance['clips']
  return new BlenderRig({
    schema: 'pokiwar-performance/v1', fps: 30, hashes: {}, clips,
    pieces: [{...mesh, name: 'coat', role: 'body'}, {...mesh, name: 'head', role: 'head'}],
  }, new Map([['body', Texture.WHITE], ['head', Texture.WHITE]]))
}

describe('stance continuity', () => {
  it('paints just the aura outside an articulated rig and keeps the animated face', () => {
    const rig = { ...createPetLayerRig('walker'), performance: performanceRig().data }
    const art = new LayeredPetArt(rig, new Map(rig.layers.map(layer => [layer.role, Texture.WHITE])))
    expect(art.root.children).toHaveLength(2)
    expect(art.root.getChildByLabel('head')).toBeNull()
    const head = art.performance!.root.getChildByLabel('head')!
    art.update(0)
    art.update(1000 / 30)
    expect(head.y).toBeCloseTo(4)
    art.effects = false
    art.update(100)
    expect(art.root.getChildByLabel('back_aura')!.visible).toBe(false)
  })

  it('projects the flight shadow under the animated body and fades it with altitude', () => {
    const pet = new Arena().rigs.opponent
    const flight = performanceRig()
    flight.data.wingL = { index: 0, grip: [0, 0], tip: [4, 4] }
    vi.spyOn(pet, 'performance', 'get').mockReturnValue(flight)
    const joint = vi.spyOn(flight, 'joint')
    joint.mockReturnValue({x: -20, y: -20} as ReturnType<BlenderRig['joint']>)
    pet.trackFlightShadow()
    const low = pet.shadow.alpha
    joint.mockReturnValue({x: -110, y: -130} as ReturnType<BlenderRig['joint']>)
    pet.trackFlightShadow()
    expect(pet.shadow.x).toBe(-110)
    expect(pet.shadow.alpha).toBeLessThan(low)
    expect(pet.shadow.y).toBe(36)
  })

  it('preserves idle phase across UI resets and blends into the first anticipation pose', () => {
    const rig = performanceRig()
    const head = rig.root.getChildByLabel('head')!
    rig.tick(1 / 30)
    expect(head.y).toBe(4)
    rig.setPose('idle', 0)
    rig.setPose('idle', 0)
    expect(head.y).toBe(4)
    rig.tick(1 / 30)
    rig.select('card_cast')
    rig.setPose('attack', 0)
    expect(head.y).toBe(8)
    rig.setPose('attack', .25)
    expect(head.y).toBe(6)
    rig.setPose('attack', .5)
    expect(head.y).toBe(8)
    rig.setPose('attack', 1)
    expect(head.y).toBe(0)
  })

  it('breathes through preparation and starts from the exact visible pose', () => {
    const rig = performanceRig()
    const head = rig.root.getChildByLabel('head')!
    // An admitted attack has a recovery after its contact marker.
    const strike = rig.data.clips.sword_strike
    strike.frames.push(...strike.frames.slice(1))
    rig.prepare('sword_strike', .7)
    rig.tick(1/30)
    const first = head.y
    rig.tick(1/30)
    const ready = head.y
    expect(ready).toBeGreaterThan(first)
    expect(ready).toBeLessThan(8)
    rig.select('sword_strike')
    rig.setPose('attack', 0)
    expect(head.y).toBeCloseTo(ready)
    rig.setPose('attack', 1)
    rig.returnToStance(1)
    const end = head.y
    expect(end).toBeCloseTo(8)
    rig.setPose('idle', 0)
    expect(head.y).toBeCloseTo(end)
  })

  it('continues the visible windup without replaying its first frames on a repeated strike', () => {
    const rig = performanceRig()
    const head = rig.root.getChildByLabel('head')!
    const strike = rig.data.clips.sword_strike
    strike.frames.push(...strike.frames.slice(1))
    rig.select('sword_strike')
    rig.setPose('attack', 1)
    rig.returnToStance(rig.linkRecovery)
    const contact = head.y
    rig.connect('sword_strike', 0)
    expect(head.y).toBeCloseTo(contact)
    rig.connect('sword_strike', 1)
    const ready = head.y
    rig.select('sword_strike', true)
    rig.setPose('attack', 0)
    expect(head.y).toBeCloseTo(ready)
    let y = ready
    for (let i = 1; i <= 12; i++) {
      rig.setPose('attack', i / 24)
      expect(head.y).toBeGreaterThan(y)
      y = head.y
    }
    expect(y).toBeCloseTo(8)
    rig.setPose('attack', 1)
    expect(head.y).toBeCloseTo(0)
  })

  it('keeps the hit reaction independent of the idle loop', () => {
    const rig = performanceRig()
    const head = rig.root.getChildByLabel('head')!
    rig.tick(1 / 30)
    rig.setPose('hit', 0)
    expect(head.y).toBe(4)
    rig.setPose('hit', .5)
    rig.tick(1)
    expect(head.y).toBe(8)
    // At frame 31 the live breathing cycle is at y=6. Finish the hit
    // already at this pose and carry the velocity through the loop seam.
    rig.setPose('hit', 1)
    expect(head.y).toBe(6)
    rig.setPose('idle', 0)
    expect(head.y).toBe(6)
    rig.tick(1 / 30)
    expect(head.y).toBe(0)
    rig.tick(1 / 30)
    expect(head.y).toBeCloseTo(4)
    rig.tick(8 / 30)
    expect(head.y).toBeCloseTo(4)
  })
})

const strike: EventOf<'pet_action_started'> = {
  type:'pet_action_started', actor:'player', target:'opponent', action_kind:'sword_strike', element:null, vfx_key:'slash',
}
const hit: EventOf<'damage_impact'> = {
  type:'damage_impact', actor:'player', target:'opponent', raw_damage:12, mitigated_damage:12,
  shield_absorbed:0, hp_damage:12, target_hp_after:10, target_shield_after:0, element_relation:'neutral',
  vfx_key:'slash', hit_stop_tier:'light', combo_index:1,
}
it.each(['sword_strike','elemental_cast','rage_skill'] as const)(
  'keeps the full %s windup and release, returning home only on the final contact',
  async action_kind => {
    vi.useFakeTimers({ toFake: ['setTimeout','performance'] })
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16))
    try {
      const measure = async (chain?: ChainBeat) => {
        const arena = new Arena()
        const rig = performanceRig()
        const clip = rig.data.clips[action_kind]
        clip.frames.push(...clip.frames.slice(1))
        if (action_kind === 'sword_strike') clip.kind = 'dash'
        vi.spyOn(arena.rigs.player, 'performance', 'get').mockReturnValue(rig)
        const cues = new Cues(
          arena,
          { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() },
          { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
          {} as ConstructorParameters<typeof Cues>[3],
        )
        cues.shaders.setEnabled(false)
        const timing = { ...playback(freshTiming(), 1), chain }
        const start = performance.now()
        let contact = 0, end = 0
        const play = async () => {
          await cues.play({...strike, action_kind}, [], timing)
          contact = performance.now()
          await cues.play(hit, [], timing)
          end = performance.now()
        }
        const complete = play()
        await vi.runAllTimersAsync()
        await complete
        if (chain?.next) expect(arena.pets.player.x).toBeGreaterThan(157)
        else expect(arena.pets.player.x).toBeCloseTo(157)
        expect(contact).toBeGreaterThan(start)
        expect(end).toBeGreaterThan(contact)
        return [contact-start,end-contact]
      }
      const normal = await measure()
      const opening = await measure({ index:0, next:'sword_strike' })
      const middle = await measure({ index:1, previous:'sword_strike', next:'elemental_cast' })
      for (const linked of [opening, middle]) {
        expect(linked[0]).toBe(normal[0])
        expect(linked[1]).toBeLessThan(normal[1])
      }
      expect(await measure({ index:2, previous:'elemental_cast' })).toEqual(normal)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  },
)

function clear(wave: number): EventOf<'match_cleared'> {
  return {type:'match_cleared', actor:'player', wave, combo_index:wave, clusters:[]}
}

async function links(events: BattleEvent[]) {
  const trace: boolean[] = []
  const director = new BattleDirector(async (e, _group, _timing, _wave, link) => {
    if (e.type === 'damage_impact') trace.push(!!link)
  }, () => {})
  await director.play(events.map((event, seq) => ({seq, group:seq + 1, blocking:true, event})), playback(freshTiming(), 1))
  expect(director.played).toHaveLength(events.length)
  return trace
}

describe('contact timing in cascades', () => {
  it('retains every impact while linking adjacent strikes by the same actor', async () => {
    expect(await links([clear(1),strike,hit,clear(2),strike,hit])).toEqual([true,false])
  })
  it('breaks the link on a wave without an attack or a change of skill or actor', async () => {
    const head = [clear(1),strike,hit,clear(2)]
    expect(await links([...head,clear(3),strike,hit])).toEqual([false,false])
    expect(await links([...head,{...strike,action_kind:'elemental_cast'},hit])).toEqual([false,false])
    expect(await links([...head,{...strike,actor:'opponent',target:'player'}])).toEqual([false])
    expect(await links([clear(1),strike,{...hit,target_hp_after:0},clear(2),strike])).toEqual([false])
  })
})
