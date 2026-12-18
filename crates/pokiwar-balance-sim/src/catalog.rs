use std::{fmt, ops::Deref, path::Path};

use pokiwar_combat_core::{CombatConfig, Side};
pub use pokiwar_progression::{
    CardCatalogEntry, CardsFile, LoadoutCatalogEntry, LoadoutsFile, PassiveCatalogEntry,
    PetCatalogEntry, PetRank, PetsFile, ProgressionCatalog, RageSkillCatalogEntry, RigArchetype,
    SkillsFile, default_catalog_dir,
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CatalogError(pub String);

impl fmt::Display for CatalogError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for CatalogError {}

/// Thin balance-simulator facade backed directly by [`ProgressionCatalog`] (SSOT).
#[derive(Clone, Debug)]
pub struct Catalog(pub ProgressionCatalog);

impl Deref for Catalog {
    type Target = ProgressionCatalog;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl Catalog {
    pub fn load_from_dir(dir: &Path) -> Result<Self, CatalogError> {
        ProgressionCatalog::load_from_dir(dir)
            .map(Self)
            .map_err(|err| CatalogError(err.to_string()))
    }

    pub fn from_parts(
        pets_file: PetsFile,
        cards_file: CardsFile,
        skills_file: SkillsFile,
        loadouts_file: LoadoutsFile,
    ) -> Result<Self, CatalogError> {
        ProgressionCatalog::from_combat_parts(pets_file, cards_file, skills_file, loadouts_file)
            .map(Self)
            .map_err(|err| CatalogError(err.to_string()))
    }

    #[must_use]
    pub fn pets_in_cohort(&self, rank: PetRank, form: u8) -> Vec<&PetCatalogEntry> {
        self.0.pets_in_rank_form_order(rank, form)
    }

    pub fn build_duel_config(
        &self,
        player_pet_id: &str,
        opponent_pet_id: &str,
        first_actor: Side,
    ) -> Result<CombatConfig, CatalogError> {
        self.0
            .build_base_duel_config(player_pet_id, opponent_pet_id, first_actor)
            .map_err(|err| CatalogError(err.to_string()))
    }
}
