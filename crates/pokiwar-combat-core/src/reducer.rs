use std::cmp::Ordering;

use crate::{
    ActiveDomainState, BattleEvent, Board, BoardImpact, BoardPatternMode, CombatAction,
    CombatConfig, CombatError, Cost, Element, ElementRelation, GemKind, HitStopTier,
    LoadoutCardEffect, MatchCluster, MatchEndReason, MatchPhase, MatchState, PassiveEffect,
    PetActionKind, PetState, RageSkillConfig, ResourceKind, Side, StatusInstance, StatusKind,
    TileHazard, TurnResolution, UltimateRule,
    board::{BOARD_CELLS, SplitMix64, square_3x3},
    config::{ResolvedCard, SkillModifiers},
    damage::{
        absorb_damage, apply_attack_passives, cluster_damage, effective_crit_params,
        effective_heal, effective_lifesteal_pm, effective_shield_gain, effective_thorns_pm,
        mitigated_damage_with_pierce, nova_damage_scaled, permille, power_strike_damage_scaled,
        to_u32,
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
        hazards: config.initial_hazards.clone(),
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
                if matches!(state.hazard_at(from), Some(TileHazard::Frozen { .. }))
                    || matches!(state.hazard_at(to), Some(TileHazard::Frozen { .. }))
                {
                    Err("frozen_tile")
                } else {
                    state.board.try_swap(from, to)
                }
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
        CombatAction::UseCard {
            actor,
            slot_index,
            target_cell,
        } => {
            if !turn.playing() {
                return Err(CombatError::MatchFinished);
            }
            if actor != state.active_side {
                return Err(CombatError::WrongActor);
            }
            if target_cell.is_some_and(|c| usize::from(c) >= BOARD_CELLS) {
                return Err(CombatError::InvalidState);
            }
            validate_playing_state(state, config)?;
            turn.use_card(actor, slot_index, target_cell)?;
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
            // Clear/detonate board hazards touched by matched cells.
            if !self.state.hazards.is_empty() {
                let mut bomb_cells = Vec::new();
                for cell in clusters.iter().flat_map(|c| &c.cells) {
                    if let Some(TileHazard::Bomb) = self.state.remove_hazard(*cell) {
                        bomb_cells.extend(square_3x3(*cell));
                    }
                    // Thaw adjacent frozen tiles
                    for neighbor in [
                        cell.checked_sub(8),
                        (cell + 8 < 64).then_some(cell + 8),
                        (cell % 8 > 0).then_some(cell - 1),
                        (cell % 8 < 7).then_some(cell + 1),
                    ]
                    .into_iter()
                    .flatten()
                    {
                        if let Some(pos) = self.state.hazards.iter().position(|&(c, h)| {
                            c == neighbor && matches!(h, TileHazard::Frozen { .. })
                        }) && let TileHazard::Frozen { durability } =
                            &mut self.state.hazards[pos].1
                        {
                            *durability = durability.saturating_sub(1);
                            if *durability == 0 {
                                self.state.hazards.remove(pos);
                            }
                        }
                    }
                }
                if !bomb_cells.is_empty() {
                    bomb_cells.sort_unstable();
                    bomb_cells.dedup();
                    let _ = self.state.board.clear_cells(&bomb_cells);
                    for c in &bomb_cells {
                        self.state.remove_hazard(*c);
                    }
                }
            }
            self.events.barrier(BattleEvent::MatchCleared {
                actor,
                wave,
                combo_index: wave,
                clusters: clusters.iter().map(MatchCluster::event).collect(),
            });
            self.award_resources(actor, &clusters);
            // ArcaneHarvest passive heals on cascade waves >= 2.
            if wave >= 2
                && let Some(passive) = self.config.passive_for(actor).cloned()
                && let PassiveEffect::ArcaneHarvest {
                    heal_on_cascade, ..
                } = passive.effect
                && heal_on_cascade > 0
            {
                let pet = self.state.pet_mut(actor);
                let heal = effective_heal(u64::from(heal_on_cascade), pet);
                if heal > 0 && pet.hp < pet.stats.max_hp {
                    pet.hp = pet.hp.saturating_add(heal).min(pet.stats.max_hp);
                    self.events.push(
                        BattleEvent::PassiveTriggered {
                            owner: actor,
                            passive_id: passive.id,
                            passive_name: passive.name,
                        },
                        false,
                    );
                }
            }
            self.wave_damage(actor, wave, &clusters);
            if !self.playing() {
                return false;
            }
            self.progress_active_domain(actor, wave, &clusters);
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
        let board_yield_pm = u64::from(pet.stats.board_yield_pm);
        let mana_eff_pm = u64::from(pet.stats.mana_efficiency_pm);
        let rage_eff_pm = u64::from(pet.stats.rage_efficiency_pm);
        let domain_charge_boost = pet.active_domain.as_ref().and_then(|d| match d.rule {
            UltimateRule::InnerQiStance {
                favored_gem,
                alt_gem,
                charge_boost_pm,
                ..
            } => Some((favored_gem, alt_gem, u64::from(charge_boost_pm))),
            _ => None,
        });
        for cluster in clusters {
            let yield_ = cluster_yield(cluster, self.config);
            let charge_boost_pm = match domain_charge_boost {
                Some((fav, alt, boost)) if cluster.gem == fav || cluster.gem == alt => boost,
                _ => 1000,
            };
            let shield_amt = effective_shield_gain(permille(yield_.shield, board_yield_pm), pet);
            let mana_amt = permille(
                permille(permille(yield_.mana, board_yield_pm), mana_eff_pm),
                charge_boost_pm,
            );
            let rage_amt = permille(
                permille(permille(yield_.rage, board_yield_pm), rage_eff_pm),
                charge_boost_pm,
            );
            let el_amt = permille(
                permille(permille(yield_.elemental, board_yield_pm), mana_eff_pm),
                charge_boost_pm,
            );
            for (resource, amount) in [
                (ResourceKind::Shield, shield_amt),
                (ResourceKind::Mana, mana_amt),
                (ResourceKind::Rage, rage_amt),
                (ResourceKind::ElementalCharge, el_amt),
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
                    extra_armor_pierce_pm: 0,
                    bypass_shield: false,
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
        let mut raw_damage = apply_attack_passives(
            attack.raw,
            actor,
            self.state.pet(actor),
            attack.element,
            self.config,
        );
        let (crit_rate_pm, crit_dmg_pm) = effective_crit_params(
            actor,
            self.state.pet(actor),
            self.state.pet(target),
            self.config,
        );
        let mut is_crit = false;
        if crit_rate_pm > 0 {
            let mut rng = SplitMix64(self.state.rng_state);
            let roll = rng.next_pm();
            self.state.rng_state = rng.0;
            if roll < crit_rate_pm {
                is_crit = true;
                raw_damage = to_u32(permille(u64::from(raw_damage), u64::from(crit_dmg_pm)));
            }
        }
        let total_pierce_pm = self
            .state
            .pet(actor)
            .stats
            .armor_pierce_pm
            .saturating_add(attack.extra_armor_pierce_pm)
            .min(750);
        let lifesteal_pm = effective_lifesteal_pm(actor, self.state.pet(actor), self.config);
        let thorns_pm = effective_thorns_pm(target, self.state.pet(target), self.config);

        let defender = self.state.pet_mut(target);
        let relation = attack.element.map_or(ElementRelation::Neutral, |element| {
            element_relation(element, defender.stats.element)
        });
        let mitigated = mitigated_damage_with_pierce(
            raw_damage,
            target,
            defender,
            total_pierce_pm,
            self.config,
        );
        let (shield_absorbed, hp_damage) = absorb_damage(defender, mitigated, attack.bypass_shield);
        let defender_hp_after = defender.hp;
        let defender_shield_after = defender.shield;

        // Lifesteal healing on attacker
        let lifesteal_heal = if lifesteal_pm > 0 && hp_damage > 0 {
            let attacker = self.state.pet_mut(actor);
            let raw_ls = permille(u64::from(hp_damage), u64::from(lifesteal_pm));
            let heal = effective_heal(raw_ls, attacker);
            let before_hp = attacker.hp;
            attacker.hp = attacker.hp.saturating_add(heal).min(attacker.stats.max_hp);
            attacker.hp.saturating_sub(before_hp)
        } else {
            0
        };

        // Thorns reflection on attacker if defender survived or absorbed hit
        let thorns_damage = if thorns_pm > 0 && mitigated > 0 {
            let reflect = to_u32(permille(u64::from(mitigated), u64::from(thorns_pm)));
            if reflect > 0 {
                let attacker = self.state.pet_mut(actor);
                let (_, reflected_hp) = absorb_damage(attacker, reflect, false);
                reflected_hp
            } else {
                0
            }
        } else {
            0
        };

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
            target_hp_after: defender_hp_after,
            target_shield_after: defender_shield_after,
            element_relation: relation,
            vfx_key: attack.vfx_key.into(),
            hit_stop_tier: if is_crit {
                HitStopTier::Heavy
            } else {
                attack.hit_stop_tier
            },
            combo_index: attack.combo_index,
            is_crit,
            lifesteal_heal,
            thorns_damage,
        });
        self.check_knockout(target);
        if self.playing() {
            self.check_knockout(actor);
        }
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

    fn use_card(
        &mut self,
        actor: Side,
        slot: u8,
        target_cell: Option<u8>,
    ) -> Result<(), CombatError> {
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
        let card_modifiers = card.modifiers;
        let card_rule = card.ultimate_rule;
        let card_cinema = card.cinema_style.map(str::to_owned);
        self.events.barrier(BattleEvent::CardCutInTriggered {
            actor,
            slot,
            card_id: card_id.clone(),
            card_name: card_name.clone(),
            element: pet.stats.element,
            mana_spent: mana,
            rage_spent: rage,
            elemental_spent: elemental_charge,
        });
        self.events.barrier(Resources::delta(actor, before, pet));
        if let Some(rule) = card_rule
            && rule.is_domain_rule()
        {
            self.activate_domain_rule(
                actor,
                &card_id,
                &card_name,
                card_cinema,
                rule,
                card_effect,
                card_modifiers,
            );
        } else {
            self.execute_skill_effect(
                actor,
                PetActionKind::CardCast,
                &card_id,
                card_effect,
                card_modifiers,
                target_cell,
            );
        }
        self.trigger_full_rage(actor);
        if self.playing() && card_ends_turn {
            self.end_turn(false);
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn activate_domain_rule(
        &mut self,
        actor: Side,
        card_id: &str,
        card_name: &str,
        cinema_style: Option<String>,
        rule: UltimateRule,
        effect: LoadoutCardEffect,
        modifiers: SkillModifiers,
    ) {
        if let Some(heal_pm) = modifiers.heal_max_hp_pm
            && heal_pm > 0
        {
            let pet = self.state.pet_mut(actor);
            let raw = permille(u64::from(pet.stats.max_hp), u64::from(heal_pm));
            let heal = effective_heal(raw, pet);
            pet.hp = pet.hp.saturating_add(heal).min(pet.stats.max_hp);
        }
        // Grant opening defensive stance buff or shield if authored on the card.
        match effect {
            LoadoutCardEffect::GuardBuff {
                shield,
                self_status,
            } => {
                self.apply_status(actor, self_status, false);
                if shield > 0 {
                    let pet = self.state.pet_mut(actor);
                    let before = Resources::read(pet);
                    let mut after = before;
                    let total_shield = effective_shield_gain(u64::from(shield), pet);
                    after.add(ResourceKind::Shield, total_shield);
                    after.write(pet);
                    if pet.shield != before.shield as u32 {
                        self.events.barrier(Resources::delta(actor, before, pet));
                    }
                }
            }
            LoadoutCardEffect::PowerStrike {
                self_status: Some(status),
                ..
            } => {
                self.apply_status(actor, status, false);
            }
            _ => {}
        }

        let (favored_gem, alt_gem, max_stacks, remaining_turns) = match rule {
            UltimateRule::InnerQiStance {
                favored_gem,
                alt_gem,
                stacks_needed,
                duration_turns,
                ..
            }
            | UltimateRule::RunicGemBounty {
                favored_gem,
                alt_gem,
                stacks_needed,
                duration_turns,
                ..
            } => (favored_gem, Some(alt_gem), stacks_needed, duration_turns),
            UltimateRule::AstralSeal {
                favored_gem,
                stacks_needed,
                countdown_turns,
                ..
            } => (favored_gem, None, stacks_needed, countdown_turns),
            _ => return,
        };

        self.state.pet_mut(actor).active_domain = Some(ActiveDomainState {
            card_id: card_id.to_owned(),
            card_name: card_name.to_owned(),
            cinema_style,
            rule,
            stacks: 0,
            max_stacks,
            bonus_atk_pm: 0,
            remaining_turns,
        });
        self.events.barrier(BattleEvent::DomainRuleActivated {
            actor,
            card_id: card_id.to_owned(),
            rule_kind: rule.kind_name().to_owned(),
            rule_name: card_name.to_owned(),
            favored_gem,
            alt_gem,
            max_stacks,
            remaining_turns,
        });
    }

    fn progress_active_domain(&mut self, actor: Side, wave: u8, clusters: &[MatchCluster]) {
        let Some(domain) = self.state.pet(actor).active_domain.clone() else {
            return;
        };
        let mut gained_stacks: u8 = 0;
        let mut matched_favored_gems: u32 = 0;
        match domain.rule {
            UltimateRule::InnerQiStance {
                favored_gem,
                alt_gem,
                ..
            }
            | UltimateRule::RunicGemBounty {
                favored_gem,
                alt_gem,
                ..
            } => {
                for cluster in clusters {
                    if cluster.gem == favored_gem || cluster.gem == alt_gem {
                        let count = cluster.cells.len() as u32;
                        matched_favored_gems = matched_favored_gems.saturating_add(count);
                        let bonus = u8::from(cluster.shape.earns_extra_turn());
                        gained_stacks = gained_stacks.saturating_add(
                            (count.min(u32::from(u8::MAX)) as u8).saturating_add(bonus),
                        );
                    }
                }
            }
            UltimateRule::AstralSeal { favored_gem, .. } => {
                for cluster in clusters {
                    if cluster.gem == favored_gem {
                        let count = cluster.cells.len() as u32;
                        matched_favored_gems = matched_favored_gems.saturating_add(count);
                        gained_stacks =
                            gained_stacks.saturating_add((count * 2).min(u32::from(u8::MAX)) as u8);
                    } else {
                        gained_stacks = gained_stacks.saturating_add(1);
                    }
                }
            }
            _ => return,
        }

        if gained_stacks == 0 {
            return;
        }

        let (new_stacks, new_bonus_atk_pm, shield_gain, follow_up_pm) = match domain.rule {
            UltimateRule::InnerQiStance { atk_per_gem_pm, .. } => {
                let s = domain
                    .stacks
                    .saturating_add(gained_stacks)
                    .min(domain.max_stacks);
                let bonus = u16::from(s).saturating_mul(atk_per_gem_pm).min(1200);
                (s, bonus, 0u64, 0u16)
            }
            UltimateRule::RunicGemBounty {
                atk_per_gem_pm,
                shield_per_gem,
                follow_up_atk_pm,
                ..
            } => {
                let s = domain
                    .stacks
                    .saturating_add(gained_stacks)
                    .min(domain.max_stacks);
                let bonus = u16::from(s).saturating_mul(atk_per_gem_pm).min(1200);
                let sh = u64::from(matched_favored_gems) * u64::from(shield_per_gem);
                (s, bonus, sh, follow_up_atk_pm)
            }
            UltimateRule::AstralSeal {
                amplify_per_gem_pm, ..
            } => {
                let s = domain
                    .stacks
                    .saturating_add(gained_stacks)
                    .min(domain.max_stacks);
                let bonus = u16::from(s).saturating_mul(amplify_per_gem_pm).min(1800);
                (s, bonus, 0u64, 0u16)
            }
            _ => return,
        };

        if let Some(active) = self.state.pet_mut(actor).active_domain.as_mut() {
            active.stacks = new_stacks;
            active.bonus_atk_pm = new_bonus_atk_pm;
        }

        self.events.barrier(BattleEvent::DomainRuleProgressed {
            actor,
            card_id: domain.card_id.clone(),
            stacks: new_stacks,
            max_stacks: domain.max_stacks,
            bonus_atk_pm: new_bonus_atk_pm,
            gained_stacks,
        });

        if shield_gain > 0 {
            let pet = self.state.pet_mut(actor);
            let before = Resources::read(pet);
            let mut after = before;
            let eff_sh = effective_shield_gain(shield_gain, pet);
            after.add(ResourceKind::Shield, eff_sh);
            after.write(pet);
            if pet.shield != before.shield as u32 {
                self.events.barrier(Resources::delta(actor, before, pet));
            }
        }

        // RunicGemBounty fires an elemental follow-up strike while building toward the finisher.
        if follow_up_pm > 0 && new_stacks < domain.max_stacks && self.playing() {
            let target = actor.other();
            let caster = self.state.pet(actor);
            let raw = power_strike_damage_scaled(
                caster,
                self.state.pet(target),
                20,
                follow_up_pm,
                0,
                self.config,
            );
            self.attack(
                actor,
                Attack {
                    kind: PetActionKind::ElementalCast,
                    element: Some(caster.stats.element),
                    raw,
                    vfx_key: &domain.card_id,
                    hit_stop_tier: HitStopTier::Medium,
                    combo_index: wave,
                    extra_armor_pierce_pm: 0,
                    bypass_shield: false,
                },
            );
            if !self.playing() {
                return;
            }
        }

        // Full Inner-Qi / Bounty / Seal threshold -> Unleash Cataclysmic Finisher!
        if new_stacks >= domain.max_stacks
            && self.playing()
            && let Some(finished_domain) = self.state.pet_mut(actor).active_domain.take()
        {
            self.unleash_domain_finisher(actor, finished_domain);
        }
    }

    fn unleash_domain_finisher(&mut self, actor: Side, domain: ActiveDomainState) {
        let target = actor.other();
        let (total_scale_pm, pierce_pm, finisher_status) = match domain.rule {
            UltimateRule::InnerQiStance {
                finisher_atk_pm,
                finisher_pierce_pm,
                finisher_status,
                ..
            } => (
                finisher_atk_pm.saturating_add(domain.bonus_atk_pm / 2),
                finisher_pierce_pm,
                finisher_status,
            ),
            UltimateRule::RunicGemBounty {
                finisher_atk_pm, ..
            } => (
                finisher_atk_pm.saturating_add(domain.bonus_atk_pm / 2),
                200,
                None,
            ),
            UltimateRule::AstralSeal {
                base_finisher_atk_pm,
                finisher_pierce_pm,
                finisher_status,
                ..
            } => (
                base_finisher_atk_pm.saturating_add(domain.bonus_atk_pm),
                finisher_pierce_pm,
                finisher_status,
            ),
            _ => return,
        };

        self.events.barrier(BattleEvent::DomainFinisherUnleashed {
            actor,
            target,
            card_id: domain.card_id.clone(),
            rule_name: domain.card_name.clone(),
            stacks_consumed: domain.stacks,
            total_scale_pm,
            cinema_style: domain.cinema_style.clone(),
        });

        let caster = self.state.pet(actor);
        let raw = power_strike_damage_scaled(
            caster,
            self.state.pet(target),
            90,
            total_scale_pm,
            u32::from(domain.stacks) * 18,
            self.config,
        );
        self.attack(
            actor,
            Attack {
                kind: PetActionKind::CardCast,
                element: Some(caster.stats.element),
                raw,
                vfx_key: &domain.card_id,
                hit_stop_tier: HitStopTier::Heavy,
                combo_index: 1,
                extra_armor_pierce_pm: pierce_pm,
                bypass_shield: false,
            },
        );
        if raw != 0
            && self.playing()
            && let Some(status) = finisher_status
        {
            self.apply_status(target, status, true);
        }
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
        // Rage is strictly an empowered combat strike/buff — it NEVER mutates or devours the 8x8 board.
        let modifiers = SkillModifiers {
            board_impact: None,
            atk_scale_pm: skill.atk_scale_pm,
            armor_pierce_pm: skill.armor_pierce_pm,
            heal_max_hp_pm: skill.heal_max_hp_pm,
            bypass_shield: skill.bypass_shield.unwrap_or(false),
        };
        self.execute_skill_effect(
            actor,
            PetActionKind::RageSkill,
            &skill.id,
            skill.effect,
            modifiers,
            None,
        );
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

    fn apply_board_impact(
        &mut self,
        actor: Side,
        impact: BoardImpact,
        is_card_cast: bool,
        target_cell: Option<u8>,
    ) -> u32 {
        let mut rng = SplitMix64(self.state.rng_state);
        let (anchor_cell, cells) =
            self.state
                .board
                .resolve_impact_cells_targeted(impact, actor, target_cell, &mut rng);
        self.state.rng_state = rng.0;
        if cells.is_empty() {
            return 0;
        }
        // Clear any hazards (Frozen, Bomb, CountdownBomb) inside the carved pattern.
        for &c in &cells {
            self.state.remove_hazard(c);
        }

        match impact.mode {
            BoardPatternMode::Transmute => {
                let eaten_gems: Vec<GemKind> = cells
                    .iter()
                    .filter_map(|&c| self.state.board.gem(c))
                    .collect();
                let changes = self.state.board.set_cells(&cells, impact.focus_gem);
                let bonus_value = u32::from(impact.bonus_per_gem) * changes.len() as u32;
                self.events.barrier(BattleEvent::BoardPatternResolved {
                    actor,
                    shape: impact.shape,
                    mode: impact.mode,
                    anchor_cell,
                    cells,
                    eaten_gems,
                    focus_gem: impact.focus_gem,
                    bonus_value,
                });
                if !changes.is_empty() {
                    self.events
                        .barrier(BattleEvent::BoardGemsTransformed { actor, changes });
                    self.cascade(actor);
                }
                bonus_value
            }
            BoardPatternMode::Devour
            | BoardPatternMode::DevourFocus
            | BoardPatternMode::DevourAndSeed
            | BoardPatternMode::SiphonDevour => {
                let eaten_gems = self.state.board.clear_cells(&cells);
                let focus_hits = eaten_gems
                    .iter()
                    .filter(|&&g| g == impact.focus_gem)
                    .count() as u32;
                let total_eaten = eaten_gems.len() as u32;
                let bonus_value = match impact.mode {
                    BoardPatternMode::DevourFocus => {
                        u32::from(impact.bonus_per_gem) * (total_eaten + focus_hits)
                    }
                    _ => u32::from(impact.bonus_per_gem) * total_eaten,
                };
                self.events.barrier(BattleEvent::BoardPatternResolved {
                    actor,
                    shape: impact.shape,
                    mode: impact.mode,
                    anchor_cell,
                    cells: cells.clone(),
                    eaten_gems: eaten_gems.clone(),
                    focus_gem: impact.focus_gem,
                    bonus_value,
                });

                // Harvest scaled resources from devoured gems (bounded so cards don't self-infinite).
                let pet = self.state.pet_mut(actor);
                let before = Resources::read(pet);
                let mut current = before;
                let mut mana_gain = 0u64;
                let mut rage_gain = 0u64;
                let mut shield_gain = 0u64;
                let mut el_gain = 0u64;
                for &gem in &eaten_gems {
                    match gem {
                        GemKind::Shield => {
                            shield_gain += u64::from(self.config.shield_per_gem) / 2;
                        }
                        GemKind::Mana => mana_gain += u64::from(self.config.mana_per_gem) / 2,
                        GemKind::Rage => rage_gain += u64::from(self.config.rage_per_gem) / 2,
                        GemKind::Elemental => {
                            el_gain += u64::from(self.config.elemental_charge_per_gem) / 2;
                        }
                        GemKind::Sword => {}
                    }
                }
                if impact.mode == BoardPatternMode::SiphonDevour {
                    shield_gain += u64::from(bonus_value);
                }
                if is_card_cast {
                    mana_gain = mana_gain.min(12);
                } else {
                    rage_gain = 0;
                }
                let final_shield = effective_shield_gain(shield_gain, pet);
                let final_mana = permille(mana_gain, u64::from(pet.stats.mana_efficiency_pm));
                let final_rage = permille(rage_gain, u64::from(pet.stats.rage_efficiency_pm));
                let final_el = permille(el_gain, u64::from(pet.stats.mana_efficiency_pm));
                current.add(ResourceKind::Shield, final_shield);
                current.add(ResourceKind::Mana, final_mana);
                current.add(ResourceKind::Rage, final_rage);
                current.add(ResourceKind::ElementalCharge, final_el);
                if impact.mode == BoardPatternMode::SiphonDevour && bonus_value > 0 {
                    let heal = effective_heal(u64::from(bonus_value / 2), pet);
                    pet.hp = pet.hp.saturating_add(heal).min(pet.stats.max_hp);
                }
                current.write(pet);
                if pet.shield != before.shield as u32
                    || pet.mana != before.mana as u16
                    || pet.rage != before.rage as u16
                    || pet.elemental_charge != before.elemental as u16
                {
                    self.events.barrier(Resources::delta(actor, before, pet));
                }

                // Gravity refill & spawn
                let mut refill_rng = SplitMix64(self.state.rng_state);
                let (moves, spawns) = self.state.board.refill(&mut refill_rng);
                self.state.rng_state = refill_rng.0;
                self.events
                    .push(BattleEvent::GemsFell { wave: 1, moves }, false);
                self.events
                    .barrier(BattleEvent::GemsSpawned { wave: 1, spawns });

                // Optional seed stamp at pattern core for DevourAndSeed
                if impact.mode == BoardPatternMode::DevourAndSeed {
                    let seed_cells: Vec<u8> = cells
                        .iter()
                        .copied()
                        .take(usize::from(impact.count.clamp(1, 5)))
                        .collect();
                    let changes = self.state.board.set_cells(&seed_cells, impact.focus_gem);
                    if !changes.is_empty() {
                        self.events
                            .barrier(BattleEvent::BoardGemsTransformed { actor, changes });
                    }
                }

                if self.playing() {
                    self.cascade(actor);
                }
                bonus_value
            }
        }
    }

    fn execute_skill_effect(
        &mut self,
        actor: Side,
        action_kind: PetActionKind,
        vfx_key: &str,
        effect: LoadoutCardEffect,
        modifiers: SkillModifiers,
        target_cell: Option<u8>,
    ) {
        let board_bonus = if let Some(impact) = modifiers.board_impact {
            let bonus = self.apply_board_impact(
                actor,
                impact,
                action_kind == PetActionKind::CardCast,
                target_cell,
            );
            if !self.playing() {
                return;
            }
            if impact.mode == BoardPatternMode::SiphonDevour {
                bonus / 2
            } else {
                bonus
            }
        } else {
            0
        };

        if let Some(heal_pm) = modifiers.heal_max_hp_pm
            && heal_pm > 0
        {
            let pet = self.state.pet_mut(actor);
            let raw = permille(u64::from(pet.stats.max_hp), u64::from(heal_pm));
            let heal = effective_heal(raw, pet);
            pet.hp = pet.hp.saturating_add(heal).min(pet.stats.max_hp);
        }

        let pierce_pm = modifiers.armor_pierce_pm.unwrap_or(0);
        let bypass_shield = modifiers.bypass_shield;

        match effect {
            LoadoutCardEffect::BoardSurge {
                base,
                per_elemental,
                target_status,
            } => {
                let target = actor.other();
                let caster = self.state.pet(actor);
                let raw = nova_damage_scaled(
                    caster,
                    self.state.pet(target),
                    base,
                    per_elemental,
                    gem_count(&self.state.board, GemKind::Elemental),
                    modifiers.atk_scale_pm.unwrap_or(0),
                    board_bonus,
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
                        extra_armor_pierce_pm: pierce_pm,
                        bypass_shield,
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
                let total_shield =
                    effective_shield_gain(u64::from(shield) + u64::from(board_bonus), pet);
                after.add(ResourceKind::Shield, total_shield);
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
                let raw = power_strike_damage_scaled(
                    caster,
                    self.state.pet(target),
                    base,
                    modifiers.atk_scale_pm.unwrap_or(1000),
                    board_bonus,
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
                        extra_armor_pierce_pm: pierce_pm,
                        bypass_shield,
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
            PassiveEffect::TurnStartShield { amount }
            | PassiveEffect::BastionReflect {
                start_shield: amount,
                ..
            } if amount > 0 => {
                let pet = self.state.pet_mut(side);
                let before = Resources::read(pet);
                let mut after = before;
                after.add(
                    ResourceKind::Shield,
                    effective_shield_gain(u64::from(amount), pet),
                );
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
            PassiveEffect::ArcaneHarvest { mana_bonus, .. } if mana_bonus > 0 => {
                let pet = self.state.pet_mut(side);
                let before = Resources::read(pet);
                let mut after = before;
                after.add(ResourceKind::Mana, u64::from(mana_bonus));
                after.write(pet);
                if pet.mana != before.mana as u16 {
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
        // Advance active Domain Rule duration; AstralSeal detonates when countdown hits 0.
        if let Some(mut domain) = self.state.pet_mut(side).active_domain.take() {
            domain.remaining_turns = domain.remaining_turns.saturating_sub(1);
            if domain.remaining_turns == 0 {
                if matches!(domain.rule, UltimateRule::AstralSeal { .. }) && self.playing() {
                    self.unleash_domain_finisher(side, domain);
                    if !self.playing() {
                        return;
                    }
                }
            } else {
                self.state.pet_mut(side).active_domain = Some(domain);
            }
        }
        // Tick CountdownBomb hazards on active player's turn end.
        if side == Side::Player && !self.state.hazards.is_empty() {
            let mut exploded_dmg = 0u32;
            let mut idx = 0;
            while idx < self.state.hazards.len() {
                if let TileHazard::CountdownBomb { turns, damage } = &mut self.state.hazards[idx].1
                {
                    *turns = turns.saturating_sub(1);
                    if *turns == 0 {
                        exploded_dmg = exploded_dmg.saturating_add(*damage);
                        self.state.hazards.remove(idx);
                        continue;
                    }
                }
                idx += 1;
            }
            if exploded_dmg > 0 {
                let pet = self.state.pet_mut(side);
                let (_, hp_dmg) = absorb_damage(pet, exploded_dmg, false);
                let hp_after = pet.hp;
                self.events.barrier(BattleEvent::StatusTicked {
                    target: side,
                    kind: StatusKind::Burn,
                    damage: hp_dmg,
                    target_hp_after: hp_after,
                });
                self.check_knockout(side);
                if !self.playing() {
                    return;
                }
            }
        }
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
                let gain = effective_shield_gain(scale(pet.stats.max_shield), pet);
                after.add(ResourceKind::Shield, gain);
                after.write(pet);
            }
            StatusKind::HpRegen => {
                let heal = effective_heal(scale(pet.stats.max_hp), pet);
                pet.hp = pet.hp.saturating_add(heal).min(pet.stats.max_hp);
            }
            _ => unreachable!("only start-of-turn statuses can tick"),
        }
        self.events.barrier(BattleEvent::StatusTicked {
            target: side,
            kind: status.kind,
            damage: hp_before.saturating_sub(pet.hp),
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
    if pet.status_pm(StatusKind::Silence) > 0 {
        return Err(CombatError::Silenced);
    }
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
    extra_armor_pierce_pm: u16,
    bypass_shield: bool,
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
