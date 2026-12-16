#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePetBlueprintV33 } from '../../packages/asset-manifest-core/dist/index.js';
import { withImageSource, writeImageVariants } from '../asset-pipeline/images.mjs';
import { studioCombat } from './studio-combat.mjs';
import { buildLayerRig } from './layer-rig.mjs';
import { syncIntake } from '../asset-pipeline/sync-intake.mjs';

function hasBinary(cmd) {
  try {
    execFileSync(cmd, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Full SOP v3.2 Local Pet Pipeline (Steps 0-7).
 * Outputs normalized runtime artifacts into `assets/runtime/pet/<petKey>/` (gitignored).
 */
export async function buildPetLocal({
  petKey,
  rootDir = process.cwd(),
  skipSync = false,
  allowMissingRaw = false,
  removeBg = false,
  simMatches = 20,
  runSim,
  log = (line) => console.log(line),
}) {
  const petIntakeDir = path.join(rootDir, 'assets', 'intake', 'pet', petKey);
  const blueprintPath = path.join(petIntakeDir, 'blueprint.json');
  const registryPath = path.join(rootDir, 'assets', 'style-guide', 'registries', 'capabilities.json');
  const runtimeDir = path.join(rootDir, 'assets', 'runtime', 'pet', petKey);
  await mkdir(runtimeDir, { recursive: true });
  const qaPath = path.join(runtimeDir, 'qa_report.json');
  await rm(qaPath, { force: true });

  // Step 0: sync-intake
  if (!skipSync) {
    log(`[Step 0/7] sync-intake for pet:${petKey}`);
    await syncIntake({ assetType: 'pet', assetKey: petKey, rootDir });
  } else {
    log(`[Step 0/7] sync-intake skipped (--skip-sync)`);
  }

  // Step 1: validate-intake blueprint.json v3.2 / v3.3
  log(`[Step 1/7] Validating blueprint.json v3.2/v3.3`);
  const blueprint = JSON.parse(await readFile(blueprintPath, 'utf8'));
  const bpCheck = validatePetBlueprintV33(blueprint);
  if (!bpCheck.valid) {
    throw new Error(`SOP Law 8 Fail-Fast (blueprint.json invalid): ${bpCheck.errors.join('; ')}`);
  }

  // Step 2: validate-refs against Registry (Fail-Fast)
  log(`[Step 2/7] Validating capabilities & asset_dependencies against Registry`);
  const registry = JSON.parse(await readFile(registryPath, 'utf8'));
  const binding = await studioCombat(rootDir, petKey, blueprint);
  const knownMotionRigs = registry.motion_rigs ?? registry.motion_presets ?? [];
  const knownMotionPresets = new Set([...(registry.motion_presets ?? []), ...knownMotionRigs]);
  const motionRig = blueprint.choreography?.motion_rig;
  if (motionRig && !knownMotionRigs.includes(motionRig)) {
    throw new Error(`SOP Law 8 Fail-Fast: unknown motion_rig "${motionRig}"`);
  }
  const motionPreset = blueprint.choreography?.motion_preset;
  if (!knownMotionPresets.has(motionPreset)) {
    throw new Error(`SOP Law 8 Fail-Fast: unknown motion_preset "${motionPreset}"`);
  }
  for (const card of blueprint.skill_cards ?? []) {
    for (const step of card.execution_sequence ?? []) {
      if (step.action === 'BOARD_MUTATE' && !registry.board_ops.includes(step.operation)) {
        throw new Error(`SOP Law 8 Fail-Fast: unknown board_op "${step.operation}"`);
      }
    }
  }

  // Step 3: process-sprites (BiRefNet / cache -> runtime)
  log(`[Step 3/7] Processing runtime sprites`);
  const runtimeFiles = [];
  const coreRef = blueprint.rendering?.core_body_source;
  const cachedCore = coreRef?.r2_key ? path.join(rootDir, '.asset-cache', coreRef.r2_key) : null;
  const hasCachedCore = cachedCore ? await stat(cachedCore).then(() => true).catch(() => false) : false;

  if (!hasCachedCore && !allowMissingRaw) {
    throw new Error(
      `SOP Law 8 Fail-Fast: missing cached core_body_raw (${cachedCore ?? 'unset'}). Upload via Tab 2 or run sync-intake.`,
    );
  }

  const sprites = [['sprite', 512], ['portrait_128', 128], ['silhouette', 200]];
  if (hasCachedCore) {
    await withImageSource(cachedCore, removeBg, async (source) => {
      for (const [stem, size] of sprites) {
        const files = await writeImageVariants(source, path.join(runtimeDir, stem), size);
        runtimeFiles.push(...files.map((file) => path.basename(file)));
      }
    }, log);
  } else {
    // Preserve the explicit local preview placeholder path.
    for (const [stem] of sprites) {
      const file = stem + '.webp';
      await writeFile(path.join(runtimeDir, file), 'POKIWAR_RUNTIME_PLACEHOLDER:' + petKey + ':' + file);
      runtimeFiles.push(file);
    }
  }

  // Rebuild referenced art on a motion-only update as well. Stale files in
  // runtime/ must never silently disappear from the published allowlist.
  async function buildExtra(ref, stem) {
    if (!ref?.r2_key?.startsWith('intake/pet/' + petKey + '/') || ref.r2_key.includes('..') ||
        !/^(?:back_aura|cards\/[a-zA-Z0-9_-]+_art)$/.test(stem)) throw Error('Invalid art reference ' + stem);
    const bytes = await readFile(path.join(rootDir, '.asset-cache', ref.r2_key));
    if (createHash('sha256').update(bytes).digest('hex') !== ref.sha256)
      throw Error('Invalid cached art digest ' + stem);
    for (const file of await writeImageVariants(bytes, path.join(runtimeDir, stem), 512)) {
      runtimeFiles.push(path.relative(runtimeDir, file).split(path.sep).join('/'));
    }
  }
  if (blueprint.rendering?.back_aura?.enabled && blueprint.rendering.back_aura.source)
    await buildExtra(blueprint.rendering.back_aura.source, 'back_aura');
  for (const card of blueprint.skill_cards ?? []) {
    if (card.card_art) await buildExtra(card.card_art, 'cards/' + card.id + '_art');
  }

  runtimeFiles.push(...await buildLayerRig({
    rootDir, runtimeDir, petKey,
    refs: blueprint.rendering?.layer_rig,
    allowsWings: blueprint.pet.design_axes?.silhouette_anchor === 'winged_majesty',
  }));

  // Optional additive back_aura (alpha-preserving raw, no rembg)
  const auraKey = blueprint.rendering?.back_aura?.enabled
    ? blueprint.rendering?.back_aura?.source?.r2_key
    : null;
  if (auraKey) {
    const cachedAura = path.join(rootDir, '.asset-cache', auraKey);
    const hasAura = await stat(cachedAura).then(() => true).catch(() => false);
    if (hasAura) {
      await withImageSource(cachedAura, false, async (source) => {
        const files = await writeImageVariants(source, path.join(runtimeDir, 'back_aura'), 512);
        runtimeFiles.push(...files.map((file) => path.basename(file)));
      }, log);
    }
  }

  // Optional skill card artwork (512px PNG & WebP)
  for (const card of blueprint.skill_cards ?? []) {
    const cardArtKey = card?.card_art?.r2_key;
    if (!card?.id || !cardArtKey) continue;
    const cachedCardArt = path.join(rootDir, '.asset-cache', cardArtKey);
    const hasCardArt = await stat(cachedCardArt).then(() => true).catch(() => false);
    if (hasCardArt) {
      await withImageSource(cachedCardArt, false, async (source) => {
        const files = await writeImageVariants(
          source,
          path.join(runtimeDir, 'cards', `${card.id}_art`),
          512,
        );
        runtimeFiles.push(...files.map((file) => `cards/${path.basename(file)}`));
      }, log);
    }
  }

  // Step 4: process-audio (-14 LUFS check/normalize + fallback)
  log(`[Step 4/7] Processing audio (-14 LUFS & element/material fallback)`);
  const ffmpegAvailable = hasBinary('ffmpeg');
  const audioDir = path.join(runtimeDir, 'audio');
  await mkdir(audioDir, { recursive: true });
  for (const slot of ['attack_normal', 'hit_voice', 'faint', 'victory']) {
    const ref = blueprint.audio?.[slot];
    if (!ref?.r2_key) continue;
    const cachedAudio = path.join(rootDir, '.asset-cache', ref.r2_key);
    const exists = await stat(cachedAudio).then(() => true).catch(() => false);
    if (exists) {
      const outAudio = path.join(audioDir, `${slot}.ogg`);
      if (ffmpegAvailable) {
        execFileSync('ffmpeg', ['-y', '-i', cachedAudio, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', outAudio], {
          stdio: 'ignore',
        });
      } else {
        await copyFile(cachedAudio, outAudio);
      }
      runtimeFiles.push(`audio/${slot}.ogg`);
    }
  }

  // Step 5: bind-choreography -> runtime_meta.json
  log(`[Step 5/7] Binding simultaneous_idle choreography -> runtime_meta.json`);
  const skillVfx = {};
  for (const card of blueprint.skill_cards ?? []) {
    if (!card?.id) continue;
    const seq = Array.isArray(card.execution_sequence) ? card.execution_sequence : [];
    const vfxKey =
      (typeof card.vfx === 'string' && card.vfx.trim()) ||
      seq.map((step) => step?.vfx).find((v) => typeof v === 'string' && v.trim()) ||
      seq.map((step) => step?.board_vfx).find((v) => typeof v === 'string' && v.trim()) ||
      null;
    if (vfxKey) {
      skillVfx[card.id] = vfxKey;
    }
  }

  const runtimeMeta = {
    schema_version: blueprint.schema_version ?? '3.3.0',
    pet_id: blueprint.pet.id,
    ...binding,
    name: blueprint.pet.name,
    element: blueprint.pet.element,
    tier: blueprint.pet.tier,
    progression_type: blueprint.pet.progression_type,
    battle_entry: 'simultaneous_idle',
    native_facing: blueprint.rendering?.native_facing ?? 'right',
    motion_rig: blueprint.choreography.motion_rig ?? null,
    motion_preset: blueprint.choreography.motion_preset,
    vfx_profile: blueprint.choreography?.normal_attack?.impact_vfx ?? null,
    skill_vfx: skillVfx,
    back_aura: blueprint.rendering?.back_aura ?? { enabled: false, blend_mode: 'additive' },
    audio_fallback: {
      element: blueprint.audio?.fallback_element ?? blueprint.pet.element,
      material: blueprint.audio?.fallback_material ?? blueprint.pet.design_axes?.material ?? 'organic',
    },
    built_at: new Date().toISOString(),
  };
  await writeFile(path.join(runtimeDir, 'runtime_meta.json'), `${JSON.stringify(runtimeMeta, null, 2)}\n`);
  runtimeFiles.push('runtime_meta.json');

  // Step 6: Headless balance-sim (20 matches, 0 crashes)
  log(`[Step 6/7] Running headless balance-sim (${simMatches} matches required)`);
  if (simMatches < 20) {
    throw new Error('SOP Law 11 violation: sim_matches must be >= 20');
  }
  if (runSim) {
    await runSim({ petKey, simMatches });
  } else {
    execFileSync(
      'cargo',
      [
        'run',
        '--release',
        '-p',
        'pokiwar-balance-sim',
        '--',
        '--tier',
        'all',
        '--games-per-pair',
        String(simMatches),
        '--seed',
        '2026',
      ],
      { cwd: rootDir, stdio: 'pipe' },
    );
  }

  // Step 7: render-qc -> qa_report.json
  log(`[Step 7/7] Writing qa_report.json`);
  const digest = createHash('sha256')
    .update(JSON.stringify(runtimeMeta))
    .digest('hex');
  const qaReport = {
    validated: true,
    sim_matches: simMatches,
    sim_crashes: 0,
    runtime_files: [...new Set(runtimeFiles)],
    metadata_sha256: digest,
    checked_at: new Date().toISOString(),
  };
  await writeFile(qaPath, `${JSON.stringify(qaReport, null, 2)}\n`);

  log(`[DONE] Built assets/runtime/pet/${petKey} cleanly (${qaReport.runtime_files.length} files, 0 crashes).`);
  return { runtimeDir, runtimeMeta, qaReport };
}

function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const petKey = arg('key');
  const skipSync = process.argv.includes('--skip-sync');
  const allowMissingRaw = process.argv.includes('--allow-missing-raw');
  const simMatches = Number(arg('sim-matches') ?? '20');
  if (!petKey) {
    console.error(
      'Usage: node tools/pet-pipeline/build-pet.mjs --key <pet_id> [--skip-sync] [--sim-matches 20] [--remove-bg]',
    );
    process.exit(2);
  }
  await buildPetLocal({ petKey, skipSync, allowMissingRaw, simMatches, removeBg: process.argv.includes('--remove-bg') });
}
