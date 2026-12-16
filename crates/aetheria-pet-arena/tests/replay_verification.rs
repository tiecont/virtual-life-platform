use aetheria_pet_arena::{ReplayError, verify_pve_replay};
use pokiwar_combat_core::{
    CombatAction, CombatConfig, MatchPhase, Side, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    PlayerProfile, ProgressionCatalog, build_pve_match_config, default_catalog_dir,
};

fn simulate_player_actions(
    seed: u64,
    config: &CombatConfig,
) -> (Vec<CombatAction>, Option<Side>, u64) {
    let initial = start_match(seed, config).unwrap();
    let mut state = initial.next_state;
    let mut hash = initial.state_hash;
    let mut actions = Vec::new();
    while state.phase == MatchPhase::Playing {
        let action = choose_ai_action(&state, config);
        if state.active_side == Side::Player {
            actions.push(action);
        }
        let next = apply_action(&state, config, action).unwrap();
        state = next.next_state;
        hash = next.state_hash;
    }
    let winner = match state.phase {
        MatchPhase::Ended { winner, .. } => winner,
        MatchPhase::Playing => unreachable!(),
    };
    (actions, winner, hash)
}

#[test]
fn replay_verifies_valid_match_and_rejects_tampering() {
    let catalog = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
    let profile = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
    let config =
        build_pve_match_config(&catalog, &profile, "r1_s1", "fire_hac_viem_dao_01").unwrap();

    let seed = 4242u64;
    let (actions, expected_winner, expected_hash) = simulate_player_actions(seed, &config);
    assert!(!actions.is_empty());

    let verified = verify_pve_replay(seed, &config, &actions).unwrap();
    assert_eq!(verified.winner, expected_winner);
    assert_eq!(verified.final_state_hash, expected_hash);
    assert_eq!(verified.player_actions_applied, actions.len());

    // Reject incomplete transcript.
    let incomplete = &actions[..actions.len() - 1];
    assert!(matches!(
        verify_pve_replay(seed, &config, incomplete),
        Err(ReplayError::Rejected(_))
    ));

    // Reject trailing actions.
    let mut trailing = actions.clone();
    trailing.push(actions[0]);
    assert!(matches!(
        verify_pve_replay(seed, &config, &trailing),
        Err(ReplayError::Rejected(_))
    ));

    // Reject wrong actor.
    let mut bad_actor = actions.clone();
    bad_actor[0] = CombatAction::UseRageSkill {
        actor: Side::Opponent,
    };
    assert!(matches!(
        verify_pve_replay(seed, &config, &bad_actor),
        Err(ReplayError::Rejected(_))
    ));
}
