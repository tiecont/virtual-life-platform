use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    path::Path,
};

use pokiwar_combat_core::{
    Cost, Element, GemKind, LoadoutCardEffect, PassiveEffect, StatusInstance, StatusKind,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    CardCatalogEntry, LoadoutCatalogEntry, PassiveCatalogEntry, PetCatalogEntry, PetRank,
    ProgressionCatalog, ProgressionError, RageSkillCatalogEntry, RigArchetype, StageKind,
    element_name,
};

/// Dynamic Pet Studio blueprint overlay applied atop the baseline progression catalog.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct BlueprintCatalogOverlay {
    pub released_blueprints: Vec<Value>,
    pub disabled_pet_ids: Vec<String>,
}

#[derive(Clone, Debug)]
struct ParsedBlueprint {
    id: String,
    name: String,
    element: Element,
    rank: PetRank,
    form_hint: Option<u8>,
    progression_type: String,
    next_pet_id: Option<String>,
    rig_archetype: RigArchetype,
    vfx_profile: String,
    native_facing: Option<String>,
    raw_hp: u32,
    raw_atk: u32,
    raw_def: u32,
    raw_speed: Option<u32>,
    raw_max_shield: Option<u32>,
    passive_id: Option<String>,
    passive_name: Option<String>,
    passive_desc: Option<String>,
    rage_card: Option<ParsedSkillCard>,
    ult_card: Option<ParsedSkillCard>,
}

#[derive(Clone, Debug)]
struct ParsedSkillCard {
    id: String,
    name: String,
    description: String,
    mana: u16,
    rage: u16,
    elemental_charge: u16,
    cooldown: u8,
    uses_board_op: bool,
}

#[derive(Clone, Copy)]
struct ElementTemplate {
    status_kind: StatusKind,
    status_pm: u16,
    rage_surge_base: u32,
    ult_base_s: u32,
    ult_base_surge: u32,
    ult_per_el: u32,
    passive_label: &'static str,
}

const fn element_template(element: Element) -> ElementTemplate {
    match element {
        Element::Metal => ElementTemplate {
            status_kind: StatusKind::AtkUp,
            status_pm: 160,
            rage_surge_base: 84,
            ult_base_s: 126,
            ult_base_surge: 92,
            ult_per_el: 15,
            passive_label: "Bản Năng Lôi Kim",
        },
        Element::Wood => ElementTemplate {
            status_kind: StatusKind::Poison,
            status_pm: 32,
            rage_surge_base: 80,
            ult_base_s: 120,
            ult_base_surge: 88,
            ult_per_el: 15,
            passive_label: "Sinh Mệnh Cổ Thụ",
        },
        Element::Water => ElementTemplate {
            status_kind: StatusKind::ShieldRegen,
            status_pm: 180,
            rage_surge_base: 80,
            ult_base_s: 118,
            ult_base_surge: 88,
            ult_per_el: 15,
            passive_label: "Thủy Triều Hộ Mệnh",
        },
        Element::Fire => ElementTemplate {
            status_kind: StatusKind::Burn,
            status_pm: 32,
            rage_surge_base: 84,
            ult_base_s: 128,
            ult_base_surge: 86,
            ult_per_el: 15,
            passive_label: "Huyết Hồn Chước Viêm",
        },
        Element::Earth => ElementTemplate {
            status_kind: StatusKind::DefUp,
            status_pm: 180,
            rage_surge_base: 78,
            ult_base_s: 120,
            ult_base_surge: 94,
            ult_per_el: 16,
            passive_label: "Địa Mạch Tinh Thể",
        },
    }
}

fn non_empty_str(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
}

fn parse_element(raw: &str) -> Option<Element> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "metal" => Some(Element::Metal),
        "wood" => Some(Element::Wood),
        "water" => Some(Element::Water),
        "fire" => Some(Element::Fire),
        "earth" => Some(Element::Earth),
        _ => None,
    }
}

fn parse_rig_archetype(value: &Value) -> RigArchetype {
    if let Some(explicit) = non_empty_str(value.pointer("/pet/rig_archetype")) {
        return match explicit.to_ascii_lowercase().as_str() {
            "flyer" => RigArchetype::Flyer,
            _ => RigArchetype::Walker,
        };
    }
    let rig = non_empty_str(value.pointer("/choreography/motion_rig"))
        .or_else(|| non_empty_str(value.pointer("/pet/design_axes/motion_rig")))
        .or_else(|| non_empty_str(value.pointer("/choreography/motion_preset")))
        .unwrap_or_default()
        .to_ascii_lowercase();
    if rig.contains("float")
        || rig.contains("hover")
        || rig.contains("fly")
        || rig.contains("wing")
        || rig.contains("serpentine")
        || rig.contains("emblem")
    {
        RigArchetype::Flyer
    } else {
        RigArchetype::Walker
    }
}

fn parse_skill_cards(value: &Value) -> (Option<ParsedSkillCard>, Option<ParsedSkillCard>) {
    let Some(cards) = value.get("skill_cards").and_then(Value::as_array) else {
        return (None, None);
    };
    let mut rage_card = None;
    let mut ult_card = None;
    for card in cards {
        let Some(id) = non_empty_str(card.get("id")) else {
            continue;
        };
        let name = non_empty_str(card.get("name")).unwrap_or_else(|| id.clone());
        let description = non_empty_str(card.get("description")).unwrap_or_else(|| name.clone());
        let mana = card
            .pointer("/cost/mana")
            .and_then(Value::as_u64)
            .unwrap_or(0)
            .min(u64::from(u16::MAX)) as u16;
        let rage = card
            .pointer("/cost/rage")
            .and_then(Value::as_u64)
            .unwrap_or(0)
            .min(u64::from(u16::MAX)) as u16;
        let elemental_charge = card
            .pointer("/cost/elemental_charge")
            .and_then(Value::as_u64)
            .unwrap_or(10)
            .min(100) as u16;
        let cooldown = card
            .get("cooldown_turns")
            .and_then(Value::as_u64)
            .unwrap_or(3)
            .clamp(1, 5) as u8;
        let uses_board_op = card
            .get("execution_sequence")
            .and_then(Value::as_array)
            .is_some_and(|seq| {
                seq.iter()
                    .any(|step| step.get("action").and_then(Value::as_str) == Some("BOARD_MUTATE"))
            });

        let parsed = ParsedSkillCard {
            id,
            name,
            description,
            mana,
            rage,
            elemental_charge,
            cooldown,
            uses_board_op,
        };
        if parsed.rage > 0 && rage_card.is_none() {
            rage_card = Some(parsed);
        } else if parsed.mana > 0 && ult_card.is_none() {
            ult_card = Some(parsed);
        } else if rage_card.is_none() {
            rage_card = Some(parsed);
        }
    }
    (rage_card, ult_card)
}

fn parse_blueprint(raw: &Value) -> Option<ParsedBlueprint> {
    let pet = raw.get("pet")?;
    let id = non_empty_str(pet.get("id"))?;
    let name = non_empty_str(pet.get("name"))?;
    let element = parse_element(pet.get("element").and_then(Value::as_str)?)?;

    let rank_raw = non_empty_str(pet.get("rank"))
        .or_else(|| non_empty_str(pet.pointer("/design_axes/rank")))
        .or_else(|| non_empty_str(pet.get("tier")))
        .or_else(|| non_empty_str(pet.pointer("/design_axes/tier")))
        .unwrap_or_else(|| "C".to_string());
    let rank = PetRank::from_str_normalized(&rank_raw).unwrap_or(PetRank::C);

    let form_hint = pet
        .get("form")
        .or_else(|| pet.pointer("/design_axes/form"))
        .and_then(Value::as_u64)
        .and_then(|v| (1..=3).contains(&v).then_some(v as u8))
        .or_else(|| match rank_raw.trim().to_ascii_lowercase().as_str() {
            "common_1" => Some(1),
            "common_2" => Some(2),
            "common_3" => Some(3),
            _ => None,
        });

    let progression_type =
        non_empty_str(pet.get("progression_type")).unwrap_or_else(|| "evolvable".to_string());
    let next_pet_id = non_empty_str(pet.pointer("/evolution/next_pet_id"));

    let stats = pet
        .get("base_stats")
        .or_else(|| raw.pointer("/combat_profile/base_stats"));
    let raw_hp = stats
        .and_then(|s| s.get("hp").or_else(|| s.get("max_hp")))
        .and_then(Value::as_u64)
        .unwrap_or(1100) as u32;
    let raw_atk = stats
        .and_then(|s| s.get("atk"))
        .and_then(Value::as_u64)
        .unwrap_or(55) as u32;
    let raw_def = stats
        .and_then(|s| s.get("def"))
        .and_then(Value::as_u64)
        .unwrap_or(35) as u32;
    let raw_speed = stats
        .and_then(|s| s.get("speed"))
        .and_then(Value::as_u64)
        .map(|v| v as u32);
    let raw_max_shield = stats
        .and_then(|s| s.get("max_shield"))
        .and_then(Value::as_u64)
        .map(|v| v as u32);

    let vfx_profile = non_empty_str(raw.pointer("/choreography/normal_attack/impact_vfx"))
        .or_else(|| non_empty_str(raw.pointer("/choreography/idle/ambient_vfx")))
        .unwrap_or_else(|| format!("vfx_{id}"));
    let native_facing = non_empty_str(raw.pointer("/rendering/native_facing"))
        .filter(|s| s == "left" || s == "right");

    let (rage_card, ult_card) = parse_skill_cards(raw);

    Some(ParsedBlueprint {
        id,
        name,
        element,
        rank,
        form_hint,
        progression_type,
        next_pet_id,
        rig_archetype: parse_rig_archetype(raw),
        vfx_profile,
        native_facing,
        raw_hp,
        raw_atk,
        raw_def,
        raw_speed,
        raw_max_shield,
        passive_id: non_empty_str(raw.pointer("/combat_profile/passive/id")),
        passive_name: non_empty_str(raw.pointer("/combat_profile/passive/name")),
        passive_desc: non_empty_str(raw.pointer("/combat_profile/passive/description")),
        rage_card,
        ult_card,
    })
}

fn derive_line_slug(root_pet_id: &str, used_lines: &mut HashSet<String>) -> String {
    let base = root_pet_id
        .strip_suffix("_01")
        .or_else(|| root_pet_id.strip_suffix("_1"))
        .unwrap_or(root_pet_id);
    let candidate = format!("{base}_line");
    if used_lines.insert(candidate.clone()) {
        return candidate;
    }
    let mut counter = 2usize;
    loop {
        let next = format!("{base}_line_{counter}");
        if used_lines.insert(next.clone()) {
            return next;
        }
        counter += 1;
    }
}

#[derive(Clone, Copy)]
struct RankFormStatBand {
    hp: (u32, u32),
    atk: (u32, u32),
    def: (u32, u32),
    speed: (u32, u32),
    shield: (u32, u32),
}

impl RankFormStatBand {
    const fn mid(pair: (u32, u32)) -> u32 {
        (pair.0 + pair.1) / 2
    }
}

/// Canonical 11-Rank × 3-Form stat bands aligned with `packages/pokiwar-catalog/src/types.ts` `RANK_PROFILES`.
const fn rank_form_band(rank: PetRank, form: u8) -> RankFormStatBand {
    match (rank, form) {
        (PetRank::D, 1) => RankFormStatBand {
            hp: (880, 960),
            atk: (44, 49),
            def: (26, 30),
            speed: (88, 94),
            shield: (290, 330),
        },
        (PetRank::D, 2) => RankFormStatBand {
            hp: (1020, 1110),
            atk: (51, 56),
            def: (31, 35),
            speed: (95, 101),
            shield: (340, 385),
        },
        (PetRank::D, _) => RankFormStatBand {
            hp: (1180, 1280),
            atk: (59, 65),
            def: (36, 41),
            speed: (102, 108),
            shield: (395, 445),
        },
        (PetRank::C, 1) => RankFormStatBand {
            hp: (990, 1080),
            atk: (50, 55),
            def: (31, 35),
            speed: (92, 98),
            shield: (335, 380),
        },
        (PetRank::C, 2) => RankFormStatBand {
            hp: (1150, 1250),
            atk: (58, 64),
            def: (36, 41),
            speed: (99, 105),
            shield: (390, 440),
        },
        (PetRank::C, _) => RankFormStatBand {
            hp: (1330, 1440),
            atk: (67, 73),
            def: (42, 47),
            speed: (106, 112),
            shield: (450, 505),
        },
        (PetRank::B, 1) => RankFormStatBand {
            hp: (1110, 1210),
            atk: (56, 62),
            def: (36, 41),
            speed: (96, 103),
            shield: (385, 435),
        },
        (PetRank::B, 2) => RankFormStatBand {
            hp: (1290, 1400),
            atk: (65, 72),
            def: (42, 47),
            speed: (104, 110),
            shield: (445, 500),
        },
        (PetRank::B, _) => RankFormStatBand {
            hp: (1490, 1620),
            atk: (75, 83),
            def: (48, 54),
            speed: (111, 117),
            shield: (515, 575),
        },
        (PetRank::A, 1) => RankFormStatBand {
            hp: (1250, 1370),
            atk: (63, 70),
            def: (42, 47),
            speed: (100, 107),
            shield: (440, 495),
        },
        (PetRank::A, 2) => RankFormStatBand {
            hp: (1460, 1590),
            atk: (74, 82),
            def: (48, 54),
            speed: (108, 115),
            shield: (510, 570),
        },
        (PetRank::A, _) => RankFormStatBand {
            hp: (1690, 1840),
            atk: (85, 94),
            def: (55, 62),
            speed: (116, 123),
            shield: (585, 655),
        },
        (PetRank::S, 1) => RankFormStatBand {
            hp: (1420, 1550),
            atk: (72, 80),
            def: (48, 54),
            speed: (105, 112),
            shield: (505, 565),
        },
        (PetRank::S, 2) => RankFormStatBand {
            hp: (1660, 1810),
            atk: (84, 93),
            def: (55, 62),
            speed: (113, 120),
            shield: (585, 655),
        },
        (PetRank::S, _) => RankFormStatBand {
            hp: (1920, 2090),
            atk: (97, 107),
            def: (63, 71),
            speed: (121, 128),
            shield: (675, 755),
        },
        (PetRank::Legendary, 1) => RankFormStatBand {
            hp: (1610, 1760),
            atk: (82, 91),
            def: (55, 62),
            speed: (110, 117),
            shield: (580, 650),
        },
        (PetRank::Legendary, 2) => RankFormStatBand {
            hp: (1880, 2050),
            atk: (95, 106),
            def: (63, 71),
            speed: (118, 125),
            shield: (670, 750),
        },
        (PetRank::Legendary, _) => RankFormStatBand {
            hp: (2180, 2370),
            atk: (110, 122),
            def: (72, 81),
            speed: (126, 133),
            shield: (775, 865),
        },
        (PetRank::Mega, 1) => RankFormStatBand {
            hp: (1830, 2000),
            atk: (93, 103),
            def: (63, 71),
            speed: (115, 122),
            shield: (665, 745),
        },
        (PetRank::Mega, 2) => RankFormStatBand {
            hp: (2140, 2330),
            atk: (108, 120),
            def: (72, 81),
            speed: (123, 130),
            shield: (770, 860),
        },
        (PetRank::Mega, _) => RankFormStatBand {
            hp: (2480, 2700),
            atk: (125, 139),
            def: (82, 92),
            speed: (131, 138),
            shield: (890, 995),
        },
        (PetRank::MegaS, 1) => RankFormStatBand {
            hp: (2080, 2270),
            atk: (106, 118),
            def: (72, 81),
            speed: (120, 127),
            shield: (765, 855),
        },
        (PetRank::MegaS, 2) => RankFormStatBand {
            hp: (2430, 2650),
            atk: (123, 137),
            def: (82, 92),
            speed: (128, 135),
            shield: (885, 990),
        },
        (PetRank::MegaS, _) => RankFormStatBand {
            hp: (2820, 3070),
            atk: (142, 158),
            def: (93, 105),
            speed: (136, 143),
            shield: (1020, 1140),
        },
        (PetRank::Galaxy, 1) => RankFormStatBand {
            hp: (2370, 2590),
            atk: (121, 134),
            def: (82, 92),
            speed: (125, 132),
            shield: (880, 985),
        },
        (PetRank::Galaxy, 2) => RankFormStatBand {
            hp: (2770, 3020),
            atk: (140, 156),
            def: (93, 105),
            speed: (133, 140),
            shield: (1015, 1135),
        },
        (PetRank::Galaxy, _) => RankFormStatBand {
            hp: (3210, 3500),
            atk: (162, 180),
            def: (106, 119),
            speed: (141, 148),
            shield: (1170, 1310),
        },
        (PetRank::Titan, 1) => RankFormStatBand {
            hp: (2700, 2950),
            atk: (138, 153),
            def: (93, 105),
            speed: (130, 137),
            shield: (1010, 1130),
        },
        (PetRank::Titan, 2) => RankFormStatBand {
            hp: (3150, 3440),
            atk: (160, 178),
            def: (106, 119),
            speed: (138, 145),
            shield: (1165, 1305),
        },
        (PetRank::Titan, _) => RankFormStatBand {
            hp: (3650, 3980),
            atk: (185, 206),
            def: (120, 135),
            speed: (146, 153),
            shield: (1345, 1505),
        },
        (PetRank::Ancient, 1) => RankFormStatBand {
            hp: (3080, 3360),
            atk: (158, 175),
            def: (106, 119),
            speed: (135, 142),
            shield: (1160, 1300),
        },
        (PetRank::Ancient, 2) => RankFormStatBand {
            hp: (3600, 3930),
            atk: (183, 203),
            def: (120, 135),
            speed: (143, 150),
            shield: (1340, 1500),
        },
        (PetRank::Ancient, _) => RankFormStatBand {
            hp: (4180, 4560),
            atk: (212, 236),
            def: (136, 153),
            speed: (151, 158),
            shield: (1545, 1730),
        },
    }
}

fn normalize_trio_stats(
    rank: PetRank,
    forms: [&ParsedBlueprint; 3],
) -> [(u32, u32, u32, u32, u32); 3] {
    let f1_band = rank_form_band(rank, 1);
    let scale_down = forms[0].raw_atk > f1_band.atk.1.saturating_mul(2);
    let mut resolved = [(0u32, 0u32, 0u32, 0u32, 0u32); 3];
    for (idx, bp) in forms.iter().enumerate() {
        let form = (idx + 1) as u8;
        let band = rank_form_band(rank, form);
        let raw_atk = if scale_down {
            ((bp.raw_atk as f64) * 0.45).round() as u32
        } else {
            bp.raw_atk
        };
        let raw_def = if scale_down {
            ((bp.raw_def as f64) * 0.48).round() as u32
        } else {
            bp.raw_def
        };
        let hp = bp.raw_hp.clamp(band.hp.0, band.hp.1);
        let atk = raw_atk.clamp(band.atk.0, band.atk.1);
        let def = raw_def.clamp(band.def.0, band.def.1);
        let speed = bp
            .raw_speed
            .unwrap_or(RankFormStatBand::mid(band.speed))
            .clamp(band.speed.0, band.speed.1);
        let shield = bp
            .raw_max_shield
            .unwrap_or(RankFormStatBand::mid(band.shield))
            .clamp(band.shield.0, band.shield.1);
        resolved[idx] = (hp, atk, def, speed, shield);
    }
    // Enforce strictly increasing Form 1 < Form 2 < Form 3 stats as required by validate_pets.
    for idx in 1..3 {
        let prev = resolved[idx - 1];
        let cur = &mut resolved[idx];
        cur.0 = cur.0.max(prev.0 + 100);
        cur.1 = cur.1.max(prev.1 + 6);
        cur.2 = cur.2.max(prev.2 + 4);
        cur.3 = cur.3.max(prev.3 + 4);
        cur.4 = cur.4.max(prev.4 + 40);
    }
    resolved
}

fn synthesize_passive(
    bp: &ParsedBlueprint,
    rank: PetRank,
    form: u8,
    used_ids: &mut HashSet<String>,
) -> PassiveCatalogEntry {
    let tpl = element_template(bp.element);
    let mut id = bp
        .passive_id
        .clone()
        .unwrap_or_else(|| format!("{}_passive", bp.id));
    if !used_ids.insert(id.clone()) {
        id = format!("{}_passive_{}", bp.id, used_ids.len());
        used_ids.insert(id.clone());
    }
    let rank_idx = rank.rank_index() as u16;
    let form_bump = u16::from(form.saturating_sub(1)) * 12;
    let (effect, fallback_desc) = match bp.element {
        Element::Earth | Element::Water => {
            let amount = 32u32 + u32::from(rank_idx) * 8 + u32::from(form.saturating_sub(1)) * 14;
            (
                PassiveEffect::TurnStartShield { amount },
                format!("Khởi đầu mỗi lượt nhận thêm {amount} Khiên nguyên tố."),
            )
        }
        Element::Metal => {
            let bonus_pm = (120 + rank_idx * 14 + form_bump).min(450);
            (
                PassiveEffect::ElementalMastery { bonus_pm },
                format!(
                    "Tăng {}% sát thương nguyên tố {} mỗi khi kích hoạt ngọc hệ.",
                    bonus_pm / 10,
                    element_name(bp.element)
                ),
            )
        }
        Element::Fire | Element::Wood => {
            let status = StatusInstance {
                kind: tpl.status_kind,
                magnitude_pm: tpl.status_pm + rank_idx * 3 + (form_bump / 4),
                remaining_turns: 2,
            };
            (
                PassiveEffect::OnElementalHitStatus { status },
                format!(
                    "Đòn tấn công hệ {} kèm hiệu ứng duy trì 2 lượt.",
                    element_name(bp.element)
                ),
            )
        }
    };
    PassiveCatalogEntry {
        id,
        name: bp
            .passive_name
            .clone()
            .unwrap_or_else(|| format!("{} - {}", tpl.passive_label, bp.name)),
        element: bp.element,
        description: bp.passive_desc.clone().unwrap_or(fallback_desc),
        effect,
    }
}

fn synthesize_rage_skill(
    bp: &ParsedBlueprint,
    rank: PetRank,
    form: u8,
    used_ids: &mut HashSet<String>,
) -> RageSkillCatalogEntry {
    let tpl = element_template(bp.element);
    let mut id = bp
        .rage_card
        .as_ref()
        .map(|c| c.id.clone())
        .unwrap_or_else(|| format!("{}_rage", bp.id));
    if !used_ids.insert(id.clone()) {
        id = format!("{}_rage_{}", bp.id, used_ids.len());
        used_ids.insert(id.clone());
    }
    let rank_bonus = (rank.rank_index() as u32) * 10;
    let form_bonus = u32::from(form.saturating_sub(1)) * 14;
    let name = bp
        .rage_card
        .as_ref()
        .map(|c| c.name.clone())
        .unwrap_or_else(|| format!("Nộ Kích {}", bp.name));
    let description = bp
        .rage_card
        .as_ref()
        .map(|c| c.description.clone())
        .unwrap_or_else(|| {
            format!(
                "{} bộc phát nộ khí hệ {}.",
                bp.name,
                element_name(bp.element)
            )
        });
    let rage_cost = bp
        .rage_card
        .as_ref()
        .map(|c| c.rage.clamp(70, 100))
        .unwrap_or(95);
    let effect = LoadoutCardEffect::PowerStrike {
        base: tpl.rage_surge_base + rank_bonus + form_bonus,
        self_status: match tpl.status_kind {
            StatusKind::AtkUp
            | StatusKind::DefUp
            | StatusKind::ShieldRegen
            | StatusKind::HpRegen
            | StatusKind::CritUp
            | StatusKind::Thorns
            | StatusKind::Undying => Some(StatusInstance {
                kind: tpl.status_kind,
                magnitude_pm: tpl.status_pm,
                remaining_turns: 2,
            }),
            StatusKind::Burn
            | StatusKind::Poison
            | StatusKind::DamageReduction
            | StatusKind::ArmorBreak
            | StatusKind::Weaken
            | StatusKind::GrievousWounds
            | StatusKind::Silence => None,
        },
        target_status: match tpl.status_kind {
            StatusKind::Burn
            | StatusKind::Poison
            | StatusKind::ArmorBreak
            | StatusKind::Weaken
            | StatusKind::GrievousWounds
            | StatusKind::Silence => Some(StatusInstance {
                kind: tpl.status_kind,
                magnitude_pm: tpl.status_pm,
                remaining_turns: 2,
            }),
            _ => None,
        },
    };
    RageSkillCatalogEntry {
        id,
        name,
        element: bp.element,
        description,
        rage_cost,
        ends_turn: true,
        effect,
        board_impact: None,
        atk_scale_pm: None,
        armor_pierce_pm: None,
        heal_max_hp_pm: None,
        bypass_shield: None,
    }
}

fn synthesize_ultimate_card(
    bp: &ParsedBlueprint,
    rank: PetRank,
    form: u8,
    used_ids: &mut HashSet<String>,
) -> CardCatalogEntry {
    let tpl = element_template(bp.element);
    let mut id = bp
        .ult_card
        .as_ref()
        .map(|c| c.id.clone())
        .unwrap_or_else(|| format!("{}_ult", bp.id));
    if !used_ids.insert(id.clone()) {
        id = format!("{}_ult_{}", bp.id, used_ids.len());
        used_ids.insert(id.clone());
    }
    let card_meta = bp.ult_card.as_ref();
    let name = card_meta
        .map(|c| c.name.clone())
        .unwrap_or_else(|| format!("Tuyệt Kỹ {}", bp.name));
    let description = card_meta.map(|c| c.description.clone()).unwrap_or_else(|| {
        format!(
            "Thẻ Ultimate Hạng {} Dạng {} của {}: giải phóng sức mạnh {}.",
            rank.as_str(),
            form,
            bp.name,
            element_name(bp.element)
        )
    });
    let s_tier_step = rank.rank_index().saturating_sub(4) as u32;
    let default_mana = (36 + s_tier_step * 4).min(65) as u16;
    let mana = card_meta
        .map(|c| c.mana.clamp(30, 65))
        .unwrap_or(default_mana);
    let elemental_charge = card_meta.map(|c| c.elemental_charge.min(20)).unwrap_or(10);
    let default_cd = if rank >= PetRank::Titan { 4 } else { 3 };
    let cooldown = card_meta
        .map(|c| c.cooldown.clamp(2, 4))
        .unwrap_or(default_cd);
    let form_bonus = u32::from(form.saturating_sub(1)) * 16;
    let rank_bonus = s_tier_step * 22;
    let use_surge =
        form == 3 || rank >= PetRank::Mega || card_meta.is_some_and(|c| c.uses_board_op);

    let effect = if use_surge && form == 3 {
        LoadoutCardEffect::BoardSurge {
            base: tpl.ult_base_surge + rank_bonus + form_bonus,
            per_elemental: tpl.ult_per_el + s_tier_step * 2,
            target_status: matches!(tpl.status_kind, StatusKind::Burn | StatusKind::Poison)
                .then_some(StatusInstance {
                    kind: tpl.status_kind,
                    magnitude_pm: tpl.status_pm,
                    remaining_turns: 2,
                }),
        }
    } else if matches!(bp.element, Element::Water) && form == 1 && rank == PetRank::S {
        LoadoutCardEffect::GemTransform {
            from_gem: GemKind::Shield,
            to_gem: GemKind::Elemental,
        }
    } else {
        LoadoutCardEffect::PowerStrike {
            base: tpl.ult_base_s + rank_bonus + form_bonus,
            self_status: matches!(
                tpl.status_kind,
                StatusKind::AtkUp | StatusKind::DefUp | StatusKind::ShieldRegen
            )
            .then_some(StatusInstance {
                kind: tpl.status_kind,
                magnitude_pm: tpl.status_pm,
                remaining_turns: 2,
            }),
            target_status: matches!(tpl.status_kind, StatusKind::Burn | StatusKind::Poison)
                .then_some(StatusInstance {
                    kind: tpl.status_kind,
                    magnitude_pm: tpl.status_pm,
                    remaining_turns: 2,
                }),
        }
    };

    CardCatalogEntry {
        id,
        name,
        element: Some(bp.element),
        owner_pet_id: Some(bp.id.clone()),
        pet_rank: rank,
        pet_form: form,
        description,
        cost: Cost {
            mana,
            rage: 0,
            elemental_charge,
        },
        cooldown,
        ends_turn: true,
        effect,
        board_impact: None,
        ultimate_rule: None,
        cinema_style: None,
        atk_scale_pm: None,
        armor_pierce_pm: None,
        heal_max_hp_pm: None,
        bypass_shield: None,
    }
}

/// Discovers complete 3-form SOP v3.4 Pet Studio evolution chains in `overlay`, synthesizes or
/// updates 4-layer catalog entries across all 11 ranks without collapsing Form 2/3 into S/Mega,
/// and returns a re-validated [`ProgressionCatalog`].
///
/// Incomplete 1-form / 2-form drafts and legacy `fixed_legendary` standalone entries are skipped
/// automatically so catalog invariants (`0 single-form lines`) are never violated.
pub fn merge_blueprints_into_catalog(
    base: &ProgressionCatalog,
    overlay: &BlueprintCatalogOverlay,
) -> Result<ProgressionCatalog, ProgressionError> {
    if overlay.released_blueprints.is_empty() && overlay.disabled_pet_ids.is_empty() {
        return Ok(base.clone());
    }

    let mut bundle = base.to_live_bundle(0);
    let disabled: HashSet<&str> = overlay
        .disabled_pet_ids
        .iter()
        .map(String::as_str)
        .collect();

    // 1. Prune disabled lines only if at least one complete 3-form evolvable line stays active.
    if !disabled.is_empty() {
        let mut lines_by_name: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for pet in &bundle.pets_file.pets {
            lines_by_name
                .entry(pet.evolution_line.clone())
                .or_default()
                .push(pet.id.clone());
        }
        let disabled_lines: HashSet<String> = lines_by_name
            .iter()
            .filter(|(_, ids)| ids.iter().any(|id| disabled.contains(id.as_str())))
            .map(|(line, _)| line.clone())
            .collect();
        let active_lines_remaining = lines_by_name
            .keys()
            .filter(|line| !disabled_lines.contains(*line))
            .count();

        if !disabled_lines.is_empty() && active_lines_remaining >= 1 {
            let removed_pets: HashSet<String> = bundle
                .pets_file
                .pets
                .iter()
                .filter(|pet| disabled_lines.contains(&pet.evolution_line))
                .map(|pet| pet.id.clone())
                .collect();
            let removed_cards: HashSet<String> = bundle
                .loadouts_file
                .loadouts
                .iter()
                .filter(|l| removed_pets.contains(&l.pet_id))
                .filter_map(|l| l.ultimate_card_id.clone())
                .collect();
            bundle
                .pets_file
                .pets
                .retain(|pet| !removed_pets.contains(&pet.id));
            bundle
                .loadouts_file
                .loadouts
                .retain(|l| !removed_pets.contains(&l.pet_id));
            bundle
                .cards_file
                .cards
                .retain(|c| !removed_cards.contains(&c.id));
        }
    }

    // 2. Parse valid SOP v3.4 evolvable Pet Studio blueprints and index by ID.
    let mut bp_by_id: BTreeMap<String, ParsedBlueprint> = BTreeMap::new();
    let mut pointed_to: HashSet<String> = HashSet::new();
    for raw in &overlay.released_blueprints {
        if let Some(bp) = parse_blueprint(raw) {
            if bp.progression_type != "evolvable" {
                continue;
            }
            if let Some(next_id) = &bp.next_pet_id {
                pointed_to.insert(next_id.clone());
            }
            bp_by_id.insert(bp.id.clone(), bp);
        }
    }

    let mut used_lines: HashSet<String> = bundle
        .pets_file
        .pets
        .iter()
        .map(|p| p.evolution_line.clone())
        .collect();
    let mut used_passive_ids: HashSet<String> = bundle
        .skills_file
        .passives
        .iter()
        .map(|p| p.id.clone())
        .collect();
    let mut used_rage_ids: HashSet<String> = bundle
        .skills_file
        .rage_skills
        .iter()
        .map(|r| r.id.clone())
        .collect();
    let mut used_card_ids: HashSet<String> = bundle
        .cards_file
        .cards
        .iter()
        .map(|c| c.id.clone())
        .collect();

    // 3. Reconstruct complete 3-form chains (Form 1 -> Form 2 -> Form 3 sharing ONE unified rank).
    for (root_id, root_bp) in &bp_by_id {
        if pointed_to.contains(root_id) {
            continue;
        }
        let Some(mid_id) = &root_bp.next_pet_id else {
            continue;
        };
        let Some(mid_bp) = bp_by_id.get(mid_id) else {
            continue;
        };
        let Some(apex_id) = &mid_bp.next_pet_id else {
            continue;
        };
        let Some(apex_bp) = bp_by_id.get(apex_id) else {
            continue;
        };
        if apex_bp.next_pet_id.is_some()
            || root_bp.element != mid_bp.element
            || mid_bp.element != apex_bp.element
        {
            continue;
        }
        if disabled.contains(root_id.as_str())
            || disabled.contains(mid_id.as_str())
            || disabled.contains(apex_id.as_str())
        {
            continue;
        }

        let existing_ids: HashSet<&str> = bundle
            .pets_file
            .pets
            .iter()
            .map(|p| p.id.as_str())
            .collect();
        if existing_ids.contains(root_id.as_str())
            && existing_ids.contains(mid_id.as_str())
            && existing_ids.contains(apex_id.as_str())
        {
            // Overlay display names & vfx profile onto existing balanced line without perturbing tuning.
            for bp in [root_bp, mid_bp, apex_bp] {
                if let Some(pet) = bundle.pets_file.pets.iter_mut().find(|p| p.id == bp.id) {
                    pet.name = bp.name.clone();
                    pet.rig_archetype = bp.rig_archetype;
                    if !bp.vfx_profile.is_empty() {
                        pet.vfx_profile = bp.vfx_profile.clone();
                    }
                    if bp.native_facing.is_some() {
                        pet.native_facing = bp.native_facing.clone();
                    }
                }
            }
            continue;
        }
        if existing_ids.contains(root_id.as_str())
            || existing_ids.contains(mid_id.as_str())
            || existing_ids.contains(apex_id.as_str())
        {
            // Avoid partial ID collisions against existing catalog lines.
            continue;
        }

        let line_rank = root_bp.rank;
        let _ = (root_bp.form_hint, mid_bp.form_hint, apex_bp.form_hint);
        let line_id = derive_line_slug(root_id, &mut used_lines);
        let stats = normalize_trio_stats(line_rank, [root_bp, mid_bp, apex_bp]);
        let forms = [root_bp, mid_bp, apex_bp];

        for idx in 0..3 {
            let bp = forms[idx];
            let form = (idx + 1) as u8;
            let (hp, atk, def, speed, shield) = stats[idx];
            let evolves_from = match idx {
                0 => None,
                1 => Some(root_bp.id.clone()),
                _ => Some(mid_bp.id.clone()),
            };

            let passive = synthesize_passive(bp, line_rank, form, &mut used_passive_ids);
            let rage = synthesize_rage_skill(bp, line_rank, form, &mut used_rage_ids);
            let ultimate_card_id = if line_rank.has_ultimate() {
                let card = synthesize_ultimate_card(bp, line_rank, form, &mut used_card_ids);
                let card_id = card.id.clone();
                bundle.cards_file.cards.push(card);
                Some(card_id)
            } else {
                None
            };

            bundle.skills_file.passives.push(passive.clone());
            bundle.skills_file.rage_skills.push(rage.clone());
            bundle.pets_file.pets.push(PetCatalogEntry {
                id: bp.id.clone(),
                name: bp.name.clone(),
                element: bp.element,
                rank: line_rank,
                form,
                progression_type: "evolvable".to_string(),
                studio_key: None,
                evolution_line: line_id.clone(),
                evolves_from,
                rig_archetype: bp.rig_archetype,
                vfx_profile: bp.vfx_profile.clone(),
                native_facing: bp.native_facing.clone(),
                combat_role: None,
                max_hp: hp,
                atk,
                def,
                speed,
                max_shield: shield,
                max_mana: 100,
                max_rage: 100,
                max_elemental_charge: 100,
                normal_atk_pm: 1000,
                elemental_atk_pm: 1000,
                skill_power_pm: 1000,
                def_efficiency_pm: 1000,
                armor_pierce_pm: 0,
                crit_rate_pm: 80,
                crit_dmg_pm: 1500,
                crit_resist_pm: 0,
                lifesteal_pm: 0,
                heal_shield_pm: 1000,
                thorns_pm: 0,
                mana_efficiency_pm: 1000,
                rage_efficiency_pm: 1000,
                board_yield_pm: 1000,
            });
            bundle.loadouts_file.loadouts.push(LoadoutCatalogEntry {
                pet_id: bp.id.clone(),
                element: bp.element,
                passive_id: passive.id,
                rage_skill_id: rage.id,
                ultimate_card_id,
            });
        }
    }

    // 4. Rebalance campaign stage assignments if any disabled pet left dangling references.
    weave_campaigns_across_active_pets(&mut bundle);

    ProgressionCatalog::from_live_bundle(bundle)
}

fn weave_campaigns_across_active_pets(bundle: &mut crate::LiveCatalogBundle) {
    type WeaveCandidate = (String, Element, String);
    let valid_pet_ids: HashSet<&str> = bundle
        .pets_file
        .pets
        .iter()
        .map(|p| p.id.as_str())
        .collect();

    let mut form1_by_line: HashMap<String, String> = HashMap::new();
    let mut by_rank_form: HashMap<(PetRank, u8), Vec<WeaveCandidate>> = HashMap::new();
    let mut all_form1: Vec<WeaveCandidate> = Vec::new();
    for pet in &bundle.pets_file.pets {
        if pet.form == 1 {
            form1_by_line.insert(pet.evolution_line.clone(), pet.id.clone());
            all_form1.push((pet.id.clone(), pet.element, pet.evolution_line.clone()));
        }
        by_rank_form.entry((pet.rank, pet.form)).or_default().push((
            pet.id.clone(),
            pet.element,
            pet.evolution_line.clone(),
        ));
    }

    let mut region_target: HashMap<String, (PetRank, u8)> = HashMap::new();
    for region in &bundle.campaigns_file.regions {
        region_target.insert(
            region.id.clone(),
            (region.recommended_rank, region.recommended_form),
        );
    }

    let mut cursor_per_cohort: HashMap<(PetRank, u8), usize> = HashMap::new();
    for stage in &mut bundle.campaigns_file.stages {
        let enemy_missing = !valid_pet_ids.contains(stage.enemy_pet_id.as_str());
        let milestone_missing = !valid_pet_ids.contains(stage.milestone_pet_id.as_str());
        if !enemy_missing && !milestone_missing {
            continue;
        }
        let target = region_target
            .get(&stage.region_id)
            .copied()
            .unwrap_or((PetRank::B, 1));
        let desired_form = if stage.stage_kind == StageKind::Boss {
            3
        } else {
            target.1
        };
        let pool = by_rank_form
            .get(&(target.0, desired_form))
            .filter(|list| !list.is_empty())
            .or_else(|| {
                by_rank_form
                    .iter()
                    .find(|((_, f), list)| *f == desired_form && !list.is_empty())
                    .map(|(_, list)| list)
            })
            .unwrap_or(&all_form1);
        if pool.is_empty() {
            continue;
        }
        let idx = cursor_per_cohort
            .entry((target.0, desired_form))
            .or_insert(0);
        let (chosen_id, chosen_el, chosen_line) = &pool[*idx % pool.len()];
        *idx += 1;

        if enemy_missing {
            stage.enemy_pet_id = chosen_id.clone();
            stage.per_win_rewards.element_stones.element = *chosen_el;
        }
        if milestone_missing {
            stage.milestone_pet_id = form1_by_line
                .get(chosen_line)
                .cloned()
                .unwrap_or_else(|| chosen_id.clone());
        }
    }
}

/// Scans `assets/intake/pet/<dir>/blueprint.json` in local dev mode and loads every Pet Studio
/// blueprint whose corresponding `assets/runtime/pet/<dir>/qa_report.json` has `"validated": true`.
#[must_use]
pub fn load_validated_local_pet_blueprints(repo_root: &Path) -> Vec<Value> {
    let intake_dir = repo_root.join("assets/intake/pet");
    let runtime_dir = repo_root.join("assets/runtime/pet");
    let Ok(entries) = fs::read_dir(intake_dir) else {
        return Vec::new();
    };
    let mut dirs: Vec<_> = entries
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
        .collect();
    dirs.sort_by_key(|entry| entry.file_name());

    let mut out = Vec::new();
    for entry in dirs {
        let key = entry.file_name();
        let qa_path = runtime_dir.join(&key).join("qa_report.json");
        let bp_path = entry.path().join("blueprint.json");
        let Ok(qa_raw) = fs::read_to_string(qa_path) else {
            continue;
        };
        let Ok(qa_json) = serde_json::from_str::<Value>(&qa_raw) else {
            continue;
        };
        if qa_json.get("validated").and_then(Value::as_bool) != Some(true) {
            continue;
        }
        let Ok(bp_raw) = fs::read_to_string(bp_path) else {
            continue;
        };
        if let Ok(bp_json) = serde_json::from_str::<Value>(&bp_raw) {
            out.push(bp_json);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use pokiwar_combat_core::start_match;
    use serde_json::json;

    use super::*;
    use crate::{PlayerProfile, build_pve_match_config, default_catalog_dir, evolve_pet};

    #[allow(clippy::too_many_arguments)]
    fn sample_bp_v34(
        id: &str,
        name: &str,
        element: &str,
        rank: &str,
        form: u8,
        next_pet_id: Option<&str>,
        stats: (u64, u64, u64),
        card: Option<(&str, u64, u64)>,
    ) -> Value {
        let (hp, atk, def) = stats;
        let skill_cards = card
            .map(|(card_id, mana, rage)| {
                vec![json!({
                    "id": card_id,
                    "name": format!("{name} Art"),
                    "cost": { "mana": mana, "rage": rage, "elemental_charge": 10 },
                    "cooldown_turns": 3,
                    "description": format!("Ky nang cua {name}"),
                    "execution_sequence": []
                })]
            })
            .unwrap_or_default();
        json!({
            "schema_version": "3.4.0",
            "pet": {
                "id": id,
                "name": name,
                "element": element,
                "rank": rank,
                "form": form,
                "progression_type": "evolvable",
                "design_axes": { "motion_rig": "grounded_agile", "rank": rank, "form": form },
                "evolution": next_pet_id.map(|next| json!({ "next_pet_id": next, "min_level": if form == 1 { 10 } else { 20 } })),
                "base_stats": { "hp": hp, "atk": atk, "def": def, "speed": 100 + u64::from(form) * 7, "max_shield": 400 + u64::from(form) * 70 }
            },
            "choreography": {
                "motion_rig": "grounded_agile",
                "normal_attack": { "impact_vfx": format!("vfx_{id}") }
            },
            "skill_cards": skill_cards
        })
    }

    #[test]
    fn merges_sub_s_three_form_line_without_collapsing_ranks_and_skips_incomplete_draft() {
        let base = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
        assert_eq!(base.pets.len(), 192);
        assert_eq!(base.cards.len(), 33);

        let overlay = BlueprintCatalogOverlay {
            released_blueprints: vec![
                sample_bp_v34(
                    "metal_aegis_01",
                    "Ferron",
                    "metal",
                    "B",
                    1,
                    Some("metal_aegis_02"),
                    (1160, 59, 38),
                    Some(("ferron_rage_01", 0, 90)),
                ),
                sample_bp_v34(
                    "metal_aegis_02",
                    "Aegiron",
                    "metal",
                    "B",
                    2,
                    Some("metal_aegis_03"),
                    (1350, 68, 45),
                    Some(("aegiron_rage_02", 0, 95)),
                ),
                sample_bp_v34(
                    "metal_aegis_03",
                    "Chronometal",
                    "metal",
                    "B",
                    3,
                    None,
                    (1560, 79, 52),
                    Some(("chronometal_rage_03", 0, 95)),
                ),
                // Incomplete 1-form draft must be skipped cleanly.
                sample_bp_v34(
                    "water_draft_01",
                    "Drafty",
                    "water",
                    "C",
                    1,
                    None,
                    (1020, 52, 33),
                    Some(("draft_rage", 0, 90)),
                ),
            ],
            disabled_pet_ids: vec![],
        };

        let merged = merge_blueprints_into_catalog(&base, &overlay).unwrap();
        assert_eq!(merged.pets.len(), base.pets.len() + 3);
        // Sub-S rank B line adds 0 Ultimate cards (SOP v3.4 Ultimate Unlock Gate).
        assert_eq!(merged.cards.len(), base.cards.len());
        assert_eq!(merged.pet("metal_aegis_01").unwrap().rank, PetRank::B);
        assert_eq!(merged.pet("metal_aegis_02").unwrap().rank, PetRank::B);
        assert_eq!(merged.pet("metal_aegis_03").unwrap().rank, PetRank::B);
        assert_eq!(merged.pet("metal_aegis_01").unwrap().form, 1);
        assert_eq!(merged.pet("metal_aegis_02").unwrap().form, 2);
        assert_eq!(merged.pet("metal_aegis_03").unwrap().form, 3);
        assert!(merged.pet("water_draft_01").is_none());

        let mut profile = PlayerProfile::new_starter(&merged, "metal_aegis_01").unwrap();
        let config = build_pve_match_config(&merged, &profile, "r1_s1", "metal_aegis_01").unwrap();
        assert!(start_match(77, &config).is_ok());

        // Evolve 01 -> 02 -> 03 cleanly inside Rank B.
        profile.owned_pets.get_mut("metal_aegis_01").unwrap().level = 10;
        profile.beri = 50_000;
        profile.spirit_essence = 100;
        profile.guardian_soul = 100;
        profile.element_stones.metal = 100;
        profile.pet_shards.insert("metal_aegis_line".into(), 100);
        let evo1 = evolve_pet(&merged, &mut profile, "metal_aegis_01").unwrap();
        assert_eq!(evo1.to_pet_id, "metal_aegis_02");
        assert_eq!(evo1.rank, PetRank::B);
        assert_eq!((evo1.from_form, evo1.to_form), (1, 2));
        profile.owned_pets.get_mut("metal_aegis_02").unwrap().level = 20;
        let evo2 = evolve_pet(&merged, &mut profile, "metal_aegis_02").unwrap();
        assert_eq!(evo2.to_pet_id, "metal_aegis_03");
        assert_eq!(evo2.rank, PetRank::B);
        assert_eq!((evo2.from_form, evo2.to_form), (2, 3));
    }

    #[test]
    fn merges_s_plus_three_form_line_with_three_ultimate_cards_across_all_11_ranks() {
        let base = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
        let overlay = BlueprintCatalogOverlay {
            released_blueprints: vec![
                sample_bp_v34(
                    "fire_solaris_01",
                    "Solaris Hatchling",
                    "fire",
                    "legendary",
                    1,
                    Some("fire_solaris_02"),
                    (1680, 86, 58),
                    Some(("solaris_ult_01", 44, 0)),
                ),
                sample_bp_v34(
                    "fire_solaris_02",
                    "Solaris Regent",
                    "fire",
                    "legendary",
                    2,
                    Some("fire_solaris_03"),
                    (1950, 100, 66),
                    Some(("solaris_ult_02", 45, 0)),
                ),
                sample_bp_v34(
                    "fire_solaris_03",
                    "Solaris Emperor",
                    "fire",
                    "legendary",
                    3,
                    None,
                    (2260, 116, 76),
                    Some(("solaris_ult_03", 46, 0)),
                ),
            ],
            disabled_pet_ids: vec![],
        };
        let merged = merge_blueprints_into_catalog(&base, &overlay).unwrap();
        assert_eq!(merged.pets.len(), base.pets.len() + 3);
        // S+ Legendary 3-form line adds 3 Ultimate cards (Forms 1, 2, and 3).
        assert_eq!(merged.cards.len(), base.cards.len() + 3);
        for (id, form) in [
            ("fire_solaris_01", 1),
            ("fire_solaris_02", 2),
            ("fire_solaris_03", 3),
        ] {
            let p = merged.pet(id).unwrap();
            assert_eq!(p.rank, PetRank::Legendary);
            assert_eq!(p.form, form);
            assert!(merged.ultimate_card_for_pet(id).unwrap().is_some());
        }
    }

    #[test]
    fn overlays_display_name_and_respects_disabled_line_safely() {
        let base = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
        let starter_id = base.default_starter_pet_id().unwrap().to_string();
        let rival_id = base.default_rival_pet_id(&starter_id).unwrap().to_string();
        let overlay = BlueprintCatalogOverlay {
            released_blueprints: vec![],
            disabled_pet_ids: vec![rival_id.clone()],
        };
        let pruned = merge_blueprints_into_catalog(&base, &overlay).unwrap();
        assert_eq!(pruned.pets.len(), base.pets.len() - 3);
        assert!(pruned.pet(&starter_id).is_some());
        assert!(pruned.pet(&rival_id).is_none());
    }

    #[test]
    fn skips_legacy_standalone_fixed_legendary_blueprints_preserving_three_form_invariant() {
        let base = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
        let legacy_boss = json!({
            "schema_version": "3.3.0",
            "pet": {
                "id": "boss_legacy_solo",
                "name": "Legacy Solo",
                "element": "metal",
                "tier": "S",
                "progression_type": "fixed_legendary",
                "evolution": null,
                "base_stats": { "hp": 1620, "atk": 78, "def": 46, "speed": 106, "max_shield": 520 }
            }
        });
        let merged = merge_blueprints_into_catalog(
            &base,
            &BlueprintCatalogOverlay {
                released_blueprints: vec![legacy_boss],
                disabled_pet_ids: vec![],
            },
        )
        .unwrap();
        assert_eq!(merged.pets.len(), base.pets.len());
        assert!(merged.pet("boss_legacy_solo").is_none());
    }
}
