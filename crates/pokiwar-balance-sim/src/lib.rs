//! Headless AI-vs-AI balance simulator for the Pokiwar ranked catalog.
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
    fn loads_and_validates_live_31_pet_catalog() {
        let catalog = load_live_catalog();
        assert_eq!(catalog.pets.len(), 31);
        assert_eq!(catalog.cards.len(), 10);
        assert_eq!(catalog.passives.len(), 21);
        assert_eq!(catalog.rage_skills.len(), 21);
        assert_eq!(catalog.loadouts.len(), 31);
        for tier in PetTier::ALL {
            assert_eq!(
                catalog.pets_in_tier(tier).len(),
                if tier == PetTier::Basic { 21 } else { 5 }
            );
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
        bad_loadouts.loadouts[0].ultimate_card_id = Some("iron_edge".to_string());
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

        // Case 4: stat regression across common forms
        let mut regressed_pets = pets_raw;
        let first = regressed_pets.pets[0].clone();
        regressed_pets
            .pets
            .iter_mut()
            .find(|p| p.evolves_from.as_ref() == Some(&first.id))
            .unwrap()
            .atk = first.atk;
        assert!(Catalog::from_parts(regressed_pets, cards_raw, skills_raw, loadouts_raw).is_err());
    }

    #[test]
    fn simulation_is_100_percent_deterministic_for_same_seed() {
        let catalog = load_live_catalog();
        let opts = SimOptions {
            tier: TierFilter::Basic,
            games_per_pair: 4,
            seed: 2026,
        };
        let first = run_simulation(&catalog, opts).unwrap();
        let second = run_simulation(&catalog, opts).unwrap();
        assert_eq!(first, second);
        assert_eq!(first.summary.total_matches, 252);
        // 50/50 alternating starts -> each pet has 24 games (6 opponents * 4 games).
        for pet in &first.tiers[0].pets {
            assert_eq!(pet.games, 24);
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
