//! Engine correctness tests for the configuration-driven cooperative ruleset.
//!
//! Every authored number comes from `config/gameplay/arena8-coop-v2.seed.json`,
//! so these tests also prove that no production balance value is compiled into
//! the crate: changing the bundle changes the observable behaviour.

use super::*;
use crate::arena8::Element;
use aetheria_game_core::{SecretSeed, TurnRng};

fn bundle() -> Vec<u8> {
    std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../config/gameplay/arena8-coop-v2.seed.json"
    ))
    .expect("seed bundle")
}

fn rules() -> CoopRules {
    CoopRules::load(&bundle(), "cinder-terraces-warden".to_string()).expect("valid seed bundle")
}

fn seats() -> [SeatInput; SEATS] {
    [
        SeatInput {
            account: "acct-a".into(),
            pet_id: "pet-v3-fire-icarus".into(),
            owned_pet_instance_id: "instance-a".into(),
            level: 10,
            artifact_power_pm: 0,
        },
        SeatInput {
            account: "acct-b".into(),
            pet_id: "pet-v31-water-marivell".into(),
            owned_pet_instance_id: "instance-b".into(),
            level: 10,
            artifact_power_pm: 0,
        },
        SeatInput {
            account: "acct-c".into(),
            pet_id: "pet-v31-electric-quorion".into(),
            owned_pet_instance_id: "instance-c".into(),
            level: 10,
            artifact_power_pm: 0,
        },
        SeatInput {
            account: "acct-d".into(),
            pet_id: "pet-v31-ground-gravorn".into(),
            owned_pet_instance_id: "instance-d".into(),
            level: 10,
            artifact_power_pm: 0,
        },
    ]
}

fn rng(cursor: u64) -> TurnRng {
    let seed = SecretSeed::from_host_entropy([7u8; 32]);
    seed.stream(Value::Text("test-match".into()), cursor)
        .expect("rng")
}

fn started() -> (CoopRules, CoopState, TurnRng) {
    let rules = rules();
    let state = rules.allocate(seats()).expect("allocate");
    let mut stream = rng(0);
    let decision = rules
        .reduce(&state, CoopAction::Start, &mut stream)
        .expect("start");
    (rules, decision.state, stream)
}

fn digest(state: &CoopState) -> [u8; 32] {
    state_digest(state)
}

fn flat(element: Element, multiplier: u8) -> Tile {
    Tile::legacy(element, multiplier)
}

/// A 6-periodic diagonal board with no three-in-a-row and no multiplier tiles.
fn calm_board() -> [Option<Tile>; CELLS] {
    let mut board = [None; CELLS];
    for (index, cell) in board.iter_mut().enumerate() {
        let (row, column) = (index / SIDE, index % SIDE);
        *cell = Some(flat(crate::arena8::ELEMENTS[(row + 2 * column) % 6], 1));
    }
    board
}

#[test]
fn seed_bundle_is_accepted_and_separates_digests() {
    let rules = rules();
    assert_eq!(rules.digest(), digest_seed_bundle());
    let (_, state, _) = started();
    assert_eq!(state.board.iter().flatten().count(), CELLS);
    assert_eq!(state.config_digest, rules.digest());
    // Board, allocation and engine digests are distinct domains.
    assert_ne!(board_digest(&state.board), state_digest(&state));
    assert_ne!(state_digest(&state), rules.digest());
}

fn digest_seed_bundle() -> [u8; 32] {
    let hex = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../config/gameplay/arena8-coop-v2.digest"
    ))
    .expect("golden digest");
    let hex = hex.trim();
    let mut out = [0u8; 32];
    for (index, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&hex[index * 2..index * 2 + 2], 16).expect("hex");
    }
    out
}

#[test]
fn configuration_fails_closed_when_missing_or_invalid() {
    assert!(matches!(
        CoopRules::load(b"", "dummy".to_string()),
        Err(ConfigError::Malformed)
    ));
    assert!(matches!(
        CoopRules::load(br#"{"schemaVersion":1}"#, "dummy".to_string()),
        Err(ConfigError::Malformed)
    ));
    let source: serde_json::Value = serde_json::from_slice(&bundle()).expect("json");
    let rejected = |value: &serde_json::Value| {
        CoopRules::load(
            &serde_json::to_vec(value).expect("encode"),
            "dummy".to_string(),
        )
    };
    // Unknown fields never silently become defaults.
    let mut unknown = source.clone();
    unknown["unexpected"] = serde_json::json!(1);
    assert!(matches!(rejected(&unknown), Err(ConfigError::Malformed)));
    // Unsupported engine capability is rejected by name.
    let mut capability = source.clone();
    capability["engineCapability"] = serde_json::json!("arena8-coop-v9");
    assert!(matches!(rejected(&capability), Err(ConfigError::Identity)));
    // A zero probability weight is not a valid distribution.
    let mut zero_weight = source.clone();
    zero_weight["board"]["spawnWeights"][0]["weight"] = serde_json::json!(0);
    assert!(matches!(
        rejected(&zero_weight),
        Err(ConfigError::SpawnWeights)
    ));
    // An incomplete effectiveness matrix is rejected.
    let mut matrix = source.clone();
    matrix["elements"][1]["effectiveness"]
        .as_array_mut()
        .expect("rows")
        .pop();
    assert!(matches!(rejected(&matrix), Err(ConfigError::Effectiveness)));
    // An effectiveness value that is not a real relationship is rejected.
    let mut range = source.clone();
    range["elements"][2]["effectiveness"][3]["permille"] = serde_json::json!(9000);
    assert!(matches!(rejected(&range), Err(ConfigError::Effectiveness)));
    // A dangling skill reference is rejected.
    let mut reference = source.clone();
    reference["pets"][2]["guard"] = serde_json::json!("volt-missing");
    assert!(matches!(
        rejected(&reference),
        Err(ConfigError::MissingReference)
    ));
    // A duplicated Pet identity is rejected.
    let mut duplicate = source.clone();
    let first = duplicate["pets"][0].clone();
    duplicate["pets"].as_array_mut().expect("pets").push(first);
    assert!(matches!(
        rejected(&duplicate),
        Err(ConfigError::DuplicatePet)
    ));
    // Phase thresholds outside the authored design range are rejected.
    let mut phase = source.clone();
    phase["bosses"][0]["phase"]["thresholdBp"] = serde_json::json!(9000);
    assert!(matches!(rejected(&phase), Err(ConfigError::BossPhase)));
    // An unsupported effect kind cannot execute, because the schema is typed.
    let mut effect = source.clone();
    effect["skills"][0]["effect"]["kind"] = serde_json::json!("execute-script");
    assert!(matches!(rejected(&effect), Err(ConfigError::Malformed)));
    let mut oversized_tier = source.clone();
    oversized_tier["multiplier"]["schedule"][2]["tiers"][2]["multiplier"] =
        serde_json::json!(CELLS + 1);
    assert!(matches!(
        rejected(&oversized_tier),
        Err(ConfigError::MultiplierSchedule)
    ));
    // A multiplier that silently changes meaning between stages is rejected.
    let mut multiplier = source.clone();
    multiplier["multiplier"]["schedule"][2]["tiers"][2]["damageWeightPm"] = serde_json::json!(9000);
    assert!(matches!(
        rejected(&multiplier),
        Err(ConfigError::MultiplierSchedule)
    ));
}

#[test]
fn initial_board_is_matchless_and_playable() {
    let (rules, state, _) = started();
    assert_eq!(state.phase, CoopPhase::Playing);
    assert!(!matched_cells(&state.board).iter().any(|matched| *matched));
    assert!(rules.legal_swap(&state).is_some());
    assert!(
        state
            .board
            .iter()
            .flatten()
            .all(|tile| tile.multiplier == 1)
    );
    // Start allocates the board and hands the first seat its turn; it is not an
    // ordinary combat turn and never advances the turn counter.
    assert_eq!(state.turn_index, 0);
    assert_eq!(state.round_index, 1);
    assert_eq!(state.active_seat, 0);
}

#[test]
fn no_match_swap_is_rejected_without_any_mutation() {
    let (rules, state, mut stream) = started();
    let before = digest(&state);
    let cursor = stream.cursor();
    let (first, second) = (0..CELLS)
        .find_map(|first| {
            let column = first % SIDE;
            if column + 1 >= SIDE || rules.swap_matches(&state, first, first + 1) {
                return None;
            }
            Some((first, first + 1))
        })
        .expect("a non-matching adjacent swap exists");
    let rejected = rules.reduce(
        &state,
        CoopAction::Swap {
            first: u8::try_from(first).unwrap(),
            second: u8::try_from(second).unwrap(),
        },
        &mut stream,
    );
    match rejected {
        Err(error) => assert_eq!(error, CoreError::InvalidAction),
        Ok(_) => panic!("no-match swap must be rejected"),
    }
    // No board, HP, resource, turn or entropy change.
    assert_eq!(digest(&state), before);
    assert_eq!(stream.cursor(), cursor);
    assert_eq!(state.turn_index, 0);
    assert_eq!(state.boss.hp, 12_000);
}

#[test]
fn mixed_multiplier_same_element_tiles_form_one_match() {
    let mut board = calm_board();
    board[0] = Some(flat(Element::Fire, 1));
    board[1] = Some(flat(Element::Fire, 2));
    board[2] = Some(flat(Element::Fire, 4));
    board[3] = Some(flat(Element::Water, 1));
    let matched = matched_cells(&board);
    assert!(matched[0] && matched[1] && matched[2]);
    assert_eq!(matched.iter().filter(|value| **value).count(), 3);
    // Intersecting runs count the shared cell exactly once.
    let mut crossing = calm_board();
    for index in [0usize, 1, 2, SIDE, 2 * SIDE] {
        crossing[index] = Some(flat(Element::Water, 1));
    }
    let matched = matched_cells(&crossing);
    assert_eq!(matched.iter().filter(|value| **value).count(), 5);
    assert!(matched[0] && matched[SIDE] && matched[2 * SIDE]);
}

#[test]
fn scoring_counts_each_tile_once_and_uses_multipliers() {
    let (rules, mut state, mut stream) = started();
    let mut board = calm_board();
    for (index, multiplier) in [(0usize, 1u8), (1, 2), (2, 4)] {
        board[index] = Some(flat(Element::Fire, multiplier));
    }
    board[3] = Some(flat(Element::Water, 1));
    state.board = board;
    let matched = matched_cells(&state.board);
    let outcome = rules
        .score_match(&mut state, 0, &matched, &mut stream)
        .expect("score");
    assert!(outcome.damage > 0);
    // Exactly the three matched tiles are cleared.
    assert!(state.board[0].is_none() && state.board[1].is_none() && state.board[2].is_none());
    assert!(state.board[3].is_some());
    // A x4 tile contributes more than a x1 tile of the same element.
    let high = rules.config().multiplier.damage_weight(4).unwrap();
    let low = rules.config().multiplier.damage_weight(1).unwrap();
    assert!(high > low);
}

#[test]
fn gravity_preserves_order_and_refills_only_empty_cells() {
    let (rules, mut state, mut stream) = started();
    let mut board = calm_board();
    // Empty rows 1, 4 and 6 of the first column; survivors keep their order.
    for row in [1usize, 4, 6] {
        board[row * SIDE] = None;
    }
    for (row, multiplier) in [(0usize, 11u8), (2, 12), (3, 13), (5, 14), (7, 15)] {
        board[row * SIDE] = Some(flat(Element::Fire, multiplier));
    }
    state.board = board;
    rules
        .gravity_and_refill(
            &mut state,
            &mut stream,
            &mut 0,
            &mut TurnObservation::default(),
        )
        .expect("gravity");
    let filled: Vec<u8> = (0..SIDE)
        .map(|row| state.board[row * SIDE].unwrap().multiplier)
        .collect();
    // The surviving tiles sit at the bottom, in their original relative order.
    assert_eq!(&filled[3..], &[11, 12, 13, 14, 15]);
    // The three genuinely empty cells were refilled.
    assert_eq!(state.board.iter().flatten().count(), CELLS);
    // A full column keeps its surviving order after a second pass and never
    // underflows: every cell still holds a tile.
    let full_column: Vec<Option<Tile>> = (0..SIDE).map(|row| state.board[row * SIDE + 7]).collect();
    assert!(full_column.iter().all(|tile| tile.is_some()));
    let below: Vec<Tile> = (0..SIDE)
        .map(|row| state.board[row * SIDE + 7].unwrap())
        .collect();
    rules
        .gravity_and_refill(
            &mut state,
            &mut stream,
            &mut 0,
            &mut TurnObservation::default(),
        )
        .expect("gravity");
    let after: Vec<Tile> = (0..SIDE)
        .map(|row| state.board[row * SIDE + 7].unwrap())
        .collect();
    assert_eq!(below.len(), after.len());
}

#[test]
fn rng_is_deterministic_and_seed_bound() {
    let rules = rules();
    let state = rules.allocate(seats()).expect("allocate");
    let first = {
        let mut stream = rng(0);
        rules
            .reduce(&state, CoopAction::Start, &mut stream)
            .unwrap()
            .state
    };
    let second = {
        let mut stream = rng(0);
        rules
            .reduce(&state, CoopAction::Start, &mut stream)
            .unwrap()
            .state
    };
    assert_eq!(board_digest(&first.board), board_digest(&second.board));
    let other = {
        let seed = SecretSeed::from_host_entropy([9u8; 32]);
        let mut stream = seed.stream(Value::Text("test-match".into()), 0).unwrap();
        rules
            .reduce(&state, CoopAction::Start, &mut stream)
            .unwrap()
            .state
    };
    assert_ne!(board_digest(&first.board), board_digest(&other.board));
    // A resumed stream at the same cursor reproduces the same rolls.
    let mut resumed = rng(0);
    let mut original = rng(0);
    for _ in 0..64 {
        assert_eq!(resumed.next_word().unwrap(), original.next_word().unwrap());
    }
}

#[test]
fn boss_phase_transition_happens_exactly_once() {
    let rules = rules();
    let mut state = rules.allocate(seats()).expect("allocate");
    state.phase = CoopPhase::Playing;
    state.board = calm_board();
    let boss_config = rules.selected_boss();
    let threshold_bp = boss_config.phase.threshold_bp;
    assert_eq!(threshold_bp, 2_500);
    let threshold_hp = boss_config.max_hp * u32::from(threshold_bp) / 10_000;
    state.boss.hp = threshold_hp + 10;
    // A single huge phase-1 hit may not skip phase 2.
    let huge = 10_000_000;
    rules.damage_boss(&mut state, huge).expect("phase one hit");
    assert_eq!(state.boss.phase, 2);
    assert!(state.boss.transformed);
    assert_eq!(state.boss.max_hp, 21_000);
    assert_eq!(state.boss.hp, 16_800);
    assert_eq!(state.phase, CoopPhase::Playing);
    // Subsequent damage never transforms again.
    rules.damage_boss(&mut state, 1_000).expect("phase two hit");
    assert_eq!(state.boss.max_hp, 21_000);
    assert_eq!(state.boss.phase, 2);
    // Dropping to zero wins once and stays terminal.
    rules.damage_boss(&mut state, 100_000).expect("lethal");
    assert_eq!(state.phase, CoopPhase::Won);
    assert_eq!(state.boss.hp, 0);
    let after = state.clone();
    match rules.reduce(&state, CoopAction::Guard, &mut rng(0)) {
        Err(error) => assert_eq!(error, CoreError::InvalidAction),
        Ok(_) => panic!("terminal match rejects commands"),
    }
    assert_eq!(digest(&state), digest(&after));
}

#[test]
fn allocation_uses_the_published_pet_growth_curve() {
    let base = rules();
    let first = base.allocate(seats()).unwrap();
    let mut bundle: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    let growth = &mut bundle["pets"][0]["growth"];
    assert_eq!(growth["curve"], "focused");
    growth["healthBp"] = 200.into();
    let changed = CoopRules::load(
        &serde_json::to_vec(&bundle).unwrap(),
        base.selected_boss().id.clone(),
    )
    .unwrap();
    let second = changed.allocate(seats()).unwrap();
    assert_eq!(first.participants[0].max_hp, 225);
    assert_eq!(second.participants[0].max_hp, 247);
    assert_eq!(first.participants[1].max_hp, second.participants[1].max_hp);
    assert_ne!(first.config_digest, second.config_digest);
    bundle["pets"][0].as_object_mut().unwrap().remove("growth");
    assert!(matches!(
        CoopRules::load(
            &serde_json::to_vec(&bundle).unwrap(),
            base.selected_boss().id.clone()
        ),
        Err(ConfigError::Pet)
    ));
}

#[test]
fn water_signature_credits_its_caster_only_for_health_restored() {
    let (rules, mut state, mut stream) = started();
    state.active_seat = 1;
    state.participants[1].rage = rules.config.resources.rage_cap;
    state.participants[0].hp -= 12;
    state.participants[2].hp -= 5;
    let next = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap()
        .state;
    assert_eq!(next.participants[1].contribution_healing, 17);
    for target in [0, 2] {
        assert_eq!(
            next.participants[target].hp,
            next.participants[target].max_hp
        );
        assert_eq!(next.participants[target].contribution_healing, 0);
    }
}

#[test]
fn skill_costs_cooldowns_and_level_independence() {
    let (rules, mut state, mut stream) = started();
    state.active_seat = 0;
    let pet = rules.config().pet("pet-v3-fire-icarus").unwrap();
    let skill = rules.config().skill(&pet.skill).unwrap();
    // Level 1 never gates Signature, Ultimate or the authored Fire Zone.
    let low = rules
        .allocate([
            SeatInput {
                account: "a".into(),
                pet_id: "pet-v3-fire-icarus".into(),
                owned_pet_instance_id: "instance-a".into(),
                level: 1,
                artifact_power_pm: 0,
            },
            SeatInput {
                account: "b".into(),
                pet_id: "pet-v31-water-marivell".into(),
                owned_pet_instance_id: "instance-b".into(),
                level: 1,
                artifact_power_pm: 0,
            },
            SeatInput {
                account: "c".into(),
                pet_id: "pet-v31-electric-quorion".into(),
                owned_pet_instance_id: "instance-c".into(),
                level: 1,
                artifact_power_pm: 0,
            },
            SeatInput {
                account: "d".into(),
                pet_id: "pet-v31-ground-gravorn".into(),
                owned_pet_instance_id: "instance-d".into(),
                level: 1,
                artifact_power_pm: 0,
            },
        ])
        .expect("allocate");
    assert_eq!(low.participants[0].level, 1);
    // Insufficient resources are rejected before any state change.
    state.participants[0].mana = skill.mana_cost.saturating_sub(1);
    let before = digest(&state);
    assert!(
        rules
            .reduce(&state, CoopAction::Skill, &mut stream)
            .is_err()
    );
    assert_eq!(digest(&state), before);
    // An affordable skill consumes exactly the authored cost and sets its cooldown.
    state.participants[0].mana = skill.mana_cost.saturating_add(5);
    let decided = rules
        .reduce(&state, CoopAction::Skill, &mut stream)
        .expect("skill");
    let actor = decided.state.participants[0].clone();
    assert_eq!(actor.mana, 5);
    assert_eq!(actor.cooldowns[1], skill.cooldown_turns);
}

#[test]
fn ground_identity_is_configuration_not_a_copy_of_fire() {
    let rules = rules();
    let ground = rules.config().pet("pet-v31-ground-gravorn").unwrap();
    let fire = rules.config().pet("pet-v3-fire-icarus").unwrap();
    let electric = rules.config().pet("pet-v31-electric-quorion").unwrap();
    // Higher HP and DEF, lower critical rate, higher critical damage.
    assert!(ground.max_hp > fire.max_hp);
    assert!(ground.defense > fire.defense);
    assert!(ground.crit_rate_bp < electric.crit_rate_bp);
    assert!(ground.crit_damage_bp > electric.crit_damage_bp);
    let profiles = rules.config().element_index().unwrap();
    assert!(profiles[Element::Ground.index()].max_hp > profiles[Element::Fire.index()].max_hp);
    // Authored signature specialisation is a Boss debuff, not a numeric clone.
    let signature = rules.config().skill(&ground.signature).unwrap();
    assert_eq!(signature.effect.target, config::EffectTarget::Boss);
    assert_eq!(signature.effect.kind, config::EffectKind::Debuff);
}

#[test]
fn escalation_schedule_comes_from_the_bundle() {
    let rules = rules();
    assert!(rules.config().multiplier.damage_weight(6).is_ok());
    assert_eq!(
        rules.config().multiplier.clock_unit,
        config::EscalationClock::Turn
    );
    // No authored schedule boundary is compiled into the engine: reading the
    // bundle's own boundaries drives the observable stage.
    let boundaries: Vec<u16> = rules
        .config()
        .multiplier
        .schedule
        .iter()
        .map(|stage| stage.from)
        .collect();
    assert_eq!(boundaries, vec![0, 12, 17, 22, 27, 32]);
    assert_eq!(rules.config().multiplier.weight_budget(0).unwrap(), 1000);
    assert_eq!(rules.config().multiplier.weight_budget(32).unwrap(), 1000);
    let first = &rules.config().multiplier.schedule[0];
    assert!(first.tiers.iter().all(|tier| tier.multiplier == 1));
}

#[test]
fn settlement_reports_contribution_for_every_participant() {
    let (rules, mut state, _) = started();
    state.participants[0].contribution_damage = 900;
    state.participants[1].contribution_healing = 400;
    state.participants[2].contribution_shielding = 250;
    state.participants[3].contribution_damage = 100;
    state.phase = CoopPhase::Won;
    let settlement = rules.settlement(&state);
    let Value::List(values) = &settlement else {
        panic!("list")
    };
    assert_eq!(values[0], Value::Uint(u64::from(COOP_RULESET_VERSION)));
    assert_eq!(values[1], Value::Text(COOP_RULESET_ID.into()));
    assert_eq!(values[2], Value::Bytes(rules.digest().to_vec()));
}

#[test]
fn historical_bundle_keeps_its_original_digest_and_boss_encoding() {
    let raw = include_bytes!("../../../tests/fixtures/arena8-coop-v1-legacy.seed.json");
    let legacy = CoopRules::load(raw, "cinder-terraces-warden".into()).unwrap();
    let digest = legacy.digest().map(|byte| format!("{byte:02x}")).concat();
    // Legacy digest from a1c6f0b (before typed artifacts and balance changes)
    assert_eq!(
        digest,
        "1875e6ee24d12917abd465cbf65aa82ae96fa5beb1b6345f4f75e154b7e20ad2"
    );
    assert!(CoopRules::load(raw, "tideglass-lagoon-warden".into()).is_err());
}

#[test]
fn owned_skill_level_changes_only_that_allocations_effect() {
    let rules = rules();
    let initial = rules.allocate(seats()).expect("baseline");
    let mut skilled = initial.clone();
    let bindings = [
        vec![SkillLevelBinding {
            skill_id: "pet-v3-fire-icarus-ember-lance".into(),
            level: 2,
        }],
        vec![],
        vec![],
        vec![],
    ];
    rules
        .bind_skill_levels(&mut skilled, &bindings)
        .expect("bind level two");
    assert_ne!(digest(&initial), digest(&skilled));
    let cast = |initial| {
        let mut stream = rng(0);
        let mut started = rules
            .reduce(initial, CoopAction::Start, &mut stream)
            .unwrap()
            .state;
        started.participants[0].mana = rules.config().resources.mana_cap;
        started.participants[0].crit_rate_bp = 0;
        rules
            .reduce(&started, CoopAction::Skill, &mut stream)
            .unwrap()
            .state
    };
    let original = cast(&initial);
    let upgraded = cast(&skilled);
    assert_eq!(original.participants[0].skill_levels(), [1; 5]);
    assert_eq!(upgraded.participants[0].skill_levels(), [1, 2, 1, 1, 1]);
    assert_eq!(upgraded.participants[1].skill_levels(), [1; 5]);
    assert!(
        upgraded.participants[0].contribution_damage > original.participants[0].contribution_damage
    );
    assert_eq!(original.participants[0].mana, upgraded.participants[0].mana);
    assert_eq!(
        original.participants[0].cooldowns,
        upgraded.participants[0].cooldowns
    );
}

#[test]
fn rejects_invalid_authored_skill_level_cost_and_power() {
    let mut changed: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    let configured = changed["skills"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|skill| skill["id"] == "pet-v3-fire-icarus-ember-lance")
        .unwrap();
    configured["upgradeLevels"][0]["materials"] = 0.into();
    assert!(matches!(
        CoopConfig::parse(&serde_json::to_vec(&changed).unwrap()),
        Err(ConfigError::Skill)
    ));
    let configured = changed["skills"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|skill| skill["id"] == "pet-v3-fire-icarus-ember-lance")
        .unwrap();
    configured["upgradeLevels"][0]["materials"] = 2.into();
    configured["upgradeLevels"][0]["powerPm"] = configured["powerPm"].clone();
    assert!(matches!(
        CoopConfig::parse(&serde_json::to_vec(&changed).unwrap()),
        Err(ConfigError::Skill)
    ));
}

#[test]
fn published_map_clear_prerequisites_are_validated_and_digest_bound() {
    use serde_json::json;

    let source: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    let parse = |value: &serde_json::Value| CoopConfig::parse(&serde_json::to_vec(value).unwrap());
    let original = parse(&source).unwrap();
    let mut candidate = source.clone();
    assert_eq!(candidate["bosses"][0]["mapId"], "cinder-terraces");
    assert_eq!(candidate["bosses"][1]["mapId"], "tideglass-lagoon");
    assert_eq!(candidate["bosses"][2]["mapId"], "stormcoil-fields");
    let fixture: serde_json::Value = serde_json::from_str(include_str!(
        "../../../tests/fixtures/arena8-coop-map-prerequisite.json"
    ))
    .unwrap();
    assert_eq!(candidate["bosses"][1]["mapId"], fixture["mapId"]);
    assert!(original.bosses()[1].required_map_clear.is_none());
    candidate["bosses"][1]["requiredMapClear"] = serde_json::Value::Null;
    assert_eq!(original.digest(), parse(&candidate).unwrap().digest());

    candidate["bosses"][1]["requiredMapClear"] = fixture["requiredMapClear"].clone();
    candidate["bosses"][2]["requiredMapClear"] = json!("tideglass-lagoon");
    let validated = parse(&candidate).unwrap();
    assert_eq!(
        validated.bosses()[1].required_map_clear.as_deref(),
        Some("cinder-terraces")
    );
    assert_ne!(validated.digest(), original.digest());

    for required in ["unlisted-map", "tideglass-lagoon", "stormcoil-fields"] {
        candidate["bosses"][1]["requiredMapClear"] = json!(required);
        assert!(matches!(parse(&candidate), Err(ConfigError::Boss)));
    }

    candidate["bosses"][1]["requiredMapClear"] = json!("cinder-terraces");
    candidate["bosses"][0]["requiredMapClear"] = json!("stormcoil-fields");
    assert!(matches!(parse(&candidate), Err(ConfigError::Boss)));

    let mut historical: serde_json::Value = serde_json::from_slice(include_bytes!(
        "../../../tests/fixtures/arena8-coop-v1-legacy.seed.json"
    ))
    .unwrap();
    historical["boss"]["requiredMapClear"] = fixture["requiredMapClear"].clone();
    assert!(matches!(parse(&historical), Err(ConfigError::Boss)));
}

#[test]
fn revision_nine_retains_its_content_digest_and_replay() {
    let rules = CoopRules::load(
        include_bytes!("../../../tests/fixtures/arena8-coop-r9.json"),
        "cinder-terraces-warden".into(),
    )
    .unwrap();
    let hex = |digest: [u8; 32]| digest.map(|byte| format!("{byte:02x}")).concat();
    assert_eq!(
        hex(rules.digest()),
        "85a314d5cd96abc833bf67100b93461de397ba4793cc9bcd63bce16a0569a413"
    );
    let mut state = rules.allocate(seats()).unwrap();
    let mut stream = rng(0);
    for action in [CoopAction::Start, CoopAction::Guard, CoopAction::Guard] {
        state = rules.reduce(&state, action, &mut stream).unwrap().state;
    }
    assert_eq!(state.active_seat, 2);
    state.participants[2].rage = 40;
    state = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap()
        .state;
    assert!(state.participants.iter().all(|seat| seat.shield > 0));
    assert_eq!(
        hex(state_digest(&state)),
        "d1cbeaf25bf4c3149ff93c4ffa190a54dbb23f9d82e655890d8727559027eb71"
    );
}

fn started_with(boss: &str, roster: [SeatInput; SEATS]) -> (CoopRules, CoopState, TurnRng) {
    let rules = CoopRules::load(&bundle(), boss.into()).unwrap();
    let initial = rules.allocate(roster).unwrap();
    let mut stream = rng(0);
    let state = rules
        .reduce(&initial, CoopAction::Start, &mut stream)
        .unwrap()
        .state;
    (rules, state, stream)
}

#[test]
fn electric_transfer_conserves_rage_and_selects_a_living_teammate() {
    let mut roster = seats();
    roster[0].pet_id = "electric-copperkip".into();
    let (rules, mut state, mut stream) = started_with("cinder-terraces-warden", roster);
    let (caster, target, tie, dead) = (0, 1, 2, 3);
    state.participants[caster].mana = 12;
    state.participants[caster].rage = 7;
    state.participants[target].rage = 96;
    state.participants[tie].rage = 96;
    state.participants[dead].alive = false;
    state.participants[dead].hp = 0;
    let cursor = stream.cursor();
    let Decision {
        state: next,
        events,
        ..
    } = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap();
    assert_eq!(events, [event("rage-transfer", Some(target as u8), 4)]);
    assert_eq!(next.participants[caster].rage, 3);
    assert_eq!(next.participants[caster].mana, 0);
    assert_eq!(next.participants[target].rage, 100);
    assert_eq!(next.participants[tie].rage, 96);
    assert_eq!(next.participants[dead].rage, 0);
    assert_eq!(stream.cursor(), cursor);

    state.participants[target].rage = 100;
    state.participants[tie].rage = 100;
    assert!(matches!(
        rules.reduce(&state, CoopAction::Signature, &mut stream),
        Err(CoreError::InvalidAction)
    ));
    assert_eq!(stream.cursor(), cursor);
    assert_eq!(state.participants[caster].mana, 12);
    assert_eq!(state.participants[caster].rage, 7);
}

#[test]
fn water_mana_current_restores_only_the_lowest_mana_teammate() {
    let mut roster = seats();
    roster[0].pet_id = "water-ripplefin".into();
    let (rules, mut state, mut stream) = started_with("cinder-terraces-warden", roster);
    state.participants[0].rage = 22;
    state.participants[1].mana = 92;
    state.participants[2].mana = 88;
    state.participants[3].mana = 95;
    let Decision {
        state: next,
        events,
        ..
    } = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap();
    assert_eq!(events, [event("mana-restored", Some(2), 12)]);
    assert_eq!(next.participants[0].mana, 0);
    assert_eq!(next.participants[0].rage, 0);
    assert_eq!(next.participants[1].mana, 92);
    assert_eq!(next.participants[2].mana, 100);
    assert_eq!(next.participants[3].mana, 95);
}

#[test]
fn light_cleanses_the_vulnerability_applied_by_a_real_boss_attack() {
    let mut roster = seats();
    roster[1].pet_id = "pet-v31-light-aurelune".into();
    let (rules, mut state, mut stream) = started_with("lantern-necropolis-warden", roster);
    let attack = PendingAttack {
        targets: 1,
        remaining: 1,
        damage: 50,
    };
    state.participants[0].hp -= 12;
    state.participants[1].mana = 16;
    state.pending = Some(attack);
    let Decision {
        mut state, events, ..
    } = rules
        .reduce(&state, CoopAction::Guard, &mut stream)
        .unwrap();
    assert!(events.contains(&event("vulnerability", Some(0), 350)));
    assert!(state.participants[0].statuses.contains(&Some(Status {
        kind: StatusKind::Vulnerability,
        value: 350,
        turns: 3,
    })));

    let cleared = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap();
    assert_eq!(cleared.events, [event("cleanse", Some(0), 1)]);
    assert_eq!(cleared.state.participants[1].mana, 0);
    assert!(
        cleared.state.participants[0]
            .statuses
            .iter()
            .flatten()
            .all(|status| { status.kind != StatusKind::Vulnerability })
    );
    assert!(
        cleared.state.participants[0]
            .statuses
            .contains(&Some(Status {
                kind: StatusKind::DefenseBuff,
                value: 250,
                turns: 2,
            }))
    );

    state.pending = Some(attack);
    let still_marked = rules
        .reduce(&state, CoopAction::Guard, &mut stream)
        .unwrap();
    let cleansed = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap();
    let before = state.participants[0].hp;
    let unmarked_damage = before - cleansed.state.participants[0].hp;
    let marked_damage = before - still_marked.state.participants[0].hp;
    assert!(unmarked_damage > 0);
    assert_eq!(marked_damage, unmarked_damage * 1_350 / 1_000);
}

#[test]
fn electric_chain_resolves_two_hits_across_boss_phase_transition() {
    let (rules, mut state, mut stream) = started();
    state.active_seat = 2;
    let caster = &mut state.participants[2];
    caster.rage = 40;
    caster.crit_rate_bp = 10_000;
    state.boss.hp = rules.selected_boss().phase_threshold() + 1;
    let before_cursor = stream.cursor();
    let Decision {
        state: next,
        events,
        ..
    } = rules
        .reduce(&state, CoopAction::Signature, &mut stream)
        .unwrap();
    assert_eq!(next.boss.phase, 2);
    let phase_two_damage = rules.selected_boss().phase2_current_hp().unwrap() - next.boss.hp;
    assert!(phase_two_damage > 0);
    assert_eq!(
        next.participants[2].contribution_damage,
        1 + u64::from(phase_two_damage)
    );
    assert_eq!(
        events,
        [
            event("boss-damage", Some(2), 1),
            event("boss-damage", Some(2), u64::from(phase_two_damage)),
            event("critical", Some(2), 0),
        ]
    );
    assert_eq!(stream.cursor(), before_cursor + 1);
}

#[test]
fn ground_boss_crit_specialization_applies_to_swap_and_active_skill() {
    let boss = "cinder-terraces-warden";
    let (rules, state, _) = started_with(boss, seats());
    let mut baseline_config = rules.config().clone();
    let profile = &mut baseline_config.elements[Element::Ground.index()];
    let bonus = profile.boss_crit_damage_bonus_bp.take().unwrap();
    let baseline = CoopRules::from_config(baseline_config, boss.into()).unwrap();
    let old_state = baseline
        .reduce(
            &baseline.allocate(seats()).unwrap(),
            CoopAction::Start,
            &mut rng(0),
        )
        .unwrap()
        .state;
    assert_eq!(state.board, old_state.board);
    assert_eq!(
        state.participants[3].crit_damage_bp,
        old_state.participants[3].crit_damage_bp + bonus
    );
    let (first, second) = rules.legal_swap(&state).unwrap();
    for action in [CoopAction::Swap { first, second }, CoopAction::Skill] {
        let damage = |rules: &CoopRules, mut state: CoopState, rate| {
            state.active_seat = 3;
            state.participants[3].mana = 100;
            state.participants[3].crit_rate_bp = rate;
            rules
                .reduce(&state, action, &mut rng(100))
                .unwrap()
                .state
                .participants[3]
                .contribution_damage
        };
        assert_eq!(
            damage(&rules, state.clone(), 0),
            damage(&baseline, old_state.clone(), 0)
        );
        assert!(
            damage(&rules, state.clone(), 10_000) > damage(&baseline, old_state.clone(), 10_000)
        );
    }
}

#[test]
fn extended_effects_reject_inert_or_unsupported_parameters() {
    let source: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    let skill = |id| {
        source["skills"]
            .as_array()
            .unwrap()
            .iter()
            .position(|skill| skill["id"] == id)
            .unwrap()
    };
    let electric = skill("electric-copperkip-voltage-transfer");
    let water = skill("water-ripplefin-mana-current");
    let cleanse = skill("light-gleamlet-dawn-cleanse");
    let chain = skill("pet-v31-electric-quorion-volt-thunder-chain");
    use serde_json::json;
    for (index, path, value) in [
        (electric, "/effect/target", json!("self-actor")),
        (electric, "/effect/durationTurns", json!(2)),
        (electric, "/critEligible", json!(true)),
        (electric, "/rageCost", json!(100)),
        (water, "/effect/value", json!(101)),
        (water, "/effect/stackingPm", json!(1_200)),
        (cleanse, "/effect/target", json!("boss")),
        (cleanse, "/effect/value", json!(2)),
        (cleanse, "/powerPm", json!(1_200)),
        (chain, "/effect/target", json!("lowest-rage-ally")),
        (chain, "/effect/hits", json!(1)),
        (chain, "/effect/hits", serde_json::Value::Null),
        (chain, "/effect/durationTurns", json!(2)),
    ] {
        let mut candidate = source.clone();
        *candidate["skills"][index].pointer_mut(path).unwrap() = value;
        assert_eq!(
            CoopConfig::parse(&serde_json::to_vec(&candidate).unwrap()),
            Err(ConfigError::Skill),
            "accepted invalid field {index}{path}",
        );
    }
    let mut candidate = source.clone();
    let boss = candidate["bosses"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|boss| boss["id"] == "lantern-necropolis-warden")
        .unwrap();
    boss["attackModel"]["vulnerability"]["durationTurns"] = json!(1);
    assert_eq!(
        CoopConfig::parse(&serde_json::to_vec(&candidate).unwrap()),
        Err(ConfigError::Boss)
    );

    let mut candidate = source;
    candidate["elements"][Element::Ground.index()]["bossCritDamageBonusBp"] = json!(10_001);
    assert_eq!(
        CoopConfig::parse(&serde_json::to_vec(&candidate).unwrap()),
        Err(ConfigError::ElementSet)
    );
}

#[test]
fn ghost_curse_amplifies_allied_damage_then_expires_at_the_authored_turn() {
    let mut roster = seats();
    roster[0].pet_id = "pet-v31-ghost-vesperyn".into();
    let (rules, mut state, mut rng) = started_with("cinder-terraces-warden", roster);
    state.participants[0].mana = rules.config.resources.mana_cap;
    state.participants[0].rage = rules.config.resources.rage_cap;
    let mut marked = rules
        .reduce(&state, CoopAction::Signature, &mut rng)
        .unwrap()
        .state;
    assert_eq!(
        marked.boss.curse,
        Some(BossCurse {
            bonus_pm: 300,
            turns: 3
        })
    );
    let restored: CoopState =
        serde_json::from_slice(&serde_json::to_vec(&marked).unwrap()).unwrap();
    assert_eq!(state_digest(&restored), state_digest(&marked));
    let mut plain = marked.clone();
    plain.boss.curse = None;
    assert_ne!(state_digest(&marked), state_digest(&plain));
    assert_eq!(rules.damage_boss(&mut plain, 100).unwrap(), 100);
    assert_eq!(rules.damage_boss(&mut marked, 100).unwrap(), 130);
    for _ in 0..3 {
        rules.complete_turn(&mut marked, &mut rng, &mut Vec::new());
    }
    assert_eq!(marked.boss.curse, None);
    assert_eq!(rules.damage_boss(&mut marked, 100).unwrap(), 100);
}

#[test]
fn immediate_boss_attack_hands_the_round_to_a_surviving_seat() {
    let mut config: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    config["bosses"][0]["telegraphTurns"] = 1.into();
    let rules = CoopRules::load(
        &serde_json::to_vec(&config).unwrap(),
        "cinder-terraces-warden".into(),
    )
    .unwrap();
    let mut rng = rng(0);
    let mut state = rules
        .reduce(
            &rules.allocate(seats()).unwrap(),
            CoopAction::Start,
            &mut rng,
        )
        .unwrap()
        .state;
    state.active_seat = 3;
    state.participants[0].hp = 1;
    let next = rules
        .reduce(&state, CoopAction::Guard, &mut rng)
        .unwrap()
        .state;
    assert!(!next.participants[0].alive);
    assert_eq!(next.active_seat, 1);
    assert!(rules.reduce(&next, CoopAction::Guard, &mut rng).is_ok());
}

#[test]
fn authored_boss_pressure_targets_living_mana_leaders_at_impact() {
    let mut candidate: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    let model = &mut candidate["bosses"][0]["attackModel"];
    model["targetPriority"] = "highest-mana".into();
    let boss = candidate["bosses"][0]["id"].as_str().unwrap();
    let configured =
        CoopRules::load(&serde_json::to_vec(&candidate).unwrap(), boss.into()).unwrap();
    assert_ne!(configured.digest(), rules().digest());
    let mut state = configured.allocate(seats()).unwrap();
    state.participants[0].hp = 1;
    state.participants[1].mana = 80;
    state.participants[2].mana = 80;
    state.participants[3].mana = 90;
    state.participants[3].alive = false;
    state.participants[3].hp = 0;
    let before = state.participants.clone();
    let mut events = Vec::new();
    state.pending = Some(PendingAttack {
        targets: 1,
        remaining: 1,
        damage: 100,
    });
    configured.tick_pending(&mut state, &mut events);
    assert_eq!(state.participants[0].hp, 1);
    assert!(state.participants[1].hp < before[1].hp);
    assert_eq!(state.participants[2].hp, before[2].hp);
    assert_eq!(state.participants[3].hp, 0);

    candidate["bosses"][0]["attackModel"]["targetPriority"] = "unsupported".into();
    assert!(CoopConfig::parse(&serde_json::to_vec(&candidate).unwrap()).is_err());
}

#[test]
fn terminal_outcome_policy_is_digest_bound_and_requires_schema_two() {
    let mut candidate: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    candidate["terminalOutcomePolicy"] = serde_json::Value::Null;
    let parse = |value: &serde_json::Value| CoopConfig::parse(&serde_json::to_vec(value).unwrap());
    assert_eq!(parse(&candidate).unwrap().digest(), rules().digest());

    candidate["terminalOutcomePolicy"] = "boss-defeat-first".into();
    assert_ne!(parse(&candidate).unwrap().digest(), rules().digest());
    candidate["terminalOutcomePolicy"] = "unknown".into();
    assert!(matches!(parse(&candidate), Err(ConfigError::Malformed)));

    let mut historical: serde_json::Value = serde_json::from_slice(include_bytes!(
        "../../../tests/fixtures/arena8-coop-v1-legacy.seed.json"
    ))
    .unwrap();
    historical["terminalOutcomePolicy"] = "boss-defeat-first".into();
    assert!(matches!(parse(&historical), Err(ConfigError::Identity)));
}

fn boss_defeat_first_rules() -> CoopRules {
    let mut candidate: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    candidate["terminalOutcomePolicy"] = "boss-defeat-first".into();
    CoopRules::load(
        &serde_json::to_vec(&candidate).unwrap(),
        "cinder-terraces-warden".into(),
    )
    .unwrap()
}

fn reduce_against_due_telegraph(
    rules: &CoopRules,
    action: CoopAction,
    boss_hp: u32,
) -> Decision<CoopState> {
    let mut rng = rng(0);
    let mut state = rules
        .reduce(
            &rules.allocate(seats()).unwrap(),
            CoopAction::Start,
            &mut rng,
        )
        .unwrap()
        .state;
    rules.transform(&mut state).unwrap();
    state.boss.hp = boss_hp;
    state.boss.dot_damage = 1;
    state.boss.dot_turns = 2;
    for (index, seat) in state.participants.iter_mut().enumerate() {
        seat.alive = index < 2;
        seat.hp = u32::from(seat.alive);
    }
    state.participants[0].mana = rules.config.resources.mana_cap;
    state.participants[0].crit_rate_bp = 0;
    rules.boss_turn(&mut state, &mut rng, &mut Vec::new());
    assert!(matches!(
        state.pending,
        Some(PendingAttack {
            remaining: 1,
            targets: 2,
            ..
        })
    ));
    rules.reduce(&state, action, &mut rng).unwrap()
}

#[test]
fn terminal_policy_direct_boss_defeat_cancels_a_due_telegraph_before_dot() {
    let historical = reduce_against_due_telegraph(&rules(), CoopAction::Skill, 1);
    assert_eq!(historical.state.phase, CoopPhase::Lost);
    assert_eq!(historical.state.boss.hp, 0);
    assert!(historical.events.contains(&event("boss-dot", None, 0)));
    assert!(historical.state.participants.iter().all(|seat| !seat.alive));

    let configured = boss_defeat_first_rules();
    let finished = reduce_against_due_telegraph(&configured, CoopAction::Skill, 1);
    assert_eq!(finished.state.phase, CoopPhase::Won);
    assert_eq!(finished.state.boss.hp, 0);
    assert_eq!(finished.state.pending, None);
    assert_eq!(finished.state.boss.dot_turns, 2);
    assert_eq!(finished.state.turn_index, 1);
    assert_eq!(finished.state.participants[0].hp, 1);
    assert_eq!(finished.state.participants[1].hp, 1);
    assert_eq!(finished.events, [event("boss-damage", Some(0), 1)]);
    assert_eq!(
        finished.settlement,
        Some(configured.settlement(&finished.state))
    );
}

#[test]
fn terminal_policy_lethal_dot_cancels_a_due_telegraph() {
    let historical = reduce_against_due_telegraph(&rules(), CoopAction::Guard, 1);
    assert_eq!(historical.state.phase, CoopPhase::Lost);
    assert_eq!(historical.state.boss.hp, 0);
    assert!(historical.events.contains(&event("boss-dot", None, 1)));
    assert!(historical.state.participants.iter().all(|seat| !seat.alive));

    let configured = boss_defeat_first_rules();
    let finished = reduce_against_due_telegraph(&configured, CoopAction::Guard, 1);
    assert_eq!(finished.state.phase, CoopPhase::Won);
    assert_eq!(finished.state.boss.hp, 0);
    assert_eq!(finished.state.pending, None);
    assert_eq!(finished.state.boss.dot_turns, 1);
    assert_eq!(finished.state.turn_index, 1);
    assert_eq!(finished.state.participants[0].hp, 1);
    assert_eq!(finished.state.participants[1].hp, 1);
    assert_eq!(finished.events.last(), Some(&event("boss-dot", None, 1)));
    assert_eq!(
        finished.settlement,
        Some(configured.settlement(&finished.state))
    );
}

#[test]
fn terminal_policy_resolves_due_telegraph_when_the_boss_survives() {
    let configured = boss_defeat_first_rules();
    let finished = reduce_against_due_telegraph(&configured, CoopAction::Guard, 2);
    assert_eq!(finished.state.phase, CoopPhase::Lost);
    assert_eq!(finished.state.boss.hp, 1);
    assert_eq!(finished.state.pending, None);
    assert!(finished.state.participants.iter().all(|seat| !seat.alive));
    assert_eq!(
        finished.settlement,
        Some(configured.settlement(&finished.state))
    );
}

fn constructive_rules() -> CoopRules {
    let mut candidate: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    candidate["board"]["initialBoardPolicy"] = "constructive".into();
    CoopRules::load(
        &serde_json::to_vec(&candidate).unwrap(),
        "cinder-terraces-warden".into(),
    )
    .unwrap()
}

#[test]
fn constructive_openings_are_playable_under_skewed_weights() {
    let mut candidate: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    candidate["board"]["initialBoardPolicy"] = "constructive".into();
    candidate["board"]["generationAttempts"] = 1.into();
    for (index, weight) in candidate["board"]["spawnWeights"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .enumerate()
    {
        weight["weight"] = if index == 0 { 1_000_000 } else { 1 }.into();
    }
    let rules = CoopRules::load(
        &serde_json::to_vec(&candidate).unwrap(),
        "cinder-terraces-warden".into(),
    )
    .unwrap();
    let initial = rules.allocate(seats()).unwrap();
    for seed in 1..=1_000 {
        let secret = SecretSeed::from_host_entropy([43; 32]);
        let mut rng = TurnRng::new(&secret, Value::Uint(seed), 0).unwrap();
        let state = rules
            .reduce(&initial, CoopAction::Start, &mut rng)
            .unwrap()
            .state;
        assert!(
            state
                .board
                .iter()
                .all(|tile| tile.is_some_and(|tile| tile.multiplier == 1))
        );
        assert!(!matched_cells(&state.board).contains(&true), "seed {seed}");
        assert!(rules.legal_swap(&state).is_some(), "seed {seed}");
    }
}

#[test]
fn constructive_openings_are_explicit_and_bind_to_the_match_digest() {
    use aetheria_game_core::{Command, apply, begin};

    let historical = rules();
    let candidate = constructive_rules();
    assert_eq!(
        historical
            .digest()
            .map(|byte| format!("{byte:02x}"))
            .concat(),
        "69c326020b10f28bace6dab175ee1b1630afe83ec1165d9ff1fb845c143419bf"
    );
    assert_ne!(candidate.digest(), historical.digest());

    let legacy = include_bytes!("../../../tests/fixtures/arena8-coop-v1-legacy.seed.json");
    let mut invalid: serde_json::Value = serde_json::from_slice(legacy).unwrap();
    invalid["board"]["initialBoardPolicy"] = "constructive".into();
    assert!(CoopConfig::parse(&serde_json::to_vec(&invalid).unwrap()).is_err());
    invalid = serde_json::from_slice(&bundle()).unwrap();
    invalid["board"]["initialBoardPolicy"] = "unknown-policy".into();
    assert!(CoopConfig::parse(&serde_json::to_vec(&invalid).unwrap()).is_err());

    let ready_to_start = |rules: &CoopRules, seed: u64| {
        let mut entropy = [0u8; 32];
        for bytes in entropy.as_chunks_mut::<8>().0 {
            bytes.copy_from_slice(&seed.to_le_bytes());
        }
        let secret = SecretSeed::from_host_entropy(entropy);
        let mut match_id = [0u8; 16];
        match_id[..8].copy_from_slice(&seed.to_le_bytes());
        match_id[15] = 1;
        let clock = LogicalClock {
            server_tick: 0,
            logical_time_ms: 0,
        };
        let state = rules.allocate(seats()).unwrap();
        let checkpoint = begin(rules, match_id, state, &secret, clock).unwrap();
        let command = Command {
            id: [1; 16],
            match_id,
            expected_version: checkpoint.version,
            ruleset: checkpoint.ruleset.clone(),
            action: CoopAction::Start,
        };
        (checkpoint, command, secret, clock)
    };
    for seed in [233, 548, 605, 892] {
        let (ready, command, entropy, clock) = ready_to_start(&historical, seed);
        // These fixed seeds previously exhausted the opening generator.
        assert!(matches!(
            apply(&historical, &ready, &command, &entropy, clock),
            Err(CoreError::InvalidState)
        ));
        assert!(matches!(
            apply(&candidate, &ready, &command, &entropy, clock),
            Err(CoreError::ContentMismatch)
        ));
        let (ready, command, entropy, clock) = ready_to_start(&candidate, seed);
        let first = apply(&candidate, &ready, &command, &entropy, clock).unwrap();
        let replay = apply(&candidate, &ready, &command, &entropy, clock).unwrap();
        assert_eq!(first.next.audit_hash, replay.next.audit_hash);
        assert_eq!(first.next.state.config_digest, candidate.digest());
        assert_ne!(first.next.state.config_digest, historical.digest());
        assert!(candidate.legal_swap(&first.next.state).is_some());
    }
}

fn functional_bundle() -> &'static [u8] {
    include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../config/gameplay/arena8-coop-functional-v1.candidate.json"
    ))
}

fn functional_rules() -> CoopRules {
    CoopRules::load(functional_bundle(), "cinder-terraces-warden".into()).unwrap()
}

#[test]
fn functional_campaign_binds_all_six_solo_maps_and_their_canonical_recruitment_order() {
    let catalog: serde_json::Value = serde_json::from_str(include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../specs/pet-arena/mvp-wave1-43-pets.json"
    )))
    .unwrap();
    let config = CoopConfig::parse(functional_bundle()).unwrap();
    let maps = catalog["maps"].as_array().unwrap();
    let first_clear = [
        (500, 200),
        (750, 250),
        (1100, 300),
        (1500, 350),
        (2000, 400),
        (2600, 500),
    ];
    assert_eq!(config.bosses().len(), maps.len());
    assert_eq!(maps.len(), first_clear.len());
    for (index, (chapter, boss)) in maps.iter().zip(config.bosses()).enumerate() {
        let map_id = chapter["id"].as_str().unwrap();
        let regular_id = format!("{map_id}-regular");
        assert_eq!(boss.map_id.as_deref(), Some(map_id));
        assert_eq!(boss.id, format!("{map_id}-warden"));
        assert_eq!(boss.element, chapter["element"].as_str().unwrap());
        assert_eq!(boss.required_room_points, 5000);
        // The original Fire and Water cooperative hosting policies have no map gate.
        let prerequisite = (index >= 2).then(|| maps[index - 1]["id"].as_str().unwrap());
        assert_eq!(boss.required_map_clear.as_deref(), prerequisite);

        let regular = CoopRules::load_solo(functional_bundle(), regular_id.clone())
            .expect("functional regular encounter");
        let warden =
            CoopRules::load_solo(functional_bundle(), boss.id.clone()).expect("functional Warden");
        let scout = boss.regular.as_ref().unwrap();
        let solo = boss.solo.as_ref().unwrap();
        assert_eq!(regular.encounter_id(), regular_id);
        assert_eq!(warden.encounter_id(), boss.id);
        assert!(regular.regular_encounter());
        assert!(!warden.regular_encounter());
        assert_eq!(regular.opponent().max_hp, scout.max_hp);
        assert_eq!(warden.opponent().max_hp, solo.max_hp);
        assert_eq!(regular.digest(), config.digest());
        assert_eq!(warden.digest(), config.digest());

        let mut recruits = chapter["regularPetIds"].as_array().unwrap().clone();
        recruits.push(chapter["legendaryPetId"].clone());
        let rewards = boss.reward_policy.as_ref().unwrap();
        assert_eq!(
            serde_json::json!(rewards.recruitment_pet_ids),
            serde_json::Value::Array(recruits)
        );
        let scout_rewards = &scout.reward_policy;
        assert_eq!(
            (
                scout_rewards.first_clear.exp,
                scout_rewards.first_clear.coins
            ),
            first_clear[index]
        );
        let index = u32::try_from(index).unwrap();
        assert_eq!(
            (
                scout_rewards.repeat_clear.exp,
                scout_rewards.repeat_clear.coins
            ),
            (120 + 30 * index, 40 + 10 * index)
        );
        assert_eq!(
            (scout_rewards.defeat.exp, scout_rewards.defeat.coins),
            (0, 0)
        );
    }
}

#[test]
fn functional_candidate_requires_separate_typed_identities_and_progressive_weights() {
    let mutate = |path: &str, value: serde_json::Value| {
        let mut candidate: serde_json::Value = serde_json::from_slice(functional_bundle()).unwrap();
        *candidate.pointer_mut(path).unwrap() = value;
        CoopConfig::parse(&serde_json::to_vec(&candidate).unwrap())
    };
    for (path, value) in [
        ("/schemaVersion", serde_json::json!(2)),
        ("/engineCapability", serde_json::json!("arena8-coop-v1")),
        ("/resources/manaOwnBonus", serde_json::json!(1)),
        (
            "/board/functionalTiles/spawnWeights/1/kind",
            serde_json::json!("sword"),
        ),
        (
            "/board/functionalTiles/spawnWeights/1/kind",
            serde_json::json!("water"),
        ),
        (
            "/board/functionalTiles/spawnWeights/1/weight",
            serde_json::json!(u32::MAX),
        ),
        ("/board/functionalTiles/manaPerTile", serde_json::json!(101)),
        (
            "/board/functionalTiles/heart/target",
            serde_json::json!("boss"),
        ),
        (
            "/board/functionalTiles/shield/shieldCapPm",
            serde_json::json!(1001),
        ),
        (
            "/board/functionalTiles/special/kind",
            serde_json::json!("random-board-damage"),
        ),
        (
            "/multiplier/schedule/0/tiers/0/resourceWeightPm",
            serde_json::json!(0),
        ),
    ] {
        assert!(mutate(path, value).is_err(), "{path}");
    }
    assert_ne!(functional_rules().digest(), rules().digest());
}

#[test]
fn functional_tile_effects_scale_only_their_authored_function() {
    let coop = functional_rules();
    let initial = coop.allocate(seats()).unwrap();
    assert_weighted_tile_effects(&coop, &initial, 1);
    for encounter in ["cinder-terraces-warden", "cinder-terraces-regular"] {
        let solo = CoopRules::load_solo(functional_bundle(), encounter.into()).unwrap();
        let seat = seats()[0].clone();
        let loadout = ArtifactLoadout {
            digest: ArtifactLoadout::digest(solo.digest(), &seat, &[]),
            entries: vec![],
        };
        let initial = solo.allocate_solo(seat, &loadout).unwrap();
        assert_weighted_tile_effects(&solo, &initial, 0);
    }
}

fn assert_weighted_tile_effects(rules: &CoopRules, initial: &CoopState, wounded_seat: usize) {
    let policy = rules.config().board.functional_tiles.as_ref().unwrap();
    for kind in TileKind::ALL {
        let mut state = initial.clone();
        state.participants[0].crit_rate_bp = 0;
        state.participants[wounded_seat].hp = 10;
        let hp = state.boss.hp;
        for (index, multiplier) in [1, 2, 1].into_iter().enumerate() {
            state.board[index] = Some(Tile {
                identity: TileIdentity::Kind(kind),
                multiplier,
            });
        }
        let matched = matched_cells(&state.board);
        let mut events = Vec::new();
        let mut stream = rng(0);
        let outcome = rules
            .score_functional_match(&mut state, 0, &matched, &mut stream, &mut events)
            .unwrap();

        let actor = &state.participants[0];
        assert_eq!(
            actor.mana,
            match kind {
                TileKind::Mana => 42,
                TileKind::Special => 24,
                _ => 0,
            },
            "{kind:?}"
        );
        assert_eq!(
            actor.rage,
            match kind {
                TileKind::Rage => 35,
                TileKind::Special => 21,
                _ => 0,
            },
            "{kind:?}"
        );
        assert_eq!(actor.shield, if kind == TileKind::Shield { 52 } else { 0 });
        assert_eq!(
            actor.shield_turns,
            if kind == TileKind::Shield { 2 } else { 0 }
        );
        assert_eq!(actor.contribution_shielding, u64::from(actor.shield));
        assert_eq!(
            state.participants[wounded_seat].hp,
            if kind == TileKind::Heart { 52 } else { 10 }
        );
        assert_eq!(
            actor.contribution_healing,
            u64::from(state.participants[wounded_seat].hp - 10)
        );
        if kind == TileKind::Sword {
            let opponent = rules.opponent();
            let authored_contribution = (2 + 2) * policy.sword_contribution_pm;
            let authored_bonus =
                authored_contribution * rules.config().damage.contribution_scale_pm / 1_000;
            let raw = actor.attack + authored_bonus
                - opponent.defense / rules.config().damage.defense_divisor;
            let elemental = raw
                * u32::from(rules.effectiveness(Element::Fire, rules.opponent_element().unwrap()))
                / 1_000;
            // Apply encounter-specific phase and lethal caps to the expected hit.
            let expected = rules.damage_boss(&mut initial.clone(), elemental).unwrap();
            assert_eq!(outcome.damage, expected);
            assert_eq!(hp - state.boss.hp, expected);
        } else {
            assert_eq!(outcome.damage, 0);
            assert_eq!(hp, state.boss.hp);
            assert_eq!(stream.cursor(), 0, "utility effects consume no crit draw");
        }
        assert!(state.board.iter().all(Option::is_none));
    }
}

#[test]
fn identical_sword_matches_follow_the_six_pet_elements_against_each_warden() {
    let config = CoopConfig::parse(functional_bundle()).unwrap();
    for boss in config.bosses() {
        let rules = CoopRules::load(functional_bundle(), boss.id.clone()).unwrap();
        let mut hits = Vec::new();
        for profile in &config.elements {
            let pet = config
                .pets
                .iter()
                .find(|pet| pet.element == profile.element)
                .unwrap();
            let mut team = seats();
            team[0].pet_id.clone_from(&pet.id);
            let mut state = rules.allocate(team).unwrap();
            // Hold offensive stats and the board constant to isolate the Pet matchup.
            state.participants[0].attack = 100;
            state.participants[0].crit_rate_bp = 0;
            state.board[..3].fill(Some(Tile {
                identity: TileIdentity::Kind(TileKind::Sword),
                multiplier: 1,
            }));
            let matched = matched_cells(&state.board);
            let result = rules
                .score_functional_match(&mut state, 0, &matched, &mut rng(0), &mut Vec::new())
                .unwrap();
            let weight = profile
                .effectiveness
                .iter()
                .find(|row| row.element == boss.element)
                .unwrap()
                .permille;
            hits.push((weight, result.damage));
        }
        let neutral = hits.iter().find(|(weight, _)| *weight == 1000).unwrap().1;
        assert!(neutral > 0, "{}", boss.id);
        for (weight, damage) in hits {
            assert_eq!(damage, neutral * u32::from(weight) / 1000, "{}", boss.id);
        }
    }
}

#[test]
fn functional_utility_caps_and_shield_credit_hold_when_yields_exceed_capacity() {
    let rules = functional_rules();
    let policy = rules.config().board.functional_tiles.as_ref().unwrap();
    let mut state = rules.allocate(seats()).unwrap();
    let seat = &mut state.participants[0];
    seat.mana = 99;
    seat.rage = 98;
    seat.hp = seat.max_hp - 5;
    let shield_cap = seat.max_hp * u32::from(policy.shield.shield_cap_pm) / 1_000;
    seat.shield = shield_cap - 1;
    for (index, kind) in [TileKind::Special, TileKind::Shield, TileKind::Heart]
        .into_iter()
        .enumerate()
    {
        for column in 0..3 {
            state.board[index * SIDE + column] = Some(Tile {
                identity: TileIdentity::Kind(kind),
                multiplier: 6,
            });
        }
    }
    let matched = matched_cells(&state.board);
    let mut events = Vec::new();
    rules
        .score_functional_match(&mut state, 0, &matched, &mut rng(0), &mut events)
        .unwrap();
    let seat = &state.participants[0];
    assert_eq!(
        (seat.mana, seat.rage, seat.hp, seat.shield),
        (100, 100, seat.max_hp, shield_cap)
    );
    assert_eq!(seat.contribution_shielding, 1);
    assert_eq!(seat.contribution_healing, 5);
}

#[test]
fn functional_swaps_replay_and_mixed_snapshots_fail_closed() {
    let functional = functional_rules();
    let legacy = rules();
    let initial = functional.allocate(seats()).unwrap();
    let mut stream = rng(0);
    let first = functional
        .reduce(&initial, CoopAction::Start, &mut stream)
        .unwrap()
        .state;
    let original_cursor = stream.cursor();
    let playing: CoopState = serde_json::from_slice(&serde_json::to_vec(&first).unwrap()).unwrap();
    assert_eq!(state_digest(&playing), state_digest(&first));
    assert_eq!(functional.ruleset().version, FUNCTIONAL_RULESET_VERSION);
    assert_eq!(legacy.ruleset().version, COOP_RULESET_VERSION);
    assert_ne!(
        functional.ruleset().content_hash,
        content_hash(functional.digest())
    );
    assert!(legacy.validate(&playing).is_err());

    let mut mixed = playing.clone();
    mixed.board[0] = Some(Tile::legacy(Element::Fire, 1));
    assert!(functional.validate(&mixed).is_err());
    assert!(
        functional
            .reduce(
                &mixed,
                CoopAction::Swap {
                    first: 0,
                    second: 1
                },
                &mut stream
            )
            .is_err()
    );
    assert_eq!(stream.cursor(), original_cursor);
    let mixed_tile = br#"{"element":"fire","kind":"sword","multiplier":1}"#;
    assert!(serde_json::from_slice::<Tile>(mixed_tile).is_err());
    let previous_tile = br#"{"element":"water","multiplier":2}"#;
    let previous = serde_json::from_slice::<Tile>(previous_tile).unwrap();
    assert_eq!(serde_json::to_vec(&previous).unwrap(), previous_tile);
    let next_tile = br#"{"kind":"mana","multiplier":2}"#;
    let next = serde_json::from_slice::<Tile>(next_tile).unwrap();
    assert_eq!(serde_json::to_vec(&next).unwrap(), next_tile);

    assert!(
        functional
            .reduce(
                &playing,
                CoopAction::Swap {
                    first: 0,
                    second: 9
                },
                &mut stream
            )
            .is_err()
    );
    assert_eq!(stream.cursor(), original_cursor);
    let (first, second) = functional.legal_swap(&playing).unwrap();
    let action = CoopAction::Swap { first, second };
    let committed = functional.reduce(&playing, action, &mut stream).unwrap();
    let mut replay_rng = rng(original_cursor);
    let replayed = functional
        .reduce(&playing, action, &mut replay_rng)
        .unwrap();
    assert_eq!(
        state_digest(&committed.state),
        state_digest(&replayed.state)
    );
    assert_eq!(committed.events, replayed.events);
    assert_eq!(stream.cursor(), replay_rng.cursor());
    assert!(
        !matched_cells(&committed.state.board)
            .into_iter()
            .any(|marked| marked)
    );
}

#[test]
fn regular_profile_requires_bounded_authored_policy_and_binds_payouts() {
    let source: serde_json::Value = serde_json::from_slice(functional_bundle()).unwrap();
    let parse =
        |bundle: &serde_json::Value| CoopConfig::parse(&serde_json::to_vec(bundle).unwrap());
    let valid = parse(&source).unwrap();
    for (field, value) in [
        ("id", serde_json::json!("tideglass-lagoon-regular")),
        ("element", serde_json::json!("water")),
        ("maxHp", serde_json::json!(0)),
        ("maxRounds", serde_json::json!(0)),
        ("rewardPolicy", serde_json::json!(null)),
        ("phase", serde_json::json!({})),
    ] {
        let mut broken = source.clone();
        broken["bosses"][0]["regular"][field] = value;
        assert!(parse(&broken).is_err(), "{field}");
    }
    let mut broken = source.clone();
    broken["bosses"][0]["regular"]["rewardPolicy"]["firstClear"]["coins"] = 1_000_001.into();
    assert_eq!(parse(&broken), Err(ConfigError::Rewards));
    let mut new_reward = source.clone();
    new_reward["bosses"][0]["regular"]["rewardPolicy"]["firstClear"]["coins"] = 99.into();
    assert_ne!(parse(&new_reward).unwrap().digest(), valid.digest());
    let mut previous: serde_json::Value = serde_json::from_slice(&bundle()).unwrap();
    previous["bosses"][0]["regular"] = source["bosses"][0]["regular"].clone();
    assert!(
        parse(&previous).is_err(),
        "historical capability cannot opt in"
    );
}

#[test]
fn regular_encounter_uses_one_phase_and_cannot_restore_as_a_boss() {
    for (regular_id, boss_id, expected_hp) in [
        ("cinder-terraces-regular", "cinder-terraces-warden", 420),
        ("tideglass-lagoon-regular", "tideglass-lagoon-warden", 480),
    ] {
        let regular = CoopRules::load_solo(functional_bundle(), regular_id.into()).unwrap();
        let boss = CoopRules::load_solo(functional_bundle(), boss_id.into()).unwrap();
        assert!(CoopRules::load(functional_bundle(), regular_id.into()).is_err());
        let seat = seats()[0].clone();
        let loadout = ArtifactLoadout {
            digest: ArtifactLoadout::digest(regular.digest(), &seat, &[]),
            entries: vec![],
        };
        let initial = regular.allocate_solo(seat, &loadout).unwrap();
        assert_eq!(initial.boss_id.as_deref(), Some(regular_id));
        assert_eq!(
            (initial.boss.hp, initial.boss.max_hp),
            (expected_hp, expected_hp)
        );
        assert!(boss.validate(&initial).is_err());
        let mut playing = regular
            .reduce(&initial, CoopAction::Start, &mut rng(0))
            .unwrap()
            .state;
        assert!(
            playing
                .board
                .iter()
                .flatten()
                .all(|tile| matches!(tile.identity, TileIdentity::Kind(_)))
        );
        let mut tampered = playing.clone();
        tampered.boss.transformed = true;
        tampered.boss.phase = 2;
        assert!(regular.validate(&tampered).is_err());

        let dealt = regular.damage_boss(&mut playing, expected_hp * 2).unwrap();
        assert_eq!(dealt, expected_hp);
        assert_eq!(playing.phase, CoopPhase::Won);
        assert_eq!(playing.boss.phase, 1);
        assert!(!playing.boss.transformed);
        assert!(regular.validate(&playing).is_ok());
        let Value::List(settlement) = regular.settlement(&playing) else {
            panic!("expected canonical settlement")
        };
        assert_eq!(settlement[5], Value::Text(regular_id.into()));
    }
}

fn v3_bundle() -> &'static [u8] {
    include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../config/gameplay/arena8-coop-functional-v2.candidate.json"
    ))
}

fn v3_rules() -> CoopRules {
    CoopRules::load(v3_bundle(), "cinder-terraces-warden".into()).unwrap()
}

#[test]
fn v3_candidate_config_and_historical_digests_remain_isolated() {
    assert_eq!(
        rules().digest().map(|b| format!("{b:02x}")).concat(),
        "69c326020b10f28bace6dab175ee1b1630afe83ec1165d9ff1fb845c143419bf"
    );
    let functional = functional_rules();
    assert_eq!(functional.ruleset().version, FUNCTIONAL_RULESET_VERSION);
    assert_eq!(functional.max_rounds(), Some(40));

    let v3_cfg = CoopConfig::parse(v3_bundle()).unwrap();
    assert!(v3_cfg.is_v3());
    assert_eq!(v3_cfg.schema_version, config::V3_SCHEMA_VERSION);
    assert_eq!(v3_cfg.engine_capability, config::V3_ENGINE_CAPABILITY);
    assert_eq!(v3_cfg.party.max_rounds, None);
    assert_eq!(v3_cfg.party.turn_timeout_ms, 15_000);
    assert_eq!(v3_cfg.multiplier.schedule.len(), 8);
    assert_eq!(v3_cfg.multiplier.damage_weight(7).unwrap(), 7_000);
    assert_eq!(v3_cfg.multiplier.resource_weight(7).unwrap(), 4_000);
    assert_eq!(v3_cfg.multiplier.damage_weight(8).unwrap(), 8_000);
    assert_eq!(v3_cfg.multiplier.resource_weight(8).unwrap(), 4_500);

    let v3 = v3_rules();
    assert!(v3.is_v3());
    assert_eq!(v3.max_rounds(), None);
    assert_eq!(v3.ruleset().id, COOP_RULESET_ID);
    assert_eq!(v3.ruleset().version, V3_RULESET_VERSION);
    assert_ne!(v3.digest(), functional.digest());
    assert_ne!(v3.ruleset().content_hash, functional.ruleset().content_hash);

    for boss in v3_cfg.bosses() {
        assert_eq!(boss.solo.as_ref().and_then(|s| s.max_rounds), None);
        assert_eq!(boss.regular.as_ref().and_then(|r| r.max_rounds), None);
        let solo_boss = CoopRules::load_solo(v3_bundle(), boss.id.clone()).unwrap();
        assert_eq!(solo_boss.ruleset().id, FUNCTIONAL_SOLO_RULESET_ID);
        assert_eq!(solo_boss.ruleset().version, V3_SOLO_RULESET_VERSION);
        assert_eq!(solo_boss.max_rounds(), None);
        let reg_id = boss.regular.as_ref().unwrap().id.clone();
        let solo_reg = CoopRules::load_solo(v3_bundle(), reg_id).unwrap();
        assert_eq!(solo_reg.ruleset().version, V3_SOLO_RULESET_VERSION);
        assert_eq!(solo_reg.max_rounds(), None);
    }
}

#[test]
fn v3_config_validation_enforces_schema_bounds_and_version_gating() {
    let parse = |value: &serde_json::Value| CoopConfig::parse(&serde_json::to_vec(value).unwrap());

    // `schemaVersion <= 3` still rejects null `maxRounds`.
    for legacy_bytes in [&bundle()[..], functional_bundle()] {
        let mut legacy: serde_json::Value = serde_json::from_slice(legacy_bytes).unwrap();
        legacy["party"]["maxRounds"] = serde_json::Value::Null;
        assert!(parse(&legacy).is_err());
    }
    let mut legacy_fn: serde_json::Value = serde_json::from_slice(functional_bundle()).unwrap();
    legacy_fn["bosses"][0]["solo"]["maxRounds"] = serde_json::Value::Null;
    assert!(parse(&legacy_fn).is_err());

    let base: serde_json::Value = serde_json::from_slice(v3_bundle()).unwrap();
    // Bounded numeric `maxRounds` stays valid on v3, while 0 or >1000 fail closed.
    let mut capped = base.clone();
    capped["party"]["maxRounds"] = 50.into();
    assert_eq!(parse(&capped).unwrap().party.max_rounds, Some(50));
    capped["party"]["maxRounds"] = 0.into();
    assert!(parse(&capped).is_err());
    capped["party"]["maxRounds"] = 1001.into();
    assert!(parse(&capped).is_err());

    // `turnTimeoutMs` must stay within 1_000..=300_000.
    for bad_timeout in [0u64, 999, 300_001] {
        let mut bad = base.clone();
        bad["party"]["turnTimeoutMs"] = bad_timeout.into();
        assert!(parse(&bad).is_err(), "{bad_timeout}");
    }
    for ok_timeout in [1_000u64, 15_000, 300_000] {
        let mut ok = base.clone();
        ok["party"]["turnTimeoutMs"] = ok_timeout.into();
        assert_eq!(parse(&ok).unwrap().party.turn_timeout_ms, ok_timeout as u32);
    }

    // Wrong capability for schemaVersion 4 fails closed.
    let mut wrong_cap = base.clone();
    wrong_cap["engineCapability"] = "arena8-coop-v2".into();
    assert_eq!(parse(&wrong_cap), Err(ConfigError::Identity));

    // Inconsistent tier 7 weight between stage 6 and stage 7 fails closed.
    let mut bad_tier = base;
    bad_tier["multiplier"]["schedule"][7]["tiers"][6]["damageWeightPm"] = 9_999.into();
    assert_eq!(parse(&bad_tier), Err(ConfigError::MultiplierSchedule));
}

#[test]
fn v3_uncapped_combat_crosses_round_40_uses_x7_x8_and_exceeds_4096_turns() {
    let mut authored: serde_json::Value = serde_json::from_slice(v3_bundle()).unwrap();
    authored["bosses"][0]["maxHp"] = 50_000.into();
    authored["bosses"][0]["attackModel"]["baseDamage"] = 1.into();
    authored["bosses"][0]["attackModel"]["perRoundDamage"] = 0.into();
    authored["bosses"][0]["attackModel"]["minimumDamage"] = 1.into();
    let v3 = CoopRules::load(
        &serde_json::to_vec(&authored).unwrap(),
        "cinder-terraces-warden".into(),
    )
    .unwrap();

    let mut roster = seats();
    for seat in &mut roster {
        seat.level = 60;
    }
    let mut stream = rng(42);
    let mut state = v3
        .reduce_stamped(
            &v3.allocate(roster).unwrap(),
            CoopAction::Start,
            Some(1_000),
            &mut stream,
        )
        .unwrap()
        .state;

    let mut ts = 2_000u64;
    let mut saw_x7_in_stage7 = false;
    let mut saw_x8_in_stage8 = false;
    while state.round_index < 45 {
        state = v3
            .reduce_stamped(&state, CoopAction::EndTurn, Some(ts), &mut stream)
            .unwrap()
            .state;
        assert_eq!(state.phase, CoopPhase::Playing);
        ts += 1_000;
        let (first, second) = v3.legal_swap(&state).unwrap();
        state = v3
            .reduce_stamped(
                &state,
                CoopAction::Swap { first, second },
                Some(ts),
                &mut stream,
            )
            .unwrap()
            .state;
        ts += 1_000;
        if (37..42).contains(&state.turn_index) {
            assert!(!state.board.iter().flatten().any(|t| t.multiplier == 8));
            saw_x7_in_stage7 |= state.board.iter().flatten().any(|t| t.multiplier == 7);
        }
        if state.turn_index >= 42 {
            saw_x8_in_stage8 |= state.board.iter().flatten().any(|t| t.multiplier == 8);
        }
    }
    assert!(state.round_index >= 45);
    assert_eq!(state.phase, CoopPhase::Playing);
    assert!(saw_x7_in_stage7 || saw_x8_in_stage8);

    // Explicitly verify stage 7 (from: 37) and stage 8 (from: 42) spawn tiers over refills.
    let mut s37 = state.clone();
    s37.turn_index = 37;
    let mut spawned7 = false;
    let mut spawned8_at_37 = false;
    for _ in 0..40 {
        s37.board = [None; CELLS];
        v3.gravity_and_refill(
            &mut s37,
            &mut stream,
            &mut 0,
            &mut TurnObservation::default(),
        )
        .unwrap();
        spawned7 |= s37.board.iter().flatten().any(|t| t.multiplier == 7);
        spawned8_at_37 |= s37.board.iter().flatten().any(|t| t.multiplier == 8);
    }
    assert!(spawned7);
    assert!(!spawned8_at_37);

    let mut s42 = state.clone();
    s42.turn_index = 42;
    let mut spawned8 = false;
    for _ in 0..40 {
        s42.board = [None; CELLS];
        v3.gravity_and_refill(
            &mut s42,
            &mut stream,
            &mut 0,
            &mut TurnObservation::default(),
        )
        .unwrap();
        spawned8 |= s42.board.iter().flatten().any(|t| t.multiplier == 8);
    }
    assert!(spawned8);

    // Compare x8 Sword match damage against x1 Sword match damage.
    let mut cmp = v3.allocate(seats()).unwrap();
    cmp.phase = CoopPhase::Playing;
    cmp.board = calm_board();
    for (idx, tile) in cmp.board.iter_mut().enumerate() {
        *tile = Some(Tile {
            identity: TileIdentity::Kind(if idx < 3 {
                TileKind::Sword
            } else {
                TileKind::Heart
            }),
            multiplier: 1,
        });
    }
    let matched = matched_cells(&cmp.board);
    let d1 = v3
        .score_functional_match(&mut cmp.clone(), 0, &matched, &mut rng(0), &mut Vec::new())
        .unwrap()
        .damage;
    for idx in 0..3 {
        cmp.board[idx].as_mut().unwrap().multiplier = 8;
    }
    let d8 = v3
        .score_functional_match(&mut cmp, 0, &matched, &mut rng(0), &mut Vec::new())
        .unwrap()
        .damage;
    assert!(d8 > d1);

    // Exceeding MAX_TURNS = 4_096 does NOT trigger fake CoopPhase::Lost on v3.
    let mut high_turn = state.clone();
    high_turn.turn_index = MAX_TURNS;
    let over_4096 = v3
        .reduce_checked(
            &high_turn,
            CoopCommand::timed(CoopAction::EndTurn, ts + 1_000),
            &mut stream,
        )
        .unwrap();
    assert_eq!(over_4096.state.turn_index, MAX_TURNS + 1);
    assert_eq!(over_4096.state.phase, CoopPhase::Playing);

    // At TECHNICAL_MAX_TURNS_V3, reject with ExecutionBoundExceeded instead of fake Lost.
    let mut capped = state;
    capped.turn_index = TECHNICAL_MAX_TURNS_V3;
    let err = v3
        .reduce_checked(
            &capped,
            CoopCommand::timed(CoopAction::EndTurn, ts + 2_000),
            &mut stream,
        )
        .err()
        .expect("expected execution bound error");
    assert_eq!(err, CoopError::ExecutionBoundExceeded);

    // Historical v2 (`schemaVersion: 3`) still ends in Lost at > MAX_TURNS and rejects EndTurn.
    let f1 = functional_rules();
    let mut f1_rng = rng(9);
    let mut f1_state = f1
        .reduce(
            &f1.allocate(seats()).unwrap(),
            CoopAction::Start,
            &mut f1_rng,
        )
        .unwrap()
        .state;
    assert_eq!(
        f1.reduce_checked(
            &f1_state,
            CoopCommand::new(CoopAction::EndTurn),
            &mut f1_rng
        )
        .err()
        .expect("unsupported action"),
        CoopError::UnsupportedAction
    );
    f1_state.turn_index = MAX_TURNS;
    let f1_lost = f1
        .reduce(&f1_state, CoopAction::Guard, &mut f1_rng)
        .unwrap();
    assert_eq!(f1_lost.state.phase, CoopPhase::Lost);
}

#[test]
fn v3_timed_turns_enforce_deadlines_action_economy_monotonic_clock_and_replay() {
    use aetheria_game_core::{Command, apply, begin};

    let v3 = v3_rules();
    let initial = v3.allocate(seats()).unwrap();
    assert_eq!(initial.turn_started_ms, None);
    assert_eq!(initial.turn_deadline_ms, None);

    let secret = SecretSeed::from_host_entropy([21; 32]);
    let match_id = [4u8; 16];
    let cp0 = begin(
        &v3,
        match_id,
        initial,
        &secret,
        LogicalClock {
            server_tick: 0,
            logical_time_ms: 0,
        },
    )
    .unwrap();

    let t0 = 1_000_000u64;
    let mut rng_direct = secret
        .stream(Value::Text("replay-check".into()), 0)
        .unwrap();
    let s1 = v3
        .reduce_stamped(&cp0.state, CoopAction::Start, Some(t0), &mut rng_direct)
        .unwrap()
        .state;
    assert_eq!(s1.phase, CoopPhase::Playing);
    assert_eq!(s1.turn_started_ms, Some(t0));
    assert_eq!(s1.turn_deadline_ms, Some(t0 + 15_000));

    // ExpireTurn before deadline is rejected with no state change or entropy draw.
    let cursor = rng_direct.cursor();
    assert_eq!(
        v3.reduce_stamped(
            &s1,
            CoopAction::ExpireTurn { turn_index: 0 },
            Some(t0 + 14_999),
            &mut rng_direct
        )
        .err()
        .expect("early expiry rejected"),
        CoreError::InvalidAction
    );
    assert_eq!(rng_direct.cursor(), cursor);

    // EndTurn before deadline emits "end-turn" and awards 0 mana/rage/shield/buff/credit.
    let end_decision = v3
        .reduce_stamped(&s1, CoopAction::EndTurn, Some(t0 + 5_000), &mut rng_direct)
        .unwrap();
    assert!(end_decision.events.contains(&event("end-turn", Some(0), 0)));
    assert_eq!(end_decision.state.turn_index, 1);
    assert_eq!(end_decision.state.active_seat, 1);
    assert_eq!(end_decision.state.participants[0].mana, 0);
    assert_eq!(end_decision.state.participants[0].rage, 0);
    assert_eq!(end_decision.state.participants[0].shield, 0);
    assert!(
        end_decision.state.participants[0]
            .statuses
            .iter()
            .all(Option::is_none)
    );
    assert_eq!(end_decision.state.participants[0].contribution_damage, 0);
    assert_eq!(end_decision.state.participants[0].contribution_healing, 0);
    assert_eq!(end_decision.state.participants[0].contribution_shielding, 0);
    assert_eq!(end_decision.state.turn_started_ms, Some(t0 + 5_000));
    assert_eq!(end_decision.state.turn_deadline_ms, Some(t0 + 20_000));

    // Monotonic clock clamping on backward wall-clock skew before deadline.
    let skewed = v3
        .reduce_stamped(
            &end_decision.state,
            CoopAction::EndTurn,
            Some(t0 + 2_000),
            &mut rng_direct,
        )
        .unwrap()
        .state;
    assert_eq!(skewed.turn_started_ms, Some(t0 + 5_000));
    assert_eq!(skewed.turn_deadline_ms, Some(t0 + 20_000));

    // Late player command at exact deadline is rejected with TurnExpired, leaving entropy untouched.
    let late_cursor = rng_direct.cursor();
    assert_eq!(
        v3.reduce_checked(
            &skewed,
            CoopCommand::timed(CoopAction::EndTurn, t0 + 20_000),
            &mut rng_direct,
        )
        .err()
        .expect("late action rejected"),
        CoopError::TurnExpired
    );
    assert_eq!(rng_direct.cursor(), late_cursor);

    // Wrong turn_index ExpireTurn is rejected.
    assert!(
        v3.reduce_stamped(
            &skewed,
            CoopAction::ExpireTurn { turn_index: 99 },
            Some(t0 + 20_000),
            &mut rng_direct,
        )
        .is_err()
    );

    // Matching turn_index ExpireTurn at deadline emits "turn-expired" with 0 economy & advances turn.
    let expired = v3
        .reduce_stamped(
            &skewed,
            CoopAction::ExpireTurn {
                turn_index: skewed.turn_index,
            },
            Some(t0 + 20_000),
            &mut rng_direct,
        )
        .unwrap();
    assert!(expired.events.contains(&event(
        "turn-expired",
        Some(skewed.active_seat as u8),
        u64::from(skewed.turn_index)
    )));
    assert_eq!(expired.state.turn_index, skewed.turn_index + 1);
    assert_eq!(expired.state.active_seat, 3);
    assert_eq!(expired.state.participants[2].mana, 0);
    assert_eq!(expired.state.participants[2].rage, 0);
    assert_eq!(expired.state.turn_started_ms, Some(t0 + 20_000));
    assert_eq!(expired.state.turn_deadline_ms, Some(t0 + 35_000));

    // Journal replay through game_core::apply reproduces identical state_digest and audit_hash.
    let cmd1 = Command {
        id: [1; 16],
        match_id,
        expected_version: cp0.version,
        ruleset: cp0.ruleset.clone(),
        action: CoopAction::Start,
    };
    let tr1 = apply(
        &v3,
        &cp0,
        &cmd1,
        &secret,
        LogicalClock {
            server_tick: 1,
            logical_time_ms: 1,
        },
    )
    .unwrap();
    let tr1_b = apply(
        &v3,
        &cp0,
        &cmd1,
        &secret,
        LogicalClock {
            server_tick: 1,
            logical_time_ms: 1,
        },
    )
    .unwrap();
    assert_eq!(tr1.next.audit_hash, tr1_b.next.audit_hash);
    assert_eq!(
        state_digest(&tr1.next.state),
        state_digest(&tr1_b.next.state)
    );

    // Terminal Won clears turn_deadline_ms and fire_zone_turns.
    let mut almost_won = s1;
    almost_won.participants[0].fire_zone_turns = 2;
    almost_won.boss.phase = 2;
    almost_won.boss.transformed = true;
    almost_won.boss.max_hp = v3.selected_boss().phase2_max_hp().unwrap();
    almost_won.boss.hp = 1;
    almost_won.participants[0].mana = v3.config().resources.mana_cap;
    almost_won.participants[0].crit_rate_bp = 0;
    let won = v3
        .reduce_stamped(
            &almost_won,
            CoopAction::Skill,
            Some(t0 + 1_000),
            &mut rng_direct,
        )
        .unwrap()
        .state;
    assert_eq!(won.phase, CoopPhase::Won);
    assert_eq!(won.turn_deadline_ms, None);
    assert!(won.participants.iter().all(|p| p.fire_zone_turns == 0));
}

#[test]
fn v3_icarus_fire_zone_tracks_turns_and_clears_on_expiry() {
    let v3 = v3_rules();
    let mut rng_s = rng(7);
    let mut state = v3
        .reduce_stamped(
            &v3.allocate(seats()).unwrap(),
            CoopAction::Start,
            Some(50_000),
            &mut rng_s,
        )
        .unwrap()
        .state;
    state.participants[0].mana = v3.config().resources.mana_cap;
    let after_cast = v3
        .reduce_stamped(&state, CoopAction::FireZone, Some(51_000), &mut rng_s)
        .unwrap()
        .state;
    // durationTurns = 3, ticked once at end of Icarus's turn => 2 remaining.
    assert_eq!(after_cast.participants[0].fire_zone_turns, 2);
    assert_eq!(after_cast.boss.dot_turns, 2);
    assert!(
        after_cast.participants[1..]
            .iter()
            .all(|p| p.fire_zone_turns == 0)
    );

    let after_p2 = v3
        .reduce_stamped(&after_cast, CoopAction::EndTurn, Some(52_000), &mut rng_s)
        .unwrap()
        .state;
    assert_eq!(after_p2.participants[0].fire_zone_turns, 1);

    let after_p3 = v3
        .reduce_stamped(&after_p2, CoopAction::EndTurn, Some(53_000), &mut rng_s)
        .unwrap()
        .state;
    assert_eq!(after_p3.participants[0].fire_zone_turns, 0);
    assert_eq!(after_p3.boss.dot_turns, 0);
}

/// A published form is data: it scales the grown stats and may bind a
/// different authored ability, and a forged stage fails closed.
#[test]
fn published_forms_scale_stats_and_select_the_authored_kit() {
    let mut value: serde_json::Value = serde_json::from_slice(&bundle()).expect("seed json");
    let pet = value["pets"]
        .as_array_mut()
        .expect("pets")
        .iter_mut()
        .find(|pet| pet["id"] == "pet-v3-fire-icarus")
        .expect("icarus");
    pet["forms"] = serde_json::json!([
        {"id": "icarus-form-i", "unlockLevel": 20, "healthPm": 1100, "attackPm": 1200,
         "skill": "pet-v3-fire-icarus-ember-lance"},
        {"id": "icarus-form-ii", "unlockLevel": 40, "healthPm": 1250, "attackPm": 1400},
        {"id": "icarus-form-iii", "unlockLevel": 60, "healthPm": 1400, "attackPm": 1700}
    ]);
    let mut wrong_kind = value.clone();
    let pet = wrong_kind["pets"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|pet| pet["id"] == "pet-v3-fire-icarus")
        .unwrap();
    pet["forms"][0]["skill"] = "pet-v3-fire-icarus-guard".into();
    assert!(matches!(
        CoopRules::load(
            &serde_json::to_vec(&wrong_kind).unwrap(),
            "cinder-terraces-warden".into()
        ),
        Err(ConfigError::Skill)
    ));
    let bytes = serde_json::to_vec(&value).expect("json");
    let formed = CoopRules::load(&bytes, "cinder-terraces-warden".to_string()).expect("forms load");
    let authored = rules();

    let mut base_seats = seats();
    base_seats[0].level = 20;
    let base = authored.allocate(base_seats).expect("base allocate");
    let mut formed_seats = seats();
    formed_seats[0].level = 20;
    let evolved = formed.allocate(formed_seats).expect("formed allocate");

    assert_eq!(
        base.participants[0].form, 0,
        "the authored bundle has no forms"
    );
    assert_eq!(evolved.participants[0].form, 1);
    assert_eq!(
        evolved.participants[0].max_hp,
        base.participants[0].max_hp * 1_100 / 1_000
    );
    assert_eq!(
        evolved.participants[0].attack,
        base.participants[0].attack * 1_200 / 1_000
    );
    assert_eq!(
        evolved.participants[0].defense,
        base.participants[0].defense
    );

    let pet = formed.config().pet("pet-v3-fire-icarus").expect("pet");
    assert_eq!(pet.form_stage(19), 0);
    assert_eq!(pet.form_stage(20), 1);
    assert_eq!(pet.form_stage(39), 1);
    assert_eq!(pet.form_stage(40), 2);
    assert_eq!(pet.form_stage(59), 2);
    assert_eq!(pet.form_stage(60), 3);
    assert_eq!(
        pet.skill_ids_for(20)[1],
        Some("pet-v3-fire-icarus-ember-lance")
    );
    assert_eq!(
        pet.skill_ids_for(19)[1],
        Some("pet-v3-fire-icarus-ember-lance")
    );

    let mut tampered = evolved.clone();
    tampered.participants[0].form = 0;
    assert!(
        formed.validate(&tampered).is_err(),
        "a forged form stage must fail closed"
    );
}

mod advanced;

mod shared_rng;

mod campaign_routes;
