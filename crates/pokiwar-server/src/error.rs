use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use pokiwar_progression::ProgressionError;
use serde::Serialize;

/// HTTP & domain error type returned by `pokiwar-server` handlers and stores.
#[derive(Debug, Clone, Eq, PartialEq)]
pub enum ServerError {
    BadRequest(String),
    NotFound(String),
    Conflict(String),
    ReplayRejected(String),
    Progression(ProgressionError),
    Internal(String),
}

impl From<ProgressionError> for ServerError {
    fn from(value: ProgressionError) -> Self {
        Self::Progression(value)
    }
}

#[derive(Serialize)]
struct ErrorBody<'a> {
    error: &'a str,
    message: String,
}

impl ServerError {
    #[must_use]
    pub const fn status_and_code(&self) -> (StatusCode, &'static str) {
        match self {
            Self::BadRequest(_) => (StatusCode::BAD_REQUEST, "bad_request"),
            Self::NotFound(_) => (StatusCode::NOT_FOUND, "not_found"),
            Self::Conflict(_) => (StatusCode::CONFLICT, "conflict"),
            Self::ReplayRejected(_) => (StatusCode::BAD_REQUEST, "replay_rejected"),
            Self::Progression(err) => match err {
                ProgressionError::StageNotFound(_) | ProgressionError::PetNotFound(_) => {
                    (StatusCode::NOT_FOUND, "not_found")
                }
                ProgressionError::PetAlreadyOwned(_) | ProgressionError::AlreadyMaxLevel { .. } => {
                    (StatusCode::CONFLICT, "conflict")
                }
                ProgressionError::StageLocked { .. }
                | ProgressionError::PetNotOwned(_)
                | ProgressionError::StarterMustBeBasic { .. }
                | ProgressionError::InvalidLevel { .. }
                | ProgressionError::InsufficientResources { .. }
                | ProgressionError::CannotEvolve { .. }
                | ProgressionError::LevelTooLowForEvolution { .. }
                | ProgressionError::InvalidOrbTier(_) => {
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

impl std::fmt::Display for ServerError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BadRequest(msg)
            | Self::NotFound(msg)
            | Self::Conflict(msg)
            | Self::ReplayRejected(msg)
            | Self::Internal(msg) => f.write_str(msg),
            Self::Progression(err) => err.fmt(f),
        }
    }
}

impl std::error::Error for ServerError {}

impl IntoResponse for ServerError {
    fn into_response(self) -> Response {
        let (status, code) = self.status_and_code();
        let body = ErrorBody {
            error: code,
            message: self.to_string(),
        };
        (status, Json(body)).into_response()
    }
}
