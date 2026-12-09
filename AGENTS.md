# Repository Instructions

## Pokiwar 5-Phase Active Direction (2026-12-09)

- **Current Phase:** Phase 0, Phase 1, and Phase 2 are complete (15 Pets balanced at 0 balance flags, `pokiwar-combat-core`, `pokiwar-combat-wasm`, `pokiwar-balance-sim`, and `apps/pokiwar-web`). Active implementation is now in **Phase 3 (PvE & Progression)**.
- **Active Pokiwar modules:** `specs/pokiwar`, `packages/pokiwar-catalog`, `crates/pokiwar-combat-core`, `crates/pokiwar-combat-wasm`, `crates/pokiwar-balance-sim`, `apps/pokiwar-web`, and upcoming `crates/pokiwar-progression`.
- **Frozen legacy modules (do not expand):** `packages/*-world`, `apps/portal-web`, `apps/admin-web`, `apps/mobile`, `apps/unity-client`, `arena8-coop-pve`.
- **Standard commands:** `pnpm play:pokiwar`, `pnpm --filter pokiwar-catalog validate`, `cargo run --release -p pokiwar-balance-sim -- --tier all --games-per-pair 20 --seed 2026`.

Use the [Universal Execution contract](specs/engineering/execution.md) to
select a route, discover required skills and gates, and resume substantial work.

At the start of an implementation session, inspect `git status --short --branch`,
`git worktree list` and the relevant branch and PR revisions. Read README.md
and the relevant entries in `config/development-plan.json` before editing code.
From the lead checkout, run `node scripts/engineering-harness/state.mjs list`
and `recover RUN_ID` for any relevant unfinished checkpoint. Verify the
workspace revision and pending work against live source. Then run
`pnpm plan:status` and choose the highest-priority ready work consistent with
the owner's objective. Use `--milestone M3`, `--workstream D3-A` or
`--summary` for focused reads.

Use `$aetheria-engineering-harness` for execution, workflow evidence and
recovery. For substantial work, checkpoint the task IDs, acceptance and
independent file scopes in the existing SQLite store. One agent executes by
default. Delegate only when explicitly requested, with isolated worktrees and
one writer per file scope. Use model aliases only when available. The Main
Agent owns integration and is the only writer of the canonical backlog.
Workers return `summary`, `revision`, `files`, actual `checks` and
`limitations` through the existing handoff contract.

Use the model and permissions selected through the application or user settings.
Select isolation explicitly for specialist work when the assignment needs it.

Run relevant local checks, seek independent review when available, integrate
accepted changes and update the backlog with exact-source evidence. Record all
unmet acceptance and owner gates. Checkpoint outstanding work before stopping
and continue the next unblocked task within the session budget.
Character production requires explicit owner review at each H1-H4 gate before
the next dependent art stage. Other ready work needs no reservation. Work on any
ready task; keep actual code/contract dependencies. Hardware, media rights,
signing and release qualification apply to their own acceptance and deployment,
and must not delay unrelated source work. Never claim a check ran when it did not.

For flagship or Limited S humanoids and key NPCs needing high-likeness faces,
expressions, authored combat rigs, and Unity art delivery, read and apply
`.agents/skills/aetheria-hero-character-vrm/SKILL.md`; invoke it as
`$aetheria-hero-character-vrm`. For detached accessories, standard/common Pets,
weapons, environments, and props, read and apply
`.agents/skills/aetheria-standard-asset-3d/SKILL.md`; invoke it as
`$aetheria-standard-asset-3d`. These are the only canonical Aetheria 3D skills.
Keep ordinary gameplay/code work outside them. Skill installation does not imply
an accepted art benchmark or asset.

Use feature/module/layer folders for application source. Keep entrypoints and
framework routes where the framework expects them. Domain code contains pure
rules; application code coordinates use cases; infrastructure handles external
systems; presentation handles HTTP, sockets and views. Do not create empty layers
or duplicate services. Retain the existing stack, protocol and database journal.

New Rust gameplay remains default-off. Nest RoomAuthority remains the only legacy
room writer. Pet Arena PvE precedes new Lodge gameplay; mobile is conditional.
Keep authentication, authorization, privacy, consent, moderation and release gates.
The owner confirms that main deploys directly to production and no staging environment exists. Keep unreleased candidates on review branches.
Source implementation and green CI do not authorize production deployment,
purchases, signing, media licensing, destructive migrations or public dating.

For every Full MVP combat slice, compare actual playback to the corresponding
clips in `/home/tiecont/Aetheria-Workspace/pokiwar-combat-reference/`.
Record concrete mismatches, fix and replay until each applicable detail
matches or an evidenced improvement is owner-reviewed. Follow the combat plan
in the 8769 dashboard for the comparison and private-reference boundaries.

At MVP batch start/end and around large imports, builds, captures and renders,
measure free space on `/home`. Clean unused reproducible caches and scratch
outputs in identified workspaces after checking ownership, active processes,
Git state and evidence references. Preserve source, originals, active work,
profiles and retained evidence. Record before/after free space in HANDOFF.

## Noninteractive Linux desktop sessions

For the lead and all workers, launch Unity through the installed Editor binary
matching `apps/unity-client/ProjectSettings/ProjectVersion.txt`. On this host the
Editor is under `$HOME/Unity/Hub/Editor/<version>/Editor/Unity`. For Editor tests
and Linux builds, set `UNITY_EDITOR` to that executable and run the repository
validation script. It starts the Editor directly in batch mode. The Unity CLI's
Auth Broker path has triggered a desktop password prompt via `systemd-creds`
on this workstation. Skip the CLI and Hub launcher for these operations.

```sh
version=$(awk '/^m_EditorVersion:/{print $2; exit}' apps/unity-client/ProjectSettings/ProjectVersion.txt)
env -u DISPLAY -u WAYLAND_DISPLAY DBUS_SESSION_BUS_ADDRESS=unix:path=/dev/null \
  UNITY_EDITOR="$HOME/Unity/Hub/Editor/$version/Editor/Unity" \
  node scripts/unity-validate.mjs tests </dev/null
```

Use a private compositor for rendered player tests. If the installed Editor
cannot use its existing license headlessly, record that failure and continue
independent work. Leave system credential stores and license settings intact.
For Git operations that might authenticate, disable terminal prompting,
graphical askpass and the desktop credential helper for that invocation. Reuse
one authorized Chrome debugging connection throughout a browser-based production task.
If Chrome asks for permission, preserve its consent boundary and continue
independent production work. Reconcile the existing chat before resubmitting.

## Visual and audiovisual production

Use Meshy for new image assets under the owner's 2026-12-04 direction.
Prefer Meshy MCP for supported image jobs and the authorized Chrome Meshy
workspace for compatible browser workflows. Retain the true provider of all
existing assets. The rest of the audiovisual and 3D routing is unchanged.


For Full MVP assets, apply the owner's standing Meshy-first, Tripo-second
order and credit authorization on every implementation resume. The lead chooses
models and uses existing credits without per-job cost approval. When Meshy MCP
credits run out, check the authenticated Meshy Assets workspace in Chrome.
Follow [asset provider priority and credits](specs/pet-arena/mvp-creative-catalog.md#asset-provider-priority-and-credits).
Use Gemini and Google Flow as fallbacks for media that need their capabilities.
Build a complete Icarus Ultimate previs from
permitted references before finalizing its authored Unity animation. Use
Hydrogen as an authorized supplement when its verified capability fits.
Follow [the media production workflow](specs/media/hydrogen-production.md).

Check the live capabilities, model, available quota, reference-processing
permission and cost before submitting. Reconcile existing jobs before
resubmitting. Preserve briefs when a tool is unavailable and continue
independent work. Provider changes require actual authorization. Do not buy
credits, upgrade subscriptions or incur unapproved costs. Keep provider
attribution, private source hashes and rights records. Flow footage guides
animation, cameras, lighting, VFX and timing. Qualify rights, skip, fallback
and gameplay synchronization separately for any Unity video playback.
Provider footage does not establish a playable skeletal animation.

Keep the exact two approved R04 jewel masters and their sprite identifiers.
Use the owner’s R04 battle image as input for any new jewel design and record
its hash with the actual provider master and atlas mapping. Apply the Full MVP provider order to new artwork when that provider is
permitted to process the battle reference. Keep its actual attribution.
Limit local sprite processing to extraction, resizing and packing. Produce
new artwork from approved references. Hand-drawn or procedural redraws and
synthetic placeholder music do not qualify as production assets.

The owner requires original assets from Gemini or another authorized generation
platform for the MVP. Record the actual provider output, job or conversation
identifier and file hash. Use local tools for extraction, editing, encoding,
packing, binding and verification. Keep stock library clips and locally
synthesized sound effects in historical evidence. Only bind qualified provider
audio to a named battle or interface event. Prioritize per-Pet normal attacks,
skills and Ultimates, with separate caster, target, Boss and board VFX/SFX.
Use Flow for timing studies. Author playable layers at runtime from the
provider artwork and original isolated audio specified in the creative catalog.

## Private rank B pilot

Prioritize one reversible solo duel between two source-traced rank B Pets. Pause Icarus, its accessories and Pyrecrown production while retaining their source, history and review status. The pilot proceeds independently of Icarus review. The lead reviews intermediate designs against the original references and the owner reviews the final product. Existing account credits are authorized within account limits. Record actual jobs, assets and credits. Purchases, subscription changes, rights clearance and production release retain their own gates.

## Owner decision: Full MVP presentation (2026-12-01)

Aetheria: Soulbound uses a static Main Lobby and menu-driven navigation.
Solo and four-seat cooperative combat use the same fixed-camera 2.5D
composition. Walkable Central Plaza, 3D world exploration, Plaza footage,
and mandatory 3D turnarounds, meshes or rigs are outside the Full MVP
production queue. Preserve historical scenes, captures and source.
Use the owner's [Asset Dashboard](http://127.0.0.1:8769/) as the standard
entry point for production prompts and development documents. Select the
current asset path and its effective prompt and pinned references when
producing or reviewing media. The dashboard serves the maintained plan,
execution contract, creative catalog and private art bible.
Use the [creative catalog](specs/pet-arena/mvp-creative-catalog.md) and its
coverage matrix under the asset provider priority above. Icarus,
Pyrecrown and their owner gates remain in the Full MVP.

## Owner decision: Icarus first playable (2026-11-29)

Use the private Pokiwar reference pack for the timing of board cascades,
attacks, counters and the return to input. Use Remielle for advanced acting
studies. Keep third-party reference pixels, sound and footage outside the game.
See the [production direction](specs/media/character-performance.md).

Use the retained Charakuru VRM and native textured wing and bow as the Icarus
baseline. Preserve the masters. Evaluate a geometry or optimization experiment
as a separate candidate at matched gameplay scale, in motion, with measured
rendering cost. Apply the existing owner gate before admitting a derivative.
Select a runtime asset on silhouette, deformation, motion and measured cost.
Record polygon counts as diagnostics.

Preserve the approved anatomy, silhouette, costume layers, feather proportions,
bow and their UVs/materials/textures. Do not use Python, Blender, Unity scripts,
blendshape/vertex caches or other procedural edits to shrink, stretch, inflate,
delete, conceal or reshape skin, thighs, limbs, clothing, feathers or weapon
geometry to remove clipping or fake motion. Rejected geometry corrections and
LOD studies are historical evidence, not reusable candidates. Do not promote,
reapply or rename them as a new correction without explicit owner authorization.

Solve hand/garment and thigh/garment contacts through authored joint poses,
animation, IK and appropriate garment rig/collision; solve wing and weapon
motion through properly placed joints, rigid transforms, sockets and authored
articulation without part scaling or visual distortion. Lossless format
adaptation and separate attachment markers may be used only with equivalence
evidence. If the source lacks suitable articulation or an essential expression,
report the missing capability and request a separately scoped owner-approved
derivative; never redraw or substitute the master. Keep experimental derivatives
private, isolated and out of the gameplay assembly until explicitly approved.
Show matched rest and motion captures with the complete character visible;
lower intersection counts never override visible anatomy or surface fidelity.
If a correct solution is not ready, retain the original and report the defect.
Continue independent gameplay work using the original development assets;
the existing H1-H4 production/art acceptance and rights/release gates remain.
Recovering an old checkpoint does not override this owner decision.

## Production rig evaluation

Keep the first-playable native sources as the immutable baseline. For the
production vertical slice, compare authored deformation, expressions, hair
and cloth, weapon contacts, wing articulation, retargeting, Unity materials,
cinematic controls and maintainability. Evaluate Blender production rigs,
FBX, GLB, VRM, Unity Humanoid or Generic imports where the candidate supports
the required actions. Select the route with usable results on the original
Icarus design. An import check alone provides no action or visual acceptance.

Author motion with rig joints, IK/FK, constraints, animation curves and the
Unity presentation tools appropriate to the product. Use scripts for
repeatable import, normalization, retargeting, validation, rendering and
packaging. Preserve the original Charakuru VRM and native textured masters
when evaluating a private candidate. Obtain separate approval for design
changes, derivatives or spending outside the authorized scope. Submit
reviewable H1–H4 packages with actual timed motion, renders or playable
evidence before dependent production stages. Keep existing admission and
release controls in force.

## Gameplay Configuration Authority

PostgreSQL is the single source of truth for supported gameplay configuration
and progression. Admin owns validation, draft/published versions, publication,
rollback and audit; Nest owns authorization/allocation/progression; Rust executes
the validated immutable configuration; Unity presents committed results. Rust
must not carry production gameplay balance defaults. Missing or invalid required
configuration fails closed. New gameplay mechanisms require an implemented typed
engine capability, never arbitrary Admin scripts.

Enforceable rules for new gameplay:

- A supported gameplay value is authored in a typed, versioned configuration
  bundle and published from PostgreSQL. Rust owns algorithms, structural engine
  capability and technical safety bounds only.
- The cooperative ruleset `arena8-coop-pve` must load its bundle through
  `CoopRules::load` and fail closed. Do not add a fallback table, a hidden
  default or a numeric balance constant to it.
- Publication must be validated by the engine itself:
  `aetheria-game-runtime --check-gameplay-config <bundle>` prints the content
  digest and exits non-zero on any defect. Do not re-implement the schema in
  TypeScript.
- An active match keeps its original configuration digest and bundle across
  restart; publication affects new allocations only.
- Seed and test bundles are source-controlled inputs (`config/gameplay/`,
  `crates/*/tests/fixtures/`), never a live authority.

Keep the checkout focused on source, tests, assets, build/runtime configuration,
and the maintained backlog. Do not add session diaries, review transcripts,
generated evidence or archived plan packs. Put fresh logs under ignored artifacts/.
Historical plans and evidence remain in Git at archive/pre-cleanup-2026-11-10.
The historical-release fixtures are test inputs, not the active work plan.

Before merge, run relevant checks and actual CI against the committed source.
Record verification in the task entry with source SHA and actual command outcomes;
label self-review honestly. Merge through a green PR; never bypass failed checks.
Preserve owner changes and untracked files. Do not commit secrets or local IDE data.

## Token-Saving CI Rule

Never poll or loop on `gh pr checks` or GitHub Actions, including watch modes.
After a final delivery push, check once that CI triggered. A push, open PR or
triggered CI run is not a completion boundary: continue all unblocked
implementation and local verification while CI runs. Check CI again only after
another final delivery push; before merging in a later session, confirm green CI
for the current source revision. Never skip or weaken security, compatibility,
branch-protection or release gates to make CI pass.

Session report: task IDs, changed areas, actual checks, commit/PR, remaining risks,
and next exact action. Do not imply background progress after ending a session.
