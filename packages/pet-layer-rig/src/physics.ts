import type { RigLayer } from './schema';

export const PET_POSES = ['idle', 'attack', 'cast', 'hit', 'faint'] as const;
export type PetPose = typeof PET_POSES[number];

type Spring = { position: number; speed: number };
type Impulse = Partial<{ lift: number; lean: number; sway: number }>;

export interface PetRigPhysics {
  time: number;
  poseTime: number;
  pose: PetPose;
  lift: Spring;
  lean: Spring;
  sway: Spring;
}

export function createPetRigPhysics(): PetRigPhysics {
  const resting = (): Spring => ({ position: 0, speed: 0 });
  return { time: 0, poseTime: 0, pose: 'idle', lift: resting(), lean: resting(), sway: resting() };
}

const POSE_RESPONSE: Record<PetPose, { lift: number; lean: number; sway: number; kick: Impulse }> = {
  idle: { lift: 0, lean: 0, sway: 0, kick: {} },
  attack: { lift: 0, lean: 0, sway: 0, kick: { lift: -2, lean: 5, sway: 5 } },
  cast: { lift: -0.7, lean: -0.18, sway: 0.45, kick: { lift: -3, sway: 3 } },
  hit: { lift: 0.15, lean: -0.28, sway: -0.2, kick: { lift: -1, lean: -7, sway: -7 } },
  faint: { lift: 1, lean: -0.9, sway: -0.45, kick: { lift: 2, lean: -3 } },
};

function clamp(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
}

function advanceSpring(previous: Spring, rest: number, kick: number, dt: number) {
  const steps = Math.max(1, Math.ceil(dt * 120));
  const delta = dt / steps;
  let { position, speed } = previous;
  speed += clamp(kick, -12, 12);
  for (let i = 0; i < steps; i++) {
    speed += (106 * (rest - position) - 15 * speed) * delta;
    position += speed * delta;
  }
  return { position, speed };
}

export function stepPetRigPhysics(dt: number, state: PetRigPhysics, pose: PetPose, impulse: Impulse = {}): PetRigPhysics {
  const elapsed = clamp(dt, 0, 0.1);
  const motion = POSE_RESPONSE[pose];
  const changed = state.pose !== pose;
  const kick = changed ? motion.kick : {};
  return {
    time: (state.time + elapsed) % 3600,
    poseTime: changed ? elapsed : state.poseTime + elapsed,
    pose,
    lift: advanceSpring(state.lift, motion.lift, (kick.lift ?? 0) + (impulse.lift ?? 0), elapsed),
    lean: advanceSpring(state.lean, motion.lean, (kick.lean ?? 0) + (impulse.lean ?? 0), elapsed),
    sway: advanceSpring(state.sway, motion.sway, (kick.sway ?? 0) + (impulse.sway ?? 0), elapsed),
  };
}

export function layerMotion(state: PetRigPhysics, layer: RigLayer) {
  const { role, physicsWeight: weight } = layer;
  const faint = state.pose === 'faint';
  const hit = state.pose === 'hit';
  const breath = faint ? 0 : Math.sin(state.time * 2.7);
  const headBreath = faint ? 0 : Math.sin(state.time * 2.7 - 0.55);
  const flapPhase = state.time * (state.pose === 'cast' ? 14 : 8);
  const flap = !faint && (role === 'wing_l' || role === 'wing_r')
    ? Math.sin(flapPhase + (role === 'wing_r' ? 0.35 : 0)) * (role === 'wing_l' ? -1 : 1) * 0.23
    : 0;
  const tail = !faint && role === 'tail' ? Math.sin(state.time * 4.5 - 1.1) * 0.16 : 0;
  const headNod = !faint && (role === 'head' || role === 'eyes_closed')
    ? Math.sin(state.time * 2.7 - 0.85) * 0.045
    : 0;
  const aura = !faint && role === 'back_aura' ? Math.sin(state.time * 3.3) * 6 : 0;
  const frontFxBob = !faint && role === 'front_fx' ? Math.sin(state.time * 3.9 - 0.9) * 4 : 0;
  const frontFxSway = !faint && role === 'front_fx' ? Math.cos(state.time * 2.6 - 0.4) * 0.09 : 0;
  const sway = state.sway.position;
  const leans = role === 'head' || role === 'eyes_closed';
  const blinks = !faint && !hit && (state.time % 3.8 > 3.63);
  const yWave = role === 'head' || role === 'eyes_closed' ? headBreath : breath;
  return {
    x: layer.offset.x + (layer.swayAxis === 'x' ? sway * weight * 12 : 0),
    y: layer.offset.y + (state.lift.position * 15 + yWave * 2) * weight +
      (layer.swayAxis === 'y' ? (aura + sway * 8) * weight : 0) +
      frontFxBob * weight,
    rotation: (flap + tail + headNod + frontFxSway + (leans ? state.lean.position * 0.26 : 0) +
      (layer.swayAxis === 'rotation' ? sway * 0.26 : 0)) * weight,
    scaleX: layer.scale,
    scaleY: layer.scale * (role === 'body' ? 1 + breath * weight * 0.02 : 1),
    alpha: role === 'back_aura' ? 0.72 + breath * 0.15 : role === 'front_fx' ? 0.88 + Math.sin(state.time * 4.2) * 0.12 : 1,
    visible: layer.visible && (role !== 'eyes_closed' || faint || hit || blinks),
  };
}
