use std::collections::HashSet;

use super::pool::PgPool;
use crate::{
    error::RuntimeError,
    features::persistence::models::{
        ReleasedCatalogSnapshot, RuntimeAssetManifestResponse, RuntimeAssetRecord,
        format_epoch_iso_utc, now_epoch_secs,
    },
};

pub(super) async fn get_catalog_version(pool: &PgPool) -> Result<u64, RuntimeError> {
    let client = pool.acquire().await?;
    let row = client
        .query_opt(
            "SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE",
            &[],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres catalog version failed: {err}")))?;
    let version: i64 = row.map_or(0, |r| r.get(0));
    Ok(version.max(0) as u64)
}

pub(super) async fn load_released_pet_catalog(
    pool: &PgPool,
) -> Result<ReleasedCatalogSnapshot, RuntimeError> {
    let client = pool.acquire().await?;
    let ver_row = client
        .query_opt(
            "SELECT active_catalog_version FROM game_catalog_state WHERE singleton = TRUE",
            &[],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres catalog version failed: {err}")))?;
    let catalog_version = ver_row.map_or(0i64, |r| r.get(0)).max(0) as u64;

    let asset_rows = client
        .query(
            "SELECT asset_key, status, (active_manifest->'payload'->'blueprint')::text \
             FROM game_assets \
             WHERE asset_type = 'pet' \
             ORDER BY asset_key ASC",
            &[],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres load game_assets failed: {err}"))
        })?;

    let mut seen_keys = HashSet::new();
    let mut released_pet_blueprints = Vec::new();
    let mut disabled_pet_ids = Vec::new();
    for row in asset_rows {
        let asset_key: String = row.get(0);
        let status: String = row.get(1);
        let blueprint_text: Option<String> = row.get(2);
        seen_keys.insert(asset_key.clone());
        if status == "disabled" {
            disabled_pet_ids.push(asset_key);
        } else if status == "released"
            && let Some(raw_bp) = blueprint_text
            && let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_bp)
        {
            released_pet_blueprints.push(val);
        }
    }

    let pet_rows = client
        .query(
            "SELECT pet_id, status, blueprint::text FROM pets ORDER BY pet_id ASC",
            &[],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres load pets failed: {err}")))?;
    for row in pet_rows {
        let pet_id: String = row.get(0);
        if seen_keys.contains(&pet_id) {
            continue;
        }
        let status: String = row.get(1);
        let raw_bp: String = row.get(2);
        if status == "disabled" {
            disabled_pet_ids.push(pet_id);
        } else if status == "released"
            && let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_bp)
        {
            released_pet_blueprints.push(val);
        }
    }

    Ok(ReleasedCatalogSnapshot {
        catalog_version,
        released_pet_blueprints,
        disabled_pet_ids,
    })
}

pub(super) async fn upsert_released_pet_asset(
    pool: &PgPool,
    pet_id: String,
    display_name: String,
    version: String,
    blueprint: serde_json::Value,
    status: String,
) -> Result<u64, RuntimeError> {
    let manifest_json = serde_json::json!({
        "schema_version": "3.3.0",
        "asset_type": "pet",
        "asset_key": pet_id,
        "version": version,
        "payload": {
            "blueprint": blueprint,
        }
    })
    .to_string();
    let prefix = format!("bundles/pet/{pet_id}/{version}/");
    let mut client = pool.acquire().await?;
    let tx = client
        .transaction()
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres begin tx failed: {err}")))?;
    tx.execute(
        "INSERT INTO game_assets \
         (asset_type, asset_key, display_name, status, active_version, active_r2_prefix, active_manifest, updated_by) \
         VALUES ('pet', $1, $2, $3, $4, $5, $6::text::jsonb, 'runtime_sync') \
         ON CONFLICT (asset_type, asset_key) DO UPDATE SET \
         display_name = EXCLUDED.display_name, \
         status = EXCLUDED.status, \
         active_version = EXCLUDED.active_version, \
         active_r2_prefix = EXCLUDED.active_r2_prefix, \
         active_manifest = EXCLUDED.active_manifest, \
         updated_at = NOW()",
        &[&pet_id, &display_name, &status, &version, &prefix, &manifest_json],
    )
    .await
    .map_err(|err| RuntimeError::Internal(format!("postgres upsert game_assets failed: {err}")))?;
    let ver_row = tx
        .query_one(
            "UPDATE game_catalog_state \
             SET active_catalog_version = active_catalog_version + 1, updated_at = NOW() \
             WHERE singleton = TRUE \
             RETURNING active_catalog_version",
            &[],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres bump catalog_version failed: {err}"))
        })?;
    tx.commit().await.map_err(|err| {
        RuntimeError::Internal(format!("postgres commit catalog tx failed: {err}"))
    })?;
    let new_ver: i64 = ver_row.get(0);
    Ok(new_ver.max(0) as u64)
}

pub(super) async fn get_runtime_asset_manifest(
    pool: &PgPool,
    client_version: Option<u64>,
) -> Result<RuntimeAssetManifestResponse, RuntimeError> {
    let client = pool.acquire().await?;
    let state_row = client
        .query_opt(
            "SELECT active_catalog_version, \
             to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') \
             FROM game_catalog_state WHERE singleton = TRUE",
            &[],
        )
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres catalog state failed: {err}")))?;

    let (catalog_version, updated_at) = match state_row {
        Some(row) => {
            let ver: i64 = row.get(0);
            let ts: String = row.get(1);
            (ver.max(0) as u64, ts)
        }
        None => (0u64, format_epoch_iso_utc(now_epoch_secs())),
    };

    if client_version == Some(catalog_version) && catalog_version > 0 {
        return Ok(RuntimeAssetManifestResponse {
            catalog_version,
            unchanged: true,
            assets: Vec::new(),
            updated_at,
        });
    }

    let rows = client
        .query(
            "SELECT asset_type, asset_key, display_name, status, active_version, active_r2_prefix, \
             active_manifest::text, \
             to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') \
             FROM game_assets \
             WHERE status = 'released' \
               AND active_version IS NOT NULL \
               AND active_r2_prefix IS NOT NULL \
               AND active_manifest IS NOT NULL \
             ORDER BY asset_type ASC, asset_key ASC",
            &[],
        )
        .await
        .map_err(|err| {
            RuntimeError::Internal(format!("postgres load runtime manifest failed: {err}"))
        })?;

    let mut assets = Vec::with_capacity(rows.len());
    for row in rows {
        let raw_manifest: String = row.get(6);
        let active_manifest = serde_json::from_str(&raw_manifest).map_err(|err| {
            RuntimeError::Internal(format!("corrupt active_manifest json in db: {err}"))
        })?;
        assets.push(RuntimeAssetRecord {
            asset_type: row.get(0),
            asset_key: row.get(1),
            display_name: row.get(2),
            status: row.get(3),
            active_version: row.get(4),
            active_r2_prefix: row.get(5),
            active_manifest,
            updated_at: row.get(7),
        });
    }

    Ok(RuntimeAssetManifestResponse {
        catalog_version,
        unchanged: false,
        assets,
        updated_at,
    })
}
