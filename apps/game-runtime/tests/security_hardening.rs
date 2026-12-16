use std::{net::SocketAddr, sync::Arc, time::Duration};

use aetheria_game_runtime::{
    AppEnv, CorsConfig, InMemoryStore, LiveCatalogHandle, MAX_RATE_LIMIT_BUCKETS, PgTlsMode,
    PokiwarStore, PvpConfig, RateLimitConfig, RuntimeAppState, TrustedProxies, build_router,
    resolve_database_url, resolve_dev_seed, resolve_jwt_secret, sanitize_uri_for_log,
};
use aetheria_security::player_auth::MIN_JWT_SECRET_BYTES;
use axum::{
    body::Body,
    http::{Method, Request, StatusCode, Uri, header},
};
use futures_util::{SinkExt, StreamExt};
use pokiwar_progression::{ProgressionCatalog, daily_bucket, default_catalog_dir};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio_tungstenite::{
    connect_async,
    tungstenite::{Message, client::IntoClientRequest},
};
use tower::ServiceExt;

fn build_hardened_state(
    allowed_origins: Option<&str>,
    rate_limits: RateLimitConfig,
) -> Arc<RuntimeAppState> {
    build_hardened_state_with_proxies(
        allowed_origins,
        rate_limits,
        TrustedProxies::trust_missing_peer_for_tests(),
    )
}

fn build_hardened_state_with_proxies(
    allowed_origins: Option<&str>,
    rate_limits: RateLimitConfig,
    trusted_proxies: TrustedProxies,
) -> Arc<RuntimeAppState> {
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap());
    let store: Arc<dyn PokiwarStore> = Arc::new(InMemoryStore::new());
    let jwt_secret = "hardened_test_jwt_secret_at_least_32_bytes_long";
    let cors = CorsConfig::from_env(AppEnv::Production, allowed_origins).unwrap();
    Arc::new(RuntimeAppState::with_full_config(
        AppEnv::Production,
        LiveCatalogHandle::new(catalog),
        store,
        jwt_secret,
        PvpConfig::default(),
        cors,
        trusted_proxies,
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
            mutation_max_requests: 120,
            mutation_window_secs: 60,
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

    let ticket_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/ws-ticket")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header("x-forwarded-for", "198.51.100.12")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ticket_res.status(), StatusCode::OK);
    let ticket_body: Value = serde_json::from_slice(
        &axum::body::to_bytes(ticket_res.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap();
    let ws_ticket = ticket_body["ticket"].as_str().unwrap();

    let mut ws_req = format!("ws://{addr}/ws/pokiwar/v1/pvp?ticket={ws_ticket}")
        .into_client_request()
        .unwrap();
    ws_req.headers_mut().insert(
        header::ORIGIN,
        header::HeaderValue::from_static("http://127.0.0.1:5178"),
    );
    let (mut ws, _) = connect_async(ws_req).await.unwrap();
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

#[tokio::test]
async fn unauthenticated_idor_and_cross_player_mutations_are_rejected() {
    let state = build_hardened_state(Some("https://pokiwar.example"), RateLimitConfig::default());
    let app = build_router(Arc::clone(&state));

    let register_user = |username: &'static str| {
        let app = app.clone();
        async move {
            let res = app
                .oneshot(
                    Request::builder()
                        .method(Method::POST)
                        .uri("/api/pokiwar/v1/auth/register")
                        .header(header::CONTENT_TYPE, "application/json")
                        .body(Body::from(
                            json!({
                                "username": username,
                                "password": "password123",
                                "starter_pet_id": "fire_hac_viem_dao_01"
                            })
                            .to_string(),
                        ))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::CREATED);
            let body: Value = serde_json::from_slice(
                &axum::body::to_bytes(res.into_body(), 1024 * 1024)
                    .await
                    .unwrap(),
            )
            .unwrap();
            (
                body["account"]["player_id"].as_str().unwrap().to_string(),
                body["token"].as_str().unwrap().to_string(),
            )
        }
    };

    let (alice_id, alice_tok) = register_user("idor_alice").await;
    let (_bob_id, bob_tok) = register_user("idor_bob").await;

    // Unauthenticated reads & writes targeting Alice MUST fail with 401 Unauthorized.
    let unauth_checks: Vec<(Method, String, Option<Value>)> = vec![
        (
            Method::GET,
            format!("/api/pokiwar/v1/profiles/{alice_id}"),
            None,
        ),
        (
            Method::POST,
            format!("/api/pokiwar/v1/profiles/{alice_id}/open-orb"),
            Some(json!({ "orb_tier": 1 })),
        ),
        (
            Method::POST,
            format!("/api/pokiwar/v1/profiles/{alice_id}/level-up"),
            Some(json!({ "pet_id": "fire_hac_viem_dao_01" })),
        ),
        (
            Method::POST,
            "/api/pokiwar/v1/pve/start".to_string(),
            Some(json!({
                "player_id": alice_id,
                "stage_id": "r1_s1",
                "pet_id": "fire_hac_viem_dao_01"
            })),
        ),
        (
            Method::POST,
            "/api/pokiwar/v1/world-boss/start".to_string(),
            Some(json!({
                "player_id": alice_id,
                "pet_id": "fire_hac_viem_dao_01"
            })),
        ),
        (
            Method::POST,
            "/api/pokiwar/v1/world-boss/claim-milestone".to_string(),
            Some(json!({
                "player_id": alice_id,
                "threshold": 2500
            })),
        ),
    ];

    for (method, uri, body) in &unauth_checks {
        let mut req = Request::builder().method(method.clone()).uri(uri);
        let payload = if let Some(val) = body {
            req = req.header(header::CONTENT_TYPE, "application/json");
            Body::from(val.to_string())
        } else {
            Body::empty()
        };
        let res = app
            .clone()
            .oneshot(req.body(payload).unwrap())
            .await
            .unwrap();
        assert_eq!(
            res.status(),
            StatusCode::UNAUTHORIZED,
            "expected 401 for unauthenticated {method} {uri}"
        );
    }

    // Bob's valid Bearer JWT targeting Alice MUST fail with 403 Forbidden.
    for (method, uri, body) in &unauth_checks {
        let mut req = Request::builder()
            .method(method.clone())
            .uri(uri)
            .header(header::AUTHORIZATION, format!("Bearer {bob_tok}"));
        let payload = if let Some(val) = body {
            req = req.header(header::CONTENT_TYPE, "application/json");
            Body::from(val.to_string())
        } else {
            Body::empty()
        };
        let res = app
            .clone()
            .oneshot(req.body(payload).unwrap())
            .await
            .unwrap();
        assert_eq!(
            res.status(),
            StatusCode::FORBIDDEN,
            "expected 403 for cross-player {method} {uri}"
        );
    }

    // Alice with her own Bearer JWT succeeds on GET /profiles/{alice_id}.
    let own_res = app
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri(format!("/api/pokiwar/v1/profiles/{alice_id}"))
                .header(header::AUTHORIZATION, format!("Bearer {alice_tok}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(own_res.status(), StatusCode::OK);
}

#[test]
fn production_database_url_fail_fast_and_tls_mode_policy() {
    assert!(resolve_database_url(AppEnv::Production, None, None).is_err());
    assert!(resolve_database_url(AppEnv::Production, Some(""), Some("0")).is_err());
    assert_eq!(
        resolve_database_url(AppEnv::Production, None, Some("1")),
        Ok((None, true))
    );
    assert_eq!(
        PgTlsMode::resolve(true, None, "postgresql://u:p@db.example:5432/app"),
        Ok(PgTlsMode::Require)
    );
    assert_eq!(
        PgTlsMode::resolve(false, None, "postgresql://u:p@127.0.0.1:5432/app"),
        Ok(PgTlsMode::Disable)
    );
}

#[tokio::test]
async fn untrusted_forwarded_headers_are_ignored_and_rate_limiter_stays_bounded() {
    let state = build_hardened_state_with_proxies(
        Some("https://pokiwar.example"),
        RateLimitConfig {
            auth_max_requests: 2,
            auth_window_secs: 60,
            ..RateLimitConfig::default()
        },
        TrustedProxies::none(),
    );

    // RateLimiter memory stays strictly bounded under massive IP churn.
    let now = std::time::Instant::now();
    for i in 0..(MAX_RATE_LIMIT_BUCKETS + 1_500) {
        let _ = state.rate_limiter.check_at(
            "flood",
            &format!("203.0.113.{i}"),
            5,
            Duration::from_secs(60),
            now,
        );
    }
    assert!(state.rate_limiter.len() <= MAX_RATE_LIMIT_BUCKETS);

    // Real TCP socket with empty TRUSTED_PROXIES ignores spoofed X-Forwarded-For headers.
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let app = build_router(Arc::clone(&state));
    tokio::spawn(async move {
        axum::serve(
            listener,
            app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
        .unwrap();
    });

    async fn raw_http_post(addr: SocketAddr, spoofed_xff: &str) -> u16 {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
        let body = r#"{"username":"nobody","password":"wrongpassword"}"#;
        let req = format!(
            "POST /api/pokiwar/v1/auth/login HTTP/1.1\r\n\
             Host: localhost\r\n\
             Content-Type: application/json\r\n\
             X-Forwarded-For: {spoofed_xff}\r\n\
             Content-Length: {}\r\n\
             Connection: close\r\n\r\n\
             {body}",
            body.len()
        );
        stream.write_all(req.as_bytes()).await.unwrap();
        let mut buf = Vec::new();
        stream.read_to_end(&mut buf).await.unwrap();
        let head = String::from_utf8_lossy(&buf);
        head.lines()
            .next()
            .unwrap()
            .split_whitespace()
            .nth(1)
            .unwrap()
            .parse::<u16>()
            .unwrap()
    }

    assert_eq!(raw_http_post(addr, "198.51.100.1").await, 401);
    assert_eq!(raw_http_post(addr, "198.51.100.2").await, 401);
    // 3rd request carries a brand-new spoofed XFF IP, yet MUST hit 429 because peer is 127.0.0.1!
    assert_eq!(raw_http_post(addr, "198.51.100.3").await, 429);
}

#[tokio::test]
async fn websocket_enforces_origin_single_use_tickets_and_blocks_prod_query_jwt() {
    let state = build_hardened_state_with_proxies(
        Some("https://pokiwar.example"),
        RateLimitConfig::default(),
        TrustedProxies::none(),
    );
    let app = build_router(Arc::clone(&state));

    let reg = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/register")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "username": "ws_sec_user",
                        "password": "password123",
                        "starter_pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(reg.status(), StatusCode::CREATED);
    let reg_body: Value = serde_json::from_slice(
        &axum::body::to_bytes(reg.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap();
    let jwt = reg_body["token"].as_str().unwrap().to_string();

    let ticket_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/ws-ticket")
                .header(header::AUTHORIZATION, format!("Bearer {jwt}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ticket_res.status(), StatusCode::OK);
    let ticket_body: Value = serde_json::from_slice(
        &axum::body::to_bytes(ticket_res.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap();
    let ticket = ticket_body["ticket"].as_str().unwrap().to_string();
    assert!(ticket.starts_with("wst_"));

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let ws_app = build_router(Arc::clone(&state));
    tokio::spawn(async move {
        axum::serve(
            listener,
            ws_app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
        .unwrap();
    });

    // 1. Disallowed Origin rejected (403) without consuming the ticket!
    let mut bad_origin_req = format!("ws://{addr}/ws/pokiwar/v1/pvp?ticket={ticket}")
        .into_client_request()
        .unwrap();
    bad_origin_req.headers_mut().insert(
        header::ORIGIN,
        header::HeaderValue::from_static("https://evil.example"),
    );
    let bad_origin_err = connect_async(bad_origin_req).await.unwrap_err();
    assert!(bad_origin_err.to_string().contains("403"));

    // 2. Raw ?token=<jwt> rejected in AppEnv::Production (401).
    let mut raw_jwt_req = format!("ws://{addr}/ws/pokiwar/v1/pvp?token={jwt}")
        .into_client_request()
        .unwrap();
    raw_jwt_req.headers_mut().insert(
        header::ORIGIN,
        header::HeaderValue::from_static("https://pokiwar.example"),
    );
    let raw_jwt_err = connect_async(raw_jwt_req).await.unwrap_err();
    assert!(raw_jwt_err.to_string().contains("401"));

    // 3. Valid single-use ticket + allowed Origin succeeds.
    let mut ok_req = format!("ws://{addr}/ws/pokiwar/v1/pvp?ticket={ticket}")
        .into_client_request()
        .unwrap();
    ok_req.headers_mut().insert(
        header::ORIGIN,
        header::HeaderValue::from_static("https://pokiwar.example"),
    );
    let (mut ws, _) = connect_async(ok_req).await.unwrap();
    let first: Value = serde_json::from_str(
        tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap()
            .to_text()
            .unwrap(),
    )
    .unwrap();
    assert_eq!(first["type"], "connected");
    drop(ws);

    // 4. Replaying the same single-use ticket fails with 401.
    let mut replay_req = format!("ws://{addr}/ws/pokiwar/v1/pvp?ticket={ticket}")
        .into_client_request()
        .unwrap();
    replay_req.headers_mut().insert(
        header::ORIGIN,
        header::HeaderValue::from_static("https://pokiwar.example"),
    );
    let replay_err = connect_async(replay_req).await.unwrap_err();
    assert!(replay_err.to_string().contains("401"));
}

#[tokio::test]
async fn world_boss_milestone_concurrent_double_claim_awards_exactly_once() {
    let state = build_hardened_state(Some("https://pokiwar.example"), RateLimitConfig::default());
    let app = build_router(Arc::clone(&state));

    let reg = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/pokiwar/v1/auth/register")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "username": "wb_race_user",
                        "password": "password123",
                        "starter_pet_id": "fire_hac_viem_dao_01"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(reg.status(), StatusCode::CREATED);
    let reg_body: Value = serde_json::from_slice(
        &axum::body::to_bytes(reg.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap();
    let player_id = reg_body["account"]["player_id"]
        .as_str()
        .unwrap()
        .to_string();
    let token = reg_body["token"].as_str().unwrap().to_string();
    let initial_beri = reg_body["profile"]["beri"].as_u64().unwrap();

    let day = daily_bucket(aetheria_game_runtime::features::persistence::now_epoch_secs());
    let mut cycle = state
        .store
        .get_world_boss_cycle(day, &player_id)
        .await
        .unwrap();
    cycle.total_damage = 3_000;
    state.store.save_world_boss_cycle(cycle).await.unwrap();

    let claim_once = || {
        let app = app.clone();
        let token = token.clone();
        let player_id = player_id.clone();
        async move {
            app.oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri("/api/pokiwar/v1/world-boss/claim-milestone")
                    .header(header::AUTHORIZATION, format!("Bearer {token}"))
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(
                        json!({ "player_id": player_id, "threshold": 2500 }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap()
            .status()
        }
    };

    let (status_a, status_b) = tokio::join!(claim_once(), claim_once());
    let statuses = [status_a, status_b];
    assert_eq!(
        statuses.iter().filter(|&&s| s == StatusCode::OK).count(),
        1,
        "expected exactly one concurrent claim to succeed, got {statuses:?}"
    );
    assert_eq!(statuses.iter().filter(|&&s| s != StatusCode::OK).count(), 1);

    let after_profile = state.store.get_profile(&player_id).await.unwrap();
    assert_eq!(after_profile.beri, initial_beri + 600);
}
