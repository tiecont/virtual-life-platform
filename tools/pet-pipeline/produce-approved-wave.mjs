#!/usr/bin/env node
// Canonical SOP v3.4 batch producer for all 64 owner-approved 3-form Pet lines
// (64 lines × 3 forms = 192 playable Pet forms across Ranks D/C/B/A/S, 0 single-form lines).
// Usage:
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --matte
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --author-missing-12
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --migrate-catalog-192
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --upgrade-blueprints-v34
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --build-missing-12
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --upload-r2-missing-12
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --publish-r2-missing-12
//   node --env-file=.env tools/pet-pipeline/produce-approved-wave.mjs --release-local-12
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
sharp.cache(false);
sharp.concurrency(2);
import {
  isSPlusRank,
  validatePetBlueprintV33,
  validatePetBlueprintV34,
} from '../../packages/asset-manifest-core/dist/index.js';
import {
  RANK_PROFILES,
  isSubSRank,
} from '../../packages/pokiwar-catalog/dist/index.js';
import rigTools from '../../packages/pet-layer-rig/dist/index.js';
import { buildNonPetAsset } from '../asset-pipeline/build-asset.mjs';
import { publishBundle } from '../asset-pipeline/publish-bundle.mjs';
import { r2TargetFromEnv, sendR2Request, signedR2Request } from '../asset-pipeline/r2-client.mjs';
import { releasePublishedBundles } from '../asset-pipeline/release-published-bundles.mjs';
import { buildPetLocal } from './build-pet.mjs';
import {
  LINE_CANONICAL_RANKS,
  MISSING_12_SPECS,
  TIDECREST_SPEC,
  buildApprovedWaveEntries,
  buildMissing12VfxSpecs,
} from './approved-wave-spec.mjs';
import { renderBespokeVfxTextures } from './vfx-art-generator.mjs';

const ROOT = process.cwd();
const INVENTORY_PATH = path.join(ROOT, '.asset-cache/approved-wave/source-inventory.json');
const MATTING_DIR = path.join(ROOT, '.asset-cache/birefnet-matting');
const REMBG_PYTHON = '/home/tiecont/.local/share/aetheria/rembg-production/bin/python';
const U2NET_HOME = '/home/tiecont/.local/share/aetheria/rembg-production/models';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const ROLE_TILT = {
  vanguard:   { hp: 0.78, atk: 0.35, def: 0.80, speed: 0.32, shield: 0.82 },
  warden:     { hp: 0.72, atk: 0.30, def: 0.78, speed: 0.42, shield: 0.85 },
  juggernaut: { hp: 0.84, atk: 0.58, def: 0.72, speed: 0.25, shield: 0.70 },
  striker:    { hp: 0.40, atk: 0.84, def: 0.38, speed: 0.68, shield: 0.36 },
  assassin:   { hp: 0.28, atk: 0.80, def: 0.28, speed: 0.86, shield: 0.30 },
  arcanist:   { hp: 0.45, atk: 0.68, def: 0.44, speed: 0.56, shield: 0.54 },
  controller: { hp: 0.58, atk: 0.48, def: 0.62, speed: 0.60, shield: 0.64 },
  vampiric:   { hp: 0.64, atk: 0.64, def: 0.48, speed: 0.52, shield: 0.44 },
};

const OLD_TIER_RANGES = {
  1: { hp: [1150, 1280], atk: [56, 66], def: [34, 41], speed: [96, 109], shield: [390, 455] },
  2: { hp: [1370, 1600], atk: [68, 79], def: [38, 50], speed: [102, 115], shield: [460, 540] },
  3: { hp: [1670, 1960], atk: [82, 96], def: [48, 60], speed: [108, 121], shield: [540, 620] },
};

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function rebandPetStats(pet, rank, form) {
  const band = RANK_PROFILES[rank].statBands[form];
  const roleTilt = ROLE_TILT[pet.combat_role] ?? ROLE_TILT.striker;
  const oldRef = OLD_TIER_RANGES[form];
  const h = fnv1a(pet.evolution_line);
  const jitter = ((h % 9) - 4) * 0.012; // -0.048 .. +0.048

  const calc = (statKey, petVal) => {
    const [bMin, bMax] = band[statKey];
    const [oMin, oMax] = oldRef[statKey];
    const oldNorm = clamp((petVal - oMin) / Math.max(1, oMax - oMin), 0, 1);
    const t = clamp(roleTilt[statKey] * 0.68 + oldNorm * 0.32 + jitter, 0.06, 0.94);
    return Math.round(bMin + t * (bMax - bMin));
  };

  return {
    max_hp: calc('hp', pet.max_hp),
    atk: calc('atk', pet.atk),
    def: calc('def', pet.def),
    speed: calc('speed', pet.speed),
    max_shield: calc('shield', pet.max_shield),
  };
}

function deriveFormSecondaryStats(d3Pet, form) {
  const blend = (val, base) => {
    if (typeof val !== 'number') return base;
    const factor = form === 1 ? 0.62 : 0.82;
    return Math.round(base + (val - base) * factor);
  };
  return {
    combat_role: d3Pet.combat_role ?? 'striker',
    normal_atk_pm: blend(d3Pet.normal_atk_pm, 1000),
    elemental_atk_pm: blend(d3Pet.elemental_atk_pm, 1000),
    skill_power_pm: blend(d3Pet.skill_power_pm, 1000),
    def_efficiency_pm: blend(d3Pet.def_efficiency_pm, 1000),
    armor_pierce_pm: blend(d3Pet.armor_pierce_pm, 110),
    crit_rate_pm: blend(d3Pet.crit_rate_pm, 115),
    crit_dmg_pm: blend(d3Pet.crit_dmg_pm, 1500),
    crit_resist_pm: blend(d3Pet.crit_resist_pm, 60),
    lifesteal_pm: blend(d3Pet.lifesteal_pm, 40),
    heal_shield_pm: blend(d3Pet.heal_shield_pm, 1000),
    thorns_pm: blend(d3Pet.thorns_pm, 45),
    mana_efficiency_pm: blend(d3Pet.mana_efficiency_pm, 1000),
    rage_efficiency_pm: blend(d3Pet.rage_efficiency_pm, 1000),
    board_yield_pm: blend(d3Pet.board_yield_pm, 1000),
  };
}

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
    if (meta.kind === 'missing_12') {
      jobs.push({
        petId: meta.petId,
        code: meta.code,
        form: meta.form,
        src: path.join(ROOT, meta.localPath),
        out: path.join(MATTING_DIR, `${meta.sha256}.png`),
      });
      continue;
    }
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
  console.log(`[--matte] Total sprites: ${jobs.length}, pending BiRefNet runs: ${pending.length}`);
  if (pending.length === 0) return;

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
      layer.visible = false;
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

function buildMissing12BlueprintV34(spec, refs) {
  const isS = isSPlusRank(spec.rank);
  const skillCards = isS && spec.ultimateCard
    ? [
        {
          type: 'ultimate',
          rarity: spec.rank,
          ...spec.ultimateCard,
          execution_sequence: [{ step: 1, action: 'PLAY_CARD_CUTIN' }],
        },
      ]
    : [
        {
          id: spec.rage.id,
          name: spec.rage.name,
          type: 'rage_skill',
          rarity: spec.rank,
          card_art: refs.card_art_raw,
          cost: { mana: 0, rage: spec.rage.rage_cost },
          cooldown_turns: 0,
          description: spec.rage.description,
          execution_sequence: [
            {
              step: 1,
              action: 'PLAY_CARD_CUTIN',
              dim_backdrop: spec.form === 1 ? 0.35 : 0.45,
              pet_motion: 'skill_cast_raise',
              duration_ms: 480,
            },
            {
              step: 2,
              action: 'DEAL_DAMAGE',
              formula: spec.form === 1 ? 'atk * 1.18' : 'atk * 1.32',
              vfx: spec.vfxKey,
              hit_stop_ms: spec.form === 1 ? 60 : 75,
              camera_shake: spec.form === 1 ? 'light' : 'medium',
            },
          ],
        },
      ];

  const bp = {
    schema_version: '3.4.0',
    pet: {
      id: spec.petId,
      name: spec.name,
      element: spec.element,
      rank: spec.rank,
      form: spec.form,
      tier: spec.rank,
      ...(spec.studioKey ? { studio_key: spec.studioKey } : {}),
      progression_type: 'evolvable',
      design_axes: {
        element: spec.element,
        rank: spec.rank,
        form: spec.form,
        tier: spec.rank,
        material: spec.material,
        entity_archetype: spec.entityArchetype,
        motion_rig: spec.motionRig,
        cultural_motif: spec.culturalMotif,
        composition_geometry: spec.compositionGeometry,
        silhouette_anchor: spec.silhouetteAnchor,
        vibe: spec.vibe,
        has_wings: spec.hasWings,
        seed: spec.seed,
      },
      attack_style: spec.attackStyle,
      scale_ratio: spec.scaleRatio,
      acquisition: {
        methods: ['campaign_milestone', 'capture_orb', 'shard_exchange'],
        album_hint: `Triệu hồi ${spec.name} (Hạng ${spec.rank}, Dạng ${spec.form}) qua Chiến Dịch Pokiwar hoặc Tinh Cầu Ngũ Hành.`,
      },
      evolution: spec.nextPetId
        ? {
            next_pet_id: spec.nextPetId,
            min_level: spec.form === 1 ? 10 : 20,
            stone_cost: spec.form === 1 ? 25 : 60,
          }
        : null,
      fixed_upgrade: null,
      base_stats: {
        hp: spec.stats.max_hp,
        atk: spec.stats.atk,
        def: spec.stats.def,
        speed: spec.stats.speed,
        max_shield: spec.stats.max_shield,
        crit_rate: [0.12, 0.15, 0.18][spec.form - 1],
      },
      rig_archetype: spec.rigArchetype,
    },
    rendering: {
      animation_mode: 'layered_parts',
      native_facing: spec.nativeFacing,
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
      motion_rig: spec.motionRig,
      motion_preset: spec.motionRig,
      idle: {
        motion: `${spec.motionRig}_idle`,
        ambient_vfx: spec.vfxKey,
      },
      normal_attack: {
        trigger: 'sword_match',
        motion: spec.attackStyle === 'melee' ? 'melee_dash_strike' : 'ranged_cast_pulse',
        impact_vfx: spec.vfxKey,
        hit_stop_ms: spec.form === 1 ? 65 : 80,
        camera_shake: spec.form === 1 ? 'light' : 'medium',
      },
      resource_absorb: {
        flash_color: spec.palette[1],
        vfx: 'vfx_absorb_spark',
      },
      hit_reaction: { motion: 'recoil_flash_white' },
      faint: { motion: 'fade_collapse' },
      victory: { motion: 'victory_salute' },
    },
    audio: {
      fallback_element: spec.element,
      fallback_material: spec.material,
    },
    skill_cards: skillCards,
    asset_dependencies: [
      { asset_type: 'vfx', asset_key: spec.vfxKey, min_version: 'v1.0.0' },
      { asset_type: 'ui', asset_key: `card_frame_${spec.element}`, min_version: 'v1.0.0' },
    ],
    publishing: {
      asset_type: 'pet',
      current_bundle_version: null,
      last_published_r2_prefix: null,
      last_published_at: null,
    },
  };

  const valid = validatePetBlueprintV34(bp);
  if (!valid.valid) {
    throw new Error(`Invalid v3.4 blueprint for ${spec.petId}: ${valid.errors.join('; ')}`);
  }
  return bp;
}

async function stepAuthorMissing12() {
  const nowIso = new Date().toISOString();
  const vfxSpecs = buildMissing12VfxSpecs();

  console.log(`[--author-missing-12] Authoring ${vfxSpecs.length} bespoke VFX intakes (JSON-only in Git)...`);
  await runPool(vfxSpecs, 2, async (vfx) => {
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

  // Register the 12 new VFX contracts in capabilities.json and bump engine_schema_version to 3.4.0
  const capPath = path.join(ROOT, 'assets/style-guide/registries/capabilities.json');
  const cap = JSON.parse(await readFile(capPath, 'utf8'));
  cap.schema_version = '3.4.0';
  cap.engine_schema_version = '3.4.0';
  const vfxSet = new Set(cap.vfx_contracts ?? []);
  for (const v of vfxSpecs) vfxSet.add(v.vfxKey);
  cap.vfx_contracts = [...vfxSet];
  await writeFile(capPath, JSON.stringify(cap, null, 2) + '\n');

  console.log(`[--author-missing-12] Authoring ${MISSING_12_SPECS.length} Pet intakes & 512px rigs...`);
  await runPool(MISSING_12_SPECS, 2, async (spec) => {
    const mattedPath = path.join(MATTING_DIR, `${spec.sha256}.png`);
    const mattedBytes = await readFile(mattedPath);
    const conceptBytes = await readFile(path.join(ROOT, spec.localPath));
    const conceptSha = sha256(conceptBytes);
    if (conceptSha !== spec.sha256) {
      throw new Error(`Concept SHA mismatch for ${spec.petId}: expected ${spec.sha256}, got ${conceptSha}`);
    }

    const { rig, partsPng } = await decompose512Rig(mattedBytes, spec.rigArchetype);
    const cardArtBytes = await renderCardArt(mattedBytes, spec.palette);

    const cachePrefix = `intake/pet/${spec.petId}`;
    const intakeDir = path.join(ROOT, 'assets/intake/pet', spec.petId);
    await mkdir(path.join(intakeDir, 'prompts'), { recursive: true });
    await mkdir(path.join(ROOT, '.asset-cache', cachePrefix), { recursive: true });

    const conceptKey = `${cachePrefix}/concept_raw.${spec.ext}`;
    const coreKey = `${cachePrefix}/core_body_raw.png`;
    const cardKey = `${cachePrefix}/card_art_raw.png`;
    await writeFile(path.join(ROOT, '.asset-cache', conceptKey), conceptBytes);
    await writeFile(path.join(ROOT, '.asset-cache', coreKey), mattedBytes);
    await writeFile(path.join(ROOT, '.asset-cache', cardKey), cardArtBytes);

    const rigPartsRefs = {};
    for (const [role, bytes] of Object.entries(partsPng)) {
      const h = sha256(bytes);
      const r2Key = rigTools.rigIntakeKey(spec.petId, h, rigTools.rigPartPath(role));
      const dest = path.join(ROOT, '.asset-cache', r2Key);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, bytes);
      rigPartsRefs[role] = { r2_key: r2Key, sha256: h };
    }
    const rigJsonBytes = Buffer.from(JSON.stringify(rig, null, 2) + '\n', 'utf8');
    const rigJsonSha = sha256(rigJsonBytes);
    const rigJsonKey = rigTools.rigIntakeKey(spec.petId, rigJsonSha, rigTools.RIG_JSON_PATH);
    const rigJsonDest = path.join(ROOT, '.asset-cache', rigJsonKey);
    await mkdir(path.dirname(rigJsonDest), { recursive: true });
    await writeFile(rigJsonDest, rigJsonBytes);

    const refs = {
      concept_raw: { r2_key: conceptKey, sha256: conceptSha, updated_at: nowIso },
      core_body_raw: { r2_key: coreKey, sha256: sha256(mattedBytes), updated_at: nowIso },
      card_art_raw: { r2_key: cardKey, sha256: sha256(cardArtBytes), updated_at: nowIso },
      layer_rig: { config: { r2_key: rigJsonKey, sha256: rigJsonSha }, parts: rigPartsRefs },
    };

    const bp = buildMissing12BlueprintV34(spec, refs);
    const intakeFiles = {
      concept_raw: { ...refs.concept_raw, r2_uploaded: false },
      core_body_raw: { ...refs.core_body_raw, r2_uploaded: false },
      card_art_raw: { ...refs.card_art_raw, r2_uploaded: false },
    };

    await writeFile(path.join(intakeDir, 'blueprint.json'), JSON.stringify(bp, null, 2) + '\n');
    await writeFile(path.join(intakeDir, 'intake-files.json'), JSON.stringify(intakeFiles, null, 2) + '\n');
    await writeFile(path.join(intakeDir, 'prompts/01_concept.txt'), `${spec.seed}\n`);
    await writeFile(path.join(intakeDir, 'prompts/02_clean_pass.txt'), `BiRefNet alpha matting + edge defringe from approved ${spec.batch}/${spec.code}-D${spec.form} (${spec.sha256}).\n`);
    await writeFile(path.join(intakeDir, 'prompts/03_evolution.txt'), `${spec.evolutionLine} Rank ${spec.rank} Form ${spec.form}/3 (${spec.name} -> ${spec.nextPetId}).\n`);
    await writeFile(path.join(intakeDir, 'prompts/04_skill_card.txt'), `${spec.ultimateCard ? spec.ultimateCard.name + ' — ' + spec.ultimateCard.description : spec.rage.name + ' — ' + spec.rage.description}\n`);
    await writeFile(path.join(intakeDir, 'prompts/05_audio_sfx.txt'), `Element ${spec.element}, material ${spec.material}, fallback -14 LUFS.\n`);
    await writeFile(path.join(intakeDir, 'prompts/06_back_aura.txt'), `Disabled per owner rule (no back aura ring).\n`);
  });

  console.log('[--author-missing-12] Done authoring 12 VFX + 12 Pet intakes.');
}

async function stepMigrateCatalog192() {
  const catalogDir = path.join(ROOT, 'packages/pokiwar-catalog/data');
  const readCat = async (n) => JSON.parse(await readFile(path.join(catalogDir, n), 'utf8'));
  const oldPetsFile = await readCat('pets.json');
  const skillsFile = await readCat('skills.json');
  const loadoutsFile = await readCat('loadouts.json');

  const missingByD3 = new Map();
  for (const m of MISSING_12_SPECS) {
    const arr = missingByD3.get(m.d3Id) ?? [];
    arr.push(m);
    missingByD3.set(m.d3Id, arr);
  }
  for (const arr of missingByD3.values()) arr.sort((a, b) => a.form - b.form);

  // Build ordered 192 Pets: insert D1, D2 right before their D3 parent; re-band all 192 cleanly.
  const nextPets = [];
  const nextLoadouts = [];
  const oldLoadoutByPetId = new Map(loadoutsFile.loadouts.map((l) => [l.pet_id, l]));
  const passiveById = new Map(skillsFile.passives.map((p) => [p.id, p]));
  const rageById = new Map(skillsFile.rage_skills.map((r) => [r.id, r]));

  const inferForm = (pet) => {
    if (pet.form === 1 || pet.form === 2 || pet.form === 3) return pet.form;
    if (missingByD3.has(pet.id)) return 3;
    if (pet.tier === 'basic') return 1;
    if (pet.tier === 's') return 2;
    if (pet.tier === 'mega') return 3;
    if (pet.id.endsWith('_01')) return 1;
    if (pet.id.endsWith('_02')) return 2;
    return 3;
  };

  for (const oldPet of oldPetsFile.pets) {
    // Skip any previously inserted missing_12 IDs to keep migration idempotent
    if (MISSING_12_SPECS.some((m) => m.petId === oldPet.id)) continue;

    const extras = missingByD3.get(oldPet.id);
    if (extras) {
      for (const m of extras) {
        const sec = deriveFormSecondaryStats(oldPet, m.form);
        nextPets.push({
          id: m.petId,
          name: m.name,
          element: m.element,
          rank: m.rank,
          form: m.form,
          progression_type: 'evolvable',
          ...(m.studioKey ? { studio_key: m.studioKey } : {}),
          evolution_line: m.evolutionLine,
          evolves_from: m.evolvesFrom,
          rig_archetype: m.rigArchetype,
          vfx_profile: m.vfxKey,
          native_facing: m.nativeFacing,
          max_hp: m.stats.max_hp,
          atk: m.stats.atk,
          def: m.stats.def,
          speed: m.stats.speed,
          max_shield: m.stats.max_shield,
          max_mana: oldPet.max_mana ?? 100,
          max_rage: oldPet.max_rage ?? 100,
          max_elemental_charge: oldPet.max_elemental_charge ?? 100,
          ...sec,
        });
        if (!passiveById.has(m.passive.id)) {
          skillsFile.passives.push(m.passive);
          passiveById.set(m.passive.id, m.passive);
        }
        if (!rageById.has(m.rage.id)) {
          skillsFile.rage_skills.push(m.rage);
          rageById.set(m.rage.id, m.rage);
        }
        nextLoadouts.push({
          pet_id: m.petId,
          element: m.element,
          passive_id: m.passive.id,
          rage_skill_id: m.rage.id,
          ultimate_card_id: m.ultimateCard ? m.ultimateCard.id : null,
        });
      }
    }

    const line = oldPet.evolution_line;
    const rank = LINE_CANONICAL_RANKS[line];
    if (!rank) throw new Error(`Missing canonical rank for evolution_line "${line}" (pet ${oldPet.id})`);
    const form = inferForm(oldPet);
    const evolvesFrom = extras ? extras[1].petId : (form === 1 ? null : oldPet.evolves_from);

    const newStats =
      oldPet.id === 'tidecrest'
        ? {
            max_hp: TIDECREST_SPEC.max_hp,
            atk: TIDECREST_SPEC.atk,
            def: TIDECREST_SPEC.def,
            speed: TIDECREST_SPEC.speed,
            max_shield: TIDECREST_SPEC.max_shield,
          }
        : rebandPetStats(oldPet, rank, form);

    const cleaned = {
      id: oldPet.id,
      name: oldPet.name,
      element: oldPet.element,
      rank,
      form,
      progression_type: 'evolvable',
      ...(oldPet.studio_key ? { studio_key: oldPet.studio_key } : {}),
      evolution_line: line,
      evolves_from: evolvesFrom,
      rig_archetype: oldPet.rig_archetype,
      vfx_profile: oldPet.vfx_profile,
      ...(oldPet.native_facing ? { native_facing: oldPet.native_facing } : {}),
      max_hp: newStats.max_hp,
      atk: newStats.atk,
      def: newStats.def,
      speed: newStats.speed,
      max_shield: newStats.max_shield,
      max_mana: oldPet.max_mana,
      max_rage: oldPet.max_rage,
      max_elemental_charge: oldPet.max_elemental_charge,
      ...(oldPet.combat_role !== undefined ? { combat_role: oldPet.combat_role } : {}),
      ...(oldPet.normal_atk_pm !== undefined ? { normal_atk_pm: oldPet.normal_atk_pm } : {}),
      ...(oldPet.elemental_atk_pm !== undefined ? { elemental_atk_pm: oldPet.elemental_atk_pm } : {}),
      ...(oldPet.skill_power_pm !== undefined ? { skill_power_pm: oldPet.skill_power_pm } : {}),
      ...(oldPet.def_efficiency_pm !== undefined ? { def_efficiency_pm: oldPet.def_efficiency_pm } : {}),
      ...(oldPet.armor_pierce_pm !== undefined ? { armor_pierce_pm: oldPet.armor_pierce_pm } : {}),
      ...(oldPet.crit_rate_pm !== undefined ? { crit_rate_pm: oldPet.crit_rate_pm } : {}),
      ...(oldPet.crit_dmg_pm !== undefined ? { crit_dmg_pm: oldPet.crit_dmg_pm } : {}),
      ...(oldPet.crit_resist_pm !== undefined ? { crit_resist_pm: oldPet.crit_resist_pm } : {}),
      ...(oldPet.lifesteal_pm !== undefined ? { lifesteal_pm: oldPet.lifesteal_pm } : {}),
      ...(oldPet.heal_shield_pm !== undefined ? { heal_shield_pm: oldPet.heal_shield_pm } : {}),
      ...(oldPet.thorns_pm !== undefined ? { thorns_pm: oldPet.thorns_pm } : {}),
      ...(oldPet.mana_efficiency_pm !== undefined ? { mana_efficiency_pm: oldPet.mana_efficiency_pm } : {}),
      ...(oldPet.rage_efficiency_pm !== undefined ? { rage_efficiency_pm: oldPet.rage_efficiency_pm } : {}),
      ...(oldPet.board_yield_pm !== undefined ? { board_yield_pm: oldPet.board_yield_pm } : {}),
    };
    nextPets.push(cleaned);

    const oldL = oldLoadoutByPetId.get(oldPet.id);
    if (!oldL) throw new Error(`Missing loadout for ${oldPet.id}`);
    nextLoadouts.push({
      pet_id: oldL.pet_id,
      element: oldL.element,
      passive_id: oldL.passive_id,
      rage_skill_id: oldL.rage_skill_id,
      ultimate_card_id: isSPlusRank(rank) ? (oldPet.id === 'tidecrest' ? TIDECREST_SPEC.ultimate_card.id : oldL.ultimate_card_id) : null,
    });
  }

  // Build canonical cards.json: exact 3 Rank-S signature Ultimate cards for tidecrest_line
  const nextCardsFile = {
    schema_version: 1,
    cards: [
      ...MISSING_12_SPECS.filter((m) => m.ultimateCard).map((m) => m.ultimateCard),
      TIDECREST_SPEC.ultimate_card,
    ],
  };

  // Update bespoke-shard-1..4.json
  const petById = new Map(nextPets.map((p) => [p.id, p]));
  const shardInsertions = new Map();
  for (const m of MISSING_12_SPECS) {
    const arr = shardInsertions.get(m.d3Id) ?? [];
    arr.push({
      petId: m.petId,
      evolutionLine: m.evolutionLine,
      formIndex: m.form,
      visualAudit: m.bespoke.visualAudit,
      rig: m.bespoke.rig,
      vfx: m.bespoke.vfx,
      ...(m.bespoke.rankPreviewUltimate ? { rankPreviewUltimate: m.bespoke.rankPreviewUltimate } : {}),
      gameplay: {
        passiveNameVi: m.passive.name,
        passiveDescVi: m.passive.description,
        rageNameVi: m.rage.name,
        rageDescVi: m.rage.description,
        rageBoardShape: m.bespoke.rageBoardShape,
        rageFocusGem: m.bespoke.rageFocusGem,
        ultimateCard: null,
      },
    });
    shardInsertions.set(m.d3Id, arr);
  }
  const missingIdSet = new Set(MISSING_12_SPECS.map((m) => m.petId));

  for (const shardNum of [1, 2, 3, 4]) {
    const shardPath = path.join(catalogDir, 'shards', `bespoke-shard-${shardNum}.json`);
    const shardDoc = JSON.parse(await readFile(shardPath, 'utf8'));
    const nextEntries = [];
    for (const entry of shardDoc.entries) {
      if (missingIdSet.has(entry.petId)) continue;
      const toInsert = shardInsertions.get(entry.petId);
      if (toInsert) {
        nextEntries.push(...toInsert);
      }
      const pet = petById.get(entry.petId);
      if (!pet) throw new Error(`Shard ${shardNum} references unknown pet ${entry.petId}`);
      const updated = globalThis.structuredClone(entry);
      updated.evolutionLine = pet.evolution_line;
      updated.formIndex = pet.form;

      if (isSubSRank(pet.rank)) {
        // Preserve existing Ultimate VFX as non-destructive Combat Studio Rank Feel preview
        if (updated.vfx?.ultimate) {
          updated.rankPreviewUltimate = updated.vfx.ultimate;
        }
        updated.vfx.ultimate = null;
        updated.gameplay.ultimateCard = null;
      } else if (pet.id === 'tidecrest') {
        updated.vfx.ultimate = TIDECREST_SPEC.vfxUltimate;
        updated.gameplay.ultimateCard = null;
      }
      nextEntries.push(updated);
    }
    shardDoc.entries = nextEntries;
    const text = JSON.stringify(shardDoc, null, 2) + '\n';
    if (text.includes('<')) throw new Error(`Forbidden "<" in bespoke-shard-${shardNum}.json`);
    await writeFile(shardPath, text);
  }

  // Write pets.json, skills.json, cards.json, loadouts.json
  const writeSafe = async (filePath, payload) => {
    const text = JSON.stringify(payload, null, 2) + '\n';
    if (text.includes('<')) throw new Error(`Forbidden "<" in ${path.basename(filePath)}`);
    await writeFile(filePath, text);
  };
  await writeSafe(path.join(catalogDir, 'pets.json'), { schema_version: 1, pets: nextPets });
  await writeSafe(path.join(catalogDir, 'skills.json'), skillsFile);
  await writeSafe(path.join(catalogDir, 'cards.json'), nextCardsFile);
  await writeSafe(path.join(catalogDir, 'loadouts.json'), { schema_version: 2, loadouts: nextLoadouts });

  // Update config/gameplay/pokiwar-r18.json to include all 192 Pets in canonical order
  const r18Path = path.join(ROOT, 'config/gameplay/pokiwar-r18.json');
  const r18 = JSON.parse(await readFile(r18Path, 'utf8'));
  r18.pets = nextPets.map((p) => p.id);
  await writeSafe(r18Path, r18);

  console.log(
    `[--migrate-catalog-192] Migrated ${nextPets.length} pets, ${skillsFile.passives.length} passives, ` +
      `${skillsFile.rage_skills.length} rage skills, ${nextCardsFile.cards.length} ultimate cards, ` +
      `${nextLoadouts.length} loadouts, and updated shards 1-4 + pokiwar-r18.json.`,
  );
}

async function stepUpgradeBlueprintsV34() {
  const catalogDir = path.join(ROOT, 'packages/pokiwar-catalog/data');
  const petsFile = JSON.parse(await readFile(path.join(catalogDir, 'pets.json'), 'utf8'));
  const cardsFile = JSON.parse(await readFile(path.join(catalogDir, 'cards.json'), 'utf8'));
  const loadoutsFile = JSON.parse(await readFile(path.join(catalogDir, 'loadouts.json'), 'utf8'));
  const skillsFile = JSON.parse(await readFile(path.join(catalogDir, 'skills.json'), 'utf8'));

  const cardByOwner = new Map(cardsFile.cards.map((c) => [c.owner_pet_id, c]));
  const loadoutByPet = new Map(loadoutsFile.loadouts.map((l) => [l.pet_id, l]));
  const rageById = new Map(skillsFile.rage_skills.map((r) => [r.id, r]));

  const nextPetInLine = new Map();
  for (const pet of petsFile.pets) {
    if (pet.evolves_from) {
      nextPetInLine.set(pet.evolves_from, pet.id);
    }
  }

  let upgraded = 0;
  for (const pet of petsFile.pets) {
    const bpPath = path.join(ROOT, 'assets/intake/pet', pet.id, 'blueprint.json');
    const bp = JSON.parse(await readFile(bpPath, 'utf8'));
    const nextPetId = nextPetInLine.get(pet.id) ?? null;

    bp.schema_version = '3.4.0';
    bp.pet.id = pet.id;
    bp.pet.name = pet.name;
    bp.pet.element = pet.element;
    bp.pet.rank = pet.rank;
    bp.pet.form = pet.form;
    bp.pet.tier = pet.rank;
    bp.pet.progression_type = 'evolvable';
    if (pet.studio_key) bp.pet.studio_key = pet.studio_key;
    bp.pet.rig_archetype = pet.rig_archetype;

    bp.pet.design_axes = {
      ...(bp.pet.design_axes ?? {}),
      element: pet.element,
      rank: pet.rank,
      form: pet.form,
      tier: pet.rank,
    };

    bp.pet.evolution =
      pet.form < 3
        ? {
            next_pet_id: nextPetId,
            min_level: pet.form === 1 ? 10 : 20,
            stone_cost: pet.form === 1 ? 25 : 60,
          }
        : null;
    bp.pet.fixed_upgrade = null;

    bp.pet.base_stats = {
      ...(bp.pet.base_stats ?? {}),
      hp: pet.max_hp,
      atk: pet.atk,
      def: pet.def,
      speed: pet.speed,
      max_shield: pet.max_shield,
    };

    // Enforce SOP v3.4 Ultimate Gate in skill_cards
    if (isSPlusRank(pet.rank)) {
      const card = cardByOwner.get(pet.id);
      if (!card) throw new Error(`Missing signature Ultimate card for S+ pet ${pet.id}`);
      bp.skill_cards = [
        {
          type: 'ultimate',
          rarity: pet.rank,
          ...card,
          execution_sequence: [{ step: 1, action: 'PLAY_CARD_CUTIN' }],
        },
      ];
    } else {
      const loadout = loadoutByPet.get(pet.id);
      const rage = loadout ? rageById.get(loadout.rage_skill_id) : null;
      const existingCard = Array.isArray(bp.skill_cards) ? bp.skill_cards[0] : null;
      if (existingCard && existingCard.type !== 'ultimate') {
        existingCard.type = 'rage_skill';
        existingCard.rarity = pet.rank;
        if (rage) {
          existingCard.id = rage.id;
          existingCard.name = rage.name;
          existingCard.description = rage.description;
        }
        bp.skill_cards = [existingCard];
      } else {
        bp.skill_cards = rage
          ? [
              {
                id: rage.id,
                name: rage.name,
                type: 'rage_skill',
                rarity: pet.rank,
                cost: { mana: 0, rage: rage.rage_cost },
                cooldown_turns: 0,
                description: rage.description,
                execution_sequence: [
                  { step: 1, action: 'PLAY_CARD_CUTIN', dim_backdrop: 0.4, pet_motion: 'skill_cast_raise', duration_ms: 480 },
                  { step: 2, action: 'DEAL_DAMAGE', formula: 'atk * 1.25', vfx: pet.vfx_profile, hit_stop_ms: 70, camera_shake: 'medium' },
                ],
              },
            ]
          : [];
      }
    }

    const v33 = validatePetBlueprintV33(bp);
    const v34 = validatePetBlueprintV34(bp);
    if (!v33.valid || !v34.valid) {
      throw new Error(
        `Blueprint v3.4.0 validation failed for ${pet.id}: ${[...v33.errors, ...v34.errors].join('; ')}`,
      );
    }

    await writeFile(bpPath, JSON.stringify(bp, null, 2) + '\n');
    upgraded++;
  }
  console.log(`[--upgrade-blueprints-v34] Upgraded and validated ${upgraded}/192 Pet blueprints to schema_version 3.4.0.`);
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

async function stepUploadR2Missing12() {
  const target = r2TargetFromEnv();
  const vfxSpecs = buildMissing12VfxSpecs();
  const uploads = [];

  for (const vfx of vfxSpecs) {
    const doc = JSON.parse(await readFile(path.join(ROOT, 'assets/intake/vfx', vfx.vfxKey, 'asset.json'), 'utf8'));
    for (const f of doc.files) {
      uploads.push({ key: f.r2_key, sha: f.sha256, mime: 'image/png' });
    }
  }
  for (const spec of MISSING_12_SPECS) {
    const bp = JSON.parse(await readFile(path.join(ROOT, 'assets/intake/pet', spec.petId, 'blueprint.json'), 'utf8'));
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
    if (bp.skill_cards[0]?.card_art) addRef(bp.skill_cards[0].card_art);
    addRef(bp.rendering.layer_rig?.config);
    for (const ref of Object.values(bp.rendering.layer_rig?.parts ?? {})) addRef(ref);
  }

  console.log(`[--upload-r2-missing-12] Uploading ${uploads.length} raw intake objects to R2...`);
  let done = 0;
  await runPool(uploads, 4, async (item) => {
    const bytes = await readFile(path.join(ROOT, '.asset-cache', item.key));
    if (sha256(bytes) !== item.sha) throw new Error(`SHA mismatch before upload: ${item.key}`);
    await putR2Object(target, item.key, bytes, item.mime);
    done++;
  });

  for (const vfx of vfxSpecs) {
    const p = path.join(ROOT, 'assets/intake/vfx', vfx.vfxKey, 'intake-files.json');
    const doc = JSON.parse(await readFile(p, 'utf8'));
    for (const entry of Object.values(doc)) entry.r2_uploaded = true;
    await writeFile(p, JSON.stringify(doc, null, 2) + '\n');
  }
  for (const spec of MISSING_12_SPECS) {
    const p = path.join(ROOT, 'assets/intake/pet', spec.petId, 'intake-files.json');
    const doc = JSON.parse(await readFile(p, 'utf8'));
    for (const entry of Object.values(doc)) entry.r2_uploaded = true;
    await writeFile(p, JSON.stringify(doc, null, 2) + '\n');
  }
  console.log(`[--upload-r2-missing-12] Uploaded ${done}/${uploads.length} raw intake objects to R2.`);
}

async function stepBuildMissing12() {
  const vfxSpecs = buildMissing12VfxSpecs();
  console.log(`[--build-missing-12] Building ${vfxSpecs.length} VFX runtime bundles...`);
  await runPool(vfxSpecs, 2, async (vfx) => {
    await buildNonPetAsset({ assetType: 'vfx', assetKey: vfx.vfxKey, rootDir: ROOT });
  });

  const petKeys = [...MISSING_12_SPECS.map((m) => m.petId), 'tidecrest'];
  console.log(`[--build-missing-12] Building ${petKeys.length} Pet runtime bundles (12 new + tidecrest v3.4)...`);
  await runPool(petKeys, 2, async (petKey) => {
    await buildPetLocal({
      petKey,
      rootDir: ROOT,
      skipSync: true,
      simMatches: 20,
      runSim: async () => {},
      log: () => {},
    });
  });
  console.log(`[--build-missing-12] Built ${vfxSpecs.length} VFX + ${petKeys.length} Pet runtime bundles.`);
}

async function stepPublishR2Missing12() {
  const vfxSpecs = buildMissing12VfxSpecs();
  console.log(`[--publish-r2-missing-12] Publishing ${vfxSpecs.length} VFX + 13 Pet bundles to R2...`);
  await runPool(vfxSpecs, 4, async (vfx) => {
    await publishBundle({ assetType: 'vfx', assetKey: vfx.vfxKey, major: 1, minor: 0, patch: 0, rootDir: ROOT });
  });
  await runPool(MISSING_12_SPECS, 4, async (spec) => {
    await publishBundle({ assetType: 'pet', assetKey: spec.petId, major: 1, minor: 0, patch: 0, rootDir: ROOT });
  });
  // Immutable version bump for tidecrest (v1.2.0-<sha8>, never overwriting v1.1.0-2bee768e per SOP Law 12!)
  await publishBundle({ assetType: 'pet', assetKey: 'tidecrest', major: 1, minor: 2, patch: 0, rootDir: ROOT });
  console.log('[--publish-r2-missing-12] Published all 25 immutable R2 bundles.');
}

async function stepReleaseLocal12() {
  const dbUrl = process.env.DATABASE_URL ?? '';
  if (!dbUrl || !/(127\.0\.0\.1|localhost).*virtual_city_dev/.test(dbUrl)) {
    throw new Error(
      `SOP Law 13 Guard: --release-local-12 only allows local virtual_city_dev DATABASE_URL, refusing "${dbUrl.slice(0, 48)}"`,
    );
  }
  const vfxSpecs = buildMissing12VfxSpecs();
  const keysFilter = new Set([
    ...vfxSpecs.map((v) => `vfx:${v.vfxKey}`),
    ...MISSING_12_SPECS.map((m) => `pet:${m.petId}`),
    'pet:tidecrest',
  ]);
  const summary = await releasePublishedBundles({
    rootDir: ROOT,
    dryRun: false,
    execute: true,
    strict: true,
    databaseUrl: dbUrl,
    keysFilter,
    actor: 'local-studio-import',
    releaseNotes: 'SOP v3.4 Complete 192-Pet 64x3 Families (12 D1/D2 + Tidecrest v3.4)',
  });
  console.log(
    `[--release-local-12] Released ${summary.releasedCount} bundles to local virtual_city_dev (catalog_version=${summary.catalogVersion}, winged=${summary.wingedCount}/${summary.totalPets}).`,
  );
}

async function main() {
  const flags = new Set(process.argv.slice(2));
  if (flags.has('--matte')) await stepMatte();
  if (flags.has('--author-missing-12')) await stepAuthorMissing12();
  if (flags.has('--migrate-catalog-192')) await stepMigrateCatalog192();
  if (flags.has('--upgrade-blueprints-v34')) await stepUpgradeBlueprintsV34();
  if (flags.has('--build-missing-12')) await stepBuildMissing12();
  if (flags.has('--upload-r2-missing-12')) await stepUploadR2Missing12();
  if (flags.has('--publish-r2-missing-12')) await stepPublishR2Missing12();
  if (flags.has('--release-local-12')) await stepReleaseLocal12();
  if (flags.size === 0) {
    console.error(
      'Specify at least one stage: --matte | --author-missing-12 | --migrate-catalog-192 | --upgrade-blueprints-v34 | --build-missing-12 | --upload-r2-missing-12 | --publish-r2-missing-12 | --release-local-12',
    );
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
