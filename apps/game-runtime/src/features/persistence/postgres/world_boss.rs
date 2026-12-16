use std::collections::BTreeSet;

use pokiwar_combat_core::CombatConfig;
use pokiwar_progression::{
    PlayerProfile, ProgressionError, WorldBossMilestoneOutcome, claim_world_boss_milestone,
};
use uuid::Uuid;

use super::pool::PgPool;
use crate::{
    error::RuntimeError,
    features::persistence::models::{
        SessionStatus, WorldBossLeaderboardEntry, WorldBossPlayerCycle, WorldBossSession,
    },
};

pub(super) async fn get_world_boss_cycle(
    pool: &PgPool,
    day_bucket: u64,
    player_id: &str,
) -> Result<WorldBossPlayerCycle, RuntimeError> {
    let day_i64 = day_bucket as i64;
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT attempts_used, best_single_damage, total_damage, claimed_milestones_json::text \
             FROM pokiwar_world_boss_cycles \
             WHERE day_bucket = $1 AND player_id = $2",
            &[&day_i64, &player_id],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres load world boss cycle failed: {err}"))
        })?;

    let Some(row) = row else {
        return Ok(WorldBossPlayerCycle {
            day_bucket,
            player_id: player_id.to_string(),
            ..WorldBossPlayerCycle::default()
        });
    };

    let attempts: i32 = row.get(0);
    let best: i64 = row.get(1);
    let total: i64 = row.get(2);
    let claimed_raw: String = row.get(3);
    let claimed_milestones: Vec<u32> = serde_json::from_str(&claimed_raw).map_err(|err| {
        RuntimeError::Internal(format!("corrupt claimed_milestones_json in db: {err}"))
    })?;

    Ok(WorldBossPlayerCycle {
        day_bucket,
        player_id: player_id.to_string(),
        attempts_used: attempts.max(0) as u32,
        best_single_damage: best.max(0) as u64,
        total_damage: total.max(0) as u64,
        claimed_milestones,
    })
}

pub(super) async fn save_world_boss_cycle(
    pool: &PgPool,
    cycle: WorldBossPlayerCycle,
) -> Result<WorldBossPlayerCycle, RuntimeError> {
    let day_i64 = cycle.day_bucket as i64;
    let attempts_i32 = i32::try_from(cycle.attempts_used).unwrap_or(i32::MAX);
    let best_i64 = cycle.best_single_damage as i64;
    let total_i64 = cycle.total_damage as i64;
    let claimed_json = serde_json::to_string(&cycle.claimed_milestones)
        .map_err(|err| RuntimeError::Internal(format!("serialize milestones failed: {err}")))?;

    let client = pool.acquire().await?;
    client
        .execute(
            "INSERT INTO pokiwar_world_boss_cycles \
             (day_bucket, player_id, attempts_used, best_single_damage, total_damage, claimed_milestones_json, updated_at) \
             VALUES ($1, $2, $3, $4, $5, $6::text::jsonb, NOW()) \
             ON CONFLICT (day_bucket, player_id) DO UPDATE SET \
             attempts_used = EXCLUDED.attempts_used, \
             best_single_damage = EXCLUDED.best_single_damage, \
             total_damage = EXCLUDED.total_damage, \
             claimed_milestones_json = EXCLUDED.claimed_milestones_json, \
             updated_at = NOW()",
            &[
                &day_i64,
                &cycle.player_id,
                &attempts_i32,
                &best_i64,
                &total_i64,
                &claimed_json,
            ],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres save world boss cycle failed: {err}"))
        })?;

    Ok(cycle)
}

pub(super) async fn create_world_boss_session(
    pool: &PgPool,
    session: WorldBossSession,
) -> Result<(), RuntimeError> {
    let match_id = session.match_id.to_string();
    let day_i64 = session.day_bucket as i64;
    let seed_i64 = session.seed as i64;
    let config_json = serde_json::to_string(&session.config)
        .map_err(|err| RuntimeError::Internal(format!("serialize world boss config: {err}")))?;
    let client = pool.acquire().await?;
    client
        .execute(
            "INSERT INTO pokiwar_world_boss_sessions \
             (match_id, day_bucket, player_id, boss_pet_id, player_pet_id, seed, config_json, status) \
             VALUES ($1::text::uuid, $2, $3, $4, $5, $6, $7::text::jsonb, $8)",
            &[
                &match_id,
                &day_i64,
                &session.player_id,
                &session.boss_pet_id,
                &session.player_pet_id,
                &seed_i64,
                &config_json,
                &session.status.as_str(),
            ],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres create world boss session failed: {err}"))
        })?;
    Ok(())
}

pub(super) async fn get_world_boss_session(
    pool: &PgPool,
    match_id: Uuid,
) -> Result<WorldBossSession, RuntimeError> {
    let match_id_str = match_id.to_string();
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT day_bucket, player_id, boss_pet_id, player_pet_id, seed, config_json::text, \
             status, damage_dealt, final_state_hash \
             FROM pokiwar_world_boss_sessions WHERE match_id = $1::text::uuid",
            &[&match_id_str],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres query world boss session failed: {err}"))
        })?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "world boss session not found: {match_id}"
        )));
    };
    let day_i64: i64 = row.get(0);
    let seed_i64: i64 = row.get(4);
    let config_raw: String = row.get(5);
    let config: CombatConfig = serde_json::from_str(&config_raw)
        .map_err(|err| RuntimeError::Internal(format!("corrupt world boss config json: {err}")))?;
    let status_raw: String = row.get(6);
    let status = SessionStatus::parse(&status_raw)?;
    let damage_i64: i64 = row.get(7);
    let hash_i64: Option<i64> = row.get(8);
    Ok(WorldBossSession {
        match_id,
        day_bucket: day_i64.max(0) as u64,
        player_id: row.get(1),
        boss_pet_id: row.get(2),
        player_pet_id: row.get(3),
        seed: seed_i64 as u64,
        config,
        status,
        damage_dealt: damage_i64.max(0) as u32,
        final_state_hash: hash_i64.map(|v| v as u64),
    })
}

pub(super) async fn complete_world_boss_session(
    pool: &PgPool,
    match_id: Uuid,
    damage_dealt: u32,
    final_state_hash: u64,
    max_daily_attempts: u32,
    updated_profile: PlayerProfile,
) -> Result<(WorldBossPlayerCycle, PlayerProfile), RuntimeError> {
    let match_id_str = match_id.to_string();
    let dmg_i64 = i64::from(damage_dealt);
    let hash_i64 = final_state_hash as i64;
    let profile_json = serde_json::to_string(&updated_profile)
        .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;

    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin world boss tx: {err}")))?;

    let session_row = tx
        .query_opt(
            "SELECT day_bucket, player_id, boss_pet_id, (config_json->'pets'->1->>'max_hp')::bigint, status \
             FROM pokiwar_world_boss_sessions WHERE match_id = $1::text::uuid FOR UPDATE",
            &[&match_id_str],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres lock world boss session failed: {err}"))
        })?;
    let Some(session_row) = session_row else {
        return Err(RuntimeError::NotFound(format!(
            "world boss session not found: {match_id}"
        )));
    };
    let day_i64: i64 = session_row.get(0);
    let player_id: String = session_row.get(1);
    let boss_max_hp: Option<i64> = session_row.get(3);
    let status_raw: String = session_row.get(4);
    let status = SessionStatus::parse(&status_raw)?;
    if status != SessionStatus::Pending {
        return Err(RuntimeError::Conflict(format!(
            "world boss session {match_id} is already finalized ({status_raw})"
        )));
    }

    tx.execute(
        "INSERT INTO pokiwar_world_boss_cycles (day_bucket, player_id) \
         VALUES ($1, $2) ON CONFLICT (day_bucket, player_id) DO NOTHING",
        &[&day_i64, &player_id],
    )
    .await
    .map_err(|err| {
        RuntimeError::Internal(format!("postgres ensure world boss cycle failed: {err}"))
    })?;

    let cycle_row = tx
        .query_one(
            "SELECT attempts_used, best_single_damage, total_damage, claimed_milestones_json::text \
             FROM pokiwar_world_boss_cycles \
             WHERE day_bucket = $1 AND player_id = $2 FOR UPDATE",
            &[&day_i64, &player_id],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres lock world boss cycle failed: {err}"))
        })?;
    let attempts_used: i32 = cycle_row.get(0);
    if attempts_used >= i32::try_from(max_daily_attempts).unwrap_or(i32::MAX) {
        return Err(ProgressionError::WorldBossAttemptsExhausted {
            max_attempts: max_daily_attempts,
        }
        .into());
    }

    let updated = tx
        .execute(
            "UPDATE pokiwar_profiles \
             SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
             WHERE player_id = $1",
            &[&player_id, &profile_json],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres update profile failed: {err}")))?;
    if updated == 0 {
        return Err(RuntimeError::NotFound(format!(
            "profile not found: '{player_id}'"
        )));
    }

    let new_status = if boss_max_hp.is_some_and(|hp| dmg_i64 >= hp) {
        SessionStatus::CompletedWin
    } else {
        SessionStatus::CompletedLoss
    };

    tx.execute(
        "UPDATE pokiwar_world_boss_sessions \
         SET status = $2, damage_dealt = $3, final_state_hash = $4, completed_at = NOW() \
         WHERE match_id = $1::text::uuid",
        &[&match_id_str, &new_status.as_str(), &dmg_i64, &hash_i64],
    )
    .await
    .map_err(|err| {
        RuntimeError::Internal(format!(
            "postgres finalize world boss session failed: {err}"
        ))
    })?;

    let new_cycle_row = tx
        .query_one(
            "UPDATE pokiwar_world_boss_cycles \
             SET attempts_used = attempts_used + 1, \
                 best_single_damage = GREATEST(best_single_damage, $3), \
                 total_damage = total_damage + $3, \
                 updated_at = NOW() \
             WHERE day_bucket = $1 AND player_id = $2 \
             RETURNING attempts_used, best_single_damage, total_damage, claimed_milestones_json::text",
            &[&day_i64, &player_id, &dmg_i64],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres update world boss cycle failed: {err}"))
        })?;

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit world boss tx: {err}")))?;

    let new_attempts: i32 = new_cycle_row.get(0);
    let new_best: i64 = new_cycle_row.get(1);
    let new_total: i64 = new_cycle_row.get(2);
    let claimed_raw: String = new_cycle_row.get(3);
    let claimed_milestones: Vec<u32> = serde_json::from_str(&claimed_raw).map_err(|err| {
        RuntimeError::Internal(format!("corrupt claimed_milestones_json in db: {err}"))
    })?;

    Ok((
        WorldBossPlayerCycle {
            day_bucket: day_i64.max(0) as u64,
            player_id,
            attempts_used: new_attempts.max(0) as u32,
            best_single_damage: new_best.max(0) as u64,
            total_damage: new_total.max(0) as u64,
            claimed_milestones,
        },
        updated_profile,
    ))
}

pub(super) async fn claim_world_boss_milestone_atomic(
    pool: &PgPool,
    day_bucket: u64,
    player_id: &str,
    threshold: u32,
) -> Result<
    (
        WorldBossMilestoneOutcome,
        WorldBossPlayerCycle,
        PlayerProfile,
    ),
    RuntimeError,
> {
    let day_i64 = day_bucket as i64;
    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin milestone tx: {err}")))?;

    // Lock `pokiwar_world_boss_cycles` BEFORE `pokiwar_profiles` to match
    // `complete_world_boss_session` lock ordering and prevent AB-BA deadlocks (40P01).
    let cycle_row = tx
        .query_opt(
            "SELECT attempts_used, best_single_damage, total_damage, claimed_milestones_json::text \
             FROM pokiwar_world_boss_cycles \
             WHERE day_bucket = $1 AND player_id = $2 FOR UPDATE",
            &[&day_i64, &player_id],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres lock world boss cycle failed: {err}"))
        })?;

    let profile_row = tx
        .query_opt(
            "SELECT profile_json::text FROM pokiwar_profiles WHERE player_id = $1 FOR UPDATE",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres lock profile failed: {err}")))?;
    let Some(profile_row) = profile_row else {
        return Err(RuntimeError::NotFound(format!(
            "profile not found: '{player_id}'"
        )));
    };
    let profile_raw: String = profile_row.get(0);
    let mut profile: PlayerProfile = serde_json::from_str(&profile_raw)
        .map_err(|err| RuntimeError::Internal(format!("corrupt profile_json in db: {err}")))?;

    let mut cycle = if let Some(row) = cycle_row {
        let attempts: i32 = row.get(0);
        let best: i64 = row.get(1);
        let total: i64 = row.get(2);
        let claimed_raw: String = row.get(3);
        let claimed_milestones: Vec<u32> = serde_json::from_str(&claimed_raw).map_err(|err| {
            RuntimeError::Internal(format!("corrupt claimed_milestones_json in db: {err}"))
        })?;
        WorldBossPlayerCycle {
            day_bucket,
            player_id: player_id.to_string(),
            attempts_used: attempts.max(0) as u32,
            best_single_damage: best.max(0) as u64,
            total_damage: total.max(0) as u64,
            claimed_milestones,
        }
    } else {
        WorldBossPlayerCycle {
            day_bucket,
            player_id: player_id.to_string(),
            ..WorldBossPlayerCycle::default()
        }
    };

    let mut claimed_set: BTreeSet<u32> = cycle.claimed_milestones.iter().copied().collect();
    let outcome = claim_world_boss_milestone(
        &mut profile,
        cycle.total_damage,
        &mut claimed_set,
        threshold,
    )?;
    cycle.claimed_milestones = claimed_set.into_iter().collect();

    let profile_json = serde_json::to_string(&profile)
        .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;
    let claimed_json = serde_json::to_string(&cycle.claimed_milestones)
        .map_err(|err| RuntimeError::Internal(format!("serialize milestones failed: {err}")))?;

    tx.execute(
        "UPDATE pokiwar_profiles \
         SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
         WHERE player_id = $1",
        &[&player_id, &profile_json],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres update profile failed: {err}")))?;

    let attempts_i32 = i32::try_from(cycle.attempts_used).unwrap_or(i32::MAX);
    let best_i64 = cycle.best_single_damage as i64;
    let total_i64 = cycle.total_damage as i64;
    tx.execute(
        "INSERT INTO pokiwar_world_boss_cycles \
         (day_bucket, player_id, attempts_used, best_single_damage, total_damage, claimed_milestones_json, updated_at) \
         VALUES ($1, $2, $3, $4, $5, $6::text::jsonb, NOW()) \
         ON CONFLICT (day_bucket, player_id) DO UPDATE SET \
         claimed_milestones_json = EXCLUDED.claimed_milestones_json, \
         updated_at = NOW()",
        &[
            &day_i64,
            &player_id,
            &attempts_i32,
            &best_i64,
            &total_i64,
            &claimed_json,
        ],
    )
    .await
    .map_err(|err| {
        RuntimeError::Internal(format!("postgres update world boss milestones failed: {err}"))
    })?;

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit milestone tx: {err}")))?;

    Ok((outcome, cycle, profile))
}

pub(super) async fn get_world_boss_leaderboard(
    pool: &PgPool,
    day_bucket: u64,
    limit: usize,
) -> Result<Vec<WorldBossLeaderboardEntry>, RuntimeError> {
    let day_i64 = day_bucket as i64;
    let lim_i64 = i64::try_from(limit.clamp(1, 50)).unwrap_or(20);
    let client = pool.acquire().await?;
    let rows = client
        .query(
            "SELECT c.player_id, a.display_name, c.total_damage, c.best_single_damage, c.attempts_used, \
             (SELECT s.match_id::text FROM pokiwar_world_boss_sessions s \
              WHERE s.day_bucket = c.day_bucket AND s.player_id = c.player_id AND s.status <> 'pending' \
              ORDER BY s.completed_at DESC NULLS LAST LIMIT 1) AS latest_match_id \
             FROM pokiwar_world_boss_cycles c \
             JOIN pokiwar_accounts a ON a.player_id = c.player_id \
             WHERE c.day_bucket = $1 AND c.attempts_used > 0 \
             ORDER BY c.total_damage DESC, c.best_single_damage DESC, c.updated_at ASC \
             LIMIT $2",
            &[&day_i64, &lim_i64],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres query world boss leaderboard failed: {err}"))
        })?;

    let mut entries = Vec::with_capacity(rows.len());
    for (idx, row) in rows.into_iter().enumerate() {
        let total_i64: i64 = row.get(2);
        let best_i64: i64 = row.get(3);
        let attempts_i32: i32 = row.get(4);
        let latest_str: Option<String> = row.get(5);
        let latest_match_id = latest_str.and_then(|s| Uuid::parse_str(&s).ok());
        entries.push(WorldBossLeaderboardEntry {
            rank: (idx + 1) as u32,
            player_id: row.get(0),
            display_name: row.get(1),
            total_damage: total_i64.max(0) as u64,
            best_single_damage: best_i64.max(0) as u64,
            attempts_used: attempts_i32.max(0) as u32,
            latest_match_id,
        });
    }
    Ok(entries)
}
