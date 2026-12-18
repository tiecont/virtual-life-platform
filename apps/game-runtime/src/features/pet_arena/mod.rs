pub mod commercial;
pub mod world_boss;

use std::sync::Arc;

use aetheria_pet_arena::verify_pve_replay_with_transcript;
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, HeaderName, HeaderValue, StatusCode, Uri, header},
};
use pokiwar_combat_core::{CombatAction, CombatConfig, MatchEndReason, Side};
use pokiwar_progression::{
    BatchOrbOpenOutcome, CardCraftOutcome, CardEquipOutcome, CardUpgradeOutcome, EvolutionOutcome,
    LevelUpOutcome, LiveCatalogBundle, OrbOpenOutcome, PlayerProfile, PlayerSquads,
    QuestClaimOutcome, QuestStatus, SquadUpdateOutcome, StageWinOutcome, build_pve_match_config,
    claim_quest, craft_card, equip_card, evolve_pet, level_up_pet, list_quest_statuses,
    open_capture_orb, open_capture_orbs_batch, record_nurture_activity, record_orb_open_activity,
    record_pve_win_activity, record_stage_victory, unequip_card, update_squads, upgrade_card,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::RuntimeError,
    features::{
        auth::{authorize_player_action, validate_player_id},
        persistence::{
            PveSession, ReplayRecord, ReplayRound, ReplaySummary, SessionStatus,
            format_epoch_iso_utc, now_epoch_secs,
        },
        pvp::parse_query_param,
        runtime::RuntimeAppState,
    },
};

#[derive(Deserialize)]
pub struct CreateProfileRequest {
    pub player_id: String,
    pub starter_pet_id: String,
}

#[derive(Serialize)]
pub struct LiveCatalogResponse {
    pub catalog_version: u64,
    pub unchanged: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bundle: Option<LiveCatalogBundle>,
}

pub async fn get_live_catalog(
    State(state): State<Arc<RuntimeAppState>>,
    uri: Uri,
) -> Result<Json<LiveCatalogResponse>, RuntimeError> {
    let since = parse_query_param(&uri, "since").and_then(|v| v.parse::<u64>().ok());
    let (catalog_version, catalog) = state.sync_catalog_if_changed().await?;
    if since == Some(catalog_version) && catalog_version > 0 {
        return Ok(Json(LiveCatalogResponse {
            catalog_version,
            unchanged: true,
            bundle: None,
        }));
    }
    Ok(Json(LiveCatalogResponse {
        catalog_version,
        unchanged: false,
        bundle: Some(catalog.to_live_bundle(catalog_version)),
    }))
}

pub async fn get_runtime_asset_manifest(
    State(state): State<Arc<RuntimeAppState>>,
    uri: Uri,
) -> Result<
    (
        HeaderMap,
        Json<crate::features::persistence::RuntimeAssetManifestResponse>,
    ),
    RuntimeError,
> {
    let client_version = parse_query_param(&uri, "client_version")
        .or_else(|| parse_query_param(&uri, "since"))
        .and_then(|v| v.parse::<u64>().ok());
    let manifest = state
        .store
        .get_runtime_asset_manifest(client_version)
        .await?;
    let mut headers = HeaderMap::new();
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=5"),
    );
    if let Ok(ver_val) = HeaderValue::from_str(&manifest.catalog_version.to_string()) {
        headers.insert(HeaderName::from_static("x-catalog-version"), ver_val);
    }
    Ok((headers, Json(manifest)))
}

#[derive(Serialize)]
pub struct ProfileResponse {
    pub player_id: String,
    pub profile: PlayerProfile,
}

#[derive(Serialize)]
pub struct MutationResponse<T> {
    pub player_id: String,
    pub profile: PlayerProfile,
    pub outcome: T,
}

#[derive(Deserialize)]
pub struct PetSelectionRequest {
    pub pet_id: String,
}

#[derive(Deserialize)]
pub struct OpenOrbRequest {
    pub orb_tier: u8,
    pub count: Option<u8>,
}

#[derive(Deserialize)]
pub struct EquipCardRequest {
    pub pet_id: String,
    pub card_id: String,
}

#[derive(Deserialize)]
pub struct UnequipCardRequest {
    pub pet_id: String,
}

#[derive(Deserialize)]
pub struct CardIdRequest {
    pub card_id: String,
}

#[derive(Deserialize)]
pub struct UpdateSquadsRequest {
    pub squads: PlayerSquads,
}

#[derive(Deserialize)]
pub struct StartPveRequest {
    pub player_id: String,
    pub stage_id: String,
    pub pet_id: String,
}

#[derive(Serialize)]
pub struct StartPveResponse {
    pub match_id: Uuid,
    pub stage_id: String,
    pub player_pet_id: String,
    pub seed: String,
    pub config: CombatConfig,
}

#[derive(Deserialize)]
pub struct CompletePveRequest {
    pub match_id: Uuid,
    pub actions: Vec<CombatAction>,
}

#[derive(Serialize)]
pub struct CompletePveResponse {
    pub match_id: Uuid,
    pub verified: bool,
    pub won: bool,
    pub reason: MatchEndReason,
    pub final_state_hash: String,
    pub profile: PlayerProfile,
    pub outcome: Option<StageWinOutcome>,
}

pub async fn create_profile(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<CreateProfileRequest>,
) -> Result<(StatusCode, Json<ProfileResponse>), RuntimeError> {
    validate_player_id(&req.player_id)?;
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let (_, catalog) = state.sync_catalog_if_changed().await?;
    let starter = PlayerProfile::new_starter(&catalog, &req.starter_pet_id)?;
    let created = state.store.create_profile(&req.player_id, starter).await?;
    Ok((
        StatusCode::CREATED,
        Json(ProfileResponse {
            player_id: req.player_id,
            profile: created,
        }),
    ))
}

pub async fn get_profile(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<ProfileResponse>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let profile = state.store.get_profile(&player_id).await?;
    Ok(Json(ProfileResponse { player_id, profile }))
}

pub async fn set_active_pet(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<PetSelectionRequest>,
) -> Result<Json<ProfileResponse>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    if !profile.owned_pets.contains_key(&req.pet_id) {
        return Err(pokiwar_progression::ProgressionError::PetNotOwned(req.pet_id).into());
    }
    profile.active_pet_id = Some(req.pet_id.clone());
    profile.squads.pve_pet_id = Some(req.pet_id);
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(ProfileResponse {
        player_id,
        profile: saved,
    }))
}

pub async fn handle_update_squads(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<UpdateSquadsRequest>,
) -> Result<Json<MutationResponse<SquadUpdateOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = update_squads(&mut profile, req.squads)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_level_up(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<PetSelectionRequest>,
) -> Result<Json<MutationResponse<LevelUpOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let outcome = level_up_pet(&catalog, &mut profile, &req.pet_id)?;
    record_nurture_activity(&mut profile, now_epoch_secs());
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_evolve(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<PetSelectionRequest>,
) -> Result<Json<MutationResponse<EvolutionOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let outcome = evolve_pet(&catalog, &mut profile, &req.pet_id)?;
    record_nurture_activity(&mut profile, now_epoch_secs());
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_open_orb(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<OpenOrbRequest>,
) -> Result<Json<MutationResponse<OrbOpenOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let seed = state.next_seed();
    let catalog = state.current_catalog();
    let outcome = open_capture_orb(&catalog, &mut profile, req.orb_tier, seed)?;
    record_orb_open_activity(&mut profile, 1, now_epoch_secs());
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_open_orbs_batch(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<OpenOrbRequest>,
) -> Result<Json<MutationResponse<BatchOrbOpenOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let seed = state.next_seed();
    let count = req.count.unwrap_or(1);
    let catalog = state.current_catalog();
    let outcome = open_capture_orbs_batch(&catalog, &mut profile, req.orb_tier, count, seed)?;
    record_orb_open_activity(&mut profile, u32::from(count), now_epoch_secs());
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_equip_card(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<EquipCardRequest>,
) -> Result<Json<MutationResponse<CardEquipOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let outcome = equip_card(&catalog, &mut profile, &req.pet_id, &req.card_id)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_unequip_card(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<UnequipCardRequest>,
) -> Result<Json<MutationResponse<CardEquipOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = unequip_card(&mut profile, &req.pet_id)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_upgrade_card(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<CardIdRequest>,
) -> Result<Json<MutationResponse<CardUpgradeOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let outcome = upgrade_card(&catalog, &mut profile, &req.card_id)?;
    record_nurture_activity(&mut profile, now_epoch_secs());
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_craft_card(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<CardIdRequest>,
) -> Result<Json<MutationResponse<CardCraftOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let outcome = craft_card(&catalog, &mut profile, &req.card_id)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn start_pve_session(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<StartPveRequest>,
) -> Result<Json<StartPveResponse>, RuntimeError> {
    validate_player_id(&req.player_id)?;
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let profile = state.store.get_profile(&req.player_id).await?;
    let catalog = state.current_catalog();
    let config = build_pve_match_config(&catalog, &profile, &req.stage_id, &req.pet_id)?;
    let seed = state.next_seed();
    let match_id = Uuid::new_v4();

    let session = PveSession {
        match_id,
        player_id: req.player_id,
        stage_id: req.stage_id.clone(),
        player_pet_id: req.pet_id.clone(),
        seed,
        config: config.clone(),
        status: SessionStatus::Pending,
        final_state_hash: None,
    };
    state.store.create_session(session).await?;

    Ok(Json(StartPveResponse {
        match_id,
        stage_id: req.stage_id,
        player_pet_id: req.pet_id,
        seed: seed.to_string(),
        config,
    }))
}

pub async fn complete_pve_session(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<CompletePveRequest>,
) -> Result<Json<CompletePveResponse>, RuntimeError> {
    let session = state.store.get_session(req.match_id).await?;
    authorize_player_action(&headers, &state.tokens, &session.player_id)?;
    if session.status != SessionStatus::Pending {
        return Err(RuntimeError::Conflict(format!(
            "match {} is already finalized ({})",
            req.match_id,
            session.status.as_str()
        )));
    }

    let (replay, transcript) =
        verify_pve_replay_with_transcript(session.seed, &session.config, &req.actions)?;
    let won = replay.winner == Some(Side::Player);
    let now_secs = now_epoch_secs();
    let player_a_name = state
        .store
        .get_account_by_id(&session.player_id)
        .await
        .map_or_else(|_| session.player_id.clone(), |acc| acc.display_name);
    let end_reason = serde_json::to_value(replay.reason)
        .ok()
        .and_then(|v| v.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| "knockout".to_string());
    let replay_record = ReplayRecord {
        match_id: req.match_id,
        match_kind: "pve".to_string(),
        player_a_id: session.player_id.clone(),
        player_b_id: None,
        player_a_name,
        player_b_name: format!("{} (PvE)", session.config.pets[1].name),
        winner_side: replay.winner,
        end_reason,
        turns_played: u32::from(replay.turns_played),
        final_state_hash: replay.final_state_hash.to_string(),
        created_at: format_epoch_iso_utc(now_secs),
        rounds: vec![ReplayRound {
            seed: session.seed.to_string(),
            config: session.config.clone(),
            actions: transcript,
        }],
    };

    if won {
        let mut profile = state.store.get_profile(&session.player_id).await?;
        let catalog = state.current_catalog();
        let outcome = record_stage_victory(
            &catalog,
            &mut profile,
            &session.stage_id,
            &session.player_pet_id,
        )?;
        record_pve_win_activity(&mut profile, now_secs);
        state
            .store
            .finalize_session(
                req.match_id,
                SessionStatus::CompletedWin,
                replay.final_state_hash,
                Some(profile.clone()),
            )
            .await?;
        let _ = state
            .store
            .save_match_replay(replay_record, Some(req.actions))
            .await;

        Ok(Json(CompletePveResponse {
            match_id: req.match_id,
            verified: true,
            won: true,
            reason: replay.reason,
            final_state_hash: replay.final_state_hash.to_string(),
            profile,
            outcome: Some(outcome),
        }))
    } else {
        let profile = state.store.get_profile(&session.player_id).await?;
        state
            .store
            .finalize_session(
                req.match_id,
                SessionStatus::CompletedLoss,
                replay.final_state_hash,
                None,
            )
            .await?;
        let _ = state
            .store
            .save_match_replay(replay_record, Some(req.actions))
            .await;

        Ok(Json(CompletePveResponse {
            match_id: req.match_id,
            verified: true,
            won: false,
            reason: replay.reason,
            final_state_hash: replay.final_state_hash.to_string(),
            profile,
            outcome: None,
        }))
    }
}

#[derive(Serialize)]
pub struct QuestsResponse {
    pub player_id: String,
    pub server_time_epoch: u64,
    pub quests: Vec<QuestStatus>,
}

#[derive(Deserialize)]
pub struct ClaimQuestRequest {
    pub quest_id: String,
}

#[derive(Serialize)]
pub struct PlayerReplaysResponse {
    pub player_id: String,
    pub replays: Vec<ReplaySummary>,
}

pub async fn get_quests(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<QuestsResponse>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let now_secs = now_epoch_secs();
    let quests = list_quest_statuses(&catalog, &profile, now_secs);
    Ok(Json(QuestsResponse {
        player_id,
        server_time_epoch: now_secs,
        quests,
    }))
}

pub async fn handle_claim_quest(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<ClaimQuestRequest>,
) -> Result<Json<MutationResponse<QuestClaimOutcome>>, RuntimeError> {
    validate_player_id(&player_id)?;
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let catalog = state.current_catalog();
    let outcome = claim_quest(&catalog, &mut profile, &req.quest_id, now_epoch_secs())?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn get_match_replay(
    State(state): State<Arc<RuntimeAppState>>,
    Path(match_id): Path<String>,
) -> Result<Json<ReplayRecord>, RuntimeError> {
    let parsed_id = Uuid::parse_str(&match_id)
        .map_err(|_| RuntimeError::BadRequest(format!("invalid match_id uuid: '{match_id}'")))?;
    let replay = state.store.get_match_replay(parsed_id).await?;
    Ok(Json(replay))
}

pub async fn get_player_replays(
    State(state): State<Arc<RuntimeAppState>>,
    Path(player_id): Path<String>,
) -> Result<Json<PlayerReplaysResponse>, RuntimeError> {
    validate_player_id(&player_id)?;
    let replays = state.store.list_player_replays(&player_id, 20).await?;
    Ok(Json(PlayerReplaysResponse { player_id, replays }))
}
