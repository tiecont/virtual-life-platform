//! JSON transport for the standalone Pokiwar reducer.
#![forbid(unsafe_code)]

use pokiwar_combat_core::{
    BattleEventEnvelope, CardEffect, CombatAction, CombatConfig, Cost, MatchPhase, MatchState,
    Side, TurnResolution, apply_action, choose_ai_action, start_match,
};
use pokiwar_progression::{
    CampaignsFile, CardsFile, EvolutionOutcome, LevelUpOutcome, LoadoutsFile, OrbOpenOutcome,
    PetsFile, PlayerProfile, ProgressionCatalog, ProgressionFile, SkillsFile, StageWinOutcome,
    build_pve_match_config, evolve_pet, level_up_pet, open_capture_orb, record_stage_victory,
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
        let (id, name) = match card.effect {
            CardEffect::CrimsonNova { .. } => ("crimson_nova", "Bộc Phá Nguyên Tố"),
            CardEffect::AegisWard { .. } => ("aegis_ward", "Hộ Thuẫn Linh Giáp"),
            CardEffect::SiphonFang { .. } => ("siphon_fang", "Hấp Tinh Đoạt Nộ"),
            CardEffect::PrismShift => ("prism_shift", "Chuyển Hóa Ngũ Hành"),
        };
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
        custom.pets[0].id = "ferrokit".into();
        custom.pets[0].name = "Ferrokit".into();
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

        let profile_json = progression_new_starter(&catalog_json, "pyreclaw").unwrap();
        // Locked stage r1_s2 must error cleanly.
        assert!(
            progression_build_pve_match(&catalog_json, &profile_json, "r1_s2", "pyreclaw").is_err()
        );

        let match_config_json =
            progression_build_pve_match(&catalog_json, &profile_json, "r1_s1", "pyreclaw").unwrap();
        let opened: serde_json::Value =
            decode(&start(42, Some(&match_config_json)).unwrap()).unwrap();
        assert!(opened["state_hash"].as_str().is_some());
        // Basic Pet pyreclaw has 0 Ultimate Cards, 1 Rage Skill, and 2 Passives on board.
        assert_eq!(opened["cards"].as_array().unwrap().len(), 0);
        assert_eq!(opened["rage_skill"]["id"], "fire_rage_basic");
        assert_eq!(opened["passives"][0]["id"], "fire_fury_basic");
        assert_eq!(opened["passives"][1]["id"], "wood_spore_basic");

        // Verify an S-tier Pet exposes exactly 1 Ultimate Card + Rage Skill + Passive.
        let mut s_profile: PlayerProfile = decode(&profile_json).unwrap();
        s_profile.owned_pets.insert(
            "pyremane".into(),
            pokiwar_progression::OwnedPet {
                pet_id: "pyremane".into(),
                level: 10,
                exp: 0,
            },
        );
        let s_match_json = progression_build_pve_match(
            &catalog_json,
            &serde_json::to_string(&s_profile).unwrap(),
            "r1_s1",
            "pyremane",
        )
        .unwrap();
        let s_opened: serde_json::Value = decode(&start(42, Some(&s_match_json)).unwrap()).unwrap();
        assert_eq!(s_opened["cards"].as_array().unwrap().len(), 1);
        assert_eq!(s_opened["cards"][0]["id"], "ember_lance");
        assert_eq!(s_opened["rage_skill"]["id"], "fire_rage_s");

        // Clear r1_s1 three times to earn Beri, EXP, tier-1 orbs, and unlock sylvabud.
        let mut current_profile = profile_json;
        for _ in 0..3 {
            let win_raw =
                progression_record_victory(&catalog_json, &current_profile, "r1_s1", "pyreclaw")
                    .unwrap();
            let parsed: serde_json::Value = decode(&win_raw).unwrap();
            current_profile = serde_json::to_string(&parsed["profile"]).unwrap();
        }
        let after_wins: PlayerProfile = decode(&current_profile).unwrap();
        assert!(after_wins.owned_pets.contains_key("sylvabud"));
        assert_eq!(after_wins.capture_orbs.tier1, 3);

        // Level up pyreclaw (needs 100 EXP & 120 Beri; 3 wins gave 135 EXP & 360 Beri).
        let leveled_raw =
            progression_level_up(&catalog_json, &current_profile, "pyreclaw").unwrap();
        let leveled_val: serde_json::Value = decode(&leveled_raw).unwrap();
        assert_eq!(leveled_val["outcome"]["new_level"], 2);
        current_profile = serde_json::to_string(&leveled_val["profile"]).unwrap();

        // Open a tier-1 Capture Orb deterministically.
        let orb_raw = progression_open_orb(&catalog_json, &current_profile, 1, 2026).unwrap();
        let orb_val: serde_json::Value = decode(&orb_raw).unwrap();
        assert_eq!(orb_val["outcome"]["orb_tier"], 1);
        assert_eq!(orb_val["profile"]["capture_orbs"]["tier1"], 2);

        // Cannot evolve at Lv 2 (min Lv 10).
        assert!(progression_evolve_pet(&catalog_json, &current_profile, "pyreclaw").is_err());
    }
}
