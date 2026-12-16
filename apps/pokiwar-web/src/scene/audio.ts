import { Sound, sound, type SoundChannel } from '@pixi/sound'
import type { Timing } from '../combat/timing'

export type AudioCue = 'swap' | 'match' | 'card' | 'hit'
export type AudioChannel = 'music' | 'effects'

function cuePitch(kind: AudioCue, timing: Timing, comboIndex: number) {
  if (kind !== 'match') return 1
  const { combo_pitch_max_semitones, combo_pitch_step_semitones } = timing.audio
  return 2 ** (Math.min(combo_pitch_max_semitones, (comboIndex - 1) * combo_pitch_step_semitones) / 12)
}

// Skip the lead-in so the transient aligns with the impact on the board.
const audition = '/__pokiwar_assets/audition/'
const clipStarts = new Map([
  [audition + 'counter.wav', .085],
  [audition + 'excalibur.wav', .49],
])

export class CombatAudio {
  readonly channels: Record<AudioChannel, SoundChannel> = {
    music: sound.channel('music'),
    effects: sound.channel('effects'),
  }

  private context?: AudioContext
  private output?: GainNode
  private readonly clipCache = new Map<string, Promise<Sound | undefined>>()
  private music?: { url: string; started: boolean }

  clearCache() {
    this.setMusic(undefined)
    for (const clip of this.clipCache.values()) void clip.then((loaded) => loaded?.destroy())
    this.clipCache.clear()
  }

  private loadClip(url: string, channel: AudioChannel, context: AudioContext) {
    const key = channel + ':' + url
    const existing = this.clipCache.get(key)
    if (existing) return existing
    const pending = (async () => {
      try {
        const response = await fetch(url)
        if (!response.ok) return
        const source = await context.decodeAudioData(await response.arrayBuffer())
        return Sound.from({ source, channel, preload: true })
      } catch {
        // A missing or undecodable clip leaves the procedural SFX available.
        return undefined
      }
    })()
    this.clipCache.set(key, pending)
    return pending
  }

  async playClipOrCue(url: string | undefined, kind: AudioCue, timing: Timing, comboIndex = 1, gain = 1) {
    if (gain <= 0) return
    const context = this.context
    if (this.channels.effects.muted || context?.state !== 'running') return
    if (url) {
      const pending = this.loadClip(url, 'effects', context)
      const clip = await pending
      if (this.clipCache.get('effects:' + url) !== pending) return
      if (clip && !this.channels.effects.muted && context.state === 'running') {
        try {
          const speed = cuePitch(kind, timing, comboIndex)
          await clip.play(url.startsWith(audition)
            ? { volume: gain*(kind === 'hit' ? .76 : .49), speed, start: clipStarts.get(url) ?? 0 }
            : { volume: .42*gain, speed })
          return
        } catch {
          // Keep the cue audible if the file cannot be played.
        }
      }
    }
    this.cue(kind, timing, comboIndex, gain)
  }

  setMusic(url: string | undefined) {
    if (url === this.music?.url) return
    this.channels.music.stop()
    this.music = url ? { url, started: false } : undefined
    void this.startMusic()
  }

  private async startMusic() {
    const { context, music } = this
    if (!music || music.started || this.channels.music.muted || context?.state !== 'running') return
    music.started = true
    const clip = await this.loadClip(music.url, 'music', context)
    if (!clip || music !== this.music) return
    if (context.state !== 'running' || this.channels.music.muted) {
      music.started = false
      return
    }
    try {
      await clip.play(music.url.startsWith(audition) ? { loop: true, volume: .22 } : { loop: true })
    } catch {
      // The battle can play without optional background music.
    }
  }

  async unlock() {
    if (!sound.supported || sound.useLegacy) return
    try {
      if (!this.context) {
        this.context = sound.context.audioContext
        this.output = this.context.createGain()
        this.output.connect(this.channels.effects.destination ?? this.context.destination)
        this.updateEffectsGain()
      }
      if (this.context.state === 'suspended') await this.context.resume()
      void this.startMusic()
    } catch {
      // Playback remains available when the browser blocks audio.
    }
  }

  setMuted(channel: AudioChannel, muted: boolean) {
    this.channels[channel].muted = muted
    this.updateEffectsGain()
    if (channel === 'music' && !muted) void this.startMusic()
  }

  setVolume(channel: AudioChannel, volume: number) {
    this.channels[channel].volume = volume
    this.updateEffectsGain()
  }

  private updateEffectsGain() {
    const { muted, volume } = this.channels.effects
    if (this.output) this.output.gain.value = muted ? 0 : volume
  }

  private cue(kind: AudioCue, timing: Timing, comboIndex: number, volume:number) {
    const context = this.context
    if (this.channels.effects.muted || context?.state !== 'running' || !this.output) return
    const note = context.createOscillator()
    const gain = context.createGain()
    const [from, to, length, level, voice] = {
      swap: [330, 510, 0.075, 0.047, 'sine'],
      match: [360, 720, 0.14, 0.079 * timing.audio.match_sfx_gain, 'triangle'],
      card: [240, 620, 0.25, 0.063, 'sine'],
      hit: [125, 52, 0.19, 0.13 * timing.audio.impact_sfx_gain, 'triangle'],
    }[kind] as [number, number, number, number, OscillatorType]
    const pitch = cuePitch(kind, timing, comboIndex)
    const start = context.currentTime
    note.type = voice
    note.frequency.setValueAtTime(from * pitch, start)
    note.frequency.exponentialRampToValueAtTime(to * pitch, start + length)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level*volume), start + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    note.connect(gain).connect(this.output)
    note.start(start)
    note.stop(start + length)
    note.onended = () => { note.disconnect(); gain.disconnect() }
  }
}
