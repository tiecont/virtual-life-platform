# Repository Instructions

## Pokiwar 5-Phase Active Direction (2026-12-18 — SOP v3.4 11-Rank × 3-Form Overhaul)

- **Current Phase:** Phases 0–4 (**Pokiwar Full MVP**) are complete on `main` (`PR #118–#131`) and upgraded under **SOP v3.4 (Unified 11-Rank × 3-Form Architecture)**: **64 complete 3-form evolutionary lines = 192 playable Pets** (`0` single-form lines: `1 D`, `8 C`, `20 B`, `34 A`, `1 S` [`tidecrest_line`]), unified canonical 11-Rank ladder `PET_RANKS = ['D', 'C', 'B', 'A', 'S', 'legendary', 'mega', 'mega_s', 'galaxy', 'titan', 'ancient']`, 3 forms (`form: 1 -> 2 -> 3`, `progression_type: 'evolvable'`) sharing ONE identical `rank` and ONE shared Level (`Lv 1..30`), 5 Regions / 30 PvE Stages, 16 Quests, World Boss Raid, 192-Pet Codex, unified authoritative `apps/game-runtime` (PostgreSQL + `1v1`/`3v3`/`5v5` PvP WebSocket + Replay Viewer; `crates/pokiwar-server` removed), `apps/pokiwar-web` (`?studio-preview` + full Hub), R18 Combat Studio (`/admin/pokiwar`), Flow Asset Library, Pet Studio Original Library, and immutable R2 runtime asset manifests (`<= 25%` wing quota). Active work continues on **Phase 5 (Pre-Production Security Hardening, SOP #14 Card Frame & Board/UI Release, Production v2.0 Milestones M1–M6 & Stage-2 Promotion)**; Social Worlds remain frozen per owner charter.
- **Active Pokiwar modules:** `specs/pokiwar`, `packages/pokiwar-catalog`, `crates/pokiwar-combat-core`, `crates/pokiwar-combat-wasm`, `crates/pokiwar-progression`, `crates/pokiwar-balance-sim`, `crates/aetheria-pet-arena`, `crates/aetheria-security`, `apps/game-runtime`, and `apps/pokiwar-web`.
- **Frozen legacy modules (do not expand):** `packages/*-world`, `apps/portal-web`, `apps/mobile`, `apps/unity-client`, `arena8-coop-pve`.
- **Active Game Assets & Pet Studio modules (SOP v3.4 — Unified 11-Rank × 3-Form & Open Combinatorial Fantasy System):** `docs/workflows/ADD_PET_SOP.md`, `packages/asset-manifest-core`, `packages/pet-prompt-compiler`, `packages/pet-layer-rig`, `tools/asset-pipeline`, `tools/pet-pipeline`, `apps/admin-web` (`/admin/assets`, `/admin/assets/flow-library`, `/admin/pet-studio`, `/admin/pokiwar`, `/api/admin/pet-studio/deconstruct-reference`, `/api/admin/pet-studio/original/*`), and the Universal Asset Release Control Tower + Pokiwar Snapshot API in `apps/platform-api` (`/api/admin/releases/*`, `/api/catalog/manifest`, `/api/admin/pokiwar`, `/api/catalog/pokiwar`).
- **Standard commands:** `pnpm play:pokiwar`, `docker compose -f infra/compose/pokiwar.yml up -d --build`, `pnpm --filter pokiwar-catalog validate`, `cargo run --release --locked -p pokiwar-balance-sim -- --tier all --games-per-pair 20 --seed 2026`.

## SOP v3.4: 14 Điều Luật Cứng & Quy Chuẩn 11-Rank × 3-Form Open Combinatorial cho Game Assets & Pet Studio (2026-12-18)

Mọi thay đổi liên quan đến Pet, VFX, Audio, Arena, Board, UI, Item và Admin Portal phải tuân thủ tuyệt đối [ADD_PET_SOP.md](docs/workflows/ADD_PET_SOP.md) và 14 điều luật bất di bất dịch sau:

1. **Cấm tự bịa cơ chế chiến đấu:** Không tự thêm Board Mutation Operation hay hiệu ứng thẻ bài ngoài định nghĩa của `blueprint.json` và Registry.
2. **Cấm khởi tạo trạng thái Spawn:** Hai Pet luôn vào thẳng trạng thái `simultaneous_idle` cùng lúc; cấm tạo animation, audio hoặc nút test `spawn`.
3. **Thống nhất 11 Bậc (`D` → `ancient`) × 3 Dạng Tiến Hóa (`form: 1 | 2 | 3`) & Bãi bỏ `fixed_legendary` (SOP v3.4):**
   - Toàn bộ Pet thuộc **tất cả 11 bậc chuẩn** (`PET_RANKS = ['D', 'C', 'B', 'A', 'S', 'legendary', 'mega', 'mega_s', 'galaxy', 'titan', 'ancient']`) **bắt buộc có đúng 3 dạng tiến hóa** (`form: 1 -> 2 -> 3`, `progression_type: "evolvable"`) dùng chung **1 bậc (`rank`) duy nhất** và **1 cấp độ chung (`Lv 1..30`)**: Dạng 1 → Dạng 2 tại `Lv 10`, Dạng 2 → Dạng 3 tại `Lv 20` (bảo toàn Cấp độ, EXP, Sao, Cổ Ngữ).
   - **Bãi bỏ hoàn toàn luật 1 dạng `fixed_legendary` cho mọi authoring `schema_version: "3.4.0"`** (và toàn bộ `packages/pokiwar-catalog`). Trong `3.4.0`, `form: 1 | 2` bắt buộc có `evolution !== null`, `form: 3` bắt buộc có `evolution === null`. `packages/asset-manifest-core` chỉ giữ khả năng đọc tương thích ngược `fixed_legendary` cho các R2 manifest lịch sử `"3.2.0"`/`"3.3.0"`.
   - **Tuyệt đối không đánh đồng Dạng 1/2/3 với Bậc `basic/s/mega`:** Một Pet Hạng `D` Dạng 3 vẫn thuộc Hạng `D`; một Pet Hạng `S` Dạng 1 vẫn thuộc Hạng `S`.
   - **Cổng Mở Khóa Ultimate (Ultimate Unlock Gate):** Nhóm **Sub-S (`D`, `C`, `B`, `A`) KHÔNG có Ultimate** ở cả 3 dạng (`Passive + Basic + Elemental + Auto-Rage` thuần túy; `ultimate_card_id: null`, `vfx.ultimate: null`). Nhóm **S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`) mở khóa Thẻ Ultimate độc quyền** ở cả 3 dạng (`1, 2, 3`), tăng tiến cả theo `Dạng 1 < Dạng 2 < Dạng 3` lẫn theo 7 bậc S+ `S < legendary < mega < mega_s < galaxy < titan < ancient`.
4. **Bảo vệ Luật Đa dạng & Chống Spam Cánh:** Trình biên dịch bắt buộc bơm `NO WINGS` vào Negative khi `silhouette_anchor !== "winged_majesty"`, và Admin Portal phải cảnh báo nếu tỷ lệ Pet có cánh trong Catalog vượt `25%`.
5. **Giữ đúng DNA Flash Vector & Tách nền AI Alpha Matting:** Không dùng khóa màu chroma-key thô làm hỏng giáp sáng/tinh thể; luôn dùng BiRefNet/RMBG-2.0 + edge defringe, tuyệt đối không vẽ lại hay áp bộ lọc làm mờ lên `core_body_raw.png`.
6. **Phân lớp Độc lập `core_body` và `back_aura`:** Hào quang nền tách riêng phải được cấu hình hòa trộn `additive` phía sau nhân vật, không gộp bết vào silhouette cắt nền của thân chính.
7. **100% Data-Driven — Cấm Hardcode theo Pet ID:** Không bao giờ viết rẽ nhánh `if (pet.id === '...')` trong combat-core hay battle-director.
8. **Nguyên tắc Dừng Sớm (Fail-Fast):** Thiếu file, sai schema v3.2/v3.3/v3.4, hoặc thiếu tham chiếu Registry (`motion_rigs`, `motion_presets`, `board_ops`) phải ngắt pipeline ngay và xuất danh sách lỗi cụ thể.
9. **Chỉ thực thi CLI Script Định Danh:** Mọi bước xử lý từ Agent hoặc Admin Portal đều gọi cùng một bộ script chuẩn tại `tools/pet-pipeline/` và `tools/asset-pipeline/`; không viết script ad-hoc riêng lẻ.
10. **Chuẩn hóa Âm thanh Đồng nhất (`-14 LUFS`):** Cắt khoảng lặng, chuẩn hóa độ lớn `-14 LUFS`, cảnh báo thời lượng vượt ngưỡng và hỗ trợ fallback theo cả `(element, material)`.
11. **Bắt buộc Mô phỏng Headless trước khi Nghiệm thu:** Chưa vượt qua kiểm định schema và tối thiểu 20 trận `balance-sim` đạt 0 crash thì tuyệt đối không đánh dấu Pet hoàn thành.
12. **Bảo tồn Dữ liệu Gốc & Bất Biến Phiên Bản trên R2:** Tuyệt đối không commit file ảnh/âm thanh nhị phân vào Git repo (chỉ lưu `r2_key` + `sha256` trong JSON); không xóa dữ liệu raw trên R2 `intake/`; tuyệt đối không ghi đè thư mục `bundles/<type>/<key>/<version>/` đã publish — mọi sửa đổi bắt buộc tạo version mới.
13. **Cô Lập Môi Trường Local và Production (2-Stage Promotion):** Môi trường Local chỉ được phép Publish Bundle lên R2 `bundles/` kèm `manifest.json`, tuyệt đối không kết nối hay ghi trực tiếp vào PostgreSQL Production. Mọi hành động Release / Rollback vào Production DB chỉ thực thi qua Production Admin Portal.
14. **Bắt Buộc Vượt Qua Compatibility Gate & Transaction Nguyên Tử Trước Khi Serve:** Production Admin Portal phải chặn cứng (khóa nút Release) nếu bản code Production hiện tại thiếu bất kỳ năng lực nào trong `required_capabilities` (bao gồm `motion_rigs`) hoặc thiếu `asset_dependencies` chưa được release (trừ khi nằm chung Batch Release). Mọi lệnh Release/Rollback phải chạy trong 1 PostgreSQL transaction nguyên tử và tăng `catalog_version` + làm mới Redis cache ngay sau commit.

### Quy chuẩn bổ sung SOP v3.4 (Kim Tự Tháp 11 Bậc `D -> ancient` & Open Combinatorial Fantasy System)
- **Kim tự tháp Cân bằng · UI/UX · Game-Feel 11 Bậc (`D -> ancient`):**
  - **Sub-S (`D`, `C`, `B`, `A`):** Khung chân dung/thẻ mộc mạc gọn gàng (Đá xám → Đồng tôi → Thép lam → Thạch anh tím), chỉ số & phí tiến hóa thấp (`rank_evolution_cost_pm: 600..1250‰`), VFX & rung lắc tiết chế (`shakeMul 0.25x..0.65x`, `hitstop 40..66ms`, `atmosphereAllowance: 'none'`, **cấm bầu trời vũ trụ / cosmic sky-dome và KHÔNG có Ultimate**).
  - **S+ (`S -> legendary -> mega -> mega_s -> galaxy -> titan -> ancient`):** Tăng tiến nghiêm ngặt cả dải chỉ số, chi phí tiến hóa (`1600..5500‰`), Mana Ultimate (`40 -> 65`), Cooldown (`3 -> 4` lượt), ngân sách ngọc bàn cờ (`4..6 -> 16` ô), khung UI/Thẻ (**Gold Crest → Mythic Amber → Platinum Blade → Astral Silk → Cosmic Nebula → Reactor Titan → Sacred Ancient Mandala**), và cảm giác chiến đấu từ `S` (*focal* crest không nuốt màn hình) lên tới `ancient` (*sacred* nhật thực Mandala toàn màn hình, `shakeMul 1.50x`, `hitstop 145ms`).
- **Tách `entity_archetype` (5 đại nhóm hình thể) khỏi `motion_rig` (6 khung vật lý khóa cứng trong `assets/style-guide/registries/capabilities.json`):** `grounded_small`, `grounded_agile`, `grounded_heavy`, `floating_hover`, `serpentine_coil`, `radiant_emblem`. Chỉ bổ sung hoặc thay đổi `motion_rig` qua cập nhật engine & Registry; mọi `blueprint.json` v3.2/v3.3 cũ vẫn được hỗ trợ đọc tương thích ngược qua `packages/asset-manifest-core`.
- **Khóa góc nhìn có điều kiện:** `WORLD_LOCK` chỉ khóa DNA Flash Vector Gradient và lề an toàn 15%; chỉ ép `three-quarter facing RIGHT` ở `asymmetric_dynamic`, còn `sacred_symmetry` không ép `facing RIGHT`.
- **Reference Deconstructor (`/api/admin/pet-studio/deconstruct-reference`):** Chỉ chạy khi `ADMIN_ASSET_MODE=local`. System prompt chỉ được phép bóc tách ngữ pháp thiết kế trừu tượng (tỷ lệ, bố cục, chất liệu, motif) và tái tạo `seed` nguyên bản + tự kiểm tra giới hạn cánh <= 25%.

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
