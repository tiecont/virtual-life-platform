use std::{net::SocketAddr, sync::Arc, time::Duration};

use aetheria_game_runtime::{
    InMemoryStore, PokiwarStore, PvpConfig, RuntimeAppState, build_router, seed_dev_accounts,
};
use futures_util::{SinkExt, StreamExt};
use pokiwar_combat_core::{CombatAction, CombatConfig, MatchState, Side, choose_ai_action};
use pokiwar_progression::{OwnedPet, ProgressionCatalog, default_catalog_dir};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio_tungstenite::{connect_async, tungstenite::Message};

type WsStream =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

async fn spawn_server(pvp_config: PvpConfig) -> (SocketAddr, Arc<RuntimeAppState>) {
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap());
    let store: Arc<dyn PokiwarStore> = Arc::new(InMemoryStore::new());
    seed_dev_accounts(store.as_ref(), &catalog).await.unwrap();
    let state = Arc::new(RuntimeAppState::with_salt(
        catalog,
        store,
        "ws-test-secret",
        pvp_config,
        9001,
    ));
    let app = build_router(Arc::clone(&state));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    (addr, state)
}

async fn create_player(state: &RuntimeAppState, username: &str, starter: &str) -> (String, String) {
    let app = build_router(Arc::new(state.clone()));
    let req = axum::http::Request::builder()
        .method(axum::http::Method::POST)
        .uri("/api/pokiwar/v1/auth/register")
        .header(axum::http::header::CONTENT_TYPE, "application/json")
        .body(axum::body::Body::from(
            json!({
                "username": username,
                "password": "password123",
                "starter_pet_id": starter
            })
            .to_string(),
        ))
        .unwrap();
    let res = tower::ServiceExt::oneshot(app, req).await.unwrap();
    assert_eq!(res.status(), axum::http::StatusCode::CREATED);
    let bytes = axum::body::to_bytes(res.into_body(), 1024 * 1024)
        .await
        .unwrap();
    let val: Value = serde_json::from_slice(&bytes).unwrap();
    (
        val["account"]["player_id"].as_str().unwrap().to_string(),
        val["token"].as_str().unwrap().to_string(),
    )
}

async fn ws_connect(addr: SocketAddr, token: &str) -> WsStream {
    let url = format!("ws://{addr}/ws/pokiwar/v1/pvp?token={token}");
    let (mut ws, _) = connect_async(&url).await.unwrap();
    let first = ws_recv_type(&mut ws, "connected").await;
    assert_eq!(first["type"], "connected");
    ws
}

async fn ws_send(ws: &mut WsStream, msg: Value) {
    ws.send(Message::Text(msg.to_string().into()))
        .await
        .unwrap();
}

async fn ws_recv_json(ws: &mut WsStream) -> Value {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(10);
    loop {
        let frame = tokio::time::timeout_at(deadline, ws.next())
            .await
            .expect("timed out waiting for ws frame")
            .expect("ws stream ended")
            .expect("ws error");
        if let Message::Text(txt) = frame {
            return serde_json::from_str(&txt).unwrap();
        }
    }
}

async fn ws_recv_type(ws: &mut WsStream, expected_type: &str) -> Value {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(12);
    loop {
        let frame = tokio::time::timeout_at(deadline, ws.next())
            .await
            .expect("timed out waiting for expected ws message")
            .expect("ws stream ended")
            .expect("ws error");
        if let Message::Text(txt) = frame {
            let val: Value = serde_json::from_str(&txt).unwrap();
            if val["type"] == expected_type {
                return val;
            }
        }
    }
}

fn pick_legal_action(battle: &Value, state: &RuntimeAppState, your_side: Side) -> CombatAction {
    let match_state: MatchState = serde_json::from_value(battle["state"].clone()).unwrap();
    let active_idx = battle["active_indices"][match your_side {
        Side::Player => 0,
        Side::Opponent => 1,
    }]
    .as_u64()
    .unwrap() as usize;
    let my_pet_id = battle["rosters"][match your_side {
        Side::Player => 0,
        Side::Opponent => 1,
    }][active_idx]["pet_id"]
        .as_str()
        .unwrap();
    let opp_idx = battle["active_indices"][match your_side.other() {
        Side::Player => 0,
        Side::Opponent => 1,
    }]
    .as_u64()
    .unwrap() as usize;
    let opp_pet_id = battle["rosters"][match your_side.other() {
        Side::Player => 0,
        Side::Opponent => 1,
    }][opp_idx]["pet_id"]
        .as_str()
        .unwrap();

    let catalog = state.current_catalog();
    let left_id = if your_side == Side::Player {
        my_pet_id
    } else {
        opp_pet_id
    };
    let right_id = if your_side == Side::Opponent {
        my_pet_id
    } else {
        opp_pet_id
    };
    let cfg = CombatConfig::from_four_layer(
        60,
        catalog.effective_pet_config(left_id, 1).unwrap(),
        catalog.effective_pet_config(right_id, 1).unwrap(),
        [
            Some(catalog.passive_for_pet(left_id).unwrap()),
            Some(catalog.passive_for_pet(right_id).unwrap()),
        ],
        [
            Some(catalog.rage_skill_for_pet(left_id).unwrap()),
            Some(catalog.rage_skill_for_pet(right_id).unwrap()),
        ],
        [
            catalog.ultimate_card_for_pet(left_id).unwrap(),
            catalog.ultimate_card_for_pet(right_id).unwrap(),
        ],
        None,
    );
    choose_ai_action(&match_state, &cfg)
}

#[tokio::test]
async fn pvp_1v1_private_room_anticheat_forfeit_and_elo_leaderboard() {
    let (addr, state) = spawn_server(PvpConfig::default()).await;
    let (id_a, tok_a) = create_player(&state, "pvp_alice", "fire_hac_viem_dao_01").await;
    let (id_b, tok_b) = create_player(&state, "pvp_bob", "earth_thach_long_01").await;

    let mut ws_a = ws_connect(addr, &tok_a).await;
    let mut ws_b = ws_connect(addr, &tok_b).await;

    ws_send(
        &mut ws_a,
        json!({ "type": "join_queue", "mode": "1v1", "room_code": "arena-room-1" }),
    )
    .await;
    let queued = ws_recv_type(&mut ws_a, "queued").await;
    assert_eq!(queued["room_code"], "arena-room-1");

    ws_send(
        &mut ws_b,
        json!({ "type": "join_queue", "mode": "1v1", "room_code": "arena-room-1" }),
    )
    .await;

    let found_a = ws_recv_type(&mut ws_a, "match_found").await;
    let found_b = ws_recv_type(&mut ws_b, "match_found").await;
    let match_id = found_a["match_id"].as_str().unwrap().to_string();
    assert_eq!(found_b["match_id"], match_id);

    let side_a: Side = serde_json::from_value(found_a["your_side"].clone()).unwrap();
    let active_side: Side =
        serde_json::from_value(found_a["battle"]["state"]["active_side"].clone()).unwrap();

    // Inactive player attempting a move must be rejected (anti-cheat).
    if active_side == side_a {
        ws_send(
            &mut ws_b,
            json!({
                "type": "action",
                "match_id": match_id,
                "action": { "type": "use_rage_skill", "actor": side_a.other() }
            }),
        )
        .await;
        let rej = ws_recv_type(&mut ws_b, "action_rejected").await;
        assert_eq!(rej["match_id"], match_id);
    } else {
        ws_send(
            &mut ws_a,
            json!({
                "type": "action",
                "match_id": match_id,
                "action": { "type": "use_rage_skill", "actor": side_a }
            }),
        )
        .await;
        let rej = ws_recv_type(&mut ws_a, "action_rejected").await;
        assert_eq!(rej["match_id"], match_id);
    }

    // Active player plays a legal Swap action.
    let (active_ws, active_found, active_s) = if active_side == side_a {
        (&mut ws_a, &found_a, side_a)
    } else {
        (&mut ws_b, &found_b, side_a.other())
    };
    let legal = pick_legal_action(&active_found["battle"], &state, active_s);
    ws_send(
        active_ws,
        json!({ "type": "action", "match_id": match_id, "action": legal }),
    )
    .await;
    let turn_a = ws_recv_type(&mut ws_a, "turn_resolved").await;
    let turn_b = ws_recv_type(&mut ws_b, "turn_resolved").await;
    assert_eq!(turn_a["battle"]["total_turns"], 1);
    assert_eq!(turn_b["battle"]["total_turns"], 1);

    // Player B forfeits; both receive match_ended with updated ELO & Beri.
    ws_send(
        &mut ws_b,
        json!({ "type": "forfeit", "match_id": match_id }),
    )
    .await;
    let end_a = ws_recv_type(&mut ws_a, "match_ended").await;
    let end_b = ws_recv_type(&mut ws_b, "match_ended").await;
    assert_eq!(end_a["winner_id"], id_a);
    assert_eq!(end_b["winner_id"], id_a);
    assert!(end_a["rating_after"].as_i64().unwrap() > 1000);
    assert!(end_b["rating_after"].as_i64().unwrap() < 1000);
    assert!(end_a["beri_reward"].as_u64().unwrap() > 0);

    let lb = state
        .store
        .get_leaderboard(aetheria_pet_arena::PvpMode::Solo1v1, 10)
        .await
        .unwrap();
    assert_eq!(lb[0].player_id, id_a);
    assert!(lb.iter().any(|e| e.player_id == id_b));

    // PvP replay is stored with deterministic round actions, and PvP activity updates quests.
    let parsed_match_id: uuid::Uuid = match_id.parse().unwrap();
    let replay = state.store.get_match_replay(parsed_match_id).await.unwrap();
    assert_eq!(replay.match_kind, "pvp_1v1");
    assert_eq!(replay.rounds.len(), 1);
    assert_eq!(replay.rounds[0].actions.len(), 1);
    assert_eq!(end_a["profile"]["activity"]["total_pvp_wins"], 1);
    assert_eq!(end_a["profile"]["activity"]["daily_pvp_matches"], 1);
}

#[tokio::test]
async fn pvp_3v3_vs_bot_and_5v5_defense_challenge_and_reconnect_and_timeout() {
    let fast_cfg = PvpConfig {
        turn_timeout: Duration::from_millis(600),
        reconnect_grace: Duration::from_millis(900),
        bot_think_delay: Duration::from_millis(10),
    };
    let (addr, state) = spawn_server(fast_cfg).await;

    // Give a player 3 mega/S Lv 20 pets for a fast 3v3 vs_bot win.
    let (p_id, p_tok) = create_player(&state, "mega_3v3", "fire_hac_viem_dao_01").await;
    let mut prof = state.store.get_profile(&p_id).await.unwrap();
    for pet in [
        "fire_hac_viem_dao_03",
        "earth_thach_long_03",
        "fire_hac_viem_dao_02",
    ] {
        prof.owned_pets.insert(
            pet.to_string(),
            OwnedPet {
                pet_id: pet.to_string(),
                level: 20,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
    }
    prof.squads.pvp_3v3 = vec![
        "fire_hac_viem_dao_03".into(),
        "earth_thach_long_03".into(),
        "fire_hac_viem_dao_02".into(),
    ];
    state.store.save_profile(&p_id, prof).await.unwrap();

    // 1. 3v3 vs bot with AFK timeout auto-play until completion!
    let mut ws = ws_connect(addr, &p_tok).await;
    ws_send(
        &mut ws,
        json!({ "type": "join_queue", "mode": "3v3", "vs_bot": true }),
    )
    .await;
    let found = ws_recv_type(&mut ws, "match_found").await;
    assert_eq!(found["mode"], "3v3");
    assert_eq!(found["battle"]["rosters"][0].as_array().unwrap().len(), 3);

    // Forfeit after verifying bot/turn activity works cleanly.
    let mut saw_turn = false;
    for _ in 0..4 {
        let msg = ws_recv_json(&mut ws).await;
        if msg["type"] == "turn_resolved" {
            saw_turn = true;
            break;
        }
    }
    assert!(saw_turn, "expected turn_resolved from timeout or bot turn");
    ws_send(
        &mut ws,
        json!({ "type": "forfeit", "match_id": found["match_id"] }),
    )
    .await;
    let _ = ws_recv_type(&mut ws, "match_ended").await;

    // 2. 5v5 async challenge against seeded dev_rival!
    let targets = state.store.list_5v5_targets(Some(&p_id), 10).await.unwrap();
    let rival = targets
        .iter()
        .find(|t| t.player_id == "dev_rival_01")
        .unwrap();
    assert_eq!(rival.squad_pet_ids.len(), 5);

    ws_send(
        &mut ws,
        json!({
            "type": "join_queue",
            "mode": "5v5",
            "target_defender_id": rival.player_id
        }),
    )
    .await;
    let found_5v5 = ws_recv_type(&mut ws, "match_found").await;
    assert_eq!(found_5v5["mode"], "5v5");
    assert_eq!(
        found_5v5["battle"]["rosters"][1].as_array().unwrap().len(),
        5
    );
    ws_send(
        &mut ws,
        json!({ "type": "forfeit", "match_id": found_5v5["match_id"] }),
    )
    .await;
    let _ = ws_recv_type(&mut ws, "match_ended").await;
    drop(ws);

    // 3. Disconnect & Reconnect recovery in 1v1 between two human players.
    let (_, tok_1) = create_player(&state, "reconn_1", "fire_hac_viem_dao_01").await;
    let (_, tok_2) = create_player(&state, "reconn_2", "earth_thach_long_01").await;
    let mut ws1 = ws_connect(addr, &tok_1).await;
    let mut ws2 = ws_connect(addr, &tok_2).await;

    ws_send(
        &mut ws1,
        json!({ "type": "join_queue", "mode": "1v1", "room_code": "reconn-room" }),
    )
    .await;
    let _ = ws_recv_type(&mut ws1, "queued").await;
    ws_send(
        &mut ws2,
        json!({ "type": "join_queue", "mode": "1v1", "room_code": "reconn-room" }),
    )
    .await;
    let m1 = ws_recv_type(&mut ws1, "match_found").await;
    let _ = ws_recv_type(&mut ws2, "match_found").await;
    let mid = m1["match_id"].as_str().unwrap().to_string();

    // Drop ws1 -> ws2 gets opponent_disconnected; reconnect ws1 -> gets match_resumed & ws2 gets opponent_reconnected!
    drop(ws1);
    let disc = ws_recv_type(&mut ws2, "opponent_disconnected").await;
    assert_eq!(disc["match_id"], mid);

    let (mut ws1_new, _) = connect_async(&format!("ws://{addr}/ws/pokiwar/v1/pvp?token={tok_1}"))
        .await
        .unwrap();
    let conn = ws_recv_type(&mut ws1_new, "connected").await;
    assert_eq!(conn["active_match_id"], mid);
    let resumed = ws_recv_type(&mut ws1_new, "match_resumed").await;
    assert_eq!(resumed["match_id"], mid);
    let opp_rec = ws_recv_type(&mut ws2, "opponent_reconnected").await;
    assert_eq!(opp_rec["match_id"], mid);

    // Wait for AFK timeout (2 consecutive timeouts on idle side) -> match_ended with afk_timeout!
    let ended = ws_recv_type(&mut ws2, "match_ended").await;
    assert_eq!(ended["reason"], "afk_timeout");
}
