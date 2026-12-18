use serde::{Deserialize, Serialize};

use crate::{
    BoardPatternMode, BoardPatternShape, Element, ElementRelation, GemKind, MatchShape, Side,
    StatusKind,
};

fn is_zero_u32(value: &u32) -> bool {
    *value == 0
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BattleEventEnvelope {
    /// Zero-based sequence within this resolution.
    pub seq: u32,
    /// One-based playback group.
    pub group: u16,
    /// When true, wait for this group before continuing.
    pub blocking: bool,
    pub event: BattleEvent,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResourceKind {
    Shield,
    Mana,
    Rage,
    ElementalCharge,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HitStopTier {
    Light,
    Medium,
    Heavy,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PetActionKind {
    SwordStrike,
    ElementalCast,
    RageSkill,
    CardCast,
    GuardBuff,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MatchEndReason {
    Knockout,
    TurnLimit,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum BattleEvent {
    MatchStarted {
        seed: u64,
        first_actor: Side,
        cells: Vec<GemKind>, // đúng 64 phần tử
    },
    TurnStarted {
        side: Side,
        turn_number: u16,
    },
    GemsSwapped {
        actor: Side,
        from: u8,
        to: u8,
    },
    SwapRejected {
        actor: Side,
        from: u8,
        to: u8,
        reason: String,
    },
    MatchCleared {
        actor: Side,
        wave: u8,
        combo_index: u8,
        clusters: Vec<MatchClusterEvent>,
    },
    EnergyOrbsLaunched {
        actor: Side,
        source_cells: Vec<u8>,
        target_resource: ResourceKind,
        orb_count: u8,
        amount: u32,
    },
    ResourceUpdated {
        side: Side,
        mana: u16,
        rage: u16,
        shield: u32,
        elemental_charge: u16,
        delta_mana: i32,
        delta_rage: i32,
        delta_shield: i32,
        delta_elemental: i32,
    },
    CardCutInTriggered {
        actor: Side,
        slot: u8,
        card_id: String,
        card_name: String,
        element: Element,
        mana_spent: u16,
        rage_spent: u16,
        elemental_spent: u16,
    },
    RageSkillTriggered {
        actor: Side,
        skill_id: String,
        skill_name: String,
        element: Element,
        rage_spent: u16,
    },
    PassiveTriggered {
        owner: Side,
        passive_id: String,
        passive_name: String,
    },
    BoardGemsTransformed {
        actor: Side,
        changes: Vec<GemTransformChange>,
    },
    BoardPatternResolved {
        actor: Side,
        shape: BoardPatternShape,
        mode: BoardPatternMode,
        anchor_cell: u8,
        cells: Vec<u8>,
        eaten_gems: Vec<GemKind>,
        focus_gem: GemKind,
        bonus_value: u32,
    },
    DomainRuleActivated {
        actor: Side,
        card_id: String,
        rule_kind: String,
        rule_name: String,
        favored_gem: GemKind,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        alt_gem: Option<GemKind>,
        max_stacks: u8,
        remaining_turns: u8,
    },
    DomainRuleProgressed {
        actor: Side,
        card_id: String,
        stacks: u8,
        max_stacks: u8,
        bonus_atk_pm: u16,
        gained_stacks: u8,
    },
    DomainFinisherUnleashed {
        actor: Side,
        target: Side,
        card_id: String,
        rule_name: String,
        stacks_consumed: u8,
        total_scale_pm: u16,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cinema_style: Option<String>,
    },
    ResourceDrained {
        actor: Side,
        target: Side,
        mana_drained: u16,
        rage_drained: u16,
        mana_gained: u16,
        rage_gained: u16,
    },
    StatusApplied {
        target: Side,
        kind: StatusKind,
        magnitude_pm: u16,
        remaining_turns: u8,
    },
    StatusTicked {
        target: Side,
        kind: StatusKind,
        damage: u32,
        target_hp_after: u32,
    },
    StatusExpired {
        target: Side,
        kind: StatusKind,
    },
    PetActionStarted {
        actor: Side,
        target: Side,
        action_kind: PetActionKind,
        element: Option<Element>,
        vfx_key: String,
    },
    DamageImpact {
        actor: Side,
        target: Side,
        raw_damage: u32,
        mitigated_damage: u32,
        shield_absorbed: u32,
        hp_damage: u32,
        target_hp_after: u32,
        target_shield_after: u32,
        element_relation: ElementRelation,
        vfx_key: String,
        hit_stop_tier: HitStopTier,
        combo_index: u8,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        is_crit: bool,
        #[serde(default, skip_serializing_if = "is_zero_u32")]
        lifesteal_heal: u32,
        #[serde(default, skip_serializing_if = "is_zero_u32")]
        thorns_damage: u32,
    },
    GemsFell {
        wave: u8,
        moves: Vec<GemFallMove>,
    },
    GemsSpawned {
        wave: u8,
        spawns: Vec<GemSpawnItem>,
    },
    BoardShuffled {
        cells: Vec<GemKind>, // đúng 64 phần tử
        reason: String,      // "deadlock" hoặc "cascade_limit"
    },
    ExtraTurnGranted {
        side: Side,
        reason: String, // "match_shape"
        streak_count: u8,
    },
    PetFainted {
        side: Side,
    },
    TurnEnded {
        side: Side,
        next_side: Side,
        turn_number: u16,
    },
    MatchEnded {
        winner: Option<Side>, // None nếu hòa (Draw)
        reason: MatchEndReason,
        turn_number: u16,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct MatchClusterEvent {
    pub shape: MatchShape,
    pub gem: GemKind,
    pub cells: Vec<u8>,
    pub anchor_cell: u8,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct GemTransformChange {
    pub cell: u8,
    pub from_gem: GemKind,
    pub to_gem: GemKind,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct GemFallMove {
    pub from: u8,
    pub to: u8,
    pub gem: GemKind,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct GemSpawnItem {
    pub cell: u8,
    pub gem: GemKind,
    pub drop_rows: u8,
}

#[derive(Default)]
pub(crate) struct EventStream {
    pub events: Vec<BattleEventEnvelope>,
    group: u16,
}

impl EventStream {
    pub fn push(&mut self, event: BattleEvent, blocking: bool) {
        let group = self.group + 1;
        self.events.push(BattleEventEnvelope {
            seq: self.events.len() as u32,
            group,
            blocking,
            event,
        });
        if blocking {
            self.group = group;
        }
    }

    pub fn barrier(&mut self, event: BattleEvent) {
        self.push(event, true);
    }
}
