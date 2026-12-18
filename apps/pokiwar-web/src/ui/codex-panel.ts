import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  ELEMENT_LABELS,
  PET_RANKS,
  RANK_PROFILES,
  formatRankBadge,
  formatRankShort,
  getEvolutionLineTrios,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  petHasUltimate,
  petLabel,
  type CatalogPet,
  type PetRank,
} from '../combat/catalog'
import type { Element } from '../combat/wire'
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
  { id: 'all', label: 'Tất cả' },
  { id: 'owned', label: 'Đã có' },
  { id: 'unowned', label: 'Chưa mở' },
]

export class CodexPanel {
  private filterElement: ElementFilter = 'all'
  private filterRank: RankFilter = 'all'
  private ownershipFilter: OwnershipFilter = 'all'
  private searchQuery = ''
  private selectedPetId: string | null = null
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
    details.className = 'pk-glass'
    details.style.padding = '10px 16px'
    details.dataset.rankPyramidShowcase = 'true'
    details.open = this.pyramidOpen
    details.ontoggle = () => {
      this.pyramidOpen = details.open
    }

    const summary = document.createElement('summary')
    summary.style.display = 'flex'
    summary.style.justifyContent = 'space-between'
    summary.style.alignItems = 'center'
    summary.style.cursor = 'pointer'
    summary.style.fontSize = '12.5px'
    summary.style.fontWeight = '750'
    summary.style.color = '#ffd986'
    const sumTitle = document.createElement('span')
    sumTitle.textContent = 'Hệ Thống 11 Phẩm Chất (Hạng D → Ancient)'
    const sumCount = document.createElement('small')
    sumCount.style.color = '#a9c4e6'
    sumCount.textContent = `${PET_RANKS.length} bậc`
    summary.append(sumTitle, sumCount)
    details.append(summary)

    const grid = document.createElement('div')
    grid.className = 'rank-pyramid-grid'
    grid.style.marginTop = '10px'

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
      countEl.textContent =
        countInCatalog > 0 ? `${countInCatalog / 3} nhánh` : 'Sắp ra mắt'
      head.append(badge, countEl)

      const note = document.createElement('small')
      note.textContent = profile.hasUltimate
        ? `${profile.frameStyleVi} · Mở khóa Tuyệt Kỹ Ultimate`
        : `${profile.frameStyleVi} · Thuần Kỹ Năng & Nộ`

      card.append(head, note)
      grid.append(card)
    }

    details.append(grid)
    return details
  }

  private renderSelectedDetail(
    petId: string,
    owned: boolean,
    busy: boolean,
    onClose: () => void,
  ): HTMLElement {
    const pet = getPet(petId)
    const art = this.handlers.resolvePetAssets?.(pet.id)
    const passive = getPetPassive(pet.id)
    const rage = getPetRageSkill(pet.id)
    const ult = getPetUltimateCard(pet.id)

    const card = document.createElement('section')
    card.className = 'pk-glass'
    card.style.padding = '16px 20px'
    card.style.display = 'grid'
    card.style.gridTemplateColumns = '96px minmax(0, 1fr) auto'
    card.style.alignItems = 'center'
    card.style.gap = '18px'

    const imgWrap = document.createElement('div')
    imgWrap.style.width = '92px'
    imgWrap.style.height = '92px'
    imgWrap.style.display = 'grid'
    imgWrap.style.placeItems = 'center'
    const src = art?.spriteUrl ?? art?.portraitUrl
    if (src) {
      const img = document.createElement('img')
      img.src = src
      img.alt = pet.name
      img.style.width = '88px'
      img.style.height = '88px'
      img.style.objectFit = 'contain'
      img.onerror = () => img.remove()
      imgWrap.append(img)
    }

    const body = document.createElement('div')
    body.style.display = 'grid'
    body.style.gap = '4px'

    const title = document.createElement('strong')
    title.style.fontSize = '16px'
    title.style.color = '#fff6e4'
    title.textContent = `${art?.displayName ?? pet.name} · ${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]}`

    const stats = document.createElement('small')
    stats.style.color = '#ffd986'
    stats.textContent = `Máu ${pet.max_hp} · Công ${pet.atk} · Thủ ${pet.def} · Tốc ${pet.speed}`

    const skills = document.createElement('small')
    skills.style.color = '#c7daf4'
    skills.textContent = [
      `Nội tại: ${passive.name}`,
      `Nộ: ${rage.name}`,
      ult
        ? `Tuyệt kỹ: ${ult.name}`
        : !petHasUltimate(pet.rank)
          ? 'Tuyệt kỹ mở từ Hạng S'
          : 'Tuyệt kỹ sẵn sàng',
    ].join(' · ')

    body.append(title, stats, skills)

    const actions = document.createElement('div')
    actions.style.display = 'grid'
    actions.style.gap = '6px'
    if (owned && this.handlers.onSelectOwnedPet) {
      const pickBtn = document.createElement('button')
      pickBtn.type = 'button'
      pickBtn.className = 'pk-btn-gold'
      pickBtn.style.padding = '7px 14px'
      pickBtn.style.fontSize = '12px'
      pickBtn.disabled = busy
      pickBtn.textContent = 'Xuất Trận'
      pickBtn.onclick = () => this.handlers.onSelectOwnedPet?.(pet.id)
      actions.append(pickBtn)
    }
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'pk-btn-soft'
    closeBtn.style.padding = '5px 12px'
    closeBtn.style.fontSize = '11px'
    closeBtn.textContent = 'Đóng'
    closeBtn.onclick = onClose
    actions.append(closeBtn)

    card.append(imgWrap, body, actions)
    return card
  }

  private renderPetTile(
    pet: CatalogPet,
    owned: boolean,
    onInspect: () => void,
  ): HTMLElement {
    const tile = document.createElement('article')
    tile.className = `pk-codex-tile ${owned ? 'is-owned' : 'is-unowned'}`
    tile.dataset.codexPetId = pet.id
    tile.dataset.element = pet.element
    tile.dataset.rank = pet.rank
    tile.dataset.form = String(pet.form)
    tile.onclick = onInspect

    const art = this.handlers.resolvePetAssets?.(pet.id)
    const imgUrl = art?.portraitUrl ?? art?.spriteUrl
    if (imgUrl) {
      const img = document.createElement('img')
      img.src = imgUrl
      img.alt = pet.name
      img.onerror = () => img.remove()
      tile.append(img)
    }

    const nameEl = document.createElement('strong')
    nameEl.textContent = pet.name

    const formEl = document.createElement('small')
    formEl.textContent = `Dạng ${pet.form}${owned ? ' · Đã có' : ''}`

    tile.append(nameEl, formEl)
    return tile
  }

  render(profile: PlayerProfile | null, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-chamber-body'

    const inner = document.createElement('div')
    inner.className = 'pk-chamber-inner'

    const ownedMap = profile?.owned_pets ?? {}
    const ownedCount = CATALOG_PETS.filter((pet) => Boolean(ownedMap[pet.id])).length
    const trios = getEvolutionLineTrios()
    const completedTrios = trios.filter(
      (t) =>
        Boolean(ownedMap[t.form1.id]) &&
        Boolean(ownedMap[t.form2.id]) &&
        Boolean(ownedMap[t.form3.id]),
    ).length
    const bondPct = Math.min(20, completedTrios * 2)

    // Compact Header & Filter Glass Bar
    const headerBar = document.createElement('div')
    headerBar.className = 'pk-glass'
    headerBar.style.padding = '12px 16px'
    headerBar.style.display = 'grid'
    headerBar.style.gap = '10px'

    const topRow = document.createElement('div')
    topRow.style.display = 'flex'
    topRow.style.flexWrap = 'wrap'
    topRow.style.justifyContent = 'space-between'
    topRow.style.alignItems = 'center'
    topRow.style.gap = '10px'

    const heading = document.createElement('div')
    const title = document.createElement('strong')
    title.style.fontSize = '15px'
    title.style.color = '#fff6e4'
    title.textContent = `Sổ Tay Linh Thú · ${ownedCount}/${CATALOG_PETS.length}`
    const sub = document.createElement('small')
    sub.style.display = 'block'
    sub.style.color = '#a9c4e6'
    sub.textContent = `${trios.length} nhánh tiến hóa · Duyên Phận: +${bondPct}% HP & Công`
    heading.append(title, sub)

    const searchInput = document.createElement('input')
    searchInput.type = 'search'
    searchInput.placeholder = 'Tìm tên Linh Thú...'
    searchInput.value = this.searchQuery
    searchInput.dataset.codexSearch = 'true'
    searchInput.style.minWidth = '210px'
    searchInput.style.padding = '7px 12px'
    searchInput.style.borderRadius = '999px'
    searchInput.oninput = () => {
      this.searchQuery = searchInput.value
      this.render(profile, busy)
    }

    topRow.append(heading, searchInput)

    const controls = document.createElement('div')
    controls.style.display = 'flex'
    controls.style.flexWrap = 'wrap'
    controls.style.alignItems = 'center'
    controls.style.gap = '8px'

    const elGroup = document.createElement('div')
    elGroup.className = 'pk-seg-tabs'
    for (const item of ELEMENT_FILTERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.filterElement === item.id ? 'is-active' : ''
      btn.dataset.codexElement = item.id
      btn.setAttribute('aria-pressed', String(this.filterElement === item.id))
      btn.textContent = item.label
      btn.onclick = () => {
        this.filterElement = item.id
        this.render(profile, busy)
      }
      elGroup.append(btn)
    }

    const rankGroup = document.createElement('div')
    rankGroup.className = 'pk-seg-tabs'
    rankGroup.style.flexWrap = 'wrap'
    const allRankBtn = document.createElement('button')
    allRankBtn.type = 'button'
    allRankBtn.className = this.filterRank === 'all' ? 'is-active' : ''
    allRankBtn.dataset.codexRank = 'all'
    allRankBtn.setAttribute('aria-pressed', String(this.filterRank === 'all'))
    allRankBtn.textContent = 'Mọi hạng'
    allRankBtn.onclick = () => {
      this.filterRank = 'all'
      this.render(profile, busy)
    }
    rankGroup.append(allRankBtn)
    for (const rank of PET_RANKS) {
      const count = CATALOG_PETS.filter((p) => p.rank === rank).length
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.filterRank === rank ? 'is-active' : ''
      btn.dataset.codexRank = rank
      btn.dataset.rank = rank
      btn.setAttribute('aria-pressed', String(this.filterRank === rank))
      btn.textContent = count > 0 ? `${formatRankShort(rank)} (${count})` : formatRankShort(rank)
      btn.onclick = () => {
        this.filterRank = rank
        this.render(profile, busy)
      }
      rankGroup.append(btn)
    }

    const ownGroup = document.createElement('div')
    ownGroup.className = 'pk-seg-tabs'
    for (const ownOpt of OWNERSHIP_FILTERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.ownershipFilter === ownOpt.id ? 'is-active' : ''
      btn.dataset.codexOwn = ownOpt.id
      btn.setAttribute('aria-pressed', String(this.ownershipFilter === ownOpt.id))
      btn.textContent = ownOpt.label
      btn.onclick = () => {
        this.ownershipFilter = ownOpt.id
        this.render(profile, busy)
      }
      ownGroup.append(btn)
    }

    controls.append(elGroup, ownGroup, rankGroup)
    headerBar.append(topRow, controls)
    inner.append(headerBar)

    if (this.selectedPetId) {
      inner.append(
        this.renderSelectedDetail(
          this.selectedPetId,
          Boolean(ownedMap[this.selectedPetId]),
          busy,
          () => {
            this.selectedPetId = null
            this.render(profile, busy)
          },
        ),
      )
    }

    // Collapsible 11-Rank Showcase (keeps all 11 [data-pyramid-rank] nodes!)
    inner.append(this.renderRankPyramidShowcase())

    // Filter 64 Evolution Families
    const query = this.searchQuery.trim().toLowerCase()
    const matchedTrios = trios.filter((trio) => {
      if (this.filterElement !== 'all' && trio.element !== this.filterElement) return false
      if (this.filterRank !== 'all' && trio.rank !== this.filterRank) return false
      const pets = [trio.form1, trio.form2, trio.form3]
      if (this.ownershipFilter === 'owned' && !pets.some((p) => Boolean(ownedMap[p.id]))) {
        return false
      }
      if (this.ownershipFilter === 'unowned' && pets.every((p) => Boolean(ownedMap[p.id]))) {
        return false
      }
      if (query) {
        const hit = pets.some(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.id.toLowerCase().includes(query) ||
            (this.handlers.resolvePetAssets?.(p.id).displayName ?? '')
              .toLowerCase()
              .includes(query),
        )
        if (!hit) return false
      }
      return true
    })

    if (matchedTrios.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'pk-glass'
      empty.style.padding = '18px'
      empty.style.textAlign = 'center'
      empty.style.margin = '0'
      empty.textContent = 'Không tìm thấy Linh Thú phù hợp bộ lọc hiện tại.'
      inner.append(empty)
    } else {
      const album = document.createElement('div')
      album.className = 'pk-codex-album'
      for (const trio of matchedTrios) {
        const family = document.createElement('section')
        family.className = 'pk-codex-family'
        family.dataset.codexLine = trio.lineId
        family.dataset.rank = trio.rank
        family.dataset.element = trio.element

        const fHead = document.createElement('div')
        fHead.className = 'pk-codex-family-head'
        const fTitle = document.createElement('strong')
        fTitle.textContent = `${trio.form1.name} → ${trio.form3.name}`
        const fMeta = document.createElement('span')
        fMeta.className = 'rank-badge'
        fMeta.dataset.rank = trio.rank
        fMeta.textContent = `${formatRankShort(trio.rank)} · ${ELEMENT_LABELS[trio.element]}`
        fHead.append(fTitle, fMeta)

        const portraits = document.createElement('div')
        portraits.className = 'pk-codex-portraits'
        const trioForms = [trio.form1, trio.form2, trio.form3]
        const visibleForms = query
          ? trioForms.filter(
              (p) =>
                p.name.toLowerCase().includes(query) ||
                p.id.toLowerCase().includes(query) ||
                (this.handlers.resolvePetAssets?.(p.id).displayName ?? '')
                  .toLowerCase()
                  .includes(query),
            )
          : trioForms
        for (const p of visibleForms.length > 0 ? visibleForms : trioForms) {
          portraits.append(
            this.renderPetTile(p, Boolean(ownedMap[p.id]), () => {
              this.selectedPetId = p.id
              this.render(profile, busy)
            }),
          )
        }

        family.append(fHead, portraits)
        album.append(family)
      }
      inner.append(album)
    }

    wrap.append(inner)
    this.host.append(wrap)
  }
}
