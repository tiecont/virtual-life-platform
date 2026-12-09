use crate::{
    CombatAction, CombatConfig, GemKind, LoadoutCardEffect, MatchCluster, MatchPhase, MatchShape,
    MatchState, PetState, Side,
    config::ResolvedCard,
    damage::{cluster_damage, mitigated_damage, nova_damage, power_strike_damage, to_u32},
    reducer::{check_card, cluster_yield, gem_count, siphon_gain},
};

/// Choose from the current public board and resources, without consuming or peeking at RNG.
/// Terminal states have no move; the returned sentinel is a swap the reducer rejects.
pub fn choose_ai_action(state: &MatchState, config: &CombatConfig) -> CombatAction {
    let actor = state.active_side;
    if state.phase == MatchPhase::Playing {
        for index in 0..4 {
            if let Some(card) = config.card_for(actor, index)
                && check_card(state, index, &card).is_ok()
                && card_is_useful(state, config, &card)
            {
                return CombatAction::UseCard {
                    actor,
                    slot_index: index as u8,
                };
            }
        }
        let mut best = None;
        let caster = state.pet(actor);
        let target = state.pet(actor.other());
        for (from, to) in state.board.legal_moves() {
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

fn card_is_useful(state: &MatchState, config: &CombatConfig, card: &ResolvedCard<'_>) -> bool {
    let caster = state.pet(state.active_side);
    let target = state.pet(state.active_side.other());
    match card.effect {
        LoadoutCardEffect::BoardSurge {
            base,
            per_elemental,
            target_status,
        } => {
            let count = gem_count(&state.board, GemKind::Elemental);
            let raw = nova_damage(caster, target, base, per_elemental, count, config);
            let lethal =
                mitigated_damage(raw, target, config).saturating_sub(target.shield) >= target.hp;
            let status_opening = target_status
                .is_some_and(|status| target.status_pm(status.kind) == 0)
                && count >= 7;
            count >= 10 || lethal || status_opening
        }
        LoadoutCardEffect::GuardBuff { self_status, .. } => {
            caster.status_pm(self_status.kind) == 0
                && (u64::from(caster.hp) * 10 < u64::from(caster.stats.max_hp) * 7
                    || target.mana == target.stats.max_mana
                    || target.rage == target.stats.max_rage
                    || (caster.shield == 0 && caster.mana >= card.cost.mana + 15))
        }
        LoadoutCardEffect::ResourceDrain {
            mana_limit,
            rage_limit,
            transfer_pm,
        } => {
            let mana_gain = siphon_gain(
                target.mana.min(mana_limit),
                transfer_pm,
                caster.mana - card.cost.mana,
                caster.stats.max_mana,
            );
            let rage_gain = siphon_gain(
                target.rage.min(rage_limit),
                transfer_pm,
                caster.rage - card.cost.rage,
                caster.stats.max_rage,
            );
            u32::from(target.mana) + u32::from(target.rage) >= 40
                && (mana_gain != 0 || rage_gain != 0)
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
            let raw = power_strike_damage(caster, target, base, config);
            let lethal =
                mitigated_damage(raw, target, config).saturating_sub(target.shield) >= target.hp;
            let need_self_buff =
                self_status.is_some_and(|status| caster.status_pm(status.kind) == 0);
            let need_target_debuff =
                target_status.is_some_and(|status| target.status_pm(status.kind) == 0);
            lethal || need_self_buff || need_target_debuff || caster.mana >= 50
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
    let resource_weight = |current: u16, needed: u16| {
        if current < needed && needed - current <= 20 {
            2
        } else {
            1
        }
    };
    let cards = [0, 1, 2, 3]
        .into_iter()
        .filter_map(|slot| config.card_for(actor, slot));
    let mana_weight = cards
        .clone()
        .map(|card| resource_weight(caster.mana, card.cost.mana))
        .max()
        .unwrap_or(1);
    let rage_weight = cards
        .clone()
        .map(|card| resource_weight(caster.rage, card.cost.rage))
        .max()
        .unwrap_or(1);
    let elemental_weight = cards
        .map(|card| resource_weight(caster.elemental_charge, card.cost.elemental_charge))
        .max()
        .unwrap_or(1);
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
    for cluster in clusters {
        shape = shape.max(match cluster.shape {
            MatchShape::Line3 => 0,
            MatchShape::Line4 => 380,
            MatchShape::Line5 | MatchShape::ShapeL | MatchShape::ShapeT => 500,
        });
        let raw = to_u32(cluster_damage(cluster, caster, target, 1000, config));
        damage += u64::from(mitigated_damage(raw, target, config));
        let gained = cluster_yield(cluster, config);
        shield += gained.shield;
        mana += gained.mana;
        rage += gained.rage;
        elemental += gained.elemental;
    }
    [
        shape,
        damage,
        shield.min(u64::from(caster.stats.max_shield - caster.shield)) * shield_weight,
        mana.min(u64::from(caster.stats.max_mana - caster.mana)) * mana_weight
            + rage.min(u64::from(caster.stats.max_rage - caster.rage)) * rage_weight
            + elemental.min(u64::from(
                caster.stats.max_elemental_charge - caster.elemental_charge,
            )) * elemental_weight,
    ]
}
