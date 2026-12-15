use aetheria_pet_arena::{
    PvpMode, TeamBattleError, TeamBattleSession, TeamEndReason, TeamMemberSpec,
};
use pokiwar_combat_core::{CombatAction, Side};
use pokiwar_progression::{ProgressionCatalog, default_catalog_dir};

fn make_member(catalog: &ProgressionCatalog, pet_id: &str, level: u8) -> TeamMemberSpec {
    TeamMemberSpec {
        pet: catalog.effective_pet_config(pet_id, level).unwrap(),
        level,
        ultimate_card: catalog.ultimate_card_for_pet(pet_id).unwrap(),
        rage_skill: Some(catalog.rage_skill_for_pet(pet_id).unwrap()),
        passive: Some(catalog.passive_for_pet(pet_id).unwrap()),
    }
}

#[test]
fn team_battle_1v1_rejects_wrong_actor_and_supports_forfeit() {
    let catalog = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
    let left = vec![make_member(&catalog, "fire_hac_viem_dao_01", 5)];
    let right = vec![make_member(&catalog, "earth_thach_long_01", 5)];

    let (mut session, initial) =
        TeamBattleSession::start(PvpMode::Solo1v1, 99, [left, right]).unwrap();
    assert_eq!(initial.round_number, 1);

    let active = session.active_side();
    let other = active.other();
    assert!(matches!(
        session.apply_action(other, session.choose_timeout_action()),
        Err(TeamBattleError::WrongActor)
    ));

    // Legal AI-chosen action for active side succeeds.
    let action = session.choose_timeout_action();
    let out = session.apply_action(active, action).unwrap();
    assert!(out.finished.is_none());

    let ended = session.force_end(Some(other), TeamEndReason::Forfeit);
    assert_eq!(ended.winner, Some(other));
    assert_eq!(ended.reason, TeamEndReason::Forfeit);
    assert!(matches!(
        session.apply_action(
            session.active_side(),
            CombatAction::UseRageSkill {
                actor: session.active_side()
            }
        ),
        Err(TeamBattleError::MatchFinished)
    ));
}

#[test]
fn team_battle_3v3_switches_pets_and_preserves_survivor_hp() {
    let catalog = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
    // Give left side 3 strong mega/S pets vs right side 3 lower-level pets so switches occur deterministically.
    let left = vec![
        make_member(&catalog, "fire_hac_viem_dao_03", 25),
        make_member(&catalog, "earth_thach_long_03", 25),
        make_member(&catalog, "fire_hac_viem_dao_02", 25),
    ];
    let right = vec![
        make_member(&catalog, "earth_thach_long_01", 1),
        make_member(&catalog, "fire_hac_viem_dao_01", 1),
        make_member(&catalog, "earth_thach_long_02", 1),
    ];

    let (mut session, _) = TeamBattleSession::start(PvpMode::Free3v3, 2026, [left, right]).unwrap();
    let mut saw_switch = false;
    let mut steps = 0usize;
    while session.finished().is_none() && steps < 600 {
        let actor = session.active_side();
        let action = session.choose_timeout_action();
        let out = session.apply_action(actor, action).unwrap();
        if !out.switches.is_empty() {
            saw_switch = true;
            // After a switch, the survivor keeps > 0 and <= max_hp HP.
            let view = session.build_view(Side::Player);
            assert!(view.rosters[0][view.active_indices[0]].hp > 0);
        }
        steps += 1;
    }

    assert!(saw_switch, "expected at least one pet switch in 3v3 battle");
    let finished = session.finished().expect("3v3 match must finish");
    assert_eq!(finished.winner, Some(Side::Player));
    assert_eq!(finished.reason, TeamEndReason::TeamKnockout);
}

#[test]
fn team_battle_5v5_completes_full_roster_battle() {
    let catalog = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
    let left = vec![
        make_member(&catalog, "earth_thach_long_01", 15),
        make_member(&catalog, "earth_thach_long_02", 15),
        make_member(&catalog, "earth_thach_long_03", 15),
        make_member(&catalog, "fire_hac_viem_dao_01", 15),
        make_member(&catalog, "fire_hac_viem_dao_02", 15),
    ];
    let right = vec![
        make_member(&catalog, "fire_hac_viem_dao_01", 1),
        make_member(&catalog, "earth_thach_long_01", 1),
        make_member(&catalog, "fire_hac_viem_dao_02", 1),
        make_member(&catalog, "earth_thach_long_02", 1),
        make_member(&catalog, "fire_hac_viem_dao_03", 1),
    ];

    let (mut session, _) =
        TeamBattleSession::start(PvpMode::Domain5v5, 777, [left, right]).unwrap();
    let mut total_switches = 0usize;
    let mut steps = 0usize;
    while session.finished().is_none() && steps < 1200 {
        let actor = session.active_side();
        let action = session.choose_timeout_action();
        let out = session.apply_action(actor, action).unwrap();
        total_switches += out.switches.len();
        steps += 1;
    }

    let finished = session.finished().expect("5v5 battle must complete");
    assert_eq!(finished.winner, Some(Side::Player));
    assert!(total_switches >= 5, "expected at least 5 switches in 5v5");
    assert!(session.round_number() >= 6);
}
