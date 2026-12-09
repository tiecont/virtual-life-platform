---
name: aetheria-hero-character-vrm
description: Produce or revise Aetheria flagship and Limited S humanoid characters and key NPCs that need high-likeness faces, expressive authored combat rigs, modular accessories, controlled visual refinement and Unity URP delivery. Use for complete hero character production, not detached props, standard Pets, environments, or gameplay code.
---

# Aetheria Hero Character Production

For Tripo production and asset refinement use the [Build & Refine capability matrix](../../../specs/media/tripo-build-refine.md). Prefer supported Studio MCP operations, route H3.5 generation through Studio, and reuse validated parts, UVs, textures and rigs.


Use this skill for flagship/Limited S humanoids and key NPCs such as Icarus.
For detached accessories, standard/common Pets, weapons, maps, environments,
or props, use `aetheria-standard-asset-3d` instead. These two are the only
canonical Aetheria 3D-production skills; do not recreate a legacy alias.

Before production, read the root `AGENTS.md`, `README.md`,
`config/development-plan.json`, the character's art direction and animation
contracts, then run `pnpm plan:status`. Preserve owner-provided identity,
rights/provenance, canonical IDs, opcodes, action names, import contracts, and
release state. Keep new source artwork and editable production handoffs under
`/home/tiecont/Projects/Aetheria-Workspace/`; commit only source-safe files.
Skill installation does not establish an accepted benchmark, owner approval,
publishable rights, or deployment permission.

## Existing character performance

For motion fixes or a showcase, start with the actual bindings and approved source. Use [character performance](references/character-performance.md) for inspection, matched-pose comparisons, facial/audio capability, camera takes and frame-time evidence.

For an approved asset with a visible defect, use the [controlled refinement workflow](references/asset-refinement.md). It covers the original-source audit, matched rendering and geometry variants, independent visual review and rollback.

## H0 source and reference preflight

1. Start from the owner-authorized clean full-body **A-pose illustration**. The
   hero body source must have no wings, floating halo, or held weapon. Preserve
   wings, halo, and weapon references separately for modular production.
2. Reconcile the exact character ID, design revision, target height, palette,
   required expressions, animation profile, Unity/URP version, and current
   per-character import contract. For Icarus first playable, apply the root owner override; LOD budgets are deferred. Hash every accepted source.
3. Treat unseen angles and generated details as design proposals. Stop on an
   identity, anatomy, attire, provenance, or material conflict that cannot be
   resolved from an owner-authorized reference.
4. For a complete seven-file intake, run:

   ```sh
   python3 .agents/skills/aetheria-hero-character-vrm/scripts/preflight.py \
     /path/to/character-input --profile icarus \
     --output artifacts/character-production/<character_id>/intake-preflight.json
   ```

   `STRUCTURAL_PREFLIGHT_PASS_NOT_ART_APPROVAL` proves structure only, never
   likeness, pose quality, ownership, or rights.

## Reference concept inputs

Use the owner-authorized Gemini tab for clean plates, expression sheets,
turnarounds, modular design and keyframes. Use Google Flow for action
blocking and cinematic previsualization, including complete Icarus Ultimate
previs before finalizing dependent animation. Use Hydrogen as supplemental
production when its live capability fits. Follow the [media workflow](../../../specs/media/hydrogen-production.md)
for quota, reference rights, cost and provenance. Preserve H0 identity and the
dependent H1–H4 owner gates.

The free Tripo Studio Image option uses the authorized English session with
the exact **`GPT Image 2.5`** model. Verify zero paid credits and available quota
before each submission. Use one prompt per file. Preserve the canonical ID,
prior reference hash, model, job receipt and generated output SHA-256. Treat
generated angles as proposals until approved. Seek owner authorization for
paid calls beyond the approved scope and reconcile jobs before resubmitting.

## Registered views for the Charakuru route

When Charakuru is selected, keep its 11-view input contract and registered
view approval. Use an already-approved set when it fits. Otherwise generate
the missing approved-reference views through an authorized provider, prefer
Gemini where suitable, and check the decoded images against the requirements
below. If using the high-fidelity Meshy MCP image-to-image route, use
`nano-banana-pro` only and record the quote, authorized total and actual cost.

Generate one view per call from the approved A-pose source and save the
decoded RGB PNGs under:

```text
/home/tiecont/Projects/Aetheria-Workspace/characters/<character_id>/charakuru_views/
```

An existing reviewed checkout may retain its already-approved source path. New
binary intake defaults to the production workspace so images and editable
sources do not enter Git accidentally.

The exact 11 files are:

| Group | Files |
| --- | --- |
| Head | `head_front.png`, `head_left.png`, `head_right.png`, `head_back.png` |
| Body | `body_front.png`, `body_left.png`, `body_right.png`, `body_back.png` |
| Full-body balance | `three_front.png`, `three_right.png`, `three_back.png` |

Keep the entire head and hair silhouette in each head view, the complete
clothed A-pose body with hands and feet visible in each body view, and matching
canvas/height/foot baseline in the balance views. Exclude wings, halo, and held
weapons from these baseline images. Decode every file, inspect subject,
direction, framing, background, asymmetry, and source fidelity, and preserve
the actual prompts, task IDs, and SHA-256 values.

## Select the production rig

Evaluate the existing rig before authoring a replacement. Test the full action
sequence on the same character, camera and target player using the original
design and approved surfaces. Compare the actual skeleton, weights and
deformation, facial controls, hair and cloth, weapon grips and string release,
wing fold and spread, retargeting, URP compatibility and cinematic controls.
Open the result in Blender and reimport it into the target Unity version.

Select a maintainable Blender production rig with authored IK/FK, constraints and
actions, exported through the admitted VRM, FBX, GLB, Unity Humanoid or Generic
route suited to the candidate. Keep the original Charakuru VRM and native
accessory masters immutable. If the existing rig cannot meet the action
contract, document the missing controls and evaluate a private candidate under
the existing scope and owner gates. Use separately approved derivatives for
any design or surface changes beyond that scope. Keep retargeting, constraint
and normalization scripts repeatable. Reject local skin or vertex edits that
simulate motion or hide clipping instead of correcting the rig or contact.

## Charakuru to VRM route

Operate Charakuru at `http://127.0.0.1:8766` using the installation returned by
the fresh app request when choosing the Charakuru route. Use this sequence for that route:

**Charakuru registration → Tripo Smart Mesh → Segment → Smart UV → 4K
Retexture → Blender 5.3 weight transfer → SpringBone → Expressions → VRM 1.0**

Use Blender 5.3 for new retopology, weight transfer, accessory fitting, and
export. Existing Icarus sources authored in Blender 4.5 remain valid source
history; opening, saving, or upgrading them is a version migration that requires
an explicit owner/technical decision and a new hash. Do not silently replace the
pinned source.

1. Run `node scripts/agent-session.mjs begin <url> <exact_request_id>` exactly
   from the installed Charakuru directory **once only per request ID**.
   Resolve that directory from the fresh app request. Require a confirmed save
   and the returned instructions before work. Never invent a request ID, repeat `begin` after a
   successful response, or create a duplicate `project.charakit`; update the
   single canonical file and report progress with the same request ID.
2. Register the 11 verified views, reopen the project, and stop for the
   Charakuru image review required by the kit.
3. After owner review, generate Tripo Smart Mesh candidates and stop for owner
   selection. Continue through Segmentation, Smart UV, and 4K Retexture; do not
   skip a stage because the mesh "looks close".
4. In Blender 5.3, transfer and inspect body weights, validate hair/cloth/wing
   spring setup, author independent functional expressions, test deformation,
   and export VRM 1.0 with Humanoid mapping and required expression/speech
   blendshapes.
5. Preserve editable source `.blend`, the canonical `.charakit`, provider task
   metadata, 4K source textures, and export hashes. Resolve missing materials,
   unweighted vertices, duplicated face controls, bad normals, or rig mismatch
   before Unity admission.

Keep every use of `begin` scoped to the exact fresh request. If the request
expired, the save was not confirmed, or the ID differs, stop and request a new
app prompt.

## Owner hard gates H1-H4

Character production requires explicit owner review at each dependent gate.
Use [multi-agent-4-gates.md](references/multi-agent-4-gates.md) for evidence
and receipt structure and [icarus-presentation.md](references/icarus-presentation.md)
for Icarus presentation bindings.

| Gate | Stop condition |
| --- | --- |
| H1 Face and hair | Owner reviews wireframe/shaded face, neutral and independent blink/smile/shout/frown deformation, hair roots, normals, and likeness before body polish or rig completion. |
| H2 Modular turnaround | Owner reviews front/right/back/three-quarter renders, layered costume, UV/seams, feather roots, folded/spread wings, detached bow, and measured budgets before dependent rig work, with the applicable per-asset contract. |
| H3 Rig and extreme poses | Owner reviews hands/weapon contact, shoulder/draw/release, wing fold, cloth/hair penetration, weights, actual reimport, and controls before final Unity effects. |
| H4 Unity URP | Owner reviews actual materials/shaders, cloth, four VFX tiers, normal/reduced-motion `FIRE_ZONE`, readable board, footage, and measured runtime before production reuse. |

Record source revision, exact artifact hashes, commands, reviewer, owner
approval reference, blockers, and prior receipt hash. Technical PASS, green CI,
or self-review never substitutes for owner approval. A change to gated source
reopens every affected downstream gate.

## Hard Unity admission gate

Stage only an owner-reviewed, rights-qualified export supported by the
selected Unity import contract:

- Record the exact export SHA-256, editable source revision, provider job and
  credit record, approved design, rig and import mode, rights and staging
  path. Inspect license evidence for each format and dependency.
- For VRM 1.0, inspect the actual metadata for permitted modification and
  required commercial-use rights. Require `redistribution` to be false.
- Reopen the export and reimport it through the agreed importer. Verify actual
  bones and retargeting where applicable, expressions, springs or authored
  secondary motion, scale, axes, surfaces, contacts, sockets and playable
  fixture actions. Resolve importer warnings that affect those checks.
- Reconcile any change of format with the owner decision, target importer and
  tests before staging. Review exact renders or motion evidence at the
  affected H1–H4 gates before dependent production reuse.

## Icarus first playable — owner override (2026-11-29)

Stage P0 from the immutable original VRM and textured accessories. Review the
whole draw, release and recovery at fixed battle-camera distance. Use Pokiwar
for combat timing and Remielle for optional acting refinements. Keep geometry
and optimization trials on separate candidates with matched motion and timing
captures. Obtain the existing owner approvals before admitting a derivative.
Use the [hybrid battle direction](../../../specs/media/character-performance.md)
for board transitions, reduced motion, authoring time and measured runtime cost.

## Unity URP assembly

- Keep wings, halo, and held weapons as separate modular assets. Attach wings to
  `UpperChest`, the floating halo to `Head`, and weapons to the approved hand
  socket (`Hand`; use the right/left hand required by the action contract).
- Historical optimized-production wing/assembly budgets apply only to a
  separately owner-authorized optimization task. They do not apply to the
  Icarus first playable. Report actual counts without changing the masters.
- Wings default **OFF**. Use the cue belonging to each committed action. The Ultimate draws the bow and reveals the wings. `FIRE_ZONE` has its own cast and projected zone cells. Do not invent an event,
  damage state, target, or gameplay outcome in VFX.
- Final cloth uses `Magica Cloth 2`; shaders use reviewed `lilToon` or URP
  materials. Author the four VFX tiers (Summon, Normal, Rage, Signature) and
  reduced-motion presentation in Unity URP, not Blender mock geometry.
- Preserve the current server-authoritative `FIRE_ZONE` state and board
  readability. Presentation may never mutate combat state.

Use [unity-delivery.md](references/unity-delivery.md) for first-playable and deferred optimization,
joint, material, texture, import, action and verification contracts. Its original
VRM clauses govern the preserved first-playable baseline and the Charakuru
route. Use the agreed format and importer for a separately reviewed production rig. For tool
selection and owner-assembly sequencing, use
[source-routing.md](references/source-routing.md); for rework/artist handoff use
[style-and-rework.md](references/style-and-rework.md), and for technical
stages use [production-gates.md](references/production-gates.md).

## Finish

Reopen the editable rig, applicable `.charakit`, selected export, textures and
Unity assets. Inspect skinned motion, clip timing, encoded video and playable
actions. Measure budget and frame time on named hardware when claimed. Run the relevant repository,
governance, validator, art, and Unity checks without weakening assertions.

Report in Vietnamese: source revision; task IDs; exact artifact paths and
SHA-256; H1-H4 and technical-gate status; executed commands/results; owner
decisions still required; rights/performance status; remaining risks; and the
next exact action. Keep `DRAFT_ONLY / OFFLINE_ONLY / NO_GO_PUBLIC` unchanged
until separate approvals explicitly change release state.
