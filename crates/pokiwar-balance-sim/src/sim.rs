use std::collections::{HashMap, HashSet};

use pokiwar_combat_core::{
    BattleEvent, CombatError, Element, MatchEndReason, Side, apply_action, choose_ai_action,
    start_match,
};
use serde::{Deserialize, Serialize};

use crate::catalog::{Catalog, PetRank};

pub const ELEMENTS_ORDER: [Element; 5] = [
    Element::Metal,
    Element::Wood,
    Element::Water,
    Element::Fire,
    Element::Earth,
];

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RankFilter {
    All,
    Rank(PetRank),
}

impl RankFilter {
    #[must_use]
    pub fn ranks(self) -> Vec<PetRank> {
        match self {
            Self::All => PetRank::ALL.to_vec(),
            Self::Rank(rank) => vec![rank],
        }
    }

    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Rank(rank) => rank.as_str(),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SimOptions {
    pub rank: RankFilter,
    pub form: Option<u8>,
    pub games_per_pair: u32,
    pub seed: u64,
}

impl SimOptions {
    #[must_use]
    pub fn forms(self) -> Vec<u8> {
        match self.form {
            Some(f) if (1..=3).contains(&f) => vec![f],
            _ => vec![1, 2, 3],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PetStatsReport {
    pub pet_id: String,
    pub name: String,
    pub element: Element,
    pub rank: PetRank,
    pub form: u8,
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
    pub games: u32,
    pub winrate_pct: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CohortStatsReport {
    pub rank: PetRank,
    pub form: u8,
    pub pets: Vec<PetStatsReport>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ElementCellStats {
    pub attacker: Element,
    pub defender: Element,
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
    pub games: u32,
    pub winrate_pct: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ElementSummaryStats {
    pub element: Element,
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
    pub games: u32,
    pub winrate_pct: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ElementMatrixReport {
    pub cells: Vec<ElementCellStats>,
    pub totals: Vec<ElementSummaryStats>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CardStatsReport {
    pub card_id: String,
    pub name: String,
    pub element: Option<Element>,
    pub pet_rank: PetRank,
    pub pet_form: u8,
    pub activations: u32,
    pub matches_used: u32,
    pub wins_when_used: u32,
    pub winrate_when_used_pct: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RageSkillStatsReport {
    pub skill_id: String,
    pub name: String,
    pub element: Element,
    pub pet_rank: PetRank,
    pub pet_form: u8,
    pub activations: u32,
    pub matches_used: u32,
    pub wins_when_used: u32,
    pub winrate_when_used_pct: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MatchSummaryReport {
    pub total_matches: u32,
    pub total_turns: u64,
    pub avg_turns: f64,
    pub first_actor_wins: u32,
    pub first_actor_losses: u32,
    pub first_actor_draws: u32,
    pub first_actor_winrate_pct: f64,
    pub knockout_matches: u32,
    pub knockout_pct: f64,
    pub turn_limit_matches: u32,
    pub turn_limit_pct: f64,
    pub draw_matches: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BalanceFlagKind {
    PetWinrateHigh,
    PetWinrateLow,
    HighTurnLimitRate,
    UnusedCard,
    UnusedRageSkill,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BalanceFlag {
    pub kind: BalanceFlagKind,
    pub subject: String,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SimulationReport {
    pub seed: u64,
    pub rank_filter: RankFilter,
    pub form_filter: Option<u8>,
    pub games_per_pair: u32,
    pub cohorts: Vec<CohortStatsReport>,
    pub element_matrix: ElementMatrixReport,
    pub cards: Vec<CardStatsReport>,
    pub rage_skills: Vec<RageSkillStatsReport>,
    pub summary: MatchSummaryReport,
    pub balance_flags: Vec<BalanceFlag>,
}

#[derive(Default)]
struct PetCounter {
    wins: u32,
    losses: u32,
    draws: u32,
}

#[derive(Default)]
struct CardCounter {
    activations: u32,
    matches_used: u32,
    wins_when_used: u32,
}

#[derive(Default)]
struct PairCounter {
    wins: u32,
    losses: u32,
    draws: u32,
}

pub fn pct(numerator: u64, denominator: u64) -> f64 {
    if denominator == 0 {
        0.0
    } else {
        (numerator as f64) * 100.0 / (denominator as f64)
    }
}

fn mix64(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9E37_79B9_7F4A_7C15);
    x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    x ^ (x >> 31)
}

fn match_seed(base_seed: u64, cohort_ord: u64, pair_ord: u64, game_idx: u64) -> u64 {
    let a = mix64(base_seed ^ cohort_ord.wrapping_mul(0x517C_C1B7_2722_0A95));
    let b = mix64(a ^ pair_ord.wrapping_mul(0x9E37_79B9_7F4A_7C15));
    mix64(b ^ game_idx.wrapping_mul(0xBF58_476D_1CE4_E5B9))
}

fn element_index(element: Element) -> usize {
    ELEMENTS_ORDER
        .iter()
        .position(|&e| e == element)
        .expect("all 5 elements are present")
}

pub fn run_simulation(
    catalog: &Catalog,
    options: SimOptions,
) -> Result<SimulationReport, CombatError> {
    let mut pet_counters: HashMap<String, PetCounter> = catalog
        .pets
        .iter()
        .map(|pet| (pet.id.clone(), PetCounter::default()))
        .collect();
    let mut card_counters: HashMap<String, CardCounter> = catalog
        .cards
        .iter()
        .map(|card| (card.id.clone(), CardCounter::default()))
        .collect();
    let mut rage_counters: HashMap<String, CardCounter> = catalog
        .rage_skills
        .iter()
        .map(|skill| (skill.id.clone(), CardCounter::default()))
        .collect();
    let mut matrix = std::array::from_fn::<_, 5, _>(|_| {
        std::array::from_fn::<_, 5, _>(|_| PairCounter::default())
    });

    let mut total_matches: u32 = 0;
    let mut total_turns: u64 = 0;
    let mut first_actor_wins: u32 = 0;
    let mut first_actor_losses: u32 = 0;
    let mut first_actor_draws: u32 = 0;
    let mut knockout_matches: u32 = 0;
    let mut turn_limit_matches: u32 = 0;
    let mut draw_matches: u32 = 0;

    let active_ranks = options.rank.ranks();
    let active_forms = options.forms();

    let mut cohort_ord: u64 = 0;
    for &rank in &active_ranks {
        for &form in &active_forms {
            let cohort_pets = catalog.pets_in_cohort(rank, form);
            if cohort_pets.is_empty() {
                continue;
            }
            // Cohorts with n < 2 (e.g. single-line D or S right now) produce 0 pairs and 0 flags.
            if cohort_pets.len() >= 2 {
                let mut pair_ord: u64 = 0;
                for i in 0..cohort_pets.len() {
                    for j in (i + 1)..cohort_pets.len() {
                        let pet_a = cohort_pets[i];
                        let pet_b = cohort_pets[j];
                        for game in 0..options.games_per_pair {
                            // Alternate seats and always grant first move to Side::Player so
                            // each pet goes first exactly 50% of the time in each matchup.
                            let (left_pet, right_pet) = if game % 2 == 0 {
                                (pet_a, pet_b)
                            } else {
                                (pet_b, pet_a)
                            };
                            let config = catalog
                                .build_duel_config(&left_pet.id, &right_pet.id, Side::Player)
                                .map_err(|_| CombatError::InvalidConfig)?;

                            let seed =
                                match_seed(options.seed, cohort_ord, pair_ord, u64::from(game));
                            let opened = start_match(seed, &config)?;
                            let first_actor = opened
                                .events
                                .iter()
                                .find_map(|env| match env.event {
                                    BattleEvent::MatchStarted { first_actor, .. } => {
                                        Some(first_actor)
                                    }
                                    _ => None,
                                })
                                .unwrap_or(Side::Player);

                            let mut state = opened.next_state;
                            let mut player_used = HashSet::<String>::new();
                            let mut opponent_used = HashSet::<String>::new();
                            let mut player_rage_used = HashSet::<String>::new();
                            let mut opponent_rage_used = HashSet::<String>::new();
                            let mut ended: Option<(Option<Side>, MatchEndReason, u16)> = None;

                            let action_limit = usize::from(config.max_turns_per_match) * 6;
                            for _ in 0..action_limit {
                                let action = choose_ai_action(&state, &config);
                                let res = apply_action(&state, &config, action)?;
                                for env in &res.events {
                                    match &env.event {
                                        BattleEvent::CardCutInTriggered {
                                            actor, card_id, ..
                                        } => {
                                            if let Some(counter) = card_counters.get_mut(card_id) {
                                                counter.activations += 1;
                                            }
                                            match actor {
                                                Side::Player => {
                                                    player_used.insert(card_id.clone());
                                                }
                                                Side::Opponent => {
                                                    opponent_used.insert(card_id.clone());
                                                }
                                            }
                                        }
                                        BattleEvent::RageSkillTriggered {
                                            actor, skill_id, ..
                                        } => {
                                            if let Some(counter) = rage_counters.get_mut(skill_id) {
                                                counter.activations += 1;
                                            }
                                            match actor {
                                                Side::Player => {
                                                    player_rage_used.insert(skill_id.clone());
                                                }
                                                Side::Opponent => {
                                                    opponent_rage_used.insert(skill_id.clone());
                                                }
                                            }
                                        }
                                        BattleEvent::MatchEnded {
                                            winner,
                                            reason,
                                            turn_number,
                                        } => {
                                            ended = Some((*winner, *reason, *turn_number));
                                        }
                                        _ => {}
                                    }
                                }
                                state = res.next_state;
                                if ended.is_some() {
                                    break;
                                }
                            }

                            let (winner, reason, turn_number) =
                                ended.ok_or(CombatError::InvalidState)?;

                            total_matches += 1;
                            total_turns += u64::from(turn_number);
                            match reason {
                                MatchEndReason::Knockout => knockout_matches += 1,
                                MatchEndReason::TurnLimit => turn_limit_matches += 1,
                            }

                            let left_el = element_index(left_pet.element);
                            let right_el = element_index(right_pet.element);
                            match winner {
                                Some(Side::Player) => {
                                    pet_counters.get_mut(&left_pet.id).unwrap().wins += 1;
                                    pet_counters.get_mut(&right_pet.id).unwrap().losses += 1;
                                    matrix[left_el][right_el].wins += 1;
                                    matrix[right_el][left_el].losses += 1;
                                    if first_actor == Side::Player {
                                        first_actor_wins += 1;
                                    } else {
                                        first_actor_losses += 1;
                                    }
                                }
                                Some(Side::Opponent) => {
                                    pet_counters.get_mut(&left_pet.id).unwrap().losses += 1;
                                    pet_counters.get_mut(&right_pet.id).unwrap().wins += 1;
                                    matrix[left_el][right_el].losses += 1;
                                    matrix[right_el][left_el].wins += 1;
                                    if first_actor == Side::Opponent {
                                        first_actor_wins += 1;
                                    } else {
                                        first_actor_losses += 1;
                                    }
                                }
                                None => {
                                    draw_matches += 1;
                                    first_actor_draws += 1;
                                    pet_counters.get_mut(&left_pet.id).unwrap().draws += 1;
                                    pet_counters.get_mut(&right_pet.id).unwrap().draws += 1;
                                    matrix[left_el][right_el].draws += 1;
                                    matrix[right_el][left_el].draws += 1;
                                }
                            }

                            for card_id in player_used {
                                if let Some(counter) = card_counters.get_mut(&card_id) {
                                    counter.matches_used += 1;
                                    if winner == Some(Side::Player) {
                                        counter.wins_when_used += 1;
                                    }
                                }
                            }
                            for card_id in opponent_used {
                                if let Some(counter) = card_counters.get_mut(&card_id) {
                                    counter.matches_used += 1;
                                    if winner == Some(Side::Opponent) {
                                        counter.wins_when_used += 1;
                                    }
                                }
                            }
                            for skill_id in player_rage_used {
                                if let Some(counter) = rage_counters.get_mut(&skill_id) {
                                    counter.matches_used += 1;
                                    if winner == Some(Side::Player) {
                                        counter.wins_when_used += 1;
                                    }
                                }
                            }
                            for skill_id in opponent_rage_used {
                                if let Some(counter) = rage_counters.get_mut(&skill_id) {
                                    counter.matches_used += 1;
                                    if winner == Some(Side::Opponent) {
                                        counter.wins_when_used += 1;
                                    }
                                }
                            }
                        }
                        pair_ord += 1;
                    }
                }
            }
            cohort_ord += 1;
        }
    }

    let mut cohorts = Vec::new();
    for &rank in &active_ranks {
        for &form in &active_forms {
            let cohort_pets = catalog.pets_in_cohort(rank, form);
            if cohort_pets.is_empty() {
                continue;
            }
            let mut pets = Vec::with_capacity(cohort_pets.len());
            for pet in cohort_pets {
                let c = &pet_counters[&pet.id];
                let games = c.wins + c.losses + c.draws;
                pets.push(PetStatsReport {
                    pet_id: pet.id.clone(),
                    name: pet.name.clone(),
                    element: pet.element,
                    rank: pet.rank,
                    form: pet.form,
                    wins: c.wins,
                    losses: c.losses,
                    draws: c.draws,
                    games,
                    winrate_pct: pct(u64::from(c.wins), u64::from(games)),
                });
            }
            cohorts.push(CohortStatsReport { rank, form, pets });
        }
    }

    let mut cells = Vec::with_capacity(25);
    let mut totals = Vec::with_capacity(5);
    for (row_idx, &attacker) in ELEMENTS_ORDER.iter().enumerate() {
        let mut total_w = 0u32;
        let mut total_l = 0u32;
        let mut total_d = 0u32;
        for (col_idx, &defender) in ELEMENTS_ORDER.iter().enumerate() {
            let cell = &matrix[row_idx][col_idx];
            let games = cell.wins + cell.losses + cell.draws;
            total_w += cell.wins;
            total_l += cell.losses;
            total_d += cell.draws;
            cells.push(ElementCellStats {
                attacker,
                defender,
                wins: cell.wins,
                losses: cell.losses,
                draws: cell.draws,
                games,
                winrate_pct: pct(u64::from(cell.wins), u64::from(games)),
            });
        }
        let total_games = total_w + total_l + total_d;
        totals.push(ElementSummaryStats {
            element: attacker,
            wins: total_w,
            losses: total_l,
            draws: total_d,
            games: total_games,
            winrate_pct: pct(u64::from(total_w), u64::from(total_games)),
        });
    }

    let cards: Vec<CardStatsReport> = catalog
        .cards
        .iter()
        .map(|card| {
            let c = &card_counters[&card.id];
            CardStatsReport {
                card_id: card.id.clone(),
                name: card.name.clone(),
                element: card.element,
                pet_rank: card.pet_rank,
                pet_form: card.pet_form,
                activations: c.activations,
                matches_used: c.matches_used,
                wins_when_used: c.wins_when_used,
                winrate_when_used_pct: pct(u64::from(c.wins_when_used), u64::from(c.matches_used)),
            }
        })
        .collect();

    let rage_skills: Vec<RageSkillStatsReport> = catalog
        .rage_skills
        .iter()
        .map(|skill| {
            let c = &rage_counters[&skill.id];
            let (pet_rank, pet_form) = catalog
                .rank_form_for_rage_skill(&skill.id)
                .unwrap_or((PetRank::C, 1));
            RageSkillStatsReport {
                skill_id: skill.id.clone(),
                name: skill.name.clone(),
                element: skill.element,
                pet_rank,
                pet_form,
                activations: c.activations,
                matches_used: c.matches_used,
                wins_when_used: c.wins_when_used,
                winrate_when_used_pct: pct(u64::from(c.wins_when_used), u64::from(c.matches_used)),
            }
        })
        .collect();

    let avg_turns = if total_matches == 0 {
        0.0
    } else {
        (total_turns as f64) / (total_matches as f64)
    };
    let summary = MatchSummaryReport {
        total_matches,
        total_turns,
        avg_turns,
        first_actor_wins,
        first_actor_losses,
        first_actor_draws,
        first_actor_winrate_pct: pct(u64::from(first_actor_wins), u64::from(total_matches)),
        knockout_matches,
        knockout_pct: pct(u64::from(knockout_matches), u64::from(total_matches)),
        turn_limit_matches,
        turn_limit_pct: pct(u64::from(turn_limit_matches), u64::from(total_matches)),
        draw_matches,
    };

    let mut report = SimulationReport {
        seed: options.seed,
        rank_filter: options.rank,
        form_filter: options.form,
        games_per_pair: options.games_per_pair,
        cohorts,
        element_matrix: ElementMatrixReport { cells, totals },
        cards,
        rage_skills,
        summary,
        balance_flags: Vec::new(),
    };
    report.balance_flags = compute_balance_flags(&report);
    Ok(report)
}

pub fn compute_balance_flags(report: &SimulationReport) -> Vec<BalanceFlag> {
    let mut flags = Vec::new();
    let mut played_cohorts: HashSet<(PetRank, u8)> = HashSet::new();

    for cohort in &report.cohorts {
        if cohort.pets.len() >= 2 && cohort.pets.iter().any(|p| p.games > 0) {
            played_cohorts.insert((cohort.rank, cohort.form));
        }
        for pet in &cohort.pets {
            if pet.games == 0 {
                continue;
            }
            if pet.winrate_pct > 62.0 {
                flags.push(BalanceFlag {
                    kind: BalanceFlagKind::PetWinrateHigh,
                    subject: pet.pet_id.clone(),
                    message: format!(
                        "Pet {} ({}, rank {} F{}) winrate {:.1}% > 62.0%",
                        pet.pet_id,
                        pet.name,
                        pet.rank.as_str(),
                        pet.form,
                        pet.winrate_pct
                    ),
                });
            } else if pet.winrate_pct < 38.0 {
                flags.push(BalanceFlag {
                    kind: BalanceFlagKind::PetWinrateLow,
                    subject: pet.pet_id.clone(),
                    message: format!(
                        "Pet {} ({}, rank {} F{}) winrate {:.1}% < 38.0%",
                        pet.pet_id,
                        pet.name,
                        pet.rank.as_str(),
                        pet.form,
                        pet.winrate_pct
                    ),
                });
            }
        }
    }
    if report.summary.total_matches > 0 && report.summary.turn_limit_pct > 10.0 {
        flags.push(BalanceFlag {
            kind: BalanceFlagKind::HighTurnLimitRate,
            subject: "turn_limit".to_string(),
            message: format!(
                "TurnLimit rate {:.1}% > 10.0% ({}/{})",
                report.summary.turn_limit_pct,
                report.summary.turn_limit_matches,
                report.summary.total_matches
            ),
        });
    }
    for card in &report.cards {
        if played_cohorts.contains(&(card.pet_rank, card.pet_form)) && card.activations == 0 {
            flags.push(BalanceFlag {
                kind: BalanceFlagKind::UnusedCard,
                subject: card.card_id.clone(),
                message: format!(
                    "Ultimate Card {} ({}) had 0 activations across {} matches",
                    card.card_id, card.name, report.summary.total_matches
                ),
            });
        }
    }
    for skill in &report.rage_skills {
        if played_cohorts.contains(&(skill.pet_rank, skill.pet_form)) && skill.activations == 0 {
            flags.push(BalanceFlag {
                kind: BalanceFlagKind::UnusedRageSkill,
                subject: skill.skill_id.clone(),
                message: format!(
                    "Rage Skill {} ({}) had 0 activations across {} matches",
                    skill.skill_id, skill.name, report.summary.total_matches
                ),
            });
        }
    }
    flags
}
