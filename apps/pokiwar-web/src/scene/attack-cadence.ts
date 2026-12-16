import type { PetVisualSpec } from './pet-rig'
import type { EventOf } from '../combat/wire'
import {studio} from '../studio-config'

export function attackCadence(spec:PetVisualSpec,kind:EventOf<'pet_action_started'>['action_kind']){
  return studio.profiles[spec.id][kind]
}

// Spread root travel across the available poses. Keep the original
// anticipation and contact markers, with zero speed at either end.
export function glide(t: number, finish: number) {
  const u = Math.max(0, Math.min(1, t/finish))
  return u*u*(3-2*u)
}
