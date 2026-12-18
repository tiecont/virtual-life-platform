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
