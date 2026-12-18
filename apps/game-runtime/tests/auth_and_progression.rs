use std::sync::Arc;

use aetheria_game_runtime::{
    InMemoryStore, PokiwarStore, PvpConfig, RuntimeAppState, build_router, seed_dev_accounts,
};
use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header},
};
use pokiwar_combat_core::{
    CombatAction, CombatConfig, MatchPhase, Side, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{ProgressionCatalog, default_catalog_dir};
use serde_json::{Value, json};
use tower::ServiceExt;

fn test_app() -> (axum::Router, Arc<RuntimeAppState>) {
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap());
    let store: Arc<dyn PokiwarStore> = Arc::new(InMemoryStore::new());
    let state = Arc::new(RuntimeAppState::with_salt(
        catalog,
        store,
        "test-auth-secret-key",
        PvpConfig::default(),
        12345,
    ));
    (build_router(Arc::clone(&state)), state)
}

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(tok) = token {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {tok}"));
    }
    let req_body = if let Some(json_val) = body {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
        Body::from(json_val.to_string())
    } else {
        Body::empty()
    };
    let res = app
        .clone()
        .oneshot(builder.body(req_body).unwrap())
        .await
        .unwrap();
    let status = res.status();
    let bytes = axum::body::to_bytes(res.into_body(), 1024 * 1024)
        .await
        .unwrap();
    let val = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes)
            .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).into_owned()))
    };
    (status, val)
}

#[tokio::test]
async fn auth_register_login_guest_upgrade_and_ownership_guards() {
    let (app, state) = test_app();
    let initial_catalog = state.current_catalog();
    seed_dev_accounts(state.store.as_ref(), &initial_catalog)
        .await
        .unwrap();

    // 1. Register a new account.
    let (status, reg) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/register",
        None,
        Some(json!({
            "username": "trainer_one",
            "password": "secret_password",
            "display_name": "Trainer One",
            "starter_pet_id": "fire_hac_viem_dao_01"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let _token = reg["token"].as_str().unwrap().to_string();
    let player_id = reg["account"]["player_id"].as_str().unwrap().to_string();
    assert_eq!(reg["profile"]["beri"], 500);
    assert_eq!(reg["profile"]["capture_orbs"]["tier1"], 2);

    // 2. Wrong password rejected.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/login",
        None,
        Some(json!({ "username": "trainer_one", "password": "wrong" })),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // 3. Valid login succeeds.
    let (status, login) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/login",
        None,
        Some(json!({ "username": "trainer_one", "password": "secret_password" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(login["account"]["player_id"], player_id);

    // 4. Guest creation + upgrade preserves profile.
    let (status, guest) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/guest",
        None,
        Some(json!({ "starter_pet_id": "earth_thach_long_01" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let guest_token = guest["token"].as_str().unwrap().to_string();
    let guest_id = guest["account"]["player_id"].as_str().unwrap().to_string();
    assert_eq!(guest["account"]["is_guest"], true);

    // Cross-player mutation with wrong token is Forbidden.
    let (status, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/active-pet"),
        Some(&guest_token),
        Some(json!({ "pet_id": "fire_hac_viem_dao_01" })),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    // Upgrade guest -> registered account.
    let (status, upgraded) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/upgrade-guest",
        Some(&guest_token),
        Some(json!({
            "username": "upgraded_hero",
            "password": "hero_password",
            "display_name": "Hero"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(upgraded["account"]["player_id"], guest_id);
    assert_eq!(upgraded["account"]["is_guest"], false);
    assert_eq!(upgraded["account"]["username"], "upgraded_hero");

    // 5. /auth/me works with upgraded token.
    let up_tok = upgraded["token"].as_str().unwrap();
    let (status, me) = send_json(
        &app,
        Method::GET,
        "/api/pokiwar/v1/auth/me",
        Some(up_tok),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(me["account"]["display_name"], "Hero");
}

#[tokio::test]
async fn pve_replay_verification_cards_squads_and_batch_orbs_end_to_end() {
    let (app, state) = test_app();

    let (status, reg) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/register",
        None,
        Some(json!({
            "username": "pve_runner",
            "password": "password123",
            "starter_pet_id": "fire_hac_viem_dao_01"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let token = reg["token"].as_str().unwrap().to_string();
    let player_id = reg["account"]["player_id"].as_str().unwrap().to_string();

    // SOP v3.4 Ultimate Unlock Gate: Sub-S Pet (Rank B) rejects equipping Ultimate cards.
    let (status, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/cards/equip"),
        Some(&token),
        Some(json!({ "pet_id": "fire_hac_viem_dao_01", "card_id": "tide_ripple_guard" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Grant Rank S Form 1 Pet (water_tidecrest_01) + water stones to verify S+ equip & card upgrade.
    {
        let mut prof = state.store.get_profile(&player_id).await.unwrap();
        prof.owned_pets.insert(
            "water_tidecrest_01".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "water_tidecrest_01".into(),
                level: 1,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        prof.owned_cards.insert(
            "tide_ripple_guard".into(),
            pokiwar_progression::OwnedCard {
                card_id: "tide_ripple_guard".into(),
                level: 1,
                copies: 1,
            },
        );
        prof.element_stones
            .add(pokiwar_combat_core::Element::Water, 6);
        state.store.save_profile(&player_id, prof).await.unwrap();
    }

    let (status, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/cards/equip"),
        Some(&token),
        Some(json!({ "pet_id": "water_tidecrest_01", "card_id": "tide_ripple_guard" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, up) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/cards/upgrade"),
        Some(&token),
        Some(json!({ "card_id": "tide_ripple_guard" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(up["outcome"]["new_level"], 2);

    // Open 2 starter tier-1 orbs in a batch.
    let (status, batch) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/open-orbs"),
        Some(&token),
        Some(json!({ "orb_tier": 1, "count": 2 })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(batch["outcome"]["results"].as_array().unwrap().len(), 2);

    // Update squads cleanly.
    let (status, sq) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/squads"),
        Some(&token),
        Some(json!({
            "squads": {
                "pve_pet_id": "fire_hac_viem_dao_01",
                "pvp_1v1": ["fire_hac_viem_dao_01"],
                "pvp_3v3": ["fire_hac_viem_dao_01"],
                "pvp_5v5_attack": ["fire_hac_viem_dao_01"],
                "pvp_5v5_defense": ["fire_hac_viem_dao_01"]
            }
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        sq["outcome"]["squads"]["pvp_1v1"][0],
        "fire_hac_viem_dao_01"
    );

    // Start PvE match r1_s1.
    let (status, started) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/start",
        Some(&token),
        Some(json!({
            "player_id": player_id,
            "stage_id": "r1_s1",
            "pet_id": "fire_hac_viem_dao_01"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let match_id = started["match_id"].as_str().unwrap().to_string();
    let seed: u64 = started["seed"].as_str().unwrap().parse().unwrap();
    let config: CombatConfig = serde_json::from_value(started["config"].clone()).unwrap();

    // Simulate deterministic match to completion.
    let initial = start_match(seed, &config).unwrap();
    let mut state = initial.next_state;
    let mut player_actions: Vec<CombatAction> = Vec::new();
    while state.phase == MatchPhase::Playing {
        let action = choose_ai_action(&state, &config);
        if state.active_side == Side::Player {
            player_actions.push(action);
        }
        state = apply_action(&state, &config, action).unwrap().next_state;
    }

    // Tampered incomplete replay must fail with 400.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/complete",
        Some(&token),
        Some(json!({
            "match_id": match_id,
            "actions": &player_actions[..player_actions.len() - 1]
        })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Valid complete replay must succeed with 200 and verify.
    let (status, completed) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/complete",
        Some(&token),
        Some(json!({
            "match_id": match_id,
            "actions": player_actions
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(completed["verified"], true);

    // Double completion must fail with 409 Conflict.
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/complete",
        Some(&token),
        Some(json!({
            "match_id": match_id,
            "actions": []
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Public shareable PvE replay and player replay summary must be available.
    let (status, replay_doc) = send_json(
        &app,
        Method::GET,
        &format!("/api/pokiwar/v1/replays/{match_id}"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(replay_doc["match_id"], match_id);
    assert_eq!(replay_doc["match_kind"], "pve");
    assert_eq!(replay_doc["player_a_id"], player_id);
    let round_seed: u64 = replay_doc["rounds"][0]["seed"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    let round_cfg: CombatConfig =
        serde_json::from_value(replay_doc["rounds"][0]["config"].clone()).unwrap();
    let round_actions: Vec<CombatAction> =
        serde_json::from_value(replay_doc["rounds"][0]["actions"].clone()).unwrap();
    assert!(!round_actions.is_empty());
    let mut r_res = start_match(round_seed, &round_cfg).unwrap();
    for act in round_actions {
        r_res = apply_action(&r_res.next_state, &round_cfg, act).unwrap();
    }
    assert_eq!(
        r_res.state_hash.to_string(),
        replay_doc["final_state_hash"].as_str().unwrap()
    );

    let (status, player_replays) = send_json(
        &app,
        Method::GET,
        &format!("/api/pokiwar/v1/replays/player/{player_id}"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(player_replays["replays"][0]["match_id"], match_id);

    // Quests reflect orb opening + card upgrade; claiming daily_orb_1 grants rewards and blocks double-claim.
    let (status, quests_res) = send_json(
        &app,
        Method::GET,
        &format!("/api/pokiwar/v1/profiles/{player_id}/quests"),
        Some(&token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let daily_orb = quests_res["quests"]
        .as_array()
        .unwrap()
        .iter()
        .find(|q| q["id"] == "daily_orb_1")
        .unwrap();
    assert_eq!(daily_orb["completed"], true);

    let (status, claim_res) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/quests/claim"),
        Some(&token),
        Some(json!({ "quest_id": "daily_orb_1" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(claim_res["outcome"]["beri_gained"], 180);

    let (status, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/pokiwar/v1/profiles/{player_id}/quests/claim"),
        Some(&token),
        Some(json!({ "quest_id": "daily_orb_1" })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Season summary endpoint returns S1-2026 tiers.
    let (status, season) =
        send_json(&app, Method::GET, "/api/pokiwar/v1/pvp/season", None, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(season["season_id"], "S1-2026");
    assert!(!season["tiers"].as_array().unwrap().is_empty());
}

#[tokio::test]
async fn live_catalog_endpoint_hot_reloads_released_three_form_pet_line() {
    let (app, state) = test_app();

    let (base_status, base_cat) =
        send_json(&app, Method::GET, "/api/pokiwar/v1/catalog", None, None).await;
    assert_eq!(base_status, StatusCode::OK);
    let base_pets_len = base_cat["bundle"]["pets_file"]["pets"]
        .as_array()
        .unwrap()
        .len();
    let base_cards_len = base_cat["bundle"]["cards_file"]["cards"]
        .as_array()
        .unwrap()
        .len();

    let make_bp = |id: &str,
                   name: &str,
                   rank: &str,
                   form: u8,
                   next: Option<&str>,
                   stats: (u64, u64, u64),
                   card: (&str, u64, u64)| {
        let (hp, atk, def) = stats;
        let (card_id, mana, rage) = card;
        json!({
            "schema_version": "3.4.0",
            "pet": {
                "id": id,
                "name": name,
                "element": "metal",
                "rank": rank,
                "form": form,
                "progression_type": "evolvable",
                "design_axes": { "motion_rig": "grounded_agile", "rank": rank, "form": form },
                "evolution": next.map(|n| json!({ "next_pet_id": n, "min_level": if form == 1 { 10 } else { 20 } })),
                "base_stats": { "hp": hp, "atk": atk, "def": def, "speed": 100 + u64::from(form) * 8, "max_shield": 460 + u64::from(form) * 85 }
            },
            "choreography": {
                "motion_rig": "grounded_agile",
                "normal_attack": { "impact_vfx": format!("vfx_{id}") }
            },
            "skill_cards": [{
                "id": card_id,
                "name": format!("{name} Art"),
                "cost": { "mana": mana, "rage": rage, "elemental_charge": 10 },
                "cooldown_turns": 3,
                "description": format!("Skill of {name}"),
                "execution_sequence": []
            }]
        })
    };

    state
        .store
        .upsert_released_pet_asset(
            "metal_aegis_01",
            "Ferron",
            "v1.0.0",
            make_bp(
                "metal_aegis_01",
                "Ferron",
                "S",
                1,
                Some("metal_aegis_02"),
                (1480, 76, 50),
                ("ferron_ult_01", 36, 0),
            ),
            "released",
        )
        .await
        .unwrap();
    state
        .store
        .upsert_released_pet_asset(
            "metal_aegis_02",
            "Aegiron",
            "v1.0.0",
            make_bp(
                "metal_aegis_02",
                "Aegiron",
                "S",
                2,
                Some("metal_aegis_03"),
                (1730, 88, 58),
                ("aegis_steel_flash", 38, 0),
            ),
            "released",
        )
        .await
        .unwrap();
    state
        .store
        .upsert_released_pet_asset(
            "metal_aegis_03",
            "Chronometal",
            "v1.0.0",
            make_bp(
                "metal_aegis_03",
                "Chronometal",
                "S",
                3,
                None,
                (2010, 102, 67),
                ("chrono_blade_storm", 40, 0),
            ),
            "released",
        )
        .await
        .unwrap();
    // 1-form incomplete draft should not leak into playable roster.
    state
        .store
        .upsert_released_pet_asset(
            "water_draft_01",
            "Drafty",
            "v0.1.0",
            make_bp(
                "water_draft_01",
                "Drafty",
                "C",
                1,
                None,
                (1020, 52, 33),
                ("draft_rage", 0, 90),
            ),
            "released",
        )
        .await
        .unwrap();

    let (status, cat_res) =
        send_json(&app, Method::GET, "/api/pokiwar/v1/catalog", None, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(cat_res["unchanged"], false);
    assert_eq!(cat_res["catalog_version"], 4);
    assert_eq!(
        cat_res["bundle"]["pets_file"]["pets"]
            .as_array()
            .unwrap()
            .len(),
        base_pets_len + 3
    );
    assert_eq!(
        cat_res["bundle"]["cards_file"]["cards"]
            .as_array()
            .unwrap()
            .len(),
        base_cards_len + 3
    );

    let (status_same, same_res) = send_json(
        &app,
        Method::GET,
        "/api/pokiwar/v1/catalog?since=4",
        None,
        None,
    )
    .await;
    assert_eq!(status_same, StatusCode::OK);
    assert_eq!(same_res["unchanged"], true);
    assert!(same_res.get("bundle").is_none());

    let (reg_status, reg) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/register",
        None,
        Some(json!({
            "username": "dynamic_trainer",
            "password": "secret_password",
            "display_name": "Dynamic Trainer",
            "starter_pet_id": "metal_aegis_01"
        })),
    )
    .await;
    assert_eq!(reg_status, StatusCode::CREATED);
    assert_eq!(reg["profile"]["active_pet_id"], "metal_aegis_01");
    let token = reg["token"].as_str().unwrap();
    let player_id = reg["account"]["player_id"].as_str().unwrap();

    let (pve_status, pve_start) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/pve/start",
        Some(token),
        Some(json!({
            "player_id": player_id,
            "stage_id": "r1_s1",
            "pet_id": "metal_aegis_01"
        })),
    )
    .await;
    assert_eq!(pve_status, StatusCode::OK);
    assert_eq!(pve_start["config"]["pets"][0]["id"], "metal_aegis_01");
}

fn first_player_action(seed: u64, config: CombatConfig) -> CombatAction {
    let mut state = start_match(seed, &config).unwrap().next_state;
    while matches!(state.phase, MatchPhase::Playing) && state.active_side == Side::Opponent {
        let ai = choose_ai_action(&state, &config);
        state = apply_action(&state, &config, ai).unwrap().next_state;
    }
    choose_ai_action(&state, &config)
}

#[tokio::test]
async fn world_boss_full_loop_and_runtime_asset_manifest() {
    let (app, state) = test_app();

    // 1. /api/catalog/manifest serves released Control Tower assets & client_version short-circuit
    state
        .store
        .upsert_released_pet_asset(
            "water_yukiko_01",
            "Yukiko",
            "v1.0.0",
            json!({ "schema_version": "3.3.0", "pet": { "id": "water_yukiko_01", "name": "Yukiko" } }),
            "released",
        )
        .await
        .unwrap();

    let (m_status, m_res) = send_json(&app, Method::GET, "/api/catalog/manifest", None, None).await;
    assert_eq!(m_status, StatusCode::OK);
    assert_eq!(m_res["catalog_version"], 1);
    assert_eq!(m_res["unchanged"], false);
    assert_eq!(m_res["assets"].as_array().unwrap().len(), 1);
    assert_eq!(m_res["assets"][0]["asset_key"], "water_yukiko_01");

    let (m_same_status, m_same) = send_json(
        &app,
        Method::GET,
        "/api/catalog/manifest?client_version=1",
        None,
        None,
    )
    .await;
    assert_eq!(m_same_status, StatusCode::OK);
    assert_eq!(m_same["unchanged"], true);
    assert_eq!(m_same["assets"].as_array().unwrap().len(), 0);

    // 2. Register trainer and check World Boss status
    let starter_id = state
        .current_catalog()
        .pets
        .iter()
        .find(|p| p.form == 1)
        .unwrap()
        .id
        .clone();
    let (reg_status, reg) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/auth/register",
        None,
        Some(json!({
            "username": "raid_champion",
            "password": "secret_password",
            "display_name": "Raid Champion",
            "starter_pet_id": starter_id
        })),
    )
    .await;
    assert_eq!(reg_status, StatusCode::CREATED);
    let token = reg["token"].as_str().unwrap().to_string();
    let player_id = reg["account"]["player_id"].as_str().unwrap().to_string();

    let (wb_status, wb) = send_json(
        &app,
        Method::GET,
        "/api/pokiwar/v1/world-boss",
        Some(&token),
        None,
    )
    .await;
    assert_eq!(wb_status, StatusCode::OK);
    assert_eq!(wb["boss_max_hp"], 12_000);
    assert_eq!(wb["max_turns"], 20);
    assert_eq!(wb["max_daily_attempts"], 3);
    assert_eq!(wb["milestones"].as_array().unwrap().len(), 3);
    assert_eq!(wb["player_cycle"]["attempts_used"], 0);
    let day_bucket = wb["day_bucket"].as_u64().unwrap();

    // 3. Complete 3 raid runs with server-verified early cashout and inspect replay + leaderboard
    let mut first_match_id = String::new();
    for attempt in 1..=3u32 {
        let (st_status, start_res) = send_json(
            &app,
            Method::POST,
            "/api/pokiwar/v1/world-boss/start",
            Some(&token),
            Some(json!({
                "player_id": player_id,
                "pet_id": starter_id
            })),
        )
        .await;
        assert_eq!(st_status, StatusCode::OK);
        let match_id = start_res["match_id"].as_str().unwrap().to_string();
        if attempt == 1 {
            first_match_id = match_id.clone();
        }
        let seed: u64 = start_res["seed"].as_str().unwrap().parse().unwrap();
        let config: CombatConfig = serde_json::from_value(start_res["config"].clone()).unwrap();
        let act = first_player_action(seed, config);

        let (comp_status, comp_res) = send_json(
            &app,
            Method::POST,
            "/api/pokiwar/v1/world-boss/complete",
            Some(&token),
            Some(json!({
                "match_id": match_id,
                "actions": [act]
            })),
        )
        .await;
        assert_eq!(comp_status, StatusCode::OK);
        assert_eq!(comp_res["verified"], true);
        assert_eq!(comp_res["cycle"]["attempts_used"], attempt);
    }

    // 4th raid attempt in the same day must be rejected
    let (fourth_status, _) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/world-boss/start",
        Some(&token),
        Some(json!({
            "player_id": player_id,
            "pet_id": starter_id
        })),
    )
    .await;
    assert_eq!(fourth_status, StatusCode::BAD_REQUEST);

    // Replay for World Boss match is persisted with match_kind = "world_boss"
    let (rep_status, rep) = send_json(
        &app,
        Method::GET,
        &format!("/api/pokiwar/v1/replays/{first_match_id}"),
        None,
        None,
    )
    .await;
    assert_eq!(rep_status, StatusCode::OK);
    assert_eq!(rep["match_kind"], "world_boss");

    // Leaderboard reflects the player
    let (lb_status, lb) = send_json(
        &app,
        Method::GET,
        "/api/pokiwar/v1/world-boss",
        Some(&token),
        None,
    )
    .await;
    assert_eq!(lb_status, StatusCode::OK);
    assert_eq!(lb["leaderboard"][0]["player_id"], player_id);

    // Claiming 2500 milestone when total_damage < 2500 fails cleanly, then succeeds once threshold reached
    if lb["player_cycle"]["total_damage"].as_u64().unwrap() < 2_500 {
        let (early_claim_status, _) = send_json(
            &app,
            Method::POST,
            "/api/pokiwar/v1/world-boss/claim-milestone",
            Some(&token),
            Some(json!({
                "player_id": player_id,
                "threshold": 2500
            })),
        )
        .await;
        assert_eq!(early_claim_status, StatusCode::BAD_REQUEST);
    }

    let mut boosted_cycle = state
        .store
        .get_world_boss_cycle(day_bucket, &player_id)
        .await
        .unwrap();
    boosted_cycle.total_damage = boosted_cycle.total_damage.max(2_600);
    state
        .store
        .save_world_boss_cycle(boosted_cycle)
        .await
        .unwrap();

    let (claim_status, claim_res) = send_json(
        &app,
        Method::POST,
        "/api/pokiwar/v1/world-boss/claim-milestone",
        Some(&token),
        Some(json!({
            "player_id": player_id,
            "threshold": 2500
        })),
    )
    .await;
    assert_eq!(claim_status, StatusCode::OK);
    assert_eq!(claim_res["outcome"]["beri_gained"], 600);
    assert_eq!(claim_res["outcome"]["tier2_orbs_gained"], 1);
}
