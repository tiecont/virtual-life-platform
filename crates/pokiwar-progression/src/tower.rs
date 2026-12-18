use pokiwar_combat_core::{
    CombatConfig, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_RAGE,
    DEFAULT_SECOND_ACTOR_BONUS_SHIELD, Element, TileHazard,
};
use serde::{Deserialize, Serialize};

use crate::{
    catalog::{PetRank, ProgressionCatalog},
    engine::resolve_pet_combat_unit,
    error::ProgressionError,
    merit::{BossMeritSuppression, compute_pet_merit},
    model::{PlayerProfile, RuneSetKind},
    quests::daily_bucket,
    runes::forge_rune,
};

pub const SPIRE_MAX_FLOOR: u16 = 30;
pub const ELEMENTAL_TOWER_MAX_FLOOR: u16 = 10;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BossArchetype {
    OneHitGlassExecutioner,
    ShieldFortress,
    FrozenBombBoard,
    ThornsMirror,
    VoidManaSiphoner,
    MultiPhaseOverlord,
}

impl BossArchetype {
    #[must_use]
    pub const fn badge_vi(self) -> &'static str {
        match self {
            Self::OneHitGlassExecutioner => "Sát Thủ 1 Đòn · Không Hồi Máu",
            Self::ShieldFortress => "Pháo Đài Thánh Giáp",
            Self::FrozenBombBoard => "Bàn Cờ Băng Giá & Bom 3x3",
            Self::ThornsMirror => "Gương Gai Phản Đòn",
            Self::VoidManaSiphoner => "Hư Không Hút Năng Lượng",
            Self::MultiPhaseOverlord => "Đại Boss Đa Giai Đoạn",
        }
    }

    #[must_use]
    pub const fn counter_tip_vi(self) -> &'static str {
        match self {
            Self::OneHitGlassExecutioner => {
                "HP Boss rất thấp và cấm hồi máu (no_heal), nhưng 1 đòn đánh có thể kết liễu! Dùng Khiên/Bất Tử hoặc dồn Bạo Kích kết liễu trong 2-3 lượt."
            }
            Self::ShieldFortress => {
                "Boss dựng Khiên dày mỗi lượt. Ưu tiên Pet Xuyên Giáp (Phá Quân), Sát Thủ xuyên Khiên hoặc Độc rút thẳng HP."
            }
            Self::FrozenBombBoard => {
                "Bàn cờ có Ô Băng Khóa và Bom Hẹn Giờ 3x3. Ăn ngọc sát ô băng để giải băng và kích nổ bom đúng nhịp."
            }
            Self::ThornsMirror => {
                "Boss phản 32% sát thương trực tiếp! Dùng Pet Hút Máu (Huyết Ma), Thiêu Đốt/Độc hoặc Hồi Huyết để giữ máu."
            }
            Self::VoidManaSiphoner => {
                "Boss hút Mana & tích Nộ cực nhanh. Dùng Câm Lặng, Thiên Cơ tăng tốc Mana hoặc dồn đòn vật lý."
            }
            Self::MultiPhaseOverlord => {
                "Đại Boss tầng mốc kết hợp Băng/Bom, Giáp cứng và Chiến Tích cao. Cần đội hình nâng Sao + Cổ Ngữ đầy đủ!"
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TowerFloorView {
    pub tower_id: String,
    pub floor: u16,
    pub title: String,
    pub enemy_pet_id: String,
    pub enemy_pet_name: String,
    pub enemy_element: Element,
    pub enemy_level: u8,
    pub archetype: BossArchetype,
    pub mechanic_badge: String,
    pub counter_tip: String,
    pub required_merit: u64,
    pub required_element: Option<Element>,
    pub unlocked: bool,
    pub cleared: bool,
    pub reward_beri: u64,
    pub reward_tower_emblems: u32,
    pub reward_exp_books: u32,
    pub reward_guardian_soul: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TowerClearOutcome {
    pub tower_id: String,
    pub floor: u16,
    pub first_clear: bool,
    pub beri_gained: u64,
    pub tower_emblems_gained: u32,
    pub exp_books_gained: u32,
    pub guardian_soul_gained: u32,
    pub bonus_rune_uid: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TowerSweepOutcome {
    pub floors_swept: u16,
    pub beri_gained: u64,
    pub tower_emblems_gained: u32,
    pub exp_books_gained: u32,
}

fn parse_tower_element(tower_id: &str) -> Result<Option<Element>, ProgressionError> {
    match tower_id {
        "spire" => Ok(None),
        "metal" => Ok(Some(Element::Metal)),
        "wood" => Ok(Some(Element::Wood)),
        "water" => Ok(Some(Element::Water)),
        "fire" => Ok(Some(Element::Fire)),
        "earth" => Ok(Some(Element::Earth)),
        _ => Err(ProgressionError::InvalidOperation(format!(
            "Không tìm thấy Tháp '{tower_id}'"
        ))),
    }
}

fn archetype_for_floor(floor: u16) -> BossArchetype {
    if floor.is_multiple_of(5) {
        return BossArchetype::MultiPhaseOverlord;
    }
    match floor % 5 {
        1 => BossArchetype::OneHitGlassExecutioner,
        2 => BossArchetype::ShieldFortress,
        3 => BossArchetype::FrozenBombBoard,
        4 => BossArchetype::ThornsMirror,
        _ => BossArchetype::VoidManaSiphoner,
    }
}

fn enemy_pet_for_floor(
    catalog: &ProgressionCatalog,
    tower_elem: Option<Element>,
    floor: u16,
) -> &crate::catalog::PetCatalogEntry {
    let (target_form, min_rank, max_rank) = if floor <= 6 {
        (1u8, PetRank::D, PetRank::B)
    } else if floor <= 12 {
        (2u8, PetRank::C, PetRank::B)
    } else if floor <= 18 {
        (2u8, PetRank::B, PetRank::A)
    } else if floor <= 24 {
        (3u8, PetRank::B, PetRank::A)
    } else {
        (3u8, PetRank::A, PetRank::Ancient)
    };
    let mut candidates: Vec<&crate::catalog::PetCatalogEntry> = catalog
        .pets
        .iter()
        .filter(|p| {
            p.form == target_form
                && p.rank >= min_rank
                && p.rank <= max_rank
                && tower_elem.is_none_or(|el| p.element == el)
        })
        .collect();
    if candidates.is_empty() {
        candidates = catalog
            .pets
            .iter()
            .filter(|p| p.form == target_form && tower_elem.is_none_or(|el| p.element == el))
            .collect();
    }
    if candidates.is_empty() {
        candidates = catalog
            .pets
            .iter()
            .filter(|p| tower_elem.is_none_or(|el| p.element == el))
            .collect();
    }
    if candidates.is_empty() {
        &catalog.pets[(usize::from(floor) * 7) % catalog.pets.len()]
    } else {
        candidates[(usize::from(floor) * 3) % candidates.len()]
    }
}

fn highest_cleared_floor(profile: &PlayerProfile, tower_id: &str) -> u16 {
    if tower_id == "spire" {
        profile.tower_progress.highest_spire_floor
    } else {
        profile
            .tower_progress
            .elemental_floors
            .get(tower_id)
            .copied()
            .unwrap_or(0)
    }
}

pub fn list_tower_floors(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    tower_id: &str,
) -> Result<Vec<TowerFloorView>, ProgressionError> {
    let elem = parse_tower_element(tower_id)?;
    let max_floor = if elem.is_none() {
        SPIRE_MAX_FLOOR
    } else {
        ELEMENTAL_TOWER_MAX_FLOOR
    };
    let cleared_top = highest_cleared_floor(profile, tower_id);
    let mut floors = Vec::with_capacity(usize::from(max_floor));
    for floor in 1..=max_floor {
        let enemy = enemy_pet_for_floor(catalog, elem, floor);
        let archetype = archetype_for_floor(floor);
        let enemy_level =
            (2 + floor.saturating_mul(1)).min(catalog.progression.max_level as u16) as u8;
        let required_merit =
            1_800 + u64::from(floor) * 320 + if floor.is_multiple_of(5) { 600 } else { 0 };
        let is_boss = floor.is_multiple_of(5);
        floors.push(TowerFloorView {
            tower_id: tower_id.to_string(),
            floor,
            title: format!("Tầng {floor}: {} ({})", enemy.name, archetype.badge_vi()),
            enemy_pet_id: enemy.id.clone(),
            enemy_pet_name: enemy.name.clone(),
            enemy_element: enemy.element,
            enemy_level,
            archetype,
            mechanic_badge: archetype.badge_vi().to_string(),
            counter_tip: archetype.counter_tip_vi().to_string(),
            required_merit,
            required_element: elem,
            unlocked: floor <= cleared_top.saturating_add(1),
            cleared: floor <= cleared_top,
            reward_beri: 220 + u64::from(floor) * 55 + if is_boss { 300 } else { 0 },
            reward_tower_emblems: 12 + u32::from(floor) * 2 + if is_boss { 20 } else { 0 },
            reward_exp_books: 2 + u32::from(floor / 6) + if is_boss { 3 } else { 0 },
            reward_guardian_soul: if is_boss { 1 } else { 0 },
        });
    }
    Ok(floors)
}

pub fn build_tower_match_config(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    tower_id: &str,
    floor: u16,
    player_pet_id: &str,
) -> Result<(CombatConfig, BossMeritSuppression, TowerFloorView), ProgressionError> {
    let floors = list_tower_floors(catalog, profile, tower_id)?;
    let floor_view = floors
        .into_iter()
        .find(|f| f.floor == floor)
        .ok_or_else(|| {
            ProgressionError::InvalidOperation(format!(
                "Tầng {floor} không tồn tại trong '{tower_id}'"
            ))
        })?;
    if !floor_view.unlocked {
        return Err(ProgressionError::TowerFloorLocked {
            tower_id: tower_id.to_string(),
            floor,
            required_floor: floor.saturating_sub(1),
        });
    }

    let (mut player_cfg, player_ult, player_rage, player_passive) =
        resolve_pet_combat_unit(catalog, profile, player_pet_id)?;
    if let Some(req_el) = floor_view.required_element
        && player_cfg.element != req_el
    {
        return Err(ProgressionError::InvalidOperation(format!(
            "Tháp Nguyên Tố '{tower_id}' chỉ cho phép Pet đúng hệ xuất trận!"
        )));
    }

    let player_merit = compute_pet_merit(catalog, profile, player_pet_id)?.total_merit;
    let suppression =
        BossMeritSuppression::evaluate(player_merit, floor_view.required_merit, 9_500);
    if suppression.suppressed {
        player_cfg.normal_atk_pm = ((u32::from(player_cfg.normal_atk_pm)
            * u32::from(suppression.player_power_pm))
            / 1000) as u16;
        player_cfg.elemental_atk_pm = ((u32::from(player_cfg.elemental_atk_pm)
            * u32::from(suppression.player_power_pm))
            / 1000) as u16;
    }

    let mut enemy_cfg =
        catalog.effective_pet_config(&floor_view.enemy_pet_id, floor_view.enemy_level)?;
    let enemy_ult = catalog.ultimate_card_for_pet(&floor_view.enemy_pet_id)?;
    let enemy_rage = catalog.rage_skill_for_pet(&floor_view.enemy_pet_id)?;
    let enemy_passive = catalog.passive_for_pet(&floor_view.enemy_pet_id)?;

    let mut initial_hazards: Vec<(u8, TileHazard)> = Vec::new();
    match floor_view.archetype {
        BossArchetype::OneHitGlassExecutioner => {
            // Iconic One-Hit Glass Boss: Low HP (~45%), strictly NO HEAL, lethal ATK & Crit!
            enemy_cfg.max_hp = (enemy_cfg.max_hp * 45 / 100).max(420);
            enemy_cfg.max_shield = (enemy_cfg.max_shield / 3).max(80);
            enemy_cfg.no_heal = true;
            enemy_cfg.atk = (enemy_cfg.atk * 240 / 100).max(160);
            enemy_cfg.crit_rate_pm = enemy_cfg.crit_rate_pm.saturating_add(240).min(750);
            enemy_cfg.armor_pierce_pm = enemy_cfg.armor_pierce_pm.saturating_add(220).min(600);
        }
        BossArchetype::ShieldFortress => {
            enemy_cfg.max_shield = (enemy_cfg.max_shield * 220 / 100).max(900);
            enemy_cfg.def_efficiency_pm = enemy_cfg.def_efficiency_pm.saturating_add(260).min(1800);
            enemy_cfg.heal_shield_pm = enemy_cfg.heal_shield_pm.saturating_add(250).min(1800);
        }
        BossArchetype::FrozenBombBoard => {
            enemy_cfg.board_yield_pm = enemy_cfg.board_yield_pm.saturating_add(180).min(1600);
            initial_hazards.push((18, TileHazard::Frozen { durability: 1 }));
            initial_hazards.push((21, TileHazard::Frozen { durability: 1 }));
            initial_hazards.push((42, TileHazard::Frozen { durability: 1 }));
            initial_hazards.push((45, TileHazard::Frozen { durability: 1 }));
            initial_hazards.push((27, TileHazard::Bomb));
            initial_hazards.push((
                36,
                TileHazard::CountdownBomb {
                    turns: 3,
                    damage: 165,
                },
            ));
        }
        BossArchetype::ThornsMirror => {
            enemy_cfg.max_hp = enemy_cfg.max_hp * 120 / 100;
            enemy_cfg.thorns_pm = enemy_cfg.thorns_pm.saturating_add(240).min(450);
            enemy_cfg.crit_resist_pm = enemy_cfg.crit_resist_pm.saturating_add(250).min(600);
        }
        BossArchetype::VoidManaSiphoner => {
            enemy_cfg.mana_efficiency_pm =
                enemy_cfg.mana_efficiency_pm.saturating_add(300).min(1800);
            enemy_cfg.rage_efficiency_pm =
                enemy_cfg.rage_efficiency_pm.saturating_add(280).min(1800);
        }
        BossArchetype::MultiPhaseOverlord => {
            enemy_cfg.max_hp = enemy_cfg.max_hp * 135 / 100;
            enemy_cfg.atk = enemy_cfg.atk * 125 / 100;
            enemy_cfg.def_efficiency_pm = enemy_cfg.def_efficiency_pm.saturating_add(140).min(1700);
            initial_hazards.push((19, TileHazard::Frozen { durability: 1 }));
            initial_hazards.push((44, TileHazard::Frozen { durability: 1 }));
            initial_hazards.push((
                28,
                TileHazard::CountdownBomb {
                    turns: 4,
                    damage: 185,
                },
            ));
        }
    }

    if suppression.suppressed {
        enemy_cfg.atk =
            ((u64::from(enemy_cfg.atk) * u64::from(suppression.boss_pressure_pm)) / 1000) as u32;
    }

    let mut cfg = CombatConfig::from_four_layer(
        50,
        player_cfg,
        enemy_cfg,
        [Some(player_passive), Some(enemy_passive)],
        [Some(player_rage), Some(enemy_rage)],
        [player_ult, enemy_ult],
        None,
    );
    cfg.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
    cfg.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
    cfg.second_actor_bonus_rage = DEFAULT_SECOND_ACTOR_BONUS_RAGE;
    cfg.initial_hazards = initial_hazards;

    Ok((cfg, suppression, floor_view))
}

pub fn record_tower_victory(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    tower_id: &str,
    floor: u16,
    seed: u64,
) -> Result<TowerClearOutcome, ProgressionError> {
    let floors = list_tower_floors(catalog, profile, tower_id)?;
    let floor_view = floors
        .into_iter()
        .find(|f| f.floor == floor)
        .ok_or_else(|| ProgressionError::InvalidOperation(format!("Tầng {floor} không hợp lệ")))?;
    if !floor_view.unlocked {
        return Err(ProgressionError::TowerFloorLocked {
            tower_id: tower_id.to_string(),
            floor,
            required_floor: floor.saturating_sub(1),
        });
    }

    let first_clear = !floor_view.cleared;
    let mult = if first_clear { 1u64 } else { 0u64 };
    let beri_gained = if first_clear {
        floor_view.reward_beri
    } else {
        floor_view.reward_beri / 4
    };
    let tower_emblems_gained = if first_clear {
        floor_view.reward_tower_emblems
    } else {
        (floor_view.reward_tower_emblems / 4).max(4)
    };
    let exp_books_gained = if first_clear {
        floor_view.reward_exp_books
    } else {
        1
    };
    let guardian_soul_gained = floor_view.reward_guardian_soul * (mult as u32);

    profile.beri = profile.beri.saturating_add(beri_gained);
    profile.tower_emblems = profile.tower_emblems.saturating_add(tower_emblems_gained);
    profile.exp_books = profile.exp_books.saturating_add(exp_books_gained);
    profile.guardian_soul = profile.guardian_soul.saturating_add(guardian_soul_gained);

    if first_clear {
        if tower_id == "spire" {
            profile.tower_progress.highest_spire_floor =
                profile.tower_progress.highest_spire_floor.max(floor);
        } else {
            let cur = profile
                .tower_progress
                .elemental_floors
                .entry(tower_id.to_string())
                .or_insert(0);
            *cur = (*cur).max(floor);
        }
    }

    // Every 5th floor first clear grants a free bonus forged Rune!
    let mut bonus_rune_uid = None;
    if first_clear && floor.is_multiple_of(5) {
        let saved_beri = profile.beri;
        let saved_emblems = profile.tower_emblems;
        profile.beri = profile
            .beri
            .saturating_add(crate::runes::RUNE_FORGE_BERI_COST);
        profile.tower_emblems = profile
            .tower_emblems
            .saturating_add(crate::runes::RUNE_FORGE_EMBLEM_COST);
        let set = RuneSetKind::ALL[(usize::from(floor) / 5) % RuneSetKind::ALL.len()];
        let slot = ((floor % 6) + 1) as u8;
        if let Ok(forged) = forge_rune(profile, set, slot, seed ^ u64::from(floor)) {
            bonus_rune_uid = Some(forged.rune.uid);
        }
        profile.beri = saved_beri;
        profile.tower_emblems = saved_emblems;
    }

    Ok(TowerClearOutcome {
        tower_id: tower_id.to_string(),
        floor,
        first_clear,
        beri_gained,
        tower_emblems_gained,
        exp_books_gained,
        guardian_soul_gained,
        bonus_rune_uid,
    })
}

pub fn sweep_tower_daily(
    profile: &mut PlayerProfile,
    now_epoch_secs: u64,
) -> Result<TowerSweepOutcome, ProgressionError> {
    let bucket = daily_bucket(now_epoch_secs);
    if profile.tower_progress.last_sweep_bucket == bucket {
        return Err(ProgressionError::InvalidOperation(
            "Bạn đã Càn Quét Tháp Chiến Thuật hôm nay rồi!".to_string(),
        ));
    }
    let floors_swept = profile.tower_progress.highest_spire_floor;
    if floors_swept == 0 {
        return Err(ProgressionError::InvalidOperation(
            "Hãy vượt ít nhất Tầng 1 Tháp Chiến Thuật để mở khóa Càn Quét hằng ngày".to_string(),
        ));
    }
    let beri_gained = u64::from(floors_swept) * 95;
    let tower_emblems_gained = u32::from(floors_swept) * 6;
    let exp_books_gained = u32::from(floors_swept).div_ceil(2);
    profile.beri = profile.beri.saturating_add(beri_gained);
    profile.tower_emblems = profile.tower_emblems.saturating_add(tower_emblems_gained);
    profile.exp_books = profile.exp_books.saturating_add(exp_books_gained);
    profile.tower_progress.last_sweep_bucket = bucket;

    Ok(TowerSweepOutcome {
        floors_swept,
        beri_gained,
        tower_emblems_gained,
        exp_books_gained,
    })
}
