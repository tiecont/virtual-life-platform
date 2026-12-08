use std::{
    collections::{HashMap, HashSet},
    fmt, fs,
    path::{Path, PathBuf},
};

use pokiwar_combat_core::{
    CombatConfig, Cost, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_SHIELD,
    Element, LoadoutCard, LoadoutCardEffect, PetConfig, Side, StatusInstance,
};
use serde::{Deserialize, Serialize};

const EXPECTED_PET_COUNT: usize = 15;
const EXPECTED_PETS_PER_ELEMENT: usize = 3;
const PHASE1_PET_IDS: [&str; 2] = ["pyreclaw", "tidelume"];
const PHASE1_CARD_IDS: [&str; 4] = ["crimson_nova", "aegis_ward", "siphon_fang", "prism_shift"];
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

#[derive(Clone, Debug)]
pub struct Catalog {
    pub pets: Vec<PetCatalogEntry>,
    pub cards: Vec<CardCatalogEntry>,
    pub loadouts: Vec<LoadoutCatalogEntry>,
    pets_by_id: HashMap<String, usize>,
    cards_by_id: HashMap<String, usize>,
    loadouts_by_line: HashMap<String, usize>,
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
        let loadouts_file: LoadoutsFile = serde_json::from_str(&read_json("loadouts.json")?)
            .map_err(|err| CatalogError(format!("invalid loadouts.json: {err}")))?;

        Self::from_parts(pets_file, cards_file, loadouts_file)
    }

    pub fn from_parts(
        pets_file: PetsFile,
        cards_file: CardsFile,
        loadouts_file: LoadoutsFile,
    ) -> Result<Self, CatalogError> {
        let mut errors = Vec::new();

        if cards_file.schema_version != 1 {
            errors.push("cards.json must have schema_version === 1".to_string());
        }
        if pets_file.schema_version != 1 {
            errors.push("pets.json must have schema_version === 1".to_string());
        }
        if loadouts_file.schema_version != 1 {
            errors.push("loadouts.json must have schema_version === 1".to_string());
        }

        let mut cards_by_id = HashMap::new();
        for (idx, card) in cards_file.cards.iter().enumerate() {
            validate_card(idx, card, &mut cards_by_id, &mut errors);
        }
        for required in PHASE1_CARD_IDS {
            if !cards_by_id.contains_key(required) {
                errors.push(format!("missing required Phase 1 card: {required}"));
            }
        }

        if pets_file.pets.len() != EXPECTED_PET_COUNT {
            errors.push(format!(
                "pets.json must contain exactly {EXPECTED_PET_COUNT} pets, got {}",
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

        // Cycle & parent validation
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

        let mut line_to_element = HashMap::new();
        for element in ALL_ELEMENTS {
            let in_element: Vec<&PetCatalogEntry> = pets_file
                .pets
                .iter()
                .filter(|pet| pet.element == element)
                .collect();
            if in_element.len() != EXPECTED_PETS_PER_ELEMENT {
                errors.push(format!(
                    "element {element:?} must have {EXPECTED_PETS_PER_ELEMENT} pets, got {}",
                    in_element.len()
                ));
                continue;
            }
            let lines: HashSet<&str> = in_element
                .iter()
                .map(|pet| pet.evolution_line.as_str())
                .collect();
            if lines.len() != 1 {
                errors.push(format!(
                    "element {element:?} must share 1 evolution_line, got {}",
                    lines.len()
                ));
                continue;
            }
            let line = *lines.iter().next().expect("checked len == 1");
            if line_to_element.insert(line.to_string(), element).is_some() {
                errors.push(format!(
                    "evolution line \"{line}\" is shared across multiple elements"
                ));
            }

            let by_tier = |tier: PetTier| -> Option<&PetCatalogEntry> {
                let matches: Vec<&PetCatalogEntry> = in_element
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
                    "element {element:?} must contain one pet each of basic, s, and mega"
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

        let mut loadouts_by_line = HashMap::new();
        let mut seen_elements = Vec::new();
        for (idx, loadout) in loadouts_file.loadouts.iter().enumerate() {
            if loadout.evolution_line.trim().is_empty() {
                errors.push(format!("loadouts[{idx}].evolution_line must be non-empty"));
            } else if loadouts_by_line
                .insert(loadout.evolution_line.clone(), idx)
                .is_some()
            {
                errors.push(format!(
                    "duplicate loadout for evolution_line \"{}\"",
                    loadout.evolution_line
                ));
            }
            if seen_elements.contains(&loadout.element) {
                errors.push(format!(
                    "duplicate loadout for element {:?}",
                    loadout.element
                ));
            } else {
                seen_elements.push(loadout.element);
            }
            if let Some(&expected_el) = line_to_element.get(&loadout.evolution_line)
                && expected_el != loadout.element
            {
                errors.push(format!(
                    "loadout \"{}\" element mismatch",
                    loadout.evolution_line
                ));
            }
            if loadout.card_ids.len() != 4 {
                errors.push(format!(
                    "loadouts[{idx}].card_ids must have exactly 4 cards, got {}",
                    loadout.card_ids.len()
                ));
            } else {
                let mut uniq = HashSet::new();
                for card_id in &loadout.card_ids {
                    if !uniq.insert(card_id.as_str()) {
                        errors.push(format!(
                            "loadouts[{idx}].card_ids contains duplicate \"{card_id}\""
                        ));
                    }
                    if !cards_by_id.contains_key(card_id) {
                        errors.push(format!(
                            "loadouts[{idx}].card_ids references unknown card \"{card_id}\""
                        ));
                    }
                }
            }
        }

        for line in line_to_element.keys() {
            if !loadouts_by_line.contains_key(line) {
                errors.push(format!("missing loadout for evolution_line \"{line}\""));
            }
        }

        if !errors.is_empty() {
            return Err(CatalogError(errors.join("; ")));
        }

        Ok(Self {
            pets: pets_file.pets,
            cards: cards_file.cards,
            loadouts: loadouts_file.loadouts,
            pets_by_id,
            cards_by_id,
            loadouts_by_line,
        })
    }

    pub fn pets_in_tier(&self, tier: PetTier) -> Vec<&PetCatalogEntry> {
        self.pets.iter().filter(|pet| pet.tier == tier).collect()
    }

    pub fn card_by_id(&self, id: &str) -> Option<&CardCatalogEntry> {
        self.cards_by_id.get(id).map(|&idx| &self.cards[idx])
    }

    pub fn loadout_for_pet(&self, pet: &PetCatalogEntry) -> Result<[LoadoutCard; 4], CatalogError> {
        let idx = *self
            .loadouts_by_line
            .get(&pet.evolution_line)
            .ok_or_else(|| {
                CatalogError(format!(
                    "missing loadout for evolution line \"{}\"",
                    pet.evolution_line
                ))
            })?;
        let card_ids = &self.loadouts[idx].card_ids;
        let resolve = |slot: usize| -> Result<LoadoutCard, CatalogError> {
            let id = card_ids
                .get(slot)
                .ok_or_else(|| CatalogError("loadout must have 4 cards".to_string()))?;
            self.card_by_id(id)
                .map(CardCatalogEntry::to_loadout_card)
                .ok_or_else(|| CatalogError(format!("unknown card \"{id}\"")))
        };
        Ok([resolve(0)?, resolve(1)?, resolve(2)?, resolve(3)?])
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
        config.side_loadouts = Some([
            self.loadout_for_pet(player)?,
            self.loadout_for_pet(opponent)?,
        ]);
        config.first_actor_override = Some(first_actor);
        config.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
        config.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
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
