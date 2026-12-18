import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  formatRankBadge,
  getDefaultStarterPetId,
  getEvolutionChainForPet,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  isSPlusRank,
  petHasUltimate,
  petLabel,
} from '../combat/catalog'
import { buildMiniBoardGrid, computePetFullSpecs } from '../combat/pet-specs'
import {
  nextEvolutionTarget,
  type PlayerProfile,
  type PlayerSquads,
} from '../progression/adapter'
import {
  RUNE_SET_LABELS,
  RUNE_STAT_LABELS,
  formatRuneStatValue,
  type RuneSetKind,
} from '../progression/commercial-types'

export type PetInspectorSubTab = 'overview' | 'level' | 'evolve' | 'cards' | 'runes'

export interface PetsSquadPanelHandlers {
  onSelectActivePet(petId: string): void
  onLevelUpPet(petId: string): void
  onLevelUpPetMax?(petId: string): void
  onUseExpBooks?(petId: string, targetLevels: number): void
  onAwakenPetStar?(petId: string): void
  onEvolvePet(petId: string): void
  onEquipCard?(petId: string, cardId: string): void
  onUnequipCard?(petId: string): void
  onForgeRune?(set: RuneSetKind, slot: number): void
  onUpgradeRune?(runeUid: string): void
  onEquipRune?(petId: string, runeUid: string): void
  onUnequipRune?(petId: string, slot: number): void
  onAutoEquipRunes?(petId: string): void
  onOpenMaterialAcquire?(
    petId: string,
    petName: string,
    resourceKey: string,
    deficit: number,
    subTab: PetInspectorSubTab,
  ): void
  onSaveSquads(squads: PlayerSquads): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
}

type SquadSlotKey = 'pvp_1v1' | 'pvp_3v3' | 'pvp_5v5_attack' | 'pvp_5v5_defense'

const SQUAD_SPECS: { key: SquadSlotKey; label: string; max: number; desc: string }[] = [
  { key: 'pvp_1v1', label: 'Đội hình 1v1 (Chuyên nghiệp)', max: 1, desc: 'Chọn 1 Pet mạnh nhất để đấu xếp hạng 1v1.' },
  { key: 'pvp_3v3', label: 'Đội hình 3v3 (Tự do)', max: 3, desc: 'Tối đa 3 Pet, tự động lên sân kế tiếp khi Pet trước gục.' },
  { key: 'pvp_5v5_attack', label: '5v5 Thần Vực (Tấn công)', max: 5, desc: 'Tối đa 5 Pet khi đi khiêu chiến Thần Vực.' },
  { key: 'pvp_5v5_defense', label: '5v5 Thần Vực (Phòng thủ)', max: 5, desc: 'Đội hình 5 Pet bảo vệ thứ hạng khi người khác khiêu chiến bạn.' },
]

function petCombatPower(profile: PlayerProfile, petId: string): number {
  const owned = profile.owned_pets[petId]
  if (!owned) return 0
  return computePetFullSpecs(getPet(petId), owned.level, owned.star_rank ?? 1).meritEstimate
}

export class PetsSquadPanel {
  private activeSquadKey: SquadSlotKey = 'pvp_3v3'
  private draftSquads: PlayerSquads | null = null
  private dirty = false
  private inspectedPetId: string | null = null
  private activeSubTab: PetInspectorSubTab = 'overview'
  private forgeSet: RuneSetKind = 'loi_sat'
  private forgeSlot = 1

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PetsSquadPanelHandlers,
  ) {}

  focusPet(petId: string, subTab: PetInspectorSubTab = 'overview'): void {
    this.inspectedPetId = petId
    this.activeSubTab = subTab
  }

  syncProfile(profile: PlayerProfile): void {
    if (!this.dirty || !this.draftSquads) {
      this.draftSquads = this.normalizeSquads(profile)
      this.dirty = false
    }
    if (this.inspectedPetId && !profile.owned_pets[this.inspectedPetId]) {
      this.inspectedPetId = null
    }
  }

  private normalizeSquads(profile: PlayerProfile): PlayerSquads {
    const active = profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? null
    const sq = profile.squads
    return {
      pve_pet_id: sq?.pve_pet_id ?? active,
      pvp_1v1: sq?.pvp_1v1?.length ? [...sq.pvp_1v1] : active ? [active] : [],
      pvp_3v3: sq?.pvp_3v3?.length ? [...sq.pvp_3v3] : active ? [active] : [],
      pvp_5v5_attack: sq?.pvp_5v5_attack?.length ? [...sq.pvp_5v5_attack] : active ? [active] : [],
      pvp_5v5_defense: sq?.pvp_5v5_defense?.length ? [...sq.pvp_5v5_defense] : active ? [active] : [],
    }
  }

  render(profile: PlayerProfile, busy: boolean): void {
    this.syncProfile(profile)
    const squads = this.draftSquads!
    const activePetId =
      profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? getDefaultStarterPetId()

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pets-squad-wrap'

    // Section 1: Squad Builder with Visual Slots & 1-Tap Auto-Squad (E2E selectors preserved!)
    const squadSection = document.createElement('section')
    squadSection.className = 'squad-builder'
    const squadHead = document.createElement('div')
    squadHead.className = 'section-head'
    const squadTitleBox = document.createElement('div')
    const h3 = document.createElement('h3')
    h3.textContent = 'Đội Hình Xuất Trận PvP'
    const sub = document.createElement('p')
    sub.textContent = 'Thiết lập đội hình cho 1v1, 3v3 và 5v5 Công/Thủ hoặc tự xếp đội Chiến Tích cao nhất.'
    squadTitleBox.append(h3, sub)

    const headBtns = document.createElement('div')
    headBtns.className = 'pve-pet-actions'
    const currentSpec = SQUAD_SPECS.find((s) => s.key === this.activeSquadKey)!

    const autoBtn = document.createElement('button')
    autoBtn.type = 'button'
    autoBtn.dataset.autoSquad = 'true'
    autoBtn.disabled = busy || Object.keys(profile.owned_pets).length === 0
    autoBtn.textContent = 'Tự Xếp Đội Mạnh Nhất'
    autoBtn.onclick = () => {
      const ranked = Object.keys(profile.owned_pets).sort(
        (a, b) => petCombatPower(profile, b) - petCombatPower(profile, a),
      )
      squads[currentSpec.key] = ranked.slice(0, currentSpec.max)
      this.dirty = true
      this.render(profile, busy)
    }

    const saveBtn = document.createElement('button')
    saveBtn.type = 'button'
    saveBtn.className = 'btn-primary'
    saveBtn.dataset.saveSquads = 'true'
    saveBtn.disabled = busy || !this.dirty
    saveBtn.textContent = this.dirty ? 'Lưu đội hình' : 'Đã đồng bộ đội hình'
    saveBtn.onclick = () => {
      this.dirty = false
      this.handlers.onSaveSquads(squads)
    }
    headBtns.append(autoBtn, saveBtn)
    squadHead.append(squadTitleBox, headBtns)
    squadSection.append(squadHead)

    const modeTabs = document.createElement('div')
    modeTabs.className = 'pet-subtabs'
    for (const spec of SQUAD_SPECS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pet-subtab-btn ${spec.key === this.activeSquadKey ? 'is-active' : ''}`
      btn.textContent = `${spec.label} (${squads[spec.key].length}/${spec.max})`
      btn.onclick = () => {
        this.activeSquadKey = spec.key
        this.render(profile, busy)
      }
      modeTabs.append(btn)
    }
    squadSection.append(modeTabs)

    const slotRow = document.createElement('div')
    slotRow.className = 'material-slot-row'
    for (let i = 0; i < currentSpec.max; i++) {
      const pid = squads[currentSpec.key][i]
      const slot = document.createElement('button')
      slot.type = 'button'
      slot.className = 'material-slot-btn'
      if (pid && profile.owned_pets[pid]) {
        const p = getPet(pid)
        slot.textContent = `#${i + 1} ${p.name} (Lv${profile.owned_pets[pid].level}) ×`
        slot.onclick = () => {
          squads[currentSpec.key] = squads[currentSpec.key].filter((id) => id !== pid)
          this.dirty = true
          this.render(profile, busy)
        }
      } else {
        slot.textContent = `#${i + 1} Ô trống`
        slot.disabled = true
      }
      slotRow.append(slot)
    }
    squadSection.append(slotRow)
    wrap.append(squadSection)

    // Section 2: 5-Tab Pet Inspector (Zero-Dead-End Inline Quick-Buy!)
    if (this.inspectedPetId && profile.owned_pets[this.inspectedPetId]) {
      wrap.append(this.build5TabInspector(profile, this.inspectedPetId, busy))
    }

    // Section 3: Owned Pet Roster Grid
    const ownedSection = document.createElement('section')
    ownedSection.className = 'commercial-panel'
    ownedSection.innerHTML = `<h3>Kho Linh Thú Đang Sở Hữu (${Object.keys(profile.owned_pets).length}/${CATALOG_PETS.length}) — Bấm "Nâng Cấp & 18 Hệ Số" để mở Tủ 5 Tab</h3>`
    const grid = document.createElement('div')
    grid.className = 'commercial-grid'

    const ownedEntries = Object.values(profile.owned_pets).sort(
      (a, b) => petCombatPower(profile, b.pet_id) - petCombatPower(profile, a.pet_id),
    )

    for (const owned of ownedEntries) {
      const pet = getPet(owned.pet_id)
      const specs = computePetFullSpecs(pet, owned.level, owned.star_rank ?? 1)
      const card = document.createElement('article')
      card.className = `commercial-card rank-frame ${owned.pet_id === activePetId ? 'is-featured' : ''}`
      card.dataset.ownedPetId = owned.pet_id
      card.dataset.rank = pet.rank
      card.dataset.form = String(pet.form)

      const art = this.handlers.resolvePetAssets?.(pet.id)
      const imgSrc = art?.spriteUrl ?? art?.portraitUrl

      const head = document.createElement('div')
      head.style.display = 'flex'
      head.style.gap = '10px'
      head.style.alignItems = 'center'
      if (imgSrc) {
        const img = document.createElement('img')
        img.src = imgSrc
        img.alt = pet.name
        img.style.width = '58px'
        img.style.height = '58px'
        img.style.objectFit = 'contain'
        head.append(img)
      }
      const meta = document.createElement('div')
      meta.innerHTML = `<strong>${art?.displayName ?? pet.name} ${'★'.repeat(owned.star_rank ?? 1)}</strong>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:2px 0">
          <span class="rank-badge" data-rank="${pet.rank}">${petLabel(pet)}</span>
          <span style="font-size:0.76rem;color:#c9d6f4">${ELEMENT_LABELS[pet.element]} · ${specs.role.badge}</span>
        </div>
        <small>Lv ${owned.level}/${CATALOG_PROGRESSION.max_level} · Chiến Tích: ${specs.meritEstimate.toLocaleString('vi-VN')}</small>`
      head.append(meta)

      const acts = document.createElement('div')
      acts.className = 'material-slot-row'

      const inspectBtn = document.createElement('button')
      inspectBtn.type = 'button'
      inspectBtn.className = 'btn-primary'
      inspectBtn.dataset.inspectPet = pet.id
      inspectBtn.textContent = this.inspectedPetId === pet.id ? 'Đang mở 5 Tab ✓' : 'Nâng Cấp & 18 Hệ Số'
      inspectBtn.onclick = () => {
        this.inspectedPetId = pet.id
        this.render(profile, busy)
      }

      const activeBtn = document.createElement('button')
      activeBtn.type = 'button'
      activeBtn.disabled = busy || owned.pet_id === activePetId
      activeBtn.textContent = owned.pet_id === activePetId ? 'Chủ Lực PvE ✓' : 'Đặt Chủ Lực'
      activeBtn.onclick = () => this.handlers.onSelectActivePet(pet.id)

      const inSquad = squads[currentSpec.key].includes(pet.id)
      const sqBtn = document.createElement('button')
      sqBtn.type = 'button'
      sqBtn.disabled = busy || (!inSquad && squads[currentSpec.key].length >= currentSpec.max)
      sqBtn.textContent = inSquad ? 'Rút khỏi PvP' : `+ Vào ${currentSpec.key.replace('pvp_', '')}`
      sqBtn.onclick = () => {
        if (inSquad) {
          squads[currentSpec.key] = squads[currentSpec.key].filter((id) => id !== pet.id)
        } else {
          squads[currentSpec.key] = [...squads[currentSpec.key], pet.id]
        }
        this.dirty = true
        this.render(profile, busy)
      }

      acts.append(inspectBtn, activeBtn, sqBtn)
      card.append(head, acts)
      grid.append(card)
    }

    ownedSection.append(grid)
    wrap.append(ownedSection)
    this.host.append(wrap)
  }

  private build5TabInspector(profile: PlayerProfile, petId: string, busy: boolean): HTMLElement {
    const owned = profile.owned_pets[petId]
    const pet = getPet(petId)
    const starRank = owned.star_rank ?? 1
    const specs = computePetFullSpecs(pet, owned.level, starRank)
    const art = this.handlers.resolvePetAssets?.(pet.id)

    const panel = document.createElement('section')
    panel.className = 'commercial-card rank-frame is-featured'
    panel.dataset.petInspector = petId
    panel.dataset.rank = pet.rank
    panel.dataset.form = String(pet.form)

    // Header
    const head = document.createElement('div')
    head.style.display = 'flex'
    head.style.justifyContent = 'space-between'
    head.style.alignItems = 'center'
    head.style.flexWrap = 'wrap'
    head.style.gap = '10px'
    head.innerHTML = `<div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <h3 style="margin:0">${art?.displayName ?? pet.name} ${'★'.repeat(starRank)}</h3>
        <span class="rank-badge" data-rank="${pet.rank}">${petLabel(pet)}</span>
        <span class="pve-badge">Lv ${owned.level}/${CATALOG_PROGRESSION.max_level}</span>
      </div>
      <small>${specs.role.title} — ${specs.role.desc} · Chiến Tích ước tính: <strong>${specs.meritEstimate.toLocaleString('vi-VN')}</strong></small>
    </div>`
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.textContent = 'Thu gọn'
    closeBtn.onclick = () => {
      this.inspectedPetId = null
      this.render(profile, busy)
    }
    head.append(closeBtn)
    panel.append(head)

    // 5 Sub-Tabs
    const subTabs: { id: PetInspectorSubTab; label: string }[] = [
      { id: 'overview', label: '1. Tổng Quan & 18 Hệ Số' },
      { id: 'level', label: '2. Lên Cấp & Đột Phá Sao' },
      { id: 'evolve', label: '3. Tiến Hóa' },
      { id: 'cards', label: '4. Thẻ Ultimate' },
      { id: 'runes', label: `5. Cổ Ngữ (${Object.keys(owned.equipped_runes ?? {}).length}/6)` },
    ]
    const bar = document.createElement('div')
    bar.className = 'pet-subtabs'
    for (const t of subTabs) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `pet-subtab-btn ${this.activeSubTab === t.id ? 'is-active' : ''}`
      b.dataset.petSubtab = t.id
      b.textContent = t.label
      b.onclick = () => {
        this.activeSubTab = t.id
        this.render(profile, busy)
      }
      bar.append(b)
    }
    panel.append(bar)

    const body = document.createElement('div')
    if (this.activeSubTab === 'overview') {
      this.renderOverviewSubTab(body, petId, specs)
    } else if (this.activeSubTab === 'level') {
      this.renderLevelAndStarSubTab(body, profile, petId, busy)
    } else if (this.activeSubTab === 'evolve') {
      this.renderEvolutionSubTab(body, profile, petId, busy)
    } else if (this.activeSubTab === 'cards') {
      this.renderCardsSubTab(body, profile, petId, busy)
    } else {
      this.renderRunesSubTab(body, profile, petId, busy)
    }
    panel.append(body)
    return panel
  }

  private renderOverviewSubTab(
    host: HTMLElement,
    petId: string,
    specs: ReturnType<typeof computePetFullSpecs>,
  ): void {
    const matrix = document.createElement('div')
    matrix.className = 'spec-matrix-grid'
    for (const row of specs.rows) {
      const cell = document.createElement('div')
      cell.className = 'spec-cell'
      cell.innerHTML = `<span>${row.label}</span><strong>${row.value}</strong><small>${row.formula}</small>`
      matrix.append(cell)
    }
    host.append(matrix)

    const passive = getPetPassive(petId)
    const rage = getPetRageSkill(petId)
    const ult = getPetUltimateCard(petId)

    const skills = document.createElement('div')
    skills.className = 'commercial-grid'
    const pCard = document.createElement('div')
    pCard.className = 'commercial-card'
    pCard.innerHTML = `<strong>Nội Tại: ${passive.name}</strong><small>${passive.description}</small>`

    const rCard = document.createElement('div')
    rCard.className = 'commercial-card'
    rCard.innerHTML = `<strong>Kỹ Năng Nộ (${rage.rage_cost} Nộ): ${rage.name}</strong><small>${rage.description}</small>`
    if (rage.board_impact) rCard.append(buildMiniBoardGrid(rage.board_impact, true))

    const uCard = document.createElement('div')
    uCard.className = 'commercial-card'
    if (ult) {
      uCard.innerHTML = `<strong>Thẻ Ultimate (${ult.cost.mana} Mana · Hồi ${ult.cooldown} lượt): ${ult.name}</strong><small>${ult.description}</small>`
      if (ult.board_impact || ult.ultimate_rule) uCard.append(buildMiniBoardGrid(ult.board_impact, true, ult))
    } else {
      uCard.innerHTML = '<strong>Thẻ Ultimate</strong><small>Bậc D–A không có Ultimate · Mở khóa từ Bậc S trở lên!</small>'
    }

    skills.append(pCard, rCard, uCard)
    host.append(skills)
  }

  private makeMaterialSlot(
    label: string,
    have: number,
    need: number,
    petId: string,
    petName: string,
    resourceKey: string,
    subTab: PetInspectorSubTab,
  ): HTMLButtonElement {
    const deficit = Math.max(0, need - have)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `material-slot-btn ${deficit > 0 ? 'is-deficit' : ''}`
    btn.dataset.materialSlot = resourceKey
    btn.textContent =
      deficit > 0
        ? `${label}: ${have}/${need} (Thiếu ${deficit} · Bấm Mua Nhanh +)`
        : `${label}: ${have}/${need} ✓`
    btn.onclick = () =>
      this.handlers.onOpenMaterialAcquire?.(petId, petName, resourceKey, Math.max(1, deficit), subTab)
    return btn
  }

  private renderLevelAndStarSubTab(
    host: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    busy: boolean,
  ): void {
    const owned = profile.owned_pets[petId]
    const pet = getPet(petId)
    const lv = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
    const expDeficit = lv ? Math.max(0, lv.exp_to_next - owned.exp) : 0
    const booksNeeded = Math.ceil(expDeficit / 120)

    const lvBox = document.createElement('div')
    lvBox.className = 'commercial-card'
    lvBox.innerHTML = `<h4>Lên Cấp Bằng Sách Kinh Nghiệm (Lv ${owned.level} → ${CATALOG_PROGRESSION.max_level})</h4>
      <small>Bấm vào nguyên liệu báo đỏ để mở <strong>Cửa Sổ Mua Nhanh 1 Chạm</strong> ngay tại đây mà không rời màn hình Pet!</small>`

    if (lv && owned.level < CATALOG_PROGRESSION.max_level) {
      const matRow = document.createElement('div')
      matRow.className = 'material-slot-row'
      matRow.append(
        this.makeMaterialSlot('Beri', profile.beri, lv.beri_to_next, petId, pet.name, 'beri', 'level'),
        this.makeMaterialSlot('Sách EXP', profile.exp_books ?? 0, booksNeeded, petId, pet.name, 'exp_books', 'level'),
      )
      const btnRow = document.createElement('div')
      btnRow.className = 'material-slot-row'
      for (const [label, step] of [
        ['+1 Cấp (Dùng Sách EXP)', 1],
        ['+5 Cấp Nhanh', 5],
        ['Lên Cấp Tối Đa (Max)', 30],
      ] as [string, number][]) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = step === 1 ? 'btn-primary' : ''
        b.dataset.useExpBooks = `${petId}:${step}`
        b.disabled = busy
        b.textContent = label
        b.onclick = () => this.handlers.onUseExpBooks?.(petId, step)
        btnRow.append(b)
      }
      if (owned.exp >= lv.exp_to_next && profile.beri >= lv.beri_to_next) {
        const rawLv = document.createElement('button')
        rawLv.type = 'button'
        rawLv.textContent = 'Lên 1 Cấp bằng EXP sẵn có'
        rawLv.onclick = () => this.handlers.onLevelUpPet(petId)
        btnRow.append(rawLv)
      }
      lvBox.append(matRow, btnRow)
    } else {
      lvBox.innerHTML += '<p class="pve-notice">Pet đã đạt cấp độ tối đa Lv 30!</p>'
    }

    // Star Awakening 1★ -> 6★
    const starRank = owned.star_rank ?? 1
    const starBox = document.createElement('div')
    starBox.className = 'commercial-card'
    starBox.style.marginTop = '10px'
    const reqShards = 15 + starRank * 15
    const reqBeri = 400 * starRank
    const lineShards = profile.pet_shards[pet.evolution_line] ?? 0
    const uniShards = isSPlusRank(pet.rank) ? profile.universal_shards_mega ?? 0 : profile.universal_shards_s ?? 0
    const totalShards = lineShards + uniShards

    starBox.innerHTML = `<h4>Đột Phá Sao (${'★'.repeat(starRank)}${'☆'.repeat(Math.max(0, 6 - starRank))}) · +7% HP/ATK/DEF, +1.5% Bạo, +1.2% Xuyên Giáp mỗi Sao!</h4>`
    if (starRank < 6) {
      const mRow = document.createElement('div')
      mRow.className = 'material-slot-row'
      mRow.append(
        this.makeMaterialSlot(
          `Mảnh ${pet.evolution_line} (+Vạn Năng)`,
          totalShards,
          reqShards,
          petId,
          pet.name,
          `pet_shards_${pet.evolution_line}`,
          'level',
        ),
        this.makeMaterialSlot('Beri', profile.beri, reqBeri, petId, pet.name, 'beri', 'level'),
      )
      const awakenBtn = document.createElement('button')
      awakenBtn.type = 'button'
      awakenBtn.className = 'btn-primary'
      awakenBtn.dataset.awakenStar = petId
      awakenBtn.disabled = busy || totalShards < reqShards || profile.beri < reqBeri
      awakenBtn.textContent = `Đột Phá Lên ${starRank + 1}★`
      awakenBtn.onclick = () => this.handlers.onAwakenPetStar?.(petId)
      starBox.append(mRow, awakenBtn)
    } else {
      starBox.innerHTML += '<p class="pve-notice">Pet đã đạt Đột Phá Tối Thượng 6★!</p>'
    }

    host.append(lvBox, starBox)
  }

  private renderEvolutionSubTab(
    host: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    busy: boolean,
  ): void {
    const owned = profile.owned_pets[petId]
    const pet = getPet(petId)
    const chain = getEvolutionChainForPet(petId)
    const evo = nextEvolutionTarget(petId)

    const box = document.createElement('div')
    box.className = 'commercial-card rank-frame'
    box.dataset.rank = pet.rank

    const header = document.createElement('div')
    header.style.display = 'flex'
    header.style.justifyContent = 'space-between'
    header.style.alignItems = 'center'
    header.style.flexWrap = 'wrap'
    header.style.gap = '8px'
    header.innerHTML = `<h4>Chuỗi Tiến Hóa 3 Dạng · ${formatRankBadge(pet.rank)}</h4>
      <span class="pve-badge">Cấp Chung: Lv ${owned.level}/${CATALOG_PROGRESSION.max_level} · Bảo toàn EXP, Sao &amp; Cổ Ngữ</span>`
    box.append(header)

    if (chain.length > 0) {
      const strip = document.createElement('div')
      strip.className = 'evo-chain-strip'
      for (const stagePet of chain) {
        const node = document.createElement('div')
        node.className = `evo-chain-node ${stagePet.id === pet.id ? 'is-current' : ''}`
        const sArt = this.handlers.resolvePetAssets?.(stagePet.id)
        const sImg = sArt?.portraitUrl ?? sArt?.spriteUrl
        if (sImg) {
          const img = document.createElement('img')
          img.src = sImg
          img.alt = stagePet.name
          img.onerror = () => img.remove()
          node.append(img)
        }
        const milestone = stagePet.form === 1 ? 'Dạng 1 (Khởi đầu)' : stagePet.form === 2 ? 'Dạng 2 (Lv 10)' : 'Dạng 3 (Lv 20)'
        const title = document.createElement('strong')
        title.textContent = stagePet.name
        const sub = document.createElement('small')
        sub.textContent = `${milestone} · HP ${stagePet.max_hp} · ATK ${stagePet.atk}`
        node.append(title, sub)
        strip.append(node)
      }
      box.append(strip)
    }

    if (!evo) {
      const doneNote = document.createElement('p')
      doneNote.className = 'pve-notice'
      doneNote.textContent = `${pet.name} đã đạt Dạng 3 tối thượng trong ${formatRankBadge(pet.rank)}!`
      box.append(doneNote)
      host.append(box)
      return
    }
    const { target, recipe } = evo
    const stonesHave = profile.element_stones[pet.element]
    const shardsHave = profile.pet_shards[pet.evolution_line] ?? 0
    const nextDesc = document.createElement('small')
    nextDesc.textContent = `Tiến hóa ${pet.name} (Dạng ${pet.form}) → ${target.name} (Dạng ${target.form}) · Yêu cầu tối thiểu Lv ${recipe.min_pet_level} (Hiện tại Lv ${owned.level}). Bấm nguyên liệu thiếu để Mua Nhanh / Càn Quét!`
    box.append(nextDesc)

    const mRow = document.createElement('div')
    mRow.className = 'material-slot-row'
    mRow.append(
      this.makeMaterialSlot(`Đá ${ELEMENT_LABELS[pet.element]}`, stonesHave, recipe.element_stones, petId, pet.name, `element_stones_${pet.element}`, 'evolve'),
      this.makeMaterialSlot('Linh Thể', profile.spirit_essence, recipe.spirit_essence, petId, pet.name, 'spirit_essence', 'evolve'),
      this.makeMaterialSlot('Hồn Hộ Vệ', profile.guardian_soul, recipe.guardian_soul, petId, pet.name, 'guardian_soul', 'evolve'),
      this.makeMaterialSlot(`Mảnh ${pet.evolution_line}`, shardsHave, recipe.pet_shards, petId, pet.name, `pet_shards_${pet.evolution_line}`, 'evolve'),
      this.makeMaterialSlot('Beri', profile.beri, recipe.beri_cost, petId, pet.name, 'beri', 'evolve'),
    )

    const ready =
      owned.level >= recipe.min_pet_level &&
      stonesHave >= recipe.element_stones &&
      profile.spirit_essence >= recipe.spirit_essence &&
      profile.guardian_soul >= recipe.guardian_soul &&
      shardsHave >= recipe.pet_shards &&
      profile.beri >= recipe.beri_cost &&
      !profile.owned_pets[target.id]

    const evoBtn = document.createElement('button')
    evoBtn.type = 'button'
    evoBtn.className = 'btn-primary'
    evoBtn.dataset.evolvePet = petId
    evoBtn.disabled = busy || !ready
    evoBtn.textContent = ready ? `Tiến Hóa Ngay → ${target.name} (Dạng ${target.form})` : 'Chưa đủ điều kiện (Bấm nguyên liệu đỏ để mua nhanh)'
    evoBtn.onclick = () => this.handlers.onEvolvePet(petId)

    box.append(mRow, evoBtn)
    host.append(box)
  }

  private renderCardsSubTab(
    host: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    busy: boolean,
  ): void {
    const owned = profile.owned_pets[petId]
    const pet = getPet(petId)
    if (!petHasUltimate(pet.rank)) {
      const locked = document.createElement('div')
      locked.className = 'ultimate-gate-notice'
      locked.dataset.ultimateGateLocked = 'true'
      locked.innerHTML = `<strong>🔒 Mở khóa thẻ Ultimate từ Bậc S trở lên</strong>
        <small>${pet.name} thuộc ${formatRankBadge(pet.rank)} (Dạng ${pet.form}) nên chiến đấu thuần túy với Nội Tại + Đánh Thường + Chiêu Ngũ Hành + Kỹ Năng Nộ.</small>`
      host.append(locked)
      return
    }
    const equippedId = owned.equipped_card_id ?? getPetUltimateCard(petId)?.id ?? null
    const equipped = equippedId ? CATALOG_CARDS_BY_ID.get(equippedId) ?? null : null

    const box = document.createElement('div')
    box.className = 'commercial-card rank-frame'
    box.dataset.rank = pet.rank
    box.innerHTML = `<h4>Thẻ Bài Ultimate (${formatRankBadge(pet.rank)} · Dạng ${pet.form}): ${equipped ? equipped.name : 'Chưa lắp'}</h4>`
    if (equipped) {
      const desc = document.createElement('small')
      desc.textContent = equipped.description
      box.append(desc)
      if (equipped.board_impact || equipped.ultimate_rule) {
        box.append(buildMiniBoardGrid(equipped.board_impact, false, equipped))
      }
      if (owned.equipped_card_id && this.handlers.onUnequipCard) {
        const un = document.createElement('button')
        un.type = 'button'
        un.disabled = busy
        un.textContent = 'Tháo Thẻ Ultimate'
        un.onclick = () => this.handlers.onUnequipCard?.(petId)
        box.append(un)
      }
    }

    const ownedCards = Object.values(profile.owned_cards ?? {}).filter((oc) => {
      const meta = CATALOG_CARDS_BY_ID.get(oc.card_id)
      return (
        meta &&
        meta.pet_rank === pet.rank &&
        meta.pet_form === pet.form &&
        (!meta.owner_pet_id || meta.owner_pet_id === pet.id)
      )
    })
    if (ownedCards.length > 0 && this.handlers.onEquipCard) {
      const list = document.createElement('div')
      list.className = 'material-slot-row'
      for (const oc of ownedCards) {
        const meta = CATALOG_CARDS_BY_ID.get(oc.card_id)!
        const b = document.createElement('button')
        b.type = 'button'
        b.className = owned.equipped_card_id === oc.card_id ? 'btn-primary' : ''
        b.disabled = busy || owned.equipped_card_id === oc.card_id
        b.textContent = `${meta.name} (Lv${oc.level})`
        b.onclick = () => this.handlers.onEquipCard?.(petId, oc.card_id)
        list.append(b)
      }
      box.append(list)
    }
    host.append(box)
  }

  private renderRunesSubTab(
    host: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    busy: boolean,
  ): void {
    const owned = profile.owned_pets[petId]
    const equipped = owned.equipped_runes ?? {}
    const allRunes = Object.values(profile.runes ?? {})

    const top = document.createElement('div')
    top.className = 'material-slot-row'
    const autoBtn = document.createElement('button')
    autoBtn.type = 'button'
    autoBtn.className = 'btn-primary'
    autoBtn.dataset.autoEquipRunes = petId
    autoBtn.disabled = busy || allRunes.length === 0
    autoBtn.textContent = 'Tự Lắp Bộ Cổ Ngữ Mạnh Nhất (1 Chạm)'
    autoBtn.onclick = () => this.handlers.onAutoEquipRunes?.(petId)

    const setSelect = document.createElement('select')
    for (const [k, info] of Object.entries(RUNE_SET_LABELS)) {
      const opt = document.createElement('option')
      opt.value = k
      opt.textContent = `${info.name} (2: ${info.set2})`
      opt.selected = k === this.forgeSet
      setSelect.append(opt)
    }
    setSelect.onchange = () => {
      this.forgeSet = setSelect.value as RuneSetKind
    }

    const slotSelect = document.createElement('select')
    for (let s = 1; s <= 6; s++) {
      const opt = document.createElement('option')
      opt.value = String(s)
      opt.textContent = `Ô ${s}`
      opt.selected = s === this.forgeSlot
      slotSelect.append(opt)
    }
    slotSelect.onchange = () => {
      this.forgeSlot = Number(slotSelect.value)
    }

    const forgeBtn = document.createElement('button')
    forgeBtn.type = 'button'
    forgeBtn.dataset.forgeRune = 'true'
    forgeBtn.disabled = busy
    forgeBtn.textContent = 'Rèn Cổ Ngữ (200 Beri · 15 Ấn Ký)'
    forgeBtn.onclick = () => this.handlers.onForgeRune?.(this.forgeSet, this.forgeSlot)
    top.append(autoBtn, setSelect, slotSelect, forgeBtn)
    host.append(top)

    // 6-slot display
    const hex = document.createElement('div')
    hex.className = 'rune-hex-grid'
    for (let slot = 1; slot <= 6; slot++) {
      const uid = equipped[String(slot)]
      const rune = uid ? profile.runes?.[uid] : null
      const card = document.createElement('div')
      card.className = `commercial-card ${rune ? 'is-featured' : ''}`
      if (rune) {
        const setInfo = RUNE_SET_LABELS[rune.set]
        card.innerHTML = `<strong>Ô ${slot} · ${setInfo.name} ${'★'.repeat(rune.rarity)} (+${rune.level})</strong>
          <small>Chính: ${RUNE_STAT_LABELS[rune.main_stat]} ${formatRuneStatValue(rune.main_stat, rune.main_value)}</small>
          <small>${rune.substats.map((s) => `${RUNE_STAT_LABELS[s.stat]} ${formatRuneStatValue(s.stat, s.value)}`).join(' · ')}</small>`
        const row = document.createElement('div')
        row.className = 'material-slot-row'
        const up = document.createElement('button')
        up.type = 'button'
        up.disabled = busy || rune.level >= 15
        up.textContent = rune.level >= 15 ? 'Max +15' : `Cường Hóa +${rune.level + 1}`
        up.onclick = () => this.handlers.onUpgradeRune?.(rune.uid)
        const un = document.createElement('button')
        un.type = 'button'
        un.disabled = busy
        un.textContent = 'Tháo'
        un.onclick = () => this.handlers.onUnequipRune?.(petId, slot)
        row.append(up, un)
        card.append(row)
      } else {
        card.innerHTML = `<strong>Ô ${slot} · Trống</strong><small>Chưa lắp Cổ Ngữ</small>`
        const match = allRunes.find((r) => r.slot === slot)
        if (match) {
          const eq = document.createElement('button')
          eq.type = 'button'
          eq.disabled = busy
          eq.textContent = `Lắp ${RUNE_SET_LABELS[match.set].name} +${match.level}`
          eq.onclick = () => this.handlers.onEquipRune?.(petId, match.uid)
          card.append(eq)
        }
      }
      hex.append(card)
    }
    host.append(hex)
  }
}
