import {
  ATMOSPHERE_KINDS,
  BESPOKE_ART_FACINGS,
  BESPOKE_STANCES,
  BOARD_PATTERN_ANCHORS,
  BOARD_PATTERN_MODES,
  BOARD_PATTERN_SHAPES,
  COMBAT_ROLES,
  DETACHED_PART_BEHAVIORS,
  ELEMENTS,
  GEM_KINDS,
  ORB_REWARD_KINDS,
  PET_TIERS,
  RIG_ARCHETYPES,
  STAGE_KINDS,
  STATUS_KINDS,
  TRAJECTORY_PATTERNS,
  ULTIMATE_CINEMA_STYLES,
  ULTIMATE_RULE_KINDS,
  WEAPON_PROP_MOTIFS,
  type CardCatalogEntry,
  type CardEffectSpec,
  type CardsFile,
  type CatalogBundle,
  type Element,
  type LoadoutsFile,
  type OrbRewardKind,
  type PassiveCatalogEntry,
  type PetCatalogEntry,
  type PetTier,
  type PetsFile,
  type RageSkillCatalogEntry,
  type StageKind,
  type StatusInstance,
  type ValidationResult,
} from './types.js';

const MIN_PET_COUNT = 3;
const PETS_PER_LINE = 3;
const MIN_REGION_COUNT = 3;
const EXPECTED_STAGES_PER_REGION = 6;
const EXPECTED_MAX_LEVEL = 30;
const PERMILLE_TOTAL = 1000;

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

function validateBoardImpact(
  impact: unknown,
  label: string,
  errors: string[],
): void {
  if (impact === undefined || impact === null) return;
  if (!isRecord(impact)) {
    errors.push(`${label} must be an object or null`);
    return;
  }
  if (typeof impact.shape !== 'string' || !BOARD_PATTERN_SHAPES.includes(impact.shape as never)) {
    errors.push(`${label}.shape is invalid: ${String(impact.shape)}`);
  }
  if (typeof impact.anchor !== 'string' || !BOARD_PATTERN_ANCHORS.includes(impact.anchor as never)) {
    errors.push(`${label}.anchor is invalid: ${String(impact.anchor)}`);
  }
  if (typeof impact.mode !== 'string' || !BOARD_PATTERN_MODES.includes(impact.mode as never)) {
    errors.push(`${label}.mode is invalid: ${String(impact.mode)}`);
  }
  if (typeof impact.focus_gem !== 'string' || !GEM_KINDS.includes(impact.focus_gem as never)) {
    errors.push(`${label}.focus_gem is invalid: ${String(impact.focus_gem)}`);
  }
  if (!isIntInRange(impact.radius, 1, 4)) {
    errors.push(`${label}.radius must be an integer in 1..=4`);
  }
  if (!isIntInRange(impact.count, 1, 24)) {
    errors.push(`${label}.count must be an integer in 1..=24`);
  }
  if (!isIntInRange(impact.bonus_per_gem, 0, U16_MAX)) {
    errors.push(`${label}.bonus_per_gem must be an integer in 0..=${U16_MAX}`);
  }
}

function validateUltimateRule(
  rule: unknown,
  label: string,
  errors: string[],
): void {
  if (rule === undefined || rule === null) return;
  if (!isRecord(rule) || typeof rule.kind !== 'string' || !ULTIMATE_RULE_KINDS.includes(rule.kind as never)) {
    errors.push(`${label}.kind is invalid: ${String(isRecord(rule) ? rule.kind : rule)}`);
    return;
  }
  switch (rule.kind) {
    case 'auto_pattern':
    case 'auto_gem_hunt':
    case 'select_row':
    case 'select_col':
    case 'select_zone':
      return;
    case 'inner_qi_stance':
      if (!GEM_KINDS.includes(rule.favored_gem as never)) errors.push(`${label}.favored_gem is invalid`);
      if (!GEM_KINDS.includes(rule.alt_gem as never)) errors.push(`${label}.alt_gem is invalid`);
      if (!isIntInRange(rule.stacks_needed, 3, 16)) errors.push(`${label}.stacks_needed must be in 3..=16`);
      if (!isIntInRange(rule.atk_per_gem_pm, 0, 300)) errors.push(`${label}.atk_per_gem_pm must be in 0..=300`);
      if (!isIntInRange(rule.charge_boost_pm, 1000, 2000)) errors.push(`${label}.charge_boost_pm must be in 1000..=2000`);
      if (!isIntInRange(rule.finisher_atk_pm, 1000, 4500)) errors.push(`${label}.finisher_atk_pm must be in 1000..=4500`);
      if (!isIntInRange(rule.finisher_pierce_pm, 0, 750)) errors.push(`${label}.finisher_pierce_pm must be in 0..=750`);
      if (!isIntInRange(rule.duration_turns, 1, 6)) errors.push(`${label}.duration_turns must be in 1..=6`);
      if (rule.finisher_status !== undefined && rule.finisher_status !== null) {
        validateStatusInstance(rule.finisher_status, `${label}.finisher_status`, errors);
      }
      return;
    case 'runic_gem_bounty':
      if (!GEM_KINDS.includes(rule.favored_gem as never)) errors.push(`${label}.favored_gem is invalid`);
      if (!GEM_KINDS.includes(rule.alt_gem as never)) errors.push(`${label}.alt_gem is invalid`);
      if (!isIntInRange(rule.stacks_needed, 3, 16)) errors.push(`${label}.stacks_needed must be in 3..=16`);
      if (!isIntInRange(rule.atk_per_gem_pm, 0, 300)) errors.push(`${label}.atk_per_gem_pm must be in 0..=300`);
      if (!isIntInRange(rule.shield_per_gem, 0, 200)) errors.push(`${label}.shield_per_gem must be in 0..=200`);
      if (!isIntInRange(rule.follow_up_atk_pm, 0, 1500)) errors.push(`${label}.follow_up_atk_pm must be in 0..=1500`);
      if (!isIntInRange(rule.finisher_atk_pm, 1000, 4000)) errors.push(`${label}.finisher_atk_pm must be in 1000..=4000`);
      if (!isIntInRange(rule.duration_turns, 1, 6)) errors.push(`${label}.duration_turns must be in 1..=6`);
      return;
    case 'astral_seal':
      if (!GEM_KINDS.includes(rule.favored_gem as never)) errors.push(`${label}.favored_gem is invalid`);
      if (!isIntInRange(rule.stacks_needed, 3, 16)) errors.push(`${label}.stacks_needed must be in 3..=16`);
      if (!isIntInRange(rule.amplify_per_gem_pm, 0, 400)) errors.push(`${label}.amplify_per_gem_pm must be in 0..=400`);
      if (!isIntInRange(rule.base_finisher_atk_pm, 800, 3500)) errors.push(`${label}.base_finisher_atk_pm must be in 800..=3500`);
      if (!isIntInRange(rule.finisher_pierce_pm, 0, 750)) errors.push(`${label}.finisher_pierce_pm must be in 0..=750`);
      if (!isIntInRange(rule.countdown_turns, 1, 6)) errors.push(`${label}.countdown_turns must be in 1..=6`);
      if (rule.finisher_status !== undefined && rule.finisher_status !== null) {
        validateStatusInstance(rule.finisher_status, `${label}.finisher_status`, errors);
      }
      return;
  }
}

function validateSkillModifiers(
  raw: Record<string, unknown>,
  label: string,
  errors: string[],
): void {
  validateBoardImpact(raw.board_impact, `${label}.board_impact`, errors);
  validateUltimateRule(raw.ultimate_rule, `${label}.ultimate_rule`, errors);
  if (
    raw.cinema_style !== undefined &&
    raw.cinema_style !== null &&
    (typeof raw.cinema_style !== 'string' || !ULTIMATE_CINEMA_STYLES.includes(raw.cinema_style as never))
  ) {
    errors.push(`${label}.cinema_style is invalid: ${String(raw.cinema_style)}`);
  }
  if (raw.atk_scale_pm !== undefined && raw.atk_scale_pm !== null && !isIntInRange(raw.atk_scale_pm, 0, 5000)) {
    errors.push(`${label}.atk_scale_pm must be an integer in 0..=5000`);
  }
  if (raw.armor_pierce_pm !== undefined && raw.armor_pierce_pm !== null && !isIntInRange(raw.armor_pierce_pm, 0, 1000)) {
    errors.push(`${label}.armor_pierce_pm must be an integer in 0..=1000`);
  }
  if (raw.heal_max_hp_pm !== undefined && raw.heal_max_hp_pm !== null && !isIntInRange(raw.heal_max_hp_pm, 0, 1000)) {
    errors.push(`${label}.heal_max_hp_pm must be an integer in 0..=1000`);
  }
  if (raw.bypass_shield !== undefined && raw.bypass_shield !== null && typeof raw.bypass_shield !== 'boolean') {
    errors.push(`${label}.bypass_shield must be a boolean`);
  }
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
    if (raw.pet_tier !== 's' && raw.pet_tier !== 'mega') {
      errors.push(`${label}.pet_tier must be "s" or "mega" for ultimate cards, got ${String(raw.pet_tier)}`);
    }
    if (!isNonEmptyString(raw.description)) {
      errors.push(`${label}.description must be a non-empty string`);
    }
    if (!isRecord(raw.cost)) {
      errors.push(`${label}.cost must be an object`);
    } else {
      for (const field of ['mana', 'rage', 'elemental_charge'] as const) {
        if (!isIntInRange(raw.cost[field], 0, U16_MAX)) {
          errors.push(`${label}.cost.${field} must be an integer in 0..=${U16_MAX}`);
        }
      }
      if (raw.cost.rage !== 0) {
        errors.push(`${label}.cost.rage must be 0 (rage is reserved for Rage Skills)`);
      }
      if (typeof raw.cost.mana === 'number' && raw.cost.mana <= 0) {
        errors.push(`${label}.cost.mana must be > 0 for ultimate cards`);
      }
    }
    if (!isIntInRange(raw.cooldown, 1, U8_MAX)) {
      errors.push(`${label}.cooldown must be an integer in 1..=${U8_MAX}`);
    }
    if (typeof raw.ends_turn !== 'boolean') {
      errors.push(`${label}.ends_turn must be a boolean`);
    }
    validateCardEffect(raw.effect, `${label}.effect`, errors);
    validateSkillModifiers(raw, label, errors);

    if (isNonEmptyString(raw.id) && !cardsById.has(raw.id)) {
      cardsById.set(raw.id, raw as unknown as CardCatalogEntry);
    }
  }

  return cardsById;
}

function validateSkills(
  skillsFile: unknown,
  errors: string[],
): {
  passivesById: Map<string, PassiveCatalogEntry>;
  rageSkillsById: Map<string, RageSkillCatalogEntry>;
} {
  const passivesById = new Map<string, PassiveCatalogEntry>();
  const rageSkillsById = new Map<string, RageSkillCatalogEntry>();

  if (
    !isRecord(skillsFile) ||
    skillsFile.schema_version !== 1 ||
    !Array.isArray(skillsFile.passives) ||
    !Array.isArray(skillsFile.rage_skills)
  ) {
    errors.push('skills.json must have schema_version === 1, passives array, and rage_skills array');
    return { passivesById, rageSkillsById };
  }

  for (const [index, raw] of skillsFile.passives.entries()) {
    const label = `passives[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(raw.id)) {
      errors.push(`${label}.id must be a non-empty string`);
    } else if (passivesById.has(raw.id)) {
      errors.push(`Duplicate passive id: ${raw.id}`);
    }
    if (!isNonEmptyString(raw.name)) {
      errors.push(`${label}.name must be a non-empty string`);
    }
    if (!ELEMENTS.includes(raw.element as Element)) {
      errors.push(`${label}.element is invalid: ${String(raw.element)}`);
    }
    if (!isNonEmptyString(raw.description)) {
      errors.push(`${label}.description must be a non-empty string`);
    }
    if (!isRecord(raw.effect) || typeof raw.effect.type !== 'string') {
      errors.push(`${label}.effect must be an object with a string type`);
    } else {
      switch (raw.effect.type) {
        case 'turn_start_shield':
          if (!isIntInRange(raw.effect.amount, 1, I32_MAX)) {
            errors.push(`${label}.effect.amount must be an integer in 1..=${I32_MAX}`);
          }
          break;
        case 'turn_start_resource':
          for (const field of ['mana', 'rage', 'elemental_charge'] as const) {
            if (!isIntInRange(raw.effect[field], 0, U16_MAX)) {
              errors.push(`${label}.effect.${field} must be an integer in 0..=${U16_MAX}`);
            }
          }
          break;
        case 'elemental_mastery':
          if (!isIntInRange(raw.effect.bonus_pm, 1, 1000)) {
            errors.push(`${label}.effect.bonus_pm must be an integer in 1..=1000`);
          }
          break;
        case 'damage_mitigation':
          if (!isIntInRange(raw.effect.reduction_pm, 1, 500)) {
            errors.push(`${label}.effect.reduction_pm must be an integer in 1..=500`);
          }
          break;
        case 'low_hp_fury':
          if (!isIntInRange(raw.effect.threshold_pm, 1, 1000)) {
            errors.push(`${label}.effect.threshold_pm must be an integer in 1..=1000`);
          }
          if (!isIntInRange(raw.effect.bonus_pm, 1, 1000)) {
            errors.push(`${label}.effect.bonus_pm must be an integer in 1..=1000`);
          }
          break;
        case 'on_elemental_hit_status':
          validateStatusInstance(raw.effect.status, `${label}.effect.status`, errors);
          break;
        case 'crit_mastery':
          if (!isIntInRange(raw.effect.crit_rate_pm, 0, 500)) {
            errors.push(`${label}.effect.crit_rate_pm must be an integer in 0..=500`);
          }
          if (!isIntInRange(raw.effect.crit_dmg_pm, 0, 1000)) {
            errors.push(`${label}.effect.crit_dmg_pm must be an integer in 0..=1000`);
          }
          break;
        case 'vampiric_soul':
          if (!isIntInRange(raw.effect.lifesteal_pm, 1, 500)) {
            errors.push(`${label}.effect.lifesteal_pm must be an integer in 1..=500`);
          }
          if (!isIntInRange(raw.effect.low_hp_bonus_pm, 0, 500)) {
            errors.push(`${label}.effect.low_hp_bonus_pm must be an integer in 0..=500`);
          }
          break;
        case 'bastion_reflect':
          if (!isIntInRange(raw.effect.start_shield, 0, I32_MAX)) {
            errors.push(`${label}.effect.start_shield must be an integer in 0..=${I32_MAX}`);
          }
          if (!isIntInRange(raw.effect.thorns_pm, 0, 500)) {
            errors.push(`${label}.effect.thorns_pm must be an integer in 0..=500`);
          }
          break;
        case 'arcane_harvest':
          if (!isIntInRange(raw.effect.mana_bonus, 0, U16_MAX)) {
            errors.push(`${label}.effect.mana_bonus must be an integer in 0..=${U16_MAX}`);
          }
          if (!isIntInRange(raw.effect.heal_on_cascade, 0, I32_MAX)) {
            errors.push(`${label}.effect.heal_on_cascade must be an integer in 0..=${I32_MAX}`);
          }
          break;
        default:
          errors.push(`${label}.effect.type is unsupported: ${raw.effect.type}`);
          break;
      }
    }

    if (isNonEmptyString(raw.id) && !passivesById.has(raw.id)) {
      passivesById.set(raw.id, raw as unknown as PassiveCatalogEntry);
    }
  }

  for (const [index, raw] of skillsFile.rage_skills.entries()) {
    const label = `rage_skills[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(raw.id)) {
      errors.push(`${label}.id must be a non-empty string`);
    } else if (rageSkillsById.has(raw.id)) {
      errors.push(`Duplicate rage_skill id: ${raw.id}`);
    }
    if (!isNonEmptyString(raw.name)) {
      errors.push(`${label}.name must be a non-empty string`);
    }
    if (!ELEMENTS.includes(raw.element as Element)) {
      errors.push(`${label}.element is invalid: ${String(raw.element)}`);
    }
    if (!isNonEmptyString(raw.description)) {
      errors.push(`${label}.description must be a non-empty string`);
    }
    if (!isIntInRange(raw.rage_cost, 1, U16_MAX)) {
      errors.push(`${label}.rage_cost must be an integer in 1..=${U16_MAX}`);
    }
    if (typeof raw.ends_turn !== 'boolean') {
      errors.push(`${label}.ends_turn must be a boolean`);
    }
    validateCardEffect(raw.effect, `${label}.effect`, errors);
    validateSkillModifiers(raw, label, errors);

    if (isNonEmptyString(raw.id) && !rageSkillsById.has(raw.id)) {
      rageSkillsById.set(raw.id, raw as unknown as RageSkillCatalogEntry);
    }
  }

  return { passivesById, rageSkillsById };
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

  if (petsFile.pets.length < MIN_PET_COUNT) {
    errors.push(
      `pets.json must contain at least ${MIN_PET_COUNT} pets, got ${petsFile.pets.length}`,
    );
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
    if (
      raw.native_facing !== undefined &&
      raw.native_facing !== 'left' &&
      raw.native_facing !== 'right'
    ) {
      errors.push(`${label}.native_facing must be "left" or "right"`);
    }
    if (raw.fixed_legendary !== undefined && typeof raw.fixed_legendary !== 'boolean') {
      errors.push(`${label}.fixed_legendary must be a boolean`);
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
    if (
      raw.combat_role !== undefined &&
      (typeof raw.combat_role !== 'string' || !COMBAT_ROLES.includes(raw.combat_role as never))
    ) {
      errors.push(`${label}.combat_role is invalid: ${String(raw.combat_role)}`);
    }
    for (const pmField of [
      'normal_atk_pm',
      'elemental_atk_pm',
      'skill_power_pm',
      'def_efficiency_pm',
      'heal_shield_pm',
      'mana_efficiency_pm',
      'rage_efficiency_pm',
      'board_yield_pm',
    ] as const) {
      if (raw[pmField] !== undefined && !isIntInRange(raw[pmField], 500, 2000)) {
        errors.push(`${label}.${pmField} must be an integer in 500..=2000`);
      }
    }
    if (raw.armor_pierce_pm !== undefined && !isIntInRange(raw.armor_pierce_pm, 0, 800)) {
      errors.push(`${label}.armor_pierce_pm must be an integer in 0..=800`);
    }
    if (raw.crit_rate_pm !== undefined && !isIntInRange(raw.crit_rate_pm, 0, 750)) {
      errors.push(`${label}.crit_rate_pm must be an integer in 0..=750`);
    }
    if (raw.crit_dmg_pm !== undefined && !isIntInRange(raw.crit_dmg_pm, 1000, 3000)) {
      errors.push(`${label}.crit_dmg_pm must be an integer in 1000..=3000`);
    }
    if (raw.crit_resist_pm !== undefined && !isIntInRange(raw.crit_resist_pm, 0, 750)) {
      errors.push(`${label}.crit_resist_pm must be an integer in 0..=750`);
    }
    if (raw.lifesteal_pm !== undefined && !isIntInRange(raw.lifesteal_pm, 0, 600)) {
      errors.push(`${label}.lifesteal_pm must be an integer in 0..=600`);
    }
    if (raw.thorns_pm !== undefined && !isIntInRange(raw.thorns_pm, 0, 600)) {
      errors.push(`${label}.thorns_pm must be an integer in 0..=600`);
    }

    if (isNonEmptyString(raw.id) && !petsById.has(raw.id)) {
      petsById.set(raw.id, raw as unknown as PetCatalogEntry);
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
      if (parent.fixed_legendary) {
        errors.push(`Pet "${pet.id}" cannot evolve from fixed_legendary pet "${parent.id}"`);
        break;
      }
      cursor = parent.evolves_from;
    }
  }

  const evolvablePets = [...petsById.values()].filter((pet) => !pet.fixed_legendary);
  if (evolvablePets.length < MIN_PET_COUNT || evolvablePets.length % PETS_PER_LINE !== 0) {
    errors.push(
      `pets.json evolvable pets count must be at least ${MIN_PET_COUNT} and a multiple of ${PETS_PER_LINE}, got ${evolvablePets.length}`,
    );
  }

  // Verify each evolution line: either 1 standalone fixed_legendary (s/mega) or 3 evolvable (basic -> s -> mega)
  const petsByLine = new Map<string, PetCatalogEntry[]>();
  for (const pet of petsById.values()) {
    const group = petsByLine.get(pet.evolution_line) ?? [];
    group.push(pet);
    petsByLine.set(pet.evolution_line, group);
  }

  for (const [line, linePets] of petsByLine.entries()) {
    const lineElements = new Set(linePets.map((pet) => pet.element));
    if (lineElements.size !== 1) {
      errors.push(`Evolution line "${line}" is shared across multiple elements`);
      continue;
    }
    lineToElement.set(line, linePets[0].element);

    if (linePets.some((pet) => pet.fixed_legendary)) {
      if (linePets.length !== 1) {
        errors.push(
          `Fixed-legendary line "${line}" must contain exactly 1 pet, got ${linePets.length}`,
        );
        continue;
      }
      const fixed = linePets[0];
      if (fixed.tier === 'basic') {
        errors.push(
          `Fixed-legendary pet "${fixed.id}" must have tier "s" or "mega", got "basic"`,
        );
      }
      if (fixed.evolves_from !== null) {
        errors.push(`Fixed-legendary pet "${fixed.id}" must have evolves_from === null`);
      }
      continue;
    }

    if (linePets.length !== PETS_PER_LINE) {
      errors.push(
        `Evolution line "${line}" must have exactly ${PETS_PER_LINE} pets, got ${linePets.length}`,
      );
      continue;
    }

    const byTier = new Map<PetTier, PetCatalogEntry>();
    let hasDupTier = false;
    for (const pet of linePets) {
      if (byTier.has(pet.tier)) {
        errors.push(`Evolution line "${line}" has duplicate tier "${pet.tier}"`);
        hasDupTier = true;
      } else {
        byTier.set(pet.tier, pet);
      }
    }
    if (hasDupTier) {
      continue;
    }

    const basic = byTier.get('basic');
    const stageS = byTier.get('s');
    const mega = byTier.get('mega');
    if (!basic || !stageS || !mega) {
      errors.push(`Evolution line "${line}" must contain tiers basic, s, and mega`);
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
  petsById: Map<string, PetCatalogEntry>,
  cardsById: Map<string, CardCatalogEntry>,
  passivesById: Map<string, PassiveCatalogEntry>,
  rageSkillsById: Map<string, RageSkillCatalogEntry>,
  errors: string[],
): void {
  if (
    !isRecord(loadoutsFile) ||
    loadoutsFile.schema_version !== 2 ||
    !Array.isArray(loadoutsFile.loadouts)
  ) {
    errors.push('loadouts.json must have schema_version === 2 and a loadouts array');
    return;
  }

  const seenPets = new Set<string>();
  const seenUltimates = new Set<string>();

  for (const [index, raw] of loadoutsFile.loadouts.entries()) {
    const label = `loadouts[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }

    let pet: PetCatalogEntry | undefined;
    if (!isNonEmptyString(raw.pet_id)) {
      errors.push(`${label}.pet_id must be a non-empty string`);
    } else if (seenPets.has(raw.pet_id)) {
      errors.push(`Duplicate loadout for pet_id "${raw.pet_id}"`);
    } else {
      seenPets.add(raw.pet_id);
      pet = petsById.get(raw.pet_id);
      if (!pet) {
        errors.push(`${label}.pet_id references unknown pet "${raw.pet_id}"`);
      }
    }

    if (!ELEMENTS.includes(raw.element as Element)) {
      errors.push(`${label}.element is invalid: ${String(raw.element)}`);
    } else if (pet && pet.element !== raw.element) {
      errors.push(
        `${label}.element ("${String(raw.element)}") does not match pet "${pet.id}" ("${pet.element}")`,
      );
    }

    if (!isNonEmptyString(raw.passive_id)) {
      errors.push(`${label}.passive_id must be a non-empty string`);
    } else {
      const passive = passivesById.get(raw.passive_id);
      if (!passive) {
        errors.push(`${label}.passive_id references unknown passive "${raw.passive_id}"`);
      } else if (pet && passive.element !== pet.element) {
        errors.push(
          `${label}.passive_id ("${passive.id}") element "${passive.element}" does not match pet "${pet.id}" ("${pet.element}")`,
        );
      }
    }

    if (!isNonEmptyString(raw.rage_skill_id)) {
      errors.push(`${label}.rage_skill_id must be a non-empty string`);
    } else {
      const rageSkill = rageSkillsById.get(raw.rage_skill_id);
      if (!rageSkill) {
        errors.push(`${label}.rage_skill_id references unknown rage_skill "${raw.rage_skill_id}"`);
      } else if (pet && rageSkill.element !== pet.element) {
        errors.push(
          `${label}.rage_skill_id ("${rageSkill.id}") element "${rageSkill.element}" does not match pet "${pet.id}" ("${pet.element}")`,
        );
      }
    }

    if (pet?.tier === 'basic') {
      if (raw.ultimate_card_id !== null) {
        errors.push(
          `${label}.ultimate_card_id must be null for basic pet "${pet.id}", got "${String(raw.ultimate_card_id)}"`,
        );
      }
    } else if (raw.ultimate_card_id !== null) {
      if (!isNonEmptyString(raw.ultimate_card_id)) {
        errors.push(`${label}.ultimate_card_id must be a non-empty string for S/Mega pets`);
      } else {
        if (seenUltimates.has(raw.ultimate_card_id)) {
          errors.push(`Duplicate ultimate_card_id assignment: "${raw.ultimate_card_id}"`);
        } else {
          seenUltimates.add(raw.ultimate_card_id);
        }
        const card = cardsById.get(raw.ultimate_card_id);
        if (!card) {
          errors.push(`${label}.ultimate_card_id references unknown card "${raw.ultimate_card_id}"`);
        } else if (pet) {
          if (card.element !== null && card.element !== pet.element) {
            errors.push(
              `${label}.ultimate_card_id ("${card.id}") element "${card.element}" does not match pet "${pet.id}" ("${pet.element}")`,
            );
          }
          if (card.pet_tier !== pet.tier) {
            errors.push(
              `${label}.ultimate_card_id ("${card.id}") pet_tier "${card.pet_tier}" does not match pet "${pet.id}" ("${pet.tier}")`,
            );
          }
        }
      }
    } else if (pet) {
      errors.push(`${label}.ultimate_card_id is required for non-basic pet "${pet.id}" (tier "${pet.tier}")`);
    }
  }

  for (const pet of petsById.values()) {
    if (!seenPets.has(pet.id)) {
      errors.push(`Missing loadout for pet "${pet.id}"`);
    }
  }
}

function validateCampaigns(
  campaignsFile: unknown,
  petsById: Map<string, PetCatalogEntry>,
  maxLevel: number,
  errors: string[],
): void {
  if (
    !isRecord(campaignsFile) ||
    campaignsFile.schema_version !== 1 ||
    !Array.isArray(campaignsFile.regions) ||
    !Array.isArray(campaignsFile.stages)
  ) {
    errors.push('campaigns.json must have schema_version === 1, regions array, and stages array');
    return;
  }

  const regionCount = campaignsFile.regions.length;
  if (regionCount < MIN_REGION_COUNT) {
    errors.push(
      `campaigns.json must define at least ${MIN_REGION_COUNT} regions, got ${regionCount}`,
    );
  }
  const expectedStageCount = Math.max(MIN_REGION_COUNT, regionCount) * EXPECTED_STAGES_PER_REGION;
  if (campaignsFile.stages.length !== expectedStageCount) {
    errors.push(
      `campaigns.json must define exactly ${expectedStageCount} stages, got ${campaignsFile.stages.length}`,
    );
  }

  const regionIds = new Set<string>();
  const regionOrders = new Set<number>();
  const maxRegionOrder = Math.max(MIN_REGION_COUNT, regionCount);

  for (const [index, raw] of campaignsFile.regions.entries()) {
    const label = `regions[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (!isNonEmptyString(raw.id)) {
      errors.push(`${label}.id must be a non-empty string`);
    } else if (regionIds.has(raw.id)) {
      errors.push(`Duplicate region id "${raw.id}"`);
    } else {
      regionIds.add(raw.id);
    }

    if (!isIntInRange(raw.order, 1, maxRegionOrder)) {
      errors.push(`${label}.order must be an integer in 1..=${maxRegionOrder}`);
    } else if (regionOrders.has(raw.order)) {
      errors.push(`Duplicate region order ${raw.order}`);
    } else {
      regionOrders.add(raw.order);
    }

    if (!isNonEmptyString(raw.name)) {
      errors.push(`${label}.name must be a non-empty string`);
    }
    if (!isNonEmptyString(raw.description)) {
      errors.push(`${label}.description must be a non-empty string`);
    }
    if (!PET_TIERS.includes(raw.recommended_tier as PetTier)) {
      errors.push(`${label}.recommended_tier is invalid: ${String(raw.recommended_tier)}`);
    }
  }

  const stagesById = new Map<string, { unlockAfter: string | null; label: string }>();
  const regionOrdersSeen = new Map<string, Set<number>>();
  const regionKindsCount = new Map<string, { pet: number; boss: number }>();
  let totalBossCount = 0;

  for (const [index, raw] of campaignsFile.stages.entries()) {
    const label = `stages[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }

    if (!isNonEmptyString(raw.id)) {
      errors.push(`${label}.id must be a non-empty string`);
    } else if (stagesById.has(raw.id)) {
      errors.push(`Duplicate stage id "${raw.id}"`);
    }

    if (!isNonEmptyString(raw.region_id) || !regionIds.has(raw.region_id)) {
      errors.push(`${label}.region_id references unknown region "${String(raw.region_id)}"`);
    } else {
      const orders = regionOrdersSeen.get(raw.region_id) ?? new Set<number>();
      if (!isIntInRange(raw.order, 1, EXPECTED_STAGES_PER_REGION)) {
        errors.push(`${label}.order must be an integer in 1..=${EXPECTED_STAGES_PER_REGION}`);
      } else if (orders.has(raw.order)) {
        errors.push(`Region "${raw.region_id}" has duplicate stage order ${raw.order}`);
      } else {
        orders.add(raw.order);
        regionOrdersSeen.set(raw.region_id, orders);
      }

      const kinds = regionKindsCount.get(raw.region_id) ?? { pet: 0, boss: 0 };
      if (raw.stage_kind === 'pet') {
        kinds.pet += 1;
      } else if (raw.stage_kind === 'boss') {
        kinds.boss += 1;
      }
      regionKindsCount.set(raw.region_id, kinds);
    }

    if (!isNonEmptyString(raw.name)) {
      errors.push(`${label}.name must be a non-empty string`);
    }

    if (!STAGE_KINDS.includes(raw.stage_kind as StageKind)) {
      errors.push(`${label}.stage_kind is invalid: ${String(raw.stage_kind)}`);
    } else if (raw.stage_kind === 'boss') {
      totalBossCount += 1;
    }

    if (!isNonEmptyString(raw.enemy_pet_id) || !petsById.has(raw.enemy_pet_id)) {
      errors.push(`${label}.enemy_pet_id references unknown pet "${String(raw.enemy_pet_id)}"`);
    }
    if (!isNonEmptyString(raw.milestone_pet_id) || !petsById.has(raw.milestone_pet_id)) {
      errors.push(
        `${label}.milestone_pet_id references unknown pet "${String(raw.milestone_pet_id)}"`,
      );
    }

    if (!isIntInRange(raw.enemy_level, 1, maxLevel)) {
      errors.push(`${label}.enemy_level must be an integer in 1..=${maxLevel}`);
    }
    if (!isIntInRange(raw.required_wins, 1, U8_MAX)) {
      errors.push(`${label}.required_wins must be an integer in 1..=${U8_MAX}`);
    }

    if (raw.unlock_after_stage_id !== null && !isNonEmptyString(raw.unlock_after_stage_id)) {
      errors.push(`${label}.unlock_after_stage_id must be null or a non-empty string`);
    } else if (isNonEmptyString(raw.id) && !stagesById.has(raw.id)) {
      stagesById.set(raw.id, {
        unlockAfter: raw.unlock_after_stage_id as string | null,
        label,
      });
    }

    if (!isRecord(raw.per_win_rewards)) {
      errors.push(`${label}.per_win_rewards must be an object`);
      continue;
    }

    const rewards = raw.per_win_rewards;
    for (const field of ['beri', 'exp', 'spirit_essence', 'guardian_soul'] as const) {
      if (!isIntInRange(rewards[field], 0, I32_MAX)) {
        errors.push(`${label}.per_win_rewards.${field} must be an integer in 0..=${I32_MAX}`);
      }
    }

    if (!isRecord(rewards.element_stones)) {
      errors.push(`${label}.per_win_rewards.element_stones must be an object`);
    } else {
      if (!ELEMENTS.includes(rewards.element_stones.element as Element)) {
        errors.push(
          `${label}.per_win_rewards.element_stones.element is invalid: ${String(rewards.element_stones.element)}`,
        );
      }
      if (!isIntInRange(rewards.element_stones.amount, 0, I32_MAX)) {
        errors.push(
          `${label}.per_win_rewards.element_stones.amount must be an integer in 0..=${I32_MAX}`,
        );
      }
    }

    if (!isRecord(rewards.capture_orbs)) {
      errors.push(`${label}.per_win_rewards.capture_orbs must be an object`);
    } else {
      for (const orbKey of ['tier1', 'tier2', 'tier3'] as const) {
        if (!isIntInRange(rewards.capture_orbs[orbKey], 0, I32_MAX)) {
          errors.push(
            `${label}.per_win_rewards.capture_orbs.${orbKey} must be an integer in 0..=${I32_MAX}`,
          );
        }
      }
    }
  }

  const expectedBossCount = Math.max(MIN_REGION_COUNT, regionCount);
  if (totalBossCount !== expectedBossCount) {
    errors.push(
      `campaigns.json must contain exactly ${expectedBossCount} boss stages, got ${totalBossCount}`,
    );
  }

  for (const regionId of regionIds) {
    const kinds = regionKindsCount.get(regionId) ?? { pet: 0, boss: 0 };
    if (kinds.pet !== 5 || kinds.boss !== 1) {
      errors.push(
        `Region "${regionId}" must contain exactly 5 pet stages and 1 boss stage, got ${kinds.pet} pet / ${kinds.boss} boss`,
      );
    }
  }

  // Validate unlock_after_stage_id references and ensure DAG has no cycles
  for (const [stageId, info] of stagesById.entries()) {
    if (info.unlockAfter !== null && !stagesById.has(info.unlockAfter)) {
      errors.push(
        `Stage "${stageId}" unlock_after_stage_id references unknown stage "${info.unlockAfter}"`,
      );
    }
  }

  const visitState = new Map<string, 'visiting' | 'visited'>();
  for (const startId of stagesById.keys()) {
    let cursor: string | null = startId;
    const chain = new Set<string>();
    while (cursor !== null) {
      const state = visitState.get(cursor);
      if (state === 'visited') {
        break;
      }
      if (state === 'visiting' || chain.has(cursor)) {
        errors.push(`Stage unlock cycle detected involving "${cursor}"`);
        break;
      }
      chain.add(cursor);
      visitState.set(cursor, 'visiting');
      cursor = stagesById.get(cursor)?.unlockAfter ?? null;
    }
    for (const id of chain) {
      visitState.set(id, 'visited');
    }
  }
}

function validateProgression(progressionFile: unknown, errors: string[]): number {
  if (!isRecord(progressionFile) || progressionFile.schema_version !== 1) {
    errors.push('progression.json must have schema_version === 1');
    return EXPECTED_MAX_LEVEL;
  }

  const maxLevel = progressionFile.max_level;
  if (!isIntInRange(maxLevel, 2, 100) || maxLevel !== EXPECTED_MAX_LEVEL) {
    errors.push(
      `progression.json max_level must be integer ${EXPECTED_MAX_LEVEL}, got ${String(maxLevel)}`,
    );
  }
  const effectiveMaxLevel = typeof maxLevel === 'number' && Number.isInteger(maxLevel) ? maxLevel : EXPECTED_MAX_LEVEL;

  if (!Array.isArray(progressionFile.levels) || progressionFile.levels.length !== effectiveMaxLevel) {
    errors.push(
      `progression.json levels must contain exactly ${effectiveMaxLevel} entries`,
    );
  } else {
    let prevHp = -1;
    let prevAtk = -1;
    let prevDef = -1;
    let prevSpd = -1;

    for (const [index, raw] of progressionFile.levels.entries()) {
      const label = `levels[${index}]`;
      const expectedLevel = index + 1;
      if (!isRecord(raw)) {
        errors.push(`${label} must be an object`);
        continue;
      }
      if (raw.level !== expectedLevel) {
        errors.push(`${label}.level must equal ${expectedLevel}, got ${String(raw.level)}`);
      }
      if (expectedLevel < effectiveMaxLevel) {
        if (!isIntInRange(raw.exp_to_next, 1, I32_MAX)) {
          errors.push(`${label}.exp_to_next must be a positive integer`);
        }
        if (!isIntInRange(raw.beri_to_next, 1, I32_MAX)) {
          errors.push(`${label}.beri_to_next must be a positive integer`);
        }
      } else {
        if (raw.exp_to_next !== 0 || raw.beri_to_next !== 0) {
          errors.push(`${label} (max level) must have exp_to_next === 0 and beri_to_next === 0`);
        }
      }

      for (const bonusKey of ['hp_bonus_pm', 'atk_bonus_pm', 'def_bonus_pm', 'speed_bonus_pm'] as const) {
        if (!isIntInRange(raw[bonusKey], 0, U16_MAX)) {
          errors.push(`${label}.${bonusKey} must be an integer in 0..=${U16_MAX}`);
        }
      }

      if (typeof raw.hp_bonus_pm === 'number' && raw.hp_bonus_pm < prevHp) {
        errors.push(`${label}.hp_bonus_pm must not decrease across levels`);
      }
      if (typeof raw.atk_bonus_pm === 'number' && raw.atk_bonus_pm < prevAtk) {
        errors.push(`${label}.atk_bonus_pm must not decrease across levels`);
      }
      if (typeof raw.def_bonus_pm === 'number' && raw.def_bonus_pm < prevDef) {
        errors.push(`${label}.def_bonus_pm must not decrease across levels`);
      }
      if (typeof raw.speed_bonus_pm === 'number' && raw.speed_bonus_pm < prevSpd) {
        errors.push(`${label}.speed_bonus_pm must not decrease across levels`);
      }
      prevHp = Number(raw.hp_bonus_pm ?? prevHp);
      prevAtk = Number(raw.atk_bonus_pm ?? prevAtk);
      prevDef = Number(raw.def_bonus_pm ?? prevDef);
      prevSpd = Number(raw.speed_bonus_pm ?? prevSpd);
    }
  }

  if (!Array.isArray(progressionFile.evolutions)) {
    errors.push('progression.json evolutions must be an array');
  } else {
    const seenPairs = new Set<string>();
    for (const [index, raw] of progressionFile.evolutions.entries()) {
      const label = `evolutions[${index}]`;
      if (!isRecord(raw)) {
        errors.push(`${label} must be an object`);
        continue;
      }
      const pair = `${String(raw.from_tier)}->${String(raw.to_tier)}`;
      if (pair !== 'basic->s' && pair !== 's->mega') {
        errors.push(`${label} must evolve basic->s or s->mega, got "${pair}"`);
      } else if (seenPairs.has(pair)) {
        errors.push(`Duplicate evolution recipe "${pair}"`);
      } else {
        seenPairs.add(pair);
      }

      if (!isIntInRange(raw.min_pet_level, 1, effectiveMaxLevel)) {
        errors.push(`${label}.min_pet_level must be an integer in 1..=${effectiveMaxLevel}`);
      }
      for (const costField of [
        'element_stones',
        'spirit_essence',
        'guardian_soul',
        'pet_shards',
        'beri_cost',
      ] as const) {
        if (!isIntInRange(raw[costField], 0, I32_MAX)) {
          errors.push(`${label}.${costField} must be an integer in 0..=${I32_MAX}`);
        }
      }
    }
    if (!seenPairs.has('basic->s') || !seenPairs.has('s->mega')) {
      errors.push('progression.json evolutions must cover both basic->s and s->mega');
    }
  }

  if (!isRecord(progressionFile.duplicate_shard_conversion)) {
    errors.push('progression.json duplicate_shard_conversion must be an object');
  } else {
    for (const tier of PET_TIERS) {
      if (!isIntInRange(progressionFile.duplicate_shard_conversion[tier], 1, U16_MAX)) {
        errors.push(
          `progression.json duplicate_shard_conversion.${tier} must be a positive integer`,
        );
      }
    }
  }

  if (!Array.isArray(progressionFile.capture_orbs) || progressionFile.capture_orbs.length !== 3) {
    errors.push('progression.json capture_orbs must define exactly 3 tiers (1, 2, 3)');
  } else {
    const seenOrbTiers = new Set<number>();
    const seenOrbIds = new Set<string>();
    for (const [index, raw] of progressionFile.capture_orbs.entries()) {
      const label = `capture_orbs[${index}]`;
      if (!isRecord(raw)) {
        errors.push(`${label} must be an object`);
        continue;
      }
      if (!isIntInRange(raw.tier, 1, 3)) {
        errors.push(`${label}.tier must be integer 1, 2, or 3`);
      } else if (seenOrbTiers.has(raw.tier)) {
        errors.push(`Duplicate capture orb tier ${raw.tier}`);
      } else {
        seenOrbTiers.add(raw.tier);
      }

      if (!isNonEmptyString(raw.id)) {
        errors.push(`${label}.id must be a non-empty string`);
      } else if (seenOrbIds.has(raw.id)) {
        errors.push(`Duplicate capture orb id "${raw.id}"`);
      } else {
        seenOrbIds.add(raw.id);
      }

      if (!isNonEmptyString(raw.name)) {
        errors.push(`${label}.name must be a non-empty string`);
      }
      if (!isIntInRange(raw.beri_open_cost, 0, I32_MAX)) {
        errors.push(`${label}.beri_open_cost must be an integer in 0..=${I32_MAX}`);
      }

      if (!Array.isArray(raw.drop_table) || raw.drop_table.length === 0) {
        errors.push(`${label}.drop_table must be a non-empty array`);
        continue;
      }

      let totalWeight = 0;
      for (const [dropIdx, drop] of raw.drop_table.entries()) {
        const dropLabel = `${label}.drop_table[${dropIdx}]`;
        if (!isRecord(drop)) {
          errors.push(`${dropLabel} must be an object`);
          continue;
        }
        if (!ORB_REWARD_KINDS.includes(drop.reward_kind as OrbRewardKind)) {
          errors.push(`${dropLabel}.reward_kind is invalid: ${String(drop.reward_kind)}`);
        }
        const needsPetTier = drop.reward_kind === 'pet' || drop.reward_kind === 'pet_shard';
        if (needsPetTier) {
          if (!PET_TIERS.includes(drop.pet_tier as PetTier)) {
            errors.push(`${dropLabel}.pet_tier must be basic|s|mega for "${String(drop.reward_kind)}"`);
          }
        } else if (drop.pet_tier !== null) {
          errors.push(`${dropLabel}.pet_tier must be null for "${String(drop.reward_kind)}"`);
        }

        if (!isIntInRange(drop.amount, 1, I32_MAX)) {
          errors.push(`${dropLabel}.amount must be a positive integer`);
        }
        if (!isIntInRange(drop.weight_pm, 1, PERMILLE_TOTAL)) {
          errors.push(`${dropLabel}.weight_pm must be an integer in 1..=${PERMILLE_TOTAL}`);
        } else {
          totalWeight += drop.weight_pm;
        }
        if (!isNonEmptyString(drop.label)) {
          errors.push(`${dropLabel}.label must be a non-empty string`);
        }
      }

      if (totalWeight !== PERMILLE_TOTAL) {
        errors.push(
          `${label}.drop_table weights must sum to ${PERMILLE_TOTAL}, got ${totalWeight}`,
        );
      }
    }
  }

  return effectiveMaxLevel;
}

export function validateCatalog(bundle: CatalogBundle | unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(bundle)) {
    return { valid: false, errors: ['Catalog bundle must be an object'] };
  }

  const cardsById = validateCards(bundle.cardsFile, errors);
  const { passivesById, rageSkillsById } = validateSkills(bundle.skillsFile, errors);
  const { petsById } = validatePets(bundle.petsFile, errors);
  if (isRecord(bundle.cardsFile) && Array.isArray(bundle.cardsFile.cards) && isRecord(bundle.petsFile) && Array.isArray(bundle.petsFile.pets)) {
    const expectedCards = bundle.petsFile.pets.filter(
      (pet) => isRecord(pet) && (pet.tier === 's' || pet.tier === 'mega'),
    ).length;
    if (bundle.cardsFile.cards.length !== expectedCards) {
      errors.push(
        `cards.json must contain exactly ${expectedCards} ultimate cards (for S and Mega pets), got ${bundle.cardsFile.cards.length}`,
      );
    }
  }
  validateLoadouts(bundle.loadoutsFile, petsById, cardsById, passivesById, rageSkillsById, errors);
  const maxLevel = validateProgression(bundle.progressionFile, errors);
  validateCampaigns(bundle.campaignsFile, petsById, maxLevel, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function validateSafeText(value: unknown, label: string, errors: string[]): void {
  if (!isNonEmptyString(value)) {
    errors.push(`${label} must be a non-empty string`);
    return;
  }
  if (value.includes('<')) {
    errors.push(`${label} must not contain "<"`);
  }
}

function validateHexColor(value: unknown, label: string, errors: string[]): void {
  if (typeof value !== 'string' || !HEX_COLOR_RE.test(value)) {
    errors.push(`${label} must be a #RRGGBB hex color, got ${String(value)}`);
  }
}

function validateNormAnchor(value: unknown, label: string, errors: string[]): void {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !isFiniteInRange(value[0], 0, 1) ||
    !isFiniteInRange(value[1], 0, 1)
  ) {
    errors.push(`${label} must be a [x, y] pair in 0..1`);
  }
}

function validateTierActionSpec(value: unknown, label: string, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (typeof value.motif !== 'string' || !WEAPON_PROP_MOTIFS.includes(value.motif as never)) {
    errors.push(`${label}.motif is invalid: ${String(value.motif)}`);
  }
  if (
    typeof value.trajectory !== 'string' ||
    !TRAJECTORY_PATTERNS.includes(value.trajectory as never)
  ) {
    errors.push(`${label}.trajectory is invalid: ${String(value.trajectory)}`);
  }
  validateHexColor(value.primaryColor, `${label}.primaryColor`, errors);
  validateHexColor(value.secondaryColor, `${label}.secondaryColor`, errors);
  validateHexColor(value.coreColor, `${label}.coreColor`, errors);
  if (!isFiniteInRange(value.salvoCount, 1, 24)) {
    errors.push(`${label}.salvoCount must be in 1..24`);
  }
  if (!isFiniteInRange(value.scaleMul, 0.25, 4.0)) {
    errors.push(`${label}.scaleMul must be in 0.25..4.0`);
  }
  if (!isFiniteInRange(value.spinSpeed, -30, 30)) {
    errors.push(`${label}.spinSpeed must be in -30..30`);
  }
}

export function validateBespokeChoreography(
  file: unknown,
  pets?: readonly PetCatalogEntry[] | PetsFile,
  options?: {
    requireFullCoverage?: boolean;
    cards?: readonly CardCatalogEntry[] | CardsFile;
    loadouts?: LoadoutsFile | readonly { pet_id: string; ultimate_card_id: string | null }[];
  },
): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(file) || file.schema_version !== '1.0.0' || !Array.isArray(file.entries)) {
    return {
      valid: false,
      errors: ['bespoke-choreography.json must have schema_version === "1.0.0" and an entries array'],
    };
  }

  const petList: readonly PetCatalogEntry[] | undefined = Array.isArray(pets)
    ? pets
    : isRecord(pets) && Array.isArray(pets.pets)
      ? (pets.pets as PetCatalogEntry[])
      : undefined;
  const petsById = new Map<string, PetCatalogEntry>();
  if (petList) {
    for (const pet of petList) petsById.set(pet.id, pet);
  }

  const cardList: readonly CardCatalogEntry[] | undefined = Array.isArray(options?.cards)
    ? options.cards
    : isRecord(options?.cards) && Array.isArray(options.cards.cards)
      ? (options.cards.cards as CardCatalogEntry[])
      : undefined;
  const cardsById = new Map<string, CardCatalogEntry>();
  if (cardList) {
    for (const card of cardList) cardsById.set(card.id, card);
  }
  const loadoutList = Array.isArray(options?.loadouts)
    ? options.loadouts
    : isRecord(options?.loadouts) && Array.isArray(options.loadouts.loadouts)
      ? (options.loadouts.loadouts as readonly { pet_id: string; ultimate_card_id: string | null }[])
      : undefined;
  const ultimateCardByPetId = new Map<string, CardCatalogEntry>();
  if (loadoutList && cardsById.size > 0) {
    for (const l of loadoutList) {
      if (l.ultimate_card_id) {
        const card = cardsById.get(l.ultimate_card_id);
        if (card) ultimateCardByPetId.set(l.pet_id, card);
      }
    }
  } else if (cardList) {
    for (const card of cardList) {
      if (card.owner_pet_id) ultimateCardByPetId.set(card.owner_pet_id, card);
    }
  }

  const isDefensiveGuardUltimate = (pet: PetCatalogEntry | undefined): boolean => {
    if (!pet) return false;
    const assignedCard = ultimateCardByPetId.get(pet.id);
    if (assignedCard && assignedCard.effect?.type === 'guard_buff' && !assignedCard.ultimate_rule) {
      return true;
    }
    return Boolean(pet.studio_key);
  };

  const seenPetIds = new Set<string>();

  for (const [idx, raw] of file.entries.entries()) {
    const label = `entries[${idx}]`;
    if (!isRecord(raw)) {
      errors.push(`${label} must be an object`);
      continue;
    }

    const petId = raw.petId;
    if (!isNonEmptyString(petId)) {
      errors.push(`${label}.petId must be a non-empty string`);
    } else if (seenPetIds.has(petId)) {
      errors.push(`Duplicate bespoke entry for petId "${petId}"`);
    } else {
      seenPetIds.add(petId);
      if (petList && !petsById.has(petId)) {
        errors.push(`${label}.petId "${petId}" is not in pets.json`);
      }
    }

    const entryTag = isNonEmptyString(petId) ? `${label}(${petId})` : label;
    validateSafeText(raw.evolutionLine, `${entryTag}.evolutionLine`, errors);
    if (!isIntInRange(raw.formIndex, 1, 5)) {
      errors.push(`${entryTag}.formIndex must be an integer in 1..=5`);
    }
    validateSafeText(raw.visualAudit, `${entryTag}.visualAudit`, errors);

    // 1. Rig validation
    if (!isRecord(raw.rig)) {
      errors.push(`${entryTag}.rig must be an object`);
    } else {
      const r = raw.rig;
      if (typeof r.stance !== 'string' || !BESPOKE_STANCES.includes(r.stance as never)) {
        errors.push(`${entryTag}.rig.stance is invalid: ${String(r.stance)}`);
      }
      if (
        typeof r.facingInArt !== 'string' ||
        !BESPOKE_ART_FACINGS.includes(r.facingInArt as never)
      ) {
        errors.push(`${entryTag}.rig.facingInArt is invalid: ${String(r.facingInArt)}`);
      }
      validateNormAnchor(r.headAnchor, `${entryTag}.rig.headAnchor`, errors);
      validateNormAnchor(r.chestCore, `${entryTag}.rig.chestCore`, errors);
      validateNormAnchor(r.weaponGrip, `${entryTag}.rig.weaponGrip`, errors);
      validateNormAnchor(r.weaponTip, `${entryTag}.rig.weaponTip`, errors);
      validateNormAnchor(r.castEmitter, `${entryTag}.rig.castEmitter`, errors);
      if (r.tailTip !== undefined && r.tailTip !== null) {
        validateNormAnchor(r.tailTip, `${entryTag}.rig.tailTip`, errors);
      }
      if (r.wingLeftTip !== undefined && r.wingLeftTip !== null) {
        validateNormAnchor(r.wingLeftTip, `${entryTag}.rig.wingLeftTip`, errors);
      }
      if (r.wingRightTip !== undefined && r.wingRightTip !== null) {
        validateNormAnchor(r.wingRightTip, `${entryTag}.rig.wingRightTip`, errors);
      }
      if (r.detachedParts !== undefined && r.detachedParts !== null) {
        if (!Array.isArray(r.detachedParts)) {
          errors.push(`${entryTag}.rig.detachedParts must be an array`);
        } else {
          for (const [pIdx, part] of r.detachedParts.entries()) {
            const pLabel = `${entryTag}.rig.detachedParts[${pIdx}]`;
            if (!isRecord(part)) {
              errors.push(`${pLabel} must be an object`);
              continue;
            }
            validateSafeText(part.id, `${pLabel}.id`, errors);
            if (
              !Array.isArray(part.box) ||
              part.box.length !== 4 ||
              !isFiniteInRange(part.box[0], 0, 1) ||
              !isFiniteInRange(part.box[1], 0, 1) ||
              !isFiniteInRange(part.box[2], 0, 1) ||
              !isFiniteInRange(part.box[3], 0, 1) ||
              part.box[0] >= part.box[2] ||
              part.box[1] >= part.box[3]
            ) {
              errors.push(`${pLabel}.box must be [x0, y0, x1, y1] in 0..1 with x0 < x1 and y0 < y1`);
            }
            validateNormAnchor(part.anchor, `${pLabel}.anchor`, errors);
            if (
              typeof part.behavior !== 'string' ||
              !DETACHED_PART_BEHAVIORS.includes(part.behavior as never)
            ) {
              errors.push(`${pLabel}.behavior is invalid: ${String(part.behavior)}`);
            }
            if (
              part.phaseOffset !== undefined &&
              part.phaseOffset !== null &&
              !isFiniteInRange(part.phaseOffset, -100, 100)
            ) {
              errors.push(`${pLabel}.phaseOffset must be a finite number`);
            }
          }
        }
      }
      if (!isFiniteInRange(r.idleHoverPx, 0, 64)) {
        errors.push(`${entryTag}.rig.idleHoverPx must be in 0..64`);
      }
      if (!isFiniteInRange(r.idleBreathHz, 0.1, 6)) {
        errors.push(`${entryTag}.rig.idleBreathHz must be in 0.1..6`);
      }
      if (!isFiniteInRange(r.windupLeanDeg, -60, 60)) {
        errors.push(`${entryTag}.rig.windupLeanDeg must be in -60..60`);
      }
      if (!isFiniteInRange(r.strikeArcDeg, -180, 180)) {
        errors.push(`${entryTag}.rig.strikeArcDeg must be in -180..180`);
      }
      if (!isFiniteInRange(r.leapHeightPx, 0, 160)) {
        errors.push(`${entryTag}.rig.leapHeightPx must be in 0..160`);
      }
      if (!isFiniteInRange(r.dashGapPx, 40, 480)) {
        errors.push(`${entryTag}.rig.dashGapPx must be in 40..480`);
      }
      if (!isFiniteInRange(r.weaponSpinDeg, -720, 720)) {
        errors.push(`${entryTag}.rig.weaponSpinDeg must be in -720..720`);
      }
    }

    // 2. VFX validation
    const catalogPet = isNonEmptyString(petId) ? petsById.get(petId) : undefined;
    if (!isRecord(raw.vfx)) {
      errors.push(`${entryTag}.vfx must be an object`);
    } else {
      validateTierActionSpec(raw.vfx.basic, `${entryTag}.vfx.basic`, errors);
      validateTierActionSpec(raw.vfx.elemental, `${entryTag}.vfx.elemental`, errors);
      validateTierActionSpec(raw.vfx.rage, `${entryTag}.vfx.rage`, errors);
      if (raw.vfx.ultimate !== null) {
        if (catalogPet?.tier === 'basic') {
          errors.push(`${entryTag}.vfx.ultimate must be null for basic-tier pet`);
        }
        validateTierActionSpec(raw.vfx.ultimate, `${entryTag}.vfx.ultimate`, errors);
        if (isRecord(raw.vfx.ultimate)) {
          validateHexColor(
            raw.vfx.ultimate.skyBackdropTint,
            `${entryTag}.vfx.ultimate.skyBackdropTint`,
            errors,
          );
          if (
            typeof raw.vfx.ultimate.atmosphereKind !== 'string' ||
            !ATMOSPHERE_KINDS.includes(raw.vfx.ultimate.atmosphereKind as never)
          ) {
            errors.push(
              `${entryTag}.vfx.ultimate.atmosphereKind is invalid: ${String(raw.vfx.ultimate.atmosphereKind)}`,
            );
          }
          if (
            typeof raw.vfx.ultimate.climaxMotif !== 'string' ||
            !WEAPON_PROP_MOTIFS.includes(raw.vfx.ultimate.climaxMotif as never)
          ) {
            errors.push(
              `${entryTag}.vfx.ultimate.climaxMotif is invalid: ${String(raw.vfx.ultimate.climaxMotif)}`,
            );
          }
          if (!isFiniteInRange(raw.vfx.ultimate.quakeMul, 0.5, 4.0)) {
            errors.push(`${entryTag}.vfx.ultimate.quakeMul must be in 0.5..4.0`);
          }
        }
      } else if (
        catalogPet &&
        (catalogPet.tier === 's' || catalogPet.tier === 'mega') &&
        !isDefensiveGuardUltimate(catalogPet)
      ) {
        errors.push(`${entryTag}.vfx.ultimate must not be null for ${catalogPet.tier}-tier pet`);
      }
    }

    // 3. Gameplay validation
    if (!isRecord(raw.gameplay)) {
      errors.push(`${entryTag}.gameplay must be an object`);
    } else {
      const g = raw.gameplay;
      validateSafeText(g.passiveNameVi, `${entryTag}.gameplay.passiveNameVi`, errors);
      validateSafeText(g.passiveDescVi, `${entryTag}.gameplay.passiveDescVi`, errors);
      validateSafeText(g.rageNameVi, `${entryTag}.gameplay.rageNameVi`, errors);
      validateSafeText(g.rageDescVi, `${entryTag}.gameplay.rageDescVi`, errors);
      if (
        typeof g.rageBoardShape !== 'string' ||
        !BOARD_PATTERN_SHAPES.includes(g.rageBoardShape as never)
      ) {
        errors.push(`${entryTag}.gameplay.rageBoardShape is invalid: ${String(g.rageBoardShape)}`);
      }
      if (typeof g.rageFocusGem !== 'string' || !GEM_KINDS.includes(g.rageFocusGem as never)) {
        errors.push(`${entryTag}.gameplay.rageFocusGem is invalid: ${String(g.rageFocusGem)}`);
      }

      if (g.ultimateCard !== null) {
        if (catalogPet?.tier === 'basic') {
          errors.push(`${entryTag}.gameplay.ultimateCard must be null for basic-tier pet`);
        }
        if (!isRecord(g.ultimateCard)) {
          errors.push(`${entryTag}.gameplay.ultimateCard must be an object or null`);
        } else {
          const u = g.ultimateCard;
          validateSafeText(u.nameVi, `${entryTag}.gameplay.ultimateCard.nameVi`, errors);
          validateSafeText(u.descVi, `${entryTag}.gameplay.ultimateCard.descVi`, errors);
          if (typeof u.ruleKind !== 'string' || !ULTIMATE_RULE_KINDS.includes(u.ruleKind as never)) {
            errors.push(`${entryTag}.gameplay.ultimateCard.ruleKind is invalid: ${String(u.ruleKind)}`);
          }
          if (typeof u.favoredGem !== 'string' || !GEM_KINDS.includes(u.favoredGem as never)) {
            errors.push(`${entryTag}.gameplay.ultimateCard.favoredGem is invalid: ${String(u.favoredGem)}`);
          }
          if (
            u.altGem !== undefined &&
            u.altGem !== null &&
            (typeof u.altGem !== 'string' || !GEM_KINDS.includes(u.altGem as never))
          ) {
            errors.push(`${entryTag}.gameplay.ultimateCard.altGem is invalid: ${String(u.altGem)}`);
          }
          if (
            u.boardShape !== undefined &&
            u.boardShape !== null &&
            (typeof u.boardShape !== 'string' || !BOARD_PATTERN_SHAPES.includes(u.boardShape as never))
          ) {
            errors.push(`${entryTag}.gameplay.ultimateCard.boardShape is invalid: ${String(u.boardShape)}`);
          }
          if (
            u.boardAnchor !== undefined &&
            u.boardAnchor !== null &&
            (typeof u.boardAnchor !== 'string' || !BOARD_PATTERN_ANCHORS.includes(u.boardAnchor as never))
          ) {
            errors.push(`${entryTag}.gameplay.ultimateCard.boardAnchor is invalid: ${String(u.boardAnchor)}`);
          }
          if (
            u.boardMode !== undefined &&
            u.boardMode !== null &&
            (typeof u.boardMode !== 'string' || !BOARD_PATTERN_MODES.includes(u.boardMode as never))
          ) {
            errors.push(`${entryTag}.gameplay.ultimateCard.boardMode is invalid: ${String(u.boardMode)}`);
          }
          if (u.radius !== undefined && u.radius !== null && !isIntInRange(u.radius, 1, 4)) {
            errors.push(`${entryTag}.gameplay.ultimateCard.radius must be in 1..=4`);
          }
          if (u.count !== undefined && u.count !== null && !isIntInRange(u.count, 1, 24)) {
            errors.push(`${entryTag}.gameplay.ultimateCard.count must be in 1..=24`);
          }
        }
      } else if (
        catalogPet &&
        (catalogPet.tier === 's' || catalogPet.tier === 'mega') &&
        !isDefensiveGuardUltimate(catalogPet)
      ) {
        errors.push(`${entryTag}.gameplay.ultimateCard must not be null for ${catalogPet.tier}-tier pet`);
      }
    }
  }

  if (options?.requireFullCoverage && petList) {
    for (const pet of petList) {
      if (!seenPetIds.has(pet.id)) {
        errors.push(`Missing bespoke entry for pet "${pet.id}"`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
