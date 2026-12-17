pub mod config;
pub mod rate_limit;
pub mod security;

use std::{
    net::SocketAddr,
    sync::{
        Arc, RwLock,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use aetheria_security::player_auth::PlayerTokenService;
use axum::{
    Json, Router,
    extract::{ConnectInfo, Request, State},
    http::{HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use pokiwar_progression::{
    BlueprintCatalogOverlay, ProgressionCatalog, SplitMix64, merge_blueprints_into_catalog,
};
use serde::Serialize;
use tokio::sync::watch;
use uuid::Uuid;

use self::{
    config::{AppEnv, CorsConfig, TrustedProxies},
    rate_limit::{RateLimitConfig, RateLimiter, extract_client_key},
    security::request_log_middleware,
};
use crate::{
    error::RuntimeError,
    features::{
        auth::{self, WsTicketStore},
        persistence::{PokiwarStore, ReleasedCatalogSnapshot},
        pet_arena,
        pvp::{
            self,
            manager::{PvpConfig, PvpManager},
            ws::ws_pvp_handler,
        },
    },
};

#[must_use]
pub fn csprng_u64() -> u64 {
    let bytes = *Uuid::new_v4().as_bytes();
    u64::from_le_bytes([
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
    ])
}

#[derive(Clone)]
pub struct LiveCatalogHandle {
    base_catalog: Arc<ProgressionCatalog>,
    local_blueprints: Arc<Vec<serde_json::Value>>,
    active: Arc<RwLock<(u64, Arc<ProgressionCatalog>)>>,
}

impl LiveCatalogHandle {
    #[must_use]
    pub fn new(base_catalog: Arc<ProgressionCatalog>) -> Self {
        Self::with_local_blueprints(base_catalog, Vec::new())
    }

    #[must_use]
    pub fn with_local_blueprints(
        base_catalog: Arc<ProgressionCatalog>,
        local_blueprints: Vec<serde_json::Value>,
    ) -> Self {
        let initial = if local_blueprints.is_empty() {
            Arc::clone(&base_catalog)
        } else {
            let overlay = BlueprintCatalogOverlay {
                released_blueprints: local_blueprints.clone(),
                disabled_pet_ids: Vec::new(),
            };
            merge_blueprints_into_catalog(&base_catalog, &overlay)
                .map(Arc::new)
                .unwrap_or_else(|_| Arc::clone(&base_catalog))
        };
        Self {
            base_catalog,
            local_blueprints: Arc::new(local_blueprints),
            active: Arc::new(RwLock::new((0, initial))),
        }
    }

    #[must_use]
    pub fn version(&self) -> u64 {
        self.active.read().unwrap_or_else(|e| e.into_inner()).0
    }

    #[must_use]
    pub fn current(&self) -> Arc<ProgressionCatalog> {
        Arc::clone(&self.active.read().unwrap_or_else(|e| e.into_inner()).1)
    }

    pub fn refresh_from_snapshot(
        &self,
        snapshot: &ReleasedCatalogSnapshot,
    ) -> Result<(u64, Arc<ProgressionCatalog>), RuntimeError> {
        let mut combined = (*self.local_blueprints).clone();
        combined.extend(snapshot.released_pet_blueprints.iter().cloned());
        let overlay = BlueprintCatalogOverlay {
            released_blueprints: combined,
            disabled_pet_ids: snapshot.disabled_pet_ids.clone(),
        };
        let merged = Arc::new(merge_blueprints_into_catalog(&self.base_catalog, &overlay)?);
        let mut guard = self.active.write().unwrap_or_else(|e| e.into_inner());
        guard.0 = snapshot.catalog_version;
        guard.1 = Arc::clone(&merged);
        Ok((snapshot.catalog_version, merged))
    }
}

#[derive(Clone)]
pub struct RuntimeAppState {
    pub app_env: AppEnv,
    pub catalog: LiveCatalogHandle,
    pub store: Arc<dyn PokiwarStore>,
    pub tokens: Arc<PlayerTokenService>,
    pub ws_tickets: Arc<WsTicketStore>,
    pub pvp: Arc<PvpManager>,
    pub social: Arc<pet_arena::commercial::SocialCoopHub>,
    pub cors: CorsConfig,
    pub trusted_proxies: TrustedProxies,
    pub rate_limiter: Arc<RateLimiter>,
    pub rate_limits: RateLimitConfig,
    pub server_secret_salt: u64,
    shutdown_tx: watch::Sender<bool>,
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
        Self::with_salt(catalog, store, auth_secret, pvp_config, csprng_u64())
    }

    #[must_use]
    pub fn with_salt(
        catalog: Arc<ProgressionCatalog>,
        store: Arc<dyn PokiwarStore>,
        auth_secret: &str,
        pvp_config: PvpConfig,
        server_secret_salt: u64,
    ) -> Self {
        Self::with_security_config(
            catalog,
            store,
            auth_secret,
            pvp_config,
            CorsConfig::dev_default(),
            RateLimitConfig::default(),
            server_secret_salt,
        )
    }

    #[must_use]
    pub fn with_security_config(
        catalog: Arc<ProgressionCatalog>,
        store: Arc<dyn PokiwarStore>,
        auth_secret: &str,
        pvp_config: PvpConfig,
        cors: CorsConfig,
        rate_limits: RateLimitConfig,
        server_secret_salt: u64,
    ) -> Self {
        Self::with_live_catalog(
            LiveCatalogHandle::new(catalog),
            store,
            auth_secret,
            pvp_config,
            cors,
            rate_limits,
            server_secret_salt,
        )
    }

    #[must_use]
    pub fn with_live_catalog(
        catalog: LiveCatalogHandle,
        store: Arc<dyn PokiwarStore>,
        auth_secret: &str,
        pvp_config: PvpConfig,
        cors: CorsConfig,
        rate_limits: RateLimitConfig,
        server_secret_salt: u64,
    ) -> Self {
        Self::with_full_config(
            AppEnv::Development,
            catalog,
            store,
            auth_secret,
            pvp_config,
            cors,
            TrustedProxies::none(),
            rate_limits,
            server_secret_salt,
        )
    }

    #[allow(clippy::too_many_arguments)]
    #[must_use]
    pub fn with_full_config(
        app_env: AppEnv,
        catalog: LiveCatalogHandle,
        store: Arc<dyn PokiwarStore>,
        auth_secret: &str,
        pvp_config: PvpConfig,
        cors: CorsConfig,
        trusted_proxies: TrustedProxies,
        rate_limits: RateLimitConfig,
        server_secret_salt: u64,
    ) -> Self {
        let tokens = Arc::new(PlayerTokenService::from_secret(auth_secret));
        let pvp = Arc::new(PvpManager::new(
            catalog.clone(),
            Arc::clone(&store),
            pvp_config,
            server_secret_salt ^ 0x9E37_79B9_7F4A_7C15,
        ));
        let (shutdown_tx, _) = watch::channel(false);
        Self {
            app_env,
            catalog,
            store,
            tokens,
            ws_tickets: Arc::new(WsTicketStore::new()),
            pvp,
            social: Arc::new(pet_arena::commercial::SocialCoopHub::new()),
            cors,
            trusted_proxies,
            rate_limiter: Arc::new(RateLimiter::new()),
            rate_limits,
            server_secret_salt,
            shutdown_tx,
            seed_counter: Arc::new(AtomicU64::new(0)),
            requests_total: Arc::new(AtomicU64::new(0)),
        }
    }

    #[must_use]
    pub fn current_catalog(&self) -> Arc<ProgressionCatalog> {
        self.catalog.current()
    }

    #[must_use]
    pub fn catalog_version(&self) -> u64 {
        self.catalog.version()
    }

    pub async fn sync_catalog_from_store(
        &self,
    ) -> Result<(u64, Arc<ProgressionCatalog>), RuntimeError> {
        let snapshot = self.store.load_released_pet_catalog().await?;
        self.catalog.refresh_from_snapshot(&snapshot)
    }

    pub async fn sync_catalog_if_changed(
        &self,
    ) -> Result<(u64, Arc<ProgressionCatalog>), RuntimeError> {
        let store_version = self.store.get_catalog_version().await?;
        let current_version = self.catalog.version();
        if store_version == current_version {
            return Ok((current_version, self.catalog.current()));
        }
        self.sync_catalog_from_store().await
    }

    #[must_use]
    pub fn subscribe_shutdown(&self) -> watch::Receiver<bool> {
        self.shutdown_tx.subscribe()
    }

    pub fn trigger_shutdown(&self) {
        let _ = self.shutdown_tx.send(true);
    }

    #[must_use]
    pub fn next_seed(&self) -> u64 {
        let seq = self.seed_counter.fetch_add(1, Ordering::Relaxed) + 1;
        let mut rng = SplitMix64::from_seed_and_roll(self.server_secret_salt, seq);
        rng.next_u64()
    }
}

async fn cors_middleware(
    State(state): State<Arc<RuntimeAppState>>,
    request: Request,
    next: Next,
) -> Response {
    let origin = request
        .headers()
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .map(ToOwned::to_owned);

    if request.method() == Method::OPTIONS {
        if let Some(ref origin_val) = origin {
            if !state.cors.is_allowed(origin_val) {
                return StatusCode::FORBIDDEN.into_response();
            }
            let mut response = StatusCode::NO_CONTENT.into_response();
            apply_cors_headers(response.headers_mut(), origin_val);
            return response;
        }
        return StatusCode::NO_CONTENT.into_response();
    }

    let mut response = next.run(request).await;
    if let Some(ref origin_val) = origin
        && state.cors.is_allowed(origin_val)
    {
        apply_cors_headers(response.headers_mut(), origin_val);
    }
    response
}

fn apply_cors_headers(headers: &mut axum::http::HeaderMap, allowed_origin: &str) {
    if let Ok(origin_header) = HeaderValue::from_str(allowed_origin) {
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin_header);
    }
    headers.insert(header::VARY, HeaderValue::from_static("Origin"));
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, POST, PUT, DELETE, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("content-type, authorization"),
    );
}

async fn rate_limit_middleware(
    State(state): State<Arc<RuntimeAppState>>,
    request: Request,
    next: Next,
) -> Result<Response, RuntimeError> {
    let path = request.uri().path();
    let method = request.method();
    let rule = if path == "/api/pokiwar/v1/auth/ws-ticket" || path == "/ws/pokiwar/v1/pvp" {
        Some((
            "ws_upgrade",
            state.rate_limits.ws_upgrade_max_requests,
            state.rate_limits.ws_upgrade_window_secs,
        ))
    } else if path.starts_with("/api/pokiwar/v1/auth/") && path != "/api/pokiwar/v1/auth/me" {
        Some((
            "auth",
            state.rate_limits.auth_max_requests,
            state.rate_limits.auth_window_secs,
        ))
    } else if path.ends_with("/open-orb") || path.ends_with("/open-orbs") {
        Some((
            "orbs",
            state.rate_limits.orb_max_requests,
            state.rate_limits.orb_window_secs,
        ))
    } else if method == Method::POST
        && matches!(
            path,
            "/api/pokiwar/v1/world-boss/start"
                | "/api/pokiwar/v1/world-boss/complete"
                | "/api/pokiwar/v1/world-boss/claim-milestone"
        )
    {
        Some((
            "world_boss",
            state.rate_limits.world_boss_max_requests,
            state.rate_limits.world_boss_window_secs,
        ))
    } else if matches!(*method, Method::POST | Method::PUT | Method::DELETE)
        && path.starts_with("/api/pokiwar/v1/")
    {
        Some((
            "mutation",
            state.rate_limits.mutation_max_requests,
            state.rate_limits.mutation_window_secs,
        ))
    } else {
        None
    };

    if let Some((scope, max_requests, window_secs)) = rule {
        let peer = request
            .extensions()
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0);
        let key = extract_client_key(request.headers(), peer, &state.trusted_proxies);
        if let Err(retry_after_secs) =
            state
                .rate_limiter
                .check(scope, &key, max_requests, Duration::from_secs(window_secs))
        {
            return Err(RuntimeError::TooManyRequests {
                message: format!("rate limit exceeded for `{scope}`; retry in {retry_after_secs}s"),
                retry_after_secs,
            });
        }
    }

    Ok(next.run(request).await)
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
    let catalog = state.current_catalog();
    Json(HealthResponse {
        status: "ok",
        service: "aetheria-game-runtime",
        gameplay_enabled: true,
        pets: catalog.pets.len(),
        cards: catalog.cards.len(),
        stages: catalog.stages.len(),
    })
}

async fn health_live(State(state): State<Arc<RuntimeAppState>>) -> Json<HealthResponse> {
    health(State(state)).await
}

async fn health_ready(
    State(state): State<Arc<RuntimeAppState>>,
) -> (StatusCode, Json<HealthResponse>) {
    let ok = state.store.ping().await.is_ok();
    let catalog = state.current_catalog();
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
            pets: catalog.pets.len(),
            cards: catalog.cards.len(),
            stages: catalog.stages.len(),
        }),
    )
}

async fn metrics(
    State(state): State<Arc<RuntimeAppState>>,
) -> ([(&'static str, &'static str); 1], String) {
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
        // Live Dynamic Catalog & Universal Asset Control Tower Manifest
        .route("/api/pokiwar/v1/catalog", get(pet_arena::get_live_catalog))
        .route(
            "/api/catalog/manifest",
            get(pet_arena::get_runtime_asset_manifest),
        )
        // Auth & Session
        .route("/api/pokiwar/v1/auth/register", post(auth::register))
        .route("/api/pokiwar/v1/auth/login", post(auth::login))
        .route("/api/pokiwar/v1/auth/guest", post(auth::guest))
        .route(
            "/api/pokiwar/v1/auth/upgrade-guest",
            post(auth::upgrade_guest),
        )
        .route("/api/pokiwar/v1/auth/me", get(auth::me))
        .route(
            "/api/pokiwar/v1/auth/ws-ticket",
            post(auth::issue_ws_ticket),
        )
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
        // Quests & Replays
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/quests",
            get(pet_arena::get_quests),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/quests/claim",
            post(pet_arena::handle_claim_quest),
        )
        .route(
            "/api/pokiwar/v1/replays/{match_id}",
            get(pet_arena::get_match_replay),
        )
        .route(
            "/api/pokiwar/v1/replays/player/{player_id}",
            get(pet_arena::get_player_replays),
        )
        // PvE Replay-Verified Battles
        .route(
            "/api/pokiwar/v1/pve/start",
            post(pet_arena::start_pve_session),
        )
        .route(
            "/api/pokiwar/v1/pve/complete",
            post(pet_arena::complete_pve_session),
        )
        // World Boss Daily Raid
        .route(
            "/api/pokiwar/v1/world-boss",
            get(pet_arena::world_boss::get_world_boss_status),
        )
        .route(
            "/api/pokiwar/v1/world-boss/start",
            post(pet_arena::world_boss::start_world_boss_session),
        )
        .route(
            "/api/pokiwar/v1/world-boss/complete",
            post(pet_arena::world_boss::complete_world_boss_session),
        )
        .route(
            "/api/pokiwar/v1/world-boss/claim-milestone",
            post(pet_arena::world_boss::claim_world_boss_milestone_handler),
        )
        // Commercial Systems: Merit, Multi-Banner Pity Gacha, 5-Tab Shop, Inline Sources, Runes, Star Awakening
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/merit",
            get(pet_arena::commercial::get_account_merit),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/banners",
            get(pet_arena::commercial::get_banners),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/banners/pull",
            post(pet_arena::commercial::handle_banner_pull),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/banners/wishlist",
            post(pet_arena::commercial::handle_banner_wishlist),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/banners/spark",
            post(pet_arena::commercial::handle_banner_spark),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/shop",
            get(pet_arena::commercial::get_shop),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/shop/buy",
            post(pet_arena::commercial::handle_shop_buy),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/materials/synthesize",
            post(pet_arena::commercial::handle_synthesize),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/items/sources",
            get(pet_arena::commercial::get_item_sources),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/pets/exp-books",
            post(pet_arena::commercial::handle_use_exp_books),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/pets/awaken-star",
            post(pet_arena::commercial::handle_awaken_star),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/runes/forge",
            post(pet_arena::commercial::handle_forge_rune),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/runes/upgrade",
            post(pet_arena::commercial::handle_upgrade_rune),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/runes/equip",
            post(pet_arena::commercial::handle_equip_rune),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/runes/unequip",
            post(pet_arena::commercial::handle_unequip_rune),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/runes/auto-equip",
            post(pet_arena::commercial::handle_auto_equip_runes),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/pve/sweep",
            post(pet_arena::commercial::handle_pve_sweep),
        )
        // Tactical Spire Tower & 5 Elemental Towers (Replay-Verified)
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/tower/{tower_id}",
            get(pet_arena::commercial::get_tower_floors),
        )
        .route(
            "/api/pokiwar/v1/tower/start",
            post(pet_arena::commercial::start_tower_session),
        )
        .route(
            "/api/pokiwar/v1/tower/complete",
            post(pet_arena::commercial::complete_tower_session),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/tower/sweep",
            post(pet_arena::commercial::handle_tower_sweep),
        )
        // Sanctuary: 7-Day Check-In, Idle Expeditions & Mail
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/sanctuary/checkin",
            get(pet_arena::commercial::get_checkin_status)
                .post(pet_arena::commercial::handle_claim_checkin),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/sanctuary/expeditions/start",
            post(pet_arena::commercial::handle_start_expedition),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/sanctuary/expeditions/claim",
            post(pet_arena::commercial::handle_claim_expedition),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/mail/claim",
            post(pet_arena::commercial::handle_claim_mail),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/mail/claim-all",
            post(pet_arena::commercial::handle_claim_all_mail),
        )
        // Friends & Co-op Boss Raid Rooms
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/friends",
            get(pet_arena::commercial::get_friends),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/friends/add",
            post(pet_arena::commercial::handle_add_friend),
        )
        .route(
            "/api/pokiwar/v1/profiles/{player_id}/friends/gift",
            post(pet_arena::commercial::handle_gift_friend),
        )
        .route(
            "/api/pokiwar/v1/coop/bosses",
            get(pet_arena::commercial::get_coop_bosses),
        )
        .route(
            "/api/pokiwar/v1/coop/rooms",
            get(pet_arena::commercial::list_coop_rooms)
                .post(pet_arena::commercial::create_coop_room),
        )
        .route(
            "/api/pokiwar/v1/coop/rooms/{room_id}/join",
            post(pet_arena::commercial::join_coop_room),
        )
        .route(
            "/api/pokiwar/v1/coop/rooms/{room_id}/ally",
            post(pet_arena::commercial::recruit_coop_ally),
        )
        .route(
            "/api/pokiwar/v1/coop/rooms/{room_id}/ping",
            post(pet_arena::commercial::post_coop_ping),
        )
        .route(
            "/api/pokiwar/v1/coop/rooms/{room_id}/start",
            post(pet_arena::commercial::start_coop_battle),
        )
        .route(
            "/api/pokiwar/v1/coop/complete",
            post(pet_arena::commercial::complete_coop_battle),
        )
        // PvP Info & WebSocket Arena
        .route("/api/pokiwar/v1/pvp/season", get(pvp::get_pvp_season))
        .route("/api/pokiwar/v1/pvp/leaderboard", get(pvp::get_leaderboard))
        .route(
            "/api/pokiwar/v1/pvp/history/{player_id}",
            get(pvp::get_pvp_history),
        )
        .route("/api/pokiwar/v1/pvp/5v5/targets", get(pvp::get_5v5_targets))
        .route("/ws/pokiwar/v1/pvp", get(ws_pvp_handler))
        .layer(middleware::from_fn_with_state(
            Arc::clone(&state),
            rate_limit_middleware,
        ))
        .layer(middleware::from_fn_with_state(
            Arc::clone(&state),
            cors_middleware,
        ))
        .layer(middleware::from_fn(request_log_middleware))
        .with_state(state)
}
