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
Some retained image briefs name Gemini as their catalog provider. The dashboard
shows the current image production order alongside those briefs. Choose the
first capable provider in that order and enter its name and task ID when
uploading the original.
The local source for the effective prompt is `assets/creative/<asset-path>/asset.json`.
[Production queue](../../config/mvp-asset-coverage.json) · [Local dashboard setup](../../apps/asset-dashboard/README.md)

Use the ten owner-supplied Saber samples under `01_REFERENCES/owner-saber/`
for the private benchmark. Compare combat framing and board placement with
`master-combat.png`, and the card, status and HUD treatments with their
component sheets. The Saber motion sheets guide the named internal study.
For the playable Pet illustrations, use the exact Pet masters in the selected
dashboard entry. Its review and rights records govern runtime admission.

## Asset provider priority and credits

The owner's 2026-12-03 decision applies to Full MVP asset work, including resumed
sessions, until the owner changes it. Reconcile the asset ledger, existing
provider jobs and downloaded outputs for the named gap. Use Meshy first and
Tripo next where their tools fit the asset. Use Gemini Pro or Google Flow
when the preferred tools cannot deliver the required medium or quality.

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

1. Prioritize the private Rank S Saber motion and Sacred Gold effect studies. Review the existing master, idle, normal attack, skill and Ultimate sheets from the owner’s Saber collection before requesting new work. Open the existing approved inputs and candidates. Review the static lobby,
   brand, board, map, and audio candidates before spending on replacements.
   Choose a named Pet with a matching gallery image for individual art review.
2. Complete the static UI screens. Use their layout and the approved
   `master-combat.png` composition before extracting reusable modules.
   Verify the pilot HUD and Fire/Water backgrounds at 720p and 1080p.
3. For each cleared master, produce the physical and cast sheets and the
   skill art. Produce forms in order after their individual master clears review. Reuse the
   unmodified prior form skill icon when its Skill ID is unchanged.
4. Complete the other maps, collectible Warden kits and both Boss phases.
   Cover phase attacks, transformation and defeat on separate logical clips.
   Bind audio and effects to the committed events.
5. Qualify audio routes and the remaining cinematic cues.
   Run optional motion studies only when they improve an unresolved review.
   Keep the Icarus and Pyrecrown gates visible throughout.

The dashboard shows an approvable reuse asset first and marks its dependent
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

The 35 core slots cover seven universal, 22 map-specific and six board
cues. The board queue reuses four existing rank-B duel clips for selection,
swap, match/clear and cascade. A short existing CC0 error cue from the
duel is a reuse candidate for invalid swap. Audition that use in context
before approving it. Fall and refill share one new isolated cue on hold.
The other 29 core slots retain separate elemental, support and action briefs.
Existing attack and impact clips cover the pilot's redundant hit variants.
Eight UI cues, six signature or cinematic cues, and six map ambiences have
their own scope. Isolated audio briefs stay blocked pending a clean authorized
output route. Gemini Music creates music.
Flow's video output can contain audio; extraction does not establish an
isolated one-shot or a seamless ambient loop.
[Gemini Music help](https://support.google.com/gemini/answer/16901237) · [Flow model and feature guide](https://support.google.com/flow/answer/16352836)

## Owner review remaining

- Clear each individual identity and reuse candidate before producing its derivatives.
- Choose Icarus's 2.5D route and apply H1–H4. Decide when Pyrecrown production resumes.
- Qualify an authorized isolated-audio route. Keep blocked jobs out of completed counts.
- Choose accessible placement for voluntary pass and presentation speed outside the approved primary combat layout.
- Recover the two private R04 PNG masters at their recorded hashes for future repacking. The retained runtime atlas and sprite IDs remain usable.
- Approve final masters, output rights and exact packaged evidence before release.

Run `pnpm creative:check` for static bindings and `node scripts/creative-catalog.mjs --check-local`
for availability and exact hashes of the retained private inputs.
