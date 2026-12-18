pub mod memory;
pub mod models;
pub mod postgres;

use aetheria_pet_arena::PvpMode;
use pokiwar_combat_core::CombatAction;
use pokiwar_progression::{PlayerProfile, WorldBossMilestoneOutcome};
use uuid::Uuid;

pub use self::{
    memory::InMemoryStore,
    models::{
        BoxFuture, DefenseTargetSummary, LeaderboardEntry, PlayerAccount, PveSession,
        PvpMatchRecord, PvpRatingRecord, ReleasedCatalogSnapshot, ReplayRecord, ReplayRound,
        ReplaySummary, RuntimeAssetManifestResponse, RuntimeAssetRecord, SessionStatus,
        WorldBossLeaderboardEntry, WorldBossPlayerCycle, WorldBossSession, format_epoch_iso_utc,
        now_epoch_secs,
    },
    postgres::PostgresStore,
};
use crate::error::RuntimeError;

/// Single-source migration composition:
/// Pokiwar gameplay tables + replay/meta schema + universal SOP v3.2/v3.3 asset catalog tables.
pub const MIGRATION_SQL: &str = concat!(
    include_str!("../../../migrations/0001_pokiwar_full_schema.sql"),
    "\n",
    include_str!("../../../migrations/0002_pokiwar_replays_and_meta.sql"),
    "\n",
    include_str!("../../../migrations/0003_pokiwar_world_boss.sql"),
    "\n",
    include_str!("../../../migrations/0004_pokiwar_commercial_systems.sql"),
    "\n",
    include_str!(
        "../../../../platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql"
    ),
);

/// Repository port for player accounts, progression profiles, PvE verification, PvP ratings, and
/// released asset catalog state.
pub trait PokiwarStore: Send + Sync {
    fn create_account_with_profile(
        &self,
        account: PlayerAccount,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<(PlayerAccount, PlayerProfile), RuntimeError>>;

    fn get_account_by_id(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>>;

    fn get_account_by_username(
        &self,
        username: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>>;

    fn upgrade_guest_account(
        &self,
        player_id: &str,
        username: &str,
        display_name: &str,
        password_hash: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>>;

    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>>;

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>>;

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>>;

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), RuntimeError>>;

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, RuntimeError>>;

    fn finalize_session(
        &self,
        match_id: Uuid,
        new_status: SessionStatus,
        final_state_hash: u64,
        updated_profile: Option<PlayerProfile>,
    ) -> BoxFuture<'_, Result<(), RuntimeError>>;

    fn get_or_init_rating(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PvpRatingRecord, RuntimeError>>;

    fn record_pvp_match_result(
        &self,
        record: PvpMatchRecord,
        rating_a_after: Option<i32>,
        rating_b_after: Option<i32>,
        beri_a_bonus: u64,
        beri_b_bonus: u64,
    ) -> BoxFuture<'_, Result<(PvpRatingRecord, Option<PvpRatingRecord>), RuntimeError>>;

    fn get_leaderboard(
        &self,
        mode: PvpMode,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<LeaderboardEntry>, RuntimeError>>;

    fn get_pvp_history(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<PvpMatchRecord>, RuntimeError>>;

    fn list_5v5_targets(
        &self,
        exclude_player_id: Option<&str>,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<DefenseTargetSummary>, RuntimeError>>;

    fn get_catalog_version(&self) -> BoxFuture<'_, Result<u64, RuntimeError>>;

    fn load_released_pet_catalog(
        &self,
    ) -> BoxFuture<'_, Result<ReleasedCatalogSnapshot, RuntimeError>>;

    fn upsert_released_pet_asset(
        &self,
        pet_id: &str,
        display_name: &str,
        version: &str,
        blueprint: serde_json::Value,
        status: &str,
    ) -> BoxFuture<'_, Result<u64, RuntimeError>>;

    fn save_match_replay(
        &self,
        replay: ReplayRecord,
        pve_actions: Option<Vec<CombatAction>>,
    ) -> BoxFuture<'_, Result<(), RuntimeError>>;

    fn get_match_replay(&self, match_id: Uuid)
    -> BoxFuture<'_, Result<ReplayRecord, RuntimeError>>;

    fn list_player_replays(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<ReplaySummary>, RuntimeError>>;

    fn get_runtime_asset_manifest(
        &self,
        client_version: Option<u64>,
    ) -> BoxFuture<'_, Result<RuntimeAssetManifestResponse, RuntimeError>>;

    fn get_world_boss_cycle(
        &self,
        day_bucket: u64,
        player_id: &str,
    ) -> BoxFuture<'_, Result<WorldBossPlayerCycle, RuntimeError>>;

    fn save_world_boss_cycle(
        &self,
        cycle: WorldBossPlayerCycle,
    ) -> BoxFuture<'_, Result<WorldBossPlayerCycle, RuntimeError>>;

    fn create_world_boss_session(
        &self,
        session: WorldBossSession,
    ) -> BoxFuture<'_, Result<(), RuntimeError>>;

    fn get_world_boss_session(
        &self,
        match_id: Uuid,
    ) -> BoxFuture<'_, Result<WorldBossSession, RuntimeError>>;

    fn complete_world_boss_session(
        &self,
        match_id: Uuid,
        damage_dealt: u32,
        final_state_hash: u64,
        max_daily_attempts: u32,
        updated_profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<(WorldBossPlayerCycle, PlayerProfile), RuntimeError>>;

    fn claim_world_boss_milestone_atomic(
        &self,
        day_bucket: u64,
        player_id: &str,
        threshold: u32,
    ) -> BoxFuture<
        '_,
        Result<
            (
                WorldBossMilestoneOutcome,
                WorldBossPlayerCycle,
                PlayerProfile,
            ),
            RuntimeError,
        >,
    >;

    fn get_world_boss_leaderboard(
        &self,
        day_bucket: u64,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<WorldBossLeaderboardEntry>, RuntimeError>>;

    fn ping(&self) -> BoxFuture<'_, Result<(), RuntimeError>>;
}
