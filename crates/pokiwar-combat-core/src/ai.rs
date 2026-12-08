use crate::{
    CardConfig, CardEffect, CombatAction, CombatConfig, MatchCluster, MatchPhase, MatchShape,
    MatchState, PetState, StatusKind,
    damage::{cluster_damage, mitigated_damage, nova_damage, to_u32},
    reducer::{check_card, cluster_yield, elemental_count, siphon_gain},
};

/// Choose from the current public board and resources, without consuming or peeking at RNG.
/// Terminal states have no move; the returned sentinel is a swap the reducer rejects.
pub fn choose_ai_action(state: &MatchState, config: &CombatConfig) -> CombatAction {
    let actor = state.active_side;
    if state.phase == MatchPhase::Playing {
        for (index, card) in config.cards.iter().enumerate() {
            if check_card(state, index, card).is_ok() && card_is_useful(state, config, card) {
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
            let score = score_swap(&board.find_matches(), caster, target, config);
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

fn card_is_useful(state: &MatchState, config: &CombatConfig, card: &CardConfig) -> bool {
    let caster = state.pet(state.active_side);
    let target = state.pet(state.active_side.other());
    match card.effect {
        CardEffect::CrimsonNova {
            base,
            per_elemental,
            ..
        } => {
            let count = elemental_count(&state.board);
            let raw = nova_damage(caster, target, base, per_elemental, count, config);
            count >= 10
                || mitigated_damage(raw, target, config).saturating_sub(target.shield) >= target.hp
        }
        CardEffect::AegisWard { .. } => {
            caster.status_pm(StatusKind::DamageReduction) == 0
                && (u64::from(caster.hp) * 10 < u64::from(caster.stats.max_hp) * 7
                    || target.mana == target.stats.max_mana
                    || target.rage == target.stats.max_rage)
        }
        CardEffect::SiphonFang {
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
        CardEffect::PrismShift => {
            let mut board = state.board;
            board.transform_shields();
            let clusters = board.find_matches();
            clusters.len() > 1 || clusters.iter().any(|cluster| cluster.cells.len() >= 4)
        }
    }
}

fn score_swap(
    clusters: &[MatchCluster],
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
    let mana_weight = config
        .cards
        .iter()
        .map(|card| resource_weight(caster.mana, card.cost.mana))
        .max()
        .unwrap_or(1);
    let rage_weight = config
        .cards
        .iter()
        .map(|card| resource_weight(caster.rage, card.cost.rage))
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
    }
    [
        shape,
        damage,
        shield.min(u64::from(caster.stats.max_shield - caster.shield)) * shield_weight,
        mana.min(u64::from(caster.stats.max_mana - caster.mana)) * mana_weight
            + rage.min(u64::from(caster.stats.max_rage - caster.rage)) * rage_weight,
    ]
}
