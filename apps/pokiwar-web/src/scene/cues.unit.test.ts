import { Container } from 'pixi.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { freshTiming, playback } from '../combat/timing'
import { CATALOG_CARDS_BY_ID } from '../combat/catalog'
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

    // Sub-S Rank B stays grounded (no sky-dome dramaticOverlay, gentle board focus alpha 0.25)
    const subSWindup = cues.play(
      { type: 'pet_action_started', actor: 'player', target: 'opponent', action_kind: 'rage_skill', element: 'fire', vfx_key: 'vfx_hac_viem_03_dragon_inferno' },
      [],
      p,
    )
    await vi.runAllTimersAsync()
    await subSWindup
    expect(arena.pieces.alpha).toBeCloseTo(0.25, 2)
    expect(arena.dramaticOverlay.context.instructions.length).toBe(0)

    // S+ Rank engages dramatic sky backdrop & deep board dim (0.08)
    cues.setRankFeelPreview('S')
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
    const rightOnPlayer = new PetRig('player', { id: 'earth_thach_long_01', element: 'earth', rank: 'C', form: 1, rig_archetype: 'walker', nativeFacing: 'right', motionRig: 'grounded_small' })
    const rightOnOpponent = new PetRig('opponent', { id: 'earth_thach_long_01', element: 'earth', rank: 'C', form: 1, rig_archetype: 'walker', nativeFacing: 'right', motionRig: 'grounded_small' })
    const leftOnPlayer = new PetRig('player', { id: 'fire_hac_viem_dao_02', element: 'fire', rank: 'C', form: 2, rig_archetype: 'walker', nativeFacing: 'left', motionRig: 'grounded_agile' })
    const leftOnOpponent = new PetRig('opponent', { id: 'fire_hac_viem_dao_02', element: 'fire', rank: 'C', form: 2, rig_archetype: 'walker', nativeFacing: 'left', motionRig: 'grounded_agile' })

    expect(rightOnPlayer.pivot.scale.x).toBeGreaterThan(0)
    expect(rightOnOpponent.pivot.scale.x).toBeLessThan(0)
    expect(leftOnPlayer.pivot.scale.x).toBeLessThan(0)
    expect(leftOnOpponent.pivot.scale.x).toBeGreaterThan(0)

    const heavy = new PetRig('player', { id: 'earth_thach_long_03', element: 'earth', rank: 'C', form: 3, rig_archetype: 'walker', nativeFacing: 'right', motionRig: 'grounded_heavy' })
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

it('retains unchanged gems, resets transient motion and discards removed and transformed cells', () => {
  const arena = new Arena()
  arena.replace(['mana', 'sword', 'shield'])
  const [same, changed, gone] = arena.pieces.children
  const x = same.x
  same.x += 120
  same.alpha = .2
  same.scale.set(1.2)
  same.tint = 0xff8800
  arena.replace(['mana', 'shield', null])
  expect(arena.cells.get(0)).toBe(same)
  expect([same.x, same.alpha, same.scale.x, same.tint]).toEqual([x, 1, 1, 0xffffff])
  expect(changed.destroyed && gone.destroyed).toBe(true)
  expect(arena.cells.size).toBe(2)
  expect(arena.pieces.children.map(p => p.label)).toEqual(['mana', 'shield'])
})

it('hides the whole board during a dash and brings it back without replacing cells', async () => {
  const arena = new Arena()
  const original = arena.add(4, 'mana')
  const cues = new Cues(
    arena,
    { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() },
    { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
    {} as ConstructorParameters<typeof Cues>[3],
  )
  const timing = freshTiming()
  timing.pet_action.windup_ms = timing.pet_action.lunge_ms = timing.turn.handoff_pause_ms = 0
  await cues.play({
    type: 'pet_action_started', actor: 'player', target: 'opponent', element: null,
    action_kind: 'sword_strike', vfx_key: 'slash_physical',
  }, [], playback(timing, 1))
  expect(arena.pieces.visible || arena.boardFrame.visible || arena.cursor.visible).toBe(false)
  expect(arena.pets.player.x).toBeGreaterThan(700)
  await cues.play({ type: 'turn_ended', side: 'player', next_side: 'opponent', turn_number: 1 }, [], playback(timing, 1))
  expect(arena.pieces.visible && arena.boardFrame.visible && arena.cursor.visible).toBe(true)
  expect(arena.cells.get(4)).toBe(original)
  expect(arena.rigs.player.state).toBe('idle')
})

it('keeps the arena clear across a skill announcement, impact and knockout', async () => {
  const arena = new Arena()
  const cues = new Cues(
    arena,
    { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() },
    { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
    { show: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[3],
  )
  const p = playback(freshTiming(), Infinity)
  cues.shaders.setEnabled(false)
  await cues.play({
    type: 'rage_skill_triggered', actor: 'opponent', skill_id: 'rage', skill_name: 'Test', rage_spent: 100, element: 'earth',
  }, [], p)
  expect(arena.boardFrame.visible).toBe(false)
  await cues.play({
    type: 'pet_action_started', actor: 'opponent', target: 'player', action_kind: 'rage_skill',
    element: 'earth', vfx_key: 'rage',
  }, [], p)
  expect(arena.lighting.children).toHaveLength(0)
  await cues.play({
    type: 'damage_impact', actor: 'opponent', target: 'player', hit_stop_tier: 'medium',
    vfx_key: 'rage', hp_damage: 0, raw_damage: 0, mitigated_damage: 0, shield_absorbed: 0,
    target_hp_after: 1, target_shield_after: 0, combo_index: 1, element_relation: 'neutral',
  }, [], p)
  expect(arena.world.x).toBe(0)
  expect(arena.lighting.children).toHaveLength(0)
  expect(arena.effects.children).toHaveLength(0)
  await cues.play({ type: 'pet_fainted', side: 'player' }, [], p)
  await cues.play({ type: 'turn_ended', turn_number: 1, side: 'opponent', next_side: 'player' }, [], p)
  expect(arena.pieces.visible).toBe(false)
})

it('returns control while both shield and damage numbers are still readable', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16))
  const arena = new Arena()
  const hide = vi.fn()
  const cues = new Cues(
    arena,
    { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() },
    { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
    { hide } as unknown as ConstructorParameters<typeof Cues>[3],
  )
  cues.shaders.setEnabled(false)
  const timing = playback(freshTiming(), 1)
  const hit = cues.play({
    type: 'damage_impact', actor: 'player', target: 'opponent', hit_stop_tier: 'medium',
    vfx_key: 'slash_physical', hp_damage: 75, raw_damage: 100, mitigated_damage: 100, shield_absorbed: 25,
    target_hp_after: 500, target_shield_after: 0, combo_index: 1, element_relation: 'neutral',
  }, [], timing)
  const firstFrame = arena.effects.children.slice(-2)
  expect(firstFrame[0].y).toBeLessThan(firstFrame[1].y - 40)
  await vi.advanceTimersByTimeAsync(450)
  await hit
  const end = cues.play({ type: 'turn_ended', side: 'player', next_side: 'opponent', turn_number: 1 }, [], timing)
  await vi.advanceTimersByTimeAsync(timing.settings.turn.handoff_pause_ms)
  await end
  expect(hide).toHaveBeenCalledOnce()
  expect(arena.pieces.visible).toBe(true)
  expect(arena.effects.children).toHaveLength(2)
  const [shield, damage] = arena.effects.children
  expect(shield.y).toBeLessThan(damage.y - 40)
  await vi.runAllTimersAsync()
  expect(arena.effects.children).toHaveLength(0)
})

it('carries the trail through contact and settles the attacker, shadow and camera together', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16))
  const arena = new Arena()
  const cues = new Cues(
    arena,
    { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(), flash: vi.fn() },
    { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
    {} as ConstructorParameters<typeof Cues>[3],
  )
  const p = playback(freshTiming(), 1)
  const windup = cues.play({
    type: 'pet_action_started', actor: 'player', target: 'opponent', element: 'fire',
    action_kind: 'card_cast', vfx_key: 'slash_physical',
  }, [], p)
  await vi.advanceTimersByTimeAsync(390)
  const attacker = arena.pets.player
  expect(attacker.y).toBe(404)
  expect(attacker.x).toBeGreaterThan(157)
  expect(attacker.y + arena.rigs.player.shadow.y).toBeCloseTo(440)
  await vi.advanceTimersByTimeAsync(222)
  await windup
  const trail = arena.lighting.children[0]
  const strikeX = attacker.x
  expect(strikeX).toBeGreaterThan(700)
  const hit = cues.play({
    type: 'damage_impact', actor: 'player', target: 'opponent', hit_stop_tier: 'heavy',
    vfx_key: 'slash_physical', hp_damage: 80, raw_damage: 80, mitigated_damage: 80, shield_absorbed: 0,
    target_hp_after: 300, target_shield_after: 0, combo_index: 1, element_relation: 'neutral',
  }, [], p)
  await vi.advanceTimersByTimeAsync(75)
  expect(attacker.x).toBe(strikeX)
  expect(trail.destroyed).toBe(false)
  expect(arena.pets.opponent.x).toBeGreaterThan(931)
  await vi.advanceTimersByTimeAsync(240)
  expect(trail.destroyed).toBe(true)
  expect(attacker.x).toBeGreaterThan(157)
  expect(attacker.x).toBeLessThan(strikeX)
  expect(attacker.y).toBe(404)
  await vi.runAllTimersAsync()
  await hit
  expect(attacker.x).toBeCloseTo(157)
  expect(attacker.y).toBeCloseTo(404)
  expect(Math.abs(arena.world.x)).toBe(0)
  expect(arena.rigs.player.shadow.scale.x).toBe(1)
  expect(arena.lighting.children).toHaveLength(0)
  expect(arena.effects.children).toHaveLength(0)
})

describe('board timing and skill previews', () => {
  function setup() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 5))
    const arena = new Arena()
    const hud = { update: vi.fn(), tallyPoint: vi.fn(), showResource: vi.fn(), point: vi.fn(() => ({ x: 60, y: 80 })), flash: vi.fn() }
    const cues = new Cues(arena, hud,
      { playClipOrCue: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[2],
      { show: vi.fn() } as unknown as ConstructorParameters<typeof Cues>[3])
    return { arena, cues, hud }
  }

  it.each([1, 2])('synchronizes old and incoming gems across different drop distances at %sx', async speed => {
    const { arena, cues } = setup()
    const short = arena.add(0, 'mana')
    const long = arena.add(1, 'sword')
    const start = short.y
    const step = arena.add(10, 'elemental').y - start
    const timing = freshTiming()
    timing.board_refill.bounce_settle_ms = 60
    const p = playback(timing, speed)
    const fall: EventOf<'gems_fell'> = { type: 'gems_fell', wave: 1, moves: [
      { from: 0, to: 8, gem: 'mana' }, { from: 1, to: 25, gem: 'sword' },
    ] }
    const spawn: EventOf<'gems_spawned'> = { type: 'gems_spawned', wave: 1, spawns: [
      { cell: 0, gem: 'shield', drop_rows: 1 }, { cell: 1, gem: 'rage', drop_rows: 1 },
      { cell: 9, gem: 'mana', drop_rows: 2 }, { cell: 17, gem: 'elemental', drop_rows: 3 },
    ] }
    const group = [fall, spawn]
    const wave = Promise.all(group.map(event => cues.play(event, group, p)))
    const stack = [1, 9, 17].map(cell => arena.cells.get(cell)!)
    const half = p.ms(timing.board_refill.fall_ms) / 2
    expect(stack.map(tile => tile.y)).toEqual([start - step*3, start - step*2, start - step])
    await vi.advanceTimersByTimeAsync(half)
    expect(short.y).toBeCloseTo(start + step * .25)
    expect(long.y).toBeCloseTo(start + step * 3 * .25)
    expect(stack[1].y - stack[0].y).toBeCloseTo(step)
    expect(long.y - stack[2].y).toBeCloseTo(step)
    await vi.advanceTimersByTimeAsync(half)
    expect([short.y, long.y]).toEqual([start + step, start + 3*step])
    await vi.advanceTimersByTimeAsync(p.ms(30))
    expect(short.y).toBeLessThan(start + step)
    expect(long.y - short.y).toBeCloseTo(2*step)
    await vi.runAllTimersAsync()
    await wave
    expect(arena.cells.get(25)).toBe(long)
    expect(stack.map(tile => tile.y)).toEqual([start, start + step, start + 2*step])
  })

  it('reacts on each burst, independently of delayed resource credits or the opposite Pet', async () => {
    const { arena, cues, hud } = setup()
    const player = vi.spyOn(arena.rigs.player.absorption, 'start')
    const opponent = vi.spyOn(arena.rigs.opponent.absorption, 'start')
    const t = freshTiming(), p = playback(t, 1)
    const clear: EventOf<'match_cleared'> = { type:'match_cleared', actor:'opponent', wave:1, combo_index:1,
      clusters: [
        { shape:'line3', gem:'mana', cells:[0,1,2], anchor_cell:1 },
        { shape:'line3', gem:'shield', cells:[3,4,5], anchor_cell:4 },
      ] }
    const played = cues.play(clear, [clear], p)
    await vi.advanceTimersByTimeAsync(t.match_clear.anticipate_pulse_ms-1)
    expect(opponent).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(opponent).toHaveBeenLastCalledWith('mana',3,1)
    await vi.advanceTimersByTimeAsync(t.match_clear.stagger_per_cluster_ms)
    expect(opponent).toHaveBeenLastCalledWith('shield',3,1)
    await vi.runAllTimersAsync()
    await played
    expect(player).not.toHaveBeenCalled()
    expect(hud.update).not.toHaveBeenCalled()
    const credit: EventOf<'resource_updated'> = { type:'resource_updated',side:'opponent',mana:30,delta_mana:30,
      shield:45,delta_shield:45,rage:0,delta_rage:0,elemental_charge:0,delta_elemental:0 }
    await cues.play(credit,[{type:'energy_orbs_launched',actor:'opponent',amount:30,orb_count:3,
      target_resource:'mana',source_cells:[0,1,2]},credit],p,clear)
    expect(hud.update).toHaveBeenCalledWith(credit)
    expect(hud.point).not.toHaveBeenCalled()
    expect(hud.tallyPoint).not.toHaveBeenCalled()
    expect(opponent).toHaveBeenCalledTimes(2)
    expect(arena.effects.children).toHaveLength(0)
  })

  it('highlights only settled elemental cells for legacy board_surge cards and preserves the board', async () => {
    const { arena, cues, hud } = setup()
    const a = arena.add(4, 'elemental')
    const b = arena.add(14, 'mana')
    const c = arena.add(27, 'elemental')
    b.alpha = .8
    const legacyId = '__test_legacy_board_surge'
    CATALOG_CARDS_BY_ID.set(legacyId, {
      id: legacyId,
      name: 'Cộng Hưởng Thử Nghiệm',
      owner_pet_id: 'tidecrest',
      pet_rank: 'S',
      pet_form: 3,
      element: 'earth',
      cost: { mana: 30, rage: 0, elemental_charge: 10 },
      cooldown: 3,
      ends_turn: true,
      description: 'Legacy board surge fixture',
      effect: { type: 'board_surge', base: 100, per_elemental: 18, target_status: null },
    })
    try {
      const skill = cues.play({
        type: 'card_cut_in_triggered', actor: 'opponent', slot: 0, card_id: legacyId,
        card_name: 'Cộng Hưởng Thử Nghiệm', element: 'earth',
      }, [], playback(freshTiming(), 1))
      await vi.advanceTimersByTimeAsync(320)
      expect(arena.pieces.visible).toBe(true)
      expect([a.alpha, c.alpha]).toEqual([1, 1])
      expect(b.alpha).toBeLessThan(.4)
      expect(arena.effects.children).toHaveLength(2)
      await vi.advanceTimersByTimeAsync(300)
      expect(arena.effects.children).toHaveLength(4)
      await vi.runAllTimersAsync()
      await skill
      expect(arena.cells.size).toBe(3)
      expect(arena.cells.get(4)).toBe(a)
      expect(arena.cells.get(14)).toBe(b)
      expect(arena.cells.get(27)).toBe(c)
      expect(b.alpha).toBeCloseTo(.8)
      expect(hud.showResource).not.toHaveBeenCalled()
      expect(hud.update).not.toHaveBeenCalled()
      expect(arena.effects.children).toHaveLength(0)
    } finally {
      CATALOG_CARDS_BY_ID.delete(legacyId)
    }
  })

  it('devours geometric 8x8 board_pattern_resolved cells and animates Domain Rule activation/finisher events', async () => {
    const { arena, cues, hud } = setup()
    arena.add(8, 'sword')
    arena.add(9, 'mana')
    arena.add(10, 'shield')
    arena.add(20, 'rage')
    const p = playback(freshTiming(), 1)
    const patternPromise = cues.play({
      type: 'board_pattern_resolved',
      actor: 'player',
      shape: 'row_sweep',
      mode: 'devour',
      anchor_cell: 9,
      cells: [8, 9, 10],
      focus_gem: 'sword',
      eaten_gems: ['sword', 'mana', 'shield'],
      bonus_value: 78,
    }, [], p)
    await vi.runAllTimersAsync()
    await patternPromise
    expect(arena.cells.has(8)).toBe(false)
    expect(arena.cells.has(9)).toBe(false)
    expect(arena.cells.has(10)).toBe(false)
    expect(arena.cells.has(20)).toBe(true)

    const actPromise = cues.play({
      type: 'domain_rule_activated',
      actor: 'player',
      card_id: 'geode_cataclysm',
      rule_name: 'Thiên Ấn Nội Năng',
      rule_kind: 'inner_qi_stance',
      favored_gem: 'sword',
      alt_gem: 'rage',
      max_stacks: 4,
      remaining_turns: 4,
    }, [], p)
    await vi.runAllTimersAsync()
    await actPromise
    expect(hud.update).toHaveBeenCalledWith(expect.objectContaining({ type: 'domain_rule_activated' }))

    await cues.play({
      type: 'domain_rule_progressed',
      actor: 'player',
      card_id: 'geode_cataclysm',
      stacks: 2,
      max_stacks: 4,
      gained_stacks: 2,
      bonus_atk_pm: 180,
    }, [], p)
    expect(hud.update).toHaveBeenCalledWith(expect.objectContaining({ type: 'domain_rule_progressed', stacks: 2 }))

    const finPromise = cues.play({
      type: 'domain_finisher_unleashed',
      actor: 'player',
      target: 'opponent',
      card_id: 'geode_cataclysm',
      rule_name: 'Thiên Ấn Nội Năng',
      cinema_style: 'apocalypse_meteor_rain',
      stacks_consumed: 4,
      total_scale_pm: 1650,
    }, [], p)
    await vi.runAllTimersAsync()
    await finPromise
    expect(hud.update).toHaveBeenCalledWith(expect.objectContaining({ type: 'domain_finisher_unleashed' }))
  })

  it('holds later waves for the tuner pause before the pulse and complete burst', async () => {
    const { arena, cues } = setup()
    const piece = arena.add(1, 'mana')
    const t = freshTiming()
    const cue = cues.play({ type: 'match_cleared', actor: 'player', wave: 4, combo_index: 4,
      clusters: [{ shape: 'line3', anchor_cell: 1, gem: 'mana', cells: [0, 1, 2] }] }, [], playback(t, 1))
    await vi.advanceTimersByTimeAsync(t.cascade.pause_between_waves_ms)
    expect(piece.scale.x).toBe(1)
    await vi.advanceTimersByTimeAsync(t.match_clear.anticipate_pulse_ms)
    expect(piece.scale.x).toBeCloseTo(1.11)
    await vi.advanceTimersByTimeAsync(t.match_clear.burst_ms - 5)
    expect(piece.destroyed).toBe(false)
    await vi.advanceTimersByTimeAsync(5)
    await cue
    expect(piece.destroyed).toBe(true)
  })

  it('respects the selected swap curve and restores a rejected pair without changing its cells', async () => {
    const { arena, cues } = setup()
    const a = arena.add(0, 'sword')
    const b = arena.add(1, 'rage')
    const x = a.x, dx = b.x - x
    const t = freshTiming()
    t.swap.easing = 'easeOutQuad'
    const p = playback(t, 1)
    const rejected = cues.play({ type: 'swap_rejected', actor: 'player', from: 0, to: 1, reason: 'no_match' }, [], p)
    await vi.advanceTimersByTimeAsync(140)
    await rejected
    expect(a.x).toBeCloseTo(x)
    expect(arena.cells.get(0)).toBe(a)
    const swap = cues.play({ type: 'gems_swapped', actor: 'player', from: 0, to: 1 }, [], p)
    await vi.advanceTimersByTimeAsync(t.swap.duration_ms / 2)
    expect(a.x).toBeCloseTo(x + .75 * dx)
    await vi.advanceTimersByTimeAsync(t.swap.duration_ms / 2)
    await swap
    expect(arena.cells.get(0)).toBe(b)
    expect(arena.cells.get(1)).toBe(a)
  })
})
