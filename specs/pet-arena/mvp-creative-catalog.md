# Aetheria: Soulbound Full MVP creative catalog

Use the [Asset Dashboard](../../apps/asset-dashboard/README.md) to work through
the [production queue](../../config/mvp-asset-coverage.json). Each entry links
its canonical requirements, dependencies and exact inputs. Its
`assets/creative/<asset-id>/asset.json` contains the complete copy-ready
prompt. Produce assets manually in Gemini Pro and Google Flow.

The Full MVP uses a static Main Lobby, menu navigation and fixed-camera 2.5D
combat. Preserve the private 3D Icarus baseline and historical Plaza, maps and
prompts. Plaza day/dusk, walkable worlds, Plaza footage, mandatory turnarounds
and mandatory rigs are outside the production queue. The six Off-rate S
candidates stay gated. Icarus and Pyrecrown remain in the 55-Pet roster.

## Source and status

| Source | Presentation binding |
| --- | --- |
| [MVP contract](mvp-wave-a.md) and [development plan](../../config/development-plan.json) | Product scope, four currencies, authoritative actions and release boundaries |
| [Canonical roster](wave-a-canonical-roster-v1.json) and [art source manifest](mvp-wave1-cdn-assets.json) | Active IDs, individual references, acquisition, ranks and provenance |
| [Functional candidate](../../config/gameplay/arena8-coop-functional-v2.candidate.json), [shared candidate](../../config/gameplay/arena8-coop-shared-rng-v1.candidate.json), [private duel candidate](../../config/gameplay/private/pet-b-duel.candidate.json) | Base and evolved kits, Skill IDs, typed effects, Wardens and committed target shapes. Candidate files are traceable source inputs. Live match balance and behavior come from the immutable bundle it was allocated with. |
| [R04 provenance](../media/hydrogen-production.md#r04-functional-jewels) and [combat inputs](../../config/mvp-asset-coverage.json) | Two exact jewel master hashes, nine stable sprite names, retained atlas and Saber composition references |
| [Creative coverage matrix](../../config/mvp-asset-coverage.json) | Requirement-to-asset bindings, effects, kit slots, generation jobs, reuse ledger and ordering |

Distinguish ready generation, temporary holds, approved reuse, an existing
candidate awaiting review, optional enhancements and exclusions. The owner
approves the exact file and hash. Commercial rights, packaged runtime admission
and release remain separate. S3 verifies copied bytes.

Existing individual designs remain available for review. Use the approved
master as the dependency for every portrait crop, combat atlas, skill image
and character-specific previs. For a new master, use the exact individual
design sheet and approve it before producing derivatives. Reject anatomy,
marking, appendage or costume drift. An archive concept with a pending review
status requires acceptance once before derivatives. A generic race base
cannot fill the identity reference.

## Production order

1. Open the existing approved inputs and candidates. Review the static lobby,
   brand, board, map, and audio candidates before spending on replacements.
   Start the remaining identity masters with Coalwhisk and the rank-B pilot.
2. Complete the static UI screens. Use their layout and the approved
   `master-combat.png` composition before extracting reusable modules.
   Verify the pilot HUD and Fire/Water backgrounds at 720p and 1080p.
3. For each cleared master, produce the physical and cast sheets and the
   skill art. Finish Coalwhisk and Foamcurl forms in order. Reuse the
   unmodified prior form skill icon when its Skill ID is unchanged.
4. Complete the other maps, collectible Warden kits and both Boss phases.
   Cover phase attacks, transformation and defeat on separate logical clips.
   Bind audio and effects to the committed events.
5. Complete the required internal Saber benchmark and qualify audio routes.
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

## Character and effect delivery

Character motion uses separately sliceable clip rows. The physical sheet has
four rows of six cells for attack, Guard, hit and defeat. The cast sheet has
three rows of six cells for Skill, Signature and Ultimate. Source cells are
384 px with stable (50%, 92%) pivots, 8% bottom clearance and at least 6% side
clearance. Export 256 px runtime cells and check scale at 720p and 1080p.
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

Elemental textures, runtime particles and shader states share the same event
anchors. The matrix records exact Skill effects and their target semantics.
Keep the characters separate from VFX. Apply the stated origins, targets,
timing and recovery without obscuring the board. Use outlined or low-opacity
static cues in reduced-motion mode. The approved Saber reference remains
an internal benchmark for sword glow, vortex, sacred charge, beam, impact and
board craft. Its character Ultimate intro is a private timing study, with no
commercial roster or gameplay binding.

The playable cinematic route is the existing committed-event Unity cut-in,
with portrait or sigil fallback and reduced-motion timing. Flow delivers
review footage. A future playable video change requires explicit rights,
skip, fallback, packaged playback and event synchronization acceptance.

## Audio

The shared musical identity is a scale-degree 1–4 call answered by 3–2–1.
Retain the provider master. The Gemini Music download may be MP3. Convert the
approved source to the WAV delivery contract, measure loudness, and check
loop seams by ear. Use distinct map and Warden music roles. Trim victory and
defeat one-shots to their authored beats. Route lobby music to the static
Main Lobby.

The SFX queue contains 11 universal and 24 map-specific combat cues, eight
UI cues, and six signature or cinematic cues. The six map ambiences are
separate nonmusical loops. Every prompt describes the transient, duration,
layers, decay and limits. Keep isolated audio jobs visible and blocked until
a clean authorized output route is qualified. Gemini Music creates music.
Flow's video output can contain audio; extraction does not establish an
isolated one-shot or a seamless ambient loop.
[Gemini Music help](https://support.google.com/gemini/answer/16901237) · [Flow model and feature guide](https://support.google.com/flow/answer/16352836)

## Owner review remaining

- Clear each individual identity and reuse candidate before producing its derivatives.
- Confirm the Icarus art and Ultimate previs/card path under H1–H4 and decide when Pyrecrown production resumes.
- Qualify an authorized isolated-audio route. Keep blocked jobs out of completed counts.
- Choose accessible placement for voluntary pass and presentation speed outside the approved primary combat layout.
- Recover the two private R04 PNG masters at their recorded hashes for future repacking. The retained runtime atlas and sprite IDs remain usable.
- Approve final masters, output rights and exact packaged evidence before release.

Run `pnpm creative:check` for static bindings and `node scripts/creative-catalog.mjs --check-local`
for availability and exact hashes of the retained private inputs.
