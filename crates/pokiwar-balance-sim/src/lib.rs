//! Headless AI-vs-AI balance simulator for the Pokiwar 11-Rank × 3-Form pet catalog.
#![forbid(unsafe_code)]

pub mod catalog;
pub mod report;
pub mod sim;

pub use catalog::{
    CardCatalogEntry, CardsFile, Catalog, CatalogError, LoadoutCatalogEntry, LoadoutsFile,
    PassiveCatalogEntry, PetCatalogEntry, PetRank, PetsFile, RageSkillCatalogEntry, RigArchetype,
    SkillsFile, default_catalog_dir,
};
pub use report::{format_json, format_markdown};
pub use sim::{
    BalanceFlag, BalanceFlagKind, CardStatsReport, CohortStatsReport, ELEMENTS_ORDER,
    ElementCellStats, ElementMatrixReport, ElementSummaryStats, MatchSummaryReport, PetStatsReport,
    RageSkillStatsReport, RankFilter, SimOptions, SimulationReport, compute_balance_flags,
    run_simulation,
};

#[cfg(test)]
mod tests {
    use pokiwar_combat_core::{
        BattleEvent, Cost, Element, LoadoutCardEffect, PassiveEffect, Side, apply_action,
        choose_ai_action, start_match,
    };

    use super::*;

    fn load_live_catalog() -> Catalog {
        Catalog::load_from_dir(&default_catalog_dir()).expect("live catalog must load")
    }

    #[test]
    fn loads_and_validates_live_approved_pet_catalog() {
        let catalog = load_live_catalog();
        assert_eq!(catalog.pets.len(), 192);
        assert_eq!(catalog.pets.len() % 3, 0);
        let s_plus_count = catalog
            .pets
            .iter()
            .filter(|p| p.rank.has_ultimate())
            .count();
        assert_eq!(catalog.cards.len(), s_plus_count);
        assert_eq!(catalog.passives.len(), catalog.pets.len());
        assert_eq!(catalog.rage_skills.len(), catalog.pets.len());
        assert_eq!(catalog.loadouts.len(), catalog.pets.len());
        for rank in [PetRank::D, PetRank::C, PetRank::B, PetRank::A, PetRank::S] {
            for form in 1..=3u8 {
                assert!(
                    !catalog.pets_in_cohort(rank, form).is_empty(),
                    "missing cohort ({}, F{form})",
                    rank.as_str()
                );
            }
        }
    }

    #[test]
    fn rejects_invalid_catalogs() {
        let dir = default_catalog_dir();
        let pets_raw: PetsFile =
            serde_json::from_str(&std::fs::read_to_string(dir.join("pets.json")).unwrap()).unwrap();
        let cards_raw: CardsFile =
            serde_json::from_str(&std::fs::read_to_string(dir.join("cards.json")).unwrap())
                .unwrap();
        let skills_raw: SkillsFile =
            serde_json::from_str(&std::fs::read_to_string(dir.join("skills.json")).unwrap())
                .unwrap();
        let loadouts_raw: LoadoutsFile =
            serde_json::from_str(&std::fs::read_to_string(dir.join("loadouts.json")).unwrap())
                .unwrap();

        // Case 1: evolution cycle
        let mut cyclic_pets = pets_raw.clone();
        cyclic_pets.pets[0].evolves_from = Some(cyclic_pets.pets[2].id.clone());
        assert!(
            Catalog::from_parts(
                cyclic_pets,
                cards_raw.clone(),
                skills_raw.clone(),
                loadouts_raw.clone()
            )
            .is_err()
        );

        // Case 2: Sub-S pet assigned an Ultimate Card
        let mut bad_loadouts = loadouts_raw.clone();
        bad_loadouts.loadouts[0].ultimate_card_id = Some("tide_ripple_guard".to_string());
        assert!(
            Catalog::from_parts(
                pets_raw.clone(),
                cards_raw.clone(),
                skills_raw.clone(),
                bad_loadouts
            )
            .is_err()
        );

        // Case 3: duplicate pet ID
        let mut dup_pets = pets_raw.clone();
        dup_pets.pets[1].id = dup_pets.pets[0].id.clone();
        assert!(
            Catalog::from_parts(
                dup_pets,
                cards_raw.clone(),
                skills_raw.clone(),
                loadouts_raw.clone()
            )
            .is_err()
        );

        // Case 4: stat regression across forms
        let mut regressed_pets = pets_raw;
        regressed_pets.pets[1].atk = regressed_pets.pets[0].atk;
        assert!(Catalog::from_parts(regressed_pets, cards_raw, skills_raw, loadouts_raw).is_err());
    }

    #[test]
    fn simulation_is_100_percent_deterministic_for_same_seed_and_handles_singleton_cohorts() {
        let catalog = load_live_catalog();
        // Singleton cohort (D has 1 line -> n < 2) completes cleanly with 0 matches & 0 flags.
        let d_report = run_simulation(
            &catalog,
            SimOptions {
                rank: RankFilter::Rank(PetRank::D),
                form: None,
                games_per_pair: 4,
                seed: 2026,
            },
        )
        .unwrap();
        assert_eq!(d_report.summary.total_matches, 0);
        assert!(d_report.balance_flags.is_empty());

        // Multi-pet cohort (Rank C, Form 1: 8 pets) is 100% deterministic.
        let c_count = u32::try_from(catalog.pets_in_cohort(PetRank::C, 1).len()).unwrap();
        let games_per_pair = 4;
        let opts = SimOptions {
            rank: RankFilter::Rank(PetRank::C),
            form: Some(1),
            games_per_pair,
            seed: 2026,
        };
        let first = run_simulation(&catalog, opts).unwrap();
        let second = run_simulation(&catalog, opts).unwrap();
        assert_eq!(first, second);
        let expected_pairs = c_count * (c_count - 1) / 2;
        assert_eq!(first.summary.total_matches, expected_pairs * games_per_pair);
        for pet in &first.cohorts[0].pets {
            assert_eq!(pet.games, (c_count - 1) * games_per_pair);
        }
    }

    #[test]
    fn balance_flags_trigger_on_extremes_and_unused_cards_or_rage_skills() {
        let catalog = load_live_catalog();
        let mut report = run_simulation(
            &catalog,
            SimOptions {
                rank: RankFilter::Rank(PetRank::C),
                form: Some(1),
                games_per_pair: 2,
                seed: 7,
            },
        )
        .unwrap();
        report.cohorts[0].pets[0].winrate_pct = 75.0;
        report.cohorts[0].pets[1].winrate_pct = 25.0;
        report.summary.turn_limit_pct = 15.0;
        // Inject a synthetic card matching the played (C, F1) cohort with 0 activations to verify UnusedCard flag.
        report.cards.push(CardStatsReport {
            card_id: "synthetic_unused".to_string(),
            name: "Unused".to_string(),
            element: Some(Element::Water),
            pet_rank: PetRank::C,
            pet_form: 1,
            activations: 0,
            matches_used: 0,
            wins_when_used: 0,
            winrate_when_used_pct: 0.0,
        });
        let c_skill = report
            .rage_skills
            .iter_mut()
            .find(|s| s.pet_rank == PetRank::C && s.pet_form == 1)
            .unwrap();
        c_skill.activations = 0;

        let flags = compute_balance_flags(&report);
        assert!(
            flags
                .iter()
                .any(|f| f.kind == BalanceFlagKind::PetWinrateHigh)
        );
        assert!(
            flags
                .iter()
                .any(|f| f.kind == BalanceFlagKind::PetWinrateLow)
        );
        assert!(
            flags
                .iter()
                .any(|f| f.kind == BalanceFlagKind::HighTurnLimitRate)
        );
        assert!(flags.iter().any(|f| f.kind == BalanceFlagKind::UnusedCard));
        assert!(
            flags
                .iter()
                .any(|f| f.kind == BalanceFlagKind::UnusedRageSkill)
        );
    }

    #[test]
    fn synthetic_eleven_rank_by_three_form_tournament_proves_monotonic_power_progression() {
        type StatTuple = (u32, u32, u32, u32, u32);
        // Canonical midpoints of RANK_PROFILES[rank].statBands[form] across all 11 ranks × 3 forms.
        let band_mids: [(PetRank, [StatTuple; 3]); 11] = [
            (
                PetRank::D,
                [
                    (920, 46, 28, 91, 310),
                    (1065, 53, 33, 98, 362),
                    (1230, 62, 38, 105, 420),
                ],
            ),
            (
                PetRank::C,
                [
                    (1035, 52, 33, 95, 357),
                    (1200, 61, 38, 102, 415),
                    (1385, 70, 44, 109, 477),
                ],
            ),
            (
                PetRank::B,
                [
                    (1160, 59, 38, 99, 410),
                    (1345, 68, 44, 107, 472),
                    (1555, 79, 51, 114, 545),
                ],
            ),
            (
                PetRank::A,
                [
                    (1310, 66, 44, 103, 467),
                    (1525, 78, 51, 111, 540),
                    (1765, 89, 58, 119, 620),
                ],
            ),
            (
                PetRank::S,
                [
                    (1485, 76, 51, 108, 535),
                    (1735, 88, 58, 116, 620),
                    (2005, 102, 67, 124, 715),
                ],
            ),
            (
                PetRank::Legendary,
                [
                    (1685, 86, 58, 113, 615),
                    (1965, 100, 67, 121, 710),
                    (2275, 116, 76, 129, 820),
                ],
            ),
            (
                PetRank::Mega,
                [
                    (1915, 98, 67, 118, 705),
                    (2235, 114, 76, 126, 815),
                    (2590, 132, 87, 134, 942),
                ],
            ),
            (
                PetRank::MegaS,
                [
                    (2175, 112, 76, 123, 810),
                    (2540, 130, 87, 131, 937),
                    (2945, 150, 99, 139, 1080),
                ],
            ),
            (
                PetRank::Galaxy,
                [
                    (2480, 127, 87, 128, 932),
                    (2895, 148, 99, 136, 1075),
                    (3355, 171, 112, 144, 1240),
                ],
            ),
            (
                PetRank::Titan,
                [
                    (2825, 145, 99, 133, 1070),
                    (3295, 169, 112, 141, 1235),
                    (3815, 195, 127, 149, 1425),
                ],
            ),
            (
                PetRank::Ancient,
                [
                    (3220, 166, 112, 138, 1230),
                    (3765, 193, 127, 146, 1420),
                    (4370, 224, 144, 154, 1637),
                ],
            ),
        ];

        let mut pets = Vec::new();
        let mut cards = Vec::new();
        let mut passives = Vec::new();
        let mut rage_skills = Vec::new();
        let mut loadouts = Vec::new();

        for (rank, forms) in band_mids {
            let r_slug = rank.as_str().to_ascii_lowercase();
            let line = format!("synth_{r_slug}_line");
            for (idx, (hp, atk, def, speed, shield)) in forms.into_iter().enumerate() {
                let form = (idx + 1) as u8;
                let id = format!("synth_{r_slug}_f{form}");
                let evolves_from = if form == 1 {
                    None
                } else {
                    Some(format!("synth_{r_slug}_f{}", form - 1))
                };
                let passive_id = format!("{id}_passive");
                let rage_id = format!("{id}_rage");
                let ultimate_card_id = if rank.has_ultimate() {
                    let cid = format!("{id}_ult");
                    let s_step = rank.rank_index().saturating_sub(4) as u32;
                    cards.push(CardCatalogEntry {
                        id: cid.clone(),
                        name: format!("Ult {id}"),
                        element: Some(Element::Metal),
                        owner_pet_id: Some(id.clone()),
                        pet_rank: rank,
                        pet_form: form,
                        description: "Synthetic S+ ultimate".to_string(),
                        cost: Cost {
                            mana: (36 + s_step * 3).min(60) as u16,
                            rage: 0,
                            elemental_charge: 10,
                        },
                        cooldown: 3,
                        ends_turn: false,
                        effect: LoadoutCardEffect::PowerStrike {
                            base: 140 + s_step * 35 + u32::from(form) * 24,
                            self_status: None,
                            target_status: None,
                        },
                        board_impact: None,
                        ultimate_rule: None,
                        cinema_style: None,
                        atk_scale_pm: Some((1800 + s_step * 180 + u32::from(form) * 120) as u16),
                        armor_pierce_pm: Some(150),
                        heal_max_hp_pm: None,
                        bypass_shield: None,
                    });
                    Some(cid)
                } else {
                    None
                };

                passives.push(PassiveCatalogEntry {
                    id: passive_id.clone(),
                    name: format!("Passive {id}"),
                    element: Element::Metal,
                    description: "Synthetic passive".to_string(),
                    effect: PassiveEffect::ElementalMastery {
                        bonus_pm: 100 + (rank.rank_index() as u16) * 10 + u16::from(form) * 10,
                    },
                });
                rage_skills.push(RageSkillCatalogEntry {
                    id: rage_id.clone(),
                    name: format!("Rage {id}"),
                    element: Element::Metal,
                    description: "Synthetic rage".to_string(),
                    rage_cost: 95,
                    ends_turn: true,
                    effect: LoadoutCardEffect::PowerStrike {
                        base: 75 + (rank.rank_index() as u32) * 12 + u32::from(form) * 12,
                        self_status: None,
                        target_status: None,
                    },
                    board_impact: None,
                    atk_scale_pm: None,
                    armor_pierce_pm: None,
                    heal_max_hp_pm: None,
                    bypass_shield: None,
                });
                pets.push(PetCatalogEntry {
                    id: id.clone(),
                    name: format!("Synth {} F{form}", rank.as_str()),
                    element: Element::Metal,
                    rank,
                    form,
                    progression_type: "evolvable".to_string(),
                    studio_key: None,
                    evolution_line: line.clone(),
                    evolves_from,
                    rig_archetype: RigArchetype::Walker,
                    vfx_profile: format!("vfx_{id}"),
                    native_facing: Some("right".to_string()),
                    combat_role: None,
                    max_hp: hp,
                    atk,
                    def,
                    speed,
                    max_shield: shield,
                    max_mana: 100,
                    max_rage: 100,
                    max_elemental_charge: 100,
                    normal_atk_pm: 1000,
                    elemental_atk_pm: 1000,
                    skill_power_pm: 1000,
                    def_efficiency_pm: 1000,
                    armor_pierce_pm: 0,
                    crit_rate_pm: 100,
                    crit_dmg_pm: 1500,
                    crit_resist_pm: 0,
                    lifesteal_pm: 0,
                    heal_shield_pm: 1000,
                    thorns_pm: 0,
                    mana_efficiency_pm: 1000,
                    rage_efficiency_pm: 1000,
                    board_yield_pm: 1000,
                });
                loadouts.push(LoadoutCatalogEntry {
                    pet_id: id,
                    element: Element::Metal,
                    passive_id,
                    rage_skill_id: rage_id,
                    ultimate_card_id,
                });
            }
        }

        let catalog = Catalog::from_parts(
            PetsFile {
                schema_version: 1,
                pets,
            },
            CardsFile {
                schema_version: 1,
                cards,
            },
            SkillsFile {
                schema_version: 1,
                passives,
                rage_skills,
            },
            LoadoutsFile {
                schema_version: 2,
                loadouts,
            },
        )
        .expect("synthetic 11-rank × 3-form catalog must validate");
        assert_eq!(catalog.pets.len(), 33);
        assert_eq!(catalog.cards.len(), 21);

        // Adjacent cross-rank tournament across all 10 rank steps (D<C<B<A<S<legendary<mega<mega_s<galaxy<titan<ancient)
        // for every form 1, 2, 3 -> higher rank must decisively beat lower rank (>= 60% winrate, 0 crashes).
        for form in 1..=3u8 {
            for pair in PetRank::ALL.windows(2) {
                let lower = format!("synth_{}_f{form}", pair[0].as_str().to_ascii_lowercase());
                let higher = format!("synth_{}_f{form}", pair[1].as_str().to_ascii_lowercase());
                let mut higher_wins = 0u32;
                let total_games = 30u32;
                for game in 0..total_games {
                    let (left, right, higher_side) = if game % 2 == 0 {
                        (&higher, &lower, Side::Player)
                    } else {
                        (&lower, &higher, Side::Opponent)
                    };
                    let cfg = catalog
                        .build_duel_config(left, right, Side::Player)
                        .unwrap();
                    let seed = 7000
                        + u64::from(form) * 1000
                        + (pair[0].rank_index() as u64) * 50
                        + u64::from(game);
                    let mut state = start_match(seed, &cfg).unwrap().next_state;
                    let mut winner = None;
                    for _ in 0..360 {
                        let act = choose_ai_action(&state, &cfg);
                        let res = apply_action(&state, &cfg, act).unwrap();
                        for env in &res.events {
                            if let BattleEvent::MatchEnded { winner: w, .. } = env.event {
                                winner = Some(w);
                            }
                        }
                        state = res.next_state;
                        if winner.is_some() {
                            break;
                        }
                    }
                    let outcome = winner.expect("duel must finish cleanly with 0 crashes");
                    if outcome == Some(higher_side) {
                        higher_wins += 1;
                    }
                }
                assert!(
                    higher_wins * 100 >= total_games * 60,
                    "expected {} F{form} to beat {} F{form}: won {higher_wins}/{total_games}",
                    pair[1].as_str(),
                    pair[0].as_str()
                );
            }
        }
    }
}
