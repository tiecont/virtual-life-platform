//! Durable-state codec, membership and committed projection for `arena8-coop-pve`.
use super::domain::{Rules, SYSTEM_ACTOR_ID};
use aetheria_persistence::{Completion, Error, Game};
use aetheria_pet_arena::arena8::coop::config::{effect_kind_name, effect_target_name};
use aetheria_pet_arena::arena8::coop::{
    CoopAction, CoopCommand, CoopPhase, CoopState, FIRE_ZONE_CELLS, FUNCTIONAL_SOLO_RULESET_ID,
    StatusKind,
};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Snapshot {
    state: CoopState,
}

fn phase_name(phase: CoopPhase) -> &'static str {
    match phase {
        CoopPhase::Ready => "ready",
        CoopPhase::Playing => "playing",
        CoopPhase::Won => "won",
        CoopPhase::Lost => "lost",
    }
}

fn status_name(kind: StatusKind) -> &'static str {
    match kind {
        StatusKind::AttackBuff => "attack-buff",
        StatusKind::DefenseBuff => "defense-buff",
        StatusKind::Vulnerability => "vulnerability",
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn project_turn_feedback(
    feedback: &[aetheria_game_core::Value],
) -> (Vec<serde_json::Value>, Option<serde_json::Value>) {
    use aetheria_game_core::Value;
    let mut motion = None;
    let rows: Vec<_> = feedback
        .iter()
        .filter_map(|e| {
            let Value::List(row) = e else { return None };
            if let [
                Value::Text(kind),
                Value::Uint(first),
                Value::Uint(second),
                Value::List(steps),
            ] = row.as_slice()
                && kind == "board-motion-v1"
            {
                let steps: Vec<_> = steps
                    .iter()
                    .filter_map(|entry| {
                        let Value::List(step) = entry else {
                            return None;
                        };
                        let [Value::Uint(clear), board] = step.as_slice() else {
                            return None;
                        };
                        let board = match board {
                            Value::Null => None,
                            Value::Text(board) => Some(board),
                            _ => return None,
                        };
                        Some(serde_json::json!({"clear":format!("{clear:016x}"),"board":board}))
                    })
                    .collect();
                motion = Some(serde_json::json!({"first":first,"second":second,"steps":steps}));
                return None;
            }
            let [Value::Text(kind), seat, Value::Uint(value), cell] = row.as_slice() else {
                return None;
            };
            let seat = match seat {
                Value::Null => None,
                Value::Uint(seat) => Some(*seat),
                _ => return None,
            };
            let mut entry = serde_json::json!({"kind":kind, "seat":seat, "value":value});
            if let Value::Uint(cell) = cell {
                entry["cell"] = (*cell).into();
            }
            Some(entry)
        })
        .collect();
    (rows, motion)
}

impl Game for Rules {
    fn completion(&self, state: &CoopState) -> aetheria_persistence::Result<Completion> {
        self.verify(state).map_err(|_| Error::Integrity)?;
        if !state.phase.terminal() {
            return Err(Error::Invalid);
        }
        let ruleset = self.engine().ruleset();
        let outcome = match state.phase {
            CoopPhase::Won => "won",
            CoopPhase::Lost => "lost",
            CoopPhase::Ready | CoopPhase::Playing => return Err(Error::Invalid),
        };
        let participants = state
            .participants
            .iter()
            .take(if self.engine().is_private_duel() {
                1
            } else {
                state.participants.len()
            })
            .map(|participant| {
                serde_json::json!({
                    "account": participant.account,
                    "alive": participant.alive,
                    "damage": participant.contribution_damage,
                    "healing": participant.contribution_healing,
                    "petId": participant.pet_id,
                    "shielding": participant.contribution_shielding,
                })
            })
            .collect::<Vec<_>>();
        // Proposal keys serialize in sorted (BTreeMap) order; the platform
        // recomputes this canonical string for its hash check.
        let mut proposal = serde_json::json!({
            "configDigest": hex(&state.config_digest),
            "contentHash": hex(&ruleset.content_hash),
            "kind": if ruleset.id == FUNCTIONAL_SOLO_RULESET_ID { "solo.completed.v1" } else { "coop.completed.v1" },
            "outcome": outcome,
            "participants": participants,
            "round": state.round_index,
            "ruleset": ruleset.id,
            "rulesetVersion": ruleset.version,
            "turn": state.turn_index,
        });
        if self.engine().is_private_duel()
            || self.engine().regular_encounter()
            || self.engine().campaign_route_id().is_some()
        {
            proposal["encounterId"] = self.engine().encounter_id().into();
        }
        Ok(Completion::Proposal(proposal))
    }

    fn encode(&self, state: &CoopState) -> aetheria_persistence::Result<Vec<u8>> {
        self.verify(state).map_err(|_| Error::Integrity)?;
        serde_json::to_vec(&Snapshot {
            state: state.clone(),
        })
        .map_err(|_| Error::Invalid)
    }

    fn decode(&self, bytes: &[u8]) -> aetheria_persistence::Result<CoopState> {
        let raw: Snapshot = serde_json::from_slice(bytes).map_err(|_| Error::Integrity)?;
        self.verify(&raw.state).map_err(|_| Error::Integrity)?;
        Ok(raw.state)
    }

    fn member(&self, state: &CoopState, account: &str) -> bool {
        Rules::member(self, state, account)
    }

    fn authorize(&self, state: &CoopState, account: &str, command: &Self::Action) -> bool {
        // `ExpireTurn` may only execute through the server's internal system path
        // (`SYSTEM_ACTOR_ID`); client intents cannot parse or authorize it.
        if matches!(command.action, CoopAction::ExpireTurn { .. }) {
            return account == SYSTEM_ACTOR_ID;
        }
        // Only the authenticated owner of the active seat may command. The
        // reducer itself has no actor identity, so this is the seat boundary.
        self.member(state, account)
            && state
                .participants
                .get(state.active_seat)
                .is_some_and(|seat| seat.account == account)
    }

    fn prepare_action(
        &self,
        state: &CoopState,
        command: CoopCommand,
    ) -> aetheria_persistence::Result<CoopCommand> {
        if !self.engine().is_v3() {
            return Ok(CoopCommand::new(command.action));
        }
        let now_ms = self.now_ms().max(state.turn_started_ms.unwrap_or(0));
        let expired = state
            .turn_deadline_ms
            .is_some_and(|deadline| now_ms >= deadline);
        match command.action {
            // The ticker's read can race a clock adjustment before it takes the lock.
            CoopAction::ExpireTurn { .. } if !expired => Err(Error::Conflict),
            CoopAction::ExpireTurn { .. } | CoopAction::Start => {
                Ok(CoopCommand::timed(command.action, now_ms))
            }
            _ if expired => Err(Error::TurnExpired),
            _ => Ok(CoopCommand {
                board_motion: command.board_motion,
                ..CoopCommand::timed(command.action, now_ms)
            }),
        }
    }

    fn project_system(&self, state: &CoopState) -> aetheria_persistence::Result<Vec<u8>> {
        serde_json::to_vec(&serde_json::json!({
            "kind": "arena8-coop.system-receipt.v1",
            "turn": state.turn_index,
            "round": state.round_index,
            "phase": phase_name(state.phase),
        }))
        .map_err(|_| Error::Invalid)
    }

    fn project_receipt(
        &self,
        state: &CoopState,
        account: &str,
        feedback: &[aetheria_game_core::Value],
    ) -> aetheria_persistence::Result<Vec<u8>> {
        use aetheria_game_core::Value;
        let projection = self.project(state, account)?;
        if self.engine().config().advanced_jewels.is_none() || feedback.is_empty() {
            return Ok(projection);
        }
        let mut result: serde_json::Value =
            serde_json::from_slice(&projection).map_err(|_| Error::Integrity)?;
        if self.engine().is_private_duel() {
            let mut actions = Vec::new();
            for action in feedback {
                let Value::List(action) = action else {
                    continue;
                };
                let [
                    Value::Text(kind),
                    Value::Uint(seat),
                    Value::Text(action),
                    skill,
                    Value::Uint(damage),
                    Value::Uint(shield_damage),
                    Value::Bool(normal_attack),
                    before,
                    after,
                    Value::List(rows),
                ] = action.as_slice()
                else {
                    continue;
                };
                if kind != "duel-action-v1" || *seat > 1 {
                    continue;
                }
                let (jewels, motion) = project_turn_feedback(rows);
                let mut view = serde_json::json!({
                    "seat": seat,
                    "action": action,
                    "damage": damage,
                    "shieldDamage": shield_damage,
                    "normalAttack": normal_attack,
                });
                for entry in rows {
                    if let Value::List(row) = entry
                        && let [Value::Text(tag), Value::Text(json)] = row.as_slice()
                        && tag == "duel-hud-v1"
                    {
                        view["hudAfter"] =
                            serde_json::from_str(json).map_err(|_| Error::Integrity)?;
                    }
                }
                if let Value::Text(skill) = skill {
                    view["skillId"] = skill.as_str().into();
                }
                if let Value::Text(board) = before {
                    view["boardBefore"] = board.as_str().into();
                }
                if let Value::Text(board) = after {
                    view["boardAfter"] = board.as_str().into();
                }
                if !jewels.is_empty() {
                    view["jewelFeedback"] = serde_json::Value::Array(jewels);
                }
                if let Some(motion) = motion {
                    view["boardMotion"] = motion;
                }
                actions.push(view);
            }
            result["duelActions"] = serde_json::Value::Array(actions);
            let enriched = serde_json::to_vec(&result).map_err(|_| Error::Invalid)?;
            if enriched.len() <= aetheria_persistence::MAX_PROJECTION {
                return Ok(enriched);
            }
            if let Some(actions) = result["duelActions"].as_array_mut() {
                for action in actions
                    .iter_mut()
                    .filter_map(|action| action.as_object_mut())
                {
                    action.remove("boardMotion");
                    action.remove("boardBefore");
                    action.remove("boardAfter");
                    action.remove("jewelFeedback");
                }
            }
            return serde_json::to_vec(&result).map_err(|_| Error::Invalid);
        }
        let (rows, motion) = project_turn_feedback(feedback);
        if !rows.is_empty() {
            result["jewelFeedback"] = serde_json::Value::Array(rows);
        }
        if let Some(motion) = motion {
            result["boardMotion"] = motion;
            let animated = serde_json::to_vec(&result).map_err(|_| Error::Invalid)?;
            if animated.len() <= aetheria_persistence::MAX_PROJECTION {
                return Ok(animated);
            }
            if let Some(fields) = result.as_object_mut() {
                fields.remove("boardMotion");
            }
        }
        let enriched = serde_json::to_vec(&result).map_err(|_| Error::Invalid)?;
        // Purely presentational detail must never prevent a valid commitment.
        Ok(if enriched.len() <= aetheria_persistence::MAX_PROJECTION {
            enriched
        } else {
            projection
        })
    }

    fn project(&self, state: &CoopState, account: &str) -> aetheria_persistence::Result<Vec<u8>> {
        let seat = self.seat(state, account).ok_or(Error::Unauthorized)?;
        let ruleset = self.engine().ruleset();
        let config = self.engine().config();
        let is_v3 = config.is_v3();
        let now_ms = self.now_ms();
        let participants = state
            .participants
            .iter()
            .enumerate()
            .map(|(index, participant)| {
                let mut view = serde_json::json!({
                    "seat": index,
                    "petId": participant.pet_id,
                    "level": participant.level,
                    "hp": participant.hp,
                    "maxHp": participant.max_hp,
                    "attack": participant.attack,
                    "defense": participant.defense,
                    "critRateBp": participant.crit_rate_bp,
                    "critDamageBp": participant.crit_damage_bp,
                    "mana": participant.mana,
                    "rage": participant.rage,
                    "shield": participant.shield,
                    "shieldTurns": participant.shield_turns,
                    "cooldowns": participant.cooldowns,
                    "statuses": participant.statuses.iter().flatten().map(|status| serde_json::json!({
                        "kind": status_name(status.kind),
                        "value": status.value,
                        "turns": status.turns,
                    })).collect::<Vec<_>>(),
                    "contribution": {
                        "damage": participant.contribution_damage,
                        "healing": participant.contribution_healing,
                        "shielding": participant.contribution_shielding,
                    },
                    "alive": participant.alive,
                });
                if participant.form > 0 {
                    view["form"] = serde_json::json!(participant.form);
                }
                if let Some(levels) = participant.upgraded_skill_levels() {
                    view["skillLevels"] = serde_json::json!(levels);
                }
                if is_v3 {
                    let pet_cfg = config.pet(&participant.pet_id).ok_or(Error::Integrity)?;
                    // Card and profile identity: the published power class and name.
                    view["rank"] = serde_json::json!(pet_cfg.power_class.to_uppercase());
                    view["name"] = serde_json::json!(pet_cfg
                        .catalog
                        .as_ref()
                        .map_or_else(|| participant.pet_id.clone(), |catalog| catalog.name.clone()));
                    let has_ultimate = pet_cfg.skill_ids_for(participant.level)[3]
                        .is_some_and(|id| config.skill(id).is_some());
                    let ultimate_ready = self.engine().ultimate_charged(state, index);
                    let fire_zone_turns = if state.phase.terminal() {
                        0
                    } else {
                        participant.fire_zone_turns
                    };
                    view["hasUltimate"] = serde_json::json!(has_ultimate);
                    view["ultimateReady"] = serde_json::json!(ultimate_ready);
                    view["fireZoneTurns"] = serde_json::json!(fire_zone_turns);
                    view["passives"] = serde_json::json!([]);
                }
                Ok(view)
            })
            .collect::<aetheria_persistence::Result<Vec<_>>>()?;
        let mut projection = serde_json::json!({
            "schemaVersion": 1,
            "ruleset": {
                "id": ruleset.id,
                "version": ruleset.version,
                "contentHash": hex(&ruleset.content_hash),
                "configDigest": hex(&state.config_digest),
            },
            "you": seat,
            "phase": phase_name(state.phase),
            "activeSeat": state.active_seat,
            "turn": state.turn_index,
            "round": state.round_index,
            "boss": {
                "hp": state.boss.hp,
                "maxHp": state.boss.max_hp,
                "phase": state.boss.phase,
                "shield": state.boss.shield,
                "armorBreakPm": state.boss.incoming_damage_pm(),
                "dotDamage": state.boss.dot_damage,
                "dotTurns": state.boss.dot_turns,
                "transformed": state.boss.transformed,
            },
            "board": state.board.iter().map(|tile| serde_json::json!(tile)).collect::<Vec<_>>(),
            "participants": participants,
            "pending": state.pending.as_ref().map(|pending| serde_json::json!({
                "targets": pending.targets,
                "remaining": pending.remaining,
                "damage": pending.damage,
            })),
        });
        if let Some(effects) = state.duel_effects {
            projection["duel"] = true.into();
            projection["duelEffects"] = serde_json::json!(effects.map(|effect| serde_json::json!({
                "armorBreakPm": effect.armor_break_pm,
                "curse": effect.curse.map(|curse| serde_json::json!({"bonusPm":curse.bonus_pm,"turns":curse.turns})),
                "dotDamage": effect.dot_damage,
                "dotTurns": effect.dot_turns,
                "chillReductionPm": effect.chill_reduction_pm.unwrap_or(0),
            })));
        }
        if config.advanced_jewels.is_some() {
            projection["chillReductionPm"] = state.chill_reduction_pm.unwrap_or(0).into();
        }
        if let Some(skill) = self.engine().boss_form_skill(state.boss.phase) {
            projection["boss"]["skillId"] = skill.id.clone().into();
        }
        // Older bundles retain the historical projection exactly. New local
        // catalog matches present the caller's own published abilities.
        if config.has_artifact_catalog() {
            let own = &state.participants[seat];
            let pet = config.pet(&own.pet_id).ok_or(Error::Integrity)?;
            let slots = [
                ("guard", CoopAction::Guard),
                ("skill", CoopAction::Skill),
                ("signature", CoopAction::Signature),
                ("ultimate", CoopAction::Ultimate),
                ("fire-zone", CoopAction::FireZone),
            ];
            let own_levels = own.skill_levels();
            let mut abilities = Vec::new();
            for (slot, ((kind, action), id)) in slots
                .into_iter()
                .zip(pet.skill_ids_for(own.level))
                .enumerate()
            {
                let Some(id) = id else { continue };
                let skill = config.skill(id).ok_or(Error::Integrity)?;
                let mut entry = serde_json::json!({
                    "kind": kind, "id": id, "mana": skill.mana_cost, "rage": skill.rage_cost,
                    "cooldown": own.cooldowns[slot],
                    "ready": self.engine().ability_ready(state, seat, action),
                });
                if is_v3 {
                    entry["maxCooldown"] = serde_json::json!(skill.cooldown_turns);
                    entry["effectKind"] = serde_json::json!(effect_kind_name(skill.effect.kind));
                    entry["target"] = serde_json::json!(effect_target_name(skill.effect.target));
                    entry["powerPm"] = serde_json::json!(
                        skill.power_at(own_levels[slot]).unwrap_or(skill.power_pm)
                    );
                }
                abilities.push(entry);
            }
            projection["abilities"] = serde_json::Value::Array(abilities);
            projection["bossId"] = self.engine().encounter_id().into();
        }
        if is_v3 {
            let remaining = if state.phase == CoopPhase::Playing {
                state
                    .turn_deadline_ms
                    .map(|deadline| deadline.saturating_sub(now_ms))
            } else {
                None
            };
            let fire_zone_active_turns = if state.phase.terminal() {
                0
            } else {
                state
                    .participants
                    .iter()
                    .map(|participant| participant.fire_zone_turns)
                    .max()
                    .unwrap_or(0)
            };
            let fire_zone_cells: Vec<u8> = if fire_zone_active_turns > 0 {
                FIRE_ZONE_CELLS.to_vec()
            } else {
                Vec::new()
            };
            projection["turnTimeoutMs"] = serde_json::json!(config.party.turn_timeout_ms);
            projection["turnDeadlineUnixMs"] = serde_json::json!(state.turn_deadline_ms);
            projection["turnRemainingMs"] = serde_json::json!(remaining);
            projection["serverUnixMs"] = serde_json::json!(now_ms);
            projection["maxRounds"] = serde_json::json!(self.engine().max_rounds());
            projection["canEndTurn"] = serde_json::json!(
                state.phase == CoopPhase::Playing
                    && state.active_seat == seat
                    && state.participants[seat].alive
                    && state
                        .turn_deadline_ms
                        .is_none_or(|deadline| now_ms < deadline)
            );
            projection["fireZoneActiveTurns"] = serde_json::json!(fire_zone_active_turns);
            projection["fireZoneCells"] = serde_json::json!(fire_zone_cells);
        }
        serde_json::to_vec(&projection).map_err(|_| Error::Invalid)
    }
}
