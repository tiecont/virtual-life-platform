//! JSON transport for the standalone Pokiwar reducer.
#![forbid(unsafe_code)]

use pokiwar_combat_core::{
    BattleEventEnvelope, CombatAction, CombatConfig, Cost, MatchPhase, MatchState, Side,
    TurnResolution, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    BlueprintCatalogOverlay, CampaignsFile, CardsFile, EvolutionOutcome, LevelUpOutcome,
    LoadoutsFile, OrbOpenOutcome, PetsFile, PlayerProfile, PlayerSquads, ProgressionCatalog,
    ProgressionFile, QuestClaimOutcome, QuestStatus, SkillsFile, StageWinOutcome,
    build_pve_match_config, claim_quest, craft_card, equip_card, evolve_pet, level_up_pet,
    list_quest_statuses, merge_blueprints_into_catalog, open_capture_orb, record_stage_victory,
    unequip_card, update_squads, upgrade_card,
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
        apply_action(
            &opening,
            &config,
            CombatAction::UseCard {
                actor,
                slot_index: 0,
            },
        )?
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

        // Verify an S-tier Pet exposes exactly 1 Ultimate Card + Rage Skill + Passive.
        let mut s_profile: PlayerProfile = decode(&profile_json).unwrap();
        s_profile.owned_pets.insert(
            "fire_hac_viem_dao_02".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "fire_hac_viem_dao_02".into(),
                level: 10,
                exp: 0,
                equipped_card_id: None,
            },
        );
        let s_match_json = progression_build_pve_match(
            &catalog_json,
            &serde_json::to_string(&s_profile).unwrap(),
            "r1_s1",
            "fire_hac_viem_dao_02",
        )
        .unwrap();
        let s_opened: serde_json::Value = decode(&start(42, Some(&s_match_json)).unwrap()).unwrap();
        assert_eq!(s_opened["cards"].as_array().unwrap().len(), 1);
        assert_eq!(s_opened["cards"][0]["id"], "obsidian_crescent_rend");
        assert_eq!(s_opened["rage_skill"]["id"], "hac_viem_rage_02");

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

        // Single-source blueprint synthesis inside WASM cleanly expands 6 -> 9 pets and skips 1-form drafts.
        let blueprints_json = serde_json::json!([
            {
                "schema_version": "3.3.0",
                "pet": {
                    "id": "metal_aegis_01",
                    "name": "Ferron",
                    "element": "metal",
                    "tier": "common_1",
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_agile" },
                    "evolution": { "next_pet_id": "metal_aegis_02", "min_level": 10 },
                    "base_stats": { "hp": 1210, "atk": 60, "def": 36, "speed": 100, "max_shield": 430 }
                },
                "choreography": { "motion_rig": "grounded_agile", "normal_attack": { "impact_vfx": "vfx_metal_01" } },
                "skill_cards": [{ "id": "ferron_rage_01", "name": "Ferron Rage", "cost": { "mana": 0, "rage": 90 }, "cooldown_turns": 1, "description": "Rage" }]
            },
            {
                "schema_version": "3.3.0",
                "pet": {
                    "id": "metal_aegis_02",
                    "name": "Aegiron",
                    "element": "metal",
                    "tier": "common_2",
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_agile" },
                    "evolution": { "next_pet_id": "metal_aegis_03", "min_level": 20 },
                    "base_stats": { "hp": 1580, "atk": 75, "def": 46, "speed": 106, "max_shield": 520 }
                },
                "choreography": { "motion_rig": "grounded_agile", "normal_attack": { "impact_vfx": "vfx_metal_02" } },
                "skill_cards": [{ "id": "aegis_steel_flash", "name": "Steel Flash", "cost": { "mana": 34, "rage": 0, "elemental_charge": 10 }, "cooldown_turns": 3, "description": "Ultimate" }]
            },
            {
                "schema_version": "3.3.0",
                "pet": {
                    "id": "metal_aegis_03",
                    "name": "Chronometal",
                    "element": "metal",
                    "tier": "common_3",
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_heavy" },
                    "evolution": null,
                    "base_stats": { "hp": 1990, "atk": 94, "def": 58, "speed": 114, "max_shield": 620 }
                },
                "choreography": { "motion_rig": "grounded_heavy", "normal_attack": { "impact_vfx": "vfx_metal_03" } },
                "skill_cards": [{ "id": "chrono_blade_storm", "name": "Chrono Storm", "cost": { "mana": 38, "rage": 0, "elemental_charge": 10 }, "cooldown_turns": 3, "description": "Mega" }]
            },
            {
                "schema_version": "3.3.0",
                "pet": {
                    "id": "water_draft_01",
                    "name": "Drafty",
                    "element": "water",
                    "tier": "common_1",
                    "progression_type": "evolvable",
                    "design_axes": { "motion_rig": "grounded_small" },
                    "evolution": null,
                    "base_stats": { "hp": 1200, "atk": 55, "def": 35 }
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
            base_cards_len + 2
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
            },
        );
        q_profile.owned_pets.insert(
            "fire_hac_viem_dao_02".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "fire_hac_viem_dao_02".into(),
                level: 10,
                exp: 0,
                equipped_card_id: None,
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
    }
}
