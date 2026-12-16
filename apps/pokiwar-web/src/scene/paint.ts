import { Container, Graphics, Text } from 'pixi.js'
import type { Element, Gem, Side } from '../combat/wire'

export const W = 1088
export const H = 720
export const TILE = 52
export const BOARD_X = (W - 8 * TILE) / 2
export const BOARD_Y = 138
export const PET_X = { player: 157, opponent: W - 157 }
export const PET_Y = 404
export const elementHue: Record<Element, number> = {
  fire: 0xff966a, water: 0x6de5f4, metal: 0xe3d4ad, wood: 0x99e382, earth: 0xe8b873,
}
export const gems: Record<Gem, { label: string; tone: number; base: number }> = {
  sword: { label: 'Kiếm', tone: 0xffdc72, base: 0xd78c05 },
  shield: { label: 'Khiên', tone: 0x93ed69, base: 0x249c27 },
  mana: { label: 'Mana', tone: 0x74dfff, base: 0x087bd1 },
  rage: { label: 'Nộ', tone: 0xff8868, base: 0xcb2544 },
  elemental: { label: 'Điện tích hệ', tone: 0xdaacff, base: 0x8433d4 },
}

// R04 is immutable. Pick the facet colour for each HUD resource, then
// layer the corresponding UI glyph above it. Slot numbers remain row-major.
export const jewelSlots: Record<Gem, number> = { sword: 0, shield: 6, mana: 1, rage: 2, elemental: 8 }

export const coords = (cell: number) => ({
  x: BOARD_X + (cell % 8 + 0.5) * TILE,
  y: BOARD_Y + (Math.floor(cell / 8) + 0.5) * TILE,
})

export function label(value: string, size: number, color = 0xffeee0, stroke = 0x101424) {
  const text = new Text({
    text: value,
    style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: size, fill: color, stroke: { color: stroke, width: 4 } },
  })
  text.anchor.set(0.5)
  return text
}

export function jewel(kind: Gem): Container {
  const { tone, base } = gems[kind]
  const g = new Graphics()
    .poly([-17,-9,-8,-18,8,-18,17,-9,17,9,8,18,-8,18,-17,9]).fill({ color: 0x000000, alpha: 0.24 })
    .poly([-16,-10,-8,-17,9,-17,16,-10,16,9,8,16,-9,16,-16,9]).fill(base).stroke({ color: tone, width: 1.2, alpha: 0.8 })
    .poly([-16,-10,-8,-17,9,-17,16,-10,8,-7,-10,-7]).fill({ color: tone, alpha: 0.45 })
    .poly([-16,9,-9,16,8,16,16,9,8,8,-9,8]).fill({ color: 0x0c1127, alpha: 0.33 })
    .moveTo(-12,-11).lineTo(-7,-15).lineTo(3,-15).stroke({ color: 0xffffff, alpha: 0.55, width: 1 })
  const ink = 0xfff6ec
  switch (kind) {
    case 'sword':
      g.poly([-8,7,4,-8,10,-10,8,-4,-4,11]).fill(ink)
        .moveTo(-10,1).lineTo(1,10).stroke({ color: ink, width: 2 })
      break
    case 'shield':
      g.poly([-9,-7,0,-10,9,-7,7,3,0,10,-7,3]).fill(ink)
        .moveTo(0,-6).lineTo(0,6).stroke({ color: base, width: 1 })
      break
    case 'mana':
      g.moveTo(0,-11).quadraticCurveTo(11,1,8,6).quadraticCurveTo(0,15,-8,6)
        .quadraticCurveTo(-11,1,0,-11).fill(ink).circle(3,3,2).fill(tone)
      break
    case 'rage':
      g.moveTo(0,-11).bezierCurveTo(0,-5,-6,-4,-4,1).lineTo(-7,-2)
        .bezierCurveTo(-13,12,10,15,8,0).lineTo(5,-5)
        .quadraticCurveTo(5,-1,2,0).quadraticCurveTo(4,-7,0,-11).fill(ink)
      break
    case 'elemental':
      g.poly([0,-11,3,-4,10,0,3,4,0,11,-3,4,-10,0,-3,-4]).fill(ink)
        .circle(0,0,3).fill(base)
      break
  }
  const tile = new Container()
  g.scale.set(1.28)
  tile.addChild(g)
  return tile
}

export function petShape(side: Side) {
  const fire = side === 'player'
  const bright = fire ? 0xffba78 : 0x8ceffc
  const mid = fire ? 0xd05044 : 0x3d8fbc
  const dark = fire ? 0x6a283e : 0x2d466e
  return new Graphics()
    .moveTo(-94,14).quadraticCurveTo(-112,6,-97,-10).quadraticCurveTo(-78,-24,-92,-49)
    .quadraticCurveTo(-67,-35,-69,-15).quadraticCurveTo(-52,-20,-55,-36).quadraticCurveTo(-31,-13,-48,2)
    .quadraticCurveTo(-70,34,-94,14).fill(dark).stroke({ color: mid, width: 2 })
    .moveTo(-64,13).quadraticCurveTo(-83,-16,-62,-35).quadraticCurveTo(-46,-65,-23,-39)
    .quadraticCurveTo(4,-43,27,-17).quadraticCurveTo(62,5,37,33)
    .quadraticCurveTo(5,51,-37,33).quadraticCurveTo(-51,31,-64,13).fill(mid).stroke({ color: bright, width: 1.4 })
    .moveTo(-57,-15).quadraticCurveTo(-43,-11,-48,10).quadraticCurveTo(-29,-1,-25,-16)
    .quadraticCurveTo(-14,-27,4,-22).quadraticCurveTo(15,15,-21,22).quadraticCurveTo(-44,20,-57,-15)
    .fill({ color: dark, alpha: 0.76 })
    .moveTo(-28,18).quadraticCurveTo(-15,5,3,6).quadraticCurveTo(22,14,34,34)
    .quadraticCurveTo(17,42,1,33).quadraticCurveTo(-14,35,-28,18).fill(bright)
    .moveTo(-12,-26).lineTo(fire ? -18 : -30,-63).lineTo(4,-47).lineTo(13,-75)
    .lineTo(27,-51).lineTo(fire ? 34 : 46,-66).lineTo(43,-38).fill(mid).stroke({ color: bright, width: 2 })
    .moveTo(-11,-31).quadraticCurveTo(-2,-52,28,-45).quadraticCurveTo(45,-43,55,-24)
    .lineTo(66,-17).quadraticCurveTo(61,1,36,8).quadraticCurveTo(8,11,-8,-7)
    .quadraticCurveTo(-13,-17,-11,-31).fill(mid).stroke({ color: bright, width: 1.4 })
    .moveTo(23,-5).quadraticCurveTo(49,-11,64,-17).quadraticCurveTo(64,-3,48,4).quadraticCurveTo(24,9,23,-5).fill(bright)
    .poly([30,-30,49,-31,42,-21,33,-23]).fill(0x101b2d)
    .ellipse(42,-26,3,4).fill(0xfff3ba).circle(43,-27,1).fill(0xffffff)
    .moveTo(-50,26).quadraticCurveTo(-42,13,-29,22).lineTo(-17,42).lineTo(-54,42)
    .quadraticCurveTo(-65,35,-50,26).fill(dark).stroke({ color: mid, width: 1.3 })
    .moveTo(11,23).quadraticCurveTo(28,12,38,26).lineTo(47,44).lineTo(9,44)
    .quadraticCurveTo(-1,38,11,23).fill(mid).stroke({ color: bright, width: 1.3 })
    .moveTo(37,35).lineTo(40,42).moveTo(27,35).lineTo(30,43).stroke({ color: bright, width: 1.1 })
}
