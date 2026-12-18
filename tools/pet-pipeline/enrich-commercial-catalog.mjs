#!/usr/bin/env node
/**
 * Enrich all 180 Pokiwar Pets, 180 Passives, 180 Rage Skills, and 121 Ultimate Cards
 * with deep per-Pet RPG multipliers (18-stat sheet), all 10 Passive archetypes,
 * all 14 Status kinds, and unique combinatorial 8x8 BoardImpact patterns matching
 * `crates/pokiwar-combat-core/src/config.rs` 100%.
 *
 * Preserves `tide_sanctuary` byte-identical in `cards.json` for `studio-combat.mjs --check tidecrest`
 * and guarantees zero `<` characters across all serialized catalog JSON strings.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../packages/pokiwar-catalog/data');

const petsFile = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pets.json'), 'utf8'));
const skillsFile = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'skills.json'), 'utf8'));
const cardsFile = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'cards.json'), 'utf8'));
const loadoutsFile = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'loadouts.json'), 'utf8'));

const SHAPES = [
  'row_sweep',
  'col_pierce',
  'cross_plus',
  'x_slash',
  'slash_main',
  'slash_anti',
  'diamond_burst',
  'square_crater',
  'hollow_ring',
  'v_chevron',
  'caret_fang',
  'corner_sigils',
  'border_vortex',
  'checker_web',
  'spiral_coil',
  'meteor_rain',
  'starburst8',
  'gem_hunt',
];

const ANCHORS = [
  'center',
  'richest_gem',
  'richest_attack',
  'top_sky',
  'bottom_earth',
  'caster_flank',
  'enemy_flank',
];

const MODES = [
  'devour',
  'devour_focus',
  'transmute',
  'devour_and_seed',
  'siphon_devour',
];

const GEMS = ['sword', 'shield', 'mana', 'rage', 'elemental'];

const SHAPE_VI = {
  row_sweep: 'Quét Ngang Liên Hoàn',
  col_pierce: 'Xuyên Cột Chấn Động',
  cross_plus: 'Thập Tự Chữ Thập (+)',
  x_slash: 'Song Chéo Chữ X',
  slash_main: 'Trảm Chéo Chính',
  slash_anti: 'Trảm Chéo Nghịch',
  diamond_burst: 'Bộc Phá Kim Cương',
  square_crater: 'Hố Nổ Vuông Tâm',
  hollow_ring: 'Vòng Tròn Rỗng',
  v_chevron: 'Chữ V Giáng Hạ',
  caret_fang: 'Nanh Vuốt Chữ ^',
  corner_sigils: 'Tứ Giác Ấn Góc',
  border_vortex: 'Vòng Xoáy Biên Cờ',
  checker_web: 'Mạng Lưới Bàn Cờ',
  spiral_coil: 'Xoáy Ốc Hút Tâm',
  meteor_rain: 'Mưa Thiên Thạch',
  starburst8: 'Bát Phương Tinh Bộc',
  gem_hunt: 'Truy Săn Ngọc Mục Tiêu',
};

const ANCHOR_VI = {
  center: 'Tâm bàn cờ',
  richest_gem: 'Cụm ngọc mục tiêu dày nhất',
  richest_attack: 'Cụm Kiếm/Ngũ Hành dày nhất',
  top_sky: 'Vòm trời phía trên',
  bottom_earth: 'Mặt đất phía dưới',
  caster_flank: 'Cánh quân mình',
  enemy_flank: 'Cánh quân địch',
};

const MODE_VI = {
  devour: 'Nuốt trọn vùng ngọc gây sát thương & cộng tài nguyên',
  devour_focus: 'Lọc nuốt & tăng bội sát thương ngọc mục tiêu',
  transmute: 'Chuyển hóa toàn bộ vùng sang ngọc mục tiêu',
  devour_and_seed: 'Phá ngọc & gieo ngọc mới kích hoạt liên hoàn',
  siphon_devour: 'Nuốt ngọc hấp thụ Mana/Nộ + Khiên từ bàn cờ',
};

const GEM_VI = {
  sword: 'Kiếm',
  shield: 'Khiên',
  mana: 'Mana',
  rage: 'Nộ',
  elemental: 'Ngũ Hành',
};

const STATUS_VI = {
  burn: 'Thiêu Đốt',
  poison: 'Trúng Độc',
  shield_regen: 'Hồi Khiên',
  atk_up: 'Tăng Công',
  def_up: 'Tăng Thủ',
  damage_reduction: 'Giảm Sát Thương',
  hp_regen: 'Hồi Huyết',
  crit_up: 'Tăng Bạo Kích',
  thorns: 'Phản Đòn Gai',
  undying: 'Bất Tử 1 HP',
  armor_break: 'Phá Giáp',
  weaken: 'Suy Nhược',
  grievous_wounds: 'Trọng Thương (-50% Hồi Máu)',
  silence: 'Câm Lặng (Khóa Thẻ)',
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
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function pct(pm) {
  const val = pm / 10;
  return Number.isInteger(val) ? `${val}%` : `${val.toFixed(1)}%`;
}

const ROLES = [
  'vanguard',
  'striker',
  'assassin',
  'arcanist',
  'controller',
  'warden',
  'vampiric',
  'juggernaut',
];

function inferCombatRole(pet) {
  const hint = `${pet.evolution_line} ${pet.vfx_profile} ${pet.name}`.toLowerCase();
  if (/aegis|shield|bastion|bulwark|fortress|sentinel|warden|titan|shell|turtle|golem|stone/.test(hint)) {
    return pet.element === 'earth' || pet.element === 'water' ? 'warden' : 'vanguard';
  }
  if (/shadow|blade|claw|fang|slash|crescent|assassin|viper|phantom|night|stealth|reaper|razor/.test(hint)) {
    return 'assassin';
  }
  if (/blood|vampir|crimson|leech|drain|soul|siphon|scarlet|eclipse/.test(hint)) {
    return 'vampiric';
  }
  if (/prism|astral|aether|celest|star|cosmos|arcane|oracle|runic|nova|flare|mystic|sage/.test(hint)) {
    return 'arcanist';
  }
  if (/frost|ice|mist|tide|chron|tempo|vortex|seal|web|bind|spore|hex|mirage|storm|tempest/.test(hint)) {
    return 'controller';
  }
  if (/quake|cataclysm|breaker|hammer|crush|coloss|wrath|dragon|drake|rex|horn|juggernaut/.test(hint)) {
    return 'juggernaut';
  }
  const h = fnv1a(pet.evolution_line || pet.id);
  const byElement = {
    metal: ['vanguard', 'assassin', 'juggernaut', 'striker'],
    wood: ['warden', 'vampiric', 'controller', 'arcanist'],
    water: ['controller', 'arcanist', 'warden', 'striker'],
    fire: ['striker', 'assassin', 'juggernaut', 'vampiric'],
    earth: ['vanguard', 'warden', 'juggernaut', 'controller'],
  };
  const pool = byElement[pet.element] || ROLES;
  return pool[h % pool.length];
}

// Budget-neutral role profiles so all 8 roles feel strongly distinct while keeping
// round-robin win rates tightly inside 38%..62% in pokiwar-balance-sim.
const ROLE_PROFILES = {
  vanguard: {
    normal_atk_pm: 990,
    elemental_atk_pm: 980,
    skill_power_pm: 990,
    def_efficiency_pm: 1090,
    armor_pierce_pm: 55,
    crit_rate_pm: 80,
    crit_dmg_pm: 1450,
    crit_resist_pm: 140,
    lifesteal_pm: 35,
    heal_shield_pm: 1085,
    thorns_pm: 75,
    mana_efficiency_pm: 1010,
    rage_efficiency_pm: 1030,
    board_yield_pm: 1005,
    max_mana: 100,
    max_rage: 100,
    max_elemental_charge: 100,
  },
  striker: {
    normal_atk_pm: 1045,
    elemental_atk_pm: 1020,
    skill_power_pm: 1025,
    def_efficiency_pm: 970,
    armor_pierce_pm: 85,
    crit_rate_pm: 130,
    crit_dmg_pm: 1540,
    crit_resist_pm: 60,
    lifesteal_pm: 45,
    heal_shield_pm: 975,
    thorns_pm: 30,
    mana_efficiency_pm: 1005,
    rage_efficiency_pm: 1055,
    board_yield_pm: 1015,
    max_mana: 100,
    max_rage: 95,
    max_elemental_charge: 100,
  },
  assassin: {
    normal_atk_pm: 1035,
    elemental_atk_pm: 1010,
    skill_power_pm: 1035,
    def_efficiency_pm: 935,
    armor_pierce_pm: 135,
    crit_rate_pm: 185,
    crit_dmg_pm: 1620,
    crit_resist_pm: 40,
    lifesteal_pm: 55,
    heal_shield_pm: 940,
    thorns_pm: 20,
    mana_efficiency_pm: 1020,
    rage_efficiency_pm: 1040,
    board_yield_pm: 1010,
    max_mana: 95,
    max_rage: 95,
    max_elemental_charge: 100,
  },
  arcanist: {
    normal_atk_pm: 955,
    elemental_atk_pm: 1065,
    skill_power_pm: 1055,
    def_efficiency_pm: 955,
    armor_pierce_pm: 95,
    crit_rate_pm: 115,
    crit_dmg_pm: 1520,
    crit_resist_pm: 70,
    lifesteal_pm: 30,
    heal_shield_pm: 1010,
    thorns_pm: 25,
    mana_efficiency_pm: 1085,
    rage_efficiency_pm: 985,
    board_yield_pm: 1045,
    max_mana: 90,
    max_rage: 105,
    max_elemental_charge: 90,
  },
  controller: {
    normal_atk_pm: 975,
    elemental_atk_pm: 1035,
    skill_power_pm: 1025,
    def_efficiency_pm: 1025,
    armor_pierce_pm: 80,
    crit_rate_pm: 105,
    crit_dmg_pm: 1490,
    crit_resist_pm: 105,
    lifesteal_pm: 45,
    heal_shield_pm: 1035,
    thorns_pm: 45,
    mana_efficiency_pm: 1060,
    rage_efficiency_pm: 1010,
    board_yield_pm: 1060,
    max_mana: 95,
    max_rage: 100,
    max_elemental_charge: 95,
  },
  warden: {
    normal_atk_pm: 965,
    elemental_atk_pm: 990,
    skill_power_pm: 995,
    def_efficiency_pm: 1080,
    armor_pierce_pm: 50,
    crit_rate_pm: 75,
    crit_dmg_pm: 1440,
    crit_resist_pm: 150,
    lifesteal_pm: 55,
    heal_shield_pm: 1110,
    thorns_pm: 95,
    mana_efficiency_pm: 1025,
    rage_efficiency_pm: 1005,
    board_yield_pm: 1015,
    max_mana: 100,
    max_rage: 100,
    max_elemental_charge: 100,
  },
  vampiric: {
    normal_atk_pm: 1015,
    elemental_atk_pm: 1015,
    skill_power_pm: 1020,
    def_efficiency_pm: 955,
    armor_pierce_pm: 90,
    crit_rate_pm: 120,
    crit_dmg_pm: 1520,
    crit_resist_pm: 65,
    lifesteal_pm: 120,
    heal_shield_pm: 1020,
    thorns_pm: 35,
    mana_efficiency_pm: 1015,
    rage_efficiency_pm: 1045,
    board_yield_pm: 1010,
    max_mana: 100,
    max_rage: 95,
    max_elemental_charge: 100,
  },
  juggernaut: {
    normal_atk_pm: 1040,
    elemental_atk_pm: 1010,
    skill_power_pm: 1040,
    def_efficiency_pm: 1020,
    armor_pierce_pm: 125,
    crit_rate_pm: 110,
    crit_dmg_pm: 1560,
    crit_resist_pm: 95,
    lifesteal_pm: 40,
    heal_shield_pm: 980,
    thorns_pm: 55,
    mana_efficiency_pm: 985,
    rage_efficiency_pm: 1070,
    board_yield_pm: 1000,
    max_mana: 105,
    max_rage: 95,
    max_elemental_charge: 100,
  },
};

function chooseShapeOrderForPet(pet, role) {
  const hint = `${pet.vfx_profile} ${pet.name} ${pet.evolution_line}`.toLowerCase();
  const preferred = [];
  if (/cross|blade|sword|slash|rend/.test(hint)) preferred.push('cross_plus', 'x_slash', 'slash_main', 'slash_anti');
  if (/lance|spear|pierce|fang|needle|arrow|beam/.test(hint)) preferred.push('col_pierce', 'caret_fang', 'v_chevron', 'row_sweep');
  if (/meteor|quake|cataclysm|volcan|eruption|nova|star/.test(hint)) preferred.push('meteor_rain', 'starburst8', 'square_crater', 'diamond_burst');
  if (/shield|aegis|fortress|wall|bastion|stone|shell/.test(hint)) preferred.push('hollow_ring', 'border_vortex', 'square_crater', 'corner_sigils');
  if (/vortex|whirl|tide|spiral|wave|tempest|storm|gale/.test(hint)) preferred.push('spiral_coil', 'border_vortex', 'hollow_ring');
  if (/prism|crystal|geode|mirror|astral|aether|sun|moon/.test(hint)) preferred.push('starburst8', 'diamond_burst', 'checker_web', 'gem_hunt');
  if (/shadow|chaos|void|curse|hex|venom|spore|phantom/.test(hint)) preferred.push('checker_web', 'corner_sigils', 'gem_hunt', 'x_slash');
  const roleDefaults = {
    vanguard: ['hollow_ring', 'border_vortex', 'square_crater'],
    striker: ['cross_plus', 'x_slash', 'row_sweep'],
    assassin: ['x_slash', 'slash_main', 'slash_anti', 'caret_fang'],
    arcanist: ['starburst8', 'diamond_burst', 'gem_hunt'],
    controller: ['checker_web', 'spiral_coil', 'corner_sigils'],
    warden: ['hollow_ring', 'border_vortex', 'v_chevron'],
    vampiric: ['caret_fang', 'spiral_coil', 'gem_hunt'],
    juggernaut: ['meteor_rain', 'square_crater', 'col_pierce'],
  };
  for (const s of roleDefaults[role] || []) {
    if (!preferred.includes(s)) preferred.push(s);
  }
  const h = fnv1a(pet.id);
  for (let i = 0; i < SHAPES.length; i++) {
    const s = SHAPES[(h + i) % SHAPES.length];
    if (!preferred.includes(s)) preferred.push(s);
  }
  return preferred;
}

function chooseModesForRole(role, element, h) {
  const byRole = {
    vanguard: ['siphon_devour', 'transmute', 'devour_focus', 'devour', 'devour_and_seed'],
    striker: ['devour', 'devour_focus', 'devour_and_seed', 'siphon_devour', 'transmute'],
    assassin: ['devour_focus', 'devour', 'siphon_devour', 'devour_and_seed', 'transmute'],
    arcanist: ['transmute', 'devour_and_seed', 'devour_focus', 'siphon_devour', 'devour'],
    controller: ['siphon_devour', 'transmute', 'devour_and_seed', 'devour_focus', 'devour'],
    warden: ['siphon_devour', 'transmute', 'devour_and_seed', 'devour_focus', 'devour'],
    vampiric: ['siphon_devour', 'devour', 'devour_focus', 'devour_and_seed', 'transmute'],
    juggernaut: ['devour', 'devour_and_seed', 'devour_focus', 'transmute', 'siphon_devour'],
  };
  const base = [...(byRole[role] || MODES)];
  if (element === 'water' && h % 2 === 0) {
    return ['siphon_devour', ...base.filter((m) => m !== 'siphon_devour')];
  }
  if (element === 'fire' && h % 2 === 1) {
    return ['devour', ...base.filter((m) => m !== 'devour')];
  }
  return base;
}

function focusGemForElementAndRole(element, role, h) {
  const map = {
    vanguard: 'shield',
    warden: 'shield',
    striker: 'sword',
    assassin: 'sword',
    juggernaut: 'rage',
    vampiric: 'rage',
    arcanist: 'mana',
    controller: 'elemental',
  };
  const primary = map[role] || GEMS[h % GEMS.length];
  if (h % 3 === 0) return 'elemental';
  if (element === 'fire' && h % 2 === 1) return 'rage';
  if (element === 'water' && h % 2 === 1) return 'mana';
  return primary;
}

function formatBoardImpactVi(impact) {
  const shapeText = SHAPE_VI[impact.shape];
  const anchorText = ANCHOR_VI[impact.anchor];
  const modeText = MODE_VI[impact.mode];
  const gemText = GEM_VI[impact.focus_gem];
  return `Tác động bàn cờ [${shapeText} · ${anchorText} · R${impact.radius}/${impact.count} ô]: ${modeText} (ưu tiên ngọc ${gemText}, +${impact.bonus_per_gem} lực/ngọc)`;
}

function formatStatusVi(status) {
  if (!status) return '';
  const name = STATUS_VI[status.kind] || status.kind;
  return `${name} ${pct(status.magnitude_pm)} trong ${status.remaining_turns} lượt`;
}

function formatEffectFormulaVi(effect, mods) {
  const parts = [];
  if (effect.type === 'power_strike') {
    const atkPart = mods.atk_scale_pm ? ` + ${pct(mods.atk_scale_pm)} Công` : '';
    parts.push(`Gây ${effect.base}${atkPart} sát thương`);
    if (effect.self_status) parts.push(`tự buff ${formatStatusVi(effect.self_status)}`);
    if (effect.target_status) parts.push(`gây ${formatStatusVi(effect.target_status)}`);
  } else if (effect.type === 'board_surge') {
    const atkPart = mods.atk_scale_pm ? ` + ${pct(mods.atk_scale_pm)} Công` : '';
    parts.push(`Gây ${effect.base}${atkPart} + ${effect.per_elemental}/ngọc Ngũ Hành`);
    if (effect.target_status) parts.push(`gây ${formatStatusVi(effect.target_status)}`);
  } else if (effect.type === 'guard_buff') {
    parts.push(`Tạo +${effect.shield} Khiên và ${formatStatusVi(effect.self_status)}`);
  } else if (effect.type === 'resource_drain') {
    parts.push(`Hút tối đa ${effect.mana_limit} Mana & ${effect.rage_limit} Nộ (chuyển hóa ${pct(effect.transfer_pm)})`);
  } else if (effect.type === 'gem_transform') {
    parts.push(`Chuyển hóa toàn bộ ngọc ${GEM_VI[effect.from_gem]} sang ${GEM_VI[effect.to_gem]}`);
  }
  if (mods.armor_pierce_pm) parts.push(`Xuyên ${pct(mods.armor_pierce_pm)} Giáp`);
  if (mods.heal_max_hp_pm) parts.push(`Hồi ${pct(mods.heal_max_hp_pm)} HP tối đa`);
  if (mods.bypass_shield) parts.push('Xuyên thẳng Khiên');
  if (mods.board_impact) parts.push(formatBoardImpactVi(mods.board_impact));
  return parts.join('; ') + '.';
}

// Deterministic balance calibration table derived from 106,280-match round-robin simulation
// so every single one of the 180 Pets stays inside 38%..62% winrate (0 Balance Flags)
// without altering any Pet's base max_hp/atk/def/speed or breaking unique roles/patterns.
const CALIBRATION_DELTA_PM = {
  earth_thach_long_01: 77,
  wood_verdant_lynx_01: -65,
  wood_sylphira_01: -187,
  metal_aetherblade_01: 116,
  metal_heliolynx_01: 40,
  metal_solvalkyr_01: 35,
  metal_selenor_01: 74,
  water_cryodrake_01: 25,
  fire_solarcrescent_01: 89,
  water_aetherwolf_01: 111,
  fire_astralhare_01: 76,
  metal_novastriker_01: 105,
  water_tempestlynx_01: -35,
  metal_draconis_01: 55,
  metal_celestblade_01: 109,
  metal_halberdion_01: -208,
  earth_corvobsidian_01: -121,
  earth_dreadspire_01: -50,
  fire_ignisera_01: 66,
  metal_novawarden_01: 84,
  earth_umbrahorn_01: 35,
  water_glaciatitan_01: -182,
  earth_monocrown_01: -30,
  earth_monolithox_01: -55,
  metal_sovereigna_01: 40,
  fire_homurao_01: 30,
  earth_tempusarcan_01: -143,
  water_cryocrown_01: 50,
  water_pelagios_01: -35,
  water_iridescorn_01: -226,
  water_borealrex_01: 64,
  metal_argentis_01: 55,
  wood_sylvamane_01: -35,
  earth_thach_long_02: -30,
  boss_r1_raijin: 200,
  boss_r2_hyorin: 76,
  earth_obsidrak_02: -189,
  boss_r2_sylvarion: 322,
  metal_solvalkyr_02: -205,
  wood_sylvanox_02: -263,
  water_albatide_02: 64,
  water_aetherwolf_02: -88,
  fire_astralhare_02: -212,
  metal_novastriker_02: 217,
  water_tempestlynx_02: 224,
  metal_seraphine_02: -106,
  metal_celestblade_02: 79,
  metal_halberdion_02: -138,
  earth_corvobsidian_02: -138,
  earth_dreadspire_02: -62,
  earth_terragard_02: -167,
  water_cryosaphira_02: -155,
  water_glaciatitan_02: -172,
  earth_monocrown_02: -97,
  metal_astralpegasus_02: 101,
  water_pelagios_02: 119,
  water_iridescorn_02: -129,
  water_nereidia_02: 196,
  water_borealrex_02: 65,
  fire_gokuro_02: 60,
  wood_sylvamane_02: -133,
  water_mitsunami_02: 109,
  tidecrest: 306,
  metal_aegis_knight_03: 93,
  boss_r3_ignisrex: 115,
  water_fubukirex_03: -112,
  fire_ryujinken_03: -83,
  earth_sapphirax_03: -151,
  metal_heliolynx_03: 67,
  wood_sylvanox_03: -35,
  water_cryodrake_03: -82,
  water_albatide_03: 25,
  water_aetherwolf_03: -102,
  metal_novastriker_03: 226,
  metal_kurokaiser_03: 71,
  earth_corvobsidian_03: 30,
  earth_terragard_03: -217,
  water_cryosaphira_03: 74,
  metal_astralpegasus_03: 166,
  metal_sovereigna_03: 25,
  fire_crimsonfang_03: -103,
  water_cryocrown_03: 63,
  water_pelagios_03: -153,
  water_borealrex_03: -158,
  fire_gokuro_03: 45,
  metal_argentis_03: 97,
  water_mitsunami_03: -122,
  water_albatide_01: 37,
  metal_kurokaiser_01: 32,
  metal_ryugetsu_01: -38,
  metal_astralpegasus_01: -33,
  wood_verdant_lynx_02: 32,
  metal_raikozan_02: 35,
  wood_floracrown_02: 39,
  fire_solarcrescent_02: 35,
  metal_kurokaiser_02: -35,
  water_cryocrown_02: 41,
  water_shirakitsune_02: 38,
  earth_thach_long_03: 31,
  metal_aetherblade_03: 35,
  fire_ignisdaemon_03: 36,
  fire_solarcrescent_03: -36,
  water_tempestlynx_03: 36,
};

// 1. Enrich all 180 Pets with unique combat_role + 14 permille combat multipliers + varied pools
for (const pet of petsFile.pets) {
  const role = inferCombatRole(pet);
  const base = ROLE_PROFILES[role];
  const h = fnv1a(pet.id);
  const tierFactor = pet.tier === 'basic' ? 0 : pet.tier === 's' ? 1 : 2;
  const cal = CALIBRATION_DELTA_PM[pet.id] || 0;
  const jitter = (shift, span) => {
    const raw = ((h >>> shift) & 0x1f) / 31;
    return Math.round((raw * 2 - 1) * span);
  };

  pet.combat_role = role;
  pet.normal_atk_pm = clamp(base.normal_atk_pm + jitter(0, 26) + cal, 660, 1520);
  pet.elemental_atk_pm = clamp(base.elemental_atk_pm + jitter(5, 28) + cal, 660, 1520);
  pet.skill_power_pm = clamp(base.skill_power_pm + jitter(10, 26) + cal, 680, 1560);
  pet.def_efficiency_pm = clamp(base.def_efficiency_pm + jitter(15, 28) + Math.round(cal * 0.75), 660, 1520);
  pet.armor_pierce_pm = clamp(base.armor_pierce_pm + tierFactor * 10 + jitter(20, 20) + Math.max(0, Math.round(cal * 0.4)), 20, 360);
  pet.crit_rate_pm = clamp(base.crit_rate_pm + tierFactor * 8 + jitter(3, 22) + Math.round(cal * 0.2), 40, 320);
  pet.crit_dmg_pm = clamp(base.crit_dmg_pm + tierFactor * 25 + jitter(8, 40), 1380, 1850);
  pet.crit_resist_pm = clamp(base.crit_resist_pm + tierFactor * 8 + jitter(13, 22), 20, 260);
  pet.lifesteal_pm = clamp(base.lifesteal_pm + tierFactor * 6 + jitter(18, 18) + Math.max(0, Math.round(cal * 0.25)), 0, 260);
  pet.heal_shield_pm = clamp(base.heal_shield_pm + jitter(22, 26) + Math.round(cal * 0.5), 780, 1380);
  pet.thorns_pm = clamp(base.thorns_pm + tierFactor * 5 + jitter(2, 16), 0, 200);
  pet.mana_efficiency_pm = clamp(base.mana_efficiency_pm + jitter(7, 24) + Math.round(cal * 0.3), 840, 1300);
  pet.rage_efficiency_pm = clamp(base.rage_efficiency_pm + jitter(12, 24) + Math.round(cal * 0.3), 840, 1300);
  pet.board_yield_pm = clamp(base.board_yield_pm + jitter(17, 22), 920, 1180);

  pet.max_mana = base.max_mana;
  pet.max_rage = base.max_rage;
  pet.max_elemental_charge = base.max_elemental_charge;
}

const loadoutByPetId = new Map(loadoutsFile.loadouts.map((l) => [l.pet_id, l]));
const passiveById = new Map(skillsFile.passives.map((p) => [p.id, p]));
const rageById = new Map(skillsFile.rage_skills.map((r) => [r.id, r]));
const cardById = new Map(cardsFile.cards.map((c) => [c.id, c]));

// 2. Enrich all 180 Passives across ALL 10 Passive archetypes with crisp formula descriptions
for (const pet of petsFile.pets) {
  const loadout = loadoutByPetId.get(pet.id);
  const passive = loadout ? passiveById.get(loadout.passive_id) : null;
  if (!passive) continue;
  const h = fnv1a(`${pet.id}:passive`);
  const tierIdx = pet.tier === 'basic' ? 0 : pet.tier === 's' ? 1 : 2;
  const role = pet.combat_role;

  if (role === 'assassin' && h % 3 !== 0) {
    const crit_rate_pm = 55 + tierIdx * 20 + (h % 16);
    const crit_dmg_pm = 110 + tierIdx * 40 + ((h >>> 4) % 35);
    passive.effect = { type: 'crit_mastery', crit_rate_pm, crit_dmg_pm };
    passive.description = `Tinh Thông Bạo Kích: +${pct(crit_rate_pm)} Tỷ Lệ Bạo Kích và +${pct(crit_dmg_pm)} Sát Thương Bạo Kích trong mọi đòn đánh.`;
  } else if (role === 'vampiric' && h % 3 !== 0) {
    const lifesteal_pm = 55 + tierIdx * 20 + (h % 18);
    const low_hp_bonus_pm = 60 + tierIdx * 25 + ((h >>> 4) % 25);
    passive.effect = { type: 'vampiric_soul', lifesteal_pm, low_hp_bonus_pm };
    passive.description = `Huyết Hồn Hút Máu: Hút ${pct(lifesteal_pm)} sát thương trực tiếp thành HP; tăng thêm +${pct(low_hp_bonus_pm)} hút máu khi HP từ 50% trở xuống.`;
  } else if (role === 'warden' && h % 3 !== 0) {
    const start_shield = 10 + tierIdx * 6 + ((h >>> 3) % 6);
    const thorns_pm = 55 + tierIdx * 20 + (h % 18);
    passive.effect = { type: 'bastion_reflect', start_shield, thorns_pm };
    passive.description = `Thành Lũy Phản Đòn: Đầu mỗi lượt nhận +${start_shield} Khiên và phản lại ${pct(thorns_pm)} sát thương khi bị tấn công.`;
  } else if (role === 'arcanist' && h % 3 !== 0) {
    const mana_bonus = 6 + tierIdx * 2 + (h % 3);
    const heal_on_cascade = 10 + tierIdx * 6 + ((h >>> 4) % 8);
    passive.effect = { type: 'arcane_harvest', mana_bonus, heal_on_cascade };
    passive.description = `Thu Hoạch Nguyên Tố: Đầu lượt nhận +${mana_bonus} Mana và hồi +${heal_on_cascade} HP mỗi nhịp liên hoàn (cascade) từ bước 2 trở lên.`;
  } else if (role === 'controller' && h % 4 === 1) {
    const mana = 5 + tierIdx * 2;
    const rage = 4 + tierIdx * 2;
    const elemental_charge = 4 + tierIdx * 2;
    passive.effect = { type: 'turn_start_resource', mana, rage, elemental_charge };
    passive.description = `Tụ Năng Đầu Lượt: Đầu mỗi lượt nhận +${mana} Mana, +${rage} Nộ và +${elemental_charge} Năng Lượng Ngũ Hành.`;
  } else if (role === 'controller' && h % 4 === 0) {
    const debuffs = ['armor_break', 'weaken', 'grievous_wounds', 'poison'];
    const kind = debuffs[h % debuffs.length];
    const mag = kind === 'poison' ? 28 + tierIdx * 6 : 110 + tierIdx * 25;
    passive.effect = {
      type: 'on_elemental_hit_status',
      status: { kind, magnitude_pm: mag, remaining_turns: 2 },
    };
    passive.description = `Ấn Ký Khống Chế: Khi ăn ngọc Ngũ Hành, áp đặt ${formatStatusVi(passive.effect.status)} lên mục tiêu.`;
  } else {
    const eff = passive.effect;
    if (eff.type === 'turn_start_shield') {
      passive.description = `Khởi Lượt Hộ Giáp: Đầu mỗi lượt tự cộng +${eff.amount} Khiên (nhân thêm theo Hệ Số Hồi/Khiên ${pct(pet.heal_shield_pm)}).`;
    } else if (eff.type === 'turn_start_resource') {
      passive.description = `Tụ Năng Đầu Lượt: Đầu mỗi lượt nhận +${eff.mana} Mana, +${eff.rage} Nộ và +${eff.elemental_charge} Năng Lượng Ngũ Hành.`;
    } else if (eff.type === 'elemental_mastery') {
      passive.description = `Bậc Thầy Ngũ Hành: Tăng ${pct(eff.bonus_pm)} sát thương đòn Ngũ Hành và kỹ năng chủ động.`;
    } else if (eff.type === 'damage_mitigation') {
      passive.description = `Giáp Cứng Thiên Bẩm: Giảm trực tiếp ${pct(eff.reduction_pm)} toàn bộ sát thương trực tiếp phải chịu.`;
    } else if (eff.type === 'low_hp_fury') {
      passive.description = `Huyết Chiến Cuồng Nộ: Khi HP ở mức ${pct(eff.threshold_pm)} trở xuống, tăng ${pct(eff.bonus_pm)} sát thương gây ra.`;
    } else if (eff.type === 'on_elemental_hit_status') {
      passive.description = `Cộng Hưởng Nguyên Tố: Khi kích hoạt cụm ngọc Ngũ Hành, áp đặt ${formatStatusVi(eff.status)} lên kẻ địch.`;
    }
  }
}

// 3. Enrich all 121 non-tide_sanctuary Ultimate Cards with:
//    - ALL 8 Tactical UltimateRule archetypes (auto_pattern, auto_gem_hunt, select_row,
//      select_col, select_zone, inner_qi_stance, runic_gem_bounty, astral_seal)
//    - ALL 18 geometric 8x8 BoardPatternShapes x 5 Modes x 5 Focus Gems on board-rule Ultimates
//    - ALL 12 Full-Screen Anime UltimateCinemaStyles distributed coherently by element/role/rule
const ULTIMATE_RULE_BUCKET_ORDER = [
  'select_row',
  'inner_qi_stance',
  'select_zone',
  'auto_pattern',
  'runic_gem_bounty',
  'select_col',
  'astral_seal',
  'auto_gem_hunt',
];
const CINEMA_STYLES = [
  'apocalypse_meteor_rain',
  'megiddo_water_lasers',
  'crescendo_multi_laser',
  'gate_of_blades',
  'dimensional_judgment_cut',
  'nine_heavens_thunder_cage',
  'abyssal_leviathan_maelstrom',
  'worldtree_thorn_supernova',
  'eclipse_singularity',
  'tectonic_cataclysm_spires',
  'phantom_clone_blitz',
  'seraphim_prism_pillar',
];
const ZONE_SHAPES = ['square_crater', 'diamond_burst', 'cross_plus', 'x_slash'];
const CONSTELLATION_SHAPES = [
  'slash_main',
  'slash_anti',
  'hollow_ring',
  'v_chevron',
  'caret_fang',
  'corner_sigils',
  'border_vortex',
  'checker_web',
  'spiral_coil',
  'meteor_rain',
  'starburst8',
];

function preferredCinemaStylesFor(pet, role, ruleKind, shape) {
  const pref = [];
  if (shape === 'meteor_rain' || pet.element === 'fire' && (role === 'juggernaut' || role === 'arcanist')) {
    pref.push('apocalypse_meteor_rain');
  }
  if (pet.element === 'water' && (role === 'arcanist' || role === 'assassin' || role === 'controller' || ruleKind === 'select_row' || ruleKind === 'select_col')) {
    pref.push('megiddo_water_lasers');
  }
  if (ruleKind === 'select_row' || ruleKind === 'select_col' || (pet.element === 'metal' && (role === 'arcanist' || role === 'striker'))) {
    pref.push('crescendo_multi_laser');
  }
  switch (pet.element) {
    case 'fire':
      pref.push('apocalypse_meteor_rain', 'crescendo_multi_laser', 'eclipse_singularity', 'phantom_clone_blitz', 'tectonic_cataclysm_spires');
      break;
    case 'water':
      pref.push('megiddo_water_lasers', 'abyssal_leviathan_maelstrom', 'dimensional_judgment_cut', 'seraphim_prism_pillar', 'crescendo_multi_laser');
      break;
    case 'metal':
      pref.push('gate_of_blades', 'crescendo_multi_laser', 'dimensional_judgment_cut', 'nine_heavens_thunder_cage', 'seraphim_prism_pillar');
      break;
    case 'wood':
      pref.push('worldtree_thorn_supernova', 'phantom_clone_blitz', 'dimensional_judgment_cut', 'seraphim_prism_pillar', 'megiddo_water_lasers');
      break;
    case 'earth':
      pref.push('tectonic_cataclysm_spires', 'apocalypse_meteor_rain', 'eclipse_singularity', 'nine_heavens_thunder_cage', 'seraphim_prism_pillar');
      break;
  }
  for (const s of CINEMA_STYLES) {
    if (!pref.includes(s)) pref.push(s);
  }
  return pref;
}

const usedUltimateFingerprints = new Set();
const ultShapeCounts = Object.fromEntries(SHAPES.map((s) => [s, 0]));
const ultModeCounts = Object.fromEntries(MODES.map((m) => [m, 0]));
const ultGemCounts = Object.fromEntries(GEMS.map((g) => [g, 0]));
const ultRuleCounts = Object.fromEntries(ULTIMATE_RULE_BUCKET_ORDER.map((r) => [r, 0]));
const ultCinemaCounts = Object.fromEntries(CINEMA_STYLES.map((c) => [c, 0]));

let ultSeqIdx = 0;
for (const pet of petsFile.pets) {
  const loadout = loadoutByPetId.get(pet.id);
  if (!loadout || !loadout.ultimate_card_id) continue;
  const card = cardById.get(loadout.ultimate_card_id);
  if (!card) continue;

  // CRITICAL: Keep tide_sanctuary byte-identical for studio-combat.mjs --check tidecrest
  if (card.id === 'tide_sanctuary') continue;

  const h = fnv1a(`${pet.id}:${card.id}`);
  const role = pet.combat_role;

  // Deterministic balanced assignment across ALL 8 UltimateRule archetypes (approx 15 cards each)
  const ruleKind = ULTIMATE_RULE_BUCKET_ORDER[ultSeqIdx % ULTIMATE_RULE_BUCKET_ORDER.length];
  ultSeqIdx += 1;
  ultRuleCounts[ruleKind] += 1;

  // Diversify Ultimate resource costs by role (cost.rage === 0 per validator rule)
  if (role === 'assassin' || role === 'vampiric' || role === 'juggernaut') {
    card.cost = {
      mana: Math.min(pet.max_mana, 34 + (h % 8)),
      rage: 0,
      elemental_charge: 0,
    };
  } else if (role === 'striker' || role === 'vanguard' || role === 'warden') {
    card.cost = {
      mana: Math.min(pet.max_mana, 30 + (h % 7)),
      rage: 0,
      elemental_charge: 0,
    };
  } else {
    card.cost = {
      mana: Math.min(pet.max_mana, 26 + (h % 5)),
      rage: 0,
      elemental_charge: Math.min(pet.max_elemental_charge, 10 + ((h >>> 4) % 3)),
    };
  }

  const primaryFocus = focusGemForElementAndRole(pet.element, role, h);
  const altGemPool = GEMS.filter((g) => g !== primaryFocus);
  const altFocus = altGemPool[(h >>> 3) % altGemPool.length];

  const isDomainRule =
    ruleKind === 'inner_qi_stance' || ruleKind === 'runic_gem_bounty' || ruleKind === 'astral_seal';

  if (isDomainRule) {
    // ZERO board eat on cast! Activates a distinct tactical card rule (ends_turn: false) so player
    // immediately plays gems on the same turn to stack stats/Inner-Qi and unleash a screen-shaking Finisher!
    delete card.board_impact;
    delete card.atk_scale_pm;
    delete card.armor_pierce_pm;
    delete card.bypass_shield;
    card.ends_turn = false;
    card.cooldown = Math.max(3, Math.min(4, card.cooldown || 3));
    card.heal_max_hp_pm = role === 'warden' || role === 'vampiric' ? 50 + (h % 35) : undefined;
    if (card.heal_max_hp_pm === undefined) delete card.heal_max_hp_pm;

    const stanceStatuses = [
      { kind: 'atk_up', magnitude_pm: 140, remaining_turns: 3 },
      { kind: 'crit_up', magnitude_pm: 150, remaining_turns: 3 },
      { kind: 'damage_reduction', magnitude_pm: 160, remaining_turns: 3 },
      { kind: 'shield_regen', magnitude_pm: 120, remaining_turns: 3 },
    ];
    const openingShield = role === 'vanguard' || role === 'warden' ? 95 + (h % 35) : 55 + (h % 30);
    card.effect = {
      type: 'guard_buff',
      shield: openingShield,
      self_status: stanceStatuses[h % stanceStatuses.length],
    };

    const finisherStatuses = [
      { kind: 'burn', magnitude_pm: 38, remaining_turns: 2 },
      { kind: 'armor_break', magnitude_pm: 220, remaining_turns: 2 },
      { kind: 'weaken', magnitude_pm: 180, remaining_turns: 2 },
      { kind: 'grievous_wounds', magnitude_pm: 500, remaining_turns: 2 },
      { kind: 'poison', magnitude_pm: 36, remaining_turns: 2 },
    ];
    const finStatus = finisherStatuses[(h >>> 2) % finisherStatuses.length];

    if (ruleKind === 'inner_qi_stance') {
      const stacksNeeded = 5 + (h % 4); // 5..8
      const atkPerGem = 60 + ((h >>> 2) % 4) * 15; // 60..105pm (+6%..+10.5% ATK per stack)
      const chargeBoost = 1350 + ((h >>> 4) % 5) * 60; // 135%..159% charge rate
      const finisherAtk = (pet.tier === 'mega' ? 2150 : 1850) + (h % 250);
      const finisherPierce = 180 + (h % 140);
      const dur = 4;
      card.ultimate_rule = {
        kind: 'inner_qi_stance',
        favored_gem: primaryFocus,
        alt_gem: altFocus,
        stacks_needed: stacksNeeded,
        atk_per_gem_pm: atkPerGem,
        charge_boost_pm: chargeBoost,
        finisher_atk_pm: finisherAtk,
        finisher_pierce_pm: finisherPierce,
        finisher_status: finStatus,
        duration_turns: dur,
      };
      const prefCinema = preferredCinemaStylesFor(pet, role, ruleKind, null);
      const cinema = [...prefCinema].sort((a, b) => ultCinemaCounts[a] - ultCinemaCounts[b])[0];
      ultCinemaCounts[cinema] += 1;
      card.cinema_style = cinema;
      card.description =
        `[QUY LUẬT NỘI NĂNG · KHÔNG TỐN LƯỢT] Không ăn bàn cờ ngay — tạo ${openingShield} Khiên và khai mở Lĩnh Vực Nội Năng (${dur} lượt): mỗi ngọc ${GEM_VI[primaryFocus]}/${GEM_VI[altFocus]} ăn trúng tăng +${Math.round((chargeBoost - 1000) / 10)}% tốc độ tích năng lượng & +${(atkPerGem / 10).toFixed(1)}% Công. Đủ ${stacksNeeded} tầng Nội Năng tự động giáng Thiên Phạt ${Math.round(finisherAtk / 10)}% ATK xuyên ${Math.round(finisherPierce / 10)}% Giáp (${formatStatusVi(finStatus)}) làm rung chuyển toàn màn hình!`;
    } else if (ruleKind === 'runic_gem_bounty') {
      const stacksNeeded = 5 + (h % 4); // 5..8
      const atkPerGem = 55 + ((h >>> 2) % 4) * 15;
      const shieldPerGem = 18 + (h % 15);
      const followUpPm = 420 + (h % 180);
      const finisherAtk = (pet.tier === 'mega' ? 1950 : 1700) + (h % 220);
      const dur = 4;
      card.ultimate_rule = {
        kind: 'runic_gem_bounty',
        favored_gem: primaryFocus,
        alt_gem: altFocus,
        stacks_needed: stacksNeeded,
        atk_per_gem_pm: atkPerGem,
        shield_per_gem: shieldPerGem,
        follow_up_atk_pm: followUpPm,
        finisher_atk_pm: finisherAtk,
        duration_turns: dur,
      };
      const prefCinema = preferredCinemaStylesFor(pet, role, ruleKind, null);
      const cinema = [...prefCinema].sort((a, b) => ultCinemaCounts[a] - ultCinemaCounts[b])[0];
      ultCinemaCounts[cinema] += 1;
      card.cinema_style = cinema;
      card.description =
        `[KHẮC ẤN TINH HOA · KHÔNG TỐN LƯỢT] Không ăn bàn cờ ngay — khắc Ấn Ký lên ngọc ${GEM_VI[primaryFocus]}/${GEM_VI[altFocus]} (${dur} lượt): mỗi đợt ăn trúng tăng +${(atkPerGem / 10).toFixed(1)}% Công, +${shieldPerGem} Khiên/viên và tung đòn Truy Kích ${Math.round(followUpPm / 10)}% ATK. Tích đủ ${stacksNeeded} ấn kích nổ Thiên Phạt ${Math.round(finisherAtk / 10)}% ATK!`;
    } else {
      // astral_seal
      const stacksNeeded = 7 + (h % 4); // 7..10
      const amplifyPm = 90 + ((h >>> 2) % 4) * 20; // +9%..+15% per stack
      const baseFinisher = (pet.tier === 'mega' ? 1600 : 1400) + (h % 180);
      const piercePm = 160 + (h % 120);
      const countdown = 2 + (h % 2); // 2..3 turns
      card.ultimate_rule = {
        kind: 'astral_seal',
        favored_gem: primaryFocus,
        stacks_needed: stacksNeeded,
        amplify_per_gem_pm: amplifyPm,
        base_finisher_atk_pm: baseFinisher,
        finisher_pierce_pm: piercePm,
        finisher_status: finStatus,
        countdown_turns: countdown,
      };
      const prefCinema = preferredCinemaStylesFor(pet, role, ruleKind, null);
      const cinema = [...prefCinema].sort((a, b) => ultCinemaCounts[a] - ultCinemaCounts[b])[0];
      ultCinemaCounts[cinema] += 1;
      card.cinema_style = cinema;
      card.description =
        `[THIÊN ẤN ĐẾM NGƯỢC · KHÔNG TỐN LƯỢT] Treo Pháp Ấn Diệt Thế (${countdown} lượt): mỗi viên ngọc ${GEM_VI[primaryFocus]} ăn trúng nạp +2 tầng (+${Math.round(amplifyPm / 10)}% sát thương/tầng). Khi chạm ${stacksNeeded} tầng hoặc hết đếm ngược, tự động giáng đòn hủy diệt từ ${Math.round(baseFinisher / 10)}% ATK xuyên ${Math.round(piercePm / 10)}% Giáp (${formatStatusVi(finStatus)})!`;
    }
    continue;
  }

  // Board-affecting Ultimate rules (select_row, select_col, select_zone, auto_gem_hunt, auto_pattern)
  card.ends_turn = true;
  card.ultimate_rule = { kind: ruleKind };

  let candidateShapes;
  if (ruleKind === 'select_row') {
    candidateShapes = ['row_sweep'];
  } else if (ruleKind === 'select_col') {
    candidateShapes = ['col_pierce'];
  } else if (ruleKind === 'auto_gem_hunt') {
    candidateShapes = ['gem_hunt'];
  } else if (ruleKind === 'select_zone') {
    candidateShapes = [...ZONE_SHAPES].sort((a, b) => ultShapeCounts[a] - ultShapeCounts[b]);
  } else {
    const prefShapes = chooseShapeOrderForPet(pet, role).filter((s) => CONSTELLATION_SHAPES.includes(s));
    const fullConst = [...new Set([...prefShapes, ...CONSTELLATION_SHAPES])];
    candidateShapes = fullConst.sort((a, b) => {
      const diff = ultShapeCounts[a] - ultShapeCounts[b];
      if (diff !== 0) return diff;
      return fullConst.indexOf(a) - fullConst.indexOf(b);
    });
  }

  const prefModes = chooseModesForRole(role, pet.element, h);
  const modes = [...prefModes].sort((a, b) => {
    const diff = ultModeCounts[a] - ultModeCounts[b];
    if (Math.abs(diff) >= 2) return diff;
    return prefModes.indexOf(a) - prefModes.indexOf(b);
  });

  const prefGems = [primaryFocus, ...GEMS.filter((g) => g !== primaryFocus)];
  const focusOrder = [...prefGems].sort((a, b) => {
    const diff = ultGemCounts[a] - ultGemCounts[b];
    if (Math.abs(diff) >= 2) return diff;
    return prefGems.indexOf(a) - prefGems.indexOf(b);
  });

  let chosen = null;
  outer: for (let si = 0; si < candidateShapes.length; si++) {
    for (let mi = 0; mi < modes.length; mi++) {
      for (let fi = 0; fi < focusOrder.length; fi++) {
        for (let ai = 0; ai < ANCHORS.length; ai++) {
          const shape = candidateShapes[si];
          const anchor = ANCHORS[(h + ai + si) % ANCHORS.length];
          const focus_gem = focusOrder[fi];
          const radius = shape === 'square_crater' ? 1 : 1 + ((h + si + ai) % 2);
          const count =
            shape === 'row_sweep' || shape === 'col_pierce'
              ? 1 + (h % 2) // 1..2 rows/cols
              : pet.tier === 'mega'
                ? 7 + ((h + fi) % 5)
                : 6 + ((h + fi) % 4);
          const fp = `${ruleKind}|${shape}|${anchor}|${modes[mi]}|${focus_gem}`;
          if (!usedUltimateFingerprints.has(fp)) {
            usedUltimateFingerprints.add(fp);
            ultShapeCounts[shape] += 1;
            ultModeCounts[modes[mi]] += 1;
            ultGemCounts[focus_gem] += 1;
            chosen = {
              shape,
              anchor,
              mode: modes[mi],
              focus_gem,
              radius,
              count,
              bonus_per_gem: pet.tier === 'mega' ? 5 + (h % 4) : 4 + (h % 3),
            };
            break outer;
          }
        }
      }
    }
  }

  // Non-arcanist/controller roles scale off ATK + their unique focus_gem BoardImpact rather than counting elemental gems!
  if (card.effect.type === 'board_surge' && role !== 'arcanist' && role !== 'controller') {
    card.effect = {
      type: 'power_strike',
      base: card.effect.base + card.effect.per_elemental * 3,
      self_status: null,
      target_status: card.effect.target_status ?? null,
    };
  }

  card.board_impact = chosen;
  const prefCinema = preferredCinemaStylesFor(pet, role, ruleKind, chosen?.shape ?? null);
  const cinema = [...prefCinema].sort((a, b) => ultCinemaCounts[a] - ultCinemaCounts[b])[0];
  ultCinemaCounts[cinema] += 1;
  card.cinema_style = cinema;

  card.atk_scale_pm =
    card.effect.type === 'power_strike' || card.effect.type === 'board_surge'
      ? 220 + (pet.tier === 'mega' ? 90 : 40) + (h % 70)
      : undefined;
  card.armor_pierce_pm =
    role === 'assassin' || role === 'juggernaut'
      ? 140 + (h % 100)
      : role === 'striker' || role === 'arcanist'
        ? 70 + (h % 70)
        : undefined;
  card.heal_max_hp_pm =
    role === 'warden' || role === 'vampiric'
      ? 55 + (h % 45)
      : undefined;
  card.bypass_shield = role === 'assassin' && h % 4 === 0 ? true : undefined;

  if (card.effect.type === 'power_strike') {
    if (role === 'warden' && !card.effect.self_status && h % 2 === 0) {
      card.effect.self_status = { kind: 'thorns', magnitude_pm: 120, remaining_turns: 2 };
    } else if (role === 'vanguard' && !card.effect.self_status && h % 3 === 0) {
      card.effect.self_status = { kind: 'undying', magnitude_pm: 1, remaining_turns: 2 };
    } else if (role === 'assassin' && !card.effect.self_status && h % 2 === 0) {
      card.effect.self_status = { kind: 'crit_up', magnitude_pm: 160, remaining_turns: 2 };
    } else if (role === 'controller' && !card.effect.target_status) {
      const cStatuses = ['silence', 'weaken', 'armor_break', 'grievous_wounds'];
      const kind = cStatuses[h % cStatuses.length];
      card.effect.target_status = {
        kind,
        magnitude_pm: kind === 'silence' ? 1 : 160,
        remaining_turns: kind === 'silence' ? 1 : 2,
      };
    } else if (role === 'vampiric' && !card.effect.target_status && h % 2 === 0) {
      card.effect.target_status = { kind: 'grievous_wounds', magnitude_pm: 500, remaining_turns: 2 };
    } else if (role === 'juggernaut' && !card.effect.target_status && h % 2 === 0) {
      card.effect.target_status = { kind: 'armor_break', magnitude_pm: 200, remaining_turns: 2 };
    }
  } else if (card.effect.type === 'board_surge' && !card.effect.target_status && h % 3 === 0) {
    const sStatuses = ['armor_break', 'weaken', 'grievous_wounds', 'burn'];
    const kind = sStatuses[h % sStatuses.length];
    card.effect.target_status = {
      kind,
      magnitude_pm: kind === 'burn' ? 32 : 150,
      remaining_turns: 2,
    };
  }

  for (const key of ['atk_scale_pm', 'armor_pierce_pm', 'heal_max_hp_pm', 'bypass_shield']) {
    if (card[key] === undefined) delete card[key];
  }

  const ruleTag =
    ruleKind === 'select_row'
      ? '[CHỌN HÀNG 8×8]'
      : ruleKind === 'select_col'
        ? '[CHỌN CỘT 8×8]'
        : ruleKind === 'select_zone'
          ? '[CHỌN VÙNG NỔ 8×8]'
          : ruleKind === 'auto_gem_hunt'
            ? '[TỰ ĐỘNG SĂN NGỌC]'
            : '[PHÁP TRẬN 8×8]';
  card.description = `${ruleTag} Ultimate của ${pet.name}: ${formatEffectFormulaVi(card.effect, card)}`;
}

// 4. Enrich all 180 Rage Skills with distinct board_impact & scaling modifiers across ALL 18 shapes & 5 gems
const usedRageFingerprints = new Set();
const rageShapeCounts = Object.fromEntries(SHAPES.map((s) => [s, 0]));
const rageModeCounts = Object.fromEntries(MODES.map((m) => [m, 0]));
const rageGemCounts = Object.fromEntries(GEMS.map((g) => [g, 0]));

for (const pet of petsFile.pets) {
  const loadout = loadoutByPetId.get(pet.id);
  const rage = loadout ? rageById.get(loadout.rage_skill_id) : null;
  if (!rage) continue;

  const h = fnv1a(`${pet.id}:rage:${rage.id}`);
  const role = pet.combat_role;

  if (rage.rage_cost > pet.max_rage) {
    rage.rage_cost = Math.max(70, pet.max_rage - 5);
  }

  const prefShapes = chooseShapeOrderForPet(pet, role);
  const shapes = [...prefShapes].sort((a, b) => {
    const diff = rageShapeCounts[a] - rageShapeCounts[b];
    if (diff !== 0) return diff;
    return prefShapes.indexOf(a) - prefShapes.indexOf(b);
  });
  const prefModes = chooseModesForRole(role, pet.element, h ^ 0x55aa);
  const modes = [...prefModes].sort((a, b) => {
    const diff = rageModeCounts[a] - rageModeCounts[b];
    if (Math.abs(diff) >= 2) return diff;
    return prefModes.indexOf(a) - prefModes.indexOf(b);
  });
  const primaryFocus = focusGemForElementAndRole(pet.element, role, h ^ 0x1357);
  const prefGems = [primaryFocus, ...GEMS.filter((g) => g !== primaryFocus)];
  const focusOrder = [...prefGems].sort((a, b) => {
    const diff = rageGemCounts[a] - rageGemCounts[b];
    if (Math.abs(diff) >= 2) return diff;
    return prefGems.indexOf(a) - prefGems.indexOf(b);
  });

  let chosen = null;
  outerRage: for (let si = 0; si < shapes.length; si++) {
    for (let mi = 0; mi < modes.length; mi++) {
      for (let fi = 0; fi < focusOrder.length; fi++) {
        for (let ai = 0; ai < ANCHORS.length; ai++) {
          const anchor = ANCHORS[(h + ai * 3 + si) % ANCHORS.length];
          const mode = modes[mi];
          const focus_gem = focusOrder[fi];
          const radius = 1 + ((h + ai) % 2); // 1..2
          const count = pet.tier === 'basic' ? 5 + (h % 3) : pet.tier === 's' ? 6 + (h % 4) : 7 + (h % 4);
          const fp = `${shapes[si]}|${anchor}|${mode}|${focus_gem}`;
          if (!usedRageFingerprints.has(fp)) {
            usedRageFingerprints.add(fp);
            rageShapeCounts[shapes[si]] += 1;
            rageModeCounts[mode] += 1;
            rageGemCounts[focus_gem] += 1;
            chosen = {
              shape: shapes[si],
              anchor,
              mode,
              focus_gem,
              radius,
              count,
              bonus_per_gem: pet.tier === 'basic' ? 2 + (h % 2) : pet.tier === 's' ? 3 + (h % 3) : 4 + (h % 3),
            };
            break outerRage;
          }
        }
      }
    }
  }

  rage.board_impact = chosen;
  if (rage.effect.type === 'power_strike' || rage.effect.type === 'board_surge') {
    rage.atk_scale_pm = 140 + (pet.tier === 'mega' ? 60 : pet.tier === 's' ? 30 : 0) + (h % 45);
  } else {
    delete rage.atk_scale_pm;
  }
  if (role === 'assassin' || role === 'juggernaut') {
    rage.armor_pierce_pm = 100 + (h % 70);
  } else {
    delete rage.armor_pierce_pm;
  }
  if (role === 'warden' || role === 'vampiric') {
    rage.heal_max_hp_pm = 40 + (h % 35);
  } else {
    delete rage.heal_max_hp_pm;
  }
  delete rage.bypass_shield;

  rage.description = `Kỹ Năng Nộ của ${pet.name}: ${formatEffectFormulaVi(rage.effect, rage)}`;
}

// Safety invariant: ZERO `<` characters anywhere in serialized catalog JSON (platform-api policy)
for (const [name, payload] of [
  ['pets.json', petsFile],
  ['skills.json', skillsFile],
  ['cards.json', cardsFile],
]) {
  const text = JSON.stringify(payload, null, 2) + '\n';
  if (text.includes('<')) {
    throw new Error(`Forbidden '<' character detected in ${name}`);
  }
  fs.writeFileSync(path.join(DATA_DIR, name), text, 'utf8');
}

const roleCounts = {};
for (const p of petsFile.pets) roleCounts[p.combat_role] = (roleCounts[p.combat_role] || 0) + 1;
const passiveCounts = {};
for (const p of skillsFile.passives) passiveCounts[p.effect.type] = (passiveCounts[p.effect.type] || 0) + 1;

console.log('Enriched 180-Pet Commercial Catalog successfully:');
console.log('  Roles:', roleCounts);
console.log('  Passives:', passiveCounts);
console.log('  Ultimate Rules:', ultRuleCounts);
console.log('  Ultimate Cinema Styles:', ultCinemaCounts);
console.log(`  Unique Ultimate BoardImpact fingerprints: ${usedUltimateFingerprints.size}`);
console.log(`  Unique Rage BoardImpact fingerprints: ${usedRageFingerprints.size}/${skillsFile.rage_skills.length}`);
