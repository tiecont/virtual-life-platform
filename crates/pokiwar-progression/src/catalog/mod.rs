pub mod types;
mod validation;

use std::{
    collections::{BTreeMap, HashMap},
    fs,
    path::{Path, PathBuf},
};

use pokiwar_combat_core::{
    CombatConfig, LoadoutCard, PassiveSkillConfig, PetConfig, RageSkillConfig, Side,
};

pub use self::types::{
    ALL_ELEMENTS, CampaignRegion, CampaignStage, CampaignsFile, CaptureOrbConfig,
    CaptureOrbDropEntry, CaptureOrbRewards, CardCatalogEntry, CardsFile, DuplicateShardConversion,
    ElementStoneReward, EvolutionRecipe, LiveCatalogBundle, LoadoutCatalogEntry, LoadoutsFile,
    OrbRewardKind, PassiveCatalogEntry, PetCatalogEntry, PetLevelEntry, PetTier, PetsFile,
    ProgressionFile, RageSkillCatalogEntry, RigArchetype, SkillsFile, StageKind, StageRewards,
    element_name, scale_stat_pm,
};
use self::validation::{
    validate_campaigns, validate_cards, validate_loadouts, validate_pets, validate_progression,
    validate_skills,
};
use crate::error::ProgressionError;

/// Validated, fail-closed Pokiwar catalog bundle shared by progression, runtime, WASM, and balance-sim.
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

    /// Validates pre-deserialized 6-file catalog parts into an indexed [`ProgressionCatalog`].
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

        let pets_by_tier = index_pets_by_tier(&pets_file.pets);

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

    /// Validates the 4 combat catalog files without requiring campaign or progression files.
    pub fn from_combat_parts(
        pets_file: PetsFile,
        cards_file: CardsFile,
        skills_file: SkillsFile,
        loadouts_file: LoadoutsFile,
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
        if !errors.is_empty() {
            return Err(ProgressionError::CatalogInvalid(errors));
        }

        let pets_by_tier = index_pets_by_tier(&pets_file.pets);
        Ok(Self {
            pets: pets_file.pets,
            cards: cards_file.cards,
            passives: skills_file.passives,
            rage_skills: skills_file.rage_skills,
            loadouts: loadouts_file.loadouts,
            regions: Vec::new(),
            stages: Vec::new(),
            progression: ProgressionFile {
                schema_version: 1,
                max_level: 30,
                levels: Vec::new(),
                evolutions: Vec::new(),
                duplicate_shard_conversion: DuplicateShardConversion {
                    basic: 10,
                    s: 25,
                    mega: 60,
                },
                capture_orbs: Vec::new(),
            },
            pets_by_id,
            cards_by_id,
            passives_by_id,
            rage_skills_by_id,
            loadouts_by_pet,
            regions_by_id: HashMap::new(),
            stages_by_id: HashMap::new(),
            next_evolution_by_id,
            pets_by_tier,
            orbs_by_tier: BTreeMap::new(),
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

    /// Returns tier pets in `pets.json` declaration order for deterministic balance-sim pairing.
    #[must_use]
    pub fn pets_in_tier_order(&self, tier: PetTier) -> Vec<&PetCatalogEntry> {
        self.pets.iter().filter(|pet| pet.tier == tier).collect()
    }

    #[must_use]
    pub fn tier_for_rage_skill(&self, skill_id: &str) -> Option<PetTier> {
        let loadout = self
            .loadouts
            .iter()
            .find(|entry| entry.rage_skill_id == skill_id)?;
        self.pet(&loadout.pet_id).map(|pet| pet.tier)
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
                    "catalog has no basic-tier starter pet".to_string(),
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

    /// Builds a base-stat level-1 4-layer [`CombatConfig`] for headless balance simulation.
    pub fn build_base_duel_config(
        &self,
        player_pet_id: &str,
        opponent_pet_id: &str,
        first_actor: Side,
    ) -> Result<CombatConfig, ProgressionError> {
        let player = self
            .pet(player_pet_id)
            .ok_or_else(|| ProgressionError::PetNotFound(player_pet_id.to_string()))?;
        let opponent = self
            .pet(opponent_pet_id)
            .ok_or_else(|| ProgressionError::PetNotFound(opponent_pet_id.to_string()))?;

        Ok(CombatConfig::from_four_layer(
            60,
            player.to_base_pet_config(),
            opponent.to_base_pet_config(),
            [
                Some(self.passive_for_pet(player_pet_id)?),
                Some(self.passive_for_pet(opponent_pet_id)?),
            ],
            [
                Some(self.rage_skill_for_pet(player_pet_id)?),
                Some(self.rage_skill_for_pet(opponent_pet_id)?),
            ],
            [
                self.ultimate_card_for_pet(player_pet_id)?,
                self.ultimate_card_for_pet(opponent_pet_id)?,
            ],
            Some(first_actor),
        ))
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

fn index_pets_by_tier(pets: &[PetCatalogEntry]) -> BTreeMap<PetTier, Vec<usize>> {
    let mut pets_by_tier: BTreeMap<PetTier, Vec<usize>> = BTreeMap::new();
    for (idx, pet) in pets.iter().enumerate() {
        pets_by_tier.entry(pet.tier).or_default().push(idx);
    }
    for indices in pets_by_tier.values_mut() {
        indices.sort_by(|&a, &b| pets[a].id.cmp(&pets[b].id));
    }
    pets_by_tier
}
