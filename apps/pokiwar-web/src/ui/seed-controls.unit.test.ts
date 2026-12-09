import { describe, expect, it, vi } from 'vitest'
import { bindSeedControls } from './seed-controls'

function controls(random = () => 123n) {
  const form = new EventTarget()
  const newButton = new EventTarget()
  const input = { value: '42' }
  const start = vi.fn()
  const error = vi.fn()
  bindSeedControls(form, input, newButton, start, error, random)
  return { input, start, error, replay: () => form.dispatchEvent(new Event('submit', { cancelable: true })),
    newMatch: () => newButton.dispatchEvent(new Event('click')) }
}

describe('seed controls', () => {
  it('submits the edited seed from Replay or the seed form instead of restoring the prior seed', () => {
    const { input, start, replay, error } = controls()
    input.value = '7'
    expect(replay()).toBe(false)
    expect(input.value).toBe('7')
    expect(start).toHaveBeenCalledExactlyOnceWith(7n)
    expect(error).not.toHaveBeenCalled()
  })

  it('accepts both u64 boundaries and rejects invalid decimal values', () => {
    const { input, start, replay, error } = controls()
    for (const value of ['0', '18446744073709551615', '18446744073709551616', '-1', '7.0', '']) {
      input.value = value
      replay()
    }
    expect(start.mock.calls).toEqual([[0n], [18446744073709551615n]])
    expect(error).toHaveBeenCalledTimes(4)
  })

  it('starts a new match with a fresh seed and writes it to the field', () => {
    const { input, start, newMatch, replay } = controls()
    newMatch()
    expect(input.value).toBe('123')
    expect(start).toHaveBeenCalledExactlyOnceWith(123n)
    replay()
    expect(start.mock.calls).toEqual([[123n], [123n]])
  })
})
