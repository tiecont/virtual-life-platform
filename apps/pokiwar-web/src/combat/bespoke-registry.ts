import bespokeFile from '../../../../packages/pokiwar-catalog/data/bespoke-choreography.json'
import type {
  AtmosphereKind,
  BespokeArtFacing,
  BespokeChoreographyFile,
  BespokeGameplaySpec,
  BespokeGameplayUltimateCard,
  BespokePetEntry,
  BespokeRigSpec,
  BespokeStance,
  DetachedPartBehavior,
  DetachedPartSpec,
  TierActionSpec,
  TrajectoryPattern,
  UltimateGrandFinaleSpec,
  WeaponPropMotif,
} from '../../../../packages/pokiwar-catalog/src/types'

export type {
  AtmosphereKind,
  BespokeArtFacing,
  BespokeChoreographyFile,
  BespokeGameplaySpec,
  BespokeGameplayUltimateCard,
  BespokePetEntry,
  BespokeRigSpec,
  BespokeStance,
  DetachedPartBehavior,
  DetachedPartSpec,
  TierActionSpec,
  TrajectoryPattern,
  UltimateGrandFinaleSpec,
  WeaponPropMotif,
}

const parsedFile = bespokeFile as unknown as BespokeChoreographyFile

export const ALL_BESPOKE_ENTRIES: readonly BespokePetEntry[] = Array.isArray(parsedFile?.entries)
  ? parsedFile.entries
  : []

const BESPOKE_BY_PET_ID = new Map<string, BespokePetEntry>(
  ALL_BESPOKE_ENTRIES.map((entry) => [entry.petId, entry]),
)

export function getBespokePetEntry(petId: string): BespokePetEntry | undefined {
  return BESPOKE_BY_PET_ID.get(petId)
}

export function parseBespokeHex(hex: string | undefined, fallback: number): number {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback
  const n = Number.parseInt(hex.slice(1), 16)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Single source of truth for a Pet sprite's native artwork facing direction.
 * Prefers the visually-audited `bespoke-choreography.json` `rig.facingInArt` so
 * Left (`player`) ALWAYS faces Right and Right (`opponent` / Boss) ALWAYS faces Left.
 */
export function resolveCanonicalArtFacing(
  petId: string,
  fallback?: 'left' | 'right',
): 'left' | 'right' {
  const entry = getBespokePetEntry(petId)
  if (entry?.rig.facingInArt === 'left') return 'left'
  if (entry?.rig.facingInArt === 'right') return 'right'
  return fallback === 'left' ? 'left' : 'right'
}

/**
 * Returns `true` when a static `<img>` portrait/sprite needs horizontal CSS mirroring (`scaleX(-1)`)
 * to face `desiredFacing` (`'right'` for left challenger/player, `'left'` for right Boss/opponent).
 */
export function shouldFlipPetArt(
  petId: string,
  desiredFacing: 'left' | 'right',
  fallback?: 'left' | 'right',
): boolean {
  return resolveCanonicalArtFacing(petId, fallback) !== desiredFacing
}

/**
 * Classifies a skill's `TrajectoryPattern` into its physical delivery rig class:
 * - `dash`: true melee strike (Pet dashes across arena to contact target, then leaps back)
 * - `field`: grounded seismic shockwave (Pet stomps at home, floor pillars erupt toward target)
 * - `wave`: ranged cast / beam / salvo / skyfall (Pet stays anchored at home with cast recoil while projectile travels to target first)
 */
export function resolveDeliveryClass(
  trajectory: TrajectoryPattern | undefined,
): 'dash' | 'wave' | 'field' {
  switch (trajectory) {
    case 'melee_arc_cleave':
    case 'polearm_pierce_rush':
    case 'zigzag_phantom_blitz':
      return 'dash'
    case 'ground_erupting_wave':
      return 'field'
    default:
      return 'wave'
  }
}
