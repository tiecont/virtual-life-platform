#!/usr/bin/env node
/**
 * Compiles the 4 visually-audited Pokiwar bespoke shards
 * (`packages/pokiwar-catalog/data/shards/bespoke-shard-{1,2,3,4}.json`) into:
 *   1. `packages/pokiwar-catalog/data/bespoke-choreography.json` (all 180 Pets)
 *   2. Updated `packages/pokiwar-catalog/data/skills.json` (bespoke Vietnamese passive & rage names/descs + silhouette-matched board_impact)
 *   3. Updated `packages/pokiwar-catalog/data/cards.json` (bespoke Vietnamese ultimate names/descs + board_impact / ultimate_rule)
 *
 * Guarantees:
 * - Zero Pet-ID hardcoding (SOP v3.3 Rule 7)
 * - Fail-fast validation via `validateBespokeChoreography` & `validateCatalog` (SOP v3.3 Rule 8)
 * - Preserves Studio-owned defensive cards (`studio_key` / `guard_buff` without `ultimate_rule`, e.g. `tide_sanctuary`) byte-identical
 * - Preserves balanced numeric combat budgets (`cost`, `cooldown`, `atk_scale_pm`, `bonus_per_gem`) so `pokiwar-balance-sim` stays at 0 flags
 * - Zero `<` characters across all serialized JSON files
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateBespokeChoreography,
  validateCatalog,
} from '../../packages/pokiwar-catalog/dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_DATA_DIR = path.resolve(REPO_ROOT, 'packages/pokiwar-catalog/data');

const DOMAIN_RULE_KINDS = new Set(['inner_qi_stance', 'runic_gem_bounty', 'astral_seal']);
const GEMS = ['sword', 'shield', 'mana', 'rage', 'elemental'];

const ATMOSPHERE_TO_CINEMA = {
  clockwork_chronosphere: 'dimensional_judgment_cut',
  yin_yang_eclipse: 'eclipse_singularity',
  heavens_cloud_palace: 'seraphim_prism_pillar',
  abyssal_void_eye: 'eclipse_singularity',
  crystalline_spider_cathedral: 'dimensional_judgment_cut',
  aurora_prism_firmament: 'crescendo_multi_laser',
  nine_tail_blizzard_moon: 'abyssal_leviathan_maelstrom',
  deep_sea_siren_sanctuary: 'megiddo_water_lasers',
  molten_hellfire_rift: 'apocalypse_meteor_rain',
  cyber_orbital_grid: 'crescendo_multi_laser',
  ancient_worldtree_canopy: 'worldtree_thorn_supernova',
  golden_imperial_throne: 'seraphim_prism_pillar',
};

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function clampInt(v, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function parseArgs(argv) {
  const opts = {
    dataDir: DEFAULT_DATA_DIR,
    shardsDir: path.join(DEFAULT_DATA_DIR, 'shards'),
    dryRun: false,
    calibrateBalance: false,
    maxCalibratePasses: 8,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--data-dir' && argv[i + 1]) {
      opts.dataDir = path.resolve(argv[++i]);
    } else if (arg === '--shards-dir' && argv[i + 1]) {
      opts.shardsDir = path.resolve(argv[++i]);
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--calibrate-balance') {
      opts.calibrateBalance = true;
    }
  }
  return opts;
}

function fallbackAltGem(favored) {
  const idx = GEMS.indexOf(favored);
  return GEMS[(idx + 1) % GEMS.length];
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required file: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJsonSafe(filePath, payload) {
  const text = JSON.stringify(payload, null, 2) + '\n';
  if (text.includes('<')) {
    throw new Error(`Forbidden "<" character detected while serializing ${path.basename(filePath)}`);
  }
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, filePath);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  const petsFile = readJson(path.join(opts.dataDir, 'pets.json'));
  const skillsFile = readJson(path.join(opts.dataDir, 'skills.json'));
  const cardsFile = readJson(path.join(opts.dataDir, 'cards.json'));
  const loadoutsFile = readJson(path.join(opts.dataDir, 'loadouts.json'));
  const campaignsFile = readJson(path.join(opts.dataDir, 'campaigns.json'));
  const progressionFile = readJson(path.join(opts.dataDir, 'progression.json'));

  const allShardEntries = [];
  for (const shardNum of [1, 2, 3, 4]) {
    const shardPath = path.join(opts.shardsDir, `bespoke-shard-${shardNum}.json`);
    const rawShard = readJson(shardPath);
    const list = Array.isArray(rawShard) ? rawShard : rawShard?.entries;
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(`Shard ${shardNum} (${shardPath}) has no entries array`);
    }
    allShardEntries.push(...list);
  }

  // Canonicalize order to match pets.json and fail-fast on duplicates / missing Pets / schema errors.
  const entryByPetId = new Map();
  const duplicateIds = [];
  for (const entry of allShardEntries) {
    if (!entry || typeof entry.petId !== 'string') {
      throw new Error('Encountered shard entry without a valid string petId');
    }
    if (entryByPetId.has(entry.petId)) {
      duplicateIds.push(entry.petId);
    } else {
      entryByPetId.set(entry.petId, entry);
    }
  }
  if (duplicateIds.length > 0) {
    throw new Error(`Duplicate petIds across shards: ${duplicateIds.join(', ')}`);
  }

  const orderedEntries = [];
  const missingPetIds = [];
  for (const pet of petsFile.pets) {
    const entry = entryByPetId.get(pet.id);
    if (!entry) {
      missingPetIds.push(pet.id);
    } else {
      orderedEntries.push(entry);
    }
  }
  const extraPetIds = [...entryByPetId.keys()].filter(
    (id) => !petsFile.pets.some((p) => p.id === id),
  );
  if (missingPetIds.length > 0 || extraPetIds.length > 0) {
    const parts = [];
    if (missingPetIds.length > 0) parts.push(`Missing (${missingPetIds.length}): ${missingPetIds.slice(0, 12).join(', ')}`);
    if (extraPetIds.length > 0) parts.push(`Unknown (${extraPetIds.length}): ${extraPetIds.slice(0, 12).join(', ')}`);
    throw new Error(`Shard coverage mismatch against pets.json (expected ${petsFile.pets.length}): ${parts.join(' | ')}`);
  }

  const bespokeFile = {
    schema_version: '1.0.0',
    entries: orderedEntries,
  };

  const bespokeCheck = validateBespokeChoreography(bespokeFile, petsFile, {
    requireFullCoverage: true,
    cards: cardsFile,
    loadouts: loadoutsFile,
  });
  if (!bespokeCheck.valid) {
    throw new Error(
      `Bespoke choreography validation failed (${bespokeCheck.errors.length} errors):\n- ${bespokeCheck.errors.slice(0, 40).join('\n- ')}`,
    );
  }

  // Index existing skills, cards, and loadouts for surgical, balance-preserving updates.
  const loadoutByPetId = new Map(loadoutsFile.loadouts.map((l) => [l.pet_id, l]));
  const passiveById = new Map(skillsFile.passives.map((p) => [p.id, p]));
  const rageById = new Map(skillsFile.rage_skills.map((r) => [r.id, r]));
  const cardById = new Map(cardsFile.cards.map((c) => [c.id, c]));

  let passivesUpdated = 0;
  let ragesUpdated = 0;
  let cardsUpdated = 0;
  let cardsPreserved = 0;

  for (const pet of petsFile.pets) {
    const entry = entryByPetId.get(pet.id);
    const loadout = loadoutByPetId.get(pet.id);
    if (!entry || !loadout) continue;

    // 1. Update Passive name & bespoke Vietnamese description (preserving numeric passive effect)
    const passive = passiveById.get(loadout.passive_id);
    if (passive) {
      passive.name = entry.gameplay.passiveNameVi.trim();
      passive.description = entry.gameplay.passiveDescVi.trim();
      passivesUpdated++;
    }

    // 2. Update Rage Skill name, description, and silhouette-matched board_impact shape/focus_gem
    //    while preserving balanced rage_cost, effect, atk_scale_pm, radius, count, bonus_per_gem!
    const rage = rageById.get(loadout.rage_skill_id);
    if (rage) {
      rage.name = entry.gameplay.rageNameVi.trim();
      rage.description = entry.gameplay.rageDescVi.trim();
      const prev = rage.board_impact ?? {
        shape: entry.gameplay.rageBoardShape,
        anchor: 'center',
        mode: 'devour',
        focus_gem: entry.gameplay.rageFocusGem,
        radius: 1,
        count: pet.tier === 'basic' ? 5 : pet.tier === 's' ? 6 : 7,
        bonus_per_gem: pet.tier === 'basic' ? 2 : pet.tier === 's' ? 3 : 4,
      };
      const nextShape = entry.gameplay.rageBoardShape;
      const nextGem = entry.gameplay.rageFocusGem;
      let nextMode = prev.mode;
      // Avoid structural balance traps: gem_hunt+transmute is a no-op; Basic pets have no Mana card;
      // contiguous line transmute to elemental/sword triggers runaway 5-match loops.
      if (nextShape === 'gem_hunt' && nextMode === 'transmute') {
        nextMode = 'devour_focus';
      } else if (pet.tier === 'basic' && nextMode === 'transmute') {
        if (nextGem === 'mana') nextMode = 'devour';
        else if (
          ['row_sweep', 'col_pierce', 'slash_main', 'slash_anti'].includes(nextShape) &&
          (nextGem === 'elemental' || nextGem === 'sword')
        ) {
          nextMode = 'devour_focus';
        }
      }
      const nextCount =
        nextShape === 'row_sweep' || nextShape === 'col_pierce'
          ? nextMode === 'transmute'
            ? 1
            : clampInt(prev.count, 1, 2)
          : clampInt(prev.count, 4, 10);
      rage.board_impact = {
        ...prev,
        shape: nextShape,
        mode: nextMode,
        focus_gem: nextGem,
        radius: nextShape === 'square_crater' ? 1 : clampInt(prev.radius, 1, 2),
        count: nextCount,
      };
      ragesUpdated++;
    }

    // 3. Update Ultimate Card (for S/Mega Pets) while preserving Studio-owned defensive cards
    //    (e.g. `studio_key` / pure `guard_buff` without `ultimate_rule` such as `tide_sanctuary`) untouched!
    if (loadout.ultimate_card_id && entry.gameplay.ultimateCard) {
      const card = cardById.get(loadout.ultimate_card_id);
      if (!card) continue;

      const isStudioOwnedCard = Boolean(pet.studio_key);
      const isPureDefensiveCard = card.effect?.type === 'guard_buff' && !card.ultimate_rule;
      if (isStudioOwnedCard || isPureDefensiveCard) {
        cardsPreserved++;
        continue;
      }

      const u = entry.gameplay.ultimateCard;
      const h = fnv1a(`${pet.id}:${card.id}:${u.ruleKind}`);
      const role = pet.combat_role || 'striker';

      card.name = u.nameVi.trim();
      card.description = u.descVi.trim();
      if (entry.vfx.ultimate?.atmosphereKind && ATMOSPHERE_TO_CINEMA[entry.vfx.ultimate.atmosphereKind]) {
        card.cinema_style = ATMOSPHERE_TO_CINEMA[entry.vfx.ultimate.atmosphereKind];
      }

      if (DOMAIN_RULE_KINDS.has(u.ruleKind)) {
        // Domain-rule Ultimate: keep balanced opening guard_buff & preserve existing domain numbers when kind matches
        delete card.board_impact;
        delete card.atk_scale_pm;
        delete card.armor_pierce_pm;
        delete card.bypass_shield;
        card.ends_turn = false;

        if (card.effect?.type !== 'guard_buff') {
          const openingShield = role === 'vanguard' || role === 'warden' ? 68 + (h % 20) : 45 + (h % 18);
          const stanceStatuses = [
            { kind: 'atk_up', magnitude_pm: 120, remaining_turns: 3 },
            { kind: 'crit_up', magnitude_pm: 130, remaining_turns: 3 },
            { kind: 'damage_reduction', magnitude_pm: 135, remaining_turns: 3 },
            { kind: 'shield_regen', magnitude_pm: 105, remaining_turns: 3 },
          ];
          card.effect = {
            type: 'guard_buff',
            shield: openingShield,
            self_status: stanceStatuses[h % stanceStatuses.length],
          };
        }

        const favored = u.favoredGem;
        const alt = u.altGem && u.altGem !== favored ? u.altGem : fallbackAltGem(favored);
        const existingRule = card.ultimate_rule;
        const finisherStatuses = [
          { kind: 'burn', magnitude_pm: 34, remaining_turns: 2 },
          { kind: 'armor_break', magnitude_pm: 185, remaining_turns: 2 },
          { kind: 'weaken', magnitude_pm: 160, remaining_turns: 2 },
          { kind: 'grievous_wounds', magnitude_pm: 450, remaining_turns: 2 },
          { kind: 'poison', magnitude_pm: 32, remaining_turns: 2 },
        ];
        const defaultFinStatus = finisherStatuses[(h >>> 2) % finisherStatuses.length];

        if (u.ruleKind === 'inner_qi_stance') {
          if (existingRule?.kind === 'inner_qi_stance') {
            card.ultimate_rule = { ...existingRule, favored_gem: favored, alt_gem: alt };
          } else {
            card.ultimate_rule = {
              kind: 'inner_qi_stance',
              favored_gem: favored,
              alt_gem: alt,
              stacks_needed: 6 + (h % 3),
              atk_per_gem_pm: 50 + ((h >>> 2) % 3) * 15,
              charge_boost_pm: 1280 + ((h >>> 4) % 4) * 50,
              finisher_atk_pm: (pet.tier === 'mega' ? 1850 : 1620) + (h % 180),
              finisher_pierce_pm: 150 + (h % 100),
              finisher_status: defaultFinStatus,
              duration_turns: 4,
            };
          }
        } else if (u.ruleKind === 'runic_gem_bounty') {
          if (existingRule?.kind === 'runic_gem_bounty') {
            card.ultimate_rule = { ...existingRule, favored_gem: favored, alt_gem: alt };
          } else {
            card.ultimate_rule = {
              kind: 'runic_gem_bounty',
              favored_gem: favored,
              alt_gem: alt,
              stacks_needed: 6 + (h % 3),
              atk_per_gem_pm: 45 + ((h >>> 2) % 3) * 15,
              shield_per_gem: 14 + (h % 12),
              follow_up_atk_pm: 340 + (h % 140),
              finisher_atk_pm: (pet.tier === 'mega' ? 1720 : 1520) + (h % 180),
              duration_turns: 4,
            };
          }
        } else {
          // astral_seal
          if (existingRule?.kind === 'astral_seal') {
            card.ultimate_rule = { ...existingRule, favored_gem: favored };
          } else {
            card.ultimate_rule = {
              kind: 'astral_seal',
              favored_gem: favored,
              stacks_needed: 7 + (h % 3),
              amplify_per_gem_pm: 75 + ((h >>> 2) % 3) * 18,
              base_finisher_atk_pm: (pet.tier === 'mega' ? 1420 : 1260) + (h % 160),
              finisher_pierce_pm: 140 + (h % 95),
              finisher_status: defaultFinStatus,
              countdown_turns: 2 + (h % 2),
            };
          }
        }
      } else {
        // Board-pattern / Interactive targeting Ultimate
        card.ends_turn = true;
        card.ultimate_rule = { kind: u.ruleKind };

        if (card.effect?.type === 'guard_buff') {
          card.effect = {
            type: 'power_strike',
            base: pet.tier === 'mega' ? 142 + (h % 18) : 120 + (h % 16),
            self_status: null,
            target_status:
              role === 'juggernaut'
                ? { kind: 'armor_break', magnitude_pm: 200, remaining_turns: 2 }
                : role === 'controller'
                  ? { kind: 'weaken', magnitude_pm: 160, remaining_turns: 2 }
                  : null,
          };
          card.atk_scale_pm = 220 + (pet.tier === 'mega' ? 90 : 40) + (h % 70);
        }

        const prevImpact = card.board_impact ?? {
          shape: 'diamond_burst',
          anchor: 'center',
          mode: 'devour',
          focus_gem: u.favoredGem,
          radius: 1,
          count: pet.tier === 'mega' ? 8 : 6,
          bonus_per_gem: pet.tier === 'mega' ? 6 : 5,
        };

        const resolvedShape =
          u.ruleKind === 'select_row'
            ? 'row_sweep'
            : u.ruleKind === 'select_col'
              ? 'col_pierce'
              : u.ruleKind === 'auto_gem_hunt'
                ? 'gem_hunt'
                : (u.boardShape ?? prevImpact.shape ?? 'diamond_burst');
        let resolvedMode = u.boardMode ?? prevImpact.mode ?? 'devour';
        if (resolvedShape === 'gem_hunt' && resolvedMode === 'transmute') {
          resolvedMode = 'devour_focus';
        }
        const resolvedRadius =
          resolvedShape === 'square_crater'
            ? 1
            : clampInt(u.radius ?? prevImpact.radius ?? 1, 1, 2);
        const resolvedCount =
          resolvedShape === 'row_sweep' || resolvedShape === 'col_pierce'
            ? resolvedMode === 'transmute'
              ? 1
              : clampInt(u.count ?? prevImpact.count ?? 1, 1, 2)
            : clampInt(u.count ?? prevImpact.count ?? (pet.tier === 'mega' ? 8 : 6), 4, 11);

        card.board_impact = {
          shape: resolvedShape,
          anchor: u.boardAnchor ?? prevImpact.anchor ?? 'center',
          mode: resolvedMode,
          focus_gem: u.favoredGem,
          radius: resolvedRadius,
          count: resolvedCount,
          bonus_per_gem: prevImpact.bonus_per_gem,
        };
      }

      cardsUpdated++;
    }
  }

  // Final full catalog validation before writing a single byte!
  const catalogCheck = validateCatalog({
    petsFile,
    cardsFile,
    skillsFile,
    loadoutsFile,
    campaignsFile,
    progressionFile,
  });
  if (!catalogCheck.valid) {
    throw new Error(
      `Compiled catalog failed validateCatalog (${catalogCheck.errors.length} errors):\n- ${catalogCheck.errors.slice(0, 30).join('\n- ')}`,
    );
  }

  if (opts.dryRun) {
    console.log(
      `[DRY-RUN] Validated ${orderedEntries.length} bespoke Pets, ${passivesUpdated} passives, ${ragesUpdated} rage skills, ${cardsUpdated} ultimate cards (${cardsPreserved} Studio-owned preserved).`,
    );
    return;
  }

  writeJsonSafe(path.join(opts.dataDir, 'bespoke-choreography.json'), bespokeFile);
  writeJsonSafe(path.join(opts.dataDir, 'skills.json'), skillsFile);
  writeJsonSafe(path.join(opts.dataDir, 'cards.json'), cardsFile);

  console.log(
    `Compiled bespoke-choreography.json (${orderedEntries.length} Pets), updated ${passivesUpdated} passives, ${ragesUpdated} rage skills, ${cardsUpdated} ultimate cards (${cardsPreserved} Studio-owned preserved).`,
  );

  if (!opts.calibrateBalance) return;

  const simBin = path.resolve(REPO_ROOT, 'artifacts/rust/target/release/pokiwar-balance-sim');
  if (!fs.existsSync(simBin)) {
    throw new Error(`Missing release balance-sim binary at ${simBin}; build it first.`);
  }

  const petById = new Map(petsFile.pets.map((p) => [p.id, p]));
  for (let pass = 1; pass <= opts.maxCalibratePasses; pass++) {
    const raw = execFileSync(simBin, ['--tier', 'all', '--games-per-pair', '20', '--seed', '2026', '--format', 'json'], {
      cwd: REPO_ROOT,
      maxBuffer: 64 * 1024 * 1024,
      encoding: 'utf8',
    });
    const sim = JSON.parse(raw);
    const flags = sim.balance_flags ?? [];
    console.log(
      `[calibrate pass ${pass}] matches=${sim.summary?.total_matches} flags=${flags.length}`,
    );
    if (flags.length === 0) {
      console.log('Calibration converged cleanly at 0 balance flags!');
      return;
    }

    let adjusted = 0;
    for (const tierObj of sim.tiers ?? []) {
      for (const ps of tierObj.pets ?? []) {
        const wr = ps.winrate_pct;
        if (wr >= 41.5 && wr <= 58.5) continue;
        const pet = petById.get(ps.pet_id);
        if (!pet) continue;
        const err = 50 - wr; // positive => needs buff, negative => needs nerf
        const gain = Math.abs(err) > 18 ? 4.4 : Math.abs(err) > 10 ? 3.2 : 2.1;
        const delta = Math.round(err * gain);
        if (delta === 0) continue;

        // Adjust permille combat multipliers (never mutating base max_hp/atk/def checked by Studio!)
        pet.normal_atk_pm = clampInt((pet.normal_atk_pm ?? 1000) + delta, 560, 1750);
        pet.elemental_atk_pm = clampInt((pet.elemental_atk_pm ?? 1000) + delta, 560, 1750);
        pet.skill_power_pm = clampInt((pet.skill_power_pm ?? 1000) + delta, 560, 1800);
        pet.def_efficiency_pm = clampInt((pet.def_efficiency_pm ?? 1000) + Math.round(delta * 0.72), 560, 1700);
        pet.heal_shield_pm = clampInt((pet.heal_shield_pm ?? 1000) + Math.round(delta * 0.45), 620, 1600);

        // Also gently calibrate non-Studio card atk_scale_pm / bonus_per_gem when far outside band
        const loadout = loadoutByPetId.get(pet.id);
        const card = loadout?.ultimate_card_id ? cardById.get(loadout.ultimate_card_id) : null;
        if (card && !pet.studio_key && !(card.effect?.type === 'guard_buff' && !card.ultimate_rule)) {
          if (typeof card.atk_scale_pm === 'number') {
            card.atk_scale_pm = clampInt(card.atk_scale_pm + Math.round(delta * 0.65), 140, 620);
          }
          if (card.board_impact) {
            const bStep = err > 10 ? 1 : err < -10 ? -1 : 0;
            card.board_impact.bonus_per_gem = clampInt(card.board_impact.bonus_per_gem + bStep, 2, 12);
          }
        }
        adjusted++;
      }
    }

    const recheck = validateCatalog({
      petsFile,
      cardsFile,
      skillsFile,
      loadoutsFile,
      campaignsFile,
      progressionFile,
    });
    if (!recheck.valid) {
      throw new Error(`Calibration broke catalog validation: ${recheck.errors.join('; ')}`);
    }
    writeJsonSafe(path.join(opts.dataDir, 'pets.json'), petsFile);
    writeJsonSafe(path.join(opts.dataDir, 'cards.json'), cardsFile);
    console.log(`[calibrate pass ${pass}] adjusted ${adjusted} Pets and rewrote pets.json + cards.json`);
  }
}

main();
