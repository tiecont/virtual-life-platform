export const PET_ARENA_FRAME = {
  slotWidth: 264,
  boardTop: 240,
  originY: 146,
  groundY: 195,
  artWidth: 220,
  artHeight: 168,
  artAnchorX: 0.5,
  artAnchorY: 0.64,
} as const;

export const PET_ARENA_TIER_SCALE = { basic: 0.96, s: 1.07, mega: 1.18 } as const;
export type PetArenaTier = keyof typeof PET_ARENA_TIER_SCALE;

export function fitPetArenaArt(width: number, height: number) {
  return Math.min(PET_ARENA_FRAME.artWidth / width, PET_ARENA_FRAME.artHeight / height);
}
