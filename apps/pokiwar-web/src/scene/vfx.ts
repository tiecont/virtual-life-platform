import type { Container, Filter, Graphics } from 'pixi.js'
import { BulgePinchFilter, GlowFilter, RGBSplitFilter, ZoomBlurFilter } from 'pixi-filters'
import type { Element, EventOf, Status } from '../combat/wire'

// Card impacts already carry the card ID in the engine's VFX key.
const largeCardImpacts = new Set(['crimson_nova', 'ember_lance'])

export function impactShader({ hit_stop_tier: tier, vfx_key: key }: EventOf<'damage_impact'>) {
  if (tier === 'heavy') return new RGBSplitFilter({ red: [-5, 1], green: [0, 0], blue: [5, -1] })
  if (largeCardImpacts.has(key)) return new BulgePinchFilter({ radius: 72, strength: 0.45 })
  if (tier === 'medium') return new ZoomBlurFilter({ strength: 0.14, innerRadius: 0, maxKernelSize: 9 })
}

export const elementGlow = (color: number) => new GlowFilter({
  color, distance: 8, outerStrength: 1, innerStrength: 0, quality: 0.1,
})

export class ShaderVfx {
  private enabled = true
  private readonly active = new Set<() => void>()

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    if (!enabled) for (const release of this.active) release()
  }

  async during(target: Container, create: () => Filter | undefined, play: (release: () => void) => Promise<void>) {
    const filter = this.enabled ? create() : undefined
    if (!filter) return play(() => {})

    target.filters = [...(target.filters ?? []), filter]
    const release = () => {
      if (!this.active.delete(release)) return
      if (!target.destroyed) {
        const remaining = target.filters?.filter((item) => item !== filter)
        target.filters = remaining?.length ? remaining : null
      }
      filter.destroy()
    }
    this.active.add(release)
    try {
      await play(release)
    } finally {
      release()
    }
  }
}

export function drawElementActionChannel(
  g: Graphics,
  element: Element | null,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  q: number,
  hue: number,
) {
  g.clear()
  const firing = Math.max(0, (q - 0.48) / 0.52)
  const bx = originX + (targetX - originX) * firing
  const by = originY + (targetY - originY) * firing

  switch (element) {
    case 'metal': {
      const spin = q * Math.PI * 3
      for (let i = 0; i < 4; i++) {
        const a = spin + (i * Math.PI) / 2
        g.poly([
          bx + Math.cos(a) * 18,
          by + Math.sin(a) * 18,
          bx + Math.cos(a + 0.5) * 6,
          by + Math.sin(a + 0.5) * 6,
          bx - Math.cos(a) * 18,
          by - Math.sin(a) * 18,
        ]).fill({ color: i % 2 === 0 ? 0xfff5d4 : hue, alpha: 0.9 })
      }
      if (firing > 0) {
        g.moveTo(originX, originY).lineTo(bx, by).stroke({ color: 0xfff7dc, width: 3, alpha: 0.75 })
      }
      break
    }
    case 'wood': {
      const arcY = by - Math.sin(firing * Math.PI) * 34
      for (let i = 0; i < 3; i++) {
        const a = q * 4 + (i * Math.PI * 2) / 3
        g.ellipse(bx + Math.cos(a) * 10, arcY + Math.sin(a) * 8, 9, 4)
          .fill({ color: 0x99f08a, alpha: 0.85 })
          .stroke({ color: 0x266b46, width: 1.2 })
      }
      if (firing > 0) {
        g.moveTo(originX, originY)
          .quadraticCurveTo((originX + bx) / 2, originY - 38, bx, arcY)
          .stroke({ color: hue, width: 4, alpha: 0.65 })
      }
      break
    }
    case 'water': {
      g.circle(bx, by, 7 + q * 12).fill({ color: hue, alpha: 0.42 })
        .circle(bx, by, 5 + q * 4).fill(0xe8fcff)
      if (firing > 0) {
        g.moveTo(originX, originY)
          .quadraticCurveTo((originX + bx) / 2, originY + 18, bx, by)
          .stroke({ color: hue, width: 6, alpha: 0.65 })
      }
      break
    }
    case 'fire': {
      g.circle(bx, by, 8 + q * 13).fill({ color: 0xff6238, alpha: 0.5 })
        .circle(bx, by, 5 + q * 5).fill(0xffe9aa)
      if (firing > 0) {
        g.moveTo(originX, originY).lineTo(bx, by).stroke({ color: 0xff944d, width: 5, alpha: 0.78 })
      }
      break
    }
    case 'earth': {
      const arcY = by - Math.sin(firing * Math.PI) * 26
      g.poly([bx - 12, arcY - 6, bx + 4, arcY - 14, bx + 14, arcY + 2, bx, arcY + 13, bx - 13, arcY + 5])
        .fill(0xb87e42)
        .stroke({ color: 0xffe19c, width: 1.6 })
      break
    }
    default:
      g.circle(bx, by, 4 + q * 10).fill({ color: hue, alpha: 0.57 })
        .circle(bx, by, 4 + q * 2).fill(0xfff5e2)
      if (firing > 0) {
        g.moveTo(originX, originY).lineTo(bx, by).stroke({ color: hue, width: 4, alpha: 0.63 })
      }
  }
}

export function drawElementImpact(
  g: Graphics,
  element: Element | null,
  q: number,
  flareAlpha: number,
  hue: number,
  originOffsetX: number,
  originOffsetY: number,
) {
  g.clear()

  switch (element) {
    case 'metal': {
      // Crisp silver/gold cross slashes + sharp angular sparks
      const slash = 72 * Math.min(1, q * 1.45)
      const alpha = Math.max(0, 1 - q)
      g.moveTo(-slash, -slash * 0.65).lineTo(slash, slash * 0.65)
        .stroke({ color: 0xfff8df, width: 6 * alpha + 1, alpha })
        .moveTo(-slash * 0.75, slash * 0.75).lineTo(slash * 0.75, -slash * 0.75)
        .stroke({ color: hue, width: 5 * alpha + 1, alpha })
      for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4) + 0.2
        const dist = 20 + q * 64
        g.poly([
          Math.cos(a) * dist, Math.sin(a) * dist,
          Math.cos(a + 0.14) * (dist - 12), Math.sin(a + 0.14) * (dist - 12),
          Math.cos(a - 0.14) * (dist - 12), Math.sin(a - 0.14) * (dist - 12),
        ]).fill({ color: i % 2 === 0 ? 0xffffff : hue, alpha })
      }
      break
    }
    case 'wood': {
      // Emerald/jade curling vines + swirling leaf blades
      const alpha = Math.max(0, 1 - q)
      g.circle(0, 0, 16 + q * 54).stroke({ color: hue, width: 3.5 * alpha + 1, alpha })
      for (let i = 0; i < 6; i++) {
        const a = i * (Math.PI / 3) + q * 1.6
        const r = 16 + q * 52
        const lx = Math.cos(a) * r
        const ly = Math.sin(a) * r * 0.78
        g.ellipse(lx, ly, 10 * (1 - q * 0.5), 4.5 * (1 - q * 0.5))
          .fill({ color: i % 2 === 0 ? 0xaaf596 : hue, alpha })
      }
      g.moveTo(-36 * q, 22).quadraticCurveTo(0, -34 * q, 38 * q, 18)
        .stroke({ color: 0x45c47b, width: 4 * alpha + 1, alpha })
      break
    }
    case 'water': {
      // Cerulean concentric water ripples + splash droplets
      const alpha = Math.max(0, 1 - q)
      g.circle(0, 0, 14 + q * 64).stroke({ color: 0x8ef5ff, width: 4 * alpha + 1, alpha })
        .circle(0, 0, 8 + q * 42).stroke({ color: hue, width: 3 * alpha + 1, alpha: alpha * 0.8 })
      for (let i = 0; i < 10; i++) {
        const a = i * (Math.PI / 5) - 0.25
        const r = 18 + q * 58
        g.circle(Math.cos(a) * r, Math.sin(a) * r * 0.72 - q * 12, 4 * (1 - q))
          .fill({ color: i % 2 === 0 ? 0xe0fcff : hue, alpha })
      }
      break
    }
    case 'fire': {
      // Crimson/orange heat shockwave + flame tongues + rising embers
      const alpha = Math.max(0, 1 - q)
      g.circle(0, 0, 18 + q * 66).stroke({ color: 0xff7040, width: 5 * alpha + 1, alpha })
        .circle(0, 0, 10 + q * 44).fill({ color: 0xffb36b, alpha: alpha * 0.36 })
      for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4)
        const tip = 28 + q * 54
        g.poly([
          Math.cos(a - 0.18) * 14, Math.sin(a - 0.18) * 14,
          Math.cos(a) * tip, Math.sin(a) * tip - q * 14,
          Math.cos(a + 0.18) * 14, Math.sin(a + 0.18) * 14,
        ]).fill({ color: i % 2 === 0 ? 0xffe49e : 0xff5b37, alpha })
      }
      break
    }
    case 'earth': {
      // Ochre ground tremor hexagon + flying rock shards
      const alpha = Math.max(0, 1 - q)
      const hexR = 20 + q * 56
      const pts: number[] = []
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        pts.push(Math.cos(a) * hexR, Math.sin(a) * hexR * 0.68)
      }
      g.poly(pts).stroke({ color: 0xf4c578, width: 4.5 * alpha + 1, alpha })
      for (let i = 0; i < 7; i++) {
        const a = i * ((Math.PI * 2) / 7) + 0.3
        const d = 14 + q * 50
        const rx = Math.cos(a) * d
        const ry = Math.sin(a) * d * 0.72 - Math.sin(q * Math.PI) * 16
        g.poly([rx - 6, ry - 4, rx + 5, ry - 6, rx + 7, ry + 4, rx - 4, ry + 6])
          .fill({ color: 0xb07c45, alpha })
          .stroke({ color: 0xffe29c, width: 1, alpha })
      }
      break
    }
    default: {
      const alpha = Math.max(0, 1 - q)
      g.circle(0, 0, 14 + q * 65).stroke({ color: hue, width: 4 * alpha + 1, alpha })
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 + 0.3
        g.circle(Math.cos(angle) * 57 * q, Math.sin(angle) * 44 * q, 3 * alpha).fill({ color: hue, alpha })
      }
    }
  }

  g.ellipse(0, 0, 31, 19).fill({ color: 0xffffff, alpha: flareAlpha * 0.72 })
  if (q < 0.58) {
    g.moveTo(originOffsetX, originOffsetY)
      .quadraticCurveTo(originOffsetX / 2, -49, 0, 0)
      .stroke({ color: hue, width: 4, alpha: 0.78 * (1 - q / 0.58) })
  }
}

export function drawStatusAura(g: Graphics, kind: Status, q: number) {
  g.clear()
  const alpha = Math.sin(q * Math.PI)
  const radius = 38 + q * 32
  switch (kind) {
    case 'def_up':
    case 'damage_reduction': {
      const pts: number[] = []
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6
        pts.push(Math.cos(a) * radius, Math.sin(a) * radius * 0.85)
      }
      g.poly(pts).stroke({ color: 0xf4c778, width: 3.5, alpha }).fill({ color: 0xf4c778, alpha: alpha * 0.14 })
      break
    }
    case 'shield_regen':
      g.circle(0, 0, radius).stroke({ color: 0x76e6f7, width: 3.5, alpha })
        .circle(0, 0, radius * 0.72).stroke({ color: 0xffffff, width: 1.5, alpha: alpha * 0.75 })
      break
    case 'atk_up':
      g.moveTo(-24, 18 - q * 36).lineTo(0, -14 - q * 36).lineTo(24, 18 - q * 36)
        .stroke({ color: 0xffe49e, width: 4, alpha })
      break
    case 'poison':
      g.circle(0, 0, radius).stroke({ color: 0x86e88e, width: 3, alpha })
      break
    case 'burn':
      g.circle(0, 0, radius).stroke({ color: 0xff7c4c, width: 3, alpha })
      break
  }
}
