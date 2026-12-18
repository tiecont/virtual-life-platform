//! JSON transport for the standalone Pokiwar reducer.
#![forbid(unsafe_code)]

use pokiwar_combat_core::{
    BattleEventEnvelope, BoardImpact, CombatAction, CombatConfig, Cost, Element, MatchPhase,
    MatchState, Side, TurnResolution, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    BlueprintCatalogOverlay, CampaignsFile, CardsFile, EvolutionOutcome, LevelUpOutcome,
    LoadoutsFile, OrbOpenOutcome, PetsFile, PlayerProfile, PlayerSquads, ProgressionCatalog,
    ProgressionFile, QuestClaimOutcome, QuestStatus, RuneSetKind, SkillsFile, StageWinOutcome,
    auto_equip_best_runes, awaken_pet_star, build_pve_match_config, build_tower_match_config,
    buy_shop_item, checkin_calendar, claim_all_mail, claim_daily_checkin, claim_expedition,
    claim_mail, claim_quest, compute_account_merit, compute_pet_merit, craft_card, equip_card,
    equip_rune, evolve_pet, forge_rune, item_sources, level_up_pet, list_banners,
    list_quest_statuses, list_shop_items, list_synthesis_recipes, list_tower_floors,
    merge_blueprints_into_catalog, open_capture_orb, pull_banner, record_stage_victory,
    record_tower_victory, redeem_banner_spark, set_banner_wishlist, start_expedition,
    sweep_pve_stage, sweep_tower_daily, synthesize_material, unequip_card, unequip_rune,
    update_squads, upgrade_card, upgrade_rune, use_exp_books,
};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
struct CatalogBundleInput {
    pets_file: PetsFile,
    cards_file: CardsFile,
    skills_file: SkillsFile,
    loadouts_file: LoadoutsFile,
    campaigns_file: CampaignsFile,
    progression_file: ProgressionFile,
}

#[derive(Serialize)]
struct ProgressionMutation<T> {
    profile: PlayerProfile,
    outcome: T,
}

#[wasm_bindgen]
pub fn progression_new_starter_json(
    catalog_json: &str,
    starter_pet_id: &str,
) -> Result<String, JsError> {
    progression_new_starter(catalog_json, starter_pet_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_build_pve_match_json(
    catalog_json: &str,
    profile_json: &str,
    stage_id: &str,
    player_pet_id: &str,
) -> Result<String, JsError> {
    progression_build_pve_match(catalog_json, profile_json, stage_id, player_pet_id)
        .map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_record_victory_json(
    catalog_json: &str,
    profile_json: &str,
    stage_id: &str,
    victor_pet_id: &str,
) -> Result<String, JsError> {
    progression_record_victory(catalog_json, profile_json, stage_id, victor_pet_id)
        .map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_level_up_json(
    catalog_json: &str,
    profile_json: &str,
    pet_id: &str,
) -> Result<String, JsError> {
    progression_level_up(catalog_json, profile_json, pet_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_evolve_pet_json(
    catalog_json: &str,
    profile_json: &str,
    pet_id: &str,
) -> Result<String, JsError> {
    progression_evolve_pet(catalog_json, profile_json, pet_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_open_orb_json(
    catalog_json: &str,
    profile_json: &str,
    orb_tier: u8,
    seed: u64,
) -> Result<String, JsError> {
    progression_open_orb(catalog_json, profile_json, orb_tier, seed).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_equip_card_json(
    catalog_json: &str,
    profile_json: &str,
    pet_id: &str,
    card_id: &str,
) -> Result<String, JsError> {
    progression_equip_card(catalog_json, profile_json, pet_id, card_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_unequip_card_json(profile_json: &str, pet_id: &str) -> Result<String, JsError> {
    progression_unequip_card(profile_json, pet_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_upgrade_card_json(
    catalog_json: &str,
    profile_json: &str,
    card_id: &str,
) -> Result<String, JsError> {
    progression_upgrade_card(catalog_json, profile_json, card_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_craft_card_json(
    catalog_json: &str,
    profile_json: &str,
    card_id: &str,
) -> Result<String, JsError> {
    progression_craft_card(catalog_json, profile_json, card_id).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_update_squads_json(
    profile_json: &str,
    squads_json: &str,
) -> Result<String, JsError> {
    progression_update_squads(profile_json, squads_json).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_merge_blueprints_json(
    catalog_json: &str,
    blueprints_json: &str,
    disabled_ids_json: &str,
) -> Result<String, JsError> {
    progression_merge_blueprints(catalog_json, blueprints_json, disabled_ids_json)
        .map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_list_quests_json(
    catalog_json: &str,
    profile_json: &str,
    now_epoch_secs: f64,
) -> Result<String, JsError> {
    progression_list_quests(catalog_json, profile_json, now_epoch_secs).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_claim_quest_json(
    catalog_json: &str,
    profile_json: &str,
    quest_id: &str,
    now_epoch_secs: f64,
) -> Result<String, JsError> {
    progression_claim_quest(catalog_json, profile_json, quest_id, now_epoch_secs)
        .map_err(to_js_error)
}

#[wasm_bindgen]
pub fn start_match_json(seed: u64, config_json: Option<String>) -> Result<String, JsError> {
    start(seed, config_json.as_deref()).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn apply_action_json(
    state_json: &str,
    config_json: Option<String>,
    action_json: &str,
) -> Result<String, JsError> {
    act(state_json, config_json.as_deref(), action_json).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn choose_ai_action_json(
    state_json: &str,
    config_json: Option<String>,
) -> Result<String, JsError> {
    ai(state_json, config_json.as_deref()).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn preview_board_impact_json(
    state_json: &str,
    impact_json: &str,
    actor_side: &str,
) -> Result<String, JsError> {
    preview_board_impact(state_json, impact_json, actor_side).map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_commercial_query_json(
    catalog_json: &str,
    profile_json: &str,
    query_json: &str,
    now_epoch_secs: f64,
) -> Result<String, JsError> {
    progression_commercial_query(catalog_json, profile_json, query_json, now_epoch_secs)
        .map_err(to_js_error)
}

#[wasm_bindgen]
pub fn progression_commercial_mutate_json(
    catalog_json: &str,
    profile_json: &str,
    action_json: &str,
    seed: u64,
    now_epoch_secs: f64,
) -> Result<String, JsError> {
    progression_commercial_mutate(
        catalog_json,
        profile_json,
        action_json,
        seed,
        now_epoch_secs,
    )
    .map_err(to_js_error)
}

type JsonResult<T> = Result<T, Box<dyn std::error::Error>>;

fn to_js_error(error: Box<dyn std::error::Error>) -> JsError {
    JsError::new(&error.to_string())
}

fn config(input: Option<&str>) -> JsonResult<CombatConfig> {
    match input {
        Some(json) => decode(json),
        None => Ok(CombatConfig::phase1_fixture()),
    }
}

fn decode<'a, T: Deserialize<'a>>(json: &'a str) -> JsonResult<T> {
    Ok(serde_json::from_str(json)?)
}

fn start(seed: u64, config_json: Option<&str>) -> JsonResult<String> {
    let config = config(config_json)?;
    encode(start_match(seed, &config)?, &config)
}

/// Rehearse a legal move on a fresh, disposable match. No progression or
/// network action is exposed, and automatic rage remains enabled.
#[wasm_bindgen]
pub fn rehearse_json(seed: u64, config_json: &str, cue: &str) -> Result<String, JsError> {
    rehearse(seed, config_json, cue).map_err(to_js_error)
}

fn rehearse(seed: u64, config_json: &str, cue: &str) -> JsonResult<String> {
    use pokiwar_combat_core::{BattleEvent, PetActionKind};
    let mut config = config(Some(config_json))?;
    let actor = Side::Player;
    config.first_actor_override = Some(actor);
    let mut opening = start_match(seed, &config)?.next_state;
    let pet = &mut opening.pets[0];
    match cue {
        "card_cast" => {
            let cost = config
                .side_ultimate_cards
                .as_ref()
                .and_then(|pair| pair[0].as_ref())
                .ok_or("Missing ultimate")?
                .cost;
            pet.mana = cost.mana;
            pet.rage = cost.rage;
            pet.elemental_charge = cost.elemental_charge;
        }
        "rage_skill" => pet.rage = pet.stats.max_rage,
        "sword_strike" | "elemental_cast" => {}
        _ => return Err("Unsupported rehearsal".into()),
    }
    let result = if cue == "card_cast" {
        let mut r1 = apply_action(
            &opening,
            &config,
            CombatAction::UseCard {
                actor,
                slot_index: 0,
                target_cell: None,
            },
        )?;
        // For Domain Rule Ultimates (InnerQiStance / RunicGemBounty / AstralSeal), chain a
        // rehearsal swap that completes the Inner-Qi threshold so Studio Preview showcases
        // BOTH rule activation AND the full screen-shaking Cataclysmic Finisher!
        let fired_card_attack = r1.events.iter().any(|item| {
            matches!(
                item.event,
                BattleEvent::PetActionStarted {
                    action_kind: PetActionKind::CardCast,
                    ..
                }
            )
        });
        if !fired_card_attack && r1.next_state.pets[0].active_domain.is_some() {
            let mut primed = r1.next_state.clone();
            if let Some(domain) = primed.pets[0].active_domain.as_mut() {
                domain.stacks = domain.max_stacks.saturating_sub(1);
            }
            // Pick a legal swap that triggers the active domain (preferring a favored gem match).
            let mut follow_up: Option<TurnResolution> = None;
            for (from, to) in primed.board.legal_moves() {
                if let Ok(turn) =
                    apply_action(&primed, &config, CombatAction::Swap { actor, from, to })
                {
                    let unleashed = turn.events.iter().any(|item| {
                        matches!(item.event, BattleEvent::DomainFinisherUnleashed { .. })
                    });
                    if unleashed {
                        follow_up = Some(turn);
                        break;
                    }
                    if follow_up.is_none() {
                        follow_up = Some(turn);
                    }
                }
            }
            if let Some(r2) = follow_up {
                let mut merged = r1.events;
                let group_offset = merged.last().map_or(0, |e| e.group);
                for mut env in r2.events {
                    env.seq = merged.len() as u32;
                    env.group = group_offset.saturating_add(env.group);
                    merged.push(env);
                }
                r1 = TurnResolution {
                    next_state: r2.next_state,
                    events: merged,
                    state_hash: r2.state_hash,
                };
            }
        }
        r1
    } else {
        // Pick the shortest real cascade containing this action. Keep the
        // original RNG and all events so secondary effects remain visible.
        let mut best: Option<TurnResolution> = None;
        for (from, to) in opening.board.legal_moves() {
            let turn = apply_action(&opening, &config, CombatAction::Swap { actor, from, to })?;
            if turn.events.iter().any(|item| match &item.event {
                BattleEvent::PetActionStarted {
                    action_kind: PetActionKind::SwordStrike,
                    ..
                } => cue == "sword_strike",
                BattleEvent::PetActionStarted {
                    action_kind: PetActionKind::ElementalCast,
                    ..
                } => cue == "elemental_cast",
                BattleEvent::RageSkillTriggered { .. } => cue == "rage_skill",
                _ => false,
            }) && best
                .as_ref()
                .is_none_or(|b| b.events.len() > turn.events.len())
            {
                best = Some(turn);
            }
        }
        best.ok_or("No matching move for this seed")?
    };
    Ok(format!(
        r#"{{"before":{},"result":{}}}"#,
        serde_json::to_string(&opening)?,
        encode(result, &config)?
    ))
}

#[test]
fn rehearsal_uses_a_real_seeded_turn() {
    let json = serde_json::to_string(&CombatConfig::phase1_fixture()).unwrap();
    let value = (0..10)
        .find_map(|seed| rehearse(seed, &json, "sword_strike").ok())
        .unwrap();
    let parsed: serde_json::Value = serde_json::from_str(&value).unwrap();
    let after: MatchState = decode(parsed["result"]["state_json"].as_str().unwrap()).unwrap();
    let before: MatchState = serde_json::from_value(parsed["before"].clone()).unwrap();
    assert!(after.pets[1].hp < before.pets[1].hp || after.pets[1].shield < before.pets[1].shield);
    assert!(rehearse(1, &json, "card_cast").is_err());
    assert!(rehearse(1, &json, "unknown").is_err());
}

fn act(state_json: &str, config_json: Option<&str>, action_json: &str) -> JsonResult<String> {
    let config = config(config_json)?;
    encode(
        apply_action(&decode(state_json)?, &config, decode(action_json)?)?,
        &config,
    )
}

fn ai(state_json: &str, config_json: Option<&str>) -> JsonResult<String> {
    let state = decode(state_json)?;
    Ok(serde_json::to_string(&choose_ai_action(
        &state,
        &config(config_json)?,
    ))?)
}

fn decode_catalog(catalog_json: &str) -> JsonResult<ProgressionCatalog> {
    let bundle: CatalogBundleInput = decode(catalog_json)?;
    Ok(ProgressionCatalog::from_parts(
        bundle.pets_file,
        bundle.cards_file,
        bundle.skills_file,
        bundle.loadouts_file,
        bundle.campaigns_file,
        bundle.progression_file,
    )?)
}

fn progression_new_starter(catalog_json: &str, starter_pet_id: &str) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let profile = PlayerProfile::new_starter(&catalog, starter_pet_id)?;
    Ok(serde_json::to_string(&profile)?)
}

fn progression_merge_blueprints(
    catalog_json: &str,
    blueprints_json: &str,
    disabled_ids_json: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let released_blueprints: Vec<serde_json::Value> = if blueprints_json.trim().is_empty() {
        Vec::new()
    } else {
        decode(blueprints_json)?
    };
    let disabled_pet_ids: Vec<String> = if disabled_ids_json.trim().is_empty() {
        Vec::new()
    } else {
        decode(disabled_ids_json)?
    };
    let overlay = BlueprintCatalogOverlay {
        released_blueprints,
        disabled_pet_ids,
    };
    let merged = merge_blueprints_into_catalog(&catalog, &overlay)?;
    Ok(serde_json::to_string(&merged.to_live_bundle(0))?)
}

fn progression_build_pve_match(
    catalog_json: &str,
    profile_json: &str,
    stage_id: &str,
    player_pet_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let profile: PlayerProfile = decode(profile_json)?;
    let config = build_pve_match_config(&catalog, &profile, stage_id, player_pet_id)?;
    Ok(serde_json::to_string(&config)?)
}

fn progression_record_victory(
    catalog_json: &str,
    profile_json: &str,
    stage_id: &str,
    victor_pet_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome: StageWinOutcome =
        record_stage_victory(&catalog, &mut profile, stage_id, victor_pet_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_level_up(
    catalog_json: &str,
    profile_json: &str,
    pet_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome: LevelUpOutcome = level_up_pet(&catalog, &mut profile, pet_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_evolve_pet(
    catalog_json: &str,
    profile_json: &str,
    pet_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome: EvolutionOutcome = evolve_pet(&catalog, &mut profile, pet_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_open_orb(
    catalog_json: &str,
    profile_json: &str,
    orb_tier: u8,
    seed: u64,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome: OrbOpenOutcome = open_capture_orb(&catalog, &mut profile, orb_tier, seed)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_equip_card(
    catalog_json: &str,
    profile_json: &str,
    pet_id: &str,
    card_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome = equip_card(&catalog, &mut profile, pet_id, card_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_unequip_card(profile_json: &str, pet_id: &str) -> JsonResult<String> {
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome = unequip_card(&mut profile, pet_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_upgrade_card(
    catalog_json: &str,
    profile_json: &str,
    card_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome = upgrade_card(&catalog, &mut profile, card_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_craft_card(
    catalog_json: &str,
    profile_json: &str,
    card_id: &str,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let outcome = craft_card(&catalog, &mut profile, card_id)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn progression_update_squads(profile_json: &str, squads_json: &str) -> JsonResult<String> {
    let mut profile: PlayerProfile = decode(profile_json)?;
    let squads: PlayerSquads = decode(squads_json)?;
    let outcome = update_squads(&mut profile, squads)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

#[derive(Serialize)]
struct QuestListPayload {
    server_time_epoch: u64,
    quests: Vec<QuestStatus>,
}

fn sanitize_epoch_secs(now_epoch_secs: f64) -> u64 {
    if now_epoch_secs.is_finite() && now_epoch_secs > 0.0 {
        now_epoch_secs as u64
    } else {
        0
    }
}

fn progression_list_quests(
    catalog_json: &str,
    profile_json: &str,
    now_epoch_secs: f64,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let profile: PlayerProfile = decode(profile_json)?;
    let epoch = sanitize_epoch_secs(now_epoch_secs);
    let quests = list_quest_statuses(&catalog, &profile, epoch);
    Ok(serde_json::to_string(&QuestListPayload {
        server_time_epoch: epoch,
        quests,
    })?)
}

fn progression_claim_quest(
    catalog_json: &str,
    profile_json: &str,
    quest_id: &str,
    now_epoch_secs: f64,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let epoch = sanitize_epoch_secs(now_epoch_secs);
    let outcome: QuestClaimOutcome = claim_quest(&catalog, &mut profile, quest_id, epoch)?;
    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

fn preview_board_impact(
    state_json: &str,
    impact_json: &str,
    actor_side: &str,
) -> JsonResult<String> {
    let state: MatchState = decode(state_json)?;
    let impact: BoardImpact = decode(impact_json)?;
    let side = match actor_side {
        "opponent" => Side::Opponent,
        _ => Side::Player,
    };
    let (anchor, cells) = state.board.preview_impact_cells(impact, side);
    Ok(serde_json::to_string(&serde_json::json!({
        "anchor": anchor,
        "cells": cells,
    }))?)
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum CommercialQuery {
    Banners,
    ShopItems,
    SynthesisRecipes,
    ItemSources {
        resource_key: String,
        #[serde(default)]
        deficit: u64,
    },
    TowerFloors {
        tower_id: String,
    },
    AccountMerit,
    PetMerit {
        pet_id: String,
    },
    CheckinCalendar,
}

fn progression_commercial_query(
    catalog_json: &str,
    profile_json: &str,
    query_json: &str,
    now_epoch_secs: f64,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let profile: PlayerProfile = decode(profile_json)?;
    let query: CommercialQuery = decode(query_json)?;
    let epoch = sanitize_epoch_secs(now_epoch_secs);
    let value = match query {
        CommercialQuery::Banners => serde_json::to_value(list_banners(&catalog, &profile, epoch))?,
        CommercialQuery::ShopItems => serde_json::to_value(list_shop_items(&profile, epoch))?,
        CommercialQuery::SynthesisRecipes => serde_json::to_value(list_synthesis_recipes())?,
        CommercialQuery::ItemSources {
            resource_key,
            deficit,
        } => serde_json::to_value(item_sources(
            &catalog,
            &profile,
            &resource_key,
            deficit,
            epoch,
        ))?,
        CommercialQuery::TowerFloors { tower_id } => {
            serde_json::to_value(list_tower_floors(&catalog, &profile, &tower_id)?)?
        }
        CommercialQuery::AccountMerit => {
            serde_json::to_value(compute_account_merit(&catalog, &profile))?
        }
        CommercialQuery::PetMerit { pet_id } => {
            serde_json::to_value(compute_pet_merit(&catalog, &profile, &pet_id)?)?
        }
        CommercialQuery::CheckinCalendar => serde_json::to_value(checkin_calendar())?,
    };
    Ok(serde_json::to_string(&value)?)
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum CommercialAction {
    PullBanner {
        banner_id: String,
        count: u8,
    },
    SetWishlist {
        banner_id: String,
        pet_ids: Vec<String>,
    },
    RedeemSpark {
        banner_id: String,
        pet_id: Option<String>,
    },
    BuyShopItem {
        item_id: String,
        quantity: u32,
    },
    SynthesizeMaterial {
        recipe_id: String,
        quantity: u32,
    },
    UseExpBooks {
        pet_id: String,
        target_levels: u8,
    },
    AwakenPetStar {
        pet_id: String,
    },
    ForgeRune {
        set: RuneSetKind,
        slot: u8,
    },
    UpgradeRune {
        rune_uid: String,
    },
    EquipRune {
        pet_id: String,
        rune_uid: String,
    },
    UnequipRune {
        pet_id: String,
        slot: u8,
    },
    AutoEquipRunes {
        pet_id: String,
    },
    SweepPveStage {
        stage_id: String,
        pet_id: String,
        count: u8,
    },
    BuildTowerMatch {
        tower_id: String,
        floor: u16,
        player_pet_id: String,
    },
    RecordTowerVictory {
        tower_id: String,
        floor: u16,
    },
    SweepTowerDaily,
    ClaimCheckin,
    StartExpedition {
        slot_id: String,
        pet_ids: Vec<String>,
        element: Element,
    },
    ClaimExpedition {
        slot_id: String,
    },
    ClaimMail {
        mail_id: String,
    },
    ClaimAllMail,
}

fn progression_commercial_mutate(
    catalog_json: &str,
    profile_json: &str,
    action_json: &str,
    seed: u64,
    now_epoch_secs: f64,
) -> JsonResult<String> {
    let catalog = decode_catalog(catalog_json)?;
    let mut profile: PlayerProfile = decode(profile_json)?;
    let action: CommercialAction = decode(action_json)?;
    let epoch = sanitize_epoch_secs(now_epoch_secs);

    let outcome =
        match action {
            CommercialAction::PullBanner { banner_id, count } => serde_json::to_value(
                pull_banner(&catalog, &mut profile, &banner_id, count, seed, epoch)?,
            )?,
            CommercialAction::SetWishlist { banner_id, pet_ids } => serde_json::to_value(
                set_banner_wishlist(&catalog, &mut profile, &banner_id, pet_ids, epoch)?,
            )?,
            CommercialAction::RedeemSpark { banner_id, pet_id } => serde_json::to_value(
                redeem_banner_spark(&catalog, &mut profile, &banner_id, pet_id.as_deref(), epoch)?,
            )?,
            CommercialAction::BuyShopItem { item_id, quantity } => {
                serde_json::to_value(buy_shop_item(&mut profile, &item_id, quantity, epoch)?)?
            }
            CommercialAction::SynthesizeMaterial {
                recipe_id,
                quantity,
            } => serde_json::to_value(synthesize_material(&mut profile, &recipe_id, quantity)?)?,
            CommercialAction::UseExpBooks {
                pet_id,
                target_levels,
            } => serde_json::to_value(use_exp_books(
                &catalog,
                &mut profile,
                &pet_id,
                target_levels,
                epoch,
            )?)?,
            CommercialAction::AwakenPetStar { pet_id } => {
                serde_json::to_value(awaken_pet_star(&catalog, &mut profile, &pet_id)?)?
            }
            CommercialAction::ForgeRune { set, slot } => {
                serde_json::to_value(forge_rune(&mut profile, set, slot, seed)?)?
            }
            CommercialAction::UpgradeRune { rune_uid } => {
                serde_json::to_value(upgrade_rune(&mut profile, &rune_uid)?)?
            }
            CommercialAction::EquipRune { pet_id, rune_uid } => {
                serde_json::to_value(equip_rune(&mut profile, &pet_id, &rune_uid)?)?
            }
            CommercialAction::UnequipRune { pet_id, slot } => {
                serde_json::to_value(unequip_rune(&mut profile, &pet_id, slot)?)?
            }
            CommercialAction::AutoEquipRunes { pet_id } => {
                serde_json::to_value(auto_equip_best_runes(&mut profile, &pet_id)?)?
            }
            CommercialAction::SweepPveStage {
                stage_id,
                pet_id,
                count,
            } => serde_json::to_value(sweep_pve_stage(
                &catalog,
                &mut profile,
                &stage_id,
                &pet_id,
                count,
                epoch,
            )?)?,
            CommercialAction::BuildTowerMatch {
                tower_id,
                floor,
                player_pet_id,
            } => {
                let (cfg, suppression, floor_view) =
                    build_tower_match_config(&catalog, &profile, &tower_id, floor, &player_pet_id)?;
                serde_json::json!({
                    "combat_config": cfg,
                    "suppression": suppression,
                    "floor": floor_view,
                })
            }
            CommercialAction::RecordTowerVictory { tower_id, floor } => serde_json::to_value(
                record_tower_victory(&catalog, &mut profile, &tower_id, floor, seed)?,
            )?,
            CommercialAction::SweepTowerDaily => {
                serde_json::to_value(sweep_tower_daily(&mut profile, epoch)?)?
            }
            CommercialAction::ClaimCheckin => {
                serde_json::to_value(claim_daily_checkin(&mut profile, epoch)?)?
            }
            CommercialAction::StartExpedition {
                slot_id,
                pet_ids,
                element,
            } => serde_json::to_value(start_expedition(
                &mut profile,
                &slot_id,
                pet_ids,
                element,
                epoch,
            )?)?,
            CommercialAction::ClaimExpedition { slot_id } => {
                serde_json::to_value(claim_expedition(&mut profile, &slot_id, epoch)?)?
            }
            CommercialAction::ClaimMail { mail_id } => {
                serde_json::to_value(claim_mail(&mut profile, &mail_id)?)?
            }
            CommercialAction::ClaimAllMail => serde_json::to_value(claim_all_mail(&mut profile))?,
        };

    Ok(serde_json::to_string(&ProgressionMutation {
        profile,
        outcome,
    })?)
}

#[derive(Serialize)]
struct BrowserResolution {
    // The browser can read this JSON for presentation and return these exact bytes
    // for the next call. JavaScript Number cannot represent the RNG cursor or hash.
    state_json: String,
    state_hash: String,
    events: Vec<BattleEventEnvelope>,
    cards: Vec<CardView>,
    rage_skill: Option<RageSkillView>,
    passives: [Option<PassiveView>; 2],
}

#[derive(Serialize)]
struct CardView {
    id: String,
    name: String,
    cost: Cost,
    cooldown_remaining: u8,
    available: bool,
}

#[derive(Serialize)]
struct RageSkillView {
    id: String,
    name: String,
    description: String,
    rage_cost: u16,
    available: bool,
}

#[derive(Serialize)]
struct PassiveView {
    id: String,
    name: String,
    description: String,
}

fn encode(resolution: TurnResolution, config: &CombatConfig) -> JsonResult<String> {
    let state = &resolution.next_state;
    let cards = (0..config.card_slot_count(Side::Player))
        .filter_map(|slot| card_view(state, config, slot))
        .collect();
    let rage_skill = config.rage_skill_for(Side::Player).map(|skill| {
        let action = CombatAction::UseRageSkill {
            actor: Side::Player,
        };
        RageSkillView {
            id: skill.id.clone(),
            name: skill.name.clone(),
            description: skill.description.clone(),
            rage_cost: skill.rage_cost,
            available: state.phase == MatchPhase::Playing
                && state.active_side == Side::Player
                && apply_action(state, config, action).is_ok(),
        }
    });
    let passives = [Side::Player, Side::Opponent].map(|side| {
        config.passive_for(side).map(|passive| PassiveView {
            id: passive.id.clone(),
            name: passive.name.clone(),
            description: passive.description.clone(),
        })
    });
    Ok(serde_json::to_string(&BrowserResolution {
        state_json: serde_json::to_string(state)?,
        state_hash: resolution.state_hash.to_string(),
        events: resolution.events,
        cards,
        rage_skill,
        passives,
    })?)
}

fn card_view(state: &MatchState, config: &CombatConfig, slot: usize) -> Option<CardView> {
    let actor = state.active_side;
    let (id, name, cost) = if let Some(ultimates) = &config.side_ultimate_cards {
        if slot != 0 {
            return None;
        }
        let card = ultimates[Side::Player as usize].as_ref()?;
        (card.id.clone(), card.name.clone(), card.cost)
    } else if let Some(loadouts) = &config.side_loadouts {
        let card = loadouts[Side::Player as usize].get(slot)?;
        (card.id.clone(), card.name.clone(), card.cost)
    } else {
        let card = config.cards.get(slot)?;
        let (id, name) = card.effect.identity();
        (id.to_owned(), name.to_owned(), card.cost)
    };
    let action = CombatAction::UseCard {
        actor: Side::Player,
        slot_index: slot as u8,
        target_cell: None,
    };
    Some(CardView {
        id,
        name,
        cost,
        cooldown_remaining: state.pets[0].cards[slot].cooldown_remaining,
        // The pure reducer owns legality. The probe cannot mutate state or emit
        // events into the match; the returned resolution is discarded.
        available: state.phase == MatchPhase::Playing
            && actor == Side::Player
            && apply_action(state, config, action).is_ok(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_round_trip_matches_native_replay_at_full_u64_precision() {
        let config = CombatConfig::phase1_fixture();
        let native = start_match(u64::MAX, &config).unwrap();
        let opened: serde_json::Value = decode(&start(u64::MAX, None).unwrap()).unwrap();
        let state = opened["state_json"].as_str().unwrap();
        assert_eq!(decode::<MatchState>(state).unwrap(), native.next_state);
        assert_eq!(opened["state_hash"], native.state_hash.to_string());
        let chosen = ai(state, None).unwrap();
        let expected = apply_action(&native.next_state, &config, decode(&chosen).unwrap()).unwrap();
        let next: serde_json::Value = decode(&act(state, None, &chosen).unwrap()).unwrap();
        assert_eq!(
            decode::<MatchState>(next["state_json"].as_str().unwrap()).unwrap(),
            expected.next_state
        );
        assert_eq!(next["state_hash"], expected.state_hash.to_string());
        assert_eq!(
            next["events"],
            serde_json::to_value(expected.events).unwrap()
        );
    }

    #[test]
    fn bridge_accepts_configuration_and_surfaces_errors() {
        let mut custom = CombatConfig::phase1_fixture();
        custom.pets[0].max_hp = 900;
        let encoded = serde_json::to_string(&custom).unwrap();
        let opened: serde_json::Value = decode(&start(1, Some(&encoded)).unwrap()).unwrap();
        let state = opened["state_json"].as_str().unwrap();
        assert_eq!(decode::<MatchState>(state).unwrap().pets[0].hp, 900);
        assert!(
            act(
                state,
                Some(&encoded),
                r#"{"type":"use_card","actor":"player","slot_index":0}"#
            )
            .is_err()
        );
        assert!(start(1, Some("{}")).is_err());
    }

    #[test]
    fn bridge_supports_side_loadouts_and_second_actor_bonus() {
        use pokiwar_combat_core::{Element, LoadoutCard, LoadoutCardEffect};
        let mut custom = CombatConfig::phase1_fixture();
        custom.pets[0].id = "fire_hac_viem_dao_01".into();
        custom.pets[0].name = "Kuroba".into();
        custom.pets[0].element = Element::Metal;
        custom.second_actor_bonus_mana = 20;
        custom.second_actor_bonus_shield = 110;
        let card = |id: &str, name: &str, effect| LoadoutCard {
            owner_pet_id: None,
            id: id.into(),
            name: name.into(),
            cost: Cost {
                mana: 20,
                rage: 0,
                elemental_charge: 0,
            },
            cooldown: 2,
            ends_turn: true,
            effect,
            board_impact: None,
            ultimate_rule: None,
            cinema_style: None,
            atk_scale_pm: None,
            armor_pierce_pm: None,
            heal_max_hp_pm: None,
            bypass_shield: None,
        };
        let player_cards = [
            card(
                "iron_edge",
                "Kim Phong Sắc Kiếm",
                LoadoutCardEffect::PowerStrike {
                    base: 195,
                    self_status: None,
                    target_status: None,
                },
            ),
            card(
                "aegis_ward",
                "Hộ Thuẫn Linh Giáp",
                LoadoutCardEffect::ResourceDrain {
                    mana_limit: 10,
                    rage_limit: 10,
                    transfer_pm: 500,
                },
            ),
            card(
                "siphon_fang",
                "Hấp Tinh Đoạt Nộ",
                LoadoutCardEffect::ResourceDrain {
                    mana_limit: 25,
                    rage_limit: 25,
                    transfer_pm: 500,
                },
            ),
            card(
                "prism_shift",
                "Chuyển Hóa Ngũ Hành",
                LoadoutCardEffect::ResourceDrain {
                    mana_limit: 5,
                    rage_limit: 5,
                    transfer_pm: 500,
                },
            ),
        ];
        custom.side_loadouts = Some([player_cards.clone(), player_cards]);
        let encoded = serde_json::to_string(&custom).unwrap();
        let opened: serde_json::Value = decode(&start(7, Some(&encoded)).unwrap()).unwrap();
        assert_eq!(opened["cards"][0]["id"], "iron_edge");
        assert_eq!(opened["cards"][0]["name"], "Kim Phong Sắc Kiếm");
        let parsed = decode::<MatchState>(opened["state_json"].as_str().unwrap()).unwrap();
        assert_eq!(parsed.pets[1].mana, 20);
        assert_eq!(parsed.pets[1].shield, 110);
    }

    #[test]
    fn progression_bridge_runs_full_pve_loop_and_surfaces_errors() {
        use std::{fs, path::Path};

        let data_dir =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/pokiwar-catalog/data");
        let read = |name: &str| fs::read_to_string(data_dir.join(name)).unwrap();
        let catalog_json = serde_json::json!({
            "pets_file": serde_json::from_str::<serde_json::Value>(&read("pets.json")).unwrap(),
            "cards_file": serde_json::from_str::<serde_json::Value>(&read("cards.json")).unwrap(),
            "skills_file": serde_json::from_str::<serde_json::Value>(&read("skills.json")).unwrap(),
            "loadouts_file": serde_json::from_str::<serde_json::Value>(&read("loadouts.json")).unwrap(),
            "campaigns_file": serde_json::from_str::<serde_json::Value>(&read("campaigns.json")).unwrap(),
            "progression_file": serde_json::from_str::<serde_json::Value>(&read("progression.json")).unwrap(),
        })
        .to_string();

        let profile_json = progression_new_starter(&catalog_json, "fire_hac_viem_dao_01").unwrap();
        // Locked stage r1_s2 must error cleanly.
        assert!(
            progression_build_pve_match(
                &catalog_json,
                &profile_json,
                "r1_s2",
                "fire_hac_viem_dao_01"
            )
            .is_err()
        );

        let match_config_json = progression_build_pve_match(
            &catalog_json,
            &profile_json,
            "r1_s1",
            "fire_hac_viem_dao_01",
        )
        .unwrap();
        let opened: serde_json::Value =
            decode(&start(42, Some(&match_config_json)).unwrap()).unwrap();
        assert!(opened["state_hash"].as_str().is_some());
        // Basic Pet Kuroba has 0 Ultimate Cards, 1 Rage Skill, and 2 Passives on board.
        assert_eq!(opened["cards"].as_array().unwrap().len(), 0);
        assert_eq!(opened["rage_skill"]["id"], "hac_viem_rage_01");
        assert_eq!(opened["passives"][0]["id"], "hac_viem_passive_01");
        assert_eq!(opened["passives"][1]["id"], "thach_long_passive_01");

        // Verify Sub-S Form 2 pet (Rank B) has 0 Ultimate Cards (SOP v3.4 Ultimate Unlock Gate),
        // while Rank S pet (water_tidecrest_01) exposes 1 Ultimate Card + Rage Skill + Passive.
        let mut s_profile: PlayerProfile = decode(&profile_json).unwrap();
        s_profile.owned_pets.insert(
            "fire_hac_viem_dao_02".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "fire_hac_viem_dao_02".into(),
                level: 10,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        s_profile.owned_pets.insert(
            "water_tidecrest_01".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "water_tidecrest_01".into(),
                level: 10,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        let sub_s_match_json = progression_build_pve_match(
            &catalog_json,
            &serde_json::to_string(&s_profile).unwrap(),
            "r1_s1",
            "fire_hac_viem_dao_02",
        )
        .unwrap();
        let sub_s_opened: serde_json::Value =
            decode(&start(42, Some(&sub_s_match_json)).unwrap()).unwrap();
        assert_eq!(sub_s_opened["cards"].as_array().unwrap().len(), 0);
        assert_eq!(sub_s_opened["rage_skill"]["id"], "hac_viem_rage_02");

        let s_match_json = progression_build_pve_match(
            &catalog_json,
            &serde_json::to_string(&s_profile).unwrap(),
            "r1_s1",
            "water_tidecrest_01",
        )
        .unwrap();
        let s_opened: serde_json::Value = decode(&start(42, Some(&s_match_json)).unwrap()).unwrap();
        assert_eq!(s_opened["cards"].as_array().unwrap().len(), 1);
        assert_eq!(s_opened["cards"][0]["id"], "tide_ripple_guard");
        assert_eq!(s_opened["rage_skill"]["id"], "tidecrest_rage_01");

        // Clear r1_s1 three times to earn Beri, EXP, tier-1 orbs, and unlock earth_thach_long_01.
        let mut current_profile = profile_json;
        for _ in 0..3 {
            let win_raw = progression_record_victory(
                &catalog_json,
                &current_profile,
                "r1_s1",
                "fire_hac_viem_dao_01",
            )
            .unwrap();
            let parsed: serde_json::Value = decode(&win_raw).unwrap();
            current_profile = serde_json::to_string(&parsed["profile"]).unwrap();
        }
        let after_wins: PlayerProfile = decode(&current_profile).unwrap();
        assert!(after_wins.owned_pets.contains_key("earth_thach_long_01"));
        assert_eq!(after_wins.capture_orbs.tier1, 3);

        // Level up fire_hac_viem_dao_01 (needs 100 EXP & 120 Beri; 3 wins gave 135 EXP & 360 Beri).
        let leveled_raw =
            progression_level_up(&catalog_json, &current_profile, "fire_hac_viem_dao_01").unwrap();
        let leveled_val: serde_json::Value = decode(&leveled_raw).unwrap();
        assert_eq!(leveled_val["outcome"]["new_level"], 2);
        current_profile = serde_json::to_string(&leveled_val["profile"]).unwrap();

        // Open a tier-1 Capture Orb deterministically.
        let orb_raw = progression_open_orb(&catalog_json, &current_profile, 1, 2026).unwrap();
        let orb_val: serde_json::Value = decode(&orb_raw).unwrap();
        assert_eq!(orb_val["outcome"]["orb_tier"], 1);
        assert_eq!(orb_val["profile"]["capture_orbs"]["tier1"], 2);

        // Cannot evolve at Lv 2 (min Lv 10).
        assert!(
            progression_evolve_pet(&catalog_json, &current_profile, "fire_hac_viem_dao_01")
                .is_err()
        );

        // Single-source SOP v3.4 blueprint synthesis inside WASM cleanly expands +3 pets and +3 S+ cards while skipping 1-form drafts.
        let blueprints_json = serde_json::json!([
            {
                "schema_version": "3.4.0",
                "pet": {
                    "id": "metal_aegis_01",
                    "name": "Ferron",
                    "element": "metal",
                    "rank": "S",
                    "form": 1,
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_agile", "rank": "S", "form": 1 },
                    "evolution": { "next_pet_id": "metal_aegis_02", "min_level": 10 },
                    "base_stats": { "hp": 1480, "atk": 76, "def": 50, "speed": 108, "max_shield": 530 }
                },
                "choreography": { "motion_rig": "grounded_agile", "normal_attack": { "impact_vfx": "vfx_metal_01" } },
                "skill_cards": [{ "id": "ferron_ult_01", "name": "Ferron Edge", "cost": { "mana": 36, "rage": 0, "elemental_charge": 10 }, "cooldown_turns": 3, "description": "S Form 1 Ultimate" }]
            },
            {
                "schema_version": "3.4.0",
                "pet": {
                    "id": "metal_aegis_02",
                    "name": "Aegiron",
                    "element": "metal",
                    "rank": "S",
                    "form": 2,
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_agile", "rank": "S", "form": 2 },
                    "evolution": { "next_pet_id": "metal_aegis_03", "min_level": 20 },
                    "base_stats": { "hp": 1730, "atk": 88, "def": 58, "speed": 116, "max_shield": 620 }
                },
                "choreography": { "motion_rig": "grounded_agile", "normal_attack": { "impact_vfx": "vfx_metal_02" } },
                "skill_cards": [{ "id": "aegis_steel_flash", "name": "Steel Flash", "cost": { "mana": 38, "rage": 0, "elemental_charge": 10 }, "cooldown_turns": 3, "description": "S Form 2 Ultimate" }]
            },
            {
                "schema_version": "3.4.0",
                "pet": {
                    "id": "metal_aegis_03",
                    "name": "Chronometal",
                    "element": "metal",
                    "rank": "S",
                    "form": 3,
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_heavy", "rank": "S", "form": 3 },
                    "evolution": null,
                    "base_stats": { "hp": 2010, "atk": 102, "def": 67, "speed": 124, "max_shield": 715 }
                },
                "choreography": { "motion_rig": "grounded_heavy", "normal_attack": { "impact_vfx": "vfx_metal_03" } },
                "skill_cards": [{ "id": "chrono_blade_storm", "name": "Chrono Storm", "cost": { "mana": 40, "rage": 0, "elemental_charge": 12 }, "cooldown_turns": 3, "description": "S Form 3 Ultimate" }]
            },
            {
                "schema_version": "3.4.0",
                "pet": {
                    "id": "water_draft_01",
                    "name": "Drafty",
                    "element": "water",
                    "rank": "C",
                    "form": 1,
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_small", "rank": "C", "form": 1 },
                    "evolution": null,
                    "base_stats": { "hp": 1020, "atk": 52, "def": 33 }
                }
            }
        ])
        .to_string();
        let base_val: serde_json::Value = serde_json::from_str(&catalog_json).unwrap();
        let base_pets_len = base_val["pets_file"]["pets"].as_array().unwrap().len();
        let base_cards_len = base_val["cards_file"]["cards"].as_array().unwrap().len();
        let merged_json =
            progression_merge_blueprints(&catalog_json, &blueprints_json, "[]").unwrap();
        let merged_val: serde_json::Value = decode(&merged_json).unwrap();
        assert_eq!(
            merged_val["pets_file"]["pets"].as_array().unwrap().len(),
            base_pets_len + 3
        );
        assert_eq!(
            merged_val["cards_file"]["cards"].as_array().unwrap().len(),
            base_cards_len + 3
        );

        // Verify WASM quest listing & claiming on unlocked 3-pet profile.
        let mut q_profile = PlayerProfile::new_starter(
            &decode_catalog(&catalog_json).unwrap(),
            "fire_hac_viem_dao_01",
        )
        .unwrap();
        q_profile.owned_pets.insert(
            "earth_thach_long_01".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "earth_thach_long_01".into(),
                level: 1,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        q_profile.owned_pets.insert(
            "fire_hac_viem_dao_02".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "fire_hac_viem_dao_02".into(),
                level: 10,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        let q_list_raw = progression_list_quests(
            &catalog_json,
            &serde_json::to_string(&q_profile).unwrap(),
            1_765_000_000.0,
        )
        .unwrap();
        let q_list: serde_json::Value = decode(&q_list_raw).unwrap();
        assert_eq!(q_list["quests"].as_array().unwrap().len(), 16);
        let q_claimed_raw = progression_claim_quest(
            &catalog_json,
            &serde_json::to_string(&q_profile).unwrap(),
            "ach_collect_3_pets",
            1_765_000_000.0,
        )
        .unwrap();
        let q_claimed: serde_json::Value = decode(&q_claimed_raw).unwrap();
        assert_eq!(q_claimed["outcome"]["beri_gained"], 600);
        assert_eq!(q_claimed["profile"]["beri"], 600);

        // Verify commercial query + mutation + preview_board_impact WASM bridge
        let banners_raw = progression_commercial_query(
            &catalog_json,
            &serde_json::to_string(&q_profile).unwrap(),
            r#"{"kind":"banners"}"#,
            1_765_000_000.0,
        )
        .unwrap();
        let banners: serde_json::Value = decode(&banners_raw).unwrap();
        assert_eq!(banners.as_array().unwrap().len(), 5);

        let checkin_raw = progression_commercial_mutate(
            &catalog_json,
            &serde_json::to_string(&q_profile).unwrap(),
            r#"{"kind":"claim_checkin"}"#,
            42,
            1_765_000_000.0,
        )
        .unwrap();
        let checkin_json: serde_json::Value = decode(&checkin_raw).unwrap();
        assert_eq!(checkin_json["outcome"]["day_claimed"], 1);
        assert!(checkin_json["profile"]["beri"].as_u64().unwrap() >= 800);
    }
}
