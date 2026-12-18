import type { Texture } from 'pixi.js'
import { PET_Y } from '../paint'
import type { DeliveryStage, SocketSample } from '../vfx-textures'
import { smooth, type ActionScaleMetrics, type DeliverySignature, type StrikeKind } from './types'

export function actionScale(actionKind: StrikeKind): ActionScaleMetrics {
  switch (actionKind) {
    case 'card_cast':
      return { scale: 1.52, countMul: 1.45, dimMul: 1.35, intensity: 1.35 }
    case 'rage_skill':
      return { scale: 1.28, countMul: 1.2, dimMul: 1.05, intensity: 1.15 }
    case 'elemental_cast':
      return { scale: 1.06, countMul: 1.0, dimMul: 0.65, intensity: 0.96 }
    case 'guard_buff':
      return { scale: 1.08, countMul: 1.0, dimMul: 0.55, intensity: 0.95 }
    case 'sword_strike':
    default:
      return { scale: 0.86, countMul: 0.72, dimMul: 0.42, intensity: 0.82 }
  }
}

export function placeHeroPrimary(
  stage: DeliveryStage,
  tex: Texture | undefined,
  x: number,
  y: number,
  sizePx: number,
  rotation: number,
  alpha: number,
  primary: number,
  secondary: number,
  flipX = 1,
  aspectY = 1,
  blend: 'normal' | 'add' | 'screen' = 'normal',
) {
  if (alpha <= 0.01) return
  if (tex) {
    const base = Math.max(1, tex.width)
    const sx = (sizePx / base) * flipX
    const sy = (sizePx / base) * aspectY
    stage.placeGlow(x, y, sizePx * 0.54, primary, alpha * 0.46, aspectY)
    stage.placeSprite(tex, {
      x,
      y,
      scaleX: sx,
      scaleY: sy,
      rotation,
      alpha,
      blendMode: blend,
      tint: 0xffffff,
    })
    stage.placeSprite(tex, {
      x,
      y,
      scaleX: sx * 1.08,
      scaleY: sy * 1.08,
      rotation,
      alpha: alpha * 0.36,
      blendMode: 'add',
      tint: secondary,
    })
  } else {
    stage.placeGlow(x, y, sizePx * 0.52, primary, alpha * 0.65, aspectY)
    stage.placeSlash(x, y, sizePx * 0.48, secondary, alpha * 0.85, rotation, flipX, aspectY)
  }
}

export function drawDualRibbon(
  stage: DeliveryStage,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  width: number,
  primary: number,
  secondary: number,
  alpha: number,
) {
  if (alpha <= 0.01) return
  stage.allocRibbon().setSpline(x0, y0, cx, cy, x1, y1, width * 0.45, width * 1.35, width * 0.55, primary, alpha * 0.85)
  stage.allocRibbon().setSpline(x0, y0, cx, cy, x1, y1, width * 0.16, width * 0.42, width * 0.18, secondary, alpha * 0.96)
}

export function drawDualWaveRibbon(
  stage: DeliveryStage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  amp: number,
  freq: number,
  phase: number,
  width: number,
  primary: number,
  secondary: number,
  alpha: number,
) {
  if (alpha <= 0.01) return
  stage.allocRibbon().setWave(x0, y0, x1, y1, amp, freq, phase, width * 0.5, width * 1.15, primary, alpha * 0.84)
  stage.allocRibbon().setWave(x0, y0, x1, y1, amp, freq, phase, width * 0.18, width * 0.36, secondary, alpha * 0.95)
}

export function paintRuneLayer(
  backStage: DeliveryStage,
  sig: DeliverySignature,
  runeTex: Texture | undefined,
  homeX: number,
  targetX: number,
  dir: 1 | -1,
  primary: number,
  secondary: number,
  actionKind: StrikeKind,
  wind: number,
  q: number,
  energy: number,
  time: number,
) {
  const act = actionScale(actionKind)
  const floorY = PET_Y + 76
  const showTargetRune = actionKind !== 'sword_strike' || sig.tierWeight >= 2
  const baseRadius = (118 + sig.tierWeight * 16) * act.scale

  const placePerspectiveRune = (x: number, y: number, radius: number, spin: number, alpha: number, aspectY = 0.28) => {
    if (alpha <= 0.01) return
    backStage.placeGlow(x, y, radius * 1.18, primary, alpha * 0.44, aspectY * 1.15)
    backStage.placeFloorDisc(backStage.atlas.shockRing, x, y, radius * 1.05, spin * 0.4, secondary, alpha * 0.72, aspectY)
    if (runeTex) {
      backStage.placeFloorDisc(runeTex, x, y, radius, spin, 0xffffff, alpha * 0.92, aspectY, 'add')
    }
  }

  const placeUprightRune = (x: number, y: number, radius: number, spin: number, alpha: number, aspectX = 1) => {
    if (alpha <= 0.01) return
    backStage.placeGlow(x, y, radius * 1.15, primary, alpha * 0.45)
    if (runeTex) {
      const s = (radius * 2) / Math.max(1, runeTex.width)
      backStage.placeSprite(runeTex, {
        x,
        y,
        scaleX: Math.abs(aspectX - 1) > 0.05 ? s * aspectX : s,
        scaleY: s,
        rotation: Math.abs(aspectX - 1) > 0.05 ? 0 : spin,
        alpha: alpha * 0.9,
        blendMode: 'add',
        tint: 0xffffff,
      })
    } else {
      backStage.placeRing(x, y, radius, secondary, alpha * 0.78, 1, spin)
    }
  }

  switch (sig.runeMode) {
    case 'floor':
      placePerspectiveRune(homeX, floorY, baseRadius * (0.75 + 0.25 * wind), dir * time * 1.1, energy * 0.82)
      if (showTargetRune && q > 0.22) {
        placePerspectiveRune(
          targetX,
          floorY,
          baseRadius * 0.92 * smooth((q - 0.15) / 0.65),
          -dir * time * 1.4,
          energy * smooth((q - 0.18) / 0.3) * 0.76,
        )
      }
      break

    case 'caster_target':
      placePerspectiveRune(homeX, floorY, baseRadius * 0.95, dir * time * 1.35, energy * 0.85)
      if (q > 0.15) {
        const tg = smooth((q - 0.15) / 0.45)
        placePerspectiveRune(targetX, floorY, baseRadius * (0.85 + 0.35 * tg), -dir * time * 1.6, energy * tg * 0.92)
      }
      break

    case 'vertical_shield':
      placePerspectiveRune(homeX, floorY, baseRadius * 0.86, dir * time * 0.9, energy * 0.75)
      placeUprightRune(
        homeX + dir * (74 + 190 * smooth(q)),
        PET_Y - 24,
        baseRadius * 0.78,
        dir * time * 1.2,
        energy * 0.92,
        0.52,
      )
      break

    case 'sky_mandala':
      placePerspectiveRune(homeX, floorY, baseRadius * 0.88, dir * time * 0.9, energy * 0.74)
      placePerspectiveRune(
        targetX,
        PET_Y - 195,
        baseRadius * (1.05 + 0.3 * smooth(q)),
        dir * time * 1.6,
        energy * smooth(wind * 1.25) * 0.96,
        0.34,
      )
      if (q > 0.25) {
        placePerspectiveRune(targetX, floorY, baseRadius * 1.08, -dir * time * 1.3, energy * smooth((q - 0.22) / 0.35) * 0.88)
      }
      break

    case 'eclipse': {
      const sunX = (homeX + targetX) * 0.5 + dir * 65
      const sunY = PET_Y - 198
      placeUprightRune(sunX, sunY, baseRadius * (0.95 + 0.24 * smooth(q)), dir * time * 0.8, energy * 0.95)
      backStage.placeGlow(sunX, sunY, baseRadius * 1.65, primary, energy * 0.62)
      backStage.placeFlare(sunX, sunY, baseRadius * 1.25, secondary, energy * 0.88, time * 0.5)
      placePerspectiveRune(targetX, floorY, baseRadius * 1.15, -dir * time * 1.2, energy * smooth(q) * 0.85)
      break
    }
  }
}

export function paintSocketTrails(
  frontStage: DeliveryStage,
  weaponSamples: readonly SocketSample[] | undefined,
  offhandSamples: readonly SocketSample[] | undefined,
  time: number,
  primary: number,
  secondary: number,
  energy: number,
) {
  if (energy <= 0.01) return
  if (weaponSamples && weaponSamples.length >= 2) {
    frontStage.allocRibbon().setSocketTrail(weaponSamples, time, 0.34, 0.88, primary, energy * 0.92)
    frontStage.allocRibbon().setSocketTrail(weaponSamples, time, 0.26, 0.36, secondary, energy * 0.98)
    const tip = weaponSamples[weaponSamples.length - 1].tip
    frontStage.placeFlare(tip.x, tip.y, 26 + 18 * energy, secondary, energy * 0.95, time * 2.6)
  }
  if (offhandSamples && offhandSamples.length >= 2) {
    frontStage.allocRibbon().setSocketTrail(offhandSamples, time, 0.32, 0.82, secondary, energy * 0.84)
    frontStage.allocRibbon().setSocketTrail(offhandSamples, time, 0.24, 0.3, 0xffffff, energy * 0.9)
  }
}

export function scatterMotes(
  stage: DeliveryStage,
  count: number,
  cx: number,
  cy: number,
  spreadX: number,
  spreadY: number,
  dir: 1 | -1,
  time: number,
  q: number,
  primary: number,
  secondary: number,
  alpha: number,
  stretch = 1.6,
  angleOffset = 0,
) {
  if (alpha <= 0.01) return
  for (let i = 0; i < count; i++) {
    const seed = i * 1.6180339
    const phase = (seed + q * 1.35 + time * 0.55) % 1
    const theta = seed * 6.28318 + time * 0.9
    const mx = cx + Math.cos(theta) * spreadX * (0.25 + 0.75 * phase) + dir * phase * 28
    const my = cy + Math.sin(theta) * spreadY * (0.25 + 0.75 * phase) - phase * 26
    const fade = Math.sin(phase * Math.PI) * alpha
    const r = 4.5 + (i % 4) * 3.2
    if (i % 5 === 0) {
      stage.placeFlare(mx, my, r * 2.1, secondary, fade * 0.95, theta)
    } else {
      stage.placeMote(mx, my, r, i % 2 === 0 ? primary : secondary, fade * 0.92, stretch, 0.65, angleOffset + theta * 0.25)
    }
  }
}
