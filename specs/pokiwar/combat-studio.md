# Pokiwar Combat Studio

Open `/admin/pokiwar` with an operator session. Select a Pet by name or open
`/admin/pokiwar?pet=<catalog-id>`. The preview changes only the left actor.
The right actor uses the published opponent and keeps its idle rate even
when previewing that same species. The game collection retains its own
duel controls.

## Review an edit

1. Choose an action. Edit the Pet's idle rate, cadence, impact strength,
   tint, opacity, persistence and released effect. Replay the action.
   The action buttons rehearse presentation without awarding damage or
   rewards. The board test runs a deterministic WASM move. It uses the
   published combat catalog with the preview presentation overrides.
2. Check shared timing separately. Changing shared board timing affects
   every Pet. Use the asset tab to select an available board or card frame.
   Manage media versions through `/admin/assets` and author rigs in Pet Studio.
   Catalog-only entries need a released rig for authored motion.
3. Review the full draft before publishing. Drafts contain the entire catalog,
   including changes made while switching Pets. An outdated revision is
   rejected. Copy unsaved edits before reloading and reconciling.
4. Publish from Admin with CSRF and operator authorization. Check the new
   match after publication. Restore a compatible published snapshot from
   history to reverse configuration changes. This creates a new version.
   Media releases and rollbacks have their own compatibility gate.
   A snapshot missing the combat rules must be upgraded before reuse.

## Service requirements

Apply platform migrations through `0076_pokiwar_studio.sql`. Configure
`DATABASE_URL` for the platform API and pokiwar-server against the same
database. Build `cargo build --release -p pokiwar-server` and set
`POKIWAR_VALIDATOR_BINARY` to the executable on the API host. It must
accept `--check-catalog`. Configure the operator authentication key,
operator account, Redis and the existing R2 credentials on the server.
The optional `POKIWAR_MEDIA_CACHE` points to an absolute runtime directory
such as `$PWD/assets/runtime`. A file is usable only if its SHA-256 matches
the authorized manifest. Missing or stale files are fetched from R2.

Use matching origins without trailing slashes. For local development set
`ADMIN_ORIGIN=http://127.0.0.1:3400`,
`ADMIN_API_ORIGIN=http://127.0.0.1:4300` and
`POKIWAR_GAME_ORIGIN=http://127.0.0.1:5179` on Admin. Set
`VITE_ADMIN_ORIGIN=http://127.0.0.1:3400` on the game. Vite proxies
`PLATFORM_API_URL` and `POKIWAR_SERVER_URL` to the local API and game
server on ports 4300 and 4410 by default. For a built game route the
same API paths through its host. Keep the preview frame and message
origins restricted to the configured hosts.

## Initial import

Prepare the approved runtime assets listed in `config/gameplay/pokiwar-r18.json`
and their declared VFX dependencies. Run
`node --env-file=.env --import tsx tools/asset-pipeline/seed-pokiwar.ts`
from the repository root to export `artifacts/pokiwar-import.json`.
For a fresh loopback development database only, add `--apply-local` to
release the checked R2 inventory locally and initialize the catalog.
Use `--upgrade-rules` with this flag only for the initial development
snapshot missing the combat block. Later changes go through Admin.
Production requires the production Admin release gate for the assets,
then the reviewed JSON import, draft and publish. Never point the CLI
at production. The game requires a published snapshot to start.
