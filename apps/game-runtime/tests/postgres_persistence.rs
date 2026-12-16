use aetheria_game_runtime::{
    PokiwarStore, PostgresStore,
    features::persistence::{
        ReplayRecord, ReplayRound, SessionStatus, WorldBossSession, format_epoch_iso_utc,
        now_epoch_secs,
    },
    seed_dev_accounts,
};
use aetheria_pet_arena::{PvpMode, verify_pve_replay, verify_world_boss_replay_with_transcript};
use aetheria_security::player_auth::hash_password;
use pokiwar_combat_core::{
    CombatAction, MatchPhase, Side, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    PlayerProfile, ProgressionCatalog, WORLD_BOSS_DAILY_ATTEMPTS, apply_world_boss_attempt_rewards,
    build_pve_match_config, build_world_boss_match_config, daily_bucket, default_catalog_dir,
    record_stage_victory,
};
use serde_json::json;
use uuid::Uuid;

#[tokio::test]
async fn postgres_store_persists_accounts_pve_replays_and_pvp_matches() {
    let Ok(db_url) = std::env::var("TEST_DATABASE_URL").or_else(|_| std::env::var("DATABASE_URL"))
    else {
        eprintln!("skipping postgres_persistence (TEST_DATABASE_URL/DATABASE_URL not set)");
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

    // Verify Control Tower runtime asset manifest SQL & version short-circuit.
    let asset_key = format!("pg_pet_{}", &suffix[..8]);
    let catalog_ver = store
        .upsert_released_pet_asset(
            &asset_key,
            "PG Released Pet",
            "v1.0.0",
            json!({ "schema_version": "3.3.0", "pet": { "id": asset_key, "name": "PG Released Pet" } }),
            "released",
        )
        .await
        .unwrap();
    assert!(catalog_ver >= 1);

    let manifest = store.get_runtime_asset_manifest(None).await.unwrap();
    assert!(!manifest.unchanged);
    assert_eq!(manifest.catalog_version, catalog_ver);
    assert!(manifest.assets.iter().any(|a| a.asset_key == asset_key));

    let manifest_same = store
        .get_runtime_asset_manifest(Some(catalog_ver))
        .await
        .unwrap();
    assert!(manifest_same.unchanged);
    assert!(manifest_same.assets.is_empty());

    // Verify World Boss SQL (0003_pokiwar_world_boss.sql): cycle, session, atomic complete, replay, leaderboard.
    let now_secs = now_epoch_secs();
    let day = daily_bucket(now_secs);
    let initial_cycle = store.get_world_boss_cycle(day, &player_id).await.unwrap();
    assert_eq!(initial_cycle.attempts_used, 0);

    let wb_prof = store.get_profile(&player_id).await.unwrap();
    let (wb_config, boss) =
        build_world_boss_match_config(&catalog, &wb_prof, "fire_hac_viem_dao_01", day).unwrap();
    let wb_seed = 4096u64;
    let wb_match_id = Uuid::new_v4();
    store
        .create_world_boss_session(WorldBossSession {
            match_id: wb_match_id,
            day_bucket: day,
            player_id: player_id.clone(),
            boss_pet_id: boss.id.clone(),
            player_pet_id: "fire_hac_viem_dao_01".to_string(),
            seed: wb_seed,
            config: wb_config.clone(),
            status: SessionStatus::Pending,
            damage_dealt: 0,
            final_state_hash: None,
        })
        .await
        .unwrap();
    let loaded_wb = store.get_world_boss_session(wb_match_id).await.unwrap();
    assert_eq!(loaded_wb.status, SessionStatus::Pending);

    let mut wb_state = start_match(wb_seed, &wb_config).unwrap().next_state;
    while matches!(wb_state.phase, MatchPhase::Playing) && wb_state.active_side == Side::Opponent {
        let ai = choose_ai_action(&wb_state, &wb_config);
        wb_state = apply_action(&wb_state, &wb_config, ai).unwrap().next_state;
    }
    let first_act = choose_ai_action(&wb_state, &wb_config);
    let (wb_replay, wb_transcript) =
        verify_world_boss_replay_with_transcript(wb_seed, &wb_config, &[first_act]).unwrap();

    let mut wb_updated_prof = store.get_profile(&player_id).await.unwrap();
    apply_world_boss_attempt_rewards(
        &mut wb_updated_prof,
        wb_replay.damage_dealt,
        wb_replay.defeated_boss,
        now_secs,
    );
    let (mut completed_cycle, _) = store
        .complete_world_boss_session(
            wb_match_id,
            wb_replay.damage_dealt,
            wb_replay.final_state_hash,
            WORLD_BOSS_DAILY_ATTEMPTS,
            wb_updated_prof,
        )
        .await
        .unwrap();
    assert_eq!(completed_cycle.attempts_used, 1);
    assert_eq!(
        completed_cycle.total_damage,
        u64::from(wb_replay.damage_dealt)
    );

    // Verify atomic World Boss milestone claim under concurrent double-claim race (FOR UPDATE).
    completed_cycle.total_damage = completed_cycle.total_damage.max(3_000);
    store.save_world_boss_cycle(completed_cycle).await.unwrap();
    let beri_before_milestone = store.get_profile(&player_id).await.unwrap().beri;
    let (claim_a, claim_b) = tokio::join!(
        store.claim_world_boss_milestone_atomic(day, &player_id, 2500),
        store.claim_world_boss_milestone_atomic(day, &player_id, 2500),
    );
    assert_eq!(
        usize::from(claim_a.is_ok()) + usize::from(claim_b.is_ok()),
        1,
        "expected exactly one concurrent PostgreSQL milestone claim to succeed"
    );
    let reloaded_cycle = store.get_world_boss_cycle(day, &player_id).await.unwrap();
    assert_eq!(reloaded_cycle.claimed_milestones, vec![2500]);
    let beri_after_milestone = store.get_profile(&player_id).await.unwrap().beri;
    assert_eq!(beri_after_milestone, beri_before_milestone + 600);

    store
        .save_match_replay(
            ReplayRecord {
                match_id: wb_match_id,
                match_kind: "world_boss".to_string(),
                player_a_id: player_id.clone(),
                player_b_id: None,
                player_a_name: "PG Tester".to_string(),
                player_b_name: format!("{} (Boss Thế Giới)", boss.name),
                winner_side: wb_replay.winner,
                end_reason: "raid_cashout".to_string(),
                turns_played: u32::from(wb_replay.turns_played),
                final_state_hash: wb_replay.final_state_hash.to_string(),
                created_at: format_epoch_iso_utc(now_secs),
                rounds: vec![ReplayRound {
                    seed: wb_seed.to_string(),
                    config: wb_config,
                    actions: wb_transcript,
                }],
            },
            None,
        )
        .await
        .unwrap();
    let loaded_wb_replay = store.get_match_replay(wb_match_id).await.unwrap();
    assert_eq!(loaded_wb_replay.match_kind, "world_boss");

    let wb_leaderboard = store.get_world_boss_leaderboard(day, 20).await.unwrap();
    let entry = wb_leaderboard
        .iter()
        .find(|row| row.player_id == player_id)
        .expect("player must appear on world boss leaderboard");
    assert_eq!(entry.display_name, "PG Tester");
    assert_eq!(entry.latest_match_id, Some(wb_match_id));
}
