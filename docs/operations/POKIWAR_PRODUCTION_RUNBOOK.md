# Pokiwar Production Operations Runbook

## 1. System Topology & Responsibilities

| Component | Path / Binary | Role |
| --- | --- | --- |
| **Authoritative Runtime** | `apps/game-runtime` (`aetheria-game-runtime`) | Axum HTTP API, WebSocket 1v1/3v3/5v5 PvP rooms, PostgreSQL persistence, live R2/blueprint catalog sync |
| **Web Client** | `apps/pokiwar-web` (`dist/`) | Static Vite + PixiJS + WASM client (`crates/pokiwar-combat-wasm`) |
| **PostgreSQL** | `apps/game-runtime/migrations/0001..0002` + `0074_universal_asset_versioning.sql` | Accounts, profiles, PvE sessions/actions, PvP ratings/matches, deterministic match replays, released Pet Studio assets |
| **R2 Asset CDN** | `bundles/{pet,vfx,audio,arena}/<key>/<version>/` | Immutable published bundles served with `manifest.json` |

---

## 2. Production Environment & Security Configuration

`aetheria-game-runtime` fails fast on startup in `APP_ENV=production` if any security invariant is violated:

| Variable | Required in Production | Notes |
| --- | --- | --- |
| `APP_ENV` | Yes (`production`) | Release builds default to `production` if unset |
| `JWT_SECRET` | Yes (>= 32 bytes) | HMAC-SHA256 signing key for player bearer tokens |
| `ALLOWED_ORIGINS` | Yes (exact origins, comma-separated) | Wildcard `*` is rejected in production |
| `DATABASE_URL` | Yes (`postgres://...`) | Runs idempotent `MIGRATION_SQL` on startup |
| `DATABASE_MAX_CONNECTIONS` | Optional (default `16`, clamped `1..=64`) | Semaphore-gated `PgPool` capacity |
| `AETHERIA_RUNTIME_BIND` | Optional (default `0.0.0.0:4400`) | HTTP + WS listener address |
| `POKIWAR_CATALOG_DIR` | Optional (default `/app/packages/pokiwar-catalog/data`) | Baseline validated 6-file JSON catalog |
| `POKIWAR_DEV_SEED` | **Must be unset / ignored** | Ignored automatically when `APP_ENV=production` |

---

## 3. Migrations & Schema Verification

`MIGRATION_SQL` in `apps/game-runtime/src/features/persistence/mod.rs` composes:
1. `apps/game-runtime/migrations/0001_pokiwar_full_schema.sql` (`pokiwar_accounts`, `pokiwar_profiles`, `pokiwar_pve_sessions`, `pokiwar_pvp_ratings`, `pokiwar_pvp_matches`)
2. `apps/game-runtime/migrations/0002_pokiwar_replays_and_meta.sql` (`pokiwar_pve_sessions.actions_json`, `pokiwar_match_replays`)
3. `apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql` (`game_assets`, `game_catalog_state`, `pet_skill_cards`, `pets`)

All DDL uses `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`, making startup re-runs idempotent.

Before upgrading production:
```bash
pg_dump "$DATABASE_URL" --format=custom --file="pokiwar_pre_upgrade_$(date -u +%Y%m%dT%H%M%SZ).dump"
```

---

## 4. Health, Readiness & Metrics

| Endpoint | Purpose | Expected Response |
| --- | --- | --- |
| `GET /health/live` | Container liveness probe (`--healthcheck` CLI flag uses this) | `200 OK` (`status: "ok"`, `pets`, `cards`, `stages`) |
| `GET /health/ready` | Load-balancer readiness (verifies `PgPool` `SELECT 1`) | `200 OK` when DB healthy, `503` otherwise |
| `GET /api/pokiwar/health` | Service & loaded catalog count summary | `200 OK` |
| `GET /metrics` | Prometheus scrape (`aetheria_pokiwar_health_requests_total`) | `200 OK` (`text/plain; version=0.0.4`) |

---

## 5. Key API & WebSocket Endpoints

- **Catalog & Assets:** `GET /api/pokiwar/v1/catalog?since=<version>`
- **Auth:** `POST /api/pokiwar/v1/auth/{register,login,guest,upgrade-guest}`, `GET /api/pokiwar/v1/auth/me`
- **Progression & Quests:** `GET /api/pokiwar/v1/profiles/{player_id}`, `GET /api/pokiwar/v1/profiles/{player_id}/quests`, `POST /api/pokiwar/v1/profiles/{player_id}/quests/claim`
- **PvE & Replays:** `POST /api/pokiwar/v1/pve/{start,complete}`, `GET /api/pokiwar/v1/replays/{match_id}`, `GET /api/pokiwar/v1/replays/player/{player_id}`
- **PvP & Season:** `GET /api/pokiwar/v1/pvp/{season,leaderboard,history/{player_id},5v5/targets}`, `WS /ws/pokiwar/v1/pvp`

---

## 6. Asset Release & Hot-Reload (SOP Law 13 & 14)

1. Local Pet Studio builds and publishes immutable bundles to R2 `bundles/<type>/<key>/<version>/` only (never writes directly to Production PostgreSQL).
2. Production Admin Portal runs the Compatibility Gate (`min_engine_schema`, `motion_rigs`, `board_ops`, `asset_dependencies`) and commits the release inside a single PostgreSQL transaction, incrementing `game_catalog_state.active_catalog_version`.
3. `aetheria-game-runtime` detects `store.get_catalog_version() != catalog.version()` on `/api/pokiwar/v1/catalog` and profile initialization, recompiling the live `ProgressionCatalog` without restarting active PvP rooms.
4. Rollback: revert `game_assets` active version in Admin Portal to the prior immutable R2 version and bump `active_catalog_version`.

---

## 7. Pre-Release Verification & Load Benchmark

Run workspace checks and container smoke before promoting a release image:

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
pnpm --filter pokiwar-catalog test
pnpm --filter pokiwar-web build

# OCI hardening smoke (requires built Docker image tag)
python3 apps/game-runtime/tools/oci-smoke.py <image-tag>

# Concurrent WebSocket 1v1 PvP load benchmark against a running runtime
node scripts/bench-pokiwar-pvp-load.mjs --base-url http://127.0.0.1:4400 --rooms 10
```

---

## 8. Incident Triage Playbook

1. **`503` on `/health/ready`**: Check PostgreSQL connectivity and `DATABASE_MAX_CONNECTIONS` saturation; inspect `pg_stat_activity` for long-running locks.
2. **WS `429 Too Many Requests` / `rate_limited`**: Verify reverse proxy forwards `X-Forwarded-For` cleanly so all players do not share one rate-limit bucket (`ws_upgrade` / `auth`).
3. **Catalog hot-reload failure**: Check `aetheria-game-runtime` logs for `CatalogInvalid` errors from `merge_blueprints_into_catalog`; rollback the offending `game_assets` row to its previous immutable R2 bundle version.
4. **Replay mismatch / `400 replay_rejected`**: Confirm client `pokiwar-combat-wasm` matches the deployed server `pokiwar-combat-core` crate revision and `catalog_version`.
