import {
  ELEMENTS,
  GEM_KINDS,
  PET_TIERS,
  RIG_ARCHETYPES,
  STATUS_KINDS,
  type CardCatalogEntry,
  type CardEffectSpec,
  type CatalogBundle,
  type Element,
  type PetCatalogEntry,
  type PetTier,
  type StatusInstance,
  type ValidationResult,
} from './types.js';

const EXPECTED_PET_COUNT = 15;
const EXPECTED_PETS_PER_ELEMENT = 3;
const EXPECTED_CARDS_PER_LOADOUT = 4;
const PHASE1_PET_IDS = ['pyreclaw', 'tidelume'] as const;
const PHASE1_CARD_IDS = ['crimson_nova', 'aegis_ward', 'siphon_fang', 'prism_shift'] as const;

const U8_MAX = 255;
const U16_MAX = 65_535;
const I32_MAX = 2_147_483_647;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function validateStatusInstance(
  value: unknown,
  label: string,
  errors: string[],
): StatusInstance | null {
  if (!isRecord(value)) {
    errors.push(`${label} must be an object`);
    return null;
  }
  const { kind, magnitude_pm, remaining_turns } = value;
  if (typeof kind !== 'string' || !STATUS_KINDS.includes(kind as StatusInstance['kind'])) {
    errors.push(`${label}.kind is invalid: ${String(kind)}`);
  }
  if (!isIntInRange(magnitude_pm, 1, U16_MAX)) {
    errors.push(`${label}.magnitude_pm must be an integer in 1..=${U16_MAX}`);
  }
  if (!isIntInRange(remaining_turns, 1, U8_MAX)) {
    errors.push(`${label}.remaining_turns must be an integer in 1..=${U8_MAX}`);
  }
  return value as unknown as StatusInstance;
}

function validateCardEffect(
  effect: unknown,
  label: string,
  errors: string[],
): CardEffectSpec | null {
  if (!isRecord(effect) || typeof effect.type !== 'string') {
    errors.push(`${label} must be an object with a string type`);
    return null;
  }
  switch (effect.type) {
    case 'board_surge':
      if (!isIntInRange(effect.base, 0, I32_MAX)) {
        errors.push(`${label}.base must be an integer in 0..=${I32_MAX}`);
      }
      if (!isIntInRange(effect.per_elemental, 0, I32_MAX)) {
        errors.push(`${label}.per_elemental must be an integer in 0..=${I32_MAX}`);
      }
      if (effect.target_status !== null) {
        validateStatusInstance(effect.target_status, `${label}.target_status`, errors);
      }
      break;
    case 'guard_buff':
      if (!isIntInRange(effect.shield, 0, I32_MAX)) {
        errors.push(`${label}.shield must be an integer in 0..=${I32_MAX}`);
      }
      validateStatusInstance(effect.self_status, `${label}.self_status`, errors);
      break;
    case 'resource_drain':
      if (!isIntInRange(effect.mana_limit, 0, U16_MAX)) {
        errors.push(`${label}.mana_limit must be an integer in 0..=${U16_MAX}`);
      }
      if (!isIntInRange(effect.rage_limit, 0, U16_MAX)) {
        errors.push(`${label}.rage_limit must be an integer in 0..=${U16_MAX}`);
      }
      if (!isIntInRange(effect.transfer_pm, 0, 1000)) {
        errors.push(`${label}.transfer_pm must be an integer in 0..=1000`);
      }
      break;
    case 'gem_transform':
      if (typeof effect.from_gem !== 'string' || !GEM_KINDS.includes(effect.from_gem as never)) {
        errors.push(`${label}.from_gem is invalid: ${String(effect.from_gem)}`);
      }
      if (typeof effect.to_gem !== 'string' || !GEM_KINDS.includes(effect.to_gem as never)) {
        errors.push(`${label}.to_gem is invalid: ${String(effect.to_gem)}`);
      }
      if (effect.from_gem === effect.to_gem) {
        errors.push(`${label}.from_gem and to_gem must differ`);
      }
      break;
    case 'power_strike':
      if (!isIntInRange(effect.base, 0, I32_MAX)) {
        errors.push(`${label}.base must be an integer in 0..=${I32_MAX}`);
      }
      if (effect.self_status !== null) {
        validateStatusInstance(effect.self_status, `${label}.self_status`, errors);
      }
      if (effect.target_status !== null) {
        validateStatusInstance(effect.target_status, `${label}.target_status`, errors);
      }
      break;
    default:
      errors.push(`${label}.type is unsupported: ${effect.type}`);
      return null;
  }
  return effect as unknown as CardEffectSpec;
}

function validateCards(cardsFile: unknown, errors: string[]): Map<string, CardCatalogEntry> {
  const cardsById = new Map<string, CardCatalogEntry>();
  if (!isRecord(cardsFile) || cardsFile.schema_version !== 1 || !Array.isArray(cardsFile.cards)) {
    errors.push('cards.json must have schema_version === 1 and a cards array');
    return cardsById;
  }

  for (const [index, raw] of cardsFile.cards.entries()) {
    const label = `cards[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(raw.id)) {
      errors.push(`${label}.id must be a non-empty string`);
    } else if (cardsById.has(raw.id)) {
      errors.push(`Duplicate card id: ${raw.id}`);
    }
    if (!isNonEmptyString(raw.name)) {
      errors.push(`${label}.name must be a non-empty string`);
    }
    if (raw.element !== null && !ELEMENTS.includes(raw.element as Element)) {
      errors.push(`${label}.element must be null or a valid element: ${String(raw.element)}`);
    }
    if (!isRecord(raw.cost)) {
      errors.push(`${label}.cost must be an object`);
    } else {
      for (const field of ['mana', 'rage', 'elemental_charge'] as const) {
        if (!isIntInRange(raw.cost[field], 0, U16_MAX)) {
          errors.push(`${label}.cost.${field} must be an integer in 0..=${U16_MAX}`);
        }
      }
    }
    if (!isIntInRange(raw.cooldown, 1, U8_MAX)) {
      errors.push(`${label}.cooldown must be an integer in 1..=${U8_MAX}`);
    }
    if (typeof raw.ends_turn !== 'boolean') {
      errors.push(`${label}.ends_turn must be a boolean`);
    }
    validateCardEffect(raw.effect, `${label}.effect`, errors);

    if (isNonEmptyString(raw.id) && !cardsById.has(raw.id)) {
      cardsById.set(raw.id, raw as unknown as CardCatalogEntry);
    }
  }

  for (const requiredId of PHASE1_CARD_IDS) {
    if (!cardsById.has(requiredId)) {
      errors.push(`Missing required Phase 1 card: ${requiredId}`);
    }
  }

  return cardsById;
}

function validatePets(
  petsFile: unknown,
  errors: string[],
): { petsById: Map<string, PetCatalogEntry>; lineToElement: Map<string, Element> } {
  const petsById = new Map<string, PetCatalogEntry>();
  const lineToElement = new Map<string, Element>();

  if (!isRecord(petsFile) || petsFile.schema_version !== 1 || !Array.isArray(petsFile.pets)) {
    errors.push('pets.json must have schema_version === 1 and a pets array');
    return { petsById, lineToElement };
  }

  if (petsFile.pets.length !== EXPECTED_PET_COUNT) {
    errors.push(`pets.json must contain exactly ${EXPECTED_PET_COUNT} pets, got ${petsFile.pets.length}`);
  }

  for (const [index, raw] of petsFile.pets.entries()) {
    const label = `pets[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(raw.id)) {
      errors.push(`${label}.id must be a non-empty string`);
    } else if (petsById.has(raw.id)) {
      errors.push(`Duplicate pet id: ${raw.id}`);
    }
    if (!isNonEmptyString(raw.name)) {
      errors.push(`${label}.name must be a non-empty string`);
    }
    if (!ELEMENTS.includes(raw.element as Element)) {
      errors.push(`${label}.element is invalid: ${String(raw.element)}`);
    }
    if (!PET_TIERS.includes(raw.tier as PetTier)) {
      errors.push(`${label}.tier is invalid: ${String(raw.tier)}`);
    }
    if (!isNonEmptyString(raw.evolution_line)) {
      errors.push(`${label}.evolution_line must be a non-empty string`);
    }
    if (raw.evolves_from !== null && !isNonEmptyString(raw.evolves_from)) {
      errors.push(`${label}.evolves_from must be null or a non-empty string`);
    }
    if (!RIG_ARCHETYPES.includes(raw.rig_archetype as never)) {
      errors.push(`${label}.rig_archetype must be "walker" or "flyer"`);
    }
    if (!isNonEmptyString(raw.vfx_profile)) {
      errors.push(`${label}.vfx_profile must be a non-empty string`);
    }

    for (const stat of ['max_hp', 'atk', 'def', 'speed'] as const) {
      if (!isIntInRange(raw[stat], 1, I32_MAX)) {
        errors.push(`${label}.${stat} must be a positive integer in 1..=${I32_MAX}`);
      }
    }
    if (!isIntInRange(raw.max_shield, 1, I32_MAX)) {
      errors.push(`${label}.max_shield must be an integer in 1..=${I32_MAX}`);
    }
    for (const pool of ['max_mana', 'max_rage', 'max_elemental_charge'] as const) {
      if (!isIntInRange(raw[pool], 1, U16_MAX)) {
        errors.push(`${label}.${pool} must be an integer in 1..=${U16_MAX}`);
      }
    }

    if (isNonEmptyString(raw.id) && !petsById.has(raw.id)) {
      petsById.set(raw.id, raw as unknown as PetCatalogEntry);
    }
  }

  for (const requiredPet of PHASE1_PET_IDS) {
    if (!petsById.has(requiredPet)) {
      errors.push(`Missing required Phase 1 pet: ${requiredPet}`);
    }
  }

  // Detect any cycles in evolves_from regardless of tier/element
  for (const pet of petsById.values()) {
    const visited = new Set<string>([pet.id]);
    let cursor = pet.evolves_from;
    while (cursor !== null) {
      if (visited.has(cursor)) {
        errors.push(`Evolution cycle detected involving pet "${pet.id}" -> "${cursor}"`);
        break;
      }
      visited.add(cursor);
      const parent = petsById.get(cursor);
      if (!parent) {
        errors.push(`Pet "${pet.id}" references missing evolves_from "${cursor}"`);
        break;
      }
      cursor = parent.evolves_from;
    }
  }

  // Verify 3 pets per element, 1 evolution line, 3 tiers basic -> s -> mega with rising stats
  for (const element of ELEMENTS) {
    const inElement = [...petsById.values()].filter((pet) => pet.element === element);
    if (inElement.length !== EXPECTED_PETS_PER_ELEMENT) {
      errors.push(
        `Element "${element}" must have exactly ${EXPECTED_PETS_PER_ELEMENT} pets, got ${inElement.length}`,
      );
      continue;
    }

    const lines = new Set(inElement.map((pet) => pet.evolution_line));
    if (lines.size !== 1) {
      errors.push(`Element "${element}" must share exactly 1 evolution_line, got ${lines.size}`);
      continue;
    }
    const [line] = [...lines];
    if (lineToElement.has(line)) {
      errors.push(`Evolution line "${line}" is shared across multiple elements`);
    } else {
      lineToElement.set(line, element);
    }

    const byTier = new Map<PetTier, PetCatalogEntry>();
    for (const pet of inElement) {
      if (byTier.has(pet.tier)) {
        errors.push(`Element "${element}" has duplicate tier "${pet.tier}"`);
      } else {
        byTier.set(pet.tier, pet);
      }
    }

    const basic = byTier.get('basic');
    const stageS = byTier.get('s');
    const mega = byTier.get('mega');
    if (!basic || !stageS || !mega) {
      errors.push(`Element "${element}" must contain tiers basic, s, and mega`);
      continue;
    }

    if (basic.evolves_from !== null) {
      errors.push(`Basic pet "${basic.id}" must have evolves_from === null`);
    }
    if (stageS.evolves_from !== basic.id) {
      errors.push(`Tier-s pet "${stageS.id}" must evolve from "${basic.id}", got "${stageS.evolves_from}"`);
    }
    if (mega.evolves_from !== stageS.id) {
      errors.push(`Mega pet "${mega.id}" must evolve from "${stageS.id}", got "${mega.evolves_from}"`);
    }

    for (const stat of ['max_hp', 'atk', 'def', 'speed', 'max_shield'] as const) {
      if (!(basic[stat] < stageS[stat] && stageS[stat] < mega[stat])) {
        errors.push(
          `Stat "${stat}" must strictly increase across evolution line "${line}" (${basic.id}=${basic[stat]}, ${stageS.id}=${stageS[stat]}, ${mega.id}=${mega[stat]})`,
        );
      }
    }
  }

  return { petsById, lineToElement };
}

function validateLoadouts(
  loadoutsFile: unknown,
  cardsById: Map<string, CardCatalogEntry>,
  lineToElement: Map<string, Element>,
  errors: string[],
): void {
  if (
    !isRecord(loadoutsFile) ||
    loadoutsFile.schema_version !== 1 ||
    !Array.isArray(loadoutsFile.loadouts)
  ) {
    errors.push('loadouts.json must have schema_version === 1 and a loadouts array');
    return;
  }

  const seenLines = new Set<string>();
  const seenElements = new Set<Element>();

  for (const [index, raw] of loadoutsFile.loadouts.entries()) {
    const label = `loadouts[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(raw.evolution_line)) {
      errors.push(`${label}.evolution_line must be a non-empty string`);
    } else if (seenLines.has(raw.evolution_line)) {
      errors.push(`Duplicate loadout for evolution_line "${raw.evolution_line}"`);
    } else {
      seenLines.add(raw.evolution_line);
    }

    if (!ELEMENTS.includes(raw.element as Element)) {
      errors.push(`${label}.element is invalid: ${String(raw.element)}`);
    } else if (seenElements.has(raw.element as Element)) {
      errors.push(`Duplicate loadout for element "${raw.element}"`);
    } else {
      seenElements.add(raw.element as Element);
    }

    if (isNonEmptyString(raw.evolution_line) && lineToElement.has(raw.evolution_line)) {
      const expectedElement = lineToElement.get(raw.evolution_line);
      if (expectedElement !== raw.element) {
        errors.push(
          `${label}.element ("${String(raw.element)}") does not match evolution_line "${raw.evolution_line}" ("${expectedElement}")`,
        );
      }
    }

    if (!Array.isArray(raw.card_ids) || raw.card_ids.length !== EXPECTED_CARDS_PER_LOADOUT) {
      errors.push(`${label}.card_ids must contain exactly ${EXPECTED_CARDS_PER_LOADOUT} card IDs`);
      continue;
    }

    const uniqueCards = new Set<string>();
    for (const cardId of raw.card_ids) {
      if (!isNonEmptyString(cardId)) {
        errors.push(`${label}.card_ids contains a non-string/empty id`);
        continue;
      }
      if (uniqueCards.has(cardId)) {
        errors.push(`${label}.card_ids contains duplicate card "${cardId}"`);
      }
      uniqueCards.add(cardId);
      if (!cardsById.has(cardId)) {
        errors.push(`${label}.card_ids references unknown card "${cardId}"`);
      }
    }
  }

  for (const [line, element] of lineToElement.entries()) {
    if (!seenLines.has(line)) {
      errors.push(`Missing loadout for evolution_line "${line}" (${element})`);
    }
  }
}

export function validateCatalog(bundle: CatalogBundle | unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(bundle)) {
    return { valid: false, errors: ['Catalog bundle must be an object'] };
  }

  const cardsById = validateCards(bundle.cardsFile, errors);
  const { lineToElement } = validatePets(bundle.petsFile, errors);
  validateLoadouts(bundle.loadoutsFile, cardsById, lineToElement, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}
