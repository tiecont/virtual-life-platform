use std::{
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    extract::{Path, Request, State},
    http::{HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use pokiwar_combat_core::{CombatAction, CombatConfig, MatchEndReason, Side};
use pokiwar_progression::{
    EvolutionOutcome, LevelUpOutcome, OrbOpenOutcome, PlayerProfile, ProgressionCatalog,
    SplitMix64, StageWinOutcome, build_pve_match_config, evolve_pet, level_up_pet,
    open_capture_orb, record_stage_victory,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::ServerError,
    replay::verify_pve_replay,
    store::{ProfileStore, PveSession, SessionStatus},
};

/// Shared authoritative Pokiwar server application state.
#[derive(Clone)]
pub struct AppState {
    pub catalog: Arc<ProgressionCatalog>,
    pub store: Arc<dyn ProfileStore>,
    pub server_secret_salt: u64,
    seed_counter: Arc<AtomicU64>,
}

impl AppState {
    #[must_use]
    pub fn new(catalog: Arc<ProgressionCatalog>, store: Arc<dyn ProfileStore>) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0x517c_c1b7_2722_0a95, |d| d.as_nanos() as u64);
        Self::with_salt(catalog, store, nanos)
    }

    #[must_use]
    pub fn with_salt(
        catalog: Arc<ProgressionCatalog>,
        store: Arc<dyn ProfileStore>,
        server_secret_salt: u64,
    ) -> Self {
        Self {
            catalog,
            store,
            server_secret_salt,
            seed_counter: Arc::new(AtomicU64::new(0)),
        }
    }

    #[must_use]
    pub fn next_seed(&self) -> u64 {
        let seq = self.seed_counter.fetch_add(1, Ordering::Relaxed) + 1;
        let mut rng = SplitMix64::from_seed_and_roll(self.server_secret_salt, seq);
        rng.next_u64()
    }
}

async fn catalog_for(
    state: &AppState,
    version: Option<i64>,
) -> Result<(Option<i64>, Arc<ProgressionCatalog>), ServerError> {
    Ok(match state.store.catalog(version).await? {
        Some((id, catalog)) => (Some(id), Arc::new(catalog)),
        None => (None, Arc::clone(&state.catalog)),
    })
}

fn validate_player_id(player_id: &str) -> Result<(), ServerError> {
    let valid = !player_id.is_empty()
        && player_id.len() <= 64
        && player_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if valid {
        Ok(())
    } else {
        Err(ServerError::BadRequest(
            "player_id must be 1..=64 ASCII [A-Za-z0-9_-] characters".to_string(),
        ))
    }
}

async fn cors_middleware(request: Request, next: Next) -> Response {
    if request.method() == Method::OPTIONS {
        let mut response = StatusCode::NO_CONTENT.into_response();
        apply_cors_headers(response.headers_mut());
        return response;
    }
    let mut response = next.run(request).await;
    apply_cors_headers(response.headers_mut());
    response
}

fn apply_cors_headers(headers: &mut axum::http::HeaderMap) {
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static("*"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, POST, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("content-type"),
    );
}

/// Builds the Axum router for the authoritative Pokiwar PvE & progression HTTP API.
pub fn build_router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/api/pokiwar/v1/profiles", post(create_profile))
        .route("/api/pokiwar/v1/profiles/{player_id}", get(get_profile))
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/active-pet",
            post(set_active_pet),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/level-up",
            post(handle_level_up),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/evolve",
            post(handle_evolve),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/open-orb",
            post(handle_open_orb),
        )
        .route("/api/pokiwar/v1/pve/start", post(start_pve_session))
        .route("/api/pokiwar/v1/pve/complete", post(complete_pve_session))
        .layer(middleware::from_fn(cors_middleware))
        .with_state(state)
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    service: &'static str,
    pets: usize,
    stages: usize,
}

async fn health(State(state): State<AppState>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        service: "pokiwar-server",
        pets: state.catalog.pets.len(),
        stages: state.catalog.stages.len(),
    })
}

#[derive(Deserialize)]
struct CreateProfileRequest {
    player_id: String,
    starter_pet_id: String,
}

#[derive(Serialize)]
struct ProfileResponse {
    player_id: String,
    profile: PlayerProfile,
}

async fn create_profile(
    State(state): State<AppState>,
    Json(req): Json<CreateProfileRequest>,
) -> Result<(StatusCode, Json<ProfileResponse>), ServerError> {
    validate_player_id(&req.player_id)?;
    let starter =
        PlayerProfile::new_starter(&*catalog_for(&state, None).await?.1, &req.starter_pet_id)?;
    let created = state.store.create_profile(&req.player_id, starter).await?;
    Ok((
        StatusCode::CREATED,
        Json(ProfileResponse {
            player_id: req.player_id,
            profile: created,
        }),
    ))
}

async fn get_profile(
    State(state): State<AppState>,
    Path(player_id): Path<String>,
) -> Result<Json<ProfileResponse>, ServerError> {
    validate_player_id(&player_id)?;
    let profile = state.store.get_profile(&player_id).await?;
    Ok(Json(ProfileResponse { player_id, profile }))
}

#[derive(Deserialize)]
struct PetSelectionRequest {
    pet_id: String,
}

async fn set_active_pet(
    State(state): State<AppState>,
    Path(player_id): Path<String>,
    Json(req): Json<PetSelectionRequest>,
) -> Result<Json<ProfileResponse>, ServerError> {
    validate_player_id(&player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    if !profile.owned_pets.contains_key(&req.pet_id) {
        return Err(pokiwar_progression::ProgressionError::PetNotOwned(req.pet_id).into());
    }
    profile.active_pet_id = Some(req.pet_id);
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(ProfileResponse {
        player_id,
        profile: saved,
    }))
}

#[derive(Serialize)]
struct MutationResponse<T> {
    player_id: String,
    profile: PlayerProfile,
    outcome: T,
}

async fn handle_level_up(
    State(state): State<AppState>,
    Path(player_id): Path<String>,
    Json(req): Json<PetSelectionRequest>,
) -> Result<Json<MutationResponse<LevelUpOutcome>>, ServerError> {
    validate_player_id(&player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = level_up_pet(
        &*catalog_for(&state, None).await?.1,
        &mut profile,
        &req.pet_id,
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

async fn handle_evolve(
    State(state): State<AppState>,
    Path(player_id): Path<String>,
    Json(req): Json<PetSelectionRequest>,
) -> Result<Json<MutationResponse<EvolutionOutcome>>, ServerError> {
    validate_player_id(&player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = evolve_pet(
        &*catalog_for(&state, None).await?.1,
        &mut profile,
        &req.pet_id,
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
struct OpenOrbRequest {
    orb_tier: u8,
}

async fn handle_open_orb(
    State(state): State<AppState>,
    Path(player_id): Path<String>,
    Json(req): Json<OpenOrbRequest>,
) -> Result<Json<MutationResponse<OrbOpenOutcome>>, ServerError> {
    validate_player_id(&player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let seed = state.next_seed();
    let outcome = open_capture_orb(
        &*catalog_for(&state, None).await?.1,
        &mut profile,
        req.orb_tier,
        seed,
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
struct StartPveRequest {
    player_id: String,
    stage_id: String,
    pet_id: String,
}

#[derive(Serialize)]
struct StartPveResponse {
    match_id: Uuid,
    stage_id: String,
    player_pet_id: String,
    // Encode u64 seed as decimal string for lossless JSON interoperability with JavaScript BigInt.
    seed: String,
    config: CombatConfig,
}

async fn start_pve_session(
    State(state): State<AppState>,
    Json(req): Json<StartPveRequest>,
) -> Result<Json<StartPveResponse>, ServerError> {
    validate_player_id(&req.player_id)?;
    let profile = state.store.get_profile(&req.player_id).await?;
    let (catalog_version, catalog) = catalog_for(&state, None).await?;
    let config = build_pve_match_config(&catalog, &profile, &req.stage_id, &req.pet_id)?;
    let seed = state.next_seed();
    let match_id = Uuid::new_v4();

    let session = PveSession {
        catalog_version,
        match_id,
        player_id: req.player_id,
        stage_id: req.stage_id.clone(),
        player_pet_id: req.pet_id.clone(),
        seed,
        config: config.clone(),
        status: SessionStatus::Pending,
        final_state_hash: None,
    };
    state.store.create_session(session).await?;

    Ok(Json(StartPveResponse {
        match_id,
        stage_id: req.stage_id,
        player_pet_id: req.pet_id,
        seed: seed.to_string(),
        config,
    }))
}

#[derive(Deserialize)]
struct CompletePveRequest {
    match_id: Uuid,
    actions: Vec<CombatAction>,
}

#[derive(Serialize)]
struct CompletePveResponse {
    match_id: Uuid,
    verified: bool,
    won: bool,
    reason: MatchEndReason,
    final_state_hash: String,
    profile: PlayerProfile,
    outcome: Option<StageWinOutcome>,
}

async fn complete_pve_session(
    State(state): State<AppState>,
    Json(req): Json<CompletePveRequest>,
) -> Result<Json<CompletePveResponse>, ServerError> {
    let session = state.store.get_session(req.match_id).await?;
    if session.status != SessionStatus::Pending {
        return Err(ServerError::Conflict(format!(
            "match {} is already finalized ({})",
            req.match_id,
            session.status.as_str()
        )));
    }

    let replay = verify_pve_replay(session.seed, &session.config, &req.actions)?;
    let won = replay.winner == Some(Side::Player);

    if won {
        let mut profile = state.store.get_profile(&session.player_id).await?;
        let outcome = record_stage_victory(
            &*catalog_for(&state, session.catalog_version).await?.1,
            &mut profile,
            &session.stage_id,
            &session.player_pet_id,
        )?;
        state
            .store
            .finalize_session(
                req.match_id,
                SessionStatus::CompletedWin,
                replay.final_state_hash,
                Some(profile.clone()),
            )
            .await?;

        Ok(Json(CompletePveResponse {
            match_id: req.match_id,
            verified: true,
            won: true,
            reason: replay.reason,
            final_state_hash: replay.final_state_hash.to_string(),
            profile,
            outcome: Some(outcome),
        }))
    } else {
        let profile = state.store.get_profile(&session.player_id).await?;
        state
            .store
            .finalize_session(
                req.match_id,
                SessionStatus::CompletedLoss,
                replay.final_state_hash,
                None,
            )
            .await?;

        Ok(Json(CompletePveResponse {
            match_id: req.match_id,
            verified: true,
            won: false,
            reason: replay.reason,
            final_state_hash: replay.final_state_hash.to_string(),
            profile,
            outcome: None,
        }))
    }
}
