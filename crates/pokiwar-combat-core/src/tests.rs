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
        matches!(&events[0], BattleEvent::CardCutInTriggered { card_id, mana_spent: 30, rage_spent: 20, elemental_spent: 0, .. } if card_id == "crimson_nova")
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
        matches!(&result.events[0].event, BattleEvent::CardCutInTriggered { card_id, mana_spent: 25, .. } if card_id == "aegis_ward")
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
        matches!(&result.events[0].event, BattleEvent::CardCutInTriggered { card_id, mana_spent: 20, .. } if card_id == "siphon_fang")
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
        matches!(&result.events[0].event, BattleEvent::CardCutInTriggered { card_id, mana_spent: 30, .. } if card_id == "prism_shift")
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
                slot_index: 0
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
                slot_index: 4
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
            },
            LoadoutCard {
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
            },
            LoadoutCard {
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
            },
            LoadoutCard {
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

mod replay_properties {
    use super::*;
    use crate::reducer::check_card;
    use proptest::{prelude::*, test_runner::TestCaseResult};

    fn action_for(
        state: &MatchState,
        config: &CombatConfig,
        prefer_card: bool,
        choice: usize,
    ) -> CombatAction {
        let actor = state.active_side;
        if prefer_card {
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
            choices in prop::collection::vec((any::<bool>(), any::<usize>()), 24..96),
        ) {
            let config = fixture();
            let initial = start_match(seed, &config).expect("valid seed and fixture");
            assert_invariants(&initial)?;
            let mut records = Vec::with_capacity(choices.len());
            let mut state = initial.next_state.clone();
            for (prefer_card, choice) in choices {
                if state.phase != MatchPhase::Playing {
                    break;
                }
                let action = action_for(&state, &config, prefer_card, choice);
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
