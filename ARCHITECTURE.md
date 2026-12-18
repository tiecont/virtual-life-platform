# Aetheria — Pokiwar / Pet Arena Architecture

## 1. System Overview & Bounded Contexts

Pokiwar (Pet Arena) uses a **Rust-authoritative core + WebAssembly shared rules + PostgreSQL persistence** architecture so combat math, progression formulas, SOP v3.3 blueprint compilation, and replay verification share a single implementation across server, simulator, and browser client.

```text
packages/pokiwar-catalog (35 Pets, 25 Cards, 5 Regions / 30 Stages, 35 Passives / 35 Rage Skills)
          │
          ▼
crates/pokiwar-combat-core (Deterministic 8x8 Match-3 Combat Engine, auto_rage & owner_pet_id)
          │
          ▼
crates/pokiwar-progression (SSOT Catalog, Validation, Blueprint Compiler, Quests, World Boss, Progression)
    ├───────────────────────────────┬───────────────────────────────────┐
    ▼                               ▼                                   ▼
crates/pokiwar-balance-sim   crates/aetheria-pet-arena           crates/pokiwar-combat-wasm
(Headless Balance Facade)    (PvE Replay, TeamBattle, ELO)       (Browser WASM Bridge)
                                    │                                   │
                                    ▼                                   ▼
apps/game-runtime (Sole Rust Runtime: Axum HTTP, 1v1/3v3/5v5 PvP WS,   apps/pokiwar-web (Vite + TS Client)
                   World Boss, Replays, --check-catalog, PgPool)         ├── ?studio-preview -> studio-preview.ts
    │                                                                    └── Full Game       -> app/boot-game.ts
    ├── Composes SQL: apps/game-runtime/migrations/0001_pokiwar_full_schema.sql
    │               + apps/game-runtime/migrations/0002_pokiwar_replays_and_meta.sql
    │               + apps/game-runtime/migrations/0003_pokiwar_world_boss.sql
    │               + apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql
    │
apps/platform-api + apps/admin-web (Control Plane: Dashboard v64, R18 Combat Studio /admin/pokiwar,
                                    Pet Studio + Original Library, Flow Asset Library,
                                    Universal Asset Release Control Tower, Operator Rotation 0075 / Studio 0076 / Review 0077)
```

---

## 2. Single Source of Truth (SSOT) Mechanisms

1. **Catalog, Quests, World Boss & Blueprint Compilation SSOT**:
   - `crates/pokiwar-progression/src/catalog/{types.rs,validation.rs,mod.rs}` defines all Pokiwar catalog types (`ProgressionCatalog`, `CatalogPet`, `CatalogCard`, `CatalogStage`, `CatalogProgression`), validation rules, and conversion to combat configs (35 Pets: 10 three-form evolutionary lines + 5 `fixed_legendary` Bosses, 25 Ultimate Cards, 5 Regions / 30 Stages).
   - `crates/pokiwar-progression/src/quests.rs` defines the 16 Daily, Weekly, and Achievement quests and reward claim validation.
   - `crates/pokiwar-progression/src/world_boss.rs` defines World Boss Raid rules (`12,000 HP`, Lv 30, 20 max turns, 3 daily attempts, Golden Hour `1.5x` rewards, damage milestones & leaderboard scoring).
   - `crates/pokiwar-progression/src/blueprint.rs` compiles SOP v3.3 Pet Studio `blueprint.json` overlays (`merge_blueprints_into_catalog`) for 3-form evolutionary lines.
   - `crates/pokiwar-balance-sim/src/catalog.rs` is a thin facade over `ProgressionCatalog`.
   - `crates/pokiwar-combat-wasm` exposes `progression_merge_blueprints_json` so `apps/pokiwar-web` delegates blueprint compilation to the compiled Rust WASM core instead of maintaining a duplicate TypeScript compiler.
   - `apps/game-runtime` is the sole Rust gameplay runtime (`crates/pokiwar-server` removed) and exposes `--check-catalog` for stdin JSON catalog verification.
2. **PostgreSQL Schema SSOT**:
   - `apps/game-runtime/src/features/persistence/mod.rs` composes `MIGRATION_SQL` directly at compile time via `concat!(include_str!(...))` from `0001_pokiwar_full_schema.sql`, `0002_pokiwar_replays_and_meta.sql`, `0003_pokiwar_world_boss.sql`, and `apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql` (also copied into `apps/game-runtime/Dockerfile` for OCI builds).
   - `apps/platform-api` manages the control-plane migration journal through `0078`, including `0075_operator_token_rotation.sql` (rotating operator cookie families & local operator seed via `pnpm run migration:run`), `0076_pokiwar_studio.sql`, `0077_pet_concept_review.sql`, and `0078_pet_concept_review_rejected.sql`.
3. **Database Connection Pooling & Modular Stores**:
   - `apps/game-runtime/src/features/persistence/postgres/pool.rs` provides a bounded, semaphore-gated `PgPool` (`DATABASE_MAX_CONNECTIONS` clamped to `1..=64`, default `16`) with automatic dead-socket reconnection instead of serializing requests behind a single client mutex.
   - Query logic is organized by aggregate (`postgres/{accounts,pve,pvp,replays,world_boss,catalog,mod}.rs`, `memory.rs`, `models.rs`), with production hardening in `features/runtime/{config,rate_limit,security,mod}.rs` (fail-fast `JWT_SECRET` ≥ 32 bytes, `POKIWAR_DEV_SEED` blocked in prod, redacted WS query token logging, per-route rate limiting, `ALLOWED_ORIGINS` CORS, `SIGTERM`/`SIGINT` graceful shutdown).
4. **Authoritative PvP & World Boss Modularization**:
   - `apps/game-runtime/src/features/pvp/` separates room state & config (`room.rs`), roster & turn broadcast builders (`roster.rs`), ELO & reward settlement (`settlement.rs`), queue/match orchestration (`manager.rs`), WS wire types (`protocol.rs`), WS socket transport (`ws.rs`), and HTTP endpoints (`mod.rs`) across `1v1` Ranked Seasons, `3v3` Free Team, and `5v5` Attack/Defense.
   - `apps/game-runtime/src/features/pet_arena/{mod.rs,world_boss.rs}` handles server-authoritative PvE replay verification, progression mutations, quests, replays, and World Boss Raid sessions.
5. **Reactive Web Client, Dual Entrypoint & Lazy PixiJS Runtime**:
   - `apps/pokiwar-web/src/combat/catalog.ts` provides a reactive catalog store (`subscribeCatalog`) fed by live server bundles (`server-client.ts`) and WASM blueprint merges (`progression/adapter.ts`).
   - `apps/pokiwar-web/src/main.ts` dispatches cleanly between the Admin Combat Studio iframe (`?studio-preview` → fetches `/api/catalog/pokiwar` and mounts `src/studio-preview.ts`) and the full playable game (`src/app/boot-game.ts`, wiring `src/app/{state,template,hub-controller,pvp-controller}.ts` and pure zero-Pixi constants in `src/scene/constants.ts`).
   - Heavy PixiJS rendering, audio, shader VFX, R18 pet rigs, and duel/replay orchestration live in `src/app/battle-runtime.ts`, dynamically imported (`import('./battle-runtime')`) on entering battle/sandbox/replay or opening Dev Tools, and split cleanly across Rollup/Rolldown chunks in `apps/pokiwar-web/vite.config.ts`.
6. **Admin Control Plane & Asset Production Pipeline**:
   - `apps/admin-web` provides Dashboard v64, R18 Combat Studio (`/admin/pokiwar`), Pet Studio (`/admin/pet-studio`) with Original Library (`/api/admin/pet-studio/original/*`), Reference Deconstructor, Layer Rig tools, and idle loopback session renewal, Flow Asset Library (`/admin/assets/flow-library`), and Universal Asset Release Control Tower (`/admin/assets`).
   - `apps/platform-api` serves versioned Pokiwar snapshots (`/api/admin/pokiwar`, `/api/catalog/pokiwar`), atomic release/rollback transactions (`/api/admin/releases/*`, `/api/catalog/manifest`), and rotating operator sessions.
   - Published runtime asset manifests live under `assets/runtime/{pet,vfx,arena,audio}/*/manifest.json` (`86` manifests: `35` Pets, `35` VFX, `5` Arenas, `11` Audio packs; `2.9%` wing quota).

---

## 3. Repository Module Boundaries

| Category | Paths | Status |
| --- | --- | --- |
| **Active Pokiwar Core** | `packages/pokiwar-catalog/`, `crates/pokiwar-*`, `crates/aetheria-pet-arena/`, `crates/aetheria-security/`, `apps/game-runtime/`, `apps/pokiwar-web/` | Active development & verified by CI (`17/17` checks) |
| **Asset Studio & Admin Control Plane** | `assets/`, `apps/admin-web/`, `apps/platform-api/`, `apps/asset-dashboard/`, `packages/asset-manifest-core/`, `packages/pet-prompt-compiler/`, `packages/pet-layer-rig/`, `tools/{asset,pet}-pipeline/`, `docs/workflows/ADD_PET_SOP.md` | Active production & release control plane (`@aetheria/asset-manifest-core` contract) |
| **Frozen Legacy & Governance** | `apps/portal-web/`, `apps/mobile/`, `apps/unity-client/`, `packages/*-world/`, `crates/aetheria-{game-core,world,protocol,gateway,persistence}/`, `.github/workflows/`, `tests/governance/` | Frozen for backward-compatible CI governance |

---

## 4. Standard Verification Commands

```bash
# Rust formatting, lint, tests, and balance verification
cargo fmt --all -- --check
cargo check --workspace --all-targets --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test -p pokiwar-combat-core -p pokiwar-combat-wasm -p pokiwar-progression -p pokiwar-balance-sim -p aetheria-pet-arena -p aetheria-security -p aetheria-game-runtime --locked
cargo run --release --locked -p pokiwar-balance-sim -- --tier all --games-per-pair 20 --seed 2026

# Catalog, WASM bridge, and pokiwar-web unit + bundle checks
pnpm --filter pokiwar-catalog test
pnpm --filter pokiwar-catalog validate
pnpm --filter pokiwar-web wasm:build
pnpm --filter pokiwar-web test
pnpm --filter pokiwar-web build

# Workspace boundaries, architecture ownership, and governance tests
node scripts/check-boundaries.mjs
pnpm governance:check
pnpm architecture:check
pnpm ci:check
pnpm test:governance
```

---

## 5. Production Operations & Load Testing

- [Pokiwar Production Operations Runbook](docs/operations/POKIWAR_PRODUCTION_RUNBOOK.md)
- Concurrent PvP WebSocket load benchmark: `node scripts/bench-pokiwar-pvp-load.mjs --base-url http://127.0.0.1:4400 --rooms 10`
