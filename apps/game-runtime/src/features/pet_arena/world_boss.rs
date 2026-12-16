use std::{collections::BTreeSet, sync::Arc};

use aetheria_pet_arena::verify_world_boss_replay_with_transcript;
use axum::{
    Json,
    extract::State,
    http::{HeaderMap, Uri},
};
use pokiwar_combat_core::{CombatAction, CombatConfig, Element};
use pokiwar_progression::{
    PlayerProfile, ProgressionError, WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_HP,
    WORLD_BOSS_MAX_TURNS, WorldBossMilestoneOutcome, WorldBossRewardOutcome,
    apply_world_boss_attempt_rewards, build_world_boss_match_config, claim_world_boss_milestone,
    daily_bucket, element_name, is_world_boss_golden_hour, select_world_boss_for_day,
    world_boss_milestones,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::RuntimeError,
    features::{
        auth::{authorize_player_action, extract_bearer_claims, validate_player_id},
        persistence::{
            ReplayRecord, ReplayRound, SessionStatus, WorldBossLeaderboardEntry,
            WorldBossPlayerCycle, WorldBossSession, format_epoch_iso_utc, now_epoch_secs,
        },
        pvp::parse_query_param,
        runtime::RuntimeAppState,
    },
};

#[derive(Serialize)]
pub struct WorldBossMilestoneView {
    pub threshold: u32,
    pub reward_beri: u64,
    pub reward_spirit_essence: u32,
    pub reward_guardian_soul: u32,
    pub reward_tier2_orbs: u32,
    pub reward_tier3_orbs: u32,
    pub claimed: bool,
    pub claimable: bool,
}

#[derive(Serialize)]
pub struct WorldBossStatusResponse {
    pub day_bucket: u64,
    pub boss_pet_id: String,
    pub boss_name: String,
    pub boss_element: String,
    pub boss_max_hp: u32,
    pub max_turns: u16,
    pub max_daily_attempts: u32,
    pub golden_hour_active: bool,
    pub server_time_epoch: u64,
    pub next_reset_epoch_secs: u64,
    pub milestones: Vec<WorldBossMilestoneView>,
    pub player_cycle: Option<WorldBossPlayerCycle>,
    pub leaderboard: Vec<WorldBossLeaderboardEntry>,
}

#[derive(Deserialize)]
pub struct StartWorldBossRequest {
    pub player_id: String,
    pub pet_id: String,
}

#[derive(Serialize)]
pub struct StartWorldBossResponse {
    pub match_id: Uuid,
    pub day_bucket: u64,
    pub boss_pet_id: String,
    pub player_pet_id: String,
    pub seed: String,
    pub config: CombatConfig,
}

#[derive(Deserialize)]
pub struct CompleteWorldBossRequest {
    pub match_id: Uuid,
    pub actions: Vec<CombatAction>,
}

#[derive(Serialize)]
pub struct CompleteWorldBossResponse {
    pub match_id: Uuid,
    pub verified: bool,
    pub damage_dealt: u32,
    pub boss_remaining_hp: u32,
    pub defeated_boss: bool,
    pub turns_played: u16,
    pub final_state_hash: String,
    pub rewards: WorldBossRewardOutcome,
    pub cycle: WorldBossPlayerCycle,
    pub profile: PlayerProfile,
    pub status: WorldBossStatusResponse,
}

#[derive(Deserialize)]
pub struct ClaimWorldBossMilestoneRequest {
    pub player_id: String,
    pub threshold: u32,
}

#[derive(Serialize)]
pub struct ClaimWorldBossMilestoneResponse {
    pub player_id: String,
    pub outcome: WorldBossMilestoneOutcome,
    pub cycle: WorldBossPlayerCycle,
    pub profile: PlayerProfile,
    pub status: WorldBossStatusResponse,
}

async fn build_status_response(
    state: &RuntimeAppState,
    player_id: Option<&str>,
    now_secs: u64,
) -> Result<WorldBossStatusResponse, RuntimeError> {
    let day = daily_bucket(now_secs);
    let catalog = state.current_catalog();
    let boss = select_world_boss_for_day(&catalog, day)?;
    let boss_el = match boss.element {
        Element::Metal | Element::Wood | Element::Water | Element::Fire | Element::Earth => {
            element_name(boss.element).to_string()
        }
    };

    let player_cycle = match player_id {
        Some(pid) => Some(state.store.get_world_boss_cycle(day, pid).await?),
        None => None,
    };

    let total_damage = player_cycle.as_ref().map_or(0, |c| c.total_damage);
    let claimed_set: BTreeSet<u32> = player_cycle
        .as_ref()
        .map(|c| c.claimed_milestones.iter().copied().collect())
        .unwrap_or_default();

    let milestones = world_boss_milestones()
        .iter()
        .map(|m| {
            let claimed = claimed_set.contains(&m.threshold);
            let claimable =
                player_cycle.is_some() && !claimed && total_damage >= u64::from(m.threshold);
            WorldBossMilestoneView {
                threshold: m.threshold,
                reward_beri: m.reward_beri,
                reward_spirit_essence: m.reward_spirit_essence,
                reward_guardian_soul: m.reward_guardian_soul,
                reward_tier2_orbs: m.reward_tier2_orbs,
                reward_tier3_orbs: m.reward_tier3_orbs,
                claimed,
                claimable,
            }
        })
        .collect();

    let leaderboard = state.store.get_world_boss_leaderboard(day, 20).await?;

    Ok(WorldBossStatusResponse {
        day_bucket: day,
        boss_pet_id: boss.id.clone(),
        boss_name: boss.name.clone(),
        boss_element: boss_el,
        boss_max_hp: WORLD_BOSS_HP,
        max_turns: WORLD_BOSS_MAX_TURNS,
        max_daily_attempts: WORLD_BOSS_DAILY_ATTEMPTS,
        golden_hour_active: is_world_boss_golden_hour(now_secs),
        server_time_epoch: now_secs,
        next_reset_epoch_secs: day.saturating_add(1).saturating_mul(86_400),
        milestones,
        player_cycle,
        leaderboard,
    })
}

pub async fn get_world_boss_status(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    uri: Uri,
) -> Result<Json<WorldBossStatusResponse>, RuntimeError> {
    let query_player = parse_query_param(&uri, "player_id");
    if let Some(ref pid) = query_player {
        validate_player_id(pid)?;
    }
    let token_player = extract_bearer_claims(&headers, &state.tokens)
        .ok()
        .flatten()
        .map(|c| c.sub);
    let target_player = query_player.or(token_player);
    let status = build_status_response(&state, target_player.as_deref(), now_epoch_secs()).await?;
    Ok(Json(status))
}

pub async fn start_world_boss_session(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<StartWorldBossRequest>,
) -> Result<Json<StartWorldBossResponse>, RuntimeError> {
    validate_player_id(&req.player_id)?;
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;

    let now_secs = now_epoch_secs();
    let day = daily_bucket(now_secs);
    let cycle = state
        .store
        .get_world_boss_cycle(day, &req.player_id)
        .await?;
    if cycle.attempts_used >= WORLD_BOSS_DAILY_ATTEMPTS {
        return Err(ProgressionError::WorldBossAttemptsExhausted {
            max_attempts: WORLD_BOSS_DAILY_ATTEMPTS,
        }
        .into());
    }

    let profile = state.store.get_profile(&req.player_id).await?;
    let catalog = state.current_catalog();
    let (config, boss) = build_world_boss_match_config(&catalog, &profile, &req.pet_id, day)?;
    let seed = state.next_seed();
    let match_id = Uuid::new_v4();

    let session = WorldBossSession {
        match_id,
        day_bucket: day,
        player_id: req.player_id,
        boss_pet_id: boss.id.clone(),
        player_pet_id: req.pet_id.clone(),
        seed,
        config: config.clone(),
        status: SessionStatus::Pending,
        damage_dealt: 0,
        final_state_hash: None,
    };
    state.store.create_world_boss_session(session).await?;

    Ok(Json(StartWorldBossResponse {
        match_id,
        day_bucket: day,
        boss_pet_id: boss.id,
        player_pet_id: req.pet_id,
        seed: seed.to_string(),
        config,
    }))
}

pub async fn complete_world_boss_session(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<CompleteWorldBossRequest>,
) -> Result<Json<CompleteWorldBossResponse>, RuntimeError> {
    let session = state.store.get_world_boss_session(req.match_id).await?;
    authorize_player_action(&headers, &state.tokens, &session.player_id)?;
    if session.status != SessionStatus::Pending {
        return Err(RuntimeError::Conflict(format!(
            "world boss session {} is already finalized",
            req.match_id
        )));
    }

    let now_secs = now_epoch_secs();
    let current_day = daily_bucket(now_secs);
    if session.day_bucket != current_day {
        return Err(RuntimeError::Conflict(
            "world boss daily cycle has reset; start a new raid".to_string(),
        ));
    }

    let (replay, transcript) =
        verify_world_boss_replay_with_transcript(session.seed, &session.config, &req.actions)?;

    let mut profile = state.store.get_profile(&session.player_id).await?;
    let rewards = apply_world_boss_attempt_rewards(
        &mut profile,
        replay.damage_dealt,
        replay.defeated_boss,
        now_secs,
    );

    let (cycle, saved_profile) = state
        .store
        .complete_world_boss_session(
            req.match_id,
            replay.damage_dealt,
            replay.final_state_hash,
            WORLD_BOSS_DAILY_ATTEMPTS,
            profile,
        )
        .await?;

    let player_a_name = state
        .store
        .get_account_by_id(&session.player_id)
        .await
        .map_or_else(|_| session.player_id.clone(), |acc| acc.display_name);
    let end_reason = replay
        .reason
        .and_then(|r| serde_json::to_value(r).ok())
        .and_then(|v| v.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| "raid_cashout".to_string());
    let replay_record = ReplayRecord {
        match_id: req.match_id,
        match_kind: "world_boss".to_string(),
        player_a_id: session.player_id.clone(),
        player_b_id: None,
        player_a_name,
        player_b_name: format!("{} (Boss Thế Giới)", session.config.pets[1].name),
        winner_side: replay.winner,
        end_reason,
        turns_played: u32::from(replay.turns_played),
        final_state_hash: replay.final_state_hash.to_string(),
        created_at: format_epoch_iso_utc(now_secs),
        rounds: vec![ReplayRound {
            seed: session.seed.to_string(),
            config: session.config,
            actions: transcript,
        }],
    };
    let _ = state.store.save_match_replay(replay_record, None).await;

    let status = build_status_response(&state, Some(&session.player_id), now_secs).await?;

    Ok(Json(CompleteWorldBossResponse {
        match_id: req.match_id,
        verified: true,
        damage_dealt: replay.damage_dealt,
        boss_remaining_hp: replay.boss_remaining_hp,
        defeated_boss: replay.defeated_boss,
        turns_played: replay.turns_played,
        final_state_hash: replay.final_state_hash.to_string(),
        rewards,
        cycle,
        profile: saved_profile,
        status,
    }))
}

pub async fn claim_world_boss_milestone_handler(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<ClaimWorldBossMilestoneRequest>,
) -> Result<Json<ClaimWorldBossMilestoneResponse>, RuntimeError> {
    validate_player_id(&req.player_id)?;
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;

    let now_secs = now_epoch_secs();
    let day = daily_bucket(now_secs);
    let mut cycle = state
        .store
        .get_world_boss_cycle(day, &req.player_id)
        .await?;
    let mut profile = state.store.get_profile(&req.player_id).await?;

    let mut claimed_set: BTreeSet<u32> = cycle.claimed_milestones.iter().copied().collect();
    let outcome = claim_world_boss_milestone(
        &mut profile,
        cycle.total_damage,
        &mut claimed_set,
        req.threshold,
    )?;
    cycle.claimed_milestones = claimed_set.into_iter().collect();

    let saved_profile = state.store.save_profile(&req.player_id, profile).await?;
    let saved_cycle = state.store.save_world_boss_cycle(cycle).await?;
    let status = build_status_response(&state, Some(&req.player_id), now_secs).await?;

    Ok(Json(ClaimWorldBossMilestoneResponse {
        player_id: req.player_id,
        outcome,
        cycle: saved_cycle,
        profile: saved_profile,
        status,
    }))
}
