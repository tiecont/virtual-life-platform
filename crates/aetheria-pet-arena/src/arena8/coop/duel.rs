//! Private solo PvE. The server opponent uses the same board and reducer as the
//! authenticated player, with no access to unseen tile or combat entropy.
use super::*;
use std::cmp::Ordering;

fn remaining_health(player: &Participant, opponent: &Participant) -> Ordering {
    let player_score = u64::from(player.hp) * u64::from(opponent.max_hp);
    let opponent_score = u64::from(opponent.hp) * u64::from(player.max_hp);
    player_score.cmp(&opponent_score)
}

impl CoopRules {
    pub(super) fn valid_duel_state(&self, state: &CoopState) -> bool {
        let Some(effects) = state.duel_effects else {
            return false;
        };
        let Some(config) = self.config.private_duel.as_ref() else {
            return false;
        };
        let [player, opponent] = state.participants.as_slice() else {
            return false;
        };
        config.opponent_of(&player.pet_id) == Some(&opponent.pet_id)
            && player.level == config.level
            && opponent.level == config.level
            && state.pending.is_none()
            && effects.iter().all(|effect| {
                (1_000..=10_000).contains(&effect.armor_break_pm)
                    && (effect.dot_turns == 0) == (effect.dot_damage == 0)
                    && effect.dot_turns <= 32
                    && effect.chill_reduction_pm.is_none_or(|chill| {
                        self.config
                            .advanced_jewels
                            .as_ref()
                            .is_some_and(|policy| policy.frost_reduction_pm.contains(&chill))
                    })
                    && effect.curse.is_none_or(|curse| {
                        (1..=32).contains(&curse.turns) && (1..=9000).contains(&curse.bonus_pm)
                    })
            })
            && state.participants.iter().all(|seat| {
                seat.alive == (seat.hp > 0)
                    && seat.mana <= self.config.resources.mana_cap
                    && seat.rage <= self.config.resources.rage_cap
                    && seat.fire_zone_turns == 0
            })
            && state.boss == Self::duel_opponent_view(opponent, effects[1])
            && match state.phase {
                CoopPhase::Ready => {
                    state.active_seat == 0
                        && player.alive
                        && opponent.alive
                        && state.board.iter().all(Option::is_none)
                }
                CoopPhase::Playing => {
                    player.alive
                        && opponent.alive
                        && state.board.iter().all(Option::is_some)
                        && !matched_cells(&state.board).into_iter().any(|marked| marked)
                }
                CoopPhase::Won => {
                    player.alive
                        && (!opponent.alive
                            || state.round_index > config.max_rounds
                                && remaining_health(player, opponent) != Ordering::Less)
                }
                CoopPhase::Lost => {
                    opponent.alive
                        && (!player.alive
                            || state.round_index > config.max_rounds
                                && remaining_health(player, opponent) != Ordering::Greater)
                }
            }
    }

    fn duel_opponent_view(pet: &Participant, effects: DuelEffects) -> Boss {
        Boss {
            hp: pet.hp,
            max_hp: pet.max_hp,
            phase: 1,
            shield: pet.shield,
            armor_break_pm: effects.armor_break_pm,
            curse: effects.curse,
            dot_damage: effects.dot_damage,
            dot_turns: effects.dot_turns,
            transformed: false,
        }
    }

    pub(super) fn project_duel_opponent(&self, state: &mut CoopState) {
        if let Some(effects) = state.duel_effects {
            state.boss = Self::duel_opponent_view(&state.participants[1], effects[1]);
        }
    }

    pub(super) fn target_element(
        &self,
        state: &CoopState,
        actor: usize,
    ) -> Result<Element, CoreError> {
        if self.private_duel {
            self.actor_element(state, 1 - actor)
        } else {
            self.opponent_element().map_err(|_| CoreError::InvalidState)
        }
    }

    pub(super) fn damage_duelist(
        &self,
        state: &mut CoopState,
        target: usize,
        damage: u32,
    ) -> Result<u32, CoreError> {
        let effects = state.duel_effects.as_mut().ok_or(CoreError::InvalidState)?;
        let defender = &mut state.participants[target];
        let armor = effects[target]
            .armor_break_pm
            .saturating_add(effects[target].curse.map_or(0, |curse| curse.bonus_pm))
            .min(10_000);
        let vulnerability = self.status_permille(defender, StatusKind::Vulnerability);
        let mut damage = u32::try_from(
            u64::from(damage) * u64::from(armor) * u64::from(vulnerability) / 1_000_000,
        )
        .map_err(|_| CoreError::Arithmetic)?;
        if damage > 0
            && let Some(chill) = effects[target].chill_reduction_pm.take()
        {
            damage = (u64::from(damage) * u64::from(1_000 - chill) / 1_000) as u32;
        }
        let blocked = damage.min(defender.shield);
        defender.shield -= blocked;
        effects[target].shield_damage_taken = effects[target]
            .shield_damage_taken
            .saturating_add(u64::from(blocked));
        let dealt = (damage - blocked).min(defender.hp);
        defender.hp -= dealt;
        if defender.hp == 0 {
            defender.alive = false;
            state.phase = if target == 0 {
                CoopPhase::Lost
            } else {
                CoopPhase::Won
            };
        }
        Ok(dealt)
    }

    pub(super) fn complete_duel_turn(
        &self,
        state: &mut CoopState,
        rng: &mut TurnRng,
        events: &mut Vec<Value>,
    ) -> Result<(), CoreError> {
        state.turn_index = state.turn_index.saturating_add(1);
        if state.phase.terminal() {
            return Ok(());
        }
        let actor = state.active_seat;
        let target = 1 - actor;
        let effects = state.duel_effects.as_mut().ok_or(CoreError::InvalidState)?;
        let dot = effects[target].dot_damage;
        if effects[target].dot_turns > 0 {
            effects[target].dot_turns -= 1;
            if effects[target].dot_turns == 0 {
                effects[target].dot_damage = 0;
            }
            let dealt = self.damage_duelist(state, target, dot)?;
            let source = &mut state.participants[actor];
            source.contribution_damage =
                source.contribution_damage.saturating_add(u64::from(dealt));
            events.push(event("duel-dot", Some(target as u8), u64::from(dealt)));
        }
        if state.phase.terminal() {
            return Ok(());
        }
        let effects = state.duel_effects.as_mut().ok_or(CoreError::InvalidState)?;
        if let Some(curse) = effects[target].curse.as_mut() {
            curse.turns -= 1;
            if curse.turns == 0 {
                effects[target].curse = None;
            }
        }
        state.active_seat = target;
        self.begin_turn(&mut state.participants[target]);
        if target == 0 {
            state.round_index = state.round_index.saturating_add(1);
            if self.max_rounds().is_some_and(|max| state.round_index > max) {
                // Prefer the higher fraction of starting HP. A fair host-owned
                // roll resolves an exact tie, including an untouched board.
                let winner = match remaining_health(&state.participants[0], &state.participants[1])
                {
                    Ordering::Greater => 0,
                    Ordering::Less => 1,
                    Ordering::Equal => {
                        let winner = rng.below(2)? as u8;
                        events.push(event("duel-round-tie", Some(winner), 0));
                        winner
                    }
                };
                state.phase = if winner == 0 {
                    CoopPhase::Won
                } else {
                    CoopPhase::Lost
                };
                events.push(event(
                    "round-limit",
                    Some(winner),
                    u64::from(state.round_index),
                ));
            }
        }
        Ok(())
    }

    pub(super) fn reduce_duel_receipt(
        &self,
        state: &CoopState,
        command: CoopCommand,
        rng: &mut TurnRng,
        feedback: &mut Vec<Value>,
    ) -> Result<Decision<CoopState>, CoreError> {
        if state.active_seat != 0 {
            return Err(CoreError::InvalidState);
        }
        if command.action == CoopAction::Start {
            let mut start = self.reduce_receipt_turn(state, command, rng, feedback)?;
            start
                .projections
                .retain(|intent| *intent != ProjectionIntent::ParticipantChanged(1));
            return Ok(start);
        }
        let mut own_feedback = Vec::new();
        let mut result = self.reduce_receipt_turn(state, command, rng, &mut own_feedback)?;
        feedback.push(self.duel_feedback(state, &result.state, command.action, own_feedback));
        result.events.push(event(
            "duel-player-action",
            Some(0),
            u64::from(result.state.turn_index),
        ));
        if result.state.phase == CoopPhase::Playing {
            let action = self.duel_visible_action(&result.state);
            let mut opponent_feedback = Vec::new();
            let reply = self.reduce_receipt_turn(
                &result.state,
                CoopCommand {
                    action,
                    server_timestamp_ms: command.server_timestamp_ms,
                    board_motion: true,
                },
                rng,
                &mut opponent_feedback,
            )?;
            feedback.push(self.duel_feedback(
                &result.state,
                &reply.state,
                action,
                opponent_feedback,
            ));
            result.events.extend(reply.events);
            result.events.push(event(
                "duel-opponent-action",
                Some(1),
                u64::from(reply.state.turn_index),
            ));
            result.state = reply.state;
            result.settlement = reply.settlement;
        }
        // No opponent membership or private seat projection is issued by the host.
        result
            .projections
            .retain(|intent| *intent != ProjectionIntent::ParticipantChanged(1));
        Ok(result)
    }

    fn duel_feedback(
        &self,
        before: &CoopState,
        after: &CoopState,
        action: CoopAction,
        feedback: Vec<Value>,
    ) -> Value {
        let (label, slot) = match action {
            CoopAction::Swap { .. } => ("swap", None),
            CoopAction::Guard => ("guard", Some(0)),
            CoopAction::Skill => ("skill", Some(1)),
            CoopAction::Signature => ("signature", Some(2)),
            CoopAction::Ultimate => ("ultimate", Some(3)),
            CoopAction::FireZone => ("fire-zone", Some(4)),
            CoopAction::EndTurn => ("end-turn", None),
            CoopAction::ExpireTurn { .. } => ("expire-turn", None),
            CoopAction::Start => ("start", None),
        };
        let seat = before.active_seat;
        let target = 1 - seat;
        let skill = slot.and_then(|slot| {
            self.config
                .pet(&before.participants[seat].pet_id)
                .and_then(|pet| pet.skill_ids_for(before.participants[seat].level)[slot])
        });
        let pack = |board: &[Option<Tile>; CELLS]| {
            let mut packed = String::with_capacity(CELLS * 2);
            for cell in board {
                match cell {
                    Some(Tile {
                        identity: TileIdentity::Kind(kind),
                        multiplier,
                    }) => {
                        packed.push(char::from(b'0' + kind.index() as u8));
                        packed.push(char::from(b'0' + *multiplier));
                    }
                    _ => packed.push_str("xx"),
                }
            }
            Value::Text(packed)
        };
        let (board_before, board_after) = if matches!(action, CoopAction::Swap { .. }) {
            (pack(&before.board), pack(&after.board))
        } else {
            (Value::Null, Value::Null)
        };
        // Store only public HUD values at this action boundary. The second action
        // can spend resources or expire a status before the final projection.
        let mut feedback = feedback;
        if let Some(effects) = after.duel_effects {
            let hud: Vec<_> = after.participants.iter().zip(effects).map(|(pet, fx)| {
                serde_json::json!({
                    "hp": pet.hp, "mana": pet.mana, "rage": pet.rage, "shield": pet.shield,
                    "statuses": pet.statuses.iter().flatten().collect::<Vec<_>>(),
                    "effects": {
                        "armorBreakPm": fx.armor_break_pm,
                        "curse": fx.curse.map(|c| serde_json::json!({"bonusPm": c.bonus_pm, "turns": c.turns})),
                        "dotDamage": fx.dot_damage, "dotTurns": fx.dot_turns,
                        "chillReductionPm": fx.chill_reduction_pm.unwrap_or(0)
                    }
                })
            }).collect();
            feedback.push(list([
                Value::Text("duel-hud-v1".into()),
                Value::Text(serde_json::Value::Array(hud).to_string()),
            ]));
        }
        list([
            Value::Text("duel-action-v1".into()),
            Value::Uint(seat as u64),
            Value::Text(label.into()),
            skill.map_or(Value::Null, |id| Value::Text(id.into())),
            Value::Uint(
                before.participants[target]
                    .hp
                    .saturating_sub(after.participants[target].hp)
                    .into(),
            ),
            Value::Uint(
                after
                    .duel_effects
                    .map_or(0, |rows| rows[target].shield_damage_taken)
                    .saturating_sub(
                        before
                            .duel_effects
                            .map_or(0, |rows| rows[target].shield_damage_taken),
                    ),
            ),
            Value::Bool(after.duel_effects.is_some_and(|rows| {
                rows[seat].sword_matches
                    > before
                        .duel_effects
                        .map_or(0, |effects| effects[seat].sword_matches)
            })),
            board_before,
            board_after,
            Value::List(feedback),
        ])
    }

    /// Choose from the current seat's published, ready kit and visible board.
    /// The offline paired cohort uses this same opponent policy for both seats.
    pub fn duel_visible_action(&self, state: &CoopState) -> CoopAction {
        [
            CoopAction::Ultimate,
            CoopAction::Signature,
            CoopAction::Skill,
        ]
        .into_iter()
        .find(|action| self.ability_ready(state, state.active_seat, *action))
        .or_else(|| simulation::visible_swap(self, state).map(|(action, _)| action))
        .or_else(|| {
            self.ability_ready(state, state.active_seat, CoopAction::Guard)
                .then_some(CoopAction::Guard)
        })
        .unwrap_or(CoopAction::EndTurn)
    }
}
