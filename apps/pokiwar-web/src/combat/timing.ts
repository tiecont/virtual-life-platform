import type { EventOf } from './wire'
import defaults from '../../../../specs/pokiwar/animation-timing.json'

export type Timing = typeof defaults
export type TimingGroup = { [K in keyof Timing]: Timing[K] extends Record<string, unknown> ? K : never }[keyof Timing]
export const freshTiming = (): Timing => structuredClone(defaults)
export const SPEEDS = defaults.playback.speed_presets
export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

type Strike = EventOf<'pet_action_started'>['action_kind']
export interface ChainBeat {
  previous?: Strike
  next?: Strike
  index: number
}

export interface Playback {
  chain?: ChainBeat
  settings: Timing
  ms(duration: number): number
  hitStop(duration: number): number
}

export function playback(settings: Timing, speed: number): Playback {
  const snapshot = structuredClone(settings)
  return {
    settings: snapshot,
    ms: (duration) => duration / speed,
    hitStop: (duration) => duration / (1 + (speed - 1) * snapshot.playback.hit_stop_speed_scale),
  }
}
