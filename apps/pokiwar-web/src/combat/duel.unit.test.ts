import { expect, it, vi } from 'vitest'
import type { CombatEngineAdapter } from './adapter'
import { BattleDirector } from './director'
import { Duel } from './duel'
import { freshTiming, playback } from './timing'
import type { Resolution } from './wire'

it('keeps the duel locked until the asynchronous result and rewards have been presented', async () => {
  const result = {
    state_json: JSON.stringify({ phase: { type: 'ended', winner: 'player' } }),
    events: [],
  } as unknown as Resolution
  const engine: CombatEngineAdapter = { start: vi.fn(async () => result), apply: vi.fn(), chooseAi: vi.fn() }
  let finish!: () => void
  const pending = new Promise<void>(resolve => { finish = resolve })
  const present = vi.fn(() => pending)
  const duel = new Duel(engine, new BattleDirector(vi.fn(), vi.fn()), {
    timing: () => playback(freshTiming(), 1),
    changed: vi.fn(), started: vi.fn(), error: vi.fn(), present,
  })
  const first = duel.start(42n)
  await vi.waitFor(() => expect(present).toHaveBeenCalledOnce())
  expect(duel.busy).toBe(true)
  await duel.start(43n)
  expect(engine.start).toHaveBeenCalledOnce()
  finish()
  await first
  expect(duel.busy).toBe(false)
})
