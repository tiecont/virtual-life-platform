use pokiwar_progression::PlayerProfile;

use super::pool::PgPool;
use crate::{error::RuntimeError, features::persistence::models::PlayerAccount};

pub(super) async fn create_account_with_profile(
    pool: &PgPool,
    account: PlayerAccount,
    profile: PlayerProfile,
) -> Result<(PlayerAccount, PlayerProfile), RuntimeError> {
    let profile_json = serde_json::to_string(&profile)
        .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;
    let normalized_username = account.username.as_ref().map(|u| u.to_ascii_lowercase());
    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;

    if let Some(ref uname) = normalized_username {
        let exists = tx
            .query_opt(
                "SELECT player_id FROM pokiwar_accounts WHERE LOWER(username) = $1",
                &[uname],
            )
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres query failed: {err}")))?;
        if exists.is_some() {
            return Err(RuntimeError::Conflict(format!(
                "username '{}' is already taken",
                account.username.as_deref().unwrap_or("")
            )));
        }
    }

    let inserted = tx
        .execute(
            "INSERT INTO pokiwar_accounts (player_id, username, display_name, password_hash, is_guest) \
             VALUES ($1, $2, $3, $4, $5) ON CONFLICT (player_id) DO NOTHING",
            &[
                &account.player_id,
                &normalized_username,
                &account.display_name,
                &account.password_hash,
                &account.is_guest,
            ],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres insert account failed: {err}")))?;
    if inserted == 0 {
        return Err(RuntimeError::Conflict(format!(
            "account already exists for player '{}'",
            account.player_id
        )));
    }

    tx.execute(
        "INSERT INTO pokiwar_profiles (player_id, profile_json) VALUES ($1, $2::text::jsonb)",
        &[&account.player_id, &profile_json],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres insert profile failed: {err}")))?;

    tx.execute(
        "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
        &[&account.player_id, &account.display_name],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres init rating failed: {err}")))?;

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
    Ok((account, profile))
}

pub(super) async fn get_account_by_id(
    pool: &PgPool,
    player_id: &str,
) -> Result<PlayerAccount, RuntimeError> {
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT player_id, username, display_name, password_hash, is_guest \
             FROM pokiwar_accounts WHERE player_id = $1",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query account failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "account not found: '{player_id}'"
        )));
    };
    Ok(PlayerAccount {
        player_id: row.get(0),
        username: row.get(1),
        display_name: row.get(2),
        password_hash: row.get(3),
        is_guest: row.get(4),
    })
}

pub(super) async fn get_account_by_username(
    pool: &PgPool,
    username: &str,
) -> Result<PlayerAccount, RuntimeError> {
    let normalized = username.to_ascii_lowercase();
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT player_id, username, display_name, password_hash, is_guest \
             FROM pokiwar_accounts WHERE LOWER(username) = $1",
            &[&normalized],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query username failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "account not found for username '{username}'"
        )));
    };
    Ok(PlayerAccount {
        player_id: row.get(0),
        username: row.get(1),
        display_name: row.get(2),
        password_hash: row.get(3),
        is_guest: row.get(4),
    })
}

pub(super) async fn upgrade_guest_account(
    pool: &PgPool,
    player_id: String,
    raw_username: String,
    display_name: String,
    password_hash: String,
) -> Result<PlayerAccount, RuntimeError> {
    let normalized = raw_username.to_ascii_lowercase();
    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;

    let conflict = tx
        .query_opt(
            "SELECT player_id FROM pokiwar_accounts WHERE LOWER(username) = $1 AND player_id <> $2",
            &[&normalized, &player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query failed: {err}")))?;
    if conflict.is_some() {
        return Err(RuntimeError::Conflict(format!(
            "username '{raw_username}' is already taken"
        )));
    }

    let row = tx
        .query_opt(
            "SELECT is_guest FROM pokiwar_accounts WHERE player_id = $1 FOR UPDATE",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres lock account failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "account not found: '{player_id}'"
        )));
    };
    let is_guest: bool = row.get(0);
    if !is_guest {
        return Err(RuntimeError::Conflict(
            "account is already registered".to_string(),
        ));
    }

    tx.execute(
        "UPDATE pokiwar_accounts \
         SET username = $2, display_name = $3, password_hash = $4, is_guest = FALSE, updated_at = NOW() \
         WHERE player_id = $1",
        &[&player_id, &normalized, &display_name, &password_hash],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres upgrade account failed: {err}")))?;

    tx.execute(
        "UPDATE pokiwar_pvp_ratings SET display_name = $2, updated_at = NOW() WHERE player_id = $1",
        &[&player_id, &display_name],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres update rating name failed: {err}")))?;

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;

    Ok(PlayerAccount {
        player_id,
        username: Some(normalized),
        display_name,
        password_hash: Some(password_hash),
        is_guest: false,
    })
}

pub(super) async fn create_profile(
    pool: &PgPool,
    player_id: String,
    profile: PlayerProfile,
) -> Result<PlayerProfile, RuntimeError> {
    let profile_json = serde_json::to_string(&profile)
        .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;
    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;

    let display_name = format!("Trainer {}", &player_id[..player_id.len().min(8)]);
    tx.execute(
        "INSERT INTO pokiwar_accounts (player_id, display_name, is_guest) \
         VALUES ($1, $2, TRUE) ON CONFLICT (player_id) DO NOTHING",
        &[&player_id, &display_name],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres ensure account failed: {err}")))?;

    let affected = tx
        .execute(
            "INSERT INTO pokiwar_profiles (player_id, profile_json) \
             VALUES ($1, $2::text::jsonb) \
             ON CONFLICT (player_id) DO NOTHING",
            &[&player_id, &profile_json],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres insert failed: {err}")))?;
    if affected == 0 {
        return Err(RuntimeError::Conflict(format!(
            "profile already exists for player '{player_id}'"
        )));
    }

    tx.execute(
        "INSERT INTO pokiwar_pvp_ratings (player_id, display_name) VALUES ($1, $2) ON CONFLICT (player_id) DO NOTHING",
        &[&player_id, &display_name],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres init rating failed: {err}")))?;

    tx.commit()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres commit failed: {err}")))?;
    Ok(profile)
}

pub(super) async fn get_profile(
    pool: &PgPool,
    player_id: &str,
) -> Result<PlayerProfile, RuntimeError> {
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT profile_json::text FROM pokiwar_profiles WHERE player_id = $1",
            &[&player_id],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres query failed: {err}")))?;
    let Some(row) = row else {
        return Err(RuntimeError::NotFound(format!(
            "profile not found: '{player_id}'"
        )));
    };
    let raw: String = row.get(0);
    serde_json::from_str(&raw)
        .map_err(|err| RuntimeError::Internal(format!("corrupt profile json in db: {err}")))
}

pub(super) async fn save_profile(
    pool: &PgPool,
    player_id: &str,
    profile: PlayerProfile,
) -> Result<PlayerProfile, RuntimeError> {
    let profile_json = serde_json::to_string(&profile)
        .map_err(|err| RuntimeError::Internal(format!("serialize profile failed: {err}")))?;
    let client = pool.acquire().await?;
    let affected = client
        .execute(
            "UPDATE pokiwar_profiles \
             SET profile_json = $2::text::jsonb, version = version + 1, updated_at = NOW() \
             WHERE player_id = $1",
            &[&player_id, &profile_json],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres update failed: {err}")))?;
    if affected == 0 {
        return Err(RuntimeError::NotFound(format!(
            "profile not found: '{player_id}'"
        )));
    }
    Ok(profile)
}
