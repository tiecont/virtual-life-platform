use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fmt, fs,
    path::{Path, PathBuf},
};

use pokiwar_combat_core::{
    CombatConfig, Cost, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_RAGE,
    DEFAULT_SECOND_ACTOR_BONUS_SHIELD, Element, GemKind, LoadoutCard, LoadoutCardEffect,
    PassiveEffect, PassiveSkillConfig, PetConfig, RageSkillConfig, Side, StatusInstance,
};
use serde::{Deserialize, Serialize};

const MIN_PET_COUNT: usize = 15;
const PETS_PER_LINE: usize = 3;
const PHASE1_PET_IDS: [&str; 2] = ["pyreclaw", "tidelume"];
const ALL_ELEMENTS: [Element; 5] = [
    Element::Metal,
    Element::Wood,
    Element::Water,
    Element::Fire,
    Element::Earth,
];

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PetTier {
    Basic,
    S,
    Mega,
}

impl PetTier {
    pub const ALL: [Self; 3] = [Self::Basic, Self::S, Self::Mega];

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

impl PetCatalogEntry {
    pub fn to_pet_config(&self) -> PetConfig {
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
    pub pet_tier: PetTier,
    pub description: String,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
}

impl CardCatalogEntry {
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

#[derive(Clone, Debug)]
pub struct Catalog {
    pub pets: Vec<PetCatalogEntry>,
    pub cards: Vec<CardCatalogEntry>,
    pub passives: Vec<PassiveCatalogEntry>,
    pub rage_skills: Vec<RageSkillCatalogEntry>,
    pub loadouts: Vec<LoadoutCatalogEntry>,
    pets_by_id: HashMap<String, usize>,
    cards_by_id: HashMap<String, usize>,
    passives_by_id: HashMap<String, usize>,
    rage_skills_by_id: HashMap<String, usize>,
    loadouts_by_pet: HashMap<String, usize>,
}

#[derive(Debug, Clone, Eq, PartialEq)]
pub struct CatalogError(pub String);

impl fmt::Display for CatalogError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for CatalogError {}

pub fn default_catalog_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/pokiwar-catalog/data")
}

impl Catalog {
    pub fn load_from_dir(dir: &Path) -> Result<Self, CatalogError> {
        let read_json = |file: &str| {
            let path = dir.join(file);
            fs::read_to_string(&path)
                .map_err(|err| CatalogError(format!("failed to read {}: {err}", path.display())))
        };

        let pets_file: PetsFile = serde_json::from_str(&read_json("pets.json")?)
            .map_err(|err| CatalogError(format!("invalid pets.json: {err}")))?;
        let cards_file: CardsFile = serde_json::from_str(&read_json("cards.json")?)
            .map_err(|err| CatalogError(format!("invalid cards.json: {err}")))?;
        let skills_file: SkillsFile = serde_json::from_str(&read_json("skills.json")?)
            .map_err(|err| CatalogError(format!("invalid skills.json: {err}")))?;
        let loadouts_file: LoadoutsFile = serde_json::from_str(&read_json("loadouts.json")?)
            .map_err(|err| CatalogError(format!("invalid loadouts.json: {err}")))?;

        Self::from_parts(pets_file, cards_file, skills_file, loadouts_file)
    }

    pub fn from_parts(
        pets_file: PetsFile,
        cards_file: CardsFile,
        skills_file: SkillsFile,
        loadouts_file: LoadoutsFile,
    ) -> Result<Self, CatalogError> {
        let mut errors = Vec::new();

        if cards_file.schema_version != 1 {
            errors.push("cards.json must have schema_version === 1".to_string());
        }
        let expected_ultimate_cards = pets_file
            .pets
            .iter()
            .filter(|pet| pet.tier != PetTier::Basic)
            .count();
        if cards_file.cards.len() != expected_ultimate_cards {
            errors.push(format!(
                "cards.json must contain exactly {expected_ultimate_cards} ultimate cards, got {}",
                cards_file.cards.len()
            ));
        }
        if skills_file.schema_version != 1 {
            errors.push("skills.json must have schema_version === 1".to_string());
        }
        if pets_file.schema_version != 1 {
            errors.push("pets.json must have schema_version === 1".to_string());
        }
        if loadouts_file.schema_version != 2 {
            errors.push("loadouts.json must have schema_version === 2".to_string());
        }

        let mut cards_by_id = HashMap::new();
        for (idx, card) in cards_file.cards.iter().enumerate() {
            validate_card(idx, card, &mut cards_by_id, &mut errors);
        }

        let mut passives_by_id = HashMap::new();
        for (idx, passive) in skills_file.passives.iter().enumerate() {
            validate_passive(idx, passive, &mut passives_by_id, &mut errors);
        }

        let mut rage_skills_by_id = HashMap::new();
        for (idx, skill) in skills_file.rage_skills.iter().enumerate() {
            validate_rage_skill(idx, skill, &mut rage_skills_by_id, &mut errors);
        }

        if pets_file.pets.len() < MIN_PET_COUNT || pets_file.pets.len() % PETS_PER_LINE != 0 {
            errors.push(format!(
                "pets.json must contain at least {MIN_PET_COUNT} pets and a multiple of {PETS_PER_LINE}, got {}",
                pets_file.pets.len()
            ));
        }

        let mut pets_by_id = HashMap::new();
        for (idx, pet) in pets_file.pets.iter().enumerate() {
            validate_pet(idx, pet, &mut pets_by_id, &mut errors);
        }
        for required in PHASE1_PET_IDS {
            if !pets_by_id.contains_key(required) {
                errors.push(format!("missing required Phase 1 pet: {required}"));
            }
        }

        for pet in &pets_file.pets {
            let mut visited = HashSet::from([pet.id.as_str()]);
            let mut cursor = pet.evolves_from.as_deref();
            while let Some(parent_id) = cursor {
                if !visited.insert(parent_id) {
                    errors.push(format!(
                        "evolution cycle detected involving pet \"{}\" -> \"{parent_id}\"",
                        pet.id
                    ));
                    break;
                }
                let Some(&parent_idx) = pets_by_id.get(parent_id) else {
                    errors.push(format!(
                        "pet \"{}\" references missing evolves_from \"{parent_id}\"",
                        pet.id
                    ));
                    break;
                };
                cursor = pets_file.pets[parent_idx].evolves_from.as_deref();
            }
        }

        for element in ALL_ELEMENTS {
            let lines: HashSet<&str> = pets_file
                .pets
                .iter()
                .filter(|pet| pet.element == element)
                .map(|pet| pet.evolution_line.as_str())
                .collect();
            if lines.is_empty() {
                errors.push(format!(
                    "element {element:?} must have at least 1 evolution_line"
                ));
            }
        }

        let mut pets_by_line: BTreeMap<&str, Vec<&PetCatalogEntry>> = BTreeMap::new();
        for pet in &pets_file.pets {
            pets_by_line
                .entry(pet.evolution_line.as_str())
                .or_default()
                .push(pet);
        }

        for (line, in_line) in pets_by_line {
            let first_element = in_line[0].element;
            if in_line.iter().any(|pet| pet.element != first_element) {
                errors.push(format!(
                    "evolution line \"{line}\" is shared across multiple elements"
                ));
                continue;
            }
            if in_line.len() != PETS_PER_LINE {
                errors.push(format!(
                    "evolution line \"{line}\" must have {PETS_PER_LINE} pets, got {}",
                    in_line.len()
                ));
                continue;
            }

            let by_tier = |tier: PetTier| -> Option<&PetCatalogEntry> {
                let matches: Vec<&PetCatalogEntry> = in_line
                    .iter()
                    .copied()
                    .filter(|pet| pet.tier == tier)
                    .collect();
                (matches.len() == 1).then(|| matches[0])
            };

            let (Some(basic), Some(stage_s), Some(mega)) = (
                by_tier(PetTier::Basic),
                by_tier(PetTier::S),
                by_tier(PetTier::Mega),
            ) else {
                errors.push(format!(
                    "evolution line \"{line}\" must contain one pet each of basic, s, and mega"
                ));
                continue;
            };

            if basic.evolves_from.is_some() {
                errors.push(format!(
                    "basic pet \"{}\" must have evolves_from = null",
                    basic.id
                ));
            }
            if stage_s.evolves_from.as_deref() != Some(basic.id.as_str()) {
                errors.push(format!(
                    "s pet \"{}\" must evolve from \"{}\"",
                    stage_s.id, basic.id
                ));
            }
            if mega.evolves_from.as_deref() != Some(stage_s.id.as_str()) {
                errors.push(format!(
                    "mega pet \"{}\" must evolve from \"{}\"",
                    mega.id, stage_s.id
                ));
            }

            for (label, a, b, c) in [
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
                if !(a < b && b < c) {
                    errors.push(format!(
                        "stat \"{label}\" must strictly increase across \"{line}\" ({a}, {b}, {c})"
                    ));
                }
            }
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
                    errors.push(format!(
                        "duplicate loadout for pet_id \"{}\"",
                        loadout.pet_id
                    ));
                }
                match pets_by_id.get(&loadout.pet_id) {
                    Some(&pet_idx) => {
                        let pet = &pets_file.pets[pet_idx];
                        if pet.element != loadout.element {
                            errors.push(format!(
                                "loadouts[{idx}] element mismatch for pet \"{}\"",
                                pet.id
                            ));
                        }
                        Some(pet)
                    }
                    None => {
                        errors.push(format!(
                            "loadouts[{idx}].pet_id references unknown pet \"{}\"",
                            loadout.pet_id
                        ));
                        None
                    }
                }
            };

            if !passives_by_id.contains_key(&loadout.passive_id) {
                errors.push(format!(
                    "loadouts[{idx}] references unknown passive \"{}\"",
                    loadout.passive_id
                ));
            }
            if !rage_skills_by_id.contains_key(&loadout.rage_skill_id) {
                errors.push(format!(
                    "loadouts[{idx}] references unknown rage_skill \"{}\"",
                    loadout.rage_skill_id
                ));
            }

            if let Some(pet) = pet {
                match (pet.tier, &loadout.ultimate_card_id) {
                    (PetTier::Basic, Some(card_id)) => {
                        errors.push(format!(
                            "basic pet \"{}\" must have ultimate_card_id = null, got \"{card_id}\"",
                            pet.id
                        ));
                    }
                    (PetTier::Basic, None) => {}
                    (tier, None) => {
                        errors.push(format!(
                            "tier {} pet \"{}\" requires an ultimate_card_id",
                            tier.as_str(),
                            pet.id
                        ));
                    }
                    (tier, Some(card_id)) => {
                        if !seen_ultimates.insert(card_id.as_str()) {
                            errors.push(format!("duplicate ultimate_card_id \"{card_id}\""));
                        }
                        match cards_by_id.get(card_id) {
                            Some(&c_idx) => {
                                let card = &cards_file.cards[c_idx];
                                if card.pet_tier != tier {
                                    errors.push(format!(
                                        "card \"{card_id}\" pet_tier mismatch with pet \"{}\"",
                                        pet.id
                                    ));
                                }
                            }
                            None => errors.push(format!(
                                "loadouts[{idx}] references unknown ultimate_card_id \"{card_id}\""
                            )),
                        }
                    }
                }
            }
        }

        for pet in &pets_file.pets {
            if !loadouts_by_pet.contains_key(&pet.id) {
                errors.push(format!("missing loadout for pet \"{}\"", pet.id));
            }
        }

        if !errors.is_empty() {
            return Err(CatalogError(errors.join("; ")));
        }

        Ok(Self {
            pets: pets_file.pets,
            cards: cards_file.cards,
            passives: skills_file.passives,
            rage_skills: skills_file.rage_skills,
            loadouts: loadouts_file.loadouts,
            pets_by_id,
            cards_by_id,
            passives_by_id,
            rage_skills_by_id,
            loadouts_by_pet,
        })
    }

    pub fn pets_in_tier(&self, tier: PetTier) -> Vec<&PetCatalogEntry> {
        self.pets.iter().filter(|pet| pet.tier == tier).collect()
    }

    pub fn card_by_id(&self, id: &str) -> Option<&CardCatalogEntry> {
        self.cards_by_id.get(id).map(|&idx| &self.cards[idx])
    }

    pub fn loadout_for_pet(&self, pet_id: &str) -> Result<&LoadoutCatalogEntry, CatalogError> {
        let idx = *self
            .loadouts_by_pet
            .get(pet_id)
            .ok_or_else(|| CatalogError(format!("missing loadout for pet \"{pet_id}\"")))?;
        Ok(&self.loadouts[idx])
    }

    pub fn ultimate_card_for_pet(&self, pet_id: &str) -> Result<Option<LoadoutCard>, CatalogError> {
        let loadout = self.loadout_for_pet(pet_id)?;
        loadout
            .ultimate_card_id
            .as_ref()
            .map(|id| {
                self.card_by_id(id)
                    .map(CardCatalogEntry::to_loadout_card)
                    .ok_or_else(|| CatalogError(format!("unknown card \"{id}\"")))
            })
            .transpose()
    }

    pub fn rage_skill_for_pet(&self, pet_id: &str) -> Result<RageSkillConfig, CatalogError> {
        let loadout = self.loadout_for_pet(pet_id)?;
        let idx = *self
            .rage_skills_by_id
            .get(&loadout.rage_skill_id)
            .ok_or_else(|| {
                CatalogError(format!("unknown rage_skill \"{}\"", loadout.rage_skill_id))
            })?;
        Ok(self.rage_skills[idx].to_rage_skill_config())
    }

    pub fn passive_for_pet(&self, pet_id: &str) -> Result<PassiveSkillConfig, CatalogError> {
        let loadout = self.loadout_for_pet(pet_id)?;
        let idx = *self
            .passives_by_id
            .get(&loadout.passive_id)
            .ok_or_else(|| CatalogError(format!("unknown passive \"{}\"", loadout.passive_id)))?;
        Ok(self.passives[idx].to_passive_config())
    }

    pub fn tier_for_rage_skill(&self, skill_id: &str) -> Option<PetTier> {
        let loadout = self
            .loadouts
            .iter()
            .find(|entry| entry.rage_skill_id == skill_id)?;
        let &pet_idx = self.pets_by_id.get(&loadout.pet_id)?;
        Some(self.pets[pet_idx].tier)
    }

    pub fn build_duel_config(
        &self,
        player_pet_id: &str,
        opponent_pet_id: &str,
        first_actor: Side,
    ) -> Result<CombatConfig, CatalogError> {
        let player = self
            .pets_by_id
            .get(player_pet_id)
            .map(|&idx| &self.pets[idx])
            .ok_or_else(|| CatalogError(format!("unknown pet \"{player_pet_id}\"")))?;
        let opponent = self
            .pets_by_id
            .get(opponent_pet_id)
            .map(|&idx| &self.pets[idx])
            .ok_or_else(|| CatalogError(format!("unknown pet \"{opponent_pet_id}\"")))?;

        let mut config = CombatConfig::phase1_fixture();
        config.pets = [player.to_pet_config(), opponent.to_pet_config()];
        config.side_loadouts = None;
        config.side_ultimate_cards = Some([
            self.ultimate_card_for_pet(player_pet_id)?,
            self.ultimate_card_for_pet(opponent_pet_id)?,
        ]);
        config.side_rage_skills = Some([
            Some(self.rage_skill_for_pet(player_pet_id)?),
            Some(self.rage_skill_for_pet(opponent_pet_id)?),
        ]);
        config.side_passives = Some([
            Some(self.passive_for_pet(player_pet_id)?),
            Some(self.passive_for_pet(opponent_pet_id)?),
        ]);
        config.first_actor_override = Some(first_actor);
        config.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
        config.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
        config.second_actor_bonus_rage = DEFAULT_SECOND_ACTOR_BONUS_RAGE;
        Ok(config)
    }
}

fn validate_status(label: &str, status: StatusInstance, errors: &mut Vec<String>) {
    if status.magnitude_pm == 0 {
        errors.push(format!("{label}.magnitude_pm must be > 0"));
    }
    if status.remaining_turns == 0 {
        errors.push(format!("{label}.remaining_turns must be > 0"));
    }
}

fn validate_effect(label: &str, effect: LoadoutCardEffect, errors: &mut Vec<String>) {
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

fn validate_card(
    idx: usize,
    card: &CardCatalogEntry,
    cards_by_id: &mut HashMap<String, usize>,
    errors: &mut Vec<String>,
) {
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
    if card.cost.rage != 0 {
        errors.push(format!("cards[{idx}].cost.rage must be 0"));
    }
    if card.cost.mana == 0 {
        errors.push(format!("cards[{idx}].cost.mana must be >= 1"));
    }
    if card.cooldown == 0 {
        errors.push(format!("cards[{idx}].cooldown must be >= 1"));
    }
    validate_effect(&format!("cards[{idx}].effect"), card.effect, errors);
}

fn validate_passive(
    idx: usize,
    passive: &PassiveCatalogEntry,
    passives_by_id: &mut HashMap<String, usize>,
    errors: &mut Vec<String>,
) {
    if passive.id.trim().is_empty() {
        errors.push(format!("passives[{idx}].id must be non-empty"));
    } else if passives_by_id.insert(passive.id.clone(), idx).is_some() {
        errors.push(format!("duplicate passive id: {}", passive.id));
    }
    if passive.name.trim().is_empty() {
        errors.push(format!("passives[{idx}].name must be non-empty"));
    }
    match passive.effect {
        PassiveEffect::DamageMitigation { reduction_pm } if reduction_pm > 500 => {
            errors.push(format!(
                "passives[{idx}].effect.reduction_pm must be <= 500"
            ));
        }
        PassiveEffect::OnElementalHitStatus { status } => {
            validate_status(&format!("passives[{idx}].effect.status"), status, errors);
        }
        _ => {}
    }
}

fn validate_rage_skill(
    idx: usize,
    skill: &RageSkillCatalogEntry,
    rage_skills_by_id: &mut HashMap<String, usize>,
    errors: &mut Vec<String>,
) {
    if skill.id.trim().is_empty() {
        errors.push(format!("rage_skills[{idx}].id must be non-empty"));
    } else if rage_skills_by_id.insert(skill.id.clone(), idx).is_some() {
        errors.push(format!("duplicate rage_skill id: {}", skill.id));
    }
    if skill.name.trim().is_empty() {
        errors.push(format!("rage_skills[{idx}].name must be non-empty"));
    }
    if skill.rage_cost == 0 {
        errors.push(format!("rage_skills[{idx}].rage_cost must be >= 1"));
    }
    validate_effect(&format!("rage_skills[{idx}].effect"), skill.effect, errors);
}

fn validate_pet(
    idx: usize,
    pet: &PetCatalogEntry,
    pets_by_id: &mut HashMap<String, usize>,
    errors: &mut Vec<String>,
) {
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
    if pet.max_hp == 0 || pet.atk == 0 || pet.def == 0 || pet.speed == 0 || pet.max_shield == 0 {
        errors.push(format!("pets[{idx}] combat stats must be > 0"));
    }
    if pet.max_shield > i32::MAX as u32 {
        errors.push(format!("pets[{idx}].max_shield exceeds i32::MAX"));
    }
    if pet.max_mana == 0 || pet.max_rage == 0 || pet.max_elemental_charge == 0 {
        errors.push(format!("pets[{idx}] resource caps must be > 0"));
    }
}
