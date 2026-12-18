use std::collections::BTreeMap;

use pokiwar_combat_core::Element;
use serde::{Deserialize, Serialize};

use crate::{
    catalog::{PetRank, ProgressionCatalog, element_name},
    error::ProgressionError,
};

const fn default_pull_rank() -> PetRank {
    PetRank::C
}

const fn default_form_one() -> u8 {
    1
}

/// Inventory counts for five-element stones (Đá Ngũ Hành).
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct ElementStoneInventory {
    pub metal: u32,
    pub wood: u32,
    pub water: u32,
    pub fire: u32,
    pub earth: u32,
}

impl ElementStoneInventory {
    #[must_use]
    pub const fn get(&self, element: Element) -> u32 {
        match element {
            Element::Metal => self.metal,
            Element::Wood => self.wood,
            Element::Water => self.water,
            Element::Fire => self.fire,
            Element::Earth => self.earth,
        }
    }

    pub fn add(&mut self, element: Element, amount: u32) {
        match element {
            Element::Metal => self.metal = self.metal.saturating_add(amount),
            Element::Wood => self.wood = self.wood.saturating_add(amount),
            Element::Water => self.water = self.water.saturating_add(amount),
            Element::Fire => self.fire = self.fire.saturating_add(amount),
            Element::Earth => self.earth = self.earth.saturating_add(amount),
        }
    }

    pub fn try_sub(&mut self, element: Element, amount: u32) -> Result<(), ProgressionError> {
        let available = self.get(element);
        if available < amount {
            return Err(ProgressionError::InsufficientResources {
                resource: format!("element_stones_{}", element_name(element)),
                required: u64::from(amount),
                available: u64::from(available),
            });
        }
        match element {
            Element::Metal => self.metal -= amount,
            Element::Wood => self.wood -= amount,
            Element::Water => self.water -= amount,
            Element::Fire => self.fire -= amount,
            Element::Earth => self.earth -= amount,
        }
        Ok(())
    }
}

/// Inventory counts for out-of-battle Capture Orbs (tiers 1, 2, 3).
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct CaptureOrbInventory {
    pub tier1: u32,
    pub tier2: u32,
    pub tier3: u32,
}

impl CaptureOrbInventory {
    #[must_use]
    pub const fn get(&self, tier: u8) -> Option<u32> {
        match tier {
            1 => Some(self.tier1),
            2 => Some(self.tier2),
            3 => Some(self.tier3),
            _ => None,
        }
    }

    pub fn add(&mut self, tier: u8, amount: u32) -> Result<(), ProgressionError> {
        match tier {
            1 => self.tier1 = self.tier1.saturating_add(amount),
            2 => self.tier2 = self.tier2.saturating_add(amount),
            3 => self.tier3 = self.tier3.saturating_add(amount),
            _ => return Err(ProgressionError::InvalidOrbTier(tier)),
        }
        Ok(())
    }

    pub fn try_sub(&mut self, tier: u8, amount: u32) -> Result<(), ProgressionError> {
        let available = self
            .get(tier)
            .ok_or(ProgressionError::InvalidOrbTier(tier))?;
        if available < amount {
            return Err(ProgressionError::InsufficientResources {
                resource: format!("capture_orb_tier_{tier}"),
                required: u64::from(amount),
                available: u64::from(available),
            });
        }
        match tier {
            1 => self.tier1 -= amount,
            2 => self.tier2 -= amount,
            3 => self.tier3 -= amount,
            _ => unreachable!(),
        }
        Ok(())
    }
}

pub const fn default_star_rank() -> u8 {
    1
}

/// Six elemental/tactical Rune sets supporting 2-piece and 4-piece bonuses.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RuneSetKind {
    LoiSat,
    HuyetMa,
    BanThach,
    ThienCo,
    PhaQuan,
    TruongSinh,
}

impl RuneSetKind {
    pub const ALL: [Self; 6] = [
        Self::LoiSat,
        Self::HuyetMa,
        Self::BanThach,
        Self::ThienCo,
        Self::PhaQuan,
        Self::TruongSinh,
    ];
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RuneStatKind {
    HpPct,
    AtkPct,
    DefPct,
    SpeedFlat,
    CritRatePm,
    CritDmgPm,
    ArmorPiercePm,
    LifestealPm,
    HealShieldPm,
    ThornsPm,
    ManaEffPm,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RuneSubstat {
    pub stat: RuneStatKind,
    pub value: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct OwnedRune {
    pub uid: String,
    pub set: RuneSetKind,
    pub slot: u8,
    pub rarity: u8,
    pub level: u8,
    pub main_stat: RuneStatKind,
    pub main_value: u32,
    #[serde(default)]
    pub substats: Vec<RuneSubstat>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct BannerPityState {
    #[serde(default)]
    pub pulls_since_ssr: u32,
    #[serde(default)]
    pub guaranteed_featured: bool,
    #[serde(default)]
    pub total_pulls: u64,
    #[serde(default)]
    pub spark_tokens: u32,
    #[serde(default)]
    pub wishlist_pet_ids: Vec<String>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PullHistoryEntry {
    pub banner_id: String,
    pub pet_id: String,
    pub pet_name: String,
    #[serde(default = "default_pull_rank")]
    pub rank: PetRank,
    #[serde(default = "default_form_one")]
    pub form: u8,
    pub was_featured: bool,
    pub was_pity: bool,
    pub converted_shards: u32,
    pub pull_index: u64,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct TowerProgressState {
    #[serde(default)]
    pub highest_spire_floor: u16,
    #[serde(default)]
    pub elemental_floors: BTreeMap<String, u16>,
    #[serde(default)]
    pub last_sweep_bucket: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ExpeditionSlot {
    pub slot_id: String,
    pub title: String,
    pub pet_ids: Vec<String>,
    pub started_at_epoch: u64,
    pub duration_secs: u64,
    pub reward_beri: u64,
    pub reward_exp_books: u32,
    pub reward_element: Element,
    pub reward_stones: u32,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct MailReward {
    #[serde(default)]
    pub beri: u64,
    #[serde(default)]
    pub exp_books: u32,
    #[serde(default)]
    pub astral_tickets: u32,
    #[serde(default)]
    pub spirit_essence: u32,
    #[serde(default)]
    pub guardian_soul: u32,
    #[serde(default)]
    pub tower_emblems: u32,
    #[serde(default)]
    pub arena_medals: u32,
    #[serde(default)]
    pub friendship_points: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct MailEntry {
    pub id: String,
    pub title: String,
    pub body: String,
    pub sender: String,
    pub sent_at_epoch: u64,
    #[serde(default)]
    pub claimed: bool,
    #[serde(default)]
    pub rewards: MailReward,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct SanctuaryState {
    #[serde(default)]
    pub checkin_day: u8,
    #[serde(default)]
    pub last_checkin_bucket: u64,
    #[serde(default)]
    pub expeditions: Vec<ExpeditionSlot>,
    #[serde(default)]
    pub mail: Vec<MailEntry>,
    #[serde(default)]
    pub claimed_bonds: Vec<String>,
}

/// Owned Pet instance stored in a player's progression profile.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct OwnedPet {
    pub pet_id: String,
    pub level: u8,
    pub exp: u32,
    #[serde(default)]
    pub equipped_card_id: Option<String>,
    #[serde(default = "default_star_rank")]
    pub star_rank: u8,
    #[serde(default)]
    pub equipped_runes: BTreeMap<u8, String>,
}

/// Owned Ultimate Card stored in a player's progression profile.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct OwnedCard {
    pub card_id: String,
    pub level: u8,
    pub copies: u32,
}

/// Player's configured battle formations for PvE and PvP modes.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct PlayerSquads {
    #[serde(default)]
    pub pve_pet_id: Option<String>,
    #[serde(default)]
    pub pvp_1v1: Vec<String>,
    #[serde(default)]
    pub pvp_3v3: Vec<String>,
    #[serde(default)]
    pub pvp_5v5_attack: Vec<String>,
    #[serde(default)]
    pub pvp_5v5_defense: Vec<String>,
}

/// Per-stage cumulative PvE victory tracking.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct StageProgress {
    pub wins: u32,
    pub milestone_claimed: bool,
}

/// Daily, weekly, and lifetime activity counters for Quests and Achievements.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct ActivityCounters {
    #[serde(default)]
    pub daily_bucket: u64,
    #[serde(default)]
    pub daily_pve_wins: u32,
    #[serde(default)]
    pub daily_orbs_opened: u32,
    #[serde(default)]
    pub daily_pvp_matches: u32,
    #[serde(default)]
    pub daily_world_boss_runs: u32,
    #[serde(default)]
    pub weekly_bucket: u64,
    #[serde(default)]
    pub weekly_pve_wins: u32,
    #[serde(default)]
    pub weekly_pvp_wins: u32,
    #[serde(default)]
    pub weekly_upgrades_and_evolutions: u32,
    #[serde(default)]
    pub weekly_world_boss_damage: u64,
    #[serde(default)]
    pub total_pve_wins: u64,
    #[serde(default)]
    pub total_pvp_matches: u64,
    #[serde(default)]
    pub total_pvp_wins: u64,
    #[serde(default)]
    pub total_orbs_opened: u64,
    #[serde(default)]
    pub total_level_ups: u64,
    #[serde(default)]
    pub total_evolutions: u64,
    #[serde(default)]
    pub total_card_upgrades: u64,
    #[serde(default)]
    pub total_world_boss_runs: u64,
    #[serde(default)]
    pub total_world_boss_damage: u64,
}

/// Complete serializable PvE & PvP player progression profile.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct PlayerProfile {
    pub beri: u64,
    pub spirit_essence: u32,
    pub guardian_soul: u32,
    pub element_stones: ElementStoneInventory,
    pub capture_orbs: CaptureOrbInventory,
    /// Pet shards accumulated per `evolution_line`.
    pub pet_shards: BTreeMap<String, u32>,
    /// Owned Pets keyed by `pet_id`.
    pub owned_pets: BTreeMap<String, OwnedPet>,
    /// Owned Cards keyed by `card_id`.
    #[serde(default)]
    pub owned_cards: BTreeMap<String, OwnedCard>,
    /// Configured squad lineups for PvE and PvP.
    #[serde(default)]
    pub squads: PlayerSquads,
    /// PvE stage clear counters keyed by `stage_id`.
    pub stage_progress: BTreeMap<String, StageProgress>,
    pub active_pet_id: Option<String>,
    pub orb_rolls_count: u64,
    #[serde(default)]
    pub activity: ActivityCounters,
    #[serde(default)]
    pub claimed_quests: BTreeMap<String, u64>,
    #[serde(default)]
    pub exp_books: u32,
    #[serde(default)]
    pub astral_tickets: u32,
    #[serde(default)]
    pub arena_medals: u32,
    #[serde(default)]
    pub tower_emblems: u32,
    #[serde(default)]
    pub friendship_points: u32,
    #[serde(default)]
    pub universal_shards_s: u32,
    #[serde(default)]
    pub universal_shards_mega: u32,
    #[serde(default)]
    pub runes: BTreeMap<String, OwnedRune>,
    #[serde(default)]
    pub rune_seq: u64,
    #[serde(default)]
    pub banner_pity: BTreeMap<String, BannerPityState>,
    #[serde(default)]
    pub pull_history: Vec<PullHistoryEntry>,
    #[serde(default)]
    pub shop_daily_bucket: u64,
    #[serde(default)]
    pub shop_purchases: BTreeMap<String, u32>,
    #[serde(default)]
    pub tower_progress: TowerProgressState,
    #[serde(default)]
    pub sanctuary: SanctuaryState,
    #[serde(default)]
    pub gacha_rolls_count: u64,
}

impl PlayerProfile {
    /// Initializes a clean starter profile owning one Form 1 Pet at Lv 1.
    pub fn new_starter(
        catalog: &ProgressionCatalog,
        starter_pet_id: &str,
    ) -> Result<Self, ProgressionError> {
        let pet = catalog
            .pet(starter_pet_id)
            .ok_or_else(|| ProgressionError::PetNotFound(starter_pet_id.to_string()))?;
        if pet.form != 1 {
            return Err(ProgressionError::StarterMustBeBasic {
                pet_id: starter_pet_id.to_string(),
            });
        }

        let mut profile = Self::default();
        profile.owned_pets.insert(
            pet.id.clone(),
            OwnedPet {
                pet_id: pet.id.clone(),
                level: 1,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: BTreeMap::new(),
            },
        );
        profile.active_pet_id = Some(pet.id.clone());
        Ok(profile)
    }

    /// Initializes a Full MVP account profile with starter resources, squads, and starter cards.
    pub fn new_account_starter(
        catalog: &ProgressionCatalog,
        starter_pet_id: &str,
    ) -> Result<Self, ProgressionError> {
        let mut profile = Self::new_starter(catalog, starter_pet_id)?;
        let pet = catalog
            .pet(starter_pet_id)
            .expect("starter_pet_id validated by new_starter");
        profile.beri = 500;
        profile.spirit_essence = 4;
        profile.element_stones.add(pet.element, 6);
        profile.capture_orbs.tier1 = 2;
        profile.exp_books = 18;
        profile.astral_tickets = 10;
        profile.arena_medals = 120;
        profile.tower_emblems = 80;
        profile.friendship_points = 300;
        profile.universal_shards_s = 10;
        profile.universal_shards_mega = 5;
        profile.rune_seq = 2;
        profile.runes.insert(
            "rune_starter_1".to_string(),
            OwnedRune {
                uid: "rune_starter_1".to_string(),
                set: RuneSetKind::LoiSat,
                slot: 1,
                rarity: 3,
                level: 0,
                main_stat: RuneStatKind::AtkPct,
                main_value: 60,
                substats: vec![RuneSubstat {
                    stat: RuneStatKind::CritRatePm,
                    value: 25,
                }],
            },
        );
        profile.runes.insert(
            "rune_starter_2".to_string(),
            OwnedRune {
                uid: "rune_starter_2".to_string(),
                set: RuneSetKind::LoiSat,
                slot: 2,
                rarity: 3,
                level: 0,
                main_stat: RuneStatKind::HpPct,
                main_value: 60,
                substats: vec![RuneSubstat {
                    stat: RuneStatKind::SpeedFlat,
                    value: 4,
                }],
            },
        );
        profile.sanctuary.mail.push(MailEntry {
            id: "welcome_pokiwar_v1".to_string(),
            title: "Quà Khai Mở Thánh Địa Pokiwar".to_string(),
            body: "Chào mừng Đấu Sĩ đến với Thánh Địa Ngũ Hành! Nhận gói khởi đầu gồm Beri, Vé Tinh Tú để quay Banner Pity và Sách Kinh Nghiệm nâng cấp Pet.".to_string(),
            sender: "Hội Đồng Ngũ Hành".to_string(),
            sent_at_epoch: 1_760_000_000,
            claimed: false,
            rewards: MailReward {
                beri: 3_000,
                exp_books: 20,
                astral_tickets: 5,
                spirit_essence: 8,
                guardian_soul: 2,
                tower_emblems: 40,
                arena_medals: 60,
                friendship_points: 200,
            },
        });

        profile.squads = PlayerSquads {
            pve_pet_id: Some(pet.id.clone()),
            pvp_1v1: vec![pet.id.clone()],
            pvp_3v3: vec![pet.id.clone()],
            pvp_5v5_attack: vec![pet.id.clone()],
            pvp_5v5_defense: vec![pet.id.clone()],
        };

        let primary_card_id = catalog
            .cards
            .iter()
            .find(|card| card.pet_form == 1 && card.element == Some(pet.element))
            .or_else(|| catalog.cards.iter().find(|card| card.pet_form == 1))
            .or_else(|| catalog.cards.first())
            .map(|card| card.id.as_str());
        let secondary_card_id = catalog
            .cards
            .iter()
            .find(|card| Some(card.id.as_str()) != primary_card_id && card.pet_form == 2)
            .or_else(|| {
                catalog
                    .cards
                    .iter()
                    .find(|card| Some(card.id.as_str()) != primary_card_id)
            })
            .map(|card| card.id.as_str());

        for card_id in [primary_card_id, secondary_card_id].into_iter().flatten() {
            profile
                .owned_cards
                .entry(card_id.to_string())
                .or_insert(OwnedCard {
                    card_id: card_id.to_string(),
                    level: 1,
                    copies: 1,
                });
        }
        Ok(profile)
    }

    #[must_use]
    pub const fn element_stone_count(&self, element: Element) -> u32 {
        self.element_stones.get(element)
    }

    #[must_use]
    pub fn shard_count(&self, evolution_line: &str) -> u32 {
        self.pet_shards.get(evolution_line).copied().unwrap_or(0)
    }
}

/// Result of granting a Pet to a profile (new unlock vs duplicate shard conversion).
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PetGrantOutcome {
    UnlockedNew {
        pet_id: String,
    },
    ConvertedDuplicateToShards {
        pet_id: String,
        evolution_line: String,
        shards_awarded: u32,
    },
}

/// Result returned when recording a PvE stage victory.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct StageWinOutcome {
    pub stage_id: String,
    pub total_wins: u32,
    pub beri_gained: u64,
    pub exp_gained: u32,
    pub element_stone_element: Element,
    pub element_stones_gained: u32,
    pub spirit_essence_gained: u32,
    pub guardian_soul_gained: u32,
    pub capture_orbs_gained: CaptureOrbInventory,
    pub milestone_pet: Option<PetGrantOutcome>,
    pub unlocked_stage_ids: Vec<String>,
}

/// Result returned when leveling up a Pet.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LevelUpOutcome {
    pub pet_id: String,
    pub previous_level: u8,
    pub new_level: u8,
    pub exp_spent: u32,
    pub beri_spent: u64,
    pub remaining_exp: u32,
}

/// Result returned when evolving a Pet to the next form within its rank.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct EvolutionOutcome {
    pub from_pet_id: String,
    pub to_pet_id: String,
    pub rank: PetRank,
    pub from_form: u8,
    pub to_form: u8,
    pub level_preserved: u8,
    pub element_stones_spent: u32,
    pub spirit_essence_spent: u32,
    pub guardian_soul_spent: u32,
    pub pet_shards_spent: u32,
    pub beri_spent: u64,
}

/// Specific reward rolled from opening an out-of-battle Capture Orb.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum OrbRewardOutcome {
    Pet {
        grant: PetGrantOutcome,
    },
    PetShard {
        pet_id: String,
        evolution_line: String,
        amount: u32,
    },
    ElementStone {
        element: Element,
        amount: u32,
    },
    SpiritEssence {
        amount: u32,
    },
    GuardianSoul {
        amount: u32,
    },
    Beri {
        amount: u64,
    },
}

/// Result returned when opening an out-of-battle Capture Orb.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct OrbOpenOutcome {
    pub orb_tier: u8,
    pub roll_index: u64,
    pub roll_pm: u16,
    pub beri_spent: u64,
    pub reward: OrbRewardOutcome,
}

/// Result returned when opening a batch of Capture Orbs (`1..=10`).
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BatchOrbOpenOutcome {
    pub orb_tier: u8,
    pub count: u8,
    pub total_beri_spent: u64,
    pub results: Vec<OrbOpenOutcome>,
}

/// Result returned when equipping or unequipping a Card on an owned Pet.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardEquipOutcome {
    pub pet_id: String,
    pub card_id: Option<String>,
}

/// Result returned when upgrading an owned Card's level (`1..=5`).
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardUpgradeOutcome {
    pub card_id: String,
    pub previous_level: u8,
    pub new_level: u8,
    pub element: Element,
    pub element_stones_spent: u32,
    pub spirit_essence_spent: u32,
    pub beri_spent: u64,
}

/// Result returned when crafting/unlocking a Card.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardCraftOutcome {
    pub card_id: String,
    pub unlocked_new: bool,
    pub copies: u32,
    pub element: Element,
    pub element_stones_spent: u32,
    pub spirit_essence_spent: u32,
    pub guardian_soul_spent: u32,
    pub beri_spent: u64,
}

/// Result returned when updating PvE/PvP squad formations.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct SquadUpdateOutcome {
    pub squads: PlayerSquads,
}
