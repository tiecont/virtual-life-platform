use std::fmt;

use pokiwar_combat_core::{
    BattleEvent, BattleEventEnvelope, CombatAction, CombatConfig, CombatError, Cost,
    DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_RAGE,
    DEFAULT_SECOND_ACTOR_BONUS_SHIELD, Element, LoadoutCard, MatchPhase, MatchState,
    PassiveSkillConfig, PetConfig, RageSkillConfig, Side, apply_action, choose_ai_action,
    start_match,
};
use pokiwar_progression::SplitMix64;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Serialize, Deserialize)]
pub enum PvpMode {
    #[serde(rename = "1v1")]
    Solo1v1,
    #[serde(rename = "3v3")]
    Free3v3,
    #[serde(rename = "5v5")]
    Domain5v5,
}

impl PvpMode {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Solo1v1 => "1v1",
            Self::Free3v3 => "3v3",
            Self::Domain5v5 => "5v5",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, TeamBattleError> {
        match raw {
            "1v1" | "solo_1v1" => Ok(Self::Solo1v1),
            "3v3" | "free_3v3" => Ok(Self::Free3v3),
            "5v5" | "domain_5v5" => Ok(Self::Domain5v5),
            _ => Err(TeamBattleError::InvalidRoster(format!(
                "unknown pvp mode: {raw}"
            ))),
        }
    }

    #[must_use]
    pub const fn max_team_size(self) -> usize {
        match self {
            Self::Solo1v1 => 1,
            Self::Free3v3 => 3,
            Self::Domain5v5 => 5,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TeamMemberSpec {
    pub pet: PetConfig,
    pub level: u8,
    pub ultimate_card: Option<LoadoutCard>,
    pub rage_skill: Option<RageSkillConfig>,
    pub passive: Option<PassiveSkillConfig>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TeamPetSummary {
    pub pet_id: String,
    pub name: String,
    pub element: Element,
    pub level: u8,
    pub hp: u32,
    pub max_hp: u32,
    pub alive: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TeamEndReason {
    TeamKnockout,
    TurnLimit,
    Forfeit,
    DisconnectTimeout,
    AfkTimeout,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetSwitchNotice {
    pub side: Side,
    pub defeated_pet_id: String,
    pub next_pet_id: String,
    pub next_index: usize,
    pub round_number: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TeamMatchFinished {
    pub winner: Option<Side>,
    pub reason: TeamEndReason,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardSlotView {
    pub id: String,
    pub name: String,
    pub cost: Cost,
    pub cooldown_remaining: u8,
    pub available: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RageSkillSlotView {
    pub id: String,
    pub name: String,
    pub description: String,
    pub rage_cost: u16,
    pub available: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PassiveSlotView {
    pub id: String,
    pub name: String,
    pub description: String,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ClientActionViews {
    pub cards: Vec<CardSlotView>,
    pub rage_skill: Option<RageSkillSlotView>,
    pub passives: [Option<PassiveSlotView>; 2],
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TeamBattleView {
    pub mode: PvpMode,
    pub round_number: u16,
    pub total_turns: u32,
    pub active_indices: [usize; 2],
    pub rosters: [Vec<TeamPetSummary>; 2],
    pub state: MatchState,
    pub state_hash: String,
    pub action_views: ClientActionViews,
    pub finished: Option<TeamMatchFinished>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TeamTurnOutput {
    pub events: Vec<BattleEventEnvelope>,
    pub state: MatchState,
    pub state_hash: u64,
    pub round_number: u16,
    pub total_turns: u32,
    pub active_indices: [usize; 2],
    pub switches: Vec<PetSwitchNotice>,
    pub finished: Option<TeamMatchFinished>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TeamReplayRound {
    pub seed: u64,
    pub config: CombatConfig,
    pub actions: Vec<CombatAction>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum TeamBattleError {
    InvalidRoster(String),
    MatchFinished,
    WrongActor,
    Combat(CombatError),
}

impl fmt::Display for TeamBattleError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidRoster(msg) => write!(f, "invalid team roster: {msg}"),
            Self::MatchFinished => write!(f, "match has already ended"),
            Self::WrongActor => write!(f, "not this player's turn"),
            Self::Combat(err) => write!(f, "{err}"),
        }
    }
}

impl std::error::Error for TeamBattleError {}

impl From<CombatError> for TeamBattleError {
    fn from(value: CombatError) -> Self {
        Self::Combat(value)
    }
}

/// Authoritative server-side multi-Pet battle engine supporting 1v1, 3v3, and 5v5 PvP modes.
#[derive(Clone, Debug)]
pub struct TeamBattleSession {
    mode: PvpMode,
    base_seed: u64,
    rosters: [Vec<TeamMemberSpec>; 2],
    remaining_hp: [Vec<u32>; 2],
    active_indices: [usize; 2],
    round_number: u16,
    total_turns: u32,
    current_config: CombatConfig,
    current_state: MatchState,
    current_hash: u64,
    replay_rounds: Vec<TeamReplayRound>,
    finished: Option<TeamMatchFinished>,
}

impl TeamBattleSession {
    pub fn start(
        mode: PvpMode,
        seed: u64,
        rosters: [Vec<TeamMemberSpec>; 2],
    ) -> Result<(Self, TeamTurnOutput), TeamBattleError> {
        let max_len = mode.max_team_size();
        for (idx, team) in rosters.iter().enumerate() {
            if team.is_empty() || team.len() > max_len {
                return Err(TeamBattleError::InvalidRoster(format!(
                    "side {idx} has {} pets (expected 1..={max_len})",
                    team.len()
                )));
            }
        }

        let remaining_hp = [
            rosters[0].iter().map(|m| m.pet.max_hp).collect::<Vec<_>>(),
            rosters[1].iter().map(|m| m.pet.max_hp).collect::<Vec<_>>(),
        ];
        let active_indices = [0usize, 0usize];
        let round_number = 1u16;
        let current_config = build_round_config(&rosters[0][0], &rosters[1][0]);
        let round_seed = derive_round_seed(seed, round_number);
        let initial = start_match(round_seed, &current_config)?;

        let replay_rounds = vec![TeamReplayRound {
            seed: round_seed,
            config: current_config.clone(),
            actions: Vec::new(),
        }];
        let session = Self {
            mode,
            base_seed: seed,
            rosters,
            remaining_hp,
            active_indices,
            round_number,
            total_turns: 0,
            current_config,
            current_state: initial.next_state.clone(),
            current_hash: initial.state_hash,
            replay_rounds,
            finished: None,
        };
        let output = TeamTurnOutput {
            events: initial.events,
            state: initial.next_state,
            state_hash: initial.state_hash,
            round_number,
            total_turns: 0,
            active_indices,
            switches: Vec::new(),
            finished: None,
        };
        Ok((session, output))
    }

    #[must_use]
    pub const fn mode(&self) -> PvpMode {
        self.mode
    }

    #[must_use]
    pub const fn active_side(&self) -> Side {
        self.current_state.active_side
    }

    #[must_use]
    pub const fn round_number(&self) -> u16 {
        self.round_number
    }

    #[must_use]
    pub const fn total_turns(&self) -> u32 {
        self.total_turns
    }

    #[must_use]
    pub const fn finished(&self) -> Option<TeamMatchFinished> {
        self.finished
    }

    #[must_use]
    pub const fn state(&self) -> &MatchState {
        &self.current_state
    }

    #[must_use]
    pub const fn state_hash(&self) -> u64 {
        self.current_hash
    }

    #[must_use]
    pub fn replay_rounds(&self) -> &[TeamReplayRound] {
        &self.replay_rounds
    }

    #[must_use]
    pub fn choose_timeout_action(&self) -> CombatAction {
        choose_ai_action(&self.current_state, &self.current_config)
    }

    pub fn apply_action(
        &mut self,
        actor: Side,
        action: CombatAction,
    ) -> Result<TeamTurnOutput, TeamBattleError> {
        if self.finished.is_some() {
            return Err(TeamBattleError::MatchFinished);
        }
        let action_actor = match action {
            CombatAction::Swap { actor, .. }
            | CombatAction::UseCard { actor, .. }
            | CombatAction::UseRageSkill { actor } => actor,
        };
        if actor != self.current_state.active_side || action_actor != actor {
            return Err(TeamBattleError::WrongActor);
        }

        let resolution = apply_action(&self.current_state, &self.current_config, action)?;
        let mut events = resolution.events;
        let rejected = events
            .iter()
            .any(|env| matches!(env.event, BattleEvent::SwapRejected { .. }));
        if !rejected {
            self.total_turns = self.total_turns.saturating_add(1);
            if let Some(round) = self.replay_rounds.last_mut() {
                round.actions.push(action);
            }
        }

        self.current_state = resolution.next_state;
        self.current_hash = resolution.state_hash;

        // Sync live HP into roster tracking.
        self.remaining_hp[0][self.active_indices[0]] = self.current_state.pets[0].hp;
        self.remaining_hp[1][self.active_indices[1]] = self.current_state.pets[1].hp;

        let mut switches = Vec::new();

        if let MatchPhase::Ended { winner, reason } = self.current_state.phase {
            match winner {
                Some(win_side) => {
                    let lose_side = win_side.other();
                    let lose_s = side_index(lose_side);
                    let win_s = side_index(win_side);
                    let lose_idx = self.active_indices[lose_s];
                    let win_idx = self.active_indices[win_s];
                    self.remaining_hp[lose_s][lose_idx] = 0;
                    let survivor_hp = self.current_state.pet(win_side).hp.max(1);
                    self.remaining_hp[win_s][win_idx] = survivor_hp;

                    if lose_idx + 1 < self.rosters[lose_s].len() {
                        let defeated_id = self.rosters[lose_s][lose_idx].pet.id.clone();
                        let next_idx = lose_idx + 1;
                        let next_id = self.rosters[lose_s][next_idx].pet.id.clone();
                        self.active_indices[lose_s] = next_idx;
                        self.round_number = self.round_number.saturating_add(1);

                        switches.push(PetSwitchNotice {
                            side: lose_side,
                            defeated_pet_id: defeated_id,
                            next_pet_id: next_id,
                            next_index: next_idx,
                            round_number: self.round_number,
                        });

                        let next_cfg = build_round_config(
                            &self.rosters[0][self.active_indices[0]],
                            &self.rosters[1][self.active_indices[1]],
                        );
                        let round_seed = derive_round_seed(self.base_seed, self.round_number);
                        let mut next_initial = start_match(round_seed, &next_cfg)?;
                        next_initial.next_state.pets[win_s].hp =
                            survivor_hp.min(next_cfg.pets[win_s].max_hp);
                        self.current_config = next_cfg;
                        self.current_state = next_initial.next_state;
                        self.current_hash = next_initial.state_hash;
                        self.replay_rounds.push(TeamReplayRound {
                            seed: round_seed,
                            config: self.current_config.clone(),
                            actions: Vec::new(),
                        });
                        events.extend(next_initial.events);
                    } else {
                        let mapped_reason = match reason {
                            pokiwar_combat_core::MatchEndReason::Knockout => {
                                TeamEndReason::TeamKnockout
                            }
                            pokiwar_combat_core::MatchEndReason::TurnLimit => {
                                TeamEndReason::TurnLimit
                            }
                        };
                        self.finished = Some(TeamMatchFinished {
                            winner: Some(win_side),
                            reason: mapped_reason,
                        });
                    }
                }
                None => {
                    // Draw at sub-round turn limit: advance any side with reserves, else Draw.
                    let p_has_next = self.active_indices[0] + 1 < self.rosters[0].len();
                    let o_has_next = self.active_indices[1] + 1 < self.rosters[1].len();
                    self.remaining_hp[0][self.active_indices[0]] = 0;
                    self.remaining_hp[1][self.active_indices[1]] = 0;
                    match (p_has_next, o_has_next) {
                        (true, true) => {
                            let p_def = self.rosters[0][self.active_indices[0]].pet.id.clone();
                            let o_def = self.rosters[1][self.active_indices[1]].pet.id.clone();
                            self.active_indices[0] += 1;
                            self.active_indices[1] += 1;
                            self.round_number = self.round_number.saturating_add(1);
                            switches.push(PetSwitchNotice {
                                side: Side::Player,
                                defeated_pet_id: p_def,
                                next_pet_id: self.rosters[0][self.active_indices[0]].pet.id.clone(),
                                next_index: self.active_indices[0],
                                round_number: self.round_number,
                            });
                            switches.push(PetSwitchNotice {
                                side: Side::Opponent,
                                defeated_pet_id: o_def,
                                next_pet_id: self.rosters[1][self.active_indices[1]].pet.id.clone(),
                                next_index: self.active_indices[1],
                                round_number: self.round_number,
                            });
                            let next_cfg = build_round_config(
                                &self.rosters[0][self.active_indices[0]],
                                &self.rosters[1][self.active_indices[1]],
                            );
                            let round_seed = derive_round_seed(self.base_seed, self.round_number);
                            let next_initial = start_match(round_seed, &next_cfg)?;
                            self.current_config = next_cfg;
                            self.current_state = next_initial.next_state;
                            self.current_hash = next_initial.state_hash;
                            self.replay_rounds.push(TeamReplayRound {
                                seed: round_seed,
                                config: self.current_config.clone(),
                                actions: Vec::new(),
                            });
                            events.extend(next_initial.events);
                        }
                        (true, false) => {
                            self.finished = Some(TeamMatchFinished {
                                winner: Some(Side::Player),
                                reason: TeamEndReason::TurnLimit,
                            });
                        }
                        (false, true) => {
                            self.finished = Some(TeamMatchFinished {
                                winner: Some(Side::Opponent),
                                reason: TeamEndReason::TurnLimit,
                            });
                        }
                        (false, false) => {
                            self.finished = Some(TeamMatchFinished {
                                winner: None,
                                reason: TeamEndReason::TurnLimit,
                            });
                        }
                    }
                }
            }
        }

        Ok(TeamTurnOutput {
            events,
            state: self.current_state.clone(),
            state_hash: self.current_hash,
            round_number: self.round_number,
            total_turns: self.total_turns,
            active_indices: self.active_indices,
            switches,
            finished: self.finished,
        })
    }

    pub fn force_end(&mut self, winner: Option<Side>, reason: TeamEndReason) -> TeamMatchFinished {
        let result = TeamMatchFinished { winner, reason };
        self.finished = Some(result);
        result
    }

    #[must_use]
    pub fn action_views(&self, viewer_side: Side) -> ClientActionViews {
        let mut cards = Vec::new();
        if let Some(ultimates) = &self.current_config.side_ultimate_cards
            && let Some(card) = &ultimates[side_index(viewer_side)]
        {
            let action = CombatAction::UseCard {
                actor: viewer_side,
                slot_index: 0,
                target_cell: None,
            };
            cards.push(CardSlotView {
                id: card.id.clone(),
                name: card.name.clone(),
                cost: card.cost,
                cooldown_remaining: self.current_state.pet(viewer_side).cards[0].cooldown_remaining,
                available: self.finished.is_none()
                    && self.current_state.phase == MatchPhase::Playing
                    && self.current_state.active_side == viewer_side
                    && apply_action(&self.current_state, &self.current_config, action).is_ok(),
            });
        }

        let rage_skill = self
            .current_config
            .rage_skill_for(viewer_side)
            .map(|skill| {
                let action = CombatAction::UseRageSkill { actor: viewer_side };
                RageSkillSlotView {
                    id: skill.id.clone(),
                    name: skill.name.clone(),
                    description: skill.description.clone(),
                    rage_cost: skill.rage_cost,
                    available: self.finished.is_none()
                        && self.current_state.phase == MatchPhase::Playing
                        && self.current_state.active_side == viewer_side
                        && apply_action(&self.current_state, &self.current_config, action).is_ok(),
                }
            });

        let passives = [Side::Player, Side::Opponent].map(|side| {
            self.current_config
                .passive_for(side)
                .map(|passive| PassiveSlotView {
                    id: passive.id.clone(),
                    name: passive.name.clone(),
                    description: passive.description.clone(),
                })
        });

        ClientActionViews {
            cards,
            rage_skill,
            passives,
        }
    }

    #[must_use]
    pub fn build_view(&self, viewer_side: Side) -> TeamBattleView {
        let summarize = |side_idx: usize| -> Vec<TeamPetSummary> {
            self.rosters[side_idx]
                .iter()
                .enumerate()
                .map(|(i, member)| {
                    let hp = self.remaining_hp[side_idx][i];
                    TeamPetSummary {
                        pet_id: member.pet.id.clone(),
                        name: member.pet.name.clone(),
                        element: member.pet.element,
                        level: member.level,
                        hp,
                        max_hp: member.pet.max_hp,
                        alive: hp > 0,
                    }
                })
                .collect()
        };

        TeamBattleView {
            mode: self.mode,
            round_number: self.round_number,
            total_turns: self.total_turns,
            active_indices: self.active_indices,
            rosters: [summarize(0), summarize(1)],
            state: self.current_state.clone(),
            state_hash: self.current_hash.to_string(),
            action_views: self.action_views(viewer_side),
            finished: self.finished,
        }
    }
}

const fn side_index(side: Side) -> usize {
    match side {
        Side::Player => 0,
        Side::Opponent => 1,
    }
}

fn derive_round_seed(base_seed: u64, round_number: u16) -> u64 {
    let mut rng = SplitMix64::from_seed_and_roll(base_seed, u64::from(round_number));
    rng.next_u64()
}

fn build_round_config(left: &TeamMemberSpec, right: &TeamMemberSpec) -> CombatConfig {
    let mut config = CombatConfig::from_four_layer(
        60,
        left.pet.clone(),
        right.pet.clone(),
        [left.passive.clone(), right.passive.clone()],
        [left.rage_skill.clone(), right.rage_skill.clone()],
        [left.ultimate_card.clone(), right.ultimate_card.clone()],
        None,
    );
    config.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
    config.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
    config.second_actor_bonus_rage = DEFAULT_SECOND_ACTOR_BONUS_RAGE;
    config
}
