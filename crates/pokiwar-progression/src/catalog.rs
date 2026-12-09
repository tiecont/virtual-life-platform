use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

use pokiwar_combat_core::{
    Cost, Element, GemKind, LoadoutCard, LoadoutCardEffect, PetConfig, StatusInstance,
};
use serde::{Deserialize, Serialize};

use crate::error::ProgressionError;

const EXPECTED_PET_COUNT: usize = 15;
const EXPECTED_PETS_PER_ELEMENT: usize = 3;
const EXPECTED_REGION_COUNT: usize = 3;
const EXPECTED_STAGES_PER_REGION: usize = 6;
const EXPECTED_STAGE_COUNT: usize = EXPECTED_REGION_COUNT * EXPECTED_STAGES_PER_REGION;
const EXPECTED_BOSS_COUNT: usize = 3;
const EXPECTED_MAX_LEVEL: u8 = 30;
const PERMILLE_TOTAL: u32 = 1000;
const PHASE1_PET_IDS: [&str; 2] = ["pyreclaw", "tidelume"];
const PHASE1_CARD_IDS: [&str; 4] = ["crimson_nova", "aegis_ward", "siphon_fang", "prism_shift"];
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

const fn element_index(element: Element) -> usize {
    match element {
        Element::Metal => 0,
        Element::Wood => 1,
        Element::Water => 2,
        Element::Fire => 3,
        Element::Earth => 4,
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
pub struct LoadoutCatalogEntry {
    pub evolution_line: String,
    pub element: Element,
    pub card_ids: Vec<String>,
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

/// Validated, fail-closed Pokiwar Phase 3 catalog bundle.
#[derive(Clone, Debug)]
pub struct ProgressionCatalog {
    pub pets: Vec<PetCatalogEntry>,
    pub cards: Vec<CardCatalogEntry>,
    pub loadouts: Vec<LoadoutCatalogEntry>,
    pub regions: Vec<CampaignRegion>,
    pub stages: Vec<CampaignStage>,
    pub progression: ProgressionFile,
    pets_by_id: HashMap<String, usize>,
    cards_by_id: HashMap<String, usize>,
    loadouts_by_line: HashMap<String, usize>,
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
    /// Reads and validates all 5 catalog JSON files from `dir`, failing closed on any defect.
    pub fn load_from_dir(dir: &Path) -> Result<Self, ProgressionError> {
        let read_json = |file: &str| {
            let path = dir.join(file);
            fs::read_to_string(&path)
                .map_err(|err| ProgressionError::Io(format!("{}: {err}", path.display())))
        };

        Self::load_from_json_strs(
            &read_json("pets.json")?,
            &read_json("cards.json")?,
            &read_json("loadouts.json")?,
            &read_json("campaigns.json")?,
            &read_json("progression.json")?,
        )
    }

    /// Parses and validates all 5 catalog JSON payloads from raw strings.
    pub fn load_from_json_strs(
        pets_json: &str,
        cards_json: &str,
        loadouts_json: &str,
        campaigns_json: &str,
        progression_json: &str,
    ) -> Result<Self, ProgressionError> {
        let pets_file: PetsFile = serde_json::from_str(pets_json)
            .map_err(|err| ProgressionError::Json(format!("pets.json: {err}")))?;
        let cards_file: CardsFile = serde_json::from_str(cards_json)
            .map_err(|err| ProgressionError::Json(format!("cards.json: {err}")))?;
        let loadouts_file: LoadoutsFile = serde_json::from_str(loadouts_json)
            .map_err(|err| ProgressionError::Json(format!("loadouts.json: {err}")))?;
        let campaigns_file: CampaignsFile = serde_json::from_str(campaigns_json)
            .map_err(|err| ProgressionError::Json(format!("campaigns.json: {err}")))?;
        let progression_file: ProgressionFile = serde_json::from_str(progression_json)
            .map_err(|err| ProgressionError::Json(format!("progression.json: {err}")))?;

        Self::from_parts(
            pets_file,
            cards_file,
            loadouts_file,
            campaigns_file,
            progression_file,
        )
    }

    /// Validates pre-deserialized catalog parts into an indexed [`ProgressionCatalog`].
    pub fn from_parts(
        pets_file: PetsFile,
        cards_file: CardsFile,
        loadouts_file: LoadoutsFile,
        campaigns_file: CampaignsFile,
        progression_file: ProgressionFile,
    ) -> Result<Self, ProgressionError> {
        let mut errors = Vec::new();

        let cards_by_id = validate_cards(&cards_file, &mut errors);
        let (pets_by_id, line_to_element, next_evolution_by_id) =
            validate_pets(&pets_file, &mut errors);
        let loadouts_by_line =
            validate_loadouts(&loadouts_file, &cards_by_id, &line_to_element, &mut errors);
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
            loadouts: loadouts_file.loadouts,
            regions: campaigns_file.regions,
            stages: campaigns_file.stages,
            progression: progression_file,
            pets_by_id,
            cards_by_id,
            loadouts_by_line,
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

    pub fn loadout_cards_for_line(&self, line: &str) -> Result<[LoadoutCard; 4], ProgressionError> {
        let loadout_idx = self.loadouts_by_line.get(line).copied().ok_or_else(|| {
            ProgressionError::CatalogInvalid(vec![format!(
                "missing loadout for evolution_line '{line}'"
            )])
        })?;
        let loadout = &self.loadouts[loadout_idx];
        let cards: Vec<LoadoutCard> = loadout
            .card_ids
            .iter()
            .map(|card_id| {
                let card_idx = self.cards_by_id[card_id];
                self.cards[card_idx].to_loadout_card()
            })
            .collect();
        cards.try_into().map_err(|_| {
            ProgressionError::CatalogInvalid(vec![format!(
                "loadout for '{line}' does not have 4 cards"
            )])
        })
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

fn validate_cards(cards_file: &CardsFile, errors: &mut Vec<String>) -> HashMap<String, usize> {
    if cards_file.schema_version != 1 {
        errors.push("cards.json must have schema_version === 1".to_string());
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
        if card.cooldown == 0 {
            errors.push(format!("cards[{idx}].cooldown must be >= 1"));
        }
        match card.effect {
            LoadoutCardEffect::BoardSurge { target_status, .. } => {
                if let Some(status) = target_status {
                    validate_status(
                        &format!("cards[{idx}].effect.target_status"),
                        status,
                        errors,
                    );
                }
            }
            LoadoutCardEffect::GuardBuff { self_status, .. } => {
                validate_status(
                    &format!("cards[{idx}].effect.self_status"),
                    self_status,
                    errors,
                );
            }
            LoadoutCardEffect::ResourceDrain { transfer_pm, .. } => {
                if transfer_pm > 1000 {
                    errors.push(format!("cards[{idx}].effect.transfer_pm must be <= 1000"));
                }
            }
            LoadoutCardEffect::GemTransform { from_gem, to_gem } => {
                if from_gem == to_gem {
                    let _: (GemKind, GemKind) = (from_gem, to_gem);
                    errors.push(format!(
                        "cards[{idx}].effect.from_gem and to_gem must differ"
                    ));
                }
            }
            LoadoutCardEffect::PowerStrike {
                self_status,
                target_status,
                ..
            } => {
                if let Some(status) = self_status {
                    validate_status(&format!("cards[{idx}].effect.self_status"), status, errors);
                }
                if let Some(status) = target_status {
                    validate_status(
                        &format!("cards[{idx}].effect.target_status"),
                        status,
                        errors,
                    );
                }
            }
        }
    }

    for anchor in PHASE1_CARD_IDS {
        if !cards_by_id.contains_key(anchor) {
            errors.push(format!("missing required Phase 1 card: {anchor}"));
        }
    }

    cards_by_id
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
) -> (
    HashMap<String, usize>,
    HashMap<String, Element>,
    HashMap<String, String>,
) {
    if pets_file.schema_version != 1 {
        errors.push("pets.json must have schema_version === 1".to_string());
    }
    if pets_file.pets.len() != EXPECTED_PET_COUNT {
        errors.push(format!(
            "pets.json must contain exactly {EXPECTED_PET_COUNT} pets, got {}",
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

    for anchor in PHASE1_PET_IDS {
        if !pets_by_id.contains_key(anchor) {
            errors.push(format!("missing required Phase 1 pet: {anchor}"));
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

    let mut line_to_element = HashMap::new();
    let mut next_evolution_by_id = HashMap::new();

    for element in ALL_ELEMENTS {
        let group: Vec<&PetCatalogEntry> = pets_file
            .pets
            .iter()
            .filter(|pet| pet.element == element)
            .collect();
        if group.len() != EXPECTED_PETS_PER_ELEMENT {
            errors.push(format!(
                "element '{}' must have {EXPECTED_PETS_PER_ELEMENT} pets, got {}",
                element_name(element),
                group.len()
            ));
            continue;
        }

        let lines: HashSet<&str> = group
            .iter()
            .map(|pet| pet.evolution_line.as_str())
            .collect();
        if lines.len() != 1 {
            errors.push(format!(
                "element '{}' must share 1 evolution_line, got {}",
                element_name(element),
                lines.len()
            ));
            continue;
        }
        let line = lines
            .into_iter()
            .next()
            .expect("lines len is 1")
            .to_string();
        if line_to_element.insert(line.clone(), element).is_some() {
            errors.push(format!("duplicate evolution_line '{line}'"));
        }

        let mut by_tier = HashMap::new();
        for pet in group {
            if by_tier.insert(pet.tier, pet).is_some() {
                errors.push(format!(
                    "element '{}' has duplicate tier '{}'",
                    element_name(element),
                    pet.tier.as_str()
                ));
            }
        }

        let (Some(basic), Some(stage_s), Some(mega)) = (
            by_tier.get(&PetTier::Basic),
            by_tier.get(&PetTier::S),
            by_tier.get(&PetTier::Mega),
        ) else {
            errors.push(format!(
                "element '{}' must contain tiers basic, s, and mega",
                element_name(element)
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

    (pets_by_id, line_to_element, next_evolution_by_id)
}

fn validate_loadouts(
    loadouts_file: &LoadoutsFile,
    cards_by_id: &HashMap<String, usize>,
    line_to_element: &HashMap<String, Element>,
    errors: &mut Vec<String>,
) -> HashMap<String, usize> {
    if loadouts_file.schema_version != 1 {
        errors.push("loadouts.json must have schema_version === 1".to_string());
    }

    let mut loadouts_by_line = HashMap::new();
    let mut seen_elements = [false; 5];
    for (idx, loadout) in loadouts_file.loadouts.iter().enumerate() {
        if loadout.evolution_line.trim().is_empty() {
            errors.push(format!("loadouts[{idx}].evolution_line must be non-empty"));
        } else if loadouts_by_line
            .insert(loadout.evolution_line.clone(), idx)
            .is_some()
        {
            errors.push(format!(
                "duplicate loadout for evolution_line '{}'",
                loadout.evolution_line
            ));
        }

        let elem_idx = element_index(loadout.element);
        if seen_elements[elem_idx] {
            errors.push(format!(
                "duplicate loadout for element '{}'",
                element_name(loadout.element)
            ));
        } else {
            seen_elements[elem_idx] = true;
        }

        if let Some(&expected_element) = line_to_element.get(&loadout.evolution_line)
            && expected_element != loadout.element
        {
            errors.push(format!(
                "loadouts[{idx}].element '{}' does not match evolution_line '{}'",
                element_name(loadout.element),
                loadout.evolution_line
            ));
        }

        if loadout.card_ids.len() != 4 {
            errors.push(format!(
                "loadouts[{idx}].card_ids must contain 4 cards, got {}",
                loadout.card_ids.len()
            ));
        }

        let mut unique_cards = HashSet::new();
        for card_id in &loadout.card_ids {
            if !unique_cards.insert(card_id.as_str()) {
                errors.push(format!(
                    "loadouts[{idx}] contains duplicate card '{card_id}'"
                ));
            }
            if !cards_by_id.contains_key(card_id) {
                errors.push(format!(
                    "loadouts[{idx}] references unknown card '{card_id}'"
                ));
            }
        }
    }

    for line in line_to_element.keys() {
        if !loadouts_by_line.contains_key(line) {
            errors.push(format!("missing loadout for evolution_line '{line}'"));
        }
    }

    loadouts_by_line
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
