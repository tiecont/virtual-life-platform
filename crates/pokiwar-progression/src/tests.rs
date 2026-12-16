use std::fs;

use pokiwar_combat_core::{Element, MatchPhase, Side, apply_action, choose_ai_action, start_match};

use crate::{
    PetGrantOutcome, PetTier, PlayerProfile, ProgressionCatalog, ProgressionError,
    build_pve_match_config, default_catalog_dir, evolve_pet, is_stage_unlocked, level_up_pet,
    model::OrbRewardOutcome, open_capture_orb, record_stage_victory,
};

#[test]
fn starter_and_capture_pools_exclude_advanced_forms() {
    let catalog = load_live_catalog();
    for pet in &catalog.pets {
        let starter = PlayerProfile::new_starter(&catalog, &pet.id);
        assert_eq!(starter.is_ok(), pet.form == Some(1));
        assert_eq!(
            catalog
                .pets_for_tier(pet.tier)
                .iter()
                .any(|p| p.id == pet.id),
            pet.form.is_none_or(|n| n == 1)
        );
    }
}

fn load_live_catalog() -> ProgressionCatalog {
    ProgressionCatalog::load_from_dir(&default_catalog_dir())
        .expect("live pokiwar catalog must load and validate")
}

#[test]
fn live_catalog_loads_cleanly_and_scales_stats() {
    let catalog = load_live_catalog();
    assert_eq!(catalog.pets.len(), 31);
    assert_eq!(catalog.regions.len(), 3);
    assert_eq!(catalog.stages.len(), 18);
    assert_eq!(catalog.progression.levels.len(), 30);

    let lv1 = catalog.effective_pet_config("pyreclaw", 1).unwrap();
    let lv10 = catalog.effective_pet_config("pyreclaw", 10).unwrap();
    let lv30 = catalog.effective_pet_config("pyreclaw", 30).unwrap();

    // Base pyreclaw: max_hp=1200, atk=64, def=32, speed=105.
    assert_eq!(lv1.max_hp, 1200);
    assert_eq!(lv1.atk, 64);
    assert_eq!(lv10.max_hp, 1200 + (1200 * 225) / 1000);
    assert_eq!(lv10.atk, 64 + (64 * 225) / 1000);
    assert_eq!(lv30.max_hp, 1200 + (1200 * 725) / 1000);
    assert_eq!(lv30.speed, 105 + (105 * 290) / 1000);
    assert!(matches!(
        catalog.effective_pet_config("pyreclaw", 31),
        Err(ProgressionError::InvalidLevel { .. })
    ));
}

#[test]
fn corrupted_catalogs_fail_closed() {
    let dir = default_catalog_dir();
    let pets_raw = fs::read_to_string(dir.join("pets.json")).unwrap();
    let cards_raw = fs::read_to_string(dir.join("cards.json")).unwrap();
    let skills_raw = fs::read_to_string(dir.join("skills.json")).unwrap();
    let loadouts_raw = fs::read_to_string(dir.join("loadouts.json")).unwrap();
    let campaigns_raw = fs::read_to_string(dir.join("campaigns.json")).unwrap();
    let progression_raw = fs::read_to_string(dir.join("progression.json")).unwrap();

    // 1. Capture orb drop weights not summing to 1000.
    let mut bad_prog: serde_json::Value = serde_json::from_str(&progression_raw).unwrap();
    bad_prog["capture_orbs"][0]["drop_table"][0]["weight_pm"] = serde_json::json!(61);
    let err = ProgressionCatalog::load_from_json_strs(
        &pets_raw,
        &cards_raw,
        &skills_raw,
        &loadouts_raw,
        &campaigns_raw,
        &bad_prog.to_string(),
    )
    .unwrap_err();
    assert!(matches!(err, ProgressionError::CatalogInvalid(_)));

    // 2. Stage unlock cycle + unknown enemy pet.
    let mut bad_camp: serde_json::Value = serde_json::from_str(&campaigns_raw).unwrap();
    bad_camp["stages"][0]["unlock_after_stage_id"] = serde_json::json!("r1_s2");
    bad_camp["stages"][1]["enemy_pet_id"] = serde_json::json!("missing_pet");
    let err = ProgressionCatalog::load_from_json_strs(
        &pets_raw,
        &cards_raw,
        &skills_raw,
        &loadouts_raw,
        &bad_camp.to_string(),
        &progression_raw,
    )
    .unwrap_err();
    match err {
        ProgressionError::CatalogInvalid(list) => {
            assert!(list.iter().any(|msg| msg.contains("unlock cycle")));
            assert!(list.iter().any(|msg| msg.contains("unknown pet")));
        }
        other => panic!("expected CatalogInvalid, got {other:?}"),
    }

    // 3. Missing form 2->3 evolution recipe.
    let mut missing_recipe: serde_json::Value = serde_json::from_str(&progression_raw).unwrap();
    missing_recipe["evolutions"].as_array_mut().unwrap().pop();
    let err = ProgressionCatalog::load_from_json_strs(
        &pets_raw,
        &cards_raw,
        &skills_raw,
        &loadouts_raw,
        &campaigns_raw,
        &missing_recipe.to_string(),
    )
    .unwrap_err();
    assert!(matches!(err, ProgressionError::CatalogInvalid(_)));

    // 4. Basic pet cannot carry an ultimate card.
    let mut bad_loadouts: serde_json::Value = serde_json::from_str(&loadouts_raw).unwrap();
    bad_loadouts["loadouts"][0]["ultimate_card_id"] = serde_json::json!("iron_edge");
    let err = ProgressionCatalog::load_from_json_strs(
        &pets_raw,
        &cards_raw,
        &skills_raw,
        &bad_loadouts.to_string(),
        &campaigns_raw,
        &progression_raw,
    )
    .unwrap_err();
    assert!(matches!(err, ProgressionError::CatalogInvalid(_)));
}

#[test]
fn pve_stage_unlocking_milestone_grant_and_duplicate_shards_work() {
    let catalog = load_live_catalog();
    let mut profile = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();

    // r1_s2 is locked until r1_s1 has 1 win.
    assert!(is_stage_unlocked(&catalog, &profile, "r1_s1").unwrap());
    assert!(!is_stage_unlocked(&catalog, &profile, "r1_s2").unwrap());
    assert!(matches!(
        record_stage_victory(&catalog, &mut profile, "r1_s2", "pyreclaw"),
        Err(ProgressionError::StageLocked { .. })
    ));

    // Clear r1_s1 3 times (required_wins = 3) -> unlocks r1_s2 on win 1, grants sylvabud on win 3.
    let win1 = record_stage_victory(&catalog, &mut profile, "r1_s1", "pyreclaw").unwrap();
    assert_eq!(win1.total_wins, 1);
    assert_eq!(win1.unlocked_stage_ids, vec!["r1_s2".to_string()]);
    assert_eq!(win1.milestone_pet, None);
    assert!(is_stage_unlocked(&catalog, &profile, "r1_s2").unwrap());

    let win2 = record_stage_victory(&catalog, &mut profile, "r1_s1", "pyreclaw").unwrap();
    assert_eq!(win2.total_wins, 2);
    assert_eq!(win2.milestone_pet, None);

    let win3 = record_stage_victory(&catalog, &mut profile, "r1_s1", "pyreclaw").unwrap();
    assert_eq!(win3.total_wins, 3);
    assert_eq!(
        win3.milestone_pet,
        Some(PetGrantOutcome::UnlockedNew {
            pet_id: "sylvabud".to_string(),
        })
    );
    assert!(profile.owned_pets.contains_key("sylvabud"));

    // 4th clear grants per-win rewards only; milestone cannot be claimed twice.
    let win4 = record_stage_victory(&catalog, &mut profile, "r1_s1", "pyreclaw").unwrap();
    assert_eq!(win4.total_wins, 4);
    assert_eq!(win4.milestone_pet, None);

    // Clear r1_s2 (tidelume) 3 times, then r1_s3 (pyreclaw, already owned!) 3 times -> converts to 10 shards.
    for _ in 0..3 {
        record_stage_victory(&catalog, &mut profile, "r1_s2", "pyreclaw").unwrap();
    }
    record_stage_victory(&catalog, &mut profile, "r1_s3", "pyreclaw").unwrap();
    record_stage_victory(&catalog, &mut profile, "r1_s3", "pyreclaw").unwrap();
    let dup_win = record_stage_victory(&catalog, &mut profile, "r1_s3", "pyreclaw").unwrap();
    assert_eq!(
        dup_win.milestone_pet,
        Some(PetGrantOutcome::ConvertedDuplicateToShards {
            pet_id: "pyreclaw".to_string(),
            evolution_line: "pyre_line".to_string(),
            shards_awarded: 10,
        })
    );
    assert_eq!(profile.shard_count("pyre_line"), 10);
}

#[test]
fn pve_match_config_runs_combat_core_deterministically_to_completion() {
    let catalog = load_live_catalog();
    let mut profile = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();
    let config = build_pve_match_config(&catalog, &profile, "r1_s1", "pyreclaw").unwrap();
    assert_eq!(config.card_slot_count(Side::Player), 0);
    assert_eq!(config.card_slot_count(Side::Opponent), 0);
    assert!(config.rage_skill_for(Side::Player).is_some());
    assert!(config.passive_for(Side::Player).is_some());

    // Verify S+ pet receives exactly 1 Ultimate Card at slot 0.
    profile.owned_pets.insert(
        "pyremane".to_string(),
        crate::OwnedPet {
            pet_id: "pyremane".to_string(),
            level: 10,
            exp: 0,
        },
    );
    let s_config = build_pve_match_config(&catalog, &profile, "r1_s1", "pyremane").unwrap();
    assert_eq!(s_config.card_slot_count(Side::Player), 1);

    let run_to_end = || {
        let mut turn = start_match(2026, &config).unwrap();
        let mut steps = 0usize;
        while turn.next_state.phase == MatchPhase::Playing && steps < 300 {
            let action = choose_ai_action(&turn.next_state, &config);
            turn = apply_action(&turn.next_state, &config, action).unwrap();
            steps += 1;
        }
        assert!(matches!(turn.next_state.phase, MatchPhase::Ended { .. }));
        (
            turn.next_state.pet(Side::Player).hp,
            turn.next_state.pet(Side::Opponent).hp,
            steps,
        )
    };

    assert_eq!(run_to_end(), run_to_end());
}

#[test]
fn level_up_is_atomic_on_error_and_advances_cleanly() {
    let catalog = load_live_catalog();
    let mut profile = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();

    // Fails atomically with 0 EXP.
    assert!(matches!(
        level_up_pet(&catalog, &mut profile, "pyreclaw"),
        Err(ProgressionError::InsufficientResources {
            resource,
            ..
        }) if resource == "pet_exp"
    ));

    // Give EXP only (still missing Beri) -> fails atomically without spending EXP.
    profile.owned_pets.get_mut("pyreclaw").unwrap().exp = 150;
    let before = profile.clone();
    assert!(matches!(
        level_up_pet(&catalog, &mut profile, "pyreclaw"),
        Err(ProgressionError::InsufficientResources {
            resource,
            ..
        }) if resource == "beri"
    ));
    assert_eq!(profile, before);

    // Provide Beri and level up from 1 -> 2.
    profile.beri = 500;
    let out = level_up_pet(&catalog, &mut profile, "pyreclaw").unwrap();
    assert_eq!(out.previous_level, 1);
    assert_eq!(out.new_level, 2);
    assert_eq!(out.exp_spent, 100);
    assert_eq!(out.beri_spent, 120);
    assert_eq!(out.remaining_exp, 50);
    assert_eq!(profile.beri, 380);

    // Max level 30 rejects cleanly.
    profile.owned_pets.get_mut("pyreclaw").unwrap().level = 30;
    assert!(matches!(
        level_up_pet(&catalog, &mut profile, "pyreclaw"),
        Err(ProgressionError::AlreadyMaxLevel { max_level: 30, .. })
    ));
}

#[test]
fn evolve_pet_transitions_common_forms_atomically() {
    let catalog = load_live_catalog();
    for fixed in ["pyremane", "solpyreon", "tidecrest", "sylvathorn"] {
        assert!(catalog.next_evolution_pet(fixed).is_none());
    }
    let mut profile = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();

    // Too low level (Lv 1 < 10) -> atomic error.
    let before = profile.clone();
    assert!(matches!(
        evolve_pet(&catalog, &mut profile, "pyreclaw"),
        Err(ProgressionError::LevelTooLowForEvolution {
            current_level: 1,
            required_level: 10,
            ..
        })
    ));
    assert_eq!(profile, before);

    // Level 10 without stones -> atomic error.
    profile.owned_pets.get_mut("pyreclaw").unwrap().level = 10;
    profile.owned_pets.get_mut("pyreclaw").unwrap().exp = 77;
    let snap = profile.clone();
    assert!(matches!(
        evolve_pet(&catalog, &mut profile, "pyreclaw"),
        Err(ProgressionError::InsufficientResources { .. })
    ));
    assert_eq!(profile, snap);

    // Supply exact resources for both form 1->2 and form 2->3 (25+60 fire stones, 10+30 essence, 3+12 soul, 15+35 shards, 2500+10000 beri).
    profile.element_stones.add(Element::Fire, 85);
    profile.spirit_essence = 40;
    profile.guardian_soul = 15;
    profile.pet_shards.insert("pyre_line".to_string(), 50);
    profile.beri = 12_500;

    let evo_second = evolve_pet(&catalog, &mut profile, "pyreclaw").unwrap();
    assert_eq!(evo_second.from_pet_id, "pyreclaw");
    assert_eq!(evo_second.to_pet_id, "pyreclaw_2");
    assert_eq!(evo_second.from_tier, PetTier::Basic);
    assert_eq!(evo_second.to_tier, PetTier::Basic);
    assert_eq!(evo_second.level_preserved, 10);
    assert!(!profile.owned_pets.contains_key("pyreclaw"));
    assert_eq!(profile.owned_pets["pyreclaw_2"].exp, 77);
    assert_eq!(profile.active_pet_id.as_deref(), Some("pyreclaw_2"));

    // Raise to Lv 20 and evolve form 2 -> 3.
    profile.owned_pets.get_mut("pyreclaw_2").unwrap().level = 20;
    let evo_third = evolve_pet(&catalog, &mut profile, "pyreclaw_2").unwrap();
    assert_eq!(evo_third.to_pet_id, "pyreclaw_3");
    assert_eq!(evo_third.to_tier, PetTier::Basic);
    assert_eq!(profile.active_pet_id.as_deref(), Some("pyreclaw_3"));
    assert_eq!(profile.beri, 0);
    assert_eq!(profile.spirit_essence, 0);
    assert_eq!(profile.guardian_soul, 0);
    assert_eq!(profile.element_stone_count(Element::Fire), 0);
    assert_eq!(profile.shard_count("pyre_line"), 0);

    // The third form cannot evolve further.
    assert!(matches!(
        evolve_pet(&catalog, &mut profile, "pyreclaw_3"),
        Err(ProgressionError::CannotEvolve { .. })
    ));
}

#[test]
fn capture_orb_opening_is_deterministic_atomic_and_matches_drop_distribution() {
    let catalog = load_live_catalog();

    // Missing orb or missing Beri fails atomically.
    let mut empty = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();
    assert!(matches!(
        open_capture_orb(&catalog, &mut empty, 1, 999),
        Err(ProgressionError::InsufficientResources { .. })
    ));
    empty.capture_orbs.tier1 = 1;
    let before = empty.clone();
    assert!(matches!(
        open_capture_orb(&catalog, &mut empty, 1, 999),
        Err(ProgressionError::InsufficientResources {
            resource,
            ..
        }) if resource == "beri"
    ));
    assert_eq!(empty, before);

    // Identical seed & initial state produce identical outcomes.
    let mut p_a = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();
    p_a.capture_orbs.tier2 = 10;
    p_a.beri = 10_000;
    let mut p_b = p_a.clone();
    for _ in 0..10 {
        let out_a = open_capture_orb(&catalog, &mut p_a, 2, 12345).unwrap();
        let out_b = open_capture_orb(&catalog, &mut p_b, 2, 12345).unwrap();
        assert_eq!(out_a, out_b);
    }
    assert_eq!(p_a, p_b);

    // Statistical distribution sanity across 10,000 tier-3 rolls (40‰ mega pet + 140‰ s pet = 180‰ pets).
    let mut tester = PlayerProfile::new_starter(&catalog, "pyreclaw").unwrap();
    tester.capture_orbs.tier3 = 10_000;
    tester.beri = 10_000 * 800;
    let mut pet_rolls = 0usize;
    let mut shard_rolls = 0usize;
    let mut soul_rolls = 0usize;
    let mut essence_rolls = 0usize;

    for i in 0..10_000u64 {
        let out = open_capture_orb(&catalog, &mut tester, 3, 2026 + i).unwrap();
        match out.reward {
            OrbRewardOutcome::Pet { .. } => pet_rolls += 1,
            OrbRewardOutcome::PetShard { .. } => shard_rolls += 1,
            OrbRewardOutcome::GuardianSoul { .. } => soul_rolls += 1,
            OrbRewardOutcome::SpiritEssence { .. } => essence_rolls += 1,
            other => panic!("unexpected tier3 reward: {other:?}"),
        }
    }

    // Expected: ~1800 pet, ~4200 shard, ~2200 soul, ~1800 essence out of 10,000.
    assert!((1600..=2000).contains(&pet_rolls), "pet_rolls={pet_rolls}");
    assert!(
        (3950..=4450).contains(&shard_rolls),
        "shard_rolls={shard_rolls}"
    );
    assert!(
        (2000..=2400).contains(&soul_rolls),
        "soul_rolls={soul_rolls}"
    );
    assert!(
        (1600..=2000).contains(&essence_rolls),
        "essence_rolls={essence_rolls}"
    );
}

#[test]
fn orb_reward_pet_round_trips_through_json_without_duplicate_kind_tag() {
    for reward in [
        OrbRewardOutcome::Pet {
            grant: PetGrantOutcome::UnlockedNew {
                pet_id: "sylvabud".to_string(),
            },
        },
        OrbRewardOutcome::Pet {
            grant: PetGrantOutcome::ConvertedDuplicateToShards {
                pet_id: "pyreclaw".to_string(),
                evolution_line: "pyre_line".to_string(),
                shards_awarded: 10,
            },
        },
    ] {
        let json = serde_json::to_string(&reward).unwrap();
        assert_eq!(json.matches("\"kind\"").count(), 2);
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(value["kind"], "pet");
        assert!(value["grant"]["kind"].as_str().is_some());
        let decoded: OrbRewardOutcome = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, reward);
    }
}
