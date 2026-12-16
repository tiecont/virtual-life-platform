mod accounts;
mod catalog;
pub mod pool;
mod pve;
mod pvp;
mod replays;
mod world_boss;

use aetheria_pet_arena::PvpMode;
use aetheria_security::transport::PgTlsMode;
use pokiwar_combat_core::CombatAction;
use pokiwar_progression::{PlayerProfile, WorldBossMilestoneOutcome};
use uuid::Uuid;

use self::pool::{PgPool, resolve_max_connections};
use super::{
    MIGRATION_SQL, PokiwarStore,
    models::{
        BoxFuture, DefenseTargetSummary, LeaderboardEntry, PlayerAccount, PveSession,
        PvpMatchRecord, PvpRatingRecord, ReleasedCatalogSnapshot, ReplayRecord, ReplaySummary,
        RuntimeAssetManifestResponse, SessionStatus, WorldBossLeaderboardEntry,
        WorldBossPlayerCycle, WorldBossSession,
    },
};
use crate::error::RuntimeError;

/// PostgreSQL-backed [`PokiwarStore`] powered by a bounded multi-connection [`PgPool`].
pub struct PostgresStore {
    pool: PgPool,
}

impl PostgresStore {
    pub async fn connect(database_url: &str) -> Result<Self, RuntimeError> {
        let max_conns =
            resolve_max_connections(std::env::var("DATABASE_MAX_CONNECTIONS").ok().as_deref());
        Self::connect_with_max_connections(database_url, max_conns).await
    }

    pub async fn connect_with_max_connections(
        database_url: &str,
        max_connections: usize,
    ) -> Result<Self, RuntimeError> {
        let pool =
            PgPool::connect_and_migrate(database_url, max_connections, MIGRATION_SQL).await?;
        Ok(Self { pool })
    }

    pub async fn connect_with_tls(
        database_url: &str,
        max_connections: usize,
        tls_mode: PgTlsMode,
        ca_cert_pem: Option<Vec<u8>>,
    ) -> Result<Self, RuntimeError> {
        let pool = PgPool::connect_and_migrate_with_tls(
            database_url,
            max_connections,
            tls_mode,
            ca_cert_pem,
            MIGRATION_SQL,
        )
        .await?;
        Ok(Self { pool })
    }

    #[must_use]
    pub fn pool_capacity(&self) -> usize {
        self.pool.capacity()
    }
}

impl PokiwarStore for PostgresStore {
    fn create_account_with_profile(
        &self,
        account: PlayerAccount,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<(PlayerAccount, PlayerProfile), RuntimeError>> {
        Box::pin(async move {
            accounts::create_account_with_profile(&self.pool, account, profile).await
        })
    }

    fn get_account_by_id(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { accounts::get_account_by_id(&self.pool, &player_id).await })
    }

    fn get_account_by_username(
        &self,
        username: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let username = username.to_string();
        Box::pin(async move { accounts::get_account_by_username(&self.pool, &username).await })
    }

    fn upgrade_guest_account(
        &self,
        player_id: &str,
        username: &str,
        display_name: &str,
        password_hash: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let player_id = player_id.to_string();
        let username = username.to_string();
        let display_name = display_name.to_string();
        let password_hash = password_hash.to_string();
        Box::pin(async move {
            accounts::upgrade_guest_account(
                &self.pool,
                player_id,
                username,
                display_name,
                password_hash,
            )
            .await
        })
    }

    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { accounts::create_profile(&self.pool, player_id, profile).await })
    }

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { accounts::get_profile(&self.pool, &player_id).await })
    }

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { accounts::save_profile(&self.pool, &player_id, profile).await })
    }

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move { pve::create_session(&self.pool, session).await })
    }

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, RuntimeError>> {
        Box::pin(async move { pve::get_session(&self.pool, match_id).await })
    }

    fn finalize_session(
        &self,
        match_id: Uuid,
        new_status: SessionStatus,
        final_state_hash: u64,
        updated_profile: Option<PlayerProfile>,
    ) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            pve::finalize_session(
                &self.pool,
                match_id,
                new_status,
                final_state_hash,
                updated_profile,
            )
            .await
        })
    }

    fn get_or_init_rating(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PvpRatingRecord, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { pvp::get_or_init_rating(&self.pool, &player_id).await })
    }

    fn record_pvp_match_result(
        &self,
        record: PvpMatchRecord,
        rating_a_after: Option<i32>,
        rating_b_after: Option<i32>,
        beri_a_bonus: u64,
        beri_b_bonus: u64,
    ) -> BoxFuture<'_, Result<(PvpRatingRecord, Option<PvpRatingRecord>), RuntimeError>> {
        Box::pin(async move {
            pvp::record_pvp_match_result(
                &self.pool,
                record,
                rating_a_after,
                rating_b_after,
                beri_a_bonus,
                beri_b_bonus,
            )
            .await
        })
    }

    fn get_leaderboard(
        &self,
        mode: PvpMode,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<LeaderboardEntry>, RuntimeError>> {
        Box::pin(async move { pvp::get_leaderboard(&self.pool, mode, limit).await })
    }

    fn get_pvp_history(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<PvpMatchRecord>, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { pvp::get_pvp_history(&self.pool, &player_id, limit).await })
    }

    fn list_5v5_targets(
        &self,
        exclude_player_id: Option<&str>,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<DefenseTargetSummary>, RuntimeError>> {
        let exclude = exclude_player_id.map(ToOwned::to_owned);
        Box::pin(async move { pvp::list_5v5_targets(&self.pool, exclude, limit).await })
    }

    fn get_catalog_version(&self) -> BoxFuture<'_, Result<u64, RuntimeError>> {
        Box::pin(async move { catalog::get_catalog_version(&self.pool).await })
    }

    fn load_released_pet_catalog(
        &self,
    ) -> BoxFuture<'_, Result<ReleasedCatalogSnapshot, RuntimeError>> {
        Box::pin(async move { catalog::load_released_pet_catalog(&self.pool).await })
    }

    fn upsert_released_pet_asset(
        &self,
        pet_id: &str,
        display_name: &str,
        version: &str,
        blueprint: serde_json::Value,
        status: &str,
    ) -> BoxFuture<'_, Result<u64, RuntimeError>> {
        let pet_id = pet_id.to_string();
        let display_name = display_name.to_string();
        let version = version.to_string();
        let status = status.to_string();
        Box::pin(async move {
            catalog::upsert_released_pet_asset(
                &self.pool,
                pet_id,
                display_name,
                version,
                blueprint,
                status,
            )
            .await
        })
    }

    fn save_match_replay(
        &self,
        replay: ReplayRecord,
        pve_actions: Option<Vec<CombatAction>>,
    ) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move { replays::save_match_replay(&self.pool, replay, pve_actions).await })
    }

    fn get_match_replay(
        &self,
        match_id: Uuid,
    ) -> BoxFuture<'_, Result<ReplayRecord, RuntimeError>> {
        Box::pin(async move { replays::get_match_replay(&self.pool, match_id).await })
    }

    fn list_player_replays(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<ReplaySummary>, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move { replays::list_player_replays(&self.pool, &player_id, limit).await })
    }

    fn get_runtime_asset_manifest(
        &self,
        client_version: Option<u64>,
    ) -> BoxFuture<'_, Result<RuntimeAssetManifestResponse, RuntimeError>> {
        Box::pin(
            async move { catalog::get_runtime_asset_manifest(&self.pool, client_version).await },
        )
    }

    fn get_world_boss_cycle(
        &self,
        day_bucket: u64,
        player_id: &str,
    ) -> BoxFuture<'_, Result<WorldBossPlayerCycle, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            world_boss::get_world_boss_cycle(&self.pool, day_bucket, &player_id).await
        })
    }

    fn save_world_boss_cycle(
        &self,
        cycle: WorldBossPlayerCycle,
    ) -> BoxFuture<'_, Result<WorldBossPlayerCycle, RuntimeError>> {
        Box::pin(async move { world_boss::save_world_boss_cycle(&self.pool, cycle).await })
    }

    fn create_world_boss_session(
        &self,
        session: WorldBossSession,
    ) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move { world_boss::create_world_boss_session(&self.pool, session).await })
    }

    fn get_world_boss_session(
        &self,
        match_id: Uuid,
    ) -> BoxFuture<'_, Result<WorldBossSession, RuntimeError>> {
        Box::pin(async move { world_boss::get_world_boss_session(&self.pool, match_id).await })
    }

    fn complete_world_boss_session(
        &self,
        match_id: Uuid,
        damage_dealt: u32,
        final_state_hash: u64,
        max_daily_attempts: u32,
        updated_profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<(WorldBossPlayerCycle, PlayerProfile), RuntimeError>> {
        Box::pin(async move {
            world_boss::complete_world_boss_session(
                &self.pool,
                match_id,
                damage_dealt,
                final_state_hash,
                max_daily_attempts,
                updated_profile,
            )
            .await
        })
    }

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
    > {
        let player_id = player_id.to_string();
        Box::pin(async move {
            world_boss::claim_world_boss_milestone_atomic(
                &self.pool, day_bucket, &player_id, threshold,
            )
            .await
        })
    }

    fn get_world_boss_leaderboard(
        &self,
        day_bucket: u64,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<WorldBossLeaderboardEntry>, RuntimeError>> {
        Box::pin(async move {
            world_boss::get_world_boss_leaderboard(&self.pool, day_bucket, limit).await
        })
    }

    fn ping(&self) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            let client = self.pool.acquire().await?;
            client
                .query_one("SELECT 1", &[])
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres ping failed: {err}")))?;
            Ok(())
        })
    }
}
