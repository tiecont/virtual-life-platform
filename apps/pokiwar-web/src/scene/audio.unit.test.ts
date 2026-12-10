import { afterEach, describe, expect, it, vi } from 'vitest'
import { freshTiming } from '../combat/timing'
import { CombatAudio } from './audio'

const pixi = vi.hoisted(() => {
  const createChannel = () => ({ muted: false, volume: 1, stop: vi.fn(), destination: {} })
  const createGain = () => ({
    connect: vi.fn().mockReturnThis(), disconnect: vi.fn(),
    gain: { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
  })
  const oscillator = {
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn().mockImplementation(() => createGain()), start: vi.fn(), stop: vi.fn(),
  }
  const channels = { music: createChannel(), effects: createChannel() }
  const context = { state: 'running', currentTime: 2, createGain: vi.fn(createGain), createOscillator: () => oscillator, decodeAudioData: vi.fn(async () => ({})) }
  const clip = { play: vi.fn(), destroy: vi.fn() }
  return { channels, context, clip, oscillator, from: vi.fn(() => clip) }
})
vi.mock('@pixi/sound', () => ({
  Sound: { from: pixi.from },
  sound: {
    supported: true, useLegacy: false, context: { audioContext: pixi.context },
    channel: (name: keyof typeof pixi.channels) => pixi.channels[name],
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  for (const channel of Object.values(pixi.channels)) {
    channel.muted = false
    channel.volume = 1
  }
})

describe('CombatAudio', () => {
  it('routes manifest clips through separate channels, loops music and retains combo pitch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]))))
    const audio = new CombatAudio()
    const timing = freshTiming()
    audio.setMusic('/bgm.ogg')
    expect(fetch).not.toHaveBeenCalled()
    await audio.unlock()
    await vi.waitFor(() => expect(pixi.clip.play).toHaveBeenCalledWith({ loop: true }))
    audio.setMuted('music', true)
    audio.setVolume('effects', 0.35)
    await audio.playClipOrCue('/match.ogg', 'match', timing, 2)
    expect(pixi.from).toHaveBeenCalledWith(expect.objectContaining({ channel: 'music' }))
    expect(pixi.from).toHaveBeenCalledWith(expect.objectContaining({ channel: 'effects' }))
    expect(pixi.clip.play).toHaveBeenLastCalledWith({ volume: 0.42, speed: 2 ** (timing.audio.combo_pitch_step_semitones / 12) })
    expect(pixi.channels.music).toMatchObject({ muted: true, volume: 1 })
    expect(pixi.channels.effects).toMatchObject({ muted: false, volume: 0.35 })
  })

  it('uses procedural SFX without a URL and after a missing clip, while honoring effects mute', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    const audio = new CombatAudio()
    const timing = freshTiming()
    timing.audio.combo_pitch_max_semitones = 6
    timing.audio.combo_pitch_step_semitones = 3
    await audio.unlock()
    await audio.playClipOrCue(undefined, 'match', timing, 8)
    expect(fetch).not.toHaveBeenCalled()
    expect(pixi.oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(360 * 2 ** (6 / 12), 2)
    await audio.playClipOrCue('/missing.wav', 'hit', timing)
    await audio.playClipOrCue('/missing.wav', 'hit', timing)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(pixi.oscillator.start).toHaveBeenCalledTimes(3)
    audio.setMuted('effects', true)
    await audio.playClipOrCue('/valid.wav', 'hit', timing)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(pixi.oscillator.start).toHaveBeenCalledTimes(3)
  })
})
