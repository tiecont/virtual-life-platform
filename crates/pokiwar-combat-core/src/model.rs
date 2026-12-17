use serde::{Deserialize, Serialize};

use crate::{BattleEventEnvelope, Board, MatchEndReason, PetConfig, UltimateRule};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Side {
    Player,
    Opponent,
}

impl Side {
    pub const fn other(self) -> Self {
        match self {
            Self::Player => Self::Opponent,
            Self::Opponent => Self::Player,
        }
    }

    pub(crate) const fn index(self) -> usize {
        match self {
            Self::Player => 0,
            Self::Opponent => 1,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[repr(u8)]
#[serde(rename_all = "snake_case")]
pub enum Element {
    Metal = 0,
    Wood = 1,
    Water = 2,
    Fire = 3,
    Earth = 4,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[repr(u8)]
#[serde(rename_all = "snake_case")]
pub enum GemKind {
    Sword = 0,
    Shield = 1,
    Mana = 2,
    Rage = 3,
    Elemental = 4,
}

impl GemKind {
    pub(crate) const ALL: [Self; 5] = [
        Self::Sword,
        Self::Shield,
        Self::Mana,
        Self::Rage,
        Self::Elemental,
    ];
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StatusKind {
    Burn,
    Poison,
    ShieldRegen,
    AtkUp,
    DefUp,
    DamageReduction,
    HpRegen,
    CritUp,
    Thorns,
    Undying,
    ArmorBreak,
    Weaken,
    GrievousWounds,
    Silence,
}

impl StatusKind {
    pub(crate) const fn ticks_at_start(self) -> bool {
        matches!(
            self,
            Self::Burn | Self::Poison | Self::ShieldRegen | Self::HpRegen
        )
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum TileHazard {
    Frozen { durability: u8 },
    Bomb,
    CountdownBomb { turns: u8, damage: u32 },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct StatusInstance {
    pub kind: StatusKind,
    pub magnitude_pm: u16,
    pub remaining_turns: u8,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct CardSlotState {
    pub cooldown_remaining: u8,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ActiveDomainState {
    pub card_id: String,
    pub card_name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cinema_style: Option<String>,
    pub rule: UltimateRule,
    pub stacks: u8,
    pub max_stacks: u8,
    pub bonus_atk_pm: u16,
    pub remaining_turns: u8,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PetState {
    pub stats: PetConfig,
    pub hp: u32,
    pub shield: u32,
    pub mana: u16,
    pub rage: u16,
    pub elemental_charge: u16,
    pub statuses: Vec<StatusInstance>,
    pub cards: [CardSlotState; 4],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_domain: Option<ActiveDomainState>,
}

impl PetState {
    pub(crate) fn new(stats: PetConfig) -> Self {
        Self {
            hp: stats.max_hp,
            stats,
            shield: 0,
            mana: 0,
            rage: 0,
            elemental_charge: 0,
            statuses: Vec::new(),
            cards: [CardSlotState::default(); 4],
            active_domain: None,
        }
    }

    pub(crate) fn status_pm(&self, kind: StatusKind) -> u16 {
        self.statuses
            .iter()
            .find(|status| status.kind == kind)
            .map_or(0, |status| status.magnitude_pm)
    }

    pub(crate) fn refresh_status(&mut self, mut status: StatusInstance) -> StatusInstance {
        match self
            .statuses
            .binary_search_by_key(&status.kind, |entry| entry.kind)
        {
            Ok(index) => {
                let active = &mut self.statuses[index];
                status.magnitude_pm = status.magnitude_pm.max(active.magnitude_pm);
                status.remaining_turns = status.remaining_turns.max(active.remaining_turns);
                *active = status;
            }
            Err(index) => self.statuses.insert(index, status),
        }
        status
    }

    pub(crate) fn consume_status(&mut self, kind: StatusKind) -> bool {
        if let Ok(index) = self
            .statuses
            .binary_search_by_key(&kind, |entry| entry.kind)
        {
            self.statuses.remove(index);
            return true;
        }
        false
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum MatchPhase {
    Playing,
    Ended {
        winner: Option<Side>,
        reason: MatchEndReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct MatchState {
    pub board: Board,
    pub pets: [PetState; 2],
    pub rng_state: u64,
    pub active_side: Side,
    pub turn_number: u16,
    pub extra_turn_streak: u8,
    pub phase: MatchPhase,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hazards: Vec<(u8, TileHazard)>,
}

impl MatchState {
    pub fn pet(&self, side: Side) -> &PetState {
        &self.pets[side.index()]
    }

    pub(crate) fn pet_mut(&mut self, side: Side) -> &mut PetState {
        &mut self.pets[side.index()]
    }

    pub fn hazard_at(&self, cell: u8) -> Option<TileHazard> {
        self.hazards
            .iter()
            .find_map(|&(c, hazard)| (c == cell).then_some(hazard))
    }

    pub(crate) fn remove_hazard(&mut self, cell: u8) -> Option<TileHazard> {
        if let Some(pos) = self.hazards.iter().position(|&(c, _)| c == cell) {
            Some(self.hazards.remove(pos).1)
        } else {
            None
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CombatAction {
    Swap {
        actor: Side,
        from: u8,
        to: u8,
    },
    UseCard {
        actor: Side,
        slot_index: u8,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        target_cell: Option<u8>,
    },
    UseRageSkill {
        actor: Side,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct TurnResolution {
    pub next_state: MatchState,
    pub events: Vec<BattleEventEnvelope>,
    pub state_hash: u64,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CombatError {
    InvalidConfig,
    InvalidState,
    MatchFinished,
    WrongActor,
    UnknownCard,
    NoRageSkill,
    AutomaticRage,
    CardOnCooldown,
    InsufficientResources,
    CardHasNoEffect,
    Silenced,
}

impl std::fmt::Display for CombatError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(match self {
            Self::InvalidConfig => "invalid combat configuration",
            Self::InvalidState => "invalid match state",
            Self::MatchFinished => "match has ended",
            Self::WrongActor => "actor does not own the current turn",
            Self::UnknownCard => "card slot does not exist",
            Self::NoRageSkill => "pet has no rage skill",
            Self::AutomaticRage => "rage is triggered automatically",
            Self::CardOnCooldown => "card is on cooldown",
            Self::InsufficientResources => "insufficient resources to play the card",
            Self::CardHasNoEffect => "card has no effect on this board",
            Self::Silenced => "pet is silenced and cannot cast ultimate cards",
        })
    }
}

impl std::error::Error for CombatError {}
