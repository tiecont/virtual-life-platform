import type { Element, Gem } from '../combat/wire'

export const W = 1088
export const H = 720
export const TILE = 52
export const BOARD_X = (W - 8 * TILE) / 2
export const BOARD_Y = 138
export const PET_X = { player: 157, opponent: W - 157 }
export const PET_Y = 404

export const elementHue: Record<Element, number> = {
  fire: 0xff966a,
  water: 0x6de5f4,
  metal: 0xe3d4ad,
  wood: 0x99e382,
  earth: 0xe8b873,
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
  x: BOARD_X + ((cell % 8) + 0.5) * TILE,
  y: BOARD_Y + (Math.floor(cell / 8) + 0.5) * TILE,
})
