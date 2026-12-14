pub mod manager;
pub mod protocol;
pub mod room;
pub mod roster;
pub mod settlement;
pub mod ws;

use std::sync::Arc;

use aetheria_pet_arena::PvpMode;
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, Uri},
};
use serde::Serialize;

use crate::{
    error::RuntimeError,
    features::{
        auth::{extract_bearer_claims, validate_player_id},
        persistence::{DefenseTargetSummary, LeaderboardEntry, PvpMatchRecord},
        runtime::RuntimeAppState,
    },
};

pub fn parse_query_param(uri: &Uri, key: &str) -> Option<String> {
    let query = uri.query()?;
    for pair in query.split('&') {
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        if k == key {
            return Some(v.to_string());
        }
    }
    None
}

#[derive(Serialize)]
pub struct LeaderboardResponse {
    pub mode: PvpMode,
    pub entries: Vec<LeaderboardEntry>,
}

#[derive(Serialize)]
pub struct PvpHistoryResponse {
    pub player_id: String,
    pub matches: Vec<PvpMatchRecord>,
}

#[derive(Serialize)]
pub struct Targets5v5Response {
    pub targets: Vec<DefenseTargetSummary>,
}

pub async fn get_leaderboard(
    State(state): State<Arc<RuntimeAppState>>,
    uri: Uri,
) -> Result<Json<LeaderboardResponse>, RuntimeError> {
    let mode = match parse_query_param(&uri, "mode").as_deref() {
        Some(raw) => PvpMode::parse(raw)?,
        None => PvpMode::Solo1v1,
    };
    let limit = parse_query_param(&uri, "limit")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(50);
    let entries = state.store.get_leaderboard(mode, limit).await?;
    Ok(Json(LeaderboardResponse { mode, entries }))
}

pub async fn get_pvp_history(
    State(state): State<Arc<RuntimeAppState>>,
    Path(player_id): Path<String>,
) -> Result<Json<PvpHistoryResponse>, RuntimeError> {
    validate_player_id(&player_id)?;
    let matches = state.store.get_pvp_history(&player_id, 20).await?;
    Ok(Json(PvpHistoryResponse { player_id, matches }))
}

pub async fn get_5v5_targets(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
) -> Result<Json<Targets5v5Response>, RuntimeError> {
    let exclude = extract_bearer_claims(&headers, &state.tokens)
        .ok()
        .flatten()
        .map(|c| c.sub);
    let targets = state.store.list_5v5_targets(exclude.as_deref(), 20).await?;
    Ok(Json(Targets5v5Response { targets }))
}
