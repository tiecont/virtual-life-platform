# Aetheria: Soulbound Full MVP creative catalog

The owner designated the local Asset Dashboard on port 8769 as the standard
source for production prompts and development documentation on 2026-12-03.
Open the dashboard for the current asset entry, effective prompt, references
and review history. Its documentation links open the maintained development
plan, engineering execution contract, creative catalog and private art bible.
[Open the Asset Dashboard](http://127.0.0.1:8769/)

Look up the exact asset path. For example, `ui/combat-skill-cards` defines the
four card frames. The two `pets/pilot-rank-b/*-skills` entries define the
illustrations for the individual Pets. Use **Sao chép prompt** when preparing
a provider request to capture the effective prompt and reference versions.
Record the asset path and those hashes with the output and provider task ID.
Use Meshy for new image assets and record the actual model and task ID at intake. The dashboard shows the active route alongside retained briefs. Keep provider attribution on existing originals.
The local source for the effective prompt is `assets/creative/<asset-path>/asset.json`.
[Production queue](../../config/mvp-asset-coverage.json) · [Local dashboard setup](../../apps/asset-dashboard/README.md)

Use the ten owner-supplied Saber samples under `01_REFERENCES/owner-saber/`
for the private benchmark. Compare combat framing and board placement with
`master-combat.png`, and the card, status and HUD treatments with their
component sheets. The Saber motion sheets guide the named internal study.
For the playable Pet illustrations, use the exact Pet masters in the selected
dashboard entry. Its review and rights records govern runtime admission.

## Asset provider priority and credits

On 2026-12-04 the owner directed all newly generated image assets to Meshy
and requested Meshy MCP for routine work. Use the authenticated Chrome
workspace when a needed Meshy capability is available there. Reconcile
the asset ledger, provider tasks and downloaded originals before submitting.
Music, audio, video and 3D tasks follow their separate provider capability
and authorization. The image rule concerns new generation; retain the
actual provider of existing assets.

The lead may choose the model, submit jobs and revise assets using existing
account credits without asking for per-job cost approval. Spend where a job
fills a gap, shortens production or measurably improves the playable result.
Use the authenticated Meshy Assets or Agent workspace in Chrome whenever
its credits can speed up a job or improve its result. If the MCP balance runs
out, check the Chrome Agent balance and continue eligible work there.
Chrome showed 777 Agent credits on 2026-12-03 alongside 1,369 General
credits, matching the MCP balance. Recheck which pool the action uses and
record it separately. Count the General balance once across both interfaces.

Record the provider, task ID, source and output hashes, credits charged and
remaining balance when available. Purchases, overages and billing changes
require separate authorization. Follow reference permissions, art review and
release gates for the asset concerned.

The Full MVP uses a static Main Lobby, menu navigation and fixed-camera 2.5D
combat. Preserve the private 3D Icarus baseline and historical Plaza, maps and
prompts. Plaza day/dusk, walkable worlds, Plaza footage, mandatory turnarounds
and mandatory rigs are outside the production queue. The six Off-rate S
candidates stay gated. Icarus and Pyrecrown remain in the 55-Pet roster.

## Source and status

| Source | Presentation binding |
| --- | --- |
| [MVP contract](mvp-wave-a.md) and [development plan](../../config/development-plan.json) | Product scope, four currencies, authoritative actions and release boundaries |
| [Canonical roster](wave-a-canonical-roster-v1.json) and [art source manifest](mvp-wave1-cdn-assets.json) | Gameplay IDs, acquisition, ranks and recorded provenance |
| [Functional candidate](../../config/gameplay/arena8-coop-functional-v2.candidate.json), [shared candidate](../../config/gameplay/arena8-coop-shared-rng-v1.candidate.json), [private duel candidate](../../config/gameplay/private/pet-b-duel.candidate.json) | Base and evolved kits, Skill IDs, typed effects, Wardens and committed target shapes. Candidate files are traceable source inputs. Live match balance and behavior come from the immutable bundle it was allocated with. |
| [R04 provenance](../media/hydrogen-production.md#r04-functional-jewels) and [combat inputs](../../config/mvp-asset-coverage.json) | Two exact jewel master hashes, nine stable sprite names, retained atlas and Saber composition references |
| [Creative coverage matrix](../../config/mvp-asset-coverage.json) | Requirement-to-asset bindings, effects, kit slots, generation jobs, reuse ledger and ordering |

Distinguish ready generation, temporary holds, approved reuse, an existing
candidate awaiting review, optional enhancements and exclusions. The owner
approves the exact file and hash. Commercial rights, packaged runtime admission
and release remain separate. S3 verifies copied bytes.

Open [the MVP Pet gallery](http://127.0.0.1:8769/gallery/mvp-pets) for the owner’s visual list and the additional private Rank S Saber selection. The original Pet image list is `artifacts/private-workspace/mvp-wave1/review-all.html`.
Its 41 entries cover 25 named active Pets, six gated Off-rate candidates and ten
shared race bases. Match a named Pet ID to its gallery entry and verify the image
SHA-256 before using the file or an archive copy. Use the reviewed individual
master for its portrait, combat atlas, skill image and character-specific previs.

All 30 map-regular Pets have a gameplay ID and share a race base in this gallery.
For example, Coalwhisk and Thundrel share `base-rig-centaur`. Keep individual
production and its derivatives on hold until the owner supplies or designates
a named visual. The private Foamcurl–Bellshade pilot retains its source-traced
Aquatic and Spectral studies. Review those studies as shared morphology.
The historical `batch-v1` design sheets are outside the Pet image list.

## Production order

For the private Saber benchmark, open the [manual queue on 8769](http://localhost:8769/?collection=saber).
The owner generates and selects the new master images. Use the supplied sheets to
compare identity and movement. Ordinary play conceals the physical blade; the
Excalibur Ultimate reveals it and returns to concealment during recovery.
Existing Sacred Gold layers remain available for private review and compositing.


1. Build the private Rank S Saber **normal attack, skill and Ultimate** at the fixed gameplay camera. Use the owner's three action sheets and Sacred Gold layers. Establish a distinct silhouette, contact and sound for each. Keep her private benchmark separate from collectible Pet IDs.
2. Put one roster Pet through the same pipeline in a server-authoritative browser battle. Start with Tidewren, whose named master and Tide Lance sound candidate already exist. Verify its normal attack, published kit and receiver reactions with the board and HUD visible. Use the earned solo route, then check shared-board targeting in four-seat PvE.
3. Expand those playable effects to the named active roster, both forms as specified by the published kit, the six Wardens and both Boss phases. Run the jobs that have their required references. Keep unresolved named identities visible in the queue. For support, board actions and Boss attacks, use the actual beneficiaries, cells and phase in the confirmed result.
4. Continue static menus, HUD, maps, music and progression in their existing workstreams. Keep the Icarus and Pyrecrown review gates. Revisit previs when a specific motion or camera decision needs it.

## Kế hoạch hình và âm cho từng đòn

Người chơi phải nhận ra **ai ra đòn, đòn thuộc cấp nào, trúng đâu và kết quả gì** ngay ở góc máy chơi. Trong MVP, sức mạnh chiến đấu do cấu hình của trận quyết định. Đội hình ảnh và âm thanh thể hiện kết quả đó bằng động tác, nhịp, vị trí và chất âm. Chỉ báo trúng, vỡ khiên, đổi pha hay biến đổi ô khi kết quả máy chủ xác nhận.

| Đòn hoặc đối tượng | Hình ảnh trong trận | Bộ âm cần sản xuất |
| --- | --- | --- |
| Đánh thường của từng Pet | Lấy đà ngắn, đọc được bộ phận ra đòn, chạm đúng mục tiêu, thu thế nhanh. | Âm chuyển động đặc trưng cho Pet, âm tiếp xúc ngắn và phản hồi riêng của bên nhận. |
| Skill và Signature | Dấu hiệu riêng từ người dùng chiêu, hướng phóng hoặc lan truyền, điểm chạm, dư ảnh. Chiêu bảo hộ hoặc hồi phục bám đúng đồng minh. | Tách âm báo hiệu, phóng, trúng hoặc được hưởng hiệu ứng và âm tan. Nhận ra hai chiêu cùng hệ khi nghe trong trận. |
| Ultimate | Tạo khoảng chờ có chủ đích, giữ tư thế đỉnh, phóng và cho thấy điểm trúng trước khi trả quyền nhìn bàn cờ. | Có âm tụ lực, âm phóng mang dấu ấn riêng, điểm nhấn khi chạm và đuôi âm đủ ngắn để nghe lượt kế. Sức nặng đến từ tương phản và nhịp. |
| Pet hoặc Boss nhận hiệu ứng | Đặt phản ứng ở đúng vị trí nhận. Thể hiện riêng trúng, đỡ, hồi phục, phá khiên, đổi pha hoặc bị hạ theo cơ chế hiện có. | Phối âm va chạm của đòn với tiếng phản ứng của đúng đối tượng. Boss có bộ riêng cho đòn thường, đòn theo pha, chuyển pha và bị hạ. |
| Bàn cờ | Chỉ rõ ô chịu tác động, trình tự đổi, vỡ, rơi, lấp ô và các đợt liên hoàn theo dữ liệu trận. | Tách âm đổi ô, thao tác lỗi, khớp/vỡ, rơi/lấp, liên hoàn và hiệu ứng chiêu tác động lên ô. Ưu tiên tiếng chạm chính khi nhiều ô giải quyết cùng lúc. |

**Giao cho runtime.** Mỗi đòn dùng ID Pet, dạng và ID hành động hiện có. Đòn đánh từ ô kiếm dùng sự kiện đánh thường đã xác nhận. Ghi mốc lấy đà, phóng, chạm, tan và trở lại lượt theo từng đòn. Bàn giao lớp nhân vật, dải vung hoặc đường đạn, lớp va chạm và tàn dư bằng sprite/flipbook nền trong hoặc texture để trình duyệt và Unity đặt vào đúng tọa độ. Mỗi âm là một tệp có vai trò và mốc phát riêng. Giai đoạn không có trong đòn được ghi rõ trong brief. Có thể dùng lại cùng nguồn cho cùng hành động và cùng hiệu ứng giữa hai dạng khi đã kiểm tra ở tỷ lệ chơi.

**Vai trò của Flow.** Dùng Flow để thử nhịp giữa các khung, hướng phóng, điểm chạm hoặc để nghe thử âm gốc đi kèm một bản xuất đã có. Dùng nền tảng có khả năng xuất âm riêng cho lô SFX mới. Nhạc chủ đề và nhạc sảnh đã có bản gốc từ Gemini Music. Nghệ sĩ tách lớp nguồn đã duyệt trong Krita, dựng chuyển động hoặc render khi cần trong Blender. Client phát các lớp VFX và các tệp âm theo sự kiện. Video tham khảo nằm ở khu vực xem tư liệu của dashboard.

**Chuẩn Pokiwar.** Đối chiếu từng đòn với clip, mốc hình và trận thật theo [hướng dẫn diễn hoạt](../media/character-performance.md). Khi thấy lệch, sửa và chơi lại chính tình huống đó tới khi khớp từng chi tiết hoặc có bản tốt hơn được duyệt. Mở [chuẩn đối chiếu trên 8769](http://127.0.0.1:8769/gallery/mvp-pets/combat#pokiwar).

**Nghiệm thu.** Lưu nguồn, phiên bản và hash riêng cho VFX và từng âm. 8769 cho biết từng bước từ brief, có tệp để duyệt, đã gắn sự kiện đến đã kiểm trong trận. Khi duyệt một đòn, chơi thật ở 720p và 1080p, quan sát lần lượt với tiếng tắt và bật, so mốc trúng với biến động HP, trạng thái hoặc ô. Thử trên mục tiêu khác, âm nhạc cùng phát, lượt co-op nhiều hiệu ứng, giảm chuyển động và kết nối lại. Một hành động bị từ chối hoặc phát lại sau reconnect phải giữ đúng trạng thái và không lặp tiếng trúng. Lưu đoạn chơi có âm, mã hành động và phiên bản build để chủ dự án duyệt độ nặng và chất âm.

The dashboard offers an existing reusable asset for review first and marks its dependent
jobs ready once their prerequisites clear. The machine-readable
`productionOrder` gives a deterministic sequence across equal-priority jobs.

## Composition and runtime bindings

At 1920×1080, use these percentages from the top-left of the approved
`master-combat.png`. Inspect the full composition again at 1280×720.

| Area | X | Y |
| --- | --- | --- |
| Allied ground anchor | 18% | 91% |
| Opponent ground anchor | 86% | 90% |
| Board | 32–68% | 14–73% |
| Mirrored HUD | 0–36% and 63–100% | 0–18% |
| Status strips | Below each HUD | Through 23% |
| Vertical allied roster | 0.5–9% | 23–63% |
| Four skill cards | 26–74% | 73–98% |

Paint each arena as one complete scene. Reserve contrast for the actors and
jewels. Reuse menu crops and use runtime lighting and particles for ambient
motion. The four existing secondary-map plates carry a review-first binding.
Check watermarks, contrast and alignment before accepting them.

The top HUD, cooperative rail, status icons and skill cards follow their
respective Saber sheets. Compose the actual game HUD at runtime using licensed
game Assets. Show three mirrored numeric bars without resource labels and a
numeric-only turn countdown. In cooperative combat show four allied portraits,
mini HP, active glow, defeated grayscale and one opposing Boss. The board,
multipliers, fall/refill, invalid-swap states, combo text, tooltips and text can
be generated at runtime from committed state. The approved primary layout
keeps visible End Turn and x1/x2 controls outside the main view. Their
accessible placement remains an owner decision.

The matrix covers Title, Loading, Main Lobby, Adventure and map selection,
encounter selection, solo and cooperative Pet Arena, cooperative room and
seats, collection and Pet detail, evolution, skill training, inventory and
Artifact equipment, committed recruitment, settings, settlement, victory and
defeat, and loading, empty, error and reconnect states. Show the actual earned
evolution, upgrade and recruitment flows. An unapproved banner, summon rates,
costs or pity system does not enter the queue.

The compact top HUD and vertical seat rail use separate frame, empty track,
full-width fill and clipping mask assets. HP, Mana, Rage and mini HP each use
their own aligned set. Runtime clips each fill to the committed fraction and
mirrors the bar direction. Review the same geometry at 0%, 50% and 100%.
The Collection shell gives a scrollable, filterable roster and a persistent
selected-Pet detail pane. It reuses the existing rarity frames, tabs and controls.

## Character and effect delivery

Character motion uses separately sliceable clip rows. The physical sheet has
four rows of six cells for attack, Guard, hit and defeat. The cast sheet has
three rows of six cells for Skill, Signature and Ultimate. Source cells are
384 px with stable (50%, 92%) pivots, 8% bottom clearance and at least 6% side
clearance. Export 256 px runtime cells and check scale at 720p and 1080p. The Foamcurl
physical and cast pair is the only atlas pilot for this layout. The retained
4×4 Foamcurl sheets and 1280×720 private duel capture show readable shell
and fin silhouettes near a 200 px on-screen width. The old sheets also
contain baked effects and use a different cell sequence. Bulk generation
waits for both revised six-column sheets to pass a native play-distance
review at 720p and 1080p. Check every row with effects off first, then
compare contact timing and legibility with authored VFX enabled.
The first physical frame supplies standby. The pilot and upper-class
characters have separate four-frame idle loops. Other characters can use
the approved standby pose with a subtle shared movement loop. Evolved forms
use their own standby and clip rows, with the shared effect changing silhouettes
on the committed event.

A recruited Warden uses its collectible Pet kit. A Boss uses its published
phase configuration. Lanternwake's `lantern-strike` and
`vulnerability-strike` have distinct contacts and status presentation.
For Wardens with no separate named phase Skill, select the visual from the
committed phase and target set. Each Boss has phase-specific standby,
attack contact, recovery, transformation and defeat holds.

Each elemental kit uses caster charge (top-left), directed release
(top-right), hostile target impact (bottom-left), and support aura or
recovery (bottom-right). Compose Ultimate beats from those textures and
runtime particles. A hostile release uses the target impact texture.
A support effect anchors its aura to the benefiting actor. Apply committed
target and phase timing, preserve board readability, and use outlined or
low-opacity static cues in reduced-motion mode. The approved Saber reference remains
an internal benchmark for sword glow, vortex, sacred charge, beam, impact and
board craft. Its character Ultimate intro is a private timing study, with no
commercial roster or gameplay binding.

The existing committed-event Unity cut-in provides portrait or sigil fallback
and reduced-motion timing. Flow previs records timing and composition.
A playable character intro requires approved 2.5D art and authored Unity
pose, VFX and sound cues synchronized to the committed release. Validate
skip, reduced motion, fallback and packaged playback. A video route also
requires rights and presentation admission. Saber stays an internal benchmark.
Icarus's owner decision is to select authored 2.5D sprite layers or a
separately qualified pre-rendered 2.5D route, then apply H1–H4 before
admitting an intro. The retained native prefab is historical reference art.

## Audio

The shared musical identity is a scale-degree 1–4 call answered by 3–2–1.
Retain the provider master. The Gemini Music download may be MP3. Convert the
approved source to the WAV delivery contract, measure loudness, and check
loop seams by ear. Use distinct map and Warden music roles. Trim victory and
defeat one-shots to their authored beats. Route lobby music to the static
Main Lobby.

The 35 core slots cover seven universal, 22 map-specific and six board cues.
Generate original audio through Gemini or another owner-authorized platform.
Preserve the provider output and job identity for each accepted cue. A Flow
clip with native audio can supply a cue after extraction and listening review
against its named action. Verify the original and delivered file hashes before
binding a cue to gameplay. Eight UI cues, six signature or cinematic cues and
six map ambiences have separate roles. Keep the old Kenney clips and local
procedural renders in the historical pilot records.

## Owner review remaining

- Clear each individual identity and reuse candidate before producing its derivatives.
- Choose Icarus's 2.5D route and apply H1–H4. Decide when Pyrecrown production resumes.
- Qualify an authorized isolated-audio route. Keep blocked jobs out of completed counts.
- Choose accessible placement for voluntary pass and presentation speed outside the approved primary combat layout.
- Recover the two private R04 PNG masters at their recorded hashes for future repacking. The retained runtime atlas and sprite IDs remain usable.
- Approve final masters, output rights and exact packaged evidence before release.

Run `pnpm creative:check` for static bindings and `node scripts/creative-catalog.mjs --check-local`
for availability and exact hashes of the retained private inputs.
