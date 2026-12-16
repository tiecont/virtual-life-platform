import type { PetVisualSpec } from './pet-rig'
import type { EventOf } from '../combat/wire'

type Strike = EventOf<'pet_action_started'>['action_kind']

// Time scales only. Damage, contact count, turn order and the speed
// attribute used by simulation are owned by the combat engine.
export function attackCadence(spec: PetVisualSpec, kind: Strike, paired: boolean, wingChannel: boolean) {
  const weight = { wood: .96, metal: 1.04, fire: .92, water: 1.06, earth: 1.27 }[spec.element]
  const pace = Math.max(.85, Math.min(1.18, 106 / (spec.speed ?? 106)))
  const heavy = spec.rig_archetype === 'walker' && spec.element === 'earth'
  const charged = kind === 'rage_skill' || kind === 'card_cast'
  // A heavy plant needs a longer load, a compact release and a long settle.
  // A flying channel draws air on the backstroke before the emission.
  const load = weight * pace * (heavy ? 1.26 : paired ? .91 : wingChannel && charged ? 1.09 : 1)
  const release = Math.sqrt(pace) * (heavy ? 1.08 : wingChannel ? 1.09 : paired ? .95 : weight)
  const recover = weight * Math.sqrt(pace) * (heavy ? 1.2 : wingChannel ? 1.04 : 1)
  const focus = Math.sqrt(load) * (wingChannel ? .97 : 1)
  const settle = Math.sqrt(recover) * (charged ? 1.12 : 1)
  // The markers already include the shoulder turn or wing lift. Keep the
  // opening compact for a close strike, but let a cast gather and sustain.
  // These ratios apply identically to solo and linked contacts.
  if (paired) {
    const cut = kind === 'sword_strike'
    return {
      focus: focus * (cut ? .65 : .94),
      load: load * (charged ? 1.06 : .86),
      release: release * (cut ? .88 : charged ? .83 : .70),
      recover: recover * (charged ? .88 : .74),
      settle: settle * (charged ? 1.55 : .65),
    }
  }
  if (wingChannel) {
    const dive = kind === 'sword_strike'
    return {
      focus: focus * (dive ? .78 : 1.16),
      load: load * (charged ? 1 : dive ? .76 : .81),
      release: release * (dive ? .59 : charged ? .86 : .79),
      recover: recover * (dive ? .68 : charged ? .91 : .78),
      settle: settle * (charged ? 1.7 : 1),
    }
  }
  return { load, release, recover, focus, settle }
}

// Spread root travel across the available poses. Keep the original
// anticipation and contact markers, with zero speed at either end.
export function glide(t: number, finish: number) {
  const u = Math.max(0, Math.min(1, t/finish))
  return u*u*(3-2*u)
}
