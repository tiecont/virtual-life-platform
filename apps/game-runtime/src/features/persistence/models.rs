use std::{
    future::Future,
    pin::Pin,
    time::{SystemTime, UNIX_EPOCH},
};

use aetheria_pet_arena::{DEFAULT_ELO_RATING, PvpMode};
use pokiwar_combat_core::{CombatAction, CombatConfig, Side};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::RuntimeError;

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

    pub fn apply_outcome(&mut self, mode: PvpMode, new_rating: i32, won: Option<bool>) {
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

/// Active released asset record compatible with `@aetheria/asset-manifest-core` `ActiveAssetRecord`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RuntimeAssetRecord {
    pub asset_type: String,
    pub asset_key: String,
    pub display_name: String,
    pub status: String,
    pub active_version: String,
    pub active_r2_prefix: String,
    pub active_manifest: serde_json::Value,
    pub updated_at: String,
}

/// Universal Asset Control Tower `GET /api/catalog/manifest` payload served by `game-runtime`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RuntimeAssetManifestResponse {
    pub catalog_version: u64,
    pub unchanged: bool,
    pub assets: Vec<RuntimeAssetRecord>,
    pub updated_at: String,
}

/// Daily per-player World Boss raid progress persisted by `day_bucket` and `player_id`.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct WorldBossPlayerCycle {
    pub day_bucket: u64,
    pub player_id: String,
    pub attempts_used: u32,
    pub best_single_damage: u64,
    pub total_damage: u64,
    pub claimed_milestones: Vec<u32>,
}

/// Server-issued deterministic World Boss raid session awaiting replay verification.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct WorldBossSession {
    pub match_id: Uuid,
    pub day_bucket: u64,
    pub player_id: String,
    pub boss_pet_id: String,
    pub player_pet_id: String,
    pub seed: u64,
    pub config: CombatConfig,
    pub status: SessionStatus,
    pub damage_dealt: u32,
    pub final_state_hash: Option<u64>,
}

/// Ranked entry in the daily World Boss raid damage leaderboard.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct WorldBossLeaderboardEntry {
    pub rank: u32,
    pub player_id: String,
    pub display_name: String,
    pub total_damage: u64,
    pub best_single_damage: u64,
    pub attempts_used: u32,
    pub latest_match_id: Option<Uuid>,
}

/// Deterministic combat round payload stored inside a shareable [`ReplayRecord`].
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ReplayRound {
    pub seed: String,
    pub config: CombatConfig,
    pub actions: Vec<CombatAction>,
}

/// Full deterministic match replay record returned by `GET /api/pokiwar/v1/replays/{match_id}`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ReplayRecord {
    pub match_id: Uuid,
    pub match_kind: String,
    pub player_a_id: String,
    pub player_b_id: Option<String>,
    pub player_a_name: String,
    pub player_b_name: String,
    pub winner_side: Option<Side>,
    pub end_reason: String,
    pub turns_played: u32,
    pub final_state_hash: String,
    pub created_at: String,
    pub rounds: Vec<ReplayRound>,
}

/// Compact replay listing summary returned by `GET /api/pokiwar/v1/replays/player/{player_id}`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ReplaySummary {
    pub match_id: Uuid,
    pub match_kind: String,
    pub player_a_id: String,
    pub player_b_id: Option<String>,
    pub player_a_name: String,
    pub player_b_name: String,
    pub winner_side: Option<Side>,
    pub end_reason: String,
    pub turns_played: u32,
    pub created_at: String,
}

impl ReplayRecord {
    #[must_use]
    pub fn summary(&self) -> ReplaySummary {
        ReplaySummary {
            match_id: self.match_id,
            match_kind: self.match_kind.clone(),
            player_a_id: self.player_a_id.clone(),
            player_b_id: self.player_b_id.clone(),
            player_a_name: self.player_a_name.clone(),
            player_b_name: self.player_b_name.clone(),
            winner_side: self.winner_side,
            end_reason: self.end_reason.clone(),
            turns_played: self.turns_played,
            created_at: self.created_at.clone(),
        }
    }
}

#[must_use]
pub fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

#[must_use]
pub fn format_epoch_iso_utc(epoch_secs: u64) -> String {
    let days = (epoch_secs / 86_400) as i64;
    let rem = epoch_secs % 86_400;
    let hour = rem / 3600;
    let minute = (rem % 3600) / 60;
    let second = rem % 60;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}
