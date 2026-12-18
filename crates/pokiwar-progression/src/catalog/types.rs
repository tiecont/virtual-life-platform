use std::collections::BTreeMap;

use pokiwar_combat_core::{
    BoardImpact, Cost, Element, LoadoutCard, LoadoutCardEffect, PassiveEffect, PassiveSkillConfig,
    PetConfig, RageSkillConfig, UltimateRule, default_crit_dmg_pm, default_pm_1000,
};
use serde::{Deserialize, Serialize};

pub const ALL_ELEMENTS: [Element; 5] = [
    Element::Metal,
    Element::Wood,
    Element::Water,
    Element::Fire,
    Element::Earth,
];

#[must_use]
pub const fn element_name(element: Element) -> &'static str {
    match element {
        Element::Metal => "metal",
        Element::Wood => "wood",
        Element::Water => "water",
        Element::Fire => "fire",
        Element::Earth => "earth",
    }
}

#[must_use]
pub const fn scale_stat_pm(base: u32, bonus_pm: u16) -> u32 {
    base + ((base as u64 * bonus_pm as u64) / 1000) as u32
}

pub fn default_progression_type() -> String {
    "evolvable".to_string()
}

/// Canonical 11-Rank ladder under SOP v3.4 (`D -> ancient`), each with 3 forms (`1..=3`).
#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Ord, PartialOrd, Serialize, Deserialize)]
pub enum PetRank {
    #[serde(rename = "D")]
    D,
    #[serde(rename = "C")]
    C,
    #[serde(rename = "B")]
    B,
    #[serde(rename = "A")]
    A,
    #[serde(rename = "S")]
    S,
    #[serde(rename = "legendary")]
    Legendary,
    #[serde(rename = "mega")]
    Mega,
    #[serde(rename = "mega_s")]
    MegaS,
    #[serde(rename = "galaxy")]
    Galaxy,
    #[serde(rename = "titan")]
    Titan,
    #[serde(rename = "ancient")]
    Ancient,
}

impl PetRank {
    pub const ALL: [Self; 11] = [
        Self::D,
        Self::C,
        Self::B,
        Self::A,
        Self::S,
        Self::Legendary,
        Self::Mega,
        Self::MegaS,
        Self::Galaxy,
        Self::Titan,
        Self::Ancient,
    ];

    pub const SUB_S: [Self; 4] = [Self::D, Self::C, Self::B, Self::A];

    pub const S_PLUS: [Self; 7] = [
        Self::S,
        Self::Legendary,
        Self::Mega,
        Self::MegaS,
        Self::Galaxy,
        Self::Titan,
        Self::Ancient,
    ];

    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::D => "D",
            Self::C => "C",
            Self::B => "B",
            Self::A => "A",
            Self::S => "S",
            Self::Legendary => "legendary",
            Self::Mega => "mega",
            Self::MegaS => "mega_s",
            Self::Galaxy => "galaxy",
            Self::Titan => "titan",
            Self::Ancient => "ancient",
        }
    }

    #[must_use]
    pub const fn rank_index(self) -> usize {
        match self {
            Self::D => 0,
            Self::C => 1,
            Self::B => 2,
            Self::A => 3,
            Self::S => 4,
            Self::Legendary => 5,
            Self::Mega => 6,
            Self::MegaS => 7,
            Self::Galaxy => 8,
            Self::Titan => 9,
            Self::Ancient => 10,
        }
    }

    #[must_use]
    pub const fn is_s_plus(self) -> bool {
        self.rank_index() >= 4
    }

    #[must_use]
    pub const fn has_ultimate(self) -> bool {
        self.is_s_plus()
    }

    #[must_use]
    pub fn from_str_normalized(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "d" => Some(Self::D),
            "c" | "common" | "common_1" | "common_2" | "common_3" | "basic" => Some(Self::C),
            "b" => Some(Self::B),
            "a" => Some(Self::A),
            "s" => Some(Self::S),
            "legendary" | "special_fantasy" => Some(Self::Legendary),
            "mega" => Some(Self::Mega),
            "mega_s" | "megas" | "mega-s" => Some(Self::MegaS),
            "galaxy" | "galaxy_awakened" => Some(Self::Galaxy),
            "titan" => Some(Self::Titan),
            "ancient" => Some(Self::Ancient),
            _ => None,
        }
    }

    #[must_use]
    pub const fn default_evolution_cost_pm(self) -> u32 {
        match self {
            Self::D => 600,
            Self::C => 800,
            Self::B => 1000,
            Self::A => 1250,
            Self::S => 1600,
            Self::Legendary => 2000,
            Self::Mega => 2500,
            Self::MegaS => 3000,
            Self::Galaxy => 3800,
            Self::Titan => 4600,
            Self::Ancient => 5500,
        }
    }

    #[must_use]
    pub const fn default_duplicate_shards(self) -> u32 {
        match self {
            Self::D => 8,
            Self::C => 10,
            Self::B => 12,
            Self::A => 15,
            Self::S => 25,
            Self::Legendary => 35,
            Self::Mega => 45,
            Self::MegaS => 55,
            Self::Galaxy => 70,
            Self::Titan => 85,
            Self::Ancient => 100,
        }
    }

    #[must_use]
    pub fn default_evolution_cost_map() -> BTreeMap<Self, u32> {
        Self::ALL
            .into_iter()
            .map(|r| (r, r.default_evolution_cost_pm()))
            .collect()
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RigArchetype {
    Walker,
    Flyer,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetCatalogEntry {
    pub id: String,
    pub name: String,
    pub element: Element,
    pub rank: PetRank,
    pub form: u8,
    #[serde(default = "default_progression_type")]
    pub progression_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub studio_key: Option<String>,
    pub evolution_line: String,
    pub evolves_from: Option<String>,
    pub rig_archetype: RigArchetype,
    pub vfx_profile: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub native_facing: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub combat_role: Option<String>,
    pub max_hp: u32,
    pub atk: u32,
    pub def: u32,
    pub speed: u32,
    pub max_shield: u32,
    pub max_mana: u16,
    pub max_rage: u16,
    pub max_elemental_charge: u16,
    #[serde(default = "default_pm_1000")]
    pub normal_atk_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub elemental_atk_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub skill_power_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub def_efficiency_pm: u16,
    #[serde(default)]
    pub armor_pierce_pm: u16,
    #[serde(default)]
    pub crit_rate_pm: u16,
    #[serde(default = "default_crit_dmg_pm")]
    pub crit_dmg_pm: u16,
    #[serde(default)]
    pub crit_resist_pm: u16,
    #[serde(default)]
    pub lifesteal_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub heal_shield_pm: u16,
    #[serde(default)]
    pub thorns_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub mana_efficiency_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub rage_efficiency_pm: u16,
    #[serde(default = "default_pm_1000")]
    pub board_yield_pm: u16,
}

impl PetCatalogEntry {
    #[must_use]
    pub fn to_base_pet_config(&self) -> PetConfig {
        PetConfig {
            id: self.id.clone(),
            name: self.name.clone(),
            element: self.element,
            max_hp: self.max_hp,
            atk: self.atk,
            def: self.def,
            speed: self.speed,
            max_shield: self.max_shield,
            max_mana: self.max_mana,
            max_rage: self.max_rage,
            max_elemental_charge: self.max_elemental_charge,
            normal_atk_pm: self.normal_atk_pm,
            elemental_atk_pm: self.elemental_atk_pm,
            skill_power_pm: self.skill_power_pm,
            def_efficiency_pm: self.def_efficiency_pm,
            armor_pierce_pm: self.armor_pierce_pm,
            crit_rate_pm: self.crit_rate_pm,
            crit_dmg_pm: self.crit_dmg_pm,
            crit_resist_pm: self.crit_resist_pm,
            lifesteal_pm: self.lifesteal_pm,
            heal_shield_pm: self.heal_shield_pm,
            thorns_pm: self.thorns_pm,
            mana_efficiency_pm: self.mana_efficiency_pm,
            rage_efficiency_pm: self.rage_efficiency_pm,
            board_yield_pm: self.board_yield_pm,
            no_heal: false,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetsFile {
    pub schema_version: u32,
    pub pets: Vec<PetCatalogEntry>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardCatalogEntry {
    pub id: String,
    pub name: String,
    pub element: Option<Element>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner_pet_id: Option<String>,
    pub pet_rank: PetRank,
    pub pet_form: u8,
    pub description: String,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board_impact: Option<BoardImpact>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ultimate_rule: Option<UltimateRule>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cinema_style: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub atk_scale_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armor_pierce_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heal_max_hp_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bypass_shield: Option<bool>,
}

impl CardCatalogEntry {
    #[must_use]
    pub fn to_loadout_card(&self) -> LoadoutCard {
        LoadoutCard {
            id: self.id.clone(),
            owner_pet_id: self.owner_pet_id.clone(),
            name: self.name.clone(),
            cost: self.cost,
            cooldown: self.cooldown,
            ends_turn: self.ends_turn,
            effect: self.effect,
            board_impact: self.board_impact,
            ultimate_rule: self.ultimate_rule,
            cinema_style: self.cinema_style.clone(),
            atk_scale_pm: self.atk_scale_pm,
            armor_pierce_pm: self.armor_pierce_pm,
            heal_max_hp_pm: self.heal_max_hp_pm,
            bypass_shield: self.bypass_shield,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardsFile {
    pub schema_version: u32,
    pub cards: Vec<CardCatalogEntry>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PassiveCatalogEntry {
    pub id: String,
    pub name: String,
    pub element: Element,
    pub description: String,
    pub effect: PassiveEffect,
}

impl PassiveCatalogEntry {
    #[must_use]
    pub fn to_passive_config(&self) -> PassiveSkillConfig {
        PassiveSkillConfig {
            id: self.id.clone(),
            name: self.name.clone(),
            description: self.description.clone(),
            effect: self.effect,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RageSkillCatalogEntry {
    pub id: String,
    pub name: String,
    pub element: Element,
    pub description: String,
    pub rage_cost: u16,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board_impact: Option<BoardImpact>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub atk_scale_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armor_pierce_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heal_max_hp_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bypass_shield: Option<bool>,
}

impl RageSkillCatalogEntry {
    #[must_use]
    pub fn to_rage_skill_config(&self) -> RageSkillConfig {
        RageSkillConfig {
            id: self.id.clone(),
            name: self.name.clone(),
            description: self.description.clone(),
            rage_cost: self.rage_cost,
            ends_turn: self.ends_turn,
            effect: self.effect,
            board_impact: self.board_impact,
            atk_scale_pm: self.atk_scale_pm,
            armor_pierce_pm: self.armor_pierce_pm,
            heal_max_hp_pm: self.heal_max_hp_pm,
            bypass_shield: self.bypass_shield,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct SkillsFile {
    pub schema_version: u32,
    pub passives: Vec<PassiveCatalogEntry>,
    pub rage_skills: Vec<RageSkillCatalogEntry>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LoadoutCatalogEntry {
    pub pet_id: String,
    pub element: Element,
    pub passive_id: String,
    pub rage_skill_id: String,
    pub ultimate_card_id: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LoadoutsFile {
    pub schema_version: u32,
    pub loadouts: Vec<LoadoutCatalogEntry>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StageKind {
    Pet,
    Boss,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CampaignRegion {
    pub id: String,
    pub order: u8,
    pub name: String,
    pub recommended_rank: PetRank,
    pub recommended_form: u8,
    pub description: String,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ElementStoneReward {
    pub element: Element,
    pub amount: u32,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct CaptureOrbRewards {
    pub tier1: u32,
    pub tier2: u32,
    pub tier3: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct StageRewards {
    pub beri: u64,
    pub exp: u32,
    pub element_stones: ElementStoneReward,
    pub spirit_essence: u32,
    pub guardian_soul: u32,
    pub capture_orbs: CaptureOrbRewards,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CampaignStage {
    pub id: String,
    pub region_id: String,
    pub order: u8,
    pub name: String,
    pub stage_kind: StageKind,
    pub enemy_pet_id: String,
    pub enemy_level: u8,
    pub required_wins: u32,
    pub unlock_after_stage_id: Option<String>,
    pub milestone_pet_id: String,
    pub per_win_rewards: StageRewards,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CampaignsFile {
    pub schema_version: u32,
    pub regions: Vec<CampaignRegion>,
    pub stages: Vec<CampaignStage>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetLevelEntry {
    pub level: u8,
    pub exp_to_next: u32,
    pub beri_to_next: u64,
    pub hp_bonus_pm: u16,
    pub atk_bonus_pm: u16,
    pub def_bonus_pm: u16,
    pub speed_bonus_pm: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct EvolutionRecipe {
    pub from_form: u8,
    pub to_form: u8,
    pub min_pet_level: u8,
    pub element_stones: u32,
    pub spirit_essence: u32,
    pub guardian_soul: u32,
    pub pet_shards: u32,
    pub beri_cost: u64,
}

/// Duplicate Pet -> Evolution-Line Shards conversion keyed by all 11 canonical ranks.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct DuplicateShardConversion(pub BTreeMap<PetRank, u32>);

impl DuplicateShardConversion {
    #[must_use]
    pub fn for_rank(&self, rank: PetRank) -> u32 {
        self.0
            .get(&rank)
            .copied()
            .unwrap_or_else(|| rank.default_duplicate_shards())
    }

    #[must_use]
    pub fn default_11_ranks() -> Self {
        Self(
            PetRank::ALL
                .into_iter()
                .map(|rank| (rank, rank.default_duplicate_shards()))
                .collect(),
        )
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrbRewardKind {
    Pet,
    PetShard,
    ElementStone,
    SpiritEssence,
    GuardianSoul,
    Beri,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CaptureOrbDropEntry {
    pub reward_kind: OrbRewardKind,
    pub pet_rank: Option<PetRank>,
    pub amount: u32,
    pub weight_pm: u16,
    pub label: String,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CaptureOrbConfig {
    pub tier: u8,
    pub id: String,
    pub name: String,
    pub beri_open_cost: u64,
    pub drop_table: Vec<CaptureOrbDropEntry>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ProgressionFile {
    pub schema_version: u32,
    pub max_level: u8,
    pub levels: Vec<PetLevelEntry>,
    pub evolutions: Vec<EvolutionRecipe>,
    pub rank_evolution_cost_pm: BTreeMap<PetRank, u32>,
    pub duplicate_shard_conversion: DuplicateShardConversion,
    pub capture_orbs: Vec<CaptureOrbConfig>,
}

/// Complete 6-file JSON-compatible catalog snapshot served to WASM and web clients.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LiveCatalogBundle {
    pub catalog_version: u64,
    pub pets_file: PetsFile,
    pub cards_file: CardsFile,
    pub skills_file: SkillsFile,
    pub loadouts_file: LoadoutsFile,
    pub campaigns_file: CampaignsFile,
    pub progression_file: ProgressionFile,
}
