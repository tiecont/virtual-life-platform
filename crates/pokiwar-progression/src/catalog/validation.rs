use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use pokiwar_combat_core::{GemKind, LoadoutCardEffect, PassiveEffect, StatusInstance};

use super::types::{
    CampaignsFile, CardsFile, LoadoutsFile, OrbRewardKind, PetCatalogEntry, PetRank, PetsFile,
    ProgressionFile, SkillsFile, StageKind, element_name,
};

const MIN_PET_COUNT: usize = 3;
const PETS_PER_LINE: usize = 3;
const MIN_REGION_COUNT: usize = 3;
const EXPECTED_STAGES_PER_REGION: usize = 6;
const EXPECTED_MAX_LEVEL: u8 = 30;
const PERMILLE_TOTAL: u32 = 1000;

pub(super) fn validate_cards(
    cards_file: &CardsFile,
    expected_ultimate_cards: usize,
    errors: &mut Vec<String>,
) -> HashMap<String, usize> {
    if cards_file.schema_version != 1 {
        errors.push("cards.json must have schema_version === 1".to_string());
    }
    if cards_file.cards.len() != expected_ultimate_cards {
        errors.push(format!(
            "cards.json must contain exactly {expected_ultimate_cards} ultimate cards, got {}",
            cards_file.cards.len()
        ));
    }

    let mut cards_by_id = HashMap::new();
    let mut seen_owners = HashSet::new();
    for (idx, card) in cards_file.cards.iter().enumerate() {
        if card.id.trim().is_empty() {
            errors.push(format!("cards[{idx}].id must be non-empty"));
        } else if cards_by_id.insert(card.id.clone(), idx).is_some() {
            errors.push(format!("duplicate card id: {}", card.id));
        }
        if card.name.trim().is_empty() {
            errors.push(format!("cards[{idx}].name must be non-empty"));
        }
        if !card.pet_rank.is_s_plus() {
            errors.push(format!(
                "cards[{idx}].pet_rank must be an S+ rank (S..ancient), got '{}'",
                card.pet_rank.as_str()
            ));
        }
        if !(1..=3).contains(&card.pet_form) {
            errors.push(format!(
                "cards[{idx}].pet_form must be 1, 2, or 3, got {}",
                card.pet_form
            ));
        }
        if let Some(owner) = &card.owner_pet_id {
            if owner.trim().is_empty() {
                errors.push(format!(
                    "cards[{idx}].owner_pet_id must be non-empty when set"
                ));
            } else if !seen_owners.insert(owner.as_str()) {
                errors.push(format!("duplicate ultimate card owner_pet_id: {owner}"));
            }
        }
        if card.description.trim().is_empty() {
            errors.push(format!("cards[{idx}].description must be non-empty"));
        }
        if card.cost.rage != 0 {
            errors.push(format!("cards[{idx}].cost.rage must be 0"));
        }
        if card.cost.mana == 0 {
            errors.push(format!("cards[{idx}].cost.mana must be >= 1"));
        }
        if card.cooldown == 0 {
            errors.push(format!("cards[{idx}].cooldown must be >= 1"));
        }
        validate_card_effect(&format!("cards[{idx}].effect"), card.effect, errors);
        if let Some(impact) = card.board_impact
            && (impact.radius == 0 || impact.radius > 4 || impact.count == 0 || impact.count > 24)
        {
            errors.push(format!(
                "cards[{idx}].board_impact has invalid radius/count"
            ));
        }
        if let Some(rule) = card.ultimate_rule
            && !rule.is_valid()
        {
            errors.push(format!("cards[{idx}].ultimate_rule has invalid parameters"));
        }
    }

    cards_by_id
}

fn validate_card_effect(label: &str, effect: LoadoutCardEffect, errors: &mut Vec<String>) {
    match effect {
        LoadoutCardEffect::BoardSurge { target_status, .. } => {
            if let Some(status) = target_status {
                validate_status(&format!("{label}.target_status"), status, errors);
            }
        }
        LoadoutCardEffect::GuardBuff { self_status, .. } => {
            validate_status(&format!("{label}.self_status"), self_status, errors);
        }
        LoadoutCardEffect::ResourceDrain { transfer_pm, .. } => {
            if transfer_pm > 1000 {
                errors.push(format!("{label}.transfer_pm must be <= 1000"));
            }
        }
        LoadoutCardEffect::GemTransform { from_gem, to_gem } => {
            if from_gem == to_gem {
                let _: (GemKind, GemKind) = (from_gem, to_gem);
                errors.push(format!("{label}.from_gem and to_gem must differ"));
            }
        }
        LoadoutCardEffect::PowerStrike {
            self_status,
            target_status,
            ..
        } => {
            if let Some(status) = self_status {
                validate_status(&format!("{label}.self_status"), status, errors);
            }
            if let Some(status) = target_status {
                validate_status(&format!("{label}.target_status"), status, errors);
            }
        }
    }
}

pub(super) fn validate_skills(
    skills_file: &SkillsFile,
    errors: &mut Vec<String>,
) -> (HashMap<String, usize>, HashMap<String, usize>) {
    if skills_file.schema_version != 1 {
        errors.push("skills.json must have schema_version === 1".to_string());
    }

    let mut passives_by_id = HashMap::new();
    for (idx, passive) in skills_file.passives.iter().enumerate() {
        if passive.id.trim().is_empty() {
            errors.push(format!("passives[{idx}].id must be non-empty"));
        } else if passives_by_id.insert(passive.id.clone(), idx).is_some() {
            errors.push(format!("duplicate passive id: {}", passive.id));
        }
        if passive.name.trim().is_empty() {
            errors.push(format!("passives[{idx}].name must be non-empty"));
        }
        if passive.description.trim().is_empty() {
            errors.push(format!("passives[{idx}].description must be non-empty"));
        }
        match passive.effect {
            PassiveEffect::TurnStartShield { amount } => {
                if amount == 0 || amount > i32::MAX as u32 {
                    errors.push(format!("passives[{idx}].effect.amount out of range"));
                }
            }
            PassiveEffect::TurnStartResource { .. } => {}
            PassiveEffect::ElementalMastery { bonus_pm } => {
                if bonus_pm == 0 || bonus_pm > 1000 {
                    errors.push(format!("passives[{idx}].effect.bonus_pm must be 1..=1000"));
                }
            }
            PassiveEffect::DamageMitigation { reduction_pm } => {
                if reduction_pm == 0 || reduction_pm > 500 {
                    errors.push(format!(
                        "passives[{idx}].effect.reduction_pm must be 1..=500"
                    ));
                }
            }
            PassiveEffect::LowHpFury {
                threshold_pm,
                bonus_pm,
            } => {
                if threshold_pm == 0 || threshold_pm > 1000 || bonus_pm == 0 || bonus_pm > 1000 {
                    errors.push(format!("passives[{idx}].effect invalid LowHpFury params"));
                }
            }
            PassiveEffect::OnElementalHitStatus { status } => {
                validate_status(&format!("passives[{idx}].effect.status"), status, errors);
            }
            PassiveEffect::CritMastery {
                crit_rate_pm,
                crit_dmg_pm,
            } => {
                if crit_rate_pm > 500 || crit_dmg_pm > 1000 {
                    errors.push(format!("passives[{idx}].effect invalid CritMastery params"));
                }
            }
            PassiveEffect::VampiricSoul {
                lifesteal_pm,
                low_hp_bonus_pm,
            } => {
                if lifesteal_pm > 500 || low_hp_bonus_pm > 500 {
                    errors.push(format!(
                        "passives[{idx}].effect invalid VampiricSoul params"
                    ));
                }
            }
            PassiveEffect::BastionReflect {
                start_shield,
                thorns_pm,
            } => {
                if start_shield > i32::MAX as u32 || thorns_pm > 600 {
                    errors.push(format!(
                        "passives[{idx}].effect invalid BastionReflect params"
                    ));
                }
            }
            PassiveEffect::ArcaneHarvest {
                mana_bonus,
                heal_on_cascade,
            } => {
                if mana_bonus > 50 || heal_on_cascade > i32::MAX as u32 {
                    errors.push(format!(
                        "passives[{idx}].effect invalid ArcaneHarvest params"
                    ));
                }
            }
        }
    }

    let mut rage_skills_by_id = HashMap::new();
    for (idx, skill) in skills_file.rage_skills.iter().enumerate() {
        if skill.id.trim().is_empty() {
            errors.push(format!("rage_skills[{idx}].id must be non-empty"));
        } else if rage_skills_by_id.insert(skill.id.clone(), idx).is_some() {
            errors.push(format!("duplicate rage_skill id: {}", skill.id));
        }
        if skill.name.trim().is_empty() {
            errors.push(format!("rage_skills[{idx}].name must be non-empty"));
        }
        if skill.description.trim().is_empty() {
            errors.push(format!("rage_skills[{idx}].description must be non-empty"));
        }
        if skill.rage_cost == 0 {
            errors.push(format!("rage_skills[{idx}].rage_cost must be >= 1"));
        }
        validate_card_effect(&format!("rage_skills[{idx}].effect"), skill.effect, errors);
        if matches!(
            skill.effect,
            LoadoutCardEffect::GemTransform { .. } | LoadoutCardEffect::BoardSurge { .. }
        ) {
            errors.push(format!(
                "rage_skills[{idx}].effect must be a pure combat strike/buff (0 board mutation)"
            ));
        }
        if skill.board_impact.is_some() {
            errors.push(format!(
                "rage_skills[{idx}].board_impact must be None (board manipulation is reserved for S+ Ultimate cards)"
            ));
        }
    }

    (passives_by_id, rage_skills_by_id)
}

fn validate_status(label: &str, status: StatusInstance, errors: &mut Vec<String>) {
    if status.magnitude_pm == 0 {
        errors.push(format!("{label}.magnitude_pm must be >= 1"));
    }
    if status.remaining_turns == 0 {
        errors.push(format!("{label}.remaining_turns must be >= 1"));
    }
}

pub(super) fn validate_pets(
    pets_file: &PetsFile,
    errors: &mut Vec<String>,
) -> (HashMap<String, usize>, HashMap<String, String>) {
    if pets_file.schema_version != 1 {
        errors.push("pets.json must have schema_version === 1".to_string());
    }
    if pets_file.pets.len() < MIN_PET_COUNT {
        errors.push(format!(
            "pets.json must contain at least {MIN_PET_COUNT} pets, got {}",
            pets_file.pets.len()
        ));
    }
    if !pets_file.pets.len().is_multiple_of(PETS_PER_LINE) {
        errors.push(format!(
            "pets.json count must be a multiple of {PETS_PER_LINE} (0 single-form lines allowed), got {}",
            pets_file.pets.len()
        ));
    }

    let mut pets_by_id = HashMap::new();
    for (idx, pet) in pets_file.pets.iter().enumerate() {
        if pet.id.trim().is_empty() {
            errors.push(format!("pets[{idx}].id must be non-empty"));
        } else if pets_by_id.insert(pet.id.clone(), idx).is_some() {
            errors.push(format!("duplicate pet id: {}", pet.id));
        }
        if pet.name.trim().is_empty() {
            errors.push(format!("pets[{idx}].name must be non-empty"));
        }
        if pet.progression_type != "evolvable" {
            errors.push(format!(
                "pets[{idx}].progression_type must be \"evolvable\", got \"{}\"",
                pet.progression_type
            ));
        }
        if !(1..=3).contains(&pet.form) {
            errors.push(format!(
                "pets[{idx}].form must be 1, 2, or 3, got {}",
                pet.form
            ));
        }
        if pet.evolution_line.trim().is_empty() {
            errors.push(format!("pets[{idx}].evolution_line must be non-empty"));
        }
        if pet.vfx_profile.trim().is_empty() {
            errors.push(format!("pets[{idx}].vfx_profile must be non-empty"));
        }
        if pet.max_hp == 0 || pet.atk == 0 || pet.def == 0 || pet.speed == 0 || pet.max_shield == 0
        {
            errors.push(format!("pets[{idx}] combat stats must be > 0"));
        }
        if pet.max_shield > i32::MAX as u32 {
            errors.push(format!("pets[{idx}].max_shield exceeds i32::MAX"));
        }
        if pet.max_mana == 0 || pet.max_rage == 0 || pet.max_elemental_charge == 0 {
            errors.push(format!("pets[{idx}] resource caps must be > 0"));
        }
    }

    for pet in &pets_file.pets {
        let mut seen = HashSet::new();
        let mut cursor = Some(pet.id.as_str());
        while let Some(id) = cursor {
            if !seen.insert(id) {
                errors.push(format!("evolution cycle detected involving '{id}'"));
                break;
            }
            let Some(&idx) = pets_by_id.get(id) else {
                break;
            };
            let current = &pets_file.pets[idx];
            if let Some(prev_id) = &current.evolves_from {
                if let Some(&prev_idx) = pets_by_id.get(prev_id) {
                    let prev = &pets_file.pets[prev_idx];
                    if prev.element != current.element
                        || prev.evolution_line != current.evolution_line
                        || prev.rank != current.rank
                    {
                        errors.push(format!(
                            "pet '{}' evolves_from '{}' crosses element, rank, or evolution line",
                            current.id, prev.id
                        ));
                    }
                    cursor = Some(prev_id.as_str());
                } else {
                    errors.push(format!(
                        "pet '{}' evolves_from unknown pet '{}'",
                        current.id, prev_id
                    ));
                    cursor = None;
                }
            } else {
                cursor = None;
            }
        }
    }

    let mut next_evolution_by_id = HashMap::new();

    let mut pets_by_line: BTreeMap<&str, Vec<&PetCatalogEntry>> = BTreeMap::new();
    for pet in &pets_file.pets {
        pets_by_line
            .entry(pet.evolution_line.as_str())
            .or_default()
            .push(pet);
    }

    for (line, group) in pets_by_line {
        let first_element = group[0].element;
        if group.iter().any(|pet| pet.element != first_element) {
            errors.push(format!(
                "evolution_line '{line}' is shared across multiple elements"
            ));
            continue;
        }
        let first_rank = group[0].rank;
        if group.iter().any(|pet| pet.rank != first_rank) {
            errors.push(format!(
                "evolution_line '{line}' must share ONE unified rank across all 3 forms"
            ));
            continue;
        }
        if group.len() != PETS_PER_LINE {
            errors.push(format!(
                "evolution_line '{line}' must have exactly {PETS_PER_LINE} forms (0 single-form lines), got {}",
                group.len()
            ));
            continue;
        }

        let mut by_form = HashMap::new();
        let mut dup_form = false;
        for pet in group {
            if by_form.insert(pet.form, pet).is_some() {
                errors.push(format!(
                    "evolution_line '{line}' has duplicate form {}",
                    pet.form
                ));
                dup_form = true;
            }
        }
        if dup_form {
            continue;
        }

        let (Some(form1), Some(form2), Some(form3)) =
            (by_form.get(&1), by_form.get(&2), by_form.get(&3))
        else {
            errors.push(format!(
                "evolution_line '{line}' must contain forms 1, 2, and 3"
            ));
            continue;
        };

        if form1.evolves_from.is_some() {
            errors.push(format!(
                "form 1 pet '{}' must have evolves_from = null",
                form1.id
            ));
        }
        if form2.evolves_from.as_deref() != Some(form1.id.as_str()) {
            errors.push(format!(
                "form 2 pet '{}' must evolve from '{}'",
                form2.id, form1.id
            ));
        } else {
            next_evolution_by_id.insert(form1.id.clone(), form2.id.clone());
        }
        if form3.evolves_from.as_deref() != Some(form2.id.as_str()) {
            errors.push(format!(
                "form 3 pet '{}' must evolve from '{}'",
                form3.id, form2.id
            ));
        } else {
            next_evolution_by_id.insert(form2.id.clone(), form3.id.clone());
        }

        for (label, f1, f2, f3) in [
            ("max_hp", form1.max_hp, form2.max_hp, form3.max_hp),
            ("atk", form1.atk, form2.atk, form3.atk),
            ("def", form1.def, form2.def, form3.def),
            ("speed", form1.speed, form2.speed, form3.speed),
            (
                "max_shield",
                form1.max_shield,
                form2.max_shield,
                form3.max_shield,
            ),
        ] {
            if !(f1 < f2 && f2 < f3) {
                errors.push(format!(
                    "stat '{label}' must strictly increase across line '{line}' ({f1}, {f2}, {f3})"
                ));
            }
        }
    }

    (pets_by_id, next_evolution_by_id)
}

#[allow(clippy::too_many_arguments)]
pub(super) fn validate_loadouts(
    loadouts_file: &LoadoutsFile,
    pets_file: &PetsFile,
    pets_by_id: &HashMap<String, usize>,
    cards_file: &CardsFile,
    cards_by_id: &HashMap<String, usize>,
    skills_file: &SkillsFile,
    passives_by_id: &HashMap<String, usize>,
    rage_skills_by_id: &HashMap<String, usize>,
    errors: &mut Vec<String>,
) -> HashMap<String, usize> {
    if loadouts_file.schema_version != 2 {
        errors.push("loadouts.json must have schema_version === 2".to_string());
    }

    let mut loadouts_by_pet = HashMap::new();
    let mut seen_ultimates = HashSet::new();

    for (idx, loadout) in loadouts_file.loadouts.iter().enumerate() {
        let pet = if loadout.pet_id.trim().is_empty() {
            errors.push(format!("loadouts[{idx}].pet_id must be non-empty"));
            None
        } else {
            if loadouts_by_pet
                .insert(loadout.pet_id.clone(), idx)
                .is_some()
            {
                errors.push(format!("duplicate loadout for pet_id '{}'", loadout.pet_id));
            }
            match pets_by_id.get(&loadout.pet_id) {
                Some(&pet_idx) => {
                    let pet = &pets_file.pets[pet_idx];
                    if pet.element != loadout.element {
                        errors.push(format!(
                            "loadouts[{idx}].element '{}' does not match pet '{}'",
                            element_name(loadout.element),
                            pet.id
                        ));
                    }
                    Some(pet)
                }
                None => {
                    errors.push(format!(
                        "loadouts[{idx}].pet_id references unknown pet '{}'",
                        loadout.pet_id
                    ));
                    None
                }
            }
        };

        match passives_by_id.get(&loadout.passive_id) {
            Some(&p_idx) => {
                let passive = &skills_file.passives[p_idx];
                if let Some(pet) = pet
                    && passive.element != pet.element
                {
                    errors.push(format!(
                        "loadouts[{idx}].passive_id '{}' element mismatch",
                        passive.id
                    ));
                }
            }
            None => errors.push(format!(
                "loadouts[{idx}] references unknown passive '{}'",
                loadout.passive_id
            )),
        }

        match rage_skills_by_id.get(&loadout.rage_skill_id) {
            Some(&r_idx) => {
                let skill = &skills_file.rage_skills[r_idx];
                if let Some(pet) = pet
                    && skill.element != pet.element
                {
                    errors.push(format!(
                        "loadouts[{idx}].rage_skill_id '{}' element mismatch",
                        skill.id
                    ));
                }
            }
            None => errors.push(format!(
                "loadouts[{idx}] references unknown rage_skill '{}'",
                loadout.rage_skill_id
            )),
        }

        if let Some(pet) = pet {
            match (pet.rank.has_ultimate(), &loadout.ultimate_card_id) {
                (false, Some(card_id)) => {
                    errors.push(format!(
                        "sub-S pet '{}' (rank '{}') must have ultimate_card_id = null, got '{card_id}'",
                        pet.id,
                        pet.rank.as_str()
                    ));
                }
                (false, None) => {}
                (true, None) => {
                    errors.push(format!(
                        "S+ pet '{}' (rank '{}', form {}) requires an ultimate_card_id",
                        pet.id,
                        pet.rank.as_str(),
                        pet.form
                    ));
                }
                (true, Some(card_id)) => {
                    if !seen_ultimates.insert(card_id.as_str()) {
                        errors.push(format!("duplicate ultimate_card_id assignment '{card_id}'"));
                    }
                    match cards_by_id.get(card_id) {
                        Some(&c_idx) => {
                            let card = &cards_file.cards[c_idx];
                            if card.element.is_some_and(|el| el != pet.element) {
                                errors.push(format!(
                                    "ultimate card '{card_id}' element mismatch with pet '{}'",
                                    pet.id
                                ));
                            }
                            if card.pet_rank != pet.rank {
                                errors.push(format!(
                                    "ultimate card '{card_id}' pet_rank '{}' mismatch with pet '{}' rank '{}'",
                                    card.pet_rank.as_str(),
                                    pet.id,
                                    pet.rank.as_str()
                                ));
                            }
                            if card.pet_form != pet.form {
                                errors.push(format!(
                                    "ultimate card '{card_id}' pet_form {} mismatch with pet '{}' form {}",
                                    card.pet_form, pet.id, pet.form
                                ));
                            }
                            if let Some(owner) = &card.owner_pet_id
                                && owner != &pet.id
                            {
                                errors.push(format!(
                                    "ultimate card '{card_id}' owner_pet_id '{owner}' does not match pet '{}'",
                                    pet.id
                                ));
                            }
                        }
                        None => errors.push(format!(
                            "loadouts[{idx}] references unknown ultimate_card_id '{card_id}'"
                        )),
                    }
                }
            }
        }
    }

    for pet in &pets_file.pets {
        if !loadouts_by_pet.contains_key(&pet.id) {
            errors.push(format!("missing loadout for pet '{}'", pet.id));
        }
    }

    loadouts_by_pet
}

pub(super) fn validate_progression(
    progression: &ProgressionFile,
    errors: &mut Vec<String>,
) -> BTreeMap<u8, usize> {
    if progression.schema_version != 1 {
        errors.push("progression.json must have schema_version === 1".to_string());
    }
    if progression.max_level != EXPECTED_MAX_LEVEL {
        errors.push(format!(
            "progression.json max_level must be {EXPECTED_MAX_LEVEL}, got {}",
            progression.max_level
        ));
    }
    let expected_len = usize::from(progression.max_level);
    if progression.levels.len() != expected_len {
        errors.push(format!(
            "progression.json levels must contain {expected_len} entries, got {}",
            progression.levels.len()
        ));
    } else {
        let mut prev_hp = 0;
        let mut prev_atk = 0;
        let mut prev_def = 0;
        let mut prev_spd = 0;
        for (idx, entry) in progression.levels.iter().enumerate() {
            let expected_level = (idx + 1) as u8;
            if entry.level != expected_level {
                errors.push(format!(
                    "levels[{idx}].level must be {expected_level}, got {}",
                    entry.level
                ));
            }
            if expected_level < progression.max_level {
                if entry.exp_to_next == 0 || entry.beri_to_next == 0 {
                    errors.push(format!(
                        "levels[{idx}] must have exp_to_next > 0 and beri_to_next > 0"
                    ));
                }
            } else if entry.exp_to_next != 0 || entry.beri_to_next != 0 {
                errors.push(format!(
                    "levels[{idx}] at max level must have exp_to_next == 0 and beri_to_next == 0"
                ));
            }
            if entry.hp_bonus_pm < prev_hp
                || entry.atk_bonus_pm < prev_atk
                || entry.def_bonus_pm < prev_def
                || entry.speed_bonus_pm < prev_spd
            {
                errors.push(format!(
                    "levels[{idx}] stat bonus permille values must not decrease"
                ));
            }
            prev_hp = entry.hp_bonus_pm;
            prev_atk = entry.atk_bonus_pm;
            prev_def = entry.def_bonus_pm;
            prev_spd = entry.speed_bonus_pm;
        }
    }

    let mut seen_evolutions = BTreeSet::new();
    for (idx, recipe) in progression.evolutions.iter().enumerate() {
        let pair = (recipe.from_form, recipe.to_form);
        if !matches!(pair, (1, 2) | (2, 3)) {
            errors.push(format!(
                "evolutions[{idx}] must be form 1->2 or 2->3, got {}->{}",
                recipe.from_form, recipe.to_form
            ));
        } else if !seen_evolutions.insert(pair) {
            errors.push(format!(
                "duplicate evolution recipe form {}->{}",
                recipe.from_form, recipe.to_form
            ));
        }
        if recipe.min_pet_level == 0 || recipe.min_pet_level > progression.max_level {
            errors.push(format!(
                "evolutions[{idx}].min_pet_level {} out of 1..={}",
                recipe.min_pet_level, progression.max_level
            ));
        }
    }
    if !seen_evolutions.contains(&(1, 2)) || !seen_evolutions.contains(&(2, 3)) {
        errors.push("progression.json evolutions must cover both form 1->2 and 2->3".to_string());
    }

    let mut prev_cost_pm = 0u32;
    for rank in PetRank::ALL {
        match progression.rank_evolution_cost_pm.get(&rank).copied() {
            Some(val) if val >= 100 && val <= u32::from(u16::MAX) => {
                if val < prev_cost_pm {
                    errors.push(format!(
                        "progression.json rank_evolution_cost_pm.{} ({val}) must not decrease across ranks",
                        rank.as_str()
                    ));
                } else {
                    prev_cost_pm = val;
                }
            }
            Some(val) => {
                errors.push(format!(
                    "progression.json rank_evolution_cost_pm.{} ({val}) out of 100..={}",
                    rank.as_str(),
                    u16::MAX
                ));
            }
            None => {
                errors.push(format!(
                    "progression.json rank_evolution_cost_pm is missing rank '{}'",
                    rank.as_str()
                ));
            }
        }
    }

    let mut prev_shards = 0u32;
    for rank in PetRank::ALL {
        match progression.duplicate_shard_conversion.0.get(&rank).copied() {
            Some(val) if val > 0 => {
                if val < prev_shards {
                    errors.push(format!(
                        "progression.json duplicate_shard_conversion.{} ({val}) must not decrease across ranks",
                        rank.as_str()
                    ));
                } else {
                    prev_shards = val;
                }
            }
            Some(_) => {
                errors.push(format!(
                    "progression.json duplicate_shard_conversion.{} must be > 0",
                    rank.as_str()
                ));
            }
            None => {
                errors.push(format!(
                    "progression.json duplicate_shard_conversion is missing rank '{}'",
                    rank.as_str()
                ));
            }
        }
    }

    let mut orbs_by_tier = BTreeMap::new();
    let mut seen_orb_ids = HashSet::new();
    if progression.capture_orbs.len() != 3 {
        errors.push(format!(
            "progression.json capture_orbs must define 3 tiers, got {}",
            progression.capture_orbs.len()
        ));
    }

    for (idx, orb) in progression.capture_orbs.iter().enumerate() {
        if !(1..=3).contains(&orb.tier) {
            errors.push(format!("capture_orbs[{idx}].tier must be 1, 2, or 3"));
        } else if orbs_by_tier.insert(orb.tier, idx).is_some() {
            errors.push(format!("duplicate capture_orbs tier {}", orb.tier));
        }
        if orb.id.trim().is_empty() {
            errors.push(format!("capture_orbs[{idx}].id must be non-empty"));
        } else if !seen_orb_ids.insert(orb.id.as_str()) {
            errors.push(format!("duplicate capture orb id '{}'", orb.id));
        }
        if orb.name.trim().is_empty() {
            errors.push(format!("capture_orbs[{idx}].name must be non-empty"));
        }
        if orb.drop_table.is_empty() {
            errors.push(format!("capture_orbs[{idx}].drop_table must be non-empty"));
            continue;
        }

        let mut total_weight: u32 = 0;
        for (drop_idx, drop) in orb.drop_table.iter().enumerate() {
            let needs_pet_rank = matches!(
                drop.reward_kind,
                OrbRewardKind::Pet | OrbRewardKind::PetShard
            );
            if needs_pet_rank && drop.pet_rank.is_none() {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].pet_rank is required"
                ));
            } else if !needs_pet_rank && drop.pet_rank.is_some() {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].pet_rank must be null"
                ));
            }
            if drop.amount == 0 {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].amount must be >= 1"
                ));
            }
            if drop.weight_pm == 0 || u32::from(drop.weight_pm) > PERMILLE_TOTAL {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].weight_pm must be in 1..={PERMILLE_TOTAL}"
                ));
            }
            if drop.label.trim().is_empty() {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].label must be non-empty"
                ));
            }
            total_weight += u32::from(drop.weight_pm);
        }

        if total_weight != PERMILLE_TOTAL {
            errors.push(format!(
                "capture_orbs[{idx}].drop_table weights must sum to {PERMILLE_TOTAL}, got {total_weight}"
            ));
        }
    }

    orbs_by_tier
}

pub(super) fn validate_campaigns(
    campaigns: &CampaignsFile,
    pets_file: &PetsFile,
    pets_by_id: &HashMap<String, usize>,
    max_level: u8,
    errors: &mut Vec<String>,
) -> (HashMap<String, usize>, HashMap<String, usize>) {
    if campaigns.schema_version != 1 {
        errors.push("campaigns.json must have schema_version === 1".to_string());
    }
    let region_count = campaigns.regions.len();
    if region_count < MIN_REGION_COUNT {
        errors.push(format!(
            "campaigns.json must define at least {MIN_REGION_COUNT} regions, got {region_count}"
        ));
    }
    let expected_stage_count = region_count.max(MIN_REGION_COUNT) * EXPECTED_STAGES_PER_REGION;
    if campaigns.stages.len() != expected_stage_count {
        errors.push(format!(
            "campaigns.json must define {expected_stage_count} stages, got {}",
            campaigns.stages.len()
        ));
    }

    let mut regions_by_id = HashMap::new();
    let mut seen_region_orders = HashSet::new();
    let max_region_order = region_count.max(MIN_REGION_COUNT);
    for (idx, region) in campaigns.regions.iter().enumerate() {
        if region.id.trim().is_empty() {
            errors.push(format!("regions[{idx}].id must be non-empty"));
        } else if regions_by_id.insert(region.id.clone(), idx).is_some() {
            errors.push(format!("duplicate region id '{}'", region.id));
        }
        if region.order == 0 || usize::from(region.order) > max_region_order {
            errors.push(format!("regions[{idx}].order out of range"));
        } else if !seen_region_orders.insert(region.order) {
            errors.push(format!("duplicate region order {}", region.order));
        }
        if !(1..=3).contains(&region.recommended_form) {
            errors.push(format!(
                "regions[{idx}].recommended_form must be 1, 2, or 3, got {}",
                region.recommended_form
            ));
        }
        if region.name.trim().is_empty() || region.description.trim().is_empty() {
            errors.push(format!("regions[{idx}] name/description must be non-empty"));
        }
    }

    let mut stages_by_id = HashMap::new();
    let mut region_orders_seen: HashMap<&str, HashSet<u8>> = HashMap::new();
    let mut region_kind_counts: HashMap<&str, (usize, usize)> = HashMap::new();
    let mut boss_count = 0usize;

    for (idx, stage) in campaigns.stages.iter().enumerate() {
        if stage.id.trim().is_empty() {
            errors.push(format!("stages[{idx}].id must be non-empty"));
        } else if stages_by_id.insert(stage.id.clone(), idx).is_some() {
            errors.push(format!("duplicate stage id '{}'", stage.id));
        }

        if !regions_by_id.contains_key(&stage.region_id) {
            errors.push(format!(
                "stages[{idx}].region_id references unknown region '{}'",
                stage.region_id
            ));
        } else {
            let orders = region_orders_seen.entry(&stage.region_id).or_default();
            if stage.order == 0 || usize::from(stage.order) > EXPECTED_STAGES_PER_REGION {
                errors.push(format!("stages[{idx}].order out of range"));
            } else if !orders.insert(stage.order) {
                errors.push(format!(
                    "region '{}' has duplicate stage order {}",
                    stage.region_id, stage.order
                ));
            }
            let counts = region_kind_counts.entry(&stage.region_id).or_default();
            match stage.stage_kind {
                StageKind::Pet => counts.0 += 1,
                StageKind::Boss => counts.1 += 1,
            }
        }

        if stage.stage_kind == StageKind::Boss {
            boss_count += 1;
        }
        if stage.name.trim().is_empty() {
            errors.push(format!("stages[{idx}].name must be non-empty"));
        }
        let enemy_pet = pets_by_id
            .get(&stage.enemy_pet_id)
            .map(|&p_idx| &pets_file.pets[p_idx]);
        if enemy_pet.is_none() {
            errors.push(format!(
                "stages[{idx}].enemy_pet_id references unknown pet '{}'",
                stage.enemy_pet_id
            ));
        }
        match pets_by_id
            .get(&stage.milestone_pet_id)
            .map(|&p_idx| &pets_file.pets[p_idx])
        {
            None => {
                errors.push(format!(
                    "stages[{idx}].milestone_pet_id references unknown pet '{}'",
                    stage.milestone_pet_id
                ));
            }
            Some(milestone_pet) => {
                if milestone_pet.form != 1 {
                    errors.push(format!(
                        "stages[{idx}].milestone_pet_id '{}' must grant Form 1 (got form {})",
                        milestone_pet.id, milestone_pet.form
                    ));
                }
            }
        }
        if stage.enemy_level == 0 || stage.enemy_level > max_level {
            errors.push(format!(
                "stages[{idx}].enemy_level {} out of 1..={max_level}",
                stage.enemy_level
            ));
        }
        if stage.required_wins == 0 {
            errors.push(format!("stages[{idx}].required_wins must be >= 1"));
        }
    }

    let expected_boss_count = region_count.max(MIN_REGION_COUNT);
    if boss_count != expected_boss_count {
        errors.push(format!(
            "campaigns.json must contain {expected_boss_count} boss stages, got {boss_count}"
        ));
    }
    for region_id in regions_by_id.keys() {
        let (pet_stages, boss_stages) = region_kind_counts
            .get(region_id.as_str())
            .copied()
            .unwrap_or((0, 0));
        if pet_stages != 5 || boss_stages != 1 {
            errors.push(format!(
                "region '{region_id}' must have 5 pet stages and 1 boss stage, got {pet_stages}/{boss_stages}"
            ));
        }
    }

    for stage in &campaigns.stages {
        if let Some(prereq) = &stage.unlock_after_stage_id
            && !stages_by_id.contains_key(prereq)
        {
            errors.push(format!(
                "stage '{}' unlock_after_stage_id references unknown stage '{prereq}'",
                stage.id
            ));
        }
    }

    #[derive(Clone, Copy, Eq, PartialEq)]
    enum VisitState {
        Visiting,
        Visited,
    }
    let mut visit_state: HashMap<&str, VisitState> = HashMap::new();
    for stage in &campaigns.stages {
        let mut cursor = Some(stage.id.as_str());
        let mut chain = Vec::new();
        while let Some(id) = cursor {
            match visit_state.get(id).copied() {
                Some(VisitState::Visited) => break,
                Some(VisitState::Visiting) => {
                    errors.push(format!("stage unlock cycle detected involving '{id}'"));
                    break;
                }
                None => {
                    visit_state.insert(id, VisitState::Visiting);
                    chain.push(id);
                    cursor = stages_by_id
                        .get(id)
                        .and_then(|&idx| campaigns.stages[idx].unlock_after_stage_id.as_deref());
                }
            }
        }
        for id in chain {
            visit_state.insert(id, VisitState::Visited);
        }
    }

    (regions_by_id, stages_by_id)
}
