import {
  ALL_PET_TIERS,
  ASSET_TYPES,
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  EVOLVABLE_TIERS,
  FIXED_LEGENDARY_TIERS,
  MOTION_RIGS,
  PET_ELEMENTS,
  PET_FORMS,
  PET_RANKS,
  isPetForm,
  isPetRank,
  isSPlusRank,
  type AssetManifestV32,
  type AssetType,
  type PetBlueprintV32,
  type PetBlueprintV34,
  type PetConceptBrief,
  type PetElement,
  type PetForm,
  type PetRank,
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

export function isPetConceptBrief(value: unknown): value is PetConceptBrief {
  return isRecord(value) &&
    (MOTION_RIGS as readonly unknown[]).includes(value.motion_rig) &&
    ['direction', 'signature', 'pose', 'expression', 'palette'].every((key) =>
      isNonEmptyString(value[key]),
    );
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

/** Strictly validates an SOP v3.2, v3.3, or v3.4 immutable bundle `manifest.json`. */
export function validateAssetManifest(input: unknown): SchemaValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['manifest must be a JSON object'] };
  }

  if (
    input.manifest_version !== '3.2.0' &&
    input.manifest_version !== '3.3.0' &&
    input.manifest_version !== '3.4.0'
  ) {
    errors.push(
      `manifest_version must be "3.2.0", "3.3.0", or "3.4.0", got "${String(input.manifest_version)}"`,
    );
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
    if (
      req.motion_rigs !== undefined &&
      (!Array.isArray(req.motion_rigs) || req.motion_rigs.some((v) => !isNonEmptyString(v)))
    ) {
      errors.push('required_capabilities.motion_rigs must be an array of non-empty strings');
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

function validateDesignAxesV33Plus(
  axes: unknown,
  schemaVersion: '3.3.0' | '3.4.0',
  errors: string[],
  expectedRank?: PetRank,
  expectedForm?: PetForm,
): void {
  if (!isRecord(axes)) {
    errors.push(`pet.design_axes must be an object in schema_version ${schemaVersion}`);
    return;
  }
  if (
    axes.concept_brief !== undefined &&
    (!isPetConceptBrief(axes.concept_brief) || axes.concept_brief.motion_rig !== axes.motion_rig)
  ) {
    errors.push('pet.design_axes.concept_brief must be complete and match pet.design_axes.motion_rig');
  }
  if (
    typeof axes.entity_archetype !== 'string' ||
    !(ENTITY_ARCHETYPES as readonly string[]).includes(axes.entity_archetype)
  ) {
    errors.push(`pet.design_axes.entity_archetype must be one of ${ENTITY_ARCHETYPES.join(', ')}`);
  }
  if (
    typeof axes.motion_rig !== 'string' ||
    !(MOTION_RIGS as readonly string[]).includes(axes.motion_rig)
  ) {
    errors.push(`pet.design_axes.motion_rig must be one of ${MOTION_RIGS.join(', ')}`);
  }
  if (!Array.isArray(axes.cultural_motif)) {
    errors.push('pet.design_axes.cultural_motif must be an array of 1 to 2 motifs');
  } else {
    const validMotifs = new Set<string>(CULTURAL_MOTIFS);
    const unique = new Set<string>();
    for (const item of axes.cultural_motif) {
      if (typeof item !== 'string' || !validMotifs.has(item)) {
        errors.push(`pet.design_axes.cultural_motif contains invalid motif: "${String(item)}"`);
      } else {
        unique.add(item);
      }
    }
    if (axes.cultural_motif.length < 1 || axes.cultural_motif.length > 2) {
      errors.push('pet.design_axes.cultural_motif must contain 1 or 2 motifs');
    } else if (unique.size !== axes.cultural_motif.length) {
      errors.push('pet.design_axes.cultural_motif cannot contain duplicate motifs');
    }
  }
  if (
    typeof axes.composition_geometry !== 'string' ||
    !(COMPOSITION_GEOMETRIES as readonly string[]).includes(axes.composition_geometry)
  ) {
    errors.push(
      `pet.design_axes.composition_geometry must be one of ${COMPOSITION_GEOMETRIES.join(', ')}`,
    );
  }
  if (schemaVersion === '3.4.0') {
    if (axes.rank !== undefined) {
      if (!isPetRank(axes.rank)) {
        errors.push(`pet.design_axes.rank must be one of ${PET_RANKS.join(', ')}`);
      } else if (expectedRank && axes.rank !== expectedRank) {
        errors.push(
          `pet.design_axes.rank "${axes.rank}" must match pet.rank "${expectedRank}"`,
        );
      }
    }
    if (axes.form !== undefined) {
      if (!isPetForm(axes.form)) {
        errors.push(`pet.design_axes.form must be one of ${PET_FORMS.join(', ')}`);
      } else if (expectedForm && axes.form !== expectedForm) {
        errors.push(
          `pet.design_axes.form "${axes.form}" must match pet.form "${expectedForm}"`,
        );
      }
    }
  }
}

/**
 * Strictly validates an SOP v3.4 Pet `blueprint.json` (`schema_version === "3.4.0"`):
 * - Unified 11-Rank ladder (`D`..`ancient`) across ALL 3 evolutionary forms (`form: 1 | 2 | 3`)
 * - Abolishes `fixed_legendary`: ALL 11 ranks MUST use `progression_type === "evolvable"`
 * - Form 1 & Form 2 MUST define a non-null `evolution` object; Form 3 MUST have `evolution === null`
 * - Ultimate Gate: Sub-S (`D..A`) forbids `type === "ultimate"` skill cards (may have empty `skill_cards`);
 *   S+ (`S..ancient`) requires at least one signature skill card
 * - `choreography.battle_entry === "simultaneous_idle"` (forbidden to define `spawn`)
 * - Validates SOP v3.3+ decoupled `design_axes` (`entity_archetype`, `motion_rig`, `cultural_motif`, `composition_geometry`)
 */
export function validatePetBlueprintV34(input: unknown): SchemaValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['blueprint.json must be a JSON object'] };
  }

  if (input.schema_version !== '3.4.0') {
    errors.push(`schema_version must be "3.4.0", got "${String(input.schema_version)}"`);
  }

  let validatedRank: PetRank | undefined;
  let validatedForm: PetForm | undefined;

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
    if (
      typeof pet.element !== 'string' ||
      !(PET_ELEMENTS as readonly string[]).includes(pet.element as PetElement)
    ) {
      errors.push(`pet.element must be one of ${PET_ELEMENTS.join(', ')}`);
    }

    if (!isPetRank(pet.rank)) {
      errors.push(`pet.rank must be one of ${PET_RANKS.join(', ')}`);
    } else {
      validatedRank = pet.rank;
    }

    if (!isPetForm(pet.form)) {
      errors.push(`pet.form must be one of ${PET_FORMS.join(', ')}`);
    } else {
      validatedForm = pet.form;
    }

    if (
      pet.tier !== undefined &&
      (typeof pet.tier !== 'string' || !(ALL_PET_TIERS as readonly string[]).includes(pet.tier))
    ) {
      errors.push(`pet.tier is invalid: "${String(pet.tier)}"`);
    }

    if (pet.progression_type !== 'evolvable') {
      errors.push(
        `SOP v3.4 Law 3 violation: all 11 ranks (D..ancient) must use progression_type === "evolvable", got "${String(pet.progression_type)}"`,
      );
    }

    if (validatedForm === 1 || validatedForm === 2) {
      if (!isRecord(pet.evolution)) {
        errors.push(
          `SOP v3.4 Law 3 violation: Form ${validatedForm} must define a non-null evolution object`,
        );
      } else if (
        pet.evolution.next_pet_id !== undefined &&
        !isNonEmptyString(pet.evolution.next_pet_id)
      ) {
        errors.push('pet.evolution.next_pet_id must be a non-empty string');
      }
    } else if (validatedForm === 3) {
      if (pet.evolution !== null) {
        errors.push('SOP v3.4 Law 3 violation: Form 3 must have evolution === null');
      }
    }

    validateDesignAxesV33Plus(pet.design_axes, '3.4.0', errors, validatedRank, validatedForm);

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
    if (
      typeof input.choreography.motion_rig !== 'string' ||
      !(MOTION_RIGS as readonly string[]).includes(input.choreography.motion_rig)
    ) {
      errors.push(
        `choreography.motion_rig must be one of ${MOTION_RIGS.join(', ')} in schema_version 3.4.0`,
      );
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

  if (!Array.isArray(input.skill_cards)) {
    errors.push('skill_cards must be an array');
  } else if (validatedRank) {
    if (isSPlusRank(validatedRank)) {
      if (input.skill_cards.length === 0) {
        errors.push(
          `SOP v3.4 Ultimate Gate: S+ rank "${validatedRank}" must contain at least one signature skill card`,
        );
      }
    } else {
      for (const [idx, card] of input.skill_cards.entries()) {
        if (isRecord(card) && card.type === 'ultimate') {
          errors.push(
            `SOP v3.4 Ultimate Gate: Sub-S rank "${validatedRank}" must not define an ultimate skill card (skill_cards[${idx}])`,
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates a Pet `blueprint.json` across SOP v3.2, v3.3, and v3.4:
 * - For `schema_version === "3.4.0"`: enforces SOP v3.4 unified 11-Rank × 3-Form `evolvable` rules via `validatePetBlueprintV34`
 * - For legacy `schema_version === "3.2.0" | "3.3.0"`: retains backward-compatible parsing for historical R2 bundles (`fixed_legendary` S+ / `evolvable` common_1..3)
 * - Always enforces `choreography.battle_entry === "simultaneous_idle"` (forbidden to define `spawn`)
 */
export function validatePetBlueprintV33(input: unknown): SchemaValidationResult {
  if (isRecord(input) && input.schema_version === '3.4.0') {
    return validatePetBlueprintV34(input);
  }

  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['blueprint.json must be a JSON object'] };
  }

  const schemaVersion = input.schema_version;
  if (schemaVersion !== '3.2.0' && schemaVersion !== '3.3.0') {
    errors.push(
      `schema_version must be "3.2.0", "3.3.0", or "3.4.0", got "${String(schemaVersion)}"`,
    );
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

    if (schemaVersion === '3.3.0') {
      validateDesignAxesV33Plus(pet.design_axes, '3.3.0', errors);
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
    if (schemaVersion === '3.3.0') {
      if (
        typeof input.choreography.motion_rig !== 'string' ||
        !(MOTION_RIGS as readonly string[]).includes(input.choreography.motion_rig)
      ) {
        errors.push(
          `choreography.motion_rig must be one of ${MOTION_RIGS.join(', ')} in schema_version 3.3.0`,
        );
      }
    } else if (
      input.choreography.motion_rig !== undefined &&
      (typeof input.choreography.motion_rig !== 'string' ||
        !(MOTION_RIGS as readonly string[]).includes(input.choreography.motion_rig))
    ) {
      errors.push(`choreography.motion_rig is invalid: "${String(input.choreography.motion_rig)}"`);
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

export function validatePetBlueprintV32(input: unknown): SchemaValidationResult {
  return validatePetBlueprintV33(input);
}

export type ValidatedPetBlueprint = PetBlueprintV32 | PetBlueprintV34;
export type ValidatedAssetManifest = AssetManifestV32;
