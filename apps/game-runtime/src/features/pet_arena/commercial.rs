use std::{
    collections::{BTreeMap, HashMap},
    sync::{Arc, RwLock},
};

use aetheria_pet_arena::{
    verify_pve_replay_with_transcript, verify_world_boss_replay_with_transcript,
};
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, Uri},
};
use pokiwar_combat_core::{
    CombatAction, CombatConfig, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_RAGE,
    DEFAULT_SECOND_ACTOR_BONUS_SHIELD, Element, MatchEndReason, Side, TileHazard,
};
use pokiwar_progression::{
    AccountMeritSummary, BannerInfo, BannerPullOutcome, BossArchetype, BossMeritSuppression,
    CheckInDayDef, CheckInOutcome, ExpBookOutcome, ExpeditionClaimOutcome, ExpeditionSlot,
    ItemSourceReport, MailClaimOutcome, PlayerProfile, RuneEquipOutcome, RuneForgeOutcome,
    RuneSetKind, RuneUpgradeOutcome, ShopBuyOutcome, ShopItemView, SparkRedeemOutcome,
    StageSweepOutcome, StarAwakenOutcome, SynthesizeOutcome, SynthesizeRecipe, TowerClearOutcome,
    TowerFloorView, TowerSweepOutcome, auto_equip_best_runes, awaken_pet_star,
    build_tower_match_config, buy_shop_item, checkin_calendar, claim_all_mail, claim_daily_checkin,
    claim_expedition, claim_mail, compute_account_merit, compute_pet_merit, daily_bucket,
    equip_rune, forge_rune, item_sources, list_banners, list_shop_items, list_synthesis_recipes,
    list_tower_floors, pull_banner, record_tower_victory, redeem_banner_spark,
    resolve_pet_combat_unit, set_banner_wishlist, start_expedition, sweep_pve_stage,
    sweep_tower_daily, synthesize_material, unequip_rune, upgrade_rune, use_exp_books,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::RuntimeError,
    features::{
        auth::authorize_player_action,
        persistence::{PveSession, SessionStatus, now_epoch_secs},
        pet_arena::MutationResponse,
        pvp::parse_query_param,
        runtime::RuntimeAppState,
    },
};

// ---------------------------------------------------------------------------
// Friends & Co-op Boss Raid State (held in RuntimeAppState)
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FriendEntry {
    pub friend_player_id: String,
    pub display_name: String,
    pub support_pet_id: String,
    pub support_pet_name: String,
    pub support_pet_role: String,
    pub gifted_today: bool,
    pub is_guild_ally: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoopBossDef {
    pub id: String,
    pub name: String,
    pub title: String,
    pub boss_pet_id: String,
    pub element: Element,
    pub archetype: BossArchetype,
    pub mechanic_badge: String,
    pub counter_tip: String,
    pub required_merit: u64,
    pub solo_warning: String,
    pub max_hp: u64,
    pub reward_beri: u64,
    pub reward_tower_emblems: u32,
    pub reward_friendship_points: u32,
    pub reward_guardian_soul: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoopMember {
    pub player_id: String,
    pub display_name: String,
    pub pet_id: String,
    pub pet_name: String,
    pub combat_role: String,
    pub merit: u64,
    pub damage_dealt: u64,
    pub is_ally_bot: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoopPingEntry {
    pub sender: String,
    pub cell: Option<u8>,
    pub message: String,
    pub at_epoch: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoopRaidRoom {
    pub room_id: String,
    pub invite_code: String,
    pub boss: CoopBossDef,
    pub host_player_id: String,
    pub members: Vec<CoopMember>,
    pub current_hp: u64,
    pub max_hp: u64,
    pub party_merit: u64,
    pub synergy_aura_active: bool,
    pub synergy_label: String,
    pub defeated: bool,
    pub pings: Vec<CoopPingEntry>,
    pub created_at_epoch: u64,
}

type FriendRecord = (String, String, String, u64);

#[derive(Default)]
pub struct SocialCoopHub {
    friendships: RwLock<HashMap<String, Vec<FriendRecord>>>,
    rooms: RwLock<BTreeMap<String, CoopRaidRoom>>,
    tower_sessions: RwLock<HashMap<Uuid, (String, u16)>>,
    coop_sessions: RwLock<HashMap<Uuid, (String, String)>>,
}

impl SocialCoopHub {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }
}

fn build_coop_bosses(catalog: &pokiwar_progression::ProgressionCatalog) -> Vec<CoopBossDef> {
    let pick = |idx: usize| {
        let mut apex: Vec<_> = catalog.pets.iter().filter(|p| p.form == 3).collect();
        apex.sort_by(|a, b| b.rank.cmp(&a.rank).then_with(|| a.id.cmp(&b.id)));
        apex.get(idx % apex.len().max(1))
            .copied()
            .unwrap_or(&catalog.pets[0])
    };
    let defs = [
        (
            "coop_onehit_reaper",
            "Ác Thần Một Trảm · Tử Thần Lệch Pha",
            BossArchetype::OneHitGlassExecutioner,
            6_800u64,
            16_000u64,
            0usize,
            1_400u64,
            45u32,
            150u32,
            1u32,
        ),
        (
            "coop_glacia_fortress",
            "Pháo Đài Băng Giá · Hố Bom 8x8",
            BossArchetype::FrozenBombBoard,
            9_500,
            24_000,
            5,
            1_800,
            60,
            180,
            1,
        ),
        (
            "coop_thorns_colossus",
            "Cự Thần Gai Gương · Phản Sát Thương",
            BossArchetype::ThornsMirror,
            12_500,
            32_000,
            11,
            2_300,
            75,
            220,
            2,
        ),
        (
            "coop_void_devourer",
            "Ma Vương Hư Không · Cấm Hồi & Hút Mana",
            BossArchetype::VoidManaSiphoner,
            16_000,
            42_000,
            17,
            2_900,
            95,
            260,
            2,
        ),
        (
            "coop_astral_emperor",
            "Thái Cổ Tinh Đế · Đại Boss Liên Minh",
            BossArchetype::MultiPhaseOverlord,
            22_000,
            60_000,
            23,
            4_000,
            130,
            350,
            3,
        ),
    ];

    defs.into_iter()
        .map(
            |(id, title, archetype, req_merit, max_hp, idx, beri, emblems, fp, soul)| {
                let pet = pick(idx);
                CoopBossDef {
                    id: id.to_string(),
                    name: pet.name.clone(),
                    title: title.to_string(),
                    boss_pet_id: pet.id.clone(),
                    element: pet.element,
                    archetype,
                    mechanic_badge: archetype.badge_vi().to_string(),
                    counter_tip: archetype.counter_tip_vi().to_string(),
                    required_merit: req_merit,
                    solo_warning: format!(
                        "Yêu cầu Chiến Tích tổ đội ≥ {req_merit}. Đi đơn 1 mình chịu áp chế nặng; ghép tổ đội 2-3 vai trò khác nhau kích hoạt Hào Quang Liên Kích +25% Công & +20% Thủ!"
                    ),
                    max_hp,
                    reward_beri: beri,
                    reward_tower_emblems: emblems,
                    reward_friendship_points: fp,
                    reward_guardian_soul: soul,
                }
            },
        )
        .collect()
}

fn recompute_coop_synergy(room: &mut CoopRaidRoom) {
    room.party_merit = room.members.iter().map(|m| m.merit).sum();
    let distinct_roles: std::collections::BTreeSet<&str> = room
        .members
        .iter()
        .map(|m| m.combat_role.as_str())
        .collect();
    if room.members.len() >= 2 && distinct_roles.len() >= 2 {
        room.synergy_aura_active = true;
        room.synergy_label = format!(
            "Liên Kích Đồng Đội ({} vai trò): +25% Công · +20% Thủ · +30% Sát Thương Dồn Boss",
            distinct_roles.len()
        );
    } else if room.members.len() >= 2 {
        room.synergy_aura_active = true;
        room.synergy_label = "Hiệp Lực Song Đấu: +15% Công · +12% Thủ".to_string();
    } else {
        room.synergy_aura_active = false;
        room.synergy_label =
            "Đơn Độc (Chưa có Hào Quang) — Hãy mời bạn bè hoặc chiêu mộ Đồng Hành Hỗ Trợ!"
                .to_string();
    }
}

// ---------------------------------------------------------------------------
// Merit, Shop, Inline Sources, Synthesis & Pet Buildcraft Handlers
// ---------------------------------------------------------------------------

pub async fn get_account_merit(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<AccountMeritSummary>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&player_id).await?;
    Ok(Json(compute_account_merit(&catalog, &profile)))
}

#[derive(Serialize)]
pub struct BannersPayload {
    pub banners: Vec<BannerInfo>,
    pub pull_history: Vec<pokiwar_progression::PullHistoryEntry>,
}

pub async fn get_banners(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<BannersPayload>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&player_id).await?;
    let now = now_epoch_secs();
    Ok(Json(BannersPayload {
        banners: list_banners(&catalog, &profile, now),
        pull_history: profile.pull_history,
    }))
}

#[derive(Deserialize)]
pub struct BannerPullRequest {
    pub banner_id: String,
    pub count: u8,
}

pub async fn handle_banner_pull(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<BannerPullRequest>,
) -> Result<Json<MutationResponse<BannerPullOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&player_id).await?;
    let seed = state.next_seed();
    let outcome = pull_banner(
        &catalog,
        &mut profile,
        &req.banner_id,
        req.count,
        seed,
        now_epoch_secs(),
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct BannerWishlistRequest {
    pub banner_id: String,
    pub pet_ids: Vec<String>,
}

pub async fn handle_banner_wishlist(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<BannerWishlistRequest>,
) -> Result<Json<MutationResponse<Vec<String>>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = set_banner_wishlist(
        &catalog,
        &mut profile,
        &req.banner_id,
        req.pet_ids,
        now_epoch_secs(),
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct BannerSparkRequest {
    pub banner_id: String,
    pub pet_id: Option<String>,
}

pub async fn handle_banner_spark(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<BannerSparkRequest>,
) -> Result<Json<MutationResponse<SparkRedeemOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = redeem_banner_spark(
        &catalog,
        &mut profile,
        &req.banner_id,
        req.pet_id.as_deref(),
        now_epoch_secs(),
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Serialize)]
pub struct ShopCatalogPayload {
    pub items: Vec<ShopItemView>,
    pub synthesis_recipes: Vec<SynthesizeRecipe>,
}

pub async fn get_shop(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<ShopCatalogPayload>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let profile = state.store.get_profile(&player_id).await?;
    Ok(Json(ShopCatalogPayload {
        items: list_shop_items(&profile, now_epoch_secs()),
        synthesis_recipes: list_synthesis_recipes(),
    }))
}

#[derive(Deserialize)]
pub struct ShopBuyRequest {
    pub item_id: String,
    pub quantity: u32,
}

pub async fn handle_shop_buy(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<ShopBuyRequest>,
) -> Result<Json<MutationResponse<ShopBuyOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = buy_shop_item(&mut profile, &req.item_id, req.quantity, now_epoch_secs())?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct SynthesizeRequest {
    pub recipe_id: String,
    pub quantity: u32,
}

pub async fn handle_synthesize(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<SynthesizeRequest>,
) -> Result<Json<MutationResponse<SynthesizeOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = synthesize_material(&mut profile, &req.recipe_id, req.quantity)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn get_item_sources(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    uri: Uri,
) -> Result<Json<ItemSourceReport>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let resource_key = parse_query_param(&uri, "resource")
        .ok_or_else(|| RuntimeError::BadRequest("Thiếu tham số query ?resource=...".into()))?;
    let deficit = parse_query_param(&uri, "deficit")
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(1);
    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&player_id).await?;
    Ok(Json(item_sources(
        &catalog,
        &profile,
        &resource_key,
        deficit,
        now_epoch_secs(),
    )))
}

#[derive(Deserialize)]
pub struct ExpBooksRequest {
    pub pet_id: String,
    pub target_levels: u8,
}

pub async fn handle_use_exp_books(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<ExpBooksRequest>,
) -> Result<Json<MutationResponse<ExpBookOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = use_exp_books(
        &catalog,
        &mut profile,
        &req.pet_id,
        req.target_levels,
        now_epoch_secs(),
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct PetIdRequest {
    pub pet_id: String,
}

pub async fn handle_awaken_star(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<PetIdRequest>,
) -> Result<Json<MutationResponse<StarAwakenOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = awaken_pet_star(&catalog, &mut profile, &req.pet_id)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct ForgeRuneRequest {
    pub set: RuneSetKind,
    pub slot: u8,
}

pub async fn handle_forge_rune(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<ForgeRuneRequest>,
) -> Result<Json<MutationResponse<RuneForgeOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let seed = state.next_seed();
    let outcome = forge_rune(&mut profile, req.set, req.slot, seed)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct UpgradeRuneRequest {
    pub rune_uid: String,
}

pub async fn handle_upgrade_rune(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<UpgradeRuneRequest>,
) -> Result<Json<MutationResponse<RuneUpgradeOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = upgrade_rune(&mut profile, &req.rune_uid)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct EquipRuneRequest {
    pub pet_id: String,
    pub rune_uid: String,
}

pub async fn handle_equip_rune(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<EquipRuneRequest>,
) -> Result<Json<MutationResponse<RuneEquipOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = equip_rune(&mut profile, &req.pet_id, &req.rune_uid)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct UnequipRuneRequest {
    pub pet_id: String,
    pub slot: u8,
}

pub async fn handle_unequip_rune(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<UnequipRuneRequest>,
) -> Result<Json<MutationResponse<RuneEquipOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = unequip_rune(&mut profile, &req.pet_id, req.slot)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_auto_equip_runes(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<PetIdRequest>,
) -> Result<Json<MutationResponse<RuneEquipOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = auto_equip_best_runes(&mut profile, &req.pet_id)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct SweepPveRequest {
    pub stage_id: String,
    pub pet_id: String,
    pub count: u8,
}

pub async fn handle_pve_sweep(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<SweepPveRequest>,
) -> Result<Json<MutationResponse<StageSweepOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = sweep_pve_stage(
        &catalog,
        &mut profile,
        &req.stage_id,
        &req.pet_id,
        req.count,
        now_epoch_secs(),
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

// ---------------------------------------------------------------------------
// Tactical Spire Tower & 5 Elemental Towers (Replay-Verified)
// ---------------------------------------------------------------------------

#[derive(Serialize)]
pub struct TowerOverviewPayload {
    pub tower_id: String,
    pub highest_spire_floor: u16,
    pub swept_today: bool,
    pub floors: Vec<TowerFloorView>,
}

pub async fn get_tower_floors(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path((player_id, tower_id)): Path<(String, String)>,
) -> Result<Json<TowerOverviewPayload>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&player_id).await?;
    let floors = list_tower_floors(&catalog, &profile, &tower_id)?;
    let swept_today = profile.tower_progress.last_sweep_bucket == daily_bucket(now_epoch_secs());
    Ok(Json(TowerOverviewPayload {
        tower_id,
        highest_spire_floor: profile.tower_progress.highest_spire_floor,
        swept_today,
        floors,
    }))
}

#[derive(Deserialize)]
pub struct StartTowerRequest {
    pub player_id: String,
    pub tower_id: String,
    pub floor: u16,
    pub pet_id: String,
}

#[derive(Serialize)]
pub struct StartTowerResponse {
    pub match_id: Uuid,
    pub seed: u64,
    pub tower_id: String,
    pub floor: TowerFloorView,
    pub suppression: BossMeritSuppression,
    pub combat_config: CombatConfig,
}

pub async fn start_tower_session(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<StartTowerRequest>,
) -> Result<Json<StartTowerResponse>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&req.player_id).await?;
    let (combat_config, suppression, floor_view) =
        build_tower_match_config(&catalog, &profile, &req.tower_id, req.floor, &req.pet_id)?;
    let match_id = Uuid::new_v4();
    let seed = state.next_seed();
    state
        .store
        .create_session(PveSession {
            match_id,
            player_id: req.player_id.clone(),
            stage_id: format!("tower:{}:{}", req.tower_id, req.floor),
            player_pet_id: req.pet_id,
            seed,
            config: combat_config.clone(),
            status: SessionStatus::Pending,
            final_state_hash: None,
        })
        .await?;
    state
        .social
        .tower_sessions
        .write()
        .unwrap_or_else(|e| e.into_inner())
        .insert(match_id, (req.tower_id.clone(), req.floor));

    Ok(Json(StartTowerResponse {
        match_id,
        seed,
        tower_id: req.tower_id,
        floor: floor_view,
        suppression,
        combat_config,
    }))
}

#[derive(Deserialize)]
pub struct CompleteTowerRequest {
    pub match_id: Uuid,
    pub actions: Vec<CombatAction>,
}

#[derive(Serialize)]
pub struct CompleteTowerResponse {
    pub match_id: Uuid,
    pub winner: Option<Side>,
    pub reason: MatchEndReason,
    pub final_state_hash: u64,
    pub reward: Option<TowerClearOutcome>,
    pub profile: PlayerProfile,
}

pub async fn complete_tower_session(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<CompleteTowerRequest>,
) -> Result<Json<CompleteTowerResponse>, RuntimeError> {
    let session = state.store.get_session(req.match_id).await?;
    authorize_player_action(&headers, &state.tokens, &session.player_id)?;
    if session.status != SessionStatus::Pending {
        return Err(RuntimeError::Conflict(format!(
            "Phiên Tháp {} đã kết thúc trước đó",
            req.match_id
        )));
    }
    let (tower_id, floor) = state
        .social
        .tower_sessions
        .write()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&req.match_id)
        .ok_or_else(|| RuntimeError::BadRequest("Không tìm thấy metadata phiên Tháp".into()))?;

    let (verified, _transcript) =
        verify_pve_replay_with_transcript(session.seed, &session.config, &req.actions)?;
    let catalog = state.catalog.current();
    let mut profile = state.store.get_profile(&session.player_id).await?;

    let (status, reward, updated_profile) = if verified.winner == Some(Side::Player) {
        let out = record_tower_victory(&catalog, &mut profile, &tower_id, floor, session.seed)?;
        (
            SessionStatus::CompletedWin,
            Some(out),
            Some(profile.clone()),
        )
    } else {
        (SessionStatus::CompletedLoss, None, None)
    };

    state
        .store
        .finalize_session(
            req.match_id,
            status,
            verified.final_state_hash,
            updated_profile,
        )
        .await?;

    Ok(Json(CompleteTowerResponse {
        match_id: req.match_id,
        winner: verified.winner,
        reason: verified.reason,
        final_state_hash: verified.final_state_hash,
        reward,
        profile,
    }))
}

pub async fn handle_tower_sweep(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<MutationResponse<TowerSweepOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = sweep_tower_daily(&mut profile, now_epoch_secs())?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

// ---------------------------------------------------------------------------
// Sanctuary: 7-Day Check-In, Idle Expeditions & In-Game Mail
// ---------------------------------------------------------------------------

#[derive(Serialize)]
pub struct CheckInCalendarPayload {
    pub days: Vec<CheckInDayDef>,
    pub current_day: u8,
    pub claimed_today: bool,
}

pub async fn get_checkin_status(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<CheckInCalendarPayload>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let profile = state.store.get_profile(&player_id).await?;
    Ok(Json(CheckInCalendarPayload {
        days: checkin_calendar(),
        current_day: profile.sanctuary.checkin_day,
        claimed_today: profile.sanctuary.last_checkin_bucket == daily_bucket(now_epoch_secs()),
    }))
}

pub async fn handle_claim_checkin(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<MutationResponse<CheckInOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = claim_daily_checkin(&mut profile, now_epoch_secs())?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct StartExpeditionRequest {
    pub slot_id: String,
    pub pet_ids: Vec<String>,
    pub element: Element,
}

pub async fn handle_start_expedition(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<StartExpeditionRequest>,
) -> Result<Json<MutationResponse<ExpeditionSlot>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = start_expedition(
        &mut profile,
        &req.slot_id,
        req.pet_ids,
        req.element,
        now_epoch_secs(),
    )?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct ClaimExpeditionRequest {
    pub slot_id: String,
}

pub async fn handle_claim_expedition(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<ClaimExpeditionRequest>,
) -> Result<Json<MutationResponse<ExpeditionClaimOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = claim_expedition(&mut profile, &req.slot_id, now_epoch_secs())?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

#[derive(Deserialize)]
pub struct ClaimMailRequest {
    pub mail_id: String,
}

pub async fn handle_claim_mail(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<ClaimMailRequest>,
) -> Result<Json<MutationResponse<MailClaimOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = claim_mail(&mut profile, &req.mail_id)?;
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

pub async fn handle_claim_all_mail(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<MutationResponse<MailClaimOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let mut profile = state.store.get_profile(&player_id).await?;
    let outcome = claim_all_mail(&mut profile);
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome,
    }))
}

// ---------------------------------------------------------------------------
// Friends & Co-op Boss Raid Handlers
// ---------------------------------------------------------------------------

fn default_guild_allies(catalog: &pokiwar_progression::ProgressionCatalog) -> Vec<FriendEntry> {
    let pick_role = |role: &str, fallback_idx: usize| {
        catalog
            .pets
            .iter()
            .filter(|p| p.form == 3 && p.combat_role.as_deref() == Some(role))
            .max_by(|a, b| a.rank.cmp(&b.rank).then_with(|| b.id.cmp(&a.id)))
            .or_else(|| {
                catalog
                    .pets
                    .iter()
                    .find(|p| p.combat_role.as_deref() == Some(role))
            })
            .unwrap_or(&catalog.pets[fallback_idx % catalog.pets.len()])
    };
    let p1 = pick_role("warden", 2);
    let p2 = pick_role("assassin", 5);
    let p3 = pick_role("arcanist", 8);
    vec![
        FriendEntry {
            friend_player_id: "ally_guild_kuro".to_string(),
            display_name: "Hội Trưởng Kuro (Hộ Vệ)".to_string(),
            support_pet_id: p1.id.clone(),
            support_pet_name: p1.name.clone(),
            support_pet_role: p1.combat_role.clone().unwrap_or_else(|| "warden".into()),
            gifted_today: false,
            is_guild_ally: true,
        },
        FriendEntry {
            friend_player_id: "ally_guild_sera".to_string(),
            display_name: "Kiếm Thánh Sera (Sát Thủ)".to_string(),
            support_pet_id: p2.id.clone(),
            support_pet_name: p2.name.clone(),
            support_pet_role: p2.combat_role.clone().unwrap_or_else(|| "assassin".into()),
            gifted_today: false,
            is_guild_ally: true,
        },
        FriendEntry {
            friend_player_id: "ally_guild_lyra".to_string(),
            display_name: "Tinh Pháp Sư Lyra (Pháp Sư)".to_string(),
            support_pet_id: p3.id.clone(),
            support_pet_name: p3.name.clone(),
            support_pet_role: p3.combat_role.clone().unwrap_or_else(|| "arcanist".into()),
            gifted_today: false,
            is_guild_ally: true,
        },
    ]
}

pub async fn get_friends(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
) -> Result<Json<Vec<FriendEntry>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let catalog = state.catalog.current();
    let bucket = daily_bucket(now_epoch_secs());
    let mut out = default_guild_allies(&catalog);
    let stored = state
        .social
        .friendships
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .get(&player_id)
        .cloned()
        .unwrap_or_default();
    for (fid, dname, pet_id, last_bucket) in stored {
        if let Some(existing) = out.iter_mut().find(|f| f.friend_player_id == fid) {
            existing.gifted_today = last_bucket == bucket;
        } else {
            let pet = catalog.pet(&pet_id).unwrap_or(&catalog.pets[0]);
            out.push(FriendEntry {
                friend_player_id: fid,
                display_name: dname,
                support_pet_id: pet.id.clone(),
                support_pet_name: pet.name.clone(),
                support_pet_role: pet.combat_role.clone().unwrap_or_else(|| "striker".into()),
                gifted_today: last_bucket == bucket,
                is_guild_ally: false,
            });
        }
    }
    Ok(Json(out))
}

#[derive(Deserialize)]
pub struct AddFriendRequest {
    pub username: String,
}

pub async fn handle_add_friend(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<AddFriendRequest>,
) -> Result<Json<FriendEntry>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let username = req.username.trim();
    if username.is_empty() {
        return Err(RuntimeError::BadRequest(
            "Nhập tên đăng nhập bạn bè cần kết bạn".into(),
        ));
    }
    let account = state.store.get_account_by_username(username).await?;
    if account.player_id == player_id {
        return Err(RuntimeError::BadRequest(
            "Không thể tự kết bạn với chính mình".into(),
        ));
    }
    let catalog = state.catalog.current();
    let friend_profile = state.store.get_profile(&account.player_id).await?;
    let support_pet_id = friend_profile
        .active_pet_id
        .clone()
        .or_else(|| friend_profile.owned_pets.keys().next().cloned())
        .unwrap_or_else(|| catalog.pets[0].id.clone());
    let pet = catalog.pet(&support_pet_id).unwrap_or(&catalog.pets[0]);

    let mut guard = state
        .social
        .friendships
        .write()
        .unwrap_or_else(|e| e.into_inner());
    let list = guard.entry(player_id).or_default();
    if !list.iter().any(|(id, _, _, _)| id == &account.player_id) {
        list.push((
            account.player_id.clone(),
            account.display_name.clone(),
            pet.id.clone(),
            0,
        ));
    }

    Ok(Json(FriendEntry {
        friend_player_id: account.player_id,
        display_name: account.display_name,
        support_pet_id: pet.id.clone(),
        support_pet_name: pet.name.clone(),
        support_pet_role: pet.combat_role.clone().unwrap_or_else(|| "striker".into()),
        gifted_today: false,
        is_guild_ally: false,
    }))
}

#[derive(Deserialize)]
pub struct GiftFriendRequest {
    pub friend_player_id: String,
}

#[derive(Serialize)]
pub struct GiftFriendOutcome {
    pub friend_player_id: String,
    pub friendship_points_gained: u32,
}

pub async fn handle_gift_friend(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(player_id): Path<String>,
    Json(req): Json<GiftFriendRequest>,
) -> Result<Json<MutationResponse<GiftFriendOutcome>>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &player_id)?;
    let bucket = daily_bucket(now_epoch_secs());
    {
        let mut guard = state
            .social
            .friendships
            .write()
            .unwrap_or_else(|e| e.into_inner());
        let list = guard.entry(player_id.clone()).or_default();
        if let Some(entry) = list
            .iter_mut()
            .find(|(id, _, _, _)| id == &req.friend_player_id)
        {
            if entry.3 == bucket {
                return Err(RuntimeError::BadRequest(
                    "Bạn đã tặng quà cho người bạn này hôm nay rồi!".into(),
                ));
            }
            entry.3 = bucket;
        } else {
            list.push((
                req.friend_player_id.clone(),
                "Đồng Minh Thánh Địa".into(),
                "fire_hac_viem_dao_01".into(),
                bucket,
            ));
        }
    }
    let mut profile = state.store.get_profile(&player_id).await?;
    profile.friendship_points = profile.friendship_points.saturating_add(100);
    let saved = state.store.save_profile(&player_id, profile).await?;
    Ok(Json(MutationResponse {
        player_id,
        profile: saved,
        outcome: GiftFriendOutcome {
            friend_player_id: req.friend_player_id,
            friendship_points_gained: 100,
        },
    }))
}

pub async fn get_coop_bosses(
    State(state): State<Arc<RuntimeAppState>>,
) -> Result<Json<Vec<CoopBossDef>>, RuntimeError> {
    let catalog = state.catalog.current();
    Ok(Json(build_coop_bosses(&catalog)))
}

pub async fn list_coop_rooms(
    State(state): State<Arc<RuntimeAppState>>,
) -> Result<Json<Vec<CoopRaidRoom>>, RuntimeError> {
    let rooms = state
        .social
        .rooms
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .values()
        .cloned()
        .collect();
    Ok(Json(rooms))
}

#[derive(Deserialize)]
pub struct CreateCoopRoomRequest {
    pub player_id: String,
    pub boss_id: String,
    pub pet_id: String,
}

pub async fn create_coop_room(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<CreateCoopRoomRequest>,
) -> Result<Json<CoopRaidRoom>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let catalog = state.catalog.current();
    let boss = build_coop_bosses(&catalog)
        .into_iter()
        .find(|b| b.id == req.boss_id)
        .ok_or_else(|| {
            RuntimeError::NotFound(format!("Không tìm thấy Boss Co-op '{}'", req.boss_id))
        })?;
    let profile = state.store.get_profile(&req.player_id).await?;
    let account = state.store.get_account_by_id(&req.player_id).await.ok();
    let merit = compute_pet_merit(&catalog, &profile, &req.pet_id)?.total_merit;
    let pet = catalog
        .pet(&req.pet_id)
        .ok_or_else(|| RuntimeError::NotFound(req.pet_id.clone()))?;

    let room_uuid = Uuid::new_v4();
    let room_id = format!("coop_{}", &room_uuid.simple().to_string()[..8]);
    let invite_code = room_uuid.simple().to_string()[..6].to_uppercase();

    let mut room = CoopRaidRoom {
        room_id: room_id.clone(),
        invite_code,
        max_hp: boss.max_hp,
        current_hp: boss.max_hp,
        boss,
        host_player_id: req.player_id.clone(),
        members: vec![CoopMember {
            player_id: req.player_id,
            display_name: account
                .map(|a| a.display_name)
                .unwrap_or_else(|| "Đấu Sĩ Chủ Phòng".into()),
            pet_id: pet.id.clone(),
            pet_name: pet.name.clone(),
            combat_role: pet.combat_role.clone().unwrap_or_else(|| "striker".into()),
            merit,
            damage_dealt: 0,
            is_ally_bot: false,
        }],
        party_merit: 0,
        synergy_aura_active: false,
        synergy_label: String::new(),
        defeated: false,
        pings: Vec::new(),
        created_at_epoch: now_epoch_secs(),
    };
    recompute_coop_synergy(&mut room);
    state
        .social
        .rooms
        .write()
        .unwrap_or_else(|e| e.into_inner())
        .insert(room_id, room.clone());
    Ok(Json(room))
}

#[derive(Deserialize)]
pub struct JoinCoopRoomRequest {
    pub player_id: String,
    pub pet_id: String,
}

pub async fn join_coop_room(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(room_id): Path<String>,
    Json(req): Json<JoinCoopRoomRequest>,
) -> Result<Json<CoopRaidRoom>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&req.player_id).await?;
    let account = state.store.get_account_by_id(&req.player_id).await.ok();
    let merit = compute_pet_merit(&catalog, &profile, &req.pet_id)?.total_merit;
    let pet = catalog
        .pet(&req.pet_id)
        .ok_or_else(|| RuntimeError::NotFound(req.pet_id.clone()))?;

    let mut guard = state
        .social
        .rooms
        .write()
        .unwrap_or_else(|e| e.into_inner());
    let room = guard
        .values_mut()
        .find(|r| r.room_id == room_id || r.invite_code.eq_ignore_ascii_case(&room_id))
        .ok_or_else(|| RuntimeError::NotFound(format!("Không tìm thấy phòng Co-op '{room_id}'")))?;
    if room.members.len() >= 3 && !room.members.iter().any(|m| m.player_id == req.player_id) {
        return Err(RuntimeError::BadRequest(
            "Phòng Co-op đã đủ 3 Đấu Sĩ".into(),
        ));
    }
    if !room.members.iter().any(|m| m.player_id == req.player_id) {
        room.members.push(CoopMember {
            player_id: req.player_id,
            display_name: account
                .map(|a| a.display_name)
                .unwrap_or_else(|| "Đồng Đội".into()),
            pet_id: pet.id.clone(),
            pet_name: pet.name.clone(),
            combat_role: pet.combat_role.clone().unwrap_or_else(|| "striker".into()),
            merit,
            damage_dealt: 0,
            is_ally_bot: false,
        });
    }
    recompute_coop_synergy(room);
    Ok(Json(room.clone()))
}

#[derive(Deserialize)]
pub struct RecruitAllyRequest {
    pub player_id: String,
    pub ally_id: Option<String>,
}

pub async fn recruit_coop_ally(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(room_id): Path<String>,
    Json(req): Json<RecruitAllyRequest>,
) -> Result<Json<CoopRaidRoom>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let catalog = state.catalog.current();
    let allies = default_guild_allies(&catalog);
    let mut guard = state
        .social
        .rooms
        .write()
        .unwrap_or_else(|e| e.into_inner());
    let room = guard
        .get_mut(&room_id)
        .ok_or_else(|| RuntimeError::NotFound(format!("Không tìm thấy phòng Co-op '{room_id}'")))?;
    if room.members.len() >= 3 {
        return Err(RuntimeError::BadRequest("Tổ đội đã đủ 3 thành viên".into()));
    }
    let chosen = req
        .ally_id
        .as_deref()
        .and_then(|id| allies.iter().find(|a| a.friend_player_id == id))
        .or_else(|| {
            allies.iter().find(|a| {
                !room
                    .members
                    .iter()
                    .any(|m| m.player_id == a.friend_player_id)
            })
        })
        .ok_or_else(|| RuntimeError::BadRequest("Không còn Đồng Hành Hỗ Trợ trống".into()))?;

    room.members.push(CoopMember {
        player_id: chosen.friend_player_id.clone(),
        display_name: chosen.display_name.clone(),
        pet_id: chosen.support_pet_id.clone(),
        pet_name: chosen.support_pet_name.clone(),
        combat_role: chosen.support_pet_role.clone(),
        merit: 5_400,
        damage_dealt: 0,
        is_ally_bot: true,
    });
    recompute_coop_synergy(room);
    Ok(Json(room.clone()))
}

#[derive(Deserialize)]
pub struct CoopPingRequest {
    pub player_id: String,
    pub cell: Option<u8>,
    pub message: String,
}

pub async fn post_coop_ping(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(room_id): Path<String>,
    Json(req): Json<CoopPingRequest>,
) -> Result<Json<CoopRaidRoom>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let mut guard = state
        .social
        .rooms
        .write()
        .unwrap_or_else(|e| e.into_inner());
    let room = guard
        .get_mut(&room_id)
        .ok_or_else(|| RuntimeError::NotFound(format!("Không tìm thấy phòng '{room_id}'")))?;
    let sender = room
        .members
        .iter()
        .find(|m| m.player_id == req.player_id)
        .map(|m| m.display_name.clone())
        .unwrap_or_else(|| "Đấu Sĩ".into());
    room.pings.push(CoopPingEntry {
        sender,
        cell: req.cell.filter(|c| *c < 64),
        message: req.message.chars().take(120).collect(),
        at_epoch: now_epoch_secs(),
    });
    if room.pings.len() > 20 {
        room.pings.remove(0);
    }
    Ok(Json(room.clone()))
}

#[derive(Deserialize)]
pub struct StartCoopBattleRequest {
    pub player_id: String,
    pub pet_id: String,
}

#[derive(Serialize)]
pub struct StartCoopBattleResponse {
    pub match_id: Uuid,
    pub seed: u64,
    pub room: CoopRaidRoom,
    pub suppression: BossMeritSuppression,
    pub combat_config: CombatConfig,
}

pub async fn start_coop_battle(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Path(room_id): Path<String>,
    Json(req): Json<StartCoopBattleRequest>,
) -> Result<Json<StartCoopBattleResponse>, RuntimeError> {
    authorize_player_action(&headers, &state.tokens, &req.player_id)?;
    let room = state
        .social
        .rooms
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .get(&room_id)
        .cloned()
        .ok_or_else(|| RuntimeError::NotFound(format!("Không tìm thấy phòng '{room_id}'")))?;

    let catalog = state.catalog.current();
    let profile = state.store.get_profile(&req.player_id).await?;
    let (mut player_cfg, player_ult, player_rage, player_passive) =
        resolve_pet_combat_unit(&catalog, &profile, &req.pet_id)?;

    // Apply Party Synergy Aura if allied!
    if room.synergy_aura_active {
        player_cfg.normal_atk_pm = player_cfg.normal_atk_pm.saturating_add(250).min(1850);
        player_cfg.elemental_atk_pm = player_cfg.elemental_atk_pm.saturating_add(250).min(1850);
        player_cfg.def_efficiency_pm = player_cfg.def_efficiency_pm.saturating_add(200).min(1850);
    }

    let suppression =
        BossMeritSuppression::evaluate(room.party_merit, room.boss.required_merit, 6_000);
    if suppression.suppressed {
        player_cfg.normal_atk_pm = ((u32::from(player_cfg.normal_atk_pm)
            * u32::from(suppression.player_power_pm))
            / 1000) as u16;
    }

    let mut boss_cfg = catalog.effective_pet_config(&room.boss.boss_pet_id, 26)?;
    boss_cfg.max_hp = room.current_hp.clamp(800, 60_000) as u32;
    let mut hazards = Vec::new();
    match room.boss.archetype {
        BossArchetype::OneHitGlassExecutioner => {
            boss_cfg.no_heal = true;
            boss_cfg.atk = (boss_cfg.atk * 220 / 100).max(200);
        }
        BossArchetype::FrozenBombBoard => {
            hazards.push((18, TileHazard::Frozen { durability: 1 }));
            hazards.push((45, TileHazard::Frozen { durability: 1 }));
            hazards.push((
                27,
                TileHazard::CountdownBomb {
                    turns: 3,
                    damage: 180,
                },
            ));
        }
        BossArchetype::ThornsMirror => {
            boss_cfg.thorns_pm = boss_cfg.thorns_pm.saturating_add(260).min(480);
        }
        BossArchetype::VoidManaSiphoner => {
            boss_cfg.no_heal = true;
            boss_cfg.mana_efficiency_pm = 1450;
        }
        _ => {
            hazards.push((28, TileHazard::Bomb));
        }
    }
    let boss_ult = catalog.ultimate_card_for_pet(&room.boss.boss_pet_id)?;
    let boss_rage = catalog.rage_skill_for_pet(&room.boss.boss_pet_id)?;
    let boss_passive = catalog.passive_for_pet(&room.boss.boss_pet_id)?;

    let mut combat_config = CombatConfig::from_four_layer(
        24,
        player_cfg,
        boss_cfg,
        [Some(player_passive), Some(boss_passive)],
        [Some(player_rage), Some(boss_rage)],
        [player_ult, boss_ult],
        None,
    );
    combat_config.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
    combat_config.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
    combat_config.second_actor_bonus_rage = DEFAULT_SECOND_ACTOR_BONUS_RAGE;
    combat_config.initial_hazards = hazards;

    let match_id = Uuid::new_v4();
    let seed = state.next_seed();
    state
        .store
        .create_session(PveSession {
            match_id,
            player_id: req.player_id.clone(),
            stage_id: format!("coop:{room_id}"),
            player_pet_id: req.pet_id,
            seed,
            config: combat_config.clone(),
            status: SessionStatus::Pending,
            final_state_hash: None,
        })
        .await?;
    state
        .social
        .coop_sessions
        .write()
        .unwrap_or_else(|e| e.into_inner())
        .insert(match_id, (room_id, req.player_id));

    Ok(Json(StartCoopBattleResponse {
        match_id,
        seed,
        room,
        suppression,
        combat_config,
    }))
}

#[derive(Deserialize)]
pub struct CompleteCoopBattleRequest {
    pub match_id: Uuid,
    pub actions: Vec<CombatAction>,
}

#[derive(Serialize)]
pub struct CompleteCoopBattleResponse {
    pub match_id: Uuid,
    pub damage_dealt: u64,
    pub chain_burst_bonus: u64,
    pub boss_defeated: bool,
    pub beri_gained: u64,
    pub tower_emblems_gained: u32,
    pub friendship_points_gained: u32,
    pub guardian_soul_gained: u32,
    pub room: CoopRaidRoom,
    pub profile: PlayerProfile,
}

pub async fn complete_coop_battle(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<CompleteCoopBattleRequest>,
) -> Result<Json<CompleteCoopBattleResponse>, RuntimeError> {
    let session = state.store.get_session(req.match_id).await?;
    authorize_player_action(&headers, &state.tokens, &session.player_id)?;
    let (room_id, player_id) = state
        .social
        .coop_sessions
        .write()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&req.match_id)
        .ok_or_else(|| RuntimeError::BadRequest("Không tìm thấy phiên Co-op Boss".into()))?;

    let (verified, _transcript) =
        verify_world_boss_replay_with_transcript(session.seed, &session.config, &req.actions)?;
    let raw_damage = u64::from(verified.damage_dealt).max(250);

    let (updated_room, chain_bonus, boss_defeated, beri, emblems, fp, soul) = {
        let mut guard = state
            .social
            .rooms
            .write()
            .unwrap_or_else(|e| e.into_inner());
        let room = guard
            .get_mut(&room_id)
            .ok_or_else(|| RuntimeError::NotFound(format!("Không tìm thấy phòng '{room_id}'")))?;
        // Ally bots also strike alongside the player in Party Chain Burst!
        let ally_count = room.members.iter().filter(|m| m.is_ally_bot).count() as u64;
        let chain_bonus = if room.synergy_aura_active {
            (raw_damage * 30 / 100) + ally_count * 1_600
        } else {
            0
        };
        let total_dmg = raw_damage.saturating_add(chain_bonus);
        room.current_hp = room.current_hp.saturating_sub(total_dmg);
        if let Some(m) = room.members.iter_mut().find(|m| m.player_id == player_id) {
            m.damage_dealt = m.damage_dealt.saturating_add(total_dmg);
        }
        let defeated = room.current_hp == 0;
        room.defeated = defeated;
        let mult_num = if defeated { 100u64 } else { 45u64 };
        let beri = (room.boss.reward_beri * mult_num) / 100;
        let emblems = ((u64::from(room.boss.reward_tower_emblems) * mult_num) / 100).max(12) as u32;
        let fp = ((u64::from(room.boss.reward_friendship_points) * mult_num) / 100).max(50) as u32;
        let soul = if defeated {
            room.boss.reward_guardian_soul
        } else {
            0
        };
        (room.clone(), chain_bonus, defeated, beri, emblems, fp, soul)
    };

    let mut profile = state.store.get_profile(&player_id).await?;
    profile.beri = profile.beri.saturating_add(beri);
    profile.tower_emblems = profile.tower_emblems.saturating_add(emblems);
    profile.friendship_points = profile.friendship_points.saturating_add(fp);
    profile.guardian_soul = profile.guardian_soul.saturating_add(soul);

    let status = if boss_defeated {
        SessionStatus::CompletedWin
    } else {
        SessionStatus::CompletedLoss
    };
    state
        .store
        .finalize_session(
            req.match_id,
            status,
            verified.final_state_hash,
            Some(profile.clone()),
        )
        .await?;

    Ok(Json(CompleteCoopBattleResponse {
        match_id: req.match_id,
        damage_dealt: raw_damage,
        chain_burst_bonus: chain_bonus,
        boss_defeated,
        beri_gained: beri,
        tower_emblems_gained: emblems,
        friendship_points_gained: fp,
        guardian_soul_gained: soul,
        room: updated_room,
        profile,
    }))
}
