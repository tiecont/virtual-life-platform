import {
  CATALOG_PROGRESSION,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  getRankIndex,
  type BoardImpact,
  type CatalogCard,
  type CatalogPet,
  type CatalogRageSkill,
  type CatalogStage,
  type CombatRole,
} from './catalog'

export const ROLE_LABELS_VI: Record<CombatRole, { title: string; badge: string; desc: string }> = {
  vanguard: {
    title: 'Tiên Phong Thiết Giáp',
    badge: 'Tiên Phong',
    desc: 'Hiệu quả Thủ & Khiên cao, kháng Bạo Kích và phản sát thương bảo vệ tuyến đầu.',
  },
  striker: {
    title: 'Chiến Đấu Sĩ Cân Bằng',
    badge: 'Đấu Sĩ',
    desc: 'Sát thương đánh thường ổn định, tích Nộ nhanh, dễ xoay chuyển mọi thế cờ.',
  },
  assassin: {
    title: 'Sát Thủ Bạo Kích',
    badge: 'Sát Thủ',
    desc: 'Tỷ lệ & Sát thương Bạo Kích vượt trội kèm Xuyên Giáp mạnh, chuyên kết liễu mục tiêu.',
  },
  arcanist: {
    title: 'Pháp Sư Ngũ Hành',
    badge: 'Pháp Sư',
    desc: 'Khuếch đại sát thương Ngũ Hành & Kỹ Năng, hồi Mana nhanh để spam Ultimate ăn bàn cờ.',
  },
  controller: {
    title: 'Khống Chế Bàn Cờ',
    badge: 'Khống Chế',
    desc: 'Tăng sản lượng ăn ngọc, áp đặt Phá Giáp / Câm Lặng / Suy Nhược phá nhịp đối thủ.',
  },
  warden: {
    title: 'Hộ Vệ Phản Đòn',
    badge: 'Hộ Vệ',
    desc: 'Khuếch đại Hồi Máu & Khiên tối đa, phản đòn gai và chống chịu cực bền bỉ.',
  },
  vampiric: {
    title: 'Huyết Chiến Hút Máu',
    badge: 'Huyết Chiến',
    desc: 'Hút máu trực tiếp từ mọi đòn đánh kết hợp Trọng Thương ngăn kẻ địch hồi phục.',
  },
  juggernaut: {
    title: 'Hủy Diệt Xuyên Giáp',
    badge: 'Hủy Diệt',
    desc: 'Sức phá giáp cao kết hợp kỹ năng Nộ & Ultimate bùng nổ diện rộng 8x8.',
  },
}

export const SHAPE_LABELS_VI: Record<string, string> = {
  row_sweep: 'Quét Ngang Liên Hoàn',
  col_pierce: 'Xuyên Cột Chấn Động',
  cross_plus: 'Thập Tự Chữ Thập (+)',
  x_slash: 'Song Chéo Chữ X',
  slash_main: 'Trảm Chéo Chính (\\)',
  slash_anti: 'Trảm Chéo Nghịch (/)',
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
}

export const ANCHOR_LABELS_VI: Record<string, string> = {
  center: 'Tâm bàn cờ',
  richest_gem: 'Cụm ngọc mục tiêu dày nhất',
  richest_attack: 'Cụm Kiếm/Ngũ Hành dày nhất',
  top_sky: 'Vòm trời phía trên',
  bottom_earth: 'Mặt đất phía dưới',
  caster_flank: 'Cánh quân mình',
  enemy_flank: 'Cánh quân địch',
}

export const MODE_LABELS_VI: Record<string, string> = {
  devour: 'Nuốt ngọc bùng nổ sát thương',
  devour_focus: 'Lọc nuốt & tăng bội ngọc mục tiêu',
  transmute: 'Chuyển hóa vùng sang ngọc mục tiêu',
  devour_and_seed: 'Phá ngọc & gieo mầm liên hoàn',
  siphon_devour: 'Nuốt ngọc hấp thụ Mana/Nộ + Khiên',
}

export const GEM_LABELS_VI: Record<string, string> = {
  sword: 'Kiếm',
  shield: 'Khiên',
  mana: 'Mana',
  rage: 'Nộ',
  elemental: 'Ngũ Hành',
}

export const ULTIMATE_RULE_LABELS_VI: Record<
  string,
  { badge: string; title: string; interactive: boolean; tone: string }
> = {
  select_row: { badge: '🎯 Chọn Hàng', title: 'Chọn Hàng 8×8', interactive: true, tone: 'target' },
  select_col: { badge: '🎯 Chọn Cột', title: 'Chọn Cột 8×8', interactive: true, tone: 'target' },
  select_zone: { badge: '🎯 Chọn Vùng', title: 'Chọn Vùng Nổ 8×8', interactive: true, tone: 'target' },
  auto_gem_hunt: { badge: '🔮 Săn Ngọc', title: 'Tự Động Truy Săn Ngọc', interactive: false, tone: 'auto' },
  auto_pattern: { badge: '✴️ Pháp Trận', title: 'Pháp Trận 8×8 Tự Động', interactive: false, tone: 'auto' },
  inner_qi_stance: { badge: '🔥 Nội Năng', title: 'Quy Luật Tích Tụ Nội Năng', interactive: false, tone: 'domain' },
  runic_gem_bounty: { badge: '💠 Khắc Ấn', title: 'Quy Luật Khắc Ấn Ngọc', interactive: false, tone: 'domain' },
  astral_seal: { badge: '⏳ Thiên Ấn', title: 'Thiên Ấn Đếm Ngược', interactive: false, tone: 'domain' },
}

export const CINEMA_STYLE_LABELS_VI: Record<string, string> = {
  apocalypse_meteor_rain: 'Mưa Thiên Thạch Toàn Màn Hình',
  megiddo_water_lasers: 'Thủy Quang Lăng Kính Megiddo',
  crescendo_multi_laser: 'Pháo Laser 4 Cấp Tăng Tiến',
  gate_of_blades: 'Vạn Kiếm Quy Tông',
  dimensional_judgment_cut: 'Không Gian Thứ Nguyên Trảm',
  nine_heavens_thunder_cage: 'Cửu Thiên Lôi Ngục',
  abyssal_leviathan_maelstrom: 'Thâm Uyên Thủy Long Quyển',
  worldtree_thorn_supernova: 'Thần Mộc Hoa Vũ Bộc Phá',
  eclipse_singularity: 'Nhật Thực Hắc Dương',
  tectonic_cataclysm_spires: 'Địa Long Phá Sơn Chấn',
  phantom_clone_blitz: 'Huyết Ảnh Thập Tự Liên Kích',
  seraphim_prism_pillar: 'Thánh Quang Lăng Kính Phán Quyết',
}

export function fmtPm(pm: number | undefined, fallback = 1000): string {
  const v = (pm ?? fallback) / 10
  return Number.isInteger(v) ? `${v}%` : `${v.toFixed(1)}%`
}

export interface PetFullSpecRow {
  group: 'core' | 'offense' | 'defense' | 'resource'
  label: string
  value: string
  formula: string
}

export function computePetFullSpecs(
  pet: CatalogPet,
  level = 1,
  starRank = 1,
): {
  role: { key: CombatRole; title: string; badge: string; desc: string }
  maxHp: number
  atk: number
  def: number
  spd: number
  meritEstimate: number
  rows: PetFullSpecRow[]
  passive: ReturnType<typeof getPetPassive>
  rage: CatalogRageSkill
  ultimate: CatalogCard | null
} {
  const lv = CATALOG_PROGRESSION.levels.find((l) => l.level === level)
  const starPm = Math.max(0, starRank - 1) * 70
  const scale = (base: number, bonusPm: number) =>
    Math.floor((base * (1000 + bonusPm + starPm)) / 1000)

  const hp = scale(pet.max_hp, lv?.hp_bonus_pm ?? 0)
  const atk = scale(pet.atk, lv?.atk_bonus_pm ?? 0)
  const def = scale(pet.def, lv?.def_bonus_pm ?? 0)
  const spd = pet.speed + Math.floor((pet.speed * (lv?.speed_bonus_pm ?? 0)) / 1000) + Math.max(0, starRank - 1) * 2
  const shield = Math.floor((pet.max_shield * (1000 + starPm / 2)) / 1000)

  const defEff = pet.def_efficiency_pm ?? 1000
  const effDef = Math.floor((def * defEff) / 1000)
  const armorMitPct = ((effDef * 12) / (1000 + effDef * 12)) * 100

  const roleKey: CombatRole = pet.combat_role ?? 'striker'
  const roleInfo = ROLE_LABELS_VI[roleKey] ?? ROLE_LABELS_VI.striker
  const critRate = (pet.crit_rate_pm ?? 100) + Math.max(0, starRank - 1) * 15
  const critDmg = (pet.crit_dmg_pm ?? 1500) + Math.max(0, starRank - 1) * 30
  const pierce = (pet.armor_pierce_pm ?? 60) + Math.max(0, starRank - 1) * 12

  const rows: PetFullSpecRow[] = [
    { group: 'core', label: 'Sinh Lực (HP)', value: hp.toLocaleString('vi-VN'), formula: `Gốc ${pet.max_hp} · Lv${level} · ${starRank}★` },
    { group: 'core', label: 'Tấn Công (ATK)', value: String(atk), formula: `Gốc ${pet.atk} · nhân đánh thường & kỹ năng` },
    { group: 'core', label: 'Phòng Thủ (DEF)', value: `${def} (Giảm ${armorMitPct.toFixed(1)}%)`, formula: `Giảm ST = (DEF × Hiệu quả Thủ × 12) / (1000 + ...)` },
    { group: 'core', label: 'Tốc Độ (SPD)', value: String(spd), formula: 'Quyết định quyền đi trước lượt 1' },
    { group: 'core', label: 'Khiên Tối Đa', value: String(shield), formula: 'Trần Khiên tích lũy từ ngọc & kỹ năng' },
    { group: 'core', label: 'Bể Mana / Nộ / NH', value: `${pet.max_mana} / ${pet.max_rage} / ${pet.max_elemental_charge}`, formula: 'Ngưỡng kích hoạt Ultimate & Kỹ năng Nộ' },

    { group: 'offense', label: 'Hệ Số Đánh Thường', value: fmtPm(pet.normal_atk_pm, 1000), formula: 'Nhân sát thương cụm ngọc Kiếm (Sword)' },
    { group: 'offense', label: 'Hệ Số Ngũ Hành', value: fmtPm(pet.elemental_atk_pm, 1000), formula: 'Nhân sát thương cụm ngọc Ngũ Hành' },
    { group: 'offense', label: 'Hệ Số Kỹ Năng', value: fmtPm(pet.skill_power_pm, 1000), formula: 'Nhân sát thương Kỹ Năng Nộ & Thẻ Ultimate' },
    { group: 'offense', label: 'Tỷ Lệ Bạo Kích', value: fmtPm(critRate, 0), formula: 'Xác suất bùng nổ Bạo Kích (trừ Kháng Bạo địch)' },
    { group: 'offense', label: 'Sát Thương Bạo Kích', value: fmtPm(critDmg, 1500), formula: 'Hệ số nhân sát thương khi nổ Bạo Kích' },
    { group: 'offense', label: 'Xuyên Giáp', value: fmtPm(pierce, 0), formula: 'Bỏ qua % Phòng Thủ hiệu dụng của mục tiêu' },

    { group: 'defense', label: 'Hiệu Quả Phòng Thủ', value: fmtPm(pet.def_efficiency_pm, 1000), formula: 'Nhân trực tiếp vào chỉ số DEF thực chiến' },
    { group: 'defense', label: 'Kháng Bạo Kích', value: fmtPm(pet.crit_resist_pm, 0), formula: 'Giảm trực tiếp Tỷ Lệ Bạo Kích của đối thủ' },
    { group: 'defense', label: 'Hút Máu (Lifesteal)', value: fmtPm(pet.lifesteal_pm, 0), formula: 'Chuyển % sát thương trực tiếp thành HP' },
    { group: 'defense', label: 'Hệ Số Hồi Máu & Khiên', value: fmtPm(pet.heal_shield_pm, 1000), formula: 'Khuếch đại mọi hiệu ứng hồi HP & tạo Khiên' },
    { group: 'defense', label: 'Phản Đòn Gai (Thorns)', value: fmtPm(pet.thorns_pm, 0), formula: 'Phản ngược % sát thương về kẻ tấn công' },

    { group: 'resource', label: 'Hiệu Suất Mana / Nộ / Bàn Cờ', value: `${fmtPm(pet.mana_efficiency_pm, 1000)} · ${fmtPm(pet.rage_efficiency_pm, 1000)} · ${fmtPm(pet.board_yield_pm, 1000)}`, formula: 'Nhân tốc độ nạp Mana, Nộ và sản lượng ngọc 8x8' },
  ]

  const baseScore = Math.floor(hp / 2) + atk * 14 + def * 12 + spd * 6 + Math.floor(shield / 2)
  const rankBonus = getRankIndex(pet.rank) * 140 + (pet.form - 1) * 110
  const meritEstimate = Math.floor(baseScore * 1.48) + (starRank - 1) * 220 + rankBonus

  return {
    role: { key: roleKey, ...roleInfo },
    maxHp: hp,
    atk,
    def,
    spd,
    meritEstimate,
    rows,
    passive: getPetPassive(pet.id),
    rage: getPetRageSkill(pet.id),
    ultimate: getPetUltimateCard(pet.id),
  }
}

/**
 * Computes the authentic Pokiwar recommended Merit (`Chiến Tích`) threshold for a PvE stage
 * directly from its enemy Pet stats, enemy level, and Boss status.
 */
export function computeStageRecommendedMerit(stage: CatalogStage): number {
  const enemy = getPet(stage.enemy_pet_id)
  const specs = computePetFullSpecs(enemy, Math.max(1, stage.enemy_level), stage.stage_kind === 'boss' ? 2 : 1)
  const factor = stage.stage_kind === 'boss' ? 1.04 : 0.86
  return Math.max(1200, Math.round((specs.meritEstimate * factor) / 50) * 50)
}

/**
 * Returns a concise Vietnamese combat trait badge for a PvE stage Boss/enemy
 * derived strictly from its authored `combat_role` and `element` (0 Pet-ID hardcoding).
 */
export function resolveStageBossTraitVi(stage: CatalogStage): string {
  const enemy = getPet(stage.enemy_pet_id)
  const role = enemy.combat_role ?? 'striker'
  if (stage.stage_kind === 'boss') {
    const bossByRole: Record<CombatRole, string> = {
      vanguard: 'Boss Thánh Giáp',
      striker: 'Boss Cuồng Chiến',
      assassin: 'Boss Sát Thủ Bạo',
      arcanist: 'Boss Pháp Trận',
      controller: 'Boss Khống Chế',
      warden: 'Boss Phản Đòn',
      vampiric: 'Boss Huyết Thệ',
      juggernaut: 'Boss Hủy Diệt',
    }
    return bossByRole[role] ?? 'Boss Thủ Lĩnh'
  }
  return ROLE_LABELS_VI[role]?.badge ?? 'Đấu Sĩ'
}

/**
 * Computes exact 8x8 affected cells for a `BoardImpact` anchored at an explicit cell `0..63`
 * (used for live interactive Row / Column / Zone targeting preview on the 8x8 board).
 */
export function previewBoardImpactCellsAtAnchor(
  impact: BoardImpact | null | undefined,
  anchorCell: number,
): { anchor: number; cells: number[] } {
  if (!impact) return { anchor: 27, cells: [] }
  const anchor = Math.max(0, Math.min(63, Math.floor(anchorCell)))
  const idx = (r: number, c: number) => r * 8 + c
  const ar = Math.floor(anchor / 8)
  const ac = anchor % 8
  const r = Math.max(1, Math.min(4, impact.radius || 2))
  const count = Math.max(1, Math.min(24, impact.count || 6))
  const set = new Set<number>()
  const mark = (rr: number, cc: number) => {
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) set.add(idx(rr, cc))
  }

  switch (impact.shape) {
    case 'row_sweep': {
      const rows = Math.max(1, Math.min(3, count))
      const start = Math.max(0, Math.min(8 - rows, ar - Math.floor(rows / 2)))
      for (let rr = start; rr < start + rows; rr++) for (let cc = 0; cc < 8; cc++) mark(rr, cc)
      break
    }
    case 'col_pierce': {
      const cols = Math.max(1, Math.min(3, count))
      const start = Math.max(0, Math.min(8 - cols, ac - Math.floor(cols / 2)))
      for (let cc = start; cc < start + cols; cc++) for (let rr = 0; rr < 8; rr++) mark(rr, cc)
      break
    }
    case 'cross_plus':
      for (let d = -r; d <= r; d++) { mark(ar + d, ac); mark(ar, ac + d) }
      break
    case 'x_slash':
      for (let d = -r; d <= r; d++) { mark(ar + d, ac + d); mark(ar + d, ac - d) }
      break
    case 'slash_main':
      for (let d = -4; d <= 4; d++) mark(ar + d, ac + d)
      break
    case 'slash_anti':
      for (let d = -4; d <= 4; d++) mark(ar + d, ac - d)
      break
    case 'diamond_burst':
      for (let dr = -r; dr <= r; dr++) for (let dc = -r; dc <= r; dc++) if (Math.abs(dr) + Math.abs(dc) <= r) mark(ar + dr, ac + dc)
      break
    case 'square_crater': {
      const rad = Math.min(r, 2)
      for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) mark(ar + dr, ac + dc)
      break
    }
    case 'hollow_ring': {
      const ring = Math.max(2, Math.min(3, r))
      for (let dr = -ring; dr <= ring; dr++) for (let dc = -ring; dc <= ring; dc++) if (Math.max(Math.abs(dr), Math.abs(dc)) === ring) mark(ar + dr, ac + dc)
      break
    }
    case 'v_chevron':
      mark(ar, ac)
      for (let d = 1; d <= Math.max(2, r); d++) { mark(ar - d, ac - d); mark(ar - d, ac + d) }
      break
    case 'caret_fang':
      mark(ar, ac)
      for (let d = 1; d <= Math.max(2, r); d++) { mark(ar + d, ac - d); mark(ar + d, ac + d) }
      break
    case 'corner_sigils':
      for (const [br, bc] of [[0, 0], [0, 6], [6, 0], [6, 6]]) {
        mark(br, bc); mark(br, bc + 1); mark(br + 1, bc); mark(br + 1, bc + 1)
      }
      break
    case 'border_vortex':
      for (let i = 0; i < 8; i++) { mark(0, i); mark(7, i); mark(i, 0); mark(i, 7) }
      break
    case 'checker_web':
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if ((dr + dc + 8) % 2 === 0) mark(ar + dr, ac + dc)
      break
    case 'spiral_coil': {
      const offsets: [number, number][] = [
        [0, 0], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1],
        [-1, 2], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [2, -1],
      ]
      for (const [dr, dc] of offsets.slice(0, Math.max(6, Math.min(16, count)))) mark(ar + dr, ac + dc)
      break
    }
    case 'starburst8': {
      const span = Math.max(2, Math.min(3, r))
      mark(ar, ac)
      for (let d = 1; d <= span; d++) {
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          if (d === 1 || dr === 0 || dc === 0 || r >= 3) mark(ar + dr * d, ac + dc * d)
        }
      }
      break
    }
    case 'meteor_rain':
    case 'gem_hunt': {
      let s = (0xa37e1201 ^ count * 2654435761) >>> 0
      const target = Math.max(6, Math.min(14, count))
      for (let i = 0; i < target * 3 && set.size < target; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0
        set.add(s % 64)
      }
      break
    }
  }
  return { anchor, cells: [...set].sort((a, b) => a - b) }
}

/**
 * Deterministic 8x8 mini-grid cell preview matching `crates/pokiwar-combat-core/src/board.rs`
 * for Pet Overview, Card Inspector, Codex, Battle Hover Preview, and Admin Combat Studio.
 */
export function previewBoardImpactCells(impact: BoardImpact | null | undefined, actor: 'player' | 'opponent' = 'player'): { anchor: number; cells: number[] } {
  if (!impact) return { anchor: 27, cells: [] }
  const idx = (r: number, c: number) => r * 8 + c
  let anchor = idx(3, 3)
  switch (impact.anchor) {
    case 'top_sky': anchor = idx(1, 3); break
    case 'bottom_earth': anchor = idx(6, 4); break
    case 'caster_flank': anchor = actor === 'player' ? idx(3, 1) : idx(3, 6); break
    case 'enemy_flank': anchor = actor === 'player' ? idx(3, 6) : idx(3, 1); break
    case 'richest_gem': anchor = idx(3, 4); break
    case 'richest_attack': anchor = idx(4, 3); break
    default: anchor = idx(3, 3)
  }
  return previewBoardImpactCellsAtAnchor(impact, anchor)
}

/** Renders a clean 8x8 HTML mini-board preview element showing exact cells affected by a BoardImpact,
 *  or a dedicated tactical Rule summary card when an Ultimate uses a zero-eat Domain Rule. */
export function buildMiniBoardGrid(
  impact: BoardImpact | null | undefined,
  compact = false,
  card?: Pick<CatalogCard, 'ultimate_rule' | 'cinema_style'> | null,
): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = compact ? 'mini-board-grid is-compact' : 'mini-board-grid'
  const rule = card?.ultimate_rule
  const ruleMeta = rule ? ULTIMATE_RULE_LABELS_VI[rule.kind] : undefined
  const cinemaLabel = card?.cinema_style ? CINEMA_STYLE_LABELS_VI[card.cinema_style] : undefined

  if (!impact) {
    wrap.className += rule ? ' is-domain-rule' : ' is-empty'
    if (rule && ruleMeta) {
      const strong = document.createElement('strong')
      strong.textContent = `${ruleMeta.badge} · ${ruleMeta.title}`
      const detail = document.createElement('small')
      if (rule.kind === 'inner_qi_stance') {
        detail.textContent = `Không ăn ngọc ngay · Ăn ${GEM_LABELS_VI[rule.favored_gem]}/${GEM_LABELS_VI[rule.alt_gem]} nạp Nội Năng (${rule.stacks_needed} tầng -> Thiên Phạt ${Math.round(rule.finisher_atk_pm / 10)}% ATK)${cinemaLabel ? ` · VFX: ${cinemaLabel}` : ''}`
      } else if (rule.kind === 'runic_gem_bounty') {
        detail.textContent = `Không ăn ngọc ngay · Ấn Ký ${GEM_LABELS_VI[rule.favored_gem]}/${GEM_LABELS_VI[rule.alt_gem]} tăng Công + Khiên + Truy Kích (${rule.stacks_needed} ấn -> Thiên Phạt)${cinemaLabel ? ` · VFX: ${cinemaLabel}` : ''}`
      } else if (rule.kind === 'astral_seal') {
        detail.textContent = `Không ăn ngọc ngay · Thiên Ấn đếm ngược ${rule.countdown_turns} lượt, ăn ${GEM_LABELS_VI[rule.favored_gem]} khuếch đại (${rule.stacks_needed} tầng bộc phá)${cinemaLabel ? ` · VFX: ${cinemaLabel}` : ''}`
      } else {
        detail.textContent = cinemaLabel ? `VFX: ${cinemaLabel}` : 'Quy luật thẻ bài đặc biệt'
      }
      wrap.append(strong, detail)
    } else {
      wrap.textContent = 'Không tác động ô 8×8'
    }
    return wrap
  }
  const { anchor, cells } = previewBoardImpactCells(impact)
  const hitSet = new Set(cells)
  const grid = document.createElement('div')
  grid.className = 'mini-board-cells'
  if (grid.dataset) grid.dataset.gem = impact.focus_gem
  for (let i = 0; i < 64; i++) {
    const cell = document.createElement('span')
    cell.className = 'mini-cell' + (hitSet.has(i) ? ' is-hit' : '') + (i === anchor ? ' is-anchor' : '')
    grid.append(cell)
  }
  const caption = document.createElement('div')
  caption.className = 'mini-board-meta'
  const titleEl = document.createElement('strong')
  titleEl.textContent = `${ruleMeta ? `${ruleMeta.badge} · ` : ''}${SHAPE_LABELS_VI[impact.shape] ?? impact.shape}`
  const descEl = document.createElement('small')
  descEl.textContent = `${MODE_LABELS_VI[impact.mode] ?? impact.mode} · ${cells.length} ô · +${impact.bonus_per_gem}/ngọc ${GEM_LABELS_VI[impact.focus_gem] ?? impact.focus_gem}${cinemaLabel ? ` · VFX: ${cinemaLabel}` : ''}`
  caption.append(titleEl, descEl)
  wrap.append(grid, caption)
  return wrap
}
