use std::{collections::HashMap, future::Future, pin::Pin};

use pokiwar_combat_core::CombatConfig;
use pokiwar_progression::PlayerProfile;
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, RwLock};
use tokio_postgres::NoTls;
use uuid::Uuid;

use crate::{MIGRATION_SQL, error::ServerError};

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Authoritative lifecycle status of a server-issued PvE match session.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionStatus {
    Pending,
    CompletedWin,
    CompletedLoss,
}

impl SessionStatus {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::CompletedWin => "completed_win",
            Self::CompletedLoss => "completed_loss",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, ServerError> {
        match raw {
            "pending" => Ok(Self::Pending),
            "completed_win" => Ok(Self::CompletedWin),
            "completed_loss" => Ok(Self::CompletedLoss),
            other => Err(ServerError::Internal(format!(
                "unknown session status in store: {other}"
            ))),
        }
    }
}

/// Server-owned PvE match session record.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PveSession {
    #[serde(default)]
    pub catalog_version: Option<i64>,
    pub match_id: Uuid,
    pub player_id: String,
    pub stage_id: String,
    pub player_pet_id: String,
    pub seed: u64,
    pub config: CombatConfig,
    pub status: SessionStatus,
    pub final_state_hash: Option<u64>,
}

/// Persistence abstraction supporting both in-memory tests and live PostgreSQL.
pub trait ProfileStore: Send + Sync {
    fn catalog(
        &self,
        _version: Option<i64>,
    ) -> BoxFuture<'_, Result<Option<(i64, pokiwar_progression::ProgressionCatalog)>, ServerError>>
    {
        Box::pin(async { Ok(None) })
    }
    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, ServerError>>;

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, ServerError>>;

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, ServerError>>;

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), ServerError>>;

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, ServerError>>;

    fn finalize_session(
        &self,
        match_id: Uuid,
        new_status: SessionStatus,
        final_state_hash: u64,
        updated_profile: Option<PlayerProfile>,
    ) -> BoxFuture<'_, Result<(), ServerError>>;
}

#[derive(Default)]
struct InMemoryState {
    profiles: HashMap<String, PlayerProfile>,
    sessions: HashMap<Uuid, PveSession>,
}

/// Thread-safe in-memory [`ProfileStore`] for standalone local runs and HTTP integration tests.
#[derive(Default)]
pub struct InMemoryStore {
    inner: RwLock<InMemoryState>,
}

impl InMemoryStore {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }
}

impl ProfileStore for InMemoryStore {
    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, ServerError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            if guard.profiles.contains_key(&player_id) {
                return Err(ServerError::Conflict(format!(
                    "profile already exists for player '{player_id}'"
                )));
            }
            guard.profiles.insert(player_id, profile.clone());
            Ok(profile)
        })
    }

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, ServerError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let guard = self.inner.read().await;
            guard
                .profiles
                .get(&player_id)
                .cloned()
                .ok_or_else(|| ServerError::NotFound(format!("profile not found: '{player_id}'")))
        })
    }

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, ServerError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            let Some(slot) = guard.profiles.get_mut(&player_id) else {
                return Err(ServerError::NotFound(format!(
                    "profile not found: '{player_id}'"
                )));
            };
            *slot = profile.clone();
            Ok(profile)
        })
    }

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), ServerError>> {
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            if guard.sessions.contains_key(&session.match_id) {
                return Err(ServerError::Conflict(format!(
                    "session already exists: {}",
                    session.match_id
                )));
            }
            guard.sessions.insert(session.match_id, session);
            Ok(())
        })
    }

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, ServerError>> {
        Box::pin(async move {
            let guard = self.inner.read().await;
            guard
                .sessions
                .get(&match_id)
                .cloned()
                .ok_or_else(|| ServerError::NotFound(format!("session not found: {match_id}")))
        })
    }

    fn finalize_session(
        &self,
        match_id: Uuid,
        new_status: SessionStatus,
        final_state_hash: u64,
        updated_profile: Option<PlayerProfile>,
    ) -> BoxFuture<'_, Result<(), ServerError>> {
        Box::pin(async move {
            if new_status == SessionStatus::Pending {
                return Err(ServerError::Internal(
                    "cannot finalize session back to pending".to_string(),
                ));
            }
            let mut guard = self.inner.write().await;
            let Some(existing) = guard.sessions.get(&match_id) else {
                return Err(ServerError::NotFound(format!(
                    "session not found: {match_id}"
                )));
            };
            if existing.status != SessionStatus::Pending {
                return Err(ServerError::Conflict(format!(
                    "session {match_id} is already finalized ({})",
                    existing.status.as_str()
                )));
            }
            let player_id = existing.player_id.clone();
            if let Some(profile) = updated_profile {
                let Some(slot) = guard.profiles.get_mut(&player_id) else {
                    return Err(ServerError::NotFound(format!(
                        "profile not found: '{player_id}'"
                    )));
                };
                *slot = profile;
            }
            let session_mut = guard
                .sessions
                .get_mut(&match_id)
                .expect("session verified above");
            session_mut.status = new_status;
            session_mut.final_state_hash = Some(final_state_hash);
            Ok(())
        })
    }
}

/// PostgreSQL-backed [`ProfileStore`] applying idempotent schema migration and atomic transactions.
pub struct PostgresStore {
    client: Mutex<tokio_postgres::Client>,
}

impl PostgresStore {
    /// Connects to PostgreSQL, drives the connection in a Tokio task, and ensures schema readiness.
    pub async fn connect(database_url: &str) -> Result<Self, ServerError> {
        let (client, connection) = tokio_postgres::connect(database_url, NoTls)
            .await
            .map_err(|err| ServerError::Internal(format!("postgres connect failed: {err}")))?;
        tokio::spawn(async move {
            if let Err(err) = connection.await {
                eprintln!("pokiwar-server postgres connection error: {err}");
            }
        });
        client
            .batch_execute(MIGRATION_SQL)
            .await
            .map_err(|err| ServerError::Internal(format!("postgres migration failed: {err}")))?;
        Ok(Self {
            client: Mutex::new(client),
        })
    }
}

impl ProfileStore for PostgresStore {
    fn catalog(
        &self,
        version: Option<i64>,
    ) -> BoxFuture<'_, Result<Option<(i64, pokiwar_progression::ProgressionCatalog)>, ServerError>>
    {
        Box::pin(async move {
            let row = self
                .client
                .lock()
                .await
                .query_one(
                    "SELECT id, (body->'catalog')::text FROM pokiwar_studio_versions
                 WHERE id=COALESCE($1, (SELECT published FROM pokiwar_studio_state WHERE singleton))
                 AND action IN ('publish','rollback')",
                    &[&version],
                )
                .await
                .map_err(|_| {
                    ServerError::Internal("Published Pokiwar catalog unavailable".into())
                })?;
            Ok(Some((row.get(0), crate::catalog::decode(row.get(1))?)))
        })
    }
    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, ServerError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let profile_json = serde_json::to_string(&profile)
                .map_err(|err| ServerError::Internal(format!("serialize profile failed: {err}")))?;
            let client = self.client.lock().await;
            let affected = client
                .execute(
                    "INSERT INTO pokiwar_profiles (player_id, profile_json) \
                     VALUES ($1, $2::text::jsonb) \
                     ON CONFLICT (player_id) DO NOTHING",
                    &[&player_id, &profile_json],
                )
                .await
                .map_err(|err| ServerError::Internal(format!("postgres insert failed: {err}")))?;
            if affected == 0 {
                return Err(ServerError::Conflict(format!(
                    "profile already exists for player '{player_id}'"
                )));
            }
            Ok(profile)
        })
    }

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, ServerError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT profile_json::text FROM pokiwar_profiles WHERE player_id = $1",
                    &[&player_id],
                )
                .await
                .map_err(|err| ServerError::Internal(format!("postgres query failed: {err}")))?;
            let Some(row) = row else {
                return Err(ServerError::NotFound(format!(
                    "profile not found: '{player_id}'"
                )));
            };
            let raw: String = row.get(0);
            serde_json::from_str(&raw)
                .map_err(|err| ServerError::Internal(format!("corrupt profile json in db: {err}")))
        })
    }

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, ServerError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let profile_json = serde_json::to_string(&profile)
                .map_err(|err| ServerError::Internal(format!("serialize profile failed: {err}")))?;
            let client = self.client.lock().await;
            let affected = client
                .execute(
                    "UPDATE pokiwar_profiles \
                     SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
                     WHERE player_id = $1",
                    &[&player_id, &profile_json],
                )
                .await
                .map_err(|err| ServerError::Internal(format!("postgres update failed: {err}")))?;
            if affected == 0 {
                return Err(ServerError::NotFound(format!(
                    "profile not found: '{player_id}'"
                )));
            }
            Ok(profile)
        })
    }

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), ServerError>> {
        Box::pin(async move {
            let match_id = session.match_id.to_string();
            let config_json = serde_json::to_string(&(&session.config, session.catalog_version))
                .map_err(|err| ServerError::Internal(format!("serialize config failed: {err}")))?;
            let seed_i64 = session.seed as i64;
            let client = self.client.lock().await;
            client
                .execute(
                    "INSERT INTO pokiwar_pve_sessions \
                     (match_id, player_id, stage_id, player_pet_id, seed, config_json, status) \
                     VALUES ($1::text::uuid, $2, $3, $4, $5, $6::text::jsonb, $7)",
                    &[
                        &match_id,
                        &session.player_id,
                        &session.stage_id,
                        &session.player_pet_id,
                        &seed_i64,
                        &config_json,
                        &session.status.as_str(),
                    ],
                )
                .await
                .map_err(|err| {
                    ServerError::Internal(format!("postgres insert session failed: {err}"))
                })?;
            Ok(())
        })
    }

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, ServerError>> {
        Box::pin(async move {
            let match_id_str = match_id.to_string();
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT player_id, stage_id, player_pet_id, seed, config_json::text, status, final_state_hash \
                     FROM pokiwar_pve_sessions WHERE match_id = $1::text::uuid",
                    &[&match_id_str],
                )
                .await
                .map_err(|err| ServerError::Internal(format!("postgres query session failed: {err}")))?;
            let Some(row) = row else {
                return Err(ServerError::NotFound(format!(
                    "session not found: {match_id}"
                )));
            };
            let config_raw: String = row.get(4);
            let (config, catalog_version): (CombatConfig, Option<i64>) =
                serde_json::from_str(&config_raw)
                    .or_else(|_| serde_json::from_str(&config_raw).map(|config| (config, None)))
                    .map_err(|err| {
                        ServerError::Internal(format!("corrupt config json in db: {err}"))
                    })?;
            let status_raw: String = row.get(5);
            let status = SessionStatus::parse(&status_raw)?;
            let seed_i64: i64 = row.get(3);
            let hash_i64: Option<i64> = row.get(6);
            Ok(PveSession {
                catalog_version,
                match_id,
                player_id: row.get(0),
                stage_id: row.get(1),
                player_pet_id: row.get(2),
                seed: seed_i64 as u64,
                config,
                status,
                final_state_hash: hash_i64.map(|v| v as u64),
            })
        })
    }

    fn finalize_session(
        &self,
        match_id: Uuid,
        new_status: SessionStatus,
        final_state_hash: u64,
        updated_profile: Option<PlayerProfile>,
    ) -> BoxFuture<'_, Result<(), ServerError>> {
        Box::pin(async move {
            if new_status == SessionStatus::Pending {
                return Err(ServerError::Internal(
                    "cannot finalize session back to pending".to_string(),
                ));
            }
            let match_id_str = match_id.to_string();
            let hash_i64 = final_state_hash as i64;
            let profile_json = updated_profile
                .as_ref()
                .map(serde_json::to_string)
                .transpose()
                .map_err(|err| ServerError::Internal(format!("serialize profile failed: {err}")))?;

            let mut client = self.client.lock().await;
            let tx = client
                .transaction()
                .await
                .map_err(|err| ServerError::Internal(format!("postgres begin tx failed: {err}")))?;

            let row = tx
                .query_opt(
                    "SELECT player_id, status FROM pokiwar_pve_sessions WHERE match_id = $1::text::uuid FOR UPDATE",
                    &[&match_id_str],
                )
                .await
                .map_err(|err| ServerError::Internal(format!("postgres lock session failed: {err}")))?;
            let Some(row) = row else {
                return Err(ServerError::NotFound(format!(
                    "session not found: {match_id}"
                )));
            };
            let player_id: String = row.get(0);
            let status_raw: String = row.get(1);
            let status = SessionStatus::parse(&status_raw)?;
            if status != SessionStatus::Pending {
                return Err(ServerError::Conflict(format!(
                    "session {match_id} is already finalized ({status_raw})"
                )));
            }

            if let Some(profile_str) = profile_json {
                let updated = tx
                    .execute(
                        "UPDATE pokiwar_profiles \
                         SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
                         WHERE player_id = $1",
                        &[&player_id, &profile_str],
                    )
                    .await
                    .map_err(|err| {
                        ServerError::Internal(format!("postgres update profile failed: {err}"))
                    })?;
                if updated == 0 {
                    return Err(ServerError::NotFound(format!(
                        "profile not found: '{player_id}'"
                    )));
                }
            }

            tx.execute(
                "UPDATE pokiwar_pve_sessions \
                 SET status = $2, final_state_hash = $3, completed_at = NOW() \
                 WHERE match_id = $1::text::uuid",
                &[&match_id_str, &new_status.as_str(), &hash_i64],
            )
            .await
            .map_err(|err| {
                ServerError::Internal(format!("postgres finalize session failed: {err}"))
            })?;

            tx.commit()
                .await
                .map_err(|err| ServerError::Internal(format!("postgres commit failed: {err}")))?;
            Ok(())
        })
    }
}
