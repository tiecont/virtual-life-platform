import { Container } from 'pixi.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { freshTiming, playback } from '../combat/timing'
import type { EventOf } from '../combat/wire'
import { Arena } from './arena'
import { Cues } from './cues'
import { PetRig } from './pet-rig'
import { ShaderVfx } from './vfx'

const { destroy } = vi.hoisted(() => ({ destroy: vi.fn() }))
vi.mock('pixi-filters', () => {
  class MockFilter { destroy = destroy }
  return { BulgePinchFilter: MockFilter, GlowFilter: MockFilter, RGBSplitFilter: MockFilter, ZoomBlurFilter: MockFilter }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  destroy.mockClear()
})

describe('cue filters', () => {
  it('removes and destroys the heavy impact filter before the impact cue completes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16))
    const arena = new Arena()
    const cues = new Cues(
      arena,
      { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() },
      { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
      {} as ConstructorParameters<typeof Cues>[3],
    )
    const impact: EventOf<'damage_impact'> = {
      type: 'damage_impact', actor: 'player', target: 'opponent', raw_damage: 200, mitigated_damage: 200,
      shield_absorbed: 0, hp_damage: 0, target_hp_after: 1, target_shield_after: 0,
      element_relation: 'neutral', vfx_key: 'slash_physical', hit_stop_tier: 'heavy', combo_index: 1,
    }
    const settings = freshTiming()
    const cue = cues.play(impact, [impact], playback(settings, 1))
    await vi.advanceTimersByTimeAsync(settings.impact.hit_stop_heavy_ms)
    const flash = arena.effects.children[0]
    expect(flash.filters).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(settings.impact.hit_flash_ms + 16)
    expect(flash.filters).toBeNull()
    expect(flash.destroyed).toBe(false)
    await vi.runAllTimersAsync()
    await cue
    expect(arena.effects.children).toHaveLength(0)
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('releases active filters immediately when disabled and cleans up rejected playback', async () => {
    const controller = new ShaderVfx()
    const target = new Container()
    const filter = { destroy }
    const create = vi.fn(() => filter as unknown as ReturnType<Parameters<ShaderVfx['during']>[1]>)
    let finish!: () => void
    const pending = new Promise<void>((resolve) => { finish = resolve })
    const playback = controller.during(target, create, () => pending)
    controller.setEnabled(false)
    expect(target.filters).toBeNull()
    expect(destroy).toHaveBeenCalledTimes(1)
    finish()
    await playback
    await controller.during(target, create, async () => {})
    expect(create).toHaveBeenCalledTimes(1)
    controller.setEnabled(true)
    await expect(controller.during(target, create, async () => { throw new Error('cue failed') })).rejects.toThrow('cue failed')
    expect(target.filters).toBeNull()
    expect(destroy).toHaveBeenCalledTimes(2)
  })

  it('dims board pieces to 0.08 during rage_skill and restores them on damage_impact recover, plus plays victory pose on match_ended', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16))
    const arena = new Arena()
    const hud = { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() }
    const cues = new Cues(
      arena,
      hud,
      { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
      { show: vi.fn(async () => {}) } as unknown as ConstructorParameters<typeof Cues>[3],
    )
    const settings = freshTiming()
    const p = playback(settings, 1)

    const windup = cues.play(
      { type: 'pet_action_started', actor: 'player', target: 'opponent', action_kind: 'rage_skill', element: 'fire', vfx_key: 'vfx_hac_viem_03_dragon_inferno' },
      [],
      p,
    )
    await vi.runAllTimersAsync()
    await windup
    expect(arena.pieces.alpha).toBeCloseTo(0.08, 2)
    expect(arena.dramaticOverlay.context.instructions.length).toBeGreaterThan(0)

    const hitFlashSpy = vi.spyOn(arena.rigs.opponent, 'setHitFlash')
    const shakeSpy = vi.spyOn(arena, 'shake')
    const impactCue = cues.play(
      {
        type: 'damage_impact', actor: 'player', target: 'opponent', raw_damage: 300, mitigated_damage: 300,
        shield_absorbed: 0, hp_damage: 300, target_hp_after: 500, target_shield_after: 0,
        element_relation: 'neutral', vfx_key: 'vfx_hac_viem_03_dragon_inferno', hit_stop_tier: 'heavy', combo_index: 1,
      },
      [],
      p,
    )
    await vi.runAllTimersAsync()
    await impactCue
    expect(arena.pieces.alpha).toBe(1)
    expect(shakeSpy).toHaveBeenCalled()
    expect(arena.world.x).toBe(0)
    expect(arena.world.y).toBe(0)
    expect(hitFlashSpy).toHaveBeenCalledWith(expect.any(Number))
    expect(arena.rigs.opponent.hitFlash.alpha).toBe(0)

    const victorySpy = vi.spyOn(arena.rigs.player, 'applyPose')
    const endCue = cues.play({ type: 'match_ended', winner: 'player', reason: 'knockout', turn_number: 5 }, [], p)
    await vi.runAllTimersAsync()
    await endCue
    expect(victorySpy).toHaveBeenCalledWith('victory', expect.any(Number))
    expect(arena.rigs.player.state).toBe('idle')
  })
})

describe('PetRig facing and motion_rig behavior', () => {
  it('mirrors left-facing and right-facing source sprites properly on both sides and differentiates motion_rig poses', () => {
    const rightOnPlayer = new PetRig('player', { id: 'earth_thach_long_01', element: 'earth', tier: 'basic', rig_archetype: 'walker', nativeFacing: 'right', motionRig: 'grounded_small' })
    const rightOnOpponent = new PetRig('opponent', { id: 'earth_thach_long_01', element: 'earth', tier: 'basic', rig_archetype: 'walker', nativeFacing: 'right', motionRig: 'grounded_small' })
    const leftOnPlayer = new PetRig('player', { id: 'fire_hac_viem_dao_02', element: 'fire', tier: 's', rig_archetype: 'walker', nativeFacing: 'left', motionRig: 'grounded_agile' })
    const leftOnOpponent = new PetRig('opponent', { id: 'fire_hac_viem_dao_02', element: 'fire', tier: 's', rig_archetype: 'walker', nativeFacing: 'left', motionRig: 'grounded_agile' })

    expect(rightOnPlayer.pivot.scale.x).toBeGreaterThan(0)
    expect(rightOnOpponent.pivot.scale.x).toBeLessThan(0)
    expect(leftOnPlayer.pivot.scale.x).toBeLessThan(0)
    expect(leftOnOpponent.pivot.scale.x).toBeGreaterThan(0)

    const heavy = new PetRig('player', { id: 'earth_thach_long_03', element: 'earth', tier: 'mega', rig_archetype: 'walker', nativeFacing: 'right', motionRig: 'grounded_heavy' })
    const timing = freshTiming()
    rightOnPlayer.updateIdle(240, timing.pet_idle)
    heavy.updateIdle(240, timing.pet_idle)
    expect(rightOnPlayer.pivot.y).not.toBe(heavy.pivot.y)

    heavy.applyPose('attack', 0.25)
    expect(heavy.pivot.y).toBeLessThan(0)
    heavy.applyPose('victory', 0.25)
    expect(heavy.state).toBe('victory')
    expect(heavy.pivot.y).toBeLessThan(0)
  })
})
