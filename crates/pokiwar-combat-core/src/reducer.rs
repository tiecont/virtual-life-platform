use std::cmp::Ordering;

use crate::{
    BattleEvent, Board, CombatAction, CombatConfig, CombatError, Cost, Element, ElementRelation,
    GemKind, HitStopTier, LoadoutCardEffect, MatchCluster, MatchEndReason, MatchPhase, MatchState,
    PassiveEffect, PetActionKind, PetState, RageSkillConfig, ResourceKind, Side, StatusInstance,
    StatusKind, TurnResolution,
    board::SplitMix64,
    config::ResolvedCard,
    damage::{
        absorb_damage, apply_attack_passives, cluster_damage, mitigated_damage, nova_damage,
        permille, power_strike_damage, to_u32,
    },
    element_relation,
    events::EventStream,
};

const MAX_CASCADE_WAVES: u8 = 20;

pub fn start_match(seed: u64, config: &CombatConfig) -> Result<TurnResolution, CombatError> {
    config.validate()?;
    let mut rng = SplitMix64(seed);
    let board = Board::generate(&mut rng);
    let first_actor = config.first_actor_override.unwrap_or_else(|| {
        if config.pets[0].speed >= config.pets[1].speed {
            Side::Player
        } else {
            Side::Opponent
        }
    });
    let mut pets = config.pets.clone().map(PetState::new);
    let second = &mut pets[first_actor.other().index()];
    second.mana = config.second_actor_bonus_mana.min(second.stats.max_mana);
    second.shield = config
        .second_actor_bonus_shield
        .min(second.stats.max_shield);
    second.rage = config.second_actor_bonus_rage.min(second.stats.max_rage);
    let state = MatchState {
        board,
        pets,
        rng_state: rng.0,
        active_side: first_actor,
        turn_number: 1,
        extra_turn_streak: 0,
        phase: MatchPhase::Playing,
    };
    let mut turn = Turn::new(state, config);
    turn.events.barrier(BattleEvent::MatchStarted {
        seed,
        first_actor,
        cells: board.cells().flatten().collect(),
    });
    turn.start_turn();
    Ok(turn.resolution())
}

pub fn apply_action(
    state: &MatchState,
    config: &CombatConfig,
    action: CombatAction,
) -> Result<TurnResolution, CombatError> {
    config.validate()?;
    let mut turn = Turn::new(state.clone(), config);
    match action {
        CombatAction::Swap { actor, from, to } => {
            let candidate = if !turn.playing() {
                Err("match_finished")
            } else if actor != state.active_side {
                Err("wrong_actor")
            } else {
                validate_playing_state(state, config)?;
                state.board.try_swap(from, to)
            };
            match candidate {
                Ok(board) => turn.swap(actor, from, to, board),
                Err(reason) => turn.events.barrier(BattleEvent::SwapRejected {
                    actor,
                    from,
                    to,
                    reason: reason.into(),
                }),
            }
        }
        CombatAction::UseCard { actor, slot_index } => {
            if !turn.playing() {
                return Err(CombatError::MatchFinished);
            }
            if actor != state.active_side {
                return Err(CombatError::WrongActor);
            }
            validate_playing_state(state, config)?;
            turn.use_card(actor, slot_index)?;
        }
        CombatAction::UseRageSkill { actor } => {
            if !turn.playing() {
                return Err(CombatError::MatchFinished);
            }
            if actor != state.active_side {
                return Err(CombatError::WrongActor);
            }
            validate_playing_state(state, config)?;
            if config.auto_rage {
                return Err(CombatError::AutomaticRage);
            }
            turn.use_rage_skill(actor)?;
            if turn.playing()
                && config
                    .rage_skill_for(actor)
                    .is_some_and(|skill| skill.ends_turn)
            {
                turn.end_turn(false);
            }
        }
    }
    Ok(turn.resolution())
}

fn validate_playing_state(state: &MatchState, config: &CombatConfig) -> Result<(), CombatError> {
    if state.turn_number == 0
        || state.turn_number > config.max_turns_per_match
        || state.extra_turn_streak > config.max_extra_turns_per_turn
        || state.board.cells().any(|gem| gem.is_none())
        || state.pets.iter().zip(&config.pets).any(|(pet, stats)| {
            pet.stats != *stats
                || pet.hp == 0
                || pet.hp > stats.max_hp
                || pet.shield > stats.max_shield
                || pet.mana > stats.max_mana
                || pet.rage > stats.max_rage
                || pet.elemental_charge > stats.max_elemental_charge
                || pet
                    .statuses
                    .iter()
                    .any(|status| status.remaining_turns == 0)
                || pet
                    .statuses
                    .windows(2)
                    .any(|pair| pair[0].kind >= pair[1].kind)
        })
    {
        return Err(CombatError::InvalidState);
    }
    Ok(())
}

struct Turn<'a> {
    state: MatchState,
    config: &'a CombatConfig,
    events: EventStream,
}

impl<'a> Turn<'a> {
    fn new(state: MatchState, config: &'a CombatConfig) -> Self {
        Self {
            state,
            config,
            events: EventStream::default(),
        }
    }

    fn playing(&self) -> bool {
        self.state.phase == MatchPhase::Playing
    }

    fn resolution(self) -> TurnResolution {
        let bytes = serde_json::to_vec(&self.state).expect("match state has only JSON-safe fields");
        let state_hash = bytes.iter().fold(0xcbf2_9ce4_8422_2325_u64, |hash, &byte| {
            (hash ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3)
        });
        TurnResolution {
            next_state: self.state,
            state_hash,
            events: self.events.events,
        }
    }

    fn swap(&mut self, actor: Side, from: u8, to: u8, board: Board) {
        self.state.board = board;
        self.events
            .barrier(BattleEvent::GemsSwapped { actor, from, to });
        let earns_extra_turn = self.cascade(actor);
        self.trigger_full_rage(actor);
        if self.playing() {
            self.end_turn(earns_extra_turn);
        }
    }

    fn cascade(&mut self, actor: Side) -> bool {
        let mut earns_extra_turn = false;
        let mut clusters = self.state.board.find_matches();
        for wave in 1..=MAX_CASCADE_WAVES {
            if clusters.is_empty() {
                break;
            }
            earns_extra_turn |= clusters
                .iter()
                .any(|cluster| cluster.shape.earns_extra_turn());
            self.state.board.clear(&clusters);
            self.events.barrier(BattleEvent::MatchCleared {
                actor,
                wave,
                combo_index: wave,
                clusters: clusters.iter().map(MatchCluster::event).collect(),
            });
            self.award_resources(actor, &clusters);
            self.wave_damage(actor, wave, &clusters);
            if !self.playing() {
                return false;
            }

            let mut rng = SplitMix64(self.state.rng_state);
            let (moves, spawns) = self.state.board.refill(&mut rng);
            self.state.rng_state = rng.0;
            self.events
                .push(BattleEvent::GemsFell { wave, moves }, false);
            self.events
                .barrier(BattleEvent::GemsSpawned { wave, spawns });
            clusters = self.state.board.find_matches();
        }
        self.stabilize_board(!clusters.is_empty());
        earns_extra_turn
    }

    fn stabilize_board(&mut self, cascade_limit: bool) {
        let reason = if cascade_limit {
            "cascade_limit"
        } else if self.state.board.legal_moves().is_empty() {
            "deadlock"
        } else {
            return;
        };
        let mut rng = SplitMix64(self.state.rng_state);
        self.state.board.shuffle(&mut rng);
        self.state.rng_state = rng.0;
        self.events.barrier(BattleEvent::BoardShuffled {
            cells: self.state.board.cells().flatten().collect(),
            reason: reason.into(),
        });
    }

    fn award_resources(&mut self, actor: Side, clusters: &[MatchCluster]) {
        let pet = self.state.pet_mut(actor);
        let before = Resources::read(pet);
        let mut current = before;
        let mut have_orbs = false;
        for cluster in clusters {
            let yield_ = cluster_yield(cluster, self.config);
            for (resource, amount) in [
                (ResourceKind::Shield, yield_.shield),
                (ResourceKind::Mana, yield_.mana),
                (ResourceKind::Rage, yield_.rage),
                (ResourceKind::ElementalCharge, yield_.elemental),
            ] {
                if amount == 0 {
                    continue;
                }
                current.add(resource, amount);
                have_orbs = true;
                self.events.push(
                    BattleEvent::EnergyOrbsLaunched {
                        actor,
                        source_cells: cluster.cells.clone(),
                        target_resource: resource,
                        orb_count: cluster.cells.len() as u8,
                        amount: to_u32(amount),
                    },
                    false,
                );
            }
        }
        if have_orbs {
            current.write(pet);
            self.events.barrier(Resources::delta(actor, before, pet));
        }
    }

    fn wave_damage(&mut self, actor: Side, wave: u8, clusters: &[MatchCluster]) {
        let target = actor.other();
        let combo_pm = (1000 + u16::from(wave - 1) * 150).min(2000);
        for (gem, element, kind, vfx_key) in [
            (
                GemKind::Sword,
                None,
                PetActionKind::SwordStrike,
                "slash_physical",
            ),
            (
                GemKind::Elemental,
                Some(self.state.pet(actor).stats.element),
                PetActionKind::ElementalCast,
                "elemental_cast",
            ),
        ] {
            let raw = clusters
                .iter()
                .filter(|cluster| cluster.gem == gem)
                .map(|cluster| {
                    cluster_damage(
                        cluster,
                        self.state.pet(actor),
                        self.state.pet(target),
                        combo_pm,
                        self.config,
                    )
                })
                .sum();
            let hit_stop_tier = if wave > 1
                || clusters
                    .iter()
                    .any(|cluster| cluster.gem == gem && cluster.shape.earns_extra_turn())
            {
                HitStopTier::Medium
            } else {
                HitStopTier::Light
            };
            self.attack(
                actor,
                Attack {
                    kind,
                    element,
                    raw: to_u32(raw),
                    vfx_key,
                    hit_stop_tier,
                    combo_index: wave,
                },
            );
            if !self.playing() {
                return;
            }
        }
    }

    fn attack(&mut self, actor: Side, attack: Attack<'_>) {
        if attack.raw == 0 {
            return;
        }
        let target = actor.other();
        let raw_damage = apply_attack_passives(
            attack.raw,
            actor,
            self.state.pet(actor),
            attack.element,
            self.config,
        );
        let defender = self.state.pet_mut(target);
        let relation = attack.element.map_or(ElementRelation::Neutral, |element| {
            element_relation(element, defender.stats.element)
        });
        let mitigated = mitigated_damage(raw_damage, target, defender, self.config);
        let (shield_absorbed, hp_damage) = absorb_damage(defender, mitigated, false);
        self.events.barrier(BattleEvent::PetActionStarted {
            actor,
            target,
            action_kind: attack.kind,
            element: attack.element,
            vfx_key: attack.vfx_key.into(),
        });
        self.events.barrier(BattleEvent::DamageImpact {
            actor,
            target,
            raw_damage,
            mitigated_damage: mitigated,
            shield_absorbed,
            hp_damage,
            target_hp_after: defender.hp,
            target_shield_after: defender.shield,
            element_relation: relation,
            vfx_key: attack.vfx_key.into(),
            hit_stop_tier: attack.hit_stop_tier,
            combo_index: attack.combo_index,
        });
        self.check_knockout(target);
        if raw_damage != 0
            && self.playing()
            && attack.element.is_some()
            && let Some(passive) = self.config.passive_for(actor).cloned()
            && let PassiveEffect::OnElementalHitStatus { status } = passive.effect
        {
            self.events.push(
                BattleEvent::PassiveTriggered {
                    owner: actor,
                    passive_id: passive.id,
                    passive_name: passive.name,
                },
                false,
            );
            self.apply_status(target, status, true);
        }
    }

    fn use_card(&mut self, actor: Side, slot: u8) -> Result<(), CombatError> {
        let index = usize::from(slot);
        let card = self
            .config
            .card_for(actor, index)
            .ok_or(CombatError::UnknownCard)?;
        check_card(&self.state, index, &card)?;
        let pet = self.state.pet_mut(actor);
        let before = Resources::read(pet);
        let Cost {
            mana,
            rage,
            elemental_charge,
        } = card.cost;
        pet.mana -= mana;
        pet.rage -= rage;
        pet.elemental_charge -= elemental_charge;
        pet.cards[index].cooldown_remaining = card.cooldown;
        let card_id = card.id.to_owned();
        let card_name = card.name.to_owned();
        let card_effect = card.effect;
        let card_ends_turn = card.ends_turn;
        self.events.barrier(BattleEvent::CardCutInTriggered {
            actor,
            slot,
            card_id: card_id.clone(),
            card_name,
            element: pet.stats.element,
            mana_spent: mana,
            rage_spent: rage,
            elemental_spent: elemental_charge,
        });
        self.events.barrier(Resources::delta(actor, before, pet));
        self.execute_skill_effect(actor, PetActionKind::CardCast, &card_id, card_effect);
        self.trigger_full_rage(actor);
        if self.playing() && card_ends_turn {
            self.end_turn(false);
        }
        Ok(())
    }

    fn use_rage_skill(&mut self, actor: Side) -> Result<(), CombatError> {
        let skill = self
            .config
            .rage_skill_for(actor)
            .ok_or(CombatError::NoRageSkill)?
            .clone();
        check_rage_skill(&self.state, &skill)?;
        let pet = self.state.pet_mut(actor);
        let before = Resources::read(pet);
        pet.rage -= skill.rage_cost;
        let element = pet.stats.element;
        self.events.barrier(BattleEvent::RageSkillTriggered {
            actor,
            skill_id: skill.id.clone(),
            skill_name: skill.name,
            element,
            rage_spent: skill.rage_cost,
        });
        self.events.barrier(Resources::delta(actor, before, pet));
        self.execute_skill_effect(actor, PetActionKind::RageSkill, &skill.id, skill.effect);
        Ok(())
    }

    // This is a follow-up to the committed action. Only that action controls
    // turn handoff. Never recurse if the skill itself causes another cascade.
    fn trigger_full_rage(&mut self, actor: Side) {
        if self.config.auto_rage
            && self.playing()
            && self.state.pet(actor).rage == self.state.pet(actor).stats.max_rage
            && let Some(skill) = self.config.rage_skill_for(actor)
            && check_rage_skill(&self.state, skill).is_ok()
        {
            self.use_rage_skill(actor).expect("validated rage skill");
        }
    }

    fn execute_skill_effect(
        &mut self,
        actor: Side,
        action_kind: PetActionKind,
        vfx_key: &str,
        effect: LoadoutCardEffect,
    ) {
        match effect {
            LoadoutCardEffect::BoardSurge {
                base,
                per_elemental,
                target_status,
            } => {
                let target = actor.other();
                let caster = self.state.pet(actor);
                let raw = nova_damage(
                    caster,
                    self.state.pet(target),
                    base,
                    per_elemental,
                    gem_count(&self.state.board, GemKind::Elemental),
                    self.config,
                );
                self.attack(
                    actor,
                    Attack {
                        kind: action_kind,
                        element: Some(caster.stats.element),
                        raw,
                        vfx_key,
                        hit_stop_tier: HitStopTier::Heavy,
                        combo_index: 1,
                    },
                );
                if raw != 0
                    && self.playing()
                    && let Some(status) = target_status
                {
                    self.apply_status(target, status, true);
                }
            }
            LoadoutCardEffect::GuardBuff {
                shield,
                self_status,
            } => {
                self.apply_status(actor, self_status, false);
                let pet = self.state.pet_mut(actor);
                let before = Resources::read(pet);
                let mut after = before;
                after.add(ResourceKind::Shield, u64::from(shield));
                after.write(pet);
                self.events.barrier(Resources::delta(actor, before, pet));
            }
            LoadoutCardEffect::ResourceDrain {
                mana_limit,
                rage_limit,
                transfer_pm,
            } => {
                self.siphon(actor, mana_limit, rage_limit, transfer_pm);
            }
            LoadoutCardEffect::GemTransform { from_gem, to_gem } => {
                self.events.barrier(BattleEvent::BoardGemsTransformed {
                    actor,
                    changes: self.state.board.transform_gems(from_gem, to_gem),
                });
                self.cascade(actor);
            }
            LoadoutCardEffect::PowerStrike {
                base,
                self_status,
                target_status,
            } => {
                if let Some(status) = self_status {
                    self.apply_status(actor, status, true);
                }
                let target = actor.other();
                let caster = self.state.pet(actor);
                let raw = power_strike_damage(caster, self.state.pet(target), base, self.config);
                self.attack(
                    actor,
                    Attack {
                        kind: action_kind,
                        element: Some(caster.stats.element),
                        raw,
                        vfx_key,
                        hit_stop_tier: HitStopTier::Heavy,
                        combo_index: 1,
                    },
                );
                if raw != 0
                    && self.playing()
                    && let Some(status) = target_status
                {
                    self.apply_status(target, status, true);
                }
            }
        }
    }

    fn apply_status(&mut self, target: Side, status: StatusInstance, blocking: bool) {
        let applied = self.state.pet_mut(target).refresh_status(status);
        self.events.push(
            BattleEvent::StatusApplied {
                target,
                kind: applied.kind,
                magnitude_pm: applied.magnitude_pm,
                remaining_turns: applied.remaining_turns,
            },
            blocking,
        );
    }

    fn siphon(&mut self, actor: Side, mana_limit: u16, rage_limit: u16, transfer_pm: u16) {
        let target = actor.other();
        let defender = self.state.pet_mut(target);
        let mana_drained = defender.mana.min(mana_limit);
        let rage_drained = defender.rage.min(rage_limit);
        defender.mana -= mana_drained;
        defender.rage -= rage_drained;
        let pet = self.state.pet_mut(actor);
        let mana_gained = siphon_gain(mana_drained, transfer_pm, pet.mana, pet.stats.max_mana);
        let rage_gained = siphon_gain(rage_drained, transfer_pm, pet.rage, pet.stats.max_rage);
        pet.mana += mana_gained;
        pet.rage += rage_gained;
        self.events.barrier(BattleEvent::ResourceDrained {
            actor,
            target,
            mana_drained,
            rage_drained,
            mana_gained,
            rage_gained,
        });
    }

    fn start_turn(&mut self) {
        let side = self.state.active_side;
        for card in &mut self.state.pet_mut(side).cards {
            card.cooldown_remaining = card.cooldown_remaining.saturating_sub(1);
        }
        self.events.barrier(BattleEvent::TurnStarted {
            side,
            turn_number: self.state.turn_number,
        });
        self.apply_turn_start_passive(side);
        self.advance_statuses(side, true);
        self.trigger_full_rage(side);
    }

    fn apply_turn_start_passive(&mut self, side: Side) {
        let Some(passive) = self.config.passive_for(side).cloned() else {
            return;
        };
        match passive.effect {
            PassiveEffect::TurnStartShield { amount } if amount > 0 => {
                let pet = self.state.pet_mut(side);
                let before = Resources::read(pet);
                let mut after = before;
                after.add(ResourceKind::Shield, u64::from(amount));
                after.write(pet);
                if pet.shield != before.shield as u32 {
                    self.events.barrier(BattleEvent::PassiveTriggered {
                        owner: side,
                        passive_id: passive.id,
                        passive_name: passive.name,
                    });
                    self.events.barrier(Resources::delta(side, before, pet));
                }
            }
            PassiveEffect::TurnStartResource {
                mana,
                rage,
                elemental_charge,
            } => {
                let pet = self.state.pet_mut(side);
                let before = Resources::read(pet);
                let mut after = before;
                after.add(ResourceKind::Mana, u64::from(mana));
                after.add(ResourceKind::Rage, u64::from(rage));
                after.add(ResourceKind::ElementalCharge, u64::from(elemental_charge));
                after.write(pet);
                if pet.mana != before.mana as u16
                    || pet.rage != before.rage as u16
                    || pet.elemental_charge != before.elemental as u16
                {
                    self.events.barrier(BattleEvent::PassiveTriggered {
                        owner: side,
                        passive_id: passive.id,
                        passive_name: passive.name,
                    });
                    self.events.barrier(Resources::delta(side, before, pet));
                }
            }
            _ => {}
        }
    }

    fn end_turn(&mut self, earns_extra_turn: bool) {
        let side = self.state.active_side;
        self.advance_statuses(side, false);
        let at_turn_limit = self.state.turn_number >= self.config.max_turns_per_match;
        let mut next_side = side.other();
        if !at_turn_limit
            && earns_extra_turn
            && self.state.extra_turn_streak < self.config.max_extra_turns_per_turn
        {
            self.state.extra_turn_streak += 1;
            next_side = side;
            self.events.barrier(BattleEvent::ExtraTurnGranted {
                side,
                reason: "match_shape".into(),
                streak_count: self.state.extra_turn_streak,
            });
        } else {
            self.state.extra_turn_streak = 0;
        }
        self.events.barrier(BattleEvent::TurnEnded {
            side,
            next_side,
            turn_number: self.state.turn_number,
        });
        if at_turn_limit {
            let [player, opponent] = &self.state.pets;
            let player_ratio = u64::from(player.hp) * u64::from(opponent.stats.max_hp);
            let opponent_ratio = u64::from(opponent.hp) * u64::from(player.stats.max_hp);
            let winner = match player_ratio.cmp(&opponent_ratio) {
                Ordering::Greater => Some(Side::Player),
                Ordering::Less => Some(Side::Opponent),
                Ordering::Equal => None,
            };
            self.finish(winner, MatchEndReason::TurnLimit);
        } else {
            self.state.active_side = next_side;
            self.state.turn_number += 1;
            self.start_turn();
        }
    }

    fn advance_statuses(&mut self, side: Side, at_start: bool) {
        let mut index = 0;
        while let Some(status) = self.state.pet(side).statuses.get(index).copied() {
            if status.kind.ticks_at_start() != at_start {
                index += 1;
                continue;
            }
            if at_start {
                self.tick_status(side, status);
                if !self.playing() {
                    return;
                }
            }
            let statuses = &mut self.state.pet_mut(side).statuses;
            statuses[index].remaining_turns -= 1;
            if statuses[index].remaining_turns == 0 {
                statuses.remove(index);
                self.events.barrier(BattleEvent::StatusExpired {
                    target: side,
                    kind: status.kind,
                });
            } else {
                index += 1;
            }
        }
    }

    fn tick_status(&mut self, side: Side, status: StatusInstance) {
        let pet = self.state.pet_mut(side);
        let before = Resources::read(pet);
        let hp_before = pet.hp;
        let scale = |maximum| permille(u64::from(maximum), u64::from(status.magnitude_pm));
        match status.kind {
            StatusKind::Burn | StatusKind::Poison => {
                absorb_damage(
                    pet,
                    to_u32(scale(pet.stats.max_hp)),
                    status.kind == StatusKind::Poison,
                );
            }
            StatusKind::ShieldRegen => {
                let mut after = before;
                after.add(ResourceKind::Shield, scale(pet.stats.max_shield));
                after.write(pet);
            }
            _ => unreachable!("only start-of-turn statuses can tick"),
        }
        self.events.barrier(BattleEvent::StatusTicked {
            target: side,
            kind: status.kind,
            damage: hp_before - pet.hp,
            target_hp_after: pet.hp,
        });
        if pet.shield != before.shield as u32 {
            self.events.barrier(Resources::delta(side, before, pet));
        }
        self.check_knockout(side);
    }

    fn check_knockout(&mut self, target: Side) {
        if self.state.pet(target).hp == 0 {
            self.events
                .barrier(BattleEvent::PetFainted { side: target });
            self.finish(Some(target.other()), MatchEndReason::Knockout);
        }
    }

    fn finish(&mut self, winner: Option<Side>, reason: MatchEndReason) {
        self.state.phase = MatchPhase::Ended { winner, reason };
        self.events.barrier(BattleEvent::MatchEnded {
            winner,
            reason,
            turn_number: self.state.turn_number,
        });
    }
}

fn check_effect_applicable(
    state: &MatchState,
    effect: LoadoutCardEffect,
) -> Result<(), CombatError> {
    if let LoadoutCardEffect::GemTransform { from_gem, .. } = effect
        && gem_count(&state.board, from_gem) == 0
    {
        return Err(CombatError::CardHasNoEffect);
    }
    Ok(())
}

pub(crate) fn check_card(
    state: &MatchState,
    index: usize,
    card: &ResolvedCard<'_>,
) -> Result<(), CombatError> {
    let pet = state.pet(state.active_side);
    if pet.cards[index].cooldown_remaining != 0 {
        return Err(CombatError::CardOnCooldown);
    }
    if pet.mana < card.cost.mana
        || pet.rage < card.cost.rage
        || pet.elemental_charge < card.cost.elemental_charge
    {
        return Err(CombatError::InsufficientResources);
    }
    check_effect_applicable(state, card.effect)
}

pub(crate) fn check_rage_skill(
    state: &MatchState,
    skill: &RageSkillConfig,
) -> Result<(), CombatError> {
    let pet = state.pet(state.active_side);
    if pet.rage < skill.rage_cost {
        return Err(CombatError::InsufficientResources);
    }
    check_effect_applicable(state, skill.effect)
}

pub(crate) fn gem_count(board: &Board, kind: GemKind) -> usize {
    board.cells().filter(|gem| *gem == Some(kind)).count()
}

pub(crate) fn siphon_gain(drained: u16, transfer_pm: u16, current: u16, max: u16) -> u16 {
    let amount = permille(u64::from(drained), u64::from(transfer_pm));
    amount.min(u64::from(max.saturating_sub(current))) as u16
}

struct Attack<'a> {
    kind: PetActionKind,
    element: Option<Element>,
    raw: u32,
    vfx_key: &'a str,
    hit_stop_tier: HitStopTier,
    combo_index: u8,
}

#[derive(Clone, Copy)]
pub(crate) struct Resources {
    pub shield: u64,
    pub mana: u64,
    pub rage: u64,
    pub elemental: u64,
}

pub(crate) fn cluster_yield(cluster: &MatchCluster, config: &CombatConfig) -> Resources {
    let bonus = cluster.shape.bonus();
    let count = cluster.cells.len() as u64;
    let mut resources = Resources {
        shield: 0,
        mana: bonus,
        rage: bonus,
        elemental: 0,
    };
    match cluster.gem {
        GemKind::Sword => (),
        GemKind::Shield => {
            let factor = 1000 + (u64::from(cluster.shape_mult_pm) - 1000) / 2;
            resources.shield = permille(count * u64::from(config.shield_per_gem), factor);
        }
        GemKind::Mana => resources.mana += count * u64::from(config.mana_per_gem),
        GemKind::Rage => resources.rage += count * u64::from(config.rage_per_gem),
        GemKind::Elemental => {
            resources.elemental = count * u64::from(config.elemental_charge_per_gem)
        }
    }
    resources
}

impl Resources {
    fn read(pet: &PetState) -> Self {
        Self {
            shield: u64::from(pet.shield),
            mana: u64::from(pet.mana),
            rage: u64::from(pet.rage),
            elemental: u64::from(pet.elemental_charge),
        }
    }

    fn add(&mut self, kind: ResourceKind, amount: u64) {
        match kind {
            ResourceKind::Shield => self.shield += amount,
            ResourceKind::Mana => self.mana += amount,
            ResourceKind::Rage => self.rage += amount,
            ResourceKind::ElementalCharge => self.elemental += amount,
        }
    }

    fn write(self, pet: &mut PetState) {
        pet.shield = self.shield.min(u64::from(pet.stats.max_shield)) as u32;
        pet.mana = self.mana.min(u64::from(pet.stats.max_mana)) as u16;
        pet.rage = self.rage.min(u64::from(pet.stats.max_rage)) as u16;
        pet.elemental_charge = self
            .elemental
            .min(u64::from(pet.stats.max_elemental_charge)) as u16;
    }

    fn delta(side: Side, before: Self, after: &PetState) -> BattleEvent {
        let delta = |current, previous: u64| (current - previous as i64) as i32;
        BattleEvent::ResourceUpdated {
            side,
            mana: after.mana,
            rage: after.rage,
            shield: after.shield,
            elemental_charge: after.elemental_charge,
            delta_mana: delta(i64::from(after.mana), before.mana),
            delta_rage: delta(i64::from(after.rage), before.rage),
            delta_shield: delta(i64::from(after.shield), before.shield),
            delta_elemental: delta(i64::from(after.elemental_charge), before.elemental),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deadlock_emits_a_shuffle_with_a_stable_playable_board() {
        let config = CombatConfig::phase1_fixture();
        let mut state = start_match(41, &config).unwrap().next_state;
        let gems = [
            GemKind::Sword,
            GemKind::Shield,
            GemKind::Mana,
            GemKind::Rage,
            GemKind::Elemental,
        ];
        state.board = Board::from_cells(std::array::from_fn(|cell| {
            gems[(cell / 8 * 2 + cell % 8) % 5]
        }));
        assert!(state.board.find_matches().is_empty());
        assert!(state.board.legal_moves().is_empty());
        let mut turn = Turn::new(state, &config);
        assert!(!turn.cascade(Side::Player));
        let result = turn.resolution();
        assert!(result.next_state.board.find_matches().is_empty());
        assert!(!result.next_state.board.legal_moves().is_empty());
        assert!(matches!(&result.events[..], [crate::BattleEventEnvelope {
            seq: 0, group: 1, blocking: true,
            event: BattleEvent::BoardShuffled { reason, cells },
        }] if reason == "deadlock" && cells.iter().copied().eq(result.next_state.board.cells().flatten())));
    }
}
