import { PET_Y } from '../paint'
import { pressure } from '../performance-fx'
import { getDeliveryStage } from '../vfx-textures'
import { actionScale } from './primitives'
import { resolveDeliverySignature } from './signatures'
import { clamp, easeOut, smooth, type DeliveryGuardContext, type DeliveryImpactContext } from './types'

export function paintDeliveryImpact(ctx: DeliveryImpactContext): boolean {
  const sig = resolveDeliverySignature(ctx.delivery, ctx.vfxOverrides)
  if (!sig) return false

  const {
    actionKind,
    flash,
    backFlash,
    frontContainer,
    backContainer,
    impactTexture,
    primaryTexture,
    runeTexture,
    targetX,
    pointX,
    pointY,
    recoil,
    primary,
    secondary,
    q,
    flare,
    charged,
    shieldAbsorbed,
    elementRelation,
  } = ctx

  const act = actionScale(actionKind)
  const decay = 1 - smooth(q)
  const pop = smooth(Math.min(1, q * 5.2))
  const advBoost = elementRelation === 'advantage' ? 1.24 : 1.0
  const burstSize = (charged ? 235 : 165) * act.scale * advBoost

  flash.clear()
  backFlash.clear()

  pressure(backFlash, targetX, clamp(q * 1.15), primary, (charged ? 185 : 122) * act.scale)

  if (flare > 0.02) {
    flash.circle(0, 0, (18 + 38 * (1 - flare)) * act.scale).fill({ color: 0xffffff, alpha: 0.34 * flare })
  }
  if (shieldAbsorbed > 0) {
    flash.ellipse(0, 0, 62 + 32 * easeOut(q), 72 + 24 * easeOut(q)).stroke({ color: 0xffe49e, width: 3.2 * decay, alpha: 0.8 * decay })
  }

  const frontStage = frontContainer ? getDeliveryStage(frontContainer) : undefined
  const backStage = backContainer ? getDeliveryStage(backContainer) : undefined
  if (backStage) {
    backStage.beginFrame()
    backStage.placeGlow(pointX, pointY, burstSize * (0.62 + 0.38 * easeOut(q)), primary, decay * 0.72)
    backStage.placeRing(targetX, PET_Y + 76, (56 + 155 * easeOut(q)) * act.scale, primary, decay * 0.88, 0.28)
    if (runeTexture && (charged || sig.tierWeight >= 3)) {
      backStage.placeFloorDisc(
        runeTexture,
        targetX,
        PET_Y + 76,
        (68 + 56 * easeOut(q)) * act.scale,
        recoil * q * 1.8,
        0xffffff,
        decay * 0.82,
        0.28,
        'add',
      )
    }
  }

  if (frontStage) {
    frontStage.beginFrame()
    const tex = impactTexture ?? primaryTexture
    if (tex) {
      const base = Math.max(1, tex.width)
      const s = (burstSize * (0.62 + 0.66 * easeOut(q))) / base
      frontStage.placeSprite(tex, {
        x: pointX,
        y: pointY,
        scaleX: s,
        scaleY: s,
        rotation: recoil * sig.impactSpin * easeOut(q),
        alpha: pop * decay * 0.98,
        blendMode: 'normal',
      })
      frontStage.placeSprite(tex, {
        x: pointX,
        y: pointY,
        scaleX: s * 1.18,
        scaleY: s * 1.18,
        rotation: -recoil * sig.impactSpin * 0.7 * easeOut(q),
        alpha: pop * decay * 0.56,
        blendMode: 'add',
        tint: secondary,
      })
    }

    frontStage.placeRing(pointX, pointY, (42 + 160 * easeOut(q)) * act.scale * advBoost, secondary, decay * 0.92)
    if (q > 0.14) {
      const q2 = clamp((q - 0.14) / 0.86)
      frontStage.placeRing(pointX, pointY, (30 + 190 * easeOut(q2)) * act.scale * advBoost, primary, (1 - smooth(q2)) * 0.75)
    }

    if (flare > 0.01) {
      frontStage.placeGlow(pointX, pointY, 92 * act.scale * flare, 0xffffff, flare * 0.92)
      frontStage.placeFlare(pointX, pointY, 128 * act.scale * (0.6 + 0.6 * flare), secondary, flare * 0.98, recoil * q * 0.7)
    }

    const sparkCount = Math.round((charged ? 22 : 14) * act.countMul)
    for (let i = 0; i < sparkCount; i++) {
      const theta = i * 2.39996 + recoil * 0.4
      const speed = (68 + (i % 5) * 44) * act.scale * advBoost
      const dist = speed * easeOut(q)
      const sx = pointX + Math.cos(theta) * dist + recoil * 34 * easeOut(q)
      const sy = pointY + Math.sin(theta) * dist * 0.82 + 95 * q * q
      const r = (4.5 + (i % 4) * 2.8) * (1 - q * 0.65)
      if (i % 4 === 0) {
        frontStage.placeFlare(sx, sy, r * 2.2, secondary, decay * 0.95, theta)
      } else {
        frontStage.placeMote(sx, sy, r, i % 2 === 0 ? primary : secondary, decay * 0.94, 2.2, 0.55, theta)
      }
    }
  }

  return true
}

export function paintDeliveryGuard(ctx: DeliveryGuardContext): boolean {
  const sig = resolveDeliverySignature(ctx.delivery)
  const { back, front, gfx, primaryTexture, runeTexture, cx, cy, primary, secondary, rise, fade, t } = ctx
  const light = smooth(rise) * (1 - smooth(fade))
  const tierScale = sig ? 0.92 + sig.tierWeight * 0.1 : 1.0
  const radius = (62 + 78 * smooth((rise - 0.35) / 0.65) + 18 * easeOut(fade)) * tierScale

  gfx.clear()
  const backStage = getDeliveryStage(back)
  const frontStage = getDeliveryStage(front)
  backStage.beginFrame()
  frontStage.beginFrame()

  if (light <= 0.01) return Boolean(sig)

  const floorY = cy + 102
  backStage.placeGlow(cx, floorY, radius * 1.25, primary, light * 0.48, 0.3)
  if (runeTexture) {
    backStage.placeFloorDisc(runeTexture, cx, floorY, radius * 1.08, t * 2.2, 0xffffff, light * 0.92, 0.28, 'add')
  } else {
    backStage.placeFloorDisc(backStage.atlas.shockRing, cx, floorY, radius * 1.08, t * 1.5, secondary, light * 0.82, 0.28, 'add')
  }

  frontStage.placeGlow(cx, cy, radius * 1.12, primary, light * 0.36)
  frontStage.placeRing(cx, cy, radius * 1.04, secondary, light * 0.88, 1.0, t * 1.2)
  frontStage.placeRing(cx, cy, radius * 0.82, primary, light * 0.65, 1.0, -t * 1.6)

  for (let i = -1; i <= 1; i += 2) {
    frontStage.allocRibbon().setArc(cx, cy, radius * 0.95, radius * 0.95, -Math.PI * 0.3 + i * 0.5 + t * 2.5, Math.PI * 0.4 + i * 0.5 + t * 2.5, 12, i > 0 ? secondary : primary, light * 0.82)
  }

  const crestCount = sig && sig.tierWeight >= 3 ? 4 : 3
  for (let i = 0; i < crestCount; i++) {
    const a = (i / crestCount) * Math.PI * 2 + t * 2.8
    const ox = cx + Math.cos(a) * radius * 0.86
    const oy = cy + Math.sin(a) * radius * 0.52
    if (primaryTexture) {
      const s = (76 * tierScale) / Math.max(1, primaryTexture.width)
      frontStage.placeSprite(primaryTexture, {
        x: ox,
        y: oy,
        scaleX: s,
        scaleY: s,
        rotation: a * 0.5,
        alpha: light * 0.78,
        blendMode: 'add',
        tint: secondary,
      })
    }
    frontStage.placeFlare(ox, oy, 22 * tierScale, 0xffffff, light * 0.92, a)
  }

  gfx.ellipse(cx, floorY, radius, radius * 0.22).stroke({ color: secondary, width: 2, alpha: light * 0.35 })
  return true
}
