use aetheria_pet_arena::{
    DEFAULT_ELO_RATING, DEFAULT_K_FACTOR, EloOutcome, MIN_ELO_RATING, PvpMode, calculate_elo,
    pvp_rewards,
};

#[test]
fn elo_is_zero_sum_for_equal_ratings_and_respects_floor() {
    let equal = calculate_elo(
        DEFAULT_ELO_RATING,
        DEFAULT_ELO_RATING,
        EloOutcome::PlayerAWins,
        DEFAULT_K_FACTOR,
    );
    assert_eq!(equal.delta_a, 16);
    assert_eq!(equal.delta_b, -16);
    assert_eq!(equal.rating_a_after, 1016);
    assert_eq!(equal.rating_b_after, 984);

    let draw = calculate_elo(1200, 1200, EloOutcome::Draw, DEFAULT_K_FACTOR);
    assert_eq!(draw.delta_a, 0);
    assert_eq!(draw.delta_b, 0);

    // Upset awards larger gain than beating a weaker opponent.
    let upset = calculate_elo(900, 1300, EloOutcome::PlayerAWins, DEFAULT_K_FACTOR);
    let expected = calculate_elo(1300, 900, EloOutcome::PlayerAWins, DEFAULT_K_FACTOR);
    assert!(upset.delta_a > expected.delta_a);

    // Rating never drops below MIN_ELO_RATING.
    let floored = calculate_elo(
        MIN_ELO_RATING,
        1500,
        EloOutcome::PlayerBWins,
        DEFAULT_K_FACTOR,
    );
    assert_eq!(floored.rating_a_after, MIN_ELO_RATING);
}

#[test]
fn pvp_rewards_scale_by_mode() {
    let r1 = pvp_rewards(PvpMode::Solo1v1);
    let r3 = pvp_rewards(PvpMode::Free3v3);
    let r5 = pvp_rewards(PvpMode::Domain5v5);
    assert!(r1.winner_beri < r3.winner_beri && r3.winner_beri < r5.winner_beri);
}
