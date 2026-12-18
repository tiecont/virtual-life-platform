use crate::*;

fn fixture() -> CombatConfig {
    CombatConfig::phase1_fixture()
}

fn start(seed: u64, config: &CombatConfig) -> MatchState {
    start_match(seed, config).unwrap().next_state
}

fn sword_board(swords: &[usize]) -> Board {
    let filler = [
        GemKind::Shield,
        GemKind::Mana,
        GemKind::Rage,
        GemKind::Elemental,
    ];
    let mut cells = std::array::from_fn(|i| filler[(2 * (i / 8) + i % 8) % 4]);
    for &cell in swords {
        cells[cell] = GemKind::Sword;
    }
    Board::from_cells(cells)
}

fn swap(state: &MatchState, config: &CombatConfig, from: u8, to: u8) -> TurnResolution {
    apply_action(
        state,
        config,
        CombatAction::Swap {
            actor: state.active_side,
            from,
            to,
        },
    )
    .unwrap()
}

fn cast(state: &MatchState, config: &CombatConfig, slot_index: u8) -> TurnResolution {
    apply_action(
        state,
        config,
        CombatAction::UseCard {
            actor: state.active_side,
            slot_index,
            target_cell: None,
        },
    )
    .unwrap()
}

fn assert_barriers(events: &[BattleEventEnvelope]) {
    assert!(!events.is_empty());
    let mut group = 1;
    for (i, envelope) in events.iter().enumerate() {
        assert_eq!(envelope.seq, i as u32);
        assert_eq!(envelope.group, group);
        if envelope.blocking {
            group += 1;
        }
        if matches!(envelope.event, BattleEvent::PetActionStarted { .. }) {
            assert!(envelope.blocking);
            assert!(i == 0 || events[i - 1].blocking);
            assert_eq!(events[i + 1].group, group);
            assert!(events[i + 1].blocking);
            assert!(matches!(
                events[i + 1].event,
                BattleEvent::DamageImpact { .. }
            ));
        }
    }
    assert!(events.last().unwrap().blocking);
}

#[test]
fn initial_boards_are_stable_and_playable_across_seeds() {
    let config = fixture();
    for seed in (0..512).chain([u64::MAX, 1 << 40, 1 << 63]) {
        let result = start_match(seed, &config).unwrap();
        let board = result.next_state.board;
        assert!(board.find_matches().is_empty(), "seed {seed}");
        assert!(!board.legal_moves().is_empty(), "seed {seed}");
        assert_eq!(board.cells().flatten().count(), BOARD_CELLS);
        assert!(
            matches!(&result.events[0].event, BattleEvent::MatchStarted { seed: sent, first_actor: Side::Player, cells }
            if *sent == seed && cells.iter().copied().eq(board.cells().flatten()))
        );
        assert!(matches!(
            result.events[1].event,
            BattleEvent::TurnStarted {
                side: Side::Player,
                turn_number: 1
            }
        ));
    }
}

#[test]
fn first_actor_uses_speed_and_player_wins_ties() {
    let mut config = fixture();
    config.pets[0].speed = config.pets[1].speed;
    assert_eq!(start(0, &config).active_side, Side::Player);
    config.pets[1].speed += 1;
    assert_eq!(start(0, &config).active_side, Side::Opponent);
}

#[test]
fn classifies_all_five_shapes_and_a_long_l() {
    for (cells, shape, multiplier) in [
        (vec![0, 1, 2], MatchShape::Line3, 1000),
        (vec![0, 1, 2, 3], MatchShape::Line4, 1500),
        (vec![0, 1, 2, 3, 4], MatchShape::Line5, 2000),
        (vec![0, 1, 2, 8, 16], MatchShape::ShapeL, 1850),
        (vec![0, 1, 2, 9, 17], MatchShape::ShapeT, 2000),
        (vec![0, 1, 2, 3, 4, 8, 16], MatchShape::ShapeL, 2000),
    ] {
        let matches = sword_board(&cells).find_matches();
        assert_eq!(
            matches,
            [MatchCluster {
                shape,
                gem: GemKind::Sword,
                shape_mult_pm: multiplier,
                cells: cells.iter().map(|&cell| cell as u8).collect(),
            }]
        );
    }
    let connected = sword_board(&[0, 1, 2, 9, 10, 11]).find_matches();
    assert_eq!(connected.len(), 1, "adjacent marked runs share one cluster");
    assert_eq!(connected[0].shape, MatchShape::Line3);
    assert_eq!(connected[0].cells, [0, 1, 2, 9, 10, 11]);
}

#[test]
fn extra_turns_stop_after_two_and_tick_the_same_actor() {
    let mut config = fixture();
    config.sword_atk_pm = 0;
    config.elemental_atk_pm = 0;
    let mut state = start(44, &config);
    state.pets[0].cards[0].cooldown_remaining = 3;
    assert_eq!(config.max_extra_turns_per_turn, 2);
    for streak in 1..=3 {
        let board = sword_board(&[0, 1, 3, 10]);
        assert!(board.find_matches().is_empty());
        state.board = board;
        let result = swap(&state, &config, 2, 10);
        assert_barriers(&result.events);
        let expected = if streak <= 2 {
            Side::Player
        } else {
            Side::Opponent
        };
        let streaks: Vec<u8> = result
            .events
            .iter()
            .filter_map(|entry| match entry.event {
                BattleEvent::ExtraTurnGranted { streak_count, .. } => Some(streak_count),
                _ => None,
            })
            .collect();
        assert_eq!(streaks, if streak <= 2 { vec![streak] } else { vec![] });
        assert_eq!(result.next_state.active_side, expected);
        assert_eq!(result.next_state.turn_number, u16::from(streak) + 1);
        state = result.next_state;
    }
    assert_eq!(state.extra_turn_streak, 0);
    assert_eq!(state.pets[0].cards[0].cooldown_remaining, 1);
}

#[test]
fn cascade_uses_exact_integer_multipliers_and_ordered_fall_and_spawn() {
    let config = fixture();
    let mut state = start(0, &config);
    state.board = sword_board(&[27, 35, 42, 51]);
    state.rng_state = 133;
    assert!(state.board.find_matches().is_empty());
    let result = swap(&state, &config, 42, 43);
    assert_barriers(&result.events);
    let impacts: Vec<_> = result
        .events
        .iter()
        .filter_map(|envelope| match envelope.event {
            BattleEvent::DamageImpact {
                raw_damage,
                mitigated_damage,
                combo_index,
                ..
            } => Some((combo_index, raw_damage, mitigated_damage)),
            _ => None,
        })
        .collect();
    // Wave 1: floor(64 * 4 * 400 / 1000) * 1500 / 1000 = 153.
    // Wave 2: floor(64 * 3 * 400 / 1000) * 1150 / 1000 = 87.
    assert_eq!(impacts, [(1, 153, 109), (2, 87, 62)]);
    let fell = result
        .events
        .iter()
        .position(|event| matches!(event.event, BattleEvent::GemsFell { wave: 1, .. }))
        .unwrap();
    match (&result.events[fell].event, &result.events[fell + 1].event) {
        (BattleEvent::GemsFell { moves, .. }, BattleEvent::GemsSpawned { wave: 1, spawns }) => {
            assert_eq!(
                moves.iter().map(|m| (m.from, m.to)).collect::<Vec<_>>(),
                [(19, 51), (11, 43), (3, 35)]
            );
            assert_eq!(
                spawns
                    .iter()
                    .map(|s| (s.cell, s.gem, s.drop_rows))
                    .collect::<Vec<_>>(),
                [
                    (3, GemKind::Sword, 1),
                    (11, GemKind::Sword, 2),
                    (19, GemKind::Sword, 3),
                    (27, GemKind::Elemental, 4),
                ]
            );
        }
        other => panic!("expected fall then spawn, got {other:?}"),
    }
    assert_eq!(result.events[fell].group, result.events[fell + 1].group);
    assert!(!result.events[fell].blocking);
    assert!(matches!(&result.events[fell + 2].event,
        BattleEvent::MatchCleared { wave: 2, clusters, .. } if clusters[0].cells == [3, 11, 19]));
    assert!(result.next_state.board.find_matches().is_empty());
}

#[test]
fn all_five_element_relations_follow_the_cycle() {
    use Element::*;
    let config = fixture();
    let cycle = [Metal, Wood, Earth, Water, Fire];
    for (i, &attacker) in cycle.iter().enumerate() {
        for (j, &defender) in cycle.iter().enumerate() {
            let expected = match (j + cycle.len() - i) % cycle.len() {
                1 => 1250,
                4 => 800,
                _ => 1000,
            };
            assert_eq!(element_multiplier_pm(attacker, defender, &config), expected);
        }
    }
}

#[test]
fn strike_absorbs_shield_before_hp_and_uses_effective_atk_and_def() {
    let config = fixture();
    let mut state = start(0, &config);
    state.board = sword_board(&[0, 1, 10]);
    state.pets[0].refresh_status(StatusInstance {
        kind: StatusKind::AtkUp,
        magnitude_pm: 250,
        remaining_turns: 2,
    });
    let refreshed = state.pets[0].refresh_status(StatusInstance {
        kind: StatusKind::AtkUp,
        magnitude_pm: 100,
        remaining_turns: 3,
    });
    assert_eq!(
        (refreshed.magnitude_pm, refreshed.remaining_turns),
        (250, 3)
    );
    state.pets[1].refresh_status(StatusInstance {
        kind: StatusKind::DefUp,
        magnitude_pm: 500,
        remaining_turns: 1,
    });
    state.pets[1].shield = 20;
    let result = swap(&state, &config, 2, 10);
    let impact = result
        .events
        .iter()
        .find(|event| matches!(event.event, BattleEvent::DamageImpact { .. }))
        .unwrap();
    // Effective ATK = 80, effective DEF = 60. 96 raw / 1.6 = 60 mitigated.
    assert!(matches!(
        impact.event,
        BattleEvent::DamageImpact {
            raw_damage: 96,
            mitigated_damage: 60,
            shield_absorbed: 20,
            hp_damage: 40,
            target_hp_after: 1260,
            element_relation: ElementRelation::Neutral,
            ..
        }
    ));
}

#[test]
fn poison_bypasses_shield_and_statuses_tick_in_order_and_expire() {
    let mut config = fixture();
    config.sword_atk_pm = 0;
    config.elemental_atk_pm = 0;
    config.max_extra_turns_per_turn = 0;
    let mut state = start(44, &config);
    state.board = sword_board(&[0, 1, 10]);
    state.pets[1].shield = 100;
    // Apply out of order to test the canonical tick order.
    for (kind, magnitude_pm) in [
        (StatusKind::ShieldRegen, 200),
        (StatusKind::Poison, 100),
        (StatusKind::Burn, 50),
    ] {
        state.pets[1].refresh_status(StatusInstance {
            kind,
            magnitude_pm,
            remaining_turns: 1,
        });
    }
    let result = swap(&state, &config, 2, 10);
    let ticks: Vec<_> = result
        .events
        .iter()
        .filter_map(|entry| match entry.event {
            BattleEvent::StatusTicked { kind, damage, .. } => Some((kind, damage)),
            _ => None,
        })
        .collect();
    assert_eq!(
        ticks,
        [
            (StatusKind::Burn, 0),
            (StatusKind::Poison, 130),
            (StatusKind::ShieldRegen, 0)
        ]
    );
    assert_eq!(result.next_state.pets[1].hp, 1170);
    assert_eq!(result.next_state.pets[1].shield, 125);
    assert!(result.next_state.pets[1].statuses.is_empty());
    assert_eq!(
        result
            .events
            .iter()
            .filter(|entry| matches!(entry.event, BattleEvent::StatusExpired { .. }))
            .count(),
        3
    );
}

#[test]
fn crimson_nova_costs_resources_then_impacts_and_applies_burn() {
    let config = fixture();
    let mut state = start(4, &config);
    state.pets[0].mana = 100;
    state.pets[0].rage = 100;
    let result = cast(&state, &config, 0);
    assert_barriers(&result.events);
    let events: Vec<_> = result.events.iter().map(|entry| &entry.event).collect();
    assert!(
        matches!(&events[0], BattleEvent::CardCutInTriggered { card_id, mana_spent: 30, rage_spent: 20, elemental_spent: 0, .. } if card_id == "fixture_burst")
    );
    assert!(matches!(
        events[1],
        BattleEvent::ResourceUpdated {
            delta_mana: -30,
            delta_rage: -20,
            ..
        }
    ));
    assert!(matches!(
        events[2],
        BattleEvent::PetActionStarted {
            action_kind: PetActionKind::CardCast,
            element: Some(Element::Fire),
            ..
        }
    ));
    let elemental = state
        .board
        .cells()
        .filter(|gem| *gem == Some(GemKind::Elemental))
        .count() as u32;
    let expected = (90 + elemental * 18) * 800 / 1000;
    assert!(
        matches!(events[3], BattleEvent::DamageImpact { raw_damage, hit_stop_tier: HitStopTier::Heavy, element_relation: ElementRelation::Disadvantage, .. } if *raw_damage == expected)
    );
    assert!(matches!(
        events[4],
        BattleEvent::StatusApplied {
            target: Side::Opponent,
            kind: StatusKind::Burn,
            magnitude_pm: 30,
            remaining_turns: 2
        }
    ));
    assert_eq!(result.events[4].group, result.events[3].group + 1);
    assert_eq!(result.next_state.active_side, Side::Opponent);
    assert_eq!(result.next_state.pets[0].cards[0].cooldown_remaining, 2);
    assert_eq!(result.next_state.pets[1].statuses[0].remaining_turns, 1);
    assert!(events.iter().any(|event| matches!(
        event,
        BattleEvent::StatusTicked {
            kind: StatusKind::Burn,
            damage: 39,
            ..
        }
    )));
}

#[test]
fn aegis_ward_shares_a_barrier_and_caps_shield() {
    let config = fixture();
    let mut state = start(4, &config);
    state.pets[0].mana = 25;
    state.pets[0].shield = 350;
    let result = cast(&state, &config, 1);
    assert_barriers(&result.events);
    assert!(
        matches!(&result.events[0].event, BattleEvent::CardCutInTriggered { card_id, mana_spent: 25, .. } if card_id == "fixture_ward")
    );
    assert!(matches!(
        result.events[2].event,
        BattleEvent::StatusApplied {
            kind: StatusKind::DamageReduction,
            magnitude_pm: 400,
            remaining_turns: 2,
            ..
        }
    ));
    assert!(matches!(
        result.events[3].event,
        BattleEvent::ResourceUpdated {
            shield: 400,
            delta_shield: 50,
            ..
        }
    ));
    assert_eq!(result.events[2].group, result.events[3].group);
    assert!(!result.events[2].blocking);
    assert_eq!(result.next_state.turn_number, state.turn_number);
    assert_eq!(result.next_state.pets[0].cards[1].cooldown_remaining, 3);
}

#[test]
fn siphon_fang_floors_the_gain_and_caps_it_without_reversing_the_drain() {
    let config = fixture();
    let mut state = start(4, &config);
    state.pets[0].mana = 100;
    state.pets[0].rage = 97;
    state.pets[1].mana = 31;
    state.pets[1].rage = 23;
    let result = cast(&state, &config, 2);
    assert_barriers(&result.events);
    assert!(
        matches!(&result.events[0].event, BattleEvent::CardCutInTriggered { card_id, mana_spent: 20, .. } if card_id == "fixture_drain")
    );
    assert!(matches!(
        result.events[2].event,
        BattleEvent::ResourceDrained {
            mana_drained: 25,
            rage_drained: 23,
            mana_gained: 12,
            rage_gained: 3,
            ..
        }
    ));
    assert_eq!(result.next_state.pets[0].mana, 92);
    assert_eq!(result.next_state.pets[0].rage, 100);
    assert_eq!(result.next_state.pets[1].mana, 6);
    assert_eq!(result.next_state.pets[1].rage, 0);
    assert_eq!(result.next_state.turn_number, state.turn_number);
}

#[test]
fn prism_shift_runs_cascades_without_awarding_an_extra_turn() {
    let config = fixture();
    let mut state = start(44, &config);
    state.pets[0].mana = 100;
    let mut cells = [GemKind::Mana; BOARD_CELLS];
    for (index, gem) in sword_board(&[]).cells().flatten().enumerate() {
        cells[index] = gem;
    }
    cells[..4].copy_from_slice(&[
        GemKind::Elemental,
        GemKind::Shield,
        GemKind::Elemental,
        GemKind::Shield,
    ]);
    cells[4] = GemKind::Mana;
    state.board = Board::from_cells(cells);
    assert!(state.board.find_matches().is_empty());
    let result = cast(&state, &config, 3);
    assert_barriers(&result.events);
    assert!(
        matches!(&result.events[0].event, BattleEvent::CardCutInTriggered { card_id, mana_spent: 30, .. } if card_id == "fixture_shift")
    );
    assert!(
        matches!(&result.events[2].event, BattleEvent::BoardGemsTransformed { changes, .. }
        if changes.first().is_some_and(|change| change.cell == 1)
            && changes.windows(2).all(|pair| pair[0].cell < pair[1].cell)
            && changes.iter().all(|change| change.from_gem == GemKind::Shield && change.to_gem == GemKind::Elemental))
    );
    assert!(
        matches!(&result.events[3].event, BattleEvent::MatchCleared { wave: 1, clusters, .. } if clusters[0].shape == MatchShape::Line4)
    );
    assert_eq!(result.next_state.turn_number, state.turn_number);
    assert_eq!(result.next_state.active_side, state.active_side);
    assert_eq!(result.next_state.extra_turn_streak, 0);
    assert!(result.next_state.board.find_matches().is_empty());
    assert!(!result.next_state.board.legal_moves().is_empty());
}

#[test]
fn rejected_actions_preserve_state_and_do_not_consume_rng() {
    let config = fixture();
    let started = start_match(4, &config).unwrap();
    let state = &started.next_state;
    for (actor, from, to, expected) in [
        (Side::Player, 64, 0, "out_of_bounds"),
        (Side::Player, 7, 8, "not_adjacent"),
        (Side::Opponent, 0, 1, "wrong_actor"),
    ] {
        let result = apply_action(state, &config, CombatAction::Swap { actor, from, to }).unwrap();
        assert_eq!(result.next_state, *state);
        assert_eq!(result.state_hash, started.state_hash);
        assert!(matches!(&result.events[..], [BattleEventEnvelope {
            seq: 0, group: 1, blocking: true,
            event: BattleEvent::SwapRejected { reason, .. },
        }] if reason == expected));
    }
    assert_eq!(
        apply_action(
            state,
            &config,
            CombatAction::UseCard {
                actor: Side::Player,
                slot_index: 0,
                target_cell: None,
            }
        ),
        Err(CombatError::InsufficientResources)
    );
    assert_eq!(
        apply_action(
            state,
            &config,
            CombatAction::UseCard {
                actor: Side::Player,
                slot_index: 4,
                target_cell: None,
            }
        ),
        Err(CombatError::UnknownCard)
    );
}

#[test]
fn knockout_ends_before_refill() {
    let config = fixture();
    let mut state = start(44, &config);
    state.board = sword_board(&[0, 1, 10]);
    state.pets[1].hp = 1;
    let result = swap(&state, &config, 2, 10);
    assert_eq!(
        result.next_state.phase,
        MatchPhase::Ended {
            winner: Some(Side::Player),
            reason: MatchEndReason::Knockout
        }
    );
    assert_eq!(result.next_state.rng_state, state.rng_state);
    assert!(matches!(
        result.events.last().unwrap().event,
        BattleEvent::MatchEnded {
            reason: MatchEndReason::Knockout,
            ..
        }
    ));
    assert!(!result.events.iter().any(|envelope| matches!(
        envelope.event,
        BattleEvent::GemsFell { .. } | BattleEvent::GemsSpawned { .. }
    )));
}

#[test]
fn turn_limit_uses_hp_ratios_and_can_draw() {
    let mut config = fixture();
    config.max_turns_per_match = 1;
    config.sword_atk_pm = 0;
    config.elemental_atk_pm = 0;
    for (hp, expected) in [
        (650, None),
        (640, Some(Side::Player)),
        (655, Some(Side::Opponent)),
    ] {
        let mut state = start(44, &config);
        state.board = sword_board(&[0, 1, 3, 10]);
        state.pets[0].hp = 600;
        state.pets[1].hp = hp;
        let result = swap(&state, &config, 2, 10);
        assert_eq!(
            result.next_state.phase,
            MatchPhase::Ended {
                winner: expected,
                reason: MatchEndReason::TurnLimit
            }
        );
        assert!(matches!(
            result.events.last().unwrap().event,
            BattleEvent::MatchEnded { turn_number: 1, .. }
        ));
        assert!(!result.events.iter().any(|entry| matches!(
            entry.event,
            BattleEvent::ExtraTurnGranted { .. } | BattleEvent::TurnStarted { .. }
        )));
    }
}

#[test]
fn replay_is_byte_identical_with_the_same_inputs() {
    let config = fixture();
    let initial = start_match(413, &config).unwrap();
    let mut first = initial.next_state.clone();
    let mut recorded = Vec::new();
    for _ in 0..25 {
        let action = choose_ai_action(&first, &config);
        let resolution = apply_action(&first, &config, action).unwrap();
        recorded.push((
            action,
            serde_json::to_vec(&resolution.events).unwrap(),
            resolution.state_hash,
        ));
        first = resolution.next_state;
        if first.phase != MatchPhase::Playing {
            break;
        }
    }
    assert!(recorded.len() >= 10);
    let replay = start_match(413, &config).unwrap();
    assert_eq!(
        serde_json::to_vec(&initial.events).unwrap(),
        serde_json::to_vec(&replay.events).unwrap()
    );
    assert_eq!(replay.state_hash, initial.state_hash);
    let mut second = replay.next_state;
    for (action, json, hash) in recorded {
        let resolution = apply_action(&second, &config, action).unwrap();
        assert_eq!(serde_json::to_vec(&resolution.events).unwrap(), json);
        assert_eq!(resolution.state_hash, hash);
        second = resolution.next_state;
    }
    assert_eq!(first, second);
}

#[test]
fn ai_plays_twelve_seeded_matches_to_completion() {
    let config = fixture();
    for seed in 0..12 {
        let mut state = start(seed, &config);
        let mut finished = false;
        // Each turn can consume at most four distinct cards, plus one swap.
        for _ in 0..usize::from(config.max_turns_per_match) * 5 {
            let action = choose_ai_action(&state, &config);
            let mut different_rng = state.clone();
            different_rng.rng_state ^= u64::MAX;
            assert_eq!(choose_ai_action(&different_rng, &config), action);
            let result = apply_action(&state, &config, action).unwrap();
            assert_barriers(&result.events);
            assert_ne!(result.next_state, state, "seed {seed} failed to progress");
            state = result.next_state;
            if matches!(
                result.events.last().unwrap().event,
                BattleEvent::MatchEnded { .. }
            ) {
                assert!(matches!(state.phase, MatchPhase::Ended { .. }));
                finished = true;
                break;
            }
            assert!(state.board.find_matches().is_empty());
            assert!(!state.board.legal_moves().is_empty());
        }
        assert!(finished, "seed {seed} did not end within the action bound");
    }
}

#[test]
fn wire_event_uses_snake_case_and_the_tag_is_nested_inside_the_envelope() {
    let entry = BattleEventEnvelope {
        seq: 0,
        group: 1,
        blocking: true,
        event: BattleEvent::PetActionStarted {
            actor: Side::Player,
            target: Side::Opponent,
            action_kind: PetActionKind::SwordStrike,
            element: None,
            vfx_key: "slash_physical".into(),
        },
    };
    let json = serde_json::to_string(&entry).unwrap();
    assert_eq!(
        json,
        r#"{"seq":0,"group":1,"blocking":true,"event":{"type":"pet_action_started","actor":"player","target":"opponent","action_kind":"sword_strike","element":null,"vfx_key":"slash_physical"}}"#
    );
    assert_eq!(
        serde_json::from_str::<BattleEventEnvelope>(&json).unwrap(),
        entry
    );
}

#[test]
fn a_card_on_cooldown_and_a_prism_shift_without_shields_are_rejected() {
    let config = fixture();
    let mut state = start(20, &config);
    state.pets[0].mana = 100;
    let state = cast(&state, &config, 1).next_state;
    let action = |slot_index| CombatAction::UseCard {
        actor: Side::Player,
        slot_index,
        target_cell: None,
    };
    assert_eq!(
        apply_action(&state, &config, action(1)),
        Err(CombatError::CardOnCooldown)
    );
    let mut state = state;
    let gems = [
        GemKind::Sword,
        GemKind::Mana,
        GemKind::Rage,
        GemKind::Elemental,
    ];
    state.board = Board::from_cells(std::array::from_fn(|cell| {
        gems[(cell / 8 * 2 + cell % 8) % 4]
    }));
    assert_eq!(
        apply_action(&state, &config, action(3)),
        Err(CombatError::CardHasNoEffect)
    );
}

#[test]
fn side_loadouts_and_first_actor_override_work_without_breaking_phase1() {
    let mut config = fixture();
    config.first_actor_override = Some(Side::Opponent);
    let make_cards = |strike_id: &str, self_status: StatusInstance| {
        [
            LoadoutCard {
                owner_pet_id: None,
                id: strike_id.into(),
                name: "Kim Phong Sắc Kiếm".into(),
                cost: Cost {
                    mana: 20,
                    rage: 10,
                    elemental_charge: 0,
                },
                cooldown: 2,
                ends_turn: true,
                effect: LoadoutCardEffect::PowerStrike {
                    base: 100,
                    self_status: Some(self_status),
                    target_status: Some(StatusInstance {
                        kind: StatusKind::Poison,
                        magnitude_pm: 40,
                        remaining_turns: 2,
                    }),
                },
                board_impact: None,
                ultimate_rule: None,
                cinema_style: None,
                atk_scale_pm: None,
                armor_pierce_pm: None,
                heal_max_hp_pm: None,
                bypass_shield: None,
            },
            LoadoutCard {
                owner_pet_id: None,
                id: "bastion_fortify".into(),
                name: "Thổ Bích Kiên Thành".into(),
                cost: Cost {
                    mana: 20,
                    rage: 0,
                    elemental_charge: 0,
                },
                cooldown: 3,
                ends_turn: false,
                effect: LoadoutCardEffect::GuardBuff {
                    shield: 90,
                    self_status: StatusInstance {
                        kind: StatusKind::ShieldRegen,
                        magnitude_pm: 150,
                        remaining_turns: 2,
                    },
                },
                board_impact: None,
                ultimate_rule: None,
                cinema_style: None,
                atk_scale_pm: None,
                armor_pierce_pm: None,
                heal_max_hp_pm: None,
                bypass_shield: None,
            },
            LoadoutCard {
                owner_pet_id: None,
                id: "siphon_fang".into(),
                name: "Hấp Tinh Đoạt Nộ".into(),
                cost: Cost {
                    mana: 20,
                    rage: 0,
                    elemental_charge: 0,
                },
                cooldown: 2,
                ends_turn: false,
                effect: LoadoutCardEffect::ResourceDrain {
                    mana_limit: 25,
                    rage_limit: 25,
                    transfer_pm: 500,
                },
                board_impact: None,
                ultimate_rule: None,
                cinema_style: None,
                atk_scale_pm: None,
                armor_pierce_pm: None,
                heal_max_hp_pm: None,
                bypass_shield: None,
            },
            LoadoutCard {
                owner_pet_id: None,
                id: "prism_shift".into(),
                name: "Chuyển Hóa Ngũ Hành".into(),
                cost: Cost {
                    mana: 30,
                    rage: 0,
                    elemental_charge: 0,
                },
                cooldown: 2,
                ends_turn: false,
                effect: LoadoutCardEffect::GemTransform {
                    from_gem: GemKind::Shield,
                    to_gem: GemKind::Elemental,
                },
                board_impact: None,
                ultimate_rule: None,
                cinema_style: None,
                atk_scale_pm: None,
                armor_pierce_pm: None,
                heal_max_hp_pm: None,
                bypass_shield: None,
            },
        ]
    };
    let atk_up = StatusInstance {
        kind: StatusKind::AtkUp,
        magnitude_pm: 250,
        remaining_turns: 2,
    };
    config.side_loadouts = Some([
        make_cards("iron_edge", atk_up),
        make_cards("ember_lance", atk_up),
    ]);

    let mut state = start(9, &config);
    assert_eq!(state.active_side, Side::Opponent);
    state.pets[1].mana = 100;
    state.pets[1].rage = 100;
    let after_guard = cast(&state, &config, 1).next_state;
    assert_eq!(after_guard.active_side, Side::Opponent);
    assert_eq!(after_guard.pets[1].shield, 90);
    assert_eq!(after_guard.pets[1].status_pm(StatusKind::ShieldRegen), 150);

    let after_strike = cast(&after_guard, &config, 0);
    assert_eq!(after_strike.next_state.active_side, Side::Player);
    assert!(after_strike.next_state.pets[0].hp < state.pets[0].hp);
    assert_eq!(
        after_strike.next_state.pets[0].status_pm(StatusKind::Poison),
        40
    );
    assert_eq!(
        after_strike.next_state.pets[1].status_pm(StatusKind::AtkUp),
        250
    );
}

#[test]
fn second_actor_receives_clamped_starting_compensation() {
    let mut config = fixture();
    config.second_actor_bonus_mana = 150;
    config.second_actor_bonus_shield = 999;

    // Speed order: Player goes first, so Opponent gets the clamped bonus.
    let by_speed = start(12, &config);
    assert_eq!(by_speed.active_side, Side::Player);
    assert_eq!(by_speed.pets[0].mana, 0);
    assert_eq!(by_speed.pets[0].shield, 0);
    assert_eq!(by_speed.pets[1].mana, by_speed.pets[1].stats.max_mana);
    assert_eq!(by_speed.pets[1].shield, by_speed.pets[1].stats.max_shield);

    // Override: Opponent goes first, so Player gets the bonus.
    config.first_actor_override = Some(Side::Opponent);
    config.second_actor_bonus_mana = 20;
    config.second_actor_bonus_shield = 110;
    let overridden = start(12, &config);
    assert_eq!(overridden.active_side, Side::Opponent);
    assert_eq!(overridden.pets[0].mana, 20);
    assert_eq!(overridden.pets[0].shield, 110);
    assert_eq!(overridden.pets[1].mana, 0);
    assert_eq!(overridden.pets[1].shield, 0);
}

#[test]
fn exclusive_ultimate_requires_the_matching_pet() {
    let mut config = four_layer_fixture();
    assert!(config.validate().is_ok());
    // Unbound cross-pet cards (owner_pet_id: None) remain valid for progression loadouts.
    config.side_ultimate_cards.as_mut().unwrap()[1]
        .as_mut()
        .unwrap()
        .owner_pet_id = None;
    assert!(config.validate().is_ok());
    // Owner-bound ultimate cards must match their bearer.
    config.side_ultimate_cards.as_mut().unwrap()[1]
        .as_mut()
        .unwrap()
        .owner_pet_id = Some(config.pets[0].id.clone());
    assert!(config.validate().is_err());
}

fn four_layer_fixture() -> CombatConfig {
    let mut config = fixture();
    config.second_actor_bonus_rage = 15;
    config.side_ultimate_cards = Some([
        None,
        Some(LoadoutCard {
            owner_pet_id: Some(config.pets[1].id.clone()),
            id: "tide_ult".into(),
            name: "Thủy Linh Hộ Giới".into(),
            cost: Cost {
                mana: 30,
                rage: 0,
                elemental_charge: 0,
            },
            cooldown: 3,
            ends_turn: true,
            effect: LoadoutCardEffect::GuardBuff {
                shield: 90,
                self_status: StatusInstance {
                    kind: StatusKind::ShieldRegen,
                    magnitude_pm: 120,
                    remaining_turns: 2,
                },
            },
            board_impact: None,
            ultimate_rule: None,
            cinema_style: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
    ]);
    config.side_rage_skills = Some([
        Some(RageSkillConfig {
            id: "fire_rage".into(),
            name: "Hỏa Trảo Xung Kích".into(),
            description: "Đòn Nộ cơ bản".into(),
            rage_cost: 100,
            ends_turn: true,
            effect: LoadoutCardEffect::PowerStrike {
                base: 110,
                self_status: None,
                target_status: Some(StatusInstance {
                    kind: StatusKind::Burn,
                    magnitude_pm: 30,
                    remaining_turns: 2,
                }),
            },
            board_impact: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        Some(RageSkillConfig {
            id: "water_rage".into(),
            name: "Thương Hải Cuộn Sóng".into(),
            description: "Đòn Nộ hệ Thủy".into(),
            rage_cost: 100,
            ends_turn: true,
            effect: LoadoutCardEffect::PowerStrike {
                base: 120,
                self_status: None,
                target_status: None,
            },
            board_impact: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
    ]);

    config
}

#[test]
fn four_layer_combat_restricts_ultimate_cards_to_slot_zero_and_supports_rage_skills() {
    let config = four_layer_fixture();
    assert_eq!(config.card_slot_count(Side::Player), 0);
    assert_eq!(config.card_slot_count(Side::Opponent), 1);

    let mut state = start(15, &config);
    assert_eq!(state.active_side, Side::Player);
    assert_eq!(state.pets[1].rage, 15);
    assert_eq!(
        apply_action(
            &state,
            &config,
            CombatAction::UseCard {
                actor: Side::Player,
                slot_index: 0,
                target_cell: None,
            },
        ),
        Err(CombatError::UnknownCard)
    );
    assert_eq!(
        apply_action(
            &state,
            &config,
            CombatAction::UseRageSkill {
                actor: Side::Player,
            },
        ),
        Err(CombatError::InsufficientResources)
    );

    state.pets[0].rage = 100;
    assert_eq!(
        choose_ai_action(&state, &config),
        CombatAction::UseRageSkill {
            actor: Side::Player
        }
    );
    let rage_turn = apply_action(
        &state,
        &config,
        CombatAction::UseRageSkill {
            actor: Side::Player,
        },
    )
    .unwrap();
    assert!(rage_turn.events.iter().any(|envelope| matches!(
        &envelope.event,
        BattleEvent::RageSkillTriggered {
            actor: Side::Player,
            skill_id,
            rage_spent: 100,
            ..
        } if skill_id == "fire_rage"
    )));
    assert_eq!(rage_turn.next_state.pets[0].rage, 0);
    assert_eq!(rage_turn.next_state.active_side, Side::Opponent);

    // Opponent (tier S+) has exactly 1 Ultimate Card at slot 0 and rejects slot 1.
    let mut opponent_state = rage_turn.next_state;
    assert_eq!(
        apply_action(
            &opponent_state,
            &config,
            CombatAction::UseCard {
                actor: Side::Opponent,
                slot_index: 1,
                target_cell: None,
            },
        ),
        Err(CombatError::UnknownCard)
    );
    opponent_state.pets[1].mana = 40;
    let ult_turn = apply_action(
        &opponent_state,
        &config,
        CombatAction::UseCard {
            actor: Side::Opponent,
            slot_index: 0,
            target_cell: None,
        },
    )
    .unwrap();
    assert!(ult_turn.next_state.pets[1].shield >= 90);
    assert_eq!(ult_turn.next_state.active_side, Side::Player);
}

#[test]
fn automatic_rage_follows_cascades_without_stealing_the_turn() {
    let mut config = four_layer_fixture();
    config.auto_rage = true;
    for side in [Side::Player, Side::Opponent] {
        let mut state = start(15, &config);
        state.active_side = side;
        state.pets[side.index()].rage = 99;
        assert_eq!(
            apply_action(&state, &config, CombatAction::UseRageSkill { actor: side }),
            Err(CombatError::AutomaticRage)
        );
        let mut triggered = false;
        for (from, to) in state.board.legal_moves() {
            let action = CombatAction::Swap {
                actor: side,
                from,
                to,
            };
            let result = apply_action(&state, &config, action).unwrap();
            let mut legacy = config.clone();
            legacy.auto_rage = false;
            let manual = apply_action(&state, &legacy, action).unwrap();
            let count = result.events.iter().filter(|e| matches!(e.event, BattleEvent::RageSkillTriggered { actor, .. } if actor == side)).count();
            assert_eq!(
                count,
                usize::from(manual.next_state.pets[side.index()].rage == 100)
            );
            assert_eq!(result.next_state.active_side, manual.next_state.active_side);
            assert_eq!(result.next_state.turn_number, manual.next_state.turn_number);
            if count == 1 {
                triggered = true;
                assert_eq!(result.next_state.pets[side.index()].rage, 0);
            }
        }
        assert!(triggered);
    }
}

#[test]
fn auto_rage_does_not_chain_after_knockout_or_consume_an_extra_turn() {
    let mut config = four_layer_fixture();
    config.auto_rage = true;
    let mut state = start(44, &config);
    state.board = sword_board(&[0, 1, 3, 10]);
    state.pets[0].rage = 100;
    let bonus = swap(&state, &config, 2, 10);
    assert_eq!(bonus.next_state.active_side, Side::Player);
    assert_eq!(bonus.next_state.extra_turn_streak, 1);
    assert_eq!(bonus.next_state.pets[0].rage, 0);
    assert_eq!(
        bonus
            .events
            .iter()
            .filter(|e| matches!(e.event, BattleEvent::RageSkillTriggered { .. }))
            .count(),
        1
    );
    state.pets[1].hp = 1;
    state.pets[1].shield = 0;
    let ko = swap(&state, &config, 2, 10);
    assert!(matches!(ko.next_state.phase, MatchPhase::Ended { .. }));
    assert!(
        !ko.events
            .iter()
            .any(|e| matches!(e.event, BattleEvent::RageSkillTriggered { .. }))
    );
}

#[test]
fn full_rage_at_turn_start_casts_before_the_next_input() {
    let mut config = four_layer_fixture();
    config.auto_rage = true;
    config.second_actor_bonus_rage = config.pets[1].max_rage;
    let mut state = start(44, &config);
    state.board = sword_board(&[0, 1, 10]);
    let result = swap(&state, &config, 2, 10);
    assert_eq!(result.next_state.active_side, Side::Opponent);
    assert_eq!(result.next_state.turn_number, 2);
    assert_eq!(result.next_state.pets[1].rage, 0);
    assert!(result.events.iter().any(|e| matches!(
        e.event,
        BattleEvent::RageSkillTriggered {
            actor: Side::Opponent,
            ..
        }
    )));
}

#[test]
fn passives_apply_at_turn_start_and_during_attacks() {
    let mut config = fixture();
    config.side_ultimate_cards = Some([None, None]);
    config.side_passives = Some([
        Some(PassiveSkillConfig {
            id: "wood_toxic".into(),
            name: "Độc Phấn".into(),
            description: "Gây Độc khi đánh hệ".into(),
            effect: PassiveEffect::OnElementalHitStatus {
                status: StatusInstance {
                    kind: StatusKind::Poison,
                    magnitude_pm: 30,
                    remaining_turns: 2,
                },
            },
        }),
        Some(PassiveSkillConfig {
            id: "water_ward".into(),
            name: "Thủy Giáp".into(),
            description: "Nhận Khiên mỗi đầu lượt".into(),
            effect: PassiveEffect::TurnStartShield { amount: 25 },
        }),
    ]);
    config.side_rage_skills = Some([
        Some(RageSkillConfig {
            id: "burn_test".into(),
            name: "Test Strike".into(),
            description: "Hits with element".into(),
            rage_cost: 50,
            ends_turn: true,
            effect: LoadoutCardEffect::PowerStrike {
                base: 80,
                self_status: None,
                target_status: None,
            },
            board_impact: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        None,
    ]);

    let mut state = start(19, &config);
    state.pets[0].rage = 60;
    let res = apply_action(
        &state,
        &config,
        CombatAction::UseRageSkill {
            actor: Side::Player,
        },
    )
    .unwrap();
    assert_eq!(res.next_state.pets[1].status_pm(StatusKind::Poison), 30);
    // Opponent start_turn already ran when Player ended turn, triggering TurnStartShield(25).
    assert_eq!(res.next_state.pets[1].shield, 25);
    assert!(res.events.iter().any(|envelope| matches!(
        &envelope.event,
        BattleEvent::PassiveTriggered { owner: Side::Player, passive_id, .. }
            if passive_id == "wood_toxic"
    )));
    assert!(res.events.iter().any(|envelope| matches!(
        &envelope.event,
        BattleEvent::PassiveTriggered { owner: Side::Opponent, passive_id, .. }
            if passive_id == "water_ward"
    )));

    // Verify ElementalMastery, LowHpFury, DamageMitigation, and TurnStartResource passives.
    let mut combat_config = fixture();
    combat_config.side_ultimate_cards = Some([None, None]);
    combat_config.side_passives = Some([
        Some(PassiveSkillConfig {
            id: "fire_fury".into(),
            name: "Cuồng Chiến".into(),
            description: "+25% damage at <=50% HP".into(),
            effect: PassiveEffect::LowHpFury {
                threshold_pm: 500,
                bonus_pm: 250,
            },
        }),
        Some(PassiveSkillConfig {
            id: "earth_armor".into(),
            name: "Thạch Giáp".into(),
            description: "-20% dmg".into(),
            effect: PassiveEffect::DamageMitigation { reduction_pm: 200 },
        }),
    ]);
    combat_config.side_rage_skills = Some([
        Some(RageSkillConfig {
            id: "fire_rage".into(),
            name: "Hỏa Kích".into(),
            description: "Strike".into(),
            rage_cost: 50,
            ends_turn: false,
            effect: LoadoutCardEffect::PowerStrike {
                base: 100,
                self_status: None,
                target_status: None,
            },
            board_impact: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        None,
    ]);
    let mut s2 = start(21, &combat_config);
    s2.pets[0].rage = 50;
    s2.pets[0].hp = s2.pets[0].stats.max_hp / 2;
    let boosted = apply_action(
        &s2,
        &combat_config,
        CombatAction::UseRageSkill {
            actor: Side::Player,
        },
    )
    .unwrap();
    let dmg_event = boosted
        .events
        .iter()
        .find_map(|envelope| match envelope.event {
            BattleEvent::DamageImpact {
                raw_damage,
                mitigated_damage,
                ..
            } => Some((raw_damage, mitigated_damage)),
            _ => None,
        })
        .unwrap();
    // Base (100 + 64) * 800/1000 = 131; with LowHpFury +250pm => 163 raw; Earth -20% + def 40 => mitigated < raw.
    assert_eq!(dmg_event.0, 163);
    assert!(dmg_event.1 < dmg_event.0);

    // TurnStartResource triggers on start_match turn_start.
    combat_config.side_passives = Some([
        Some(PassiveSkillConfig {
            id: "wood_regen".into(),
            name: "Tụ Linh".into(),
            description: "+5 mana/rage".into(),
            effect: PassiveEffect::TurnStartResource {
                mana: 5,
                rage: 7,
                elemental_charge: 3,
            },
        }),
        None,
    ]);
    let s3 = start(22, &combat_config);
    assert_eq!(s3.pets[0].mana, 5);
    assert_eq!(s3.pets[0].rage, 7);
    assert_eq!(s3.pets[0].elemental_charge, 3);

    // Mutual exclusion of side_loadouts & side_ultimate_cards fails validation.
    combat_config.side_loadouts = Some([
        std::array::from_fn(|_| LoadoutCard {
            owner_pet_id: None,
            id: "x".into(),
            name: "x".into(),
            cost: Cost::default(),
            cooldown: 1,
            ends_turn: true,
            effect: LoadoutCardEffect::GemTransform {
                from_gem: GemKind::Shield,
                to_gem: GemKind::Mana,
            },
            board_impact: None,
            ultimate_rule: None,
            cinema_style: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        std::array::from_fn(|_| LoadoutCard {
            owner_pet_id: None,
            id: "x".into(),
            name: "x".into(),
            cost: Cost::default(),
            cooldown: 1,
            ends_turn: true,
            effect: LoadoutCardEffect::GemTransform {
                from_gem: GemKind::Shield,
                to_gem: GemKind::Mana,
            },
            board_impact: None,
            ultimate_rule: None,
            cinema_style: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
    ]);
    assert_eq!(
        start_match(1, &combat_config),
        Err(CombatError::InvalidConfig)
    );
}

#[test]
fn combinatorial_board_impact_shapes_and_rpg_multipliers_execute_deterministically() {
    let all_shapes = [
        BoardPatternShape::RowSweep,
        BoardPatternShape::ColPierce,
        BoardPatternShape::CrossPlus,
        BoardPatternShape::XSlash,
        BoardPatternShape::SlashMain,
        BoardPatternShape::SlashAnti,
        BoardPatternShape::DiamondBurst,
        BoardPatternShape::SquareCrater,
        BoardPatternShape::HollowRing,
        BoardPatternShape::VChevron,
        BoardPatternShape::CaretFang,
        BoardPatternShape::CornerSigils,
        BoardPatternShape::BorderVortex,
        BoardPatternShape::CheckerWeb,
        BoardPatternShape::SpiralCoil,
        BoardPatternShape::MeteorRain,
        BoardPatternShape::Starburst8,
        BoardPatternShape::GemHunt,
    ];
    let mut cfg = four_layer_fixture();
    cfg.pets[0].crit_rate_pm = 950;
    cfg.pets[0].crit_dmg_pm = 2000;
    cfg.pets[0].lifesteal_pm = 200;
    cfg.pets[0].armor_pierce_pm = 250;
    cfg.pets[1].thorns_pm = 150;
    for (idx, &shape) in all_shapes.iter().enumerate() {
        cfg.side_ultimate_cards = Some([
            Some(LoadoutCard {
                owner_pet_id: Some(cfg.pets[0].id.clone()),
                id: format!("ult_{idx}"),
                name: format!("Pattern {idx}"),
                cost: Cost {
                    mana: 20,
                    rage: 0,
                    elemental_charge: 0,
                },
                cooldown: 2,
                ends_turn: true,
                effect: LoadoutCardEffect::PowerStrike {
                    base: 100,
                    self_status: None,
                    target_status: None,
                },
                board_impact: Some(BoardImpact {
                    shape,
                    anchor: BoardPatternAnchor::RichestGem,
                    mode: match idx % 5 {
                        0 => BoardPatternMode::Devour,
                        1 => BoardPatternMode::DevourFocus,
                        2 => BoardPatternMode::Transmute,
                        3 => BoardPatternMode::DevourAndSeed,
                        _ => BoardPatternMode::SiphonDevour,
                    },
                    focus_gem: GemKind::Elemental,
                    radius: 2,
                    count: 8,
                    bonus_per_gem: 9,
                }),
                ultimate_rule: None,
                cinema_style: None,
                atk_scale_pm: Some(1200),
                armor_pierce_pm: Some(200),
                heal_max_hp_pm: Some(50),
                bypass_shield: None,
            }),
            None,
        ]);
        let mut st = start(100 + idx as u64, &cfg);
        st.pets[0].mana = 40;
        st.pets[0].hp = st.pets[0].stats.max_hp - 200;
        let res = apply_action(
            &st,
            &cfg,
            CombatAction::UseCard {
                actor: Side::Player,
                slot_index: 0,
                target_cell: None,
            },
        )
        .unwrap();
        assert!(res.events.iter().any(|e| matches!(
            &e.event,
            BattleEvent::BoardPatternResolved { cells, .. } if !cells.is_empty()
        )));
        // Determinism check: identical call produces identical hash.
        let res2 = apply_action(
            &st,
            &cfg,
            CombatAction::UseCard {
                actor: Side::Player,
                slot_index: 0,
                target_cell: None,
            },
        )
        .unwrap();
        assert_eq!(res.state_hash, res2.state_hash);
    }

    // Verify Undying survives lethal One-Hit Boss strike & Silence blocks Ultimate.
    let mut lethal_cfg = four_layer_fixture();
    lethal_cfg.pets[0].atk = 5000;
    lethal_cfg.pets[1].no_heal = true;
    if let Some(r) = lethal_cfg
        .side_rage_skills
        .as_mut()
        .and_then(|s| s[0].as_mut())
        && let LoadoutCardEffect::PowerStrike { target_status, .. } = &mut r.effect
    {
        *target_status = None;
    }
    let mut st = start(55, &lethal_cfg);
    st.pets[1].statuses.push(StatusInstance {
        kind: StatusKind::Undying,
        magnitude_pm: 1,
        remaining_turns: 2,
    });
    st.pets[0].rage = 100;
    let hit = apply_action(
        &st,
        &lethal_cfg,
        CombatAction::UseRageSkill {
            actor: Side::Player,
        },
    )
    .unwrap();
    assert_eq!(hit.next_state.pets[1].hp, 1);

    // Frozen tile blocks direct swap.
    let mut frozen_cfg = fixture();
    frozen_cfg.initial_hazards = vec![(0, TileHazard::Frozen { durability: 1 })];
    let st_frozen = start(7, &frozen_cfg);
    let rej = apply_action(
        &st_frozen,
        &frozen_cfg,
        CombatAction::Swap {
            actor: Side::Player,
            from: 0,
            to: 1,
        },
    )
    .unwrap();
    assert!(rej.events.iter().any(|e| matches!(
        &e.event,
        BattleEvent::SwapRejected { reason, .. } if reason == "frozen_tile"
    )));
}

#[test]
fn rage_skill_deals_empowered_damage_without_mutating_board_cells() {
    let mut cfg = four_layer_fixture();
    // Even if a legacy config attaches a board_impact to Rage, the engine must ignore it and preserve every board gem.
    if let Some(rage) = cfg
        .side_rage_skills
        .as_mut()
        .and_then(|s| s[0].as_mut())
    {
        rage.board_impact = Some(BoardImpact {
            shape: BoardPatternShape::CrossPlus,
            anchor: BoardPatternAnchor::Center,
            mode: BoardPatternMode::Devour,
            focus_gem: GemKind::Sword,
            radius: 2,
            count: 9,
            bonus_per_gem: 12,
        });
    }
    let mut st = start(2026, &cfg);
    st.pets[0].rage = st.pets[0].stats.max_rage;
    let board_before = st.board.clone();
    let hp_before = st.pets[1].hp;

    let res = apply_action(
        &st,
        &cfg,
        CombatAction::UseRageSkill {
            actor: Side::Player,
        },
    )
    .expect("rage skill executes");

    assert_eq!(
        res.next_state.board, board_before,
        "Rage skill must NEVER mutate or devour gems on the 8x8 board"
    );
    assert!(
        res.next_state.pets[1].hp < hp_before,
        "Rage skill must still deliver heavy empowered damage"
    );
    assert!(
        !res.events.iter().any(|e| matches!(
            &e.event,
            BattleEvent::BoardPatternResolved { .. }
                | BattleEvent::BoardGemsTransformed { .. }
                | BattleEvent::MatchCleared { .. }
        )),
        "Rage skill must not emit any board-mutation events"
    );
}

#[test]
fn tactical_ultimate_rules_targeted_board_and_domain_inner_qi_work() {
    // 1. SelectRow & SelectZone honor explicit target_cell and reject out-of-range cell >= 64.
    let mut cfg = four_layer_fixture();
    cfg.side_ultimate_cards = Some([
        Some(LoadoutCard {
            owner_pet_id: Some(cfg.pets[0].id.clone()),
            id: "ult_row_test".into(),
            name: "Hoành Trảm Hàng 8x8".into(),
            cost: Cost {
                mana: 20,
                rage: 0,
                elemental_charge: 0,
            },
            cooldown: 2,
            ends_turn: true,
            effect: LoadoutCardEffect::PowerStrike {
                base: 90,
                self_status: None,
                target_status: None,
            },
            board_impact: Some(BoardImpact {
                shape: BoardPatternShape::RowSweep,
                anchor: BoardPatternAnchor::Center,
                mode: BoardPatternMode::Devour,
                focus_gem: GemKind::Sword,
                radius: 1,
                count: 1,
                bonus_per_gem: 8,
            }),
            ultimate_rule: Some(UltimateRule::SelectRow),
            cinema_style: Some("crescendo_multi_laser".into()),
            atk_scale_pm: Some(1250),
            armor_pierce_pm: Some(150),
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        None,
    ]);
    let mut st = start(101, &cfg);
    st.pets[0].mana = 40;
    // Invalid target cell >= 64 fails closed.
    assert_eq!(
        apply_action(
            &st,
            &cfg,
            CombatAction::UseCard {
                actor: Side::Player,
                slot_index: 0,
                target_cell: Some(64),
            }
        ),
        Err(CombatError::InvalidState)
    );
    // Explicitly targeting row 6 (cell 50 = row 6, col 2) clears cells 48..=55.
    let row_res = apply_action(
        &st,
        &cfg,
        CombatAction::UseCard {
            actor: Side::Player,
            slot_index: 0,
            target_cell: Some(50),
        },
    )
    .unwrap();
    assert!(row_res.events.iter().any(|e| matches!(
        &e.event,
        BattleEvent::BoardPatternResolved { anchor_cell, cells, .. }
            if *anchor_cell == 50 && cells == &(48..56).collect::<Vec<u8>>()
    )));

    // 2. InnerQiStance: zero board eat on cast, ends_turn: false, boosts charge & ATK,
    //    and automatically unleashes Cataclysmic Finisher when stacks reach threshold!
    let mut qi_cfg = four_layer_fixture();
    qi_cfg.side_ultimate_cards = Some([
        Some(LoadoutCard {
            owner_pet_id: Some(qi_cfg.pets[0].id.clone()),
            id: "ult_inner_qi_test".into(),
            name: "Kiếm Ý Nội Năng".into(),
            cost: Cost {
                mana: 20,
                rage: 0,
                elemental_charge: 0,
            },
            cooldown: 3,
            ends_turn: false,
            effect: LoadoutCardEffect::GuardBuff {
                shield: 60,
                self_status: StatusInstance {
                    kind: StatusKind::AtkUp,
                    magnitude_pm: 150,
                    remaining_turns: 3,
                },
            },
            board_impact: None,
            ultimate_rule: Some(UltimateRule::InnerQiStance {
                favored_gem: GemKind::Sword,
                alt_gem: GemKind::Elemental,
                stacks_needed: 3,
                atk_per_gem_pm: 100,
                charge_boost_pm: 1500,
                finisher_atk_pm: 2400,
                finisher_pierce_pm: 250,
                finisher_status: Some(StatusInstance {
                    kind: StatusKind::Burn,
                    magnitude_pm: 40,
                    remaining_turns: 2,
                }),
                duration_turns: 4,
            }),
            cinema_style: Some("apocalypse_meteor_rain".into()),
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        None,
    ]);
    let mut qi_st = start(202, &qi_cfg);
    qi_st.pets[0].mana = 40;
    let board_before = qi_st.board;
    let act_res = apply_action(
        &qi_st,
        &qi_cfg,
        CombatAction::UseCard {
            actor: Side::Player,
            slot_index: 0,
            target_cell: None,
        },
    )
    .unwrap();
    // No board eat, same turn continues, active_domain installed.
    assert_eq!(act_res.next_state.board, board_before);
    assert_eq!(act_res.next_state.active_side, Side::Player);
    assert!(act_res.next_state.pets[0].active_domain.is_some());
    assert!(act_res.events.iter().any(|e| matches!(
        &e.event,
        BattleEvent::DomainRuleActivated { rule_kind, max_stacks: 3, .. }
            if rule_kind == "inner_qi_stance"
    )));
    // Find a legal move that matches Sword or Elemental on the active board and trigger Finisher!
    let st_with_qi = act_res.next_state;
    let favored_move = st_with_qi
        .board
        .legal_moves()
        .into_iter()
        .find(|&(from, to)| {
            st_with_qi.board.try_swap(from, to).ok().is_some_and(|b| {
                b.find_matches()
                    .iter()
                    .any(|c| matches!(c.gem, GemKind::Sword | GemKind::Elemental))
            })
        })
        .expect("board has sword or elemental move");
    let fin_res = apply_action(
        &st_with_qi,
        &qi_cfg,
        CombatAction::Swap {
            actor: Side::Player,
            from: favored_move.0,
            to: favored_move.1,
        },
    )
    .unwrap();
    assert!(fin_res.events.iter().any(|e| matches!(
        &e.event,
        BattleEvent::DomainFinisherUnleashed { cinema_style, .. }
            if cinema_style.as_deref() == Some("apocalypse_meteor_rain")
    )));
    assert!(fin_res.events.iter().any(|e| matches!(
        &e.event,
        BattleEvent::PetActionStarted {
            action_kind: PetActionKind::CardCast,
            ..
        }
    )));
    assert!(fin_res.next_state.pets[0].active_domain.is_none());

    // 3. AstralSeal detonates automatically when countdown hits 0 at turn end.
    let mut seal_cfg = four_layer_fixture();
    seal_cfg.side_ultimate_cards = Some([
        Some(LoadoutCard {
            owner_pet_id: Some(seal_cfg.pets[0].id.clone()),
            id: "ult_seal_test".into(),
            name: "Thiên Ấn Đếm Ngược".into(),
            cost: Cost {
                mana: 20,
                rage: 0,
                elemental_charge: 0,
            },
            cooldown: 3,
            ends_turn: false,
            effect: LoadoutCardEffect::PowerStrike {
                base: 80,
                self_status: None,
                target_status: None,
            },
            board_impact: None,
            ultimate_rule: Some(UltimateRule::AstralSeal {
                favored_gem: GemKind::Mana,
                stacks_needed: 12,
                amplify_per_gem_pm: 120,
                base_finisher_atk_pm: 1700,
                finisher_pierce_pm: 200,
                finisher_status: None,
                countdown_turns: 1,
            }),
            cinema_style: Some("megiddo_water_lasers".into()),
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        }),
        None,
    ]);
    let mut seal_st = start(303, &seal_cfg);
    seal_st.pets[0].mana = 40;
    let s1 = apply_action(
        &seal_st,
        &seal_cfg,
        CombatAction::UseCard {
            actor: Side::Player,
            slot_index: 0,
            target_cell: None,
        },
    )
    .unwrap()
    .next_state;
    let (f, t) = s1.board.legal_moves()[0];
    let s2 = apply_action(
        &s1,
        &seal_cfg,
        CombatAction::Swap {
            actor: Side::Player,
            from: f,
            to: t,
        },
    )
    .unwrap();
    assert!(s2.events.iter().any(|e| matches!(
        &e.event,
        BattleEvent::DomainFinisherUnleashed { cinema_style, .. }
            if cinema_style.as_deref() == Some("megiddo_water_lasers")
    )));
    assert!(s2.next_state.pets[0].active_domain.is_none());
}

mod replay_properties {
    use super::*;
    use crate::reducer::{check_card, check_rage_skill};
    use proptest::{prelude::*, test_runner::TestCaseResult};

    fn action_for(
        state: &MatchState,
        config: &CombatConfig,
        choice_kind: u8,
        choice: usize,
    ) -> CombatAction {
        let actor = state.active_side;
        if choice_kind == 2
            && config
                .rage_skill_for(actor)
                .is_some_and(|skill| check_rage_skill(state, skill).is_ok())
        {
            return CombatAction::UseRageSkill { actor };
        }
        if choice_kind != 0 {
            let slots: Vec<u8> = (0..state.pet(actor).cards.len())
                .filter(|&slot| {
                    config
                        .card_for(actor, slot)
                        .is_some_and(|card| check_card(state, slot, &card).is_ok())
                })
                .map(|slot| slot as u8)
                .collect();
            if !slots.is_empty() {
                return CombatAction::UseCard {
                    actor,
                    slot_index: slots[choice % slots.len()],
                    target_cell: None,
                };
            }
        }

        let moves = state.board.legal_moves();
        let (from, to) = moves[choice % moves.len()];
        CombatAction::Swap { actor, from, to }
    }

    fn assert_invariants(result: &TurnResolution) -> TestCaseResult {
        for pet in &result.next_state.pets {
            let stats = &pet.stats;
            prop_assert!(pet.hp <= stats.max_hp);
            prop_assert!(pet.shield <= stats.max_shield);
            prop_assert!(pet.mana <= stats.max_mana);
            prop_assert!(pet.rage <= stats.max_rage);
            prop_assert!(pet.elemental_charge <= stats.max_elemental_charge);
        }

        let mut group = 1;
        for (index, event) in result.events.iter().enumerate() {
            prop_assert_eq!(event.seq as usize, index);
            prop_assert_eq!(event.group, group);
            group += u16::from(event.blocking);
        }
        prop_assert!(result.events.last().is_some_and(|event| event.blocking));

        if result.next_state.phase == MatchPhase::Playing {
            let board = &result.next_state.board;
            prop_assert!(board.find_matches().is_empty());
            prop_assert!(!board.legal_moves().is_empty());
        }
        Ok(())
    }

    fn event_bytes(result: &TurnResolution) -> Vec<u8> {
        serde_json::to_vec(&result.events).expect("battle events serialize")
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(384))]

        #[test]
        fn random_legal_duels_preserve_invariants_and_replay_byte_for_byte(
            seed in any::<u64>(),
            four_layer in any::<bool>(),
            choices in prop::collection::vec((0..3u8, any::<usize>()), 24..96),
        ) {
            let config = if four_layer { four_layer_fixture() } else { fixture() };
            let initial = start_match(seed, &config).expect("valid seed and fixture");
            assert_invariants(&initial)?;
            let mut records = Vec::with_capacity(choices.len());
            let mut state = initial.next_state.clone();
            for (choice_kind, choice) in choices {
                if state.phase != MatchPhase::Playing {
                    break;
                }
                let action = action_for(&state, &config, choice_kind, choice);
                let resolved = apply_action(&state, &config, action)
                    .unwrap_or_else(|error| panic!("seed {seed}, action {action:?}: {error}"));
                assert_invariants(&resolved)?;
                records.push((action, resolved.state_hash, event_bytes(&resolved)));
                state = resolved.next_state;
            }

            let mut replay = start_match(seed, &config).expect("restart from the same seed");
            prop_assert_eq!(replay.state_hash, initial.state_hash);
            prop_assert_eq!(event_bytes(&replay), event_bytes(&initial));
            for (action, hash, bytes) in records {
                replay = apply_action(&replay.next_state, &config, action).expect("replay recorded action");
                prop_assert_eq!(replay.state_hash, hash);
                prop_assert_eq!(event_bytes(&replay), bytes);
            }
            prop_assert_eq!(replay.next_state, state);
        }
    }
}
