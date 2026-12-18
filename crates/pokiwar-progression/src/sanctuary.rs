use pokiwar_combat_core::Element;
use serde::{Deserialize, Serialize};

use crate::{
    error::ProgressionError,
    model::{ExpeditionSlot, MailReward, PlayerProfile},
    quests::daily_bucket,
};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CheckInDayDef {
    pub day: u8,
    pub label: String,
    pub rewards: MailReward,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CheckInOutcome {
    pub day_claimed: u8,
    pub rewards: MailReward,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ExpeditionClaimOutcome {
    pub slot_id: String,
    pub beri_gained: u64,
    pub exp_books_gained: u32,
    pub element: Element,
    pub stones_gained: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct MailClaimOutcome {
    pub claimed_ids: Vec<String>,
    pub total_rewards: MailReward,
}

#[must_use]
pub fn checkin_calendar() -> Vec<CheckInDayDef> {
    vec![
        CheckInDayDef {
            day: 1,
            label: "Ngày 1 · Khởi Hành".to_string(),
            rewards: MailReward {
                beri: 800,
                exp_books: 6,
                ..MailReward::default()
            },
        },
        CheckInDayDef {
            day: 2,
            label: "Ngày 2 · Vé Tinh Tú".to_string(),
            rewards: MailReward {
                astral_tickets: 2,
                spirit_essence: 4,
                ..MailReward::default()
            },
        },
        CheckInDayDef {
            day: 3,
            label: "Ngày 3 · Ấn Ký Tháp".to_string(),
            rewards: MailReward {
                beri: 1_200,
                tower_emblems: 45,
                exp_books: 8,
                ..MailReward::default()
            },
        },
        CheckInDayDef {
            day: 4,
            label: "Ngày 4 · Đấu Trường".to_string(),
            rewards: MailReward {
                arena_medals: 70,
                astral_tickets: 2,
                ..MailReward::default()
            },
        },
        CheckInDayDef {
            day: 5,
            label: "Ngày 5 · Hồn Hộ Vệ".to_string(),
            rewards: MailReward {
                guardian_soul: 2,
                spirit_essence: 8,
                beri: 1_500,
                ..MailReward::default()
            },
        },
        CheckInDayDef {
            day: 6,
            label: "Ngày 6 · Luyện Cấp".to_string(),
            rewards: MailReward {
                exp_books: 15,
                friendship_points: 250,
                ..MailReward::default()
            },
        },
        CheckInDayDef {
            day: 7,
            label: "Ngày 7 · Đại Lễ Thánh Địa".to_string(),
            rewards: MailReward {
                beri: 3_000,
                astral_tickets: 5,
                guardian_soul: 2,
                exp_books: 12,
                ..MailReward::default()
            },
        },
    ]
}

fn apply_mail_reward(profile: &mut PlayerProfile, r: MailReward) {
    profile.beri = profile.beri.saturating_add(r.beri);
    profile.exp_books = profile.exp_books.saturating_add(r.exp_books);
    profile.astral_tickets = profile.astral_tickets.saturating_add(r.astral_tickets);
    profile.spirit_essence = profile.spirit_essence.saturating_add(r.spirit_essence);
    profile.guardian_soul = profile.guardian_soul.saturating_add(r.guardian_soul);
    profile.tower_emblems = profile.tower_emblems.saturating_add(r.tower_emblems);
    profile.arena_medals = profile.arena_medals.saturating_add(r.arena_medals);
    profile.friendship_points = profile
        .friendship_points
        .saturating_add(r.friendship_points);
}

fn merge_mail_reward(acc: &mut MailReward, r: MailReward) {
    acc.beri = acc.beri.saturating_add(r.beri);
    acc.exp_books = acc.exp_books.saturating_add(r.exp_books);
    acc.astral_tickets = acc.astral_tickets.saturating_add(r.astral_tickets);
    acc.spirit_essence = acc.spirit_essence.saturating_add(r.spirit_essence);
    acc.guardian_soul = acc.guardian_soul.saturating_add(r.guardian_soul);
    acc.tower_emblems = acc.tower_emblems.saturating_add(r.tower_emblems);
    acc.arena_medals = acc.arena_medals.saturating_add(r.arena_medals);
    acc.friendship_points = acc.friendship_points.saturating_add(r.friendship_points);
}

pub fn claim_daily_checkin(
    profile: &mut PlayerProfile,
    now_epoch_secs: u64,
) -> Result<CheckInOutcome, ProgressionError> {
    let bucket = daily_bucket(now_epoch_secs);
    if profile.sanctuary.last_checkin_bucket == bucket {
        return Err(ProgressionError::InvalidOperation(
            "Bạn đã điểm danh 7 ngày hôm nay rồi!".to_string(),
        ));
    }
    let next_day = (profile.sanctuary.checkin_day % 7) + 1;
    let cal = checkin_calendar();
    let def = &cal[usize::from(next_day - 1)];
    apply_mail_reward(profile, def.rewards);
    profile.sanctuary.checkin_day = next_day;
    profile.sanctuary.last_checkin_bucket = bucket;
    Ok(CheckInOutcome {
        day_claimed: next_day,
        rewards: def.rewards,
    })
}

pub fn start_expedition(
    profile: &mut PlayerProfile,
    slot_id: &str,
    pet_ids: Vec<String>,
    element: Element,
    now_epoch_secs: u64,
) -> Result<ExpeditionSlot, ProgressionError> {
    if pet_ids.is_empty() || pet_ids.len() > 3 {
        return Err(ProgressionError::InvalidOperation(
            "Đội Thám Hiểm cần từ 1 đến 3 Pet".to_string(),
        ));
    }
    for id in &pet_ids {
        if !profile.owned_pets.contains_key(id) {
            return Err(ProgressionError::PetNotOwned(id.clone()));
        }
    }
    if profile
        .sanctuary
        .expeditions
        .iter()
        .any(|e| e.slot_id == slot_id)
    {
        return Err(ProgressionError::InvalidOperation(format!(
            "Tuyến Thám Hiểm '{slot_id}' đang hoạt động"
        )));
    }
    if profile.sanctuary.expeditions.len() >= 3 {
        return Err(ProgressionError::InvalidOperation(
            "Tối đa 3 Tuyến Thám Hiểm chạy đồng thời".to_string(),
        ));
    }
    let count_mult = pet_ids.len() as u32;
    let slot = ExpeditionSlot {
        slot_id: slot_id.to_string(),
        title: format!("Viễn Chinh Thánh Địa ({count_mult} Pet)"),
        pet_ids,
        started_at_epoch: now_epoch_secs,
        duration_secs: 60, // Short 60s patrol for fast responsive gameplay feel
        reward_beri: 450 * u64::from(count_mult),
        reward_exp_books: 3 * count_mult,
        reward_element: element,
        reward_stones: 4 * count_mult,
    };
    profile.sanctuary.expeditions.push(slot.clone());
    Ok(slot)
}

pub fn claim_expedition(
    profile: &mut PlayerProfile,
    slot_id: &str,
    now_epoch_secs: u64,
) -> Result<ExpeditionClaimOutcome, ProgressionError> {
    let idx = profile
        .sanctuary
        .expeditions
        .iter()
        .position(|e| e.slot_id == slot_id)
        .ok_or_else(|| {
            ProgressionError::InvalidOperation(format!(
                "Không tìm thấy Tuyến Thám Hiểm '{slot_id}'"
            ))
        })?;
    let slot = &profile.sanctuary.expeditions[idx];
    let elapsed = now_epoch_secs.saturating_sub(slot.started_at_epoch);
    // Allow immediate proportional claim if at least 10s elapsed (or full after duration_secs)
    let ratio_pm: u64 = if elapsed >= slot.duration_secs {
        1000
    } else if elapsed >= 5 {
        ((elapsed * 1000) / slot.duration_secs.max(1)).max(250)
    } else {
        return Err(ProgressionError::InvalidOperation(format!(
            "Đội Thám Hiểm vừa xuất phát — chờ {} giây nữa để thu hoạch!",
            5u64.saturating_sub(elapsed)
        )));
    };
    let slot = profile.sanctuary.expeditions.remove(idx);
    let beri_gained = (slot.reward_beri * ratio_pm / 1000).max(100);
    let exp_books_gained = ((u64::from(slot.reward_exp_books) * ratio_pm) / 1000).max(1) as u32;
    let stones_gained = ((u64::from(slot.reward_stones) * ratio_pm) / 1000).max(1) as u32;

    profile.beri = profile.beri.saturating_add(beri_gained);
    profile.exp_books = profile.exp_books.saturating_add(exp_books_gained);
    profile
        .element_stones
        .add(slot.reward_element, stones_gained);

    Ok(ExpeditionClaimOutcome {
        slot_id: slot.slot_id,
        beri_gained,
        exp_books_gained,
        element: slot.reward_element,
        stones_gained,
    })
}

pub fn claim_mail(
    profile: &mut PlayerProfile,
    mail_id: &str,
) -> Result<MailClaimOutcome, ProgressionError> {
    let entry = profile
        .sanctuary
        .mail
        .iter_mut()
        .find(|m| m.id == mail_id)
        .ok_or_else(|| ProgressionError::MailNotFound(mail_id.to_string()))?;
    if entry.claimed {
        return Err(ProgressionError::MailAlreadyClaimed(mail_id.to_string()));
    }
    let rewards = entry.rewards;
    entry.claimed = true;
    apply_mail_reward(profile, rewards);
    Ok(MailClaimOutcome {
        claimed_ids: vec![mail_id.to_string()],
        total_rewards: rewards,
    })
}

pub fn claim_all_mail(profile: &mut PlayerProfile) -> MailClaimOutcome {
    let mut claimed_ids = Vec::new();
    let mut total_rewards = MailReward::default();
    for entry in &mut profile.sanctuary.mail {
        if !entry.claimed {
            entry.claimed = true;
            claimed_ids.push(entry.id.clone());
            merge_mail_reward(&mut total_rewards, entry.rewards);
        }
    }
    apply_mail_reward(profile, total_rewards);
    MailClaimOutcome {
        claimed_ids,
        total_rewards,
    }
}
