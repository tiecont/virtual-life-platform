//! JSON transport for the standalone Pokiwar reducer.
#![forbid(unsafe_code)]

use pokiwar_combat_core::{
    BattleEventEnvelope, CardEffect, CombatAction, CombatConfig, Cost, MatchPhase, MatchState,
    Side, TurnResolution, apply_action, choose_ai_action, start_match,
};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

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

#[derive(Serialize)]
struct BrowserResolution {
    // The browser can read this JSON for presentation and return these exact bytes
    // for the next call. JavaScript Number cannot represent the RNG cursor or hash.
    state_json: String,
    state_hash: String,
    events: Vec<BattleEventEnvelope>,
    cards: [CardView; 4],
}

#[derive(Serialize)]
struct CardView {
    id: String,
    name: String,
    cost: Cost,
    cooldown_remaining: u8,
    available: bool,
}

fn encode(resolution: TurnResolution, config: &CombatConfig) -> JsonResult<String> {
    let state = &resolution.next_state;
    let cards = std::array::from_fn(|slot| card_view(state, config, slot));
    Ok(serde_json::to_string(&BrowserResolution {
        state_json: serde_json::to_string(state)?,
        state_hash: resolution.state_hash.to_string(),
        events: resolution.events,
        cards,
    })?)
}

fn card_view(state: &MatchState, config: &CombatConfig, slot: usize) -> CardView {
    let actor = state.active_side;
    let (id, name, cost) = if let Some(loadouts) = &config.side_loadouts {
        let card = &loadouts[Side::Player as usize][slot];
        (card.id.clone(), card.name.clone(), card.cost)
    } else {
        let card = config.cards[slot];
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
    CardView {
        id,
        name,
        cost,
        cooldown_remaining: state.pets[0].cards[slot].cooldown_remaining,
        // The pure reducer owns legality. The probe cannot mutate state or emit
        // events into the match; the returned resolution is discarded.
        available: state.phase == MatchPhase::Playing
            && actor == Side::Player
            && apply_action(state, config, action).is_ok(),
    }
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
        custom.pets[0].name = "Kim Linh Miêu".into();
        custom.pets[0].element = Element::Metal;
        custom.second_actor_bonus_mana = 20;
        custom.second_actor_bonus_shield = 110;
        let card = |id: &str, name: &str, effect| LoadoutCard {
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
}
