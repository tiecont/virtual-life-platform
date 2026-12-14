use std::{collections::HashMap, future::Future, pin::Pin};

use aetheria_pet_arena::{DEFAULT_ELO_RATING, PvpMode};
use pokiwar_combat_core::CombatConfig;
use pokiwar_progression::PlayerProfile;
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, RwLock};
use tokio_postgres::NoTls;
use uuid::Uuid;

use crate::error::RuntimeError;

pub const MIGRATION_SQL: &str = include_str!("../../../migrations/0001_pokiwar_full_schema.sql");

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PlayerAccount {
    pub player_id: String,
    pub username: Option<String>,
    pub display_name: String,
    #[serde(skip_serializing)]
    pub password_hash: Option<String>,
    pub is_guest: bool,
}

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

    pub fn parse(raw: &str) -> Result<Self, RuntimeError> {
        match raw {
            "pending" => Ok(Self::Pending),
            "completed_win" => Ok(Self::CompletedWin),
            "completed_loss" => Ok(Self::CompletedLoss),
            other => Err(RuntimeError::Internal(format!(
                "unknown session status in store: {other}"
            ))),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PveSession {
    pub match_id: Uuid,
    pub player_id: String,
    pub stage_id: String,
    pub player_pet_id: String,
    pub seed: u64,
    pub config: CombatConfig,
    pub status: SessionStatus,
    pub final_state_hash: Option<u64>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PvpRatingRecord {
    pub player_id: String,
    pub display_name: String,
    pub rating_1v1: i32,
    pub wins_1v1: i32,
    pub losses_1v1: i32,
    pub rating_3v3: i32,
    pub wins_3v3: i32,
    pub losses_3v3: i32,
    pub rating_5v5: i32,
    pub wins_5v5: i32,
    pub losses_5v5: i32,
}

impl PvpRatingRecord {
    #[must_use]
    pub fn default_for(player_id: impl Into<String>, display_name: impl Into<String>) -> Self {
        Self {
            player_id: player_id.into(),
            display_name: display_name.into(),
            rating_1v1: DEFAULT_ELO_RATING,
            wins_1v1: 0,
            losses_1v1: 0,
            rating_3v3: DEFAULT_ELO_RATING,
            wins_3v3: 0,
            losses_3v3: 0,
            rating_5v5: DEFAULT_ELO_RATING,
            wins_5v5: 0,
            losses_5v5: 0,
        }
    }

    #[must_use]
    pub const fn rating_for(&self, mode: PvpMode) -> i32 {
        match mode {
            PvpMode::Solo1v1 => self.rating_1v1,
            PvpMode::Free3v3 => self.rating_3v3,
            PvpMode::Domain5v5 => self.rating_5v5,
        }
    }

    #[must_use]
    pub const fn wins_for(&self, mode: PvpMode) -> i32 {
        match mode {
            PvpMode::Solo1v1 => self.wins_1v1,
            PvpMode::Free3v3 => self.wins_3v3,
            PvpMode::Domain5v5 => self.wins_5v5,
        }
    }

    #[must_use]
    pub const fn losses_for(&self, mode: PvpMode) -> i32 {
        match mode {
            PvpMode::Solo1v1 => self.losses_1v1,
            PvpMode::Free3v3 => self.losses_3v3,
            PvpMode::Domain5v5 => self.losses_5v5,
        }
    }

    fn apply_outcome(&mut self, mode: PvpMode, new_rating: i32, won: Option<bool>) {
        match mode {
            PvpMode::Solo1v1 => {
                self.rating_1v1 = new_rating;
                if won == Some(true) {
                    self.wins_1v1 += 1;
                } else if won == Some(false) {
                    self.losses_1v1 += 1;
                }
            }
            PvpMode::Free3v3 => {
                self.rating_3v3 = new_rating;
                if won == Some(true) {
                    self.wins_3v3 += 1;
                } else if won == Some(false) {
                    self.losses_3v3 += 1;
                }
            }
            PvpMode::Domain5v5 => {
                self.rating_5v5 = new_rating;
                if won == Some(true) {
                    self.wins_5v5 += 1;
                } else if won == Some(false) {
                    self.losses_5v5 += 1;
                }
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PvpMatchRecord {
    pub match_id: Uuid,
    pub mode: PvpMode,
    pub player_a_id: String,
    pub player_b_id: String,
    pub winner_id: Option<String>,
    pub end_reason: String,
    pub rating_delta_a: i32,
    pub rating_delta_b: i32,
    pub turns_played: u32,
    pub final_state_hash: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LeaderboardEntry {
    pub rank: usize,
    pub player_id: String,
    pub display_name: String,
    pub rating: i32,
    pub wins: i32,
    pub losses: i32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct DefenseTargetSummary {
    pub player_id: String,
    pub display_name: String,
    pub rating_5v5: i32,
    pub squad_pet_ids: Vec<String>,
    pub squad_levels: Vec<u8>,
}

/// Snapshot of released and disabled Pet Studio assets read from the store.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ReleasedCatalogSnapshot {
    pub catalog_version: u64,
    pub released_pet_blueprints: Vec<serde_json::Value>,
    pub disabled_pet_ids: Vec<String>,
}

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

    fn ping(&self) -> BoxFuture<'_, Result<(), RuntimeError>>;
}

#[derive(Clone, Debug)]
struct StoredPetAsset {
    status: String,
    blueprint: serde_json::Value,
}

#[derive(Default)]
struct InMemoryState {
    accounts: HashMap<String, PlayerAccount>,
    usernames: HashMap<String, String>,
    profiles: HashMap<String, PlayerProfile>,
    sessions: HashMap<Uuid, PveSession>,
    ratings: HashMap<String, PvpRatingRecord>,
    pvp_matches: Vec<PvpMatchRecord>,
    catalog_version: u64,
    pet_assets: HashMap<String, StoredPetAsset>,
}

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

impl PokiwarStore for InMemoryStore {
    fn create_account_with_profile(
        &self,
        account: PlayerAccount,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<(PlayerAccount, PlayerProfile), RuntimeError>> {
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            if guard.accounts.contains_key(&account.player_id) {
                return Err(RuntimeError::Conflict(format!(
                    "account already exists for player '{}'",
                    account.player_id
                )));
            }
            if let Some(username) = &account.username {
                let normalized = username.to_ascii_lowercase();
                if guard.usernames.contains_key(&normalized) {
                    return Err(RuntimeError::Conflict(format!(
                        "username '{username}' is already taken"
                    )));
                }
                guard
                    .usernames
                    .insert(normalized, account.player_id.clone());
            }
            let rating = PvpRatingRecord::default_for(&account.player_id, &account.display_name);
            guard.ratings.insert(account.player_id.clone(), rating);
            guard
                .profiles
                .insert(account.player_id.clone(), profile.clone());
            guard
                .accounts
                .insert(account.player_id.clone(), account.clone());
            Ok((account, profile))
        })
    }

    fn get_account_by_id(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let guard = self.inner.read().await;
            guard
                .accounts
                .get(&player_id)
                .cloned()
                .ok_or_else(|| RuntimeError::NotFound(format!("account not found: '{player_id}'")))
        })
    }

    fn get_account_by_username(
        &self,
        username: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let normalized = username.to_ascii_lowercase();
        let raw = username.to_string();
        Box::pin(async move {
            let guard = self.inner.read().await;
            let Some(player_id) = guard.usernames.get(&normalized) else {
                return Err(RuntimeError::NotFound(format!(
                    "account not found for username '{raw}'"
                )));
            };
            guard
                .accounts
                .get(player_id)
                .cloned()
                .ok_or_else(|| RuntimeError::NotFound(format!("account not found: '{player_id}'")))
        })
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
            let mut guard = self.inner.write().await;
            let normalized = username.to_ascii_lowercase();
            if let Some(existing_owner) = guard.usernames.get(&normalized)
                && existing_owner != &player_id
            {
                return Err(RuntimeError::Conflict(format!(
                    "username '{username}' is already taken"
                )));
            }
            let Some(account) = guard.accounts.get_mut(&player_id) else {
                return Err(RuntimeError::NotFound(format!(
                    "account not found: '{player_id}'"
                )));
            };
            if !account.is_guest {
                return Err(RuntimeError::Conflict(
                    "account is already registered".to_string(),
                ));
            }
            account.username = Some(username.clone());
            account.display_name = display_name.clone();
            account.password_hash = Some(password_hash);
            account.is_guest = false;
            let updated = account.clone();
            guard.usernames.insert(normalized, player_id.clone());
            if let Some(rating) = guard.ratings.get_mut(&player_id) {
                rating.display_name = display_name;
            }
            Ok(updated)
        })
    }

    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            if guard.profiles.contains_key(&player_id) {
                return Err(RuntimeError::Conflict(format!(
                    "profile already exists for player '{player_id}'"
                )));
            }
            if !guard.accounts.contains_key(&player_id) {
                guard.accounts.insert(
                    player_id.clone(),
                    PlayerAccount {
                        player_id: player_id.clone(),
                        username: None,
                        display_name: format!("Trainer {}", &player_id[..player_id.len().min(8)]),
                        password_hash: None,
                        is_guest: true,
                    },
                );
                guard.ratings.insert(
                    player_id.clone(),
                    PvpRatingRecord::default_for(&player_id, &player_id),
                );
            }
            guard.profiles.insert(player_id, profile.clone());
            Ok(profile)
        })
    }

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let guard = self.inner.read().await;
            guard
                .profiles
                .get(&player_id)
                .cloned()
                .ok_or_else(|| RuntimeError::NotFound(format!("profile not found: '{player_id}'")))
        })
    }

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            let Some(slot) = guard.profiles.get_mut(&player_id) else {
                return Err(RuntimeError::NotFound(format!(
                    "profile not found: '{player_id}'"
                )));
            };
            *slot = profile.clone();
            Ok(profile)
        })
    }

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            if guard.sessions.contains_key(&session.match_id) {
                return Err(RuntimeError::Conflict(format!(
                    "session already exists: {}",
                    session.match_id
                )));
            }
            guard.sessions.insert(session.match_id, session);
            Ok(())
        })
    }

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, RuntimeError>> {
        Box::pin(async move {
            let guard = self.inner.read().await;
            guard
                .sessions
                .get(&match_id)
                .cloned()
                .ok_or_else(|| RuntimeError::NotFound(format!("session not found: {match_id}")))
        })
    }

    fn finalize_session(
        &self,
        match_id: Uuid,
        new_status: SessionStatus,
        final_state_hash: u64,
        updated_profile: Option<PlayerProfile>,
    ) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            if new_status == SessionStatus::Pending {
                return Err(RuntimeError::Internal(
                    "cannot finalize session back to pending".to_string(),
                ));
            }
            let mut guard = self.inner.write().await;
            let Some(existing) = guard.sessions.get(&match_id) else {
                return Err(RuntimeError::NotFound(format!(
                    "session not found: {match_id}"
                )));
            };
            if existing.status != SessionStatus::Pending {
                return Err(RuntimeError::Conflict(format!(
                    "session {match_id} is already finalized ({})",
                    existing.status.as_str()
                )));
            }
            let player_id = existing.player_id.clone();
            if let Some(profile) = updated_profile {
                let Some(slot) = guard.profiles.get_mut(&player_id) else {
                    return Err(RuntimeError::NotFound(format!(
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

    fn get_or_init_rating(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PvpRatingRecord, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            if let Some(existing) = guard.ratings.get(&player_id) {
                return Ok(existing.clone());
            }
            let display_name = guard
                .accounts
                .get(&player_id)
                .map_or_else(|| player_id.clone(), |acc| acc.display_name.clone());
            let record = PvpRatingRecord::default_for(player_id.clone(), display_name);
            guard.ratings.insert(player_id, record.clone());
            Ok(record)
        })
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
            let mut guard = self.inner.write().await;
            let won_a = record.winner_id.as_ref().map(|w| w == &record.player_a_id);
            let won_b = record.winner_id.as_ref().map(|w| w == &record.player_b_id);

            let display_a = guard
                .accounts
                .get(&record.player_a_id)
                .map_or_else(|| record.player_a_id.clone(), |a| a.display_name.clone());
            let mut rec_a = guard
                .ratings
                .get(&record.player_a_id)
                .cloned()
                .unwrap_or_else(|| PvpRatingRecord::default_for(&record.player_a_id, display_a));
            if let Some(new_rating) = rating_a_after {
                rec_a.apply_outcome(record.mode, new_rating, won_a);
            }
            guard
                .ratings
                .insert(record.player_a_id.clone(), rec_a.clone());

            if beri_a_bonus > 0
                && let Some(profile_a) = guard.profiles.get_mut(&record.player_a_id)
            {
                profile_a.beri = profile_a.beri.saturating_add(beri_a_bonus);
            }

            let rec_b = if let Some(new_rating_b) = rating_b_after {
                let display_b = guard
                    .accounts
                    .get(&record.player_b_id)
                    .map_or_else(|| record.player_b_id.clone(), |a| a.display_name.clone());
                let mut rec_b = guard
                    .ratings
                    .get(&record.player_b_id)
                    .cloned()
                    .unwrap_or_else(|| {
                        PvpRatingRecord::default_for(&record.player_b_id, display_b)
                    });
                rec_b.apply_outcome(record.mode, new_rating_b, won_b);
                guard
                    .ratings
                    .insert(record.player_b_id.clone(), rec_b.clone());
                if beri_b_bonus > 0
                    && let Some(profile_b) = guard.profiles.get_mut(&record.player_b_id)
                {
                    profile_b.beri = profile_b.beri.saturating_add(beri_b_bonus);
                }
                Some(rec_b)
            } else {
                None
            };

            guard.pvp_matches.push(record);
            Ok((rec_a, rec_b))
        })
    }

    fn get_leaderboard(
        &self,
        mode: PvpMode,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<LeaderboardEntry>, RuntimeError>> {
        Box::pin(async move {
            let guard = self.inner.read().await;
            let mut entries: Vec<PvpRatingRecord> = guard.ratings.values().cloned().collect();
            entries.sort_by(|a, b| {
                b.rating_for(mode)
                    .cmp(&a.rating_for(mode))
                    .then_with(|| b.wins_for(mode).cmp(&a.wins_for(mode)))
                    .then_with(|| a.player_id.cmp(&b.player_id))
            });
            Ok(entries
                .into_iter()
                .take(limit.clamp(1, 100))
                .enumerate()
                .map(|(idx, rec)| LeaderboardEntry {
                    rank: idx + 1,
                    player_id: rec.player_id.clone(),
                    display_name: rec.display_name.clone(),
                    rating: rec.rating_for(mode),
                    wins: rec.wins_for(mode),
                    losses: rec.losses_for(mode),
                })
                .collect())
        })
    }

    fn get_pvp_history(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<PvpMatchRecord>, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let guard = self.inner.read().await;
            Ok(guard
                .pvp_matches
                .iter()
                .rev()
                .filter(|m| m.player_a_id == player_id || m.player_b_id == player_id)
                .take(limit.clamp(1, 50))
                .cloned()
                .collect())
        })
    }

    fn list_5v5_targets(
        &self,
        exclude_player_id: Option<&str>,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<DefenseTargetSummary>, RuntimeError>> {
        let exclude = exclude_player_id.map(ToOwned::to_owned);
        Box::pin(async move {
            let guard = self.inner.read().await;
            let mut out = Vec::new();
            for (player_id, profile) in &guard.profiles {
                if exclude.as_deref() == Some(player_id.as_str()) {
                    continue;
                }
                let squad = if !profile.squads.pvp_5v5_defense.is_empty() {
                    profile.squads.pvp_5v5_defense.clone()
                } else if let Some(active) = &profile.active_pet_id {
                    vec![active.clone()]
                } else {
                    profile.owned_pets.keys().take(5).cloned().collect()
                };
                if squad.is_empty() {
                    continue;
                }
                let levels = squad
                    .iter()
                    .map(|pid| profile.owned_pets.get(pid).map_or(1, |p| p.level))
                    .collect();
                let display_name = guard
                    .accounts
                    .get(player_id)
                    .map_or_else(|| player_id.clone(), |a| a.display_name.clone());
                let rating_5v5 = guard
                    .ratings
                    .get(player_id)
                    .map_or(DEFAULT_ELO_RATING, |r| r.rating_5v5);
                out.push(DefenseTargetSummary {
                    player_id: player_id.clone(),
                    display_name,
                    rating_5v5,
                    squad_pet_ids: squad,
                    squad_levels: levels,
                });
            }
            out.sort_by(|a, b| {
                b.rating_5v5
                    .cmp(&a.rating_5v5)
                    .then_with(|| a.player_id.cmp(&b.player_id))
            });
            out.truncate(limit.clamp(1, 50));
            Ok(out)
        })
    }

    fn get_catalog_version(&self) -> BoxFuture<'_, Result<u64, RuntimeError>> {
        Box::pin(async move { Ok(self.inner.read().await.catalog_version) })
    }

    fn load_released_pet_catalog(
        &self,
    ) -> BoxFuture<'_, Result<ReleasedCatalogSnapshot, RuntimeError>> {
        Box::pin(async move {
            let guard = self.inner.read().await;
            let mut released = Vec::new();
            let mut disabled = Vec::new();
            let mut keys: Vec<_> = guard.pet_assets.keys().cloned().collect();
            keys.sort();
            for key in keys {
                let asset = &guard.pet_assets[&key];
                if asset.status == "released" {
                    released.push(asset.blueprint.clone());
                } else if asset.status == "disabled" {
                    disabled.push(key);
                }
            }
            Ok(ReleasedCatalogSnapshot {
                catalog_version: guard.catalog_version,
                released_pet_blueprints: released,
                disabled_pet_ids: disabled,
            })
        })
    }

    fn upsert_released_pet_asset(
        &self,
        pet_id: &str,
        _display_name: &str,
        _version: &str,
        blueprint: serde_json::Value,
        status: &str,
    ) -> BoxFuture<'_, Result<u64, RuntimeError>> {
        let pet_id = pet_id.to_string();
        let status = status.to_string();
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            guard.catalog_version += 1;
            guard
                .pet_assets
                .insert(pet_id, StoredPetAsset { status, blueprint });
            Ok(guard.catalog_version)
        })
    }

    fn ping(&self) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async { Ok(()) })
    }
}

pub struct PostgresStore {
    client: Mutex<tokio_postgres::Client>,
}

impl PostgresStore {
    pub async fn connect(database_url: &str) -> Result<Self, RuntimeError> {
        let (client, connection) = tokio_postgres::connect(database_url, NoTls)
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres connect failed: {err}")))?;
        tokio::spawn(async move {
            if let Err(err) = connection.await {
                eprintln!("aetheria-game-runtime postgres connection error: {err}");
            }
        });
        client
            .batch_execute(MIGRATION_SQL)
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres migration failed: {err}")))?;
        Ok(Self {
            client: Mutex::new(client),
        })
    }
}

impl PokiwarStore for PostgresStore {
    fn create_account_with_profile(
        &self,
        account: PlayerAccount,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<(PlayerAccount, PlayerProfile), RuntimeError>> {
        Box::pin(async move {
            let profile_json = serde_json::to_string(&profile).map_err(|err| {
                RuntimeError::Internal(format!("serialize profile failed: {err}"))
            })?;
            let normalized_username = account.username.as_ref().map(|u| u.to_ascii_lowercase());
            let mut client = self.client.lock().await;
            let tx = client.transaction().await.map_err(|err| {
                RuntimeError::Internal(format!("postgres begin tx failed: {err}"))
            })?;

            if let Some(ref uname) = normalized_username {
                let exists = tx
                    .query_opt(
                        "SELECT player_id FROM pokiwar_accounts WHERE LOWER(username) = $1",
                        &[uname],
                    )
                    .await
                    .map_err(|err| {
                        RuntimeError::Internal(format!("postgres query failed: {err}"))
                    })?;
                if exists.is_some() {
                    return Err(RuntimeError::Conflict(format!(
                        "username '{}' is already taken",
                        account.username.as_deref().unwrap_or("")
                    )));
                }
            }

            let inserted = tx
                .execute(
                    "INSERT INTO pokiwar_accounts (player_id, username, display_name, password_hash, is_guest) \
                     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (player_id) DO NOTHING",
                    &[
                        &account.player_id,
                        &normalized_username,
                        &account.display_name,
                        &account.password_hash,
                        &account.is_guest,
                    ],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres insert account failed: {err}")))?;
            if inserted == 0 {
                return Err(RuntimeError::Conflict(format!(
                    "account already exists for player '{}'",
                    account.player_id
                )));
            }

            tx.execute(
                "INSERT INTO pokiwar_profiles (player_id, profile_json) VALUES ($1, $2::text::jsonb)",
                &[&account.player_id, &profile_json],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres insert profile failed: {err}")))?;

            tx.execute(
                "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
                &[&account.player_id, &account.display_name],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres init rating failed: {err}")))?;

            tx.commit()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
            Ok((account, profile))
        })
    }

    fn get_account_by_id(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT player_id, username, display_name, password_hash, is_guest \
                     FROM pokiwar_accounts WHERE player_id = $1",
                    &[&player_id],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres query account failed: {err}"))
                })?;
            let Some(row) = row else {
                return Err(RuntimeError::NotFound(format!(
                    "account not found: '{player_id}'"
                )));
            };
            Ok(PlayerAccount {
                player_id: row.get(0),
                username: row.get(1),
                display_name: row.get(2),
                password_hash: row.get(3),
                is_guest: row.get(4),
            })
        })
    }

    fn get_account_by_username(
        &self,
        username: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let normalized = username.to_ascii_lowercase();
        let raw = username.to_string();
        Box::pin(async move {
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT player_id, username, display_name, password_hash, is_guest \
                     FROM pokiwar_accounts WHERE LOWER(username) = $1",
                    &[&normalized],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres query username failed: {err}"))
                })?;
            let Some(row) = row else {
                return Err(RuntimeError::NotFound(format!(
                    "account not found for username '{raw}'"
                )));
            };
            Ok(PlayerAccount {
                player_id: row.get(0),
                username: row.get(1),
                display_name: row.get(2),
                password_hash: row.get(3),
                is_guest: row.get(4),
            })
        })
    }

    fn upgrade_guest_account(
        &self,
        player_id: &str,
        username: &str,
        display_name: &str,
        password_hash: &str,
    ) -> BoxFuture<'_, Result<PlayerAccount, RuntimeError>> {
        let player_id = player_id.to_string();
        let normalized = username.to_ascii_lowercase();
        let raw_username = username.to_string();
        let display_name = display_name.to_string();
        let password_hash = password_hash.to_string();
        Box::pin(async move {
            let mut client = self.client.lock().await;
            let tx = client.transaction().await.map_err(|err| {
                RuntimeError::Internal(format!("postgres begin tx failed: {err}"))
            })?;

            let conflict = tx
                .query_opt(
                    "SELECT player_id FROM pokiwar_accounts WHERE LOWER(username) = $1 AND player_id <> $2",
                    &[&normalized, &player_id],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres query failed: {err}")))?;
            if conflict.is_some() {
                return Err(RuntimeError::Conflict(format!(
                    "username '{raw_username}' is already taken"
                )));
            }

            let row = tx
                .query_opt(
                    "SELECT is_guest FROM pokiwar_accounts WHERE player_id = $1 FOR UPDATE",
                    &[&player_id],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres lock account failed: {err}"))
                })?;
            let Some(row) = row else {
                return Err(RuntimeError::NotFound(format!(
                    "account not found: '{player_id}'"
                )));
            };
            let is_guest: bool = row.get(0);
            if !is_guest {
                return Err(RuntimeError::Conflict(
                    "account is already registered".to_string(),
                ));
            }

            tx.execute(
                "UPDATE pokiwar_accounts \
                 SET username = $2, display_name = $3, password_hash = $4, is_guest = FALSE, updated_at = NOW() \
                 WHERE player_id = $1",
                &[&player_id, &normalized, &display_name, &password_hash],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres upgrade account failed: {err}")))?;

            tx.execute(
                "UPDATE pokiwar_pvp_ratings SET display_name = $2, updated_at = NOW() WHERE player_id = $1",
                &[&player_id, &display_name],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres update rating name failed: {err}")))?;

            tx.commit()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;

            Ok(PlayerAccount {
                player_id,
                username: Some(normalized),
                display_name,
                password_hash: Some(password_hash),
                is_guest: false,
            })
        })
    }

    fn create_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let profile_json = serde_json::to_string(&profile).map_err(|err| {
                RuntimeError::Internal(format!("serialize profile failed: {err}"))
            })?;
            let mut client = self.client.lock().await;
            let tx = client.transaction().await.map_err(|err| {
                RuntimeError::Internal(format!("postgres begin tx failed: {err}"))
            })?;

            let display_name = format!("Trainer {}", &player_id[..player_id.len().min(8)]);
            tx.execute(
                "INSERT INTO pokiwar_accounts (player_id, display_name, is_guest) \
                 VALUES ($1, $2, TRUE) ON CONFLICT (player_id) DO NOTHING",
                &[&player_id, &display_name],
            )
            .await
            .map_err(|err| {
                RuntimeError::Internal(format!("postgres ensure account failed: {err}"))
            })?;

            let affected = tx
                .execute(
                    "INSERT INTO pokiwar_profiles (player_id, profile_json) \
                     VALUES ($1, $2::text::jsonb) \
                     ON CONFLICT (player_id) DO NOTHING",
                    &[&player_id, &profile_json],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres insert failed: {err}")))?;
            if affected == 0 {
                return Err(RuntimeError::Conflict(format!(
                    "profile already exists for player '{player_id}'"
                )));
            }

            tx.execute(
                "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
                &[&player_id, &display_name],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres init rating failed: {err}")))?;

            tx.commit()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
            Ok(profile)
        })
    }

    fn get_profile(&self, player_id: &str) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT profile_json::text FROM pokiwar_profiles WHERE player_id = $1",
                    &[&player_id],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres query failed: {err}")))?;
            let Some(row) = row else {
                return Err(RuntimeError::NotFound(format!(
                    "profile not found: '{player_id}'"
                )));
            };
            let raw: String = row.get(0);
            serde_json::from_str(&raw)
                .map_err(|err| RuntimeError::Internal(format!("corrupt profile json in db: {err}")))
        })
    }

    fn save_profile(
        &self,
        player_id: &str,
        profile: PlayerProfile,
    ) -> BoxFuture<'_, Result<PlayerProfile, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let profile_json = serde_json::to_string(&profile).map_err(|err| {
                RuntimeError::Internal(format!("serialize profile failed: {err}"))
            })?;
            let client = self.client.lock().await;
            let affected = client
                .execute(
                    "UPDATE pokiwar_profiles \
                     SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
                     WHERE player_id = $1",
                    &[&player_id, &profile_json],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres update failed: {err}")))?;
            if affected == 0 {
                return Err(RuntimeError::NotFound(format!(
                    "profile not found: '{player_id}'"
                )));
            }
            Ok(profile)
        })
    }

    fn create_session(&self, session: PveSession) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            let match_id = session.match_id.to_string();
            let config_json = serde_json::to_string(&session.config)
                .map_err(|err| RuntimeError::Internal(format!("serialize config failed: {err}")))?;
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
                    RuntimeError::Internal(format!("postgres insert session failed: {err}"))
                })?;
            Ok(())
        })
    }

    fn get_session(&self, match_id: Uuid) -> BoxFuture<'_, Result<PveSession, RuntimeError>> {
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
                .map_err(|err| RuntimeError::Internal(format!("postgres query session failed: {err}")))?;
            let Some(row) = row else {
                return Err(RuntimeError::NotFound(format!(
                    "session not found: {match_id}"
                )));
            };
            let config_raw: String = row.get(4);
            let config: CombatConfig = serde_json::from_str(&config_raw).map_err(|err| {
                RuntimeError::Internal(format!("corrupt config json in db: {err}"))
            })?;
            let status_raw: String = row.get(5);
            let status = SessionStatus::parse(&status_raw)?;
            let seed_i64: i64 = row.get(3);
            let hash_i64: Option<i64> = row.get(6);
            Ok(PveSession {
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
    ) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            if new_status == SessionStatus::Pending {
                return Err(RuntimeError::Internal(
                    "cannot finalize session back to pending".to_string(),
                ));
            }
            let match_id_str = match_id.to_string();
            let hash_i64 = final_state_hash as i64;
            let profile_json = updated_profile
                .as_ref()
                .map(serde_json::to_string)
                .transpose()
                .map_err(|err| {
                    RuntimeError::Internal(format!("serialize profile failed: {err}"))
                })?;

            let mut client = self.client.lock().await;
            let tx = client.transaction().await.map_err(|err| {
                RuntimeError::Internal(format!("postgres begin tx failed: {err}"))
            })?;

            let row = tx
                .query_opt(
                    "SELECT player_id, status FROM pokiwar_pve_sessions WHERE match_id = $1::text::uuid FOR UPDATE",
                    &[&match_id_str],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres lock session failed: {err}")))?;
            let Some(row) = row else {
                return Err(RuntimeError::NotFound(format!(
                    "session not found: {match_id}"
                )));
            };
            let player_id: String = row.get(0);
            let status_raw: String = row.get(1);
            let status = SessionStatus::parse(&status_raw)?;
            if status != SessionStatus::Pending {
                return Err(RuntimeError::Conflict(format!(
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
                        RuntimeError::Internal(format!("postgres update profile failed: {err}"))
                    })?;
                if updated == 0 {
                    return Err(RuntimeError::NotFound(format!(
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
                RuntimeError::Internal(format!("postgres finalize session failed: {err}"))
            })?;

            tx.commit()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
            Ok(())
        })
    }

    fn get_or_init_rating(
        &self,
        player_id: &str,
    ) -> BoxFuture<'_, Result<PvpRatingRecord, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT player_id, display_name, rating_1v1, wins_1v1, losses_1v1, \
                     rating_3v3, wins_3v3, losses_3v3, rating_5v5, wins_5v5, losses_5v5 \
                     FROM pokiwar_pvp_ratings WHERE player_id = $1",
                    &[&player_id],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres query rating failed: {err}"))
                })?;
            if let Some(row) = row {
                return Ok(row_to_rating(&row));
            }
            let acc_row = client
                .query_opt(
                    "SELECT display_name FROM pokiwar_accounts WHERE player_id = $1",
                    &[&player_id],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres query account failed: {err}"))
                })?;
            let display_name = acc_row.map_or_else(|| player_id.clone(), |r| r.get(0));
            client
                .execute(
                    "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
                    &[&player_id, &display_name],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres init rating failed: {err}")))?;
            Ok(PvpRatingRecord::default_for(player_id, display_name))
        })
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
            let mut client = self.client.lock().await;
            let tx = client.transaction().await.map_err(|err| {
                RuntimeError::Internal(format!("postgres begin tx failed: {err}"))
            })?;

            let match_id_str = record.match_id.to_string();
            let turns_i32 = record.turns_played as i32;
            let hash_i64 = record.final_state_hash as i64;
            tx.execute(
                "INSERT INTO pokiwar_pvp_matches \
                 (match_id, mode, player_a_id, player_b_id, winner_id, end_reason, rating_delta_a, rating_delta_b, turns_played, final_state_hash) \
                 VALUES ($1::text::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
                &[
                    &match_id_str,
                    &record.mode.as_str(),
                    &record.player_a_id,
                    &record.player_b_id,
                    &record.winner_id,
                    &record.end_reason,
                    &record.rating_delta_a,
                    &record.rating_delta_b,
                    &turns_i32,
                    &hash_i64,
                ],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres insert pvp match failed: {err}")))?;

            let won_a = record.winner_id.as_ref().map(|w| w == &record.player_a_id);
            let won_b = record.winner_id.as_ref().map(|w| w == &record.player_b_id);

            let rec_a = update_pg_rating_and_beri(
                &tx,
                &record.player_a_id,
                record.mode,
                rating_a_after,
                won_a,
                beri_a_bonus,
            )
            .await?;

            let rec_b = if rating_b_after.is_some() || beri_b_bonus > 0 {
                Some(
                    update_pg_rating_and_beri(
                        &tx,
                        &record.player_b_id,
                        record.mode,
                        rating_b_after,
                        won_b,
                        beri_b_bonus,
                    )
                    .await?,
                )
            } else {
                None
            };

            tx.commit()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
            Ok((rec_a, rec_b))
        })
    }

    fn get_leaderboard(
        &self,
        mode: PvpMode,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<LeaderboardEntry>, RuntimeError>> {
        Box::pin(async move {
            let lim = i64::try_from(limit.clamp(1, 100)).unwrap_or(50);
            let query = match mode {
                PvpMode::Solo1v1 => {
                    "SELECT player_id, display_name, rating_1v1, wins_1v1, losses_1v1 \
                     FROM pokiwar_pvp_ratings ORDER BY rating_1v1 DESC, wins_1v1 DESC, player_id ASC LIMIT $1"
                }
                PvpMode::Free3v3 => {
                    "SELECT player_id, display_name, rating_3v3, wins_3v3, losses_3v3 \
                     FROM pokiwar_pvp_ratings ORDER BY rating_3v3 DESC, wins_3v3 DESC, player_id ASC LIMIT $1"
                }
                PvpMode::Domain5v5 => {
                    "SELECT player_id, display_name, rating_5v5, wins_5v5, losses_5v5 \
                     FROM pokiwar_pvp_ratings ORDER BY rating_5v5 DESC, wins_5v5 DESC, player_id ASC LIMIT $1"
                }
            };
            let client = self.client.lock().await;
            let rows = client.query(query, &[&lim]).await.map_err(|err| {
                RuntimeError::Internal(format!("postgres leaderboard failed: {err}"))
            })?;
            Ok(rows
                .into_iter()
                .enumerate()
                .map(|(idx, row)| LeaderboardEntry {
                    rank: idx + 1,
                    player_id: row.get(0),
                    display_name: row.get(1),
                    rating: row.get(2),
                    wins: row.get(3),
                    losses: row.get(4),
                })
                .collect())
        })
    }

    fn get_pvp_history(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<PvpMatchRecord>, RuntimeError>> {
        let player_id = player_id.to_string();
        let lim = i64::try_from(limit.clamp(1, 50)).unwrap_or(20);
        Box::pin(async move {
            let client = self.client.lock().await;
            let rows = client
                .query(
                    "SELECT match_id::text, mode, player_a_id, player_b_id, winner_id, end_reason, \
                     rating_delta_a, rating_delta_b, turns_played, final_state_hash \
                     FROM pokiwar_pvp_matches \
                     WHERE player_a_id = $1 OR player_b_id = $1 \
                     ORDER BY created_at DESC LIMIT $2",
                    &[&player_id, &lim],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres history failed: {err}")))?;
            let mut out = Vec::with_capacity(rows.len());
            for row in rows {
                let id_str: String = row.get(0);
                let match_id = Uuid::parse_str(&id_str)
                    .map_err(|err| RuntimeError::Internal(format!("invalid uuid in db: {err}")))?;
                let mode_str: String = row.get(1);
                let mode = PvpMode::parse(&mode_str)?;
                let turns_i32: i32 = row.get(8);
                let hash_i64: i64 = row.get(9);
                out.push(PvpMatchRecord {
                    match_id,
                    mode,
                    player_a_id: row.get(2),
                    player_b_id: row.get(3),
                    winner_id: row.get(4),
                    end_reason: row.get(5),
                    rating_delta_a: row.get(6),
                    rating_delta_b: row.get(7),
                    turns_played: turns_i32.max(0) as u32,
                    final_state_hash: hash_i64 as u64,
                });
            }
            Ok(out)
        })
    }

    fn list_5v5_targets(
        &self,
        exclude_player_id: Option<&str>,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<DefenseTargetSummary>, RuntimeError>> {
        let exclude = exclude_player_id.map(ToOwned::to_owned);
        let lim = i64::try_from(limit.clamp(1, 50)).unwrap_or(20);
        Box::pin(async move {
            let client = self.client.lock().await;
            let rows = client
                .query(
                    "SELECT p.player_id, a.display_name, COALESCE(r.rating_5v5, 1000), p.profile_json::text \
                     FROM pokiwar_profiles p \
                     JOIN pokiwar_accounts a ON a.player_id = p.player_id \
                     LEFT JOIN pokiwar_pvp_ratings r ON r.player_id = p.player_id \
                     WHERE ($1::text IS NULL OR p.player_id <> $1) \
                     ORDER BY COALESCE(r.rating_5v5, 1000) DESC, p.player_id ASC \
                     LIMIT $2",
                    &[&exclude, &lim],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres 5v5 targets failed: {err}")))?;
            let mut out = Vec::new();
            for row in rows {
                let player_id: String = row.get(0);
                let display_name: String = row.get(1);
                let rating_5v5: i32 = row.get(2);
                let raw_profile: String = row.get(3);
                let Ok(profile) = serde_json::from_str::<PlayerProfile>(&raw_profile) else {
                    continue;
                };
                let squad = if !profile.squads.pvp_5v5_defense.is_empty() {
                    profile.squads.pvp_5v5_defense.clone()
                } else if let Some(active) = &profile.active_pet_id {
                    vec![active.clone()]
                } else {
                    profile.owned_pets.keys().take(5).cloned().collect()
                };
                if squad.is_empty() {
                    continue;
                }
                let levels = squad
                    .iter()
                    .map(|pid| profile.owned_pets.get(pid).map_or(1, |p| p.level))
                    .collect();
                out.push(DefenseTargetSummary {
                    player_id,
                    display_name,
                    rating_5v5,
                    squad_pet_ids: squad,
                    squad_levels: levels,
                });
            }
            Ok(out)
        })
    }

    fn get_catalog_version(&self) -> BoxFuture<'_, Result<u64, RuntimeError>> {
        Box::pin(async move {
            let client = self.client.lock().await;
            let row = client
                .query_opt(
                    "SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE",
                    &[],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres catalog version failed: {err}"))
                })?;
            let version: i64 = row.map_or(0, |r| r.get(0));
            Ok(version.max(0) as u64)
        })
    }

    fn load_released_pet_catalog(
        &self,
    ) -> BoxFuture<'_, Result<ReleasedCatalogSnapshot, RuntimeError>> {
        Box::pin(async move {
            let client = self.client.lock().await;
            let ver_row = client
                .query_opt(
                    "SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE",
                    &[],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres catalog version failed: {err}"))
                })?;
            let catalog_version = ver_row.map_or(0i64, |r| r.get(0)).max(0) as u64;

            let asset_rows = client
                .query(
                    "SELECT asset_key, status, (active_manifest->'payload'->'blueprint')::text \
                     FROM game_assets \
                     WHERE asset_type = 'pet' \
                     ORDER BY asset_key ASC",
                    &[],
                )
                .await
                .map_err(|err| {
                    RuntimeError::Internal(format!("postgres load game_assets failed: {err}"))
                })?;

            let mut seen_keys = std::collections::HashSet::new();
            let mut released_pet_blueprints = Vec::new();
            let mut disabled_pet_ids = Vec::new();
            for row in asset_rows {
                let asset_key: String = row.get(0);
                let status: String = row.get(1);
                let blueprint_text: Option<String> = row.get(2);
                seen_keys.insert(asset_key.clone());
                if status == "disabled" {
                    disabled_pet_ids.push(asset_key);
                } else if status == "released"
                    && let Some(raw_bp) = blueprint_text
                    && let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_bp)
                {
                    released_pet_blueprints.push(val);
                }
            }

            let pet_rows = client
                .query(
                    "SELECT pet_id, status, blueprint::text FROM pets ORDER BY pet_id ASC",
                    &[],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres load pets failed: {err}")))?;
            for row in pet_rows {
                let pet_id: String = row.get(0);
                if seen_keys.contains(&pet_id) {
                    continue;
                }
                let status: String = row.get(1);
                let raw_bp: String = row.get(2);
                if status == "disabled" {
                    disabled_pet_ids.push(pet_id);
                } else if status == "released"
                    && let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_bp)
                {
                    released_pet_blueprints.push(val);
                }
            }

            Ok(ReleasedCatalogSnapshot {
                catalog_version,
                released_pet_blueprints,
                disabled_pet_ids,
            })
        })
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
            let manifest_json = serde_json::json!({
                "schema_version": "3.3.0",
                "asset_type": "pet",
                "asset_key": pet_id,
                "version": version,
                "payload": {
                    "blueprint": blueprint,
                }
            })
            .to_string();
            let prefix = format!("bundles/pet/{pet_id}/{version}/");
            let mut client = self.client.lock().await;
            let tx = client
                .transaction()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;
            tx.execute(
                "INSERT INTO game_assets \
                 (asset_type, asset_key, display_name, status, active_version, active_r2_prefix, active_manifest, updated_by) \
                 VALUES ('pet', $1, $2, $3, $4, $5, $6::text::jsonb, 'runtime_sync') \
                 ON CONFLICT (asset_type, asset_key) DO UPDATE SET \
                 display_name = EXCLUDED.display_name, \
                 status = EXCLUDED.status, \
                 active_version = EXCLUDED.active_version, \
                 active_r2_prefix = EXCLUDED.active_r2_prefix, \
                 active_manifest = EXCLUDED.active_manifest, \
                 updated_at = NOW()",
                &[&pet_id, &display_name, &status, &version, &prefix, &manifest_json],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres upsert game_assets failed: {err}")))?;
            let ver_row = tx
                .query_one(
                    "UPDATE game_catalog_state \
                     SET active_catalog_version = active_catalog_version + 1, updated_at = NOW() \
                     WHERE singleton = TRUE \
                     RETURNING active_catalog_version",
                    &[],
                )
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres bump catalog_version failed: {err}")))?;
            tx.commit()
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres commit catalog tx failed: {err}")))?;
            let new_ver: i64 = ver_row.get(0);
            Ok(new_ver.max(0) as u64)
        })
    }

    fn ping(&self) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            let client = self.client.lock().await;
            client
                .query_one("SELECT 1", &[])
                .await
                .map_err(|err| RuntimeError::Internal(format!("postgres ping failed: {err}")))?;
            Ok(())
        })
    }
}

fn row_to_rating(row: &tokio_postgres::Row) -> PvpRatingRecord {
    PvpRatingRecord {
        player_id: row.get(0),
        display_name: row.get(1),
        rating_1v1: row.get(2),
        wins_1v1: row.get(3),
        losses_1v1: row.get(4),
        rating_3v3: row.get(5),
        wins_3v3: row.get(6),
        losses_3v3: row.get(7),
        rating_5v5: row.get(8),
        wins_5v5: row.get(9),
        losses_5v5: row.get(10),
    }
}

async fn update_pg_rating_and_beri(
    tx: &tokio_postgres::Transaction<'_>,
    player_id: &str,
    mode: PvpMode,
    new_rating: Option<i32>,
    won: Option<bool>,
    beri_bonus: u64,
) -> Result<PvpRatingRecord, RuntimeError> {
    let acc_row = tx
        .query_opt(
            "SELECT display_name FROM pokiwar_accounts WHERE player_id = $1",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query account failed: {err}")))?;
    let display_name = acc_row.map_or_else(|| player_id.to_string(), |r| r.get(0));
    tx.execute(
        "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
        &[&player_id, &display_name],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres ensure rating failed: {err}")))?;

    let row = tx
        .query_one(
            "SELECT player_id, display_name, rating_1v1, wins_1v1, losses_1v1, \
             rating_3v3, wins_3v3, losses_3v3, rating_5v5, wins_5v5, losses_5v5 \
             FROM pokiwar_pvp_ratings WHERE player_id = $1 FOR UPDATE",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres lock rating failed: {err}")))?;
    let mut rec = row_to_rating(&row);
    if let Some(rating) = new_rating {
        rec.apply_outcome(mode, rating, won);
        tx.execute(
            "UPDATE pokiwar_pvp_ratings SET \
             rating_1v1 = $2, wins_1v1 = $3, losses_1v1 = $4, \
             rating_3v3 = $5, wins_3v3 = $6, losses_3v3 = $7, \
             rating_5v5 = $8, wins_5v5 = $9, losses_5v5 = $10, \
             updated_at = NOW() WHERE player_id = $1",
            &[
                &player_id,
                &rec.rating_1v1,
                &rec.wins_1v1,
                &rec.losses_1v1,
                &rec.rating_3v3,
                &rec.wins_3v3,
                &rec.losses_3v3,
                &rec.rating_5v5,
                &rec.wins_5v5,
                &rec.losses_5v5,
            ],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres update rating failed: {err}")))?;
    }

    if beri_bonus > 0
        && let Some(p_row) = tx
            .query_opt(
                "SELECT profile_json::text FROM pokiwar_profiles WHERE player_id = $1 FOR UPDATE",
                &[&player_id],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres lock profile failed: {err}")))?
    {
        let raw: String = p_row.get(0);
        let mut profile: PlayerProfile = serde_json::from_str(&raw)
            .map_err(|err| RuntimeError::Internal(format!("corrupt profile json in db: {err}")))?;
        profile.beri = profile.beri.saturating_add(beri_bonus);
        let updated_json = serde_json::to_string(&profile)
            .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;
        tx.execute(
            "UPDATE pokiwar_profiles SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() WHERE player_id = $1",
            &[&player_id, &updated_json],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres update profile beri failed: {err}")))?;
    }

    Ok(rec)
}
