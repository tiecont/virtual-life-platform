use serde::{Deserialize, Serialize};

use crate::{CombatError, Element, GemKind, Side, StatusInstance, StatusKind};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetConfig {
    pub id: String,
    pub name: String,
    pub element: Element,
    pub max_hp: u32,
    pub atk: u32,
    pub def: u32,
    pub speed: u32,
    pub max_shield: u32,
    pub max_mana: u16,
    pub max_rage: u16,
    pub max_elemental_charge: u16,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct Cost {
    pub mana: u16,
    pub rage: u16,
    pub elemental_charge: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CardEffect {
    CrimsonNova {
        base: u32,
        per_elemental: u32,
        burn: StatusInstance,
    },
    AegisWard {
        shield: u32,
        reduction: StatusInstance,
    },
    SiphonFang {
        mana_limit: u16,
        rage_limit: u16,
        transfer_pm: u16,
    },
    PrismShift,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardConfig {
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: CardEffect,
}

impl CardEffect {
    pub(crate) const fn identity(self) -> (&'static str, &'static str) {
        match self {
            Self::CrimsonNova { .. } => ("crimson_nova", "Bộc Phá Nguyên Tố"),
            Self::AegisWard { .. } => ("aegis_ward", "Hộ Thuẫn Linh Giáp"),
            Self::SiphonFang { .. } => ("siphon_fang", "Hấp Tinh Đoạt Nộ"),
            Self::PrismShift => ("prism_shift", "Chuyển Hóa Ngũ Hành"),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LoadoutCardEffect {
    BoardSurge {
        base: u32,
        per_elemental: u32,
        target_status: Option<StatusInstance>,
    },
    GuardBuff {
        shield: u32,
        self_status: StatusInstance,
    },
    ResourceDrain {
        mana_limit: u16,
        rage_limit: u16,
        transfer_pm: u16,
    },
    GemTransform {
        from_gem: GemKind,
        to_gem: GemKind,
    },
    PowerStrike {
        base: u32,
        self_status: Option<StatusInstance>,
        target_status: Option<StatusInstance>,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LoadoutCard {
    pub id: String,
    pub name: String,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct ResolvedCard<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
}

pub const DEFAULT_SECOND_ACTOR_BONUS_MANA: u16 = 20;
pub const DEFAULT_SECOND_ACTOR_BONUS_SHIELD: u32 = 110;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CombatConfig {
    pub pets: [PetConfig; 2],
    pub cards: [CardConfig; 4],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side_loadouts: Option<[[LoadoutCard; 4]; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_actor_override: Option<Side>,
    #[serde(default)]
    pub second_actor_bonus_mana: u16,
    #[serde(default)]
    pub second_actor_bonus_shield: u32,
    pub max_turns_per_match: u16,
    pub max_extra_turns_per_turn: u8,
    pub advantage_mult_pm: u16,
    pub neutral_mult_pm: u16,
    pub disadvantage_mult_pm: u16,
    pub def_scale: u16,
    pub sword_atk_pm: u16,
    pub shield_per_gem: u16,
    pub mana_per_gem: u16,
    pub rage_per_gem: u16,
    pub elemental_charge_per_gem: u16,
    pub elemental_atk_pm: u16,
}

impl CombatConfig {
    pub(crate) fn card_for(&self, side: Side, slot: usize) -> Option<ResolvedCard<'_>> {
        if let Some(loadouts) = &self.side_loadouts {
            let card = loadouts[side.index()].get(slot)?;
            return Some(ResolvedCard {
                id: &card.id,
                name: &card.name,
                cost: card.cost,
                cooldown: card.cooldown,
                ends_turn: card.ends_turn,
                effect: card.effect,
            });
        }
        let card = self.cards.get(slot)?;
        let (id, name) = card.effect.identity();
        let effect = match card.effect {
            CardEffect::CrimsonNova {
                base,
                per_elemental,
                burn,
            } => LoadoutCardEffect::BoardSurge {
                base,
                per_elemental,
                target_status: Some(burn),
            },
            CardEffect::AegisWard { shield, reduction } => LoadoutCardEffect::GuardBuff {
                shield,
                self_status: reduction,
            },
            CardEffect::SiphonFang {
                mana_limit,
                rage_limit,
                transfer_pm,
            } => LoadoutCardEffect::ResourceDrain {
                mana_limit,
                rage_limit,
                transfer_pm,
            },
            CardEffect::PrismShift => LoadoutCardEffect::GemTransform {
                from_gem: GemKind::Shield,
                to_gem: GemKind::Elemental,
            },
        };
        Some(ResolvedCard {
            id,
            name,
            cost: card.cost,
            cooldown: card.cooldown,
            ends_turn: card.ends_turn,
            effect,
        })
    }

    /// Source fixture for the standalone Phase 1 duel.
    pub fn phase1_fixture() -> Self {
        Self {
            pets: [
                PetConfig {
                    id: "pyreclaw".into(),
                    name: "Hỏa Sư".into(),
                    element: Element::Fire,
                    max_hp: 1200,
                    atk: 64,
                    def: 32,
                    speed: 105,
                    max_shield: 400,
                    max_mana: 100,
                    max_rage: 100,
                    max_elemental_charge: 100,
                },
                PetConfig {
                    id: "tidelume".into(),
                    name: "Thủy Long".into(),
                    element: Element::Water,
                    max_hp: 1300,
                    atk: 58,
                    def: 40,
                    speed: 98,
                    max_shield: 450,
                    max_mana: 100,
                    max_rage: 100,
                    max_elemental_charge: 100,
                },
            ],
            cards: [
                CardConfig {
                    cost: Cost {
                        mana: 30,
                        rage: 20,
                        elemental_charge: 0,
                    },
                    cooldown: 2,
                    ends_turn: true,
                    effect: CardEffect::CrimsonNova {
                        base: 90,
                        per_elemental: 18,
                        burn: StatusInstance {
                            kind: StatusKind::Burn,
                            magnitude_pm: 30,
                            remaining_turns: 2,
                        },
                    },
                },
                CardConfig {
                    cost: Cost {
                        mana: 25,
                        ..Cost::default()
                    },
                    cooldown: 3,
                    ends_turn: false,
                    effect: CardEffect::AegisWard {
                        shield: 120,
                        reduction: StatusInstance {
                            kind: StatusKind::DamageReduction,
                            magnitude_pm: 400,
                            remaining_turns: 2,
                        },
                    },
                },
                CardConfig {
                    cost: Cost {
                        mana: 20,
                        ..Cost::default()
                    },
                    cooldown: 2,
                    ends_turn: false,
                    effect: CardEffect::SiphonFang {
                        mana_limit: 25,
                        rage_limit: 25,
                        transfer_pm: 500,
                    },
                },
                CardConfig {
                    cost: Cost {
                        mana: 30,
                        ..Cost::default()
                    },
                    cooldown: 2,
                    ends_turn: false,
                    effect: CardEffect::PrismShift,
                },
            ],
            side_loadouts: None,
            first_actor_override: None,
            second_actor_bonus_mana: 0,
            second_actor_bonus_shield: 0,
            max_turns_per_match: 60,
            max_extra_turns_per_turn: 2,
            advantage_mult_pm: 1250,
            neutral_mult_pm: 1000,
            disadvantage_mult_pm: 800,
            def_scale: 10,
            sword_atk_pm: 400,
            shield_per_gem: 18,
            mana_per_gem: 10,
            rage_per_gem: 10,
            elemental_charge_per_gem: 10,
            elemental_atk_pm: 380,
        }
    }

    pub(crate) fn validate(&self) -> Result<(), CombatError> {
        let valid_status =
            |status: StatusInstance| status.remaining_turns > 0 && status.magnitude_pm > 0;
        let valid_loadout_card = |card: &LoadoutCard| {
            let valid_effect = match card.effect {
                LoadoutCardEffect::BoardSurge { target_status, .. } => {
                    target_status.is_none_or(valid_status)
                }
                LoadoutCardEffect::GuardBuff { self_status, .. } => valid_status(self_status),
                LoadoutCardEffect::ResourceDrain { transfer_pm, .. } => transfer_pm <= 1000,
                LoadoutCardEffect::GemTransform { from_gem, to_gem } => from_gem != to_gem,
                LoadoutCardEffect::PowerStrike {
                    self_status,
                    target_status,
                    ..
                } => self_status.is_none_or(valid_status) && target_status.is_none_or(valid_status),
            };
            !card.id.trim().is_empty()
                && !card.name.trim().is_empty()
                && card.cooldown > 0
                && valid_effect
        };

        if self.max_turns_per_match == 0
            || self.max_extra_turns_per_turn > 2
            || self.second_actor_bonus_shield > i32::MAX as u32
            || self
                .pets
                .iter()
                .any(|pet| pet.max_hp == 0 || pet.max_shield > i32::MAX as u32)
            || self.cards.iter().any(|card| {
                let invalid_effect = match card.effect {
                    CardEffect::CrimsonNova { burn, .. } => {
                        burn.kind != StatusKind::Burn || burn.remaining_turns == 0
                    }
                    CardEffect::AegisWard { reduction, .. } => {
                        reduction.kind != StatusKind::DamageReduction
                            || reduction.remaining_turns == 0
                    }
                    CardEffect::SiphonFang { transfer_pm, .. } => transfer_pm > 1000,
                    CardEffect::PrismShift => false,
                };
                invalid_effect || card.cooldown == 0
            })
            || self.side_loadouts.as_ref().is_some_and(|loadouts| {
                loadouts
                    .iter()
                    .flatten()
                    .any(|card| !valid_loadout_card(card))
            })
        {
            return Err(CombatError::InvalidConfig);
        }
        Ok(())
    }
}
