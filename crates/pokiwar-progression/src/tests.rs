use std::fs;

use pokiwar_combat_core::{Element, MatchPhase, Side, apply_action, choose_ai_action, start_match};

use crate::{
    PetGrantOutcome, PetRank, PlayerProfile, ProgressionCatalog, ProgressionError, QuestScope,
    build_pve_match_config, claim_quest, craft_card, default_catalog_dir, equip_card, evolve_pet,
    is_stage_unlocked, level_up_pet, list_quest_statuses, model::OrbRewardOutcome,
    open_capture_orb, open_capture_orbs_batch, record_nurture_activity, record_orb_open_activity,
    record_pve_win_activity, record_pvp_match_activity, record_stage_victory, unequip_card,
    update_squads, upgrade_card,
};

fn load_live_catalog() -> ProgressionCatalog {
    ProgressionCatalog::load_from_dir(&default_catalog_dir())
        .expect("live pokiwar catalog must load and validate")
}

#[test]
fn live_catalog_loads_cleanly_and_scales_stats() {
    let catalog = load_live_catalog();
    assert_eq!(catalog.pets.len(), 192);
    assert_eq!(catalog.pets.len() % 3, 0);
    assert!(
        catalog
            .pets
            .iter()
            .all(|p| p.progression_type == "evolvable")
    );
    assert_eq!(catalog.cards.len(), 33);
    assert_eq!(catalog.regions.len(), 5);
    assert_eq!(catalog.stages.len(), 30);
    assert_eq!(catalog.progression.levels.len(), 30);
    assert_eq!(catalog.progression.rank_evolution_cost_pm.len(), 11);
    assert_eq!(catalog.progression.duplicate_shard_conversion.0.len(), 11);

    // Verify canonical PetRank helpers & aliases.
    assert_eq!(PetRank::ALL.len(), 11);
    assert!(!PetRank::A.is_s_plus());
    assert!(PetRank::S.is_s_plus());
    assert!(PetRank::Ancient.has_ultimate());
    assert_eq!(PetRank::from_str_normalized("common_1"), Some(PetRank::C));
    assert_eq!(
        PetRank::from_str_normalized("galaxy_awakened"),
        Some(PetRank::Galaxy)
    );

    let lv1 = catalog
        .effective_pet_config("fire_hac_viem_dao_01", 1)
        .unwrap();
    let lv10 = catalog
        .effective_pet_config("fire_hac_viem_dao_01", 10)
        .unwrap();
    let lv30 = catalog
        .effective_pet_config("fire_hac_viem_dao_01", 30)
        .unwrap();

    // Base fire_hac_viem_dao_01 (Rank B, Form 1): max_hp=1195, atk=61, def=39, speed=99.
    assert_eq!(lv1.max_hp, 1195);
    assert_eq!(lv1.atk, 61);
    assert_eq!(lv10.max_hp, 1195 + (1195 * 225) / 1000);
    assert_eq!(lv10.atk, 61 + (61 * 225) / 1000);
    assert_eq!(lv30.max_hp, 1195 + (1195 * 725) / 1000);
    assert_eq!(lv30.speed, 99 + (99 * 290) / 1000);
    assert!(matches!(
        catalog.effective_pet_config("fire_hac_viem_dao_01", 31),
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

    // 3. Missing 2->3 evolution recipe.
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

    // 4. Sub-S pet cannot carry an ultimate card.
    let mut bad_loadouts: serde_json::Value = serde_json::from_str(&loadouts_raw).unwrap();
    bad_loadouts["loadouts"][0]["ultimate_card_id"] = serde_json::json!("tide_ripple_guard");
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
    let mut profile = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();

    // r1_s2 is locked until r1_s1 has 1 win.
    assert!(is_stage_unlocked(&catalog, &profile, "r1_s1").unwrap());
    assert!(!is_stage_unlocked(&catalog, &profile, "r1_s2").unwrap());
    assert!(matches!(
        record_stage_victory(&catalog, &mut profile, "r1_s2", "fire_hac_viem_dao_01"),
        Err(ProgressionError::StageLocked { .. })
    ));

    // Clear r1_s1 3 times (required_wins = 3) -> unlocks r1_s2 on win 1, grants earth_thach_long_01 on win 3.
    let win1 =
        record_stage_victory(&catalog, &mut profile, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    assert_eq!(win1.total_wins, 1);
    assert_eq!(win1.unlocked_stage_ids, vec!["r1_s2".to_string()]);
    assert_eq!(win1.milestone_pet, None);
    assert!(is_stage_unlocked(&catalog, &profile, "r1_s2").unwrap());

    let win2 =
        record_stage_victory(&catalog, &mut profile, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    assert_eq!(win2.total_wins, 2);
    assert_eq!(win2.milestone_pet, None);

    let win3 =
        record_stage_victory(&catalog, &mut profile, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    assert_eq!(win3.total_wins, 3);
    assert_eq!(
        win3.milestone_pet,
        Some(PetGrantOutcome::UnlockedNew {
            pet_id: "earth_thach_long_01".to_string(),
        })
    );
    assert!(profile.owned_pets.contains_key("earth_thach_long_01"));

    // 4th clear grants per-win rewards only; milestone cannot be claimed twice.
    let win4 =
        record_stage_victory(&catalog, &mut profile, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    assert_eq!(win4.total_wins, 4);
    assert_eq!(win4.milestone_pet, None);

    // Clear r1_s2 (fire_hac_viem_dao_01, Rank B, already owned!) 3 times -> converts to 12 shards.
    record_stage_victory(&catalog, &mut profile, "r1_s2", "fire_hac_viem_dao_01").unwrap();
    record_stage_victory(&catalog, &mut profile, "r1_s2", "fire_hac_viem_dao_01").unwrap();
    let dup_win =
        record_stage_victory(&catalog, &mut profile, "r1_s2", "fire_hac_viem_dao_01").unwrap();
    assert_eq!(
        dup_win.milestone_pet,
        Some(PetGrantOutcome::ConvertedDuplicateToShards {
            pet_id: "fire_hac_viem_dao_01".to_string(),
            evolution_line: "hac_viem_line".to_string(),
            shards_awarded: 12,
        })
    );
    assert_eq!(profile.shard_count("hac_viem_line"), 12);
}

#[test]
fn pve_match_config_runs_combat_core_deterministically_to_completion() {
    let catalog = load_live_catalog();
    let mut profile = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
    let config =
        build_pve_match_config(&catalog, &profile, "r1_s1", "fire_hac_viem_dao_01").unwrap();
    assert_eq!(config.card_slot_count(Side::Player), 0);
    assert_eq!(config.card_slot_count(Side::Opponent), 0);
    assert!(config.rage_skill_for(Side::Player).is_some());
    assert!(config.passive_for(Side::Player).is_some());

    // Sub-S Form 2 still has 0 Ultimate Cards (SOP v3.4 Ultimate Unlock Gate).
    profile.owned_pets.insert(
        "fire_hac_viem_dao_02".to_string(),
        crate::OwnedPet {
            pet_id: "fire_hac_viem_dao_02".to_string(),
            level: 10,
            exp: 0,
            equipped_card_id: None,
            star_rank: 1,
            equipped_runes: std::collections::BTreeMap::new(),
        },
    );
    let sub_s_f2 =
        build_pve_match_config(&catalog, &profile, "r1_s1", "fire_hac_viem_dao_02").unwrap();
    assert_eq!(sub_s_f2.card_slot_count(Side::Player), 0);

    // S+ Rank S Pet (water_tidecrest_01) receives exactly 1 signature Ultimate Card at slot 0.
    profile.owned_pets.insert(
        "water_tidecrest_01".to_string(),
        crate::OwnedPet {
            pet_id: "water_tidecrest_01".to_string(),
            level: 10,
            exp: 0,
            equipped_card_id: None,
            star_rank: 1,
            equipped_runes: std::collections::BTreeMap::new(),
        },
    );
    let s_config =
        build_pve_match_config(&catalog, &profile, "r1_s1", "water_tidecrest_01").unwrap();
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
    let mut profile = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();

    // Fails atomically with 0 EXP.
    assert!(matches!(
        level_up_pet(&catalog, &mut profile, "fire_hac_viem_dao_01"),
        Err(ProgressionError::InsufficientResources {
            resource,
            ..
        }) if resource == "pet_exp"
    ));

    // Give EXP only (still missing Beri) -> fails atomically without spending EXP.
    profile
        .owned_pets
        .get_mut("fire_hac_viem_dao_01")
        .unwrap()
        .exp = 150;
    let before = profile.clone();
    assert!(matches!(
        level_up_pet(&catalog, &mut profile, "fire_hac_viem_dao_01"),
        Err(ProgressionError::InsufficientResources {
            resource,
            ..
        }) if resource == "beri"
    ));
    assert_eq!(profile, before);

    // Provide Beri and level up from 1 -> 2.
    profile.beri = 500;
    let out = level_up_pet(&catalog, &mut profile, "fire_hac_viem_dao_01").unwrap();
    assert_eq!(out.previous_level, 1);
    assert_eq!(out.new_level, 2);
    assert_eq!(out.exp_spent, 100);
    assert_eq!(out.beri_spent, 120);
    assert_eq!(out.remaining_exp, 50);
    assert_eq!(profile.beri, 380);

    // Max level 30 rejects cleanly.
    profile
        .owned_pets
        .get_mut("fire_hac_viem_dao_01")
        .unwrap()
        .level = 30;
    assert!(matches!(
        level_up_pet(&catalog, &mut profile, "fire_hac_viem_dao_01"),
        Err(ProgressionError::AlreadyMaxLevel { max_level: 30, .. })
    ));
}

#[test]
fn evolve_pet_transitions_forms_1_2_3_within_same_rank_and_scales_rank_costs() {
    let catalog = load_live_catalog();
    let mut profile = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();

    // Too low level (Lv 1 < 10) -> atomic error.
    let before = profile.clone();
    assert!(matches!(
        evolve_pet(&catalog, &mut profile, "fire_hac_viem_dao_01"),
        Err(ProgressionError::LevelTooLowForEvolution {
            current_level: 1,
            required_level: 10,
            ..
        })
    ));
    assert_eq!(profile, before);

    // Level 10 without stones -> atomic error.
    profile
        .owned_pets
        .get_mut("fire_hac_viem_dao_01")
        .unwrap()
        .level = 10;
    profile
        .owned_pets
        .get_mut("fire_hac_viem_dao_01")
        .unwrap()
        .exp = 77;
    let snap = profile.clone();
    assert!(matches!(
        evolve_pet(&catalog, &mut profile, "fire_hac_viem_dao_01"),
        Err(ProgressionError::InsufficientResources { .. })
    ));
    assert_eq!(profile, snap);

    // Rank B has rank_evolution_cost_pm = 1000 (1.0x base: 25+60 stones, 10+30 essence, 3+12 soul, 15+35 shards, 2500+10000 beri).
    profile.element_stones.add(Element::Fire, 85);
    profile.spirit_essence = 40;
    profile.guardian_soul = 15;
    profile.pet_shards.insert("hac_viem_line".to_string(), 50);
    profile.beri = 12_500;

    let evo2 = evolve_pet(&catalog, &mut profile, "fire_hac_viem_dao_01").unwrap();
    assert_eq!(evo2.from_pet_id, "fire_hac_viem_dao_01");
    assert_eq!(evo2.to_pet_id, "fire_hac_viem_dao_02");
    assert_eq!(evo2.rank, PetRank::B);
    assert_eq!((evo2.from_form, evo2.to_form), (1, 2));
    assert_eq!(evo2.level_preserved, 10);
    assert!(!profile.owned_pets.contains_key("fire_hac_viem_dao_01"));
    assert_eq!(profile.owned_pets["fire_hac_viem_dao_02"].exp, 77);
    assert_eq!(
        profile.owned_pets["fire_hac_viem_dao_02"].equipped_card_id,
        None
    );
    assert_eq!(
        profile.active_pet_id.as_deref(),
        Some("fire_hac_viem_dao_02")
    );

    // Raise to Lv 20 and evolve Form 2 -> Form 3 inside Rank B.
    profile
        .owned_pets
        .get_mut("fire_hac_viem_dao_02")
        .unwrap()
        .level = 20;
    let evo3 = evolve_pet(&catalog, &mut profile, "fire_hac_viem_dao_02").unwrap();
    assert_eq!(evo3.to_pet_id, "fire_hac_viem_dao_03");
    assert_eq!(evo3.rank, PetRank::B);
    assert_eq!((evo3.from_form, evo3.to_form), (2, 3));
    assert_eq!(
        profile.active_pet_id.as_deref(),
        Some("fire_hac_viem_dao_03")
    );
    assert_eq!(profile.beri, 0);
    assert_eq!(profile.spirit_essence, 0);
    assert_eq!(profile.guardian_soul, 0);
    assert_eq!(profile.element_stone_count(Element::Fire), 0);
    assert_eq!(profile.shard_count("hac_viem_line"), 0);

    // Form 3 cannot evolve further.
    assert!(matches!(
        evolve_pet(&catalog, &mut profile, "fire_hac_viem_dao_03"),
        Err(ProgressionError::CannotEvolve { .. })
    ));

    // Verify Rank S evolution scales costs by 1600‰ (1.6x) AND auto-equips upgraded signature card!
    let mut s_prof = PlayerProfile::new_starter(&catalog, "water_tidecrest_01").unwrap();
    s_prof
        .owned_pets
        .get_mut("water_tidecrest_01")
        .unwrap()
        .level = 10;
    s_prof.owned_cards.insert(
        "tide_ripple_guard".to_string(),
        crate::OwnedCard {
            card_id: "tide_ripple_guard".to_string(),
            level: 3,
            copies: 1,
        },
    );
    equip_card(
        &catalog,
        &mut s_prof,
        "water_tidecrest_01",
        "tide_ripple_guard",
    )
    .unwrap();
    // 1.6x base Form 1->2: stones=40, spirit=16, soul=5 (round(4.8)=5), shards=24, beri=4000
    s_prof.element_stones.add(Element::Water, 40);
    s_prof.spirit_essence = 16;
    s_prof.guardian_soul = 5;
    s_prof.pet_shards.insert("tidecrest_line".to_string(), 24);
    s_prof.beri = 4_000;
    let s_evo = evolve_pet(&catalog, &mut s_prof, "water_tidecrest_01").unwrap();
    assert_eq!(s_evo.to_pet_id, "water_tidecrest_02");
    assert_eq!(s_evo.rank, PetRank::S);
    assert_eq!(s_evo.element_stones_spent, 40);
    assert_eq!(s_evo.spirit_essence_spent, 16);
    assert_eq!(s_evo.guardian_soul_spent, 5);
    assert_eq!(s_evo.pet_shards_spent, 24);
    assert_eq!(s_evo.beri_spent, 4_000);
    assert_eq!(
        s_prof.owned_pets["water_tidecrest_02"]
            .equipped_card_id
            .as_deref(),
        Some("tide_prism_bastion")
    );
    assert_eq!(s_prof.owned_cards["tide_prism_bastion"].level, 3);
}

#[test]
fn capture_orb_opening_is_deterministic_atomic_and_grants_form_one_pets() {
    let catalog = load_live_catalog();

    // Missing orb or missing Beri fails atomically.
    let mut empty = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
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
    let mut p_a = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
    p_a.capture_orbs.tier2 = 10;
    p_a.beri = 10_000;
    let mut p_b = p_a.clone();
    for _ in 0..10 {
        let out_a = open_capture_orb(&catalog, &mut p_a, 2, 12345).unwrap();
        let out_b = open_capture_orb(&catalog, &mut p_b, 2, 12345).unwrap();
        assert_eq!(out_a, out_b);
    }
    assert_eq!(p_a, p_b);

    // Statistical distribution sanity across 10,000 tier-3 rolls:
    // 35‰ S pet + 135‰ A pet = 170‰ pets, 160+250 = 410‰ shards, 220‰ soul, 200‰ essence.
    let mut tester = PlayerProfile::new_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
    tester.capture_orbs.tier3 = 10_000;
    tester.beri = 10_000 * 800;
    let mut pet_rolls = 0usize;
    let mut shard_rolls = 0usize;
    let mut soul_rolls = 0usize;
    let mut essence_rolls = 0usize;

    for i in 0..10_000u64 {
        let out = open_capture_orb(&catalog, &mut tester, 3, 2026 + i).unwrap();
        match out.reward {
            OrbRewardOutcome::Pet { grant } => {
                pet_rolls += 1;
                let granted_id = match &grant {
                    PetGrantOutcome::UnlockedNew { pet_id } => pet_id,
                    PetGrantOutcome::ConvertedDuplicateToShards { pet_id, .. } => pet_id,
                };
                assert_eq!(
                    catalog.pet(granted_id).unwrap().form,
                    1,
                    "capture orbs must always grant Form 1 Pets"
                );
            }
            OrbRewardOutcome::PetShard { .. } => shard_rolls += 1,
            OrbRewardOutcome::GuardianSoul { .. } => soul_rolls += 1,
            OrbRewardOutcome::SpiritEssence { .. } => essence_rolls += 1,
            other => panic!("unexpected tier3 reward: {other:?}"),
        }
    }

    assert!((1500..=1900).contains(&pet_rolls), "pet_rolls={pet_rolls}");
    assert!(
        (3850..=4350).contains(&shard_rolls),
        "shard_rolls={shard_rolls}"
    );
    assert!(
        (2000..=2400).contains(&soul_rolls),
        "soul_rolls={soul_rolls}"
    );
    assert!(
        (1800..=2200).contains(&essence_rolls),
        "essence_rolls={essence_rolls}"
    );
}

#[test]
fn orb_reward_pet_round_trips_through_json_without_duplicate_kind_tag() {
    for reward in [
        OrbRewardOutcome::Pet {
            grant: PetGrantOutcome::UnlockedNew {
                pet_id: "earth_thach_long_01".to_string(),
            },
        },
        OrbRewardOutcome::Pet {
            grant: PetGrantOutcome::ConvertedDuplicateToShards {
                pet_id: "fire_hac_viem_dao_01".to_string(),
                evolution_line: "hac_viem_line".to_string(),
                shards_awarded: 12,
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

#[test]
fn card_ultimate_gate_crafting_upgrading_equipping_and_squad_management_work() {
    use pokiwar_combat_core::LoadoutCardEffect;

    let catalog = load_live_catalog();
    let mut profile = PlayerProfile::new_account_starter(&catalog, "fire_hac_viem_dao_01").unwrap();
    assert_eq!(profile.beri, 500);
    assert_eq!(profile.capture_orbs.tier1, 2);
    assert!(profile.owned_cards.contains_key("blazing_monk_ult_01"));
    profile.owned_cards.insert(
        "tide_ripple_guard".to_string(),
        crate::OwnedCard {
            card_id: "tide_ripple_guard".to_string(),
            level: 1,
            copies: 1,
        },
    );
    assert_eq!(
        profile.squads.pvp_1v1,
        vec!["fire_hac_viem_dao_01".to_string()]
    );

    // SOP v3.4 Ultimate Unlock Gate: Sub-S Pet (Rank B) MUST be rejected when equipping any Ultimate card.
    assert!(matches!(
        equip_card(
            &catalog,
            &mut profile,
            "fire_hac_viem_dao_01",
            "tide_ripple_guard"
        ),
        Err(ProgressionError::InvalidOperation(_))
    ));

    // Unlock Rank S Form 1 Pet (water_tidecrest_01) -> equipping mismatched Form 2 card rejects; matching Form 1 card succeeds!
    profile.owned_pets.insert(
        "water_tidecrest_01".to_string(),
        crate::OwnedPet {
            pet_id: "water_tidecrest_01".to_string(),
            level: 1,
            exp: 0,
            equipped_card_id: None,
            star_rank: 1,
            equipped_runes: std::collections::BTreeMap::new(),
        },
    );
    assert!(matches!(
        equip_card(
            &catalog,
            &mut profile,
            "water_tidecrest_01",
            "tide_prism_bastion"
        ),
        Err(ProgressionError::InvalidOperation(_))
    ));

    let eq = equip_card(
        &catalog,
        &mut profile,
        "water_tidecrest_01",
        "tide_ripple_guard",
    )
    .unwrap();
    assert_eq!(eq.card_id.as_deref(), Some("tide_ripple_guard"));
    let cfg_lv1 =
        build_pve_match_config(&catalog, &profile, "r1_s1", "water_tidecrest_01").unwrap();
    assert_eq!(cfg_lv1.card_slot_count(Side::Player), 1);
    let base_shield = match cfg_lv1.side_ultimate_cards.as_ref().unwrap()[0]
        .as_ref()
        .unwrap()
        .effect
    {
        LoadoutCardEffect::GuardBuff { shield, .. } => shield,
        other => panic!("unexpected effect: {other:?}"),
    };

    // Upgrade tide_ripple_guard to Lv 2 (200 Beri, 2 essence, 3 water stones) and confirm scaled shield.
    profile.element_stones.add(Element::Water, 10);
    let up = upgrade_card(&catalog, &mut profile, "tide_ripple_guard").unwrap();
    assert_eq!(up.previous_level, 1);
    assert_eq!(up.new_level, 2);
    let cfg_lv2 =
        build_pve_match_config(&catalog, &profile, "r1_s1", "water_tidecrest_01").unwrap();
    let lv2_shield = match cfg_lv2.side_ultimate_cards.as_ref().unwrap()[0]
        .as_ref()
        .unwrap()
        .effect
    {
        LoadoutCardEffect::GuardBuff { shield, .. } => shield,
        other => panic!("unexpected effect: {other:?}"),
    };
    assert_eq!(lv2_shield, (base_shield * 1100) / 1000);

    // Unequip leaves S+ pet using its default signature card at its owned card level.
    unequip_card(&mut profile, "water_tidecrest_01").unwrap();
    assert_eq!(
        profile.owned_pets["water_tidecrest_01"].equipped_card_id,
        None
    );

    // Craft an unowned S+ card (tide_sanctuary requires water stones, beri, spirit_essence).
    profile.beri = 2000;
    profile.element_stones.add(Element::Water, 10);
    profile.spirit_essence = 10;
    let crafted = craft_card(&catalog, &mut profile, "tide_sanctuary").unwrap();
    assert!(crafted.unlocked_new);
    assert_eq!(crafted.copies, 1);

    // Squad validation rejects unowned or duplicate pets, accepts valid squads, and evolution updates squads.
    profile.owned_pets.insert(
        "earth_thach_long_01".to_string(),
        crate::OwnedPet {
            pet_id: "earth_thach_long_01".to_string(),
            level: 1,
            exp: 0,
            equipped_card_id: None,
            star_rank: 1,
            equipped_runes: std::collections::BTreeMap::new(),
        },
    );
    let mut bad_squad = profile.squads.clone();
    bad_squad.pvp_3v3 = vec!["fire_hac_viem_dao_01".into(), "fire_hac_viem_dao_01".into()];
    assert!(matches!(
        update_squads(&mut profile, bad_squad),
        Err(ProgressionError::InvalidSquad { .. })
    ));

    let mut good_squad = profile.squads.clone();
    good_squad.pvp_3v3 = vec!["fire_hac_viem_dao_01".into(), "earth_thach_long_01".into()];
    update_squads(&mut profile, good_squad).unwrap();

    // Evolve fire_hac_viem_dao_01 -> fire_hac_viem_dao_02 and verify squads migrate automatically.
    profile
        .owned_pets
        .get_mut("fire_hac_viem_dao_01")
        .unwrap()
        .level = 10;
    profile.element_stones.add(Element::Fire, 25);
    profile.spirit_essence = 10;
    profile.guardian_soul = 3;
    profile.pet_shards.insert("hac_viem_line".into(), 15);
    profile.beri = 2500;
    evolve_pet(&catalog, &mut profile, "fire_hac_viem_dao_01").unwrap();
    assert_eq!(
        profile.squads.pvp_1v1,
        vec!["fire_hac_viem_dao_02".to_string()]
    );
    assert_eq!(
        profile.squads.pvp_3v3,
        vec![
            "fire_hac_viem_dao_02".to_string(),
            "earth_thach_long_01".to_string()
        ]
    );

    // Batch open 2 tier-1 orbs atomically.
    profile.beri = 200;
    let batch = open_capture_orbs_batch(&catalog, &mut profile, 1, 2, 777).unwrap();
    assert_eq!(batch.results.len(), 2);
    assert_eq!(profile.capture_orbs.tier1, 0);
}

#[test]
fn single_form_fixed_legendary_rejection_and_quests_backward_compat_work() {
    let dir = default_catalog_dir();
    let mut pets_val: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(dir.join("pets.json")).unwrap()).unwrap();
    let cards_raw = fs::read_to_string(dir.join("cards.json")).unwrap();
    let mut skills_val: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(dir.join("skills.json")).unwrap()).unwrap();
    let mut loadouts_val: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(dir.join("loadouts.json")).unwrap()).unwrap();
    let campaigns_raw = fs::read_to_string(dir.join("campaigns.json")).unwrap();
    let progression_raw = fs::read_to_string(dir.join("progression.json")).unwrap();

    // Invalid single-form fixed_legendary pet must fail catalog validation.
    pets_val["pets"]
        .as_array_mut()
        .unwrap()
        .push(serde_json::json!({
            "id": "boss_bad",
            "name": "Bad Boss",
            "element": "metal",
            "rank": "S",
            "form": 3,
            "progression_type": "fixed_legendary",
            "evolution_line": "boss_bad_line",
            "evolves_from": null,
            "rig_archetype": "walker",
            "vfx_profile": "vfx_bad",
            "max_hp": 1950,
            "atk": 99,
            "def": 66,
            "speed": 124,
            "max_shield": 700,
            "max_mana": 100,
            "max_rage": 100,
            "max_elemental_charge": 100
        }));
    skills_val["passives"]
        .as_array_mut()
        .unwrap()
        .push(serde_json::json!({
            "id": "boss_bad_passive",
            "name": "P",
            "element": "metal",
            "description": "P",
            "effect": { "type": "elemental_mastery", "bonus_pm": 100 }
        }));
    skills_val["rage_skills"].as_array_mut().unwrap().push(serde_json::json!({
        "id": "boss_bad_rage",
        "name": "R",
        "element": "metal",
        "description": "R",
        "rage_cost": 100,
        "ends_turn": true,
        "effect": { "type": "power_strike", "base": 100, "self_status": null, "target_status": null }
    }));
    loadouts_val["loadouts"]
        .as_array_mut()
        .unwrap()
        .push(serde_json::json!({
            "pet_id": "boss_bad",
            "element": "metal",
            "passive_id": "boss_bad_passive",
            "rage_skill_id": "boss_bad_rage",
            "ultimate_card_id": null
        }));
    let err = ProgressionCatalog::load_from_json_strs(
        &pets_val.to_string(),
        &cards_raw,
        &skills_val.to_string(),
        &loadouts_val.to_string(),
        &campaigns_raw,
        &progression_raw,
    )
    .unwrap_err();
    assert!(matches!(err, ProgressionError::CatalogInvalid(_)));

    // Legacy PlayerProfile JSON without `activity` / `claimed_quests` must deserialize cleanly.
    let catalog = load_live_catalog();
    let legacy_json = r#"{
        "beri": 500,
        "spirit_essence": 4,
        "guardian_soul": 0,
        "element_stones": { "metal": 0, "wood": 0, "water": 0, "fire": 6, "earth": 0 },
        "capture_orbs": { "tier1": 2, "tier2": 0, "tier3": 0 },
        "pet_shards": {},
        "owned_pets": {
            "fire_hac_viem_dao_01": { "pet_id": "fire_hac_viem_dao_01", "level": 1, "exp": 0 }
        },
        "stage_progress": {},
        "active_pet_id": "fire_hac_viem_dao_01",
        "orb_rolls_count": 0
    }"#;
    let mut profile: PlayerProfile = serde_json::from_str(legacy_json).unwrap();
    let day1 = 1_765_000_000u64;
    let statuses = list_quest_statuses(&catalog, &profile, day1);
    assert_eq!(statuses.len(), 16);
    assert!(statuses.iter().all(|q| !q.completed && !q.claimed));

    // Complete daily_pvp_1 and daily_orb_1 and weekly_nurture_5 and claim daily_pvp_1.
    record_pvp_match_activity(&mut profile, true, day1);
    record_orb_open_activity(&mut profile, 1, day1);
    for _ in 0..5 {
        record_nurture_activity(&mut profile, day1);
    }
    record_pve_win_activity(&mut profile, day1);
    let outcome = claim_quest(&catalog, &mut profile, "daily_pvp_1", day1).unwrap();
    assert_eq!(outcome.scope, QuestScope::Daily);
    assert_eq!(outcome.beri_gained, 300);
    assert_eq!(profile.beri, 800);
    assert_eq!(profile.guardian_soul, 1);

    // Double claim same day rejects; advancing to next day resets daily progress and claim!
    assert!(matches!(
        claim_quest(&catalog, &mut profile, "daily_pvp_1", day1),
        Err(ProgressionError::QuestAlreadyClaimed(_))
    ));
    let day2 = day1 + 86_400;
    let day2_statuses = list_quest_statuses(&catalog, &profile, day2);
    let daily_pvp = day2_statuses
        .iter()
        .find(|q| q.id == "daily_pvp_1")
        .unwrap();
    assert_eq!(daily_pvp.progress, 0);
    assert!(!daily_pvp.claimed);
}

#[test]
fn world_boss_rotation_golden_hour_milestones_and_quests_work() {
    use crate::world_boss::{
        WORLD_BOSS_HP, WORLD_BOSS_MAX_TURNS, apply_world_boss_attempt_rewards,
        build_world_boss_match_config, claim_world_boss_milestone, is_world_boss_golden_hour,
        select_world_boss_for_day,
    };
    use std::collections::BTreeSet;

    let catalog = load_live_catalog();
    let starter_id = catalog.default_starter_pet_id().unwrap().to_string();
    let mut profile = PlayerProfile::new_account_starter(&catalog, &starter_id).unwrap();

    // All 5 Form 3 campaign apex bosses rotate across 5 consecutive day buckets.
    let bosses: BTreeSet<String> = (0u64..5)
        .map(|day| {
            let b = select_world_boss_for_day(&catalog, day).unwrap();
            assert_eq!(b.form, 3);
            b.id.clone()
        })
        .collect();
    assert_eq!(bosses.len(), 5);

    let (config, boss) =
        build_world_boss_match_config(&catalog, &profile, &starter_id, 20_400).unwrap();
    assert_eq!(config.max_turns_per_match, WORLD_BOSS_MAX_TURNS);
    assert_eq!(config.pets[1].max_hp, WORLD_BOSS_HP);
    assert_eq!(boss.form, 3);

    // Non-golden hour (10:00 UTC) vs Golden hour (12:30 UTC)
    let normal_ts = 20_400 * 86_400 + 10 * 3600;
    let golden_ts = 20_400 * 86_400 + 12 * 3600 + 1800;
    assert!(!is_world_boss_golden_hour(normal_ts));
    assert!(is_world_boss_golden_hour(golden_ts));

    let beri_before = profile.beri;
    let r_normal = apply_world_boss_attempt_rewards(&mut profile, 5_000, false, normal_ts);
    assert!(!r_normal.golden_hour);
    assert_eq!(r_normal.beri_gained, 350);
    assert_eq!(profile.beri, beri_before + 350);

    let r_golden = apply_world_boss_attempt_rewards(&mut profile, 5_000, false, golden_ts);
    assert!(r_golden.golden_hour);
    assert_eq!(r_golden.beri_gained, 525);
    assert_eq!(r_golden.spirit_essence_gained, 6);

    // Milestones: claim 2,500 and 7,500 with cumulative 10,000 damage; 15,000 rejects
    let mut claimed = BTreeSet::new();
    let m1 = claim_world_boss_milestone(&mut profile, 10_000, &mut claimed, 2_500).unwrap();
    assert_eq!(m1.beri_gained, 600);
    assert_eq!(m1.tier2_orbs_gained, 1);
    assert!(matches!(
        claim_world_boss_milestone(&mut profile, 10_000, &mut claimed, 2_500),
        Err(ProgressionError::WorldBossMilestoneAlreadyClaimed(2_500))
    ));
    assert!(matches!(
        claim_world_boss_milestone(&mut profile, 10_000, &mut claimed, 15_000),
        Err(ProgressionError::WorldBossMilestoneNotReached {
            threshold: 15_000,
            ..
        })
    ));

    // Daily world boss quest is completed and claimable
    let daily_wb = claim_quest(&catalog, &mut profile, "daily_world_boss_1", golden_ts).unwrap();
    assert_eq!(daily_wb.beri_gained, 320);
}

#[test]
fn commercial_gacha_pity_shop_runes_tower_merit_and_sanctuary_work_end_to_end() {
    let catalog = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
    let starter = "fire_hac_viem_dao_01";
    let mut profile = PlayerProfile::new_account_starter(&catalog, starter).unwrap();
    let ts = 1_765_000_000u64;

    // 1. Sanctuary: Claim welcome mail, 7-day check-in, and start/claim idle expedition
    let mail_out = crate::claim_all_mail(&mut profile);
    assert_eq!(mail_out.claimed_ids.len(), 1);
    assert!(profile.beri >= 3_500);
    let checkin = crate::claim_daily_checkin(&mut profile, ts).unwrap();
    assert_eq!(checkin.day_claimed, 1);
    crate::start_expedition(
        &mut profile,
        "exp_1",
        vec![starter.into()],
        Element::Fire,
        ts,
    )
    .unwrap();
    let exp_claim = crate::claim_expedition(&mut profile, "exp_1", ts + 65).unwrap();
    assert!(exp_claim.beri_gained >= 450);

    // 2. Multi-Banner Gacha: Hard Pity at 75, 50/50 Guarantee, Form 1 drops, Spark 100
    profile.astral_tickets = 200;
    let banners = crate::list_banners(&catalog, &profile, ts);
    assert_eq!(banners.len(), 5);
    assert!(banners[0].featured_pet_rank.is_s_plus());
    assert_eq!(banners[0].featured_pet_form, 1);
    let mut max_gap_between_ssr = 0u32;
    let mut cur_gap = 0u32;
    let mut saw_featured = false;
    for batch in 0..16u64 {
        let res = crate::pull_banner(
            &catalog,
            &mut profile,
            "limited_astral_sovereign",
            10,
            9000 + batch,
            ts,
        )
        .unwrap();
        assert_eq!(res.items.len(), 10);
        for item in &res.items {
            assert_eq!(item.form, 1);
            cur_gap += 1;
            if item.was_featured || item.was_pity || item.rank.is_s_plus() {
                max_gap_between_ssr = max_gap_between_ssr.max(cur_gap);
                cur_gap = 0;
                if item.was_featured {
                    saw_featured = true;
                }
            }
        }
    }
    assert!(
        max_gap_between_ssr <= crate::HARD_PITY_LIMIT,
        "hard pity violated: gap={max_gap_between_ssr}"
    );
    assert!(
        saw_featured,
        "50/50 guarantee must award featured S+ Pet within 150 pulls"
    );

    // Redeem Spark (100 tokens -> direct featured Pet!)
    let spark_out =
        crate::redeem_banner_spark(&catalog, &mut profile, "limited_astral_sovereign", None, ts)
            .unwrap();
    assert_eq!(spark_out.spark_spent, crate::SPARK_EXCHANGE_COST);

    // 3. 5-Tab Shop + Inline Quick-Buy + Alchemy Synthesis + EXP Books + Star Awakening + 6-Slot Runes
    let sources = crate::item_sources(&catalog, &profile, "element_stones_fire", 5, ts);
    assert!(!sources.shop_offers.is_empty());
    let buy = crate::buy_shop_item(&mut profile, "beri_stone_fire", 5, ts).unwrap();
    assert_eq!(buy.total_reward_amount, 5);

    profile.spirit_essence = 10;
    let synth = crate::synthesize_material(&mut profile, "synth_spirit_to_soul", 2).unwrap();
    assert_eq!(synth.output_gained, 2);

    let books_out = crate::use_exp_books(&catalog, &mut profile, starter, 5, ts).unwrap();
    assert_eq!(books_out.levels_gained, 5);

    let merit_before = crate::compute_pet_merit(&catalog, &profile, starter)
        .unwrap()
        .total_merit;
    profile.universal_shards_s += 40;
    profile.beri += 5_000;
    let star_out = crate::awaken_pet_star(&catalog, &mut profile, starter).unwrap();
    assert_eq!(star_out.new_star, 2);

    // Forge 4 LoiSat runes across slots 1..=4 and auto-equip -> triggers 4pc set bonus!
    profile.tower_emblems += 200;
    for slot in 1..=4u8 {
        crate::forge_rune(
            &mut profile,
            crate::RuneSetKind::LoiSat,
            slot,
            777 + u64::from(slot),
        )
        .unwrap();
    }
    let eq_out = crate::auto_equip_best_runes(&mut profile, starter).unwrap();
    assert!(eq_out.equipped_runes.len() >= 4);
    let merit_after = crate::compute_pet_merit(&catalog, &profile, starter)
        .unwrap()
        .total_merit;
    assert!(merit_after > merit_before);

    // Boss Merit Suppression caps over-merit bonus at +15% (1150 pm)
    let over = crate::BossMeritSuppression::evaluate(100_000, 10_000, 15_000);
    assert!(!over.suppressed);
    assert_eq!(over.player_power_pm, 1150);

    // 4. Tactical Spire Tower: Floor 1 One-Hit Glass Boss (no_heal == true, low HP, massive ATK)
    let (f1_cfg, _sup, f1_view) =
        crate::build_tower_match_config(&catalog, &profile, "spire", 1, starter).unwrap();
    assert_eq!(
        f1_view.archetype,
        crate::BossArchetype::OneHitGlassExecutioner
    );
    assert!(f1_cfg.pets[1].no_heal);
    assert!(f1_cfg.pets[1].atk >= 160);
    let clear1 = crate::record_tower_victory(&catalog, &mut profile, "spire", 1, 101).unwrap();
    assert!(clear1.first_clear);
    let _clear2 = crate::record_tower_victory(&catalog, &mut profile, "spire", 2, 102).unwrap();
    // Floor 3 is Frozen & CountdownBomb Board -> initial_hazards populated!
    let (f3_cfg, _, f3_view) =
        crate::build_tower_match_config(&catalog, &profile, "spire", 3, starter).unwrap();
    assert_eq!(f3_view.archetype, crate::BossArchetype::FrozenBombBoard);
    assert!(!f3_cfg.initial_hazards.is_empty());

    let sweep = crate::sweep_tower_daily(&mut profile, ts).unwrap();
    assert_eq!(sweep.floors_swept, 2);
}
