use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use aetheria_pet_arena::{
    DEFAULT_ELO_RATING, DEFAULT_K_FACTOR, EloOutcome, PvpMode, TeamBattleSession, TeamEndReason,
    TeamMemberSpec, TeamTurnOutput, calculate_elo, pvp_rewards,
};
use pokiwar_combat_core::{CombatAction, Side};
use pokiwar_progression::{PlayerProfile, ProgressionCatalog, SplitMix64, resolve_pet_combat_unit};
use tokio::sync::{Mutex, Notify, mpsc};
use uuid::Uuid;

use crate::{
    error::RuntimeError,
    features::{
        persistence::{PokiwarStore, PvpMatchRecord},
        pvp::protocol::{OpponentMeta, ServerWsMessage},
        runtime::LiveCatalogHandle,
    },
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
struct ConnectionEntry {
    conn_id: Uuid,
    tx: mpsc::UnboundedSender<ServerWsMessage>,
}

#[derive(Clone)]
struct QueueTicket {
    player_id: String,
    display_name: String,
    rating: i32,
    mode: PvpMode,
    room_code: Option<String>,
    roster: Vec<TeamMemberSpec>,
}

#[derive(Clone)]
struct Participant {
    player_id: String,
    display_name: String,
    rating_before: i32,
    is_bot: bool,
    connected: bool,
    disconnected_at: Option<tokio::time::Instant>,
    consecutive_timeouts: u8,
}

struct PvpRoom {
    match_id: Uuid,
    mode: PvpMode,
    session: TeamBattleSession,
    participants: [Participant; 2],
    turn_deadline: tokio::time::Instant,
    turn_deadline_ms: u64,
    notify: Arc<Notify>,
    finalizing: bool,
}

impl PvpRoom {
    fn side_for_player(&self, player_id: &str) -> Option<Side> {
        if !self.participants[0].is_bot && self.participants[0].player_id == player_id {
            Some(Side::Player)
        } else if !self.participants[1].is_bot && self.participants[1].player_id == player_id {
            Some(Side::Opponent)
        } else {
            None
        }
    }

    fn opponent_meta_for(&self, viewer: Side) -> OpponentMeta {
        let other = &self.participants[side_index(viewer.other())];
        OpponentMeta {
            player_id: other.player_id.clone(),
            display_name: other.display_name.clone(),
            rating: other.rating_before,
            is_bot: other.is_bot,
        }
    }

    fn is_bot_turn(&self) -> bool {
        if self.finalizing || self.session.finished().is_some() {
            return false;
        }
        let active_idx = side_index(self.session.active_side());
        self.participants[active_idx].is_bot
    }
}

#[derive(Default)]
struct PvpInner {
    connections: HashMap<String, ConnectionEntry>,
    queue: Vec<QueueTicket>,
    rooms: HashMap<Uuid, PvpRoom>,
    player_active_match: HashMap<String, Uuid>,
}

#[derive(Clone)]
pub struct PvpManager {
    catalog: LiveCatalogHandle,
    store: Arc<dyn PokiwarStore>,
    config: PvpConfig,
    salt: u64,
    seed_counter: Arc<AtomicU64>,
    inner: Arc<Mutex<PvpInner>>,
}

impl PvpManager {
    #[must_use]
    pub fn new(
        catalog: LiveCatalogHandle,
        store: Arc<dyn PokiwarStore>,
        config: PvpConfig,
        salt: u64,
    ) -> Self {
        Self {
            catalog,
            store,
            config,
            salt,
            seed_counter: Arc::new(AtomicU64::new(1)),
            inner: Arc::new(Mutex::new(PvpInner::default())),
        }
    }

    fn next_seed(&self) -> u64 {
        let seq = self.seed_counter.fetch_add(1, Ordering::Relaxed);
        let mut rng = SplitMix64::from_seed_and_roll(self.salt, seq);
        rng.next_u64()
    }

    fn now_epoch_ms() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
    }

    fn next_deadline(&self) -> (tokio::time::Instant, u64) {
        let now_inst = tokio::time::Instant::now();
        let deadline_inst = now_inst + self.config.turn_timeout;
        let deadline_ms = Self::now_epoch_ms()
            .saturating_add(u64::try_from(self.config.turn_timeout.as_millis()).unwrap_or(30_000));
        (deadline_inst, deadline_ms)
    }

    pub async fn register_connection(
        &self,
        player_id: &str,
        display_name: &str,
        tx: mpsc::UnboundedSender<ServerWsMessage>,
    ) -> Uuid {
        let conn_id = Uuid::new_v4();
        let mut resume_payload: Option<(ServerWsMessage, Option<(String, ServerWsMessage)>)> = None;
        let active_match_id;

        {
            let mut guard = self.inner.lock().await;
            guard.connections.insert(
                player_id.to_string(),
                ConnectionEntry {
                    conn_id,
                    tx: tx.clone(),
                },
            );
            active_match_id = guard.player_active_match.get(player_id).copied();
            if let Some(match_id) = active_match_id
                && let Some(room) = guard.rooms.get_mut(&match_id)
                && let Some(side) = room.side_for_player(player_id)
            {
                let idx = side_index(side);
                let was_disconnected = !room.participants[idx].connected;
                room.participants[idx].connected = true;
                room.participants[idx].disconnected_at = None;
                room.notify.notify_one();

                let resume_msg = ServerWsMessage::MatchResumed {
                    match_id,
                    mode: room.mode,
                    your_side: side,
                    opponent: room.opponent_meta_for(side),
                    turn_timeout_secs: self.config.turn_timeout.as_secs().max(1),
                    turn_deadline_ms: room.turn_deadline_ms,
                    battle: room.session.build_view(side),
                };
                let opp = &room.participants[side_index(side.other())];
                let opp_notify = if was_disconnected && !opp.is_bot && opp.connected {
                    Some((
                        opp.player_id.clone(),
                        ServerWsMessage::OpponentReconnected { match_id },
                    ))
                } else {
                    None
                };
                resume_payload = Some((resume_msg, opp_notify));
            }
        }

        let _ = tx.send(ServerWsMessage::Connected {
            player_id: player_id.to_string(),
            display_name: display_name.to_string(),
            active_match_id,
        });

        if let Some((resume_msg, opp_notify)) = resume_payload {
            let _ = tx.send(resume_msg);
            if let Some((opp_id, opp_msg)) = opp_notify {
                self.send_to_player(&opp_id, opp_msg).await;
            }
        }

        conn_id
    }

    pub async fn unregister_connection(&self, player_id: &str, conn_id: Uuid) {
        let mut notify_opp: Option<(String, ServerWsMessage)> = None;
        {
            let mut guard = self.inner.lock().await;
            let is_current = guard
                .connections
                .get(player_id)
                .is_some_and(|entry| entry.conn_id == conn_id);
            if !is_current {
                return;
            }
            guard.connections.remove(player_id);
            guard.queue.retain(|q| q.player_id != player_id);

            if let Some(&match_id) = guard.player_active_match.get(player_id)
                && let Some(room) = guard.rooms.get_mut(&match_id)
                && !room.finalizing
                && let Some(side) = room.side_for_player(player_id)
            {
                let idx = side_index(side);
                room.participants[idx].connected = false;
                room.participants[idx].disconnected_at = Some(tokio::time::Instant::now());
                room.notify.notify_one();

                let opp = &room.participants[side_index(side.other())];
                if !opp.is_bot && opp.connected {
                    notify_opp = Some((
                        opp.player_id.clone(),
                        ServerWsMessage::OpponentDisconnected {
                            match_id,
                            grace_secs: self.config.reconnect_grace.as_secs().max(1),
                        },
                    ));
                }
            }
        }
        if let Some((opp_id, msg)) = notify_opp {
            self.send_to_player(&opp_id, msg).await;
        }
    }

    pub async fn handle_reconnect(&self, player_id: &str, requested_match: Option<Uuid>) {
        let msg = {
            let guard = self.inner.lock().await;
            let target_id =
                requested_match.or_else(|| guard.player_active_match.get(player_id).copied());
            match target_id.and_then(|id| guard.rooms.get(&id)) {
                Some(room) => match room.side_for_player(player_id) {
                    Some(side) => ServerWsMessage::MatchResumed {
                        match_id: room.match_id,
                        mode: room.mode,
                        your_side: side,
                        opponent: room.opponent_meta_for(side),
                        turn_timeout_secs: self.config.turn_timeout.as_secs().max(1),
                        turn_deadline_ms: room.turn_deadline_ms,
                        battle: room.session.build_view(side),
                    },
                    None => ServerWsMessage::Error {
                        code: "forbidden".to_string(),
                        message: "you are not a participant of that match".to_string(),
                    },
                },
                None => ServerWsMessage::Error {
                    code: "not_found".to_string(),
                    message: "no active match to reconnect to".to_string(),
                },
            }
        };
        self.send_to_player(player_id, msg).await;
    }

    pub async fn join_queue(
        &self,
        player_id: &str,
        mode: PvpMode,
        room_code: Option<String>,
        vs_bot: bool,
        target_defender_id: Option<String>,
    ) {
        let normalized_room = room_code
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let account = match self.store.get_account_by_id(player_id).await {
            Ok(a) => a,
            Err(err) => {
                self.send_error(player_id, "not_found", &err.to_string())
                    .await;
                return;
            }
        };
        let profile = match self.store.get_profile(player_id).await {
            Ok(p) => p,
            Err(err) => {
                self.send_error(player_id, "not_found", &err.to_string())
                    .await;
                return;
            }
        };
        let rating_rec = match self.store.get_or_init_rating(player_id).await {
            Ok(r) => r,
            Err(err) => {
                self.send_error(player_id, "internal_error", &err.to_string())
                    .await;
                return;
            }
        };
        let catalog = self.catalog.current();
        let roster = match resolve_player_roster(&catalog, &profile, mode, false) {
            Ok(r) => r,
            Err(err) => {
                self.send_error(player_id, "invalid_roster", &err.to_string())
                    .await;
                return;
            }
        };

        let rating = rating_rec.rating_for(mode);

        // 5v5 async target defense challenge
        if mode == PvpMode::Domain5v5
            && let Some(defender_id) = target_defender_id
        {
            if defender_id == player_id {
                self.send_error(
                    player_id,
                    "bad_request",
                    "cannot challenge your own defense squad",
                )
                .await;
                return;
            }
            let def_acc = match self.store.get_account_by_id(&defender_id).await {
                Ok(a) => a,
                Err(err) => {
                    self.send_error(player_id, "not_found", &err.to_string())
                        .await;
                    return;
                }
            };
            let def_profile = match self.store.get_profile(&defender_id).await {
                Ok(p) => p,
                Err(err) => {
                    self.send_error(player_id, "not_found", &err.to_string())
                        .await;
                    return;
                }
            };
            let def_rating = match self.store.get_or_init_rating(&defender_id).await {
                Ok(r) => r.rating_for(mode),
                Err(_) => DEFAULT_ELO_RATING,
            };
            let def_roster = match resolve_player_roster(&catalog, &def_profile, mode, true) {
                Ok(r) => r,
                Err(err) => {
                    self.send_error(player_id, "invalid_roster", &err.to_string())
                        .await;
                    return;
                }
            };

            let left = Participant {
                player_id: player_id.to_string(),
                display_name: account.display_name,
                rating_before: rating,
                is_bot: false,
                connected: true,
                disconnected_at: None,
                consecutive_timeouts: 0,
            };
            let right = Participant {
                player_id: defender_id,
                display_name: format!("{} (Thủ thành)", def_acc.display_name),
                rating_before: def_rating,
                is_bot: true,
                connected: false,
                disconnected_at: None,
                consecutive_timeouts: 0,
            };
            self.start_room(mode, left, roster, right, def_roster).await;
            return;
        }

        // Immediate Bot PvP fallback
        if vs_bot {
            let bot_roster = build_bot_roster(&catalog, &roster, mode, self.next_seed());
            let left = Participant {
                player_id: player_id.to_string(),
                display_name: account.display_name,
                rating_before: rating,
                is_bot: false,
                connected: true,
                disconnected_at: None,
                consecutive_timeouts: 0,
            };
            let right = Participant {
                player_id: format!("bot_{}", mode.as_str()),
                display_name: format!("AI Đấu Sĩ ({})", mode.as_str()),
                rating_before: rating,
                is_bot: true,
                connected: false,
                disconnected_at: None,
                consecutive_timeouts: 0,
            };
            self.start_room(mode, left, roster, right, bot_roster).await;
            return;
        }

        let ticket = QueueTicket {
            player_id: player_id.to_string(),
            display_name: account.display_name,
            rating,
            mode,
            room_code: normalized_room.clone(),
            roster,
        };

        let matched: Option<(QueueTicket, QueueTicket)>;
        let queued_pos: usize;
        {
            let mut guard = self.inner.lock().await;
            if guard.player_active_match.contains_key(player_id) {
                drop(guard);
                self.send_error(
                    player_id,
                    "conflict",
                    "player is already in an active match",
                )
                .await;
                return;
            }
            guard.queue.retain(|q| q.player_id != player_id);

            let partner_idx = guard
                .queue
                .iter()
                .position(|other| other.mode == ticket.mode && other.room_code == ticket.room_code);

            if let Some(idx) = partner_idx {
                let opponent = guard.queue.remove(idx);
                matched = Some((opponent, ticket));
                queued_pos = 0;
            } else {
                guard.queue.push(ticket);
                queued_pos = guard.queue.len();
                matched = None;
            }
        }

        if let Some((left_ticket, right_ticket)) = matched {
            let left = Participant {
                player_id: left_ticket.player_id,
                display_name: left_ticket.display_name,
                rating_before: left_ticket.rating,
                is_bot: false,
                connected: true,
                disconnected_at: None,
                consecutive_timeouts: 0,
            };
            let right = Participant {
                player_id: right_ticket.player_id,
                display_name: right_ticket.display_name,
                rating_before: right_ticket.rating,
                is_bot: false,
                connected: true,
                disconnected_at: None,
                consecutive_timeouts: 0,
            };
            self.start_room(mode, left, left_ticket.roster, right, right_ticket.roster)
                .await;
        } else {
            self.send_to_player(
                player_id,
                ServerWsMessage::Queued {
                    mode,
                    room_code: normalized_room,
                    position: queued_pos,
                },
            )
            .await;
        }
    }

    pub async fn leave_queue(&self, player_id: &str) {
        {
            let mut guard = self.inner.lock().await;
            guard.queue.retain(|q| q.player_id != player_id);
        }
        self.send_to_player(player_id, ServerWsMessage::QueueLeft)
            .await;
    }

    async fn start_room(
        &self,
        mode: PvpMode,
        left: Participant,
        left_roster: Vec<TeamMemberSpec>,
        right: Participant,
        right_roster: Vec<TeamMemberSpec>,
    ) {
        let match_id = Uuid::new_v4();
        let seed = self.next_seed();
        let (session, _) = match TeamBattleSession::start(mode, seed, [left_roster, right_roster]) {
            Ok(pair) => pair,
            Err(err) => {
                if !left.is_bot {
                    self.send_error(&left.player_id, "invalid_roster", &err.to_string())
                        .await;
                }
                if !right.is_bot {
                    self.send_error(&right.player_id, "invalid_roster", &err.to_string())
                        .await;
                }
                return;
            }
        };

        let (turn_deadline, turn_deadline_ms) = self.next_deadline();
        let notify = Arc::new(Notify::new());

        let left_msg = if !left.is_bot {
            Some((
                left.player_id.clone(),
                ServerWsMessage::MatchFound {
                    match_id,
                    mode,
                    your_side: Side::Player,
                    opponent: OpponentMeta {
                        player_id: right.player_id.clone(),
                        display_name: right.display_name.clone(),
                        rating: right.rating_before,
                        is_bot: right.is_bot,
                    },
                    turn_timeout_secs: self.config.turn_timeout.as_secs().max(1),
                    turn_deadline_ms,
                    battle: session.build_view(Side::Player),
                },
            ))
        } else {
            None
        };

        let right_msg = if !right.is_bot {
            Some((
                right.player_id.clone(),
                ServerWsMessage::MatchFound {
                    match_id,
                    mode,
                    your_side: Side::Opponent,
                    opponent: OpponentMeta {
                        player_id: left.player_id.clone(),
                        display_name: left.display_name.clone(),
                        rating: left.rating_before,
                        is_bot: left.is_bot,
                    },
                    turn_timeout_secs: self.config.turn_timeout.as_secs().max(1),
                    turn_deadline_ms,
                    battle: session.build_view(Side::Opponent),
                },
            ))
        } else {
            None
        };

        {
            let mut guard = self.inner.lock().await;
            if !left.is_bot {
                guard
                    .player_active_match
                    .insert(left.player_id.clone(), match_id);
                guard.queue.retain(|q| q.player_id != left.player_id);
            }
            if !right.is_bot {
                guard
                    .player_active_match
                    .insert(right.player_id.clone(), match_id);
                guard.queue.retain(|q| q.player_id != right.player_id);
            }
            guard.rooms.insert(
                match_id,
                PvpRoom {
                    match_id,
                    mode,
                    session,
                    participants: [left, right],
                    turn_deadline,
                    turn_deadline_ms,
                    notify: Arc::clone(&notify),
                    finalizing: false,
                },
            );
        }

        if let Some((pid, msg)) = left_msg {
            self.send_to_player(&pid, msg).await;
        }
        if let Some((pid, msg)) = right_msg {
            self.send_to_player(&pid, msg).await;
        }

        self.spawn_room_supervisor(match_id, notify);
    }

    fn spawn_room_supervisor(&self, match_id: Uuid, notify: Arc<Notify>) {
        let manager = self.clone();
        tokio::spawn(async move {
            loop {
                let (turn_deadline, disc_deadline, bot_turn) = {
                    let guard = manager.inner.lock().await;
                    let Some(room) = guard.rooms.get(&match_id) else {
                        return;
                    };
                    if room.finalizing || room.session.finished().is_some() {
                        return;
                    }
                    let disc = room
                        .participants
                        .iter()
                        .filter_map(|p| {
                            p.disconnected_at
                                .map(|t| t + manager.config.reconnect_grace)
                        })
                        .min();
                    (room.turn_deadline, disc, room.is_bot_turn())
                };

                if bot_turn {
                    tokio::select! {
                        () = tokio::time::sleep(manager.config.bot_think_delay) => {
                            manager.drive_bot_turn(match_id).await;
                        }
                        () = notify.notified() => {}
                    }
                    continue;
                }

                let next_wakeup = match disc_deadline {
                    Some(d) => turn_deadline.min(d),
                    None => turn_deadline,
                };
                tokio::select! {
                    () = tokio::time::sleep_until(next_wakeup) => {
                        let now = tokio::time::Instant::now();
                        if let Some(d) = disc_deadline && now >= d {
                            manager.handle_disconnect_timeout(match_id).await;
                        } else if now >= turn_deadline {
                            manager.handle_turn_timeout(match_id).await;
                        }
                    }
                    () = notify.notified() => {}
                }
            }
        });
    }

    pub async fn submit_action(&self, player_id: &str, match_id: Uuid, action: CombatAction) {
        let result: Result<(Vec<(String, ServerWsMessage)>, bool), String>;
        {
            let mut guard = self.inner.lock().await;
            let Some(room) = guard.rooms.get_mut(&match_id) else {
                drop(guard);
                self.send_to_player(
                    player_id,
                    ServerWsMessage::ActionRejected {
                        match_id,
                        reason: "match not found or already ended".to_string(),
                    },
                )
                .await;
                return;
            };
            if room.finalizing || room.session.finished().is_some() {
                drop(guard);
                self.send_to_player(
                    player_id,
                    ServerWsMessage::ActionRejected {
                        match_id,
                        reason: "match has already ended".to_string(),
                    },
                )
                .await;
                return;
            }
            let Some(actor) = room.side_for_player(player_id) else {
                drop(guard);
                self.send_to_player(
                    player_id,
                    ServerWsMessage::ActionRejected {
                        match_id,
                        reason: "player is not in this match".to_string(),
                    },
                )
                .await;
                return;
            };
            match room.session.apply_action(actor, action) {
                Ok(out) => {
                    room.participants[side_index(actor)].consecutive_timeouts = 0;
                    let (deadline, deadline_ms) = self.next_deadline();
                    room.turn_deadline = deadline;
                    room.turn_deadline_ms = deadline_ms;
                    let finished = out.finished.is_some();
                    if finished {
                        room.finalizing = true;
                    }
                    room.notify.notify_one();
                    result = Ok((build_turn_broadcasts(room, out, deadline_ms), finished));
                }
                Err(err) => {
                    result = Err(err.to_string());
                }
            }
        }

        match result {
            Ok((broadcasts, finished)) => {
                for (pid, msg) in broadcasts {
                    self.send_to_player(&pid, msg).await;
                }
                if finished {
                    self.finalize_room(match_id).await;
                }
            }
            Err(reason) => {
                self.send_to_player(
                    player_id,
                    ServerWsMessage::ActionRejected { match_id, reason },
                )
                .await;
            }
        }
    }

    pub async fn forfeit_match(&self, player_id: &str, match_id: Uuid) {
        let should_finalize = {
            let mut guard = self.inner.lock().await;
            let Some(room) = guard.rooms.get_mut(&match_id) else {
                return;
            };
            if room.finalizing || room.session.finished().is_some() {
                return;
            }
            let Some(side) = room.side_for_player(player_id) else {
                return;
            };
            room.session
                .force_end(Some(side.other()), TeamEndReason::Forfeit);
            room.finalizing = true;
            room.notify.notify_one();
            true
        };
        if should_finalize {
            self.finalize_room(match_id).await;
        }
    }

    async fn drive_bot_turn(&self, match_id: Uuid) {
        let result: Option<(Vec<(String, ServerWsMessage)>, bool)> = {
            let mut guard = self.inner.lock().await;
            let Some(room) = guard.rooms.get_mut(&match_id) else {
                return;
            };
            if !room.is_bot_turn() {
                return;
            }
            let active = room.session.active_side();
            let action = room.session.choose_timeout_action();
            match room.session.apply_action(active, action) {
                Ok(out) => {
                    let (deadline, deadline_ms) = self.next_deadline();
                    room.turn_deadline = deadline;
                    room.turn_deadline_ms = deadline_ms;
                    let finished = out.finished.is_some();
                    if finished {
                        room.finalizing = true;
                    }
                    room.notify.notify_one();
                    Some((build_turn_broadcasts(room, out, deadline_ms), finished))
                }
                Err(_) => None,
            }
        };

        if let Some((broadcasts, finished)) = result {
            for (pid, msg) in broadcasts {
                self.send_to_player(&pid, msg).await;
            }
            if finished {
                self.finalize_room(match_id).await;
            }
        }
    }

    async fn handle_turn_timeout(&self, match_id: Uuid) {
        let mut broadcasts = Vec::new();
        let mut should_finalize = false;

        {
            let mut guard = self.inner.lock().await;
            let Some(room) = guard.rooms.get_mut(&match_id) else {
                return;
            };
            if room.finalizing || room.session.finished().is_some() {
                return;
            }
            let active = room.session.active_side();
            let idx = side_index(active);
            if room.participants[idx].is_bot {
                return;
            }
            room.participants[idx].consecutive_timeouts = room.participants[idx]
                .consecutive_timeouts
                .saturating_add(1);

            if room.participants[idx].consecutive_timeouts >= 2 {
                room.session
                    .force_end(Some(active.other()), TeamEndReason::AfkTimeout);
                room.finalizing = true;
                room.notify.notify_one();
                should_finalize = true;
            } else {
                let action = room.session.choose_timeout_action();
                if let Ok(out) = room.session.apply_action(active, action) {
                    let (deadline, deadline_ms) = self.next_deadline();
                    room.turn_deadline = deadline;
                    room.turn_deadline_ms = deadline_ms;
                    should_finalize = out.finished.is_some();
                    if should_finalize {
                        room.finalizing = true;
                    }
                    room.notify.notify_one();
                    broadcasts = build_turn_broadcasts(room, out, deadline_ms);
                }
            }
        }

        for (pid, msg) in broadcasts {
            self.send_to_player(&pid, msg).await;
        }
        if should_finalize {
            self.finalize_room(match_id).await;
        }
    }

    async fn handle_disconnect_timeout(&self, match_id: Uuid) {
        let should_finalize = {
            let mut guard = self.inner.lock().await;
            let Some(room) = guard.rooms.get_mut(&match_id) else {
                return;
            };
            if room.finalizing || room.session.finished().is_some() {
                return;
            }
            let now = tokio::time::Instant::now();
            let p0_expired = !room.participants[0].is_bot
                && room.participants[0]
                    .disconnected_at
                    .is_some_and(|t| now >= t + self.config.reconnect_grace);
            let p1_expired = !room.participants[1].is_bot
                && room.participants[1]
                    .disconnected_at
                    .is_some_and(|t| now >= t + self.config.reconnect_grace);

            let winner = match (p0_expired, p1_expired) {
                (true, true) => None,
                (true, false) => Some(Side::Opponent),
                (false, true) => Some(Side::Player),
                (false, false) => return,
            };
            room.session
                .force_end(winner, TeamEndReason::DisconnectTimeout);
            room.finalizing = true;
            room.notify.notify_one();
            true
        };
        if should_finalize {
            self.finalize_room(match_id).await;
        }
    }

    async fn finalize_room(&self, match_id: Uuid) {
        let extracted = {
            let mut guard = self.inner.lock().await;
            let Some(room) = guard.rooms.remove(&match_id) else {
                return;
            };
            for p in &room.participants {
                if !p.is_bot && guard.player_active_match.get(&p.player_id) == Some(&match_id) {
                    guard.player_active_match.remove(&p.player_id);
                }
            }
            room
        };

        let Some(finished) = extracted.session.finished() else {
            return;
        };
        let p0 = &extracted.participants[0];
        let p1 = &extracted.participants[1];
        let winner_id = finished
            .winner
            .map(|side| extracted.participants[side_index(side)].player_id.clone());

        let outcome = match finished.winner {
            Some(Side::Player) => EloOutcome::PlayerAWins,
            Some(Side::Opponent) => EloOutcome::PlayerBWins,
            None => EloOutcome::Draw,
        };
        let elo = calculate_elo(
            p0.rating_before,
            p1.rating_before,
            outcome,
            DEFAULT_K_FACTOR,
        );
        let rewards = pvp_rewards(extracted.mode);
        let (beri_a, beri_b) = match finished.winner {
            Some(Side::Player) => (rewards.winner_beri, rewards.loser_beri),
            Some(Side::Opponent) => (rewards.loser_beri, rewards.winner_beri),
            None => (rewards.draw_beri, rewards.draw_beri),
        };

        let is_pvp_human_a = !p0.is_bot;
        // In 5v5 async defense challenge (mode == 5v5 && p1.is_bot && p1 is a real account id, not "bot_*"),
        // also update defender's 5v5 ELO!
        let p1_is_real_account = !p1.player_id.starts_with("bot_");

        let record = PvpMatchRecord {
            match_id,
            mode: extracted.mode,
            player_a_id: p0.player_id.clone(),
            player_b_id: p1.player_id.clone(),
            winner_id: winner_id.clone(),
            end_reason: serde_json::to_value(finished.reason)
                .ok()
                .and_then(|v| v.as_str().map(ToOwned::to_owned))
                .unwrap_or_else(|| "team_knockout".to_string()),
            rating_delta_a: elo.delta_a,
            rating_delta_b: if p1_is_real_account { elo.delta_b } else { 0 },
            turns_played: extracted.session.total_turns(),
            final_state_hash: extracted.session.state_hash(),
        };

        let _ = self
            .store
            .record_pvp_match_result(
                record,
                is_pvp_human_a.then_some(elo.rating_a_after),
                p1_is_real_account.then_some(elo.rating_b_after),
                if is_pvp_human_a { beri_a } else { 0 },
                if !p1.is_bot { beri_b } else { 0 },
            )
            .await;

        if !p0.is_bot
            && let Ok(profile) = self.store.get_profile(&p0.player_id).await
        {
            self.send_to_player(
                &p0.player_id,
                ServerWsMessage::MatchEnded {
                    match_id,
                    mode: extracted.mode,
                    winner_side: finished.winner,
                    winner_id: winner_id.clone(),
                    reason: finished.reason,
                    rating_before: p0.rating_before,
                    rating_after: elo.rating_a_after,
                    rating_delta: elo.delta_a,
                    beri_reward: beri_a,
                    profile,
                    battle: extracted.session.build_view(Side::Player),
                },
            )
            .await;
        }
        if !p1.is_bot
            && let Ok(profile) = self.store.get_profile(&p1.player_id).await
        {
            self.send_to_player(
                &p1.player_id,
                ServerWsMessage::MatchEnded {
                    match_id,
                    mode: extracted.mode,
                    winner_side: finished.winner,
                    winner_id,
                    reason: finished.reason,
                    rating_before: p1.rating_before,
                    rating_after: elo.rating_b_after,
                    rating_delta: elo.delta_b,
                    beri_reward: beri_b,
                    profile,
                    battle: extracted.session.build_view(Side::Opponent),
                },
            )
            .await;
        }
    }

    async fn send_to_player(&self, player_id: &str, msg: ServerWsMessage) {
        let tx = {
            let guard = self.inner.lock().await;
            guard
                .connections
                .get(player_id)
                .map(|entry| entry.tx.clone())
        };
        if let Some(tx) = tx {
            let _ = tx.send(msg);
        }
    }

    async fn send_error(&self, player_id: &str, code: &str, message: &str) {
        self.send_to_player(
            player_id,
            ServerWsMessage::Error {
                code: code.to_string(),
                message: message.to_string(),
            },
        )
        .await;
    }

    pub async fn shutdown(&self) {
        let mut guard = self.inner.lock().await;
        guard.queue.clear();
        guard.connections.clear();
        for room in guard.rooms.values_mut() {
            room.finalizing = true;
            room.notify.notify_waiters();
        }
    }
}

fn build_turn_broadcasts(
    room: &PvpRoom,
    out: TeamTurnOutput,
    turn_deadline_ms: u64,
) -> Vec<(String, ServerWsMessage)> {
    let mut messages = Vec::with_capacity(2);
    for (idx, side) in [(0usize, Side::Player), (1usize, Side::Opponent)] {
        let p = &room.participants[idx];
        if !p.is_bot {
            messages.push((
                p.player_id.clone(),
                ServerWsMessage::TurnResolved {
                    match_id: room.match_id,
                    events: out.events.clone(),
                    switches: out.switches.clone(),
                    turn_deadline_ms,
                    battle: room.session.build_view(side),
                },
            ));
        }
    }
    messages
}

fn resolve_player_roster(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    mode: PvpMode,
    is_defense: bool,
) -> Result<Vec<TeamMemberSpec>, RuntimeError> {
    let configured = match (mode, is_defense) {
        (PvpMode::Solo1v1, _) => &profile.squads.pvp_1v1,
        (PvpMode::Free3v3, _) => &profile.squads.pvp_3v3,
        (PvpMode::Domain5v5, false) => &profile.squads.pvp_5v5_attack,
        (PvpMode::Domain5v5, true) => &profile.squads.pvp_5v5_defense,
    };
    let mut pet_ids: Vec<String> = configured
        .iter()
        .filter(|id| profile.owned_pets.contains_key(*id))
        .take(mode.max_team_size())
        .cloned()
        .collect();

    if pet_ids.is_empty() {
        if let Some(active) = &profile.active_pet_id
            && profile.owned_pets.contains_key(active)
        {
            pet_ids.push(active.clone());
        }
        for key in profile.owned_pets.keys() {
            if pet_ids.len() >= mode.max_team_size() {
                break;
            }
            if !pet_ids.contains(key) {
                pet_ids.push(key.clone());
            }
        }
    }
    if pet_ids.is_empty() {
        return Err(RuntimeError::BadRequest(
            "player owns no pets for PvP battle".to_string(),
        ));
    }

    let mut roster = Vec::with_capacity(pet_ids.len());
    for pet_id in pet_ids {
        let owned = &profile.owned_pets[&pet_id];
        let (pet, ultimate_card, rage_skill, passive) =
            resolve_pet_combat_unit(catalog, profile, &pet_id)?;
        roster.push(TeamMemberSpec {
            pet,
            level: owned.level,
            ultimate_card,
            rage_skill: Some(rage_skill),
            passive: Some(passive),
        });
    }
    Ok(roster)
}

fn build_bot_roster(
    catalog: &ProgressionCatalog,
    player_roster: &[TeamMemberSpec],
    mode: PvpMode,
    seed: u64,
) -> Vec<TeamMemberSpec> {
    let avg_level = (player_roster
        .iter()
        .map(|m| u32::from(m.level))
        .sum::<u32>()
        / u32::try_from(player_roster.len().max(1)).unwrap_or(1))
    .clamp(1, 30) as u8;
    let target_len = player_roster.len().max(1).min(mode.max_team_size());
    let mut rng = SplitMix64::from_seed_and_roll(seed, 1);
    let mut pool = catalog.pets.clone();
    // Deterministic Fisher-Yates shuffle of catalog pets for varied bot teams.
    for i in (1..pool.len()).rev() {
        let j = rng.next_range((i + 1) as u64) as usize;
        pool.swap(i, j);
    }

    pool.into_iter()
        .take(target_len)
        .map(|entry| {
            let pet = catalog
                .effective_pet_config(&entry.id, avg_level)
                .expect("catalog pet level valid");
            let ultimate_card = catalog.ultimate_card_for_pet(&entry.id).ok().flatten();
            let rage_skill = catalog.rage_skill_for_pet(&entry.id).ok();
            let passive = catalog.passive_for_pet(&entry.id).ok();
            TeamMemberSpec {
                pet,
                level: avg_level,
                ultimate_card,
                rage_skill,
                passive,
            }
        })
        .collect()
}

const fn side_index(side: Side) -> usize {
    match side {
        Side::Player => 0,
        Side::Opponent => 1,
    }
}
