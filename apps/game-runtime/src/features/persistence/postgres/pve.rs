use pokiwar_combat_core::CombatConfig;
use pokiwar_progression::PlayerProfile;
use uuid::Uuid;

use super::pool::PgPool;
use crate::{
    error::RuntimeError,
    features::persistence::models::{PveSession, SessionStatus},
};

pub(super) async fn create_session(pool: &PgPool, session: PveSession) -> Result<(), RuntimeError> {
    let match_id = session.match_id.to_string();
    let config_json = serde_json::to_string(&session.config)
        .map_err(|err| RuntimeError::Internal(format!("serialize config failed: {err}")))?;
    let seed_i64 = session.seed as i64;
    let client = pool.acquire().await?;
    client
        .execute(
            "INSERT INTO pokiwar_pve_sessions \
             (match_id, player_id, stage_id, player_pet_id, seed, config_json, status) \
             VALUES ($1::text::uuid, $2, $3, $4, $5, $6::text::jsonb, $7)",
            &[
                &match_id,
                &session.player_id,
                &session.stage_id,
                &session.player_pet_id,
                &seed_i64,
                &config_json,
                &session.status.as_str(),
            ],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres insert session failed: {err}")))?;
    Ok(())
}

pub(super) async fn get_session(pool: &PgPool, match_id: Uuid) -> Result<PveSession, RuntimeError> {
    let match_id_str = match_id.to_string();
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT player_id, stage_id, player_pet_id, seed, config_json::text, status, final_state_hash \
             FROM pokiwar_pve_sessions WHERE match_id = $1::text::uuid",
            &[&match_id_str],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query session failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "session not found: {match_id}"
        )));
    };
    let config_raw: String = row.get(4);
    let config: CombatConfig = serde_json::from_str(&config_raw)
        .map_err(|err| RuntimeError::Internal(format!("corrupt config json in db: {err}")))?;
    let status_raw: String = row.get(5);
    let status = SessionStatus::parse(&status_raw)?;
    let seed_i64: i64 = row.get(3);
    let hash_i64: Option<i64> = row.get(6);
    Ok(PveSession {
        match_id,
        player_id: row.get(0),
        stage_id: row.get(1),
        player_pet_id: row.get(2),
        seed: seed_i64 as u64,
        config,
        status,
        final_state_hash: hash_i64.map(|v| v as u64),
    })
}

pub(super) async fn finalize_session(
    pool: &PgPool,
    match_id: Uuid,
    new_status: SessionStatus,
    final_state_hash: u64,
    updated_profile: Option<PlayerProfile>,
) -> Result<(), RuntimeError> {
    if new_status == SessionStatus::Pending {
        return Err(RuntimeError::Internal(
            "cannot finalize session back to pending".to_string(),
        ));
    }
    let match_id_str = match_id.to_string();
    let hash_i64 = final_state_hash as i64;
    let profile_json = updated_profile
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;

    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;

    let row = tx
        .query_opt(
            "SELECT player_id, status FROM pokiwar_pve_sessions WHERE match_id = $1::text::uuid FOR UPDATE",
            &[&match_id_str],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres lock session failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "session not found: {match_id}"
        )));
    };
    let player_id: String = row.get(0);
    let status_raw: String = row.get(1);
    let status = SessionStatus::parse(&status_raw)?;
    if status != SessionStatus::Pending {
        return Err(RuntimeError::Conflict(format!(
            "session {match_id} is already finalized ({status_raw})"
        )));
    }

    if let Some(profile_str) = profile_json {
        let updated = tx
            .execute(
                "UPDATE pokiwar_profiles \
                 SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
                 WHERE player_id = $1",
                &[&player_id, &profile_str],
            )
            .await
            .map_err(|err| {
                RuntimeError::Internal(format!("postgres update profile failed: {err}"))
            })?;
        if updated == 0 {
            return Err(RuntimeError::NotFound(format!(
                "profile not found: '{player_id}'"
            )));
        }
    }

    tx.execute(
        "UPDATE pokiwar_pve_sessions \
         SET status = $2, final_state_hash = $3, completed_at = NOW() \
         WHERE match_id = $1::text::uuid",
        &[&match_id_str, &new_status.as_str(), &hash_i64],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres finalize session failed: {err}")))?;

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
    Ok(())
}
