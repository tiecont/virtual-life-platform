import type { Graphics } from 'pixi.js'
import {
  parseBespokeHex,
  type AtmosphereKind,
  type BespokePetEntry,
  type TierActionSpec,
  type TrajectoryPattern,
  type UltimateGrandFinaleSpec,
  type WeaponPropMotif,
} from '../../combat/bespoke-registry'
import { H, PET_Y, W } from '../paint'
import { pressure } from '../performance-fx'
import { getDeliveryStage, type DeliveryStage } from '../vfx-textures'
import { actionScale, drawDualRibbon, drawDualWaveRibbon, paintSocketTrails, scatterMotes } from './primitives'
import {
  clamp,
  easeOut,
  resolveRankGameFeel,
  smooth,
  type DeliveryAttackContext,
  type DeliveryImpactContext,
  type RankGameFeelMetrics,
  type StrikeKind,
} from './types'
import {
  CATALOG_PETS_BY_ID,
  type AtmosphereAllowance,
  type PetForm,
  type PetRank,
} from '../../combat/catalog'

export interface Vec2 {
  readonly x: number
  readonly y: number
}

export interface BespokeEmitterSet {
  readonly weaponGrip: Vec2
  readonly weaponTip: Vec2
  readonly castEmitter: Vec2
  readonly satellites: readonly Vec2[]
}

const TAU = Math.PI * 2

function hex(color: string | undefined, fallback: number): number {
  return parseBespokeHex(color, fallback)
}

function drawPolygon(
  g: Graphics,
  cx: number,
  cy: number,
  angle: number,
  scaleX: number,
  scaleY: number,
  localPts: readonly number[],
): Graphics {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const out = new Array<number>(localPts.length)
  for (let i = 0; i < localPts.length; i += 2) {
    const lx = localPts[i] * scaleX
    const ly = localPts[i + 1] * scaleY
    out[i] = cx + lx * c - ly * s
    out[i + 1] = cy + lx * s + ly * c
  }
  return g.poly(out)
}

function drawStarPoly(
  g: Graphics,
  cx: number,
  cy: number,
  points: number,
  outerR: number,
  innerR: number,
  rot: number,
): Graphics {
  const verts: number[] = []
  const total = points * 2
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR
    const a = rot + (i / total) * TAU
    verts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  return g.poly(verts)
}

function drawLineRot(
  g: Graphics,
  cx: number,
  cy: number,
  angle: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Graphics {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return g
    .moveTo(cx + x0 * c - y0 * s, cy + x0 * s + y0 * c)
    .lineTo(cx + x1 * c - y1 * s, cy + x1 * s + y1 * c)
}

function resolveEntryRankAndForm(
  entry: BespokePetEntry,
  ctxRank?: PetRank,
  ctxForm?: PetForm,
): { rank: PetRank; form: PetForm } {
  const catalogPet = CATALOG_PETS_BY_ID.get(entry.petId)
  const rank: PetRank = ctxRank ?? catalogPet?.rank ?? (entry.vfx.ultimate ? 'S' : 'B')
  const form: PetForm = ctxForm ?? catalogPet?.form ?? entry.formIndex ?? 2
  return { rank, form }
}

/**
 * Resolves the Ultimate finale VFX spec for an entry:
 * - Authentic gameplay (`allowPreview = false`): strictly returns `entry.vfx.ultimate` (null on Sub-S D..A).
 * - Combat Studio Rank Feel Preview (`allowPreview = true` with S+ preview rank): falls back to
 *   `entry.rankPreviewUltimate` or a deterministic preview synthesized from `entry.vfx.rage`.
 */
export function resolveBespokeUltimateSpec(
  entry: BespokePetEntry,
  rankFeel: RankGameFeelMetrics,
  allowPreview = false,
): UltimateGrandFinaleSpec | null {
  if (!rankFeel.hasUltimate) return null
  if (entry.vfx.ultimate) return entry.vfx.ultimate
  if (!allowPreview) return null
  if (entry.rankPreviewUltimate) return entry.rankPreviewUltimate
  const base = entry.vfx.rage
  return {
    ...base,
    salvoCount: Math.max(4, base.salvoCount + 2),
    scaleMul: Math.max(1.2, base.scaleMul * 1.15),
    skyBackdropTint: '#111633',
    atmosphereKind: 'aurora_prism_firmament',
    climaxMotif: base.motif,
    quakeMul: 1.25,
  }
}

function resolveTierActionSpec(
  entry: BespokePetEntry,
  actionKind: StrikeKind,
  ultSpec: UltimateGrandFinaleSpec | null,
): TierActionSpec {
  switch (actionKind) {
    case 'sword_strike':
      return entry.vfx.basic
    case 'elemental_cast':
      return entry.vfx.elemental
    case 'rage_skill':
      return entry.vfx.rage
    case 'card_cast':
      return ultSpec ?? entry.vfx.rage
    default:
      return entry.vfx.basic
  }
}

export function resolveBespokeEmitters(ctx: DeliveryAttackContext): BespokeEmitterSet {
  const { motion, world, homeX, dir } = ctx
  const casterY = PET_Y - 30
  const fallbackGrip: Vec2 = { x: homeX + dir * 24, y: casterY + 8 }
  const fallbackTip: Vec2 = { x: homeX + dir * 68, y: casterY - 12 }

  const edge = motion?.edge(world, 'edge')
  const emitter = motion?.edge(world, 'emitter')
  const satellites: Vec2[] = []
  if (motion) {
    for (const satName of ['sat0', 'sat1', 'sat2'] as const) {
      const pt = motion.joint(world, satName)
      if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
        satellites.push({ x: pt.x, y: pt.y })
      }
    }
  }

  return {
    weaponGrip: edge?.grip ?? fallbackGrip,
    weaponTip: edge?.tip ?? fallbackTip,
    castEmitter: emitter?.tip ?? edge?.tip ?? fallbackTip,
    satellites,
  }
}

/**
 * Renders any of the 29 unmistakable Weapon & Prop Motifs in PixiJS Graphics + pooled DeliveryStage.
 */
export function drawWeaponPropMotif(
  g: Graphics,
  stage: DeliveryStage | undefined,
  motif: WeaponPropMotif,
  x: number,
  y: number,
  angle: number,
  scale: number,
  dir: 1 | -1,
  primary: number,
  secondary: number,
  core: number,
  alpha: number,
  time: number,
  index = 0,
): void {
  if (alpha <= 0.01) return
  const s = Math.max(0.25, scale)
  const r = 46 * s
  const a = clamp(alpha)

  switch (motif) {
    case 'obsidian_crescent_blade': {
      stage?.placeGlow(x, y, r * 1.05, primary, a * 0.42)
      stage?.placeSlash(x, y, r * 0.95, primary, a * 0.85, angle, dir, 0.92)
      drawPolygon(g, x, y, angle, s, s, [
        -38, -28, 6, -42, 46, -12, 54, 18, 22, 40, 12, 16, 26, -4, 4, -18, -24, -10,
      ])
        .fill({ color: 0x161124, alpha: a * 0.92 })
        .stroke({ color: primary, width: 3.5 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [2, -36, 44, -10, 48, 16, 22, 34, 30, 6, 12, -16])
        .fill({ color: secondary, alpha: a * 0.88 })
      drawPolygon(g, x, y, angle, s, s, [18, -24, 44, -6, 44, 12, 34, 2])
        .fill({ color: core, alpha: a * 0.96 })
      break
    }

    case 'royal_runesword': {
      stage?.placeGlow(x, y, r * 0.95, primary, a * 0.44)
      // Beveled blade
      drawPolygon(g, x, y, angle, s, s, [-42, -9, 36, -11, 62, 0, 36, 11, -42, 9])
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2.2 * s, alpha: a * 0.95 })
      // Central glowing fuller & rune diamonds
      drawLineRot(g, x, y, angle, -34 * s, 0, 48 * s, 0).stroke({ color: core, width: 3 * s, alpha: a })
      for (let k = -1; k <= 1; k++) {
        drawPolygon(g, x, y, angle, s, s, [
          k * 16 - 5, 0, k * 16, -4.5, k * 16 + 5, 0, k * 16, 4.5,
        ]).fill({ color: secondary, alpha: a * 0.95 })
      }
      // Regal crossguard & pommel
      drawPolygon(g, x, y, angle, s, s, [-46, -24, -36, -16, -36, 16, -46, 24, -52, 0])
        .fill({ color: secondary, alpha: a * 0.95 })
        .stroke({ color: core, width: 1.8 * s, alpha: a * 0.85 })
      drawPolygon(g, x, y, angle, s, s, [-64, -5, -48, -4, -48, 4, -64, 5]).fill({ color: 0x2b2438, alpha: a })
      stage?.placeFlare(x + Math.cos(angle) * 56 * s, y + Math.sin(angle) * 56 * s, 20 * s, core, a * 0.9, time * 2)
      break
    }

    case 'cyber_floating_blades': {
      stage?.placeGlow(x, y, r * 0.9, primary, a * 0.5)
      // Twin-pronged holographic cyber blade
      drawPolygon(g, x, y, angle, s, s, [-44, -12, 18, -16, 58, -3, 12, -3, -36, -4])
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [-44, 12, 18, 16, 58, 3, 12, 3, -36, 4])
        .fill({ color: secondary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2 * s, alpha: a })
      // Central plasma rail & hex emitter node
      drawLineRot(g, x, y, angle, -24 * s, 0, 52 * s, 0).stroke({ color: core, width: 3.2 * s, alpha: a })
      drawStarPoly(g, x - Math.cos(angle) * 18 * s, y - Math.sin(angle) * 18 * s, 6, 9 * s, 7 * s, angle)
        .fill({ color: core, alpha: a * 0.95 })
        .stroke({ color: primary, width: 2 * s, alpha: a })
      break
    }

    case 'yin_yang_dragon_cannons': {
      // Alternate Obsidian-Gold Yin Dragon Head and Ivory-Cyan Yang Dragon Head
      const isYin = index % 2 === 0
      const armorCol = isYin ? 0x141724 : 0xf4f8ff
      const trimCol = isYin ? secondary : primary
      const eyeCol = isYin ? primary : core
      stage?.placeGlow(x, y, r * 1.15, trimCol, a * 0.52)
      // Upper armored mecha dragon skull + horns
      drawPolygon(g, x, y, angle, s, s, [
        -38, -18, -56, -34, -22, -26, 16, -24, 44, -8, 34, 0, -24, -2,
      ])
        .fill({ color: armorCol, alpha: a * 0.96 })
        .stroke({ color: trimCol, width: 2.8 * s, alpha: a })
      // Lower hinged cannon jaw
      drawPolygon(g, x, y, angle, s, s, [-32, 8, 30, 6, 40, 16, 10, 24, -36, 20])
        .fill({ color: armorCol, alpha: a * 0.94 })
        .stroke({ color: trimCol, width: 2.6 * s, alpha: a })
      // Glowing dragon optic & plasma barrel inside maw
      drawPolygon(g, x, y, angle, s, s, [2, -14, 18, -12, 10, -6]).fill({ color: eyeCol, alpha: a })
      const mawX = x + Math.cos(angle) * 32 * s
      const mawY = y + Math.sin(angle) * 32 * s
      g.circle(mawX, mawY, 10 * s).fill({ color: core, alpha: a * 0.95 })
      stage?.placeFlare(mawX, mawY, 26 * s, trimCol, a * 0.95, angle + time * 3)
      break
    }

    case 'ruyi_jingu_staff': {
      // Iconic Monkey King red-gold banded pillar staff (scales to colossal sky pillar!)
      stage?.placeGlow(x, y, r * 1.15, primary, a * 0.46)
      const halfLen = 68 * s
      const halfW = 10.5 * s
      // Crimson core shaft
      drawPolygon(g, x, y, angle, 1, 1, [
        -halfLen, -halfW, halfLen, -halfW, halfLen, halfW, -halfLen, halfW,
      ])
        .fill({ color: primary, alpha: a * 0.95 })
        .stroke({ color: secondary, width: 2.8 * s, alpha: a })
      // Ornate golden end-caps & double gold collar bands
      for (const side of [-1, 1]) {
        const cap0 = side * (halfLen - 22 * s)
        const cap1 = side * (halfLen + 4 * s)
        drawPolygon(g, x, y, angle, 1, 1, [
          cap0, -halfW * 1.25, cap1, -halfW * 1.32, cap1, halfW * 1.32, cap0, halfW * 1.25,
        ])
          .fill({ color: secondary, alpha: a * 0.98 })
          .stroke({ color: core, width: 2 * s, alpha: a })
        const ringX = side * (halfLen - 30 * s)
        drawLineRot(g, x, y, angle, ringX, -halfW * 1.35, ringX, halfW * 1.35).stroke({
          color: core,
          width: 4 * s,
          alpha: a,
        })
      }
      // Glowing central golden calligraphy gleam
      drawLineRot(g, x, y, angle, -halfLen * 0.52, 0, halfLen * 0.52, 0).stroke({
        color: core,
        width: 3 * s,
        alpha: a * 0.85,
      })
      stage?.placeFlare(x + Math.cos(angle) * halfLen, y + Math.sin(angle) * halfLen, 22 * s, secondary, a * 0.92, time * 2)
      break
    }

    case 'crystal_tarot_cards': {
      // Spinning luminous beveled tarot/poker card with suit emblem
      const spinX = Math.max(0.28, Math.abs(Math.cos(time * 5 + index * 1.1)))
      stage?.placeGlow(x, y, r * 0.9, primary, a * 0.42)
      const cw = 26 * s * spinX
      const ch = 39 * s
      drawPolygon(g, x, y, angle, 1, 1, [-cw, -ch, cw, -ch, cw, ch, -cw, ch])
        .fill({ color: 0xfefce8, alpha: a * 0.95 })
        .stroke({ color: primary, width: 3.2 * s, alpha: a })
      drawPolygon(g, x, y, angle, 1, 1, [-cw * 0.78, -ch * 0.82, cw * 0.78, -ch * 0.82, cw * 0.78, ch * 0.82, -cw * 0.78, ch * 0.82])
        .stroke({ color: secondary, width: 1.8 * s, alpha: a * 0.92 })
      // Inner suit emblem (diamond / star / spade silhouette)
      if (index % 2 === 0) {
        drawPolygon(g, x, y, angle, spinX * s, s, [0, -16, 11, 0, 0, 16, -11, 0]).fill({
          color: primary,
          alpha: a * 0.95,
        })
      } else {
        drawStarPoly(g, x, y, 4, 14 * s * spinX, 5.5 * s * spinX, angle).fill({
          color: secondary,
          alpha: a * 0.96,
        })
      }
      g.circle(x, y, 3.5 * s).fill({ color: core, alpha: a })
      break
    }

    case 'rhombus_prism_sigils': {
      // Nested golden-indigo diamond prism rune with floating corner shards
      stage?.placeGlow(x, y, r * 1.05, primary, a * 0.5)
      drawPolygon(g, x, y, angle, s, s, [0, -38, 26, 0, 0, 38, -26, 0])
        .fill({ color: primary, alpha: a * 0.45 })
        .stroke({ color: secondary, width: 3.2 * s, alpha: a * 0.96 })
      drawPolygon(g, x, y, angle, s, s, [0, -23, 15, 0, 0, 23, -15, 0])
        .fill({ color: secondary, alpha: a * 0.72 })
        .stroke({ color: core, width: 2 * s, alpha: a })
      drawStarPoly(g, x, y, 4, 12 * s, 4 * s, angle + time * 2).fill({ color: core, alpha: a })
      stage?.placeRing(x, y, 34 * s, secondary, a * 0.72, 1, angle - time * 1.5)
      break
    }

    case 'twin_cavalry_lances': {
      stage?.placeGlow(x, y, r * 0.95, primary, a * 0.42)
      for (const offset of [-13 * s, 13 * s]) {
        const ox = x - Math.sin(angle) * offset
        const oy = y + Math.cos(angle) * offset
        drawPolygon(g, ox, oy, angle, s, s, [-46, -5, 12, -8, 60, 0, 12, 8, -46, 5])
          .fill({ color: primary, alpha: a * 0.92 })
          .stroke({ color: core, width: 2 * s, alpha: a })
        // Conical cavalry vamplate guard
        drawPolygon(g, ox, oy, angle, s, s, [-32, -13, -18, -7, -18, 7, -32, 13]).fill({
          color: secondary,
          alpha: a * 0.95,
        })
      }
      // Piercing Mach shock cone at tip
      drawPolygon(g, x, y, angle, s, s, [32, -24, 68, 0, 32, 24, 44, 0]).fill({
        color: core,
        alpha: a * 0.75,
      })
      break
    }

    case 'imperial_tassel_spear': {
      stage?.placeGlow(x, y, r * 1.0, primary, a * 0.44)
      drawLineRot(g, x, y, angle, -62 * s, 0, 22 * s, 0).stroke({ color: secondary, width: 5.5 * s, alpha: a * 0.95 })
      // Leaf-shaped imperial spearhead
      drawPolygon(g, x, y, angle, s, s, [14, -3, 28, -12, 66, 0, 28, 12, 14, 3])
        .fill({ color: core, alpha: a * 0.96 })
        .stroke({ color: primary, width: 2.5 * s, alpha: a })
      // Flowing crimson silk tassel streamers behind collar
      const wave = Math.sin(time * 12 + index) * 7
      drawPolygon(g, x, y, angle, s, s, [14, 0, -4, -18 + wave, -24, -11 + wave * 0.5, 4, 0, -24, 13 - wave * 0.5, -4, 18 - wave])
        .fill({ color: primary, alpha: a * 0.9 })
      stage?.placeFlare(x + Math.cos(angle) * 62 * s, y + Math.sin(angle) * 62 * s, 22 * s, core, a * 0.95, angle)
      break
    }

    case 'jade_tonfa_blades': {
      stage?.placeGlow(x, y, r * 0.92, primary, a * 0.46)
      // Curved jade tonfa blade arc + perpendicular handle
      drawPolygon(g, x, y, angle, s, s, [-42, -8, 16, -15, 52, -4, 42, 8, -14, 12, -46, 4])
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2.4 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [-14, 6, -4, 6, -4, 26, -14, 26]).fill({
        color: secondary,
        alpha: a * 0.95,
      })
      stage?.placeSlash(x, y, 42 * s, secondary, a * 0.8, angle + 0.25, dir, 0.85)
      break
    }

    case 'blazing_dragon_fist': {
      stage?.placeGlow(x, y, r * 1.25, primary, a * 0.6)
      // Spectral dragon-maw clenched gauntlet aura
      drawPolygon(g, x, y, angle, s, s, [
        -40, -26, 12, -30, 42, -16, 48, 0, 42, 16, 12, 30, -40, 26, -24, 0,
      ])
        .fill({ color: primary, alpha: a * 0.88 })
        .stroke({ color: secondary, width: 3.5 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [-12, -18, 24, -16, 36, 0, 24, 16, -12, 18])
        .fill({ color: core, alpha: a * 0.86 })
      stage?.placeRing(x + Math.cos(angle) * 14 * s, y + Math.sin(angle) * 14 * s, 38 * s, secondary, a * 0.85, 1.35, angle)
      break
    }

    case 'amethyst_crystal_spires': {
      stage?.placeGlow(x, y, r * 1.05, primary, a * 0.48)
      // Central hexagonal crystal obelisk + flanking crystal shards
      drawPolygon(g, x, y, angle, s, s, [-36, -12, 24, -15, 58, 0, 24, 15, -36, 12])
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2.4 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [-26, -26, 14, -22, 30, -10, -14, -10])
        .fill({ color: secondary, alpha: a * 0.86 })
      drawPolygon(g, x, y, angle, s, s, [-26, 26, 14, 22, 30, 10, -14, 10])
        .fill({ color: secondary, alpha: a * 0.86 })
      drawLineRot(g, x, y, angle, -24 * s, 0, 52 * s, 0).stroke({ color: core, width: 2.5 * s, alpha: a })
      break
    }

    case 'sapphire_spider_web': {
      stage?.placeGlow(x, y, r * 1.1, primary, a * 0.45)
      const spokes = 8
      for (let k = 0; k < spokes; k++) {
        const ang = angle + (k / spokes) * TAU
        g.moveTo(x, y)
          .lineTo(x + Math.cos(ang) * 46 * s, y + Math.sin(ang) * 46 * s)
          .stroke({ color: secondary, width: 2.2 * s, alpha: a * 0.92 })
      }
      for (const ringR of [15 * s, 29 * s, 42 * s]) {
        const pts: number[] = []
        for (let k = 0; k < spokes; k++) {
          const ang = angle + (k / spokes) * TAU
          pts.push(x + Math.cos(ang) * ringR, y + Math.sin(ang) * ringR)
        }
        g.poly(pts).stroke({ color: primary, width: 2 * s, alpha: a * 0.88 })
      }
      g.circle(x, y, 7 * s).fill({ color: core, alpha: a })
      break
    }

    case 'void_eclipse_feathers': {
      stage?.placeGlow(x, y, r * 1.0, primary, a * 0.5)
      // Dark violet barbed raven feather
      drawPolygon(g, x, y, angle, s, s, [
        -46, 0, -18, -16, 12, -14, 34, -8, 56, 0, 32, 9, 8, 15, -20, 14,
      ])
        .fill({ color: 0x1e1136, alpha: a * 0.95 })
        .stroke({ color: primary, width: 2.8 * s, alpha: a })
      drawLineRot(g, x, y, angle, -44 * s, 0, 50 * s, 0).stroke({ color: core, width: 2.4 * s, alpha: a })
      // Glowing eclipse ring at feather quill
      const ex = x - Math.cos(angle) * 18 * s
      const ey = y - Math.sin(angle) * 18 * s
      g.circle(ex, ey, 11 * s).fill({ color: 0x090514, alpha: a * 0.95 }).stroke({ color: secondary, width: 2.6 * s, alpha: a })
      break
    }

    case 'golden_soul_chains': {
      stage?.placeGlow(x, y, r * 0.95, primary, a * 0.45)
      // 3 interlocking luminous golden chain links
      for (let k = -1; k <= 1; k++) {
        const lx = x + Math.cos(angle) * k * 24 * s
        const ly = y + Math.sin(angle) * k * 24 * s
        const linkR = k === 0 ? 14 * s : 12 * s
        drawPolygon(g, lx, ly, angle, 1, 1, [
          -linkR * 1.3, -linkR * 0.6, linkR * 1.3, -linkR * 0.6,
          linkR * 1.3, linkR * 0.6, -linkR * 1.3, linkR * 0.6,
        ]).stroke({ color: k === 0 ? core : primary, width: 4.5 * s, alpha: a * 0.95 })
      }
      stage?.placeFlare(x, y, 22 * s, secondary, a * 0.85, time * 2)
      break
    }

    case 'gothic_ribbon_phantom': {
      stage?.placeGlow(x, y, r * 1.0, primary, a * 0.48)
      // Gothic velvet double bow + spectral floating ribbons
      drawPolygon(g, x, y, angle, s, s, [0, 0, -28, -22, -38, -4, -24, 18, 0, 4, 24, 18, 38, -4, 28, -22])
        .fill({ color: primary, alpha: a * 0.9 })
        .stroke({ color: secondary, width: 2.4 * s, alpha: a })
      g.circle(x, y, 8 * s).fill({ color: core, alpha: a * 0.96 }).stroke({ color: primary, width: 2 * s, alpha: a })
      drawLineRot(g, x, y, angle, 0, 6 * s, -22 * s, 38 * s).stroke({ color: secondary, width: 4 * s, alpha: a * 0.85 })
      drawLineRot(g, x, y, angle, 0, 6 * s, 22 * s, 38 * s).stroke({ color: secondary, width: 4 * s, alpha: a * 0.85 })
      break
    }

    case 'yeti_chained_glacier': {
      stage?.placeGlow(x, y, r * 1.15, primary, a * 0.48)
      // Jagged glacier boulder wrapped in glowing iron-frost chains
      drawPolygon(g, x, y, angle, s, s, [-34, -22, 4, -36, 38, -18, 42, 16, 12, 34, -28, 26, -42, 0])
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2.8 * s, alpha: a })
      drawLineRot(g, x, y, angle, -34 * s, -12 * s, 36 * s, 14 * s).stroke({ color: secondary, width: 5 * s, alpha: a * 0.95 })
      drawLineRot(g, x, y, angle, -24 * s, 22 * s, 28 * s, -24 * s).stroke({ color: secondary, width: 4.5 * s, alpha: a * 0.95 })
      break
    }

    case 'nine_tail_frost_fox': {
      stage?.placeGlow(x, y, r * 1.1, primary, a * 0.5)
      // Flowing multi-tail frost-flame ribbon plume
      drawPolygon(g, x, y, angle, s, s, [
        -52, 6, -24, -18, 12, -16, 48, -4, 62, 4, 24, 14, -14, 18, -44, 12,
      ])
        .fill({ color: primary, alpha: a * 0.85 })
        .stroke({ color: core, width: 2.4 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [-30, 4, 6, -9, 44, 0, 12, 9])
        .fill({ color: secondary, alpha: a * 0.9 })
      stage?.placeFlare(x + Math.cos(angle) * 44 * s, y + Math.sin(angle) * 44 * s, 20 * s, core, a * 0.9, time * 2.5)
      break
    }

    case 'starlight_ice_scepter': {
      stage?.placeGlow(x, y, r * 1.0, primary, a * 0.48)
      drawLineRot(g, x, y, angle, -54 * s, 0, 22 * s, 0).stroke({ color: secondary, width: 4.5 * s, alpha: a })
      const sx = x + Math.cos(angle) * 32 * s
      const sy = y + Math.sin(angle) * 32 * s
      drawStarPoly(g, sx, sy, 6, 22 * s, 8 * s, angle + time * 1.8)
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: core, width: 2 * s, alpha: a })
      g.circle(sx, sy, 6 * s).fill({ color: core, alpha: a })
      break
    }

    case 'prismatic_unicorn_horn': {
      stage?.placeGlow(x, y, r * 1.05, secondary, a * 0.52)
      // Spiraling rainbow-prismatic alicorn lance
      drawPolygon(g, x, y, angle, s, s, [-42, -14, 62, 0, -42, 14])
        .fill({ color: primary, alpha: a * 0.9 })
        .stroke({ color: core, width: 2.4 * s, alpha: a })
      for (let k = 0; k < 4; k++) {
        const bx = (-26 + k * 20) * s
        const halfH = (12 - k * 2.4) * s
        drawLineRot(g, x, y, angle, bx, -halfH, bx + 8 * s, halfH).stroke({
          color: k % 2 === 0 ? secondary : core,
          width: 3 * s,
          alpha: a * 0.95,
        })
      }
      stage?.placeFlare(x + Math.cos(angle) * 58 * s, y + Math.sin(angle) * 58 * s, 24 * s, core, a * 0.95, time * 3)
      break
    }

    case 'siren_tidal_symphony': {
      stage?.placeGlow(x, y, r * 1.05, primary, a * 0.5)
      // Refracting water droplet lens + musical wave arc
      drawPolygon(g, x, y, angle, s, s, [-32, 0, -6, -18, 48, 0, -6, 18])
        .fill({ color: primary, alpha: a * 0.85 })
        .stroke({ color: core, width: 2.5 * s, alpha: a })
      g.circle(x - Math.cos(angle) * 6 * s, y - Math.sin(angle) * 6 * s, 9 * s)
        .fill({ color: secondary, alpha: a * 0.9 })
      stage?.placeRing(x, y, 30 * s, core, a * 0.78, 0.72, angle)
      break
    }

    case 'crescent_moon_starfall': {
      // Golden crescent moon + multicolor 5-point shooting star!
      stage?.placeGlow(x, y, r * 1.1, primary, a * 0.52)
      if (index % 2 === 0) {
        drawPolygon(g, x, y, angle, s, s, [
          -8, -36, 22, -26, 34, 0, 22, 26, -8, 36, 10, 16, 14, 0, 10, -16,
        ])
          .fill({ color: primary, alpha: a * 0.96 })
          .stroke({ color: core, width: 2.4 * s, alpha: a })
      } else {
        drawStarPoly(g, x, y, 5, 28 * s, 11 * s, angle + time * 2.4)
          .fill({ color: secondary, alpha: a * 0.96 })
          .stroke({ color: core, width: 2.2 * s, alpha: a })
      }
      stage?.placeFlare(x, y, 22 * s, core, a * 0.92, time * 3)
      break
    }

    case 'solar_phoenix_wings': {
      stage?.placeGlow(x, y, r * 1.2, primary, a * 0.55)
      for (const side of [-1, 1]) {
        drawPolygon(g, x, y, angle, s, s * side, [
          -12, 0, -34, -26, 6, -38, 48, -22, 24, -8, 42, -4, 4, 0,
        ])
          .fill({ color: primary, alpha: a * 0.9 })
          .stroke({ color: secondary, width: 2.5 * s, alpha: a })
      }
      g.circle(x, y, 10 * s).fill({ color: core, alpha: a })
      break
    }

    case 'abyssal_imp_trident': {
      stage?.placeGlow(x, y, r * 1.0, primary, a * 0.46)
      drawLineRot(g, x, y, angle, -58 * s, 0, 56 * s, 0).stroke({ color: primary, width: 5 * s, alpha: a })
      // Center spear tip + 2 barbed outer trident prongs
      drawPolygon(g, x, y, angle, s, s, [30, -8, 66, 0, 30, 8]).fill({ color: core, alpha: a * 0.95 })
      for (const side of [-1, 1]) {
        drawPolygon(g, x, y, angle, s, s * side, [10, 2, 22, 24, 52, 18, 32, 12, 22, 12, 16, 2])
          .fill({ color: secondary, alpha: a * 0.94 })
          .stroke({ color: primary, width: 2 * s, alpha: a })
      }
      break
    }

    case 'fern_razor_vines': {
      stage?.placeGlow(x, y, r * 0.95, primary, a * 0.44)
      // Serrated emerald vine ribbon with razor leaf thorns
      drawPolygon(g, x, y, angle, s, s, [
        -52, 4, -28, -14, -12, -2, 8, -18, 28, -4, 56, 0, 26, 14, 6, 4, -18, 16, -36, 4,
      ])
        .fill({ color: primary, alpha: a * 0.92 })
        .stroke({ color: secondary, width: 2.4 * s, alpha: a })
      drawLineRot(g, x, y, angle, -46 * s, 0, 50 * s, 0).stroke({ color: core, width: 2.2 * s, alpha: a * 0.85 })
      break
    }

    case 'royal_blossom_mandala': {
      stage?.placeGlow(x, y, r * 1.1, primary, a * 0.5)
      const petals = 8
      for (let k = 0; k < petals; k++) {
        const pa = angle + (k / petals) * TAU + time * 0.9
        drawPolygon(g, x, y, pa, s, s, [6, 0, 20, -10, 38, 0, 20, 10])
          .fill({ color: k % 2 === 0 ? primary : secondary, alpha: a * 0.88 })
          .stroke({ color: core, width: 1.6 * s, alpha: a * 0.9 })
      }
      g.circle(x, y, 9 * s).fill({ color: core, alpha: a })
      break
    }

    case 'mecha_pincer_railgun': {
      stage?.placeGlow(x, y, r * 1.1, primary, a * 0.52)
      // Twin armored electromagnetic rails
      drawPolygon(g, x, y, angle, s, s, [-46, -20, 44, -16, 56, -8, -40, -8])
        .fill({ color: primary, alpha: a * 0.94 })
        .stroke({ color: core, width: 2 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [-46, 20, 44, 16, 56, 8, -40, 8])
        .fill({ color: primary, alpha: a * 0.94 })
        .stroke({ color: core, width: 2 * s, alpha: a })
      // Plasma beam core + electromagnetic coil arcs between rails
      drawLineRot(g, x, y, angle, -34 * s, 0, 62 * s, 0).stroke({ color: core, width: 6 * s, alpha: a })
      for (let k = -2; k <= 2; k++) {
        drawLineRot(g, x, y, angle, k * 16 * s, -9 * s, k * 16 * s, 9 * s).stroke({
          color: secondary,
          width: 2.2 * s,
          alpha: a * 0.9,
        })
      }
      break
    }

    case 'tectonic_horn_monolith': {
      stage?.placeGlow(x, y, r * 1.15, primary, a * 0.46)
      // Heavy curved basalt great-horn with glowing magma fissures
      drawPolygon(g, x, y, angle, s, s, [
        -44, -22, 4, -26, 46, -12, 62, 6, 22, 22, -24, 24, -48, 8,
      ])
        .fill({ color: 0x261d19, alpha: a * 0.96 })
        .stroke({ color: primary, width: 3.2 * s, alpha: a })
      drawLineRot(g, x, y, angle, -30 * s, -4 * s, 38 * s, 4 * s).stroke({ color: secondary, width: 3.5 * s, alpha: a })
      drawLineRot(g, x, y, angle, -10 * s, -14 * s, 18 * s, 14 * s).stroke({ color: core, width: 2 * s, alpha: a * 0.9 })
      break
    }

    case 'celestial_star_lance': {
      stage?.placeGlow(x, y, r * 1.05, primary, a * 0.5)
      drawLineRot(g, x, y, angle, -60 * s, 0, 42 * s, 0).stroke({ color: secondary, width: 4.5 * s, alpha: a })
      drawPolygon(g, x, y, angle, s, s, [20, -10, 68, 0, 20, 10])
        .fill({ color: core, alpha: a * 0.96 })
        .stroke({ color: primary, width: 2.4 * s, alpha: a })
      const cx = x + Math.cos(angle) * 18 * s
      const cy = y + Math.sin(angle) * 18 * s
      drawStarPoly(g, cx, cy, 4, 24 * s, 6 * s, angle + time * 1.4)
        .fill({ color: secondary, alpha: a * 0.94 })
        .stroke({ color: core, width: 1.8 * s, alpha: a })
      break
    }
  }
}

/**
 * Renders any of the 12 Full-Screen 1088x720 Ultimate Atmosphere Backdrops.
 */
export function paintBespokeAtmosphere(
  backGfx: Graphics,
  backStage: DeliveryStage,
  kind: AtmosphereKind,
  primary: number,
  secondary: number,
  core: number,
  progress: number,
  energy: number,
  time: number,
  dir: 1 | -1,
): void {
  const env = clamp(energy * smooth(Math.min(1, progress * 2.4)))
  if (env <= 0.01) return
  const cx = W * 0.5
  const cy = H * 0.44

  switch (kind) {
    case 'clockwork_chronosphere': {
      // Giant Roman astronomical clock dial spanning the entire arena sky
      const dialR = 250 + 36 * easeOut(progress)
      backStage.placeGlow(cx, cy, dialR * 1.25, primary, env * 0.42)
      backGfx.circle(cx, cy, dialR).stroke({ color: secondary, width: 5, alpha: env * 0.85 })
      backGfx.circle(cx, cy, dialR * 0.84).stroke({ color: primary, width: 3, alpha: env * 0.72 })
      backGfx.circle(cx, cy, dialR * 0.48).stroke({ color: core, width: 2, alpha: env * 0.55 })
      for (let h = 0; h < 12; h++) {
        const ang = (h / 12) * TAU - Math.PI * 0.5 + time * 0.08 * dir
        const r0 = dialR * 0.85
        const r1 = dialR * 0.98
        backGfx
          .moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0)
          .lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1)
          .stroke({ color: core, width: h % 3 === 0 ? 4.5 : 2.2, alpha: env * 0.88 })
      }
      // Ticking clock hands
      const hourAng = -Math.PI * 0.5 + time * 0.8 * dir
      const minAng = -Math.PI * 0.5 + time * 3.4 * dir
      backGfx.moveTo(cx, cy).lineTo(cx + Math.cos(hourAng) * dialR * 0.52, cy + Math.sin(hourAng) * dialR * 0.52)
        .stroke({ color: secondary, width: 6, alpha: env * 0.92 })
      backGfx.moveTo(cx, cy).lineTo(cx + Math.cos(minAng) * dialR * 0.78, cy + Math.sin(minAng) * dialR * 0.78)
        .stroke({ color: core, width: 3.5, alpha: env * 0.96 })
      backStage.placeRing(cx, cy, dialR * 0.68, primary, env * 0.5, 1, -time * 0.6)
      break
    }

    case 'yin_yang_eclipse': {
      // Split cosmic light/dark horizon + rotating Taiji eclipse disc overhead
      backGfx.rect(0, 0, W * 0.5, H).fill({ color: 0x050712, alpha: env * 0.42 })
      backGfx.rect(W * 0.5, 0, W * 0.5, H).fill({ color: secondary, alpha: env * 0.14 })
      const discR = 168 + 26 * easeOut(progress)
      const rot = time * 1.15 * dir
      backStage.placeGlow(cx, cy - 30, discR * 1.5, primary, env * 0.48)
      backGfx.circle(cx, cy - 30, discR).fill({ color: 0x090b16, alpha: env * 0.85 })
        .stroke({ color: secondary, width: 4, alpha: env * 0.9 })
      // Yang half arc + opposing yin/yang eyes
      const ox = Math.cos(rot) * discR * 0.48
      const oy = Math.sin(rot) * discR * 0.48
      backGfx.circle(cx + ox, cy - 30 + oy, discR * 0.48).fill({ color: core, alpha: env * 0.88 })
      backGfx.circle(cx - ox, cy - 30 - oy, discR * 0.48).fill({ color: 0x0d101f, alpha: env * 0.95 })
      backGfx.circle(cx + ox, cy - 30 + oy, discR * 0.14).fill({ color: 0x0d101f, alpha: env })
      backGfx.circle(cx - ox, cy - 30 - oy, discR * 0.14).fill({ color: core, alpha: env })
      backStage.placeRing(cx, cy - 30, discR * 1.22, primary, env * 0.72, 1, -rot)
      break
    }

    case 'heavens_cloud_palace': {
      // Golden swirling celestial cloud banks + imperial palace sunbeams
      backStage.placeGlow(cx, 120, 360, secondary, env * 0.46, 0.55)
      for (let i = 0; i < 7; i++) {
        const bx = (i / 6) * W
        const sway = Math.sin(time * 1.5 + i) * 28
        backGfx.poly([bx - 36, 0, bx + 36, 0, bx + 95 + sway, H, bx - 15 + sway, H])
          .fill({ color: i % 2 === 0 ? secondary : core, alpha: env * 0.11 })
      }
      for (let c = 0; c < 9; c++) {
        const cloudX = ((c * 148 + time * 42 * dir) % (W + 160)) - 80
        const cloudY = 72 + (c % 3) * 44
        backGfx.ellipse(cloudX, cloudY, 96, 32).fill({ color: primary, alpha: env * 0.28 })
        backGfx.ellipse(cloudX + 24, cloudY - 10, 68, 22).fill({ color: core, alpha: env * 0.34 })
      }
      backStage.placeRing(cx, 150, 210, secondary, env * 0.65, 0.28, time * 0.7)
      break
    }

    case 'abyssal_void_eye': {
      // Giant ominous purple eclipse eye opening in the upper sky
      const eyeY = 185
      const ew = 260 * easeOut(progress)
      const eh = 104 * smooth(progress)
      backStage.placeGlow(cx, eyeY, 310, primary, env * 0.55)
      backGfx.poly([cx - ew, eyeY, cx, eyeY - eh, cx + ew, eyeY, cx, eyeY + eh])
        .fill({ color: 0x0a0418, alpha: env * 0.92 })
        .stroke({ color: primary, width: 5, alpha: env * 0.92 })
      backGfx.circle(cx, eyeY, eh * 0.62).fill({ color: primary, alpha: env * 0.82 })
        .stroke({ color: secondary, width: 3.5, alpha: env })
      // Vertical slit pupil
      backGfx.ellipse(cx, eyeY, Math.max(8, eh * 0.14), eh * 0.54).fill({ color: 0x05010a, alpha: env })
      backGfx.circle(cx, eyeY, 9).fill({ color: core, alpha: env * 0.95 })
      backStage.placeRing(cx, eyeY, 215, secondary, env * 0.62, 0.42, time * 0.9)
      break
    }

    case 'crystalline_spider_cathedral': {
      // Full-screen vaulted crystal cobweb arches from all 4 corners
      backStage.placeGlow(cx, cy, 340, primary, env * 0.4)
      const corners: [number, number][] = [[0, 0], [W, 0], [0, H], [W, H]]
      for (const [kx, ky] of corners) {
        for (let i = 0; i < 6; i++) {
          const t = i / 5
          const tx = cx + (W * 0.5 - kx) * (t * 0.6 - 0.3)
          const ty = cy + (H * 0.5 - ky) * (t * 0.6 - 0.3)
          backGfx.moveTo(kx, ky).lineTo(tx, ty).stroke({ color: secondary, width: 2.2, alpha: env * 0.65 })
        }
      }
      for (const rr of [95, 185, 290, 410]) {
        const pts: number[] = []
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * TAU + time * 0.14 * dir
          pts.push(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr * 0.72)
        }
        backGfx.poly(pts).stroke({ color: primary, width: 2.5, alpha: env * 0.72 })
      }
      break
    }

    case 'aurora_prism_firmament': {
      // Swaying multi-band rainbow aurora curtains + refracted prism shafts
      const palette = [primary, secondary, 0x38bdf8, 0xc084fc, core]
      for (let b = 0; b < 5; b++) {
        const yBase = 85 + b * 48
        const col = palette[b % palette.length]
        const ribbon = backStage.allocRibbon()
        ribbon.setWave(0, yBase, W, yBase - 24, 34 + b * 6, 1.8, time * 2.2 + b * 1.1, 22, 34, col, env * 0.55)
      }
      for (let i = 0; i < 6; i++) {
        const rx = 120 + i * 168
        backGfx.moveTo(rx, 0).lineTo(rx + dir * 110, H).stroke({ color: core, width: 2.5, alpha: env * 0.28 })
      }
      backStage.placeGlow(cx, 175, 320, secondary, env * 0.36, 0.6)
      break
    }

    case 'nine_tail_blizzard_moon': {
      // Luminous ice moon + 9 sweeping blizzard tail arcs
      const mx = W * (dir > 0 ? 0.24 : 0.76)
      const my = 148
      backStage.placeGlow(mx, my, 240, secondary, env * 0.56)
      backGfx.circle(mx, my, 92).fill({ color: core, alpha: env * 0.88 })
        .stroke({ color: primary, width: 4, alpha: env * 0.9 })
      for (let t = 0; t < 9; t++) {
        const spread = (t - 4) * 32
        backStage.allocRibbon().setSpline(
          mx, my,
          cx + dir * 60, cy + spread * 1.1 + Math.sin(time * 3 + t) * 24,
          dir > 0 ? W : 0, cy + spread * 0.7,
          6, 20, 8, t % 2 === 0 ? primary : secondary, env * 0.52,
        )
      }
      break
    }

    case 'deep_sea_siren_sanctuary': {
      // Underwater refracting sunbeams + suspended Megiddo droplets
      for (let i = 0; i < 8; i++) {
        const sx = 90 + i * 130
        const sway = Math.sin(time * 2 + i * 0.8) * 24
        backGfx.poly([sx - 18, 0, sx + 18, 0, sx + 74 + sway, H, sx - 32 + sway, H])
          .fill({ color: i % 2 === 0 ? primary : secondary, alpha: env * 0.14 })
      }
      for (let d = 0; d < 14; d++) {
        const dx = 90 + ((d * 83) % (W - 180))
        const dy = 70 + ((d * 67 + Math.sin(time * 2 + d) * 18) % 260)
        backGfx.circle(dx, dy, 8 + (d % 3) * 3).fill({ color: core, alpha: env * 0.72 })
        backStage.placeFlare(dx, dy, 22, secondary, env * 0.65, time + d)
      }
      break
    }

    case 'molten_hellfire_rift': {
      // Flaming jagged sky fracture + rising magma embers & meteors
      backStage.placeGlow(cx, 175, 360, primary, env * 0.52, 0.52)
      const riftPts: number[] = []
      for (let i = 0; i <= 10; i++) {
        const rx = 80 + (i / 10) * (W - 160)
        const ry = 138 + Math.sin(i * 1.9 + time * 2) * 34
        riftPts.push(rx, ry)
      }
      for (let i = 0; i < riftPts.length - 2; i += 2) {
        backGfx.moveTo(riftPts[i], riftPts[i + 1]).lineTo(riftPts[i + 2], riftPts[i + 3])
          .stroke({ color: primary, width: 22, alpha: env * 0.62 })
          .moveTo(riftPts[i], riftPts[i + 1]).lineTo(riftPts[i + 2], riftPts[i + 3])
          .stroke({ color: core, width: 6, alpha: env * 0.94 })
      }
      scatterMotes(backStage, 18, cx, cy, W * 0.45, H * 0.35, dir, time, progress, primary, secondary, env * 0.85, 2.2)
      break
    }

    case 'cyber_orbital_grid': {
      // Sci-fi perspective laser lock-on floor grid + orbital targeting rings
      const horizonY = PET_Y - 120
      for (let i = 0; i <= 10; i++) {
        const xTop = cx + (i - 5) * 85
        const xBot = cx + (i - 5) * 235
        backGfx.moveTo(xTop, horizonY).lineTo(xBot, H).stroke({ color: primary, width: 1.8, alpha: env * 0.55 })
      }
      for (let r = 0; r < 6; r++) {
        const t = r / 5
        const gy = horizonY + t * t * (H - horizonY)
        backGfx.moveTo(0, gy).lineTo(W, gy).stroke({ color: secondary, width: 1.6, alpha: env * 0.48 })
      }
      backStage.placeRing(cx, 170, 180, primary, env * 0.72, 1, time * 1.2)
      backStage.placeRing(cx, 170, 125, core, env * 0.8, 1, -time * 1.8)
      break
    }

    case 'ancient_worldtree_canopy': {
      // Overarching golden-emerald Worldtree boughs & radiant spore canopy
      backStage.placeGlow(cx, 140, 350, primary, env * 0.48, 0.55)
      for (let b = 0; b < 7; b++) {
        const startX = b < 3 ? 0 : b > 3 ? W : cx
        const endX = 120 + b * 140
        const endY = 120 + (b % 3) * 48
        backStage.allocRibbon().setSpline(
          startX, 0, (startX + endX) * 0.5, endY * 0.6, endX, endY,
          28, 18, 6, b % 2 === 0 ? primary : secondary, env * 0.62,
        )
      }
      scatterMotes(backStage, 20, cx, 220, W * 0.44, 180, dir, time, progress, secondary, core, env * 0.86)
      break
    }

    case 'golden_imperial_throne': {
      // Concentric descending celestial halos & imperial light columns
      for (let ring = 0; ring < 3; ring++) {
        const ry = 95 + ring * 54
        const rr = 175 + ring * 68
        backStage.placeRing(cx, ry, rr, ring === 0 ? core : secondary, env * (0.85 - ring * 0.15), 0.24, time * (ring % 2 === 0 ? 1 : -1))
      }
      for (let col = -2; col <= 2; col++) {
        const lx = cx + col * 185
        backGfx.rect(lx - 22, 0, 44, H).fill({ color: col === 0 ? core : primary, alpha: env * (col === 0 ? 0.16 : 0.09) })
      }
      backStage.placeGlow(cx, 150, 290, secondary, env * 0.55)
      break
    }
  }
}

/**
 * Renders rank-gated Ultimate atmosphere escalation across the 8 canonical `AtmosphereAllowance` tiers:
 * - `none` (D/C/B/A): ZERO sky-dome or cosmic atmosphere.
 * - `focal` (S): Crisp focal champion crest/ring around caster & target without full-screen takeover.
 * - `horizon` (legendary): Warm mythic horizon band + rune arc.
 * - `field` (mega): Grounded kinetic energy field + radiant pillar rails.
 * - `dome` (mega_s): Layered astral silk dome + bespoke atmosphere (0.72x).
 * - `cosmic` (galaxy): Full 1088x720 nebula starfield vortex + bespoke atmosphere (1.0x).
 * - `seismic` (titan): Full 1088x720 reactor core + seismic tectonic floor fissures + bespoke atmosphere (1.1x).
 * - `sacred` (ancient): Full 1088x720 multi-ring divine Mandala eclipse + sun-crown + bespoke atmosphere (1.18x).
 */
export function paintRankAtmosphereTier(
  backGfx: Graphics,
  backStage: DeliveryStage,
  allowance: AtmosphereAllowance,
  atmosphereKind: AtmosphereKind,
  primary: number,
  secondary: number,
  core: number,
  progress: number,
  energy: number,
  time: number,
  dir: 1 | -1,
  homeX: number,
  targetX: number,
): void {
  if (allowance === 'none' || energy <= 0.01) return
  const env = clamp(energy) * smooth(clamp(progress * 1.45))
  if (env <= 0.01) return
  const cx = W * 0.5
  const cy = H * 0.34
  const floorY = PET_Y + 76

  if (allowance === 'focal') {
    // Rank S: Crisp focal crest & emblem without full-screen cosmic sky-dome takeover!
    backStage.placeRing(homeX, PET_Y - 26, 78 + 54 * easeOut(progress), secondary, env * 0.72, 1, time * 1.4 * dir)
    backStage.placeRing(targetX, PET_Y - 28, 62 + 68 * easeOut(progress), primary, env * 0.65, 1, -time * 1.6 * dir)
    backStage.placeGlow(targetX, PET_Y - 30, 128, primary, env * 0.36)
    drawStarPoly(backGfx, homeX, PET_Y - 28, 8, 52 + 22 * progress, 24 + 10 * progress, time * 0.9 * dir)
      .stroke({ color: secondary, width: 2.2, alpha: env * 0.62 })
    return
  }

  if (allowance === 'horizon') {
    // Legendary: Warm mythic horizon band + sweeping ancient rune arc
    backGfx.rect(0, PET_Y - 120, W, 195).fill({ color: primary, alpha: env * 0.14 })
    backGfx.moveTo(0, PET_Y - 18).lineTo(W, PET_Y - 18).stroke({ color: secondary, width: 3.5, alpha: env * 0.65 })
    backStage.placeGlow(cx, PET_Y - 30, 260, primary, env * 0.42, 0.48)
    backStage.placeRing(cx, PET_Y - 24, 210 + 95 * easeOut(progress), secondary, env * 0.62, 0.34, time * 0.9 * dir)
    for (let i = 0; i < 8; i++) {
      const rx = (i + 0.5) * (W / 8)
      drawStarPoly(backGfx, rx, PET_Y - 82 + Math.sin(time * 2 + i) * 14, 4, 14, 5, time + i)
        .fill({ color: i % 2 === 0 ? secondary : core, alpha: env * 0.52 })
    }
    return
  }

  if (allowance === 'field') {
    // Mega: Full battleground kinetic weapon-field + energy rail pillars
    backGfx.rect(0, PET_Y - 170, W, 270).fill({ color: primary, alpha: env * 0.16 })
    for (let k = -3; k <= 3; k++) {
      const lx = cx + k * 145
      backGfx.moveTo(lx, PET_Y - 190).lineTo(lx + dir * 24, floorY + 24)
        .stroke({ color: k % 2 === 0 ? secondary : primary, width: 2.4, alpha: env * 0.42 })
    }
    backStage.placeRing(cx, floorY, 340 + 80 * easeOut(progress), secondary, env * 0.72, 0.24, time * 1.4 * dir)
    backStage.placeRing(targetX, floorY, 150 + 70 * easeOut(progress), core, env * 0.68, 0.26, -time * 2.1 * dir)
    backStage.placeGlow(cx, PET_Y - 20, 310, primary, env * 0.46)
    return
  }

  if (allowance === 'dome') {
    // Mega S: Layered arcane astral silk dome + 0.72x bespoke atmosphere
    paintBespokeAtmosphere(backGfx, backStage, atmosphereKind, primary, secondary, core, progress, energy * 0.72, time, dir)
    backGfx.ellipse(cx, PET_Y + 40, 480, 340).stroke({ color: secondary, width: 3.5, alpha: env * 0.62 })
    backGfx.ellipse(cx, PET_Y + 40, 390, 270).stroke({ color: core, width: 2.2, alpha: env * 0.48 })
    backStage.placeGlow(cx, cy, 320, secondary, env * 0.44)
    return
  }

  if (allowance === 'cosmic') {
    // Galaxy: Full 1088x720 cosmic nebula starfield domain + 1.0x bespoke atmosphere
    paintBespokeAtmosphere(backGfx, backStage, atmosphereKind, primary, secondary, core, progress, energy, time, dir)
    backStage.placeGlow(cx, cy, 420, primary, env * 0.52)
    backStage.placeRing(cx, cy, 240 + 130 * easeOut(progress), secondary, env * 0.78, 0.42, time * 1.5 * dir)
    backStage.placeRing(cx, cy, 360 + 90 * easeOut(progress), primary, env * 0.56, 0.34, -time * 1.1 * dir)
    for (let s = 0; s < 22; s++) {
      const a = s * 2.39996 + time * 0.45 * dir
      const r = 80 + ((s * 43) % 360)
      const sx = cx + Math.cos(a) * r
      const sy = cy + Math.sin(a) * r * 0.58
      backGfx.circle(sx, sy, 2 + (s % 3) * 1.4).fill({ color: s % 3 === 0 ? core : secondary, alpha: env * 0.85 })
    }
    return
  }

  if (allowance === 'seismic') {
    // Titan: Full 1088x720 seismic reactor core + tectonic floor-shatter cracks + 1.1x bespoke atmosphere
    paintBespokeAtmosphere(backGfx, backStage, atmosphereKind, primary, secondary, core, progress, clamp(energy * 1.1), time, dir)
    backStage.placeGlow(cx, cy + 20, 440, 0xf97316, env * 0.42)
    backStage.placeRing(cx, cy + 16, 175 + 95 * easeOut(progress), 0x22d3ee, env * 0.85, 1, time * 1.8 * dir)
    backStage.placeRing(cx, floorY, 390 + 120 * easeOut(progress), 0xf97316, env * 0.82, 0.25, -time * 1.2 * dir)
    // Seismic floor fracture fissures across arena
    for (let f = 0; f < 7; f++) {
      const fx = 110 + f * 145
      backGfx
        .moveTo(fx, floorY + 35)
        .lineTo(fx + (f % 2 === 0 ? 32 : -28), floorY - 8)
        .lineTo(fx + (f % 2 === 0 ? -18 : 26), floorY - 54)
        .stroke({ color: f % 2 === 0 ? 0xf97316 : 0x22d3ee, width: 4.5, alpha: env * 0.85 })
    }
    return
  }

  // Ancient (`sacred`): Full 1088x720 multi-ring divine Mandala eclipse + radiant crown + 1.18x bespoke atmosphere
  paintBespokeAtmosphere(backGfx, backStage, atmosphereKind, primary, secondary, core, progress, clamp(energy * 1.18), time, dir)
  backStage.placeGlow(cx, cy, 480, 0xfef08a, env * 0.58)
  backGfx.circle(cx, cy, 86).fill({ color: 0x0b0a18, alpha: env * 0.72 })
    .stroke({ color: 0xfef08a, width: 6, alpha: env * 0.96 })
  for (let ring = 0; ring < 3; ring++) {
    const rr = 138 + ring * 82 + 34 * easeOut(progress)
    const rot = time * (ring % 2 === 0 ? 1.1 : -0.85) * dir
    backStage.placeRing(cx, cy, rr, ring === 0 ? 0xfef08a : ring === 1 ? secondary : primary, env * (0.92 - ring * 0.14), 1, rot)
    drawStarPoly(backGfx, cx, cy, 12, rr * 0.95, rr * 0.74, rot)
      .stroke({ color: ring === 0 ? 0xfef08a : 0xf59e0b, width: 2.6 - ring * 0.5, alpha: env * (0.78 - ring * 0.16) })
  }
  for (let ray = 0; ray < 12; ray++) {
    const a = (ray / 12) * TAU + time * 0.32 * dir
    backGfx
      .moveTo(cx + Math.cos(a) * 115, cy + Math.sin(a) * 115)
      .lineTo(cx + Math.cos(a) * 520, cy + Math.sin(a) * 520)
      .stroke({ color: ray % 2 === 0 ? 0xfef08a : secondary, width: 3.2, alpha: env * 0.34 })
  }
}

/**
 * Executes any of the 12 TrajectoryPatterns using the Pet's bespoke WeaponPropMotif & emitters.
 */
export function paintBespokeTrajectory(
  ctx: DeliveryAttackContext,
  backStage: DeliveryStage,
  frontStage: DeliveryStage,
  spec: TierActionSpec,
  emitters: BespokeEmitterSet,
  actionKind: StrikeKind,
  climaxMotif?: WeaponPropMotif,
  rankFeel?: RankGameFeelMetrics,
): void {
  const { backGfx, frontGfx, groundGfx, homeX, targetX, dir, wind, q, decay, time } = ctx
  const energy = wind * (1 - smooth(decay))
  if (energy <= 0.01) return

  const isBasic = actionKind === 'sword_strike'
  const isRage = actionKind === 'rage_skill'
  const isUltimate = actionKind === 'card_cast'
  const act = actionScale(actionKind)
  const feel = rankFeel ?? resolveRankGameFeel(ctx.effectiveRank, ctx.petForm)
  const rScale = feel.vfxScale

  const primary = hex(spec.primaryColor, ctx.primary)
  const secondary = hex(spec.secondaryColor, ctx.secondary)
  const core = hex(spec.coreColor, 0xffffff)

  const targetY = PET_Y - 32
  const floorY = PET_Y + 76
  const baseScale = clamp(spec.scaleMul * act.scale * rScale * (isBasic ? 0.78 : isUltimate ? 1.18 : 1.0)) * 2.2
  const scale = Math.max(0.45, Math.min(2.9, spec.scaleMul * act.scale * rScale * (isBasic ? 0.74 : 1.0)))
  const rawCount = Math.max(1, Math.round(spec.salvoCount * (0.85 + (feel.order / 10) * 0.3)))
  const count = isBasic ? Math.min(3, rawCount) : isUltimate ? Math.min(16, rawCount + 2) : Math.min(10, rawCount)
  const spin = spec.spinSpeed * time * dir
  const sweep = smooth(q)

  const emitterFor = (idx: number): Vec2 => {
    if (emitters.satellites.length > 0) {
      return emitters.satellites[idx % emitters.satellites.length]
    }
    return idx % 2 === 0 ? emitters.castEmitter : emitters.weaponTip
  }

  const traj: TrajectoryPattern = spec.trajectory

  switch (traj) {
    case 'melee_arc_cleave': {
      const arcProg = smooth(clamp((q - 0.1) / 0.78))
      const slices = Math.min(isBasic ? 1 : isUltimate ? 3 : 2, count)
      for (let i = 0; i < slices; i++) {
        const sq = smooth(clamp((arcProg - i * 0.16) / (1 - i * 0.12)))
        if (sq <= 0.01) continue
        const ang = dir * (-1.05 + sq * 2.1) + (i - (slices - 1) * 0.5) * 0.35
        const px = targetX - dir * 32 + Math.cos(ang) * 76 * dir
        const py = targetY + Math.sin(ang) * 78
        drawDualRibbon(
          frontStage,
          targetX - dir * 92,
          targetY - 72 + i * 26,
          px + dir * 24,
          py,
          targetX + dir * 56,
          targetY + 64 - i * 24,
          16 * scale,
          primary,
          secondary,
          energy * 0.9,
        )
        drawWeaponPropMotif(
          frontGfx,
          frontStage,
          spec.motif,
          px,
          py,
          ang + spin * 0.25,
          scale * (1 + i * 0.1),
          dir,
          primary,
          secondary,
          core,
          energy * 0.96,
          time,
          i,
        )
      }
      break
    }

    case 'polearm_pierce_rush': {
      const thrusts = Math.min(isBasic ? 1 : isUltimate ? 4 : 3, count)
      for (let i = 0; i < thrusts; i++) {
        const tq = clamp((q - i * 0.12) / 0.76)
        if (tq <= 0) continue
        const o = emitterFor(i)
        const ease = easeOut(tq)
        const offY = (i - (thrusts - 1) * 0.5) * 32
        const px = o.x + (targetX + dir * 24 - o.x) * ease
        const py = o.y + (targetY + offY - o.y) * ease
        const ang = Math.atan2(targetY + offY - o.y, targetX - o.x)
        drawDualRibbon(frontStage, o.x, o.y, (o.x + px) * 0.5, (o.y + py) * 0.5, px, py, 12 * scale, primary, core, energy * 0.88)
        drawWeaponPropMotif(frontGfx, frontStage, spec.motif, px, py, ang, scale * 0.95, dir, primary, secondary, core, energy, time, i)
        frontStage.placeRing(px - Math.cos(ang) * 28, py - Math.sin(ang) * 28, 22 + 26 * ease, secondary, energy * 0.8, 1.4, ang)
      }
      break
    }

    case 'multi_fan_salvo': {
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0 : i / (count - 1) - 0.5
        const tq = clamp((q - Math.abs(frac) * 0.22) / 0.78)
        if (tq <= 0) continue
        const o = emitterFor(i)
        const e = easeOut(tq)
        const cx = (o.x + targetX) * 0.5
        const cy = Math.min(o.y, targetY) - 65 + frac * 170
        const mt = 1 - e
        const px = mt * mt * o.x + 2 * mt * e * cx + e * e * targetX
        const py = mt * mt * o.y + 2 * mt * e * cy + e * e * (targetY + frac * 42)
        const vx = 2 * mt * (cx - o.x) + 2 * e * (targetX - cx)
        const vy = 2 * mt * (cy - o.y) + 2 * e * (targetY + frac * 42 - cy)
        const ang = Math.atan2(vy, vx) + spin * 0.35
        drawDualRibbon(frontStage, o.x, o.y, cx, cy, px, py, 8 * scale, primary, secondary, energy * 0.76)
        drawWeaponPropMotif(frontGfx, frontStage, spec.motif, px, py, ang, scale * 0.82, dir, primary, secondary, core, energy * 0.95, time, i)
      }
      break
    }

    case 'orbital_converge_beams': {
      const beamCount = Math.max(2, Math.min(8, count))
      for (let i = 0; i < beamCount; i++) {
        const aFrac = beamCount === 1 ? 0 : i / (beamCount - 1) - 0.5
        const useSat = emitters.satellites[i]
        const sx = useSat ? useSat.x : homeX + dir * (95 + Math.cos(aFrac * 2.2) * 90)
        const sy = useSat ? useSat.y : PET_Y - 125 + aFrac * 185
        const bq = smooth(clamp((q - i * 0.06) / 0.64))
        const ex = sx + (targetX - sx) * bq
        const ey = sy + (targetY - sy) * bq
        const ang = Math.atan2(targetY - sy, targetX - sx)
        // Rotating arcane turret halo around each orbital emitter
        backStage.placeRing(sx, sy, (28 + 14 * bq) * scale, secondary, energy * 0.82, 1, time * 3.2 * (i % 2 === 0 ? 1 : -1))
        drawWeaponPropMotif(backGfx, backStage, spec.motif, sx, sy, ang, scale * 0.78, dir, primary, secondary, core, energy * 0.95, time, i)
        if (bq > 0.04) {
          frontGfx.moveTo(sx, sy).lineTo(ex, ey).stroke({ color: primary, width: 16 * scale * bq, alpha: energy * 0.68 })
          frontGfx.moveTo(sx, sy).lineTo(ex, ey).stroke({ color: core, width: 5.5 * scale * bq, alpha: energy * 0.98 })
          drawDualWaveRibbon(frontStage, sx, sy, ex, ey, 10, 2.8, time * 9 + i, 9 * scale, primary, secondary, energy * 0.85)
          drawDualWaveRibbon(frontStage, sx, sy, ex, ey, -9, 2.8, -time * 9 + i, 6 * scale, secondary, core, energy * 0.72)
          frontStage.placeFlare(ex, ey, 30 * scale, core, energy * 0.94, time * 4 + i)
        }
      }
      if (q > 0.45) {
        const convQ = smooth(clamp((q - 0.45) / 0.55))
        frontStage.placeGlow(targetX, targetY, (64 + 88 * convQ) * scale, primary, energy * 0.68 * convQ)
        frontStage.placeRing(targetX, targetY, (32 + 92 * convQ) * scale, core, energy * 0.9 * (1 - convQ * 0.3), 1, time * 4 * dir)
      }
      break
    }

    case 'sky_drop_colossus': {
      // Phase A: Glowing diagonal sky-rift portal tears open high in the upper sky before colossal meteors rain diagonally!
      const portalX = targetX - dir * 165
      const portalY = 44
      const riftEnv = smooth(clamp(q / 0.18)) * (1 - smooth(clamp((q - 0.78) / 0.22)))
      if (riftEnv > 0.01) {
        backStage.placeGlow(portalX, portalY, 185 * scale, primary, energy * 0.65 * riftEnv, 0.45)
        backStage.placeRing(portalX, portalY, (95 + 48 * riftEnv) * scale, secondary, energy * 0.88 * riftEnv, 0.34, time * 2.4 * dir)
        backStage.placeRing(portalX, portalY, (62 + 30 * riftEnv) * scale, core, energy * 0.94 * riftEnv, 0.3, -time * 3.1 * dir)
      }
      if (q < 0.42) {
        const callEnv = smooth(clamp(q / 0.15)) * (1 - smooth(clamp((q - 0.22) / 0.2)))
        const o = emitters.castEmitter
        if (callEnv > 0.01) {
          frontGfx.moveTo(o.x, o.y).lineTo(portalX, portalY)
            .stroke({ color: primary, width: 12 * scale * callEnv, alpha: energy * 0.52 * callEnv })
          frontGfx.moveTo(o.x, o.y).lineTo(portalX, portalY)
            .stroke({ color: core, width: 4 * scale * callEnv, alpha: energy * 0.9 * callEnv })
        }
      }
      const drops = Math.min(isBasic ? 1 : isUltimate ? 5 : 3, Math.max(isBasic ? 1 : 2, count))
      for (let i = 0; i < drops; i++) {
        const dq = clamp((q - 0.12 - i * 0.1) / 0.68)
        if (dq <= 0) continue
        const spread = (i - (drops - 1) * 0.5) * 78
        const startX = portalX + spread * 0.65
        const startY = portalY - 26 - (i % 2) * 28
        const landX = targetX + spread
        const landY = floorY - 22
        const easeDrop = dq * dq
        const dropX = startX + (landX - startX) * easeDrop
        const dropY = startY + (landY - startY) * easeDrop
        const fallAng = Math.atan2(landY - startY, landX - startX)
        // Concentric target-locking warning runes on arena floor
        backStage.placeRing(landX, floorY, (42 + 64 * dq) * scale, primary, energy * 0.78, 0.28, time * 2.4 + i)
        backStage.placeRing(landX, floorY, (22 + 34 * dq) * scale, core, energy * 0.85, 0.26, -time * 3 + i)
        // Burning/crystalline diagonal atmospheric wake plume
        drawDualRibbon(frontStage, startX, startY, (startX + dropX) * 0.5, (startY + dropY) * 0.5, dropX, dropY, 20 * scale, primary, secondary, energy * 0.9)
        frontGfx.moveTo(startX, startY).lineTo(dropX, dropY)
          .stroke({ color: core, width: 4.5 * scale, alpha: energy * 0.88 })
        drawWeaponPropMotif(
          frontGfx,
          frontStage,
          spec.motif,
          dropX,
          dropY,
          fallAng + spin * 0.08,
          scale * (i === 0 ? 1.28 : 0.92),
          dir,
          primary,
          secondary,
          core,
          energy,
          time,
          i,
        )
        if (dq > 0.72) {
          const slam = smooth((dq - 0.72) / 0.28)
          pressure(groundGfx, landX, slam, primary, 155 * scale)
          frontStage.placeRing(landX, floorY, (58 + 148 * slam) * scale, secondary, energy * (1 - slam * 0.38), 0.28)
          // Flying molten/crystal crater shards
          for (let s = -2; s <= 2; s++) {
            const sx = landX + s * (26 + 44 * slam) * scale
            const sy = floorY - (18 + (3 - Math.abs(s)) * 28) * Math.sin(slam * Math.PI)
            drawPolygon(frontGfx, sx, sy, s * 0.6 + slam * 3, scale * 0.6, scale * 0.6, [-9, -5, 2, -10, 10, 0, 3, 9, -8, 6])
              .fill({ color: s % 2 === 0 ? core : secondary, alpha: energy * (1 - slam * 0.5) })
          }
        }
      }
      break
    }

    case 'zigzag_phantom_blitz': {
      const hops = Math.max(3, Math.min(7, count + 2))
      const pts: Vec2[] = [emitters.weaponTip]
      for (let i = 1; i < hops; i++) {
        const t = i / (hops - 1)
        const sx = homeX + (targetX - homeX) * (0.35 + 0.65 * t) + (i % 2 === 0 ? 1 : -1) * dir * 68
        const sy = targetY + (i % 2 === 0 ? -74 : 58) * (1 - t * 0.35)
        pts.push({ x: sx, y: sy })
      }
      pts.push({ x: targetX, y: targetY })

      const activeSegs = Math.floor(sweep * (pts.length - 1)) + 1
      for (let i = 1; i < Math.min(pts.length, activeSegs + 1); i++) {
        const a = pts[i - 1]
        const b = pts[i]
        const segQ = clamp(sweep * (pts.length - 1) - (i - 1))
        const ex = a.x + (b.x - a.x) * segQ
        const ey = a.y + (b.y - a.y) * segQ
        const ang = Math.atan2(b.y - a.y, b.x - a.x)
        drawDualRibbon(frontStage, a.x, a.y, (a.x + ex) * 0.5, (a.y + ey) * 0.5, ex, ey, 11 * scale, primary, core, energy * 0.92)
        if (i === activeSegs || segQ >= 0.99) {
          drawWeaponPropMotif(frontGfx, frontStage, spec.motif, ex, ey, ang, scale * 0.85, dir, primary, secondary, core, energy * 0.92, time, i)
          frontStage.placeFlare(ex, ey, 26 * scale, core, energy * 0.95, ang)
        }
      }
      break
    }

    case 'ground_erupting_wave': {
      // Glowing jagged tectonic fault-line fissure racing along floorY ahead of progressively taller monolith spires!
      const faultEndX = homeX + dir * 50 + (targetX - homeX - dir * 20) * smooth(clamp(q * 1.25))
      const segs = 7
      let fx0 = homeX + dir * 48
      let fy0 = floorY + 2
      for (let s = 1; s <= segs; s++) {
        const t = s / segs
        const fx1 = homeX + dir * 48 + (faultEndX - (homeX + dir * 48)) * t
        const fy1 = floorY + (s % 2 === 0 ? -7 : 8) * Math.sin(t * Math.PI)
        groundGfx.moveTo(fx0, fy0).lineTo(fx1, fy1).stroke({ color: primary, width: (7 + t * 5) * scale, alpha: energy * 0.78 })
        groundGfx.moveTo(fx0, fy0).lineTo(fx1, fy1).stroke({ color: core, width: 2.6 * scale, alpha: energy * 0.96 })
        fx0 = fx1
        fy0 = fy1
      }
      const pillars = Math.max(3, Math.min(7, count))
      for (let i = 0; i < pillars; i++) {
        const frac = (i + 1) / pillars
        const pq = clamp((q - frac * 0.34) / 0.56)
        if (pq <= 0) continue
        const rise = easeOut(pq)
        const px = homeX + dir * 68 + (targetX - homeX - dir * 52) * frac
        const spireHeight = (88 + frac * 112) * rise * scale
        const py = floorY + 20 - spireHeight
        const spireScale = scale * (0.62 + frac * 0.76)
        pressure(groundGfx, px, rise, primary, (74 + frac * 78) * scale)
        // Jagged crystal/thorn/tectonic monolith body rising from floorY
        const baseW = (18 + frac * 16) * scale
        frontGfx.poly([
          px - baseW, floorY + 12,
          px - baseW * 0.45 + dir * 10, py + spireHeight * 0.32,
          px + dir * 16 * frac, py - 14 * scale,
          px + baseW * 0.55 + dir * 8, py + spireHeight * 0.38,
          px + baseW, floorY + 12,
        ])
          .fill({ color: i % 2 === 0 ? primary : secondary, alpha: energy * 0.85 * rise })
          .stroke({ color: core, width: 2.2 * scale, alpha: energy * 0.95 * rise })
        drawWeaponPropMotif(
          frontGfx,
          frontStage,
          spec.motif,
          px,
          py,
          -Math.PI * 0.5 + dir * 0.16,
          spireScale,
          dir,
          primary,
          secondary,
          core,
          energy * rise,
          time,
          i,
        )
      }
      break
    }

    case 'refracting_lens_matrix': {
      // Rimuru Megiddo-style suspended hexagonal water/crystal mirror-prism lenses firing converging high-pressure kill-beams!
      const nodes = Math.max(4, Math.min(7, count + 1))
      const lenses: Vec2[] = []
      for (let i = 0; i < nodes; i++) {
        const ang = -Math.PI * 0.86 + (i / Math.max(1, nodes - 1)) * Math.PI * 0.88
        const lx = (homeX + targetX) * 0.5 + Math.cos(ang) * 245 * dir
        const ly = PET_Y - 135 + Math.sin(ang) * 145
        lenses.push({ x: lx, y: ly })
      }
      let prev = emitters.castEmitter
      for (let i = 0; i < lenses.length; i++) {
        const lq = smooth(clamp((q - i * 0.06) / 0.38))
        if (lq <= 0.01) continue
        const node = lenses[i]
        // Thin luminous relay beam charging each suspended mirror lens
        frontGfx.moveTo(prev.x, prev.y).lineTo(node.x, node.y)
          .stroke({ color: secondary, width: 5.5 * scale * lq, alpha: energy * 0.78 })
        frontGfx.moveTo(prev.x, prev.y).lineTo(node.x, node.y)
          .stroke({ color: core, width: 2 * scale * lq, alpha: energy * 0.96 })
        // Hexagonal suspended mirror-prism frame
        const lensR = (24 + 8 * lq) * scale
        drawPolygon(frontGfx, node.x, node.y, spin * 0.4 + i * 0.5, 1, 1, [
          0, -lensR, lensR * 0.86, -lensR * 0.5, lensR * 0.86, lensR * 0.5, 0, lensR, -lensR * 0.86, lensR * 0.5, -lensR * 0.86, -lensR * 0.5,
        ])
          .fill({ color: secondary, alpha: energy * 0.28 * lq })
          .stroke({ color: core, width: 2.6 * scale, alpha: energy * 0.95 * lq })
        drawWeaponPropMotif(frontGfx, frontStage, spec.motif, node.x, node.y, spin + i * 0.7, scale * 0.72, dir, primary, secondary, core, energy * lq, time, i)
        // Pressurized refracted kill-beams slicing straight through (targetX, targetY)!
        if (q > 0.24) {
          const fq = smooth(clamp((q - 0.24 - i * 0.04) / 0.5))
          const bx = node.x + (targetX - node.x) * fq
          const by = node.y + (targetY - node.y) * fq
          frontGfx.moveTo(node.x, node.y).lineTo(bx, by)
            .stroke({ color: primary, width: 15 * scale * fq, alpha: energy * 0.72 })
          frontGfx.moveTo(node.x, node.y).lineTo(bx, by)
            .stroke({ color: secondary, width: 8 * scale * fq, alpha: energy * 0.88 })
          frontGfx.moveTo(node.x, node.y).lineTo(bx, by)
            .stroke({ color: core, width: 3.5 * scale * fq, alpha: energy * 0.98 })
          frontStage.placeFlare(bx, by, 28 * scale, core, energy * fq, time * 5 + i)
        }
        prev = node
      }
      if (q > 0.52) {
        const domeQ = smooth(clamp((q - 0.52) / 0.48))
        frontStage.placeRing(targetX, targetY, (44 + 118 * domeQ) * scale, core, energy * (1 - domeQ * 0.35), 0.82, time * 4)
        frontStage.placeGlow(targetX, targetY, (72 + 95 * domeQ) * scale, secondary, energy * 0.72 * domeQ)
      }
      break
    }

    case 'escalating_cannon_barrage': {
      // Multi-shot escalating laser salvo ("bắn nhiều phát, phát sau tăng dần"): each wave escalates in width, rings & detonation!
      const waves = isBasic ? 2 : isUltimate ? 4 : 3
      for (let w = 0; w < waves; w++) {
        const wq = clamp((q - w * 0.16) / 0.52)
        if (wq <= 0) continue
        const crescendo = 0.62 + (w / Math.max(1, waves - 1)) * 1.05
        const o = emitterFor(w)
        const offY = (w % 2 === 0 ? -1 : 1) * (16 + w * 9)
        const ease = easeOut(wq)
        const ex = o.x + (targetX - o.x) * ease
        const ey = o.y + (targetY + offY - o.y) * ease
        const ang = Math.atan2(targetY + offY - o.y, targetX - o.x)
        // Stacked focusing muzzle rings ahead of emitter
        for (let m = 0; m < 2; m++) {
          const mx = o.x + Math.cos(ang) * (24 + m * 28) * crescendo
          const my = o.y + Math.sin(ang) * (24 + m * 28) * crescendo
          frontStage.placeRing(mx, my, (18 + m * 12) * scale * crescendo, m === 0 ? core : secondary, energy * 0.88, 0.38, ang)
        }
        drawWeaponPropMotif(backGfx, backStage, spec.motif, o.x, o.y, ang, scale * 0.82 * crescendo, dir, primary, secondary, core, energy, time, w)
        frontGfx.moveTo(o.x, o.y).lineTo(ex, ey)
          .stroke({ color: w % 2 === 0 ? primary : secondary, width: 15 * scale * crescendo, alpha: energy * 0.76 })
        frontGfx.moveTo(o.x, o.y).lineTo(ex, ey)
          .stroke({ color: core, width: 5.5 * scale * crescendo, alpha: energy * 0.98 })
        drawDualWaveRibbon(frontStage, o.x, o.y, ex, ey, 10 * crescendo, 3.0, time * 10 + w, 10 * scale * crescendo, primary, secondary, energy * 0.86)
        frontStage.placeFlare(ex, ey, (26 + w * 12) * scale * crescendo, core, energy * 0.96, time * 5 + w)
        if (ease > 0.7) {
          const det = smooth((ease - 0.7) / 0.3)
          frontStage.placeRing(targetX, targetY + offY, (42 + w * 38) * scale * det, w === waves - 1 ? core : secondary, energy * (1 - det * 0.45), 0.78, ang)
        }
      }
      break
    }

    case 'whirlpool_spiral_surge': {
      // Phase A: Surging multi-crest anime tidal/dragon torrent racing across the arena floor!
      const travelQ = smooth(clamp(q / 0.38))
      const o = emitters.castEmitter
      if (q < 0.62) {
        const lx = o.x + (targetX - o.x) * travelQ
        const ly = o.y + (targetY - o.y) * travelQ - 38 * Math.sin(travelQ * Math.PI)
        const fadeLead = 1 - smooth(clamp((q - 0.36) / 0.26))
        drawDualWaveRibbon(frontStage, o.x, o.y, lx, ly, 16, 2.8, time * 8, 18 * scale, primary, core, energy * 0.94 * fadeLead)
        drawDualWaveRibbon(frontStage, o.x, o.y + 24, lx, ly + 18, -14, 2.4, time * 6.5, 13 * scale, secondary, primary, energy * 0.82 * fadeLead)
        drawWeaponPropMotif(frontGfx, frontStage, spec.motif, lx, ly, Math.atan2(targetY - o.y, targetX - o.x), scale * 0.88, dir, primary, secondary, core, energy * fadeLead, time, 0)
      }
      // Phase B: Rising multi-ring elemental maelstrom column engulfing the target!
      const arriveQ = smooth(clamp((q - 0.24) / 0.76))
      if (arriveQ > 0.01) {
        const spirals = Math.max(4, Math.min(7, count))
        backStage.placeRing(targetX, floorY, (58 + 132 * arriveQ) * scale, primary, energy * 0.82 * arriveQ, 0.28, time * 3.8 * dir)
        backStage.placeRing(targetX, targetY - 24 * arriveQ, (42 + 86 * arriveQ) * scale, core, energy * 0.74 * arriveQ, 0.26, -time * 4.5 * dir)
        for (let i = 0; i < spirals; i++) {
          const level = i / Math.max(1, spirals - 1)
          const ang = (i / spirals) * TAU + arriveQ * 5.2 * dir + time * 2.6 * dir
          const rad = (158 - 76 * arriveQ - level * 34) * scale
          const ringY = floorY - 18 - level * 155 * arriveQ
          const px = targetX + Math.cos(ang) * rad
          const py = ringY + Math.sin(ang) * rad * 0.38
          frontStage.allocRibbon().setArc(
            targetX,
            ringY,
            rad,
            rad * 0.36,
            ang - 1.35 * dir,
            ang,
            (13 - level * 3) * scale,
            i % 2 === 0 ? primary : core,
            energy * 0.88 * arriveQ,
          )
          drawWeaponPropMotif(frontGfx, frontStage, spec.motif, px, py, ang + Math.PI * 0.5, scale * 0.78, dir, primary, secondary, core, energy * 0.94 * arriveQ, time, i)
        }
      }
      break
    }

    case 'clockwork_card_arena': {
      // Phase A: Cards / sigils launch in an arc from Caster to surround target, then lock & snap inward!
      const ringCount = Math.max(4, Math.min(8, count + 1))
      const arriveQ = smooth(clamp(q / 0.44))
      const lockPhase = smooth(clamp((q - 0.56) / 0.44))
      const radius = (162 * (1 - lockPhase * 0.74) + 18) * Math.max(0.8, scale * 0.85)
      const o = emitters.castEmitter
      if (arriveQ > 0.35) {
        backStage.placeRing(targetX, targetY, radius * 1.04, secondary, energy * 0.68 * arriveQ, 0.92, time * 1.8 * dir)
      }
      for (let i = 0; i < ringCount; i++) {
        const ang = (i / ringCount) * TAU + time * 2.4 * dir * (1 - lockPhase * 0.4)
        const tx = targetX + Math.cos(ang) * radius
        const ty = targetY + Math.sin(ang) * radius * 0.76
        const px = o.x + (tx - o.x) * arriveQ
        const py = o.y + (ty - o.y) * arriveQ - 28 * Math.sin(arriveQ * Math.PI)
        if (lockPhase > 0.1) {
          frontGfx.moveTo(px, py).lineTo(targetX, targetY)
            .stroke({ color: primary, width: 4.5 * scale * lockPhase, alpha: energy * 0.82 })
        }
        drawWeaponPropMotif(
          frontGfx,
          frontStage,
          spec.motif,
          px,
          py,
          ang + Math.PI * 0.5 + spin * 0.5,
          scale * (0.76 + lockPhase * 0.2),
          dir,
          primary,
          secondary,
          core,
          energy * 0.96,
          time,
          i,
        )
      }
      break
    }

    case 'chain_bind_detonation': {
      // 4 luminous chains shoot from arena anchors to bind targetX, targetY and detonate!
      const anchors: Vec2[] = [
        emitters.castEmitter,
        { x: targetX - dir * 210, y: PET_Y - 175 },
        { x: targetX + dir * 165, y: PET_Y - 165 },
        { x: targetX - dir * 185, y: floorY - 10 },
      ]
      const bindQ = smooth(clamp(q / 0.62))
      const snapQ = smooth(clamp((q - 0.62) / 0.38))
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i]
        const ex = a.x + (targetX - a.x) * bindQ
        const ey = a.y + (targetY - a.y) * bindQ
        const ang = Math.atan2(targetY - a.y, targetX - a.x)
        drawDualWaveRibbon(frontStage, a.x, a.y, ex, ey, 12 * (1 - snapQ), 2.5, time * 6 + i, 10 * scale, primary, secondary, energy * 0.9)
        const midX = (a.x + ex) * 0.5
        const midY = (a.y + ey) * 0.5
        drawWeaponPropMotif(frontGfx, frontStage, spec.motif, midX, midY, ang, scale * 0.78, dir, primary, secondary, core, energy * 0.95, time, i)
      }
      if (snapQ > 0.05) {
        frontStage.placeRing(targetX, targetY, 34 + 145 * snapQ, core, energy * (1 - snapQ * 0.35))
        frontStage.placeFlare(targetX, targetY, 64 * scale * snapQ, secondary, energy * 0.95, time * 4)
      }
      break
    }
  }

  // TIER 4 Phase 3 (Grand Ultimate Climax Motif Detonation)
  if (isUltimate && climaxMotif && q > 0.56) {
    const climaxQ = smooth(clamp((q - 0.56) / 0.44))
    const climaxScale = Math.max(1.35, baseScale * 0.85) * (0.7 + 0.55 * easeOut(climaxQ))
    const climaxY = targetY - 115 * (1 - easeOut(climaxQ))
    frontStage.placeGlow(targetX, targetY, 170 * climaxQ, primary, energy * 0.65)
    frontStage.placeRing(targetX, targetY, 62 + 175 * easeOut(climaxQ), core, energy * 0.9, 1, time * 2 * dir)
    drawWeaponPropMotif(
      frontGfx,
      frontStage,
      climaxMotif,
      targetX,
      climaxY,
      climaxMotif === 'ruyi_jingu_staff' ? Math.PI * 0.5 : dir * (-0.25 + climaxQ * 0.5),
      climaxScale,
      dir,
      primary,
      secondary,
      core,
      energy * climaxQ,
      time,
      99,
    )
  }

  // Focused anime embers (restrained, never noisy robotic dot clouds)
  if (!isBasic) {
    const baseMotes = isUltimate ? 14 : isRage ? 9 : 6
    scatterMotes(
      frontStage,
      Math.max(3, Math.round(baseMotes * feel.moteScale)),
      targetX,
      targetY,
      (isUltimate ? 190 : 120) * rScale,
      (isUltimate ? 145 : 92) * rScale,
      dir,
      time,
      q,
      primary,
      secondary,
      energy * Math.min(0.88, 0.56 + (feel.order / 10) * 0.3),
    )
  }
}

/**
 * Main entry point for Bespoke Multi-Phase VFX Sequencing (called from delivery-fx.ts).
 */
export function paintBespokeAttack(ctx: DeliveryAttackContext): boolean {
  const entry = ctx.bespokeEntry
  if (!entry || ctx.actionKind === 'guard_buff') return false

  const {
    actionKind,
    back,
    front,
    backGfx,
    frontGfx,
    groundGfx,
    primarySprite,
    runeSprite,
    motion,
    homeX,
    targetX,
    dir,
    wind,
    q,
    decay,
    time,
    echoes,
    tintOverlay,
  } = ctx

  const { rank, form } = resolveEntryRankAndForm(entry, ctx.effectiveRank, ctx.petForm)
  const rankFeel = resolveRankGameFeel(rank, form)
  const ultSpec =
    actionKind === 'card_cast'
      ? resolveBespokeUltimateSpec(entry, rankFeel, Boolean(ctx.allowRankPreviewUltimate))
      : null
  const spec = resolveTierActionSpec(entry, actionKind, ultSpec)

  const primary = hex(spec.primaryColor, ctx.primary)
  const secondary = hex(spec.secondaryColor, ctx.secondary)
  const core = hex(spec.coreColor, 0xffffff)
  const energy = wind * (1 - smooth(decay))
  const act = actionScale(actionKind)

  if (primarySprite) primarySprite.visible = false
  if (runeSprite) runeSprite.visible = false

  backGfx.clear()
  frontGfx.clear()
  groundGfx.clear()

  const backStage = getDeliveryStage(back)
  const frontStage = getDeliveryStage(front)
  backStage.beginFrame()
  frontStage.beginFrame()

  const isBasic = actionKind === 'sword_strike'
  const isRage = actionKind === 'rage_skill'
  const isUltimate = actionKind === 'card_cast'

  // 11-Rank × 4-Tier Visual Separation:
  // Basic ALWAYS has tintOverlay.alpha === 0; Sub-S stays crisp & grounded (dim 0..0.08);
  // S+ Ultimate escalates monotonically from S (0.28) to Ancient (0.82).
  const targetDim = rankFeel.actionDimAlpha(actionKind)
  if (isBasic || targetDim <= 0) {
    tintOverlay.alpha = 0
  } else if (isUltimate && ultSpec) {
    const skyTint = hex(ultSpec.skyBackdropTint, ctx.backdropTint)
    tintOverlay.clear().rect(0, 0, W, H).fill(skyTint)
    tintOverlay.alpha = clamp(energy * targetDim)
  } else {
    tintOverlay.alpha = clamp(energy * targetDim)
  }

  // Afterimage echoes for Rage & Ultimate (strictly capped by rank budget!)
  if (motion && (isRage || isUltimate) && rankFeel.maxEchoes > 0) {
    const maxEchoes = isUltimate ? rankFeel.maxEchoes : Math.min(2, rankFeel.maxEchoes)
    if (q > 0.2 + echoes.length * 0.16 && echoes.length < maxEchoes && decay <= 0.02) {
      echoes.push({ image: motion.echo(back), birth: time })
    }
    for (const e of echoes) {
      e.image.alpha = 0.56 * (1 - smooth((time - e.birth) / 0.68))
    }
  }

  const emitters = resolveBespokeEmitters(ctx)

  // Phase 1 Rank-Gated Atmosphere Backdrop (Ultimate ONLY, strictly respecting atmosphereAllowance!)
  if (isUltimate && ultSpec && rankFeel.atmosphereAllowance !== 'none') {
    paintRankAtmosphereTier(
      backGfx,
      backStage,
      rankFeel.atmosphereAllowance,
      ultSpec.atmosphereKind,
      primary,
      secondary,
      core,
      Math.max(wind * 0.5, q),
      energy,
      time,
      dir,
      homeX,
      targetX,
    )
  }

  // Live weapon & offhand socket trails
  paintSocketTrails(frontStage, ctx.weaponSamples, ctx.offhandSamples, time, primary, secondary, energy)

  // Charge glow at live emitter / satellite sockets
  if (wind > 0.02 && !isBasic) {
    const chargeFade = wind * (1 - smooth(q * 1.15)) * (1 - smooth(decay))
    const chargePoints =
      emitters.satellites.length > 0 ? emitters.satellites : [emitters.castEmitter]
    for (const pt of chargePoints) {
      backStage.placeGlow(pt.x, pt.y, (52 + 34 * wind) * act.scale * rankFeel.vfxScale, primary, chargeFade * 0.55)
      frontStage.placeFlare(pt.x, pt.y, (28 + 20 * wind) * act.scale * rankFeel.vfxScale, core, chargeFade * 0.78, time * 2.2)
    }
  }

  if (q > 0.15 && !isBasic) {
    pressure(groundGfx, homeX + dir * 40, clamp(q * 1.1), primary, 96 * act.scale * rankFeel.vfxScale)
  }

  // Phase 2 & Phase 3 Trajectory + Motif + Climax choreography
  paintBespokeTrajectory(
    ctx,
    backStage,
    frontStage,
    spec,
    emitters,
    actionKind,
    ultSpec?.climaxMotif,
    rankFeel,
  )

  return true
}

export type BespokeImpactArchetype =
  | 'anime_cross_cleave'
  | 'mach_pierce_through'
  | 'crater_pillar_shatter'
  | 'plasma_beam_vaporize'
  | 'tidal_frost_eruption'
  | 'arcane_chain_seal_burst'
  | 'tempest_feather_blossom_vortex'

export function resolveImpactArchetype(motif: WeaponPropMotif): BespokeImpactArchetype {
  switch (motif) {
    case 'obsidian_crescent_blade':
    case 'royal_runesword':
    case 'cyber_floating_blades':
    case 'jade_tonfa_blades':
      return 'anime_cross_cleave'
    case 'twin_cavalry_lances':
    case 'imperial_tassel_spear':
    case 'prismatic_unicorn_horn':
    case 'abyssal_imp_trident':
    case 'celestial_star_lance':
      return 'mach_pierce_through'
    case 'ruyi_jingu_staff':
    case 'blazing_dragon_fist':
    case 'yeti_chained_glacier':
    case 'tectonic_horn_monolith':
    case 'amethyst_crystal_spires':
      return 'crater_pillar_shatter'
    case 'yin_yang_dragon_cannons':
    case 'mecha_pincer_railgun':
    case 'rhombus_prism_sigils':
      return 'plasma_beam_vaporize'
    case 'siren_tidal_symphony':
    case 'nine_tail_frost_fox':
    case 'starlight_ice_scepter':
      return 'tidal_frost_eruption'
    case 'crystal_tarot_cards':
    case 'sapphire_spider_web':
    case 'golden_soul_chains':
    case 'gothic_ribbon_phantom':
      return 'arcane_chain_seal_burst'
    case 'void_eclipse_feathers':
    case 'crescent_moon_starfall':
    case 'solar_phoenix_wings':
    case 'royal_blossom_mandala':
    case 'fern_razor_vines':
      return 'tempest_feather_blossom_vortex'
  }
}

/**
 * Draws a sharp tapered 2D anime crescent slash scar (saturated outer body + razor white core).
 */
function drawAnimeSlashScar(
  g: Graphics,
  cx: number,
  cy: number,
  angle: number,
  halfLen: number,
  thickness: number,
  primary: number,
  secondary: number,
  core: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return
  drawPolygon(g, cx, cy, angle, 1, 1, [
    -halfLen, 0,
    -halfLen * 0.35, -thickness,
    halfLen * 0.25, -thickness * 0.85,
    halfLen, 0,
    halfLen * 0.25, thickness * 0.85,
    -halfLen * 0.35, thickness,
  ]).fill({ color: primary, alpha: alpha * 0.85 })
  drawPolygon(g, cx, cy, angle, 1, 1, [
    -halfLen * 0.86, 0,
    0, -thickness * 0.56,
    halfLen * 0.88, 0,
    0, thickness * 0.56,
  ]).fill({ color: secondary, alpha: alpha * 0.9 })
  drawPolygon(g, cx, cy, angle, 1, 1, [
    -halfLen * 0.72, 0,
    0, -thickness * 0.26,
    halfLen * 0.78, 0,
    0, thickness * 0.26,
  ]).fill({ color: core, alpha: Math.min(1, alpha * 1.05) })
}

/**
 * Renders Bespoke Anime/Fantasy Target Impact Detonation with 7 distinct Boss hit archetypes
 * mapped cleanly across all 29 WeaponPropMotifs (zero generic Fibonacci ring spam!).
 */
export function paintBespokeImpact(ctx: DeliveryImpactContext): boolean {
  const entry = ctx.bespokeEntry
  if (!entry || ctx.actionKind === 'guard_buff') return false

  const { rank, form } = resolveEntryRankAndForm(entry, ctx.effectiveRank, ctx.petForm)
  const rankFeel = resolveRankGameFeel(rank, form)
  const ultSpec =
    ctx.actionKind === 'card_cast'
      ? resolveBespokeUltimateSpec(entry, rankFeel, Boolean(ctx.allowRankPreviewUltimate))
      : null
  const spec = resolveTierActionSpec(entry, ctx.actionKind, ultSpec)
  const primary = hex(spec.primaryColor, ctx.primary)
  const secondary = hex(spec.secondaryColor, ctx.secondary)
  const core = hex(spec.coreColor, 0xffffff)
  const rScale = rankFeel.vfxScale
  const quakeMul = ultSpec ? (clamp(ultSpec.quakeMul / 3) * 1.4 + 0.72) * Math.max(0.95, rScale) : rScale

  const {
    actionKind,
    flash,
    backFlash,
    frontContainer,
    backContainer,
    targetX,
    pointX,
    pointY,
    recoil,
    q,
    flare,
    charged,
    shieldAbsorbed,
    elementRelation,
  } = ctx

  const act = actionScale(actionKind)
  const decay = 1 - smooth(q)
  const blast = easeOut(q)
  const advBoost = elementRelation === 'advantage' ? 1.2 : 1.0
  const s = act.scale * rScale * advBoost
  const impactMotif = ultSpec?.climaxMotif ?? spec.motif
  const archetype = resolveImpactArchetype(impactMotif)

  flash.clear()
  backFlash.clear()

  // Crisp anime hit-flash contact star (brief & sharp, never a muddy white fog blob)
  if (flare > 0.03) {
    drawStarPoly(flash, 0, 0, 4, (36 + 34 * (1 - flare)) * s, (7 + 5 * flare) * s, recoil * 0.25)
      .fill({ color: core, alpha: flare * 0.92 })
  }
  if (shieldAbsorbed > 0) {
    drawPolygon(flash, 0, 0, 0, 1 + 0.35 * blast, 1 + 0.25 * blast, [
      0, -56, 48, -28, 48, 28, 0, 56, -48, 28, -48, -28,
    ]).stroke({ color: 0xffe49e, width: 3.5 * decay, alpha: 0.88 * decay })
  }

  const frontStage = frontContainer ? getDeliveryStage(frontContainer) : undefined
  const backStage = backContainer ? getDeliveryStage(backContainer) : undefined
  const floorLocalY = PET_Y + 74 - pointY

  if (backStage) {
    backStage.beginFrame()
    backStage.placeGlow(pointX, pointY, (118 + 85 * blast) * s, primary, decay * 0.62)
  }
  if (frontStage) {
    frontStage.beginFrame()
  }

  switch (archetype) {
    case 'anime_cross_cleave': {
      // Razor diagonal anime sword scar cutting through Boss + parting wind-slash crescents
      const slashLen = (88 + 112 * blast) * s
      const slashW = (14 + 8 * (1 - q)) * s * (charged ? 1.25 : 0.95)
      const mainAng = recoil > 0 ? -0.56 : 0.56
      drawAnimeSlashScar(flash, 0, 0, mainAng, slashLen, slashW, primary, secondary, core, decay * 0.98)
      if (charged || actionKind === 'elemental_cast') {
        const secondQ = smooth(clamp((q - 0.08) / 0.92))
        drawAnimeSlashScar(
          flash,
          recoil * 12,
          -6,
          -mainAng * 0.92,
          slashLen * 0.88 * (0.4 + 0.6 * secondQ),
          slashW * 0.84,
          secondary,
          primary,
          core,
          (1 - secondQ) * 0.96,
        )
      }
      // Parting crescent blade waves + directional shear streaks along cut angle
      for (const side of [-1, 1]) {
        const push = (26 + 86 * blast) * s * side
        const nx = -Math.sin(mainAng) * push
        const ny = Math.cos(mainAng) * push
        frontStage?.placeSlash(pointX + nx, pointY + ny, (56 + 44 * blast) * s, side > 0 ? primary : secondary, decay * 0.82, mainAng, recoil, 0.85)
      }
      for (let i = 0; i < (charged ? 8 : 5); i++) {
        const dirSign = i % 2 === 0 ? 1 : -1
        const dist = (38 + (i * 29 + 74) * blast) * s
        const ang = mainAng + (dirSign > 0 ? 0 : Math.PI) + ((i - 3) * 0.09)
        const sx = Math.cos(ang) * dist
        const sy = Math.sin(ang) * dist
        const len = (24 + (i % 3) * 14) * decay * s
        flash.moveTo(sx, sy).lineTo(sx - Math.cos(ang) * len, sy - Math.sin(ang) * len)
          .stroke({ color: i % 2 === 0 ? core : secondary, width: 2.8 * decay * s, alpha: decay * 0.92 })
      }
      break
    }

    case 'mach_pierce_through': {
      // Entry shock cone in front of Boss + piercing spear-ray punching cleanly OUT THE BOSS'S BACK!
      const pierceLen = (115 + 145 * blast) * s
      const thick = (15 * (1 - q * 0.55)) * s * (charged ? 1.28 : 1.0)
      drawAnimeSlashScar(flash, recoil * pierceLen * 0.34, 0, recoil > 0 ? 0 : Math.PI, pierceLen * 0.68, thick, primary, secondary, core, decay * 0.96)
      // Entry & Exit Mach shock rings tilted perpendicular to piercing vector
      for (let r = 0; r < (charged ? 3 : 2); r++) {
        const rx = recoil * (-24 + r * 58 * blast) * s
        const ry = (34 + 54 * blast + r * 14) * s
        flash.ellipse(rx, 0, ry * 0.32, ry).stroke({
          color: r === 0 ? core : r === 1 ? secondary : primary,
          width: (4.2 - r) * decay * s,
          alpha: decay * (0.94 - r * 0.16),
        })
      }
      // Exit debris jet blasting behind Boss's spine
      for (let i = -2; i <= 2; i++) {
        const spread = i * 0.22
        const d0 = (32 + 52 * blast) * s
        const d1 = d0 + (48 + Math.abs(i) * 14) * (0.4 + 0.6 * blast) * s
        flash.moveTo(recoil * Math.cos(spread) * d0, Math.sin(spread) * d0)
          .lineTo(recoil * Math.cos(spread) * d1, Math.sin(spread) * d1)
          .stroke({ color: i === 0 ? core : primary, width: (i === 0 ? 4.2 : 2.6) * decay, alpha: decay * 0.9 })
      }
      break
    }

    case 'crater_pillar_shatter': {
      // Heavy crushing impact: ground crater wave + jagged erupting rock/glacier/crystal spires around Boss!
      pressure(backFlash, targetX, clamp(q * 1.15), primary, (charged ? 196 : 132) * s * quakeMul)
      backStage?.placeRing(targetX, PET_Y + 76, (58 + 160 * blast) * s * quakeMul, secondary, decay * 0.9, 0.25)
      const spireCount = charged ? 5 : 3
      for (let i = 0; i < spireCount; i++) {
        const frac = i / (spireCount - 1) - 0.5
        const sx = frac * 118 * s + recoil * 18 * blast
        const rise = easeOut(clamp(q * 2.1 - Math.abs(frac) * 0.3))
        const h = (82 + (1 - Math.abs(frac)) * 78) * rise * s * (charged ? 1.18 : 0.92)
        const w = (16 + (i % 2) * 8) * s
        const tilt = frac * 34 * s
        flash.poly([
          sx - w, floorLocalY,
          sx + tilt - w * 0.35, floorLocalY - h * 0.72,
          sx + tilt, floorLocalY - h,
          sx + tilt + w * 0.4, floorLocalY - h * 0.65,
          sx + w, floorLocalY,
        ])
          .fill({ color: i % 2 === 0 ? primary : 0x261e28, alpha: decay * 0.92 })
          .stroke({ color: i % 2 === 0 ? core : secondary, width: 2.6 * decay, alpha: decay * 0.95 })
      }
      // Flying shattered monolith chunks with gravity arc
      for (let k = 0; k < (charged ? 7 : 4); k++) {
        const side = k % 2 === 0 ? 1 : -1
        const vx = (32 + k * 22) * side + recoil * 36
        const vy = -(78 + (k % 3) * 34)
        const cx = vx * blast * s * 0.8
        const cy = vy * blast * s * 0.75 + 120 * q * q
        const sz = (8 + (k % 3) * 4) * decay * s
        drawPolygon(flash, cx, cy, q * 5 * side + k, sz / 10, sz / 10, [-10, -6, 2, -12, 11, -2, 6, 10, -8, 8])
          .fill({ color: k % 2 === 0 ? secondary : primary, alpha: decay * 0.94 })
      }
      break
    }

    case 'plasma_beam_vaporize': {
      // Anime concentrated laser-detonation hemisphere + wide anamorphic lens-flare streak!
      const domeR = (54 + 108 * blast) * s * (charged ? 1.24 : 0.96)
      frontStage?.placeGlow(pointX, pointY, domeR * 1.45, primary, decay * 0.85)
      flash.circle(0, 0, domeR * 0.76).fill({ color: primary, alpha: decay * 0.34 })
        .stroke({ color: secondary, width: 5.5 * decay * s, alpha: decay * 0.94 })
      flash.circle(0, 0, domeR * 0.44).fill({ color: core, alpha: decay * 0.72 })
      // Wide horizontal anime lens-flare streak
      const flareW = (135 + 140 * blast) * s
      const flareH = (12 + 10 * (1 - q)) * s * decay
      drawAnimeSlashScar(flash, 0, 0, 0, flareW, flareH, primary, secondary, core, decay * 0.98)
      if (charged) {
        drawAnimeSlashScar(flash, 0, 0, Math.PI * 0.5, flareW * 0.55, flareH * 0.75, secondary, primary, core, decay * 0.88)
      }
      frontStage?.placeRing(pointX, pointY, domeR * 1.18, core, decay * 0.9, 0.78, recoil * q * 1.1)
      break
    }

    case 'tidal_frost_eruption': {
      // Crashing Megiddo water-splash crown / jagged frost-lotus crystals encasing & shattering off Boss!
      const petalCount = charged ? 7 : 5
      for (let i = 0; i < petalCount; i++) {
        const ang = -Math.PI * 0.92 + (i / Math.max(1, petalCount - 1)) * Math.PI * 0.84
        const len = (68 + 88 * blast) * s * (i % 2 === 0 ? 1.12 : 0.86)
        const baseW = (14 + 6 * (1 - q)) * s
        drawPolygon(flash, 0, 18 * s, ang, 1, 1, [
          0, -baseW * 0.5,
          len * 0.55, -baseW,
          len, 0,
          len * 0.55, baseW,
          0, baseW * 0.5,
        ])
          .fill({ color: i % 2 === 0 ? primary : secondary, alpha: decay * 0.84 })
          .stroke({ color: core, width: 2.2 * decay, alpha: decay * 0.95 })
      }
      // Swirling tidal crest ribbons wrapping Boss
      for (const sign of [-1, 1]) {
        frontStage?.allocRibbon().setArc(
          pointX,
          pointY + 10,
          (58 + 78 * blast) * s,
          (34 + 42 * blast) * s,
          sign * 0.4 + q * 1.4,
          sign * 0.4 + q * 1.4 + 2.2,
          12 * s * decay,
          sign > 0 ? primary : core,
          decay * 0.88,
        )
      }
      backStage?.placeRing(targetX, PET_Y + 76, (54 + 130 * blast) * s, secondary, decay * 0.86, 0.28)
      break
    }

    case 'arcane_chain_seal_burst': {
      // Glowing X-crossed binding chains / tarot rune seal clamping Boss then shattering outward!
      const lockPhase = q < 0.38
      const span = (lockPhase ? 128 - 54 * smooth(q / 0.38) : 74 + 135 * easeOut((q - 0.38) / 0.62)) * s
      for (const ang of [-0.68, 0.68]) {
        flash.moveTo(-Math.cos(ang) * span, -Math.sin(ang) * span)
          .lineTo(Math.cos(ang) * span, Math.sin(ang) * span)
          .stroke({ color: primary, width: (lockPhase ? 9 : 5) * decay * s, alpha: decay * 0.9 })
        flash.moveTo(-Math.cos(ang) * span, -Math.sin(ang) * span)
          .lineTo(Math.cos(ang) * span, Math.sin(ang) * span)
          .stroke({ color: core, width: 3 * decay * s, alpha: decay * 0.98 })
      }
      // Rotating diamond arcane seal frame
      const sealR = (44 + 72 * blast) * s
      drawPolygon(flash, 0, 0, recoil * q * 0.9, 1, 1, [
        0, -sealR, sealR * 0.82, 0, 0, sealR, -sealR * 0.82, 0,
      ]).stroke({ color: secondary, width: 3.8 * decay * s, alpha: decay * 0.92 })
      if (!lockPhase) {
        const shQ = easeOut((q - 0.38) / 0.62)
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + recoil * 0.35
          const d = (42 + 112 * shQ) * s
          drawPolygon(flash, Math.cos(a) * d, Math.sin(a) * d, a + q * 3, 1, 1, [
            0, -14 * decay * s, 9 * decay * s, 0, 0, 14 * decay * s, -9 * decay * s, 0,
          ]).fill({ color: i % 2 === 0 ? secondary : core, alpha: decay * 0.94 })
        }
      }
      break
    }

    case 'tempest_feather_blossom_vortex': {
      // Sweeping diagonal anime cyclone ribbons + swirling motif blades/petals/feathers around Boss!
      const bandCount = charged ? 4 : 2
      for (let i = 0; i < bandCount; i++) {
        const yOff = (i - (bandCount - 1) * 0.5) * 34 * s
        const rx = (68 + 86 * blast + i * 16) * s
        const ry = (24 + 18 * blast) * s
        const startA = recoil * (q * 3.8 + i * 1.4)
        frontStage?.allocRibbon().setArc(
          pointX,
          pointY + yOff,
          rx,
          ry,
          startA,
          startA + 2.45,
          (12 - i * 1.4) * s * decay,
          i % 2 === 0 ? primary : secondary,
          decay * 0.9,
        )
      }
      // Swirling tapered elemental shards orbiting outward from Boss
      const shardCount = charged ? 6 : 4
      for (let i = 0; i < shardCount; i++) {
        const a = (i / shardCount) * TAU + recoil * q * 2.8
        const r = (46 + 98 * blast) * s
        const sx = Math.cos(a) * r
        const sy = Math.sin(a) * r * 0.68 - 18 * blast * s
        drawPolygon(flash, sx, sy, a + Math.PI * 0.5, decay * s, decay * s, [
          -20, 0, -4, -9, 22, 0, -4, 9,
        ])
          .fill({ color: i % 2 === 0 ? primary : secondary, alpha: decay * 0.95 })
          .stroke({ color: core, width: 1.5, alpha: decay * 0.9 })
      }
      break
    }
  }

  // Bespoke motif signature imprint right at the Boss impact center
  drawWeaponPropMotif(
    flash,
    undefined,
    impactMotif,
    0,
    0,
    recoil * (0.28 + blast * 0.45),
    Math.max(0.52, spec.scaleMul * s * (0.48 + 0.36 * blast)),
    recoil,
    primary,
    secondary,
    core,
    decay * 0.82,
    q * 2,
    0,
  )

  // Focused directional anime impact flares (crisp directional shear, never a circular Fibonacci dot grid!)
  if (frontStage) {
    if (flare > 0.01) {
      frontStage.placeGlow(pointX, pointY, 82 * s * flare, core, flare * 0.9)
      frontStage.placeFlare(pointX, pointY, 118 * s * (0.65 + 0.5 * flare), secondary, flare * 0.96, recoil * q * 0.5)
    }
    const streakCount = charged ? 6 : 4
    for (let i = 0; i < streakCount; i++) {
      const spread = (i / Math.max(1, streakCount - 1) - 0.5) * 1.35
      const ang = (recoil > 0 ? 0 : Math.PI) + spread
      const dist = (34 + (64 + (i % 3) * 32) * blast) * s
      const sx = pointX + Math.cos(ang) * dist
      const sy = pointY + Math.sin(ang) * dist * 0.72
      frontStage.placeMote(sx, sy, (5.5 + (i % 2) * 2.5) * decay * s, i % 2 === 0 ? core : primary, decay * 0.92, 3.2, 0.35, ang)
    }
  }

  // S+ Ultimate Climax Quake Shockwave (strictly gated on Rank S+)
  if (actionKind === 'card_cast' && ultSpec) {
    const dome = (92 + 210 * blast) * quakeMul
    frontStage?.placeRing(pointX, pointY, dome, core, decay * 0.94, 1)
    frontStage?.placeGlow(pointX, pointY, dome * 1.05, secondary, decay * 0.68)
  }

  return true
}
