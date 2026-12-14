use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

use pokiwar_combat_core::{
    Cost, Element, GemKind, LoadoutCard, LoadoutCardEffect, PassiveEffect, PassiveSkillConfig,
    PetConfig, RageSkillConfig, StatusInstance,
};
use serde::{Deserialize, Serialize};

use crate::error::ProgressionError;

const MIN_PET_COUNT: usize = 3;
const PETS_PER_LINE: usize = 3;
const EXPECTED_REGION_COUNT: usize = 3;
const EXPECTED_STAGES_PER_REGION: usize = 6;
const EXPECTED_STAGE_COUNT: usize = EXPECTED_REGION_COUNT * EXPECTED_STAGES_PER_REGION;
const EXPECTED_BOSS_COUNT: usize = 3;
const EXPECTED_MAX_LEVEL: u8 = 30;
const PERMILLE_TOTAL: u32 = 1000;
pub const ALL_ELEMENTS: [Element; 5] = [
    Element::Metal,
    Element::Wood,
    Element::Water,
    Element::Fire,
    Element::Earth,
];

pub const fn element_name(element: Element) -> &'static str {
    match element {
        Element::Metal => "metal",
        Element::Wood => "wood",
        Element::Water => "water",
        Element::Fire => "fire",
        Element::Earth => "earth",
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PetTier {
    Basic,
    S,
    Mega,
}

impl PetTier {
    pub const ALL: [Self; 3] = [Self::Basic, Self::S, Self::Mega];

    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Basic => "basic",
            Self::S => "s",
            Self::Mega => "mega",
        }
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
    pub tier: PetTier,
    pub evolution_line: String,
    pub evolves_from: Option<String>,
    pub rig_archetype: RigArchetype,
    pub vfx_profile: String,
    pub max_hp: u32,
    pub atk: u32,
    pub def: u32,
    pub speed: u32,
    pub max_shield: u32,
    pub max_mana: u16,
    pub max_rage: u16,
    pub max_elemental_charge: u16,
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
    pub pet_tier: PetTier,
    pub description: String,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
}

impl CardCatalogEntry {
    #[must_use]
    pub fn to_loadout_card(&self) -> LoadoutCard {
        LoadoutCard {
            id: self.id.clone(),
            name: self.name.clone(),
            cost: self.cost,
            cooldown: self.cooldown,
            ends_turn: self.ends_turn,
            effect: self.effect,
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
    pub recommended_tier: PetTier,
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
    pub from_tier: PetTier,
    pub to_tier: PetTier,
    pub min_pet_level: u8,
    pub element_stones: u32,
    pub spirit_essence: u32,
    pub guardian_soul: u32,
    pub pet_shards: u32,
    pub beri_cost: u64,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct DuplicateShardConversion {
    pub basic: u32,
    pub s: u32,
    pub mega: u32,
}

impl DuplicateShardConversion {
    #[must_use]
    pub const fn for_tier(self, tier: PetTier) -> u32 {
        match tier {
            PetTier::Basic => self.basic,
            PetTier::S => self.s,
            PetTier::Mega => self.mega,
        }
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
    pub pet_tier: Option<PetTier>,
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

/// Validated, fail-closed Pokiwar Phase 3 catalog bundle.
#[derive(Clone, Debug)]
pub struct ProgressionCatalog {
    pub pets: Vec<PetCatalogEntry>,
    pub cards: Vec<CardCatalogEntry>,
    pub passives: Vec<PassiveCatalogEntry>,
    pub rage_skills: Vec<RageSkillCatalogEntry>,
    pub loadouts: Vec<LoadoutCatalogEntry>,
    pub regions: Vec<CampaignRegion>,
    pub stages: Vec<CampaignStage>,
    pub progression: ProgressionFile,
    pets_by_id: HashMap<String, usize>,
    cards_by_id: HashMap<String, usize>,
    passives_by_id: HashMap<String, usize>,
    rage_skills_by_id: HashMap<String, usize>,
    loadouts_by_pet: HashMap<String, usize>,
    regions_by_id: HashMap<String, usize>,
    stages_by_id: HashMap<String, usize>,
    next_evolution_by_id: HashMap<String, String>,
    pets_by_tier: BTreeMap<PetTier, Vec<usize>>,
    orbs_by_tier: BTreeMap<u8, usize>,
}

#[must_use]
pub fn default_catalog_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/pokiwar-catalog/data")
}

impl ProgressionCatalog {
    /// Reads and validates all 6 catalog JSON files from `dir`, failing closed on any defect.
    pub fn load_from_dir(dir: &Path) -> Result<Self, ProgressionError> {
        let read_json = |file: &str| {
            let path = dir.join(file);
            fs::read_to_string(&path)
                .map_err(|err| ProgressionError::Io(format!("{}: {err}", path.display())))
        };

        Self::load_from_json_strs(
            &read_json("pets.json")?,
            &read_json("cards.json")?,
            &read_json("skills.json")?,
            &read_json("loadouts.json")?,
            &read_json("campaigns.json")?,
            &read_json("progression.json")?,
        )
    }

    /// Parses and validates all 6 catalog JSON payloads from raw strings.
    pub fn load_from_json_strs(
        pets_json: &str,
        cards_json: &str,
        skills_json: &str,
        loadouts_json: &str,
        campaigns_json: &str,
        progression_json: &str,
    ) -> Result<Self, ProgressionError> {
        let pets_file: PetsFile = serde_json::from_str(pets_json)
            .map_err(|err| ProgressionError::Json(format!("pets.json: {err}")))?;
        let cards_file: CardsFile = serde_json::from_str(cards_json)
            .map_err(|err| ProgressionError::Json(format!("cards.json: {err}")))?;
        let skills_file: SkillsFile = serde_json::from_str(skills_json)
            .map_err(|err| ProgressionError::Json(format!("skills.json: {err}")))?;
        let loadouts_file: LoadoutsFile = serde_json::from_str(loadouts_json)
            .map_err(|err| ProgressionError::Json(format!("loadouts.json: {err}")))?;
        let campaigns_file: CampaignsFile = serde_json::from_str(campaigns_json)
            .map_err(|err| ProgressionError::Json(format!("campaigns.json: {err}")))?;
        let progression_file: ProgressionFile = serde_json::from_str(progression_json)
            .map_err(|err| ProgressionError::Json(format!("progression.json: {err}")))?;

        Self::from_parts(
            pets_file,
            cards_file,
            skills_file,
            loadouts_file,
            campaigns_file,
            progression_file,
        )
    }

    /// Validates pre-deserialized catalog parts into an indexed [`ProgressionCatalog`].
    pub fn from_parts(
        pets_file: PetsFile,
        cards_file: CardsFile,
        skills_file: SkillsFile,
        loadouts_file: LoadoutsFile,
        campaigns_file: CampaignsFile,
        progression_file: ProgressionFile,
    ) -> Result<Self, ProgressionError> {
        let mut errors = Vec::new();

        let expected_cards = pets_file
            .pets
            .iter()
            .filter(|pet| pet.tier != PetTier::Basic)
            .count();
        let cards_by_id = validate_cards(&cards_file, expected_cards, &mut errors);
        let (passives_by_id, rage_skills_by_id) = validate_skills(&skills_file, &mut errors);
        let (pets_by_id, next_evolution_by_id) = validate_pets(&pets_file, &mut errors);
        let loadouts_by_pet = validate_loadouts(
            &loadouts_file,
            &pets_file,
            &pets_by_id,
            &cards_file,
            &cards_by_id,
            &skills_file,
            &passives_by_id,
            &rage_skills_by_id,
            &mut errors,
        );
        let orbs_by_tier = validate_progression(&progression_file, &mut errors);
        let (regions_by_id, stages_by_id) = validate_campaigns(
            &campaigns_file,
            &pets_by_id,
            progression_file.max_level,
            &mut errors,
        );

        if !errors.is_empty() {
            return Err(ProgressionError::CatalogInvalid(errors));
        }

        let mut pets_by_tier: BTreeMap<PetTier, Vec<usize>> = BTreeMap::new();
        for (idx, pet) in pets_file.pets.iter().enumerate() {
            pets_by_tier.entry(pet.tier).or_default().push(idx);
        }
        for indices in pets_by_tier.values_mut() {
            indices.sort_by(|&a, &b| pets_file.pets[a].id.cmp(&pets_file.pets[b].id));
        }

        Ok(Self {
            pets: pets_file.pets,
            cards: cards_file.cards,
            passives: skills_file.passives,
            rage_skills: skills_file.rage_skills,
            loadouts: loadouts_file.loadouts,
            regions: campaigns_file.regions,
            stages: campaigns_file.stages,
            progression: progression_file,
            pets_by_id,
            cards_by_id,
            passives_by_id,
            rage_skills_by_id,
            loadouts_by_pet,
            regions_by_id,
            stages_by_id,
            next_evolution_by_id,
            pets_by_tier,
            orbs_by_tier,
        })
    }

    #[must_use]
    pub fn pet(&self, id: &str) -> Option<&PetCatalogEntry> {
        self.pets_by_id.get(id).map(|&idx| &self.pets[idx])
    }

    #[must_use]
    pub fn card(&self, id: &str) -> Option<&CardCatalogEntry> {
        self.cards_by_id.get(id).map(|&idx| &self.cards[idx])
    }

    #[must_use]
    pub fn region(&self, id: &str) -> Option<&CampaignRegion> {
        self.regions_by_id.get(id).map(|&idx| &self.regions[idx])
    }

    #[must_use]
    pub fn stage(&self, id: &str) -> Option<&CampaignStage> {
        self.stages_by_id.get(id).map(|&idx| &self.stages[idx])
    }

    #[must_use]
    pub fn level_entry(&self, level: u8) -> Option<&PetLevelEntry> {
        let idx = usize::from(level).checked_sub(1)?;
        self.progression.levels.get(idx)
    }

    #[must_use]
    pub fn evolution_recipe(
        &self,
        from_tier: PetTier,
        to_tier: PetTier,
    ) -> Option<&EvolutionRecipe> {
        self.progression
            .evolutions
            .iter()
            .find(|recipe| recipe.from_tier == from_tier && recipe.to_tier == to_tier)
    }

    #[must_use]
    pub fn next_evolution_pet(&self, pet_id: &str) -> Option<&PetCatalogEntry> {
        let next_id = self.next_evolution_by_id.get(pet_id)?;
        self.pet(next_id)
    }

    #[must_use]
    pub fn pets_for_tier(&self, tier: PetTier) -> Vec<&PetCatalogEntry> {
        self.pets_by_tier
            .get(&tier)
            .into_iter()
            .flatten()
            .map(|&idx| &self.pets[idx])
            .collect()
    }

    #[must_use]
    pub fn orb_config(&self, tier: u8) -> Option<&CaptureOrbConfig> {
        self.orbs_by_tier
            .get(&tier)
            .map(|&idx| &self.progression.capture_orbs[idx])
    }

    /// Returns the first `Basic` tier Pet ID in catalog order for new accounts.
    pub fn default_starter_pet_id(&self) -> Result<&str, ProgressionError> {
        self.pets
            .iter()
            .find(|pet| pet.tier == PetTier::Basic)
            .map(|pet| pet.id.as_str())
            .ok_or_else(|| {
                ProgressionError::CatalogInvalid(vec![
                    "catalog has no basic-tier starter pet".to_string()
                ])
            })
    }

    /// Returns all `Basic` tier Pet IDs in catalog order.
    #[must_use]
    pub fn starter_pet_ids(&self) -> Vec<&str> {
        self.pets
            .iter()
            .filter(|pet| pet.tier == PetTier::Basic)
            .map(|pet| pet.id.as_str())
            .collect()
    }

    /// Returns a `Basic` tier rival Pet ID preferring a different line from `exclude_pet_id`.
    pub fn default_rival_pet_id<'a>(
        &'a self,
        exclude_pet_id: &str,
    ) -> Result<&'a str, ProgressionError> {
        self.pets
            .iter()
            .find(|pet| pet.tier == PetTier::Basic && pet.id != exclude_pet_id)
            .map(|pet| pet.id.as_str())
            .map_or_else(|| self.default_starter_pet_id(), Ok)
    }

    /// Exports this validated catalog as a serializable 6-file bundle.
    #[must_use]
    pub fn to_live_bundle(&self, catalog_version: u64) -> LiveCatalogBundle {
        LiveCatalogBundle {
            catalog_version,
            pets_file: PetsFile {
                schema_version: 1,
                pets: self.pets.clone(),
            },
            cards_file: CardsFile {
                schema_version: 1,
                cards: self.cards.clone(),
            },
            skills_file: SkillsFile {
                schema_version: 1,
                passives: self.passives.clone(),
                rage_skills: self.rage_skills.clone(),
            },
            loadouts_file: LoadoutsFile {
                schema_version: 2,
                loadouts: self.loadouts.clone(),
            },
            campaigns_file: CampaignsFile {
                schema_version: 1,
                regions: self.regions.clone(),
                stages: self.stages.clone(),
            },
            progression_file: self.progression.clone(),
        }
    }

    /// Reconstructs and validates a [`ProgressionCatalog`] from a [`LiveCatalogBundle`].
    pub fn from_live_bundle(bundle: LiveCatalogBundle) -> Result<Self, ProgressionError> {
        Self::from_parts(
            bundle.pets_file,
            bundle.cards_file,
            bundle.skills_file,
            bundle.loadouts_file,
            bundle.campaigns_file,
            bundle.progression_file,
        )
    }

    pub fn loadout_for_pet(&self, pet_id: &str) -> Result<&LoadoutCatalogEntry, ProgressionError> {
        let idx = self.loadouts_by_pet.get(pet_id).copied().ok_or_else(|| {
            ProgressionError::CatalogInvalid(vec![format!("missing loadout for pet '{pet_id}'")])
        })?;
        Ok(&self.loadouts[idx])
    }

    pub fn ultimate_card_for_pet(
        &self,
        pet_id: &str,
    ) -> Result<Option<LoadoutCard>, ProgressionError> {
        let loadout = self.loadout_for_pet(pet_id)?;
        Ok(loadout
            .ultimate_card_id
            .as_ref()
            .map(|card_id| self.cards[self.cards_by_id[card_id]].to_loadout_card()))
    }

    pub fn rage_skill_for_pet(&self, pet_id: &str) -> Result<RageSkillConfig, ProgressionError> {
        let loadout = self.loadout_for_pet(pet_id)?;
        let idx = self.rage_skills_by_id[&loadout.rage_skill_id];
        Ok(self.rage_skills[idx].to_rage_skill_config())
    }

    pub fn passive_for_pet(&self, pet_id: &str) -> Result<PassiveSkillConfig, ProgressionError> {
        let loadout = self.loadout_for_pet(pet_id)?;
        let idx = self.passives_by_id[&loadout.passive_id];
        Ok(self.passives[idx].to_passive_config())
    }

    /// Computes a level-scaled [`PetConfig`] using pure integer permille arithmetic.
    pub fn effective_pet_config(
        &self,
        pet_id: &str,
        level: u8,
    ) -> Result<PetConfig, ProgressionError> {
        let pet = self
            .pet(pet_id)
            .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;
        let entry = self
            .level_entry(level)
            .ok_or_else(|| ProgressionError::InvalidLevel {
                pet_id: pet_id.to_string(),
                level,
                max_level: self.progression.max_level,
            })?;

        Ok(PetConfig {
            id: pet.id.clone(),
            name: pet.name.clone(),
            element: pet.element,
            max_hp: scale_stat_pm(pet.max_hp, entry.hp_bonus_pm),
            atk: scale_stat_pm(pet.atk, entry.atk_bonus_pm),
            def: scale_stat_pm(pet.def, entry.def_bonus_pm),
            speed: scale_stat_pm(pet.speed, entry.speed_bonus_pm),
            max_shield: pet.max_shield,
            max_mana: pet.max_mana,
            max_rage: pet.max_rage,
            max_elemental_charge: pet.max_elemental_charge,
        })
    }
}

#[must_use]
pub const fn scale_stat_pm(base: u32, bonus_pm: u16) -> u32 {
    base + ((base as u64 * bonus_pm as u64) / 1000) as u32
}

fn validate_cards(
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
    for (idx, card) in cards_file.cards.iter().enumerate() {
        if card.id.trim().is_empty() {
            errors.push(format!("cards[{idx}].id must be non-empty"));
        } else if cards_by_id.insert(card.id.clone(), idx).is_some() {
            errors.push(format!("duplicate card id: {}", card.id));
        }
        if card.name.trim().is_empty() {
            errors.push(format!("cards[{idx}].name must be non-empty"));
        }
        if card.pet_tier == PetTier::Basic {
            errors.push(format!("cards[{idx}].pet_tier must be s or mega"));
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

fn validate_skills(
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

fn validate_pets(
    pets_file: &PetsFile,
    errors: &mut Vec<String>,
) -> (HashMap<String, usize>, HashMap<String, String>) {
    if pets_file.schema_version != 1 {
        errors.push("pets.json must have schema_version === 1".to_string());
    }
    if pets_file.pets.len() < MIN_PET_COUNT
        || !pets_file.pets.len().is_multiple_of(PETS_PER_LINE)
    {
        errors.push(format!(
            "pets.json must contain at least {MIN_PET_COUNT} pets and a multiple of {PETS_PER_LINE}, got {}",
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
                    {
                        errors.push(format!(
                            "pet '{}' evolves_from '{}' crosses element or evolution line",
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
        if group.len() != PETS_PER_LINE {
            errors.push(format!(
                "evolution_line '{line}' must have {PETS_PER_LINE} pets, got {}",
                group.len()
            ));
            continue;
        }

        let mut by_tier = HashMap::new();
        let mut dup_tier = false;
        for pet in group {
            if by_tier.insert(pet.tier, pet).is_some() {
                errors.push(format!(
                    "evolution_line '{line}' has duplicate tier '{}'",
                    pet.tier.as_str()
                ));
                dup_tier = true;
            }
        }
        if dup_tier {
            continue;
        }

        let (Some(basic), Some(stage_s), Some(mega)) = (
            by_tier.get(&PetTier::Basic),
            by_tier.get(&PetTier::S),
            by_tier.get(&PetTier::Mega),
        ) else {
            errors.push(format!(
                "evolution_line '{line}' must contain tiers basic, s, and mega"
            ));
            continue;
        };

        if basic.evolves_from.is_some() {
            errors.push(format!(
                "basic pet '{}' must have evolves_from = null",
                basic.id
            ));
        }
        if stage_s.evolves_from.as_deref() != Some(basic.id.as_str()) {
            errors.push(format!(
                "tier-s pet '{}' must evolve from '{}'",
                stage_s.id, basic.id
            ));
        } else {
            next_evolution_by_id.insert(basic.id.clone(), stage_s.id.clone());
        }
        if mega.evolves_from.as_deref() != Some(stage_s.id.as_str()) {
            errors.push(format!(
                "mega pet '{}' must evolve from '{}'",
                mega.id, stage_s.id
            ));
        } else {
            next_evolution_by_id.insert(stage_s.id.clone(), mega.id.clone());
        }

        for (label, b, s, m) in [
            ("max_hp", basic.max_hp, stage_s.max_hp, mega.max_hp),
            ("atk", basic.atk, stage_s.atk, mega.atk),
            ("def", basic.def, stage_s.def, mega.def),
            ("speed", basic.speed, stage_s.speed, mega.speed),
            (
                "max_shield",
                basic.max_shield,
                stage_s.max_shield,
                mega.max_shield,
            ),
        ] {
            if !(b < s && s < m) {
                errors.push(format!(
                    "stat '{label}' must strictly increase across line '{line}' ({b}, {s}, {m})"
                ));
            }
        }
    }

    (pets_by_id, next_evolution_by_id)
}

#[allow(clippy::too_many_arguments)]
fn validate_loadouts(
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
            match (pet.tier, &loadout.ultimate_card_id) {
                (PetTier::Basic, Some(card_id)) => {
                    errors.push(format!(
                        "basic pet '{}' must have ultimate_card_id = null, got '{card_id}'",
                        pet.id
                    ));
                }
                (PetTier::Basic, None) => {}
                (tier, None) => {
                    errors.push(format!(
                        "tier '{}' pet '{}' requires an ultimate_card_id",
                        tier.as_str(),
                        pet.id
                    ));
                }
                (tier, Some(card_id)) => {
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
                            if card.pet_tier != tier {
                                errors.push(format!(
                                    "ultimate card '{card_id}' pet_tier mismatch with pet '{}'",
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

fn validate_progression(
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
        let pair = (recipe.from_tier, recipe.to_tier);
        if !matches!(
            pair,
            (PetTier::Basic, PetTier::S) | (PetTier::S, PetTier::Mega)
        ) {
            errors.push(format!(
                "evolutions[{idx}] must be basic->s or s->mega, got {}->{}",
                recipe.from_tier.as_str(),
                recipe.to_tier.as_str()
            ));
        } else if !seen_evolutions.insert(pair) {
            errors.push(format!(
                "duplicate evolution recipe {}->{}",
                recipe.from_tier.as_str(),
                recipe.to_tier.as_str()
            ));
        }
        if recipe.min_pet_level == 0 || recipe.min_pet_level > progression.max_level {
            errors.push(format!(
                "evolutions[{idx}].min_pet_level {} out of 1..={}",
                recipe.min_pet_level, progression.max_level
            ));
        }
    }
    if !seen_evolutions.contains(&(PetTier::Basic, PetTier::S))
        || !seen_evolutions.contains(&(PetTier::S, PetTier::Mega))
    {
        errors.push("progression.json evolutions must cover both basic->s and s->mega".to_string());
    }

    let shards = progression.duplicate_shard_conversion;
    if shards.basic == 0 || shards.s == 0 || shards.mega == 0 {
        errors
            .push("progression.json duplicate_shard_conversion values must all be > 0".to_string());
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
            let needs_pet_tier = matches!(
                drop.reward_kind,
                OrbRewardKind::Pet | OrbRewardKind::PetShard
            );
            if needs_pet_tier && drop.pet_tier.is_none() {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].pet_tier is required"
                ));
            } else if !needs_pet_tier && drop.pet_tier.is_some() {
                errors.push(format!(
                    "capture_orbs[{idx}].drop_table[{drop_idx}].pet_tier must be null"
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

fn validate_campaigns(
    campaigns: &CampaignsFile,
    pets_by_id: &HashMap<String, usize>,
    max_level: u8,
    errors: &mut Vec<String>,
) -> (HashMap<String, usize>, HashMap<String, usize>) {
    if campaigns.schema_version != 1 {
        errors.push("campaigns.json must have schema_version === 1".to_string());
    }
    if campaigns.regions.len() != EXPECTED_REGION_COUNT {
        errors.push(format!(
            "campaigns.json must define {EXPECTED_REGION_COUNT} regions, got {}",
            campaigns.regions.len()
        ));
    }
    if campaigns.stages.len() != EXPECTED_STAGE_COUNT {
        errors.push(format!(
            "campaigns.json must define {EXPECTED_STAGE_COUNT} stages, got {}",
            campaigns.stages.len()
        ));
    }

    let mut regions_by_id = HashMap::new();
    let mut seen_region_orders = HashSet::new();
    for (idx, region) in campaigns.regions.iter().enumerate() {
        if region.id.trim().is_empty() {
            errors.push(format!("regions[{idx}].id must be non-empty"));
        } else if regions_by_id.insert(region.id.clone(), idx).is_some() {
            errors.push(format!("duplicate region id '{}'", region.id));
        }
        if region.order == 0 || usize::from(region.order) > EXPECTED_REGION_COUNT {
            errors.push(format!("regions[{idx}].order out of range"));
        } else if !seen_region_orders.insert(region.order) {
            errors.push(format!("duplicate region order {}", region.order));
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
        if !pets_by_id.contains_key(&stage.enemy_pet_id) {
            errors.push(format!(
                "stages[{idx}].enemy_pet_id references unknown pet '{}'",
                stage.enemy_pet_id
            ));
        }
        if !pets_by_id.contains_key(&stage.milestone_pet_id) {
            errors.push(format!(
                "stages[{idx}].milestone_pet_id references unknown pet '{}'",
                stage.milestone_pet_id
            ));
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

    if boss_count != EXPECTED_BOSS_COUNT {
        errors.push(format!(
            "campaigns.json must contain {EXPECTED_BOSS_COUNT} boss stages, got {boss_count}"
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
