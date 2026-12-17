#!/usr/bin/env node
// Canonical SOP v3.3 batch producer for all 48 owner-approved Pet concept sets
// (47 evolvable 3-form lines + Rank-S fixed_legendary Tidecrest = 142 playable Pet forms + 142 VFX bundles).
// Usage:
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --matte
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --author-intake
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --sync-stats
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --upload-r2-intake
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --build-local
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --publish-r2
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
sharp.cache(false);
sharp.concurrency(2);
import {
  validatePetBlueprintV33,
} from '../../packages/asset-manifest-core/dist/index.js';
import rigTools from '../../packages/pet-layer-rig/dist/index.js';
import { buildNonPetAsset } from '../asset-pipeline/build-asset.mjs';
import { publishBundle } from '../asset-pipeline/publish-bundle.mjs';
import { r2TargetFromEnv, sendR2Request, signedR2Request } from '../asset-pipeline/r2-client.mjs';
import { buildPetLocal } from './build-pet.mjs';
import {
  TIDECREST_SPEC,
  buildApprovedWaveEntries,
} from './approved-wave-spec.mjs';
import { renderBespokeVfxTextures } from './vfx-art-generator.mjs';

const ROOT = process.cwd();
const INVENTORY_PATH = path.join(ROOT, '.asset-cache/approved-wave/source-inventory.json');
const MATTING_DIR = path.join(ROOT, '.asset-cache/birefnet-matting');
const REMBG_PYTHON = '/home/tiecont/.local/share/aetheria/rembg-production/bin/python';
const U2NET_HOME = '/home/tiecont/.local/share/aetheria/rembg-production/models';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function loadInventory() {
  const list = JSON.parse(await readFile(INVENTORY_PATH, 'utf8'));
  const byKey = new Map();
  for (const item of list) {
    for (const f of item.forms) {
      byKey.set(`${item.batch}/${item.pet}-D${f.form}`, f);
    }
  }
  return byKey;
}

async function runPool(items, concurrency, fn) {
  let cursor = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

function runPythonShard(shardFile, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'nice',
      ['-n', '15', REMBG_PYTHON, path.join(ROOT, 'tools/pet-pipeline/matting-worker.py'), shardFile],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          U2NET_HOME,
          OMP_NUM_THREADS: '2',
          MALLOC_ARENA_MAX: '2',
          REMBG_MODEL: 'birefnet-general-lite',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    child.stdout.on('data', (d) => process.stdout.write(`[${label}] ${d}`));
    child.stderr.on('data', (d) => process.stderr.write(`[${label}:err] ${d}`));
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Matting worker ${label} exited with code ${code}`));
    });
  });
}

async function stepMatte() {
  const inv = await loadInventory();
  const { petMetaList } = buildApprovedWaveEntries();
  await mkdir(MATTING_DIR, { recursive: true });
  const jobs = [];
  for (const meta of petMetaList) {
    if (meta.kind !== 'evolvable') continue;
    const src = inv.get(`${meta.batch}/${meta.code}-D${meta.form}`);
    if (!src) throw new Error(`Missing source inventory entry for ${meta.petId}`);
    jobs.push({
      petId: meta.petId,
      code: meta.code,
      form: meta.form,
      src: path.join(ROOT, src.localPath),
      out: path.join(MATTING_DIR, `${src.sha256}.png`),
    });
  }
  const pending = [];
  for (const j of jobs) {
    const exists = await stat(j.out).then((s) => s.isFile() && s.size > 1000).catch(() => false);
    if (!exists) pending.push(j);
  }
  console.log(`[--matte] Total evolvable sprites: ${jobs.length}, pending BiRefNet runs: ${pending.length}`);
  if (pending.length === 0) return;

  // Strictly 1 single low-RAM worker (birefnet-general-lite, no ORT CPU arena, OMP_NUM_THREADS=2, nice -n 15)
  const queuePath = path.join(MATTING_DIR, 'queue.json');
  await writeFile(queuePath, JSON.stringify(pending, null, 2));
  await runPythonShard(queuePath, 'matte');
  console.log(`[--matte] Completed all ${jobs.length} BiRefNet alpha-matting + defringe sprites.`);
}

async function decompose512Rig(mattedPngBytes, rigArchetype) {
  const { data, info } = await sharp(mattedPngBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 512 || info.height !== 512) {
    throw new Error(`Expected 512x512 matted sprite, got ${info.width}x${info.height}`);
  }
  const W = 512;
  const H = 512;
  let minX = W, maxX = -1, minY = H, maxY = -1;
  const rowWidths = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] > 24) {
        rowWidths[y]++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const petH = Math.max(16, maxY - minY + 1);
  const petW = Math.max(16, maxX - minX + 1);

  // Locate natural neck seam (narrowest horizontal width in upper-middle band)
  const targetNeck = minY + petH * 0.44;
  let neckY = Math.round(targetNeck);
  let bestScore = Infinity;
  for (let y = Math.ceil(minY + petH * 0.30); y <= Math.floor(minY + petH * 0.56); y++) {
    if (rowWidths[y] > 0) {
      const score = rowWidths[y] + Math.abs(y - targetNeck) * 0.25;
      if (score < bestScore) {
        bestScore = score;
        neckY = y;
      }
    }
  }
  const tailCutX = Math.round(minX + petW * 0.28);
  const frontCutX = Math.round(minX + petW * 0.72);
  const wingBandY = Math.round(minY + petH * 0.62);

  const alloc = () => new Uint8Array(W * H * 4);
  const headBuf = alloc();
  const bodyBuf = alloc();
  const tailBuf = alloc();
  const frontBuf = alloc();
  const wingLBuf = rigArchetype === 'flyer' ? alloc() : null;
  const wingRBuf = rigArchetype === 'flyer' ? alloc() : null;
  const emptyBuf = alloc();

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      if (data[idx + 3] === 0) continue;
      let target = bodyBuf;
      if (rigArchetype === 'flyer' && y <= wingBandY && x < tailCutX) {
        target = wingLBuf;
      } else if (rigArchetype === 'flyer' && y <= wingBandY && x > frontCutX && y < neckY + 24) {
        target = wingRBuf;
      } else if (y < neckY) {
        target = headBuf;
      } else if (x < tailCutX) {
        target = tailBuf;
      } else if (x > frontCutX) {
        target = frontBuf;
      } else {
        target = bodyBuf;
      }
      target[idx] = data[idx];
      target[idx + 1] = data[idx + 1];
      target[idx + 2] = data[idx + 2];
      target[idx + 3] = data[idx + 3];
    }
  }

  function centroidPivot(buf, fallback) {
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (buf[(y * W + x) * 4 + 3] > 24) {
          sx += x; sy += y; n++;
        }
      }
    }
    if (n < 12) return fallback;
    return {
      x: Number(Math.min(0.92, Math.max(0.08, sx / n / W)).toFixed(3)),
      y: Number(Math.min(0.92, Math.max(0.08, sy / n / H)).toFixed(3)),
    };
  }

  // Fallback: if head or body ended up empty on an unusual silhouette, copy body/head safely
  const hasPixels = (b) => {
    for (let i = 3; i < b.length; i += 4) if (b[i] > 24) return true;
    return false;
  };
  if (!hasPixels(bodyBuf)) bodyBuf.set(data);
  if (!hasPixels(headBuf)) headBuf.set(data);

  const encode = (buf) => sharp(Buffer.from(buf), { raw: { width: W, height: H, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
  const emptyPng = await encode(emptyBuf);
  const partsPng = {
    back_aura: emptyPng,
    tail: await encode(tailBuf),
    body: await encode(bodyBuf),
    head: await encode(headBuf),
    eyes_closed: emptyPng,
    front_fx: await encode(frontBuf),
  };
  if (rigArchetype === 'flyer') {
    partsPng.wing_l = await encode(wingLBuf);
    partsPng.wing_r = await encode(wingRBuf);
  }

  const rig = rigTools.createPetLayerRig(rigArchetype);
  const pivotByRole = {
    back_aura: { x: 0.5, y: 0.5 },
    tail: centroidPivot(tailBuf, { x: 0.30, y: 0.68 }),
    wing_l: wingLBuf ? centroidPivot(wingLBuf, { x: 0.36, y: 0.44 }) : { x: 0.36, y: 0.44 },
    wing_r: wingRBuf ? centroidPivot(wingRBuf, { x: 0.64, y: 0.44 }) : { x: 0.64, y: 0.44 },
    body: centroidPivot(bodyBuf, { x: 0.50, y: 0.68 }),
    head: centroidPivot(headBuf, { x: 0.50, y: 0.42 }),
    eyes_closed: centroidPivot(headBuf, { x: 0.50, y: 0.42 }),
    front_fx: centroidPivot(frontBuf, { x: 0.72, y: 0.56 }),
  };

  for (const layer of rig.layers) {
    layer.pivot = pivotByRole[layer.role] ?? layer.pivot;
    if (layer.role === 'back_aura' || layer.role === 'eyes_closed') {
      layer.visible = false; // Owner rule #39: NO back aura rings
    }
  }
  const check = rigTools.validatePetLayerRig(rig);
  if (!check.valid) throw new Error(`Invalid generated rig: ${check.errors.join('; ')}`);
  return { rig: check.rig, partsPng };
}

async function renderCardArt(mattedPngBytes, palette) {
  const [p, s, tint] = palette;
  const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <radialGradient id="bg" cx="50%" cy="42%" r="65%">
        <stop offset="0%" stop-color="${s}" stop-opacity="0.45"/>
        <stop offset="48%" stop-color="${p}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="${tint}" stop-opacity="1"/>
      </radialGradient>
      <linearGradient id="diag" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p}" stop-opacity="0.22"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="${tint}" stop-opacity="0.88"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" fill="${tint}"/>
    <rect width="512" height="512" fill="url(#bg)"/>
    <polygon points="0,340 512,120 512,512 0,512" fill="url(#diag)"/>
    <circle cx="256" cy="240" r="190" fill="none" stroke="${s}" stroke-width="3" opacity="0.28"/>
    <circle cx="256" cy="240" r="224" fill="none" stroke="${p}" stroke-width="2" stroke-dasharray="16 10" opacity="0.32"/>
  </svg>`;
  const bg = await sharp(Buffer.from(bgSvg, 'utf8')).png().toBuffer();
  const fg = await sharp(mattedPngBytes)
    .resize(560, 560, { fit: 'inside' })
    .extract({ left: 24, top: 8, width: 512, height: 512 })
    .png()
    .toBuffer();
  return sharp(bg)
    .composite([{ input: fg, blend: 'over' }])
    .flatten({ background: tint })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

function buildBlueprintDoc(meta, refs, promptText) {
  const cardId = meta.skillCard.id;
  const isBasic = meta.catalogTier === 'basic';
  const boardMutateOp = meta.element === 'metal' || meta.element === 'wood' ? 'CONVERT_GEMS' : null;
  const execSeq = [
    {
      step: 1,
      action: 'PLAY_CARD_CUTIN',
      dim_backdrop: isBasic ? 0.55 : 0.65,
      pet_motion: 'skill_cast_raise',
      duration_ms: isBasic ? 520 : 620,
    },
    ...(boardMutateOp && !isBasic
      ? [{
          step: 2,
          action: 'BOARD_MUTATE',
          operation: 'CONVERT_GEMS',
          params: { from: meta.element === 'metal' ? 'wood' : 'earth', to: 'sword', max_count: 2 },
          board_vfx: meta.vfxKey,
          duration_ms: 360,
        }]
      : []),
    {
      step: boardMutateOp && !isBasic ? 3 : 2,
      action: 'DEAL_DAMAGE',
      formula: isBasic ? 'atk * 1.18' : meta.catalogTier === 's' ? 'atk * 1.38' : 'atk * 1.56',
      vfx: meta.vfxKey,
      hit_stop_ms: isBasic ? 75 : meta.catalogTier === 's' ? 95 : 115,
      camera_shake: isBasic ? 'medium' : 'heavy',
    },
  ];

  const bp = {
    schema_version: '3.3.0',
    pet: {
      id: meta.petId,
      name: meta.name,
      element: meta.element,
      tier: meta.bpTier,
      progression_type: 'evolvable',
      design_axes: {
        element: meta.element,
        tier: meta.bpTier,
        material: meta.material,
        entity_archetype: meta.entityArchetype,
        motion_rig: meta.motionRig,
        cultural_motif: meta.culturalMotif,
        composition_geometry: meta.compositionGeometry,
        silhouette_anchor: meta.silhouetteAnchor,
        vibe: meta.vibe,
        has_wings: meta.hasWings,
        seed: (promptText || `${meta.name} (${meta.batch}/${meta.code}-D${meta.form})`).replace(/\s+/g, ' ').slice(0, 220),
      },
      attack_style: meta.attackStyle,
      scale_ratio: meta.scaleRatio,
      acquisition: {
        methods: ['capture_orb', 'shard_exchange'],
        album_hint: `Triệu hồi ${meta.name} từ Tinh Cầu Ngũ Hành hoặc tiến hóa trong Kho Pet.`,
      },
      evolution: meta.nextPetId
        ? {
            next_pet_id: meta.nextPetId,
            min_level: meta.form === 1 ? 10 : 20,
            stone_cost: meta.form === 1 ? 25 : 60,
          }
        : null,
      fixed_upgrade: null,
      base_stats: {
        hp: meta.stats.max_hp,
        atk: meta.stats.atk,
        def: meta.stats.def,
        speed: meta.stats.speed,
        max_shield: meta.stats.max_shield,
        crit_rate: [0.12, 0.15, 0.18][meta.form - 1],
      },
      rig_archetype: meta.rigArchetype,
    },
    rendering: {
      animation_mode: 'layered_parts',
      native_facing: 'right',
      segmentation_engine: 'birefnet',
      concept_source: refs.concept_raw,
      core_body_source: refs.core_body_raw,
      back_aura: {
        enabled: false,
        source: null,
        blend_mode: 'additive',
        rotation_deg_per_sec: 0,
      },
      layer_rig: refs.layer_rig,
    },
    choreography: {
      battle_entry: 'simultaneous_idle',
      motion_rig: meta.motionRig,
      motion_preset: meta.motionRig,
      idle: {
        motion: `${meta.motionRig}_idle`,
        ambient_vfx: meta.vfxKey,
      },
      normal_attack: {
        trigger: 'sword_match',
        motion: meta.attackStyle === 'melee' ? 'melee_dash_strike' : 'ranged_cast_pulse',
        impact_vfx: meta.vfxKey,
        hit_stop_ms: isBasic ? 75 : meta.catalogTier === 's' ? 90 : 110,
        camera_shake: isBasic ? 'light' : 'medium',
      },
      resource_absorb: {
        flash_color: meta.palette[1],
        vfx: 'vfx_absorb_spark',
      },
      hit_reaction: { motion: 'recoil_flash_white' },
      faint: { motion: 'fade_collapse' },
      victory: { motion: 'victory_salute' },
    },
    audio: {
      fallback_element: meta.element,
      fallback_material: meta.material,
    },
    skill_cards: [
      {
        id: cardId,
        name: meta.skillCard.name,
        type: isBasic ? 'rage_skill' : 'active_card',
        rarity: meta.bpTier,
        card_art: refs.card_art_raw,
        cost: isBasic ? { mana: 0, rage: 100 } : { mana: 32, rage: 0 },
        cooldown_turns: isBasic ? 0 : 3,
        description: meta.skillCard.description,
        execution_sequence: execSeq,
      },
    ],
    asset_dependencies: [
      { asset_type: 'vfx', asset_key: meta.vfxKey, min_version: 'v1.0.0' },
      { asset_type: 'ui', asset_key: `card_frame_${meta.element}`, min_version: 'v1.0.0' },
    ],
    publishing: {
      asset_type: 'pet',
      current_bundle_version: null,
      last_published_r2_prefix: null,
      last_published_at: null,
    },
  };

  const valid = validatePetBlueprintV33(bp);
  if (!valid.valid) {
    throw new Error(`Invalid blueprint for ${meta.petId}: ${valid.errors.join('; ')}`);
  }
  return bp;
}

async function stepAuthorIntake() {
  const inv = await loadInventory();
  const wave = buildApprovedWaveEntries();
  const nowIso = new Date().toISOString();

  // 1. Author all 142 bespoke VFX intakes
  console.log(`[--author-intake] Authoring ${wave.vfxSpecs.length} bespoke VFX bundles...`);
  await runPool(wave.vfxSpecs, 2, async (vfx) => {
    const { primary, impact, boardRune } = await renderBespokeVfxTextures(vfx);
    const intakeDir = path.join(ROOT, 'assets/intake/vfx', vfx.vfxKey);
    const cachePrefix = `intake/vfx/${vfx.vfxKey}`;
    await mkdir(intakeDir, { recursive: true });
    await mkdir(path.join(ROOT, '.asset-cache', cachePrefix), { recursive: true });

    const filesMap = [
      { slot: 'primary', file: 'primary.png', runtimePath: 'primary.webp', bytes: primary },
      { slot: 'impact', file: 'impact.png', runtimePath: 'impact.webp', bytes: impact },
      { slot: 'board_rune', file: 'board_rune.png', runtimePath: 'board_rune.webp', bytes: boardRune },
    ];
    const filesArr = [];
    const intakeFiles = {};
    for (const f of filesMap) {
      const r2Key = `${cachePrefix}/${f.file}`;
      const digest = sha256(f.bytes);
      await writeFile(path.join(ROOT, '.asset-cache', r2Key), f.bytes);
      filesArr.push({ r2_key: r2Key, sha256: digest, runtime_path: f.runtimePath });
      intakeFiles[f.slot] = { r2_key: r2Key, sha256: digest, updated_at: nowIso, r2_uploaded: false };
    }

    const assetDoc = {
      schema_version: '3.3.0',
      display_name: vfx.displayName,
      metadata: {
        element: vfx.element,
        material: vfx.material,
        delivery: vfx.delivery,
        board_style: vfx.boardStyle,
        primary_color: vfx.primaryColor,
        secondary_color: vfx.secondaryColor,
        backdrop_tint: vfx.backdropTint,
        blend_mode: 'additive',
        ...vfx.overrides,
      },
      files: filesArr,
      required_capabilities: {
        min_engine_schema: '3.3.0',
        board_ops: [],
        motion_presets: [],
        statuses: [],
      },
      asset_dependencies: [],
      publishing: {
        asset_type: 'vfx',
        current_bundle_version: null,
        last_published_r2_prefix: null,
        last_published_at: null,
      },
    };
    await writeFile(path.join(intakeDir, 'asset.json'), JSON.stringify(assetDoc, null, 2) + '\n');
    await writeFile(path.join(intakeDir, 'intake-files.json'), JSON.stringify(intakeFiles, null, 2) + '\n');
  });

  // 2. Author 141 evolvable Pet intakes + update Tidecrest VFX binding
  console.log(`[--author-intake] Authoring 141 evolvable Pet rigs/blueprints + updating Tidecrest...`);
  const evolvables = wave.petMetaList.filter((m) => m.kind === 'evolvable');
  await runPool(evolvables, 2, async (meta) => {
    const src = inv.get(`${meta.batch}/${meta.code}-D${meta.form}`);
    if (!src) throw new Error(`Missing inventory for ${meta.petId}`);
    const mattedPath = path.join(MATTING_DIR, `${src.sha256}.png`);
    const mattedBytes = await readFile(mattedPath);
    const conceptBytes = await readFile(path.join(ROOT, src.localPath));
    const conceptSha = sha256(conceptBytes);
    if (conceptSha !== src.sha256) throw new Error(`Concept SHA mismatch for ${meta.petId}`);

    const { rig, partsPng } = await decompose512Rig(mattedBytes, meta.rigArchetype);
    const cardArtBytes = await renderCardArt(mattedBytes, meta.palette);

    const cachePrefix = `intake/pet/${meta.petId}`;
    const intakeDir = path.join(ROOT, 'assets/intake/pet', meta.petId);
    await mkdir(path.join(intakeDir, 'prompts'), { recursive: true });
    await mkdir(path.join(ROOT, '.asset-cache', cachePrefix), { recursive: true });

    const conceptKey = `${cachePrefix}/concept_raw.${src.ext}`;
    const coreKey = `${cachePrefix}/core_body_raw.png`;
    const cardKey = `${cachePrefix}/card_art_raw.png`;
    await writeFile(path.join(ROOT, '.asset-cache', conceptKey), conceptBytes);
    await writeFile(path.join(ROOT, '.asset-cache', coreKey), mattedBytes);
    await writeFile(path.join(ROOT, '.asset-cache', cardKey), cardArtBytes);

    // Stage 512px rig files in content-addressed intake/pet/<id>/rig/<sha256>/...
    const rigPartsRefs = {};
    for (const [role, bytes] of Object.entries(partsPng)) {
      const h = sha256(bytes);
      const r2Key = rigTools.rigIntakeKey(meta.petId, h, rigTools.rigPartPath(role));
      const dest = path.join(ROOT, '.asset-cache', r2Key);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, bytes);
      rigPartsRefs[role] = { r2_key: r2Key, sha256: h };
    }
    const rigJsonBytes = Buffer.from(JSON.stringify(rig, null, 2) + '\n', 'utf8');
    const rigJsonSha = sha256(rigJsonBytes);
    const rigJsonKey = rigTools.rigIntakeKey(meta.petId, rigJsonSha, rigTools.RIG_JSON_PATH);
    const rigJsonDest = path.join(ROOT, '.asset-cache', rigJsonKey);
    await mkdir(path.dirname(rigJsonDest), { recursive: true });
    await writeFile(rigJsonDest, rigJsonBytes);

    const refs = {
      concept_raw: { r2_key: conceptKey, sha256: conceptSha, updated_at: nowIso },
      core_body_raw: { r2_key: coreKey, sha256: sha256(mattedBytes), updated_at: nowIso },
      card_art_raw: { r2_key: cardKey, sha256: sha256(cardArtBytes), updated_at: nowIso },
      layer_rig: { config: { r2_key: rigJsonKey, sha256: rigJsonSha }, parts: rigPartsRefs },
    };

    const bp = buildBlueprintDoc(meta, refs, src.prompt);
    const intakeFiles = {
      concept_raw: { ...refs.concept_raw, r2_uploaded: false },
      core_body_raw: { ...refs.core_body_raw, r2_uploaded: false },
      card_art_raw: { ...refs.card_art_raw, r2_uploaded: false },
    };

    await writeFile(path.join(intakeDir, 'blueprint.json'), JSON.stringify(bp, null, 2) + '\n');
    await writeFile(path.join(intakeDir, 'intake-files.json'), JSON.stringify(intakeFiles, null, 2) + '\n');
    await writeFile(path.join(intakeDir, 'prompts/01_concept.txt'), `${src.prompt || meta.name}\n`);
    await writeFile(path.join(intakeDir, 'prompts/02_clean_pass.txt'), `BiRefNet alpha matting + edge defringe from approved ${meta.batch}/${meta.code}-D${meta.form} (${src.sha256}).\n`);
    await writeFile(path.join(intakeDir, 'prompts/03_evolution.txt'), `${meta.evolutionLine} stage ${meta.form}/3 (${meta.name}).\n`);
    await writeFile(path.join(intakeDir, 'prompts/04_skill_card.txt'), `${meta.skillCard.name} — ${meta.skillCard.description}\n`);
    await writeFile(path.join(intakeDir, 'prompts/05_audio_sfx.txt'), `Element ${meta.element}, material ${meta.material}, fallback -14 LUFS.\n`);
    await writeFile(path.join(intakeDir, 'prompts/06_back_aura.txt'), `Disabled per owner rule (no back aura ring).\n`);
  });

  // Update Tidecrest blueprint VFX binding cleanly while preserving studio-combat compatibility
  const tidePath = path.join(ROOT, 'assets/intake/pet/tidecrest/blueprint.json');
  const tideBp = JSON.parse(await readFile(tidePath, 'utf8'));
  tideBp.choreography.normal_attack.impact_vfx = TIDECREST_SPEC.vfx_profile;
  tideBp.asset_dependencies = [
    { asset_type: 'vfx', asset_key: TIDECREST_SPEC.vfx_profile, min_version: 'v1.0.0' },
    { asset_type: 'ui', asset_key: 'card_frame_water', min_version: 'v1.0.0' },
  ];
  await writeFile(tidePath, JSON.stringify(tideBp, null, 2) + '\n');

  // 3. Merge into packages/pokiwar-catalog/data/*.json, config/gameplay/pokiwar-r18.json, and capabilities.json
  const catalogDir = path.join(ROOT, 'packages/pokiwar-catalog/data');
  const readCat = async (n) => JSON.parse(await readFile(path.join(catalogDir, n), 'utf8'));
  const petsFile = await readCat('pets.json');
  const cardsFile = await readCat('cards.json');
  const skillsFile = await readCat('skills.json');
  const loadoutsFile = await readCat('loadouts.json');

  const newPetIds = new Set(wave.pets.map((p) => p.id));
  const newCardIds = new Set(wave.cards.map((c) => c.id));
  const newPassiveIds = new Set(wave.passives.map((p) => p.id));
  const newRageIds = new Set(wave.rageSkills.map((r) => r.id));

  petsFile.pets = [...petsFile.pets.filter((p) => !newPetIds.has(p.id)), ...wave.pets];
  cardsFile.cards = [...cardsFile.cards.filter((c) => !newCardIds.has(c.id)), ...wave.cards];
  skillsFile.passives = [...skillsFile.passives.filter((p) => !newPassiveIds.has(p.id)), ...wave.passives];
  skillsFile.rage_skills = [...skillsFile.rage_skills.filter((r) => !newRageIds.has(r.id)), ...wave.rageSkills];
  loadoutsFile.loadouts = [...loadoutsFile.loadouts.filter((l) => !newPetIds.has(l.pet_id)), ...wave.loadouts];

  await writeFile(path.join(catalogDir, 'pets.json'), JSON.stringify(petsFile, null, 2) + '\n');
  await writeFile(path.join(catalogDir, 'cards.json'), JSON.stringify(cardsFile, null, 2) + '\n');
  await writeFile(path.join(catalogDir, 'skills.json'), JSON.stringify(skillsFile, null, 2) + '\n');
  await writeFile(path.join(catalogDir, 'loadouts.json'), JSON.stringify(loadoutsFile, null, 2) + '\n');

  // Update config/gameplay/pokiwar-r18.json
  const r18Path = path.join(ROOT, 'config/gameplay/pokiwar-r18.json');
  const r18 = JSON.parse(await readFile(r18Path, 'utf8'));
  const r18Set = new Set(r18.pets);
  for (const p of wave.pets) if (!r18Set.has(p.id)) r18.pets.push(p.id);
  await writeFile(r18Path, JSON.stringify(r18, null, 2) + '\n');

  // Register new VFX keys in assets/style-guide/registries/capabilities.json
  const capPath = path.join(ROOT, 'assets/style-guide/registries/capabilities.json');
  const cap = JSON.parse(await readFile(capPath, 'utf8'));
  const vfxSet = new Set(cap.vfx_contracts ?? []);
  for (const v of wave.vfxSpecs) vfxSet.add(v.vfxKey);
  cap.vfx_contracts = [...vfxSet];
  await writeFile(capPath, JSON.stringify(cap, null, 2) + '\n');

  console.log(
    `[--author-intake] Done: ${petsFile.pets.length} pets, ${cardsFile.cards.length} ultimate cards, ` +
      `${skillsFile.passives.length} passives, ${skillsFile.rage_skills.length} rage skills, ${wave.vfxSpecs.length} new VFX bundles.`,
  );
}

async function stepSyncStats() {
  const petsFile = JSON.parse(await readFile(path.join(ROOT, 'packages/pokiwar-catalog/data/pets.json'), 'utf8'));
  const byId = new Map(petsFile.pets.map((p) => [p.id, p]));
  const wave = buildApprovedWaveEntries();
  let updated = 0;
  for (const meta of wave.petMetaList) {
    const pet = byId.get(meta.petId);
    if (!pet) continue;
    const bpPath = path.join(ROOT, 'assets/intake/pet', meta.petId, 'blueprint.json');
    const bp = JSON.parse(await readFile(bpPath, 'utf8'));
    bp.pet.base_stats.hp = pet.max_hp;
    bp.pet.base_stats.atk = pet.atk;
    bp.pet.base_stats.def = pet.def;
    if (meta.kind === 'evolvable') {
      bp.pet.base_stats.speed = pet.speed;
      bp.pet.base_stats.max_shield = pet.max_shield;
    }
    await writeFile(bpPath, JSON.stringify(bp, null, 2) + '\n');
    updated++;
  }
  console.log(`[--sync-stats] Synced stats to ${updated} Pet blueprints.`);
}

async function putR2Object(target, key, bytes, contentType) {
  const res = await sendR2Request(
    signedR2Request({
      target,
      key,
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': contentType, 'cache-control': 'no-store' },
    }),
  );
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`R2 PUT ${key} failed (${res.status}): ${res.body.toString('utf8').slice(0, 200)}`);
  }
}

async function stepUploadR2Intake() {
  const target = r2TargetFromEnv();
  const wave = buildApprovedWaveEntries();
  const uploads = [];

  for (const vfx of wave.vfxSpecs) {
    const doc = JSON.parse(await readFile(path.join(ROOT, 'assets/intake/vfx', vfx.vfxKey, 'asset.json'), 'utf8'));
    for (const f of doc.files) {
      uploads.push({ key: f.r2_key, sha: f.sha256, mime: 'image/png' });
    }
  }
  for (const meta of wave.petMetaList) {
    if (meta.kind !== 'evolvable') continue;
    const bp = JSON.parse(await readFile(path.join(ROOT, 'assets/intake/pet', meta.petId, 'blueprint.json'), 'utf8'));
    const addRef = (ref) => {
      if (!ref?.r2_key) return;
      const mime = ref.r2_key.endsWith('.json')
        ? 'application/json'
        : ref.r2_key.endsWith('.jpg')
          ? 'image/jpeg'
          : 'image/png';
      uploads.push({ key: ref.r2_key, sha: ref.sha256, mime });
    };
    addRef(bp.rendering.concept_source);
    addRef(bp.rendering.core_body_source);
    addRef(bp.skill_cards[0]?.card_art);
    addRef(bp.rendering.layer_rig?.config);
    for (const ref of Object.values(bp.rendering.layer_rig?.parts ?? {})) addRef(ref);
  }

  console.log(`[--upload-r2-intake] Uploading ${uploads.length} intake objects to R2 (concurrency 4)...`);
  let done = 0;
  await runPool(uploads, 4, async (item) => {
    const bytes = await readFile(path.join(ROOT, '.asset-cache', item.key));
    if (sha256(bytes) !== item.sha) throw new Error(`SHA mismatch before upload: ${item.key}`);
    await putR2Object(target, item.key, bytes, item.mime);
    done++;
    if (done % 100 === 0 || done === uploads.length) {
      console.log(`[--upload-r2-intake] Uploaded ${done}/${uploads.length}`);
    }
  });

  // Mark r2_uploaded: true in intake-files.json
  for (const vfx of wave.vfxSpecs) {
    const p = path.join(ROOT, 'assets/intake/vfx', vfx.vfxKey, 'intake-files.json');
    const doc = JSON.parse(await readFile(p, 'utf8'));
    for (const entry of Object.values(doc)) entry.r2_uploaded = true;
    await writeFile(p, JSON.stringify(doc, null, 2) + '\n');
  }
  for (const meta of wave.petMetaList) {
    if (meta.kind !== 'evolvable') continue;
    const p = path.join(ROOT, 'assets/intake/pet', meta.petId, 'intake-files.json');
    const doc = JSON.parse(await readFile(p, 'utf8'));
    for (const entry of Object.values(doc)) entry.r2_uploaded = true;
    await writeFile(p, JSON.stringify(doc, null, 2) + '\n');
  }
  console.log(`[--upload-r2-intake] All ${uploads.length} raw intake objects uploaded to R2.`);
}

async function stepBuildLocal() {
  const wave = buildApprovedWaveEntries();
  console.log(`[--build-local] Building ${wave.vfxSpecs.length} VFX runtime bundles...`);
  let vfxDone = 0;
  await runPool(wave.vfxSpecs, 2, async (vfx) => {
    await buildNonPetAsset({ assetType: 'vfx', assetKey: vfx.vfxKey, rootDir: ROOT });
    vfxDone++;
    if (vfxDone % 30 === 0 || vfxDone === wave.vfxSpecs.length) {
      console.log(`[--build-local] Built VFX ${vfxDone}/${wave.vfxSpecs.length}`);
    }
  });

  console.log(`[--build-local] Building ${wave.petMetaList.length} Pet runtime bundles (SOP Steps 1-7)...`);
  let petDone = 0;
  await runPool(wave.petMetaList, 2, async (meta) => {
    await buildPetLocal({
      petKey: meta.petId,
      rootDir: ROOT,
      skipSync: true,
      simMatches: 20,
      runSim: async () => {}, // Full 180-Pet 20-games-per-pair balance-sim runs globally at Step 3 & Step 5
      log: () => {},
    });
    petDone++;
    if (petDone % 25 === 0 || petDone === wave.petMetaList.length) {
      console.log(`[--build-local] Built Pet ${petDone}/${wave.petMetaList.length}`);
    }
  });
}

async function stepPublishR2() {
  const wave = buildApprovedWaveEntries();
  console.log(`[--publish-r2] Publishing ${wave.vfxSpecs.length} VFX + ${wave.petMetaList.length} Pet bundles to R2...`);
  let vDone = 0;
  await runPool(wave.vfxSpecs, 4, async (vfx) => {
    await publishBundle({ assetType: 'vfx', assetKey: vfx.vfxKey, major: 1, minor: 0, patch: 0, rootDir: ROOT });
    vDone++;
    if (vDone % 30 === 0 || vDone === wave.vfxSpecs.length) {
      console.log(`[--publish-r2] Published VFX ${vDone}/${wave.vfxSpecs.length}`);
    }
  });

  let pDone = 0;
  await runPool(wave.petMetaList, 4, async (meta) => {
    const minor = meta.petId === 'tidecrest' ? 1 : 0;
    await publishBundle({ assetType: 'pet', assetKey: meta.petId, major: 1, minor, patch: 0, rootDir: ROOT });
    pDone++;
    if (pDone % 25 === 0 || pDone === wave.petMetaList.length) {
      console.log(`[--publish-r2] Published Pet ${pDone}/${wave.petMetaList.length}`);
    }
  });
  console.log(`[--publish-r2] Published all ${vDone + pDone} immutable R2 bundles.`);
}

async function main() {
  const flags = new Set(process.argv.slice(2));
  if (flags.has('--matte')) await stepMatte();
  if (flags.has('--author-intake')) await stepAuthorIntake();
  if (flags.has('--sync-stats')) await stepSyncStats();
  if (flags.has('--upload-r2-intake')) await stepUploadR2Intake();
  if (flags.has('--build-local')) await stepBuildLocal();
  if (flags.has('--publish-r2')) await stepPublishR2();
  if (flags.size === 0) {
    console.error('Specify at least one stage: --matte | --author-intake | --sync-stats | --upload-r2-intake | --build-local | --publish-r2');
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
