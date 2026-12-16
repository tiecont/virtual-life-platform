//! Pure, deterministic PvE campaign, nurturing, evolution, and Capture Orb engine for Pokiwar.
#![forbid(unsafe_code)]

pub mod blueprint;
pub mod catalog;
pub mod engine;
pub mod error;
pub mod model;
pub mod quests;
pub mod rng;

pub use blueprint::{
    BlueprintCatalogOverlay, load_validated_local_pet_blueprints, merge_blueprints_into_catalog,
};
pub use catalog::{
    CampaignRegion, CampaignStage, CampaignsFile, CaptureOrbConfig, CaptureOrbDropEntry,
    CaptureOrbRewards, CardCatalogEntry, CardsFile, DuplicateShardConversion, ElementStoneReward,
    EvolutionRecipe, LiveCatalogBundle, LoadoutCatalogEntry, LoadoutsFile, OrbRewardKind,
    PassiveCatalogEntry, PetCatalogEntry, PetLevelEntry, PetTier, PetsFile, ProgressionCatalog,
    ProgressionFile, RageSkillCatalogEntry, RigArchetype, SkillsFile, StageKind, StageRewards,
    default_catalog_dir, element_name,
};
pub use engine::{
    MAX_CARD_LEVEL, build_pve_match_config, craft_card, equip_card, evolve_pet, is_stage_unlocked,
    level_up_pet, open_capture_orb, open_capture_orbs_batch, record_stage_victory,
    resolve_pet_combat_unit, scale_card_for_level, unequip_card, update_squads, upgrade_card,
};
pub use error::ProgressionError;
pub use model::{
    ActivityCounters, BatchOrbOpenOutcome, CaptureOrbInventory, CardCraftOutcome, CardEquipOutcome,
    CardUpgradeOutcome, ElementStoneInventory, EvolutionOutcome, LevelUpOutcome, OrbOpenOutcome,
    OrbRewardOutcome, OwnedCard, OwnedPet, PetGrantOutcome, PlayerProfile, PlayerSquads,
    SquadUpdateOutcome, StageProgress, StageWinOutcome,
};
pub use quests::{
    QuestClaimOutcome, QuestScope, QuestStatus, claim_quest, list_quest_statuses,
    record_nurture_activity, record_orb_open_activity, record_pve_win_activity,
    record_pvp_match_activity, sync_activity_buckets,
};
pub use rng::SplitMix64;

#[cfg(test)]
mod tests;
