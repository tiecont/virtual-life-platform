import type { MotionClip, MotionCue, MotionPiece, Performance } from '@aetheria/pet-layer-rig'
import { getRankIndex, type PetForm, type PetRank } from '../combat/catalog'
import type {
  BespokePetEntry,
  BespokeStance,
  DetachedPartBehavior,
  DetachedPartSpec,
} from '../combat/bespoke-registry'
import {
  MAX_SATELLITE_BONES,
  SAT_SCAN_SIZE,
  detectDetachedSatelliteMasks,
  getPerformanceBespokeMeta,
  isCompiledPerformance,
  markCompiledPerformance,
  type DetachedSatelliteMasks,
  type PerformanceBespokeMeta,
} from './skinned-pet-mesh'

export {
  MAX_SATELLITE_BONES,
  SAT_SCAN_SIZE,
  detectDetachedSatelliteMasks,
  getPerformanceBespokeMeta,
  isCompiledPerformance,
  markCompiledPerformance,
  type DetachedSatelliteMasks,
  type PerformanceBespokeMeta,
}

const CANVAS = 512
const RAD = Math.PI / 180

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const clamp512 = (v: number) => clamp(v, 0, CANVAS)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothStep = (t: number) => {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}

function fnv1a(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function deterministicHex64(seedText: string): string {
  const parts: string[] = []
  for (let i = 0; i < 8; i++) {
    parts.push(fnv1a(`${seedText}#${i}`).toString(16).padStart(8, '0'))
  }
  return parts.join('')
}

function makeQuadBox(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
  const a = clamp512(Math.min(x0, x1))
  const b = clamp512(Math.min(y0, y1))
  const c = clamp512(Math.max(x0, x1))
  const d = clamp512(Math.max(y0, y1))
  return [a, b, Math.max(a + 14, c), Math.max(b + 14, d)]
}

function boxToPiece(
  name: string,
  role: 'body' | 'head',
  pivot: [number, number],
  box: [number, number, number, number],
): MotionPiece {
  const [x0, y0, x1, y1] = box
  const [px, py] = pivot
  return {
    name,
    role,
    vertices: [x0 - px, y0 - py, x1 - px, y0 - py, x1 - px, y1 - py, x0 - px, y1 - py],
    uv: [x0, y0, x1, y0, x1, y1, x0, y1],
    triangles: [0, 1, 2, 0, 2, 3],
  }
}

interface StanceProfile {
  airborne: boolean
  strikeKind: 'dash' | 'wave' | 'field' | 'body'
  castKind: 'dash' | 'wave' | 'field' | 'body'
  rageKind: 'dash' | 'wave' | 'field' | 'body'
  ultKind: 'dash' | 'wave' | 'field' | 'body'
  useClaw?: boolean
  useOffhand?: boolean
  useWing?: boolean
  spineMul: number
  wingMul: number
  tailMul: number
  legMul: number
}

const STANCE_PROFILES: Record<BespokeStance, StanceProfile> = {
  biped_blade: {
    airborne: false, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'dash',
    useOffhand: true, spineMul: 1.08, wingMul: 0.55, tailMul: 0.9, legMul: 1.0,
  },
  biped_polearm: {
    airborne: false, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'dash',
    spineMul: 1.0, wingMul: 0.6, tailMul: 0.95, legMul: 1.05,
  },
  biped_staff_mage: {
    airborne: false, strikeKind: 'wave', castKind: 'wave', rageKind: 'wave', ultKind: 'wave',
    useOffhand: true, spineMul: 0.9, wingMul: 0.85, tailMul: 0.85, legMul: 0.75,
  },
  biped_brawler: {
    airborne: false, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'dash',
    useClaw: true, useOffhand: true, spineMul: 1.15, wingMul: 0.5, tailMul: 0.9, legMul: 1.15,
  },
  quadruped_pounce: {
    airborne: false, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'dash',
    useClaw: true, spineMul: 1.12, wingMul: 0.5, tailMul: 1.25, legMul: 1.2,
  },
  quadruped_colossus: {
    airborne: false, strikeKind: 'field', castKind: 'field', rageKind: 'field', ultKind: 'field',
    useClaw: true, spineMul: 0.82, wingMul: 0.4, tailMul: 0.65, legMul: 0.85,
  },
  quadruped_gallop: {
    airborne: false, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'dash',
    spineMul: 1.08, wingMul: 0.7, tailMul: 1.2, legMul: 1.25,
  },
  winged_predator: {
    airborne: true, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'wave',
    useWing: true, useClaw: true, spineMul: 1.05, wingMul: 1.35, tailMul: 1.15, legMul: 0.8,
  },
  winged_seraph: {
    airborne: true, strikeKind: 'wave', castKind: 'wave', rageKind: 'wave', ultKind: 'wave',
    useWing: true, useOffhand: true, spineMul: 0.92, wingMul: 1.4, tailMul: 0.85, legMul: 0.65,
  },
  floating_spirit: {
    airborne: true, strikeKind: 'wave', castKind: 'wave', rageKind: 'wave', ultKind: 'wave',
    useOffhand: true, spineMul: 0.95, wingMul: 1.0, tailMul: 1.2, legMul: 0.55,
  },
  floating_construct: {
    airborne: true, strikeKind: 'wave', castKind: 'wave', rageKind: 'wave', ultKind: 'wave',
    useOffhand: true, spineMul: 0.85, wingMul: 0.95, tailMul: 0.8, legMul: 0.5,
  },
  serpentine_siren: {
    airborne: true, strikeKind: 'wave', castKind: 'wave', rageKind: 'wave', ultKind: 'wave',
    useWing: true, spineMul: 1.18, wingMul: 1.05, tailMul: 1.35, legMul: 0.5,
  },
  rider_cavalry: {
    airborne: false, strikeKind: 'dash', castKind: 'wave', rageKind: 'dash', ultKind: 'dash',
    spineMul: 1.05, wingMul: 0.65, tailMul: 1.1, legMul: 1.2,
  },
  companion_summoner: {
    airborne: false, strikeKind: 'wave', castKind: 'wave', rageKind: 'wave', ultKind: 'wave',
    useOffhand: true, spineMul: 0.95, wingMul: 0.8, tailMul: 0.95, legMul: 0.85,
  },
}

interface BespokePoseKey {
  f: number
  approach?: number
  dx?: number
  dy?: number
  spine?: number
  head?: number
  weapon?: number
  wing?: number
  tail?: number
  leadLeg?: number
  rearLeg?: number
  scaleY?: number
  satPhase?: number
  satFire?: number
}

interface BespokeClipSpec {
  title: string
  kind: 'body' | 'dash' | 'wave' | 'field'
  wind: number
  release: number
  contact: number
  gap: number
  keys: BespokePoseKey[]
}

function sampleBespokeKeys(keys: BespokePoseKey[], frame: number): Required<BespokePoseKey> {
  let prev = keys[0]
  let next = keys[keys.length - 1]
  for (let i = 0; i < keys.length - 1; i++) {
    if (frame >= keys[i].f && frame <= keys[i + 1].f) {
      prev = keys[i]
      next = keys[i + 1]
      break
    }
  }
  const span = Math.max(1, next.f - prev.f)
  const u = smoothStep((frame - prev.f) / span)
  return {
    f: frame,
    approach: lerp(prev.approach ?? 0, next.approach ?? 0, u),
    dx: lerp(prev.dx ?? 0, next.dx ?? 0, u),
    dy: lerp(prev.dy ?? 0, next.dy ?? 0, u),
    spine: lerp(prev.spine ?? 0, next.spine ?? 0, u),
    head: lerp(prev.head ?? 0, next.head ?? 0, u),
    weapon: lerp(prev.weapon ?? 0, next.weapon ?? 0, u),
    wing: lerp(prev.wing ?? 0, next.wing ?? 0, u),
    tail: lerp(prev.tail ?? 0, next.tail ?? 0, u),
    leadLeg: lerp(prev.leadLeg ?? 0, next.leadLeg ?? 0, u),
    rearLeg: lerp(prev.rearLeg ?? 0, next.rearLeg ?? 0, u),
    scaleY: lerp(prev.scaleY ?? 1, next.scaleY ?? 1, u),
    satPhase: lerp(prev.satPhase ?? 0, next.satPhase ?? 0, u),
    satFire: lerp(prev.satFire ?? 0, next.satFire ?? 0, u),
  }
}

function bakePieceMatrix(
  spineOrigin: [number, number],
  pivot: [number, number],
  dx: number,
  dy: number,
  spineRad: number,
  localRad: number,
  scaleY: number,
  plantedWeight: number,
): [number, number, number, number, number, number] {
  const sx = spineOrigin[0]
  const sy = spineOrigin[1]
  const rx = pivot[0] - sx
  const ry = pivot[1] - sy
  const cs = Math.cos(spineRad)
  const ss = Math.sin(spineRad)
  const freeTx = sx + dx + rx * cs - ry * ss
  const freeTy = sy + dy + rx * ss + ry * cs
  const tx = lerp(freeTx, pivot[0] + dx * 0.15, plantedWeight)
  const ty = lerp(freeTy, pivot[1], plantedWeight)
  const totalRad = spineRad * (1 - plantedWeight * 0.78) + localRad
  const ca = Math.cos(totalRad)
  const sa = Math.sin(totalRad)
  return [ca, sa, -sa * scaleY, ca * scaleY, tx, ty]
}

function bakeSatelliteMatrix(
  part: DetachedPartSpec,
  pivot: [number, number],
  spineOrigin: [number, number],
  bodyDx: number,
  bodyDy: number,
  spineRad: number,
  satPhase: number,
  satFire: number,
  dir: 1 | -1,
  cue: MotionCue,
): [number, number, number, number, number, number] {
  const phase = (part.phaseOffset ?? 0) + satPhase * Math.PI * 2
  const behavior: DetachedPartBehavior = part.behavior
  let offX = 0
  let offY = 0
  let rotDeg = 0
  let scale = 1

  const isAttackCue =
    cue === 'sword_strike' ||
    cue === 'elemental_cast' ||
    cue === 'rage_skill' ||
    cue === 'card_cast'

  switch (behavior) {
    case 'orbit_cannon': {
      // Aims forward during windup/release, then visibly recoils backward on fire!
      const recoil = satFire > 0 ? Math.sin(Math.min(1, satFire) * Math.PI) : 0
      const aimForward = isAttackCue ? Math.max(0, 1 - Math.abs(satFire - 0.35) * 2.2) : 0
      offX = dir * (aimForward * 6.5 - recoil * 7.5 + Math.cos(phase) * 2.4)
      offY = Math.sin(phase) * 4.2 - recoil * 2.6
      rotDeg = dir * (aimForward * 5.5 - recoil * 9.5 + Math.sin(phase) * 2.8)
      scale = 1 + recoil * 0.05
      break
    }
    case 'hover_companion': {
      // Bobs out of phase in idle and lunges forward during strikes!
      const lunge = isAttackCue ? Math.sin(clamp(satFire, 0, 1) * Math.PI) : 0
      offX = dir * (lunge * 8.2 + Math.sin(phase * 0.85) * 3.0)
      offY = Math.sin(phase) * 5.8 - lunge * 4.5
      rotDeg = dir * (lunge * 8.5 + Math.cos(phase) * 4.5)
      scale = 1 + lunge * 0.04
      break
    }
    case 'orbit_sigils': {
      // Elliptical orbit in idle; locks forward and pulses on cast/fire!
      const lock = isAttackCue ? Math.sin(clamp(satFire, 0, 1) * Math.PI) : 0
      offX = Math.cos(phase) * (5.2 * (1 - lock * 0.5)) + dir * lock * 5.6
      offY = Math.sin(phase) * (4.2 * (1 - lock * 0.35)) - lock * 3.0
      rotDeg = dir * (Math.sin(phase) * 7.5 + lock * 10.5)
      scale = 1 + lock * 0.06
      break
    }
    case 'floating_mantle': {
      // Billows smoothly behind torso and flares wide during cast/ascension!
      const flare = isAttackCue ? Math.sin(clamp(satFire, 0, 1) * Math.PI) : 0
      offX = -dir * (flare * 4.8) + Math.sin(phase) * 2.6
      offY = Math.cos(phase) * 4.6 - flare * 5.2
      rotDeg = -dir * (flare * 7.5 + Math.sin(phase) * 5.0)
      scale = 1 + flare * 0.045
      break
    }
  }

  // Inherit full spine transform smoothly so satellite stays coherent with torso lean
  // while adding independent local orbit, hover, aim, and fire-recoil motion.
  const sx = spineOrigin[0]
  const sy = spineOrigin[1]
  const rx = pivot[0] - sx
  const ry = pivot[1] - sy
  const cs = Math.cos(spineRad)
  const ss = Math.sin(spineRad)
  const tx = sx + bodyDx + rx * cs - ry * ss + offX
  const ty = sy + bodyDy + rx * ss + ry * cs + offY
  const totalRad = spineRad + rotDeg * RAD
  const ca = Math.cos(totalRad) * scale
  const sa = Math.sin(totalRad) * scale
  return [ca, sa, -sa, ca, tx, ty]
}

function bakeBespokeClip(
  cue: MotionCue,
  spec: BespokeClipSpec,
  basePivots: [number, number][],
  satParts: readonly DetachedPartSpec[],
  satPivots: [number, number][],
  spineOrigin: [number, number],
  grounded: boolean,
  dir: 1 | -1,
): MotionClip {
  const totalFrames = spec.keys[spec.keys.length - 1].f + 1
  const frames: number[][] = []
  for (let f = 0; f < totalFrames; f++) {
    const p = sampleBespokeKeys(spec.keys, f)
    const approach = spec.kind === 'dash' ? clamp(p.approach, 0, 1) : 0
    const dx = p.dx * dir
    const dy = p.dy
    const spineRad = p.spine * dir * RAD
    const airborneNow = !grounded || Math.abs(dy) > 6 || approach > 0.12
    const legPlant = airborneNow ? 0 : Math.max(0, 0.32 - Math.abs(spineRad) * 0.7)

    const row: number[] = [Number(approach.toFixed(4))]
    const localRads = [
      p.rearLeg * 0.42 * dir * RAD, // 0: rearLeg
      p.leadLeg * 0.42 * dir * RAD, // 1: leadLeg
      p.tail * 0.48 * dir * RAD, // 2: tail
      p.wing * 0.46 * dir * RAD, // 3: wing
      0, // 4: torso
      p.head * 0.46 * dir * RAD, // 5: head
      p.weapon * 0.48 * dir * RAD, // 6: weaponArm
    ]
    for (let i = 0; i < basePivots.length; i++) {
      const planted = i <= 1 ? legPlant : 0
      const m = bakePieceMatrix(
        spineOrigin,
        basePivots[i],
        dx,
        dy,
        spineRad,
        localRads[i],
        p.scaleY,
        planted,
      )
      for (const n of m) row.push(Number(n.toFixed(4)))
    }
    for (let s = 0; s < satParts.length; s++) {
      const sm = bakeSatelliteMatrix(
        satParts[s],
        satPivots[s],
        spineOrigin,
        dx,
        dy,
        spineRad,
        p.satPhase,
        p.satFire,
        dir,
        cue,
      )
      for (const n of sm) row.push(Number(n.toFixed(4)))
    }
    frames.push(row)
  }
  return {
    title: spec.title,
    kind: spec.kind,
    wind: spec.wind,
    release: spec.release,
    contact: spec.contact,
    gap: clamp(Math.round(spec.gap), 100, 480),
    frames,
  }
}

/**
 * Compiles a bespoke 8-clip, 30-FPS `Performance` directly from a Pet's visually-audited
 * `BespokePetEntry` anchors, motion personality, and up to 3 detached satellite parts (`sat0..sat2`).
 * Zero Pet-ID branching (SOP v3.3 Rule 7).
 */
export function compileBespokePerformance(
  entry: BespokePetEntry,
  nativeFacing: 'left' | 'right' = 'right',
  rigArchetype: 'walker' | 'flyer' = 'walker',
  rank: PetRank = 'B',
  form: PetForm = entry.formIndex ?? 2,
  texKey = 'headless',
): Performance {
  const rig = entry.rig
  const stanceProfile = STANCE_PROFILES[rig.stance] ?? STANCE_PROFILES.biped_blade
  const dir: 1 | -1 =
    rig.facingInArt === 'left'
      ? -1
      : rig.facingInArt === 'right'
        ? 1
        : nativeFacing === 'left'
          ? -1
          : 1
  const grounded = !stanceProfile.airborne && rigArchetype !== 'flyer'
  const formAmp = form === 3 ? 1.08 : form === 2 ? 1.0 : 0.91
  const rankAmp = 0.94 + (getRankIndex(rank) / 10) * 0.16
  const tierAmp = clamp(formAmp * rankAmp, 0.86, 1.18)

  // Convert normalized [0..1] anchors to 512x512 rig canvas coordinates.
  const px = (pt: [number, number]): [number, number] => [
    clamp512(pt[0] * CANVAS),
    clamp512(pt[1] * CANVAS),
  ]

  const headPivot = px(rig.headAnchor)
  const torsoPivot = px(rig.chestCore)
  const weaponGrip = px(rig.weaponGrip)
  const weaponTip = px(rig.weaponTip)
  const castEmitter = px(rig.castEmitter)
  const tailTip: [number, number] = rig.tailTip
    ? px(rig.tailTip)
    : [clamp512(torsoPivot[0] - dir * 110), clamp512(torsoPivot[1] + 45)]
  const wingLeftTip: [number, number] = rig.wingLeftTip
    ? px(rig.wingLeftTip)
    : [clamp512(torsoPivot[0] - dir * 110), clamp512(torsoPivot[1] - 85)]
  const wingRightTip: [number, number] | undefined = rig.wingRightTip
    ? px(rig.wingRightTip)
    : undefined

  const wingPivot: [number, number] = [
    clamp512(lerp(torsoPivot[0], wingLeftTip[0], 0.35)),
    clamp512(lerp(torsoPivot[1], wingLeftTip[1], 0.35)),
  ]
  const tailPivot: [number, number] = [
    clamp512(lerp(torsoPivot[0], tailTip[0], 0.35)),
    clamp512(lerp(torsoPivot[1], tailTip[1], 0.35)),
  ]
  const soleY = clamp512(grounded ? Math.max(torsoPivot[1] + 120, 448) : torsoPivot[1] + 135)
  const hipY = clamp512(lerp(torsoPivot[1], soleY, 0.45))
  const rearLegPivot: [number, number] = [clamp512(torsoPivot[0] - dir * 48), hipY]
  const leadLegPivot: [number, number] = [clamp512(torsoPivot[0] + dir * 48), hipY]

  const headBox = makeQuadBox(headPivot[0] - 72, headPivot[1] - 92, headPivot[0] + 72, headPivot[1] + 34)
  const torsoBox = makeQuadBox(torsoPivot[0] - 78, torsoPivot[1] - 68, torsoPivot[0] + 78, torsoPivot[1] + 76)
  const weaponBox = makeQuadBox(
    Math.min(weaponGrip[0], weaponTip[0]) - 26,
    Math.min(weaponGrip[1], weaponTip[1]) - 30,
    Math.max(weaponGrip[0], weaponTip[0]) + 26,
    Math.max(weaponGrip[1], weaponTip[1]) + 30,
  )
  const wingBox = makeQuadBox(
    Math.min(wingPivot[0], wingLeftTip[0]) - 24,
    Math.min(wingPivot[1], wingLeftTip[1]) - 24,
    Math.max(wingPivot[0], wingLeftTip[0]) + 24,
    Math.max(wingPivot[1], wingLeftTip[1]) + 24,
  )
  const tailBox = makeQuadBox(
    Math.min(tailPivot[0], tailTip[0]) - 24,
    Math.min(tailPivot[1], tailTip[1]) - 24,
    Math.max(tailPivot[0], tailTip[0]) + 24,
    Math.max(tailPivot[1], tailTip[1]) + 24,
  )
  const rearLegBox = makeQuadBox(rearLegPivot[0] - 44, hipY - 12, torsoPivot[0] - 8, soleY)
  const leadLegBox = makeQuadBox(torsoPivot[0] + 8, hipY - 12, leadLegPivot[0] + 44, soleY)

  const satParts = (rig.detachedParts ?? []).slice(0, MAX_SATELLITE_BONES)
  const satPivots: [number, number][] = satParts.map((part) => px(part.anchor))

  const pieces: MotionPiece[] = [
    boxToPiece('rearLeg', 'body', rearLegPivot, rearLegBox),
    boxToPiece('leadLeg', 'body', leadLegPivot, leadLegBox),
    boxToPiece('tail', 'body', tailPivot, tailBox),
    boxToPiece('wing', 'body', wingPivot, wingBox),
    boxToPiece('torso', 'body', torsoPivot, torsoBox),
    boxToPiece('head', 'head', headPivot, headBox),
    boxToPiece('weaponArm', 'body', weaponGrip, weaponBox),
  ]

  for (let s = 0; s < satParts.length; s++) {
    const part = satParts[s]
    const satBox = makeQuadBox(
      part.box[0] * CANVAS,
      part.box[1] * CANVAS,
      part.box[2] * CANVAS,
      part.box[3] * CANVAS,
    )
    pieces.push(boxToPiece(`sat${s}`, 'body', satPivots[s], satBox))
  }

  const basePivots: [number, number][] = [
    rearLegPivot,
    leadLegPivot,
    tailPivot,
    wingPivot,
    torsoPivot,
    headPivot,
    weaponGrip,
  ]

  // Motion parameters from the Pet's visually audited rig spec
  const idleHover = clamp(rig.idleHoverPx, 1.5, 22)
  const idleFrames = clamp(Math.round(30 / Math.max(0.35, rig.idleBreathHz)), 32, 96)
  const windLean = clamp(rig.windupLeanDeg, -28, 28) || -14
  const strikeArc = clamp(rig.strikeArcDeg, -45, 45) || 26
  const leapH = clamp(rig.leapHeightPx, 4, 62)
  const gap = clamp(Math.round(rig.dashGapPx), 100, 480)
  const weaponSwing = clamp(rig.weaponSpinDeg * 0.16, -34, 34) || 26
  const sm = Math.min(1.12, stanceProfile.spineMul * tierAmp)
  const wm = Math.min(1.12, stanceProfile.wingMul * tierAmp)
  const tm = Math.min(1.12, stanceProfile.tailMul * tierAmp)
  const lm = Math.min(1.12, stanceProfile.legMul)

  const q1 = Math.max(2, Math.round(idleFrames * 0.25))
  const q2 = Math.max(q1 + 2, Math.round(idleFrames * 0.5))
  const q3 = Math.max(q2 + 2, Math.round(idleFrames * 0.75))

  const idleSpec: BespokeClipSpec = {
    title: 'Thế Chờ',
    kind: 'body',
    wind: 0,
    release: 0,
    contact: idleFrames,
    gap,
    keys: [
      { f: 0, dx: 0, dy: 0, spine: 0, head: 0, weapon: 0, wing: 0, tail: 0, leadLeg: 0, rearLeg: 0, scaleY: 1, satPhase: 0, satFire: 0 },
      {
        f: q1,
        dx: 1.5,
        dy: -idleHover,
        spine: -2.8 * sm,
        head: 2.2,
        weapon: -5.5,
        wing: -11 * wm,
        tail: 10 * tm,
        leadLeg: grounded ? 0 : 6 * lm,
        rearLeg: grounded ? 0 : -5 * lm,
        scaleY: 1.02,
        satPhase: 0.25,
        satFire: 0,
      },
      {
        f: q2,
        dx: 0,
        dy: idleHover * 0.45,
        spine: 2.1 * sm,
        head: -1.8,
        weapon: 4.5,
        wing: 9 * wm,
        tail: -9 * tm,
        leadLeg: grounded ? 0 : -4 * lm,
        rearLeg: grounded ? 0 : 4 * lm,
        scaleY: 0.985,
        satPhase: 0.5,
        satFire: 0,
      },
      {
        f: q3,
        dx: -1.3,
        dy: -idleHover * 0.62,
        spine: -1.8 * sm,
        head: 1.5,
        weapon: -3.5,
        wing: -7 * wm,
        tail: 7 * tm,
        leadLeg: grounded ? 0 : 4 * lm,
        rearLeg: grounded ? 0 : -3 * lm,
        scaleY: 1.012,
        satPhase: 0.75,
        satFire: 0,
      },
      { f: idleFrames, dx: 0, dy: 0, spine: 0, head: 0, weapon: 0, wing: 0, tail: 0, leadLeg: 0, rearLeg: 0, scaleY: 1, satPhase: 1, satFire: 0 },
    ],
  }

  const strikeSpec: BespokeClipSpec = {
    title: 'Đòn Cơ Bản',
    kind: stanceProfile.strikeKind,
    wind: 6,
    release: 9,
    contact: 13,
    gap,
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      {
        f: 6,
        approach: 0,
        dx: -8 * tierAmp,
        dy: grounded ? 12 * tierAmp : -leapH * 0.35,
        spine: -Math.abs(windLean) * sm,
        head: Math.abs(windLean) * 0.45,
        weapon: -Math.abs(weaponSwing) * 0.9,
        wing: -16 * wm,
        tail: -14 * tm,
        leadLeg: -10 * lm,
        rearLeg: 12 * lm,
        scaleY: 0.96,
        satPhase: 0.15,
        satFire: 0.15,
      },
      {
        f: 9,
        approach: stanceProfile.strikeKind === 'dash' ? 0.5 : 0,
        dx: 8 * tierAmp,
        dy: -leapH * 0.55,
        spine: Math.abs(strikeArc) * 0.35 * sm,
        head: -4,
        weapon: -Math.abs(weaponSwing) * 0.3,
        wing: 14 * wm,
        tail: 10 * tm,
        leadLeg: 14 * lm,
        rearLeg: -12 * lm,
        scaleY: 1.04,
        satPhase: 0.35,
        satFire: 0.55,
      },
      {
        f: 13,
        approach: stanceProfile.strikeKind === 'dash' ? 1 : 0,
        dx: 16 * tierAmp,
        dy: stanceProfile.strikeKind === 'field' ? 10 : -leapH * 0.25,
        spine: Math.abs(strikeArc) * 0.78 * sm,
        head: -Math.abs(strikeArc) * 0.28,
        weapon: Math.abs(weaponSwing) * 1.05,
        wing: 20 * wm,
        tail: 18 * tm,
        leadLeg: 12 * lm,
        rearLeg: -16 * lm,
        scaleY: 0.97,
        satPhase: 0.58,
        satFire: 1.0,
      },
      {
        f: 18,
        approach: stanceProfile.strikeKind === 'dash' ? 1 : 0,
        dx: 8,
        dy: 3,
        spine: Math.abs(strikeArc) * 0.4,
        head: -3,
        weapon: Math.abs(weaponSwing) * 0.55,
        wing: 8 * wm,
        tail: 8 * tm,
        leadLeg: 5,
        rearLeg: -5,
        scaleY: 1,
        satPhase: 0.8,
        satFire: 0.35,
      },
      { f: 27, approach: stanceProfile.strikeKind === 'dash' ? 1 : 0, satPhase: 1, satFire: 0 },
    ],
  }

  const castSpec: BespokeClipSpec = {
    title: 'Chiêu Nguyên Tố',
    kind: stanceProfile.castKind,
    wind: 8,
    release: 12,
    contact: 16,
    gap: Math.min(480, gap + 14),
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      {
        f: 8,
        approach: 0,
        dx: -10 * tierAmp,
        dy: -leapH * 0.62,
        spine: -Math.abs(windLean) * 0.95 * sm,
        head: -9,
        weapon: -Math.abs(weaponSwing) * 0.85,
        wing: -22 * wm,
        tail: -16 * tm,
        leadLeg: -10 * lm,
        rearLeg: 10 * lm,
        scaleY: 1.04,
        satPhase: 0.2,
        satFire: 0.2,
      },
      {
        f: 12,
        approach: stanceProfile.castKind === 'dash' ? 0.62 : 0,
        dx: 6 * tierAmp,
        dy: -leapH * 0.35,
        spine: Math.abs(strikeArc) * 0.45 * sm,
        head: 4,
        weapon: 10,
        wing: 18 * wm,
        tail: 14 * tm,
        leadLeg: 10 * lm,
        rearLeg: -10 * lm,
        scaleY: 1.02,
        satPhase: 0.45,
        satFire: 0.65,
      },
      {
        f: 16,
        approach: stanceProfile.castKind === 'dash' ? 1 : 0,
        dx: 14 * tierAmp,
        dy: stanceProfile.castKind === 'field' ? 10 : -4,
        spine: Math.abs(strikeArc) * 0.72 * sm,
        head: -6,
        weapon: Math.abs(weaponSwing) * 0.95,
        wing: 24 * wm,
        tail: 20 * tm,
        leadLeg: 12 * lm,
        rearLeg: -14 * lm,
        scaleY: 0.98,
        satPhase: 0.68,
        satFire: 1.0,
      },
      { f: 23, approach: stanceProfile.castKind === 'dash' ? 1 : 0, dx: 5, dy: 0, spine: 5, weapon: 10, wing: 8, tail: 8, satPhase: 0.85, satFire: 0.3 },
      { f: 31, approach: stanceProfile.castKind === 'dash' ? 1 : 0, satPhase: 1, satFire: 0 },
    ],
  }

  const rageSpec: BespokeClipSpec = {
    title: entry.gameplay.rageNameVi.slice(0, 72) || 'Kỹ Năng Nộ',
    kind: stanceProfile.rageKind,
    wind: 9,
    release: 14,
    contact: 19,
    gap: Math.max(100, gap - 6),
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      {
        f: 6,
        approach: 0,
        dx: -9 * tierAmp,
        dy: 11 * tierAmp,
        spine: -Math.abs(windLean) * sm,
        head: 7,
        weapon: -Math.abs(weaponSwing),
        wing: -22 * wm,
        tail: -18 * tm,
        leadLeg: -12 * lm,
        rearLeg: 12 * lm,
        scaleY: 0.94,
        satPhase: 0.16,
        satFire: 0.2,
      },
      {
        f: 9,
        approach: stanceProfile.rageKind === 'dash' ? 0.24 : 0,
        dx: -4 * tierAmp,
        dy: -leapH * 0.82,
        spine: 10 * sm,
        head: -8,
        weapon: 22,
        wing: 20 * wm,
        tail: 16 * tm,
        leadLeg: 12 * lm,
        rearLeg: -10 * lm,
        scaleY: 1.06,
        satPhase: 0.34,
        satFire: 0.6,
      },
      {
        f: 14,
        approach: stanceProfile.rageKind === 'dash' ? 0.72 : 0,
        dx: 8 * tierAmp,
        dy: -leapH * 0.58,
        spine: -10 * sm,
        head: -5,
        weapon: -Math.abs(weaponSwing) * 0.9,
        wing: -16 * wm,
        tail: -16 * tm,
        leadLeg: -10 * lm,
        rearLeg: 12 * lm,
        scaleY: 1.03,
        satPhase: 0.52,
        satFire: 0.4,
      },
      {
        f: 19,
        approach: stanceProfile.rageKind === 'dash' ? 1 : 0,
        dx: 17 * tierAmp,
        dy: stanceProfile.rageKind === 'field' ? 12 : -6,
        spine: Math.abs(strikeArc) * 0.82 * sm,
        head: -Math.abs(strikeArc) * 0.3,
        weapon: Math.abs(weaponSwing) * 0.95,
        wing: 20 * wm,
        tail: 17 * tm,
        leadLeg: 13 * lm,
        rearLeg: -14 * lm,
        scaleY: 0.97,
        satPhase: 0.72,
        satFire: 1.0,
      },
      { f: 26, approach: stanceProfile.rageKind === 'dash' ? 1 : 0, dx: 7, dy: 3, spine: 9, weapon: 16, wing: 10, tail: 10, satPhase: 0.88, satFire: 0.3 },
      { f: 36, approach: stanceProfile.rageKind === 'dash' ? 1 : 0, satPhase: 1, satFire: 0 },
    ],
  }

  const ultSpec: BespokeClipSpec = {
    title: entry.gameplay.ultimateCard?.nameVi.slice(0, 72) || 'Thẻ Tuyệt Kỹ',
    kind: stanceProfile.ultKind,
    wind: 12,
    release: 17,
    contact: 22,
    gap,
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      {
        f: 6,
        approach: 0,
        dx: -9 * tierAmp,
        dy: 13 * tierAmp,
        spine: -Math.abs(windLean) * 0.85 * sm,
        head: 9,
        weapon: -Math.abs(weaponSwing) * 0.8,
        wing: -22 * wm,
        tail: -18 * tm,
        leadLeg: -12 * lm,
        rearLeg: 12 * lm,
        scaleY: 0.93,
        satPhase: 0.15,
        satFire: 0.15,
      },
      {
        f: 12,
        approach: stanceProfile.ultKind === 'dash' ? 0.2 : 0,
        dx: -12 * tierAmp,
        dy: -Math.max(28, leapH * 0.95),
        spine: -Math.abs(windLean) * 1.0 * sm,
        head: -10,
        weapon: -Math.abs(weaponSwing) * 0.9,
        wing: -22 * wm,
        tail: -18 * tm,
        leadLeg: -11 * lm,
        rearLeg: -8 * lm,
        scaleY: 1.035,
        satPhase: 0.38,
        satFire: 0.45,
      },
      {
        f: 17,
        approach: stanceProfile.ultKind === 'dash' ? 0.68 : 0,
        dx: 5 * tierAmp,
        dy: -Math.max(18, leapH * 0.55),
        spine: Math.abs(strikeArc) * 0.45 * sm,
        head: -5,
        weapon: 14,
        wing: 22 * wm,
        tail: 16 * tm,
        leadLeg: 14 * lm,
        rearLeg: -14 * lm,
        scaleY: 1.04,
        satPhase: 0.58,
        satFire: 0.78,
      },
      {
        f: 22,
        approach: stanceProfile.ultKind === 'dash' ? 1 : 0,
        dx: 18 * tierAmp,
        dy: stanceProfile.ultKind === 'field' ? 14 : -8,
        spine: Math.abs(strikeArc) * 0.85 * sm,
        head: -Math.abs(strikeArc) * 0.3,
        weapon: Math.abs(weaponSwing) * 1.0,
        wing: 24 * wm,
        tail: 20 * tm,
        leadLeg: 14 * lm,
        rearLeg: -14 * lm,
        scaleY: 0.97,
        satPhase: 0.76,
        satFire: 1.0,
      },
      { f: 30, approach: stanceProfile.ultKind === 'dash' ? 1 : 0, dx: 9, dy: 2, spine: 10, weapon: 18, wing: 12, tail: 12, satPhase: 0.9, satFire: 0.32 },
      { f: 40, approach: stanceProfile.ultKind === 'dash' ? 1 : 0, satPhase: 1, satFire: 0 },
    ],
  }

  const guardSpec: BespokeClipSpec = {
    title: 'Phòng Thủ',
    kind: 'body',
    wind: 7,
    release: 10,
    contact: 14,
    gap,
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      { f: 7, dx: -4, dy: grounded ? 9 : -4, spine: -8, head: 5, weapon: 18, wing: 18 * wm, tail: -10 * tm, scaleY: 0.96, satPhase: 0.25, satFire: 0.3 },
      { f: 14, dx: 2, dy: grounded ? 5 : -8, spine: -4, head: -3, weapon: 22, wing: 24 * wm, tail: 10 * tm, scaleY: 1.02, satPhase: 0.55, satFire: 0.6 },
      { f: 22, dx: 0, dy: 2, spine: -2, weapon: 9, wing: 9 * wm, tail: 4, satPhase: 0.82, satFire: 0.2 },
      { f: 29, satPhase: 1, satFire: 0 },
    ],
  }

  const hitSpec: BespokeClipSpec = {
    title: 'Trúng Đòn',
    kind: 'body',
    wind: 2,
    release: 4,
    contact: 6,
    gap,
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      { f: 3, dx: -13 * tierAmp, dy: -6, spine: -13, head: -11, weapon: -16, wing: -15 * wm, tail: -16 * tm, scaleY: 0.95, satPhase: 0.2, satFire: 0 },
      { f: 6, dx: -9 * tierAmp, dy: 4, spine: -8, head: 9, weapon: -10, wing: 11 * wm, tail: 12 * tm, satPhase: 0.45, satFire: 0 },
      { f: 12, dx: 2, dy: 2, spine: 3, head: -3, weapon: 5, tail: 5, satPhase: 0.78, satFire: 0 },
      { f: 18, satPhase: 1, satFire: 0 },
    ],
  }

  const faintSpec: BespokeClipSpec = {
    title: 'Gục Ngã',
    kind: 'body',
    wind: 5,
    release: 10,
    contact: 23,
    gap,
    keys: [
      { f: 0, satPhase: 0, satFire: 0 },
      { f: 5, dx: -6, dy: -4, spine: -8, head: -10, weapon: -12, wing: -12 * wm, tail: -10 * tm, satPhase: 0.2, satFire: 0 },
      { f: 12, dx: -12, dy: 14, spine: -16, head: 14, weapon: 22, wing: 18 * wm, tail: 16 * tm, scaleY: 0.94, satPhase: 0.5, satFire: 0 },
      { f: 23, dx: -18, dy: 28, spine: -22, head: 22, weapon: 32, wing: 26 * wm, tail: 22 * tm, scaleY: 0.88, satPhase: 0.9, satFire: 0 },
    ],
  }

  const clipSpecs: Record<MotionCue, BespokeClipSpec> = {
    idle: idleSpec,
    sword_strike: strikeSpec,
    elemental_cast: castSpec,
    rage_skill: rageSpec,
    card_cast: ultSpec,
    guard_buff: guardSpec,
    hit: hitSpec,
    faint: faintSpec,
  }

  const clips = Object.fromEntries(
    (Object.keys(clipSpecs) as MotionCue[]).map((cue) => [
      cue,
      bakeBespokeClip(cue, clipSpecs[cue], basePivots, satParts, satPivots, torsoPivot, grounded, dir),
    ]),
  ) as Performance['clips']

  const weaponTipLocal: [number, number] = [weaponTip[0] - weaponGrip[0], weaponTip[1] - weaponGrip[1]]
  const distToHead = Math.hypot(castEmitter[0] - headPivot[0], castEmitter[1] - headPivot[1])
  const distToWeapon = Math.hypot(castEmitter[0] - weaponGrip[0], castEmitter[1] - weaponGrip[1])
  const emitterIndex = distToHead < distToWeapon ? 5 : 6
  const emitterPivot = emitterIndex === 5 ? headPivot : weaponGrip
  const emitterTipLocal: [number, number] = [
    castEmitter[0] - emitterPivot[0],
    castEmitter[1] - emitterPivot[1],
  ]
  const wingTipLocal: [number, number] = [
    wingLeftTip[0] - wingPivot[0],
    wingLeftTip[1] - wingPivot[1],
  ]
  const wingRTipLocal: [number, number] = wingRightTip
    ? [wingRightTip[0] - wingPivot[0], wingRightTip[1] - wingPivot[1]]
    : [wingTipLocal[0] * 0.68, wingTipLocal[1] * 0.85]

  const digest = deterministicHex64(`bespoke:${entry.petId}:${rig.stance}:${texKey}`)
  const perf: Performance = {
    schema: 'pokiwar-performance/v1',
    fps: 30,
    hashes: { body: digest, head: digest },
    ...(grounded ? { sole: Math.round(soleY) } : {}),
    pieces,
    edge: { index: 6, grip: [0, 0], tip: weaponTipLocal },
    emitter: { index: emitterIndex, grip: [0, 0], tip: emitterTipLocal },
    ...(stanceProfile.useClaw ? { claw: { index: 6, grip: [0, 0], tip: weaponTipLocal } } : {}),
    ...(stanceProfile.useWing || rig.wingLeftTip || rig.wingRightTip
      ? {
          wingL: { index: 3, grip: [0, 0], tip: wingTipLocal },
          wingR: { index: 3, grip: [0, 0], tip: wingRTipLocal },
        }
      : {}),
    ...(satParts.length > 0
      ? { offhand: { index: 7, grip: [0, 0], tip: [dir * 18, -6] } }
      : stanceProfile.useOffhand
        ? { offhand: { index: 3, grip: [0, 0], tip: [dir * 18, -12] } }
        : {}),
    clips,
  }

  markCompiledPerformance(perf, {
    detachedParts: satParts,
    chestCore: rig.chestCore,
  })
  return perf
}
