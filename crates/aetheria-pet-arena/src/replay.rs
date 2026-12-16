use std::fmt;

use pokiwar_combat_core::{
    CombatAction, CombatConfig, MatchEndReason, MatchPhase, Side, apply_action, choose_ai_action,
    start_match,
};
use serde::{Deserialize, Serialize};

const MAX_REPLAY_STEPS: usize = 400;

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ReplayError {
    StartFailed(String),
    Rejected(String),
}

impl fmt::Display for ReplayError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::StartFailed(msg) => write!(f, "failed to start replay match: {msg}"),
            Self::Rejected(msg) => write!(f, "{msg}"),
        }
    }
}

impl std::error::Error for ReplayError {}

/// Verified outcome of replaying a PvE match from its server seed and player actions.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ReplayResult {
    pub winner: Option<Side>,
    pub reason: MatchEndReason,
    pub final_state_hash: u64,
    pub turns_played: u16,
    pub player_actions_applied: usize,
}

/// Verified outcome of a deterministic World Boss raid replay, supporting early damage cash-out.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct WorldBossReplayResult {
    pub winner: Option<Side>,
    pub reason: Option<MatchEndReason>,
    pub boss_initial_hp: u32,
    pub boss_remaining_hp: u32,
    pub damage_dealt: u32,
    pub defeated_boss: bool,
    pub final_state_hash: u64,
    pub turns_played: u16,
    pub player_actions_applied: usize,
}

/// Reconstructs and verifies an entire PvE match deterministically using `pokiwar-combat-core`.
pub fn verify_pve_replay(
    seed: u64,
    config: &CombatConfig,
    player_actions: &[CombatAction],
) -> Result<ReplayResult, ReplayError> {
    verify_pve_replay_with_transcript(seed, config, player_actions).map(|(result, _)| result)
}

/// Reconstructs and verifies a PvE match, returning both [`ReplayResult`] and the full
/// interleaved Player + AI [`CombatAction`] transcript for deterministic client replay playback.
pub fn verify_pve_replay_with_transcript(
    seed: u64,
    config: &CombatConfig,
    player_actions: &[CombatAction],
) -> Result<(ReplayResult, Vec<CombatAction>), ReplayError> {
    let initial =
        start_match(seed, config).map_err(|err| ReplayError::StartFailed(err.to_string()))?;
    let mut state = initial.next_state;
    let mut final_state_hash = initial.state_hash;
    let mut player_cursor = 0usize;
    let mut transcript = Vec::new();

    for _ in 0..MAX_REPLAY_STEPS {
        if let MatchPhase::Ended { winner, reason } = state.phase {
            if player_cursor != player_actions.len() {
                return Err(ReplayError::Rejected(format!(
                    "trailing player actions after match end (consumed {player_cursor}, submitted {})",
                    player_actions.len()
                )));
            }
            return Ok((
                ReplayResult {
                    winner,
                    reason,
                    final_state_hash,
                    turns_played: state.turn_number,
                    player_actions_applied: player_cursor,
                },
                transcript,
            ));
        }

        let action = match state.active_side {
            Side::Player => {
                let Some(&action) = player_actions.get(player_cursor) else {
                    return Err(ReplayError::Rejected(format!(
                        "incomplete player action transcript (applied {player_cursor} actions, match still playing)"
                    )));
                };
                let actor = match action {
                    CombatAction::Swap { actor, .. }
                    | CombatAction::UseCard { actor, .. }
                    | CombatAction::UseRageSkill { actor } => actor,
                };
                if actor != Side::Player {
                    return Err(ReplayError::Rejected(format!(
                        "player action at index {player_cursor} has non-player actor"
                    )));
                }
                player_cursor += 1;
                action
            }
            Side::Opponent => choose_ai_action(&state, config),
        };

        let resolution = apply_action(&state, config, action).map_err(|err| {
            ReplayError::Rejected(format!(
                "illegal action for {:?} (player_index={player_cursor}): {err}",
                state.active_side
            ))
        })?;
        transcript.push(action);
        state = resolution.next_state;
        final_state_hash = resolution.state_hash;
    }

    Err(ReplayError::Rejected(
        "match exceeded maximum allowed replay steps".to_string(),
    ))
}

/// Reconstructs and verifies a World Boss raid run deterministically using `pokiwar-combat-core`.
/// Unlike standard PvE, players may either play to `MatchPhase::Ended` or cash out accumulated damage
/// cleanly once at least 1 valid player action and all pending AI counter-turns have settled.
pub fn verify_world_boss_replay_with_transcript(
    seed: u64,
    config: &CombatConfig,
    player_actions: &[CombatAction],
) -> Result<(WorldBossReplayResult, Vec<CombatAction>), ReplayError> {
    if player_actions.is_empty() {
        return Err(ReplayError::Rejected(
            "world boss replay requires at least 1 player action".to_string(),
        ));
    }

    let initial =
        start_match(seed, config).map_err(|err| ReplayError::StartFailed(err.to_string()))?;
    let boss_initial_hp = config.pets[1].max_hp;
    let mut state = initial.next_state;
    let mut final_state_hash = initial.state_hash;
    let mut player_cursor = 0usize;
    let mut transcript = Vec::new();

    for _ in 0..MAX_REPLAY_STEPS {
        if let MatchPhase::Ended { winner, reason } = state.phase {
            if player_cursor != player_actions.len() {
                return Err(ReplayError::Rejected(format!(
                    "trailing player actions after world boss raid end (consumed {player_cursor}, submitted {})",
                    player_actions.len()
                )));
            }
            let boss_remaining_hp = state.pets[1].hp;
            let damage_dealt = boss_initial_hp.saturating_sub(boss_remaining_hp);
            let defeated_boss = boss_remaining_hp == 0 || winner == Some(Side::Player);
            return Ok((
                WorldBossReplayResult {
                    winner,
                    reason: Some(reason),
                    boss_initial_hp,
                    boss_remaining_hp,
                    damage_dealt,
                    defeated_boss,
                    final_state_hash,
                    turns_played: state.turn_number,
                    player_actions_applied: player_cursor,
                },
                transcript,
            ));
        }

        let action = match state.active_side {
            Side::Player => {
                let Some(&action) = player_actions.get(player_cursor) else {
                    let boss_remaining_hp = state.pets[1].hp;
                    let damage_dealt = boss_initial_hp.saturating_sub(boss_remaining_hp);
                    return Ok((
                        WorldBossReplayResult {
                            winner: None,
                            reason: None,
                            boss_initial_hp,
                            boss_remaining_hp,
                            damage_dealt,
                            defeated_boss: boss_remaining_hp == 0,
                            final_state_hash,
                            turns_played: state.turn_number,
                            player_actions_applied: player_cursor,
                        },
                        transcript,
                    ));
                };
                let actor = match action {
                    CombatAction::Swap { actor, .. }
                    | CombatAction::UseCard { actor, .. }
                    | CombatAction::UseRageSkill { actor } => actor,
                };
                if actor != Side::Player {
                    return Err(ReplayError::Rejected(format!(
                        "player action at index {player_cursor} has non-player actor"
                    )));
                }
                player_cursor += 1;
                action
            }
            Side::Opponent => choose_ai_action(&state, config),
        };

        let resolution = apply_action(&state, config, action).map_err(|err| {
            ReplayError::Rejected(format!(
                "illegal action for {:?} (player_index={player_cursor}): {err}",
                state.active_side
            ))
        })?;
        transcript.push(action);
        state = resolution.next_state;
        final_state_hash = resolution.state_hash;
    }

    Err(ReplayError::Rejected(
        "world boss replay exceeded maximum allowed replay steps".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use pokiwar_combat_core::{CombatAction, CombatConfig, Side, choose_ai_action, start_match};

    use super::{ReplayError, verify_world_boss_replay_with_transcript};

    #[test]
    fn world_boss_replay_accepts_early_cashout_and_rejects_empty() {
        let mut config = CombatConfig::phase1_fixture();
        config.pets[1].max_hp = 12_000;
        config.first_actor_override = Some(Side::Player);
        let seed = 2026u64;
        assert!(matches!(
            verify_world_boss_replay_with_transcript(seed, &config, &[]),
            Err(ReplayError::Rejected(_))
        ));

        let initial = start_match(seed, &config).unwrap();
        let state = initial.next_state;
        let first_player_action = match choose_ai_action(&state, &config) {
            CombatAction::Swap { from, to, .. } => CombatAction::Swap {
                actor: Side::Player,
                from,
                to,
            },
            other => other,
        };
        let (res, transcript) =
            verify_world_boss_replay_with_transcript(seed, &config, &[first_player_action])
                .expect("1 valid player action cashout must verify");
        assert_eq!(res.boss_initial_hp, 12_000);
        assert_eq!(res.player_actions_applied, 1);
        assert_eq!(
            res.damage_dealt,
            res.boss_initial_hp - res.boss_remaining_hp
        );
        assert!(!transcript.is_empty());
    }
}
