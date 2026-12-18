import { PET_Y } from './paint'
import { pressure } from './performance-fx'
import { getDeliveryStage } from './vfx-textures'
import { paintMartialFormation } from './delivery-fx/attack-martial'
import { paintMysticFormation } from './delivery-fx/attack-mystic'
import { paintBespokeAttack } from './delivery-fx/bespoke-sequencer'
import {
  paintBasicStrike,
  paintRageCinema,
  paintUltimateCinema,
  resolveUltimateCinemaStyle,
} from './delivery-fx/cinema-ultimates'
import { actionScale, paintRuneLayer, paintSocketTrails } from './delivery-fx/primitives'
import { resolveDeliverySignature } from './delivery-fx/signatures'
import {
  clamp,
  resolveRankGameFeel,
  smooth,
  type AttackFrame,
  type DeliveryAttackContext,
  type DeliverySignature,
} from './delivery-fx/types'

export { resolveRankGameFeel }
export type {
  DeliveryAttackContext,
  DeliveryFormation,
  DeliveryGuardContext,
  DeliveryImpactContext,
  DeliveryRuneMode,
  DeliverySignature,
  DeliverySignatureOverrides,
  RankGameFeelMetrics,
  StrikeKind,
} from './delivery-fx/types'
export {
  DELIVERY_SIGNATURES,
  hasCustomDeliveryAttack,
  resolveDeliverySignature,
} from './delivery-fx/signatures'
export { paintDeliveryGuard, paintDeliveryImpact } from './delivery-fx/response'
export {
  resolveUltimateCinemaStyle,
  ULTIMATE_CINEMA_STYLES,
  type UltimateCinemaStyleName,
} from './delivery-fx/cinema-ultimates'
export {
  drawWeaponPropMotif,
  paintBespokeAtmosphere,
  paintBespokeAttack,
  paintBespokeImpact,
  paintBespokeTrajectory,
  paintRankAtmosphereTier,
  resolveBespokeUltimateSpec,
} from './delivery-fx/bespoke-sequencer'

const CINEMA_FALLBACK_SIGNATURE: DeliverySignature = {
  id: 'cinema_ultimate',
  formation: 'dragon_helix',
  tierWeight: 4,
  runeMode: 'sky_mandala',
  projectileCount: 8,
  ribbonCount: 6,
  moteCount: 28,
  primaryScale: 240,
  primaryBlend: 'add',
  impactSpin: 1.2,
  dramaticDim: 0.56,
}

export function paintDeliveryAttack(ctx: DeliveryAttackContext): boolean {
  if (ctx.bespokeEntry && ctx.actionKind !== 'guard_buff') {
    return paintBespokeAttack(ctx)
  }
  const resolvedSig = resolveDeliverySignature(ctx.delivery, ctx.vfxOverrides)
  const sig = resolvedSig ?? (ctx.actionKind === 'card_cast' && ctx.cinemaStyle ? CINEMA_FALLBACK_SIGNATURE : undefined)
  if (!sig) return false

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
    primary,
    secondary,
    wind,
    q,
    decay,
    time,
    echoes,
    tintOverlay,
  } = ctx

  const act = actionScale(actionKind)
  const energy = wind * (1 - smooth(decay))
  const sweep = smooth(q)
  const floorY = PET_Y + 76
  const casterY = PET_Y - 30
  const targetY = PET_Y - 32
  const span = targetX - homeX

  const primaryTex = ctx.primaryTexture ?? primarySprite?.texture
  const impactTex = ctx.impactTexture
  const runeTex = ctx.runeTexture ?? runeSprite?.texture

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
  const isUltimate = actionKind === 'card_cast'
  const isRage = actionKind === 'rage_skill'
  const rankFeel = resolveRankGameFeel(ctx.effectiveRank ?? (isUltimate ? 'S' : 'B'), ctx.petForm)

  // 11-Rank × 4-Tier Action Separation: Basic NEVER darkens; Sub-S stays grounded!
  tintOverlay.alpha = isBasic
    ? 0
    : clamp(energy * rankFeel.actionDimAlpha(actionKind))

  if (motion && (isRage || isUltimate) && rankFeel.maxEchoes > 0) {
    const maxEchoes = isUltimate ? rankFeel.maxEchoes : Math.min(2, rankFeel.maxEchoes)
    if (q > 0.2 + echoes.length * 0.16 && echoes.length < maxEchoes && decay <= 0.02) {
      echoes.push({ image: motion.echo(back), birth: time })
    }
    for (const e of echoes) {
      e.image.alpha = 0.56 * (1 - smooth((time - e.birth) / 0.68))
    }
  }

  if (!isBasic && rankFeel.atmosphereAllowance !== 'none') {
    paintRuneLayer(backStage, sig, runeTex, homeX, targetX, dir, primary, secondary, actionKind, wind, q, energy, time)
  }
  paintSocketTrails(frontStage, ctx.weaponSamples, ctx.offhandSamples, time, primary, secondary, energy)

  if (wind > 0.02 && !isBasic) {
    const chargeFade = wind * (1 - smooth(q * 1.15)) * (1 - smooth(decay))
    backStage.placeGlow(homeX, casterY, (72 + 44 * wind) * act.scale, primary, chargeFade * 0.55)
    frontStage.placeFlare(homeX + dir * 24, casterY - 12, (36 + 22 * wind) * act.scale, secondary, chargeFade * 0.72, time * 1.4)
  }

  if (q > 0.15 && !isBasic) {
    pressure(groundGfx, homeX + dir * 40, clamp(q * 1.1), primary, (78 + sig.tierWeight * 22) * act.scale)
  }

  const frame: AttackFrame = {
    sig,
    act,
    cinemaStyle: ctx.cinemaStyle,
    backStage,
    frontStage,
    backGfx,
    frontGfx,
    groundGfx,
    primaryTex,
    impactTex,
    homeX,
    targetX,
    span,
    casterY,
    targetY,
    floorY,
    dir,
    primary,
    secondary,
    wind,
    q,
    energy,
    time,
    pSize: sig.primaryScale * act.scale * rankFeel.vfxScale,
    count: Math.max(1, Math.round(sig.projectileCount * act.countMul)),
    motes: Math.max(4, Math.round(sig.moteCount * act.countMul * rankFeel.moteScale)),
  }

  if (isBasic) {
    paintBasicStrike(frame)
  } else if (isUltimate) {
    const style = resolveUltimateCinemaStyle(ctx.cinemaStyle, sig.formation)
    paintUltimateCinema(frame, style)
  } else if (isRage) {
    paintRageCinema(frame)
  } else if (!paintMartialFormation(frame)) {
    paintMysticFormation(frame)
  }

  if (energy > 0.02 && !isBasic) {
    const coreR = (10 + 18 * sweep) * act.scale
    frontGfx.circle(targetX, targetY, coreR).fill({ color: secondary, alpha: 0.12 * energy * sweep })
    backGfx.ellipse(homeX, floorY, 64 * act.scale, 12 * act.scale).stroke({ color: primary, width: 1.5, alpha: 0.22 * energy })
  }

  return true
}
