import { useImperativeHandle, useState, type Ref } from 'react';
import styles from './studio.module.css';
import type { Body, Pet, Strike, Rig, Joint, Cue, Result, BoardImpact, CardEntry, RageSkillEntry, BespokeBadgeInfo } from './model';
import { groups, stages } from './model';
export function Field({
  title,
  value,
  change,
  min = 0,
  max = 4,
  step = 0.01,
}: {
  title: string;
  value: number;
  change: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className={styles.field}>
      <span>{title}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
      <input
        aria-label={title}
        type="number"
        min={min}
        max={max}
        step="any"
        value={Number(value.toFixed(3))}
        onChange={(e) => {
          if (e.target.validity.valid && Number.isFinite(e.target.valueAsNumber))
            change(e.target.valueAsNumber);
        }}
      />
    </label>
  );
}

const friendly: Record<string, string> = {
  max_hp: 'Máu tối đa',
  atk: 'Công',
  def: 'Giáp',
  speed: 'Tốc độ',
  max_shield: 'Khiên tối đa',
  max_mana: 'Mana tối đa',
  max_rage: 'Nộ tối đa',
  max_elemental_charge: 'Điện tích hệ',
  hp: 'Máu',
  shield: 'Khiên',
  mana: 'Mana',
  rage: 'Nộ',
  elemental_charge: 'Điện tích',
  base: 'Cơ bản',
  per_elemental: 'Mỗi ngọc hệ',
  cost: 'Chi phí',
  effect: 'Hiệu ứng',
  description: 'Mô tả',
  remaining_turns: 'Số lượt',
  cooldown: 'Hồi chiêu',
  ends_turn: 'Kết thúc lượt',
  name: 'Tên',
  magnitude_pm: 'Cường độ ‰',
  rage_cost: 'Nộ cần dùng',
  target_status: 'Trạng thái mục tiêu',
  self_status: 'Trạng thái bản thân',
  combat_role: 'Vai trò chiến đấu',
  normal_atk_pm: 'Hệ số Đánh thường ‰',
  elemental_atk_pm: 'Hệ số Ngũ hành ‰',
  skill_power_pm: 'Hệ số Kỹ năng ‰',
  def_efficiency_pm: 'Hiệu quả Thủ ‰',
  armor_pierce_pm: 'Xuyên giáp ‰',
  crit_rate_pm: 'Tỷ lệ Bạo kích ‰',
  crit_dmg_pm: 'ST Bạo kích ‰',
  crit_resist_pm: 'Kháng Bạo kích ‰',
  lifesteal_pm: 'Hút máu ‰',
  heal_shield_pm: 'Hồi máu & Khiên ‰',
  thorns_pm: 'Phản đòn gai ‰',
  mana_efficiency_pm: 'Hiệu suất Mana ‰',
  rage_efficiency_pm: 'Hiệu suất Nộ ‰',
  board_yield_pm: 'Sản lượng Bàn cờ ‰',
  no_heal: 'Khóa hồi máu',
  board_impact: 'Tác động bàn cờ 8×8',
  shape: 'Hình học quét',
  anchor: 'Điểm neo',
  mode: 'Chế độ nuốt ngọc',
  focus_gem: 'Ngọc mục tiêu',
  radius: 'Bán kính',
  count: 'Số ô/hàng',
  bonus_per_gem: 'ST cộng thêm/ngọc',
  atk_scale_pm: 'Nhân ATK ‰',
  heal_max_hp_pm: 'Hồi % Máu tối đa ‰',
  bypass_shield: 'Xuyên Khiên',
  ultimate_rule: 'Quy luật Ultimate riêng',
  cinema_style: 'Đạo diễn VFX toàn màn',
  kind: 'Loại quy luật',
  favored_gem: 'Ngọc tích Nội Năng',
  alt_gem: 'Ngọc phụ',
  stacks_needed: 'Số tầng bộc phá',
  atk_boost_pm: 'Tăng Công ‰',
  charge_boost_pm: 'Tăng tốc nạp ‰',
  finisher_atk_pm: 'Hệ số Thiên Phạt ‰',
  countdown_turns: 'Đếm ngược (lượt)',
  rows: 'Số hàng chọn',
  cols: 'Số cột chọn',
  max_gems: 'Số ngọc truy săn',
};

const ROLE_VI: Record<string, string> = {
  vanguard: 'Tiên Phong',
  striker: 'Đấu Sĩ',
  assassin: 'Sát Thủ',
  arcanist: 'Pháp Sư',
  controller: 'Khống Chế',
  warden: 'Hộ Vệ',
  vampiric: 'Huyết Chiến',
  juggernaut: 'Hủy Diệt',
};

const SHAPE_VI: Record<string, string> = {
  row_sweep: 'Quét Ngang',
  col_pierce: 'Xuyên Cột',
  cross_plus: 'Chữ Thập (+)',
  x_slash: 'Song Chéo (X)',
  slash_main: 'Chéo Chính (\\)',
  slash_anti: 'Chéo Nghịch (/)',
  diamond_burst: 'Kim Cương',
  square_crater: 'Hố Vuông Tâm',
  hollow_ring: 'Vòng Rỗng',
  v_chevron: 'Chữ V Giáng',
  caret_fang: 'Nanh Chữ ^',
  corner_sigils: 'Tứ Giác Góc',
  border_vortex: 'Xoáy Biên Cờ',
  checker_web: 'Mạng Bàn Cờ',
  spiral_coil: 'Xoáy Ốc Tâm',
  meteor_rain: 'Mưa Thiên Thạch',
  starburst8: 'Bát Phương Tinh',
  gem_hunt: 'Truy Săn Ngọc',
};

const MODE_VI: Record<string, string> = {
  devour: 'Nuốt bùng nổ ST',
  devour_focus: 'Lọc nuốt & tăng bội',
  transmute: 'Chuyển hóa ngọc',
  devour_and_seed: 'Phá & gieo mầm',
  siphon_devour: 'Hấp thụ Mana/Nộ',
};

const ULTIMATE_RULE_VI: Record<string, string> = {
  auto_pattern: 'Tự Động Hình Học 8×8',
  auto_gem_hunt: 'Tự Động Truy Săn Ngọc',
  select_row: 'Chọn Hàng 8×8',
  select_col: 'Chọn Cột 8×8',
  select_zone: 'Chọn Vùng 8×8',
  inner_qi_stance: 'Nội Năng Tụ Khí · Thiên Phạt',
  runic_gem_bounty: 'Ấn Ký Ngọc Thưởng · Truy Kích',
  astral_seal: 'Thiên Ấn Đếm Ngược · Bộc Phá',
};

const DELIVERY_MODE_VI: Record<'dash' | 'wave' | 'field', string> = {
  dash: 'Cận chiến · Lao tới chém → Nhảy lùi',
  wave: 'Tầm xa · Đứng tại chỗ bắn → Đạn tới Boss trước → Boss trúng đòn',
  field: 'Địa chấn · Dậm đất truyền sóng → Nổ dưới chân Boss',
};

const DELIVERY_TAG_VI: Record<string, string> = {
  dash: 'Cận chiến · Lao áp sát',
  wave: 'Tầm xa · Giữ vị trí',
  field: 'Địa chấn · Dậm trụ',
  body: 'Tại chỗ',
};

const IMPACT_ARCHETYPE_VI: Record<string, string> = {
  anime_cross_cleave: 'Trảm Chữ Thập Anime (X-Cleave)',
  mach_pierce_through: 'Xuyên Phá Sóng Siêu Thanh (Mach Pierce)',
  crater_pillar_shatter: 'Hố Chấn & Trụ Đá Vỡ (Crater Shatter)',
  plasma_beam_vaporize: 'Bốc Hơi Chùm Tia Plasma (Beam Vaporize)',
  tidal_frost_eruption: 'Bùng Nổ Thủy Hàn Băng (Tidal Frost)',
  arcane_chain_seal_burst: 'Ấn Xích Khóa Cổ Ngữ Nổ (Chain Seal)',
  tempest_feather_blossom_vortex: 'Lốc Vũ Đao / Hoa Cánh (Tempest Vortex)',
};

const CINEMA_STYLE_VI: Record<string, string> = {
  apocalypse_meteor_rain: 'Mưa Thiên Thạch Toàn Màn',
  megiddo_water_lasers: 'Tia Nước Khúc Xạ Megiddo',
  crescendo_multi_laser: '4 Phát Lazer Tăng Tiến',
  gate_of_blades: 'Vạn Kiếm Quy Tông',
  dimensional_judgment_cut: 'Trảm Không Gian Phán Quyết',
  nine_heavens_thunder_cage: 'Cửu Thiên Lôi Ngục',
  abyssal_leviathan_maelstrom: 'Đại Hồng Thủy Hải Long',
  worldtree_thorn_supernova: 'Thế Giới Thụ Nở Rộ',
  eclipse_singularity: 'Hố Đen Nhật Thực',
  tectonic_cataclysm_spires: 'Địa Chấn Cột Đá Trồi',
  phantom_clone_blitz: 'Phân Thân Liên Trảm',
  seraphim_prism_pillar: 'Cột Sáng Thánh Quang',
};

function previewBoardCells(impact: BoardImpact): { anchor: number; hit: Set<number> } {
  const idx = (r: number, c: number) => r * 8 + c;
  let anchor = idx(3, 3);
  if (impact.anchor === 'top_sky') anchor = idx(1, 3);
  else if (impact.anchor === 'bottom_earth') anchor = idx(6, 4);
  else if (impact.anchor === 'caster_flank') anchor = idx(3, 1);
  else if (impact.anchor === 'enemy_flank') anchor = idx(3, 6);
  else if (impact.anchor === 'richest_gem') anchor = idx(3, 4);
  else if (impact.anchor === 'richest_attack') anchor = idx(4, 3);

  const ar = Math.floor(anchor / 8);
  const ac = anchor % 8;
  const r = Math.max(1, Math.min(4, impact.radius || 2));
  const count = Math.max(1, Math.min(24, impact.count || 6));
  const hit = new Set<number>();
  const mark = (rr: number, cc: number) => {
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) hit.add(idx(rr, cc));
  };

  switch (impact.shape) {
    case 'row_sweep': {
      const rows = Math.max(1, Math.min(3, count));
      const start = Math.max(0, Math.min(8 - rows, ar - Math.floor(rows / 2)));
      for (let rr = start; rr < start + rows; rr++) for (let cc = 0; cc < 8; cc++) mark(rr, cc);
      break;
    }
    case 'col_pierce': {
      const cols = Math.max(1, Math.min(3, count));
      const start = Math.max(0, Math.min(8 - cols, ac - Math.floor(cols / 2)));
      for (let cc = start; cc < start + cols; cc++) for (let rr = 0; rr < 8; rr++) mark(rr, cc);
      break;
    }
    case 'cross_plus':
      for (let d = -r; d <= r; d++) { mark(ar + d, ac); mark(ar, ac + d); }
      break;
    case 'x_slash':
      for (let d = -r; d <= r; d++) { mark(ar + d, ac + d); mark(ar + d, ac - d); }
      break;
    case 'slash_main':
      for (let d = -4; d <= 4; d++) mark(ar + d, ac + d);
      break;
    case 'slash_anti':
      for (let d = -4; d <= 4; d++) mark(ar + d, ac - d);
      break;
    case 'diamond_burst':
      for (let dr = -r; dr <= r; dr++)
        for (let dc = -r; dc <= r; dc++) if (Math.abs(dr) + Math.abs(dc) <= r) mark(ar + dr, ac + dc);
      break;
    case 'square_crater': {
      const rad = Math.min(r, 2);
      for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) mark(ar + dr, ac + dc);
      break;
    }
    case 'hollow_ring': {
      const ring = Math.max(2, Math.min(3, r));
      for (let dr = -ring; dr <= ring; dr++)
        for (let dc = -ring; dc <= ring; dc++) if (Math.max(Math.abs(dr), Math.abs(dc)) === ring) mark(ar + dr, ac + dc);
      break;
    }
    case 'v_chevron':
      mark(ar, ac);
      for (let d = 1; d <= Math.max(2, r); d++) { mark(ar - d, ac - d); mark(ar - d, ac + d); }
      break;
    case 'caret_fang':
      mark(ar, ac);
      for (let d = 1; d <= Math.max(2, r); d++) { mark(ar + d, ac - d); mark(ar + d, ac + d); }
      break;
    case 'corner_sigils':
      for (const [br, bc] of [[0, 0], [0, 6], [6, 0], [6, 6]]) {
        mark(br, bc); mark(br, bc + 1); mark(br + 1, bc); mark(br + 1, bc + 1);
      }
      break;
    case 'border_vortex':
      for (let i = 0; i < 8; i++) { mark(0, i); mark(7, i); mark(i, 0); mark(i, 7); }
      break;
    case 'checker_web':
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++) if ((dr + dc + 8) % 2 === 0) mark(ar + dr, ac + dc);
      break;
    case 'spiral_coil': {
      const offsets: [number, number][] = [
        [0, 0], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1],
        [-1, 2], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [2, -1],
      ];
      for (const [dr, dc] of offsets.slice(0, Math.max(6, Math.min(16, count)))) mark(ar + dr, ac + dc);
      break;
    }
    case 'starburst8': {
      const span = Math.max(2, Math.min(3, r));
      mark(ar, ac);
      for (let d = 1; d <= span; d++) {
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          if (d === 1 || dr === 0 || dc === 0 || r >= 3) mark(ar + dr * d, ac + dc * d);
        }
      }
      break;
    }
    default: {
      let s = (0xa37e1201 ^ (count * 2654435761)) >>> 0;
      const target = Math.max(6, Math.min(14, count));
      for (let i = 0; i < target * 3 && hit.size < target; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        hit.add(s % 64);
      }
      break;
    }
  }
  return { anchor, hit };
}

function fmtPm(pm: number | undefined, fallback = 1000) {
  const v = (pm ?? fallback) / 10;
  return Number.isInteger(v) ? v + '%' : v.toFixed(1) + '%';
}

function MiniBoardPreview({ label, impact }: { label: string; impact: BoardImpact }) {
  const { anchor, hit } = previewBoardCells(impact);
  return (
    <div className={styles.boardPreviewRow}>
      <div className={styles.miniGrid} data-gem={impact.focus_gem} aria-label={label + ' 8x8'}>
        {Array.from({ length: 64 }, (_, i) => (
          <span
            key={i}
            className={
              styles.miniCell +
              (hit.has(i) ? ' ' + styles.miniHit : '') +
              (i === anchor ? ' ' + styles.miniAnchor : '')
            }
          />
        ))}
      </div>
      <div className={styles.boardPreviewMeta}>
        <strong>{label}</strong>
        <span>{SHAPE_VI[impact.shape] ?? impact.shape}</span>
        <small>
          {MODE_VI[impact.mode] ?? impact.mode} · {hit.size} ô · +{impact.bonus_per_gem}/{impact.focus_gem}
        </small>
      </div>
    </div>
  );
}

export function PetCombatSpecCard({
  pet,
  card,
  rage,
  bespoke,
  activeKind,
  compact = false,
}: {
  pet: Pet;
  card?: CardEntry;
  rage?: RageSkillEntry;
  bespoke?: BespokeBadgeInfo;
  activeKind?: Strike;
  compact?: boolean;
}) {
  const effDef = Math.floor(((pet.def ?? 0) * (pet.def_efficiency_pm ?? 1000)) / 1000);
  const armorMit = (((effDef * 12) / (1000 + effDef * 12)) * 100).toFixed(1);
  const roleLabel = ROLE_VI[pet.combat_role ?? 'striker'] ?? (pet.combat_role ?? 'Đấu Sĩ');
  const activeTierKey =
    activeKind === 'sword_strike'
      ? 'basic'
      : activeKind === 'elemental_cast'
        ? 'elemental'
        : activeKind === 'rage_skill'
          ? 'rage'
          : activeKind === 'card_cast'
            ? 'ultimate'
            : null;
  const skillRows: {
    tier: 'basic' | 'elemental' | 'rage' | 'ultimate';
    label: string;
    extra?: string;
    data: NonNullable<BespokeBadgeInfo['skills']>[keyof NonNullable<BespokeBadgeInfo['skills']>];
  }[] = [
    {
      tier: 'basic',
      label: 'Đánh thường',
      extra: `Hệ số ${fmtPm(pet.normal_atk_pm, 1000)}`,
      data: bespoke?.skills?.basic ?? null,
    },
    {
      tier: 'elemental',
      label: 'Chiêu hệ',
      extra: `Ngũ hành ${fmtPm(pet.elemental_atk_pm, 1000)}`,
      data: bespoke?.skills?.elemental ?? null,
    },
    {
      tier: 'rage',
      label: rage?.name ? `Nộ · ${rage.name}` : 'Kỹ năng Nộ',
      extra: `Đòn Cường Hóa Thuần Túy · 0 Tác Động Bàn Cờ${rage?.atk_scale_pm ? ` · Nhân ${fmtPm(rage.atk_scale_pm, 1000)}` : ''}`,
      data: bespoke?.skills?.rage ?? null,
    },
    {
      tier: 'ultimate',
      label: card?.name ? `Ultimate · ${card.name}` : 'Ultimate (Bậc S+)',
      extra: card?.ultimate_rule
        ? ULTIMATE_RULE_VI[card.ultimate_rule.kind] ?? card.ultimate_rule.kind
        : 'Bậc D–A khóa Ultimate',
      data: bespoke?.skills?.ultimate ?? null,
    },
  ];
  const pills = [
    ['Đánh thường', fmtPm(pet.normal_atk_pm, 1000)],
    ['Kỹ năng', fmtPm(pet.skill_power_pm, 1000)],
    ['Bạo kích', fmtPm(pet.crit_rate_pm, 100)],
    ['ST Bạo', fmtPm(pet.crit_dmg_pm, 1500)],
    ['Xuyên giáp', fmtPm(pet.armor_pierce_pm, 60)],
    ['Hút máu', fmtPm(pet.lifesteal_pm, 0)],
    ['Phản đòn', fmtPm(pet.thorns_pm, 0)],
    ['Sản lượng cờ', fmtPm(pet.board_yield_pm, 1000)],
  ];
  return (
    <section className={styles.specCard} data-testid="studio-pet-spec-card">
      <div className={styles.specRoleRow}>
        <strong>{roleLabel}</strong>
        <small>Giảm ST Thủ: {armorMit}%</small>
      </div>
      {!compact && (
        <div className={styles.specPills}>
          {pills.map(([k, v]) => (
            <span key={k}>
              <small>{k}</small>
              <b>{v}</b>
            </span>
          ))}
        </div>
      )}
      <div className={styles.rageRulePill} data-testid="studio-rage-pure-rule">
        Kỹ năng Nộ: Đòn Cường Hóa Thuần Túy · 0 Tác Động Bàn Cờ
      </div>
      {bespoke?.skills && (
        <div className={styles.skillAnatomy} data-testid="studio-skill-anatomy">
          <div className={styles.skillAnatomyHead}>
            <strong>Chi tiết 4 Chiêu · Tách Caster / Đạn / Boss Impact</strong>
            {bespoke.facingInArt && <small>Hướng ảnh gốc: {bespoke.facingInArt}</small>}
          </div>
          {skillRows.map((row) => {
            const isSelected = activeTierKey === row.tier;
            return (
              <div
                key={row.tier}
                className={styles.skillAnatomyRow}
                data-active={isSelected ? 'true' : 'false'}
                data-delivery={row.data?.deliveryMode ?? 'locked'}
                data-tier={row.tier}
              >
                <div className={styles.skillRowTop}>
                  <strong>{row.label}</strong>
                  {row.data ? (
                    <span className={styles.deliveryBadge} data-delivery={row.data.deliveryMode}>
                      {DELIVERY_TAG_VI[row.data.deliveryMode]}
                    </span>
                  ) : (
                    <span className={styles.deliveryBadge} data-delivery="locked">
                      Khóa (Sub-S)
                    </span>
                  )}
                </div>
                {row.extra && <small className={styles.skillRowExtra}>{row.extra}</small>}
                {row.data ? (
                  <>
                    <small className={styles.skillRowDelivery}>
                      {DELIVERY_MODE_VI[row.data.deliveryMode]}
                    </small>
                    <small className={styles.skillRowMeta}>
                      Motif: <b>{row.data.motif}</b> · Quỹ đạo: <b>{row.data.trajectory}</b> · Đợt: {row.data.salvoCount}× ({row.data.scaleMul.toFixed(2)}×)
                    </small>
                    <small className={styles.skillRowImpact}>
                      Boss trúng đòn: <b>{IMPACT_ARCHETYPE_VI[row.data.impactArchetype] ?? row.data.impactArchetype}</b>
                    </small>
                  </>
                ) : (
                  <small className={styles.skillRowMeta}>
                    Chỉ mở khóa Ultimate cho Linh Thú từ Bậc S trở lên (hoặc bật Rank Feel S+ để xem thử).
                  </small>
                )}
              </div>
            );
          })}
        </div>
      )}
      {card?.ultimate_rule && (
        <div className={styles.boardPreviewRow} data-testid="studio-ultimate-rule-badge">
          <div className={styles.boardPreviewMeta}>
            <strong>Luật Ultimate: {ULTIMATE_RULE_VI[card.ultimate_rule.kind] ?? card.ultimate_rule.kind}</strong>
            <span>
              VFX: {card.cinema_style ? (CINEMA_STYLE_VI[card.cinema_style] ?? card.cinema_style) : 'Mặc định'}
            </span>
            {!card.board_impact && (
              <small>
                Không ăn ô ngay · Ăn ngọc đúng hệ tích Nội Năng ({String(card.ultimate_rule.stacks_needed ?? 4)} tầng) tự kích hoạt Thiên Phạt!
              </small>
            )}
          </div>
        </div>
      )}
      {bespoke && (
        <div className={styles.boardPreviewRow} data-testid="studio-bespoke-vfx-badge">
          <div className={styles.boardPreviewMeta}>
            <strong>
              Bespoke Rig: {bespoke.stance ?? 'custom'}
              {bespoke.satCount > 0 ? ` · ${bespoke.satCount} vệ tinh` : ''}
            </strong>
            <span>Motif: {bespoke.motif ?? '—'}</span>
            {bespoke.atmosphereKind ? (
              <small>Khí quyển Ultimate: {bespoke.atmosphereKind}</small>
            ) : bespoke.hasRankPreviewUltimate ? (
              <small>
                Thử Ultimate S+: {bespoke.previewMotif ?? '—'}
                {bespoke.previewAtmosphereKind ? ` · ${bespoke.previewAtmosphereKind}` : ''}
              </small>
            ) : null}
          </div>
        </div>
      )}
      {card?.board_impact && <MiniBoardPreview label="Ultimate 8×8" impact={card.board_impact} />}
    </section>
  );
}
function Tree({ name, value, update }: { name: string; value: unknown; update: (v: unknown) => void }) {
  const title = friendly[name] ?? name.replaceAll('_', ' ');
  if (!value && value !== 0 && value !== false && value !== '') return null;
  if (typeof value === 'object') {
    return (
      <details className={styles.branch}>
        <summary>{title}</summary>
        {Object.entries(value).map(([key, item]) => {
          const label = Array.isArray(value) ? (item?.name ?? item?.id ?? key) : key;
          return (
            <Tree
              key={key}
              name={label}
              value={item}
              update={(n) =>
                update(
                  Array.isArray(value)
                    ? value.map((v, i) => (i === Number(key) ? n : v))
                    : { ...value, [key]: n },
                )
              }
            />
          );
        })}
      </details>
    );
  }
  if (typeof value === 'boolean')
    return (
      <label>
        <input type="checkbox" checked={value} onChange={(e) => update(e.target.checked)} /> {title}
      </label>
    );
  if (typeof value === 'number')
    return (
      <label className={styles.quantity}>
        {title}
        <input
          type="number"
          min={0}
          value={value}
          onChange={(e) => {
            if (e.target.validity.valid && Number.isFinite(e.target.valueAsNumber))
              update(e.target.valueAsNumber);
          }}
        />
      </label>
    );
  if (!['name', 'description'].includes(name))
    return (
      <small>
        {title} · {String(value)}
      </small>
    );
  return (
    <label>
      {title}
      <textarea
        rows={name === 'name' ? 1 : 3}
        value={String(value)}
        onChange={(e) => update(e.target.value)}
      />
    </label>
  );
}
export function Catalog({
  doc,
  pet,
  patch,
}: {
  doc: Body;
  pet: Pet;
  patch: (change: Partial<Body>) => void;
}) {
  const { catalog: c } = doc;
  const set = (part: Partial<Body['catalog']>) => patch({ catalog: { ...c, ...part } });
  const update = (part: Partial<Pet>) =>
    set({
      pets_file: { ...c.pets_file, pets: c.pets_file.pets.map((p) => (p === pet ? { ...p, ...part } : p)) },
    });
  const loadout = c.loadouts_file.loadouts.find((l) => l.pet_id === pet.id);
  return (
    <>
      <label>
        Tên Pet
        <input value={pet.name} onChange={(e) => update({ name: e.target.value })} />
      </label>
      {Object.entries(pet).map(([key, n]) =>
        typeof n === 'number' && key !== 'form' ? (
          <Field
            key={key}
            title={friendly[key] ?? key}
            min={0}
            max={65535}
            step={1}
            value={n}
            change={(v) => update({ [key]: v })}
          />
        ) : null,
      )}
      {c.cards_file.cards
        .filter((card) => (loadout?.ultimate_card_id && card.id === loadout.ultimate_card_id) || card.owner_pet_id === pet.id)
        .map((card) => (
          <Tree
            key={card.id}
            name="Ultimate"
            value={card}
            update={(n) =>
              set({
                cards_file: {
                  ...c.cards_file,
                  cards: c.cards_file.cards.map((x) => (x === card ? (n as typeof card) : x)),
                },
              })
            }
          />
        ))}
      {(['passives', 'rage_skills'] as const).map((group) => {
        const key = group === 'passives' ? loadout?.passive_id : loadout?.rage_skill_id;
        const skill = c.skills_file[group].find((x) => x.id === key);
        if (!skill) return null;
        const shared = c.loadouts_file.loadouts.filter(
          (l) => (group === 'passives' ? l.passive_id : l.rage_skill_id) === key,
        ).length;
        return (
          <Tree
            key={group}
            name={(group === 'passives' ? 'Bị động' : 'Nộ') + ' · ' + shared + ' Pet dùng chung'}
            value={skill}
            update={(n) =>
              set({
                skills_file: {
                  ...c.skills_file,
                  [group]: c.skills_file[group].map((x) => (x === skill ? n : x)),
                },
              })
            }
          />
        );
      })}
      <h4>Quy tắc dùng chung</h4>
      <Tree
        name="Tiến trình và chiến đấu"
        value={c.progression_file}
        update={(n) => set({ progression_file: n as typeof c.progression_file })}
      />
      <Tree
        name="Chiến dịch"
        value={c.campaigns_file}
        update={(n) => set({ campaigns_file: n as typeof c.campaigns_file })}
      />
    </>
  );
}

export function Timing({ doc, patch }: { doc: Body; patch: (change: Partial<Body>) => void }) {
  const [group, pickGroup] = useState('board_refill');
  const timing = doc.timing;
  return (
    <>
      <p>Thay đổi tại đây áp dụng cho mọi Pet.</p>
      <select aria-label="Nhóm timing" value={group} onChange={(e) => pickGroup(e.target.value)}>
        {Object.keys(timing)
          .filter((k) => k !== 'schema_version')
          .map((k) => (
            <option key={k} value={k}>
              {groups[k] ?? k}
            </option>
          ))}
      </select>
      {Object.entries(timing[group]).map(([key, n]) => {
        const change = (v: unknown) =>
          patch({ timing: { ...timing, [group]: { ...timing[group], [key]: v } } });
        if (Array.isArray(n)) return <Tree key={key} name={key} value={n} update={change} />;
        if (typeof n !== 'number')
          return (
            <small key={key}>
              {key} · {String(n)}
            </small>
          );
        return (
          <Field
            key={key}
            title={key.replaceAll('_', ' ')}
            value={n}
            min={key.endsWith('_ms') ? 1 : 0}
            max={key.endsWith('_ms') ? 15000 : key.endsWith('px') ? 512 : key.includes('semitones') ? 24 : 1}
            step={key.endsWith('_ms') ? 1 : 0.005}
            change={change}
          />
        );
      })}
    </>
  );
}

export function JointEditor({
  rig,
  cue,
  clip,
  change,
  seek,
}: {
  rig: Rig;
  cue: Cue;
  clip: Strike;
  change: (p: Partial<Cue>) => void;
  seek: (frame: number, joints?: Cue['joints']) => void;
}) {
  const [name, pick] = useState(rig.joints[0]);
  const data = rig.clips[clip];
  if (!data) return null;
  const end = data.frames - 1;
  const key = cue.joints?.[name] ?? { at: data.contact / end, x: 0, y: 0, angle: 0 };
  const apply = (part: Partial<Joint>) => {
    const joint = { ...key, ...part };
    const joints = { ...cue.joints, [name]: joint };
    change({ joints });
    seek(Math.round(joint.at * end), joints);
  };
  return (
    <details open className={styles.branch}>
      <summary>Khớp · {rig.joints.length}</summary>
      <select aria-label="Chọn khớp" value={name} onChange={(e) => pick(e.target.value)}>
        {rig.joints.map((j) => (
          <option key={j} value={j}>
            {j}
            {cue.joints?.[j] ? ' · đã chỉnh' : ''}
          </option>
        ))}
      </select>
      <Field
        title="Khung chính"
        value={Math.round(key.at * end)}
        min={1}
        max={Math.max(1, end - 1)}
        step={1}
        change={(n) => apply({ at: n / end })}
      />
      <Field
        title="Góc xoay °"
        value={key.angle}
        min={-45}
        max={45}
        step={1}
        change={(angle) => apply({ angle })}
      />
      {(['x', 'y'] as const).map((axis) => (
        <Field
          key={axis}
          title={axis.toUpperCase() + ' · px'}
          value={key[axis]}
          min={-64}
          max={64}
          step={1}
          change={(n) => apply({ [axis]: n })}
        />
      ))}
      <button
        disabled={!cue.joints?.[name]}
        onClick={() => {
          const joints = { ...cue.joints };
          delete joints[name];
          change({ joints });
          seek(Math.round(key.at * end), joints);
        }}
      >
        Trả về dáng gốc
      </button>
    </details>
  );
}
type PlaybackControls = {
  rig: Rig | null;
  clip: Strike;
  playhead: Ref<(frame: number) => void>;
  seek: (f: number) => void;
  rest: () => void;
};

function Playhead({ rig, clip, playhead, seek, rest }: PlaybackControls) {
  const [frame, setFrame] = useState(0);
  useImperativeHandle(playhead, () => setFrame, []);
  const data = rig?.clips[clip];
  const releaseFrame = data ? (data.release ?? Math.round((data.wind + data.contact) / 2)) : 0;
  const endFrame = data ? Math.max(0, data.frames - 1) : 0;
  const deliveryLabel = data?.kind ? (DELIVERY_TAG_VI[data.kind] ?? data.kind) : null;
  return (
    <>
      <div className={styles.line}>
        <strong>Nhịp chuyển động</strong>
        {deliveryLabel && (
          <span className={styles.deliveryBadge} data-delivery={data?.kind ?? 'body'}>
            {deliveryLabel}
          </span>
        )}
        {data && (
          <>
            <small>
              {frame} / {endFrame} f · {rig!.fps} fps
            </small>
            <button onClick={rest}>Dáng chờ</button>
          </>
        )}
      </div>
      {data && (
        <>
          <label className={styles.track}>
            Khung hình
            <input
              type="range"
              aria-label="Tua tư thế"
              min={0}
              max={endFrame}
              value={frame}
              onChange={(e) => seek(e.target.valueAsNumber)}
            />
            <button title="Tới khung chạm Boss" onClick={() => seek(data.contact)}>
              Chạm {data.contact}
            </button>
          </label>
          <div className={styles.phaseScrubber} data-testid="studio-phase-scrubber">
            <button type="button" aria-pressed={frame === 0} onClick={() => seek(0)}>
              ⓪ Thế Thủ (0)
            </button>
            <button type="button" aria-pressed={frame === data.wind} onClick={() => seek(data.wind)}>
              ① Tụ Lực ({data.wind})
            </button>
            <button type="button" aria-pressed={frame === releaseFrame} onClick={() => seek(releaseFrame)}>
              ② Xuất Chiêu / Đạn Bay ({releaseFrame})
            </button>
            <button type="button" aria-pressed={frame === data.contact} onClick={() => seek(data.contact)}>
              ③ Chạm Boss ({data.contact})
            </button>
            <button type="button" aria-pressed={frame === endFrame} onClick={() => seek(endFrame)}>
              ④ Thu Thế ({endFrame})
            </button>
          </div>
        </>
      )}
    </>
  );
}

export function Timeline({
  cue,
  change,
  ...playback
}: PlaybackControls & {
  cue: Cue;
  change: (v: Partial<Cue>) => void;
}) {
  return (
    <div className={styles.timeline}>
      <Playhead {...playback} />
      <div className={styles.tracks}>
        {(['load', 'release', 'recover'] as const).map((k) => (
          <label key={k}>
            {stages[k]} · {cue[k].toFixed(2)}×
            <input
              aria-label={'Nhịp ' + stages[k]}
              type="range"
              min={0.2}
              max={4}
              step={0.01}
              value={cue[k]}
              onChange={(e) => change({ [k]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <label className={styles.track}>
        Âm thanh
        <input
          type="range"
          aria-label="Mốc âm thanh"
          min={0}
          max={1}
          step={0.01}
          value={cue.soundAt ?? 0}
          onChange={(e) => change({ soundAt: e.target.valueAsNumber })}
        />
        <small>{Math.round((cue.soundAt ?? 0) * 100)}% tới chạm</small>
      </label>
      <label className={styles.track}>
        Vệt hiệu ứng
        <input
          aria-label="Nhịp VFX"
          type="range"
          min={0.2}
          max={4}
          step={0.01}
          value={cue.linger}
          onChange={(e) => change({ linger: e.target.valueAsNumber })}
        />
        <small>{cue.linger.toFixed(2)}×</small>
      </label>
    </div>
  );
}
export function Outcome({ result }: { result: Result }) {
  return (
    <div className={styles.outcome} data-hash={result.hash}>
      <strong>
        Seed {result.seed} · {result.fps} FPS
      </strong>
      {result.sides.map((side, i) => (
        <span key={i}>
          {i ? 'Mục tiêu' : 'Pet'} ·{' '}
          {Object.entries(side)
            .filter(([, n]) => n !== 0)
            .map(([key, n]) => friendly[key] + ' ' + (n > 0 ? '+' : '') + n)
            .join(' / ') || 'Không đổi'}
        </span>
      ))}
      <span>
        {result.changes} ô thay đổi · {result.transforms} lần đổi loại {result.statuses.join(' · ')}
      </span>
    </div>
  );
}
