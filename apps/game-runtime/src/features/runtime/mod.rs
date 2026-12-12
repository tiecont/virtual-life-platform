use std::{
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use aetheria_security::player_auth::PlayerTokenService;
use axum::{
    Json, Router,
    extract::{Request, State},
    http::{HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use pokiwar_progression::{ProgressionCatalog, SplitMix64};
use serde::Serialize;

use crate::features::{
    auth,
    persistence::PokiwarStore,
    pet_arena,
    pvp::{
        self,
        manager::{PvpConfig, PvpManager},
        ws::ws_pvp_handler,
    },
};

#[derive(Clone)]
pub struct RuntimeAppState {
    pub catalog: Arc<ProgressionCatalog>,
    pub store: Arc<dyn PokiwarStore>,
    pub tokens: Arc<PlayerTokenService>,
    pub pvp: Arc<PvpManager>,
    pub server_secret_salt: u64,
    seed_counter: Arc<AtomicU64>,
    requests_total: Arc<AtomicU64>,
}

impl RuntimeAppState {
    #[must_use]
    pub fn new(
        catalog: Arc<ProgressionCatalog>,
        store: Arc<dyn PokiwarStore>,
        auth_secret: &str,
        pvp_config: PvpConfig,
    ) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0x517c_c1b7_2722_0a95, |d| d.as_nanos() as u64);
        Self::with_salt(catalog, store, auth_secret, pvp_config, nanos)
    }

    #[must_use]
    pub fn with_salt(
        catalog: Arc<ProgressionCatalog>,
        store: Arc<dyn PokiwarStore>,
        auth_secret: &str,
        pvp_config: PvpConfig,
        server_secret_salt: u64,
    ) -> Self {
        let tokens = Arc::new(PlayerTokenService::from_secret(auth_secret));
        let pvp = Arc::new(PvpManager::new(
            Arc::clone(&catalog),
            Arc::clone(&store),
            pvp_config,
            server_secret_salt ^ 0x9E37_79B9_7F4A_7C15,
        ));
        Self {
            catalog,
            store,
            tokens,
            pvp,
            server_secret_salt,
            seed_counter: Arc::new(AtomicU64::new(0)),
            requests_total: Arc::new(AtomicU64::new(0)),
        }
    }

    #[must_use]
    pub fn next_seed(&self) -> u64 {
        let seq = self.seed_counter.fetch_add(1, Ordering::Relaxed) + 1;
        let mut rng = SplitMix64::from_seed_and_roll(self.server_secret_salt, seq);
        rng.next_u64()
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
        HeaderValue::from_static("GET, POST, PUT, DELETE, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("content-type, authorization"),
    );
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    service: &'static str,
    gameplay_enabled: bool,
    pets: usize,
    cards: usize,
    stages: usize,
}

async fn health(State(state): State<Arc<RuntimeAppState>>) -> Json<HealthResponse> {
    state.requests_total.fetch_add(1, Ordering::Relaxed);
    Json(HealthResponse {
        status: "ok",
        service: "aetheria-game-runtime",
        gameplay_enabled: true,
        pets: state.catalog.pets.len(),
        cards: state.catalog.cards.len(),
        stages: state.catalog.stages.len(),
    })
}

async fn health_live(State(state): State<Arc<RuntimeAppState>>) -> Json<HealthResponse> {
    health(State(state)).await
}

async fn health_ready(
    State(state): State<Arc<RuntimeAppState>>,
) -> (StatusCode, Json<HealthResponse>) {
    let ok = state.store.ping().await.is_ok();
    let status = if ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (
        status,
        Json(HealthResponse {
            status: if ok { "ok" } else { "not_ready" },
            service: "aetheria-game-runtime",
            gameplay_enabled: true,
            pets: state.catalog.pets.len(),
            cards: state.catalog.cards.len(),
            stages: state.catalog.stages.len(),
        }),
    )
}

async fn metrics(State(state): State<Arc<RuntimeAppState>>) -> ([(&'static str, &'static str); 1], String) {
    let total = state.requests_total.load(Ordering::Relaxed);
    (
        [("content-type", "text/plain; version=0.0.4")],
        format!(
            "# TYPE aetheria_pokiwar_health_requests_total counter\naetheria_pokiwar_health_requests_total {total}\n"
        ),
    )
}

pub fn build_router(state: Arc<RuntimeAppState>) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/health/live", get(health_live))
        .route("/health/ready", get(health_ready))
        .route("/api/pokiwar/health", get(health))
        .route("/metrics", get(metrics))
        // Auth & Session
        .route("/api/pokiwar/v1/auth/register", post(auth::register))
        .route("/api/pokiwar/v1/auth/login", post(auth::login))
        .route("/api/pokiwar/v1/auth/guest", post(auth::guest))
        .route(
            "/api/pokiwar/v1/auth/upgrade-guest",
            post(auth::upgrade_guest),
        )
        .route("/api/pokiwar/v1/auth/me", get(auth::me))
        // Profiles, Squads, Nurturing, Cards & Orbs
        .route("/api/pokiwar/v1/profiles", post(pet_arena::create_profile))
        .route(
            "/api/pokiwar/v1/profiles/{player_id}",
            get(pet_arena::get_profile),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/active-pet",
            post(pet_arena::set_active_pet),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/squads",
            post(pet_arena::handle_update_squads),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/level-up",
            post(pet_arena::handle_level_up),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/evolve",
            post(pet_arena::handle_evolve),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/open-orb",
            post(pet_arena::handle_open_orb),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/open-orbs",
            post(pet_arena::handle_open_orbs_batch),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/cards/equip",
            post(pet_arena::handle_equip_card),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/cards/unequip",
            post(pet_arena::handle_unequip_card),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/cards/upgrade",
            post(pet_arena::handle_upgrade_card),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/cards/craft",
            post(pet_arena::handle_craft_card),
        )
        // PvE Replay-Verified Battles
        .route("/api/pokiwar/v1/pve/start", post(pet_arena::start_pve_session))
        .route(
            "/api/pokiwar/v1/pve/complete",
            post(pet_arena::complete_pve_session),
        )
        // PvP Info & WebSocket Arena
        .route("/api/pokiwar/v1/pvp/leaderboard", get(pvp::get_leaderboard))
        .route(
            "/api/pokiwar/v1/pvp/history/{player_id}",
            get(pvp::get_pvp_history),
        )
        .route("/api/pokiwar/v1/pvp/5v5/targets", get(pvp::get_5v5_targets))
        .route("/ws/pokiwar/v1/pvp", get(ws_pvp_handler))
        .layer(middleware::from_fn(cors_middleware))
        .with_state(state)
}
