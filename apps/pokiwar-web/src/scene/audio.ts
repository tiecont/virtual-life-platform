import { Sound, sound, type SoundChannel } from '@pixi/sound'
import type { Timing } from '../combat/timing'
import type { Element } from '../combat/wire'

export type AudioCue = 'swap' | 'match' | 'card' | 'hit'
export type AudioChannel = 'music' | 'effects'
export type UiAudioCue = 'click' | 'tab' | 'upgrade' | 'summon' | 'qte_good' | 'qte_perfect' | 'battle_start'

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
  private noiseBuffer?: AudioBuffer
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

  async playClipOrCue(
    url: string | undefined,
    kind: AudioCue,
    timing: Timing,
    comboIndex = 1,
    gain = 1,
    signature?: { trajectory?: string; element?: Element; actionKind?: string },
  ) {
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
    if (signature?.trajectory && (kind === 'card' || kind === 'hit')) {
      this.playSkillSignatureSynth(
        signature.trajectory,
        signature.element ?? 'fire',
        signature.actionKind ?? (kind === 'hit' ? 'impact' : 'elemental_cast'),
        timing,
        gain,
      )
      return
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

  private ensureNoiseBuffer(context: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer
    try {
      const len = Math.floor(context.sampleRate * 0.32)
      const buf = context.createBuffer(1, len, context.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      this.noiseBuffer = buf
      return buf
    } catch {
      return null
    }
  }

  private playTone(
    context: AudioContext,
    start: number,
    fromHz: number,
    toHz: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
  ) {
    if (!this.output) return
    const osc = context.createOscillator()
    const g = context.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(24, fromHz), start)
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, toHz), start + duration)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain), start + Math.min(0.014, duration * 0.2))
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(g).connect(this.output)
    osc.start(start)
    osc.stop(start + duration)
    osc.onended = () => { osc.disconnect(); g.disconnect() }
  }

  private playFilteredNoise(
    context: AudioContext,
    start: number,
    fromHz: number,
    toHz: number,
    q: number,
    duration: number,
    peakGain: number,
    filterType: BiquadFilterType = 'bandpass',
  ) {
    const buf = this.ensureNoiseBuffer(context)
    if (!buf || !this.output) return
    const src = context.createBufferSource()
    src.buffer = buf
    const filter = context.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = q
    filter.frequency.setValueAtTime(Math.max(60, fromHz), start)
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, toHz), start + duration)
    const g = context.createGain()
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain), start + Math.min(0.015, duration * 0.25))
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    src.connect(filter).connect(g).connect(this.output)
    src.start(start)
    src.stop(start + Math.min(duration, 0.31))
    src.onended = () => { src.disconnect(); filter.disconnect(); g.disconnect() }
  }

  /**
   * Plays 7 distinct multi-voice procedural fantasy SFX families keyed by TrajectoryPattern + Element
   * whenever an external provider audio clip is not bound, eliminating monotone duplicate beeps.
   */
  playSkillSignatureSynth(
    trajectory: string | undefined,
    element: Element,
    actionKind: string,
    timing: Timing,
    volume = 1,
  ) {
    const context = this.context
    if (this.channels.effects.muted || context?.state !== 'running' || !this.output) return
    const now = context.currentTime
    const elPitch: Record<Element, number> = {
      metal: 1.18,
      wood: 1.04,
      water: 1.12,
      fire: 0.96,
      earth: 0.82,
    }
    const p = elPitch[element] ?? 1
    const v = Math.min(1.4, Math.max(0.25, volume)) * (actionKind === 'card_cast' ? 1.18 : 1)

    switch (trajectory) {
      case 'sky_drop_colossus':
        // Descending meteor whistle + roaring flame sweep + seismic sub-bass boom
        this.playTone(context, now, 920 * p, 140 * p, 0.22, 0.06 * v, 'sine')
        this.playFilteredNoise(context, now + 0.02, 1600, 260, 1.4, 0.24, 0.09 * v, 'lowpass')
        this.playTone(context, now + 0.09, 118 * p, 42, 0.22, 0.14 * v * timing.audio.impact_sfx_gain, 'triangle')
        break
      case 'refracting_lens_matrix':
      case 'orbital_converge_beams':
        // Pressurized Rimuru hydro/crystal beam hum + harmonic crystalline ring
        this.playTone(context, now, 340 * p, 1240 * p, 0.18, 0.055 * v, 'sawtooth')
        this.playTone(context, now + 0.02, 512 * p, 1860 * p, 0.21, 0.045 * v, 'sine')
        this.playFilteredNoise(context, now + 0.04, 3400, 1200, 3.2, 0.2, 0.075 * v, 'bandpass')
        break
      case 'escalating_cannon_barrage':
        // 3 rapid pitch-escalating laser salvos ("bắn nhiều phát, phát sau tăng dần")
        for (let i = 0; i < 3; i++) {
          const t0 = now + i * 0.068
          const step = 1 + i * 0.28
          this.playTone(context, t0, 280 * p * step, 860 * p * step, 0.075, (0.048 + i * 0.018) * v, 'sawtooth')
          this.playFilteredNoise(context, t0, 1400 * step, 600, 2.2, 0.065, (0.04 + i * 0.014) * v, 'bandpass')
        }
        break
      case 'zigzag_phantom_blitz':
        // Crisp electric thunder blitz + high-voltage crackle
        this.playFilteredNoise(context, now, 4200, 900, 2.5, 0.14, 0.095 * v, 'bandpass')
        this.playTone(context, now, 1420 * p, 240 * p, 0.13, 0.065 * v, 'square')
        this.playTone(context, now + 0.06, 980 * p, 190 * p, 0.11, 0.055 * v, 'sawtooth')
        break
      case 'ground_erupting_wave':
        // Tectonic fracture crack + rising crystal spire harmonic
        this.playTone(context, now, 130 * p, 52, 0.2, 0.13 * v, 'triangle')
        this.playFilteredNoise(context, now, 950, 220, 1.1, 0.19, 0.085 * v, 'lowpass')
        this.playTone(context, now + 0.07, 460 * p, 940 * p, 0.14, 0.045 * v, 'sine')
        break
      case 'whirlpool_spiral_surge':
        // Surging anime tidal whoosh + resonant water chord
        this.playFilteredNoise(context, now, 420, 2200, 1.8, 0.24, 0.085 * v, 'bandpass')
        this.playTone(context, now + 0.02, 260 * p, 520 * p, 0.22, 0.055 * v, 'sine')
        break
      case 'melee_arc_cleave':
      case 'polearm_pierce_rush':
        // Metallic blade steel ring + razor air-cut sweep
        this.playFilteredNoise(context, now, 2800, 720, 2.8, 0.14, 0.085 * v, 'bandpass')
        this.playTone(context, now, 1180 * p, 640 * p, 0.16, 0.052 * v, 'triangle')
        this.playTone(context, now + 0.02, 162 * p, 72, 0.12, 0.085 * v, 'sine')
        break
      default:
        // Arcane seal / multi-fan / chain chord
        this.playTone(context, now, 320 * p, 640 * p, 0.2, 0.055 * v, 'triangle')
        this.playTone(context, now + 0.03, 480 * p, 960 * p, 0.18, 0.042 * v, 'sine')
        break
    }
  }

  playUiCue(kind: UiAudioCue) {
    const context = this.context
    if (this.channels.effects.muted || context?.state !== 'running' || !this.output) return
    const now = context.currentTime
    switch (kind) {
      case 'click':
        this.playTone(context, now, 620, 880, 0.055, 0.032, 'sine')
        break
      case 'tab':
        this.playTone(context, now, 460, 720, 0.07, 0.034, 'triangle')
        break
      case 'upgrade':
        this.playTone(context, now, 440, 660, 0.14, 0.05, 'triangle')
        this.playTone(context, now + 0.08, 660, 880, 0.18, 0.055, 'sine')
        break
      case 'summon':
        this.playTone(context, now, 523, 784, 0.16, 0.05, 'sine')
        this.playTone(context, now + 0.09, 784, 1046, 0.22, 0.06, 'triangle')
        break
      case 'qte_good':
        this.playTone(context, now, 587, 880, 0.12, 0.052, 'triangle')
        break
      case 'qte_perfect':
        this.playTone(context, now, 659, 988, 0.12, 0.055, 'triangle')
        this.playTone(context, now + 0.07, 988, 1318, 0.16, 0.06, 'sine')
        break
      case 'battle_start':
        this.playTone(context, now, 220, 440, 0.16, 0.065, 'sawtooth')
        this.playTone(context, now + 0.08, 330, 660, 0.18, 0.06, 'triangle')
        break
    }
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
