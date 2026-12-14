use aetheria_game_runtime::{PokiwarStore, PostgresStore, seed_dev_accounts};
use aetheria_pet_arena::{PvpMode, verify_pve_replay};
use aetheria_security::player_auth::hash_password;
use pokiwar_combat_core::{
    CombatAction, MatchPhase, Side, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    PlayerProfile, ProgressionCatalog, build_pve_match_config, default_catalog_dir,
    record_stage_victory,
};
use uuid::Uuid;

#[tokio::test]
async fn postgres_store_persists_accounts_pve_replays_and_pvp_matches() {
    let Ok(db_url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("skipping postgres_persistence (TEST_DATABASE_URL not set)");
        return;
    };

    let catalog = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
    let store = PostgresStore::connect(&db_url).await.unwrap();
    store.ping().await.unwrap();

    // Idempotent seed.
    seed_dev_accounts(&store, &catalog).await.unwrap();
    seed_dev_accounts(&store, &catalog).await.unwrap();

    // Create fresh unique account + profile.
    let suffix = Uuid::new_v4().simple().to_string();
    let player_id = format!("pg_test_{}", &suffix[..12]);
    let username = format!("pguser_{}", &suffix[..10]);
    let profile = PlayerProfile::new_account_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
    let account = aetheria_game_runtime::features::persistence::PlayerAccount {
        player_id: player_id.clone(),
        username: Some(username.clone()),
        display_name: "PG Tester".to_string(),
        password_hash: Some(hash_password("pw123456", &[7u8; 16])),
        is_guest: false,
    };
    let (acc, prof) = store
        .create_account_with_profile(account, profile)
        .await
        .unwrap();
    assert_eq!(acc.player_id, player_id);

    // Run PvE session + deterministic replay + atomic finalize.
    let match_id = Uuid::new_v4();
    let config = build_pve_match_config(&catalog, &prof, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    let seed = 2026u64;
    store
        .create_session(aetheria_game_runtime::features::persistence::PveSession {
            match_id,
            player_id: player_id.clone(),
            stage_id: "r1_s1".to_string(),
            player_pet_id: "fire_hac_viem_dao_01".to_string(),
            seed,
            config: config.clone(),
            status: aetheria_game_runtime::features::persistence::SessionStatus::Pending,
            final_state_hash: None,
        })
        .await
        .unwrap();

    let initial = start_match(seed, &config).unwrap();
    let mut state = initial.next_state;
    let mut actions: Vec<CombatAction> = Vec::new();
    while state.phase == MatchPhase::Playing {
        let act = choose_ai_action(&state, &config);
        if state.active_side == Side::Player {
            actions.push(act);
        }
        state = apply_action(&state, &config, act).unwrap().next_state;
    }
    let verified = verify_pve_replay(seed, &config, &actions).unwrap();
    let mut updated_prof = store.get_profile(&player_id).await.unwrap();
    if verified.winner == Some(Side::Player) {
        record_stage_victory(&catalog, &mut updated_prof, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    }
    store
        .finalize_session(
            match_id,
            if verified.winner == Some(Side::Player) {
                aetheria_game_runtime::features::persistence::SessionStatus::CompletedWin
            } else {
                aetheria_game_runtime::features::persistence::SessionStatus::CompletedLoss
            },
            verified.final_state_hash,
            Some(updated_prof),
        )
        .await
        .unwrap();

    // Record PvP result and verify leaderboard + targets.
    let pvp_id = Uuid::new_v4();
    let (r_a, _) = store
        .record_pvp_match_result(
            aetheria_game_runtime::features::persistence::PvpMatchRecord {
                match_id: pvp_id,
                mode: PvpMode::Solo1v1,
                player_a_id: player_id.clone(),
                player_b_id: "dev_rival_01".to_string(),
                winner_id: Some(player_id.clone()),
                end_reason: "team_knockout".to_string(),
                rating_delta_a: 16,
                rating_delta_b: -16,
                turns_played: 8,
                final_state_hash: 999,
            },
            Some(1016),
            Some(984),
            180,
            60,
        )
        .await
        .unwrap();
    assert_eq!(r_a.rating_1v1, 1016);
    assert_eq!(r_a.wins_1v1, 1);

    let targets = store.list_5v5_targets(Some(&player_id), 10).await.unwrap();
    assert!(targets.iter().any(|t| t.player_id == "dev_rival_01"));
}
