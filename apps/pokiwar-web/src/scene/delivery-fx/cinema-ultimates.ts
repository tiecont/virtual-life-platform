import { H, W } from '../paint'
import { drawDualRibbon, drawDualWaveRibbon, placeHeroPrimary, scatterMotes } from './primitives'
import { clamp, easeOut, smooth, type AttackFrame, type DeliveryFormation } from './types'

export const ULTIMATE_CINEMA_STYLES = [
  'apocalypse_meteor_rain',
  'megiddo_water_lasers',
  'crescendo_multi_laser',
  'gate_of_blades',
  'dimensional_judgment_cut',
  'nine_heavens_thunder_cage',
  'abyssal_leviathan_maelstrom',
  'worldtree_thorn_supernova',
  'eclipse_singularity',
  'tectonic_cataclysm_spires',
  'phantom_clone_blitz',
  'seraphim_prism_pillar',
] as const

export type UltimateCinemaStyleName = (typeof ULTIMATE_CINEMA_STYLES)[number]

const CINEMA_SET = new Set<string>(ULTIMATE_CINEMA_STYLES)

const FORMATION_TO_CINEMA: Record<DeliveryFormation, UltimateCinemaStyleName> = {
  greatsword_arc: 'gate_of_blades',
  spear_hex_array: 'gate_of_blades',
  sovereign_rain: 'seraphim_prism_pillar',
  rapier_cross: 'dimensional_judgment_cut',
  aegis_wall_cleave: 'seraphim_prism_pillar',
  cathedral_cross: 'seraphim_prism_pillar',
  electric_jaws: 'nine_heavens_thunder_cage',
  magnetic_siphon: 'crescendo_multi_laser',
  railgun_matrix: 'crescendo_multi_laser',
  iaido_flash: 'dimensional_judgment_cut',
  twin_crescent: 'phantom_clone_blitz',
  dragon_helix: 'apocalypse_meteor_rain',
  meteor_knuckle: 'apocalypse_meteor_rain',
  martial_barrage: 'phantom_clone_blitz',
  rising_geyser: 'apocalypse_meteor_rain',
  amethyst_claws: 'tectonic_cataclysm_spires',
  faultline_spires: 'tectonic_cataclysm_spires',
  orbital_geode: 'apocalypse_meteor_rain',
  stinger_dart: 'phantom_clone_blitz',
  venom_eruption: 'worldtree_thorn_supernova',
  hex_spiderweb: 'dimensional_judgment_cut',
  spiral_bubbles: 'megiddo_water_lasers',
  whirlpool_vortex: 'abyssal_leviathan_maelstrom',
  tsunami_deluge: 'abyssal_leviathan_maelstrom',
  frost_paw_swipe: 'megiddo_water_lasers',
  ice_fang_wall: 'tectonic_cataclysm_spires',
  whiteout_blizzard: 'abyssal_leviathan_maelstrom',
  boomerang_leaves: 'worldtree_thorn_supernova',
  bramble_whips: 'worldtree_thorn_supernova',
  worldtree_cyclone: 'worldtree_thorn_supernova',
  figure8_wisps: 'megiddo_water_lasers',
  alchemy_prism: 'crescendo_multi_laser',
  canopy_dome: 'worldtree_thorn_supernova',
  thunder_sky_split: 'nine_heavens_thunder_cage',
  glacial_breath_nova: 'megiddo_water_lasers',
  eclipse_corona: 'eclipse_singularity',
  primal_howl_pack: 'phantom_clone_blitz',
  obsidian_rift: 'eclipse_singularity',
}

export function resolveUltimateCinemaStyle(
  cinemaStyle: string | undefined,
  formation: DeliveryFormation,
): UltimateCinemaStyleName {
  if (cinemaStyle && CINEMA_SET.has(cinemaStyle)) {
    return cinemaStyle as UltimateCinemaStyleName
  }
  return FORMATION_TO_CINEMA[formation] ?? 'apocalypse_meteor_rain'
}

type BasicStyle = 'blade_cut' | 'lance_thrust' | 'heavy_slam' | 'feral_claw' | 'dart_shot' | 'martial_jab'

function resolveBasicStyle(formation: DeliveryFormation): BasicStyle {
  switch (formation) {
    case 'greatsword_arc':
    case 'iaido_flash':
    case 'twin_crescent':
    case 'rapier_cross':
    case 'aegis_wall_cleave':
    case 'cathedral_cross':
      return 'blade_cut'
    case 'spear_hex_array':
    case 'sovereign_rain':
    case 'railgun_matrix':
    case 'thunder_sky_split':
      return 'lance_thrust'
    case 'faultline_spires':
    case 'orbital_geode':
    case 'ice_fang_wall':
    case 'obsidian_rift':
    case 'tsunami_deluge':
      return 'heavy_slam'
    case 'amethyst_claws':
    case 'frost_paw_swipe':
    case 'electric_jaws':
    case 'primal_howl_pack':
    case 'stinger_dart':
      return 'feral_claw'
    case 'meteor_knuckle':
    case 'martial_barrage':
    case 'rising_geyser':
    case 'dragon_helix':
      return 'martial_jab'
    default:
      return 'dart_shot'
  }
}

/**
 * TIER 1: Crisp, grounded physical Basic Attacks (sword_strike).
 * Zero full-screen dimming, zero sky mandalas — fast directional weapon/claw/dart feedback.
 */
export function paintBasicStrike(f: AttackFrame): void {
  const { frontStage, backStage, frontGfx, groundGfx, homeX, targetX, casterY, targetY, floorY, dir, primary, secondary, q, energy, time } = f
  if (energy <= 0.01) return
  const style = resolveBasicStyle(f.sig.formation)
  const strike = smooth(clamp((q - 0.12) / 0.72))
  const fade = energy * (1 - smooth(clamp((q - 0.78) / 0.22)) * 0.45)

  // Subtle foot dust kick only on caster ground
  backStage.placeRing(homeX + dir * 24, floorY, 26 + 34 * strike, primary, fade * 0.42, 0.24)

  switch (style) {
    case 'blade_cut': {
      const cx = targetX - dir * (38 - 32 * strike)
      frontStage.placeSlash(cx, targetY, 82 + 24 * strike, primary, fade * 0.9, dir * (-0.38 + 0.85 * strike), dir, 0.92)
      frontStage.placeSlash(cx + dir * 6, targetY - 4, 62 + 16 * strike, secondary, fade * 0.95, dir * (-0.3 + 0.85 * strike), dir, 0.75)
      drawDualRibbon(frontStage, cx - dir * 74, targetY - 58, cx + dir * 18, targetY - 12, cx + dir * 48, targetY + 54, 14, primary, secondary, fade * 0.88)
      frontStage.placeFlare(cx + dir * 32 * strike, targetY + 18 * strike, 26, 0xffffff, fade * 0.9, time * 3)
      break
    }
    case 'lance_thrust': {
      const tipX = homeX + dir * 70 + (targetX - homeX - dir * 50) * easeOut(strike)
      const tailX = tipX - dir * (130 + 60 * strike)
      frontGfx.moveTo(tailX, targetY).lineTo(tipX, targetY).stroke({ color: primary, width: 11 * fade, alpha: 0.65 * fade })
      frontGfx.moveTo(tailX + dir * 30, targetY).lineTo(tipX, targetY).stroke({ color: 0xffffff, width: 4 * fade, alpha: 0.95 * fade })
      frontStage.placeRing(tipX - dir * 22, targetY, 22 + 24 * strike, secondary, fade * 0.85, 1.45)
      frontStage.placeFlare(tipX, targetY, 34, secondary, fade * 0.95, 0)
      frontStage.placeGlow(tipX, targetY, 44, primary, fade * 0.52)
      break
    }
    case 'heavy_slam': {
      const sx = targetX - dir * 16
      drawDualRibbon(frontStage, sx - dir * 64, targetY - 115, sx + dir * 22, targetY - 58, sx, floorY - 8, 18, primary, secondary, fade * 0.9)
      if (strike > 0.35) {
        const hit = smooth((strike - 0.35) / 0.65)
        groundGfx.ellipse(sx, floorY, 32 + 78 * hit, 10 + 18 * hit).stroke({ color: primary, width: 3.5 * (1 - hit * 0.5), alpha: fade * 0.85 })
        frontStage.placeRing(sx, floorY, 38 + 68 * hit, secondary, fade * 0.85, 0.28)
        frontStage.placeFlare(sx, floorY - 12, 36 * (1 - hit * 0.3), secondary, fade * 0.9, hit)
      }
      break
    }
    case 'feral_claw': {
      for (let i = -1; i <= 1; i++) {
        const ox = targetX - dir * 28 + i * 16
        const oy = targetY - 46 + i * 14
        const ex = ox + dir * (96 * strike)
        const ey = oy + 86 * strike
        drawDualRibbon(frontStage, ox, oy, (ox + ex) * 0.5 + dir * 18, (oy + ey) * 0.5 - 12, ex, ey, 9, primary, secondary, fade * 0.92)
      }
      frontStage.placeFlare(targetX, targetY, 30 * strike, 0xffffff, fade * 0.88, dir * 0.7)
      break
    }
    case 'martial_jab': {
      for (let hit = 0; hit < 2; hit++) {
        const hq = clamp((strike - hit * 0.34) / 0.66)
        if (hq <= 0) continue
        const px = targetX - dir * (28 - hit * 22)
        const py = targetY + (hit === 0 ? -16 : 14)
        frontStage.placeRing(px, py, 20 + 48 * easeOut(hq), hit ? secondary : primary, fade * (1 - hq * 0.35), 1.25)
        frontStage.placeFlare(px, py, 32 * Math.sin(hq * Math.PI), 0xffffff, fade, hit * 0.8)
        frontStage.placeGlow(px, py, 46, primary, fade * 0.45)
      }
      break
    }
    case 'dart_shot': {
      for (let i = 0; i < 2; i++) {
        const bq = clamp((q - i * 0.14) / 0.76)
        if (bq <= 0) continue
        const x = homeX + dir * 65 + (targetX - homeX - dir * 65) * easeOut(bq)
        const y = casterY + (targetY - casterY) * bq + (i === 0 ? -18 : 16) * Math.sin(bq * Math.PI)
        drawDualRibbon(frontStage, x - dir * 72, y, x - dir * 32, y, x, y, 8, primary, secondary, fade * 0.9)
        frontStage.placeFlare(x, y, 22, secondary, fade * 0.96, bq * 4)
        frontStage.placeGlow(x, y, 30, primary, fade * 0.55)
      }
      break
    }
  }
}

type RageStyle = 'twin_cross_rend' | 'rising_vortex' | 'focused_rail_lance' | 'triple_fang_rush' | 'seismic_fissure' | 'prism_halo_barrage'

function resolveRageStyle(formation: DeliveryFormation): RageStyle {
  switch (formation) {
    case 'greatsword_arc':
    case 'iaido_flash':
    case 'twin_crescent':
    case 'rapier_cross':
    case 'aegis_wall_cleave':
    case 'cathedral_cross':
    case 'thunder_sky_split':
      return 'twin_cross_rend'
    case 'whirlpool_vortex':
    case 'tsunami_deluge':
    case 'whiteout_blizzard':
    case 'worldtree_cyclone':
    case 'dragon_helix':
    case 'rising_geyser':
      return 'rising_vortex'
    case 'railgun_matrix':
    case 'magnetic_siphon':
    case 'spear_hex_array':
    case 'alchemy_prism':
    case 'glacial_breath_nova':
      return 'focused_rail_lance'
    case 'amethyst_claws':
    case 'frost_paw_swipe':
    case 'electric_jaws':
    case 'primal_howl_pack':
    case 'martial_barrage':
    case 'meteor_knuckle':
      return 'triple_fang_rush'
    case 'faultline_spires':
    case 'orbital_geode':
    case 'ice_fang_wall':
    case 'obsidian_rift':
    case 'bramble_whips':
    case 'venom_eruption':
      return 'seismic_fissure'
    default:
      return 'prism_halo_barrage'
  }
}

/**
 * TIER 3: High-energy Mid-Tier Rage Skill Choreography (rage_skill).
 * Distinct multi-hit signature bursts — clearly stronger than Basic/Elemental, lighter than Full-Screen Ultimate.
 */
export function paintRageCinema(f: AttackFrame): void {
  const { backStage, frontStage, backGfx, frontGfx, groundGfx, primaryTex, homeX, targetX, casterY, targetY, floorY, dir, primary, secondary, q, energy, time } = f
  if (energy <= 0.01) return
  const style = resolveRageStyle(f.sig.formation)
  const sweep = smooth(q)

  backStage.placeGlow(homeX, casterY, 105, primary, energy * 0.45)

  switch (style) {
    case 'twin_cross_rend': {
      for (const sign of [-1, 1]) {
        const sq = smooth(clamp((q - (sign > 0 ? 0.18 : 0)) / 0.72))
        if (sq <= 0) continue
        const x0 = targetX - dir * 135
        const y0 = targetY + sign * 110
        const x1 = targetX + dir * 135 * sq
        const y1 = targetY - sign * 110 * sq
        drawDualRibbon(frontStage, x0, y0, targetX, targetY - sign * 18, x1, y1, 24, primary, secondary, energy * 0.94)
        frontStage.placeSlash(targetX, targetY, 128 * sq, sign > 0 ? secondary : primary, energy * 0.85, sign * 0.62 * dir, dir, 0.88)
      }
      frontStage.placeFlare(targetX, targetY, 72 * sweep, 0xffffff, energy * 0.95, time * 2.4)
      scatterMotes(frontStage, 14, targetX, targetY, 130, 95, dir, time, q, primary, secondary, energy * 0.9)
      break
    }
    case 'rising_vortex': {
      for (let ring = 0; ring < 5; ring++) {
        const frac = ring / 4
        const ry = floorY - frac * 240 * sweep
        const rad = 52 + frac * 76 + 12 * Math.sin(time * 8 + ring)
        backStage.placeRing(targetX, ry, rad, ring % 2 ? secondary : primary, energy * 0.82, 0.32, dir * time * (2 + ring * 0.5))
      }
      drawDualWaveRibbon(frontStage, targetX - 36, floorY, targetX + 36, targetY - 140, 44, 2.2, time * 10, 18, primary, secondary, energy * 0.9)
      drawDualWaveRibbon(frontStage, targetX + 36, floorY, targetX - 36, targetY - 140, -44, 2.2, time * 10 + Math.PI, 16, secondary, 0xffffff, energy * 0.85)
      if (primaryTex) placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 24, 155 * sweep, dir * time * 1.4, energy * 0.88, primary, secondary, dir)
      scatterMotes(frontStage, 16, targetX, targetY - 40, 110, 145, dir, time, q, primary, secondary, energy * 0.9)
      break
    }
    case 'focused_rail_lance': {
      const beamQ = smooth(clamp((q - 0.14) / 0.65))
      const endX = homeX + dir * 70 + (targetX - homeX + dir * 80) * beamQ
      frontGfx.moveTo(homeX + dir * 56, casterY).lineTo(endX, targetY).stroke({ color: primary, width: 34 * energy, alpha: 0.42 * energy })
      frontGfx.moveTo(homeX + dir * 56, casterY).lineTo(endX, targetY).stroke({ color: secondary, width: 16 * energy, alpha: 0.78 * energy })
      frontGfx.moveTo(homeX + dir * 56, casterY).lineTo(endX, targetY).stroke({ color: 0xffffff, width: 6 * energy, alpha: 0.98 * energy })
      for (let i = 0; i < 4; i++) {
        const fpos = 0.18 + i * 0.22
        const rx = homeX + dir * 56 + (endX - homeX - dir * 56) * fpos
        const ry = casterY + (targetY - casterY) * fpos
        frontStage.placeRing(rx, ry, 28 + i * 10, i % 2 ? secondary : primary, energy * 0.85, 1.55)
      }
      frontStage.placeFlare(homeX + dir * 56, casterY, 54, secondary, energy, time * 3)
      frontStage.placeFlare(targetX, targetY, 68 * beamQ, 0xffffff, energy, -time * 2)
      break
    }
    case 'triple_fang_rush': {
      for (let i = 0; i < 3; i++) {
        const fq = clamp((q - i * 0.18) / 0.56)
        if (fq <= 0) continue
        const ease = easeOut(fq)
        const angle = (-0.55 + i * 0.55) * dir
        const cx = targetX + (i - 1) * 28 * dir
        const cy = targetY + (i - 1) * 26
        frontStage.placeSlash(cx, cy, 88 + 38 * ease, i === 2 ? secondary : primary, energy * 0.92, angle, dir, 0.85)
        frontStage.placeRing(cx, cy, 24 + 56 * ease, secondary, energy * (1 - fq * 0.4), 1.1)
        frontStage.placeFlare(cx, cy, 44 * Math.sin(fq * Math.PI), 0xffffff, energy, angle)
      }
      scatterMotes(frontStage, 14, targetX, targetY, 125, 95, dir, time, q, primary, secondary, energy * 0.88)
      break
    }
    case 'seismic_fissure': {
      for (let i = 0; i < 4; i++) {
        const fq = clamp((q - i * 0.13) / 0.6)
        if (fq <= 0) continue
        const rise = easeOut(fq)
        const sx = homeX + dir * (135 + i * ((Math.abs(targetX - homeX) - 110) / 3))
        const h = (85 + i * 32) * rise
        const w = 22 + i * 6
        backGfx.poly([sx - w, floorY + 8, sx - w * 0.35, floorY - h, sx + w * 0.15, floorY - h * 1.12, sx + w, floorY + 8])
          .fill({ color: primary, alpha: 0.72 * energy })
          .stroke({ color: secondary, width: 2.5, alpha: 0.92 * energy })
        groundGfx.ellipse(sx, floorY, 24 + 34 * rise, 8 + 10 * rise).stroke({ color: secondary, width: 2, alpha: 0.75 * energy })
        frontStage.placeFlare(sx, floorY - h, 28 * rise, secondary, energy * 0.88, i)
      }
      scatterMotes(frontStage, 14, targetX, floorY - 50, 150, 110, dir, time, q, primary, secondary, energy * 0.88)
      break
    }
    case 'prism_halo_barrage': {
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + time * 1.8
        const ox = homeX + dir * 48 + Math.cos(angle) * 68
        const oy = casterY - 40 + Math.sin(angle) * 58
        const pq = smooth(clamp((q - i * 0.08) / 0.62))
        const px = ox + (targetX - ox) * pq
        const py = oy + (targetY - oy) * pq - 34 * Math.sin(pq * Math.PI)
        drawDualRibbon(frontStage, ox, oy, (ox + px) * 0.5, (oy + py) * 0.5 - 28, px, py, 11, primary, secondary, energy * 0.88)
        frontStage.placeFlare(px, py, 24 + 14 * pq, i % 2 ? secondary : 0xffffff, energy * 0.95, angle)
      }
      backStage.placeRing(targetX, targetY, 44 + 84 * sweep, primary, energy * 0.8, 1)
      break
    }
  }
}

function drawPolygonSpike(
  gfx: AttackFrame['frontGfx'],
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rot: number,
  fill: number,
  alpha: number,
  stroke?: number,
) {
  const pts: number[] = []
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2
    const r = radius * (i % 2 === 0 ? 1.0 : 0.72)
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  gfx.poly(pts).fill({ color: fill, alpha })
  if (stroke !== undefined) {
    gfx.poly(pts).stroke({ color: stroke, width: 2.2, alpha: Math.min(1, alpha * 1.15) })
  }
}

/**
 * TIER 4: 12 Full-Screen (1088x720) Anime Spectacle Ultimate Engines (card_cast).
 * Every style choreographs the entire viewport (sky, horizon, floor, caster, target)
 * with unmistakable anime cinema silhouettes and multi-phase timing.
 */
export function paintUltimateCinema(f: AttackFrame, style: UltimateCinemaStyleName): void {
  const {
    backStage,
    frontStage,
    backGfx,
    frontGfx,
    groundGfx,
    primaryTex,
    homeX,
    targetX,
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
  } = f
  if (energy <= 0.01) return
  const sweep = smooth(q)

  switch (style) {
    // 1. MƯA THIÊN THẠCH TOÀN MÀN HÌNH (Full-Screen Apocalypse Meteor Rain)
    case 'apocalypse_meteor_rain': {
      // Scorching crimson-gold dimensional sky rift spanning the entire top of the screen
      const riftOpen = smooth(clamp(wind * 0.8 + q * 0.7))
      backGfx
        .rect(0, 0, W, 190)
        .fill({ color: 0x2b0704, alpha: 0.48 * energy * riftOpen })
      backGfx
        .ellipse(W * 0.5, 52, W * 0.48 * riftOpen, 44 * riftOpen)
        .fill({ color: primary, alpha: 0.34 * energy })
      backGfx
        .ellipse(W * 0.5, 48, W * 0.36 * riftOpen, 18 * riftOpen)
        .fill({ color: 0xffd166, alpha: 0.55 * energy })
      backStage.placeGlow(W * 0.5, 48, 380 * riftOpen, primary, energy * 0.68, 0.25)

      // 16 staggered flaming meteors raining diagonally across the entire 1088x720 battlefield!
      for (let i = 0; i < 16; i++) {
        const delay = (i * 0.045) % 0.52
        const mq = clamp((q * 1.18 - delay) / 0.58)
        if (mq <= 0) continue
        const landX = 72 + ((i * 197 + 83) % (W - 144))
        const landY = floorY - 30 + (i % 4) * 18
        const startX = landX - dir * (280 + (i % 3) * 90)
        const startY = -60 - (i % 4) * 45
        const travel = clamp(mq * 1.12)
        const mx = startX + (landX - startX) * travel
        const my = startY + (landY - startY) * travel
        const radius = 15 + (i % 4) * 7
        const alive = mq < 0.92

        if (alive) {
          // Atmospheric fiery entry tail across the sky
          const tailX = mx - dir * (135 + radius * 3.2)
          const tailY = my - (165 + radius * 3.4)
          drawDualRibbon(frontStage, tailX, tailY, (tailX + mx) * 0.5, (tailY + my) * 0.5 - 12, mx, my, radius * 1.35, primary, 0xffef9f, energy * 0.92)
          // Jagged flaming magma rock core
          drawPolygonSpike(frontGfx, mx, my, radius * 1.28, 7, time * 4 + i, 0x3a120c, energy * 0.95, 0xff7b29)
          frontGfx.circle(mx + dir * radius * 0.2, my + radius * 0.2, radius * 0.72).fill({ color: 0xffc857, alpha: energy * 0.92 })
          frontStage.placeGlow(mx, my, radius * 2.8, primary, energy * 0.72)
          frontStage.placeFlare(mx + dir * radius * 0.25, my + radius * 0.25, radius * 1.7, 0xffffff, energy * 0.9, i)
        }
        // Expanding floor impact craters & molten shockwaves as each meteor strikes!
        if (mq > 0.72) {
          const blast = clamp((mq - 0.72) / 0.28)
          const fade = (1 - blast * 0.55) * energy
          groundGfx.ellipse(landX, landY, (22 + 74 * easeOut(blast)), (7 + 22 * easeOut(blast))).stroke({ color: 0xffa73b, width: 3.2 * fade, alpha: fade })
          backStage.placeRing(landX, landY, 26 + 85 * easeOut(blast), primary, fade * 0.85, 0.3)
          frontStage.placeGlow(landX, landY - 12, 46 + 52 * easeOut(blast), 0xffb703, fade * 0.65)
        }
      }

      // Colossal Finisher Apocalypse Meteor plunging straight onto targetX!
      const bossQ = clamp((q - 0.16) / 0.84)
      if (bossQ > 0) {
        const bx = targetX - dir * 320 * (1 - bossQ)
        const by = -95 + (targetY + 85) * bossQ
        const bRad = 54 + 22 * bossQ
        drawDualRibbon(frontStage, bx - dir * 240, by - 260, bx - dir * 110, by - 130, bx, by, 84, primary, 0xfff3b0, energy * 0.96)
        backStage.placeGlow(bx, by, bRad * 3.4, primary, energy * 0.85)
        drawPolygonSpike(frontGfx, bx, by, bRad * 1.18, 9, time * 2.2, 0x2a0806, energy, 0xff5a1f)
        frontGfx.circle(bx + dir * 10, by + 10, bRad * 0.68).fill({ color: 0xffe066, alpha: energy * 0.92 })
        frontStage.placeRing(bx, by, bRad * 1.45, 0xffd166, energy * 0.9, 1, time * 3)
        frontStage.placeFlare(bx + dir * 14, by + 14, bRad * 1.9, 0xffffff, energy * 0.95, 0.4)
      }
      scatterMotes(frontStage, 28, W * 0.5, H * 0.45, W * 0.48, H * 0.4, dir, time, q, 0xff6b2b, 0xffe57f, energy)
      break
    }

    // 2. TIA NƯỚC KHÚC XẠ MEGIDDO (Rimuru Refracting Water-Droplet Sun Lasers)
    case 'megiddo_water_lasers': {
      // Deep cobalt twilight atmospheric curtain with zenith solar rays entering from y = 0
      backGfx.rect(0, 0, W, H).fill({ color: 0x041328, alpha: 0.38 * energy })
      const dropletCount = 9
      const laserFire = smooth(clamp((q - 0.16) / 0.35))

      for (let i = 0; i < dropletCount; i++) {
        const u = i / (dropletCount - 1)
        const dx = 115 + u * (W - 230)
        const dy = 88 + Math.sin(u * Math.PI) * 98 + (i % 2 === 0 ? -18 : 22)
        const dropOpen = smooth(clamp(wind * 1.15 + q * 0.6 - i * 0.04))
        if (dropOpen <= 0.01) continue

        // 1) Incoming zenith sunlight shaft hitting the suspended water-lens droplet
        const sunTopX = dx + (dx - W * 0.5) * 0.12
        backGfx.moveTo(sunTopX, 0).lineTo(dx, dy).stroke({ color: 0x99f6ff, width: 12 * dropOpen, alpha: 0.24 * energy })
        backGfx.moveTo(sunTopX, 0).lineTo(dx, dy).stroke({ color: 0xffffff, width: 3 * dropOpen, alpha: 0.65 * energy })

        // 2) Suspended convex water-droplet optical lens (glowing crystal sphere + specular crescent)
        const r = (16 + (i % 3) * 4) * dropOpen
        frontGfx.ellipse(dx, dy, r * 1.18, r * 0.78).fill({ color: 0x38bdf8, alpha: 0.42 * energy })
        frontGfx.ellipse(dx, dy, r * 1.18, r * 0.78).stroke({ color: 0xe0f2fe, width: 2.6, alpha: 0.96 * energy })
        frontGfx.ellipse(dx - r * 0.32, dy - r * 0.22, r * 0.42, r * 0.2).fill({ color: 0xffffff, alpha: 0.92 * energy })
        backStage.placeGlow(dx, dy, r * 3.1, 0x38bdf8, energy * 0.68)
        frontStage.placeRing(dx, dy, r * 1.75, 0xbae6fd, energy * 0.72, 0.75, time * 1.5 + i)

        // 3) Sharp geometric refraction laser piercing through targetX from 9 crossing angles!
        if (laserFire > 0.01) {
          const hitX = targetX + ((i % 3) - 1) * 48
          const hitY = targetY + ((i % 4) - 1.5) * 34
          const vx = hitX - dx
          const vy = hitY - dy
          const beamLen = 1.24 * laserFire
          const ex = dx + vx * beamLen
          const ey = dy + vy * beamLen
          const pulse = 0.8 + 0.2 * Math.sin(time * 24 + i * 1.3)

          // Triple-layered blinding cyan-white Megiddo laser ray
          frontGfx.moveTo(dx, dy).lineTo(ex, ey).stroke({ color: 0x0ea5e9, width: 15 * pulse * laserFire, alpha: 0.45 * energy })
          frontGfx.moveTo(dx, dy).lineTo(ex, ey).stroke({ color: 0x7dd3fc, width: 6.5 * pulse * laserFire, alpha: 0.88 * energy })
          frontGfx.moveTo(dx, dy).lineTo(ex, ey).stroke({ color: 0xffffff, width: 2.5 * laserFire, alpha: 0.98 * energy })

          // Focal refraction flash at the droplet & superheated steam ring at the pierce point
          frontStage.placeFlare(dx, dy, 28 * laserFire, 0xffffff, energy * 0.95, i * 0.7)
          if (laserFire > 0.45) {
            const pierce = clamp((laserFire - 0.45) / 0.55)
            frontStage.placeRing(hitX, hitY, 16 + 44 * easeOut(pierce), 0x7dd3fc, energy * (1 - pierce * 0.35), 0.85)
            frontStage.placeFlare(hitX, hitY, 34 * pierce, 0xffffff, energy * 0.95, i)
          }
        }
      }

      // Superheated water-ripple caustic disc beneath target
      backStage.placeRing(targetX, floorY, 65 + 150 * sweep, 0x38bdf8, energy * 0.88, 0.28)
      backStage.placeGlow(targetX, targetY, 155 * laserFire, 0x7dd3fc, energy * 0.72)
      scatterMotes(frontStage, 24, targetX, targetY - 25, 220, 175, dir, time, q, 0x38bdf8, 0xe0f2fe, energy * 0.92)
      break
    }

    // 3. 4 PHÁT LAZER TĂNG TIẾN (4-Shot Escalating Multi-Laser Barrage)
    case 'crescendo_multi_laser': {
      const originX = homeX + dir * 68
      const originY = casterY - 12
      const farX = dir > 0 ? W + 60 : -60
      // Tactical energy convergence rings at caster barrel
      backStage.placeRing(originX, originY, 36 + 74 * sweep, primary, energy * 0.86, 1.55)
      backStage.placeGlow(originX, originY, 75 + 95 * sweep, primary, energy * 0.72)

      // 4 Escalating Shots — each strictly wider, hotter, and more devastating than the last!
      const shots = [
        { start: 0.02, peak: 0.24, coreW: 3, midW: 7, glowW: 16, yOff: -34, cones: 1, col: 0x38bdf8 },
        { start: 0.2, peak: 0.48, coreW: 7, midW: 18, glowW: 38, yOff: 22, cones: 2, col: secondary },
        { start: 0.42, peak: 0.72, coreW: 16, midW: 40, glowW: 78, yOff: -8, cones: 4, col: primary },
        { start: 0.62, peak: 1.0, coreW: 42, midW: 84, glowW: 138, yOff: 0, cones: 7, col: primary },
      ]

      for (let idx = 0; idx < shots.length; idx++) {
        const s = shots[idx]
        if (q < s.start) continue
        const local = clamp((q - s.start) / Math.max(0.08, s.peak - s.start))
        const activeFade = idx < 3 ? clamp(1 - Math.max(0, q - s.peak) * 2.1) : 1
        const shotAlpha = energy * Math.min(1, local * 4) * (0.35 + 0.65 * activeFade)
        if (shotAlpha <= 0.02) continue

        const reachX = originX + (farX - originX) * easeOut(Math.min(1, local * 1.45))
        const ty = targetY + s.yOff
        const pulse = 0.88 + 0.12 * Math.sin(time * 32 + idx * 2)

        // Outer plasma sheath -> middle beam -> blinding white core
        frontGfx.moveTo(originX, originY).lineTo(reachX, ty).stroke({ color: s.col, width: s.glowW * pulse * shotAlpha, alpha: 0.34 * shotAlpha })
        frontGfx.moveTo(originX, originY).lineTo(reachX, ty).stroke({ color: secondary, width: s.midW * pulse * shotAlpha, alpha: 0.78 * shotAlpha })
        frontGfx.moveTo(originX, originY).lineTo(reachX, ty).stroke({ color: 0xffffff, width: s.coreW * pulse * shotAlpha, alpha: 0.98 * shotAlpha })

        // Helical plasma coils around shots 3 & 4
        if (idx >= 2) {
          drawDualWaveRibbon(frontStage, originX, originY, reachX, ty, 18 + idx * 12, 3 + idx, -time * 18 + idx, 8 + idx * 4, s.col, 0xffffff, shotAlpha * 0.9)
        }

        // Mach shock compression rings along the barrel
        for (let c = 0; c < s.cones; c++) {
          const cf = 0.1 + (c / Math.max(1, s.cones)) * 0.78
          const cx = originX + (reachX - originX) * cf
          const cy = originY + (ty - originY) * cf
          frontStage.placeRing(cx, cy, s.midW * (0.7 + cf * 0.55), c % 2 ? secondary : 0xffffff, shotAlpha * 0.85, 1.65)
        }

        frontStage.placeFlare(originX, originY, s.midW * 1.6, 0xffffff, shotAlpha, time * (2 + idx))
        if (local > 0.25) {
          frontStage.placeFlare(targetX, ty, s.glowW * 0.95, 0xffffff, shotAlpha * 0.95, -time * 3)
          if (idx === 3) {
            // Shot 4 Colossal Spherical Plasma Blast Dome engulfing target!
            const domeR = 78 + 135 * easeOut(local)
            backStage.placeGlow(targetX, targetY, domeR * 1.45, primary, shotAlpha * 0.92)
            frontGfx.circle(targetX, targetY, domeR).fill({ color: secondary, alpha: 0.32 * shotAlpha })
            frontGfx.circle(targetX, targetY, domeR * 0.62).fill({ color: 0xffffff, alpha: 0.68 * shotAlpha })
            frontStage.placeRing(targetX, targetY, domeR * 1.15, 0xffffff, shotAlpha * 0.95, 1)
          }
        }
      }
      scatterMotes(frontStage, 26, targetX, targetY, 260, 180, dir, time, q, primary, secondary, energy)
      break
    }

    // 4. VẠN KIẾM QUY TÔNG (Gate of Blades — 14 Sky Portals Launching Radiant Swords)
    case 'gate_of_blades': {
      const portals = 14
      for (let i = 0; i < portals; i++) {
        const col = i % 7
        const row = Math.floor(i / 7)
        const px = homeX - dir * 50 + dir * (col * 64)
        const py = 74 + row * 92 + (col % 2) * 28
        const pq = clamp((q * 1.25 - i * 0.04) / 0.64)
        const open = smooth(clamp(wind + q * 0.8 - i * 0.03))
        if (open <= 0.01) continue

        // Golden portal halo in the sky
        backStage.placeRing(px, py, 24 + 14 * open, 0xffd166, energy * 0.9, 1.35, time * 2.5 + i)
        backStage.placeGlow(px, py, 44 * open, primary, energy * 0.55)

        // Radiant flying sword/lance streaking straight to target zone
        const tx = targetX + ((i % 5) - 2) * 34
        const ty = targetY + (row === 0 ? -18 : 26) + ((i % 3) - 1) * 22
        const sx = px + (tx - px) * easeOut(pq)
        const sy = py + (ty - py) * easeOut(pq)
        const ang = Math.atan2(ty - py, tx - px)
        const len = 54 + (i % 3) * 18
        const bx = sx - Math.cos(ang) * len
        const by = sy - Math.sin(ang) * len
        const nx = -Math.sin(ang) * 7
        const ny = Math.cos(ang) * 7

        frontGfx
          .poly([sx + Math.cos(ang) * 16, sy + Math.sin(ang) * 16, bx + nx, by + ny, bx - Math.cos(ang) * 12, by - Math.sin(ang) * 12, bx - nx, by - ny])
          .fill({ color: 0xfff8dc, alpha: energy * 0.96 })
          .stroke({ color: primary, width: 2.5, alpha: energy * 0.9 })
        if (pq > 0.05) {
          drawDualRibbon(frontStage, px, py, (px + sx) * 0.5, (py + sy) * 0.5, sx, sy, 9, primary, secondary, energy * 0.82)
        }
        if (pq > 0.85) {
          frontStage.placeFlare(tx, ty, 36, 0xffffff, energy * 0.92, ang)
        }
      }
      backStage.placeGlow(targetX, targetY, 165 * sweep, primary, energy * 0.72)
      scatterMotes(frontStage, 22, targetX, targetY, 190, 150, dir, time, q, primary, 0xffef9f, energy)
      break
    }

    // 5. TRẢM KHÔNG GIAN PHÁN QUYẾT (Dimensional Judgment Cut — Full-Screen Spatial Fracture)
    case 'dimensional_judgment_cut': {
      // Time-freeze dark indigo void across entire viewport
      backGfx.rect(0, 0, W, H).fill({ color: 0x06041a, alpha: 0.56 * energy })

      // 18 intersecting razor-white spatial slash fissures tearing across the entire screen
      for (let i = 0; i < 18; i++) {
        const sq = clamp((q * 1.35 - i * 0.032) / 0.35)
        if (sq <= 0) continue
        const angle = (i * 1.17) % Math.PI
        const span = 220 + (i % 4) * 145
        const cx = targetX + Math.cos(i * 2.1) * 145
        const cy = targetY + Math.sin(i * 1.7) * 135
        const dx = Math.cos(angle) * span * easeOut(sq)
        const dy = Math.sin(angle) * span * easeOut(sq)
        frontGfx.moveTo(cx - dx, cy - dy).lineTo(cx + dx, cy + dy).stroke({ color: primary, width: 7 * (1 - sq * 0.25), alpha: 0.65 * energy })
        frontGfx.moveTo(cx - dx, cy - dy).lineTo(cx + dx, cy + dy).stroke({ color: 0xffffff, width: 2.6, alpha: 0.98 * energy })
      }

      // Floating shattered glass-mirror spatial triangles around target
      for (let s = 0; s < 12; s++) {
        const a = (s / 12) * Math.PI * 2 + time * 0.9
        const dist = 56 + 135 * sweep + (s % 3) * 32
        const sx = targetX + Math.cos(a) * dist
        const sy = targetY + Math.sin(a) * dist * 0.76
        const sz = 16 + (s % 3) * 10
        frontGfx.poly([sx, sy - sz, sx + sz * 0.85, sy + sz * 0.55, sx - sz * 0.85, sy + sz * 0.35])
          .fill({ color: secondary, alpha: 0.36 * energy })
          .stroke({ color: 0xffffff, width: 1.8, alpha: 0.9 * energy })
      }

      // Grand diagonal screen-splitting Judgment Cleave
      const cleave = smooth(clamp((q - 0.32) / 0.42))
      if (cleave > 0) {
        const x0 = dir > 0 ? 0 : W
        const x1 = dir > 0 ? W : 0
        frontGfx.moveTo(x0, H * 0.78).lineTo(x1, H * 0.14).stroke({ color: primary, width: 34 * cleave, alpha: 0.55 * energy })
        frontGfx.moveTo(x0, H * 0.78).lineTo(x1, H * 0.14).stroke({ color: 0xffffff, width: 9 * cleave, alpha: 0.98 * energy })
        frontStage.placeFlare(targetX, targetY, 130 * cleave, 0xffffff, energy, -0.45 * dir)
      }
      frontStage.placeRing(targetX, targetY, 70 + 185 * sweep, secondary, energy * 0.9, 1)
      break
    }

    // 6. CỬU THIÊN LÔI NGỤC (Nine Heavens Thunder Cage — Full-Screen Storm & 9 Sky Bolts)
    case 'nine_heavens_thunder_cage': {
      // Brooding thundercloud canopy across full sky
      backGfx.rect(0, 0, W, 165).fill({ color: 0x0c102b, alpha: 0.62 * energy })
      for (let c = 0; c < 7; c++) {
        backStage.placeGlow(90 + c * 150, 62 + (c % 2) * 24, 155, primary, energy * 0.52, 0.45)
      }

      // 9 jagged forked sky thunderbolts slamming down into a hexagonal lightning prison
      for (let b = 0; b < 9; b++) {
        const bq = clamp((q * 1.28 - b * 0.055) / 0.45)
        if (bq <= 0) continue
        const bx = b === 4 ? targetX : targetX + (b - 4) * 62
        const by = floorY - (Math.abs(b - 4) % 2) * 20
        const segs = 7
        const reachY = by * easeOut(Math.min(1, bq * 1.5))
        let px = bx + Math.sin(b * 2.3) * 30
        let py = 0
        for (let k = 1; k <= segs; k++) {
          const frac = k / segs
          const nx = bx + (k < segs ? Math.sin(time * 28 + b * 3.1 + k * 2.4) * (24 - frac * 14) : 0)
          const ny = reachY * frac
          const isCenter = b === 4
          frontGfx.moveTo(px, py).lineTo(nx, ny).stroke({ color: primary, width: isCenter ? 24 : 11, alpha: 0.5 * energy })
          frontGfx.moveTo(px, py).lineTo(nx, ny).stroke({ color: 0xffffff, width: isCenter ? 7 : 3, alpha: 0.98 * energy })
          px = nx
          py = ny
        }
        if (bq > 0.5) {
          frontStage.placeFlare(bx, by, b === 4 ? 85 : 38, 0xffffff, energy * 0.95, b)
          backStage.placeRing(bx, by, b === 4 ? 135 * bq : 45 * bq, secondary, energy * 0.85, 0.3)
        }
      }
      // Chained horizontal Faraday cage lightning arcs around target
      for (let h = 0; h < 3; h++) {
        const ry = targetY - 85 + h * 75
        drawDualWaveRibbon(frontStage, targetX - 185, ry, targetX + 185, ry, 26, 4.5, time * 22 + h, 10, primary, 0xffffff, energy * sweep)
      }
      scatterMotes(frontStage, 26, targetX, targetY, 240, 210, dir, time, q, primary, 0xe0f2fe, energy)
      break
    }

    // 7. ĐẠI HỒNG THỦY HẢI LONG (Abyssal Leviathan Maelstrom — Twin Full-Screen Tsunamis)
    case 'abyssal_leviathan_maelstrom': {
      // Swirling abyssal floor maelstrom spanning almost the entire arena
      for (let r = 0; r < 6; r++) {
        const rad = 70 + r * 58 * (0.65 + 0.35 * sweep)
        backStage.placeRing(targetX, floorY, rad, r % 2 ? 0x7dd3fc : primary, energy * (0.9 - r * 0.08), 0.28, dir * time * (2.4 - r * 0.2))
      }
      // Twin towering curling tsunami waves on both flanks rising across the screen!
      for (const side of [-1, 1]) {
        const wx = targetX + side * (360 - 155 * sweep)
        const crestY = floorY - (290 + 75 * Math.sin(sweep * Math.PI))
        drawDualRibbon(frontStage, wx + side * 140, floorY + 20, wx, crestY - 40, targetX + side * 40, targetY - 20, 48, primary, 0xe0f2fe, energy * 0.92)
        drawDualWaveRibbon(frontStage, wx + side * 110, floorY, targetX, targetY, 38 * side, 2.5, time * 9, 28, 0x38bdf8, 0xffffff, energy * 0.88)
      }
      // Surging central tidal geyser pillar & spectral water dragon helix
      drawDualWaveRibbon(frontStage, targetX - 24, floorY + 10, targetX + 24, 55, 62, 2.8, time * 11, 32, primary, 0xffffff, energy * sweep)
      if (primaryTex) placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 40, 250 * sweep, dir * time * 1.1, energy * 0.92, primary, secondary, dir)
      frontStage.placeFlare(targetX, targetY - 20, 105 * sweep, 0xe0f2fe, energy * 0.9, time)
      scatterMotes(frontStage, 30, targetX, targetY - 40, 300, 220, dir, time, q, 0x0ea5e9, 0xffffff, energy)
      break
    }

    // 8. THẾ GIỚI THỤ NỞ RỘ (Worldtree Thorn Supernova)
    case 'worldtree_thorn_supernova': {
      // Luminous canopy dome across the upper viewport
      backStage.placeGlow(targetX, 135, 320 * sweep, primary, energy * 0.65, 0.65)
      backStage.placeRing(targetX, 140, 120 + 165 * sweep, secondary, energy * 0.82, 0.45, time * 1.2)
      // 8 colossal thorny vines erupting from the entire floor and wrapping around target
      for (let v = 0; v < 8; v++) {
        const baseX = 95 + v * ((W - 190) / 7)
        const vq = smooth(clamp((q * 1.2 - (v % 4) * 0.08) / 0.68))
        const tipX = targetX + (v - 3.5) * 32
        const tipY = 120 + (v % 3) * 68
        const cx = (baseX + tipX) * 0.5 + (v % 2 ? 95 : -95)
        const cy = (floorY + tipY) * 0.5 - 45
        drawDualRibbon(frontStage, baseX, floorY + 25, cx, cy, baseX + (tipX - baseX) * vq, floorY + (tipY - floorY) * vq, 16, primary, secondary, energy * 0.92)
        if (vq > 0.55) {
          frontStage.placeFlare(tipX, tipY, 34 * vq, 0xfff3b0, energy * 0.92, v + time * 2)
        }
      }
      // Radiant blossom burst at target
      for (let p = 0; p < 10; p++) {
        const a = (p / 10) * Math.PI * 2 + time * 1.1
        const px = targetX + Math.cos(a) * 115 * sweep
        const py = targetY + Math.sin(a) * 115 * sweep
        frontStage.placeSlash(px, py, 56 * sweep, p % 2 ? secondary : primary, energy * 0.88, a, 1, 0.72)
      }
      scatterMotes(frontStage, 32, targetX, targetY - 30, 320, 230, dir, time, q, primary, 0xfef08a, energy)
      break
    }

    // 9. HỐ ĐEN NHẬT THỰC (Eclipse Singularity — Gravitational Lensing Black Hole)
    case 'eclipse_singularity': {
      const cx = (homeX + targetX) * 0.5 + dir * 130
      const cy = targetY - 105
      const bhR = (38 + 56 * smooth(clamp(wind * 0.5 + q * 0.9)))
      // Cosmic void dim
      backGfx.rect(0, 0, W, H).fill({ color: 0x05020f, alpha: 0.6 * energy })
      // Gravitational lensing outer accretion rings & tilted Einstein disc
      backStage.placeGlow(cx, cy, bhR * 3.4, primary, energy * 0.85)
      backStage.placeRing(cx, cy, bhR * 2.55, secondary, energy * 0.9, 0.34, -0.25 + time * 0.4)
      frontStage.placeRing(cx, cy, bhR * 1.38, 0xffef9f, energy * 0.96, 1, time * 2.2)
      // Pitch-black Event Horizon core!
      frontGfx.circle(cx, cy, bhR).fill({ color: 0x03010a, alpha: 0.98 * energy })
      frontGfx.circle(cx, cy, bhR + 3).stroke({ color: 0xffffff, width: 3.5, alpha: 0.95 * energy })

      // 20 orbital light filaments spiraling from across the screen into the singularity & slamming target
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2 + time * 2.6
        const dist = 360 * (1 - sweep * 0.65) + (i % 3) * 45
        const ox = cx + Math.cos(a) * dist
        const oy = cy + Math.sin(a) * dist * 0.62
        drawDualRibbon(frontStage, ox, oy, cx + Math.cos(a + 0.7) * dist * 0.45, cy + Math.sin(a + 0.7) * dist * 0.35, cx, cy, 8, primary, secondary, energy * 0.82)
      }
      // Relativistic gravitational jet crashing straight from the Eclipse into targetX!
      if (q > 0.28) {
        const jet = smooth((q - 0.28) / 0.52)
        frontGfx.moveTo(cx, cy).lineTo(targetX, targetY).stroke({ color: primary, width: 58 * jet, alpha: 0.52 * energy })
        frontGfx.moveTo(cx, cy).lineTo(targetX, targetY).stroke({ color: 0xffffff, width: 16 * jet, alpha: 0.96 * energy })
        frontStage.placeFlare(targetX, targetY, 125 * jet, 0xffffff, energy, time * 2)
      }
      scatterMotes(frontStage, 26, cx, cy, 340, 220, dir, time, q, primary, secondary, energy)
      break
    }

    // 10. ĐỊA CHẤN CỘT ĐÁ TRỒI (Tectonic Cataclysm Spires — 11 Jagged Magma Monoliths)
    case 'tectonic_cataclysm_spires': {
      // Glowing magma faultline across entire arena floor
      groundGfx.moveTo(40, floorY + 6).lineTo(W - 40, floorY + 6).stroke({ color: primary, width: 14 * sweep, alpha: 0.75 * energy })
      groundGfx.moveTo(40, floorY + 6).lineTo(W - 40, floorY + 6).stroke({ color: 0xffe066, width: 4 * sweep, alpha: 0.96 * energy })

      for (let i = 0; i < 11; i++) {
        const sq = clamp((q * 1.3 - i * 0.05) / 0.52)
        if (sq <= 0) continue
        const rise = easeOut(sq)
        const sx = homeX + dir * (70 + i * ((Math.abs(targetX - homeX) + 120) / 10))
        const nearTarget = 1 - Math.min(1, Math.abs(sx - targetX) / 280)
        const h = (120 + nearTarget * 245 + (i % 2) * 35) * rise
        const w = 24 + nearTarget * 28
        backGfx
          .poly([sx - w, floorY + 18, sx - w * 0.45, floorY - h * 0.85, sx + dir * 10, floorY - h, sx + w * 0.6, floorY - h * 0.72, sx + w, floorY + 18])
          .fill({ color: 0x24172b, alpha: 0.92 * energy })
          .stroke({ color: primary, width: 3.2, alpha: 0.96 * energy })
        frontGfx.moveTo(sx, floorY).lineTo(sx + dir * 8, floorY - h * 0.92).stroke({ color: secondary, width: 3.5, alpha: 0.92 * energy })
        backStage.placeRing(sx, floorY, 34 + 42 * rise, primary, energy * 0.78, 0.28)
        frontStage.placeFlare(sx + dir * 8, floorY - h, 34 * rise, secondary, energy * 0.92, i)
      }
      scatterMotes(frontStage, 28, targetX, floorY - 120, 320, 220, dir, time, q, primary, 0xffd166, energy)
      break
    }

    // 11. PHÂN THÂN LIÊN TRẢM (Phantom Clone Blitz — 6 Full-Screen Zig-Zag Speed Vectors)
    case 'phantom_clone_blitz': {
      const nodes = [
        { x: homeX, y: casterY },
        { x: W * 0.46, y: 125 },
        { x: targetX + dir * 110, y: targetY - 135 },
        { x: targetX - dir * 155, y: targetY + 55 },
        { x: targetX + dir * 135, y: targetY + 75 },
        { x: targetX - dir * 125, y: targetY - 120 },
        { x: targetX, y: targetY },
      ]
      for (let i = 0; i < nodes.length - 1; i++) {
        const segQ = clamp((q * 1.35 - i * 0.12) / 0.36)
        if (segQ <= 0) continue
        const a = nodes[i]
        const b = nodes[i + 1]
        const ex = a.x + (b.x - a.x) * easeOut(segQ)
        const ey = a.y + (b.y - a.y) * easeOut(segQ)
        drawDualRibbon(frontStage, a.x, a.y, (a.x + ex) * 0.5, (a.y + ey) * 0.5 - 14, ex, ey, 18 + i * 2, primary, 0xffffff, energy * 0.94)
        frontStage.placeFlare(b.x, b.y, 44 * segQ, secondary, energy * 0.92, i * 0.9)
        backStage.placeGlow(b.x, b.y, 68 * segQ, primary, energy * 0.58)
      }
      // Colossal glowing Cross-Slash Seal (✕) locking over targetX
      const seal = smooth(clamp((q - 0.42) / 0.4))
      if (seal > 0) {
        frontStage.placeSlash(targetX, targetY, 190 * seal, primary, energy * 0.95, 0.72, dir, 0.95)
        frontStage.placeSlash(targetX, targetY, 190 * seal, secondary, energy * 0.95, -0.72, dir, 0.95)
        frontStage.placeRing(targetX, targetY, 110 + 135 * seal, 0xffffff, energy * 0.92, 1)
      }
      scatterMotes(frontStage, 26, targetX, targetY, 260, 190, dir, time, q, primary, secondary, energy)
      break
    }

    // 12. CỘT SÁNG THÁNH QUANG (Seraphim Prism Pillar — 3 Sky Halos & 220px Orbital Beam)
    case 'seraphim_prism_pillar': {
      // 3 stacked celestial rotating halo rings descending from heaven
      for (let h = 0; h < 3; h++) {
        const hy = 62 + h * 88
        const rad = (195 - h * 34) * smooth(clamp(wind * 0.7 + q * 0.9))
        backStage.placeRing(targetX, hy, rad, h === 1 ? 0xffffff : secondary, energy * 0.92, 0.28, (h % 2 ? -1 : 1) * time * 2)
      }
      // Colossal 220px-wide prismatic orbital beam from y = 0 to floorY
      const beam = smooth(clamp((q - 0.1) / 0.45))
      const bw = 112 * beam
      if (bw > 1) {
        backGfx.rect(targetX - bw * 1.4, 0, bw * 2.8, floorY + 24).fill({ color: primary, alpha: 0.34 * energy })
        frontGfx.rect(targetX - bw * 0.85, 0, bw * 1.7, floorY + 20).fill({ color: secondary, alpha: 0.52 * energy })
        frontGfx.rect(targetX - bw * 0.36, 0, bw * 0.72, floorY + 18).fill({ color: 0xffffff, alpha: 0.92 * energy })
      }
      // 6 pairs of luminous geometric seraphic wing arcs radiating around the pillar
      for (let w = 0; w < 6; w++) {
        const wy = 115 + w * 66
        const spread = (145 + (5 - w) * 34) * sweep
        for (const side of [-1, 1]) {
          drawDualRibbon(frontStage, targetX, wy, targetX + side * spread * 0.6, wy - 44, targetX + side * spread, wy - 10, 14, secondary, 0xffffff, energy * 0.88)
        }
      }
      backStage.placeRing(targetX, floorY, 120 + 185 * sweep, 0xffffff, energy * 0.94, 0.28)
      frontStage.placeFlare(targetX, targetY, 135 * beam, 0xffffff, energy * 0.96, 0)
      scatterMotes(frontStage, 30, targetX, targetY - 60, 260, 280, dir, time, q, secondary, 0xffffff, energy)
      break
    }
  }
}
