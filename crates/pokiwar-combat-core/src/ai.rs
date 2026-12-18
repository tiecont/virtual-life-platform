use crate::{
    BoardImpact, CombatAction, CombatConfig, Cost, GemKind, LoadoutCardEffect, MatchCluster,
    MatchPhase, MatchShape, MatchState, PetState, Side, TileHazard, UltimateRule,
    damage::{
        apply_attack_passives, cluster_damage, mitigated_damage, nova_damage, power_strike_damage,
        to_u32,
    },
    reducer::{check_card, check_rage_skill, cluster_yield, gem_count, siphon_gain},
};

/// Choose from the current public board and resources, without consuming or peeking at RNG.
/// Terminal states have no move; the returned sentinel is a swap the reducer rejects.
pub fn choose_ai_action(state: &MatchState, config: &CombatConfig) -> CombatAction {
    let actor = state.active_side;
    if state.phase == MatchPhase::Playing {
        for index in 0..config.card_slot_count(actor) {
            if let Some(card) = config.card_for(actor, index)
                && check_card(state, index, &card).is_ok()
                && effect_is_useful(
                    state,
                    config,
                    card.cost,
                    &card.effect,
                    card.modifiers.board_impact,
                    card.ultimate_rule,
                )
            {
                let target_cell = card
                    .ultimate_rule
                    .filter(|rule| rule.is_targeted_board())
                    .and(card.modifiers.board_impact)
                    .map(|impact| state.board.best_target_cell(impact));
                return CombatAction::UseCard {
                    actor,
                    slot_index: index as u8,
                    target_cell,
                };
            }
        }
        if !config.auto_rage
            && let Some(rage_skill) = config.rage_skill_for(actor)
            && check_rage_skill(state, rage_skill).is_ok()
            && effect_is_useful(
                state,
                config,
                Cost {
                    rage: rage_skill.rage_cost,
                    ..Cost::default()
                },
                &rage_skill.effect,
                rage_skill.board_impact,
                None,
            )
        {
            return CombatAction::UseRageSkill { actor };
        }
        let mut best = None;
        let caster = state.pet(actor);
        let target = state.pet(actor.other());
        for (from, to) in state.board.legal_moves() {
            if matches!(state.hazard_at(from), Some(TileHazard::Frozen { .. }))
                || matches!(state.hazard_at(to), Some(TileHazard::Frozen { .. }))
            {
                continue;
            }
            let board = state.board.try_swap(from, to).expect("the swap is legal");
            let score = score_swap(&board.find_matches(), actor, caster, target, config);
            if best.is_none_or(|(previous, _, _)| score > previous) {
                best = Some((score, from, to));
            }
        }
        if let Some((_, from, to)) = best {
            return CombatAction::Swap { actor, from, to };
        }
    }
    CombatAction::Swap {
        actor,
        from: 0,
        to: 0,
    }
}

fn effect_is_useful(
    state: &MatchState,
    config: &CombatConfig,
    cost: Cost,
    effect: &LoadoutCardEffect,
    board_impact: Option<BoardImpact>,
    ultimate_rule: Option<UltimateRule>,
) -> bool {
    let actor = state.active_side;
    let target_side = actor.other();
    let caster = state.pet(actor);
    let target = state.pet(target_side);
    if let Some(rule) = ultimate_rule
        && rule.is_domain_rule()
    {
        return caster.active_domain.is_none();
    }
    if board_impact.is_some()
        && matches!(
            effect,
            LoadoutCardEffect::BoardSurge { .. } | LoadoutCardEffect::PowerStrike { .. }
        )
        && (caster.mana >= cost.mana || cost.rage >= 80)
    {
        return true;
    }
    match *effect {
        LoadoutCardEffect::BoardSurge {
            base,
            per_elemental,
            target_status,
        } => {
            let count = gem_count(&state.board, GemKind::Elemental);
            let raw = apply_attack_passives(
                nova_damage(caster, target, base, per_elemental, count, config),
                actor,
                caster,
                Some(caster.stats.element),
                config,
            );
            let lethal = mitigated_damage(raw, target_side, target, config)
                .saturating_sub(target.shield)
                >= target.hp;
            let status_opening = target_status
                .is_some_and(|status| target.status_pm(status.kind) == 0)
                && count >= 7;
            count >= 10 || lethal || status_opening || (cost.rage >= 80 && count >= 4)
        }
        LoadoutCardEffect::GuardBuff { self_status, .. } => {
            caster.status_pm(self_status.kind) == 0
                && (u64::from(caster.hp) * 10 < u64::from(caster.stats.max_hp) * 7
                    || target.mana == target.stats.max_mana
                    || target.rage == target.stats.max_rage
                    || (caster.shield == 0 && caster.mana >= cost.mana + 15)
                    || cost.rage >= 80)
        }
        LoadoutCardEffect::ResourceDrain {
            mana_limit,
            rage_limit,
            transfer_pm,
        } => {
            let mana_gain = siphon_gain(
                target.mana.min(mana_limit),
                transfer_pm,
                caster.mana.saturating_sub(cost.mana),
                caster.stats.max_mana,
            );
            let rage_gain = siphon_gain(
                target.rage.min(rage_limit),
                transfer_pm,
                caster.rage.saturating_sub(cost.rage),
                caster.stats.max_rage,
            );
            (u32::from(target.mana) + u32::from(target.rage) >= 40
                && (mana_gain != 0 || rage_gain != 0))
                || cost.rage >= 80
        }
        LoadoutCardEffect::GemTransform { from_gem, to_gem } => {
            let mut board = state.board;
            board.transform_gems(from_gem, to_gem);
            let clusters = board.find_matches();
            clusters.len() > 1 || clusters.iter().any(|cluster| cluster.cells.len() >= 4)
        }
        LoadoutCardEffect::PowerStrike {
            base,
            self_status,
            target_status,
        } => {
            let raw = apply_attack_passives(
                power_strike_damage(caster, target, base, config),
                actor,
                caster,
                Some(caster.stats.element),
                config,
            );
            let lethal = mitigated_damage(raw, target_side, target, config)
                .saturating_sub(target.shield)
                >= target.hp;
            let need_self_buff =
                self_status.is_some_and(|status| caster.status_pm(status.kind) == 0);
            let need_target_debuff =
                target_status.is_some_and(|status| target.status_pm(status.kind) == 0);
            lethal || need_self_buff || need_target_debuff || caster.mana >= 50 || cost.rage >= 80
        }
    }
}

fn score_swap(
    clusters: &[MatchCluster],
    actor: Side,
    caster: &PetState,
    target: &PetState,
    config: &CombatConfig,
) -> [u64; 4] {
    let target_side = actor.other();
    let resource_weight = |current: u16, needed: u16| {
        if current < needed && needed - current <= 25 {
            2
        } else {
            1
        }
    };
    let card_count = config.card_slot_count(actor);
    let cards: Vec<_> = (0..card_count)
        .filter_map(|slot| config.card_for(actor, slot))
        .collect();
    let mana_weight = if cards.is_empty() {
        0
    } else {
        cards
            .iter()
            .map(|card| resource_weight(caster.mana, card.cost.mana))
            .max()
            .unwrap_or(1)
    };
    let card_rage_weight = cards
        .iter()
        .map(|card| resource_weight(caster.rage, card.cost.rage))
        .max()
        .unwrap_or(0);
    let skill_rage_weight = config
        .rage_skill_for(actor)
        .map_or(0, |skill| resource_weight(caster.rage, skill.rage_cost));
    let rage_weight = card_rage_weight.max(skill_rage_weight);
    let elemental_weight = if cards.is_empty() {
        0
    } else {
        cards
            .iter()
            .map(|card| resource_weight(caster.elemental_charge, card.cost.elemental_charge))
            .max()
            .unwrap_or(1)
    };
    let shield_weight = if u64::from(caster.hp) * 2 < u64::from(caster.stats.max_hp) {
        2
    } else {
        1
    };
    let mut shape = 0;
    let mut damage = 0;
    let mut shield = 0;
    let mut mana = 0;
    let mut rage = 0;
    let mut elemental = 0;
    let mut domain_bonus = 0;
    for cluster in clusters {
        if let Some(domain) = &caster.active_domain {
            let matches_fav = match domain.rule {
                UltimateRule::InnerQiStance {
                    favored_gem,
                    alt_gem,
                    ..
                }
                | UltimateRule::RunicGemBounty {
                    favored_gem,
                    alt_gem,
                    ..
                } => cluster.gem == favored_gem || cluster.gem == alt_gem,
                UltimateRule::AstralSeal { favored_gem, .. } => cluster.gem == favored_gem,
                _ => false,
            };
            if matches_fav {
                domain_bonus += (cluster.cells.len() as u64) * 55;
            }
        }
        shape = shape.max(match cluster.shape {
            MatchShape::Line3 => 0,
            MatchShape::Line4 => 380,
            MatchShape::Line5 | MatchShape::ShapeL | MatchShape::ShapeT => 500,
        });
        let gem_el = (cluster.gem == GemKind::Elemental).then_some(caster.stats.element);
        let raw = apply_attack_passives(
            to_u32(cluster_damage(cluster, caster, target, 1000, config)),
            actor,
            caster,
            gem_el,
            config,
        );
        damage += u64::from(mitigated_damage(raw, target_side, target, config));
        let gained = cluster_yield(cluster, config);
        shield += gained.shield;
        mana += gained.mana;
        rage += gained.rage;
        elemental += gained.elemental;
    }
    [
        shape,
        damage + domain_bonus,
        shield.min(u64::from(caster.stats.max_shield - caster.shield)) * shield_weight,
        mana.min(u64::from(caster.stats.max_mana - caster.mana)) * mana_weight
            + rage.min(u64::from(caster.stats.max_rage - caster.rage)) * rage_weight
            + elemental.min(u64::from(
                caster.stats.max_elemental_charge - caster.elemental_charge,
            )) * elemental_weight,
    ]
}
