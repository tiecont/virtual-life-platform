use std::collections::BTreeMap;

use pokiwar_combat_core::PetConfig;
use serde::{Deserialize, Serialize};

use crate::{
    catalog::{PetTier, ProgressionCatalog},
    error::ProgressionError,
    merit::count_completed_evolution_lines,
    model::{OwnedPet, OwnedRune, PlayerProfile, RuneSetKind, RuneStatKind, RuneSubstat},
    rng::SplitMix64,
};

pub const MAX_STAR_RANK: u8 = 6;
pub const MAX_RUNE_LEVEL: u8 = 15;
pub const RUNE_FORGE_BERI_COST: u64 = 200;
pub const RUNE_FORGE_EMBLEM_COST: u32 = 15;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct StarAwakenOutcome {
    pub pet_id: String,
    pub previous_star: u8,
    pub new_star: u8,
    pub line_shards_spent: u32,
    pub universal_shards_spent: u32,
    pub beri_spent: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RuneForgeOutcome {
    pub rune: OwnedRune,
    pub beri_spent: u64,
    pub tower_emblems_spent: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RuneUpgradeOutcome {
    pub rune: OwnedRune,
    pub previous_level: u8,
    pub new_level: u8,
    pub beri_spent: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RuneEquipOutcome {
    pub pet_id: String,
    pub equipped_runes: BTreeMap<u8, String>,
    pub active_set_bonuses: Vec<String>,
}

/// Applies Star Awakening (`1★..=6★`), 6-Slot Runes + 2pc/4pc Set Bonuses,
/// and Codex Trio Collection Bonds cleanly onto a resolved [`PetConfig`].
pub fn apply_pet_build_bonuses(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    owned_pet: &OwnedPet,
    cfg: &mut PetConfig,
) {
    // 1. Star Awakening (1★..=6★): +7% HP/ATK/DEF/Shield & +15pm crit/pierce per star above 1★
    let extra_stars = u64::from(
        owned_pet
            .star_rank
            .clamp(1, MAX_STAR_RANK)
            .saturating_sub(1),
    );
    let mut hp_bonus_pm: u64 = extra_stars * 70;
    let mut atk_bonus_pm: u64 = extra_stars * 70;
    let mut def_bonus_pm: u64 = extra_stars * 70;
    let mut speed_flat: u32 = (extra_stars * 2) as u32;
    let mut crit_rate_add: u16 = (extra_stars * 15) as u16;
    let mut crit_dmg_add: u16 = (extra_stars * 30) as u16;
    let mut pierce_add: u16 = (extra_stars * 12) as u16;
    let mut lifesteal_add: u16 = 0;
    let mut heal_shield_add: u16 = 0;
    let mut thorns_add: u16 = 0;
    let mut mana_eff_add: u16 = 0;
    let mut def_eff_add: u16 = 0;
    let mut elem_atk_add: u16 = 0;
    let mut skill_pow_add: u16 = 0;
    let mut rage_eff_add: u16 = 0;
    let mut crit_res_add: u16 = 0;

    // 2. Codex Trio Collection Bonds (+2% HP/ATK per completed 3-form line, capped at +20%)
    let completed_lines = count_completed_evolution_lines(catalog, profile) as u64;
    let bond_pm = (completed_lines * 20).min(200);
    hp_bonus_pm += bond_pm;
    atk_bonus_pm += bond_pm;

    // 3. Equipped 6-slot Runes + 2pc / 4pc Set Bonuses
    let mut set_counts: BTreeMap<RuneSetKind, u8> = BTreeMap::new();
    for rune_uid in owned_pet.equipped_runes.values() {
        let Some(rune) = profile.runes.get(rune_uid) else {
            continue;
        };
        *set_counts.entry(rune.set).or_insert(0) += 1;
        apply_rune_stat(
            rune.main_stat,
            rune.main_value,
            &mut hp_bonus_pm,
            &mut atk_bonus_pm,
            &mut def_bonus_pm,
            &mut speed_flat,
            &mut crit_rate_add,
            &mut crit_dmg_add,
            &mut pierce_add,
            &mut lifesteal_add,
            &mut heal_shield_add,
            &mut thorns_add,
            &mut mana_eff_add,
        );
        for sub in &rune.substats {
            apply_rune_stat(
                sub.stat,
                sub.value,
                &mut hp_bonus_pm,
                &mut atk_bonus_pm,
                &mut def_bonus_pm,
                &mut speed_flat,
                &mut crit_rate_add,
                &mut crit_dmg_add,
                &mut pierce_add,
                &mut lifesteal_add,
                &mut heal_shield_add,
                &mut thorns_add,
                &mut mana_eff_add,
            );
        }
    }

    for (set, count) in set_counts {
        if count >= 2 {
            match set {
                RuneSetKind::LoiSat => crit_rate_add = crit_rate_add.saturating_add(80),
                RuneSetKind::HuyetMa => lifesteal_add = lifesteal_add.saturating_add(60),
                RuneSetKind::BanThach => hp_bonus_pm += 120,
                RuneSetKind::ThienCo => mana_eff_add = mana_eff_add.saturating_add(120),
                RuneSetKind::PhaQuan => pierce_add = pierce_add.saturating_add(100),
                RuneSetKind::TruongSinh => heal_shield_add = heal_shield_add.saturating_add(140),
            }
        }
        if count >= 4 {
            match set {
                RuneSetKind::LoiSat => {
                    crit_dmg_add = crit_dmg_add.saturating_add(250);
                    atk_bonus_pm += 80;
                }
                RuneSetKind::HuyetMa => {
                    lifesteal_add = lifesteal_add.saturating_add(100);
                    rage_eff_add = rage_eff_add.saturating_add(100);
                }
                RuneSetKind::BanThach => {
                    def_eff_add = def_eff_add.saturating_add(150);
                    thorns_add = thorns_add.saturating_add(80);
                }
                RuneSetKind::ThienCo => {
                    elem_atk_add = elem_atk_add.saturating_add(120);
                    speed_flat += 8;
                }
                RuneSetKind::PhaQuan => {
                    atk_bonus_pm += 120;
                    skill_pow_add = skill_pow_add.saturating_add(120);
                }
                RuneSetKind::TruongSinh => {
                    hp_bonus_pm += 150;
                    crit_res_add = crit_res_add.saturating_add(120);
                }
            }
        }
    }

    if hp_bonus_pm > 0 {
        cfg.max_hp = ((u64::from(cfg.max_hp) * (1000 + hp_bonus_pm)) / 1000) as u32;
        cfg.max_shield = ((u64::from(cfg.max_shield) * (1000 + hp_bonus_pm / 2)) / 1000) as u32;
    }
    if atk_bonus_pm > 0 {
        cfg.atk = ((u64::from(cfg.atk) * (1000 + atk_bonus_pm)) / 1000) as u32;
    }
    if def_bonus_pm > 0 {
        cfg.def = ((u64::from(cfg.def) * (1000 + def_bonus_pm)) / 1000) as u32;
    }
    cfg.speed = cfg.speed.saturating_add(speed_flat);
    cfg.crit_rate_pm = cfg.crit_rate_pm.saturating_add(crit_rate_add).min(900);
    cfg.crit_dmg_pm = cfg.crit_dmg_pm.saturating_add(crit_dmg_add).min(3000);
    cfg.armor_pierce_pm = cfg.armor_pierce_pm.saturating_add(pierce_add).min(750);
    cfg.lifesteal_pm = cfg.lifesteal_pm.saturating_add(lifesteal_add).min(600);
    cfg.heal_shield_pm = cfg.heal_shield_pm.saturating_add(heal_shield_add).min(2000);
    cfg.thorns_pm = cfg.thorns_pm.saturating_add(thorns_add).min(600);
    cfg.mana_efficiency_pm = cfg
        .mana_efficiency_pm
        .saturating_add(mana_eff_add)
        .min(2000);
    cfg.def_efficiency_pm = cfg.def_efficiency_pm.saturating_add(def_eff_add).min(2000);
    cfg.elemental_atk_pm = cfg.elemental_atk_pm.saturating_add(elem_atk_add).min(2000);
    cfg.skill_power_pm = cfg.skill_power_pm.saturating_add(skill_pow_add).min(2000);
    cfg.rage_efficiency_pm = cfg
        .rage_efficiency_pm
        .saturating_add(rage_eff_add)
        .min(2000);
    cfg.crit_resist_pm = cfg.crit_resist_pm.saturating_add(crit_res_add).min(750);
}

#[allow(clippy::too_many_arguments)]
fn apply_rune_stat(
    stat: RuneStatKind,
    val: u32,
    hp_pm: &mut u64,
    atk_pm: &mut u64,
    def_pm: &mut u64,
    speed_flat: &mut u32,
    crit_rate: &mut u16,
    crit_dmg: &mut u16,
    pierce: &mut u16,
    lifesteal: &mut u16,
    heal_shield: &mut u16,
    thorns: &mut u16,
    mana_eff: &mut u16,
) {
    match stat {
        RuneStatKind::HpPct => *hp_pm += u64::from(val),
        RuneStatKind::AtkPct => *atk_pm += u64::from(val),
        RuneStatKind::DefPct => *def_pm += u64::from(val),
        RuneStatKind::SpeedFlat => *speed_flat = speed_flat.saturating_add(val),
        RuneStatKind::CritRatePm => *crit_rate = crit_rate.saturating_add(val as u16),
        RuneStatKind::CritDmgPm => *crit_dmg = crit_dmg.saturating_add(val as u16),
        RuneStatKind::ArmorPiercePm => *pierce = pierce.saturating_add(val as u16),
        RuneStatKind::LifestealPm => *lifesteal = lifesteal.saturating_add(val as u16),
        RuneStatKind::HealShieldPm => *heal_shield = heal_shield.saturating_add(val as u16),
        RuneStatKind::ThornsPm => *thorns = thorns.saturating_add(val as u16),
        RuneStatKind::ManaEffPm => *mana_eff = mana_eff.saturating_add(val as u16),
    }
}

#[must_use]
pub fn active_set_bonus_labels(profile: &PlayerProfile, owned_pet: &OwnedPet) -> Vec<String> {
    let mut counts: BTreeMap<RuneSetKind, u8> = BTreeMap::new();
    for uid in owned_pet.equipped_runes.values() {
        if let Some(r) = profile.runes.get(uid) {
            *counts.entry(r.set).or_insert(0) += 1;
        }
    }
    let mut out = Vec::new();
    for (set, c) in counts {
        let name = match set {
            RuneSetKind::LoiSat => "Lôi Sát",
            RuneSetKind::HuyetMa => "Huyết Ma",
            RuneSetKind::BanThach => "Bàn Thạch",
            RuneSetKind::ThienCo => "Thiên Cơ",
            RuneSetKind::PhaQuan => "Phá Quân",
            RuneSetKind::TruongSinh => "Trường Sinh",
        };
        if c >= 4 {
            out.push(format!("{name} (4 món)"));
        } else if c >= 2 {
            out.push(format!("{name} (2 món)"));
        }
    }
    out
}

/// Awakens a Pet's star rank (`1★ -> 6★`) using Evolution-Line Shards + Universal Shards fallback + Beri.
pub fn awaken_pet_star(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    pet_id: &str,
) -> Result<StarAwakenOutcome, ProgressionError> {
    let entry = catalog
        .pet(pet_id)
        .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;
    let current_star = profile
        .owned_pets
        .get(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?
        .star_rank
        .clamp(1, MAX_STAR_RANK);
    if current_star >= MAX_STAR_RANK {
        return Err(ProgressionError::InvalidOperation(format!(
            "Pet '{pet_id}' đã đạt tối đa {MAX_STAR_RANK}★"
        )));
    }

    let required_shards: u32 = 15 + u32::from(current_star) * 15;
    let required_beri: u64 = 400 * u64::from(current_star);
    if profile.beri < required_beri {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: required_beri,
            available: profile.beri,
        });
    }

    let line_available = profile.shard_count(&entry.evolution_line);
    let uni_available = match entry.tier {
        PetTier::Mega => profile.universal_shards_mega,
        PetTier::S | PetTier::Basic => profile.universal_shards_s,
    };
    if line_available.saturating_add(uni_available) < required_shards {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("pet_shards_{}", entry.evolution_line),
            required: u64::from(required_shards),
            available: u64::from(line_available + uni_available),
        });
    }

    let line_spent = line_available.min(required_shards);
    let uni_spent = required_shards - line_spent;
    if line_spent > 0 {
        *profile
            .pet_shards
            .entry(entry.evolution_line.clone())
            .or_insert(0) -= line_spent;
    }
    if uni_spent > 0 {
        match entry.tier {
            PetTier::Mega => profile.universal_shards_mega -= uni_spent,
            PetTier::S | PetTier::Basic => profile.universal_shards_s -= uni_spent,
        }
    }
    profile.beri -= required_beri;

    let new_star = current_star + 1;
    profile
        .owned_pets
        .get_mut(pet_id)
        .expect("verified owned")
        .star_rank = new_star;

    Ok(StarAwakenOutcome {
        pet_id: pet_id.to_string(),
        previous_star: current_star,
        new_star,
        line_shards_spent: line_spent,
        universal_shards_spent: uni_spent,
        beri_spent: required_beri,
    })
}

/// Forges a new Elemental Rune into the player's inventory for slot `1..=6`.
pub fn forge_rune(
    profile: &mut PlayerProfile,
    set: RuneSetKind,
    slot: u8,
    seed: u64,
) -> Result<RuneForgeOutcome, ProgressionError> {
    if !(1..=6).contains(&slot) {
        return Err(ProgressionError::InvalidOperation(
            "Ô Cổ Ngữ phải nằm trong khoảng 1..=6".to_string(),
        ));
    }
    if profile.beri < RUNE_FORGE_BERI_COST {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: RUNE_FORGE_BERI_COST,
            available: profile.beri,
        });
    }
    if profile.tower_emblems < RUNE_FORGE_EMBLEM_COST {
        return Err(ProgressionError::InsufficientResources {
            resource: "tower_emblems".to_string(),
            required: u64::from(RUNE_FORGE_EMBLEM_COST),
            available: u64::from(profile.tower_emblems),
        });
    }

    let mut rng = SplitMix64::from_seed_and_roll(seed, profile.rune_seq);
    let roll = (rng.next_u64() % 1000) as u16;
    let rarity: u8 = if roll < 140 {
        5
    } else if roll < 520 {
        4
    } else {
        3
    };

    let (main_stat, base_val) = match slot {
        1 => (RuneStatKind::AtkPct, 40 + u32::from(rarity) * 14),
        2 => (RuneStatKind::HpPct, 45 + u32::from(rarity) * 15),
        3 => (RuneStatKind::DefPct, 40 + u32::from(rarity) * 14),
        4 => {
            if rng.next_u64().is_multiple_of(2) {
                (RuneStatKind::CritRatePm, 25 + u32::from(rarity) * 10)
            } else {
                (RuneStatKind::CritDmgPm, 60 + u32::from(rarity) * 20)
            }
        }
        5 => {
            if rng.next_u64().is_multiple_of(2) {
                (RuneStatKind::ArmorPiercePm, 25 + u32::from(rarity) * 9)
            } else {
                (RuneStatKind::LifestealPm, 20 + u32::from(rarity) * 8)
            }
        }
        _ => {
            if rng.next_u64().is_multiple_of(2) {
                (RuneStatKind::SpeedFlat, 3 + u32::from(rarity) * 2)
            } else {
                (RuneStatKind::ManaEffPm, 30 + u32::from(rarity) * 12)
            }
        }
    };

    let sub_pool = [
        RuneStatKind::AtkPct,
        RuneStatKind::HpPct,
        RuneStatKind::DefPct,
        RuneStatKind::SpeedFlat,
        RuneStatKind::CritRatePm,
        RuneStatKind::CritDmgPm,
        RuneStatKind::ArmorPiercePm,
        RuneStatKind::LifestealPm,
        RuneStatKind::HealShieldPm,
        RuneStatKind::ThornsPm,
        RuneStatKind::ManaEffPm,
    ];
    let sub_count = usize::from(rarity.saturating_sub(2)).clamp(1, 3);
    let mut substats = Vec::with_capacity(sub_count);
    for _ in 0..sub_count {
        let stat = sub_pool[(rng.next_u64() as usize) % sub_pool.len()];
        let val = match stat {
            RuneStatKind::SpeedFlat => 2 + u32::from(rarity),
            RuneStatKind::CritDmgPm => 35 + u32::from(rarity) * 8,
            _ => 15 + u32::from(rarity) * 5,
        };
        substats.push(RuneSubstat { stat, value: val });
    }

    profile.beri -= RUNE_FORGE_BERI_COST;
    profile.tower_emblems -= RUNE_FORGE_EMBLEM_COST;
    profile.rune_seq = profile.rune_seq.saturating_add(1);
    let uid = format!("rune_{}", profile.rune_seq);
    let rune = OwnedRune {
        uid: uid.clone(),
        set,
        slot,
        rarity,
        level: 0,
        main_stat,
        main_value: base_val,
        substats,
    };
    profile.runes.insert(uid, rune.clone());

    Ok(RuneForgeOutcome {
        rune,
        beri_spent: RUNE_FORGE_BERI_COST,
        tower_emblems_spent: RUNE_FORGE_EMBLEM_COST,
    })
}

pub fn upgrade_rune(
    profile: &mut PlayerProfile,
    rune_uid: &str,
) -> Result<RuneUpgradeOutcome, ProgressionError> {
    let cur = profile
        .runes
        .get(rune_uid)
        .ok_or_else(|| ProgressionError::RuneNotFound(rune_uid.to_string()))?;
    if cur.level >= MAX_RUNE_LEVEL {
        return Err(ProgressionError::InvalidOperation(format!(
            "Cổ Ngữ '{rune_uid}' đã đạt cấp tối đa +{MAX_RUNE_LEVEL}"
        )));
    }
    let cost = 120 + u64::from(cur.level) * 90;
    if profile.beri < cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: cost,
            available: profile.beri,
        });
    }
    profile.beri -= cost;
    let rune = profile.runes.get_mut(rune_uid).expect("verified rune");
    let previous_level = rune.level;
    rune.level += 1;
    let growth = match rune.main_stat {
        RuneStatKind::SpeedFlat => 1,
        RuneStatKind::CritDmgPm => 12,
        _ => 6 + u32::from(rune.rarity),
    };
    rune.main_value = rune.main_value.saturating_add(growth);
    if rune.level.is_multiple_of(3) && !rune.substats.is_empty() {
        let sub_idx = ((rune.level / 3) as usize - 1) % rune.substats.len();
        if let Some(sub) = rune.substats.get_mut(sub_idx) {
            let sub_growth = if sub.stat == RuneStatKind::SpeedFlat {
                1
            } else {
                8
            };
            sub.value = sub.value.saturating_add(sub_growth);
        }
    }
    let updated = rune.clone();
    Ok(RuneUpgradeOutcome {
        rune: updated,
        previous_level,
        new_level: previous_level + 1,
        beri_spent: cost,
    })
}

pub fn equip_rune(
    profile: &mut PlayerProfile,
    pet_id: &str,
    rune_uid: &str,
) -> Result<RuneEquipOutcome, ProgressionError> {
    if !profile.owned_pets.contains_key(pet_id) {
        return Err(ProgressionError::PetNotOwned(pet_id.to_string()));
    }
    let slot = profile
        .runes
        .get(rune_uid)
        .ok_or_else(|| ProgressionError::RuneNotFound(rune_uid.to_string()))?
        .slot;

    // Detach from any other Pet currently wearing this exact rune
    for pet in profile.owned_pets.values_mut() {
        pet.equipped_runes.retain(|_, uid| uid != rune_uid);
    }
    profile
        .owned_pets
        .get_mut(pet_id)
        .expect("verified owned")
        .equipped_runes
        .insert(slot, rune_uid.to_string());

    let pet_snapshot = profile.owned_pets.get(pet_id).expect("verified").clone();
    let bonuses = active_set_bonus_labels(profile, &pet_snapshot);
    Ok(RuneEquipOutcome {
        pet_id: pet_id.to_string(),
        equipped_runes: pet_snapshot.equipped_runes,
        active_set_bonuses: bonuses,
    })
}

pub fn unequip_rune(
    profile: &mut PlayerProfile,
    pet_id: &str,
    slot: u8,
) -> Result<RuneEquipOutcome, ProgressionError> {
    let pet = profile
        .owned_pets
        .get_mut(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;
    pet.equipped_runes.remove(&slot);
    let pet_snapshot = pet.clone();
    let bonuses = active_set_bonus_labels(profile, &pet_snapshot);
    Ok(RuneEquipOutcome {
        pet_id: pet_id.to_string(),
        equipped_runes: pet_snapshot.equipped_runes,
        active_set_bonuses: bonuses,
    })
}

pub fn auto_equip_best_runes(
    profile: &mut PlayerProfile,
    pet_id: &str,
) -> Result<RuneEquipOutcome, ProgressionError> {
    if !profile.owned_pets.contains_key(pet_id) {
        return Err(ProgressionError::PetNotOwned(pet_id.to_string()));
    }
    // Collect runes not equipped by OTHER pets
    let mut occupied: std::collections::HashSet<String> = std::collections::HashSet::new();
    for (other_id, pet) in &profile.owned_pets {
        if other_id != pet_id {
            for uid in pet.equipped_runes.values() {
                occupied.insert(uid.clone());
            }
        }
    }
    let mut best_by_slot: BTreeMap<u8, (u32, String)> = BTreeMap::new();
    for rune in profile.runes.values() {
        if occupied.contains(&rune.uid) {
            continue;
        }
        let score = u32::from(rune.rarity) * 100 + u32::from(rune.level) * 15 + rune.main_value;
        match best_by_slot.get(&rune.slot) {
            Some((best, _)) if *best >= score => {}
            _ => {
                best_by_slot.insert(rune.slot, (score, rune.uid.clone()));
            }
        }
    }
    let pet = profile.owned_pets.get_mut(pet_id).expect("verified");
    for (slot, (_, uid)) in best_by_slot {
        pet.equipped_runes.insert(slot, uid);
    }
    let pet_snapshot = pet.clone();
    let bonuses = active_set_bonus_labels(profile, &pet_snapshot);
    Ok(RuneEquipOutcome {
        pet_id: pet_id.to_string(),
        equipped_runes: pet_snapshot.equipped_runes,
        active_set_bonuses: bonuses,
    })
}
