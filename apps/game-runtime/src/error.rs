use aetheria_pet_arena::{ReplayError, TeamBattleError};
use aetheria_security::player_auth::PlayerAuthError;
use axum::{
    Json,
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use pokiwar_progression::ProgressionError;
use serde::Serialize;

#[derive(Debug, Clone, Eq, PartialEq)]
pub enum RuntimeError {
    BadRequest(String),
    Unauthorized(String),
    Forbidden(String),
    NotFound(String),
    Conflict(String),
    ReplayRejected(String),
    TooManyRequests {
        message: String,
        retry_after_secs: u64,
    },
    Progression(ProgressionError),
    TeamBattle(String),
    Internal(String),
}

impl From<ProgressionError> for RuntimeError {
    fn from(value: ProgressionError) -> Self {
        Self::Progression(value)
    }
}

impl From<ReplayError> for RuntimeError {
    fn from(value: ReplayError) -> Self {
        match value {
            ReplayError::StartFailed(msg) => Self::Internal(msg),
            ReplayError::Rejected(msg) => Self::ReplayRejected(msg),
        }
    }
}

impl From<TeamBattleError> for RuntimeError {
    fn from(value: TeamBattleError) -> Self {
        match value {
            TeamBattleError::InvalidRoster(msg) => Self::BadRequest(msg),
            TeamBattleError::MatchFinished => Self::Conflict("match has already ended".to_string()),
            TeamBattleError::WrongActor => Self::Forbidden("not this player's turn".to_string()),
            TeamBattleError::Combat(err) => Self::BadRequest(err.to_string()),
        }
    }
}

impl From<PlayerAuthError> for RuntimeError {
    fn from(value: PlayerAuthError) -> Self {
        match value {
            PlayerAuthError::InvalidToken | PlayerAuthError::Expired => {
                Self::Unauthorized(value.to_string())
            }
            PlayerAuthError::TokenCreationFailed | PlayerAuthError::WeakSecret => {
                Self::Internal(value.to_string())
            }
        }
    }
}

#[derive(Serialize)]
struct ErrorBody<'a> {
    error: &'a str,
    message: String,
}

impl RuntimeError {
    #[must_use]
    pub const fn status_and_code(&self) -> (StatusCode, &'static str) {
        match self {
            Self::BadRequest(_) => (StatusCode::BAD_REQUEST, "bad_request"),
            Self::Unauthorized(_) => (StatusCode::UNAUTHORIZED, "unauthorized"),
            Self::Forbidden(_) => (StatusCode::FORBIDDEN, "forbidden"),
            Self::NotFound(_) => (StatusCode::NOT_FOUND, "not_found"),
            Self::Conflict(_) => (StatusCode::CONFLICT, "conflict"),
            Self::ReplayRejected(_) => (StatusCode::BAD_REQUEST, "replay_rejected"),
            Self::TooManyRequests { .. } => (StatusCode::TOO_MANY_REQUESTS, "rate_limited"),
            Self::TeamBattle(_) => (StatusCode::BAD_REQUEST, "pvp_rejected"),
            Self::Progression(err) => match err {
                ProgressionError::StageNotFound(_)
                | ProgressionError::PetNotFound(_)
                | ProgressionError::CardNotFound(_)
                | ProgressionError::QuestNotFound(_)
                | ProgressionError::WorldBossMilestoneNotFound(_)
                | ProgressionError::BannerNotFound(_)
                | ProgressionError::ShopItemNotFound(_)
                | ProgressionError::RuneNotFound(_)
                | ProgressionError::MailNotFound(_) => (StatusCode::NOT_FOUND, "not_found"),
                ProgressionError::PetAlreadyOwned(_)
                | ProgressionError::AlreadyMaxLevel { .. }
                | ProgressionError::CardAlreadyMaxLevel { .. }
                | ProgressionError::QuestAlreadyClaimed(_)
                | ProgressionError::WorldBossMilestoneAlreadyClaimed(_)
                | ProgressionError::MailAlreadyClaimed(_) => (StatusCode::CONFLICT, "conflict"),
                ProgressionError::StageLocked { .. }
                | ProgressionError::PetNotOwned(_)
                | ProgressionError::CardNotOwned(_)
                | ProgressionError::StarterMustBeBasic { .. }
                | ProgressionError::InvalidLevel { .. }
                | ProgressionError::InsufficientResources { .. }
                | ProgressionError::CannotEvolve { .. }
                | ProgressionError::LevelTooLowForEvolution { .. }
                | ProgressionError::InvalidOrbTier(_)
                | ProgressionError::InvalidBatchCount(_)
                | ProgressionError::InvalidSquad { .. }
                | ProgressionError::QuestNotCompleted { .. }
                | ProgressionError::WorldBossAttemptsExhausted { .. }
                | ProgressionError::WorldBossMilestoneNotReached { .. }
                | ProgressionError::InvalidOperation(_)
                | ProgressionError::ShopLimitReached { .. }
                | ProgressionError::TowerFloorLocked { .. } => {
                    (StatusCode::BAD_REQUEST, "progression_rejected")
                }
                ProgressionError::Io(_)
                | ProgressionError::Json(_)
                | ProgressionError::CatalogInvalid(_) => {
                    (StatusCode::INTERNAL_SERVER_ERROR, "internal_error")
                }
            },
            Self::Internal(_) => (StatusCode::INTERNAL_SERVER_ERROR, "internal_error"),
        }
    }
}

impl std::fmt::Display for RuntimeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BadRequest(msg)
            | Self::Unauthorized(msg)
            | Self::Forbidden(msg)
            | Self::NotFound(msg)
            | Self::Conflict(msg)
            | Self::ReplayRejected(msg)
            | Self::TooManyRequests { message: msg, .. }
            | Self::TeamBattle(msg)
            | Self::Internal(msg) => f.write_str(msg),
            Self::Progression(err) => err.fmt(f),
        }
    }
}

impl std::error::Error for RuntimeError {}

impl IntoResponse for RuntimeError {
    fn into_response(self) -> Response {
        let retry_after = match &self {
            Self::TooManyRequests {
                retry_after_secs, ..
            } => Some(*retry_after_secs),
            _ => None,
        };
        let (status, code) = self.status_and_code();
        let body = ErrorBody {
            error: code,
            message: self.to_string(),
        };
        let mut response = (status, Json(body)).into_response();
        if let Some(secs) = retry_after
            && let Ok(val) = HeaderValue::from_str(&secs.max(1).to_string())
        {
            response.headers_mut().insert(header::RETRY_AFTER, val);
        }
        response
    }
}
