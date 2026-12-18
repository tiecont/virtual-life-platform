//! Pure, deterministic PvE campaign, nurturing, evolution, and Capture Orb engine for Pokiwar.
#![forbid(unsafe_code)]

pub mod blueprint;
pub mod catalog;
pub mod engine;
pub mod error;
pub mod gacha;
pub mod merit;
pub mod model;
pub mod quests;
pub mod rng;
pub mod runes;
pub mod sanctuary;
pub mod shop;
pub mod tower;
pub mod world_boss;

pub use blueprint::{
    BlueprintCatalogOverlay, load_validated_local_pet_blueprints, merge_blueprints_into_catalog,
};
pub use catalog::{
    CampaignRegion, CampaignStage, CampaignsFile, CaptureOrbConfig, CaptureOrbDropEntry,
    CaptureOrbRewards, CardCatalogEntry, CardsFile, DuplicateShardConversion, ElementStoneReward,
    EvolutionRecipe, LiveCatalogBundle, LoadoutCatalogEntry, LoadoutsFile, OrbRewardKind,
    PassiveCatalogEntry, PetCatalogEntry, PetLevelEntry, PetRank, PetsFile, ProgressionCatalog,
    ProgressionFile, RageSkillCatalogEntry, RigArchetype, SkillsFile, StageKind, StageRewards,
    default_catalog_dir, element_name,
};
pub use engine::{
    MAX_CARD_LEVEL, build_pve_match_config, craft_card, equip_card, evolve_pet, is_stage_unlocked,
    level_up_pet, open_capture_orb, open_capture_orbs_batch, record_stage_victory,
    resolve_pet_combat_unit, scale_card_for_level, unequip_card, update_squads, upgrade_card,
};
pub use error::ProgressionError;
pub use gacha::{
    BannerCurrency, BannerInfo, BannerPullItem, BannerPullOutcome, FRIENDSHIP_HARD_PITY,
    HARD_PITY_LIMIT, MAX_PULL_HISTORY, NEWBIE_HARD_PITY, SOFT_PITY_START, SPARK_EXCHANGE_COST,
    SparkRedeemOutcome, list_banners, pull_banner, redeem_banner_spark, set_banner_wishlist,
};
pub use merit::{
    AccountMeritSummary, BossMeritSuppression, PetMeritBreakdown, compute_account_merit,
    compute_pet_merit, count_completed_evolution_lines,
};
pub use model::{
    ActivityCounters, BannerPityState, BatchOrbOpenOutcome, CaptureOrbInventory, CardCraftOutcome,
    CardEquipOutcome, CardUpgradeOutcome, ElementStoneInventory, EvolutionOutcome, ExpeditionSlot,
    LevelUpOutcome, MailEntry, MailReward, OrbOpenOutcome, OrbRewardOutcome, OwnedCard, OwnedPet,
    OwnedRune, PetGrantOutcome, PlayerProfile, PlayerSquads, PullHistoryEntry, RuneSetKind,
    RuneStatKind, RuneSubstat, SanctuaryState, SquadUpdateOutcome, StageProgress, StageWinOutcome,
    TowerProgressState,
};
pub use quests::{
    QuestClaimOutcome, QuestScope, QuestStatus, claim_quest, daily_bucket, list_quest_statuses,
    record_nurture_activity, record_orb_open_activity, record_pve_win_activity,
    record_pvp_match_activity, record_world_boss_activity, sync_activity_buckets, weekly_bucket,
};
pub use rng::SplitMix64;
pub use runes::{
    MAX_RUNE_LEVEL, MAX_STAR_RANK, RUNE_FORGE_BERI_COST, RUNE_FORGE_EMBLEM_COST, RuneEquipOutcome,
    RuneForgeOutcome, RuneUpgradeOutcome, StarAwakenOutcome, active_set_bonus_labels,
    apply_pet_build_bonuses, auto_equip_best_runes, awaken_pet_star, equip_rune, forge_rune,
    unequip_rune, upgrade_rune,
};
pub use sanctuary::{
    CheckInDayDef, CheckInOutcome, ExpeditionClaimOutcome, MailClaimOutcome, checkin_calendar,
    claim_all_mail, claim_daily_checkin, claim_expedition, claim_mail, start_expedition,
};
pub use shop::{
    EXP_PER_BOOK, ExpBookOutcome, ItemSourceReport, ShopBuyOutcome, ShopCurrency, ShopItemView,
    ShopTab, StageDropSource, StageSweepOutcome, SynthesizeOutcome, SynthesizeRecipe,
    buy_shop_item, item_sources, list_shop_items, list_synthesis_recipes, sweep_pve_stage,
    synthesize_material, use_exp_books,
};
pub use tower::{
    BossArchetype, ELEMENTAL_TOWER_MAX_FLOOR, SPIRE_MAX_FLOOR, TowerClearOutcome, TowerFloorView,
    TowerSweepOutcome, build_tower_match_config, list_tower_floors, record_tower_victory,
    sweep_tower_daily,
};
pub use world_boss::{
    WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_HP, WORLD_BOSS_LEVEL, WORLD_BOSS_MAX_TURNS,
    WORLD_BOSS_MILESTONES, WorldBossMilestoneDef, WorldBossMilestoneOutcome,
    WorldBossRewardOutcome, apply_world_boss_attempt_rewards, build_world_boss_match_config,
    claim_world_boss_milestone, is_world_boss_golden_hour, select_world_boss_for_day,
    world_boss_milestones,
};

#[cfg(test)]
mod tests;
