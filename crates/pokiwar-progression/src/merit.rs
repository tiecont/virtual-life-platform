use serde::{Deserialize, Serialize};

use crate::{
    catalog::ProgressionCatalog, engine::resolve_pet_combat_unit, error::ProgressionError,
    model::PlayerProfile,
};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetMeritBreakdown {
    pub pet_id: String,
    pub pet_name: String,
    pub level: u8,
    pub star_rank: u8,
    pub equipped_runes: usize,
    pub base_stat_score: u64,
    pub multiplier_score: u64,
    pub total_merit: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct AccountMeritSummary {
    pub account_merit: u64,
    pub rank_title: String,
    pub owned_pet_count: usize,
    pub completed_lines: usize,
    pub highest_spire_floor: u16,
    pub top_pets: Vec<PetMeritBreakdown>,
}

/// Evaluates Battle Merit (`Hệ Số Chiến Tích`) suppression against a high-tier Boss.
///
/// Being below the Boss's required Merit applies a suppression penalty; being above
/// required Merit is intentionally capped at `+15%` (`1150 pm`) so Boss mechanics
/// (One-Hit Execution, Frozen Board, Thorns Mirror, Shield Fortress) remain decisive.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BossMeritSuppression {
    pub player_merit: u64,
    pub required_merit: u64,
    pub player_power_pm: u16,
    pub boss_pressure_pm: u16,
    pub suppressed: bool,
    pub recommend_coop: bool,
}

impl BossMeritSuppression {
    #[must_use]
    pub fn evaluate(player_merit: u64, required_merit: u64, recommend_coop_threshold: u64) -> Self {
        if required_merit == 0 {
            return Self {
                player_merit,
                required_merit,
                player_power_pm: 1000,
                boss_pressure_pm: 1000,
                suppressed: false,
                recommend_coop: false,
            };
        }
        if player_merit >= required_merit {
            let excess_pm =
                (((player_merit - required_merit) * 150) / required_merit.max(1)).min(150);
            Self {
                player_merit,
                required_merit,
                player_power_pm: (1000 + excess_pm) as u16,
                boss_pressure_pm: 1000,
                suppressed: false,
                recommend_coop: required_merit >= recommend_coop_threshold,
            }
        } else {
            let deficit_pm =
                (((required_merit - player_merit) * 1000) / required_merit.max(1)).min(700);
            let player_power_pm = (1000u64.saturating_sub(deficit_pm / 2)).max(620) as u16;
            let boss_pressure_pm = (1000 + (deficit_pm * 6 / 10)).min(1450) as u16;
            Self {
                player_merit,
                required_merit,
                player_power_pm,
                boss_pressure_pm,
                suppressed: true,
                recommend_coop: true,
            }
        }
    }
}

pub fn compute_pet_merit(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    pet_id: &str,
) -> Result<PetMeritBreakdown, ProgressionError> {
    let pet_entry = catalog
        .pet(pet_id)
        .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;
    let owned = profile
        .owned_pets
        .get(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;
    let (cfg, card, _, _) = resolve_pet_combat_unit(catalog, profile, pet_id)?;

    let base_stat_score = u64::from(cfg.max_hp) / 2
        + u64::from(cfg.atk) * 14
        + u64::from(cfg.def) * 12
        + u64::from(cfg.speed) * 6
        + u64::from(cfg.max_shield) / 2;

    let mult_weight = u64::from(cfg.normal_atk_pm)
        + u64::from(cfg.elemental_atk_pm)
        + u64::from(cfg.skill_power_pm)
        + u64::from(cfg.def_efficiency_pm)
        + u64::from(cfg.heal_shield_pm)
        + u64::from(cfg.crit_rate_pm) * 2
        + u64::from(cfg.crit_dmg_pm.saturating_sub(1000))
        + u64::from(cfg.armor_pierce_pm) * 2
        + u64::from(cfg.lifesteal_pm) * 2
        + u64::from(cfg.thorns_pm) * 2;
    let multiplier_score = (base_stat_score * mult_weight) / 10_000;
    let rank_bonus = (pet_entry.rank.rank_index() as u64) * 180;
    let form_bonus = u64::from(pet_entry.form.saturating_sub(1)) * 140;
    let card_bonus = if card.is_some() { 260 } else { 0 };
    let star_bonus = u64::from(owned.star_rank.saturating_sub(1)) * 220;
    let total_merit =
        base_stat_score + multiplier_score + rank_bonus + form_bonus + card_bonus + star_bonus;

    Ok(PetMeritBreakdown {
        pet_id: cfg.id,
        pet_name: cfg.name,
        level: owned.level,
        star_rank: owned.star_rank,
        equipped_runes: owned.equipped_runes.len(),
        base_stat_score,
        multiplier_score,
        total_merit,
    })
}

#[must_use]
pub fn count_completed_evolution_lines(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
) -> usize {
    let mut lines: std::collections::BTreeMap<&str, (usize, usize)> =
        std::collections::BTreeMap::new();
    for pet in &catalog.pets {
        let entry = lines.entry(pet.evolution_line.as_str()).or_insert((0, 0));
        entry.0 += 1;
        if profile.owned_pets.contains_key(&pet.id) {
            entry.1 += 1;
        }
    }
    lines
        .values()
        .filter(|(total, owned)| *total >= 3 && *owned >= *total)
        .count()
}

#[must_use]
pub fn compute_account_merit(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
) -> AccountMeritSummary {
    let mut breakdowns: Vec<PetMeritBreakdown> = profile
        .owned_pets
        .keys()
        .filter_map(|id| compute_pet_merit(catalog, profile, id).ok())
        .collect();
    breakdowns.sort_by(|a, b| {
        b.total_merit
            .cmp(&a.total_merit)
            .then_with(|| a.pet_id.cmp(&b.pet_id))
    });
    let top_sum: u64 = breakdowns.iter().take(5).map(|b| b.total_merit).sum();
    let completed_lines = count_completed_evolution_lines(catalog, profile);
    let codex_bonus = (profile.owned_pets.len() as u64) * 65 + (completed_lines as u64) * 350;
    let spire_bonus = u64::from(profile.tower_progress.highest_spire_floor) * 90;
    let account_merit = top_sum + codex_bonus + spire_bonus;

    let rank_title = match account_merit {
        0..=4_999 => "Tân Binh Ngũ Hành",
        5_000..=11_999 => "Ngự Linh Sư",
        12_000..=21_999 => "Chiến Tướng Tinh Tú",
        22_000..=34_999 => "Thánh Điện Thủ Hộ",
        _ => "Vô Thượng Chiến Thần",
    }
    .to_string();

    AccountMeritSummary {
        account_merit,
        rank_title,
        owned_pet_count: profile.owned_pets.len(),
        completed_lines,
        highest_spire_floor: profile.tower_progress.highest_spire_floor,
        top_pets: breakdowns.into_iter().take(5).collect(),
    }
}
