use std::collections::HashMap;

use aetheria_pet_arena::{DEFAULT_ELO_RATING, PvpMode};
use pokiwar_combat_core::CombatAction;
use pokiwar_progression::PlayerProfile;
use tokio::sync::RwLock;
use uuid::Uuid;

use super::{
    PokiwarStore,
    models::{
        BoxFuture, DefenseTargetSummary, LeaderboardEntry, PlayerAccount, PveSession,
        PvpMatchRecord, PvpRatingRecord, ReleasedCatalogSnapshot, ReplayRecord, ReplaySummary,
        SessionStatus,
    },
};
use crate::error::RuntimeError;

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
    replays: HashMap<Uuid, ReplayRecord>,
    replay_order: Vec<Uuid>,
    pve_actions: HashMap<Uuid, Vec<CombatAction>>,
    catalog_version: u64,
    pet_assets: HashMap<String, StoredPetAsset>,
}

/// Thread-safe in-memory [`PokiwarStore`] implementation for isolated unit/API tests and local fallback.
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
                .map_or_else(|| player_id.clone(), |a| a.display_name.clone());
            let created = PvpRatingRecord::default_for(&player_id, display_name);
            guard.ratings.insert(player_id, created.clone());
            Ok(created)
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

    fn save_match_replay(
        &self,
        replay: ReplayRecord,
        pve_actions: Option<Vec<CombatAction>>,
    ) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async move {
            let mut guard = self.inner.write().await;
            let id = replay.match_id;
            if let Some(actions) = pve_actions {
                guard.pve_actions.insert(id, actions);
            }
            if !guard.replays.contains_key(&id) {
                guard.replay_order.push(id);
            }
            guard.replays.insert(id, replay);
            Ok(())
        })
    }

    fn get_match_replay(
        &self,
        match_id: Uuid,
    ) -> BoxFuture<'_, Result<ReplayRecord, RuntimeError>> {
        Box::pin(async move {
            let guard = self.inner.read().await;
            guard
                .replays
                .get(&match_id)
                .cloned()
                .ok_or_else(|| RuntimeError::NotFound(format!("replay not found: {match_id}")))
        })
    }

    fn list_player_replays(
        &self,
        player_id: &str,
        limit: usize,
    ) -> BoxFuture<'_, Result<Vec<ReplaySummary>, RuntimeError>> {
        let player_id = player_id.to_string();
        Box::pin(async move {
            let guard = self.inner.read().await;
            let lim = limit.clamp(1, 50);
            Ok(guard
                .replay_order
                .iter()
                .rev()
                .filter_map(|id| guard.replays.get(id))
                .filter(|r| {
                    r.player_a_id == player_id
                        || r.player_b_id.as_deref() == Some(player_id.as_str())
                })
                .take(lim)
                .map(ReplayRecord::summary)
                .collect())
        })
    }

    fn ping(&self) -> BoxFuture<'_, Result<(), RuntimeError>> {
        Box::pin(async { Ok(()) })
    }
}
