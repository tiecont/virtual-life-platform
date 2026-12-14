import type { Element, Gem } from '../combat/wire'

export const W = 900
export const H = 632
export const TILE = 46
export const BOARD_X = (W - 8 * TILE) / 2
export const BOARD_Y = 240
export const PET_X = { player: 318, opponent: 582 }
export const PET_Y = 146

export const elementHue: Record<Element, number> = {
  fire: 0xff966a,
  water: 0x6de5f4,
  metal: 0xe3d4ad,
  wood: 0x99e382,
  earth: 0xe8b873,
}

export const gems: Record<Gem, { label: string; tone: number; base: number }> = {
  sword: { label: 'Kiếm', tone: 0xff9690, base: 0xa33d55 },
  shield: { label: 'Khiên', tone: 0xf5c679, base: 0xaa692b },
  mana: { label: 'Mana', tone: 0x74dfff, base: 0x3076a8 },
  rage: { label: 'Nộ', tone: 0xcda2ff, base: 0x7151ba },
  elemental: { label: 'Điện tích hệ', tone: 0x8ce5af, base: 0x367f68 },
}

export const coords = (cell: number) => ({
  x: BOARD_X + ((cell % 8) + 0.5) * TILE,
  y: BOARD_Y + (Math.floor(cell / 8) + 0.5) * TILE,
})
