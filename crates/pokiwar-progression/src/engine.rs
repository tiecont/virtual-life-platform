use pokiwar_combat_core::{
    CombatConfig, DEFAULT_SECOND_ACTOR_BONUS_MANA, DEFAULT_SECOND_ACTOR_BONUS_SHIELD, Element,
    LoadoutCard, LoadoutCardEffect, PassiveSkillConfig, PetConfig, RageSkillConfig,
};

use crate::{
    catalog::{ALL_ELEMENTS, OrbRewardKind, PetRank, ProgressionCatalog, StageKind, element_name},
    error::ProgressionError,
    model::{
        BatchOrbOpenOutcome, CaptureOrbInventory, CardCraftOutcome, CardEquipOutcome,
        CardUpgradeOutcome, EvolutionOutcome, LevelUpOutcome, OrbOpenOutcome, OrbRewardOutcome,
        OwnedCard, OwnedPet, PetGrantOutcome, PlayerProfile, PlayerSquads, SquadUpdateOutcome,
        StageWinOutcome,
    },
    rng::SplitMix64,
};

#[must_use]
const fn scale_cost_u32(base: u32, mul_pm: u32) -> u32 {
    ((base as u64 * mul_pm as u64 + 500) / 1000) as u32
}

#[must_use]
const fn scale_cost_u64(base: u64, mul_pm: u32) -> u64 {
    (base * mul_pm as u64 + 500) / 1000
}

pub const MAX_CARD_LEVEL: u8 = 5;

/// Scales a [`LoadoutCard`] for `level` (`1..=MAX_CARD_LEVEL`) using pure integer permille math.
#[must_use]
pub fn scale_card_for_level(card: &LoadoutCard, level: u8) -> LoadoutCard {
    let clamped = level.clamp(1, MAX_CARD_LEVEL);
    if clamped == 1 {
        return card.clone();
    }
    let mult_pm = 1000u32 + u32::from(clamped - 1) * 100;
    let scale_u32 = |v: u32| -> u32 { ((u64::from(v) * u64::from(mult_pm)) / 1000) as u32 };
    let scale_u16_capped = |v: u16, cap: u16| -> u16 {
        let scaled = ((u64::from(v) * u64::from(mult_pm)) / 1000) as u16;
        scaled.min(cap)
    };

    let mut scaled = card.clone();
    if let Some(impact) = &mut scaled.board_impact {
        impact.bonus_per_gem = scale_u16_capped(impact.bonus_per_gem, 100);
    }
    match &mut scaled.effect {
        LoadoutCardEffect::PowerStrike { base, .. } => {
            *base = scale_u32(*base);
        }
        LoadoutCardEffect::BoardSurge {
            base,
            per_elemental,
            ..
        } => {
            *base = scale_u32(*base);
            *per_elemental = scale_u32(*per_elemental);
        }
        LoadoutCardEffect::GuardBuff { shield, .. } => {
            *shield = scale_u32(*shield);
        }
        LoadoutCardEffect::ResourceDrain {
            mana_limit,
            rage_limit,
            ..
        } => {
            *mana_limit = scale_u16_capped(*mana_limit, 100);
            *rage_limit = scale_u16_capped(*rage_limit, 100);
        }
        LoadoutCardEffect::GemTransform { .. } => {
            if clamped >= 3 {
                scaled.cost.mana = scaled.cost.mana.saturating_sub(5).max(15);
            }
            if clamped >= 5 {
                scaled.cooldown = scaled.cooldown.saturating_sub(1).max(1);
            }
        }
    }
    scaled
}

/// Resolves combat stats, ultimate/equipped card (scaled by card level), rage skill, and passive for an owned Pet.
pub fn resolve_pet_combat_unit(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    pet_id: &str,
) -> Result<
    (
        PetConfig,
        Option<LoadoutCard>,
        RageSkillConfig,
        PassiveSkillConfig,
    ),
    ProgressionError,
> {
    let pet_entry = catalog
        .pet(pet_id)
        .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;
    let owned_pet = profile
        .owned_pets
        .get(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;
    let mut pet_config = catalog.effective_pet_config(pet_id, owned_pet.level)?;
    crate::runes::apply_pet_build_bonuses(catalog, profile, owned_pet, &mut pet_config);
    let rage = catalog.rage_skill_for_pet(pet_id)?;
    let passive = catalog.passive_for_pet(pet_id)?;

    // SOP v3.4 Ultimate Unlock Gate: Sub-S (D..A) Pets never equip or fire Ultimate cards.
    let card = if !pet_entry.rank.has_ultimate() {
        None
    } else if let Some(equipped_id) = &owned_pet.equipped_card_id {
        let owned_card = profile
            .owned_cards
            .get(equipped_id)
            .ok_or_else(|| ProgressionError::CardNotOwned(equipped_id.clone()))?;
        let entry = catalog
            .card(equipped_id)
            .ok_or_else(|| ProgressionError::CardNotFound(equipped_id.clone()))?;
        if entry.pet_rank != pet_entry.rank
            || entry.pet_form != pet_entry.form
            || entry
                .owner_pet_id
                .as_deref()
                .is_some_and(|owner| owner != pet_id)
        {
            catalog.ultimate_card_for_pet(pet_id)?.map(|default_card| {
                let level = profile
                    .owned_cards
                    .get(&default_card.id)
                    .map_or(1, |c| c.level);
                scale_card_for_level(&default_card, level)
            })
        } else {
            Some(scale_card_for_level(
                &entry.to_loadout_card(),
                owned_card.level,
            ))
        }
    } else {
        catalog.ultimate_card_for_pet(pet_id)?.map(|default_card| {
            let level = profile
                .owned_cards
                .get(&default_card.id)
                .map_or(1, |c| c.level);
            scale_card_for_level(&default_card, level)
        })
    };

    Ok((pet_config, card, rage, passive))
}

/// Returns whether `stage_id` is unlocked under `profile`'s current clear history.
pub fn is_stage_unlocked(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    stage_id: &str,
) -> Result<bool, ProgressionError> {
    let stage = catalog
        .stage(stage_id)
        .ok_or_else(|| ProgressionError::StageNotFound(stage_id.to_string()))?;
    Ok(match &stage.unlock_after_stage_id {
        None => true,
        Some(prereq) => profile
            .stage_progress
            .get(prereq)
            .is_some_and(|progress| progress.wins >= 1),
    })
}

/// Builds a deterministic [`CombatConfig`] for a PvE battle in `stage_id`.
///
/// The player side uses `player_pet_id`'s current level-scaled stats and loadout;
/// the opponent side uses `stage.enemy_pet_id` scaled to `stage.enemy_level`.
pub fn build_pve_match_config(
    catalog: &ProgressionCatalog,
    profile: &PlayerProfile,
    stage_id: &str,
    player_pet_id: &str,
) -> Result<CombatConfig, ProgressionError> {
    let stage = catalog
        .stage(stage_id)
        .ok_or_else(|| ProgressionError::StageNotFound(stage_id.to_string()))?;
    if !is_stage_unlocked(catalog, profile, stage_id)? {
        return Err(ProgressionError::StageLocked {
            stage_id: stage_id.to_string(),
            required_stage_id: stage.unlock_after_stage_id.clone().unwrap_or_default(),
        });
    }

    let (player_config, player_ultimate, player_rage, player_passive) =
        resolve_pet_combat_unit(catalog, profile, player_pet_id)?;
    let enemy_config = catalog.effective_pet_config(&stage.enemy_pet_id, stage.enemy_level)?;
    let enemy_ultimate = catalog.ultimate_card_for_pet(&stage.enemy_pet_id)?;
    let enemy_rage = catalog.rage_skill_for_pet(&stage.enemy_pet_id)?;
    let enemy_passive = catalog.passive_for_pet(&stage.enemy_pet_id)?;

    let mut config = CombatConfig::from_four_layer(
        60,
        player_config,
        enemy_config,
        [Some(player_passive), Some(enemy_passive)],
        [Some(player_rage), Some(enemy_rage)],
        [player_ultimate, enemy_ultimate],
        None,
    );
    config.second_actor_bonus_mana = DEFAULT_SECOND_ACTOR_BONUS_MANA;
    config.second_actor_bonus_shield = DEFAULT_SECOND_ACTOR_BONUS_SHIELD;
    config.second_actor_bonus_rage = pokiwar_combat_core::DEFAULT_SECOND_ACTOR_BONUS_RAGE;
    Ok(config)
}

/// Grants a Pet to `profile` or converts a duplicate into evolution-line Pet Shards.
pub(crate) fn grant_pet_or_shards(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    pet_id: &str,
) -> Result<PetGrantOutcome, ProgressionError> {
    let pet = catalog
        .pet(pet_id)
        .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;

    if profile.owned_pets.contains_key(&pet.id) {
        let shards = catalog
            .progression
            .duplicate_shard_conversion
            .for_rank(pet.rank);
        let entry = profile
            .pet_shards
            .entry(pet.evolution_line.clone())
            .or_insert(0);
        *entry = entry.saturating_add(shards);
        Ok(PetGrantOutcome::ConvertedDuplicateToShards {
            pet_id: pet.id.clone(),
            evolution_line: pet.evolution_line.clone(),
            shards_awarded: shards,
        })
    } else {
        profile.owned_pets.insert(
            pet.id.clone(),
            OwnedPet {
                pet_id: pet.id.clone(),
                level: 1,
                exp: 0,
                equipped_card_id: None,
                star_rank: 1,
                equipped_runes: std::collections::BTreeMap::new(),
            },
        );
        if profile.active_pet_id.is_none() {
            profile.active_pet_id = Some(pet.id.clone());
        }
        Ok(PetGrantOutcome::UnlockedNew {
            pet_id: pet.id.clone(),
        })
    }
}

/// Records a victorious PvE stage clear, awarding rewards, milestone Pet/shards, and unlocks.
pub fn record_stage_victory(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    stage_id: &str,
    victor_pet_id: &str,
) -> Result<StageWinOutcome, ProgressionError> {
    let stage = catalog
        .stage(stage_id)
        .ok_or_else(|| ProgressionError::StageNotFound(stage_id.to_string()))?;
    if !is_stage_unlocked(catalog, profile, stage_id)? {
        return Err(ProgressionError::StageLocked {
            stage_id: stage_id.to_string(),
            required_stage_id: stage.unlock_after_stage_id.clone().unwrap_or_default(),
        });
    }
    if !profile.owned_pets.contains_key(victor_pet_id) {
        return Err(ProgressionError::PetNotOwned(victor_pet_id.to_string()));
    }
    // Verify milestone Pet exists before mutating state.
    if catalog.pet(&stage.milestone_pet_id).is_none() {
        return Err(ProgressionError::PetNotFound(
            stage.milestone_pet_id.clone(),
        ));
    }

    let rewards = stage.per_win_rewards;
    profile.beri = profile.beri.saturating_add(rewards.beri);
    profile.spirit_essence = profile
        .spirit_essence
        .saturating_add(rewards.spirit_essence);
    profile.guardian_soul = profile.guardian_soul.saturating_add(rewards.guardian_soul);
    profile.element_stones.add(
        rewards.element_stones.element,
        rewards.element_stones.amount,
    );

    profile.capture_orbs.add(1, rewards.capture_orbs.tier1)?;
    profile.capture_orbs.add(2, rewards.capture_orbs.tier2)?;
    profile.capture_orbs.add(3, rewards.capture_orbs.tier3)?;

    let victor = profile
        .owned_pets
        .get_mut(victor_pet_id)
        .expect("victor_pet_id checked above");
    victor.exp = victor.exp.saturating_add(rewards.exp);
    profile.activity.total_pve_wins = profile.activity.total_pve_wins.saturating_add(1);

    let progress = profile.stage_progress.entry(stage.id.clone()).or_default();
    progress.wins = progress.wins.saturating_add(1);
    let total_wins = progress.wins;
    let should_claim_milestone = !progress.milestone_claimed && total_wins >= stage.required_wins;
    if should_claim_milestone {
        progress.milestone_claimed = true;
    }

    let milestone_pet = if should_claim_milestone {
        Some(grant_pet_or_shards(
            catalog,
            profile,
            &stage.milestone_pet_id,
        )?)
    } else {
        None
    };

    let unlocked_stage_ids = if total_wins == 1 {
        if stage.stage_kind == StageKind::Boss
            && let Some(card_id) = catalog
                .loadout_for_pet(&stage.enemy_pet_id)?
                .ultimate_card_id
                .as_ref()
        {
            profile
                .owned_cards
                .entry(card_id.clone())
                .and_modify(|owned| owned.copies = owned.copies.saturating_add(1))
                .or_insert(OwnedCard {
                    card_id: card_id.clone(),
                    level: 1,
                    copies: 1,
                });
        }
        catalog
            .stages
            .iter()
            .filter(|candidate| {
                candidate.unlock_after_stage_id.as_deref() == Some(stage.id.as_str())
            })
            .map(|candidate| candidate.id.clone())
            .collect()
    } else {
        Vec::new()
    };

    Ok(StageWinOutcome {
        stage_id: stage.id.clone(),
        total_wins,
        beri_gained: rewards.beri,
        exp_gained: rewards.exp,
        element_stone_element: rewards.element_stones.element,
        element_stones_gained: rewards.element_stones.amount,
        spirit_essence_gained: rewards.spirit_essence,
        guardian_soul_gained: rewards.guardian_soul,
        capture_orbs_gained: CaptureOrbInventory {
            tier1: rewards.capture_orbs.tier1,
            tier2: rewards.capture_orbs.tier2,
            tier3: rewards.capture_orbs.tier3,
        },
        milestone_pet,
        unlocked_stage_ids,
    })
}

/// Levels up an owned Pet by 1 level using stored EXP and Beri (atomic on error).
pub fn level_up_pet(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    pet_id: &str,
) -> Result<LevelUpOutcome, ProgressionError> {
    if catalog.pet(pet_id).is_none() {
        return Err(ProgressionError::PetNotFound(pet_id.to_string()));
    }
    let owned = profile
        .owned_pets
        .get(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;

    let max_level = catalog.progression.max_level;
    if owned.level >= max_level {
        return Err(ProgressionError::AlreadyMaxLevel {
            pet_id: pet_id.to_string(),
            max_level,
        });
    }

    let level_entry =
        catalog
            .level_entry(owned.level)
            .ok_or_else(|| ProgressionError::InvalidLevel {
                pet_id: pet_id.to_string(),
                level: owned.level,
                max_level,
            })?;

    if owned.exp < level_entry.exp_to_next {
        return Err(ProgressionError::InsufficientResources {
            resource: "pet_exp".to_string(),
            required: u64::from(level_entry.exp_to_next),
            available: u64::from(owned.exp),
        });
    }
    if profile.beri < level_entry.beri_to_next {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: level_entry.beri_to_next,
            available: profile.beri,
        });
    }

    profile.beri -= level_entry.beri_to_next;
    let pet_mut = profile
        .owned_pets
        .get_mut(pet_id)
        .expect("owned pet checked above");
    let previous_level = pet_mut.level;
    pet_mut.exp -= level_entry.exp_to_next;
    pet_mut.level += 1;
    let new_level = pet_mut.level;
    let remaining_exp = pet_mut.exp;
    profile.activity.total_level_ups = profile.activity.total_level_ups.saturating_add(1);

    Ok(LevelUpOutcome {
        pet_id: pet_id.to_string(),
        previous_level,
        new_level,
        exp_spent: level_entry.exp_to_next,
        beri_spent: level_entry.beri_to_next,
        remaining_exp,
    })
}

/// Evolves an owned Pet along `Form 1 -> Form 2 -> Form 3` within its SAME rank while preserving
/// level, EXP, star rank, runes, and squad slots. Scales costs by `rank_evolution_cost_pm[rank]`.
pub fn evolve_pet(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    pet_id: &str,
) -> Result<EvolutionOutcome, ProgressionError> {
    let current_entry = catalog
        .pet(pet_id)
        .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;
    let owned = profile
        .owned_pets
        .get(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;
    let target_entry =
        catalog
            .next_evolution_pet(pet_id)
            .ok_or_else(|| ProgressionError::CannotEvolve {
                pet_id: pet_id.to_string(),
                reason: "pet is already at highest evolution form".to_string(),
            })?;
    if current_entry.rank != target_entry.rank {
        return Err(ProgressionError::CannotEvolve {
            pet_id: pet_id.to_string(),
            reason: format!(
                "evolution cannot cross ranks ({} -> {})",
                current_entry.rank.as_str(),
                target_entry.rank.as_str()
            ),
        });
    }
    if profile.owned_pets.contains_key(&target_entry.id) {
        return Err(ProgressionError::PetAlreadyOwned(target_entry.id.clone()));
    }

    let recipe = catalog
        .evolution_recipe(current_entry.form, target_entry.form)
        .ok_or_else(|| ProgressionError::CannotEvolve {
            pet_id: pet_id.to_string(),
            reason: format!(
                "missing evolution recipe form {}->{}",
                current_entry.form, target_entry.form
            ),
        })?;

    if owned.level < recipe.min_pet_level {
        return Err(ProgressionError::LevelTooLowForEvolution {
            pet_id: pet_id.to_string(),
            current_level: owned.level,
            required_level: recipe.min_pet_level,
        });
    }

    let mul_pm = catalog.rank_evolution_cost_pm(current_entry.rank);
    let req_stones = scale_cost_u32(recipe.element_stones, mul_pm);
    let req_spirit = scale_cost_u32(recipe.spirit_essence, mul_pm);
    let req_soul = scale_cost_u32(recipe.guardian_soul, mul_pm);
    let req_shards = scale_cost_u32(recipe.pet_shards, mul_pm);
    let req_beri = scale_cost_u64(recipe.beri_cost, mul_pm);

    let stones_avail = profile.element_stone_count(current_entry.element);
    if stones_avail < req_stones {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("element_stones_{}", element_name(current_entry.element)),
            required: u64::from(req_stones),
            available: u64::from(stones_avail),
        });
    }
    if profile.spirit_essence < req_spirit {
        return Err(ProgressionError::InsufficientResources {
            resource: "spirit_essence".to_string(),
            required: u64::from(req_spirit),
            available: u64::from(profile.spirit_essence),
        });
    }
    if profile.guardian_soul < req_soul {
        return Err(ProgressionError::InsufficientResources {
            resource: "guardian_soul".to_string(),
            required: u64::from(req_soul),
            available: u64::from(profile.guardian_soul),
        });
    }
    let shards_avail = profile.shard_count(&current_entry.evolution_line);
    if shards_avail < req_shards {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("pet_shards_{}", current_entry.evolution_line),
            required: u64::from(req_shards),
            available: u64::from(shards_avail),
        });
    }
    if profile.beri < req_beri {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: req_beri,
            available: profile.beri,
        });
    }

    // All preconditions passed: apply deductions & transition atomically.
    profile
        .element_stones
        .try_sub(current_entry.element, req_stones)?;
    profile.spirit_essence -= req_spirit;
    profile.guardian_soul -= req_soul;
    if req_shards > 0 {
        let entry = profile
            .pet_shards
            .get_mut(&current_entry.evolution_line)
            .expect("shards verified above");
        *entry -= req_shards;
    }
    profile.beri -= req_beri;

    let old_owned = profile
        .owned_pets
        .remove(pet_id)
        .expect("owned pet verified above");
    let level_preserved = old_owned.level;

    // SOP v3.4 Ultimate handling: S+ Pets auto-grant & equip the target form's signature Ultimate
    // (preserving previous card level if equipped); Sub-S Pets keep equipped_card_id = None.
    let next_equipped_card_id = if target_entry.rank.is_s_plus() {
        let prev_level = old_owned
            .equipped_card_id
            .as_deref()
            .and_then(|cid| profile.owned_cards.get(cid))
            .map(|c| c.level)
            .or_else(|| {
                catalog
                    .loadout_for_pet(pet_id)
                    .ok()
                    .and_then(|l| l.ultimate_card_id.as_deref())
                    .and_then(|cid| profile.owned_cards.get(cid))
                    .map(|c| c.level)
            })
            .unwrap_or(1)
            .clamp(1, MAX_CARD_LEVEL);
        if let Some(target_card_id) = catalog
            .loadout_for_pet(&target_entry.id)
            .ok()
            .and_then(|l| l.ultimate_card_id.clone())
        {
            profile
                .owned_cards
                .entry(target_card_id.clone())
                .and_modify(|owned_card| {
                    owned_card.level = owned_card.level.max(prev_level);
                    owned_card.copies = owned_card.copies.max(1);
                })
                .or_insert(OwnedCard {
                    card_id: target_card_id.clone(),
                    level: prev_level,
                    copies: 1,
                });
            Some(target_card_id)
        } else {
            None
        }
    } else {
        None
    };

    profile.owned_pets.insert(
        target_entry.id.clone(),
        OwnedPet {
            pet_id: target_entry.id.clone(),
            level: level_preserved,
            exp: old_owned.exp,
            equipped_card_id: next_equipped_card_id,
            star_rank: old_owned.star_rank,
            equipped_runes: old_owned.equipped_runes,
        },
    );
    if profile.active_pet_id.as_deref() == Some(pet_id) {
        profile.active_pet_id = Some(target_entry.id.clone());
    }
    if profile.squads.pve_pet_id.as_deref() == Some(pet_id) {
        profile.squads.pve_pet_id = Some(target_entry.id.clone());
    }
    for slot in profile
        .squads
        .pvp_1v1
        .iter_mut()
        .chain(profile.squads.pvp_3v3.iter_mut())
        .chain(profile.squads.pvp_5v5_attack.iter_mut())
        .chain(profile.squads.pvp_5v5_defense.iter_mut())
    {
        if slot == pet_id {
            *slot = target_entry.id.clone();
        }
    }
    profile.activity.total_evolutions = profile.activity.total_evolutions.saturating_add(1);

    Ok(EvolutionOutcome {
        from_pet_id: current_entry.id.clone(),
        to_pet_id: target_entry.id.clone(),
        rank: current_entry.rank,
        from_form: current_entry.form,
        to_form: target_entry.form,
        level_preserved,
        element_stones_spent: req_stones,
        spirit_essence_spent: req_spirit,
        guardian_soul_spent: req_soul,
        pet_shards_spent: req_shards,
        beri_spent: req_beri,
    })
}

/// Opens an out-of-battle Capture Orb (`tier = 1 | 2 | 3`) deterministically from `seed`.
pub fn open_capture_orb(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    orb_tier: u8,
    seed: u64,
) -> Result<OrbOpenOutcome, ProgressionError> {
    let orb = catalog
        .orb_config(orb_tier)
        .ok_or(ProgressionError::InvalidOrbTier(orb_tier))?;
    let owned_count = profile
        .capture_orbs
        .get(orb_tier)
        .ok_or(ProgressionError::InvalidOrbTier(orb_tier))?;
    if owned_count == 0 {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("capture_orb_tier_{orb_tier}"),
            required: 1,
            available: 0,
        });
    }
    if profile.beri < orb.beri_open_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: orb.beri_open_cost,
            available: profile.beri,
        });
    }

    profile.capture_orbs.try_sub(orb_tier, 1)?;
    profile.beri -= orb.beri_open_cost;
    profile.orb_rolls_count = profile.orb_rolls_count.saturating_add(1);
    profile.activity.total_orbs_opened = profile.activity.total_orbs_opened.saturating_add(1);
    let roll_index = profile.orb_rolls_count;

    let mut rng = SplitMix64::from_seed_and_roll(seed, roll_index);
    let roll_pm = rng.next_range(1000) as u16;

    let mut cumulative: u16 = 0;
    let selected = orb
        .drop_table
        .iter()
        .find(|entry| {
            cumulative += entry.weight_pm;
            roll_pm < cumulative
        })
        .expect("validated drop_table weights sum to 1000");

    let reward = match selected.reward_kind {
        OrbRewardKind::Pet => {
            let rank = selected
                .pet_rank
                .expect("validated pet_rank present for pet reward");
            let pool = catalog.pets_for_rank_with_fallback(rank, 1);
            let idx = rng.next_range(pool.len() as u64) as usize;
            let chosen_pet = pool[idx];
            let grant = grant_pet_or_shards(catalog, profile, &chosen_pet.id)?;
            OrbRewardOutcome::Pet { grant }
        }
        OrbRewardKind::PetShard => {
            let rank = selected
                .pet_rank
                .expect("validated pet_rank present for pet_shard reward");
            let pool = catalog.pets_for_rank_with_fallback(rank, 1);
            let idx = rng.next_range(pool.len() as u64) as usize;
            let chosen_pet = pool[idx];
            *profile
                .pet_shards
                .entry(chosen_pet.evolution_line.clone())
                .or_insert(0) += selected.amount;
            OrbRewardOutcome::PetShard {
                pet_id: chosen_pet.id.clone(),
                evolution_line: chosen_pet.evolution_line.clone(),
                amount: selected.amount,
            }
        }
        OrbRewardKind::ElementStone => {
            let idx = rng.next_range(ALL_ELEMENTS.len() as u64) as usize;
            let element: Element = ALL_ELEMENTS[idx];
            profile.element_stones.add(element, selected.amount);
            OrbRewardOutcome::ElementStone {
                element,
                amount: selected.amount,
            }
        }
        OrbRewardKind::SpiritEssence => {
            profile.spirit_essence = profile.spirit_essence.saturating_add(selected.amount);
            OrbRewardOutcome::SpiritEssence {
                amount: selected.amount,
            }
        }
        OrbRewardKind::GuardianSoul => {
            profile.guardian_soul = profile.guardian_soul.saturating_add(selected.amount);
            OrbRewardOutcome::GuardianSoul {
                amount: selected.amount,
            }
        }
        OrbRewardKind::Beri => {
            let amount = u64::from(selected.amount);
            profile.beri = profile.beri.saturating_add(amount);
            OrbRewardOutcome::Beri { amount }
        }
    };

    Ok(OrbOpenOutcome {
        orb_tier,
        roll_index,
        roll_pm,
        beri_spent: orb.beri_open_cost,
        reward,
    })
}

/// Opens `count` (`1..=10`) Capture Orbs atomically.
pub fn open_capture_orbs_batch(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    orb_tier: u8,
    count: u8,
    seed: u64,
) -> Result<BatchOrbOpenOutcome, ProgressionError> {
    if !(1..=10).contains(&count) {
        return Err(ProgressionError::InvalidBatchCount(count));
    }
    let orb = catalog
        .orb_config(orb_tier)
        .ok_or(ProgressionError::InvalidOrbTier(orb_tier))?;
    let owned_count = profile
        .capture_orbs
        .get(orb_tier)
        .ok_or(ProgressionError::InvalidOrbTier(orb_tier))?;
    let count_u32 = u32::from(count);
    if owned_count < count_u32 {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("capture_orb_tier_{orb_tier}"),
            required: u64::from(count),
            available: u64::from(owned_count),
        });
    }
    let total_beri_cost = orb.beri_open_cost.saturating_mul(u64::from(count));
    if profile.beri < total_beri_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: total_beri_cost,
            available: profile.beri,
        });
    }

    let mut working = profile.clone();
    let mut results = Vec::with_capacity(usize::from(count));
    for idx in 0..count {
        let roll_seed = seed.wrapping_add(u64::from(idx));
        results.push(open_capture_orb(
            catalog,
            &mut working,
            orb_tier,
            roll_seed,
        )?);
    }
    *profile = working;
    Ok(BatchOrbOpenOutcome {
        orb_tier,
        count,
        total_beri_spent: total_beri_cost,
        results,
    })
}

/// Equips an owned Ultimate Card onto an owned S+ Pet (enforcing SOP v3.4 Ultimate Unlock Gate).
pub fn equip_card(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    pet_id: &str,
    card_id: &str,
) -> Result<CardEquipOutcome, ProgressionError> {
    let pet_entry = catalog
        .pet(pet_id)
        .ok_or_else(|| ProgressionError::PetNotFound(pet_id.to_string()))?;
    let card_entry = catalog
        .card(card_id)
        .ok_or_else(|| ProgressionError::CardNotFound(card_id.to_string()))?;
    if !pet_entry.rank.has_ultimate() {
        return Err(ProgressionError::InvalidOperation(format!(
            "Pet '{}' (Hạng {}) chưa mở khóa Thẻ Ultimate — chỉ Pet Hạng S trở lên mới trang bị được",
            pet_entry.name,
            pet_entry.rank.as_str()
        )));
    }
    if card_entry.pet_rank != pet_entry.rank || card_entry.pet_form != pet_entry.form {
        return Err(ProgressionError::InvalidOperation(format!(
            "Thẻ Ultimate '{}' ({} Dạng {}) không khớp với Pet '{}' ({} Dạng {})",
            card_entry.id,
            card_entry.pet_rank.as_str(),
            card_entry.pet_form,
            pet_entry.id,
            pet_entry.rank.as_str(),
            pet_entry.form
        )));
    }
    if let Some(owner) = &card_entry.owner_pet_id
        && owner != pet_id
    {
        return Err(ProgressionError::InvalidOperation(format!(
            "Thẻ Ultimate '{}' thuộc độc quyền Pet '{}', không thể gắn cho '{}'",
            card_entry.id, owner, pet_id
        )));
    }
    if !profile.owned_cards.contains_key(card_id) {
        return Err(ProgressionError::CardNotOwned(card_id.to_string()));
    }
    let pet = profile
        .owned_pets
        .get_mut(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;
    pet.equipped_card_id = Some(card_id.to_string());
    Ok(CardEquipOutcome {
        pet_id: pet_id.to_string(),
        card_id: Some(card_id.to_string()),
    })
}

/// Removes any equipped Card from an owned Pet (reverting to its catalog default if any).
pub fn unequip_card(
    profile: &mut PlayerProfile,
    pet_id: &str,
) -> Result<CardEquipOutcome, ProgressionError> {
    let pet = profile
        .owned_pets
        .get_mut(pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(pet_id.to_string()))?;
    pet.equipped_card_id = None;
    Ok(CardEquipOutcome {
        pet_id: pet_id.to_string(),
        card_id: None,
    })
}

/// Upgrades an owned Card by 1 level (`1..=MAX_CARD_LEVEL`) atomically.
pub fn upgrade_card(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    card_id: &str,
) -> Result<CardUpgradeOutcome, ProgressionError> {
    let card_entry = catalog
        .card(card_id)
        .ok_or_else(|| ProgressionError::CardNotFound(card_id.to_string()))?;
    let owned = profile
        .owned_cards
        .get(card_id)
        .ok_or_else(|| ProgressionError::CardNotOwned(card_id.to_string()))?;
    if owned.level >= MAX_CARD_LEVEL {
        return Err(ProgressionError::CardAlreadyMaxLevel {
            card_id: card_id.to_string(),
            max_level: MAX_CARD_LEVEL,
        });
    }

    let level_u32 = u32::from(owned.level);
    let element = card_entry.element.unwrap_or(Element::Metal);
    let beri_cost = 200u64 * u64::from(owned.level);
    let spirit_cost = 2u32 * level_u32;
    let stone_cost = 3u32 * level_u32;

    let stones_avail = profile.element_stone_count(element);
    if stones_avail < stone_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("element_stones_{}", element_name(element)),
            required: u64::from(stone_cost),
            available: u64::from(stones_avail),
        });
    }
    if profile.spirit_essence < spirit_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "spirit_essence".to_string(),
            required: u64::from(spirit_cost),
            available: u64::from(profile.spirit_essence),
        });
    }
    if profile.beri < beri_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: beri_cost,
            available: profile.beri,
        });
    }

    profile.element_stones.try_sub(element, stone_cost)?;
    profile.spirit_essence -= spirit_cost;
    profile.beri -= beri_cost;

    let owned_mut = profile
        .owned_cards
        .get_mut(card_id)
        .expect("owned card verified above");
    let previous_level = owned_mut.level;
    owned_mut.level += 1;
    let new_level = owned_mut.level;
    profile.activity.total_card_upgrades = profile.activity.total_card_upgrades.saturating_add(1);

    Ok(CardUpgradeOutcome {
        card_id: card_id.to_string(),
        previous_level,
        new_level,
        element,
        element_stones_spent: stone_cost,
        spirit_essence_spent: spirit_cost,
        beri_spent: beri_cost,
    })
}

/// Crafts (unlocks or adds a copy of) a catalog Card using Beri and element materials.
pub fn craft_card(
    catalog: &ProgressionCatalog,
    profile: &mut PlayerProfile,
    card_id: &str,
) -> Result<CardCraftOutcome, ProgressionError> {
    let card_entry = catalog
        .card(card_id)
        .ok_or_else(|| ProgressionError::CardNotFound(card_id.to_string()))?;
    let element = card_entry.element.unwrap_or(Element::Metal);
    let (beri_cost, stone_cost, spirit_cost, soul_cost) = match card_entry.pet_rank {
        PetRank::D | PetRank::C | PetRank::B | PetRank::A | PetRank::S => {
            (400u64, 5u32, 3u32, 0u32)
        }
        PetRank::Legendary => (700u64, 8u32, 5u32, 1u32),
        PetRank::Mega => (1000u64, 12u32, 8u32, 2u32),
        PetRank::MegaS => (1400u64, 16u32, 11u32, 3u32),
        PetRank::Galaxy => (1900u64, 20u32, 14u32, 4u32),
        PetRank::Titan => (2500u64, 25u32, 18u32, 6u32),
        PetRank::Ancient => (3200u64, 32u32, 24u32, 8u32),
    };

    let stones_avail = profile.element_stone_count(element);
    if stones_avail < stone_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("element_stones_{}", element_name(element)),
            required: u64::from(stone_cost),
            available: u64::from(stones_avail),
        });
    }
    if profile.spirit_essence < spirit_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "spirit_essence".to_string(),
            required: u64::from(spirit_cost),
            available: u64::from(profile.spirit_essence),
        });
    }
    if profile.guardian_soul < soul_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "guardian_soul".to_string(),
            required: u64::from(soul_cost),
            available: u64::from(profile.guardian_soul),
        });
    }
    if profile.beri < beri_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: beri_cost,
            available: profile.beri,
        });
    }

    profile.element_stones.try_sub(element, stone_cost)?;
    profile.spirit_essence -= spirit_cost;
    profile.guardian_soul -= soul_cost;
    profile.beri -= beri_cost;

    let unlocked_new = !profile.owned_cards.contains_key(card_id);
    let entry = profile
        .owned_cards
        .entry(card_id.to_string())
        .or_insert(OwnedCard {
            card_id: card_id.to_string(),
            level: 1,
            copies: 0,
        });
    entry.copies = entry.copies.saturating_add(1);

    Ok(CardCraftOutcome {
        card_id: card_id.to_string(),
        unlocked_new,
        copies: entry.copies,
        element,
        element_stones_spent: stone_cost,
        spirit_essence_spent: spirit_cost,
        guardian_soul_spent: soul_cost,
        beri_spent: beri_cost,
    })
}

fn validate_squad_list(
    profile: &PlayerProfile,
    mode: &str,
    pets: &[String],
    max_len: usize,
) -> Result<(), ProgressionError> {
    if pets.len() > max_len {
        return Err(ProgressionError::InvalidSquad {
            mode: mode.to_string(),
            reason: format!("too many pets ({} > {max_len})", pets.len()),
        });
    }
    for (idx, pet_id) in pets.iter().enumerate() {
        if !profile.owned_pets.contains_key(pet_id) {
            return Err(ProgressionError::InvalidSquad {
                mode: mode.to_string(),
                reason: format!("pet '{pet_id}' is not owned"),
            });
        }
        if pets[..idx].iter().any(|existing| existing == pet_id) {
            return Err(ProgressionError::InvalidSquad {
                mode: mode.to_string(),
                reason: format!("duplicate pet '{pet_id}' in squad"),
            });
        }
    }
    Ok(())
}

/// Validates and updates PvE / PvP 1v1 / 3v3 / 5v5 Attack & Defense squads.
pub fn update_squads(
    profile: &mut PlayerProfile,
    next: PlayerSquads,
) -> Result<SquadUpdateOutcome, ProgressionError> {
    if let Some(pve_id) = &next.pve_pet_id
        && !profile.owned_pets.contains_key(pve_id)
    {
        return Err(ProgressionError::InvalidSquad {
            mode: "pve".to_string(),
            reason: format!("pet '{pve_id}' is not owned"),
        });
    }
    validate_squad_list(profile, "pvp_1v1", &next.pvp_1v1, 1)?;
    validate_squad_list(profile, "pvp_3v3", &next.pvp_3v3, 3)?;
    validate_squad_list(profile, "pvp_5v5_attack", &next.pvp_5v5_attack, 5)?;
    validate_squad_list(profile, "pvp_5v5_defense", &next.pvp_5v5_defense, 5)?;

    if let Some(pve_id) = &next.pve_pet_id {
        profile.active_pet_id = Some(pve_id.clone());
    }
    profile.squads = next.clone();
    Ok(SquadUpdateOutcome { squads: next })
}
