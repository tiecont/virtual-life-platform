use std::sync::Arc;

use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode},
};
use pokiwar_combat_core::{
    CombatAction, CombatConfig, MatchPhase, Side, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    PlayerProfile, ProgressionCatalog, build_pve_match_config, default_catalog_dir,
};
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::{
    AppState, InMemoryStore, MIGRATION_SQL, ProfileStore, build_router, error::ServerError,
    replay::verify_pve_replay,
};

fn load_catalog() -> Arc<ProgressionCatalog> {
    Arc::new(
        ProgressionCatalog::load_from_dir(&default_catalog_dir()).expect("live catalog must load"),
    )
}

fn build_test_app(salt: u64) -> (Router, Arc<ProgressionCatalog>, Arc<InMemoryStore>) {
    let catalog = load_catalog();
    let store = Arc::new(InMemoryStore::new());
    let state = AppState::with_salt(Arc::clone(&catalog), store.clone(), salt);
    (build_router(state), catalog, store)
}

fn simulate_player_transcript(
    seed: u64,
    config: &CombatConfig,
) -> (Option<Side>, u64, Vec<CombatAction>) {
    let initial = start_match(seed, config).unwrap();
    let mut state = initial.next_state;
    let mut final_hash = initial.state_hash;
    let mut player_actions = Vec::new();

    for _ in 0..350 {
        if let MatchPhase::Ended { winner, .. } = state.phase {
            return (winner, final_hash, player_actions);
        }
        let action = choose_ai_action(&state, config);
        if state.active_side == Side::Player {
            player_actions.push(action);
        }
        let turn = apply_action(&state, config, action).unwrap();
        state = turn.next_state;
        final_hash = turn.state_hash;
    }
    panic!("simulation did not terminate within 350 steps");
}

async fn send_json(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let req_builder = Request::builder().method(method).uri(uri);
    let request = match body {
        Some(payload) => req_builder
            .header("content-type", "application/json")
            .body(Body::from(payload.to_string()))
            .unwrap(),
        None => req_builder.body(Body::empty()).unwrap(),
    };
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = axum::body::to_bytes(response.into_body(), 1024 * 1024)
        .await
        .unwrap();
    let parsed: Value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    (status, parsed)
}

#[test]
fn replay_verifier_matches_exact_match_and_rejects_tampered_transcripts() {
    let catalog = load_catalog();
    let profile = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();
    let config = build_pve_match_config(&catalog, &profile, "r1_s1", "pyreclaw").unwrap();

    let seed = 2026_u64;
    let (expected_winner, expected_hash, player_actions) =
        simulate_player_transcript(seed, &config);
    assert!(!player_actions.is_empty());

    let verified = verify_pve_replay(seed, &config, &player_actions).unwrap();
    assert_eq!(verified.winner, expected_winner);
    assert_eq!(verified.final_state_hash, expected_hash);
    assert_eq!(verified.player_actions_applied, player_actions.len());

    // 1. Truncated transcript rejected.
    let truncated = &player_actions[..player_actions.len() - 1];
    assert!(matches!(
        verify_pve_replay(seed, &config, truncated),
        Err(ServerError::ReplayRejected(_))
    ));

    // 2. Trailing extra action rejected.
    let mut trailing = player_actions.clone();
    trailing.push(player_actions[0]);
    assert!(matches!(
        verify_pve_replay(seed, &config, &trailing),
        Err(ServerError::ReplayRejected(_))
    ));

    // 3. Wrong actor in player slot rejected.
    let mut wrong_actor = player_actions.clone();
    wrong_actor[0] = match wrong_actor[0] {
        CombatAction::Swap { from, to, .. } => CombatAction::Swap {
            actor: Side::Opponent,
            from,
            to,
        },
        CombatAction::UseCard { slot_index, .. } => CombatAction::UseCard {
            actor: Side::Opponent,
            slot_index,
        },
        CombatAction::UseRageSkill { .. } => CombatAction::UseRageSkill {
            actor: Side::Opponent,
        },
    };
    assert!(matches!(
        verify_pve_replay(seed, &config, &wrong_actor),
        Err(ServerError::ReplayRejected(_))
    ));

    // 4. Illegal card use on turn 1 (insufficient resources) rejected.
    let illegal = vec![CombatAction::UseCard {
        actor: Side::Player,
        slot_index: 0,
    }];
    assert!(matches!(
        verify_pve_replay(seed, &config, &illegal),
        Err(ServerError::ReplayRejected(_))
    ));
}

#[tokio::test]
async fn http_health_and_profile_lifecycle_work() {
    let (app, catalog, _) = build_test_app(777);

    let (status, health) = send_json(&app, Method::GET, "/health", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(health["service"], "pokiwar-server");
    assert_eq!(health["pets"], catalog.pets.len());
    assert_eq!(health["stages"], catalog.stages.len());

    // Invalid player_id rejected.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles",
        Some(json!({ "player_id": "bad player!", "starter_pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Create starter profile.
    let (status, created) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles",
        Some(json!({ "player_id": "trainer-01", "starter_pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["profile"]["active_pet_id"], "pyreclaw");

    // Duplicate create -> 409 Conflict.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles",
        Some(json!({ "player_id": "trainer-01", "starter_pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Fetch created profile.
    let (status, fetched) = send_json(
        &app,
        Method::GET,
        "/api/pokiwar/v1/profiles/trainer-01",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(fetched["profile"]["owned_pets"]["pyreclaw"]["level"], 1);
}

#[tokio::test]
async fn authoritative_pve_loop_anti_replay_and_progression_endpoints_work() {
    let (app, catalog, store) = build_test_app(123456);

    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles",
        Some(json!({ "player_id": "hero_pve", "starter_pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    // Locked stage r1_s2 must be rejected before clearing r1_s1.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/start",
        Some(json!({ "player_id": "hero_pve", "stage_id": "r1_s2", "pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Tampered replay test on a fresh match_id.
    let (status, started_tamper) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/start",
        Some(json!({ "player_id": "hero_pve", "stage_id": "r1_s1", "pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let tamper_match_id = started_tamper["match_id"].as_str().unwrap();
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/complete",
        Some(json!({ "match_id": tamper_match_id, "actions": [] })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Play server-issued r1_s1 sessions until accumulating 3 verified wins.
    let mut verified_wins = 0u32;
    let mut last_won_match_id = String::new();
    for _attempt in 0..20 {
        let (status, started) = send_json(
            &app,
            Method::POST,
            "/api/pokiwar/v1/pve/start",
            Some(json!({ "player_id": "hero_pve", "stage_id": "r1_s1", "pet_id": "pyreclaw" })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let match_id = started["match_id"].as_str().unwrap().to_string();
        let seed: u64 = started["seed"].as_str().unwrap().parse().unwrap();
        let config: CombatConfig = serde_json::from_value(started["config"].clone()).unwrap();
        let (_, _, actions) = simulate_player_transcript(seed, &config);

        let (status, completed) = send_json(
            &app,
            Method::POST,
            "/api/pokiwar/v1/pve/complete",
            Some(json!({ "match_id": match_id, "actions": actions })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(completed["verified"], true);

        if completed["won"].as_bool() == Some(true) {
            verified_wins += 1;
            last_won_match_id = match_id;
            if verified_wins == 3 {
                assert!(completed["profile"]["owned_pets"]["sylvabud"].is_object());
                assert_eq!(completed["profile"]["capture_orbs"]["tier1"], 3);
                break;
            }
        } else {
            assert!(completed["outcome"].is_null());
        }
    }
    assert_eq!(
        verified_wins, 3,
        "must achieve 3 verified wins within 20 seeded fights"
    );

    // Re-submitting an already-finalized match_id must fail with 409 Conflict.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/complete",
        Some(json!({ "match_id": last_won_match_id, "actions": [] })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Level up pyreclaw via HTTP endpoint.
    let (status, lv_up) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles/hero_pve/level-up",
        Some(json!({ "pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(lv_up["outcome"]["new_level"], 2);

    // Switch active Pet to newly unlocked sylvabud.
    let (status, switched) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles/hero_pve/active-pet",
        Some(json!({ "pet_id": "sylvabud" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(switched["profile"]["active_pet_id"], "sylvabud");

    // Open a tier-1 Capture Orb using server-generated seed.
    let (status, orb_res) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles/hero_pve/open-orb",
        Some(json!({ "orb_tier": 1 })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(orb_res["outcome"]["orb_tier"], 1);
    assert_eq!(orb_res["profile"]["capture_orbs"]["tier1"], 2);

    // Stage profile with evolution materials & Lv 10, then test HTTP evolve.
    let mut ready = store.get_profile("hero_pve").await.unwrap();
    ready.owned_pets.get_mut("pyreclaw").unwrap().level = 10;
    ready.beri = 5_000;
    ready.spirit_essence = 15;
    ready.guardian_soul = 5;
    ready.element_stones.fire = 30;
    *ready.pet_shards.entry("pyre_line".to_string()).or_insert(0) += 20;
    store.save_profile("hero_pve", ready).await.unwrap();
    assert!(catalog.pet("pyreclaw_2").is_some());

    let (status, evolved) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/profiles/hero_pve/evolve",
        Some(json!({ "pet_id": "pyreclaw" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(evolved["outcome"]["to_pet_id"], "pyreclaw_2");
    assert!(evolved["profile"]["owned_pets"]["pyreclaw_2"].is_object());
}

#[test]
fn migration_sql_defines_idempotent_tables() {
    assert!(MIGRATION_SQL.contains("CREATE TABLE IF NOT EXISTS pokiwar_profiles"));
    assert!(MIGRATION_SQL.contains("CREATE TABLE IF NOT EXISTS pokiwar_pve_sessions"));
    assert!(MIGRATION_SQL.contains("JSONB"));
    assert!(MIGRATION_SQL.contains("completed_win"));
}
