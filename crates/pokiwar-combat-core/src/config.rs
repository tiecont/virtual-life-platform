use serde::{Deserialize, Serialize};

use crate::{CombatError, Element, GemKind, Side, StatusInstance, StatusKind, TileHazard};

pub const fn default_pm_1000() -> u16 {
    1000
}

pub const fn default_crit_dmg_pm() -> u16 {
    1500
}

fn is_pm_1000(value: &u16) -> bool {
    *value == 1000
}

fn is_default_crit_dmg(value: &u16) -> bool {
    *value == 1500
}

fn is_zero_u16(value: &u16) -> bool {
    *value == 0
}

const fn default_impact_radius() -> u8 {
    2
}

const fn default_impact_count() -> u8 {
    6
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BoardPatternShape {
    RowSweep,
    ColPierce,
    CrossPlus,
    XSlash,
    SlashMain,
    SlashAnti,
    DiamondBurst,
    SquareCrater,
    HollowRing,
    VChevron,
    CaretFang,
    CornerSigils,
    BorderVortex,
    CheckerWeb,
    SpiralCoil,
    MeteorRain,
    Starburst8,
    GemHunt,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BoardPatternAnchor {
    Center,
    RichestGem,
    RichestAttack,
    TopSky,
    BottomEarth,
    CasterFlank,
    EnemyFlank,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BoardPatternMode {
    Devour,
    DevourFocus,
    Transmute,
    DevourAndSeed,
    SiphonDevour,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BoardImpact {
    pub shape: BoardPatternShape,
    pub anchor: BoardPatternAnchor,
    pub mode: BoardPatternMode,
    pub focus_gem: GemKind,
    #[serde(default = "default_impact_radius")]
    pub radius: u8,
    #[serde(default = "default_impact_count")]
    pub count: u8,
    #[serde(default)]
    pub bonus_per_gem: u16,
}

impl BoardImpact {
    pub(crate) const fn is_valid(self) -> bool {
        self.radius >= 1 && self.radius <= 4 && self.count >= 1 && self.count <= 24
    }
}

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
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub normal_atk_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub elemental_atk_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub skill_power_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub def_efficiency_pm: u16,
    #[serde(default, skip_serializing_if = "is_zero_u16")]
    pub armor_pierce_pm: u16,
    #[serde(default, skip_serializing_if = "is_zero_u16")]
    pub crit_rate_pm: u16,
    #[serde(
        default = "default_crit_dmg_pm",
        skip_serializing_if = "is_default_crit_dmg"
    )]
    pub crit_dmg_pm: u16,
    #[serde(default, skip_serializing_if = "is_zero_u16")]
    pub crit_resist_pm: u16,
    #[serde(default, skip_serializing_if = "is_zero_u16")]
    pub lifesteal_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub heal_shield_pm: u16,
    #[serde(default, skip_serializing_if = "is_zero_u16")]
    pub thorns_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub mana_efficiency_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub rage_efficiency_pm: u16,
    #[serde(default = "default_pm_1000", skip_serializing_if = "is_pm_1000")]
    pub board_yield_pm: u16,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub no_heal: bool,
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
    pub const fn identity(self) -> (&'static str, &'static str) {
        match self {
            Self::CrimsonNova { .. } => ("fixture_burst", "Bộc Phá Nguyên Tố"),
            Self::AegisWard { .. } => ("fixture_ward", "Hộ Thuẫn Linh Giáp"),
            Self::SiphonFang { .. } => ("fixture_drain", "Hấp Tinh Đoạt Nộ"),
            Self::PrismShift => ("fixture_shift", "Chuyển Hóa Ngũ Hành"),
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

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum UltimateRule {
    /// Instant automatic geometric pattern carve across the 8x8 board.
    AutoPattern,
    /// Instant automatic hunt of `focus_gem` across the 8x8 board.
    AutoGemHunt,
    /// Interactive player row selection (`target_cell` picks the row).
    SelectRow,
    /// Interactive player column selection (`target_cell` picks the column).
    SelectCol,
    /// Interactive player area/cross/diamond zone selection (`target_cell` anchors center).
    SelectZone,
    /// No board eat on cast: enters Inner-Qi Stance where matching favored gems boosts ATK and
    /// resource charge rate; reaching `stacks_needed` automatically unleashes a cataclysmic finisher.
    InnerQiStance {
        favored_gem: GemKind,
        alt_gem: GemKind,
        stacks_needed: u8,
        atk_per_gem_pm: u16,
        charge_boost_pm: u16,
        finisher_atk_pm: u16,
        finisher_pierce_pm: u16,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        finisher_status: Option<StatusInstance>,
        duration_turns: u8,
    },
    /// No board eat on cast: marks favored gems as Runic Bounties; matching them surges ATK,
    /// grants Shield, fires bonus follow-up strikes, and detonates a grand finisher at threshold.
    RunicGemBounty {
        favored_gem: GemKind,
        alt_gem: GemKind,
        stacks_needed: u8,
        atk_per_gem_pm: u16,
        shield_per_gem: u16,
        follow_up_atk_pm: u16,
        finisher_atk_pm: u16,
        duration_turns: u8,
    },
    /// No board eat on cast: plants a ticking Doomsday Astral Seal amplified by matched gems,
    /// detonating automatically on reaching `stacks_needed` or when `countdown_turns` hits 0.
    AstralSeal {
        favored_gem: GemKind,
        stacks_needed: u8,
        amplify_per_gem_pm: u16,
        base_finisher_atk_pm: u16,
        finisher_pierce_pm: u16,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        finisher_status: Option<StatusInstance>,
        countdown_turns: u8,
    },
}

const fn is_valid_status_instance(s: StatusInstance) -> bool {
    s.remaining_turns > 0 && s.magnitude_pm > 0
}

impl UltimateRule {
    pub const fn kind_name(self) -> &'static str {
        match self {
            Self::AutoPattern => "auto_pattern",
            Self::AutoGemHunt => "auto_gem_hunt",
            Self::SelectRow => "select_row",
            Self::SelectCol => "select_col",
            Self::SelectZone => "select_zone",
            Self::InnerQiStance { .. } => "inner_qi_stance",
            Self::RunicGemBounty { .. } => "runic_gem_bounty",
            Self::AstralSeal { .. } => "astral_seal",
        }
    }

    pub const fn is_domain_rule(self) -> bool {
        matches!(
            self,
            Self::InnerQiStance { .. } | Self::RunicGemBounty { .. } | Self::AstralSeal { .. }
        )
    }

    pub const fn is_targeted_board(self) -> bool {
        matches!(self, Self::SelectRow | Self::SelectCol | Self::SelectZone)
    }

    pub const fn is_valid(self) -> bool {
        match self {
            Self::AutoPattern
            | Self::AutoGemHunt
            | Self::SelectRow
            | Self::SelectCol
            | Self::SelectZone => true,
            Self::InnerQiStance {
                stacks_needed,
                atk_per_gem_pm,
                charge_boost_pm,
                finisher_atk_pm,
                finisher_pierce_pm,
                finisher_status,
                duration_turns,
                ..
            } => {
                stacks_needed >= 3
                    && stacks_needed <= 16
                    && duration_turns >= 1
                    && duration_turns <= 6
                    && atk_per_gem_pm <= 300
                    && charge_boost_pm >= 1000
                    && charge_boost_pm <= 2000
                    && finisher_atk_pm >= 1000
                    && finisher_atk_pm <= 4500
                    && finisher_pierce_pm <= 750
                    && match finisher_status {
                        Some(status) => is_valid_status_instance(status),
                        None => true,
                    }
            }
            Self::RunicGemBounty {
                stacks_needed,
                atk_per_gem_pm,
                shield_per_gem,
                follow_up_atk_pm,
                finisher_atk_pm,
                duration_turns,
                ..
            } => {
                stacks_needed >= 3
                    && stacks_needed <= 16
                    && duration_turns >= 1
                    && duration_turns <= 6
                    && atk_per_gem_pm <= 300
                    && shield_per_gem <= 200
                    && follow_up_atk_pm <= 1500
                    && finisher_atk_pm >= 1000
                    && finisher_atk_pm <= 4000
            }
            Self::AstralSeal {
                stacks_needed,
                amplify_per_gem_pm,
                base_finisher_atk_pm,
                finisher_pierce_pm,
                finisher_status,
                countdown_turns,
                ..
            } => {
                stacks_needed >= 3
                    && stacks_needed <= 16
                    && countdown_turns >= 1
                    && countdown_turns <= 6
                    && amplify_per_gem_pm <= 400
                    && base_finisher_atk_pm >= 800
                    && base_finisher_atk_pm <= 3500
                    && finisher_pierce_pm <= 750
                    && match finisher_status {
                        Some(status) => is_valid_status_instance(status),
                        None => true,
                    }
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct LoadoutCard {
    pub id: String,
    /// Four-card legacy loadouts have no exclusive owner. Ultimates always do.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner_pet_id: Option<String>,
    pub name: String,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board_impact: Option<BoardImpact>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ultimate_rule: Option<UltimateRule>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cinema_style: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub atk_scale_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armor_pierce_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heal_max_hp_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bypass_shield: Option<bool>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum PassiveEffect {
    TurnStartShield {
        amount: u32,
    },
    TurnStartResource {
        mana: u16,
        rage: u16,
        elemental_charge: u16,
    },
    ElementalMastery {
        bonus_pm: u16,
    },
    DamageMitigation {
        reduction_pm: u16,
    },
    LowHpFury {
        threshold_pm: u16,
        bonus_pm: u16,
    },
    OnElementalHitStatus {
        status: StatusInstance,
    },
    CritMastery {
        crit_rate_pm: u16,
        crit_dmg_pm: u16,
    },
    VampiricSoul {
        lifesteal_pm: u16,
        low_hp_bonus_pm: u16,
    },
    BastionReflect {
        start_shield: u32,
        thorns_pm: u16,
    },
    ArcaneHarvest {
        mana_bonus: u16,
        heal_on_cascade: u32,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PassiveSkillConfig {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub effect: PassiveEffect,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RageSkillConfig {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub rage_cost: u16,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board_impact: Option<BoardImpact>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub atk_scale_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub armor_pierce_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heal_max_hp_pm: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bypass_shield: Option<bool>,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct SkillModifiers {
    pub board_impact: Option<BoardImpact>,
    pub atk_scale_pm: Option<u16>,
    pub armor_pierce_pm: Option<u16>,
    pub heal_max_hp_pm: Option<u16>,
    pub bypass_shield: bool,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct ResolvedCard<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub cost: Cost,
    pub cooldown: u8,
    pub ends_turn: bool,
    pub effect: LoadoutCardEffect,
    pub modifiers: SkillModifiers,
    pub ultimate_rule: Option<UltimateRule>,
    pub cinema_style: Option<&'a str>,
}

pub const DEFAULT_SECOND_ACTOR_BONUS_MANA: u16 = 20;
pub const DEFAULT_SECOND_ACTOR_BONUS_SHIELD: u32 = 110;
pub const DEFAULT_SECOND_ACTOR_BONUS_RAGE: u16 = 20;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct CombatConfig {
    pub pets: [PetConfig; 2],
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cards: Vec<CardConfig>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side_loadouts: Option<[[LoadoutCard; 4]; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side_ultimate_cards: Option<[Option<LoadoutCard>; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side_rage_skills: Option<[Option<RageSkillConfig>; 2]>,
    /// Absent on historical replays, where rage was a separate player input.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub auto_rage: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side_passives: Option<[Option<PassiveSkillConfig>; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_actor_override: Option<Side>,
    #[serde(default)]
    pub second_actor_bonus_mana: u16,
    #[serde(default)]
    pub second_actor_bonus_shield: u32,
    #[serde(default)]
    pub second_actor_bonus_rage: u16,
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
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub initial_hazards: Vec<(u8, TileHazard)>,
}

impl CombatConfig {
    pub(crate) fn card_for(&self, side: Side, slot: usize) -> Option<ResolvedCard<'_>> {
        if let Some(ultimates) = &self.side_ultimate_cards {
            if slot != 0 {
                return None;
            }
            let card = ultimates[side.index()].as_ref()?;
            return Some(ResolvedCard {
                id: &card.id,
                name: &card.name,
                cost: card.cost,
                cooldown: card.cooldown,
                ends_turn: card.ends_turn,
                effect: card.effect,
                modifiers: SkillModifiers {
                    board_impact: card.board_impact,
                    atk_scale_pm: card.atk_scale_pm,
                    armor_pierce_pm: card.armor_pierce_pm,
                    heal_max_hp_pm: card.heal_max_hp_pm,
                    bypass_shield: card.bypass_shield.unwrap_or(false),
                },
                ultimate_rule: card.ultimate_rule,
                cinema_style: card.cinema_style.as_deref(),
            });
        }
        if let Some(loadouts) = &self.side_loadouts {
            let card = loadouts[side.index()].get(slot)?;
            return Some(ResolvedCard {
                id: &card.id,
                name: &card.name,
                cost: card.cost,
                cooldown: card.cooldown,
                ends_turn: card.ends_turn,
                effect: card.effect,
                modifiers: SkillModifiers {
                    board_impact: card.board_impact,
                    atk_scale_pm: card.atk_scale_pm,
                    armor_pierce_pm: card.armor_pierce_pm,
                    heal_max_hp_pm: card.heal_max_hp_pm,
                    bypass_shield: card.bypass_shield.unwrap_or(false),
                },
                ultimate_rule: card.ultimate_rule,
                cinema_style: card.cinema_style.as_deref(),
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
            modifiers: SkillModifiers {
                board_impact: None,
                atk_scale_pm: None,
                armor_pierce_pm: None,
                heal_max_hp_pm: None,
                bypass_shield: false,
            },
            ultimate_rule: None,
            cinema_style: None,
        })
    }

    pub fn card_slot_count(&self, side: Side) -> usize {
        if let Some(ultimates) = &self.side_ultimate_cards {
            usize::from(ultimates[side.index()].is_some())
        } else if self.side_loadouts.is_some() {
            4
        } else {
            self.cards.len()
        }
    }

    pub fn rage_skill_for(&self, side: Side) -> Option<&RageSkillConfig> {
        self.side_rage_skills.as_ref()?[side.index()].as_ref()
    }

    pub fn passive_for(&self, side: Side) -> Option<&PassiveSkillConfig> {
        self.side_passives.as_ref()?[side.index()].as_ref()
    }

    /// Constructs a production 4-layer Pokiwar combat configuration without fixture cards.
    #[must_use]
    pub fn from_four_layer(
        turn_limit: u16,
        player: PetConfig,
        opponent: PetConfig,
        side_passives: [Option<PassiveSkillConfig>; 2],
        side_rage_skills: [Option<RageSkillConfig>; 2],
        side_ultimate_cards: [Option<LoadoutCard>; 2],
        first_actor_override: Option<Side>,
    ) -> Self {
        Self {
            pets: [player, opponent],
            cards: Vec::new(),
            side_loadouts: None,
            side_ultimate_cards: Some(side_ultimate_cards),
            side_rage_skills: Some(side_rage_skills),
            auto_rage: false,
            side_passives: Some(side_passives),
            first_actor_override,
            second_actor_bonus_mana: DEFAULT_SECOND_ACTOR_BONUS_MANA,
            second_actor_bonus_shield: DEFAULT_SECOND_ACTOR_BONUS_SHIELD,
            second_actor_bonus_rage: DEFAULT_SECOND_ACTOR_BONUS_RAGE,
            max_turns_per_match: turn_limit.max(1),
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
            initial_hazards: Vec::new(),
        }
    }

    /// Source fixture for internal combat-core and WASM smoke tests.
    pub fn phase1_fixture() -> Self {
        Self {
            pets: [
                PetConfig {
                    id: "fixture_fire".into(),
                    name: "Fixture Fire".into(),
                    element: Element::Fire,
                    max_hp: 1200,
                    atk: 64,
                    def: 32,
                    speed: 105,
                    max_shield: 400,
                    max_mana: 100,
                    max_rage: 100,
                    max_elemental_charge: 100,
                    normal_atk_pm: 1000,
                    elemental_atk_pm: 1000,
                    skill_power_pm: 1000,
                    def_efficiency_pm: 1000,
                    armor_pierce_pm: 0,
                    crit_rate_pm: 0,
                    crit_dmg_pm: 1500,
                    crit_resist_pm: 0,
                    lifesteal_pm: 0,
                    heal_shield_pm: 1000,
                    thorns_pm: 0,
                    mana_efficiency_pm: 1000,
                    rage_efficiency_pm: 1000,
                    board_yield_pm: 1000,
                    no_heal: false,
                },
                PetConfig {
                    id: "fixture_water".into(),
                    name: "Fixture Water".into(),
                    element: Element::Water,
                    max_hp: 1300,
                    atk: 58,
                    def: 40,
                    speed: 98,
                    max_shield: 450,
                    max_mana: 100,
                    max_rage: 100,
                    max_elemental_charge: 100,
                    normal_atk_pm: 1000,
                    elemental_atk_pm: 1000,
                    skill_power_pm: 1000,
                    def_efficiency_pm: 1000,
                    armor_pierce_pm: 0,
                    crit_rate_pm: 0,
                    crit_dmg_pm: 1500,
                    crit_resist_pm: 0,
                    lifesteal_pm: 0,
                    heal_shield_pm: 1000,
                    thorns_pm: 0,
                    mana_efficiency_pm: 1000,
                    rage_efficiency_pm: 1000,
                    board_yield_pm: 1000,
                    no_heal: false,
                },
            ],
            cards: vec![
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
            side_ultimate_cards: None,
            side_rage_skills: None,
            auto_rage: false,
            side_passives: None,
            first_actor_override: None,
            second_actor_bonus_mana: 0,
            second_actor_bonus_shield: 0,
            second_actor_bonus_rage: 0,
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
            initial_hazards: Vec::new(),
        }
    }

    pub(crate) fn validate(&self) -> Result<(), CombatError> {
        let valid_status =
            |status: StatusInstance| status.remaining_turns > 0 && status.magnitude_pm > 0;
        let valid_effect_def = |effect: LoadoutCardEffect| match effect {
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
        let valid_loadout_card = |card: &LoadoutCard| {
            !card.id.trim().is_empty()
                && !card.name.trim().is_empty()
                && card.cooldown > 0
                && valid_effect_def(card.effect)
                && card.board_impact.is_none_or(BoardImpact::is_valid)
                && card.ultimate_rule.is_none_or(UltimateRule::is_valid)
                && card.armor_pierce_pm.is_none_or(|p| p <= 750)
                && card.heal_max_hp_pm.is_none_or(|h| h <= 600)
        };
        let valid_rage_skill = |skill: &RageSkillConfig| {
            !skill.id.trim().is_empty()
                && !skill.name.trim().is_empty()
                && skill.rage_cost > 0
                && valid_effect_def(skill.effect)
                && skill.board_impact.is_none_or(BoardImpact::is_valid)
                && skill.armor_pierce_pm.is_none_or(|p| p <= 750)
                && skill.heal_max_hp_pm.is_none_or(|h| h <= 600)
        };
        let valid_passive = |passive: &PassiveSkillConfig| {
            let valid_passive_effect = match passive.effect {
                PassiveEffect::TurnStartShield { amount } => amount <= i32::MAX as u32,
                PassiveEffect::TurnStartResource { .. } => true,
                PassiveEffect::ElementalMastery { bonus_pm } => bonus_pm <= 1000,
                PassiveEffect::DamageMitigation { reduction_pm } => reduction_pm <= 500,
                PassiveEffect::LowHpFury {
                    threshold_pm,
                    bonus_pm,
                } => threshold_pm > 0 && threshold_pm <= 1000 && bonus_pm <= 1000,
                PassiveEffect::OnElementalHitStatus { status } => valid_status(status),
                PassiveEffect::CritMastery {
                    crit_rate_pm,
                    crit_dmg_pm,
                } => crit_rate_pm <= 500 && crit_dmg_pm <= 1000,
                PassiveEffect::VampiricSoul {
                    lifesteal_pm,
                    low_hp_bonus_pm,
                } => lifesteal_pm <= 500 && low_hp_bonus_pm <= 500,
                PassiveEffect::BastionReflect {
                    start_shield,
                    thorns_pm,
                } => start_shield <= i32::MAX as u32 && thorns_pm <= 600,
                PassiveEffect::ArcaneHarvest {
                    mana_bonus,
                    heal_on_cascade,
                } => mana_bonus <= 50 && heal_on_cascade <= i32::MAX as u32,
            };
            !passive.id.trim().is_empty() && !passive.name.trim().is_empty() && valid_passive_effect
        };

        if (self.side_loadouts.is_some() && self.side_ultimate_cards.is_some())
            || self.cards.len() > 4
            || (self.cards.is_empty()
                && self.side_loadouts.is_none()
                && self.side_ultimate_cards.is_none())
            || self.max_turns_per_match == 0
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
            || self.side_ultimate_cards.as_ref().is_some_and(|ultimates| {
                ultimates.iter().zip(&self.pets).any(|(slot, pet)| {
                    slot.as_ref().is_some_and(|card| {
                        !valid_loadout_card(card)
                            || card
                                .owner_pet_id
                                .as_deref()
                                .is_some_and(|owner| owner != pet.id.as_str())
                    })
                })
            })
            || self.side_rage_skills.as_ref().is_some_and(|skills| {
                skills
                    .iter()
                    .flatten()
                    .any(|skill| !valid_rage_skill(skill))
            })
            || self.side_passives.as_ref().is_some_and(|passives| {
                passives
                    .iter()
                    .flatten()
                    .any(|passive| !valid_passive(passive))
            })
        {
            return Err(CombatError::InvalidConfig);
        }
        Ok(())
    }
}
