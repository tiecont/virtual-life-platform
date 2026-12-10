use serde::{Deserialize, Serialize};

use crate::{
    CombatConfig, Element, GemKind, MatchCluster, PassiveEffect, PetState, Side, StatusKind,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ElementRelation {
    Advantage,
    Neutral,
    Disadvantage,
}

pub fn element_relation(attacker: Element, defender: Element) -> ElementRelation {
    fn beats(element: Element) -> Element {
        match element {
            Element::Metal => Element::Wood,
            Element::Wood => Element::Earth,
            Element::Earth => Element::Water,
            Element::Water => Element::Fire,
            Element::Fire => Element::Metal,
        }
    }

    if beats(attacker) == defender {
        ElementRelation::Advantage
    } else if beats(defender) == attacker {
        ElementRelation::Disadvantage
    } else {
        ElementRelation::Neutral
    }
}

pub fn element_multiplier_pm(attacker: Element, defender: Element, config: &CombatConfig) -> u16 {
    match element_relation(attacker, defender) {
        ElementRelation::Advantage => config.advantage_mult_pm,
        ElementRelation::Neutral => config.neutral_mult_pm,
        ElementRelation::Disadvantage => config.disadvantage_mult_pm,
    }
}

pub(crate) fn permille(value: u64, factor: u64) -> u64 {
    // Split the product so large configured values fit during intermediate scaling.
    value / 1000 * factor + value % 1000 * factor / 1000
}

pub(crate) fn to_u32(value: u64) -> u32 {
    value.min(u64::from(u32::MAX)) as u32
}

pub(crate) fn raw_damage(base: u64, shape_pm: u16, combo_pm: u16, element_pm: u16) -> u64 {
    let shaped = permille(base, u64::from(shape_pm));
    let combo = permille(shaped, u64::from(combo_pm));
    permille(combo, u64::from(element_pm))
}

pub(crate) fn apply_attack_passives(
    raw: u32,
    actor_side: Side,
    actor: &PetState,
    attack_element: Option<Element>,
    config: &CombatConfig,
) -> u32 {
    if raw == 0 {
        return 0;
    }
    let Some(passive) = config.passive_for(actor_side) else {
        return raw;
    };
    let bonus_pm = match passive.effect {
        PassiveEffect::ElementalMastery { bonus_pm } if attack_element.is_some() => bonus_pm,
        PassiveEffect::LowHpFury {
            threshold_pm,
            bonus_pm,
        } if u64::from(actor.hp) * 1000
            <= u64::from(actor.stats.max_hp) * u64::from(threshold_pm) =>
        {
            bonus_pm
        }
        _ => 0,
    };
    if bonus_pm == 0 {
        return raw;
    }
    to_u32(permille(u64::from(raw), 1000 + u64::from(bonus_pm)))
}

pub(crate) fn mitigated_damage(
    raw: u32,
    target_side: Side,
    target: &PetState,
    config: &CombatConfig,
) -> u32 {
    if raw == 0 {
        return 0;
    }
    let effective_def = permille(
        u64::from(target.stats.def),
        1000 + u64::from(target.status_pm(StatusKind::DefUp)),
    );
    let passive_reduction =
        config
            .passive_for(target_side)
            .map_or(0, |passive| match passive.effect {
                PassiveEffect::DamageMitigation { reduction_pm } => reduction_pm,
                _ => 0,
            });
    let reduction =
        u64::from((target.status_pm(StatusKind::DamageReduction) + passive_reduction).min(750));
    let after_def =
        (u64::from(raw) * 1000 / (1000 + effective_def * u64::from(config.def_scale))).max(1);
    to_u32(permille(after_def, 1000 - reduction).max(1))
}

pub(crate) fn cluster_damage(
    cluster: &MatchCluster,
    actor: &PetState,
    target: &PetState,
    combo_pm: u16,
    config: &CombatConfig,
) -> u64 {
    let (power_pm, element_pm) = match cluster.gem {
        GemKind::Sword => (config.sword_atk_pm, 1000),
        GemKind::Elemental => (
            config.elemental_atk_pm,
            element_multiplier_pm(actor.stats.element, target.stats.element, config),
        ),
        _ => return 0,
    };
    let effective_atk = permille(
        u64::from(actor.stats.atk),
        1000 + u64::from(actor.status_pm(StatusKind::AtkUp)),
    );
    let base = permille(
        effective_atk * cluster.cells.len() as u64,
        u64::from(power_pm),
    );
    raw_damage(base, cluster.shape_mult_pm, combo_pm, element_pm)
}

pub(crate) fn nova_damage(
    actor: &PetState,
    target: &PetState,
    base: u32,
    per_elemental: u32,
    count: usize,
    config: &CombatConfig,
) -> u32 {
    to_u32(raw_damage(
        u64::from(base) + count as u64 * u64::from(per_elemental),
        1000,
        1000,
        element_multiplier_pm(actor.stats.element, target.stats.element, config),
    ))
}

pub(crate) fn power_strike_damage(
    actor: &PetState,
    target: &PetState,
    base: u32,
    config: &CombatConfig,
) -> u32 {
    let effective_atk = permille(
        u64::from(actor.stats.atk),
        1000 + u64::from(actor.status_pm(StatusKind::AtkUp)),
    );
    to_u32(raw_damage(
        u64::from(base) + effective_atk,
        1000,
        1000,
        element_multiplier_pm(actor.stats.element, target.stats.element, config),
    ))
}

pub(crate) fn absorb_damage(target: &mut PetState, damage: u32, bypass_shield: bool) -> (u32, u32) {
    let absorbed = if bypass_shield {
        0
    } else {
        damage.min(target.shield)
    };
    target.shield -= absorbed;
    let hp_damage = damage - absorbed;
    target.hp = target.hp.saturating_sub(hp_damage);
    (absorbed, hp_damage)
}
