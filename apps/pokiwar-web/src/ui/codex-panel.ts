import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  PET_RANKS,
  RANK_PROFILES,
  RIG_LABELS,
  formatRankBadge,
  formatRankShort,
  getEvolutionLineTrios,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  petHasUltimate,
  petLabel,
  type CatalogPet,
  type PetRank,
} from '../combat/catalog'
import type { Element } from '../combat/wire'
import { buildMiniBoardGrid, computePetFullSpecs } from '../combat/pet-specs'
import type { PlayerProfile } from '../progression/adapter'

export interface CodexPanelHandlers {
  resolvePetAssets?(petId: string): ResolvedPetAssets
  onSelectOwnedPet?(petId: string): void
}

type ElementFilter = 'all' | Element
type RankFilter = 'all' | PetRank
type OwnershipFilter = 'all' | 'owned' | 'unowned'

const ELEMENT_FILTERS: { id: ElementFilter; label: string }[] = [
  { id: 'all', label: 'Tất Cả' },
  { id: 'metal', label: 'Kim' },
  { id: 'wood', label: 'Mộc' },
  { id: 'water', label: 'Thủy' },
  { id: 'fire', label: 'Hỏa' },
  { id: 'earth', label: 'Thổ' },
]

const OWNERSHIP_FILTERS: { id: OwnershipFilter; label: string }[] = [
  { id: 'all', label: 'Mọi trạng thái' },
  { id: 'owned', label: 'Đã sở hữu' },
  { id: 'unowned', label: 'Chưa mở' },
]

const ATMOSPHERE_LABELS_VI: Record<string, string> = {
  none: 'Thuần cận chiến (Không vòm trời)',
  focal: 'Huy hiệu tiêu điểm (S)',
  horizon: 'Chân trời cổ ngữ (Huyền Thoại)',
  field: 'Trường năng lượng (Mega)',
  dome: 'Vòm lụa tinh tú (Mega S)',
  cosmic: 'Tinh hà vũ trụ 1088×720 (Galaxy)',
  seismic: 'Địa chấn lò phản ứng (Titan)',
  sacred: 'Nhật thực Thánh Ấn Mandala (Ancient)',
}

export class CodexPanel {
  private filterElement: ElementFilter = 'all'
  private filterRank: RankFilter = 'all'
  private ownershipFilter: OwnershipFilter = 'all'
  private searchQuery = ''
  private pyramidOpen = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: CodexPanelHandlers = {},
  ) {}

  getFilterElement(): ElementFilter {
    return this.filterElement
  }

  getFilterRank(): RankFilter {
    return this.filterRank
  }

  private renderRankPyramidShowcase(): HTMLElement {
    const details = document.createElement('details')
    details.className = 'rank-pyramid-drawer'
    details.dataset.rankPyramidShowcase = 'true'
    details.open = this.pyramidOpen
    details.ontoggle = () => {
      this.pyramidOpen = details.open
    }

    const summary = document.createElement('summary')
    const sumTitle = document.createElement('span')
    sumTitle.textContent = '✦ Tháp Phẩm Chất 11 Bậc (D → Ancient) · Khung Hình · Chỉ Số · Cổng Ultimate S+ · Cảm Giác Chiến Đấu'
    const sumCount = document.createElement('small')
    sumCount.textContent = `${PET_RANKS.length} bậc chuẩn SOP v3.4`
    summary.append(sumTitle, sumCount)
    details.append(summary)

    const grid = document.createElement('div')
    grid.className = 'rank-pyramid-grid'

    for (const rank of PET_RANKS) {
      const profile = RANK_PROFILES[rank]
      const countInCatalog = CATALOG_PETS.filter((p) => p.rank === rank).length
      const card = document.createElement('article')
      card.className = 'rank-pyramid-card rank-frame'
      card.dataset.rank = rank
      card.dataset.pyramidRank = rank

      const head = document.createElement('div')
      head.className = 'rank-pyramid-card-head'
      const badge = document.createElement('span')
      badge.className = 'rank-badge'
      badge.dataset.rank = rank
      badge.textContent = formatRankBadge(rank)
      const countEl = document.createElement('small')
      countEl.textContent = countInCatalog > 0 ? `${countInCatalog / 3} nhánh (${countInCatalog} Pet)` : 'Sẵn sàng mở rộng'
      head.append(badge, countEl)

      const frameLine = document.createElement('small')
      frameLine.textContent = `${profile.frameStyleVi} · Phí tiến hóa ${(profile.evolutionCostPm / 10).toFixed(0)}% · Trùng +${profile.duplicateShards} mảnh`

      const metrics = document.createElement('div')
      metrics.className = 'rank-pyramid-metrics'
      const f1 = profile.statBands[1]
      const f3 = profile.statBands[3]
      const items = [
        `HP D1→D3: ${f1.hp[0]}–${f3.hp[1]}`,
        `ATK D1→D3: ${f1.atk[0]}–${f3.atk[1]}`,
        `VFX ${profile.vfxScale.toFixed(2)}× · Rung ${profile.shakeMul.toFixed(2)}×`,
        `Hitstop ${profile.hitstopMs}ms · Dim ${Math.round(profile.dimAlpha * 100)}%`,
      ]
      for (const text of items) {
        const span = document.createElement('span')
        span.textContent = text
        metrics.append(span)
      }

      const gate = document.createElement('div')
      gate.className = 'rank-pyramid-gate'
      gate.textContent = profile.hasUltimate && profile.ultimateBudget
        ? `★ Mở khóa Ultimate (Dạng 1–3) · Mana ${profile.ultimateBudget.mana[0]}–${profile.ultimateBudget.mana[1]} · CD ${profile.ultimateBudget.cooldown[0]}–${profile.ultimateBudget.cooldown[1]}L · ${profile.ultimateBudget.boardGems[0]}–${profile.ultimateBudget.boardGems[1]} ô · ${ATMOSPHERE_LABELS_VI[profile.atmosphereAllowance]}`
        : `🔒 Mở khóa thẻ Ultimate từ Bậc S trở lên · ${ATMOSPHERE_LABELS_VI[profile.atmosphereAllowance]}`

      card.append(head, frameLine, metrics, gate)
      grid.append(card)
    }

    details.append(grid)
    return details
  }

  private renderPetTile(pet: CatalogPet, owned: boolean, busy: boolean): HTMLElement {
    const card = document.createElement('article')
    card.className = `codex-pet-card rank-frame ${owned ? 'is-owned' : 'is-unowned'}`
    card.dataset.codexPetId = pet.id
    card.dataset.element = pet.element
    card.dataset.rank = pet.rank
    card.dataset.form = String(pet.form)

    const head = document.createElement('div')
    head.className = 'pve-card-head'
    const titleWrap = document.createElement('div')
    titleWrap.className = 'pve-card-title-row'

    const art = this.handlers.resolvePetAssets?.(pet.id)
    const imgUrl = art?.portraitUrl ?? art?.spriteUrl
    if (imgUrl) {
      const img = document.createElement('img')
      img.className = 'pve-thumb'
      img.src = imgUrl
      img.alt = pet.name
      img.onerror = () => img.remove()
      titleWrap.append(img)
    }

    const nameEl = document.createElement('strong')
    nameEl.textContent = pet.name
    titleWrap.append(nameEl)

    const badge = document.createElement('span')
    badge.className = 'rank-badge'
    badge.dataset.rank = pet.rank
    badge.textContent = `${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]}`
    head.append(titleWrap, badge)

    const specs = computePetFullSpecs(pet)
    const statsEl = document.createElement('small')
    const evoNote = pet.form === 1 ? 'Dạng khởi đầu' : pet.form === 2 ? 'Tiến hóa Lv 10' : 'Tiến hóa Lv 20'
    statsEl.textContent = `[${specs.role.badge}] ${evoNote} · HP ${pet.max_hp} · Công ${pet.atk} · Thủ ${pet.def} · Bạo ${((pet.crit_rate_pm ?? 100) / 10).toFixed(0)}% · ${RIG_LABELS[pet.rig_archetype]}`

    const passive = getPetPassive(pet.id)
    const rage = getPetRageSkill(pet.id)
    const ultimate = getPetUltimateCard(pet.id)
    const skillEl = document.createElement('small')
    skillEl.className = 'codex-skills'
    skillEl.textContent = [
      `Nội tại: ${passive.name}`,
      `Nộ: ${rage.name}`,
      ultimate
        ? `Ultimate: ${ultimate.name}`
        : !petHasUltimate(pet.rank)
          ? 'Mở khóa thẻ Ultimate từ Bậc S trở lên'
          : 'Ultimate: Sẵn sàng',
    ].join(' · ')
    const miniBoard =
      ultimate && (ultimate.board_impact || ultimate.ultimate_rule)
        ? buildMiniBoardGrid(ultimate.board_impact, true, ultimate)
        : rage.board_impact
          ? buildMiniBoardGrid(rage.board_impact, true)
          : null

    const foot = document.createElement('div')
    foot.className = 'codex-foot'
    const statusTag = document.createElement('span')
    statusTag.className = `codex-own-pill ${owned ? 'is-owned' : ''}`
    statusTag.textContent = owned ? 'Đã sở hữu' : 'Chưa mở khóa'
    foot.append(statusTag)

    if (owned && this.handlers.onSelectOwnedPet) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.disabled = busy
      btn.textContent = 'Đặt làm xuất trận'
      btn.onclick = () => this.handlers.onSelectOwnedPet?.(pet.id)
      foot.append(btn)
    }

    if (miniBoard) card.append(head, statsEl, skillEl, miniBoard, foot)
    else card.append(head, statsEl, skillEl, foot)
    return card
  }

  render(profile: PlayerProfile | null, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'codex-wrap'

    const ownedMap = profile?.owned_pets ?? {}
    const ownedCount = CATALOG_PETS.filter((pet) => Boolean(ownedMap[pet.id])).length
    const trios = getEvolutionLineTrios()

    const summaryBar = document.createElement('div')
    summaryBar.className = 'codex-summary-bar'
    const title = document.createElement('strong')
    title.textContent = `Sổ Tay Linh Thú · ${ownedCount}/${CATALOG_PETS.length} Đã Thu Phục`
    const completedTrios = trios.filter(
      (t) => Boolean(ownedMap[t.form1.id]) && Boolean(ownedMap[t.form2.id]) && Boolean(ownedMap[t.form3.id]),
    ).length
    const bondPct = Math.min(20, completedTrios * 2)
    const sub = document.createElement('small')
    sub.textContent = `${trios.length} nhánh tiến hóa 3 dạng (Lv 1 → Lv 10 → Lv 20, tối đa Lv ${CATALOG_PROGRESSION.max_level}) · Hệ 11 Bậc D → Ancient · Duyên Phận Codex: ${completedTrios} bộ (+${bondPct}% HP & Công toàn đội)`
    summaryBar.append(title, sub)
    wrap.append(summaryBar)

    // Interactive 11-Rank Pyramid Showcase Drawer
    wrap.append(this.renderRankPyramidShowcase())

    const filterBar = document.createElement('div')
    filterBar.className = 'codex-filter-bar'

    const filterRow = document.createElement('div')
    filterRow.className = 'pve-tabs'
    for (const item of ELEMENT_FILTERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.codexElement = item.id
      btn.setAttribute('aria-pressed', String(this.filterElement === item.id))
      const matchingCount =
        item.id === 'all'
          ? CATALOG_PETS.length
          : CATALOG_PETS.filter((p) => p.element === item.id).length
      btn.textContent = `${item.label} (${matchingCount})`
      btn.onclick = () => {
        this.filterElement = item.id
        this.render(profile, busy)
      }
      filterRow.append(btn)
    }

    const rankRow = document.createElement('div')
    rankRow.className = 'pve-tabs'
    const allRankBtn = document.createElement('button')
    allRankBtn.type = 'button'
    allRankBtn.dataset.codexRank = 'all'
    allRankBtn.setAttribute('aria-pressed', String(this.filterRank === 'all'))
    allRankBtn.textContent = `Mọi bậc (${CATALOG_PETS.length})`
    allRankBtn.onclick = () => {
      this.filterRank = 'all'
      this.render(profile, busy)
    }
    rankRow.append(allRankBtn)
    for (const rank of PET_RANKS) {
      const count = CATALOG_PETS.filter((p) => p.rank === rank).length
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.codexRank = rank
      btn.dataset.rank = rank
      btn.setAttribute('aria-pressed', String(this.filterRank === rank))
      btn.textContent = `${formatRankShort(rank)} (${count})`
      btn.onclick = () => {
        this.filterRank = rank
        this.render(profile, busy)
      }
      rankRow.append(btn)
    }

    const ownRow = document.createElement('div')
    ownRow.className = 'pve-tabs'
    for (const ownOpt of OWNERSHIP_FILTERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.codexOwn = ownOpt.id
      btn.setAttribute('aria-pressed', String(this.ownershipFilter === ownOpt.id))
      btn.textContent = ownOpt.label
      btn.onclick = () => {
        this.ownershipFilter = ownOpt.id
        this.render(profile, busy)
      }
      ownRow.append(btn)
    }

    const searchInput = document.createElement('input')
    searchInput.type = 'search'
    searchInput.className = 'codex-search-input'
    searchInput.dataset.codexSearch = 'true'
    searchInput.value = this.searchQuery
    searchInput.setAttribute('placeholder', 'Tìm theo tên Pet, bậc hoặc nhánh...')
    searchInput.setAttribute('aria-label', 'Tìm Pet trong Sổ Tay')
    searchInput.onchange = () => {
      this.searchQuery = searchInput.value
      this.render(profile, busy)
    }
    if ('oninput' in searchInput) {
      searchInput.oninput = () => {
        this.searchQuery = searchInput.value
        this.render(profile, busy)
      }
    }

    filterBar.append(filterRow, rankRow, ownRow, searchInput)
    wrap.append(filterBar)

    const q = this.searchQuery.trim().toLowerCase()
    const matchesPet = (pet: CatalogPet): boolean => {
      if (this.filterElement !== 'all' && pet.element !== this.filterElement) return false
      if (this.filterRank !== 'all' && pet.rank !== this.filterRank) return false
      const isOwned = Boolean(ownedMap[pet.id])
      if (this.ownershipFilter === 'owned' && !isOwned) return false
      if (this.ownershipFilter === 'unowned' && isOwned) return false
      if (
        q &&
        !pet.name.toLowerCase().includes(q) &&
        !pet.evolution_line.toLowerCase().includes(q) &&
        !pet.rank.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    }

    const visibleTrios = trios
      .map((trio) => ({
        trio,
        forms: trio.forms.filter(matchesPet),
      }))
      .filter((entry) => entry.forms.length > 0)
      .sort((a, b) => RANK_PROFILES[b.trio.rank].order - RANK_PROFILES[a.trio.rank].order)

    const linesHeading = document.createElement('h3')
    linesHeading.className = 'codex-section-title'
    linesHeading.textContent = `Nhánh Tiến Hóa 3 Dạng Đồng Nhất Bậc (${visibleTrios.length} nhánh · ${visibleTrios.reduce((s, e) => s + e.forms.length, 0)} Pet)`
    wrap.append(linesHeading)

    const triosWrap = document.createElement('div')
    triosWrap.className = 'codex-trios-list'
    for (const { trio, forms } of visibleTrios) {
      const group = document.createElement('section')
      group.className = 'codex-trio-group'
      group.dataset.codexLine = trio.lineId
      group.dataset.rank = trio.rank

      const groupHead = document.createElement('div')
      groupHead.className = 'codex-trio-head'
      const trioTitle = document.createElement('strong')
      trioTitle.textContent = `${trio.form1.name} → ${trio.form2.name} (Lv 10) → ${trio.form3.name} (Lv 20)`
      const trioBadges = document.createElement('div')
      trioBadges.style.display = 'flex'
      trioBadges.style.gap = '6px'
      trioBadges.style.alignItems = 'center'
      const rankBadge = document.createElement('span')
      rankBadge.className = 'rank-badge'
      rankBadge.dataset.rank = trio.rank
      rankBadge.textContent = formatRankBadge(trio.rank)
      const elemBadge = document.createElement('span')
      elemBadge.className = 'pve-badge'
      elemBadge.textContent = ELEMENT_LABELS[trio.element]
      trioBadges.append(rankBadge, elemBadge)
      groupHead.append(trioTitle, trioBadges)

      const row = document.createElement('div')
      row.className = 'codex-trio-grid'
      for (const form of forms) {
        row.append(this.renderPetTile(form, Boolean(ownedMap[form.id]), busy))
      }

      group.append(groupHead, row)
      triosWrap.append(group)
    }
    wrap.append(triosWrap)

    this.host.append(wrap)
  }
}
