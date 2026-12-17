import {
  CATALOG_PROGRESSION,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  type BoardImpact,
  type CatalogCard,
  type CatalogPet,
  type CatalogRageSkill,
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
  const meritEstimate = Math.floor(baseScore * 1.48) + (starRank - 1) * 220 + (pet.tier !== 'basic' ? 260 : 0)

  return {
    role: { key: roleKey, ...roleInfo },
    meritEstimate,
    rows,
    passive: getPetPassive(pet.id),
    rage: getPetRageSkill(pet.id),
    ultimate: getPetUltimateCard(pet.id),
  }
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

/** Renders a clean 8x8 HTML mini-board preview element showing exact cells affected by a BoardImpact. */
export function buildMiniBoardGrid(impact: BoardImpact | null | undefined, compact = false): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = compact ? 'mini-board-grid is-compact' : 'mini-board-grid'
  if (!impact) {
    wrap.className += ' is-empty'
    wrap.textContent = 'Không tác động ô 8×8'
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
  titleEl.textContent = SHAPE_LABELS_VI[impact.shape] ?? impact.shape
  const descEl = document.createElement('small')
  descEl.textContent = `${MODE_LABELS_VI[impact.mode] ?? impact.mode} · ${ANCHOR_LABELS_VI[impact.anchor] ?? impact.anchor} · ${cells.length} ô · +${impact.bonus_per_gem}/ngọc ${GEM_LABELS_VI[impact.focus_gem] ?? impact.focus_gem}`
  caption.append(titleEl, descEl)
  wrap.append(grid, caption)
  return wrap
}
