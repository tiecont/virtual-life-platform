import type { Timing } from '../combat/timing'

export class CombatAudio {
  muted = false
  private context?: AudioContext
  private output?: GainNode
  private readonly clipCache = new Map<string, Promise<AudioBuffer | null>>()

  clearCache() {
    this.clipCache.clear()
  }

  private loadBuffer(url: string): Promise<AudioBuffer | null> {
    const existing = this.clipCache.get(url)
    if (existing) return existing
    const pending = (async () => {
      if (!this.context) return null
      try {
        const res = await fetch(url)
        if (!res.ok) return null
        const buf = await res.arrayBuffer()
        return await this.context.decodeAudioData(buf)
      } catch {
        return null
      }
    })()
    this.clipCache.set(url, pending)
    return pending
  }

  async playClipOrCue(
    url: string | undefined,
    kind: 'swap' | 'match' | 'card' | 'hit',
    timing: Timing,
    wave = 1,
  ) {
    const context = this.context
    if (this.muted || context?.state !== 'running' || !this.output) return
    if (url) {
      const decoded = await this.loadBuffer(url)
      if (decoded && !this.muted && context.state === 'running' && this.output) {
        try {
          const src = context.createBufferSource()
          src.buffer = decoded
          const gain = context.createGain()
          gain.gain.value = 0.42
          src.connect(gain).connect(this.output)
          src.onended = () => {
            src.disconnect()
            gain.disconnect()
          }
          src.start()
          return
        } catch {
          // Fall back silently to WebAudio synthesizer cue.
        }
      }
    }
    this.cue(kind, timing, wave)
  }

  async unlock() {
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.output = this.context.createGain()
        this.output.gain.value = this.muted ? 0 : 1
        this.output.connect(this.context.destination)
      }
      if (this.context.state === 'suspended') await this.context.resume()
    } catch {
      // Playback remains available when the browser blocks audio.
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.output) this.output.gain.value = muted ? 0 : 1
  }

  cue(kind: 'swap' | 'match' | 'card' | 'hit', timing: Timing, wave = 1) {
    const context = this.context
    if (this.muted || context?.state !== 'running' || !this.output) return
    const note = context.createOscillator()
    const gain = context.createGain()
    const [from, to, length, level, voice] = {
      swap: [330, 510, 0.075, 0.047, 'sine'],
      match: [360, 720, 0.14, 0.079 * timing.audio.match_sfx_gain, 'triangle'],
      card: [240, 620, 0.25, 0.063, 'sine'],
      hit: [125, 52, 0.19, 0.13 * timing.audio.impact_sfx_gain, 'triangle'],
    }[kind] as [number, number, number, number, OscillatorType]
    const semitones = kind === 'match' ? Math.min(timing.audio.combo_pitch_max_semitones,
      (wave - 1) * timing.audio.combo_pitch_step_semitones) : 0
    const pitch = 2 ** (semitones / 12)
    const start = context.currentTime
    note.type = voice
    note.frequency.setValueAtTime(from * pitch, start)
    note.frequency.exponentialRampToValueAtTime(to * pitch, start + length)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), start + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    note.connect(gain).connect(this.output)
    note.start(start)
    note.stop(start + length)
    note.onended = () => { note.disconnect(); gain.disconnect() }
  }
}
