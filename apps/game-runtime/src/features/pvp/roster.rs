use aetheria_pet_arena::{PvpMode, TeamBattleSession, TeamMemberSpec, TeamTurnOutput};
use pokiwar_combat_core::Side;
use pokiwar_progression::{PlayerProfile, ProgressionCatalog, SplitMix64, resolve_pet_combat_unit};
use uuid::Uuid;

use crate::{
    error::RuntimeError,
    features::pvp::protocol::{OpponentMeta, ServerWsMessage},
};

pub const fn side_index(side: Side) -> usize {
    match side {
        Side::Player => 0,
        Side::Opponent => 1,
    }
}

pub struct BroadcastParticipant<'a> {
    pub player_id: &'a str,
    pub display_name: &'a str,
    pub rating_before: i32,
    pub is_bot: bool,
}

#[allow(clippy::too_many_arguments)]
pub fn build_match_found_message(
    match_id: Uuid,
    mode: PvpMode,
    your_side: Side,
    opponent: &BroadcastParticipant<'_>,
    turn_timeout_secs: u64,
    turn_deadline_ms: u64,
    session: &TeamBattleSession,
) -> ServerWsMessage {
    ServerWsMessage::MatchFound {
        match_id,
        mode,
        your_side,
        opponent: OpponentMeta {
            player_id: opponent.player_id.to_string(),
            display_name: opponent.display_name.to_string(),
            rating: opponent.rating_before,
            is_bot: opponent.is_bot,
        },
        turn_timeout_secs,
        turn_deadline_ms,
        battle: session.build_view(your_side),
    }
}

pub fn build_turn_broadcasts(
    match_id: Uuid,
    participant_slots: [(&str, bool); 2],
    session: &TeamBattleSession,
    out: TeamTurnOutput,
    turn_deadline_ms: u64,
) -> Vec<(String, ServerWsMessage)> {
    let mut messages = Vec::with_capacity(2);
    for (idx, side) in [(0usize, Side::Player), (1usize, Side::Opponent)] {
        let (player_id, is_bot) = participant_slots[idx];
        if !is_bot {
            messages.push((
                player_id.to_string(),
                ServerWsMessage::TurnResolved {
                    match_id,
                    events: out.events.clone(),
                    switches: out.switches.clone(),
                    turn_deadline_ms,
                    battle: session.build_view(side),
                },
            ));
        }
    }
    messages
}

pub fn resolve_player_roster(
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

pub fn build_bot_roster(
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
