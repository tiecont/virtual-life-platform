import { PET_Y } from '../paint'
import { drawDualRibbon, drawDualWaveRibbon, placeHeroPrimary, scatterMotes } from './primitives'
import { clamp, easeOut, smooth, type AttackFrame } from './types'

export function paintMartialFormation(frame: AttackFrame): boolean {
  const {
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
    pSize,
    count,
    motes,
  } = frame

  switch (sig.formation) {
    // ── 1. AETHERBLADE TRIO ──────────────────────────────────────────────────
    case 'greatsword_arc': {
      const cut = smooth((q - 0.24) / 0.68)
      const cx = homeX + span * (0.28 + 0.7 * cut)
      const cy = casterY - 22 * Math.sin(cut * Math.PI)
      drawDualRibbon(frontStage, homeX + dir * 30, casterY - 68, cx - dir * 35, casterY - 110, targetX + dir * 48, casterY + 46, 36 * act.scale, primary, secondary, energy * cut)
      frontStage.placeSlash(targetX - dir * 18, targetY, 138 * act.scale * (0.65 + 0.45 * cut), primary, energy * cut * 0.85, dir > 0 ? 0.18 : Math.PI - 0.18, dir, 0.92)
      placeHeroPrimary(frontStage, primaryTex, cx, cy, pSize * (0.72 + 0.34 * cut), dir * (-0.55 + cut * 1.15), energy * clamp(cut * 1.4), primary, secondary, dir)
      if (cut > 0.35) {
        const trench = smooth((cut - 0.35) / 0.65)
        drawDualRibbon(backStage, homeX + dir * 80, floorY - 4, (homeX + targetX) * 0.5, floorY - 10, targetX + dir * 40, floorY - 2, 18 * act.scale, primary, secondary, energy * trench * 0.8)
      }
      scatterMotes(frontStage, motes, cx, cy, 110, 75, dir, time, q, primary, secondary, energy * 0.9, 2.2)
      return true
    }

    case 'spear_hex_array': {
      const dive = smooth((q - 0.14) / 0.64)
      const spearX = homeX + span * dive
      const spearY = casterY - 18 + Math.sin(dive * Math.PI) * -28
      for (let i = 0; i < 3; i++) {
        const u = clamp(dive - i * 0.14)
        if (u <= 0.02) continue
        const rx = homeX + span * u
        frontStage.placeRing(rx, spearY, (42 + i * 24) * act.scale, i === 0 ? secondary : primary, energy * (1 - u * 0.45) * 0.86, 1.35, 0)
      }
      drawDualRibbon(frontStage, homeX + dir * 20, spearY, (homeX + spearX) * 0.5, spearY - 10, spearX + dir * 40, spearY, 26 * act.scale, primary, secondary, energy * dive)
      placeHeroPrimary(frontStage, primaryTex, spearX, spearY, pSize * (0.8 + 0.25 * dive), dir > 0 ? 0 : Math.PI, energy * clamp(dive * 1.5), primary, secondary, 1)
      const cage = smooth((q - 0.25) / 0.6)
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + time * 0.55
        const r = (195 - 148 * cage) * act.scale
        const bx = targetX + Math.cos(a) * r
        const by = targetY + Math.sin(a) * r * 0.72
        const aim = Math.atan2(targetY - by, targetX - bx)
        drawDualRibbon(backStage, bx, by, (bx + targetX) * 0.5, (by + targetY) * 0.5, targetX, targetY, 10 * act.scale, primary, secondary, energy * cage * 0.82)
        placeHeroPrimary(frontStage, primaryTex, bx, by, pSize * 0.42, aim, energy * smooth(wind * 1.4) * 0.82, primary, secondary, 1, 0.55)
      }
      scatterMotes(frontStage, motes, targetX, targetY, 130, 95, dir, time, q, primary, secondary, energy * 0.92, 2.6)
      return true
    }

    case 'sovereign_rain': {
      const beam = smooth((q - 0.16) / 0.54)
      const skyY = PET_Y - 215
      drawDualRibbon(backStage, targetX, skyY, targetX, (skyY + floorY) * 0.5, targetX, floorY, (58 + 30 * beam) * act.scale, primary, secondary, energy * beam)
      backStage.placeGlow(targetX, (skyY + floorY) * 0.5, 165 * act.scale, primary, energy * beam * 0.52, 1.5)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 56 * (1 - beam), pSize * (0.82 + 0.26 * beam), 0, energy * clamp(beam * 1.5), primary, secondary, dir)
      for (let i = 0; i < count; i++) {
        const drop = clamp((q - 0.08 - i * 0.055) / 0.52)
        if (drop <= 0) continue
        const offset = (i - (count - 1) * 0.5) * 38 * act.scale
        const sx = targetX + offset
        const sy = skyY + (floorY - skyY - 12) * easeOut(drop)
        drawDualRibbon(frontStage, sx, skyY + 12, sx, (skyY + sy) * 0.5, sx, sy, 12 * act.scale, primary, secondary, energy * drop * 0.82)
        frontStage.placeFlare(sx, sy, 26 * act.scale, secondary, energy * (1 - Math.abs(drop - 0.7)) * 0.9, 0)
      }
      frontStage.placeRing(targetX, floorY, (75 + 150 * beam) * act.scale, secondary, energy * beam * 0.9, 0.28)
      scatterMotes(frontStage, motes, targetX, targetY - 20, 160, 150, dir, time, q, primary, secondary, energy, 2.4, Math.PI * 0.5)
      return true
    }

    // ── 2. AEGIS KNIGHT TRIO ─────────────────────────────────────────────────
    case 'rapier_cross': {
      const cut1 = smooth((q - 0.18) / 0.45)
      const cut2 = smooth((q - 0.42) / 0.48)
      drawDualRibbon(frontStage, targetX - dir * 130, targetY - 95, targetX, targetY, targetX + dir * 125, targetY + 85, 22 * act.scale, primary, secondary, energy * cut1)
      if (cut2 > 0.02) {
        drawDualRibbon(frontStage, targetX - dir * 115, targetY + 88, targetX, targetY, targetX + dir * 120, targetY - 92, 20 * act.scale, secondary, 0xffffff, energy * cut2)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX - dir * 24 * (1 - cut1), targetY, pSize * (0.78 + 0.24 * cut1), dir * (-0.3 + cut1 * 0.65), energy * clamp(cut1 * 1.45), primary, secondary, dir)
      frontStage.placeFlare(targetX, targetY, (48 + 42 * cut2) * act.scale, secondary, energy * cut1 * 0.95, 0.4)
      scatterMotes(frontStage, motes, targetX, targetY, 95, 72, dir, time, q, primary, secondary, energy * 0.86, 2.0)
      return true
    }

    case 'aegis_wall_cleave': {
      const push = smooth((q - 0.14) / 0.65)
      const wallX = homeX + span * push
      frontStage.placeRing(wallX, targetY, 110 * act.scale, primary, energy * push * 0.85, 1.32, 0)
      drawDualRibbon(backStage, homeX + dir * 40, floorY - 24, wallX - dir * 40, targetY - 40, wallX + dir * 24, targetY, 30 * act.scale, primary, secondary, energy * push)
      placeHeroPrimary(frontStage, primaryTex, wallX, targetY - 12, pSize * (0.78 + 0.3 * push), dir * (-0.38 + push * 0.78), energy * clamp(push * 1.5), primary, secondary, dir)
      if (push > 0.45) {
        const cleave = smooth((push - 0.45) / 0.55)
        frontStage.placeSlash(targetX, targetY, 152 * act.scale * cleave, secondary, energy * cleave * 0.9, dir > 0 ? -0.25 : Math.PI + 0.25, dir, 1.05)
      }
      scatterMotes(frontStage, motes, wallX, targetY, 115, 95, dir, time, q, primary, secondary, energy * 0.9, 1.8)
      return true
    }

    case 'cathedral_cross': {
      const slam = smooth((q - 0.2) / 0.58)
      const skyY = PET_Y - 220
      drawDualRibbon(backStage, targetX, skyY, targetX, targetY, targetX, floorY + 12, 54 * act.scale, primary, secondary, energy * slam)
      const crossY = targetY - 36
      const armW = 190 * act.scale * slam
      drawDualRibbon(frontStage, targetX - armW, crossY, targetX, crossY, targetX + armW, crossY, 34 * act.scale, primary, secondary, energy * slam)
      for (let i = -1; i <= 1; i += 2) {
        const px = targetX + i * 115 * act.scale
        drawDualRibbon(backStage, px, skyY + 20, px, targetY, px, floorY, 18 * act.scale, secondary, 0xffffff, energy * slam * 0.62)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, skyY + (targetY - skyY) * easeOut(slam), pSize * (0.85 + 0.24 * slam), 0, energy * clamp(slam * 1.5), primary, secondary, dir)
      frontStage.placeFlare(targetX, crossY, 105 * act.scale * slam, secondary, energy * slam, 0)
      scatterMotes(frontStage, motes, targetX, targetY, 155, 130, dir, time, q, primary, secondary, energy, 1.5)
      return true
    }

    // ── 3. VOLTFANG MECHA TRIO ───────────────────────────────────────────────
    case 'electric_jaws': {
      const snap = smooth((q - 0.22) / 0.52)
      const jawGap = (118 - 96 * snap) * act.scale
      drawDualWaveRibbon(frontStage, targetX - dir * 110, targetY - jawGap, targetX + dir * 105, targetY - jawGap * 0.4, 16, 4.5, time * 14, 18 * act.scale, primary, secondary, energy * clamp(snap * 1.4))
      drawDualWaveRibbon(frontStage, targetX - dir * 110, targetY + jawGap, targetX + dir * 105, targetY + jawGap * 0.4, -16, 4.5, -time * 14, 18 * act.scale, primary, secondary, energy * clamp(snap * 1.4))
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - jawGap * 0.45, pSize * 0.72, dir * 0.14, energy * clamp(snap * 1.5), primary, secondary, dir, 0.76)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY + jawGap * 0.45, pSize * 0.72, -dir * 0.14, energy * clamp(snap * 1.5), primary, secondary, dir, -0.76)
      frontStage.placeFlare(targetX, targetY, 72 * act.scale * snap, secondary, energy * snap, time * 3)
      scatterMotes(frontStage, motes, targetX, targetY, 105, 85, dir, time, q, primary, secondary, energy * 0.92, 2.8)
      return true
    }

    case 'magnetic_siphon': {
      const reach = smooth((q - 0.12) / 0.56)
      const tipX = homeX + span * reach
      drawDualWaveRibbon(frontStage, homeX + dir * 35, casterY - 12, tipX, targetY - 8, 34 * act.scale, 2.8, time * 10, 22 * act.scale, primary, secondary, energy * reach)
      drawDualWaveRibbon(backStage, homeX + dir * 35, casterY + 12, tipX, targetY + 8, -34 * act.scale, 2.8, time * 10 + Math.PI, 18 * act.scale, secondary, 0xffffff, energy * reach * 0.85)
      placeHeroPrimary(frontStage, primaryTex, tipX, targetY, pSize * (0.76 + 0.25 * reach), time * dir * 1.4, energy * clamp(reach * 1.5), primary, secondary, dir)
      for (let i = 0; i < count; i++) {
        const pull = (q * 1.8 + i / count) % 1
        const ox = targetX - span * pull
        const oy = targetY + Math.sin(pull * Math.PI * 2 + i) * 44
        frontStage.placeGlow(ox, oy, 22 * act.scale, secondary, energy * Math.sin(pull * Math.PI) * 0.95)
        frontStage.placeFlare(ox, oy, 16 * act.scale, 0xffffff, energy * Math.sin(pull * Math.PI), time * 4)
      }
      scatterMotes(frontStage, motes, (homeX + targetX) * 0.5, casterY, Math.abs(span) * 0.45, 70, -dir as 1 | -1, time, q, primary, secondary, energy * 0.88, 2.4)
      return true
    }

    case 'railgun_matrix': {
      const lock = smooth((q - 0.1) / 0.4)
      const fire = smooth((q - 0.34) / 0.5)
      const boxR = (135 - 32 * lock) * act.scale
      const corners = [
        [targetX - boxR, targetY - boxR * 0.72],
        [targetX + boxR, targetY - boxR * 0.72],
        [targetX + boxR, targetY + boxR * 0.72],
        [targetX - boxR, targetY + boxR * 0.72],
      ]
      for (let i = 0; i < 4; i++) {
        const [x0, y0] = corners[i]
        const [x1, y1] = corners[(i + 1) % 4]
        drawDualRibbon(backStage, x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5, x1, y1, 10 * act.scale, primary, secondary, energy * lock * 0.82)
        frontStage.placeFlare(x0, y0, 28 * act.scale, secondary, energy * lock, time * 2)
      }
      if (fire > 0.02) {
        drawDualWaveRibbon(frontStage, homeX + dir * 48, casterY - 8, targetX + dir * 52, targetY - 6, 12, 6, time * 18, 48 * act.scale * fire, primary, secondary, energy * fire)
        placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.85 + 0.32 * fire), dir * 0.06, energy * clamp(fire * 1.5), primary, secondary, dir)
      }
      scatterMotes(frontStage, motes, targetX, targetY, 150, 110, dir, time, q, primary, secondary, energy, 3.0)
      return true
    }

    // ── 4. HAC VIEM KATANA TRIO ──────────────────────────────────────────────
    case 'iaido_flash': {
      const drawLine = smooth((q - 0.12) / 0.35)
      const burst = smooth((q - 0.36) / 0.56)
      drawDualRibbon(frontStage, homeX - dir * 30, casterY, (homeX + targetX) * 0.5, targetY - 8, targetX + dir * 135, targetY - 12, (14 + 20 * burst) * act.scale, primary, 0xffffff, energy * drawLine)
      placeHeroPrimary(frontStage, primaryTex, targetX - dir * 18, targetY, pSize * (0.74 + 0.32 * burst), dir * -0.14, energy * clamp(burst * 1.5), primary, secondary, dir)
      frontStage.placeFlare(targetX, targetY - 10, (56 + 44 * burst) * act.scale, secondary, energy * drawLine * 0.92, 0)
      scatterMotes(frontStage, motes, targetX, targetY, 130, 62, dir, time, q, primary, secondary, energy * 0.9, 2.8)
      return true
    }

    case 'twin_crescent': {
      const rush = smooth((q - 0.16) / 0.66)
      const cx = homeX + span * (0.16 + 0.84 * rush)
      placeHeroPrimary(frontStage, primaryTex, cx, targetY - 26 * (1 - rush), pSize * (0.78 + 0.28 * rush), dir * (-0.38 + rush * 0.52), energy * clamp(rush * 1.45), primary, secondary, dir)
      placeHeroPrimary(frontStage, primaryTex, cx - dir * 36 * (1 - rush), targetY + 26 * (1 - rush), pSize * (0.68 + 0.25 * rush), dir * (0.42 - rush * 0.55), energy * clamp(rush * 1.35) * 0.88, primary, secondary, dir, -1)
      drawDualRibbon(backStage, homeX + dir * 45, floorY - 6, (homeX + cx) * 0.5, floorY - 12, cx + dir * 35, floorY - 4, 24 * act.scale, primary, secondary, energy * rush * 0.86)
      frontStage.placeSlash(cx + dir * 18, targetY, 132 * act.scale, secondary, energy * rush * 0.78, dir > 0 ? 0.1 : Math.PI - 0.1, dir, 1.0)
      scatterMotes(frontStage, motes, cx, targetY, 135, 92, dir, time, q, primary, secondary, energy * 0.95, 2.2)
      return true
    }

    case 'dragon_helix': {
      const rush = smooth((q - 0.14) / 0.66)
      const headX = homeX + span * rush
      drawDualWaveRibbon(frontStage, homeX + dir * 24, casterY, headX, targetY, 68 * act.scale, 2.4, time * 8, 36 * act.scale, primary, secondary, energy * rush)
      drawDualWaveRibbon(backStage, homeX + dir * 24, casterY, headX, targetY, -68 * act.scale, 2.4, time * 8 + Math.PI, 32 * act.scale, secondary, 0xffffff, energy * rush * 0.88)
      const vortex = smooth((q - 0.34) / 0.58)
      if (vortex > 0.02) {
        backStage.placeGlow(targetX, targetY - 24, 170 * act.scale * vortex, primary, energy * vortex * 0.62, 1.45)
        drawDualWaveRibbon(frontStage, targetX, floorY, targetX, PET_Y - 195, 52 * act.scale, 3.0, time * 12, 42 * act.scale * vortex, primary, secondary, energy * vortex)
      }
      placeHeroPrimary(frontStage, primaryTex, headX, targetY - 18 * vortex, pSize * (0.82 + 0.34 * rush), dir * (0.2 * Math.sin(time * 5)), energy * clamp(rush * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY - 12, 165, 145, dir, time, q, primary, secondary, energy, 2.0, -Math.PI * 0.35)
      return true
    }

    // ── 5. REKKA MARTIAL FIST TRIO (ZERO SWORD SLASHES!) ─────────────────────
    case 'meteor_knuckle': {
      const punch = smooth((q - 0.18) / 0.56)
      const fistX = homeX + span * (0.25 + 0.75 * punch)
      const fistY = targetY + Math.sin(punch * Math.PI) * -18
      for (let i = 0; i < 3; i++) {
        const lag = clamp(punch - i * 0.14)
        if (lag <= 0.01) continue
        frontStage.placeRing(homeX + span * (0.25 + 0.75 * lag), fistY, (38 + i * 26) * act.scale, i === 0 ? secondary : primary, energy * (1 - i * 0.22) * 0.9, 1.4)
      }
      placeHeroPrimary(frontStage, primaryTex, fistX, fistY, pSize * (0.76 + 0.32 * punch), dir * 0.08, energy * clamp(punch * 1.5), primary, secondary, dir)
      frontStage.placeGlow(fistX, fistY, 96 * act.scale * punch, secondary, energy * punch * 0.72)
      scatterMotes(frontStage, motes, fistX, fistY, 95, 76, dir, time, q, primary, secondary, energy * 0.92, 2.4)
      return true
    }

    case 'martial_barrage': {
      const flurry = smooth((q - 0.12) / 0.72)
      for (let i = 0; i < count; i++) {
        const hitT = clamp((flurry - i * 0.09) / 0.36)
        if (hitT <= 0.01) continue
        const a = (i / count) * Math.PI * 2 + 0.35
        const dist = (108 - 68 * easeOut(hitT)) * act.scale
        const px = targetX + Math.cos(a) * dist
        const py = targetY + Math.sin(a) * dist * 0.78
        const punchFade = Math.sin(hitT * Math.PI) * energy
        frontStage.placeRing(px, py, (44 + 42 * hitT) * act.scale, i % 2 === 0 ? primary : secondary, punchFade * 0.9)
        placeHeroPrimary(frontStage, i % 2 === 0 ? primaryTex : (impactTex ?? primaryTex), px, py, pSize * (0.56 + 0.26 * hitT), a, punchFade * 0.95, primary, secondary, dir)
      }
      drawDualRibbon(backStage, homeX + dir * 32, casterY, (homeX + targetX) * 0.5, casterY - 36, targetX, targetY, 26 * act.scale, primary, secondary, energy * flurry * 0.85)
      scatterMotes(frontStage, motes, targetX, targetY, 130, 108, dir, time, q, primary, secondary, energy, 2.6)
      return true
    }

    case 'rising_geyser': {
      const rise = smooth((q - 0.22) / 0.62)
      const geyserTop = floorY - 335 * act.scale * easeOut(rise)
      drawDualRibbon(backStage, targetX, floorY + 12, targetX + dir * 16, (floorY + geyserTop) * 0.5, targetX, geyserTop, 66 * act.scale * rise, primary, secondary, energy * rise)
      drawDualWaveRibbon(frontStage, targetX, floorY, targetX, geyserTop, 36 * act.scale, 2.2, time * 10, 28 * act.scale * rise, secondary, 0xffffff, energy * rise * 0.88)
      for (let i = 0; i < 3; i++) {
        const h = floorY - (65 + i * 95) * act.scale * easeOut(rise)
        frontStage.placeRing(targetX, h, (64 + i * 32) * act.scale, i === 0 ? primary : secondary, energy * rise * 0.86, 0.34)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, floorY - 125 * act.scale * easeOut(rise), pSize * (0.85 + 0.3 * rise), 0, energy * clamp(rise * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY - 40, 120, 160, dir, time, q, primary, secondary, energy, 2.2, -Math.PI * 0.5)
      return true
    }

    // ── 6. THACH LONG GEODE TRIO ─────────────────────────────────────────────
    case 'amethyst_claws': {
      const rake = smooth((q - 0.18) / 0.58)
      for (let i = -1; i <= 1; i++) {
        const off = i * 34 * act.scale
        const sx = targetX - dir * 115 + off * 0.35
        const sy = targetY - 102 + off
        const ex = sx + dir * 220 * rake
        const ey = sy + 178 * rake
        drawDualRibbon(frontStage, sx, sy, (sx + ex) * 0.5 + dir * 24, (sy + ey) * 0.5 - 22, ex, ey, (18 - Math.abs(i) * 3) * act.scale, primary, secondary, energy * rake)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.78 + 0.24 * rake), dir * 0.35, energy * clamp(rake * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, 110, 90, dir, time, q, primary, secondary, energy * 0.9, 2.1)
      return true
    }

    case 'faultline_spires': {
      const quake = smooth((q - 0.12) / 0.72)
      drawDualWaveRibbon(backStage, homeX + dir * 65, floorY, homeX + dir * 65 + (targetX - homeX) * quake, floorY, 10, 4, 0, 22 * act.scale, primary, secondary, energy * quake)
      for (let i = 0; i < count; i++) {
        const u = (i + 1) / count
        const erupt = smooth((quake - u * 0.52) / 0.38)
        if (erupt <= 0.01) continue
        const sx = homeX + dir * 70 + (targetX - homeX - dir * 50) * u
        const sy = floorY - (56 + u * 52) * act.scale * easeOut(erupt)
        const spSize = pSize * (0.48 + 0.44 * u) * easeOut(erupt)
        placeHeroPrimary(frontStage, primaryTex, sx, sy, spSize, dir * (0.14 - u * 0.2), energy * erupt * 0.95, primary, secondary, dir)
        backStage.placeRing(sx, floorY, (32 + 34 * u) * act.scale * erupt, secondary, energy * erupt * 0.72, 0.28)
      }
      scatterMotes(frontStage, motes, targetX, floorY - 40, 155, 85, dir, time, q, primary, secondary, energy * 0.92, 1.7)
      return true
    }

    case 'orbital_geode': {
      const gather = smooth((q - 0.1) / 0.48)
      const crash = smooth((q - 0.38) / 0.54)
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + time * 1.65
        const radius = (185 - 130 * crash) * act.scale
        const ox = targetX + Math.cos(a) * radius
        const oy = targetY - 26 + Math.sin(a) * radius * 0.66
        placeHeroPrimary(backStage, primaryTex, ox, oy, pSize * 0.44, a, energy * gather * 0.84, primary, secondary, 1)
        drawDualRibbon(backStage, ox, oy, (ox + targetX) * 0.5, (oy + targetY) * 0.5, targetX, targetY, 10 * act.scale, primary, secondary, energy * crash * 0.75)
      }
      const meteorY = PET_Y - 220 + 215 * easeOut(crash)
      placeHeroPrimary(frontStage, primaryTex, targetX, meteorY, pSize * (0.85 + 0.35 * crash), dir * 0.22 * crash, energy * clamp(crash * 1.6), primary, secondary, dir)
      frontStage.placeRing(targetX, floorY, (80 + 145 * crash) * act.scale, secondary, energy * crash * 0.92, 0.3)
      scatterMotes(frontStage, motes, targetX, targetY, 175, 130, dir, time, q, primary, secondary, energy, 1.8)
      return true
    }

    // ── 7. TERRAKID ABYSSAL VENOM TRIO ───────────────────────────────────────
    case 'stinger_dart': {
      const shot = smooth((q - 0.14) / 0.62)
      for (let i = 0; i < count; i++) {
        const u = clamp((shot - i * 0.12) / 0.62)
        if (u <= 0.01) continue
        const dx = homeX + span * u
        const dy = casterY + (i - (count - 1) * 0.5) * 26 - Math.sin(u * Math.PI) * 24
        drawDualRibbon(frontStage, homeX + dir * 32, casterY, (homeX + dx) * 0.5, dy - 8, dx, dy, 12 * act.scale, primary, secondary, energy * (1 - u * 0.2))
        placeHeroPrimary(frontStage, primaryTex, dx, dy, pSize * 0.64, dir > 0 ? 0 : Math.PI, energy * clamp(u * 1.8), primary, secondary, 1, 0.72)
      }
      scatterMotes(frontStage, motes, targetX, targetY, 105, 85, dir, time, q, primary, secondary, energy * 0.9, 2.4)
      return true
    }

    case 'venom_eruption': {
      const bloom = smooth((q - 0.16) / 0.64)
      backStage.placeGlow(targetX, floorY - 22, 165 * act.scale * bloom, primary, energy * bloom * 0.64, 0.72)
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) * 0.5) * 52 * act.scale
        const erupt = smooth((bloom - Math.abs(i - (count - 1) * 0.5) * 0.12) / 0.55)
        if (erupt <= 0.01) continue
        const tilt = (i - (count - 1) * 0.5) * 0.24
        placeHeroPrimary(frontStage, primaryTex, targetX + offset, floorY - 72 * act.scale * easeOut(erupt), pSize * (0.58 + 0.24 * erupt), tilt, energy * erupt, primary, secondary, dir)
      }
      for (let i = 0; i < 6; i++) {
        const lift = (q * 1.4 + i * 0.17) % 1
        frontStage.placeGlow(targetX + Math.sin(i * 2.3 + time) * 85, floorY - lift * 165, (28 + lift * 26) * act.scale, i % 2 === 0 ? primary : secondary, energy * Math.sin(lift * Math.PI) * 0.56)
      }
      scatterMotes(frontStage, motes, targetX, targetY, 140, 110, dir, time, q, primary, secondary, energy * 0.92, 1.4)
      return true
    }

    case 'hex_spiderweb': {
      const weave = smooth((q - 0.12) / 0.54)
      const constrict = smooth((q - 0.56) / 0.4)
      const webR = (165 - 58 * constrict) * act.scale * easeOut(weave)
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2 + time * 0.25
        const a1 = ((i + 1) / 6) * Math.PI * 2 + time * 0.25
        const x0 = targetX + Math.cos(a0) * webR
        const y0 = targetY + Math.sin(a0) * webR * 0.82
        const x1 = targetX + Math.cos(a1) * webR
        const y1 = targetY + Math.sin(a1) * webR * 0.82
        drawDualRibbon(frontStage, targetX, targetY, (targetX + x0) * 0.5, (targetY + y0) * 0.5, x0, y0, 9 * act.scale, primary, secondary, energy * weave * 0.86)
        frontStage.allocRibbon().setSpline(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5, x1, y1, 7 * act.scale, 8 * act.scale, 7 * act.scale, secondary, energy * weave * 0.82)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.76 + 0.3 * weave - 0.12 * constrict), time * 0.65 * dir, energy * weave, primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, webR, webR * 0.8, dir, time, q, primary, secondary, energy, 1.6)
      return true
    }

    default:
      return false
  }
}
