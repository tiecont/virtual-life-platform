import type { ParsedAssetVersion } from './types';

const FULL_VERSION_RE = /^v(\d+)\.(\d+)\.(\d+)-([a-f0-9]{8})$/;
const SEMVER_OR_FULL_RE = /^v(\d+)\.(\d+)\.(\d+)(?:-([a-f0-9]{8}))?$/;

/** Parses an immutable SOP v3.2 bundle version (`vX.Y.Z-<sha8>`). */
export function parseAssetVersion(raw: string): ParsedAssetVersion | null {
  if (typeof raw !== 'string') return null;
  const match = FULL_VERSION_RE.exec(raw.trim());
  if (!match) return null;
  return {
    raw: raw.trim(),
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    sha8: match[4],
  };
}

/** Parses a version requirement (`vX.Y.Z`, `X.Y.Z`, or full `vX.Y.Z-<sha8>`). */
export function parseMinVersion(raw: string): ParsedAssetVersion | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const normalized = trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
  const match = SEMVER_OR_FULL_RE.exec(normalized);
  if (!match) return null;
  return {
    raw: trimmed,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    sha8: match[4] ?? null,
  };
}

/** Formats an immutable bundle version (`v<major>.<minor>.<patch>-<short_sha8>`). */
export function formatAssetVersion(
  major: number,
  minor: number,
  patch: number,
  sha256Hex: string,
): string {
  for (const part of [major, minor, patch]) {
    if (!Number.isInteger(part) || part < 0) {
      throw new Error(`Invalid semver segment: ${part}`);
    }
  }
  const cleanHex = sha256Hex.trim().toLowerCase();
  if (!/^[a-f0-9]{8,}$/.test(cleanHex)) {
    throw new Error('sha256Hex must have at least 8 lowercase hex characters');
  }
  return `v${major}.${minor}.${patch}-${cleanHex.slice(0, 8)}`;
}

/** Compares numeric `(major, minor, patch)` tuples (`-1 | 0 | 1`). */
export function compareSemver(a: ParsedAssetVersion, b: ParsedAssetVersion): -1 | 0 | 1 {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return 0;
}

/** Returns whether `actualVersion` satisfies `minVersion` (rejects invalid version strings). */
export function satisfiesMinVersion(actualVersion: string, minVersion: string): boolean {
  const actual = parseMinVersion(actualVersion);
  const minimum = parseMinVersion(minVersion);
  if (!actual || !minimum) return false;
  return compareSemver(actual, minimum) >= 0;
}
