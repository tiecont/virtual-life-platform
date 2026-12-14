use std::{future::Future, pin::Pin};

use aetheria_pet_arena::{DEFAULT_ELO_RATING, PvpMode};
use pokiwar_combat_core::CombatConfig;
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
