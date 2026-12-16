use std::{net::SocketAddr, sync::Arc, time::Duration};

use aetheria_game_runtime::{
    AppEnv, CorsConfig, InMemoryStore, PokiwarStore, PvpConfig, RateLimitConfig, RuntimeAppState,
    build_router, resolve_dev_seed, resolve_jwt_secret, sanitize_uri_for_log,
};
use aetheria_security::player_auth::MIN_JWT_SECRET_BYTES;
use axum::{
    body::Body,
    http::{Method, Request, StatusCode, Uri, header},
};
use futures_util::{SinkExt, StreamExt};
use pokiwar_progression::{ProgressionCatalog, default_catalog_dir};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio_tungstenite::{connect_async, tungstenite::Message};
use tower::ServiceExt;

fn build_hardened_state(
    allowed_origins: Option<&str>,
    rate_limits: RateLimitConfig,
) -> Arc<RuntimeAppState> {
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap());
    let store: Arc<dyn PokiwarStore> = Arc::new(InMemoryStore::new());
    let jwt_secret = "hardened_test_jwt_secret_at_least_32_bytes_long";
    let cors = CorsConfig::from_env(AppEnv::Production, allowed_origins).unwrap();
    Arc::new(RuntimeAppState::with_security_config(
        catalog,
        store,
        jwt_secret,
        PvpConfig::default(),
        cors,
        rate_limits,
        7777,
    ))
}

#[test]
fn production_secret_and_dev_seed_policy_enforce_fail_closed_rules() {
    assert!(resolve_jwt_secret(AppEnv::Production, None, Some("fallback"), None).is_err());
    let too_short = "x".repeat(MIN_JWT_SECRET_BYTES - 1);
    assert!(resolve_jwt_secret(AppEnv::Production, Some(&too_short), None, None).is_err());
    let strong = "y".repeat(MIN_JWT_SECRET_BYTES);
    assert!(resolve_jwt_secret(AppEnv::Production, Some(&strong), None, None).is_ok());

    assert_eq!(
        resolve_dev_seed(AppEnv::Production, Some("1")),
        (false, true)
    );
    assert_eq!(
        resolve_dev_seed(AppEnv::Development, Some("1")),
        (true, false)
    );
    assert_eq!(resolve_dev_seed(AppEnv::Development, None), (false, false));
}

#[test]
fn ws_and_http_uri_log_sanitizer_never_leaks_jwt() {
    let jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwa3dfMTIzIn0.sig_secret";
    let uri: Uri = format!("/ws/pokiwar/v1/pvp?token={jwt}&mode=1v1")
        .parse()
        .unwrap();
    let redacted = sanitize_uri_for_log(&uri);
    assert_eq!(redacted, "/ws/pokiwar/v1/pvp?token=[REDACTED]&mode=1v1");
    assert!(!redacted.contains("eyJ"));
    assert!(!redacted.contains("sig_secret"));
}

#[tokio::test]
async fn cors_allows_configured_origin_and_blocks_unknown_or_wildcard_in_prod() {
    assert!(CorsConfig::from_env(AppEnv::Production, Some("*")).is_err());

    let state = build_hardened_state(
        Some("https://pokiwar.example,https://app.pokiwar.example"),
        RateLimitConfig::default(),
    );
    let app = build_router(state);

    // Allowed preflight echoes exact Origin (never '*').
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::OPTIONS)
                .uri("/api/pokiwar/health")
                .header(header::ORIGIN, "https://pokiwar.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        res.headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .unwrap(),
        "https://pokiwar.example"
    );

    // Unknown Origin preflight is rejected with 403 Forbidden.
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::OPTIONS)
                .uri("/api/pokiwar/health")
                .header(header::ORIGIN, "https://attacker.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);
    assert!(
        res.headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .is_none()
    );

    // Normal GET from unknown Origin omits Access-Control-Allow-Origin.
    let res = app
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/pokiwar/health")
                .header(header::ORIGIN, "https://attacker.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    assert!(
        res.headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .is_none()
    );
}

#[tokio::test]
async fn rate_limiting_enforces_auth_orb_and_ws_matchmaking_quotas() {
    let state = build_hardened_state(
        Some("http://127.0.0.1:5178"),
        RateLimitConfig {
            auth_max_requests: 2,
            auth_window_secs: 60,
            orb_max_requests: 2,
            orb_window_secs: 60,
            world_boss_max_requests: 30,
            world_boss_window_secs: 60,
            ws_upgrade_max_requests: 10,
            ws_upgrade_window_secs: 60,
            ws_matchmaking_max_requests: 1,
            ws_matchmaking_window_secs: 60,
        },
    );
    let app = build_router(Arc::clone(&state));

    // Request 1: register succeeds (uses 1 of 2 auth slots).
    let res1 = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/register")
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.10")
                .body(Body::from(
                    json!({
                        "username": "rate_limit_user",
                        "password": "password123",
                        "starter_pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res1.status(), StatusCode::CREATED);
    let body1: Value = serde_json::from_slice(
        &axum::body::to_bytes(res1.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap();
    let token = body1["token"].as_str().unwrap().to_string();
    let player_id = body1["account"]["player_id"].as_str().unwrap().to_string();

    // Request 2: login succeeds (uses 2 of 2 auth slots).
    let res2 = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.10")
                .body(Body::from(
                    json!({
                        "username": "rate_limit_user",
                        "password": "password123"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res2.status(), StatusCode::OK);

    // Request 3 from same IP hits 429 Too Many Requests with Retry-After.
    let res3 = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.10")
                .body(Body::from(
                    json!({
                        "username": "rate_limit_user",
                        "password": "password123"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res3.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(res3.headers().get(header::RETRY_AFTER).is_some());

    // Batch orb rate limit: 2 allowed, 3rd returns 429.
    for expected in [
        StatusCode::OK,
        StatusCode::OK,
        StatusCode::TOO_MANY_REQUESTS,
    ] {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri(format!("/api/pokiwar/v1/profiles/{player_id}/open-orbs"))
                    .header(header::AUTHORIZATION, format!("Bearer {token}"))
                    .header(header::CONTENT_TYPE, "application/json")
                    .header("x-forwarded-for", "198.51.100.11")
                    .body(Body::from(json!({ "orb_tier": 1, "count": 1 }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), expected);
    }

    // WS matchmaking rate limit: 1 join_queue allowed, 2nd returns error `rate_limited`.
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr: SocketAddr = listener.local_addr().unwrap();
    let ws_app = build_router(Arc::clone(&state));
    tokio::spawn(async move {
        axum::serve(
            listener,
            ws_app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
        .unwrap();
    });

    let (mut ws, _) = connect_async(format!("ws://{addr}/ws/pokiwar/v1/pvp?token={token}"))
        .await
        .unwrap();
    // Drain Connected message.
    let _ = tokio::time::timeout(Duration::from_secs(5), ws.next()).await;

    ws.send(Message::Text(
        json!({ "type": "join_queue", "mode": "1v1", "vs_bot": false })
            .to_string()
            .into(),
    ))
    .await
    .unwrap();
    // Expect Queued.
    let msg1: Value = serde_json::from_str(
        tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap()
            .to_text()
            .unwrap(),
    )
    .unwrap();
    assert_eq!(msg1["type"], "queued");

    // Leave queue, then second join_queue triggers ws_matchmaking rate limit (max=1).
    ws.send(Message::Text(
        json!({ "type": "leave_queue" }).to_string().into(),
    ))
    .await
    .unwrap();
    let _ = tokio::time::timeout(Duration::from_secs(5), ws.next()).await;

    ws.send(Message::Text(
        json!({ "type": "join_queue", "mode": "1v1", "vs_bot": false })
            .to_string()
            .into(),
    ))
    .await
    .unwrap();
    let msg2: Value = serde_json::from_str(
        tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap()
            .to_text()
            .unwrap(),
    )
    .unwrap();
    assert_eq!(msg2["type"], "error");
    assert_eq!(msg2["code"], "rate_limited");
}

#[tokio::test]
async fn rate_limiting_enforces_world_boss_mutation_quotas() {
    let state = build_hardened_state(
        Some("http://127.0.0.1:5178"),
        RateLimitConfig {
            world_boss_max_requests: 3,
            world_boss_window_secs: 60,
            ..RateLimitConfig::default()
        },
    );
    let app = build_router(Arc::clone(&state));

    let reg_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/register")
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.20")
                .body(Body::from(
                    json!({
                        "username": "wb_ratelimit_user",
                        "password": "password123",
                        "starter_pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(reg_res.status(), StatusCode::CREATED);
    let reg_body: Value = serde_json::from_slice(
        &axum::body::to_bytes(reg_res.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap();
    let token = reg_body["token"].as_str().unwrap().to_string();
    let player_id = reg_body["account"]["player_id"]
        .as_str()
        .unwrap()
        .to_string();

    // 1st mutation slot: POST /world-boss/start succeeds.
    let start_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/world-boss/start")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.20")
                .body(Body::from(
                    json!({
                        "player_id": player_id,
                        "pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(start_res.status(), StatusCode::OK);

    // 2nd mutation slot: POST /world-boss/complete reaches handler (empty actions -> 400).
    let complete_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/world-boss/complete")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.20")
                .body(Body::from(
                    json!({
                        "match_id": uuid::Uuid::new_v4(),
                        "actions": []
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_ne!(complete_res.status(), StatusCode::TOO_MANY_REQUESTS);

    // 3rd mutation slot: POST /world-boss/claim-milestone reaches handler (400, not 429).
    let claim_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/world-boss/claim-milestone")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.20")
                .body(Body::from(
                    json!({
                        "player_id": player_id,
                        "threshold": 2500
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(claim_res.status(), StatusCode::BAD_REQUEST);

    // 4th mutation from same IP exceeds 3 req quota -> 429 Too Many Requests with Retry-After.
    let blocked_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/world-boss/start")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.20")
                .body(Body::from(
                    json!({
                        "player_id": player_id,
                        "pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(blocked_res.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(blocked_res.headers().get(header::RETRY_AFTER).is_some());

    // Read endpoint GET /world-boss and a different client IP remain unblocked.
    let status_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/pokiwar/v1/world-boss")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header("x-forwarded-for", "198.51.100.20")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(status_res.status(), StatusCode::OK);

    let other_ip_res = app
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/world-boss/start")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .header("x-forwarded-for", "198.51.100.21")
                .body(Body::from(
                    json!({
                        "player_id": player_id,
                        "pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(other_ip_res.status(), StatusCode::OK);
}
