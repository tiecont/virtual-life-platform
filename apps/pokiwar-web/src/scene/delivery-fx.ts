import { PET_Y } from './paint'
import { pressure } from './performance-fx'
import { getDeliveryStage } from './vfx-textures'
import { paintMartialFormation } from './delivery-fx/attack-martial'
import { paintMysticFormation } from './delivery-fx/attack-mystic'
import { actionScale, paintRuneLayer, paintSocketTrails } from './delivery-fx/primitives'
import { resolveDeliverySignature } from './delivery-fx/signatures'
import { clamp, smooth, type AttackFrame, type DeliveryAttackContext } from './delivery-fx/types'

export type {
  DeliveryAttackContext,
  DeliveryFormation,
  DeliveryGuardContext,
  DeliveryImpactContext,
  DeliveryRuneMode,
  DeliverySignature,
  DeliverySignatureOverrides,
  StrikeKind,
} from './delivery-fx/types'
export {
  DELIVERY_SIGNATURES,
  hasCustomDeliveryAttack,
  resolveDeliverySignature,
} from './delivery-fx/signatures'
export { paintDeliveryGuard, paintDeliveryImpact } from './delivery-fx/response'

export function paintDeliveryAttack(ctx: DeliveryAttackContext): boolean {
  const sig = resolveDeliverySignature(ctx.delivery, ctx.vfxOverrides)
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

  tintOverlay.alpha = clamp(energy * sig.dramaticDim * act.dimMul)

  if (motion && (actionKind === 'rage_skill' || actionKind === 'card_cast')) {
    const maxEchoes = actionKind === 'card_cast' ? 4 : 2
    if (q > 0.2 + echoes.length * 0.16 && echoes.length < maxEchoes && decay <= 0.02) {
      echoes.push({ image: motion.echo(back), birth: time })
    }
    for (const e of echoes) {
      e.image.alpha = 0.56 * (1 - smooth((time - e.birth) / 0.68))
    }
  }

  paintRuneLayer(backStage, sig, runeTex, homeX, targetX, dir, primary, secondary, actionKind, wind, q, energy, time)
  paintSocketTrails(frontStage, ctx.weaponSamples, ctx.offhandSamples, time, primary, secondary, energy)

  if (wind > 0.02) {
    const chargeFade = wind * (1 - smooth(q * 1.15)) * (1 - smooth(decay))
    backStage.placeGlow(homeX, casterY, (72 + 44 * wind) * act.scale, primary, chargeFade * 0.55)
    frontStage.placeFlare(homeX + dir * 24, casterY - 12, (36 + 22 * wind) * act.scale, secondary, chargeFade * 0.72, time * 1.4)
  }

  if (q > 0.15) {
    pressure(groundGfx, homeX + dir * 40, clamp(q * 1.1), primary, (78 + sig.tierWeight * 22) * act.scale)
  }

  const frame: AttackFrame = {
    sig,
    act,
    backStage,
    frontStage,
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
    pSize: sig.primaryScale * act.scale,
    count: Math.max(1, Math.round(sig.projectileCount * act.countMul)),
    motes: Math.max(6, Math.round(sig.moteCount * act.countMul)),
  }

  if (!paintMartialFormation(frame)) {
    paintMysticFormation(frame)
  }

  if (energy > 0.02) {
    const coreR = (10 + 18 * sweep) * act.scale
    frontGfx.circle(targetX, targetY, coreR).fill({ color: secondary, alpha: 0.12 * energy * sweep })
    backGfx.ellipse(homeX, floorY, 64 * act.scale, 12 * act.scale).stroke({ color: primary, width: 1.5, alpha: 0.22 * energy })
  }

  return true
}
