# Pet Arena — MVP Wave A

Release state: **OFFLINE_ONLY / NO_GO_PUBLIC**. Wave A is a development program,
not a public-release approval. No purchase, signing, production publication,
credential exposure or destructive migration is authorized by this document.

## Program

Wave A targets milestones **M0–M2** and integrates toward **M3**:

- **M0** — one 8x8 ruleset boundary, canonical roster, explicit deferred scope.
- **M1** — executable 8x8 combat and the first complete Artifact progression loop.
- **M2** — Icarus/reusable morphology, Fire and Water arena foundations, audio/VFX.
- **M3** — one integrated local loop through restart recovery.

M4 (full 55-Pet/six-map content), M5 (human playtesting/balance) and M6 (Windows
qualification and closed-beta readiness) remain distinct gates. Source or CI
acceptance does not close an art, hardware, rights or release gate.

## Authority and compatibility

### Canonical authority precedence

Active implementation and acceptance follow this strict precedence order:

1. **Latest owner-approved gameplay decisions** (including the Wave D4 15-second server-authoritative turn timer, explicit End Turn voluntary pass, uncapped combat turns with no maximum-round/maximum-turn automatic defeat, removal of player-facing auto-battle and pause, `x1/x2` presentation-only speed, `x2`–`x8` progressive tile multipliers, individual per-Pet resources with zero team Rage, and the R02 four-resource wallet with atomic 1:1 Diamond → Luminous Stone conversion).
2. **Current canonical gameplay specifications** (`mvp-wave-a.md`, `wave-b-owner-decisions.md`, `wave-c2-arena8-contract.md`, and the database-published `CoopConfig` bundle validated by `aetheria-game-runtime --check-gameplay-config`).
3. **Historical specifications retained for compatibility** (`v2.md`, `v3.1.md`, Wave 1 6x6, and historical `arena8-coop-v1` / `arena8-coop-v2` bundles with `turnTimeoutMs: 60000` and `maxRounds: 40`), which govern existing replays, journals and pinned active matches only.
4. **Visual references** (the owner's cinematic design kit R01–R05), which define the binding player-facing visual design system, iconography, color relationships and composition, but never override authoritative gameplay rules or activate deferred content.

The target gameplay authority is Rust. Wave A adds versioned **8x8** rulesets (`aetheria-pet-arena-arena8`, `arena8-coop-pve`, and `arena8-functional-pve`), with **`arena8-coop-v3` (`schemaVersion: 4`)** serving as the active timed, uncapped functional-board contract (`turnTimeoutMs: 15000`, `maxRounds: null`).

The existing native V1 6x6 reducer and its fixtures are frozen. The existing
action-based Wave 1 campaign API is also a frozen local compatibility slice; it
is not reinterpreted as 8x8 and its committed receipts remain valid. New code
must not change historical rules hashes, replay bytes, migration checksums or
completed match state.

Unity and API clients may submit bounded commands only. They never choose RNG,
board refill values, damage, outcomes, rewards or Artifact drops. The server
owns entropy, the loadout snapshot, settlement and idempotent receipts.

## 8x8 tactical board

- Exactly **64 cells** in eight rows and eight columns.
- The active product uses six functional tile identities across every Pet and map. Fire, Water, Electric, Ghost, Ground and Light are **Pet elements**. The originally shipped Wave A elemental board remains a separate version for saved matches and replay.
- Deterministic seeded initialization; no starting match and at least one legal move.
- Orthogonal swaps of adjacent, different tiles; a move is valid only if it
  creates a match. Invalid swaps are rejected without mutating state.
- Match-3 detection in rows and columns, deterministic clear, gravity/refill and
  bounded cascades. Dead boards recover through a bounded deterministic routine.
- HP, defense, individual Mana, individual Rage and skill cooldowns (zero team Rage). Base abilities are available from Lv1. The active evolution form supplies the kit for each new allocation. Resource costs and cooldowns govern each cast. Normal attacks, Skill, Signature, Ultimate and Guard follow the committed kit. Passive abilities are displayed as non-castable indicators.
- Every player turn lasts a maximum of **15,000 ms** (`turnTimeoutMs: 15000`), enforced by a durable server-authoritative deadline persisted across reconnects and runtime restarts. The active participant may submit **End Turn** as an explicit voluntary pass (granting zero free resources and never acting as Guard). Unused turns expire automatically without performing any automated swap, skill or Guard.
- Active `arena8-coop-v3` matches have **no maximum-round or maximum-turn automatic combat defeat** (`maxRounds: null`); combat continues until all party combatants fall or the opponent/Boss HP reaches zero. Bounded simulations report evaluation-budget exhaustion as `unresolved` (censored), never as a combat defeat.
- Player-facing **auto-battle** and **gameplay pause** are prohibited. The **`x1 / x2`** control adjusts client presentation speed only and never alters server deadlines, RNG, damage, resources or settlement.
- Progressive board multipliers support **`x2` through `x8`** (with `x7` at turn 37 and `x8` at turn 42 evaluated as candidate tiers in `arena8-coop-functional-v2.candidate.json` pending owner balance sign-off).
- Enemy telegraph is committed one turn ahead and cannot be retargeted by a
  client after commitment. Enemy AI is bounded and deterministic.
- Icarus **FIRE_ZONE** is authored as a bounded board/encounter effect; it must
  not mutate the board differently from the published rules.
- Regular and boss encounters use the same authority. Win/loss and rewards settle
  only through the authoritative service.
- Typed combat events drive presentation cues. Replay produces an identical state
  hash and event stream for identical inputs.
- Stale state versions and duplicate command IDs fail closed. Request/receipt
  idempotency and execution bounds are mandatory.

### Functional tile contract for solo and cooperative combat

| TileKind | Authoritative result of a match |
| --- | --- |
| `sword` | Normal attack against the enemy. Resolve the active Pet's published attack and element against the defender. |
| `mana` | Restore Mana within the resource policy. |
| `rage` | Generate Rage within the resource policy. |
| `heart` | Recover HP on a policy-selected eligible target, bounded by maximum HP. |
| `shield` | Apply bounded, policy-targeted protection. |
| `special` | Trigger the published, typed special-resource effect. Its exact resource, targets and yield require balance review. |

An ordinary utility match deals zero direct attack damage. A cascade containing both Sword and utility resolves each matched tile under its own policy. A boosted tile applies its weight to its own function before the applicable cap. Matching the actor's element gives no generic board bonus. A four-player Boss encounter uses one shared board and the acting participant's Pet. A solo encounter uses the same tile contract with one Pet and one opponent. Pet levels, independent Skill Levels, Artifacts, telegraphs, Boss transformation and exactly-once settlement retain their existing contracts.

PostgreSQL publishes immutable validated bundles. Admin authors spawn weights, per-function yields, targeting, limits and multiplier schedules. Rust validates engine capability, executes effects and projects committed resources and events. Unity selects tile art from the projected contract. Allocation, reload, restart and replay retain the selected version and digest. Incompatible clients or configurations fail closed. Historical studies and captures must identify their elemental-board ruleset.

The tile vocabulary comes from [v2](v2.md), [v3.1](v3.1.md), its [historical board data](v3.1/data/board_rules_10x10.json) and the [art direction](art-direction.md). Their dimensions, resource values and balance examples apply only to their respective revisions. Candidate policy changes require a new validated publication.

### Approved V3 jewel roles

The natural pool contains Strike (`sword`), Mana (`mana`), Rage (`rage`), Vitality (`heart`), Aegis (`shield`) and Soul (`special`). The nine approved sprites use the two R04 source sheets. Display names preserve historical wire IDs. Only Strike contributes ordinary attack damage.

Schema 5 introduces an experimental, encounter-scoped policy. Nature removes eligible negative statuses, Frost mitigates the next eligible enemy attack and Astral raises eligible surviving basic jewels one unlocked tier after resolution. An authored opening or explicitly bound skill may convert basic jewels. Numerical values belong to the unpublished candidate. Prior schema versions keep their original engine capabilities and saved-match interpretation.

### Board stability

Normal skill overlays preserve board stability unless a published skill explicitly
changes tiles. Ultimate/Signature effects may alter tiles only through declared,
tested events. No client-side tile mutation is authoritative.

## Artifact progression

Artifacts provide independent build choices across Base and all three
evolutionary forms. The Pet keeps its collectible identity and owned instance,
with distinct artwork and a published combat kit for each evolved form.

- Initial slots: **Core**, **Aegis**, **Rune**. Additional slots are deferred.
- Candidate rank thresholds: **D Lv1, C Lv10, B Lv20, A Lv40, S Lv60**.
- Level cap remains 60 unless a documented compatibility adjustment is approved.
- Presentation Power Class is not an equipment gate. A B-Power-Class Pet at Lv60
  may equip an S-rank Artifact.
- Owned artifact instances have a definition, slot, rank, upgrade level and
  deterministic upgrade-material cost. Modifiers are bounded; no uncontrolled
  multiplier stacking and no mandatory destructive failure.
- Inventory, equip, unequip and swap are account-authorized. Duplicate equips,
  wrong slots, insufficient level and unauthorized ownership are rejected.
- PvE acquisition is server-authored. A winning encounter may grant a bounded
  artifact/material result; duplicate settlement must return the original receipt.
- Battle loadouts are immutable snapshots. A later battle sees the equipped
  modifiers only through a new authoritative projection.
- No bespoke 3D geometry is required per Artifact. Icons, shared effects, optional
  accessory bindings and data-driven modifiers are the default.
- The candidate values in this specification are local balance candidates, not
  approved production economics.

## Canonical roster

The versioned reconciliation is [wave-a-canonical-roster-v1.json](wave-a-canonical-roster-v1.json);
its OD-1…OD-9 list records unresolved owner decisions. The locked Wave 1 runtime
roster contains 43 Pet identities. Wave A adds:

- **Dragons (presentation Power Class S):** Ignivar (Fire), Tidecoil (Water),
  Voltrazik (Electric), Hollowmaw (Ghost), Terradrake (Ground), Auroryx (Light).
- **Birds (presentation Power Class A):** Cinderquill (Fire), Tidewren (Water),
  Arcswift (Electric), Pallidrone (Ghost), Dustrunner (Ground), Prismkite (Light).

This gives **55 active canonical Pets** (43 + 12). The six new Off-rate S
concepts — Vulcaryn, Nerivelle, Fulgarys, Umbryss, Jaderyx and Solenne — form an
additive **candidate layer** reaching **61**. They do not silently replace or
extend the existing Standard-S banner pool; acquisition remains gated until an
explicit owner banner decision.

Rules:

- Presentation Power Class, gameplay stats, acquisition source and summon rarity
  are separate fields. Do not infer one from another.
- The ten shared race bases are presentation bases, not ten collectible Pets.
- One stable ID per identity. The Jadewarden/Jaderyx conflict resolves to
  `pet-s-ground-jaderyx`, display **Jaderyx**, with Jadewarden as a lookup-only
  alias; `pet-s-ground-jadewarden` is never minted. Confirm the display name in OD-3.
- Solenne is owner-provided replacement art with rights **PENDING_REVIEW** (OD-4);
  do not treat it as a cleared production asset.
- Thirty map-regular Pets have only a shared race-base concept, not individual
  concept art. Concept-ready is not model-ready.
- Runtime-ready, concept-ready, model-ready, rig-ready, Unity-ready and
  production-approved are separate states. Concept art is not an accepted model.
- Reuse data-driven mechanics and shared rig archetypes. Dragons do not share an
  incompatible skeleton merely because they share a family label.

## Unity and presentation

The Full MVP is a menu-driven match-3 RPG. The static Main Lobby leads to
Adventure, encounter selection, collection, progression, and cooperative rooms.
Combat uses the owner-approved fixed composition with a centered 8×8 board,
an allied Pet on the left and one opponent or Boss on the right. Cooperative
combat adds four vertical allied portraits with mini HP bars, an active glow,
and defeated grayscale. Mirror three numeric resource bars across the top.
Show the countdown as a number, status icons with runtime tooltips, and four
illustrated skill cards. The approved primary layout excludes visible End Turn
and x1/x2 controls. Their accessible placement remains an owner presentation
decision. The voluntary pass, presentation-only speed, and server deadline
retain their existing behavior.

The 8x8 HUD must remain readable at the target desktop resolutions and provide:

- tile selection, swaps, invalid-swap feedback and cascade/refill feedback;
- Pet/enemy presentation, HP, Mana, Rage, cooldowns and status;
- committed enemy telegraph and action preview;
- normal/skill/Signature/Ultimate controls;
- presentation speed, reduced-motion and flash settings;
- victory/defeat and reconnect/persistence feedback;
- collection/Pet profiles, Artifact inventory/equip/comparison, map progression;
- CDN concept thumbnails with safe fallback when unavailable.

Unity consumes committed gameplay events/projections only. Placeholders are
allowed when approved assets are unavailable and must be labelled as placeholders.

## Combat climax presentation

The committed projection owns every result; these presentations render it and
never gate the board, the deadline or settlement.

- **Signature Ultimate card.** One reusable `CombatCutIn` overlay serves both the
  Alpha campaign HUD and the private two-Pet duel. On a fresh committed Ultimate
  it shows the localised ultimate label, the Pet's admitted portrait or, when no
  portrait is admitted, the published element sigil, then the Pet name, authored
  ability title and level/element detail. It ignores pointer input, self-removes
  after its timeline (reduced motion shortens it), clears at the committed impact
  in the duel and survives frame rebuilds while it runs. A missing asset degrades
  to the sigil instead of blocking the match. The card reads the combatant's
  published power class and catalog name from the committed projection, so an
  S-rank Ultimate presents the gold signature treatment, the "SIGNATURE
  ULTIMATE" label and the rank badge without depending on a locally loaded
  roster. A packaged Linux capture of Icarus at Lv60 shows that card live.
- **Boss Form II.** Bosses have two combat forms with independently authored
  ability sets. The Lantern Necropolis Warden is the representative candidate.
  Lantern Strike deals direct damage in Form I. Vulnerability Strike uses the
  existing authored vulnerability in Form II. Transformation clears the pending
  Form I attack. The HUD
  presents the committed change as a Form Change card (localised label, Boss
  identity, element, "Form II") alongside the existing score switch and warning
  cue, and keeps a Form II combatant identity. No client decides the threshold.
  A packaged Linux capture of the Ghost Warden commits exactly one
  transformation (version 3 → 4, 900 → 1260 health against a 225 threshold),
  preserves the Form II label after readmission and does not replay the card.
  The encounter HP there is a labelled engineering fixture; form-two artwork and
  human review remain open.
- When one Ultimate triggers a transformation, the HUD queues the committed
  Ultimate card first and the Form Change card second. Input, deadlines and
  settlement continue while the cards play.
- **Status and form identity.** Committed statuses use one localized vocabulary
  (attack/defense buff, vulnerability, armor break, curse, damage over time,
  chill, shield) with turn counts and a readable fallback for unknown kinds. The
  committed Boss change reads Form I/Form II in the HUD, not only in the card.
  Boss form-two art is still an art-production item; the current identity is
  accent and label only.
- **Card illustration and per-Pet card art remain art-production items.** The
  current card composes admitted Pet art inside a UI frame; it is not a finished
  illustrated card.

## Pet evolution — three published forms

Each Pet starts in **Base (Lv1–19)**. Form I begins at **Lv20**, Form II at
**Lv40**, and Form III at **Lv60**. Base precedes the three evolutionary
milestones. PostgreSQL publishes the form data validated by the engine.

- `PetConfig.forms` authors up to three ordered forms. Each form declares
  `unlockLevel`, permille health/attack/defense multipliers and optional
  per-slot ability bindings. The base roster entry is the level 1–19 form.
- The canonical digest covers forms. `aetheria-game-runtime
  --check-gameplay-config` rejects an invalid graph: exactly three forms,
  strictly increasing unlock levels, stable unique ids, multipliers in
  500–2000‰, resolvable skills of the matching kind, and representable stats at
  the level cap.
- Allocation selects the form from the committed Pet level. The form scales the
  grown stats before Artifacts and selects the Kit used by Normal/Skill/
  Signature/Ultimate/Guard. Any unmodified slot inherits its Base binding.
  Skill Level training uses the active kit. Prior training stays attached to
  the owned Pet by skill identity and applies whenever that skill is active.
  Active matches retain their pinned configuration, form and Skill Levels.
- The committed projection carries `form` only when it is above the base
  (0 base, 1–3 forms), so historical projections and replays stay byte-identical.
  Unity decodes it for old projections without the field and shows the committed
  Form I–III label in both battle HUDs.
- Representative content: Foamcurl carries three forms in the private rank B
  duel patch. Form II adds Riptide Lance and Bulwark; Form III adds Lance,
  Tidewall and Abyss, with authored stat multipliers. The composed bundle
  validates with engine digest `22ebf93728b249a5f48bfafdd79eedcc6e40743ff2c0ef07ccdd9f2d32f454f5`
  (`arena8-coop-v5`, solo ruleset 4).
- Coalwhisk carries the live representative content in the shared functional
  candidate: Form I (Lv20) scales stats, Form II (Lv40) adds Ember Nova and
  Ember Bastion, Form III (Lv60) adds Cinder Storm, Cinder Aegis and Cinder
  Ascendant. Packaged Linux captures at each level show the committed Form
  label, the evolved max HP and the form kit in the live campaign HUD.

The Pet collection exposes the published forms: current form, next threshold,
before/after stat preview and the abilities each form brings, served from the
active bundle by a read-only authenticated route. The screen is localized in
all five supported languages with CJK font application. Evolution remains the
engine's level decision; the screen cannot grant it. When the committed level
unlocks a form the player has not seen, the collection presents it once with the
shared Form Change card: the Pet, the localized form, its level and the published
stat gains. The seen stage is local to the device.

Coalwhisk is the campaign representative. Foamcurl is the private-duel
representative, with the base-level Foamcurl/Bellshade benchmark retained. The
2.5D combat view uses sprite and effect bindings by identity, form and skill.
Main Lobby and menus use static 2.5D presentation; combat uses fixed-camera 2.5D. Missing form art and skill
clips have labeled development fallbacks and remain pending for production.

### Reference-based private art briefs

The owner approved these briefs for review. Asset approval, admission and
rights remain open.

- **Coalwhisk and Foamcurl** — prepare distinct Form I–III artwork from each
  Pet's source-traced design. Preserve its face, anatomy, elemental identity
  and readable fixed-camera silhouette. Provide full-actor idle and reactions,
  skill poses with visible wind-up/contact/recovery, and separate transparent
  effect layers. Bind each published move to its own skill identity, including
  Ember Nova and Ember Bastion for Coalwhisk Form II and Riptide Lance and Tidal
  Bulwark for Foamcurl Form II. Match Form III casts to the published kit.
- **Lantern Necropolis Warden** — use the existing Ghost Warden design to draw
  both forms at matched battle scale. Show the change in silhouette and
  Lantern energy during transformation. Make Lantern Strike and Vulnerability
  Strike readable through different contact poses and mark effects.
- **Icarus** — illustrate the Signature Ultimate Card from the approved native
  character, wings and Phoenix Bow references. Use the authored Ultimate
  identity and preserve the face, costume, weapon and feather proportions.
  Leave space for the localized text and rank badge in `CombatCutIn`.

## Character, world, audio and VFX

Icarus remains the flagship Limited S. Continue the existing approved modular
path (hair, costume, accessories, wings, arms, halo, Phoenix Bow) through the
next H1–H4 owner gate. Do not claim a high-poly unrigged mesh as a production model.

The six maps use complete fixed-camera battle plates with shared screen-space
anchors. Cinder Terraces and Tideglass Lagoon establish the benchmark before
the remaining four maps. Reuse the battle plates for menu crops. The existing
walkable scenes remain historical development and regression inputs. The
[creative catalog](mvp-creative-catalog.md) governs the static lobby, combat,
art, and media production queue.

Audio foundation: AudioMixer groups for Music, Ambient, SFX, Voice and UI; volume
settings; battle/boss hooks; environment ambience; tile/attack/impact/shield/
elemental, victory, defeat, Artifact and reward cues. Pool VFX by event. Licensed
or owner-approved media only; placeholders are not finished sound production.

## Explicitly deferred from MVP

- Five additional Limited S cinematic characters (Icarus only in Wave A).
- 19-map/19-element expansion, 240-Pet catalog, permanent fusion.
- Ranked PvP, weekly bosses, friend assistance, seasons/leaderboards.
- Maid Café, Card Lounge, seamless open world and social-world dependency.
- Mobile/macOS platform ports.
- Mass production of Pet forms before the owner records the form rules above.

Deferred work retains its design history and task IDs in
`config/development-plan.json`; it is not an MVP dependency.

## Acceptance

Wave A is not complete until the actual integrated loop is exercised: local
session, owned Pet, real 8x8 battle, normal/skill/Ultimate, authoritative reward,
Artifact acquisition and equip, a verified stat difference in a subsequent match,
recruitment through local rules, restart recovery, duplicate-reward and
unauthorized-equipment rejection, Dragon/Bird catalog completeness, CDN/fallback
behavior and frozen V1/V3 replay compatibility.

Passing headless or mocked checks does not constitute physical Windows
qualification or owner art acceptance.
