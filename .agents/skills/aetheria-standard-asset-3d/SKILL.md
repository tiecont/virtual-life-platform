---
name: aetheria-standard-asset-3d
description: Produce or normalize Aetheria detached accessories, standard and common Pets, weapons, map environments, and props through Tripo Studio, optional Meshy, Blender 5.3, and a strict Unity asset-admission gate. Use for standalone 3D production and modular attachments.
---

# Aetheria Standard Asset 3D

For Tripo production and asset refinement use the [Build & Refine capability matrix](../../../specs/media/tripo-build-refine.md). Prefer supported Studio MCP operations, route H3.5 generation through Studio, and reuse validated parts, UVs, textures and rigs.


Use this skill for detached character accessories such as wings, bows, and
halos; standard/common Pets; weapons; map environments; and props. For
flagship/Limited S humanoids or key NPCs requiring a high-likeness face,
expressions, or a complete authored combat rig, use `aetheria-hero-character-vrm`.
These two are the only canonical Aetheria 3D-production skills.

Do not invoke Charakuru for this route. Speed comes from direct Tripo/Meshy
production, not skipped segmentation, UV, texture, topology, or validation.

Read the root `AGENTS.md`, applicable art/asset specification, import and
animation contracts, and release state before production. Run
`pnpm plan:status`. Preserve canonical IDs, scale, pivots, provenance, material
ownership, server-authoritative behavior, and owner-only art gates.

For Wave 1, open the on-disk gallery at `artifacts/private-workspace/mvp-wave1/review-all.html` and match the encounter ID, pet ID and display name before preparing a provider brief. Its 40 concepts and Icarus include the Cinder Warden design under `fire-pyrecrown`. For Ignivar and Cinderquill inspect `segmented-uv-132a40c9` and `wingbeat-qa-522058f7` in the same directory. Record the first missing production stage for that identity and start there.

For a combat-only Standard Pet, first review the silhouette at the fixed
battle-camera distance. Choose a sprite/flipbook or the existing 3D rig
according to motion, deformation, frame time and reuse across the morphology.
Apply the 3D intake below when delivering a mesh. For the two-rank-B pilot, use ordinary Pokiwar attacks, counters and board
returns as timing references. The lead verifies all intermediate poses and
bindings against the original designs. The owner reviews the final match. Record time and incremental provider cost for each skill alongside
the comparison. [Hybrid battle direction](../../../specs/media/character-performance.md)

## Existing textured wing, weapon or creature

When the design is locked, compare the exported part count with the requested physical components. Retain the original GLB and atlas. A UV seam may split vertex indices on one continuous surface. Use [the character performance review](../aetheria-hero-character-vrm/references/character-performance.md) for shape-preserving separation, material controls, attachment and deforming-clip evidence.

### Rebuild an articulated accessory from its original images

When the owner retains the design and asks for new geometry, load the existing image plates directly. Record the files, checksums and angle labels, including three-quarter views. Use Tripo **Model → Generate in Parts → Detailed** when available, with Texture off. Confirm the live quote, visibility and owner spend cap. For Icarus the four original wing views and four original bow views drive this stage. Preserve their outlines, feather layout, ornament placement and palette.

Export the untextured geometry. Inspect the mount and feather groups on the wing, and the grip, limb tips and physical string on the bow. Move each intended group independently, restore the rest pose, and compare matching camera views against the source plates. Check gaps and overlaps in intermediate poses. If a moving part is fused or a feather silhouette drifts, correct the geometry before Smart UV, material assignment or paid texture work. Preserve the rejected asset separately for comparison.

## 1. Prepare references and the production target

Select the cleanest, highest-detail, owner-authorized reference images. Hash
each source and identify exact design details, hidden surfaces, material
partitions, expected attachment, gameplay orientation, target platform, and
delivery format.

Use the authorized Gemini route for missing silhouettes, material plates, turnarounds and environment views. Use Flow for staged motion or cinematic reference and Hydrogen when its supplemental capability fits. Review actual outputs against the map or morphology contract before geometry production. Follow the [media production workflow](../../../specs/media/hydrogen-production.md).

The free alternative is the authenticated English **Tripo
Studio Image** tab with the exact model **`GPT Image 2.5`** and its free image
quota. Before every run, visibly verify `GPT Image 2.5`, zero paid credit cost,
and the remaining free counter. Use one submitted prompt per generated file;
stop at quota exhaustion and never fall back to credits without a new explicit
model, quote, and total-budget approval. Record the prompt, free counter, task ID
when exposed, output SHA-256, and review state.

Meshy MCP with **`nano-banana-pro` only** remains an optional authorized
high-fidelity image route when free Tripo generation is unavailable or the owner
explicitly requires it. Never use a Lite model. For any paid call, state the
exact model, credit cost, and total budget before spending, obtain explicit
confirmation, retain task metadata, and poll/reconcile existing jobs instead of
duplicating charges. A generated image is a concept proposal, not an
owner-authorized production reference or rights approval.

Before geometry generation, record:

- asset class and exact character/pet/prop ID;
- triangle budget and LOD target;
- material and removable-part segmentation;
- texture resolution and channel needs;
- world/object scale in meters, forward/up axes, and canonical pivot;
- socket, collision, collision-proxy, and runtime-animation requirements;
- target Unity path and current per-asset contract.

Keep new concept PNGs, provider downloads, editable sources, normalized binaries,
and review packages under `/home/tiecont/Projects/Aetheria-Workspace/`. The
repository carries source, schema, scripts and small JSON manifests; do not add
new binaries larger than 500 KiB to Git.

## 2. Select the qualified 3D route

Prefer the official Tripo Studio MCP or the authenticated Studio fallback for wings, weapons, standard Pets and assets needing multiple materials or detailed separation. Select the tool from actual geometry, UV, surface, rig and export quality. Reuse existing qualified provider jobs and record equivalent physical, visual and import evidence for an approved alternate route.
Reuse the authenticated English Tripo tab and a locale-neutral URL.

For new assets, complete these production stages:

1. Generate geometry with the approved triangle budget. Use **Generate in Parts** for the articulated rebuild above or **Smart Mesh** for conventional assets.
2. Verify separate mechanical components and material regions. Use **Segment** for a suitable untextured mesh when the provider has not already produced usable parts.
3. Unwrap through **Smart UV** on Tripo or an approved equivalent tool. Check
   islands, seams, texel density and accidental overlap.
4. **Retexture** or bake the approved PBR surface at 4K for the detailed master,
   or 2K only when the asset contract permits it.
5. **Export GLB or FBX** using the contract, then inspect the actual downloaded
   file. Do not accept an on-screen preview as delivery.

Require evaluated part separation, UVs, PBR surface and export for detailed
assets. Inspect required rig joints and animation in the actual geometry
handoff. Meshy or another authorized tool may supply a better qualified
candidate when capability and shape fidelity suit the brief. Keep job IDs,
settings, credits, candidate choice and source/output hashes. Reconcile
existing jobs before a retry.

For a part-generated asset with Texture off, label an atlas projected from the approved concept in Blender as a local color projection. On Icarus the owner approved that palette for a private fitting. The later Tripo Smart UV and texture deliveries supply both first-playable masters. Check their recorded job IDs, exact returned GLBs, UVs, material assignments and embedded image hashes against the native source manifest. Preserve the separate 512-square bowstring map. Inspect both feather faces, string, grip, ornaments and silhouettes before production fitting. Keep a local material preview identifiable in its receipt and screenshots.

## 3. Normalize in Blender 5.3

Reopen the exported geometry and verify:

- clean watertight or intentionally open topology with no degenerate faces,
  hidden duplicate shells, inverted normals, or floating debris;
- clean UV islands and material segmentation that match the approved parts;
- exact game scale and axes; apply transforms only after confirming the export
  contract and root behavior;
- canonical pivot at the functional origin: Wings at the back-emblem center,
  Bow at the grip, Halo at its head attachment, and props at their attachment
  or contact point;
- socket direction/orientation, attachment clearance, and animation/collision
  bounds;
- retained textures, normals, roughness/metallic/AO channels, alpha mode, and
  correct color spaces.

For a source with a usable physical string, preserve the approved profile, pin both nocks and measure draw and return. On the reconstructed Phoenix Bow, compare both upper joins against the source in the same side cameras. Use the original material and inspect the held wrist separately. Use a LineRenderer replacement only when the character contract allows it and the physical source is unusable. Apply the [class-specific visual rubric](../../../specs/acceptance/character-visual-fidelity.md) to each candidate.

## 4. Enforce poly and quality budgets (except Icarus first playable)

The root AGENTS.md owner decision dated 2026-11-29 explicitly excludes
Icarus first-playable accessories from the budgets below. Use the retained
native owner-reviewed textured Tripo GLBs without reduction, new UVs,
retexturing, or procedural shape edits; preserve feather and bow proportions.
Do not reuse rejected derivatives. Measure the native imports as information.
A separately approved optimization task is required before applying these
historical targets to Icarus.

Raw or brute-force reduced AI meshes are forbidden in Unity `Assets/`.

| Asset class | Triangle budget |
| --- | ---: |
| Props and Weapons | 3K-12K tris |
| Standard Wings and Standard Pets | 10K-25K tris |
| Hero / Limited S modular wing candidate | <=28K tris at LOD0 |

Apply the same prop range to each environment object unless an existing
per-asset contract defines a tighter target. Record the LOD0/LOD1/LOD2 budget
before generation. A 200K-700K-vertex source or an unsegmented decimated mesh
must be retopologized, segmented, or rebuilt; reducing a slider until the count
passes is not acceptable. Optimize silhouettes, clean topology, UVs, and normal
baking without collapsing detail or material separation.

The 28K hero-wing figure is an upstream candidate ceiling, not an assembled
character allowance. Retopology, baking and final integration must still satisfy
the current per-character LOD contract; Icarus first playable is explicitly exempt from all LOD and asset budgets.

## 5. Hard Unity admission gate

Before staging any file under `apps/unity-client`, all of the following must
pass:

- built from the approved source revision and provider job/credit ledger;
- correct scale, axes, pivot, sockets, materials, normals, UV islands, and
  texture assignment;
- verified triangle counts within the applicable budget;
- glTF/FBX/GLB validation plus a clean actual import in Blender 5.3;
- SHA-256 of the exact source export and delivered file;
- owner review where the asset is part of character/Pet production;
- no server/gameplay state encoded into the asset.

Record the exact source, exported, and Unity-staged hashes. Stage only the
approved normalized asset, not provider scratch data, high-poly candidates, or
broken decimation attempts.

Use `scripts/art/blender_normalize_r2_batch.py` for batch normalization when it
is present on the checked-out revision. It must measure the actual exported
triangle count, normalize scale/pivot, generate the exported file SHA-256 and
write schema-compatible `assets/manifests/<asset-id>.manifest.json` entries. A
manifest is transport metadata, not visual, rights, Unity or publication
approval.

For character and Standard Pet work, preserve the repository's H1-H4 owner
review sequencing: design/face where applicable, modular turnaround, rig and
extreme poses, then Unity URP/VFX and runtime review. A technical or CI pass is
never owner approval. Detached props and environments still require honest
visual/technical acceptance, but non-character assets do not invent
character-only gates.

## 6. Runtime integration and finish

Use modular sockets and event-driven presentation. Character Wings attach to
`UpperChest`, Halos to `Head`, and Weapons to the approved hand socket. Wings
default OFF and may enable only for an authoritative Ultimate presentation
(`Signature` / `FIRE_ZONE`) when that contract applies. VFX and animation may
present server state but must not create it.

Inspect the imported asset in Unity URP, including pivot, scale, attachment,
material/shader behavior, clipping, and any animation or collision proxy.
Preserve `DRAFT_ONLY / OFFLINE_ONLY / NO_GO_PUBLIC` until separate rights,
hardware, release, and owner approvals change the applicable state.

Report in Vietnamese: source revision; task/asset ID; production route and
credits; source/normalized/Unity paths; SHA-256 values; measured triangle and
material counts; actual commands and results; owner-review status; remaining
visual/rights/performance risks; and the next exact action. Never claim a Unity,
Blender, provider, or governance check that did not actually run.
