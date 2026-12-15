use aetheria_pet_arena::{
    DEFAULT_K_FACTOR, EloOutcome, PvpMode, TeamBattleSession, calculate_elo, pvp_rewards,
};
use pokiwar_combat_core::Side;
use uuid::Uuid;

use crate::features::{
    persistence::{PokiwarStore, PvpMatchRecord},
    pvp::{protocol::ServerWsMessage, roster::side_index},
};

pub struct SettlementParticipant {
    pub player_id: String,
    pub rating_before: i32,
    pub is_bot: bool,
}

pub async fn settle_pvp_match(
    store: &dyn PokiwarStore,
    match_id: Uuid,
    mode: PvpMode,
    session: &TeamBattleSession,
    participants: [SettlementParticipant; 2],
) -> Vec<(String, ServerWsMessage)> {
    let Some(finished) = session.finished() else {
        return Vec::new();
    };

    let [p0, p1] = &participants;
    let winner_id = finished
        .winner
        .map(|side| participants[side_index(side)].player_id.clone());

    let outcome = match finished.winner {
        Some(Side::Player) => EloOutcome::PlayerAWins,
        Some(Side::Opponent) => EloOutcome::PlayerBWins,
        None => EloOutcome::Draw,
    };
    let elo = calculate_elo(
        p0.rating_before,
        p1.rating_before,
        outcome,
        DEFAULT_K_FACTOR,
    );
    let rewards = pvp_rewards(mode);
    let (beri_a, beri_b) = match finished.winner {
        Some(Side::Player) => (rewards.winner_beri, rewards.loser_beri),
        Some(Side::Opponent) => (rewards.loser_beri, rewards.winner_beri),
        None => (rewards.draw_beri, rewards.draw_beri),
    };

    let is_pvp_human_a = !p0.is_bot;
    // In 5v5 async defense challenge (mode == 5v5 && p1.is_bot && p1 is a real account id, not "bot_*"),
    // also update defender's 5v5 ELO!
    let p1_is_real_account = !p1.player_id.starts_with("bot_");

    let record = PvpMatchRecord {
        match_id,
        mode,
        player_a_id: p0.player_id.clone(),
        player_b_id: p1.player_id.clone(),
        winner_id: winner_id.clone(),
        end_reason: serde_json::to_value(finished.reason)
            .ok()
            .and_then(|v| v.as_str().map(ToOwned::to_owned))
            .unwrap_or_else(|| "team_knockout".to_string()),
        rating_delta_a: elo.delta_a,
        rating_delta_b: if p1_is_real_account { elo.delta_b } else { 0 },
        turns_played: session.total_turns(),
        final_state_hash: session.state_hash(),
    };

    let _ = store
        .record_pvp_match_result(
            record,
            is_pvp_human_a.then_some(elo.rating_a_after),
            p1_is_real_account.then_some(elo.rating_b_after),
            if is_pvp_human_a { beri_a } else { 0 },
            if !p1.is_bot { beri_b } else { 0 },
        )
        .await;

    let side_outcomes = [
        (Side::Player, p0, elo.rating_a_after, elo.delta_a, beri_a),
        (Side::Opponent, p1, elo.rating_b_after, elo.delta_b, beri_b),
    ];

    let mut outgoing = Vec::with_capacity(2);
    for (side, participant, rating_after, rating_delta, beri_reward) in side_outcomes {
        if !participant.is_bot
            && let Ok(profile) = store.get_profile(&participant.player_id).await
        {
            outgoing.push((
                participant.player_id.clone(),
                ServerWsMessage::MatchEnded {
                    match_id,
                    mode,
                    winner_side: finished.winner,
                    winner_id: winner_id.clone(),
                    reason: finished.reason,
                    rating_before: participant.rating_before,
                    rating_after,
                    rating_delta,
                    beri_reward,
                    profile,
                    battle: session.build_view(side),
                },
            ));
        }
    }
    outgoing
}
