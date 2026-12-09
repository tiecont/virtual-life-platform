import {
  ASSET_TYPES,
  EVOLVABLE_TIERS,
  FIXED_LEGENDARY_TIERS,
  PET_ELEMENTS,
  type AssetManifestV32,
  type AssetType,
  type PetBlueprintV32,
  type PetElement,
  type PetTier,
} from './types';
import { parseAssetVersion, parseMinVersion } from './version';

const ASSET_KEY_RE = /^[a-z0-9][a-z0-9_-]{1,95}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const RELATIVE_PATH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSafeRelativePath(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  if (value.startsWith('/') || value.includes('\\')) return false;
  if (!RELATIVE_PATH_RE.test(value)) return false;
  return !value.split('/').some((seg) => seg === '' || seg === '.' || seg === '..');
}

export function isFixedLegendaryTier(tier: string): boolean {
  return (FIXED_LEGENDARY_TIERS as readonly string[]).includes(tier);
}

export function isEvolvableTier(tier: string): boolean {
  return (EVOLVABLE_TIERS as readonly string[]).includes(tier);
}

export interface SchemaValidationResult {
  valid: boolean;
  errors: string[];
}

/** Strictly validates an SOP v3.2 immutable bundle `manifest.json`. */
export function validateAssetManifest(input: unknown): SchemaValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['manifest must be a JSON object'] };
  }

  if (input.manifest_version !== '3.2.0') {
    errors.push(`manifest_version must be "3.2.0", got "${String(input.manifest_version)}"`);
  }

  const assetType = input.asset_type;
  if (typeof assetType !== 'string' || !(ASSET_TYPES as readonly string[]).includes(assetType)) {
    errors.push(`asset_type must be one of ${ASSET_TYPES.join(', ')}`);
  }

  const assetKey = input.asset_key;
  if (typeof assetKey !== 'string' || !ASSET_KEY_RE.test(assetKey)) {
    errors.push('asset_key must match /^[a-z0-9][a-z0-9_-]{1,95}$/');
  }

  if (!isNonEmptyString(input.display_name)) {
    errors.push('display_name must be a non-empty string');
  }

  const versionRaw = input.version;
  const parsedVersion = typeof versionRaw === 'string' ? parseAssetVersion(versionRaw) : null;
  if (!parsedVersion) {
    errors.push('version must follow immutable vX.Y.Z-<sha8> format');
  }

  if (typeof input.content_sha256 !== 'string' || !SHA256_RE.test(input.content_sha256)) {
    errors.push('content_sha256 must be a 64-character lowercase hex digest');
  } else if (parsedVersion?.sha8 && !input.content_sha256.startsWith(parsedVersion.sha8)) {
    errors.push(
      `version short hash "${parsedVersion.sha8}" must match content_sha256 prefix`,
    );
  }

  const expectedPrefix =
    typeof assetType === 'string' && typeof assetKey === 'string' && typeof versionRaw === 'string'
      ? `bundles/${assetType}/${assetKey}/${versionRaw}/`
      : null;

  if (!isNonEmptyString(input.r2_prefix)) {
    errors.push('r2_prefix must be a non-empty string');
  } else if (expectedPrefix && input.r2_prefix !== expectedPrefix) {
    errors.push(`r2_prefix must equal "${expectedPrefix}", got "${input.r2_prefix}"`);
  }

  if (!Array.isArray(input.files) || input.files.length === 0) {
    errors.push('files must contain at least one file entry');
  } else {
    const seenPaths = new Set<string>();
    for (const [idx, entry] of input.files.entries()) {
      const label = `files[${idx}]`;
      if (!isRecord(entry)) {
        errors.push(`${label} must be an object`);
        continue;
      }
      if (!isSafeRelativePath(entry.path)) {
        errors.push(`${label}.path is invalid or unsafe: ${String(entry.path)}`);
      } else if (seenPaths.has(entry.path)) {
        errors.push(`Duplicate file path "${entry.path}" in manifest.files`);
      } else {
        seenPaths.add(entry.path);
      }

      if (!isNonEmptyString(entry.r2_key)) {
        errors.push(`${label}.r2_key must be non-empty`);
      } else if (expectedPrefix && isSafeRelativePath(entry.path)) {
        const expectedFileKey = `${expectedPrefix}${entry.path}`;
        if (entry.r2_key !== expectedFileKey) {
          errors.push(`${label}.r2_key must equal "${expectedFileKey}"`);
        }
      }

      if (typeof entry.sha256 !== 'string' || !SHA256_RE.test(entry.sha256)) {
        errors.push(`${label}.sha256 must be a 64-char hex SHA-256 digest`);
      }
      if (
        typeof entry.size_bytes !== 'number' ||
        !Number.isInteger(entry.size_bytes) ||
        entry.size_bytes <= 0
      ) {
        errors.push(`${label}.size_bytes must be a positive integer`);
      }
      if (!isNonEmptyString(entry.mime_type)) {
        errors.push(`${label}.mime_type must be a non-empty string`);
      }
    }
  }

  if (!isRecord(input.required_capabilities)) {
    errors.push('required_capabilities must be an object');
  } else {
    const req = input.required_capabilities;
    if (typeof req.min_engine_schema !== 'string' || !parseMinVersion(req.min_engine_schema)) {
      errors.push('required_capabilities.min_engine_schema must be a valid semver string');
    }
    for (const listKey of ['board_ops', 'motion_presets', 'statuses'] as const) {
      if (!Array.isArray(req[listKey]) || req[listKey].some((v) => !isNonEmptyString(v))) {
        errors.push(`required_capabilities.${listKey} must be an array of non-empty strings`);
      }
    }
  }

  if (!Array.isArray(input.asset_dependencies)) {
    errors.push('asset_dependencies must be an array');
  } else {
    for (const [idx, dep] of input.asset_dependencies.entries()) {
      const label = `asset_dependencies[${idx}]`;
      if (!isRecord(dep)) {
        errors.push(`${label} must be an object`);
        continue;
      }
      if (
        typeof dep.asset_type !== 'string' ||
        !(ASSET_TYPES as readonly string[]).includes(dep.asset_type as AssetType)
      ) {
        errors.push(`${label}.asset_type is invalid: ${String(dep.asset_type)}`);
      }
      if (typeof dep.asset_key !== 'string' || !ASSET_KEY_RE.test(dep.asset_key)) {
        errors.push(`${label}.asset_key is invalid`);
      }
      if (typeof dep.min_version !== 'string' || !parseMinVersion(dep.min_version)) {
        errors.push(`${label}.min_version must be a valid semver requirement`);
      }
    }
  }

  if (!isRecord(input.qa_report)) {
    errors.push('qa_report must be an object');
  } else {
    if (typeof input.qa_report.validated !== 'boolean') {
      errors.push('qa_report.validated must be a boolean');
    }
    if (!isNonEmptyString(input.qa_report.checked_at) || Number.isNaN(Date.parse(input.qa_report.checked_at))) {
      errors.push('qa_report.checked_at must be a valid ISO timestamp');
    }
    if (assetType === 'pet') {
      if (
        typeof input.qa_report.sim_matches !== 'number' ||
        !Number.isInteger(input.qa_report.sim_matches) ||
        input.qa_report.sim_matches < 0
      ) {
        errors.push('qa_report.sim_matches must be a non-negative integer for pet bundles');
      }
      if (
        typeof input.qa_report.sim_crashes !== 'number' ||
        !Number.isInteger(input.qa_report.sim_crashes) ||
        input.qa_report.sim_crashes < 0
      ) {
        errors.push('qa_report.sim_crashes must be a non-negative integer for pet bundles');
      }
    }
  }

  if (!isRecord(input.payload)) {
    errors.push('payload must be an object');
  }

  if (!isNonEmptyString(input.published_at) || Number.isNaN(Date.parse(input.published_at))) {
    errors.push('published_at must be a valid ISO timestamp');
  }
  if (!isNonEmptyString(input.published_by)) {
    errors.push('published_by must be a non-empty string');
  }

  return { valid: errors.length === 0, errors };
}

function findSpawnReferences(value: unknown, path: string, hits: string[]): void {
  if (typeof value === 'string') {
    if (/\bspawn\b/i.test(value)) {
      hits.push(`${path}="${value}"`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const [idx, item] of value.entries()) {
      findSpawnReferences(item, `${path}[${idx}]`, hits);
    }
    return;
  }
  if (isRecord(value)) {
    for (const [key, val] of Object.entries(value)) {
      if (/\bspawn\b/i.test(key)) {
        hits.push(`${path}.${key}`);
      }
      findSpawnReferences(val, `${path}.${key}`, hits);
    }
  }
}

/**
 * Validates a Pet `blueprint.json` against SOP v3.2 Pokiwar hard rules:
 * - `schema_version === "3.2.0"`
 * - `S+` tiers MUST use `fixed_legendary` with `evolution === null`
 * - `common_1/2/3` MUST use `evolvable`
 * - `choreography.battle_entry === "simultaneous_idle"` (forbidden to define `spawn`)
 */
export function validatePetBlueprintV32(input: unknown): SchemaValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['blueprint.json must be a JSON object'] };
  }

  if (input.schema_version !== '3.2.0') {
    errors.push(`schema_version must be "3.2.0", got "${String(input.schema_version)}"`);
  }

  if (!isRecord(input.pet)) {
    errors.push('pet block is required');
  } else {
    const pet = input.pet;
    if (typeof pet.id !== 'string' || !ASSET_KEY_RE.test(pet.id)) {
      errors.push('pet.id must match /^[a-z0-9][a-z0-9_-]{1,95}$/');
    }
    if (!isNonEmptyString(pet.name)) {
      errors.push('pet.name must be a non-empty string');
    }
    if (typeof pet.element !== 'string' || !(PET_ELEMENTS as readonly string[]).includes(pet.element as PetElement)) {
      errors.push(`pet.element must be one of ${PET_ELEMENTS.join(', ')}`);
    }

    const tier = pet.tier as PetTier;
    const isFixed = isFixedLegendaryTier(String(tier));
    const isEvo = isEvolvableTier(String(tier));
    if (!isFixed && !isEvo) {
      errors.push(`pet.tier is invalid: "${String(pet.tier)}"`);
    }

    if (isFixed) {
      if (pet.progression_type !== 'fixed_legendary') {
        errors.push(
          `SOP Law 3 violation: tier "${tier}" must use progression_type === "fixed_legendary"`,
        );
      }
      if (pet.evolution !== null && pet.evolution !== undefined) {
        errors.push(
          `SOP Law 3 violation: tier "${tier}" must have evolution === null`,
        );
      }
    } else if (isEvo && pet.progression_type !== 'evolvable') {
      errors.push(`Tier "${tier}" must use progression_type === "evolvable"`);
    }

    if (!isRecord(pet.base_stats)) {
      errors.push('pet.base_stats must be an object');
    } else {
      for (const field of ['hp', 'atk', 'def'] as const) {
        const val = pet.base_stats[field];
        if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
          errors.push(`pet.base_stats.${field} must be a positive number`);
        }
      }
    }
  }

  if (!isRecord(input.choreography)) {
    errors.push('choreography block is required');
  } else {
    if (input.choreography.battle_entry !== 'simultaneous_idle') {
      errors.push(
        `SOP Law 2 violation: choreography.battle_entry must be "simultaneous_idle", got "${String(input.choreography.battle_entry)}"`,
      );
    }
    if (!isNonEmptyString(input.choreography.motion_preset)) {
      errors.push('choreography.motion_preset must be a non-empty string');
    }
  }

  const spawnHits: string[] = [];
  findSpawnReferences(input.choreography, 'choreography', spawnHits);
  findSpawnReferences(input.audio, 'audio', spawnHits);
  findSpawnReferences(input.skill_cards, 'skill_cards', spawnHits);
  if (spawnHits.length > 0) {
    errors.push(
      `SOP Law 2 violation: Spawn state/animation/audio is forbidden (${spawnHits.join(', ')})`,
    );
  }

  if (!Array.isArray(input.skill_cards) || input.skill_cards.length === 0) {
    errors.push('skill_cards must contain at least one skill card');
  }

  return { valid: errors.length === 0, errors };
}

export type ValidatedPetBlueprint = PetBlueprintV32;
export type ValidatedAssetManifest = AssetManifestV32;
