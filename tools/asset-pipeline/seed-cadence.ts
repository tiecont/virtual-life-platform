import type { PetVisualSpec } from '../../apps/pokiwar-web/src/scene/pet-rig';
import type { EventOf } from '../../apps/pokiwar-web/src/combat/wire';

type Strike = EventOf<'pet_action_started'>['action_kind'];

// Time scales only. Damage, contact count, turn order and the speed
// attribute used by simulation are owned by the combat engine.
export function seedCadence(spec: PetVisualSpec, kind: Strike, paired: boolean, wingChannel: boolean) {
  const weight = { wood: 0.96, metal: 1.04, fire: 0.92, water: 1.06, earth: 1.27 }[spec.element];
  const pace = Math.max(0.85, Math.min(1.18, 106 / (spec.speed ?? 106)));
  const heavy = spec.rig_archetype === 'walker' && spec.element === 'earth';
  const charged = kind === 'rage_skill' || kind === 'card_cast';
  // A heavy plant needs a longer load, a compact release and a long settle.
  // A flying channel draws air on the backstroke before the emission.
  const load = weight * pace * (heavy ? 1.26 : paired ? 0.91 : wingChannel && charged ? 1.09 : 1);
  const release = Math.sqrt(pace) * (heavy ? 1.08 : wingChannel ? 1.09 : paired ? 0.95 : weight);
  const recover = weight * Math.sqrt(pace) * (heavy ? 1.2 : wingChannel ? 1.04 : 1);
  const focus = Math.sqrt(load) * (wingChannel ? 0.97 : 1);
  const settle = Math.sqrt(recover) * (charged ? 1.12 : 1);
  // The markers already include the shoulder turn or wing lift. Keep the
  // opening compact for a close strike, but let a cast gather and sustain.
  // These ratios apply identically to solo and linked contacts.
  if (paired) {
    const cut = kind === 'sword_strike';
    return {
      focus: focus * (cut ? 0.65 : 0.94),
      load: load * (charged ? 1.06 : 0.86),
      release: release * (cut ? 0.88 : charged ? 0.83 : 0.7),
      recover: recover * (charged ? 0.88 : 0.74),
      settle: settle * (charged ? 1.55 : 0.65),
    };
  }
  if (wingChannel) {
    const dive = kind === 'sword_strike';
    return {
      focus: focus * (dive ? 0.78 : 1.16),
      load: load * (charged ? 1 : dive ? 0.76 : 0.81),
      release: release * (dive ? 0.59 : charged ? 0.86 : 0.79),
      recover: recover * (dive ? 0.68 : charged ? 0.91 : 0.78),
      settle: settle * (charged ? 1.7 : 1),
    };
  }
  return { load, release, recover, focus, settle };
}
