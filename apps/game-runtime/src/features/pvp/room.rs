use std::{collections::HashMap, sync::Arc, time::Duration};

use aetheria_pet_arena::{PvpMode, TeamBattleSession, TeamMemberSpec};
use pokiwar_combat_core::Side;
use tokio::sync::{Notify, mpsc};
use uuid::Uuid;

use super::{
    protocol::{OpponentMeta, ServerWsMessage},
    roster::side_index,
};

#[derive(Clone, Copy, Debug)]
pub struct PvpConfig {
    pub turn_timeout: Duration,
    pub reconnect_grace: Duration,
    pub bot_think_delay: Duration,
}

impl Default for PvpConfig {
    fn default() -> Self {
        Self {
            turn_timeout: Duration::from_secs(30),
            reconnect_grace: Duration::from_secs(45),
            bot_think_delay: Duration::from_millis(350),
        }
    }
}

#[derive(Clone)]
pub(super) struct ConnectionEntry {
    pub(super) conn_id: Uuid,
    pub(super) tx: mpsc::UnboundedSender<ServerWsMessage>,
}

#[derive(Clone)]
pub(super) struct QueueTicket {
    pub(super) player_id: String,
    pub(super) display_name: String,
    pub(super) rating: i32,
    pub(super) mode: PvpMode,
    pub(super) room_code: Option<String>,
    pub(super) roster: Vec<TeamMemberSpec>,
}

#[derive(Clone)]
pub(super) struct Participant {
    pub(super) player_id: String,
    pub(super) display_name: String,
    pub(super) rating_before: i32,
    pub(super) is_bot: bool,
    pub(super) connected: bool,
    pub(super) disconnected_at: Option<tokio::time::Instant>,
    pub(super) consecutive_timeouts: u8,
}

pub(super) struct PvpRoom {
    pub(super) match_id: Uuid,
    pub(super) mode: PvpMode,
    pub(super) session: TeamBattleSession,
    pub(super) participants: [Participant; 2],
    pub(super) turn_deadline: tokio::time::Instant,
    pub(super) turn_deadline_ms: u64,
    pub(super) notify: Arc<Notify>,
    pub(super) finalizing: bool,
}

impl PvpRoom {
    pub(super) fn side_for_player(&self, player_id: &str) -> Option<Side> {
        if !self.participants[0].is_bot && self.participants[0].player_id == player_id {
            Some(Side::Player)
        } else if !self.participants[1].is_bot && self.participants[1].player_id == player_id {
            Some(Side::Opponent)
        } else {
            None
        }
    }

    pub(super) fn opponent_meta_for(&self, viewer: Side) -> OpponentMeta {
        let other = &self.participants[side_index(viewer.other())];
        OpponentMeta {
            player_id: other.player_id.clone(),
            display_name: other.display_name.clone(),
            rating: other.rating_before,
            is_bot: other.is_bot,
        }
    }

    pub(super) fn is_bot_turn(&self) -> bool {
        if self.finalizing || self.session.finished().is_some() {
            return false;
        }
        let active_idx = side_index(self.session.active_side());
        self.participants[active_idx].is_bot
    }
}

#[derive(Default)]
pub(super) struct PvpInner {
    pub(super) connections: HashMap<String, ConnectionEntry>,
    pub(super) queue: Vec<QueueTicket>,
    pub(super) rooms: HashMap<Uuid, PvpRoom>,
    pub(super) player_active_match: HashMap<String, Uuid>,
}
