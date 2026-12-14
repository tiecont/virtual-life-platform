use aetheria_pet_arena::PvpMode;
use pokiwar_progression::PlayerProfile;
use uuid::Uuid;

use super::pool::PgPool;
use crate::{
    error::RuntimeError,
    features::persistence::models::{
        DefenseTargetSummary, LeaderboardEntry, PvpMatchRecord, PvpRatingRecord,
    },
};

pub(super) async fn get_or_init_rating(
    pool: &PgPool,
    player_id: &str,
) -> Result<PvpRatingRecord, RuntimeError> {
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT player_id, display_name, rating_1v1, wins_1v1, losses_1v1, \
             rating_3v3, wins_3v3, losses_3v3, rating_5v5, wins_5v5, losses_5v5 \
             FROM pokiwar_pvp_ratings WHERE player_id = $1",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query rating failed: {err}")))?;
    if let Some(row) = row {
        return Ok(row_to_rating(&row));
    }
    let acc_row = client
        .query_opt(
            "SELECT display_name FROM pokiwar_accounts WHERE player_id = $1",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query account failed: {err}")))?;
    let display_name = acc_row.map_or_else(|| player_id.to_string(), |r| r.get(0));
    client
        .execute(
            "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
            &[&player_id, &display_name],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres init rating failed: {err}")))?;
    Ok(PvpRatingRecord::default_for(player_id, display_name))
}

pub(super) async fn record_pvp_match_result(
    pool: &PgPool,
    record: PvpMatchRecord,
    rating_a_after: Option<i32>,
    rating_b_after: Option<i32>,
    beri_a_bonus: u64,
    beri_b_bonus: u64,
) -> Result<(PvpRatingRecord, Option<PvpRatingRecord>), RuntimeError> {
    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;

    let match_id_str = record.match_id.to_string();
    let turns_i32 = record.turns_played as i32;
    let hash_i64 = record.final_state_hash as i64;
    tx.execute(
        "INSERT INTO pokiwar_pvp_matches \
         (match_id, mode, player_a_id, player_b_id, winner_id, end_reason, rating_delta_a, rating_delta_b, turns_played, final_state_hash) \
         VALUES ($1::text::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
        &[
            &match_id_str,
            &record.mode.as_str(),
            &record.player_a_id,
            &record.player_b_id,
            &record.winner_id,
            &record.end_reason,
            &record.rating_delta_a,
            &record.rating_delta_b,
            &turns_i32,
            &hash_i64,
        ],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres insert pvp match failed: {err}")))?;

    let won_a = record.winner_id.as_ref().map(|w| w == &record.player_a_id);
    let won_b = record.winner_id.as_ref().map(|w| w == &record.player_b_id);

    let rec_a = update_pg_rating_and_beri(
        &tx,
        &record.player_a_id,
        record.mode,
        rating_a_after,
        won_a,
        beri_a_bonus,
    )
    .await?;

    let rec_b = if rating_b_after.is_some() || beri_b_bonus > 0 {
        Some(
            update_pg_rating_and_beri(
                &tx,
                &record.player_b_id,
                record.mode,
                rating_b_after,
                won_b,
                beri_b_bonus,
            )
            .await?,
        )
    } else {
        None
    };

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
    Ok((rec_a, rec_b))
}

pub(super) async fn get_leaderboard(
    pool: &PgPool,
    mode: PvpMode,
    limit: usize,
) -> Result<Vec<LeaderboardEntry>, RuntimeError> {
    let lim = i64::try_from(limit.clamp(1, 100)).unwrap_or(50);
    let query = match mode {
        PvpMode::Solo1v1 => {
            "SELECT player_id, display_name, rating_1v1, wins_1v1, losses_1v1 \
             FROM pokiwar_pvp_ratings ORDER BY rating_1v1 DESC, wins_1v1 DESC, player_id ASC LIMIT $1"
        }
        PvpMode::Free3v3 => {
            "SELECT player_id, display_name, rating_3v3, wins_3v3, losses_3v3 \
             FROM pokiwar_pvp_ratings ORDER BY rating_3v3 DESC, wins_3v3 DESC, player_id ASC LIMIT $1"
        }
        PvpMode::Domain5v5 => {
            "SELECT player_id, display_name, rating_5v5, wins_5v5, losses_5v5 \
             FROM pokiwar_pvp_ratings ORDER BY rating_5v5 DESC, wins_5v5 DESC, player_id ASC LIMIT $1"
        }
    };
    let client = pool.acquire().await?;
    let rows = client
        .query(query, &[&lim])
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres leaderboard failed: {err}")))?;
    Ok(rows
        .into_iter()
        .enumerate()
        .map(|(idx, row)| LeaderboardEntry {
            rank: idx + 1,
            player_id: row.get(0),
            display_name: row.get(1),
            rating: row.get(2),
            wins: row.get(3),
            losses: row.get(4),
        })
        .collect())
}

pub(super) async fn get_pvp_history(
    pool: &PgPool,
    player_id: &str,
    limit: usize,
) -> Result<Vec<PvpMatchRecord>, RuntimeError> {
    let lim = i64::try_from(limit.clamp(1, 50)).unwrap_or(20);
    let client = pool.acquire().await?;
    let rows = client
        .query(
            "SELECT match_id::text, mode, player_a_id, player_b_id, winner_id, end_reason, \
             rating_delta_a, rating_delta_b, turns_played, final_state_hash \
             FROM pokiwar_pvp_matches \
             WHERE player_a_id = $1 OR player_b_id = $1 \
             ORDER BY created_at DESC LIMIT $2",
            &[&player_id, &lim],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres history failed: {err}")))?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let id_str: String = row.get(0);
        let match_id = Uuid::parse_str(&id_str)
            .map_err(|err| RuntimeError::Internal(format!("invalid uuid in db: {err}")))?;
        let mode_str: String = row.get(1);
        let mode = PvpMode::parse(&mode_str)?;
        let turns_i32: i32 = row.get(8);
        let hash_i64: i64 = row.get(9);
        out.push(PvpMatchRecord {
            match_id,
            mode,
            player_a_id: row.get(2),
            player_b_id: row.get(3),
            winner_id: row.get(4),
            end_reason: row.get(5),
            rating_delta_a: row.get(6),
            rating_delta_b: row.get(7),
            turns_played: turns_i32.max(0) as u32,
            final_state_hash: hash_i64 as u64,
        });
    }
    Ok(out)
}

pub(super) async fn list_5v5_targets(
    pool: &PgPool,
    exclude_player_id: Option<String>,
    limit: usize,
) -> Result<Vec<DefenseTargetSummary>, RuntimeError> {
    let lim = i64::try_from(limit.clamp(1, 50)).unwrap_or(20);
    let client = pool.acquire().await?;
    let rows = client
        .query(
            "SELECT p.player_id, a.display_name, COALESCE(r.rating_5v5, 1000), p.profile_json::text \
             FROM pokiwar_profiles p \
             JOIN pokiwar_accounts a ON a.player_id = p.player_id \
             LEFT JOIN pokiwar_pvp_ratings r ON r.player_id = p.player_id \
             WHERE ($1::text IS NULL OR p.player_id <> $1) \
             ORDER BY COALESCE(r.rating_5v5, 1000) DESC, p.player_id ASC \
             LIMIT $2",
            &[&exclude_player_id, &lim],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres 5v5 targets failed: {err}")))?;
    let mut out = Vec::new();
    for row in rows {
        let player_id: String = row.get(0);
        let display_name: String = row.get(1);
        let rating_5v5: i32 = row.get(2);
        let raw_profile: String = row.get(3);
        let Ok(profile) = serde_json::from_str::<PlayerProfile>(&raw_profile) else {
            continue;
        };
        let squad = if !profile.squads.pvp_5v5_defense.is_empty() {
            profile.squads.pvp_5v5_defense.clone()
        } else if let Some(active) = &profile.active_pet_id {
            vec![active.clone()]
        } else {
            profile.owned_pets.keys().take(5).cloned().collect()
        };
        if squad.is_empty() {
            continue;
        }
        let levels = squad
            .iter()
            .map(|pid| profile.owned_pets.get(pid).map_or(1, |p| p.level))
            .collect();
        out.push(DefenseTargetSummary {
            player_id,
            display_name,
            rating_5v5,
            squad_pet_ids: squad,
            squad_levels: levels,
        });
    }
    Ok(out)
}

fn row_to_rating(row: &tokio_postgres::Row) -> PvpRatingRecord {
    PvpRatingRecord {
        player_id: row.get(0),
        display_name: row.get(1),
        rating_1v1: row.get(2),
        wins_1v1: row.get(3),
        losses_1v1: row.get(4),
        rating_3v3: row.get(5),
        wins_3v3: row.get(6),
        losses_3v3: row.get(7),
        rating_5v5: row.get(8),
        wins_5v5: row.get(9),
        losses_5v5: row.get(10),
    }
}

async fn update_pg_rating_and_beri(
    tx: &tokio_postgres::Transaction<'_>,
    player_id: &str,
    mode: PvpMode,
    new_rating: Option<i32>,
    won: Option<bool>,
    beri_bonus: u64,
) -> Result<PvpRatingRecord, RuntimeError> {
    let acc_row = tx
        .query_opt(
            "SELECT display_name FROM pokiwar_accounts WHERE player_id = $1",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query account failed: {err}")))?;
    let display_name = acc_row.map_or_else(|| player_id.to_string(), |r| r.get(0));
    tx.execute(
        "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
        &[&player_id, &display_name],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres ensure rating failed: {err}")))?;

    let row = tx
        .query_one(
            "SELECT player_id, display_name, rating_1v1, wins_1v1, losses_1v1, \
             rating_3v3, wins_3v3, losses_3v3, rating_5v5, wins_5v5, losses_5v5 \
             FROM pokiwar_pvp_ratings WHERE player_id = $1 FOR UPDATE",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres lock rating failed: {err}")))?;
    let mut rec = row_to_rating(&row);
    if let Some(rating) = new_rating {
        rec.apply_outcome(mode, rating, won);
        tx.execute(
            "UPDATE pokiwar_pvp_ratings SET \
             rating_1v1 = $2, wins_1v1 = $3, losses_1v1 = $4, \
             rating_3v3 = $5, wins_3v3 = $6, losses_3v3 = $7, \
             rating_5v5 = $8, wins_5v5 = $9, losses_5v5 = $10, \
             updated_at = NOW() WHERE player_id = $1",
            &[
                &player_id,
                &rec.rating_1v1,
                &rec.wins_1v1,
                &rec.losses_1v1,
                &rec.rating_3v3,
                &rec.wins_3v3,
                &rec.losses_3v3,
                &rec.rating_5v5,
                &rec.wins_5v5,
                &rec.losses_5v5,
            ],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres update rating failed: {err}")))?;
    }

    if beri_bonus > 0
        && let Some(p_row) = tx
            .query_opt(
                "SELECT profile_json::text FROM pokiwar_profiles WHERE player_id = $1 FOR UPDATE",
                &[&player_id],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres lock profile failed: {err}")))?
    {
        let raw: String = p_row.get(0);
        let mut profile: PlayerProfile = serde_json::from_str(&raw)
            .map_err(|err| RuntimeError::Internal(format!("corrupt profile json in db: {err}")))?;
        profile.beri = profile.beri.saturating_add(beri_bonus);
        let updated_json = serde_json::to_string(&profile)
            .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;
        tx.execute(
            "UPDATE pokiwar_profiles SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() WHERE player_id = $1",
            &[&player_id, &updated_json],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres update profile beri failed: {err}")))?;
    }

    Ok(rec)
}
