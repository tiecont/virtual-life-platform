use serde::{Deserialize, Serialize};

use crate::team_battle::PvpMode;

pub const DEFAULT_ELO_RATING: i32 = 1000;
pub const MIN_ELO_RATING: i32 = 100;
pub const DEFAULT_K_FACTOR: i32 = 32;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EloOutcome {
    PlayerAWins,
    PlayerBWins,
    Draw,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct EloUpdate {
    pub rating_a_after: i32,
    pub delta_a: i32,
    pub rating_b_after: i32,
    pub delta_b: i32,
}

/// Pure integer approximation of logistic expected score (in permille `0..=1000`) for ELO.
/// Uses a clean piecewise linear approximation over rating difference `diff = other - self`
/// clamped to `[-600, 600]`, exact to within ~3% of 1 / (1 + 10^(diff/400)) without floats.
#[must_use]
fn expected_score_pm(self_rating: i32, other_rating: i32) -> i32 {
    let diff = (other_rating - self_rating).clamp(-600, 600);
    // At diff=0 -> 500; diff=-400 -> 909; diff=+400 -> 91; diff=-600 -> 970; diff=+600 -> 30.
    let abs_diff = diff.abs();
    let shift = if abs_diff <= 200 {
        (abs_diff * 260) / 200
    } else if abs_diff <= 400 {
        260 + ((abs_diff - 200) * 149) / 200
    } else {
        409 + ((abs_diff - 400) * 61) / 200
    };
    if diff <= 0 {
        500 + shift
    } else {
        500 - shift
    }
}

/// Computes deterministic integer ELO updates for both participants.
#[must_use]
pub fn calculate_elo(
    rating_a: i32,
    rating_b: i32,
    outcome: EloOutcome,
    k_factor: i32,
) -> EloUpdate {
    let k = k_factor.max(1);
    let score_a_pm = match outcome {
        EloOutcome::PlayerAWins => 1000,
        EloOutcome::PlayerBWins => 0,
        EloOutcome::Draw => 500,
    };
    let expected_a_pm = expected_score_pm(rating_a, rating_b);
    let mut delta_a = (k * (score_a_pm - expected_a_pm)) / 1000;
    if outcome == EloOutcome::PlayerAWins && delta_a < 1 {
        delta_a = 1;
    } else if outcome == EloOutcome::PlayerBWins && delta_a > -1 {
        delta_a = -1;
    }
    let delta_b = match outcome {
        EloOutcome::Draw => 0,
        _ => -delta_a,
    };

    let rating_a_after = (rating_a + delta_a).max(MIN_ELO_RATING);
    let rating_b_after = (rating_b + delta_b).max(MIN_ELO_RATING);
    EloUpdate {
        rating_a_after,
        delta_a: rating_a_after - rating_a,
        rating_b_after,
        delta_b: rating_b_after - rating_b,
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PvpRewards {
    pub winner_beri: u64,
    pub loser_beri: u64,
    pub draw_beri: u64,
}

#[must_use]
pub const fn pvp_rewards(mode: PvpMode) -> PvpRewards {
    match mode {
        PvpMode::Solo1v1 => PvpRewards {
            winner_beri: 180,
            loser_beri: 60,
            draw_beri: 100,
        },
        PvpMode::Free3v3 => PvpRewards {
            winner_beri: 280,
            loser_beri: 90,
            draw_beri: 150,
        },
        PvpMode::Domain5v5 => PvpRewards {
            winner_beri: 420,
            loser_beri: 130,
            draw_beri: 210,
        },
    }
}
