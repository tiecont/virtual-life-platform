use std::{
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use aetheria_pet_arena::{
    DEFAULT_ELO_RATING, PvpMode, TeamBattleSession, TeamEndReason, TeamMemberSpec,
};
use pokiwar_combat_core::{CombatAction, Side};
use pokiwar_progression::SplitMix64;

pub use super::room::PvpConfig;
use super::room::{ConnectionEntry, Participant, PvpInner, PvpRoom, QueueTicket};
use super::roster::{build_bot_roster, resolve_player_roster, side_index};
use tokio::sync::{Mutex, Notify, mpsc};
use uuid::Uuid;

use crate::features::{
    persistence::PokiwarStore, pvp::protocol::ServerWsMessage, runtime::LiveCatalogHandle,
};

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
        tx: mpsc::Sender<ServerWsMessage>,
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

        let _ = tx.try_send(ServerWsMessage::Connected {
            player_id: player_id.to_string(),
            display_name: display_name.to_string(),
            active_match_id,
        });

        if let Some((resume_msg, opp_notify)) = resume_payload {
            let _ = tx.try_send(resume_msg);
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
        let turn_timeout_secs = self.config.turn_timeout.as_secs().max(1);

        let left_meta = super::roster::BroadcastParticipant {
            player_id: &left.player_id,
            display_name: &left.display_name,
            rating_before: left.rating_before,
            is_bot: left.is_bot,
        };
        let right_meta = super::roster::BroadcastParticipant {
            player_id: &right.player_id,
            display_name: &right.display_name,
            rating_before: right.rating_before,
            is_bot: right.is_bot,
        };

        let left_msg = (!left.is_bot).then(|| {
            (
                left.player_id.clone(),
                super::roster::build_match_found_message(
                    match_id,
                    mode,
                    Side::Player,
                    &right_meta,
                    turn_timeout_secs,
                    turn_deadline_ms,
                    &session,
                ),
            )
        });
        let right_msg = (!right.is_bot).then(|| {
            (
                right.player_id.clone(),
                super::roster::build_match_found_message(
                    match_id,
                    mode,
                    Side::Opponent,
                    &left_meta,
                    turn_timeout_secs,
                    turn_deadline_ms,
                    &session,
                ),
            )
        });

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
                    room.participants[super::roster::side_index(actor)].consecutive_timeouts = 0;
                    result = Ok(self.commit_room_turn(room, out));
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
                Ok(out) => Some(self.commit_room_turn(room, out)),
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
                    let (turn_msgs, finished) = self.commit_room_turn(room, out);
                    should_finalize = finished;
                    broadcasts = turn_msgs;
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

    fn commit_room_turn(
        &self,
        room: &mut PvpRoom,
        out: aetheria_pet_arena::TeamTurnOutput,
    ) -> (Vec<(String, ServerWsMessage)>, bool) {
        let (deadline, deadline_ms) = self.next_deadline();
        room.turn_deadline = deadline;
        room.turn_deadline_ms = deadline_ms;
        let finished = out.finished.is_some();
        if finished {
            room.finalizing = true;
        }
        room.notify.notify_one();
        let slots = [
            (
                room.participants[0].player_id.as_str(),
                room.participants[0].is_bot,
            ),
            (
                room.participants[1].player_id.as_str(),
                room.participants[1].is_bot,
            ),
        ];
        (
            super::roster::build_turn_broadcasts(
                room.match_id,
                slots,
                &room.session,
                out,
                deadline_ms,
            ),
            finished,
        )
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

        let [p0, p1] = extracted.participants;
        let summaries = [
            super::settlement::SettlementParticipant {
                player_id: p0.player_id,
                display_name: p0.display_name,
                rating_before: p0.rating_before,
                is_bot: p0.is_bot,
            },
            super::settlement::SettlementParticipant {
                player_id: p1.player_id,
                display_name: p1.display_name,
                rating_before: p1.rating_before,
                is_bot: p1.is_bot,
            },
        ];
        let messages = super::settlement::settle_pvp_match(
            self.store.as_ref(),
            extracted.match_id,
            extracted.mode,
            &extracted.session,
            summaries,
        )
        .await;
        for (pid, msg) in messages {
            self.send_to_player(&pid, msg).await;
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
            let _ = tx.try_send(msg);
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
