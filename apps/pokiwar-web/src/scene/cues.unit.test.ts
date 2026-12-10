import { Container } from 'pixi.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { freshTiming, playback } from '../combat/timing'
import type { EventOf } from '../combat/wire'
import { Arena } from './arena'
import { Cues } from './cues'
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
})
