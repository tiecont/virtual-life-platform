//! Headless AI-vs-AI balance simulator for the Pokiwar pet catalog.
#![forbid(unsafe_code)]

pub mod catalog;
pub mod report;
pub mod sim;

pub use catalog::{
    CardCatalogEntry, CardsFile, Catalog, CatalogError, LoadoutCatalogEntry, LoadoutsFile,
    PassiveCatalogEntry, PetCatalogEntry, PetTier, PetsFile, RageSkillCatalogEntry, RigArchetype,
    SkillsFile, default_catalog_dir,
};
pub use report::{format_json, format_markdown};
pub use sim::{
    BalanceFlag, BalanceFlagKind, CardStatsReport, ELEMENTS_ORDER, ElementCellStats,
    ElementMatrixReport, ElementSummaryStats, MatchSummaryReport, PetStatsReport,
    RageSkillStatsReport, SimOptions, SimulationReport, TierFilter, TierStatsReport,
    compute_balance_flags, run_simulation,
};

#[cfg(test)]
mod tests {
    use super::*;

    fn load_live_catalog() -> Catalog {
        Catalog::load_from_dir(&default_catalog_dir()).expect("live catalog must load")
    }

    #[test]
    fn loads_and_validates_live_approved_pet_catalog() {
        let catalog = load_live_catalog();
        let evolvable_count = catalog.pets.iter().filter(|p| !p.fixed_legendary).count();
        let non_basic_count = catalog
            .pets
            .iter()
            .filter(|p| p.tier != PetTier::Basic)
            .count();
        assert!(catalog.pets.len() >= 6);
        assert_eq!(evolvable_count % 3, 0);
        assert_eq!(catalog.cards.len(), non_basic_count);
        assert_eq!(catalog.passives.len(), catalog.pets.len());
        assert_eq!(catalog.rage_skills.len(), catalog.pets.len());
        assert_eq!(catalog.loadouts.len(), catalog.pets.len());
        for tier in PetTier::ALL {
            assert!(!catalog.pets_in_tier(tier).is_empty());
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

        // Case 2: Basic pet assigned an Ultimate Card
        let mut bad_loadouts = loadouts_raw.clone();
        bad_loadouts.loadouts[0].ultimate_card_id = Some("prism_geode_quake".to_string());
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

        // Case 4: stat regression across tiers
        let mut regressed_pets = pets_raw;
        regressed_pets.pets[1].atk = regressed_pets.pets[0].atk;
        assert!(Catalog::from_parts(regressed_pets, cards_raw, skills_raw, loadouts_raw).is_err());
    }

    #[test]
    fn simulation_is_100_percent_deterministic_for_same_seed() {
        let catalog = load_live_catalog();
        let basic_count = u32::try_from(catalog.pets_in_tier(PetTier::Basic).len()).unwrap();
        let games_per_pair = 4;
        let opts = SimOptions {
            tier: TierFilter::Basic,
            games_per_pair,
            seed: 2026,
        };
        let first = run_simulation(&catalog, opts).unwrap();
        let second = run_simulation(&catalog, opts).unwrap();
        assert_eq!(first, second);
        let expected_pairs = basic_count * (basic_count - 1) / 2;
        assert_eq!(first.summary.total_matches, expected_pairs * games_per_pair);
        // 50/50 alternating starts -> each pet has (n - 1) * games_per_pair games.
        for pet in &first.tiers[0].pets {
            assert_eq!(pet.games, (basic_count - 1) * games_per_pair);
        }
    }

    #[test]
    fn balance_flags_trigger_on_extremes_and_unused_cards_or_rage_skills() {
        let catalog = load_live_catalog();
        let mut report = run_simulation(
            &catalog,
            SimOptions {
                tier: TierFilter::S,
                games_per_pair: 2,
                seed: 7,
            },
        )
        .unwrap();
        report.tiers[0].pets[0].winrate_pct = 75.0;
        report.tiers[0].pets[1].winrate_pct = 25.0;
        report.summary.turn_limit_pct = 15.0;
        report.cards[0].activations = 0;
        let s_skill = report
            .rage_skills
            .iter_mut()
            .find(|s| s.pet_tier == PetTier::S)
            .unwrap();
        s_skill.activations = 0;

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
}
