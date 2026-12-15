# Unified Pokiwar Game Runtime (`aetheria-game-runtime`)

Single authoritative Rust runtime binary serving Pet Arena (Pokiwar) authentication, progression, replay-verified PvE, real-time PvP over WebSockets (`1v1`, `3v3`, `5v5`), and PostgreSQL persistence.

## Environment Variables

- `APP_ENV`: `development` or `production` (release builds default fail-closed to `production`).
- `AETHERIA_RUNTIME_BIND` (fallback `POKIWAR_SERVER_BIND`): HTTP/WS bind address, default `127.0.0.1:4400`.
- `DATABASE_URL` (fallback `AETHERIA_GAME_DATABASE_URL`): PostgreSQL connection URL. When omitted in development, uses `InMemoryStore`.
- `JWT_SECRET`: Required and at least 32 bytes when `APP_ENV=production` (never falls back to a hardcoded default in production). In `development`, falls back cleanly for local dev ergonomics.
- `ALLOWED_ORIGINS`: Comma-separated list of allowed CORS origins. Must not contain `*` in `production`; defaults to local `127.0.0.1`/`localhost` Vite origins in `development`.
- `POKIWAR_DEV_SEED`: Opt-in (`1` / `true`) to seed `dev_trainer` and `dev_rival` in `development`. Defaults to `0` and is always ignored in `production`.
- `POKIWAR_CATALOG_DIR`: Optional override for `packages/pokiwar-catalog/data`.

## Local & Docker Runbook

- Local dev (InMemoryStore + dev seed):
  ```sh
  node scripts/play-pokiwar-full.mjs
  ```
- Docker Compose (PostgreSQL 17.7 + `game-runtime` + `pokiwar-web`):
  ```sh
  docker compose -f infra/compose/pokiwar.yml up -d --build
  ```
- Full-flow E2E verification against the running Compose stack:
  ```sh
  node scripts/e2e-pokiwar-full-flow.mjs
  ```
