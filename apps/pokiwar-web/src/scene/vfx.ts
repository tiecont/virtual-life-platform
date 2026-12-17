import type { Container, Filter, Graphics } from 'pixi.js'
import { BulgePinchFilter, GlowFilter, RGBSplitFilter, ZoomBlurFilter } from 'pixi-filters'
import type { ResolvedVfxAssets } from '../assets/manifest-resolver'
import { isKnownCatalogCard } from '../combat/catalog'
import type { Element, EventOf, Status } from '../combat/wire'

export interface VfxStyleContext {
  delivery?: string
  primaryColor: number
  secondaryColor: number
  backdropTint?: number
}

export function parseHexColor(hex: string | undefined, fallback: number): number {
  if (!hex) return fallback
  const cleaned = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback
  return Number.parseInt(cleaned, 16)
}

export function resolveVfxStyle(
  vfx: ResolvedVfxAssets | undefined,
  defaultHue: number,
): VfxStyleContext {
  const meta = vfx?.metadata
  return {
    delivery: meta?.delivery,
    primaryColor: parseHexColor(meta?.primary_color, defaultHue),
    secondaryColor: parseHexColor(meta?.secondary_color, 0xffffff),
    backdropTint: meta?.backdrop_tint ? parseHexColor(meta.backdrop_tint, defaultHue) : undefined,
  }
}

export type DeliveryArchetype =
  | 'blade_shift'
  | 'lance_array'
  | 'sovereign_core'
  | 'ember_brawler'
  | 'inferno_cataclysm'
  | 'thunder_mecha'
  | 'tidal_vortex'
  | 'glacial_fang'
  | 'verdant_storm'
  | 'sylvan_alchemy'
  | 'crystal_geode'
  | 'abyssal_stone'
  | 'default'

export const DELIVERY_ARCHETYPES: readonly Exclude<DeliveryArchetype, 'default'>[] = [
  'blade_shift',
  'lance_array',
  'sovereign_core',
  'ember_brawler',
  'inferno_cataclysm',
  'thunder_mecha',
  'tidal_vortex',
  'glacial_fang',
  'verdant_storm',
  'sylvan_alchemy',
  'crystal_geode',
  'abyssal_stone',
]

export function classifyDeliveryArchetype(delivery?: string): DeliveryArchetype {
  if (!delivery) return 'default'
  const d = delivery.toLowerCase()
  if (d.includes('sovereign') || d.includes('orbital_mandala') || d.includes('throne')) return 'sovereign_core'
  if (d.includes('lance_array') || d.includes('spear_array') || d.includes('valkyr')) return 'lance_array'
  if (
    d.includes('blade_shift') ||
    d.includes('greatsword') ||
    d.includes('silver_slash') ||
    d.includes('aegis_cleave') ||
    d.includes('judgement_cross')
  )
    return 'blade_shift'
  if (
    d.includes('dragon_inferno') ||
    d.includes('solar_cataclysm') ||
    d.includes('obsidian_cataclysm') ||
    d.includes('inferno') ||
    d.includes('solar')
  )
    return 'inferno_cataclysm'
  if (
    d.includes('ember_jab') ||
    d.includes('crimson_combo') ||
    d.includes('dragon_fist') ||
    d.includes('ember_cut') ||
    d.includes('crescent_rend') ||
    d.includes('crescent') ||
    d.includes('ember')
  )
    return 'ember_brawler'
  if (
    d.includes('spark_bite') ||
    d.includes('volt_siphon') ||
    d.includes('thunder_matrix') ||
    d.includes('thunder_cleave') ||
    d.includes('thunder') ||
    d.includes('volt')
  )
    return 'thunder_mecha'
  if (
    d.includes('bubble_jet') ||
    d.includes('maelstrom_veil') ||
    d.includes('abyssal_deluge') ||
    d.includes('maelstrom') ||
    d.includes('deluge') ||
    d.includes('tidal')
  )
    return 'tidal_vortex'
  if (
    d.includes('frost_paw') ||
    d.includes('glacier_rend') ||
    d.includes('blizzard_fang') ||
    d.includes('frost_nova') ||
    d.includes('frost') ||
    d.includes('glacier') ||
    d.includes('blizzard')
  )
    return 'glacial_fang'
  if (
    d.includes('leaf_dart') ||
    d.includes('thorn_flurry') ||
    d.includes('worldtree_storm') ||
    d.includes('emerald_howl') ||
    d.includes('thorn') ||
    d.includes('worldtree')
  )
    return 'verdant_storm'
  if (
    d.includes('petal_wisp') ||
    d.includes('bloom_alchemy') ||
    d.includes('canopy_sanctuary') ||
    d.includes('petal') ||
    d.includes('alchemy') ||
    d.includes('sanctuary')
  )
    return 'sylvan_alchemy'
  if (
    d.includes('crystal_claw') ||
    d.includes('crystal_quake') ||
    d.includes('geode_cataclysm') ||
    d.includes('geode') ||
    d.includes('quake')
  )
    return 'crystal_geode'
  if (
    d.includes('shard_sting') ||
    d.includes('venom_crystal') ||
    d.includes('abyssal_web') ||
    d.includes('venom') ||
    d.includes('shard')
  )
    return 'abyssal_stone'
  return 'default'
}

export function impactShader(
  { hit_stop_tier: tier, vfx_key: key }: EventOf<'damage_impact'>,
  delivery?: string,
) {
  if (tier === 'heavy') return new RGBSplitFilter({ red: [-5, 1], green: [0, 0], blue: [5, -1] })
  const archetype = classifyDeliveryArchetype(delivery)
  const isHeavyArchetype =
    archetype === 'lance_array' ||
    archetype === 'sovereign_core' ||
    archetype === 'inferno_cataclysm' ||
    archetype === 'thunder_mecha' ||
    archetype === 'tidal_vortex' ||
    archetype === 'crystal_geode' ||
    archetype === 'verdant_storm' ||
    archetype === 'abyssal_stone'
  if (isKnownCatalogCard(key) || isHeavyArchetype) {
    return new BulgePinchFilter({ radius: 72, strength: 0.45 })
  }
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
  style?: VfxStyleContext,
) {
  g.clear()
  const firing = Math.max(0, (q - 0.42) / 0.58)
  const bx = originX + (targetX - originX) * firing
  const by = originY + (targetY - originY) * firing
  const primary = style?.primaryColor ?? hue
  const secondary = style?.secondaryColor ?? 0xffffff

  const archetype = classifyDeliveryArchetype(style?.delivery)
  switch (archetype) {
    case 'crystal_geode': {
      g.circle(originX, originY, 10 + q * 16).stroke({ color: secondary, width: 2.5, alpha: 0.85 })
      if (firing > 0) {
        g.moveTo(originX, originY).lineTo(bx, by).stroke({ color: primary, width: 9, alpha: 0.65 })
        g.moveTo(originX, originY).lineTo(bx, by).stroke({ color: secondary, width: 3.5, alpha: 0.95 })
      }
      g.poly([bx, by - 16, bx + 12, by, bx, by + 16, bx - 12, by]).fill({ color: secondary, alpha: 0.9 })
      return
    }
    case 'inferno_cataclysm': {
      const spin = q * Math.PI * 2.5
      for (let i = 0; i < 4; i++) {
        const a = spin + (i * Math.PI) / 2
        g.moveTo(originX, originY)
          .quadraticCurveTo(
            (originX + bx) / 2 + Math.cos(a) * 26,
            (originY + by) / 2 + Math.sin(a) * 24,
            bx,
            by,
          )
          .stroke({ color: i % 2 === 0 ? primary : secondary, width: 4.5, alpha: 0.78 })
      }
      g.circle(bx, by, 10 + q * 16).fill({ color: primary, alpha: 0.55 })
        .circle(bx, by, 6 + q * 6).fill({ color: secondary, alpha: 0.92 })
      return
    }
    case 'ember_brawler': {
      const dir = targetX >= originX ? 1 : -1
      const cX = bx
      const cY = by
      g.moveTo(cX - dir * 18, cY - 34)
        .quadraticCurveTo(cX + dir * 28, cY, cX - dir * 18, cY + 34)
        .quadraticCurveTo(cX + dir * 10, cY, cX - dir * 18, cY - 34)
        .fill({ color: primary, alpha: 0.88 })
        .stroke({ color: secondary, width: 2.2, alpha: 0.9 })
      if (firing > 0) {
        g.moveTo(originX, originY).lineTo(cX, cY).stroke({ color: secondary, width: 4, alpha: 0.68 })
      }
      return
    }
    case 'glacial_fang': {
      for (let i = -1; i <= 1; i++) {
        const arcY = by + i * 11 - Math.sin(firing * Math.PI) * 18
        g.poly([bx - 12, arcY, bx, arcY - 8, bx + 14, arcY, bx, arcY + 8])
          .fill({ color: i === 0 ? secondary : primary, alpha: 0.85 })
        if (firing > 0) {
          g.moveTo(originX, originY + i * 7)
            .quadraticCurveTo((originX + bx) / 2, originY - 22 + i * 9, bx, arcY)
            .stroke({ color: i === 0 ? secondary : primary, width: 3.5, alpha: 0.72 })
        }
      }
      return
    }
    case 'thunder_mecha': {
      if (firing > 0) {
        const pts: number[] = [originX, originY]
        for (let s = 1; s < 5; s++) {
          const u = s / 5
          pts.push(originX + (bx - originX) * u, originY + (by - originY) * u + (s % 2 ? -14 : 14))
        }
        pts.push(bx, by)
        g.poly(pts, false).stroke({ color: primary, width: 6, alpha: 0.75 })
        g.poly(pts, false).stroke({ color: 0xffffff, width: 2, alpha: 0.95 })
      }
      return
    }
  }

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
  style?: VfxStyleContext,
) {
  g.clear()
  const primary = style?.primaryColor ?? hue
  const secondary = style?.secondaryColor ?? 0xffffff
  const alpha = Math.max(0, 1 - q)

  const archetype = classifyDeliveryArchetype(style?.delivery)
  switch (archetype) {
    case 'glacial_fang': {
      const span = 68 * Math.min(1, q * 1.5)
      for (const offset of [-16, 0, 16]) {
        g.moveTo(-span, -span * 0.55 + offset).lineTo(span, span * 0.55 + offset)
          .stroke({ color: offset === 0 ? secondary : primary, width: 5.5 * alpha + 1, alpha })
      }
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + 0.2
        const d = 18 + q * 62
        const sx = Math.cos(a) * d
        const sy = Math.sin(a) * d * 0.78
        g.poly([sx, sy - 7, sx + 5, sy, sx, sy + 7, sx - 5, sy])
          .fill({ color: i % 2 === 0 ? secondary : primary, alpha })
      }
      g.circle(0, 0, 16 + q * 48).stroke({ color: secondary, width: 3 * alpha + 1, alpha })
      break
    }
    case 'crystal_geode': {
      const hexR = 24 + q * 68
      const hexPts: number[] = []
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        hexPts.push(Math.cos(a) * hexR, Math.sin(a) * hexR * 0.62)
      }
      g.poly(hexPts).stroke({ color: secondary, width: 4.5 * alpha + 1, alpha })
      for (let i = -2; i <= 2; i++) {
        const x = i * 20
        const h = (58 - Math.abs(i) * 10) * Math.min(1, q * 1.7)
        g.poly([x - 10, 22, x, 22 - h, x + 10, 22])
          .fill({ color: i % 2 === 0 ? primary : secondary, alpha: alpha * 0.85 })
          .stroke({ color: 0xffffff, width: 1.2, alpha })
      }
      break
    }
    case 'ember_brawler': {
      const r = 34 + q * 62
      g.arc(0, 0, r, -Math.PI * 0.72, Math.PI * 0.42)
        .stroke({ color: primary, width: 10 * alpha + 2, alpha })
        .arc(0, 0, r * 0.86, -Math.PI * 0.65, Math.PI * 0.35)
        .stroke({ color: secondary, width: 4 * alpha + 1, alpha })
      g.circle(0, 0, 18 + q * 56).stroke({ color: primary, width: 4 * alpha + 1, alpha: alpha * 0.85 })
      break
    }
    case 'inferno_cataclysm': {
      const span = 84 * Math.min(1, q * 1.45)
      g.moveTo(-span, -span * 0.68).lineTo(span, span * 0.68)
        .stroke({ color: secondary, width: 8 * alpha + 2, alpha })
        .moveTo(-span, span * 0.68).lineTo(span, -span * 0.68)
        .stroke({ color: primary, width: 8 * alpha + 2, alpha })
      const colW = 30 * (1 - q * 0.35)
      g.rect(-colW, -135 * Math.min(1, q * 1.5), colW * 2, 160 * Math.min(1, q * 1.5))
        .fill({ color: primary, alpha: alpha * 0.45 })
      g.circle(0, 0, 24 + q * 80).stroke({ color: primary, width: 5 * alpha + 1, alpha })
        .circle(0, 0, 14 + q * 52).stroke({ color: secondary, width: 3.5 * alpha + 1, alpha })
      break
    }
    default: {
      switch (element) {
        case 'metal': {
          // Crisp silver/gold cross slashes + sharp angular sparks
          const slash = 72 * Math.min(1, q * 1.45)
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
          g.circle(0, 0, 14 + q * 65).stroke({ color: hue, width: 4 * alpha + 1, alpha })
          for (let i = 0; i < 10; i++) {
            const angle = (i * Math.PI) / 5 + 0.3
            g.circle(Math.cos(angle) * 57 * q, Math.sin(angle) * 44 * q, 3 * alpha).fill({ color: hue, alpha })
          }
        }
      }
      break
    }
  }

  g.ellipse(0, 0, 31, 19).fill({ color: 0xffffff, alpha: flareAlpha * 0.72 })
  if (q < 0.58) {
    g.moveTo(originOffsetX, originOffsetY)
      .quadraticCurveTo(originOffsetX / 2, -49, 0, 0)
      .stroke({ color: primary, width: 4, alpha: 0.78 * (1 - q / 0.58) })
  }
}

export function drawBoardTransformWave(
  g: Graphics,
  q: number,
  primaryColor: number,
  secondaryColor: number,
) {
  g.clear()
  const alpha = Math.max(0, 1 - q)
  const r = 10 + q * 28
  g.circle(0, 0, r).stroke({ color: primaryColor, width: 3 * alpha + 0.8, alpha })
    .circle(0, 0, r * 0.65).stroke({ color: secondaryColor, width: 2 * alpha + 0.5, alpha: alpha * 0.9 })
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + q * 1.4
    const d = 12 + q * 22
    g.circle(Math.cos(a) * d, Math.sin(a) * d, 2.6 * (1 - q * 0.5)).fill({ color: secondaryColor, alpha })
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
