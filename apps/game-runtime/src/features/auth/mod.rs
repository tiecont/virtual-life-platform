use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use aetheria_security::player_auth::{
    DEFAULT_TOKEN_TTL_SECS, PlayerAuthClaims, PlayerTokenService, hash_password, verify_password,
};
use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode, header},
};
use pokiwar_combat_core::Element;
use pokiwar_progression::{
    OwnedCard, OwnedPet, PetTier, PlayerProfile, PlayerSquads, ProgressionCatalog,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::RuntimeError,
    features::{
        persistence::{PlayerAccount, PokiwarStore, PvpRatingRecord},
        runtime::RuntimeAppState,
    },
};

pub fn validate_player_id(player_id: &str) -> Result<(), RuntimeError> {
    let valid = !player_id.is_empty()
        && player_id.len() <= 64
        && player_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if valid {
        Ok(())
    } else {
        Err(RuntimeError::BadRequest(
            "player_id must be 1..=64 ASCII [A-Za-z0-9_-] characters".to_string(),
        ))
    }
}

pub fn validate_username(username: &str) -> Result<(), RuntimeError> {
    let valid = username.len() >= 3
        && username.len() <= 32
        && username
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_');
    if valid {
        Ok(())
    } else {
        Err(RuntimeError::BadRequest(
            "username must be 3..=32 ASCII [A-Za-z0-9_] characters".to_string(),
        ))
    }
}

pub fn validate_password(password: &str) -> Result<(), RuntimeError> {
    if password.len() < 6 || password.len() > 128 {
        return Err(RuntimeError::BadRequest(
            "password must be 6..=128 characters".to_string(),
        ));
    }
    Ok(())
}

pub fn extract_bearer_claims(
    headers: &HeaderMap,
    tokens: &PlayerTokenService,
) -> Result<Option<PlayerAuthClaims>, RuntimeError> {
    let Some(raw) = headers.get(header::AUTHORIZATION) else {
        return Ok(None);
    };
    let text = raw
        .to_str()
        .map_err(|_| RuntimeError::Unauthorized("invalid authorization header".to_string()))?;
    let Some(token) = text
        .strip_prefix("Bearer ")
        .or_else(|| text.strip_prefix("bearer "))
    else {
        return Err(RuntimeError::Unauthorized(
            "authorization header must use Bearer scheme".to_string(),
        ));
    };
    let claims = tokens.verify(token.trim())?;
    Ok(Some(claims))
}

pub fn require_bearer_claims(
    headers: &HeaderMap,
    tokens: &PlayerTokenService,
) -> Result<PlayerAuthClaims, RuntimeError> {
    extract_bearer_claims(headers, tokens)?
        .ok_or_else(|| RuntimeError::Unauthorized("missing Bearer token".to_string()))
}

pub const MAX_WS_TICKETS: usize = 8_192;
pub const WS_TICKET_TTL_SECS: u64 = 60;

#[derive(Default)]
pub struct WsTicketStore {
    tickets: Mutex<HashMap<String, (String, Instant)>>,
}

impl WsTicketStore {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    #[must_use]
    pub fn issue(&self, player_id: &str) -> String {
        self.issue_at(player_id, Instant::now())
    }

    #[must_use]
    pub fn issue_at(&self, player_id: &str, now: Instant) -> String {
        let ticket = format!("wst_{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let expires_at = now + Duration::from_secs(WS_TICKET_TTL_SECS);
        let mut guard = self
            .tickets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if guard.len() >= MAX_WS_TICKETS {
            guard.retain(|_, (_, exp)| *exp > now);
            while guard.len() >= MAX_WS_TICKETS {
                let oldest = guard
                    .iter()
                    .min_by_key(|(_, (_, exp))| *exp)
                    .map(|(k, _)| k.clone());
                if let Some(evict) = oldest {
                    guard.remove(&evict);
                } else {
                    break;
                }
            }
        }
        guard.insert(ticket.clone(), (player_id.to_string(), expires_at));
        ticket
    }

    #[must_use]
    pub fn consume(&self, ticket: &str) -> Option<String> {
        self.consume_at(ticket, Instant::now())
    }

    #[must_use]
    pub fn consume_at(&self, ticket: &str, now: Instant) -> Option<String> {
        let trimmed = ticket.trim();
        if trimmed.is_empty() {
            return None;
        }
        let mut guard = self
            .tickets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let (player_id, expires_at) = guard.remove(trimmed)?;
        if now >= expires_at {
            return None;
        }
        Some(player_id)
    }
}

pub fn authorize_player_action(
    headers: &HeaderMap,
    tokens: &PlayerTokenService,
    target_player_id: &str,
) -> Result<(), RuntimeError> {
    let claims = require_bearer_claims(headers, tokens)?;
    if claims.sub != target_player_id {
        return Err(RuntimeError::Forbidden(
            "authenticated token does not own target player_id".to_string(),
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct RegisterRequest {
    pub username: String,
    pub password: String,
    pub display_name: Option<String>,
    pub starter_pet_id: Option<String>,
}

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Deserialize)]
pub struct GuestRequest {
    pub display_name: Option<String>,
    pub starter_pet_id: Option<String>,
}

#[derive(Deserialize)]
pub struct UpgradeGuestRequest {
    pub username: String,
    pub password: String,
    pub display_name: Option<String>,
}

#[derive(Serialize)]
pub struct AuthResponse {
    pub token: String,
    pub account: PlayerAccount,
    pub profile: PlayerProfile,
    pub rating: PvpRatingRecord,
}

#[derive(Serialize)]
pub struct MeResponse {
    pub account: PlayerAccount,
    pub profile: PlayerProfile,
    pub rating: PvpRatingRecord,
}

#[derive(Serialize)]
pub struct WsTicketResponse {
    pub ticket: String,
    pub expires_in_secs: u64,
}

fn random_salt() -> [u8; 16] {
    *Uuid::new_v4().as_bytes()
}

fn sanitize_display_name(raw: Option<&str>, fallback: &str) -> String {
    let trimmed = raw.map(str::trim).unwrap_or("");
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(32).collect()
    }
}

pub async fn register(
    State(state): State<Arc<RuntimeAppState>>,
    Json(req): Json<RegisterRequest>,
) -> Result<(StatusCode, Json<AuthResponse>), RuntimeError> {
    let username = req.username.trim();
    validate_username(username)?;
    validate_password(&req.password)?;

    let (_, catalog) = state.sync_catalog_if_changed().await?;
    let requested_starter = req
        .starter_pet_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let starter_id = match requested_starter {
        Some(id) => id,
        None => catalog.default_starter_pet_id()?,
    };
    let profile = PlayerProfile::new_account_starter(&catalog, starter_id)?;
    let display_name = sanitize_display_name(req.display_name.as_deref(), username);
    let player_id = format!("pkw_{}", Uuid::new_v4().simple());
    let password_hash = hash_password(&req.password, &random_salt());

    let account = PlayerAccount {
        player_id: player_id.clone(),
        username: Some(username.to_ascii_lowercase()),
        display_name: display_name.clone(),
        password_hash: Some(password_hash),
        is_guest: false,
    };

    let (created_acc, created_profile) = state
        .store
        .create_account_with_profile(account, profile)
        .await?;
    let rating = state.store.get_or_init_rating(&player_id).await?;
    let token = state.tokens.issue(
        &created_acc.player_id,
        created_acc.username.as_deref(),
        &created_acc.display_name,
        created_acc.is_guest,
        DEFAULT_TOKEN_TTL_SECS,
    )?;

    Ok((
        StatusCode::CREATED,
        Json(AuthResponse {
            token,
            account: created_acc,
            profile: created_profile,
            rating,
        }),
    ))
}

pub async fn login(
    State(state): State<Arc<RuntimeAppState>>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<AuthResponse>, RuntimeError> {
    let username = req.username.trim();
    validate_username(username)?;
    let account = state
        .store
        .get_account_by_username(username)
        .await
        .map_err(|err| match err {
            RuntimeError::NotFound(_) => {
                RuntimeError::Unauthorized("invalid username or password".to_string())
            }
            other => other,
        })?;
    let Some(stored_hash) = account.password_hash.as_deref() else {
        return Err(RuntimeError::Unauthorized(
            "invalid username or password".to_string(),
        ));
    };
    if !verify_password(&req.password, stored_hash) {
        return Err(RuntimeError::Unauthorized(
            "invalid username or password".to_string(),
        ));
    }
    let profile = state.store.get_profile(&account.player_id).await?;
    let rating = state.store.get_or_init_rating(&account.player_id).await?;
    let token = state.tokens.issue(
        &account.player_id,
        account.username.as_deref(),
        &account.display_name,
        account.is_guest,
        DEFAULT_TOKEN_TTL_SECS,
    )?;

    Ok(Json(AuthResponse {
        token,
        account,
        profile,
        rating,
    }))
}

pub async fn guest(
    State(state): State<Arc<RuntimeAppState>>,
    Json(req): Json<GuestRequest>,
) -> Result<(StatusCode, Json<AuthResponse>), RuntimeError> {
    let (_, catalog) = state.sync_catalog_if_changed().await?;
    let requested_starter = req
        .starter_pet_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let starter_id = match requested_starter {
        Some(id) => id,
        None => catalog.default_starter_pet_id()?,
    };
    let profile = PlayerProfile::new_account_starter(&catalog, starter_id)?;
    let uuid_short = Uuid::new_v4().simple().to_string();
    let player_id = format!("pkw_{}", &uuid_short[..16]);
    let display_name = sanitize_display_name(
        req.display_name.as_deref(),
        &format!("Khách {}", uuid_short[..6].to_ascii_uppercase()),
    );

    let account = PlayerAccount {
        player_id: player_id.clone(),
        username: None,
        display_name,
        password_hash: None,
        is_guest: true,
    };

    let (created_acc, created_profile) = state
        .store
        .create_account_with_profile(account, profile)
        .await?;
    let rating = state.store.get_or_init_rating(&player_id).await?;
    let token = state.tokens.issue(
        &created_acc.player_id,
        None,
        &created_acc.display_name,
        true,
        DEFAULT_TOKEN_TTL_SECS,
    )?;

    Ok((
        StatusCode::CREATED,
        Json(AuthResponse {
            token,
            account: created_acc,
            profile: created_profile,
            rating,
        }),
    ))
}

pub async fn upgrade_guest(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
    Json(req): Json<UpgradeGuestRequest>,
) -> Result<Json<AuthResponse>, RuntimeError> {
    let claims = require_bearer_claims(&headers, &state.tokens)?;
    let username = req.username.trim();
    validate_username(username)?;
    validate_password(&req.password)?;

    let existing = state.store.get_account_by_id(&claims.sub).await?;
    let display_name = sanitize_display_name(req.display_name.as_deref(), username);
    let password_hash = hash_password(&req.password, &random_salt());
    let updated = state
        .store
        .upgrade_guest_account(&existing.player_id, username, &display_name, &password_hash)
        .await?;
    let profile = state.store.get_profile(&updated.player_id).await?;
    let rating = state.store.get_or_init_rating(&updated.player_id).await?;
    let token = state.tokens.issue(
        &updated.player_id,
        updated.username.as_deref(),
        &updated.display_name,
        false,
        DEFAULT_TOKEN_TTL_SECS,
    )?;

    Ok(Json(AuthResponse {
        token,
        account: updated,
        profile,
        rating,
    }))
}

pub async fn me(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
) -> Result<Json<MeResponse>, RuntimeError> {
    let claims = require_bearer_claims(&headers, &state.tokens)?;
    let account = state.store.get_account_by_id(&claims.sub).await?;
    let profile = state.store.get_profile(&claims.sub).await?;
    let rating = state.store.get_or_init_rating(&claims.sub).await?;
    Ok(Json(MeResponse {
        account,
        profile,
        rating,
    }))
}

pub async fn issue_ws_ticket(
    State(state): State<Arc<RuntimeAppState>>,
    headers: HeaderMap,
) -> Result<Json<WsTicketResponse>, RuntimeError> {
    let claims = require_bearer_claims(&headers, &state.tokens)?;
    let account = state.store.get_account_by_id(&claims.sub).await?;
    let ticket = state.ws_tickets.issue(&account.player_id);
    Ok(Json(WsTicketResponse {
        ticket,
        expires_in_secs: WS_TICKET_TTL_SECS,
    }))
}

/// Seeds two ready-to-play dev accounts (`dev_trainer` / `pokiwar123` and `dev_rival` / `pokiwar123`)
/// idempotently when `POKIWAR_DEV_SEED=1`, deriving rosters and shards dynamically from `catalog`.
pub async fn seed_dev_accounts(
    store: &dyn PokiwarStore,
    catalog: &ProgressionCatalog,
) -> Result<(), RuntimeError> {
    let alpha_starter = catalog.default_starter_pet_id()?.to_string();
    let bravo_starter = catalog.default_rival_pet_id(&alpha_starter)?.to_string();

    let mut ranked_pets: Vec<_> = catalog.pets.iter().collect();
    ranked_pets.sort_by(|a, b| {
        let tier_rank = |t: PetTier| match t {
            PetTier::Mega => 0u8,
            PetTier::S => 1,
            PetTier::Basic => 2,
        };
        tier_rank(a.tier)
            .cmp(&tier_rank(b.tier))
            .then_with(|| a.id.cmp(&b.id))
    });

    let build_team = |reverse_lines: bool| -> Vec<(String, u8, Option<String>)> {
        let mut ordered = ranked_pets.clone();
        if reverse_lines {
            ordered.reverse();
            ordered.sort_by(|a, b| {
                let tier_rank = |t: PetTier| match t {
                    PetTier::Mega => 0u8,
                    PetTier::S => 1,
                    PetTier::Basic => 2,
                };
                tier_rank(a.tier).cmp(&tier_rank(b.tier))
            });
        }
        ordered
            .into_iter()
            .take(5)
            .enumerate()
            .map(|(idx, pet)| {
                let level = if idx == 0 { 12 } else { 10 + ((idx as u8) % 2) };
                let card = catalog
                    .loadout_for_pet(&pet.id)
                    .ok()
                    .and_then(|l| l.ultimate_card_id.clone())
                    .or_else(|| {
                        catalog
                            .cards
                            .iter()
                            .find(|c| c.element == Some(pet.element))
                            .map(|c| c.id.clone())
                    });
                (pet.id.clone(), level, card)
            })
            .collect()
    };

    let specs = [
        (
            "dev_trainer_01",
            "dev_trainer",
            "Đấu Sĩ Pokiwar",
            alpha_starter.as_str(),
            build_team(false),
        ),
        (
            "dev_rival_01",
            "dev_rival",
            "Thần Vực Hộ Vệ",
            bravo_starter.as_str(),
            build_team(true),
        ),
    ];

    for (player_id, username, display_name, starter_pet_id, team) in specs {
        if store.get_account_by_username(username).await.is_ok() {
            continue;
        }
        let mut profile = PlayerProfile::new_account_starter(catalog, starter_pet_id)?;
        profile.owned_pets.clear();
        profile.beri = 8_000;
        profile.spirit_essence = 35;
        profile.guardian_soul = 12;
        profile.capture_orbs.tier1 = 5;
        profile.capture_orbs.tier2 = 3;
        profile.capture_orbs.tier3 = 1;
        for el in [
            Element::Metal,
            Element::Wood,
            Element::Water,
            Element::Fire,
            Element::Earth,
        ] {
            profile.element_stones.add(el, 30);
        }
        for pet in &catalog.pets {
            profile
                .pet_shards
                .entry(pet.evolution_line.clone())
                .or_insert(20);
        }

        let mut team_ids = Vec::with_capacity(team.len());
        for (pet_id, level, card) in team {
            profile.owned_pets.insert(
                pet_id.clone(),
                OwnedPet {
                    pet_id: pet_id.clone(),
                    level,
                    exp: 300,
                    equipped_card_id: card.clone(),
                    star_rank: 1,
                    equipped_runes: std::collections::BTreeMap::new(),
                },
            );
            if let Some(card_id) = card {
                profile.owned_cards.insert(
                    card_id.clone(),
                    OwnedCard {
                        card_id,
                        level: 2,
                        copies: 1,
                    },
                );
            }
            team_ids.push(pet_id);
        }
        let pvp_3v3_count = team_ids.len().min(3);
        profile.active_pet_id = team_ids.first().cloned();
        profile.squads = PlayerSquads {
            pve_pet_id: team_ids.first().cloned(),
            pvp_1v1: team_ids.first().cloned().into_iter().collect(),
            pvp_3v3: team_ids[..pvp_3v3_count].to_vec(),
            pvp_5v5_attack: team_ids.clone(),
            pvp_5v5_defense: team_ids,
        };

        let salt = *Uuid::new_v4().as_bytes();
        let account = PlayerAccount {
            player_id: player_id.to_string(),
            username: Some(username.to_string()),
            display_name: display_name.to_string(),
            password_hash: Some(hash_password("pokiwar123", &salt)),
            is_guest: false,
        };
        store.create_account_with_profile(account, profile).await?;
    }

    Ok(())
}
