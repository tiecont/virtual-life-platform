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
    let passive_bonus_pm =
        config
            .passive_for(actor_side)
            .map_or(0, |passive| match passive.effect {
                PassiveEffect::ElementalMastery { bonus_pm } if attack_element.is_some() => {
                    bonus_pm
                }
                PassiveEffect::LowHpFury {
                    threshold_pm,
                    bonus_pm,
                } if u64::from(actor.hp) * 1000
                    <= u64::from(actor.stats.max_hp) * u64::from(threshold_pm) =>
                {
                    bonus_pm
                }
                _ => 0,
            });
    let domain_bonus_pm = actor
        .active_domain
        .as_ref()
        .map_or(0, |domain| domain.bonus_atk_pm.min(1200));
    let total_bonus_pm = u64::from(passive_bonus_pm) + u64::from(domain_bonus_pm);
    if total_bonus_pm == 0 {
        return raw;
    }
    to_u32(permille(u64::from(raw), 1000 + total_bonus_pm))
}

pub(crate) fn effective_atk(actor: &PetState) -> u64 {
    let atk_up = u64::from(actor.status_pm(StatusKind::AtkUp));
    let weaken = u64::from(actor.status_pm(StatusKind::Weaken).min(500));
    let factor = (1000 + atk_up).saturating_sub(weaken).max(250);
    permille(u64::from(actor.stats.atk), factor)
}

pub(crate) fn effective_crit_params(
    actor_side: Side,
    actor: &PetState,
    target: &PetState,
    config: &CombatConfig,
) -> (u16, u16) {
    let (passive_rate, passive_dmg) =
        config
            .passive_for(actor_side)
            .map_or((0, 0), |passive| match passive.effect {
                PassiveEffect::CritMastery {
                    crit_rate_pm,
                    crit_dmg_pm,
                } => (crit_rate_pm, crit_dmg_pm),
                _ => (0, 0),
            });
    let total_rate = actor
        .stats
        .crit_rate_pm
        .saturating_add(passive_rate)
        .saturating_add(actor.status_pm(StatusKind::CritUp))
        .saturating_sub(target.stats.crit_resist_pm)
        .min(950);
    let total_dmg = actor
        .stats
        .crit_dmg_pm
        .saturating_add(passive_dmg)
        .clamp(1250, 3000);
    (total_rate, total_dmg)
}

pub(crate) fn effective_lifesteal_pm(
    actor_side: Side,
    actor: &PetState,
    config: &CombatConfig,
) -> u16 {
    let passive_ls = config
        .passive_for(actor_side)
        .map_or(0, |passive| match passive.effect {
            PassiveEffect::VampiricSoul {
                lifesteal_pm,
                low_hp_bonus_pm,
            } => {
                if u64::from(actor.hp) * 1000 <= u64::from(actor.stats.max_hp) * 500 {
                    lifesteal_pm.saturating_add(low_hp_bonus_pm)
                } else {
                    lifesteal_pm
                }
            }
            _ => 0,
        });
    actor.stats.lifesteal_pm.saturating_add(passive_ls).min(600)
}

pub(crate) fn effective_thorns_pm(
    target_side: Side,
    target: &PetState,
    config: &CombatConfig,
) -> u16 {
    let passive_thorns =
        config
            .passive_for(target_side)
            .map_or(0, |passive| match passive.effect {
                PassiveEffect::BastionReflect { thorns_pm, .. } => thorns_pm,
                _ => 0,
            });
    target
        .stats
        .thorns_pm
        .saturating_add(passive_thorns)
        .saturating_add(target.status_pm(StatusKind::Thorns))
        .min(700)
}

pub(crate) fn effective_heal(raw_amount: u64, pet: &PetState) -> u32 {
    if raw_amount == 0 || pet.stats.no_heal {
        return 0;
    }
    let scaled = permille(raw_amount, u64::from(pet.stats.heal_shield_pm));
    let anti = u64::from(pet.status_pm(StatusKind::GrievousWounds).min(750));
    to_u32(permille(scaled, 1000 - anti))
}

pub(crate) fn effective_shield_gain(raw_amount: u64, pet: &PetState) -> u64 {
    if raw_amount == 0 {
        return 0;
    }
    let scaled = permille(raw_amount, u64::from(pet.stats.heal_shield_pm));
    let anti = u64::from(pet.status_pm(StatusKind::GrievousWounds).min(750));
    permille(scaled, 1000 - anti)
}

pub(crate) fn mitigated_damage(
    raw: u32,
    target_side: Side,
    target: &PetState,
    config: &CombatConfig,
) -> u32 {
    mitigated_damage_with_pierce(raw, target_side, target, 0, config)
}

pub(crate) fn mitigated_damage_with_pierce(
    raw: u32,
    target_side: Side,
    target: &PetState,
    armor_pierce_pm: u16,
    config: &CombatConfig,
) -> u32 {
    if raw == 0 {
        return 0;
    }
    let def_up = u64::from(target.status_pm(StatusKind::DefUp));
    let armor_break = u64::from(target.status_pm(StatusKind::ArmorBreak).min(600));
    let status_factor = (1000 + def_up).saturating_sub(armor_break).max(200);
    let base_eff_def = permille(
        u64::from(target.stats.def),
        u64::from(target.stats.def_efficiency_pm),
    );
    let effective_def = permille(base_eff_def, status_factor);
    let pierced_def = permille(effective_def, 1000 - u64::from(armor_pierce_pm.min(750)));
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
        (u64::from(raw) * 1000 / (1000 + pierced_def * u64::from(config.def_scale))).max(1);
    to_u32(permille(after_def, 1000 - reduction).max(1))
}

pub(crate) fn cluster_damage(
    cluster: &MatchCluster,
    actor: &PetState,
    target: &PetState,
    combo_pm: u16,
    config: &CombatConfig,
) -> u64 {
    let (power_pm, pet_mult_pm, element_pm) = match cluster.gem {
        GemKind::Sword => (config.sword_atk_pm, actor.stats.normal_atk_pm, 1000),
        GemKind::Elemental => (
            config.elemental_atk_pm,
            actor.stats.elemental_atk_pm,
            element_multiplier_pm(actor.stats.element, target.stats.element, config),
        ),
        _ => return 0,
    };
    let atk = effective_atk(actor);
    let base = permille(
        permille(atk * cluster.cells.len() as u64, u64::from(power_pm)),
        u64::from(pet_mult_pm),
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
    nova_damage_scaled(actor, target, base, per_elemental, count, 0, 0, config)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn nova_damage_scaled(
    actor: &PetState,
    target: &PetState,
    base: u32,
    per_elemental: u32,
    count: usize,
    atk_scale_pm: u16,
    bonus_flat: u32,
    config: &CombatConfig,
) -> u32 {
    let atk_part = if atk_scale_pm > 0 {
        permille(effective_atk(actor), u64::from(atk_scale_pm))
    } else {
        0
    };
    let raw_sum = permille(
        u64::from(base)
            + count as u64 * u64::from(per_elemental)
            + atk_part
            + u64::from(bonus_flat),
        u64::from(actor.stats.skill_power_pm),
    );
    to_u32(raw_damage(
        raw_sum,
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
    power_strike_damage_scaled(actor, target, base, 1000, 0, config)
}

pub(crate) fn power_strike_damage_scaled(
    actor: &PetState,
    target: &PetState,
    base: u32,
    atk_scale_pm: u16,
    bonus_flat: u32,
    config: &CombatConfig,
) -> u32 {
    let atk_part = permille(effective_atk(actor), u64::from(atk_scale_pm));
    let raw_sum = permille(
        u64::from(base) + atk_part + u64::from(bonus_flat),
        u64::from(actor.stats.skill_power_pm),
    );
    to_u32(raw_damage(
        raw_sum,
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
    let mut hp_damage = damage - absorbed;
    if hp_damage >= target.hp && target.hp > 0 && target.consume_status(StatusKind::Undying) {
        hp_damage = target.hp - 1;
        target.hp = 1;
    } else {
        target.hp = target.hp.saturating_sub(hp_damage);
    }
    (absorbed, hp_damage)
}
