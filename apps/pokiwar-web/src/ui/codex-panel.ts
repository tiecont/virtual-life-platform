import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  ELEMENT_LABELS,
  RIG_LABELS,
  TIER_LABELS,
  getEvolutionLineTrios,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  type CatalogPet,
} from '../combat/catalog'
import type { Element } from '../combat/wire'
import { buildMiniBoardGrid, computePetFullSpecs } from '../combat/pet-specs'
import type { PlayerProfile } from '../progression/adapter'

export interface CodexPanelHandlers {
  resolvePetAssets?(petId: string): ResolvedPetAssets
  onSelectOwnedPet?(petId: string): void
}

type ElementFilter = 'all' | Element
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

export class CodexPanel {
  private filterElement: ElementFilter = 'all'
  private ownershipFilter: OwnershipFilter = 'all'
  private searchQuery = ''

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: CodexPanelHandlers = {},
  ) {}

  getFilterElement(): ElementFilter {
    return this.filterElement
  }

  private renderPetTile(pet: CatalogPet, owned: boolean, busy: boolean): HTMLElement {
    const card = document.createElement('article')
    card.className = `codex-pet-card ${owned ? 'is-owned' : 'is-unowned'} ${pet.fixed_legendary ? 'is-boss' : ''}`
    card.dataset.codexPetId = pet.id
    card.dataset.element = pet.element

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
    badge.className = 'pve-badge'
    badge.textContent = pet.fixed_legendary
      ? `${ELEMENT_LABELS[pet.element]} · Boss Độc Bản`
      : `${ELEMENT_LABELS[pet.element]} · ${TIER_LABELS[pet.tier]}`
    head.append(titleWrap, badge)

    const specs = computePetFullSpecs(pet)
    const statsEl = document.createElement('small')
    statsEl.textContent = `[${specs.role.badge}] HP ${pet.max_hp} · Công ${pet.atk} · Thủ ${pet.def} · Bạo ${((pet.crit_rate_pm ?? 100) / 10).toFixed(0)}% · Xuyên ${((pet.armor_pierce_pm ?? 60) / 10).toFixed(0)}% · ${RIG_LABELS[pet.rig_archetype]}`

    const passive = getPetPassive(pet.id)
    const rage = getPetRageSkill(pet.id)
    const ultimate = getPetUltimateCard(pet.id)
    const skillEl = document.createElement('small')
    skillEl.className = 'codex-skills'
    skillEl.textContent = [
      `Nội tại: ${passive.name}`,
      `Nộ: ${rage.name}`,
      ultimate ? `Ultimate: ${ultimate.name}` : 'Ultimate: Mở ở bậc S+',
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
    const bosses = CATALOG_PETS.filter((pet) => pet.fixed_legendary)

    const summaryBar = document.createElement('div')
    summaryBar.className = 'codex-summary-bar'
    const title = document.createElement('strong')
    title.textContent = `Sổ Tay Linh Thú · ${ownedCount}/${CATALOG_PETS.length} Đã Thu Phục`
    const completedTrios = trios.filter(
      (t) => Boolean(ownedMap[t.basic.id]) && Boolean(ownedMap[t.s.id]) && Boolean(ownedMap[t.mega.id]),
    ).length
    const bondPct = Math.min(20, completedTrios * 2)
    const sub = document.createElement('small')
    sub.textContent = `${trios.length} nhánh tiến hóa 3 bậc · ${bosses.length} Boss Độc Bản · Duyên Phận Codex: ${completedTrios} bộ (+${bondPct}% HP & Công toàn đội)`
    summaryBar.append(title, sub)
    wrap.append(summaryBar)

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
    searchInput.setAttribute('placeholder', 'Tìm theo tên Pet hoặc nhánh...')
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

    filterBar.append(filterRow, ownRow, searchInput)
    wrap.append(filterBar)

    const q = this.searchQuery.trim().toLowerCase()
    const matchesPet = (pet: CatalogPet): boolean => {
      if (this.filterElement !== 'all' && pet.element !== this.filterElement) return false
      const isOwned = Boolean(ownedMap[pet.id])
      if (this.ownershipFilter === 'owned' && !isOwned) return false
      if (this.ownershipFilter === 'unowned' && isOwned) return false
      if (q && !pet.name.toLowerCase().includes(q) && !pet.evolution_line.toLowerCase().includes(q)) {
        return false
      }
      return true
    }

    const visibleBosses = bosses.filter(matchesPet)
    if (visibleBosses.length > 0) {
      const bossHeading = document.createElement('h3')
      bossHeading.className = 'codex-section-title'
      bossHeading.textContent = `Thủ Lĩnh Độc Bản (${visibleBosses.length})`
      wrap.append(bossHeading)

      const bossGrid = document.createElement('div')
      bossGrid.className = 'codex-boss-grid'
      for (const boss of visibleBosses) {
        bossGrid.append(this.renderPetTile(boss, Boolean(ownedMap[boss.id]), busy))
      }
      wrap.append(bossGrid)
    }

    const visibleTrios = trios
      .map((trio) => ({
        trio,
        forms: [trio.basic, trio.s, trio.mega].filter(matchesPet),
      }))
      .filter((entry) => entry.forms.length > 0)
    const linesHeading = document.createElement('h3')
    linesHeading.className = 'codex-section-title'
    linesHeading.textContent = `Nhánh Tiến Hóa 3 Bậc (${visibleTrios.length} nhánh)`
    wrap.append(linesHeading)

    const triosWrap = document.createElement('div')
    triosWrap.className = 'codex-trios-list'
    for (const { trio, forms } of visibleTrios) {
      const group = document.createElement('section')
      group.className = 'codex-trio-group'
      group.dataset.codexLine = trio.lineId

      const groupHead = document.createElement('div')
      groupHead.className = 'codex-trio-head'
      const trioTitle = document.createElement('strong')
      trioTitle.textContent = `${trio.basic.name} → ${trio.s.name} → ${trio.mega.name}`
      const trioBadge = document.createElement('span')
      trioBadge.className = 'pve-badge'
      trioBadge.textContent = ELEMENT_LABELS[trio.element]
      groupHead.append(trioTitle, trioBadge)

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
