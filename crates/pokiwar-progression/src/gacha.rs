use pokiwar_combat_core::Element;
use serde::{Deserialize, Serialize};

use crate::{
    catalog::{ALL_ELEMENTS, PetCatalogEntry, PetRank, ProgressionCatalog, element_name},
    engine::grant_pet_or_shards,
    error::ProgressionError,
    model::{BannerPityState, PetGrantOutcome, PlayerProfile, PullHistoryEntry},
    quests::daily_bucket,
    rng::SplitMix64,
};

pub const SOFT_PITY_START: u32 = 55;
pub const HARD_PITY_LIMIT: u32 = 75;
pub const NEWBIE_HARD_PITY: u32 = 20;
pub const FRIENDSHIP_HARD_PITY: u32 = 40;
pub const SPARK_EXCHANGE_COST: u32 = 100;
pub const MAX_PULL_HISTORY: usize = 50;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BannerCurrency {
    AstralOrBeri,
    FriendshipPoints,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BannerInfo {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    pub badge: String,
    pub pity_pool: String,
    pub currency: BannerCurrency,
    pub ticket_cost: u32,
    pub beri_fallback_cost: u64,
    pub friendship_cost: u32,
    pub featured_pet_id: String,
    pub featured_pet_name: String,
    pub featured_pet_element: Element,
    pub featured_pet_rank: PetRank,
    pub featured_pet_form: u8,
    pub exclusive_featured: bool,
    pub rate_up_s_pet_ids: Vec<String>,
    pub soft_pity_start: u32,
    pub hard_pity: u32,
    pub max_lifetime_pulls: Option<u64>,
    pub has_50_50_guarantee: bool,
    pub supports_wishlist: bool,
    pub spark_cost: u32,
    pub pity_state: BannerPityState,
    pub base_ssr_rate_pm: u16,
    pub current_ssr_rate_pm: u16,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BannerPullItem {
    pub pet_id: String,
    pub pet_name: String,
    pub element: Element,
    pub rank: PetRank,
    pub form: u8,
    pub was_featured: bool,
    pub was_pity: bool,
    pub grant: PetGrantOutcome,
    pub pull_index: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BannerPullOutcome {
    pub banner_id: String,
    pub count: u8,
    pub tickets_spent: u32,
    pub beri_spent: u64,
    pub friendship_spent: u32,
    pub spark_tokens_gained: u32,
    pub pity_state: BannerPityState,
    pub items: Vec<BannerPullItem>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct SparkRedeemOutcome {
    pub banner_id: String,
    pub pet_id: String,
    pub spark_spent: u32,
    pub remaining_spark: u32,
    pub grant: PetGrantOutcome,
}

fn ssr_rate_for_pity(pulls_since_ssr: u32, soft_start: u32, hard_pity: u32, base_pm: u16) -> u16 {
    let next_pull = pulls_since_ssr.saturating_add(1);
    if next_pull >= hard_pity {
        return 1000;
    }
    if next_pull >= soft_start {
        let extra = (next_pull - soft_start + 1) * 55;
        return (u32::from(base_pm) + extra).min(1000) as u16;
    }
    base_pm
}

/// Returns all Form 1 Pets ordered by highest rank first (`ancient -> ... -> S -> A -> ... -> D`),
/// then deterministically by `id`.
fn form1_pets_by_rank_desc(catalog: &ProgressionCatalog) -> Vec<&PetCatalogEntry> {
    let mut form1: Vec<&PetCatalogEntry> = catalog.pets.iter().filter(|p| p.form == 1).collect();
    form1.sort_by(|a, b| b.rank.cmp(&a.rank).then_with(|| a.id.cmp(&b.id)));
    form1
}

fn pick_banner_featured_pets(
    catalog: &ProgressionCatalog,
    day_bucket: u64,
) -> (String, String, String, String) {
    let form1_desc = form1_pets_by_rank_desc(catalog);
    let fallback_id = form1_desc
        .first()
        .copied()
        .or_else(|| catalog.pets.first())
        .map(|p| p.id.clone())
        .unwrap_or_default();

    // Exclusive banner headliner: highest available S+ Form 1 Pet (gracefully falls back to Rank A F1).
    let exclusive_featured = form1_desc
        .iter()
        .find(|p| p.rank.is_s_plus())
        .or_else(|| form1_desc.first())
        .map(|p| p.id.clone())
        .unwrap_or_else(|| fallback_id.clone());

    // Elemental rotation headliner: highest-rank Form 1 Pet of today's rotating element (S+ -> A -> any).
    let rot_elem = ALL_ELEMENTS[(day_bucket as usize) % ALL_ELEMENTS.len()];
    let elem_featured = form1_desc
        .iter()
        .find(|p| p.element == rot_elem && p.id != exclusive_featured)
        .or_else(|| form1_desc.iter().find(|p| p.element == rot_elem))
        .or_else(|| form1_desc.get(1))
        .map(|p| p.id.clone())
        .unwrap_or_else(|| exclusive_featured.clone());

    // Standard headliner: distinct highest-rank Form 1 Pet (S+ if >=2 exist, else Rank A F1).
    let standard_headliner = form1_desc
        .iter()
        .find(|p| p.id != exclusive_featured && p.id != elem_featured)
        .or_else(|| form1_desc.iter().find(|p| p.id != exclusive_featured))
        .or_else(|| form1_desc.first())
        .map(|p| p.id.clone())
        .unwrap_or_else(|| exclusive_featured.clone());

    // Friendship altar featured: Rank A Form 1 (or highest Sub-S Form 1).
    let friendship_featured = form1_desc
        .iter()
        .find(|p| !p.rank.is_s_plus() && p.rank >= PetRank::A)
        .or_else(|| form1_desc.iter().find(|p| !p.rank.is_s_plus()))
        .or_else(|| form1_desc.first())
        .map(|p| p.id.clone())
        .unwrap_or(fallback_id);

    (
        exclusive_featured,
        elem_featured,
        standard_headliner,
        friendship_featured,
    )
}

#[must_use]
pub fn list_banners(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    now_epoch_secs: u64,
) -> Vec<BannerInfo> {
    let day = daily_bucket(now_epoch_secs);
    let (exclusive_id, elem_id, std_id, friendship_id) = pick_banner_featured_pets(catalog, day);
    let rot_elem = ALL_ELEMENTS[(day as usize) % ALL_ELEMENTS.len()];
    let form1_desc = form1_pets_by_rank_desc(catalog);

    let rate_up_pool = |elem: Option<Element>| -> Vec<String> {
        let mut selected: Vec<String> = form1_desc
            .iter()
            .filter(|p| p.rank >= PetRank::A && elem.is_none_or(|e| p.element == e))
            .take(3)
            .map(|p| p.id.clone())
            .collect();
        if selected.is_empty() {
            selected = form1_desc
                .iter()
                .filter(|p| elem.is_none_or(|e| p.element == e))
                .take(3)
                .map(|p| p.id.clone())
                .collect();
        }
        selected
    };

    let make = |id: &str,
                name: &str,
                subtitle: &str,
                badge: &str,
                pity_pool: &str,
                currency: BannerCurrency,
                ticket_cost: u32,
                beri_fallback_cost: u64,
                friendship_cost: u32,
                featured_id: &str,
                exclusive_featured: bool,
                rate_up_s: Vec<String>,
                soft_pity_start: u32,
                hard_pity: u32,
                max_lifetime_pulls: Option<u64>,
                has_50_50_guarantee: bool,
                supports_wishlist: bool,
                spark_cost: u32,
                base_ssr_rate_pm: u16| {
        let pet = catalog.pet(featured_id).unwrap_or(&catalog.pets[0]);
        let pity_state = profile
            .banner_pity
            .get(pity_pool)
            .cloned()
            .unwrap_or_default();
        let current_ssr_rate_pm = ssr_rate_for_pity(
            pity_state.pulls_since_ssr,
            soft_pity_start,
            hard_pity,
            base_ssr_rate_pm,
        );
        BannerInfo {
            id: id.to_string(),
            name: name.to_string(),
            subtitle: subtitle.to_string(),
            badge: badge.to_string(),
            pity_pool: pity_pool.to_string(),
            currency,
            ticket_cost,
            beri_fallback_cost,
            friendship_cost,
            featured_pet_id: pet.id.clone(),
            featured_pet_name: pet.name.clone(),
            featured_pet_element: pet.element,
            featured_pet_rank: pet.rank,
            featured_pet_form: pet.form,
            exclusive_featured,
            rate_up_s_pet_ids: rate_up_s,
            soft_pity_start,
            hard_pity,
            max_lifetime_pulls,
            has_50_50_guarantee,
            supports_wishlist,
            spark_cost,
            pity_state,
            base_ssr_rate_pm,
            current_ssr_rate_pm,
        }
    };

    vec![
        make(
            "limited_astral_sovereign",
            "Thánh Ấn Tinh Tú · Độc Quyền",
            "Pet Hạng S+ Dạng 1 chủ lực sở hữu Thẻ Ultimate độc quyền! Soft Pity từ lượt 55, Hard Pity 75, Bảo Hiểm 50/50 kế thừa.",
            "ĐỘC QUYỀN",
            "limited",
            BannerCurrency::AstralOrBeri,
            1,
            300,
            0,
            &exclusive_id,
            true,
            rate_up_pool(None),
            SOFT_PITY_START,
            HARD_PITY_LIMIT,
            None,
            true,
            false,
            SPARK_EXCHANGE_COST,
            18,
        ),
        make(
            "limited_elemental_cycle",
            &format!(
                "Luân Hồi Ngũ Hành · Hệ {}",
                element_name(rot_elem).to_uppercase()
            ),
            "Tăng tỷ lệ Pet Dạng 1 Hạng A/S+ hệ luân phiên hôm nay. Dùng chung bộ đếm Pity & Bảo Hiểm 50/50 với Banner Giới Hạn.",
            "LUÂN PHIÊN",
            "limited",
            BannerCurrency::AstralOrBeri,
            1,
            280,
            0,
            &elem_id,
            false,
            rate_up_pool(Some(rot_elem)),
            SOFT_PITY_START,
            HARD_PITY_LIMIT,
            None,
            true,
            false,
            SPARK_EXCHANGE_COST,
            18,
        ),
        make(
            "standard_wish_altar",
            "Triệu Hồi Vĩnh Viễn · Tâm Nguyện",
            "Chọn tối đa 3 Pet Dạng 1 Tâm Nguyện (Hạng A trở lên) tăng 75% xác suất nổ. Tích lũy Spark đổi thẳng Pet.",
            "TÂM NGUYỆN",
            "standard",
            BannerCurrency::AstralOrBeri,
            1,
            240,
            0,
            &std_id,
            false,
            rate_up_pool(None),
            SOFT_PITY_START,
            HARD_PITY_LIMIT,
            None,
            false,
            true,
            SPARK_EXCHANGE_COST,
            16,
        ),
        make(
            "newbie_blessing_20",
            "Khởi Nguyên Tân Thủ (20 Lượt Chắc Chắn Hạng Cao)",
            "Ưu đãi 1 lần cho tài khoản mới: giảm giá 40%, chắc chắn nhận 1 Pet Dạng 1 Hạng cao trong vòng 20 lượt đầu!",
            "TÂN THỦ",
            "newbie",
            BannerCurrency::AstralOrBeri,
            1,
            180,
            0,
            &std_id,
            false,
            rate_up_pool(None),
            15,
            NEWBIE_HARD_PITY,
            Some(20),
            false,
            false,
            0,
            30,
        ),
        make(
            "friendship_altar",
            "Triệu Hồi Tình Bạn",
            "Sử dụng Điểm Tình Bạn từ tặng quà & đi Boss Co-op cùng đồng đội. Bảo hiểm Hạng A+ mỗi 40 lượt.",
            "MIỄN PHÍ",
            "friendship",
            BannerCurrency::FriendshipPoints,
            0,
            0,
            100,
            &friendship_id,
            false,
            rate_up_pool(None),
            30,
            FRIENDSHIP_HARD_PITY,
            None,
            false,
            false,
            0,
            35,
        ),
    ]
}

pub fn set_banner_wishlist(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    banner_id: &str,
    pet_ids: Vec<String>,
    now_epoch_secs: u64,
) -> Result<Vec<String>, ProgressionError> {
    let banners = list_banners(catalog, profile, now_epoch_secs);
    let banner = banners
        .into_iter()
        .find(|b| b.id == banner_id)
        .ok_or_else(|| ProgressionError::BannerNotFound(banner_id.to_string()))?;
    if !banner.supports_wishlist {
        return Err(ProgressionError::InvalidOperation(format!(
            "Banner '{banner_id}' không hỗ trợ Danh Sách Tâm Nguyện"
        )));
    }
    if pet_ids.len() > 3 {
        return Err(ProgressionError::InvalidOperation(
            "Danh Sách Tâm Nguyện tối đa 3 Pet".to_string(),
        ));
    }
    let mut dedup = Vec::new();
    for id in pet_ids {
        let pet = catalog
            .pet(&id)
            .ok_or_else(|| ProgressionError::PetNotFound(id.clone()))?;
        if pet.form != 1 || pet.rank < PetRank::A {
            return Err(ProgressionError::InvalidOperation(
                "Tâm Nguyện chỉ áp dụng cho Pet Dạng 1 từ Hạng A trở lên".to_string(),
            ));
        }
        if !dedup.contains(&id) {
            dedup.push(id);
        }
    }
    let pity = profile.banner_pity.entry(banner.pity_pool).or_default();
    pity.wishlist_pet_ids = dedup.clone();
    Ok(dedup)
}

fn pick_from_pool<'a>(pool: &'a [String], roll: u64, fallback: &'a str) -> String {
    if pool.is_empty() {
        fallback.to_string()
    } else {
        pool[(roll as usize) % pool.len()].clone()
    }
}

pub fn pull_banner(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    banner_id: &str,
    count: u8,
    seed: u64,
    now_epoch_secs: u64,
) -> Result<BannerPullOutcome, ProgressionError> {
    if count != 1 && count != 10 {
        return Err(ProgressionError::InvalidBatchCount(count));
    }
    let banners = list_banners(catalog, profile, now_epoch_secs);
    let banner = banners
        .into_iter()
        .find(|b| b.id == banner_id)
        .ok_or_else(|| ProgressionError::BannerNotFound(banner_id.to_string()))?;

    let existing_pity = profile
        .banner_pity
        .get(&banner.pity_pool)
        .cloned()
        .unwrap_or_default();
    if let Some(max_pulls) = banner.max_lifetime_pulls
        && existing_pity.total_pulls + u64::from(count) > max_pulls
    {
        return Err(ProgressionError::InvalidOperation(format!(
            "Banner Tân Thủ đã đạt giới hạn {max_pulls} lượt (còn {} lượt)",
            max_pulls.saturating_sub(existing_pity.total_pulls)
        )));
    }

    // Calculate currency payment atomically BEFORE any mutation
    let mut tickets_needed: u32 = 0;
    let mut beri_needed: u64 = 0;
    let mut friendship_needed: u32 = 0;
    match banner.currency {
        BannerCurrency::AstralOrBeri => {
            let total_tickets_req = banner.ticket_cost * u32::from(count);
            tickets_needed = profile.astral_tickets.min(total_tickets_req);
            let remaining_pulls = u64::from(total_tickets_req - tickets_needed);
            beri_needed = remaining_pulls * banner.beri_fallback_cost;
            if profile.beri < beri_needed {
                return Err(ProgressionError::InsufficientResources {
                    resource: "astral_tickets".to_string(),
                    required: u64::from(total_tickets_req),
                    available: u64::from(profile.astral_tickets),
                });
            }
        }
        BannerCurrency::FriendshipPoints => {
            friendship_needed = banner.friendship_cost * u32::from(count);
            if profile.friendship_points < friendship_needed {
                return Err(ProgressionError::InsufficientResources {
                    resource: "friendship_points".to_string(),
                    required: u64::from(friendship_needed),
                    available: u64::from(profile.friendship_points),
                });
            }
        }
    }

    // Deduct cost
    profile.astral_tickets -= tickets_needed;
    profile.beri -= beri_needed;
    profile.friendship_points -= friendship_needed;

    let form1_desc = form1_pets_by_rank_desc(catalog);
    let fallback_id = banner.featured_pet_id.clone();

    // Exclusive headliner is the top S+ Form 1 Pet; isolate it from non-exclusive pools when other S+ exist.
    let s_plus_form1: Vec<String> = form1_desc
        .iter()
        .filter(|p| p.rank.is_s_plus())
        .map(|p| p.id.clone())
        .collect();
    let exclusive_pet_id = s_plus_form1.first().map(String::as_str);

    let rank_a_form1: Vec<String> = form1_desc
        .iter()
        .filter(|p| p.rank == PetRank::A)
        .map(|p| p.id.clone())
        .collect();

    // High-tier SSR pool: prefers S+ Form 1 Pets; gracefully expands to Rank A Form 1 when <= 1 S+ line exists.
    let mut ssr_pool: Vec<String> = s_plus_form1
        .iter()
        .filter(|id| banner.exclusive_featured || Some(id.as_str()) != exclusive_pet_id)
        .cloned()
        .collect();
    if ssr_pool.is_empty() {
        if !rank_a_form1.is_empty() {
            ssr_pool.clone_from(&rank_a_form1);
        } else if !s_plus_form1.is_empty() {
            ssr_pool.clone_from(&s_plus_form1);
        } else {
            ssr_pool.push(fallback_id.clone());
        }
    }

    // Mid-high pool for 10-pull guarantee and SR hits: Rank A (or S+ if no A exists).
    let sr_pool: Vec<String> = if !rank_a_form1.is_empty() {
        rank_a_form1
    } else {
        form1_desc
            .iter()
            .filter(|p| p.rank >= PetRank::B)
            .map(|p| p.id.clone())
            .collect()
    };

    // Standard common Form 1 pool: D / C / B (falling back to any Form 1 if empty).
    let common_pool: Vec<String> = {
        let low: Vec<String> = form1_desc
            .iter()
            .filter(|p| p.rank <= PetRank::B)
            .map(|p| p.id.clone())
            .collect();
        if low.is_empty() {
            form1_desc.iter().map(|p| p.id.clone()).collect()
        } else {
            low
        }
    };

    let mut pity = existing_pity;
    let mut items = Vec::with_capacity(usize::from(count));
    let mut spark_gained: u32 = 0;

    for i in 0..count {
        profile.gacha_rolls_count = profile.gacha_rolls_count.saturating_add(1);
        let roll_index = profile.gacha_rolls_count;
        pity.total_pulls = pity.total_pulls.saturating_add(1);
        if banner.spark_cost > 0 {
            pity.spark_tokens = pity.spark_tokens.saturating_add(1);
            spark_gained += 1;
        }

        let mut rng = SplitMix64::from_seed_and_roll(
            seed ^ u64::from(i).wrapping_mul(0xBF58_476D_1CE4_E5B9),
            roll_index,
        );
        let rate_pm = ssr_rate_for_pity(
            pity.pulls_since_ssr,
            banner.soft_pity_start,
            banner.hard_pity,
            banner.base_ssr_rate_pm,
        );
        let roll = (rng.next_u64() % 1000) as u16;
        let is_ssr_hit = roll < rate_pm;
        let is_pity = is_ssr_hit && (pity.pulls_since_ssr + 1 >= banner.soft_pity_start);

        let (chosen_pet_id, was_featured) = if is_ssr_hit {
            pity.pulls_since_ssr = 0;
            if banner.currency == BannerCurrency::FriendshipPoints {
                let pick = pick_from_pool(&sr_pool, rng.next_u64(), &fallback_id);
                let featured = pick == banner.featured_pet_id;
                (pick, featured)
            } else if banner.has_50_50_guarantee {
                let won_featured = pity.guaranteed_featured || (rng.next_u64() % 1000) < 500;
                if won_featured {
                    pity.guaranteed_featured = false;
                    (banner.featured_pet_id.clone(), true)
                } else {
                    pity.guaranteed_featured = true;
                    let off_pool: Vec<String> = ssr_pool
                        .iter()
                        .filter(|id| **id != banner.featured_pet_id)
                        .cloned()
                        .collect();
                    let pick = pick_from_pool(&off_pool, rng.next_u64(), &banner.featured_pet_id);
                    (pick, false)
                }
            } else if banner.supports_wishlist
                && !pity.wishlist_pet_ids.is_empty()
                && (rng.next_u64() % 1000) < 750
            {
                let pick = pick_from_pool(&pity.wishlist_pet_ids, rng.next_u64(), &fallback_id);
                (pick, true)
            } else {
                let pick = pick_from_pool(&ssr_pool, rng.next_u64(), &banner.featured_pet_id);
                let featured = pick == banner.featured_pet_id;
                (pick, featured)
            }
        } else {
            pity.pulls_since_ssr = pity.pulls_since_ssr.saturating_add(1);
            // 10-pull guarantees at least one Rank A+ Form 1 Pet on the 10th slot if none rolled yet.
            let force_high = count == 10
                && i == 9
                && !items
                    .iter()
                    .any(|it: &BannerPullItem| it.rank >= PetRank::A);
            let is_sr_hit = force_high || roll < rate_pm.saturating_add(140);
            if is_sr_hit && !sr_pool.is_empty() {
                let pick = if !banner.rate_up_s_pet_ids.is_empty() && (rng.next_u64() % 1000) < 500
                {
                    pick_from_pool(&banner.rate_up_s_pet_ids, rng.next_u64(), &fallback_id)
                } else {
                    pick_from_pool(&sr_pool, rng.next_u64(), &fallback_id)
                };
                (pick, false)
            } else {
                let pick = pick_from_pool(&common_pool, rng.next_u64(), &fallback_id);
                (pick, false)
            }
        };

        let pet_meta = catalog
            .pet(&chosen_pet_id)
            .ok_or_else(|| ProgressionError::PetNotFound(chosen_pet_id.to_string()))?;
        let grant = grant_pet_or_shards(catalog, profile, &chosen_pet_id)?;
        let converted_shards = match &grant {
            PetGrantOutcome::UnlockedNew { .. } => 0,
            PetGrantOutcome::ConvertedDuplicateToShards { shards_awarded, .. } => *shards_awarded,
        };

        profile.pull_history.insert(
            0,
            PullHistoryEntry {
                banner_id: banner.id.clone(),
                pet_id: pet_meta.id.clone(),
                pet_name: pet_meta.name.clone(),
                rank: pet_meta.rank,
                form: pet_meta.form,
                was_featured,
                was_pity: is_pity,
                converted_shards,
                pull_index: roll_index,
            },
        );
        if profile.pull_history.len() > MAX_PULL_HISTORY {
            profile.pull_history.truncate(MAX_PULL_HISTORY);
        }

        items.push(BannerPullItem {
            pet_id: pet_meta.id.clone(),
            pet_name: pet_meta.name.clone(),
            element: pet_meta.element,
            rank: pet_meta.rank,
            form: pet_meta.form,
            was_featured,
            was_pity: is_pity,
            grant,
            pull_index: roll_index,
        });
    }

    profile.banner_pity.insert(banner.pity_pool, pity.clone());

    Ok(BannerPullOutcome {
        banner_id: banner.id,
        count,
        tickets_spent: tickets_needed,
        beri_spent: beri_needed,
        friendship_spent: friendship_needed,
        spark_tokens_gained: spark_gained,
        pity_state: pity,
        items,
    })
}

pub fn redeem_banner_spark(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    banner_id: &str,
    pet_id: Option<&str>,
    now_epoch_secs: u64,
) -> Result<SparkRedeemOutcome, ProgressionError> {
    let banners = list_banners(catalog, profile, now_epoch_secs);
    let banner = banners
        .into_iter()
        .find(|b| b.id == banner_id)
        .ok_or_else(|| ProgressionError::BannerNotFound(banner_id.to_string()))?;
    if banner.spark_cost == 0 {
        return Err(ProgressionError::InvalidOperation(format!(
            "Banner '{banner_id}' không hỗ trợ đổi Spark"
        )));
    }
    let available = profile
        .banner_pity
        .get(&banner.pity_pool)
        .map_or(0, |p| p.spark_tokens);
    if available < banner.spark_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "spark_tokens".to_string(),
            required: u64::from(banner.spark_cost),
            available: u64::from(available),
        });
    }
    let target_pet = pet_id.unwrap_or(&banner.featured_pet_id);
    if catalog.pet(target_pet).is_none() {
        return Err(ProgressionError::PetNotFound(target_pet.to_string()));
    }
    let pity = profile.banner_pity.entry(banner.pity_pool).or_default();
    pity.spark_tokens -= banner.spark_cost;
    let remaining = pity.spark_tokens;
    let grant = grant_pet_or_shards(catalog, profile, target_pet)?;
    Ok(SparkRedeemOutcome {
        banner_id: banner.id,
        pet_id: target_pet.to_string(),
        spark_spent: banner.spark_cost,
        remaining_spark: remaining,
        grant,
    })
}
