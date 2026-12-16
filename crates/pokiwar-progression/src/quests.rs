use serde::{Deserialize, Serialize};

use crate::{
    catalog::{PetTier, ProgressionCatalog, StageKind},
    error::ProgressionError,
    model::{ActivityCounters, PlayerProfile},
};

pub const SECONDS_PER_DAY: u64 = 86_400;
const SECONDS_PER_WEEK: u64 = 7 * SECONDS_PER_DAY;
const EPOCH_WEEK_OFFSET_SECS: u64 = 3 * SECONDS_PER_DAY;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuestScope {
    Daily,
    Weekly,
    Achievement,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct QuestStatus {
    pub id: String,
    pub scope: QuestScope,
    pub title: String,
    pub description: String,
    pub progress: u64,
    pub target: u64,
    pub completed: bool,
    pub claimed: bool,
    pub reward_beri: u64,
    pub reward_spirit_essence: u32,
    pub reward_guardian_soul: u32,
    pub reward_tier1_orbs: u32,
    pub reward_tier2_orbs: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct QuestClaimOutcome {
    pub quest_id: String,
    pub scope: QuestScope,
    pub title: String,
    pub beri_gained: u64,
    pub spirit_essence_gained: u32,
    pub guardian_soul_gained: u32,
    pub tier1_orbs_gained: u32,
    pub tier2_orbs_gained: u32,
}

#[derive(Clone, Copy)]
struct QuestDef {
    id: &'static str,
    scope: QuestScope,
    title: &'static str,
    description: &'static str,
    target: u64,
    reward_beri: u64,
    reward_spirit_essence: u32,
    reward_guardian_soul: u32,
    reward_tier1_orbs: u32,
    reward_tier2_orbs: u32,
}

const QUEST_DEFS: [QuestDef; 16] = [
    QuestDef {
        id: "daily_pve_3",
        scope: QuestScope::Daily,
        title: "Chiến Thắng PvE Hằng Ngày",
        description: "Thắng 3 trận Chiến Dịch PvE trong ngày.",
        target: 3,
        reward_beri: 250,
        reward_spirit_essence: 3,
        reward_guardian_soul: 0,
        reward_tier1_orbs: 1,
        reward_tier2_orbs: 0,
    },
    QuestDef {
        id: "daily_orb_1",
        scope: QuestScope::Daily,
        title: "Triệu Hồi Ngọc Cầu",
        description: "Mở 1 Ngọc Cầu Thu Phục trong ngày.",
        target: 1,
        reward_beri: 180,
        reward_spirit_essence: 2,
        reward_guardian_soul: 0,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 0,
    },
    QuestDef {
        id: "daily_pvp_1",
        scope: QuestScope::Daily,
        title: "Đấu Trường Mỗi Ngày",
        description: "Hoàn thành 1 trận Đấu Trường PvP trong ngày.",
        target: 1,
        reward_beri: 300,
        reward_spirit_essence: 0,
        reward_guardian_soul: 1,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 0,
    },
    QuestDef {
        id: "weekly_pve_12",
        scope: QuestScope::Weekly,
        title: "Chinh Phạt Tuần",
        description: "Thắng 12 trận Chiến Dịch PvE trong tuần.",
        target: 12,
        reward_beri: 900,
        reward_spirit_essence: 8,
        reward_guardian_soul: 0,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
    },
    QuestDef {
        id: "weekly_pvp_5",
        scope: QuestScope::Weekly,
        title: "Chiến Tướng Đấu Trường",
        description: "Thắng 5 trận PvP trong tuần.",
        target: 5,
        reward_beri: 1200,
        reward_spirit_essence: 0,
        reward_guardian_soul: 3,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
    },
    QuestDef {
        id: "weekly_nurture_5",
        scope: QuestScope::Weekly,
        title: "Bồi Dưỡng Linh Thú",
        description: "Tăng cấp hoặc tiến hóa Pet/Thẻ Bài 5 lần trong tuần.",
        target: 5,
        reward_beri: 750,
        reward_spirit_essence: 6,
        reward_guardian_soul: 0,
        reward_tier1_orbs: 2,
        reward_tier2_orbs: 0,
    },
    QuestDef {
        id: "ach_collect_3_pets",
        scope: QuestScope::Achievement,
        title: "Nhà Sưu Tập Linh Thú",
        description: "Sở hữu ít nhất 3 Linh Thú khác nhau.",
        target: 3,
        reward_beri: 600,
        reward_spirit_essence: 5,
        reward_guardian_soul: 0,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
    },
    QuestDef {
        id: "ach_first_evolution",
        scope: QuestScope::Achievement,
        title: "Bước Tiến Hóa Đầu Tiên",
        description: "Tiến hóa Linh Thú lên bậc S hoặc Mega.",
        target: 1,
        reward_beri: 1000,
        reward_spirit_essence: 0,
        reward_guardian_soul: 3,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
    },
    QuestDef {
        id: "ach_pvp_10_wins",
        scope: QuestScope::Achievement,
        title: "Danh Tướng Pokiwar",
        description: "Đạt tổng cộng 10 trận thắng PvP.",
        target: 10,
        reward_beri: 2000,
        reward_spirit_essence: 0,
        reward_guardian_soul: 6,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 2,
    },
    QuestDef {
        id: "ach_pve_boss_1",
        scope: QuestScope::Achievement,
        title: "Hạ Gục Thủ Lĩnh Vùng",
        description: "Đánh bại ít nhất 1 Boss ải Chiến Dịch.",
        target: 1,
        reward_beri: 1500,
        reward_spirit_essence: 10,
        reward_guardian_soul: 2,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 0,
    },
    QuestDef {
        id: "daily_world_boss_1",
        scope: QuestScope::Daily,
        title: "Thử Thách Boss Thế Giới",
        description: "Hoàn thành 1 lượt đánh Boss Thế Giới trong ngày.",
        target: 1,
        reward_beri: 320,
        reward_spirit_essence: 4,
        reward_guardian_soul: 1,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 0,
    },
    QuestDef {
        id: "weekly_world_boss_15k",
        scope: QuestScope::Weekly,
        title: "Chuyên Gia Raid Boss",
        description: "Gây tổng cộng 15.000 sát thương lên Boss Thế Giới trong tuần.",
        target: 15_000,
        reward_beri: 1500,
        reward_spirit_essence: 10,
        reward_guardian_soul: 3,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
    },
    QuestDef {
        id: "ach_collect_10_pets",
        scope: QuestScope::Achievement,
        title: "Đội Hình Tinh Anh",
        description: "Sở hữu ít nhất 10 Linh Thú khác nhau.",
        target: 10,
        reward_beri: 1200,
        reward_spirit_essence: 8,
        reward_guardian_soul: 2,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
    },
    QuestDef {
        id: "ach_collect_25_pets",
        scope: QuestScope::Achievement,
        title: "Đại Sưu Tập Sổ Tay",
        description: "Sở hữu ít nhất 25 Linh Thú khác nhau.",
        target: 25,
        reward_beri: 3000,
        reward_spirit_essence: 18,
        reward_guardian_soul: 6,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 2,
    },
    QuestDef {
        id: "ach_pve_boss_5",
        scope: QuestScope::Achievement,
        title: "Chinh Phục Ngũ Đại Thủ Lĩnh",
        description: "Đánh bại tất cả 5 Boss ải Chiến Dịch.",
        target: 5,
        reward_beri: 2500,
        reward_spirit_essence: 15,
        reward_guardian_soul: 5,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 2,
    },
    QuestDef {
        id: "ach_mega_evolution_1",
        scope: QuestScope::Achievement,
        title: "Thức Tỉnh Bậc Mega",
        description: "Sở hữu ít nhất 1 Linh Thú tiến hóa bậc Mega.",
        target: 1,
        reward_beri: 2200,
        reward_spirit_essence: 12,
        reward_guardian_soul: 4,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 2,
    },
];

#[must_use]
pub const fn daily_bucket(now_epoch_secs: u64) -> u64 {
    now_epoch_secs / SECONDS_PER_DAY
}

#[must_use]
pub const fn weekly_bucket(now_epoch_secs: u64) -> u64 {
    now_epoch_secs.saturating_add(EPOCH_WEEK_OFFSET_SECS) / SECONDS_PER_WEEK
}

pub fn sync_activity_buckets(activity: &mut ActivityCounters, now_epoch_secs: u64) {
    let d_bucket = daily_bucket(now_epoch_secs);
    if activity.daily_bucket != d_bucket {
        activity.daily_bucket = d_bucket;
        activity.daily_pve_wins = 0;
        activity.daily_orbs_opened = 0;
        activity.daily_pvp_matches = 0;
        activity.daily_world_boss_runs = 0;
    }
    let w_bucket = weekly_bucket(now_epoch_secs);
    if activity.weekly_bucket != w_bucket {
        activity.weekly_bucket = w_bucket;
        activity.weekly_pve_wins = 0;
        activity.weekly_pvp_wins = 0;
        activity.weekly_upgrades_and_evolutions = 0;
        activity.weekly_world_boss_damage = 0;
    }
}

pub fn record_pve_win_activity(profile: &mut PlayerProfile, now_epoch_secs: u64) {
    sync_activity_buckets(&mut profile.activity, now_epoch_secs);
    profile.activity.daily_pve_wins = profile.activity.daily_pve_wins.saturating_add(1);
    profile.activity.weekly_pve_wins = profile.activity.weekly_pve_wins.saturating_add(1);
}

pub fn record_orb_open_activity(profile: &mut PlayerProfile, count: u32, now_epoch_secs: u64) {
    sync_activity_buckets(&mut profile.activity, now_epoch_secs);
    profile.activity.daily_orbs_opened = profile.activity.daily_orbs_opened.saturating_add(count);
}

pub fn record_nurture_activity(profile: &mut PlayerProfile, now_epoch_secs: u64) {
    sync_activity_buckets(&mut profile.activity, now_epoch_secs);
    profile.activity.weekly_upgrades_and_evolutions = profile
        .activity
        .weekly_upgrades_and_evolutions
        .saturating_add(1);
}

pub fn record_pvp_match_activity(profile: &mut PlayerProfile, won: bool, now_epoch_secs: u64) {
    sync_activity_buckets(&mut profile.activity, now_epoch_secs);
    profile.activity.daily_pvp_matches = profile.activity.daily_pvp_matches.saturating_add(1);
    profile.activity.total_pvp_matches = profile.activity.total_pvp_matches.saturating_add(1);
    if won {
        profile.activity.weekly_pvp_wins = profile.activity.weekly_pvp_wins.saturating_add(1);
        profile.activity.total_pvp_wins = profile.activity.total_pvp_wins.saturating_add(1);
    }
}

pub fn record_world_boss_activity(
    profile: &mut PlayerProfile,
    damage_dealt: u32,
    now_epoch_secs: u64,
) {
    sync_activity_buckets(&mut profile.activity, now_epoch_secs);
    profile.activity.daily_world_boss_runs =
        profile.activity.daily_world_boss_runs.saturating_add(1);
    profile.activity.total_world_boss_runs =
        profile.activity.total_world_boss_runs.saturating_add(1);
    profile.activity.weekly_world_boss_damage = profile
        .activity
        .weekly_world_boss_damage
        .saturating_add(u64::from(damage_dealt));
    profile.activity.total_world_boss_damage = profile
        .activity
        .total_world_boss_damage
        .saturating_add(u64::from(damage_dealt));
}

fn quest_progress(
    def: &QuestDef,
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    d_bucket: u64,
    w_bucket: u64,
) -> u64 {
    let same_day = profile.activity.daily_bucket == d_bucket;
    let same_week = profile.activity.weekly_bucket == w_bucket;
    match def.id {
        "daily_pve_3" => {
            if same_day {
                u64::from(profile.activity.daily_pve_wins)
            } else {
                0
            }
        }
        "daily_orb_1" => {
            if same_day {
                u64::from(profile.activity.daily_orbs_opened)
            } else {
                0
            }
        }
        "daily_pvp_1" => {
            if same_day {
                u64::from(profile.activity.daily_pvp_matches)
            } else {
                0
            }
        }
        "weekly_pve_12" => {
            if same_week {
                u64::from(profile.activity.weekly_pve_wins)
            } else {
                0
            }
        }
        "weekly_pvp_5" => {
            if same_week {
                u64::from(profile.activity.weekly_pvp_wins)
            } else {
                0
            }
        }
        "weekly_nurture_5" => {
            if same_week {
                u64::from(profile.activity.weekly_upgrades_and_evolutions)
            } else {
                0
            }
        }
        "ach_collect_3_pets" => profile.owned_pets.len() as u64,
        "ach_first_evolution" => {
            let has_evolved_pet = profile.owned_pets.keys().any(|pet_id| {
                catalog
                    .pet(pet_id)
                    .is_some_and(|pet| !pet.fixed_legendary && pet.tier != PetTier::Basic)
            });
            if has_evolved_pet {
                profile.activity.total_evolutions.max(1)
            } else {
                profile.activity.total_evolutions
            }
        }
        "ach_pvp_10_wins" => profile.activity.total_pvp_wins,
        "ach_pve_boss_1" | "ach_pve_boss_5" => catalog
            .stages
            .iter()
            .filter(|stage| {
                stage.stage_kind == StageKind::Boss
                    && profile
                        .stage_progress
                        .get(&stage.id)
                        .is_some_and(|prog| prog.wins >= 1)
            })
            .count() as u64,
        "daily_world_boss_1" => {
            if same_day {
                u64::from(profile.activity.daily_world_boss_runs)
            } else {
                0
            }
        }
        "weekly_world_boss_15k" => {
            if same_week {
                profile.activity.weekly_world_boss_damage
            } else {
                0
            }
        }
        "ach_collect_10_pets" | "ach_collect_25_pets" => profile.owned_pets.len() as u64,
        "ach_mega_evolution_1" => profile
            .owned_pets
            .keys()
            .filter(|pet_id| {
                catalog
                    .pet(pet_id)
                    .is_some_and(|pet| !pet.fixed_legendary && pet.tier == PetTier::Mega)
            })
            .count() as u64,
        _ => 0,
    }
}

fn is_quest_claimed(def: &QuestDef, profile: &PlayerProfile, d_bucket: u64, w_bucket: u64) -> bool {
    match def.scope {
        QuestScope::Daily => profile.claimed_quests.get(def.id).copied() == Some(d_bucket),
        QuestScope::Weekly => profile.claimed_quests.get(def.id).copied() == Some(w_bucket),
        QuestScope::Achievement => profile.claimed_quests.contains_key(def.id),
    }
}

#[must_use]
pub fn list_quest_statuses(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    now_epoch_secs: u64,
) -> Vec<QuestStatus> {
    let d_bucket = daily_bucket(now_epoch_secs);
    let w_bucket = weekly_bucket(now_epoch_secs);
    QUEST_DEFS
        .iter()
        .map(|def| {
            let raw_progress = quest_progress(def, catalog, profile, d_bucket, w_bucket);
            let progress = raw_progress.min(def.target);
            let completed = raw_progress >= def.target;
            let claimed = is_quest_claimed(def, profile, d_bucket, w_bucket);
            QuestStatus {
                id: def.id.to_string(),
                scope: def.scope,
                title: def.title.to_string(),
                description: def.description.to_string(),
                progress,
                target: def.target,
                completed,
                claimed,
                reward_beri: def.reward_beri,
                reward_spirit_essence: def.reward_spirit_essence,
                reward_guardian_soul: def.reward_guardian_soul,
                reward_tier1_orbs: def.reward_tier1_orbs,
                reward_tier2_orbs: def.reward_tier2_orbs,
            }
        })
        .collect()
}

pub fn claim_quest(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    quest_id: &str,
    now_epoch_secs: u64,
) -> Result<QuestClaimOutcome, ProgressionError> {
    let Some(def) = QUEST_DEFS.iter().find(|q| q.id == quest_id) else {
        return Err(ProgressionError::QuestNotFound(quest_id.to_string()));
    };

    sync_activity_buckets(&mut profile.activity, now_epoch_secs);
    let d_bucket = daily_bucket(now_epoch_secs);
    let w_bucket = weekly_bucket(now_epoch_secs);

    if is_quest_claimed(def, profile, d_bucket, w_bucket) {
        return Err(ProgressionError::QuestAlreadyClaimed(quest_id.to_string()));
    }

    let progress = quest_progress(def, catalog, profile, d_bucket, w_bucket);
    if progress < def.target {
        return Err(ProgressionError::QuestNotCompleted {
            quest_id: quest_id.to_string(),
            progress,
            target: def.target,
        });
    }

    profile.beri = profile.beri.saturating_add(def.reward_beri);
    profile.spirit_essence = profile
        .spirit_essence
        .saturating_add(def.reward_spirit_essence);
    profile.guardian_soul = profile
        .guardian_soul
        .saturating_add(def.reward_guardian_soul);
    if def.reward_tier1_orbs > 0 {
        profile.capture_orbs.add(1, def.reward_tier1_orbs)?;
    }
    if def.reward_tier2_orbs > 0 {
        profile.capture_orbs.add(2, def.reward_tier2_orbs)?;
    }

    let claim_stamp = match def.scope {
        QuestScope::Daily => d_bucket,
        QuestScope::Weekly => w_bucket,
        QuestScope::Achievement => 1,
    };
    profile
        .claimed_quests
        .insert(def.id.to_string(), claim_stamp);

    Ok(QuestClaimOutcome {
        quest_id: def.id.to_string(),
        scope: def.scope,
        title: def.title.to_string(),
        beri_gained: def.reward_beri,
        spirit_essence_gained: def.reward_spirit_essence,
        guardian_soul_gained: def.reward_guardian_soul,
        tier1_orbs_gained: def.reward_tier1_orbs,
        tier2_orbs_gained: def.reward_tier2_orbs,
    })
}
