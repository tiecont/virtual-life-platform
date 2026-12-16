use pokiwar_combat_core::{CombatAction, Side};
use uuid::Uuid;

use super::pool::PgPool;
use crate::{
    error::RuntimeError,
    features::persistence::models::{ReplayRecord, ReplaySummary},
};

pub(super) async fn save_match_replay(
    pool: &PgPool,
    replay: ReplayRecord,
    pve_actions: Option<Vec<CombatAction>>,
) -> Result<(), RuntimeError> {
    let match_id_str = replay.match_id.to_string();
    let winner_side = replay.winner_side.map(|s| match s {
        Side::Player => "player",
        Side::Opponent => "opponent",
    });
    let turns_i32 = i32::try_from(replay.turns_played).unwrap_or(i32::MAX);
    let hash_i64 = replay
        .final_state_hash
        .parse::<u64>()
        .map(|v| v as i64)
        .unwrap_or(0);
    let payload_json = serde_json::to_string(&replay)
        .map_err(|err| RuntimeError::Internal(format!("serialize replay failed: {err}")))?;
    let actions_json = pve_actions
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|err| RuntimeError::Internal(format!("serialize pve actions failed: {err}")))?;

    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin replay tx failed: {err}")))?;

    if let Some(actions_str) = actions_json {
        tx.execute(
            "UPDATE pokiwar_pve_sessions SET actions_json = $2::text::jsonb WHERE match_id = $1::text::uuid",
            &[&match_id_str, &actions_str],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres update pve actions failed: {err}"))
        })?;
    }

    tx.execute(
        "INSERT INTO pokiwar_match_replays \
         (match_id, match_kind, player_a_id, player_b_id, player_a_name, player_b_name, \
          winner_side, end_reason, turns_played, final_state_hash, replay_payload) \
         VALUES ($1::text::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text::jsonb) \
         ON CONFLICT (match_id) DO UPDATE SET replay_payload = EXCLUDED.replay_payload",
        &[
            &match_id_str,
            &replay.match_kind,
            &replay.player_a_id,
            &replay.player_b_id,
            &replay.player_a_name,
            &replay.player_b_name,
            &winner_side,
            &replay.end_reason,
            &turns_i32,
            &hash_i64,
            &payload_json,
        ],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres insert replay failed: {err}")))?;

    tx.commit().await.map_err(|err| {
        RuntimeError::Internal(format!("postgres commit replay tx failed: {err}"))
    })?;
    Ok(())
}

pub(super) async fn get_match_replay(
    pool: &PgPool,
    match_id: Uuid,
) -> Result<ReplayRecord, RuntimeError> {
    let match_id_str = match_id.to_string();
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT replay_payload::text FROM pokiwar_match_replays WHERE match_id = $1::text::uuid",
            &[&match_id_str],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query replay failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "replay not found: {match_id}"
        )));
    };
    let raw: String = row.get(0);
    serde_json::from_str(&raw)
        .map_err(|err| RuntimeError::Internal(format!("corrupt replay json in db: {err}")))
}

pub(super) async fn list_player_replays(
    pool: &PgPool,
    player_id: &str,
    limit: usize,
) -> Result<Vec<ReplaySummary>, RuntimeError> {
    let lim = i64::try_from(limit.clamp(1, 50)).unwrap_or(20);
    let client = pool.acquire().await?;
    let rows = client
        .query(
            "SELECT match_id::text, match_kind, player_a_id, player_b_id, \
             player_a_name, player_b_name, winner_side, end_reason, turns_played, \
             to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') \
             FROM pokiwar_match_replays \
             WHERE player_a_id = $1 OR player_b_id = $1 \
             ORDER BY created_at DESC LIMIT $2",
            &[&player_id, &lim],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres list replays failed: {err}")))?;

    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let id_str: String = row.get(0);
        let match_id = Uuid::parse_str(&id_str)
            .map_err(|err| RuntimeError::Internal(format!("invalid replay uuid in db: {err}")))?;
        let winner_raw: Option<String> = row.get(6);
        let winner_side = match winner_raw.as_deref() {
            Some("player") => Some(Side::Player),
            Some("opponent") => Some(Side::Opponent),
            _ => None,
        };
        let turns_i32: i32 = row.get(8);
        out.push(ReplaySummary {
            match_id,
            match_kind: row.get(1),
            player_a_id: row.get(2),
            player_b_id: row.get(3),
            player_a_name: row.get(4),
            player_b_name: row.get(5),
            winner_side,
            end_reason: row.get(7),
            turns_played: turns_i32.max(0) as u32,
            created_at: row.get(9),
        });
    }
    Ok(out)
}
