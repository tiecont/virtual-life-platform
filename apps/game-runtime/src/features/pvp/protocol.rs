use aetheria_pet_arena::{PetSwitchNotice, PvpMode, TeamBattleView, TeamEndReason};
use pokiwar_combat_core::{BattleEventEnvelope, CombatAction, Side};
use pokiwar_progression::PlayerProfile;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct OpponentMeta {
    pub player_id: String,
    pub display_name: String,
    pub rating: i32,
    pub is_bot: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientWsMessage {
    JoinQueue {
        mode: PvpMode,
        #[serde(default)]
        room_code: Option<String>,
        #[serde(default)]
        vs_bot: Option<bool>,
        #[serde(default)]
        target_defender_id: Option<String>,
    },
    LeaveQueue,
    Action {
        match_id: Uuid,
        action: CombatAction,
    },
    Forfeit {
        match_id: Uuid,
    },
    Reconnect {
        #[serde(default)]
        match_id: Option<Uuid>,
    },
    Ping {
        #[serde(default)]
        ts: Option<u64>,
    },
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
#[allow(clippy::large_enum_variant)]
pub enum ServerWsMessage {
    Connected {
        player_id: String,
        display_name: String,
        active_match_id: Option<Uuid>,
    },
    Queued {
        mode: PvpMode,
        room_code: Option<String>,
        position: usize,
    },
    QueueLeft,
    MatchFound {
        match_id: Uuid,
        mode: PvpMode,
        your_side: Side,
        opponent: OpponentMeta,
        turn_timeout_secs: u64,
        turn_deadline_ms: u64,
        battle: TeamBattleView,
    },
    MatchResumed {
        match_id: Uuid,
        mode: PvpMode,
        your_side: Side,
        opponent: OpponentMeta,
        turn_timeout_secs: u64,
        turn_deadline_ms: u64,
        battle: TeamBattleView,
    },
    TurnResolved {
        match_id: Uuid,
        events: Vec<BattleEventEnvelope>,
        switches: Vec<PetSwitchNotice>,
        turn_deadline_ms: u64,
        battle: TeamBattleView,
    },
    ActionRejected {
        match_id: Uuid,
        reason: String,
    },
    OpponentDisconnected {
        match_id: Uuid,
        grace_secs: u64,
    },
    OpponentReconnected {
        match_id: Uuid,
    },
    MatchEnded {
        match_id: Uuid,
        mode: PvpMode,
        winner_side: Option<Side>,
        winner_id: Option<String>,
        reason: TeamEndReason,
        rating_before: i32,
        rating_after: i32,
        rating_delta: i32,
        beri_reward: u64,
        profile: PlayerProfile,
        battle: TeamBattleView,
    },
    Error {
        code: String,
        message: String,
    },
    Pong {
        ts: Option<u64>,
    },
}
