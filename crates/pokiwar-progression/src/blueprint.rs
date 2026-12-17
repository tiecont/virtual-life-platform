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
    CardCatalogEntry, LoadoutCatalogEntry, PassiveCatalogEntry, PetCatalogEntry, PetTier,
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
    tier_raw: String,
    progression_type: String,
    next_pet_id: Option<String>,
    rig_archetype: RigArchetype,
    vfx_profile: String,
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
    ult_base_mega: u32,
    ult_per_el_mega: u32,
    passive_label: &'static str,
}

const fn element_template(element: Element) -> ElementTemplate {
    match element {
        Element::Metal => ElementTemplate {
            status_kind: StatusKind::AtkUp,
            status_pm: 160,
            rage_surge_base: 84,
            ult_base_s: 126,
            ult_base_mega: 92,
            ult_per_el_mega: 15,
            passive_label: "Bản Năng Lôi Kim",
        },
        Element::Wood => ElementTemplate {
            status_kind: StatusKind::Poison,
            status_pm: 32,
            rage_surge_base: 80,
            ult_base_s: 120,
            ult_base_mega: 88,
            ult_per_el_mega: 15,
            passive_label: "Sinh Mệnh Cổ Thụ",
        },
        Element::Water => ElementTemplate {
            status_kind: StatusKind::ShieldRegen,
            status_pm: 180,
            rage_surge_base: 80,
            ult_base_s: 118,
            ult_base_mega: 88,
            ult_per_el_mega: 15,
            passive_label: "Thủy Triều Hộ Mệnh",
        },
        Element::Fire => ElementTemplate {
            status_kind: StatusKind::Burn,
            status_pm: 32,
            rage_surge_base: 84,
            ult_base_s: 128,
            ult_base_mega: 86,
            ult_per_el_mega: 15,
            passive_label: "Huyết Hồn Chước Viêm",
        },
        Element::Earth => ElementTemplate {
            status_kind: StatusKind::DefUp,
            status_pm: 180,
            rage_surge_base: 78,
            ult_base_s: 120,
            ult_base_mega: 94,
            ult_per_el_mega: 16,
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
            .unwrap_or(2)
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
    let tier_raw = non_empty_str(pet.get("tier")).unwrap_or_default();
    let progression_type = non_empty_str(pet.get("progression_type")).unwrap_or_default();
    let next_pet_id = non_empty_str(pet.pointer("/evolution/next_pet_id"));

    let stats = pet
        .get("base_stats")
        .or_else(|| raw.pointer("/combat_profile/base_stats"));
    let raw_hp = stats
        .and_then(|s| s.get("hp").or_else(|| s.get("max_hp")))
        .and_then(Value::as_u64)
        .unwrap_or(1220) as u32;
    let raw_atk = stats
        .and_then(|s| s.get("atk"))
        .and_then(Value::as_u64)
        .unwrap_or(58) as u32;
    let raw_def = stats
        .and_then(|s| s.get("def"))
        .and_then(Value::as_u64)
        .unwrap_or(36) as u32;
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

    let (rage_card, ult_card) = parse_skill_cards(raw);

    Some(ParsedBlueprint {
        id,
        name,
        element,
        tier_raw,
        progression_type,
        next_pet_id,
        rig_archetype: parse_rig_archetype(raw),
        vfx_profile,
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

fn derive_line_slug(basic_pet_id: &str, used_lines: &mut HashSet<String>) -> String {
    let base = basic_pet_id
        .strip_suffix("_01")
        .or_else(|| basic_pet_id.strip_suffix("_1"))
        .unwrap_or(basic_pet_id);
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
struct TierStatBands {
    hp: (u32, u32, u32),
    atk: (u32, u32, u32),
    def: (u32, u32, u32),
    speed: (u32, u32, u32),
    shield: (u32, u32, u32),
}

const fn tier_bands(tier: PetTier) -> TierStatBands {
    match tier {
        PetTier::Basic => TierStatBands {
            hp: (1100, 1220, 1380),
            atk: (52, 58, 70),
            def: (26, 36, 44),
            speed: (88, 98, 108),
            shield: (380, 420, 480),
        },
        PetTier::S => TierStatBands {
            hp: (1460, 1600, 1780),
            atk: (68, 74, 88),
            def: (36, 46, 56),
            speed: (96, 106, 118),
            shield: (460, 520, 590),
        },
        PetTier::Mega => TierStatBands {
            hp: (1860, 2040, 2280),
            atk: (84, 92, 108),
            def: (46, 58, 70),
            speed: (104, 114, 128),
            shield: (560, 620, 700),
        },
    }
}

fn normalize_single_stats(bp: &ParsedBlueprint, tier: PetTier) -> (u32, u32, u32, u32, u32) {
    let scale_down = bp.raw_atk > 108;
    let bands = tier_bands(tier);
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
    let hp = bp.raw_hp.clamp(bands.hp.0, bands.hp.2);
    let atk = raw_atk.clamp(bands.atk.0, bands.atk.2);
    let def = raw_def.clamp(bands.def.0, bands.def.2);
    let speed = bp
        .raw_speed
        .unwrap_or(bands.speed.1)
        .clamp(bands.speed.0, bands.speed.2);
    let shield = bp
        .raw_max_shield
        .unwrap_or(bands.shield.1)
        .clamp(bands.shield.0, bands.shield.2);
    (hp, atk, def, speed, shield)
}

fn fixed_legendary_tier(tier_raw: &str) -> PetTier {
    match tier_raw.trim().to_ascii_lowercase().as_str() {
        "mega" | "mega_s" | "galaxy" | "galaxy_awakened" | "titan" | "ancient"
        | "special_fantasy" => PetTier::Mega,
        _ => PetTier::S,
    }
}

fn normalize_trio_stats(forms: [&ParsedBlueprint; 3]) -> [(u32, u32, u32, u32, u32); 3] {
    // Some legacy Pet Studio blueprints store ATK on ~140 scale; normalize to Pokiwar combat scale.
    let scale_down = forms[0].raw_atk > 95;
    let mut resolved = [(0u32, 0u32, 0u32, 0u32, 0u32); 3];
    for (idx, (bp, tier)) in forms.iter().zip(PetTier::ALL).enumerate() {
        let bands = tier_bands(tier);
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
        let hp = bp.raw_hp.clamp(bands.hp.0, bands.hp.2);
        let atk = raw_atk.clamp(bands.atk.0, bands.atk.2);
        let def = raw_def.clamp(bands.def.0, bands.def.2);
        let speed = bp
            .raw_speed
            .unwrap_or(bands.speed.1)
            .clamp(bands.speed.0, bands.speed.2);
        let shield = bp
            .raw_max_shield
            .unwrap_or(bands.shield.1)
            .clamp(bands.shield.0, bands.shield.2);
        resolved[idx] = (hp, atk, def, speed, shield);
    }
    // Enforce strictly increasing Basic < S < Mega stats as required by validate_pets.
    for idx in 1..3 {
        let prev = resolved[idx - 1];
        let cur = &mut resolved[idx];
        cur.0 = cur.0.max(prev.0 + 180);
        cur.1 = cur.1.max(prev.1 + 12);
        cur.2 = cur.2.max(prev.2 + 8);
        cur.3 = cur.3.max(prev.3 + 5);
        cur.4 = cur.4.max(prev.4 + 60);
    }
    resolved
}

fn synthesize_passive(
    bp: &ParsedBlueprint,
    tier: PetTier,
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
    let tier_bump = match tier {
        PetTier::Basic => 0u16,
        PetTier::S => 20,
        PetTier::Mega => 40,
    };
    let (effect, fallback_desc) = match bp.element {
        Element::Earth | Element::Water => {
            let amount = match tier {
                PetTier::Basic => 36,
                PetTier::S => 54,
                PetTier::Mega => 72,
            };
            (
                PassiveEffect::TurnStartShield { amount },
                format!("Khởi đầu mỗi lượt nhận thêm {amount} Khiên nguyên tố."),
            )
        }
        Element::Metal => {
            let bonus_pm = 140 + tier_bump;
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
                magnitude_pm: tpl.status_pm + (tier_bump / 5),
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
    tier: PetTier,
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
    let tier_bonus = match tier {
        PetTier::Basic => 0u32,
        PetTier::S => 16,
        PetTier::Mega => 32,
    };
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
        base: tpl.rage_surge_base + tier_bonus,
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
    tier: PetTier,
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
            "Thẻ Ultimate của {}: giải phóng sức mạnh {}.",
            bp.name,
            element_name(bp.element)
        )
    });
    let mana = card_meta.map(|c| c.mana.clamp(28, 45)).unwrap_or(35);
    let elemental_charge = card_meta.map(|c| c.elemental_charge.min(20)).unwrap_or(10);
    let cooldown = card_meta.map(|c| c.cooldown.clamp(2, 4)).unwrap_or(3);
    let use_surge = tier == PetTier::Mega || card_meta.is_some_and(|c| c.uses_board_op);

    let effect = if use_surge && tier == PetTier::Mega {
        LoadoutCardEffect::BoardSurge {
            base: tpl.ult_base_mega,
            per_elemental: tpl.ult_per_el_mega,
            target_status: matches!(tpl.status_kind, StatusKind::Burn | StatusKind::Poison)
                .then_some(StatusInstance {
                    kind: tpl.status_kind,
                    magnitude_pm: tpl.status_pm,
                    remaining_turns: 2,
                }),
        }
    } else if matches!(bp.element, Element::Water) && tier == PetTier::S {
        LoadoutCardEffect::GemTransform {
            from_gem: GemKind::Shield,
            to_gem: GemKind::Elemental,
        }
    } else {
        LoadoutCardEffect::PowerStrike {
            base: if tier == PetTier::Mega {
                tpl.ult_base_s + 18
            } else {
                tpl.ult_base_s
            },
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
        pet_tier: tier,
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

/// Discovers complete 3-form Pet Studio evolution chains in `overlay`, synthesizes or updates
/// 4-layer catalog entries cleanly, and returns a re-validated [`ProgressionCatalog`].
///
/// Incomplete 1-form or 2-form drafts are skipped automatically so unfinished studio assets never
/// break catalog invariants. Disabled lines are pruned only while >= 1 complete 3-form line remains.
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
        let mut evolvable_lines: HashSet<String> = HashSet::new();
        for pet in &bundle.pets_file.pets {
            lines_by_name
                .entry(pet.evolution_line.clone())
                .or_default()
                .push(pet.id.clone());
            if !pet.fixed_legendary {
                evolvable_lines.insert(pet.evolution_line.clone());
            }
        }
        let disabled_lines: HashSet<String> = lines_by_name
            .iter()
            .filter(|(_, ids)| ids.iter().any(|id| disabled.contains(id.as_str())))
            .map(|(line, _)| line.clone())
            .collect();
        let active_evolvable_remaining = evolvable_lines
            .iter()
            .filter(|line| !disabled_lines.contains(*line))
            .count();

        if !disabled_lines.is_empty() && active_evolvable_remaining >= 1 {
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

    // 2. Parse valid Pet Studio blueprints and index by ID.
    let mut bp_by_id: BTreeMap<String, ParsedBlueprint> = BTreeMap::new();
    let mut pointed_to: HashSet<String> = HashSet::new();
    for raw in &overlay.released_blueprints {
        if let Some(bp) = parse_blueprint(raw) {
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

    // 3. Reconstruct complete 3-form chains (root -> mid -> apex with apex.next_pet_id == None).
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

        let line_id = derive_line_slug(root_id, &mut used_lines);
        let stats = normalize_trio_stats([root_bp, mid_bp, apex_bp]);
        let tiers = [PetTier::Basic, PetTier::S, PetTier::Mega];
        let forms = [root_bp, mid_bp, apex_bp];

        for idx in 0..3 {
            let bp = forms[idx];
            let tier = tiers[idx];
            let (hp, atk, def, speed, shield) = stats[idx];
            let evolves_from = match idx {
                0 => None,
                1 => Some(root_bp.id.clone()),
                _ => Some(mid_bp.id.clone()),
            };

            let passive = synthesize_passive(bp, tier, &mut used_passive_ids);
            let rage = synthesize_rage_skill(bp, tier, &mut used_rage_ids);
            let ultimate_card_id = if tier == PetTier::Basic {
                None
            } else {
                let card = synthesize_ultimate_card(bp, tier, &mut used_card_ids);
                let card_id = card.id.clone();
                bundle.cards_file.cards.push(card);
                Some(card_id)
            };

            bundle.skills_file.passives.push(passive.clone());
            bundle.skills_file.rage_skills.push(rage.clone());
            bundle.pets_file.pets.push(PetCatalogEntry {
                id: bp.id.clone(),
                name: bp.name.clone(),
                element: bp.element,
                tier,
                evolution_line: line_id.clone(),
                evolves_from,
                rig_archetype: bp.rig_archetype,
                vfx_profile: bp.vfx_profile.clone(),
                fixed_legendary: false,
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

    // 3b. Discover standalone fixed_legendary Boss blueprints (progression_type == "fixed_legendary", evolution == null).
    for (boss_id, boss_bp) in &bp_by_id {
        if boss_bp.progression_type != "fixed_legendary"
            || boss_bp.next_pet_id.is_some()
            || pointed_to.contains(boss_id)
            || disabled.contains(boss_id.as_str())
        {
            continue;
        }
        if let Some(existing) = bundle.pets_file.pets.iter_mut().find(|p| p.id == *boss_id) {
            existing.name = boss_bp.name.clone();
            existing.rig_archetype = boss_bp.rig_archetype;
            if !boss_bp.vfx_profile.is_empty() {
                existing.vfx_profile = boss_bp.vfx_profile.clone();
            }
            continue;
        }

        let tier = fixed_legendary_tier(&boss_bp.tier_raw);
        let line_id = derive_line_slug(boss_id, &mut used_lines);
        let (hp, atk, def, speed, shield) = normalize_single_stats(boss_bp, tier);
        let passive = synthesize_passive(boss_bp, tier, &mut used_passive_ids);
        let rage = synthesize_rage_skill(boss_bp, tier, &mut used_rage_ids);
        let card = synthesize_ultimate_card(boss_bp, tier, &mut used_card_ids);
        let card_id = card.id.clone();

        bundle.cards_file.cards.push(card);
        bundle.skills_file.passives.push(passive.clone());
        bundle.skills_file.rage_skills.push(rage.clone());
        bundle.pets_file.pets.push(PetCatalogEntry {
            id: boss_bp.id.clone(),
            name: boss_bp.name.clone(),
            element: boss_bp.element,
            tier,
            evolution_line: line_id,
            evolves_from: None,
            rig_archetype: boss_bp.rig_archetype,
            vfx_profile: boss_bp.vfx_profile.clone(),
            fixed_legendary: true,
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
            crit_rate_pm: 100,
            crit_dmg_pm: 1550,
            crit_resist_pm: 0,
            lifesteal_pm: 0,
            heal_shield_pm: 1000,
            thorns_pm: 0,
            mana_efficiency_pm: 1000,
            rage_efficiency_pm: 1000,
        });
        bundle.loadouts_file.loadouts.push(LoadoutCatalogEntry {
            pet_id: boss_bp.id.clone(),
            element: boss_bp.element,
            passive_id: passive.id,
            rage_skill_id: rage.id,
            ultimate_card_id: Some(card_id),
        });
    }

    // 4. Rebalance campaign stage assignments across active lines so all lines appear and no dead IDs remain.
    weave_campaigns_across_active_pets(&mut bundle);

    ProgressionCatalog::from_live_bundle(bundle)
}

fn weave_campaigns_across_active_pets(bundle: &mut crate::LiveCatalogBundle) {
    let valid_pet_ids: HashSet<&str> = bundle
        .pets_file
        .pets
        .iter()
        .map(|p| p.id.as_str())
        .collect();
    let mut by_tier: HashMap<PetTier, Vec<&PetCatalogEntry>> = HashMap::new();
    for pet in &bundle.pets_file.pets {
        if !pet.fixed_legendary {
            by_tier.entry(pet.tier).or_default().push(pet);
        }
    }

    let mut region_tier: HashMap<&str, PetTier> = HashMap::new();
    for region in &bundle.campaigns_file.regions {
        region_tier.insert(region.id.as_str(), region.recommended_tier);
    }

    let mut cursor_per_tier: HashMap<PetTier, usize> = HashMap::new();
    for stage in &mut bundle.campaigns_file.stages {
        let tier = region_tier
            .get(stage.region_id.as_str())
            .copied()
            .unwrap_or(PetTier::Basic);
        let pool = by_tier
            .get(&tier)
            .filter(|list| !list.is_empty())
            .or_else(|| Some(&by_tier[&PetTier::Basic]));
        let Some(pool) = pool else { continue };
        let line_count = pool.len();

        let enemy_missing = !valid_pet_ids.contains(stage.enemy_pet_id.as_str());
        let milestone_missing = !valid_pet_ids.contains(stage.milestone_pet_id.as_str());
        let should_weave_new = stage.stage_kind == StageKind::Pet && line_count > 2;

        if enemy_missing || milestone_missing || should_weave_new {
            let idx = cursor_per_tier.entry(tier).or_insert(0);
            let chosen = pool[*idx % pool.len()];
            *idx += 1;
            if enemy_missing || should_weave_new {
                stage.enemy_pet_id = chosen.id.clone();
                stage.per_win_rewards.element_stones.element = chosen.element;
            }
            if milestone_missing || should_weave_new {
                stage.milestone_pet_id = chosen.id.clone();
            }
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

    fn sample_bp(
        id: &str,
        name: &str,
        element: &str,
        next_pet_id: Option<&str>,
        stats: (u64, u64, u64),
        card: (&str, u64, u64),
    ) -> Value {
        let (hp, atk, def) = stats;
        let (card_id, mana, rage) = card;
        json!({
            "schema_version": "3.3.0",
            "pet": {
                "id": id,
                "name": name,
                "element": element,
                "tier": "common_1",
                "progression_type": "evolvable",
                "design_axes": { "motion_rig": "grounded_agile" },
                "evolution": next_pet_id.map(|next| json!({ "next_pet_id": next, "min_level": 10 })),
                "base_stats": { "hp": hp, "atk": atk, "def": def, "speed": 100, "max_shield": 430 }
            },
            "choreography": {
                "motion_rig": "grounded_agile",
                "normal_attack": { "impact_vfx": format!("vfx_{id}") }
            },
            "skill_cards": [
                {
                    "id": card_id,
                    "name": format!("{name} Art"),
                    "cost": { "mana": mana, "rage": rage, "elemental_charge": 10 },
                    "cooldown_turns": 3,
                    "description": format!("Ky nang cua {name}"),
                    "execution_sequence": []
                }
            ]
        })
    }

    #[test]
    fn merges_complete_three_form_blueprint_line_and_skips_incomplete_draft() {
        let base = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
        assert!(base.pets.len() >= 6);
        assert!(base.cards.len() >= 4);

        let overlay = BlueprintCatalogOverlay {
            released_blueprints: vec![
                sample_bp(
                    "metal_aegis_01",
                    "Ferron",
                    "metal",
                    Some("metal_aegis_02"),
                    (1210, 60, 36),
                    ("ferron_rage_01", 0, 90),
                ),
                sample_bp(
                    "metal_aegis_02",
                    "Aegiron",
                    "metal",
                    Some("metal_aegis_03"),
                    (1580, 75, 46),
                    ("aegis_steel_flash", 34, 0),
                ),
                sample_bp(
                    "metal_aegis_03",
                    "Chronometal",
                    "metal",
                    None,
                    (1990, 94, 58),
                    ("chrono_blade_storm", 38, 0),
                ),
                // Incomplete 1-form draft must be skipped cleanly.
                sample_bp(
                    "water_draft_01",
                    "Drafty",
                    "water",
                    None,
                    (1200, 55, 35),
                    ("draft_rage", 0, 90),
                ),
            ],
            disabled_pet_ids: vec![],
        };

        let merged = merge_blueprints_into_catalog(&base, &overlay).unwrap();
        assert_eq!(merged.pets.len(), base.pets.len() + 3);
        assert_eq!(merged.cards.len(), base.cards.len() + 2);
        assert!(merged.pet("metal_aegis_01").is_some());
        assert!(merged.pet("metal_aegis_02").is_some());
        assert!(merged.pet("metal_aegis_03").is_some());
        assert!(merged.pet("water_draft_01").is_none());

        let mut profile = PlayerProfile::new_starter(&merged, "metal_aegis_01").unwrap();
        let config = build_pve_match_config(&merged, &profile, "r1_s1", "metal_aegis_01").unwrap();
        assert!(start_match(77, &config).is_ok());

        // Verify newly synthesized line can evolve all the way 01 -> 02 -> 03 cleanly.
        profile.owned_pets.get_mut("metal_aegis_01").unwrap().level = 10;
        profile.beri = 50_000;
        profile.spirit_essence = 100;
        profile.guardian_soul = 100;
        profile.element_stones.metal = 100;
        profile.pet_shards.insert("metal_aegis_line".into(), 100);
        let evo1 = evolve_pet(&merged, &mut profile, "metal_aegis_01").unwrap();
        assert_eq!(evo1.to_pet_id, "metal_aegis_02");
        profile.owned_pets.get_mut("metal_aegis_02").unwrap().level = 20;
        let evo2 = evolve_pet(&merged, &mut profile, "metal_aegis_02").unwrap();
        assert_eq!(evo2.to_pet_id, "metal_aegis_03");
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
    fn discovers_standalone_fixed_legendary_boss_blueprints_and_rejects_evolution() {
        let base = ProgressionCatalog::load_from_dir(&default_catalog_dir()).unwrap();
        let boss_bp = json!({
            "schema_version": "3.3.0",
            "pet": {
                "id": "boss_test_chrono",
                "name": "Chronoreign",
                "element": "metal",
                "tier": "S",
                "progression_type": "fixed_legendary",
                "design_axes": { "motion_rig": "grounded_heavy" },
                "evolution": null,
                "base_stats": { "hp": 1620, "atk": 78, "def": 46, "speed": 106, "max_shield": 520 }
            },
            "choreography": {
                "motion_rig": "grounded_heavy",
                "normal_attack": { "impact_vfx": "vfx_boss_test_chrono" }
            },
            "skill_cards": [
                {
                    "id": "chrono_boss_decree",
                    "name": "Thiên Lôi Phán Quyết",
                    "cost": { "mana": 34, "rage": 0, "elemental_charge": 10 },
                    "cooldown_turns": 3,
                    "description": "Tuyệt kỹ Boss",
                    "execution_sequence": []
                }
            ]
        });

        let merged = merge_blueprints_into_catalog(
            &base,
            &BlueprintCatalogOverlay {
                released_blueprints: vec![boss_bp],
                disabled_pet_ids: vec![],
            },
        )
        .unwrap();
        assert_eq!(merged.pets.len(), base.pets.len() + 1);
        assert_eq!(merged.cards.len(), base.cards.len() + 1);
        let boss = merged.pet("boss_test_chrono").unwrap();
        assert!(boss.fixed_legendary);
        assert_eq!(boss.tier, PetTier::S);
        assert!(merged.next_evolution_pet("boss_test_chrono").is_none());

        let mut profile = PlayerProfile::new_starter(&merged, "fire_hac_viem_dao_01").unwrap();
        profile.owned_pets.insert(
            "boss_test_chrono".into(),
            crate::OwnedPet {
                pet_id: "boss_test_chrono".into(),
                level: 25,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        assert!(matches!(
            evolve_pet(&merged, &mut profile, "boss_test_chrono"),
            Err(ProgressionError::CannotEvolve { .. })
        ));
    }
}
