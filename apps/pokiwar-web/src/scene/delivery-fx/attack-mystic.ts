import { PET_Y } from '../paint'
import { drawDualRibbon, drawDualWaveRibbon, placeHeroPrimary, scatterMotes } from './primitives'
import { clamp, easeOut, smooth, type AttackFrame } from './types'

export function paintMysticFormation(frame: AttackFrame): boolean {
  const {
    sig,
    act,
    backStage,
    frontStage,
    primaryTex,
    homeX,
    targetX,
    span,
    casterY,
    targetY,
    floorY,
    dir,
    primary,
    secondary,
    q,
    energy,
    time,
    pSize,
    count,
    motes,
  } = frame

  switch (sig.formation) {
    // ── 8. TIDAL SPIRIT DRAGON TRIO ──────────────────────────────────────────
    case 'spiral_bubbles': {
      const jet = smooth((q - 0.14) / 0.66)
      const tipX = homeX + span * jet
      drawDualWaveRibbon(backStage, homeX + dir * 28, casterY, tipX, targetY, 26 * act.scale, 3.2, time * 10, 22 * act.scale, primary, secondary, energy * jet)
      for (let i = 0; i < count; i++) {
        const u = clamp(jet - i * 0.1)
        if (u <= 0.01) continue
        const bx = homeX + span * u
        const by = casterY + (targetY - casterY) * u + Math.sin(u * 12 + i * 1.4) * 32 * act.scale
        const bRadius = (18 + (i % 3) * 11) * act.scale
        frontStage.placeRing(bx, by, bRadius, secondary, energy * 0.92)
        frontStage.placeGlow(bx, by, bRadius * 0.82, primary, energy * 0.56)
      }
      placeHeroPrimary(frontStage, primaryTex, tipX, targetY, pSize * (0.76 + 0.25 * jet), dir * 0.12, energy * clamp(jet * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, tipX, targetY, 110, 88, dir, time, q, primary, secondary, energy * 0.9, 1.3)
      return true
    }

    case 'whirlpool_vortex': {
      const swirl = smooth((q - 0.14) / 0.66)
      for (let i = 0; i < 4; i++) {
        const h = floorY - i * 48 * act.scale * swirl
        const r = (138 - i * 18) * act.scale * swirl
        backStage.placeRing(targetX, h, r, i % 2 === 0 ? primary : secondary, energy * swirl * 0.88, 0.32, time * 3.5 * (i % 2 ? 1 : -1))
      }
      drawDualWaveRibbon(frontStage, targetX - 95 * act.scale, floorY, targetX + 85 * act.scale, targetY - 125 * act.scale, 54 * act.scale, 2.2, time * 9, 28 * act.scale, primary, secondary, energy * swirl)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 14, pSize * (0.8 + 0.3 * swirl), dir * time * 1.8, energy * clamp(swirl * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, 145, 115, dir, time, q, primary, secondary, energy * 0.94, 1.8)
      return true
    }

    case 'tsunami_deluge': {
      const surge = smooth((q - 0.14) / 0.68)
      const waveX = homeX + span * (0.05 + 0.95 * surge)
      for (let i = -1; i <= 1; i++) {
        const yOff = i * 52 * act.scale
        drawDualWaveRibbon(frontStage, homeX - dir * 40, floorY - 70 + yOff, waveX + dir * 65, targetY + yOff, 32 * act.scale, 2.6, time * 7 + i, (38 - Math.abs(i) * 8) * act.scale, primary, secondary, energy * surge * 0.9)
      }
      placeHeroPrimary(frontStage, primaryTex, waveX, targetY - 22, pSize * (0.86 + 0.34 * surge), dir * (-0.12 + surge * 0.24), energy * clamp(surge * 1.5), primary, secondary, dir)
      frontStage.placeRing(targetX, floorY, (85 + 150 * surge) * act.scale, secondary, energy * surge * 0.9, 0.28)
      scatterMotes(frontStage, motes, waveX, targetY, 170, 130, dir, time, q, primary, secondary, energy, 2.0)
      return true
    }

    // ── 9. YUKIKO GLACIAL TRIO ───────────────────────────────────────────────
    case 'frost_paw_swipe': {
      const swipe = smooth((q - 0.18) / 0.56)
      frontStage.placeSlash(targetX, targetY, 118 * act.scale * (0.65 + 0.4 * swipe), secondary, energy * swipe * 0.9, dir > 0 ? -0.35 : Math.PI + 0.35, dir, 1.0)
      drawDualRibbon(frontStage, targetX - dir * 105, targetY - 76, targetX, targetY - 26, targetX + dir * 98, targetY + 72, 22 * act.scale, primary, secondary, energy * swipe)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.76 + 0.24 * swipe), dir * (-0.25 + swipe * 0.5), energy * clamp(swipe * 1.5), primary, secondary, dir)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 1.2
        frontStage.placeFlare(targetX + Math.cos(a) * 84 * swipe, targetY + Math.sin(a) * 68 * swipe, 22 * act.scale, 0xffffff, energy * swipe * 0.92, a)
      }
      scatterMotes(frontStage, motes, targetX, targetY, 110, 90, dir, time, q, primary, secondary, energy * 0.9, 1.2)
      return true
    }

    case 'ice_fang_wall': {
      const shear = smooth((q - 0.16) / 0.64)
      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) * 0.5) * 48 * act.scale
        const erupt = smooth((shear - i * 0.08) / 0.5)
        if (erupt <= 0.01) continue
        placeHeroPrimary(frontStage, primaryTex, targetX + off, floorY - 82 * act.scale * easeOut(erupt), pSize * (0.58 + 0.24 * erupt), (i - 1.5) * 0.18, energy * erupt, primary, secondary, dir)
      }
      drawDualRibbon(frontStage, targetX - dir * 130, targetY - 96, targetX, targetY, targetX + dir * 130, targetY + 78, 28 * act.scale, primary, 0xffffff, energy * shear)
      scatterMotes(frontStage, motes, targetX, targetY, 145, 115, dir, time, q, primary, secondary, energy * 0.94, 2.2)
      return true
    }

    case 'whiteout_blizzard': {
      const gale = smooth((q - 0.1) / 0.72)
      for (let i = 0; i < 4; i++) {
        const y0 = PET_Y - 190 + i * 95
        drawDualWaveRibbon(backStage, homeX - dir * 120, y0 - 80, targetX + dir * 160, y0 + 95, 22, 2.0, time * 12 + i, 26 * act.scale, primary, secondary, energy * gale * 0.75)
      }
      for (let i = 0; i < count; i++) {
        const drop = clamp((gale - i * 0.07) / 0.48)
        if (drop <= 0.01) continue
        const ox = targetX - dir * 160 + i * 44 * act.scale + dir * 195 * easeOut(drop)
        const oy = PET_Y - 185 + (i % 3) * 32 + 215 * easeOut(drop)
        placeHeroPrimary(frontStage, primaryTex, ox, oy, pSize * 0.56, dir > 0 ? 0.62 : Math.PI - 0.62, energy * Math.sin(drop * Math.PI) * 1.1, primary, secondary, 1)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.85 + 0.25 * gale), dir * 0.25, energy * gale * 0.9, primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, 210, 150, dir, time, q, primary, 0xffffff, energy, 3.2, dir > 0 ? 0.58 : -0.58)
      return true
    }

    // ── 10. VERDANT LYNX TRIO ────────────────────────────────────────────────
    case 'boomerang_leaves': {
      const volley = smooth((q - 0.14) / 0.68)
      for (let i = 0; i < count; i++) {
        const u = clamp((volley - i * 0.09) / 0.62)
        if (u <= 0.01) continue
        const arcSign = i % 2 === 0 ? -1 : 1
        const ctrlY = casterY + arcSign * (95 + i * 18) * act.scale
        const mt = 1 - u
        const lx = mt * mt * homeX + 2 * mt * u * ((homeX + targetX) * 0.5) + u * u * targetX
        const ly = mt * mt * casterY + 2 * mt * u * ctrlY + u * u * targetY
        drawDualRibbon(backStage, homeX + dir * 24, casterY, (homeX + lx) * 0.5, ctrlY * 0.7 + casterY * 0.3, lx, ly, 12 * act.scale, primary, secondary, energy * u * 0.78)
        placeHeroPrimary(frontStage, primaryTex, lx, ly, pSize * 0.56, time * 12 * arcSign + i, energy * clamp(u * 1.6), primary, secondary, dir)
      }
      scatterMotes(frontStage, motes, targetX, targetY, 125, 95, dir, time, q, primary, secondary, energy * 0.9, 1.8)
      return true
    }

    case 'bramble_whips': {
      const lash = smooth((q - 0.16) / 0.64)
      for (let i = 0; i < 3; i++) {
        const bx = homeX + dir * (120 + i * 95)
        drawDualWaveRibbon(frontStage, bx, floorY + 12, targetX + (i - 1) * 32, targetY - 28 + i * 24, (36 - i * 6) * act.scale, 2.4, time * 7 + i * 1.4, 20 * act.scale, primary, secondary, energy * lash)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.8 + 0.28 * lash), dir * (-0.2 + lash * 0.45), energy * clamp(lash * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, 135, 110, dir, time, q, primary, secondary, energy * 0.92, 1.9)
      return true
    }

    case 'worldtree_cyclone': {
      const storm = smooth((q - 0.14) / 0.68)
      const topY = PET_Y - 205
      drawDualRibbon(backStage, targetX, floorY, targetX, targetY, targetX, topY, 64 * act.scale * storm, primary, secondary, energy * storm * 0.88)
      for (let i = 0; i < 3; i++) {
        drawDualWaveRibbon(frontStage, targetX, floorY, targetX, topY, (62 + i * 24) * act.scale * storm, 2.6, time * 8 + i * 2.1, 22 * act.scale, i % 2 === 0 ? primary : secondary, 0xffffff, energy * storm * 0.85)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 24, pSize * (0.85 + 0.34 * storm), time * 1.2 * dir, energy * clamp(storm * 1.5), primary, secondary, dir)
      frontStage.placeRing(targetX, floorY, (80 + 150 * storm) * act.scale, secondary, energy * storm * 0.9, 0.28)
      scatterMotes(frontStage, motes, targetX, targetY - 25, 165, 155, dir, time, q, primary, secondary, energy, 1.8)
      return true
    }

    // ── 11. SYLPHIRA ALCHEMY TRIO ────────────────────────────────────────────
    case 'figure8_wisps': {
      const glideT = smooth((q - 0.12) / 0.68)
      for (let i = 0; i < count; i++) {
        const u = clamp((glideT - i * 0.08) / 0.68)
        if (u <= 0.01) continue
        const px = homeX + span * u
        const py = casterY + Math.sin(u * Math.PI * 2 + i * 1.5) * 62 * act.scale
        frontStage.placeGlow(px, py, 34 * act.scale, i % 2 === 0 ? primary : secondary, energy * 0.72)
        placeHeroPrimary(frontStage, primaryTex, px, py, pSize * 0.52, Math.sin(time * 3 + i) * 0.4, energy * clamp(u * 1.6), primary, secondary, dir)
      }
      frontStage.placeRing(targetX, targetY, (42 + 78 * glideT) * act.scale, secondary, energy * glideT * 0.78)
      scatterMotes(frontStage, motes, targetX, targetY, 120, 100, dir, time, q, primary, secondary, energy * 0.9, 1.3)
      return true
    }

    case 'alchemy_prism': {
      const beam = smooth((q - 0.18) / 0.6)
      drawDualRibbon(frontStage, homeX + dir * 48, casterY, (homeX + targetX) * 0.5, casterY - 24, targetX, targetY, 34 * act.scale * beam, primary, secondary, energy * beam)
      drawDualWaveRibbon(backStage, homeX + dir * 48, casterY, targetX, targetY, 34 * act.scale, 3.0, time * 7, 16 * act.scale, secondary, 0xffffff, energy * beam * 0.82)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.8 + 0.3 * beam), -time * 1.1 * dir, energy * clamp(beam * 1.5), primary, secondary, dir)
      frontStage.placeFlare(homeX + dir * 48, casterY, 52 * act.scale, secondary, energy * 0.92, time)
      frontStage.placeFlare(targetX, targetY, 68 * act.scale * beam, secondary, energy * beam, -time)
      scatterMotes(frontStage, motes, (homeX + targetX) * 0.5, targetY, Math.abs(span) * 0.42, 95, dir, time, q, primary, secondary, energy * 0.94, 1.5)
      return true
    }

    case 'canopy_dome': {
      const bloom = smooth((q - 0.16) / 0.64)
      const skyY = PET_Y - 190
      backStage.placeGlow(targetX, skyY + 55, 225 * act.scale * bloom, primary, energy * bloom * 0.55, 0.75)
      frontStage.allocRibbon().setArc(targetX, targetY + 40, 190 * act.scale * bloom, 165 * act.scale * bloom, Math.PI * 1.08, Math.PI * 1.92, 24 * act.scale, secondary, energy * bloom * 0.88)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 36, pSize * (0.84 + 0.3 * bloom), 0, energy * clamp(bloom * 1.5), primary, secondary, dir)
      for (let i = 0; i < count; i++) {
        const drop = (q * 1.5 + i / count) % 1
        const px = targetX + (i - (count - 1) * 0.5) * 48 * act.scale + Math.sin(drop * 6 + i) * 18
        const py = skyY + (floorY - skyY) * drop
        frontStage.placeFlare(px, py, 24 * act.scale, i % 2 === 0 ? secondary : 0xffffff, energy * Math.sin(drop * Math.PI) * 0.95, time * 2 + i)
      }
      scatterMotes(frontStage, motes, targetX, targetY - 20, 175, 145, dir, time, q, primary, secondary, energy, 1.4)
      return true
    }

    // ── 12. 5 FIXED LEGENDARY BOSSES ─────────────────────────────────────────
    case 'thunder_sky_split': {
      const bolt = smooth((q - 0.16) / 0.52)
      const skyY = PET_Y - 240
      drawDualWaveRibbon(frontStage, targetX - dir * 18, skyY, targetX, floorY, 26 * act.scale, 5.5, time * 22, 54 * act.scale * bolt, primary, 0xffffff, energy * bolt)
      drawDualWaveRibbon(backStage, targetX + dir * 75, skyY + 12, targetX + dir * 24, floorY, 20 * act.scale, 4.5, -time * 18, 22 * act.scale * bolt, secondary, 0xffffff, energy * bolt * 0.8)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 28, pSize * (0.88 + 0.3 * bolt), 0, energy * clamp(bolt * 1.55), primary, secondary, dir)
      frontStage.placeRing(targetX, floorY, (85 + 170 * bolt) * act.scale, secondary, energy * bolt * 0.95, 0.28)
      frontStage.placeFlare(targetX, targetY - 12, 115 * act.scale * bolt, 0xffffff, energy * bolt, time * 3)
      scatterMotes(frontStage, motes, targetX, targetY, 170, 150, dir, time, q, primary, secondary, energy, 2.8)
      return true
    }

    case 'glacial_breath_nova': {
      const breath = smooth((q - 0.14) / 0.56)
      const nova = smooth((q - 0.42) / 0.5)
      drawDualWaveRibbon(frontStage, homeX + dir * 48, casterY - 28, targetX, targetY, 20 * act.scale, 3.5, time * 12, 46 * act.scale * breath, primary, 0xffffff, energy * breath)
      if (nova > 0.02) {
        frontStage.placeRing(targetX, targetY, (60 + 185 * nova) * act.scale, secondary, energy * nova * 0.95)
        frontStage.placeRing(targetX, floorY, (70 + 175 * nova) * act.scale, primary, energy * nova * 0.9, 0.28)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY, pSize * (0.85 + 0.34 * Math.max(breath * 0.6, nova)), time * 0.45 * dir, energy * clamp(breath * 1.4), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, 185, 140, dir, time, q, primary, 0xffffff, energy, 2.2)
      return true
    }

    case 'eclipse_corona': {
      const blaze = smooth((q - 0.14) / 0.64)
      const sunX = (homeX + targetX) * 0.5 + dir * 65
      const sunY = PET_Y - 198
      for (let i = 0; i < count; i++) {
        const drop = clamp((blaze - i * 0.065) / 0.48)
        if (drop <= 0.01) continue
        const tx = targetX + (i - (count - 1) * 0.5) * 42 * act.scale
        const lx = sunX + (tx - sunX) * easeOut(drop)
        const ly = sunY + (targetY - sunY) * easeOut(drop)
        drawDualRibbon(frontStage, sunX, sunY, (sunX + lx) * 0.5, (sunY + ly) * 0.5 - 24, lx, ly, 18 * act.scale, primary, secondary, energy * drop * 0.85)
        frontStage.placeFlare(lx, ly, 32 * act.scale, secondary, energy * drop * 0.92, time * 2 + i)
      }
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 14, pSize * (0.88 + 0.34 * blaze), 0, energy * clamp(blaze * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY - 30, 190, 155, dir, time, q, primary, secondary, energy, 2.4)
      return true
    }

    case 'primal_howl_pack': {
      const howl = smooth((q - 0.14) / 0.64)
      for (let i = 0; i < 4; i++) {
        const wave = clamp(howl * 1.35 - i * 0.18)
        if (wave <= 0.01) continue
        const wx = homeX + span * wave
        frontStage.placeRing(wx, targetY, (52 + 88 * wave) * act.scale, i % 2 === 0 ? primary : secondary, energy * (1 - wave * 0.35) * 0.92, 1.38)
      }
      drawDualWaveRibbon(backStage, homeX + dir * 40, casterY, targetX, targetY, 44 * act.scale, 2.2, time * 8, 36 * act.scale, primary, secondary, energy * howl)
      placeHeroPrimary(frontStage, primaryTex, homeX + span * (0.2 + 0.8 * howl), targetY - 12, pSize * (0.86 + 0.32 * howl), dir * 0.1, energy * clamp(howl * 1.5), primary, secondary, dir)
      scatterMotes(frontStage, motes, targetX, targetY, 175, 130, dir, time, q, primary, secondary, energy, 2.4)
      return true
    }

    case 'obsidian_rift': {
      const tear = smooth((q - 0.16) / 0.62)
      const pillarTop = PET_Y - 225
      backStage.placeGlow(targetX, floorY, 210 * act.scale * tear, primary, energy * tear * 0.72, 0.32)
      drawDualWaveRibbon(backStage, targetX - 185 * act.scale, floorY, targetX + 185 * act.scale, floorY, 12, 4, 0, 26 * act.scale, secondary, primary, energy * tear)
      drawDualWaveRibbon(frontStage, targetX, floorY, targetX, pillarTop, 42 * act.scale, 2.8, time * 11, 58 * act.scale * tear, primary, secondary, energy * tear)
      placeHeroPrimary(frontStage, primaryTex, targetX, targetY - 28, pSize * (0.88 + 0.34 * tear), 0, energy * clamp(tear * 1.55), primary, secondary, dir)
      frontStage.placeRing(targetX, floorY, (85 + 165 * tear) * act.scale, primary, energy * tear * 0.92, 0.28)
      scatterMotes(frontStage, motes, targetX, targetY - 30, 180, 165, dir, time, q, primary, secondary, energy, 2.2, -Math.PI * 0.5)
      return true
    }

    default:
      return false
  }
}
