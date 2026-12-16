# Aetheria — Pokiwar / Pet Arena Architecture

## 1. System Overview & Bounded Contexts

Pokiwar (Pet Arena) uses a **Rust-authoritative core + WebAssembly shared rules + PostgreSQL persistence** architecture so combat math, progression formulas, SOP v3.3 blueprint compilation, and replay verification share a single implementation across server, simulator, and browser client.

```text
packages/pokiwar-catalog (JSON Schema & Baseline Data)
          │
          ▼
crates/pokiwar-combat-core (Deterministic 8x8 Match-3 Combat Engine)
          │
          ▼
crates/pokiwar-progression (SSOT Catalog Types, Validation, Blueprint Compiler, Progression Engine)
    ├───────────────────────────────┬───────────────────────────────────┐
    ▼                               ▼                                   ▼
crates/pokiwar-balance-sim   crates/aetheria-pet-arena           crates/pokiwar-combat-wasm
(Headless Balance Facade)    (PvE Replay, TeamBattle, ELO)       (Browser WASM Bridge)
                                    │                                   │
                                    ▼                                   ▼
apps/game-runtime (Axum HTTP + PvP WebSocket + PgPool)          apps/pokiwar-web (Vite + TS Client)
    │
    └── Composes SQL: apps/game-runtime/migrations/0001_pokiwar_full_schema.sql
                    + apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql
```

---

## 2. Single Source of Truth (SSOT) Mechanisms

1. **Catalog & Blueprint Compilation SSOT**:
   - `crates/pokiwar-progression/src/catalog/{types.rs,validation.rs,mod.rs}` defines all Pokiwar catalog types (`ProgressionCatalog`, `CatalogPet`, `CatalogCard`, `CatalogStage`, `CatalogProgression`), validation rules, and conversion to combat configs.
   - `crates/pokiwar-progression/src/blueprint.rs` compiles SOP v3.3 Pet Studio `blueprint.json` overlays (`merge_blueprints_into_catalog`) for 3-form evolutionary lines.
   - `crates/pokiwar-balance-sim/src/catalog.rs` is a thin facade over `ProgressionCatalog`.
   - `crates/pokiwar-combat-wasm` exposes `progression_merge_blueprints_json` so `apps/pokiwar-web` delegates blueprint compilation to the compiled Rust WASM core instead of maintaining a duplicate TypeScript compiler.
2. **PostgreSQL Schema SSOT**:
   - `apps/game-runtime/src/features/persistence/mod.rs` composes `MIGRATION_SQL` directly at compile time via `concat!(include_str!(...))` from `apps/game-runtime/migrations/0001_pokiwar_full_schema.sql`, `apps/game-runtime/migrations/0002_pokiwar_replays_and_meta.sql`, and `apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql` (also copied into `apps/game-runtime/Dockerfile` for OCI builds).
3. **Database Connection Pooling & Modular Stores**:
   - `apps/game-runtime/src/features/persistence/postgres/pool.rs` provides a bounded, semaphore-gated `PgPool` (`DATABASE_MAX_CONNECTIONS` clamped to `1..=64`, default `16`) with automatic dead-socket reconnection instead of serializing requests behind a single client mutex.
   - Query logic is organized by aggregate (`postgres/{accounts,pve,pvp,catalog,mod}.rs`, `memory.rs`, `models.rs`).
4. **Authoritative PvP Modularization**:
   - `apps/game-runtime/src/features/pvp/` separates room state & config (`room.rs`), roster & turn broadcast builders (`roster.rs`), ELO & reward settlement (`settlement.rs`), queue/match orchestration (`manager.rs`), WS wire types (`protocol.rs`), WS socket transport (`ws.rs`), and HTTP endpoints (`mod.rs`).
5. **Reactive Web Client & Lazy PixiJS Runtime**:
   - `apps/pokiwar-web/src/combat/catalog.ts` provides a reactive catalog store (`subscribeCatalog`) fed by live server bundles (`server-client.ts`) and WASM blueprint merges (`progression/adapter.ts`).
   - `apps/pokiwar-web/src/main.ts` is a thin composition root wiring `src/app/{state,template,hub-controller,pvp-controller}.ts` and pure zero-Pixi constants (`src/scene/constants.ts`).
   - Heavy PixiJS rendering, audio, shader VFX, and duel orchestration live in `src/app/battle-runtime.ts`, dynamically imported (`import('./app/battle-runtime')`) on entering battle/sandbox or `?dev=1`, and split cleanly across Rollup/Rolldown chunks in `apps/pokiwar-web/vite.config.ts`.

---

## 3. Repository Module Boundaries

| Category | Paths | Status |
| --- | --- | --- |
| **Active Pokiwar Core** | `packages/pokiwar-catalog/`, `crates/pokiwar-*`, `crates/aetheria-pet-arena/`, `crates/aetheria-security/`, `apps/game-runtime/`, `apps/pokiwar-web/` | Active development & verified by CI |
| **Asset Studio & Tooling** | `assets/`, `apps/admin-web/`, `apps/asset-dashboard/`, `packages/pet-prompt-compiler/`, `packages/pet-layer-rig/`, `docs/workflows/ADD_PET_SOP.md` | Parallel asset track (manifest consumer contract via `@aetheria/asset-manifest-core`) |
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
