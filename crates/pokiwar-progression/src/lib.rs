//! Pure, deterministic PvE campaign, nurturing, evolution, and Capture Orb engine for Pokiwar.
#![forbid(unsafe_code)]

pub mod catalog;
pub mod engine;
pub mod error;
pub mod model;
pub mod rng;

pub use catalog::{
    CampaignRegion, CampaignStage, CampaignsFile, CaptureOrbConfig, CaptureOrbDropEntry,
    CaptureOrbRewards, CardCatalogEntry, CardsFile, DuplicateShardConversion, ElementStoneReward,
    EvolutionRecipe, LoadoutCatalogEntry, LoadoutsFile, OrbRewardKind, PassiveCatalogEntry,
    PetCatalogEntry, PetLevelEntry, PetTier, PetsFile, ProgressionCatalog, ProgressionFile,
    RageSkillCatalogEntry, RigArchetype, SkillsFile, StageKind, StageRewards, default_catalog_dir,
    element_name,
};
pub use engine::{
    build_pve_match_config, evolve_pet, is_stage_unlocked, level_up_pet, open_capture_orb,
    record_stage_victory,
};
pub use error::ProgressionError;
pub use model::{
    CaptureOrbInventory, ElementStoneInventory, EvolutionOutcome, LevelUpOutcome, OrbOpenOutcome,
    OrbRewardOutcome, OwnedPet, PetGrantOutcome, PlayerProfile, StageProgress, StageWinOutcome,
};
pub use rng::SplitMix64;

#[cfg(test)]
mod tests;
