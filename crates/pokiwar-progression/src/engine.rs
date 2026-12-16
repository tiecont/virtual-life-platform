use pokiwar_combat_core::{CombatConfig, Element};

use crate::{
    catalog::{ALL_ELEMENTS, OrbRewardKind, ProgressionCatalog, element_name},
    error::ProgressionError,
    model::{
        CaptureOrbInventory, EvolutionOutcome, LevelUpOutcome, OrbOpenOutcome, OrbRewardOutcome,
        OwnedPet, PetGrantOutcome, PlayerProfile, StageWinOutcome,
    },
    rng::SplitMix64,
};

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

    let owned_pet = profile
        .owned_pets
        .get(player_pet_id)
        .ok_or_else(|| ProgressionError::PetNotOwned(player_pet_id.to_string()))?;

    let player_config = catalog.effective_pet_config(player_pet_id, owned_pet.level)?;
    let enemy_config = catalog.effective_pet_config(&stage.enemy_pet_id, stage.enemy_level)?;
    let player_ultimate = catalog.ultimate_card_for_pet(player_pet_id)?;
    let enemy_ultimate = catalog.ultimate_card_for_pet(&stage.enemy_pet_id)?;
    let player_rage = catalog.rage_skill_for_pet(player_pet_id)?;
    let enemy_rage = catalog.rage_skill_for_pet(&stage.enemy_pet_id)?;
    let player_passive = catalog.passive_for_pet(player_pet_id)?;
    let enemy_passive = catalog.passive_for_pet(&stage.enemy_pet_id)?;

    let rules = &catalog.progression.combat;
    Ok(CombatConfig {
        pets: [player_config, enemy_config],
        side_loadouts: None,
        side_ultimate_cards: Some([player_ultimate, enemy_ultimate]),
        auto_rage: true,
        side_rage_skills: Some([Some(player_rage), Some(enemy_rage)]),
        side_passives: Some([Some(player_passive), Some(enemy_passive)]),
        first_actor_override: None,
        cards: rules.cards,
        second_actor_bonus_mana: rules.second_actor_bonus_mana,
        second_actor_bonus_shield: rules.second_actor_bonus_shield,
        second_actor_bonus_rage: rules.second_actor_bonus_rage,
        max_turns_per_match: rules.max_turns_per_match,
        max_extra_turns_per_turn: rules.max_extra_turns_per_turn,
        advantage_mult_pm: rules.advantage_mult_pm,
        neutral_mult_pm: rules.neutral_mult_pm,
        disadvantage_mult_pm: rules.disadvantage_mult_pm,
        def_scale: rules.def_scale,
        sword_atk_pm: rules.sword_atk_pm,
        shield_per_gem: rules.shield_per_gem,
        mana_per_gem: rules.mana_per_gem,
        rage_per_gem: rules.rage_per_gem,
        elemental_charge_per_gem: rules.elemental_charge_per_gem,
        elemental_atk_pm: rules.elemental_atk_pm,
    })
}

/// Grants a Pet to `profile` or converts a duplicate into evolution-line Pet Shards.
fn grant_pet_or_shards(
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
            .for_tier(pet.tier);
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

    Ok(LevelUpOutcome {
        pet_id: pet_id.to_string(),
        previous_level,
        new_level: pet_mut.level,
        exp_spent: level_entry.exp_to_next,
        beri_spent: level_entry.beri_to_next,
        remaining_exp: pet_mut.exp,
    })
}

/// Evolves an owned Pet within the same rank through forms 1, 2 and 3 while preserving its level and EXP.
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
                reason: "pet is fixed or already at its final form".to_string(),
            })?;
    if profile.owned_pets.contains_key(&target_entry.id) {
        return Err(ProgressionError::PetAlreadyOwned(target_entry.id.clone()));
    }

    let recipe = catalog
        .evolution_recipe(
            current_entry.form.unwrap_or_default(),
            target_entry.form.unwrap_or_default(),
        )
        .ok_or_else(|| ProgressionError::CannotEvolve {
            pet_id: pet_id.to_string(),
            reason: format!(
                "missing evolution recipe {}->{}",
                current_entry.form.unwrap_or_default(),
                target_entry.form.unwrap_or_default()
            ),
        })?;

    if owned.level < recipe.min_pet_level {
        return Err(ProgressionError::LevelTooLowForEvolution {
            pet_id: pet_id.to_string(),
            current_level: owned.level,
            required_level: recipe.min_pet_level,
        });
    }

    let stones_avail = profile.element_stone_count(current_entry.element);
    if stones_avail < recipe.element_stones {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("element_stones_{}", element_name(current_entry.element)),
            required: u64::from(recipe.element_stones),
            available: u64::from(stones_avail),
        });
    }
    if profile.spirit_essence < recipe.spirit_essence {
        return Err(ProgressionError::InsufficientResources {
            resource: "spirit_essence".to_string(),
            required: u64::from(recipe.spirit_essence),
            available: u64::from(profile.spirit_essence),
        });
    }
    if profile.guardian_soul < recipe.guardian_soul {
        return Err(ProgressionError::InsufficientResources {
            resource: "guardian_soul".to_string(),
            required: u64::from(recipe.guardian_soul),
            available: u64::from(profile.guardian_soul),
        });
    }
    let shards_avail = profile.shard_count(&current_entry.evolution_line);
    if shards_avail < recipe.pet_shards {
        return Err(ProgressionError::InsufficientResources {
            resource: format!("pet_shards_{}", current_entry.evolution_line),
            required: u64::from(recipe.pet_shards),
            available: u64::from(shards_avail),
        });
    }
    if profile.beri < recipe.beri_cost {
        return Err(ProgressionError::InsufficientResources {
            resource: "beri".to_string(),
            required: recipe.beri_cost,
            available: profile.beri,
        });
    }

    // All preconditions passed: apply deductions & transition atomically.
    profile
        .element_stones
        .try_sub(current_entry.element, recipe.element_stones)?;
    profile.spirit_essence -= recipe.spirit_essence;
    profile.guardian_soul -= recipe.guardian_soul;
    if recipe.pet_shards > 0 {
        let entry = profile
            .pet_shards
            .get_mut(&current_entry.evolution_line)
            .expect("shards verified above");
        *entry -= recipe.pet_shards;
    }
    profile.beri -= recipe.beri_cost;

    let old_owned = profile
        .owned_pets
        .remove(pet_id)
        .expect("owned pet verified above");
    let level_preserved = old_owned.level;
    profile.owned_pets.insert(
        target_entry.id.clone(),
        OwnedPet {
            pet_id: target_entry.id.clone(),
            level: level_preserved,
            exp: old_owned.exp,
        },
    );
    if profile.active_pet_id.as_deref() == Some(pet_id) {
        profile.active_pet_id = Some(target_entry.id.clone());
    }

    Ok(EvolutionOutcome {
        from_pet_id: current_entry.id.clone(),
        to_pet_id: target_entry.id.clone(),
        from_tier: current_entry.tier,
        to_tier: target_entry.tier,
        level_preserved,
        element_stones_spent: recipe.element_stones,
        spirit_essence_spent: recipe.spirit_essence,
        guardian_soul_spent: recipe.guardian_soul,
        pet_shards_spent: recipe.pet_shards,
        beri_spent: recipe.beri_cost,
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
            let tier = selected
                .pet_tier
                .expect("validated pet_tier present for pet reward");
            let pool = catalog.pets_for_tier(tier);
            let idx = rng.next_range(pool.len() as u64) as usize;
            let chosen_pet = pool[idx];
            let grant = grant_pet_or_shards(catalog, profile, &chosen_pet.id)?;
            OrbRewardOutcome::Pet { grant }
        }
        OrbRewardKind::PetShard => {
            let tier = selected
                .pet_tier
                .expect("validated pet_tier present for pet_shard reward");
            let pool = catalog.pets_for_tier(tier);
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
