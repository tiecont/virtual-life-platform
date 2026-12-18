use std::collections::BTreeSet;

use pokiwar_combat_core::{
    CombatConfig, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_RAGE,
    DEFAULT_SECOND_ACTOR_BONUS_SHIELD, Side,
};
use serde::{Deserialize, Serialize};

use crate::{
    catalog::{ALL_ELEMENTS, PetCatalogEntry, ProgressionCatalog, StageKind, scale_stat_pm},
    engine::resolve_pet_combat_unit,
    error::ProgressionError,
    model::PlayerProfile,
    quests::record_world_boss_activity,
};

pub const WORLD_BOSS_HP: u32 = 12_000;
pub const WORLD_BOSS_LEVEL: u8 = 30;
pub const WORLD_BOSS_MAX_TURNS: u16 = 20;
pub const WORLD_BOSS_DAILY_ATTEMPTS: u32 = 3;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct WorldBossMilestoneDef {
    pub threshold: u32,
    pub reward_beri: u64,
    pub reward_spirit_essence: u32,
    pub reward_guardian_soul: u32,
    pub reward_tier2_orbs: u32,
    pub reward_tier3_orbs: u32,
}

pub const WORLD_BOSS_MILESTONES: [WorldBossMilestoneDef; 3] = [
    WorldBossMilestoneDef {
        threshold: 2_500,
        reward_beri: 600,
        reward_spirit_essence: 4,
        reward_guardian_soul: 0,
        reward_tier2_orbs: 1,
        reward_tier3_orbs: 0,
    },
    WorldBossMilestoneDef {
        threshold: 7_500,
        reward_beri: 1_400,
        reward_spirit_essence: 8,
        reward_guardian_soul: 2,
        reward_tier2_orbs: 1,
        reward_tier3_orbs: 0,
    },
    WorldBossMilestoneDef {
        threshold: 15_000,
        reward_beri: 2_800,
        reward_spirit_essence: 15,
        reward_guardian_soul: 5,
        reward_tier2_orbs: 0,
        reward_tier3_orbs: 1,
    },
];

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct WorldBossRewardOutcome {
    pub damage_dealt: u32,
    pub defeated_boss: bool,
    pub golden_hour: bool,
    pub beri_gained: u64,
    pub spirit_essence_gained: u32,
    pub guardian_soul_gained: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct WorldBossMilestoneOutcome {
    pub threshold: u32,
    pub beri_gained: u64,
    pub spirit_essence_gained: u32,
    pub guardian_soul_gained: u32,
    pub tier2_orbs_gained: u32,
    pub tier3_orbs_gained: u32,
}

#[must_use]
pub const fn world_boss_milestones() -> &'static [WorldBossMilestoneDef] {
    &WORLD_BOSS_MILESTONES
}

/// Returns whether UTC timestamp `now_epoch_secs` falls inside World Boss Golden Hour
/// (`12:00..14:00` or `19:00..22:00` UTC), granting `1.5x` Beri and Spirit Essence.
#[must_use]
pub const fn is_world_boss_golden_hour(now_epoch_secs: u64) -> bool {
    let hour = (now_epoch_secs / 3600) % 24;
    (hour >= 12 && hour < 14) || (hour >= 19 && hour < 22)
}

/// Selects today's World Boss from `catalog`: prefers unique Form 3 campaign Bosses
/// (`stage_kind == Boss`), falling back to highest-rank Form 3 apex Pets across elements.
pub fn select_world_boss_for_day(
    catalog: &ProgressionCatalog,
    day_bucket: u64,
) -> Result<&PetCatalogEntry, ProgressionError> {
    let mut bosses: Vec<&PetCatalogEntry> = Vec::new();
    let mut seen: BTreeSet<&str> = BTreeSet::new();

    for stage in &catalog.stages {
        if stage.stage_kind == StageKind::Boss
            && let Some(pet) = catalog.pet(&stage.enemy_pet_id)
            && pet.form == 3
            && seen.insert(pet.id.as_str())
        {
            bosses.push(pet);
        }
    }

    if bosses.is_empty() {
        for element in ALL_ELEMENTS {
            if let Some(apex) = catalog
                .pets
                .iter()
                .filter(|pet| pet.form == 3 && pet.element == element)
                .max_by(|a, b| a.rank.cmp(&b.rank).then_with(|| b.id.cmp(&a.id)))
                && seen.insert(apex.id.as_str())
            {
                bosses.push(apex);
            }
        }
    }

    if bosses.is_empty() {
        let mut form3: Vec<&PetCatalogEntry> =
            catalog.pets.iter().filter(|pet| pet.form == 3).collect();
        form3.sort_by(|a, b| b.rank.cmp(&a.rank).then_with(|| a.id.cmp(&b.id)));
        bosses = form3;
    }

    if bosses.is_empty() {
        return Err(ProgressionError::CatalogInvalid(vec![
            "no form-3 apex world boss entries available in catalog".to_string(),
        ]));
    }
    let idx = usize::try_from(day_bucket % (bosses.len() as u64)).unwrap_or(0);
    Ok(bosses[idx])
}

/// Builds a deterministic Lv 30, 12,000 HP, 20-turn Raid [`CombatConfig`] against today's World Boss.
pub fn build_world_boss_match_config(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    player_pet_id: &str,
    day_bucket: u64,
) -> Result<(CombatConfig, PetCatalogEntry), ProgressionError> {
    let (player_config, player_ultimate, player_rage, player_passive) =
        resolve_pet_combat_unit(catalog, profile, player_pet_id)?;
    let boss_entry = select_world_boss_for_day(catalog, day_bucket)?.clone();

    let mut boss_config = catalog.effective_pet_config(&boss_entry.id, WORLD_BOSS_LEVEL)?;
    boss_config.max_hp = WORLD_BOSS_HP;
    boss_config.atk = scale_stat_pm(boss_config.atk, 150);
    boss_config.max_shield = boss_config.max_shield.max(600);

    let boss_ultimate = catalog.ultimate_card_for_pet(&boss_entry.id)?;
    let boss_rage = catalog.rage_skill_for_pet(&boss_entry.id)?;
    let boss_passive = catalog.passive_for_pet(&boss_entry.id)?;

    let mut config = CombatConfig::from_four_layer(
        WORLD_BOSS_MAX_TURNS,
        player_config,
        boss_config,
        [Some(player_passive), Some(boss_passive)],
        [Some(player_rage), Some(boss_rage)],
        [player_ultimate, boss_ultimate],
        Some(Side::Player),
    );
    config.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
    config.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
    config.second_actor_bonus_rage = DEFAULT_SECOND_ACTOR_BONUS_RAGE;

    Ok((config, boss_entry))
}

/// Grants Beri, Spirit Essence, and Guardian Soul from a verified World Boss raid run,
/// applying the 1.5x Golden Hour multiplier when active and updating quest activity counters.
pub fn apply_world_boss_attempt_rewards(
    profile: &mut PlayerProfile,
    damage_dealt: u32,
    defeated_boss: bool,
    now_epoch_secs: u64,
) -> WorldBossRewardOutcome {
    let golden_hour = is_world_boss_golden_hour(now_epoch_secs);
    let base_beri = 150u64 + u64::from(damage_dealt / 25) + if defeated_boss { 400 } else { 0 };
    let base_spirit = ((damage_dealt / 1_500) + if defeated_boss { 2 } else { 1 }).min(12);
    let guardian_soul = if defeated_boss {
        2
    } else if damage_dealt >= 4_000 {
        1
    } else {
        0
    };

    let beri_gained = if golden_hour {
        (base_beri * 3) / 2
    } else {
        base_beri
    };
    let spirit_essence_gained = if golden_hour {
        (base_spirit * 3) / 2
    } else {
        base_spirit
    };

    profile.beri = profile.beri.saturating_add(beri_gained);
    profile.spirit_essence = profile.spirit_essence.saturating_add(spirit_essence_gained);
    profile.guardian_soul = profile.guardian_soul.saturating_add(guardian_soul);
    record_world_boss_activity(profile, damage_dealt, now_epoch_secs);

    WorldBossRewardOutcome {
        damage_dealt,
        defeated_boss,
        golden_hour,
        beri_gained,
        spirit_essence_gained,
        guardian_soul_gained: guardian_soul,
    }
}

/// Claims a daily cumulative World Boss damage milestone (`2_500`, `7_500`, or `15_000`).
pub fn claim_world_boss_milestone(
    profile: &mut PlayerProfile,
    total_damage: u64,
    claimed_milestones: &mut BTreeSet<u32>,
    threshold: u32,
) -> Result<WorldBossMilestoneOutcome, ProgressionError> {
    let def = WORLD_BOSS_MILESTONES
        .iter()
        .find(|m| m.threshold == threshold)
        .ok_or(ProgressionError::WorldBossMilestoneNotFound(threshold))?;

    if claimed_milestones.contains(&threshold) {
        return Err(ProgressionError::WorldBossMilestoneAlreadyClaimed(
            threshold,
        ));
    }
    if total_damage < u64::from(def.threshold) {
        return Err(ProgressionError::WorldBossMilestoneNotReached {
            threshold: def.threshold,
            total_damage,
        });
    }

    profile.beri = profile.beri.saturating_add(def.reward_beri);
    profile.spirit_essence = profile
        .spirit_essence
        .saturating_add(def.reward_spirit_essence);
    profile.guardian_soul = profile
        .guardian_soul
        .saturating_add(def.reward_guardian_soul);
    if def.reward_tier2_orbs > 0 {
        profile.capture_orbs.add(2, def.reward_tier2_orbs)?;
    }
    if def.reward_tier3_orbs > 0 {
        profile.capture_orbs.add(3, def.reward_tier3_orbs)?;
    }
    claimed_milestones.insert(threshold);

    Ok(WorldBossMilestoneOutcome {
        threshold: def.threshold,
        beri_gained: def.reward_beri,
        spirit_essence_gained: def.reward_spirit_essence,
        guardian_soul_gained: def.reward_guardian_soul,
        tier2_orbs_gained: def.reward_tier2_orbs,
        tier3_orbs_gained: def.reward_tier3_orbs,
    })
}
