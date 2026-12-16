# Pokiwar Combat Studio

Open `/admin/pokiwar` with an operator session. Select a Pet by name or open
`/admin/pokiwar?pet=<catalog-id>`. The preview changes only the left actor.
The right actor uses the published opponent and keeps its idle rate even
when previewing that same species. The game collection retains its own
duel controls.

## Review an edit

1. Choose an action. Edit the Pet's idle rate, cadence, impact strength,
   tint, opacity, persistence and released effect. Replay the action.
   A rehearsal starts a private WASM match. For a normal strike, elemental
   cast or automatic rage, it finds the shortest legal cascade with the
   requested event, trying up to 16 consecutive seeds. Rage starts full.
   Ultimate uses the equipped card in slot zero with exactly its resource
   cost. Board rehearsal plays an AI move. Check the actual seed, changed
   cells, transformations, status effects and resource deltas under the
   preview. None of these actions grant progression. The left side uses
   the draft. The reference Pet keeps its published stats during mirror
   tests. Shared board rules still apply to both sides.
2. Check shared timing separately. Changing shared board timing affects
   every Pet. Use the asset tab to select an available board or card frame.
   Manage media versions through `/admin/assets` and author rigs in Pet Studio.
   Catalog-only entries need a released rig for authored motion.
3. Pause or step through the preview. Drag the frame control while stopped
   to inspect the source motion. Pick a joint and adjust its frame, angle
   and displacement. Each joint has one adjustment per action over the
   original Blender animation. Set the audio onset, gain, camera shake
   and flash per action. The sound picker lists only registered SFX with a
   released audio file. Leave it on the Pet setting to use the existing
   skill or elemental binding. Preview speed and mute stay local to this session.
4. Review the full draft before publishing. Drafts contain the entire catalog,
   including changes made while switching Pets. An outdated revision is
   rejected. Copy unsaved edits before reloading and reconciling.
   Use Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z for undo and redo. Automatic saves
   write drafts only. Compare the live version and inspect the changes
   in History. Imports pass schema and Rust validation before editing.
5. Publish from Admin with CSRF and operator authorization. Check the new
   match after publication. Restore a compatible published snapshot from
   history to reverse configuration changes. This creates a new version.
   Media releases and rollbacks have their own compatibility gate.
   A snapshot missing the combat rules must be upgraded before reuse.

## Navigation and batch work

Ctrl/Cmd+K opens the workspace menu. Type a workspace or operations tab,
move with the arrow keys and press Enter. In the Flow library select
unsynced images by row or by visible results. Check the count before
syncing. A successful transfer clears its selection. In the production
release queue, filtering and selecting results still require compatibility
and dependency checks before a batch can be released.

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

## Comparing Admin performance

Use a disposable local `pokiwar_studio_test` clone on port 55452. The check
bootstraps a test operator and exercises draft, publication and rollback.
Point the local validator and game server at the test setup. Start the
Admin and game front ends on the loopback origins above. The test starts
its own API on port 4300. Keep production services disconnected.

Run `node --env-file=.env --import tsx tools/asset-pipeline/check-studio.ts --portal --realtime --vulkan --profile`
with the same catalog, media cache, viewport and renderer for both revisions.
Use `--overview` separately for the dashboard filters, themes and layout.
Keep the first compilation separate from warm navigation. Record concurrent
build or render load and repeat the comparison when it changes materially.

- Compare the median FPS across all actions at 1× and report the range.
  Preserve the animation clock, resolution of the displayed scene and effects.
- Compare the median of all Pet switches. The end-to-end measurement includes
  browser automation. The first entry in `Pet scene ms` is startup. Later entries
  measure dispatch to scene readiness within the app.
- Flow timing includes loading the page, decoding the first visible image
  and exercising batch selection when available. Compare image bytes only
  for equal visible sets. The grid requests private WebP previews. Opening
  an original or syncing an asset still uses the verified source file.

### Repeating an elemental cast

With the same local services, use the released catalog key for the Pet.
The following command checks Kuroenryu at normal speed.

```sh
node --env-file=.env --import tsx tools/asset-pipeline/check-studio.ts \
  --realtime --vulkan --gpu-compositing \
  --profile-element=fire_hac_viem_dao_03 --runs=12 --min-cast-fps=59
```

Check the printed Chromium GPU status. Hardware WebGL and hardware page
compositing are separate. The historical headless Vulkan preset forces
software compositing and can report WebGL `enabled_readback`. Omit
`--gpu-compositing` to repeat that stress case. Compare revisions within
each mode and keep those results separate. The option only changes the
headless test browser. It has no effect on operator browser preferences.

Each run checks the WASM result hash against the first run. The optional
FPS floor applies to every cast after collecting all samples. The FPS number
is the game's existing playback counter. Frame gaps in milliseconds cover
the entire click through readiness interval, including browser automation.
The top-level fields describe the game iframe. The `host` fields describe
the Admin page. Compare the two p95, p99, maximum gap and count over 25 ms.
Where supported, `long` lists long tasks in the iframe and long animation
frames on the host. An empty list alone cannot rule out scheduling delays.
Run the full `--portal` scenario separately to check navigation and edits.

## Initial import

Prepare the approved runtime assets listed in `config/gameplay/pokiwar-r18.json`
and their declared VFX dependencies. Run
`node --env-file=.env --import tsx tools/asset-pipeline/seed-pokiwar.ts`
from the repository root to export `artifacts/pokiwar-import.json`.
For a fresh loopback development database only, add `--apply-local` to
release the checked R2 inventory locally and initialize the catalog.
Use `--upgrade-rules` with this flag only for the initial development
snapshot missing the combat block. For approved additions to a local
snapshot use `--sync-approved`. For an existing Pet use a separate
`--apply-local` invocation with one `--release-pet=key@oldVersion@newVersion`
argument per Pet. Check every manifest and SHA with `verify-bundle.mjs`
first. This changes only local media references through the release service.
Use Admin for normal edits.
Production requires the production Admin release gate for the assets,
then the reviewed JSON import, draft and publish. Never point the CLI
at production. The game requires a published snapshot to start.
