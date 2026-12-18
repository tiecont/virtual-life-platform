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

const ELEMENT_COUNTER: Record<Element, Element> = {
  metal: 'wood',
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
}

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
    details.style.padding = '9px 14px'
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
    summary.style.fontSize = '12px'
    summary.style.fontWeight = '800'
    summary.style.color = '#ffe676'
    const sumTitle = document.createElement('span')
    sumTitle.textContent = 'Hệ Thống 11 Phẩm Chất (Hạng D → Ancient)'
    const sumCount = document.createElement('small')
    sumCount.style.color = '#a8f2ff'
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
      countEl.textContent = countInCatalog > 0 ? `${countInCatalog / 3} nhánh` : 'Sắp ra mắt'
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

  /**
   * Authentic Original Pokiwar Holographic Hex-Dome Pet & Card Profile (full_00_00_23.jpg)
   * Pure createElement + textContent (strictly zero innerHTML for XSS & unit-test safety).
   */
  private renderHologramDomeShowcase(
    petId: string,
    profile: PlayerProfile | null,
    busy: boolean,
  ): HTMLElement {
    const pet = getPet(petId)
    const ownedEntry = profile?.owned_pets[pet.id] ?? null
    const art = this.handlers.resolvePetAssets?.(pet.id)
    const passive = getPetPassive(pet.id)
    const rage = getPetRageSkill(pet.id)
    const ult = getPetUltimateCard(pet.id)

    const dome = document.createElement('section')
    dome.className = 'pk-codex-dome'
    dome.dataset.rank = pet.rank
    dome.dataset.element = pet.element

    // LEFT FLOATING CHAMFERED STAT CARD
    const leftCard = document.createElement('div')
    leftCard.className = 'pk-dome-card'

    const leftHead = document.createElement('div')
    leftHead.style.display = 'flex'
    leftHead.style.alignItems = 'center'
    leftHead.style.justifyContent = 'space-between'
    leftHead.style.gap = '6px'

    const nameBlock = document.createElement('div')
    const petName = document.createElement('strong')
    petName.style.display = 'block'
    petName.style.fontSize = '15px'
    petName.style.color = '#ffffff'
    petName.textContent = art?.displayName ?? pet.name
    const lvText = document.createElement('small')
    lvText.style.color = '#6ef2ff'
    lvText.style.fontWeight = '900'
    lvText.textContent = `LV.${ownedEntry?.level ?? 1} · ${petLabel(pet)}`
    nameBlock.append(petName, lvText)

    const elBadge = document.createElement('span')
    elBadge.className = 'rank-badge'
    elBadge.dataset.rank = pet.rank
    elBadge.textContent = ELEMENT_LABELS[pet.element]
    leftHead.append(nameBlock, elBadge)
    leftCard.append(leftHead)

    const statCols = document.createElement('div')
    statCols.className = 'pk-dome-stat-cols'

    const leftStats = document.createElement('div')
    leftStats.style.display = 'grid'
    leftStats.style.gap = '4px'
    const statItems: [string, string, string][] = [
      ['HP', String(pet.max_hp), '#ff7878'],
      ['ATK', String(pet.atk), '#ffe066'],
      ['SPD', String(pet.speed), '#66ecff'],
      ['DEF', String(pet.def), '#76ffaa'],
    ]
    for (const [lbl, val, color] of statItems) {
      const row = document.createElement('div')
      row.style.color = color
      row.textContent = `${lbl}: ${val}`
      leftStats.append(row)
    }

    const rightAff = document.createElement('div')
    rightAff.style.display = 'grid'
    rightAff.style.gap = '3px'
    rightAff.style.fontSize = '11px'
    for (const el of ['metal', 'wood', 'water', 'fire', 'earth'] as const) {
      const row = document.createElement('div')
      const bonus = ELEMENT_COUNTER[pet.element] === el ? '+25%' : ELEMENT_COUNTER[el] === pet.element ? '-15%' : '+0%'
      row.style.color = bonus === '+25%' ? '#76ffaa' : bonus === '-15%' ? '#ff9ca8' : '#b8ebff'
      row.textContent = `${ELEMENT_LABELS[el]}: ${bonus}`
      rightAff.append(row)
    }

    statCols.append(leftStats, rightAff)
    leftCard.append(statCols)

    const howBox = document.createElement('div')
    howBox.className = 'pk-dome-howbox'
    const howTitle = document.createElement('strong')
    howTitle.style.color = '#ffe676'
    howTitle.textContent = 'Cách sở hữu: '
    const howBody = document.createElement('span')
    howBody.textContent =
      pet.form === 1
        ? 'Thu phục tại Đảo Phụ Bản hoặc mở Tinh Cầu Triệu Hồi.'
        : `Tiến hóa từ Dạng ${pet.form - 1} tại Bệ Linh Thú (Lv.${pet.form === 2 ? 10 : 20}).`
    howBox.append(howTitle, howBody)
    leftCard.append(howBox)

    if (ownedEntry && this.handlers.onSelectOwnedPet) {
      const pickBtn = document.createElement('button')
      pickBtn.type = 'button'
      pickBtn.className = 'pk-btn-gold'
      pickBtn.style.padding = '6px 12px'
      pickBtn.style.fontSize = '11.5px'
      pickBtn.disabled = busy
      pickBtn.textContent = 'Chọn Xuất Trận'
      pickBtn.onclick = () => this.handlers.onSelectOwnedPet?.(pet.id)
      leftCard.append(pickBtn)
    }

    // CENTER STAGE: PET STANDING ON GIANT CYAN HEXAGONAL ARENA FLOOR
    const centerStage = document.createElement('div')
    centerStage.className = 'pk-dome-pet-stage'
    const src = art?.spriteUrl ?? art?.portraitUrl
    if (src) {
      const img = document.createElement('img')
      img.src = src
      img.alt = pet.name
      img.onerror = () => img.remove()
      centerStage.append(img)
    }

    // RIGHT FLOATING CHAMFERED "CARD <PET>" SKILL & LORE PANEL
    const rightCard = document.createElement('div')
    rightCard.className = 'pk-dome-card'

    const cardTitle = document.createElement('strong')
    cardTitle.style.fontSize = '14px'
    cardTitle.style.color = '#ffe46e'
    cardTitle.textContent = ult ? `Card ${pet.name} · ${ult.name}` : `Hồ Sơ Chiến Đấu · ${pet.name}`

    const costLine = document.createElement('small')
    costLine.style.color = '#7cf2ff'
    costLine.style.fontWeight = '800'
    costLine.textContent = ult
      ? `Hao tổn: ${ult.cost.mana} Mana · Nộ: ${rage.rage_cost} Nộ (0 phá cờ)`
      : `Hao tổn: ${rage.rage_cost} Nộ (Đòn Cường Hóa, 0 phá cờ)`

    const passiveLine = document.createElement('small')
    passiveLine.style.color = '#e6f8ff'
    passiveLine.style.lineHeight = '1.4'
    passiveLine.textContent = `Nội tại (${passive.name}): ${passive.description}`

    const rageLine = document.createElement('small')
    rageLine.style.color = '#ffd29e'
    rageLine.style.lineHeight = '1.4'
    rageLine.textContent = `Đánh Nộ (${rage.name}): ${rage.description}`

    const ultLine = document.createElement('small')
    ultLine.style.color = ult ? '#b8f6ff' : '#96cbe8'
    ultLine.style.lineHeight = '1.4'
    ultLine.textContent = ult
      ? `Tuyệt kỹ Ultimate: ${ult.description}`
      : !petHasUltimate(pet.rank)
        ? 'Tuyệt kỹ Ultimate: Mở khóa cho Linh Thú từ Hạng S trở lên.'
        : 'Tuyệt kỹ Ultimate sẵn sàng lắp trong Kho Thẻ.'

    const evoCond = document.createElement('small')
    evoCond.style.color = '#ffe878'
    evoCond.textContent = 'Tiến hóa 3 Dạng chung 1 Bậc & 1 Cấp: Dạng 1 → Lv.10 Dạng 2 → Lv.20 Dạng 3'

    rightCard.append(cardTitle, costLine, passiveLine, rageLine, ultLine, evoCond)

    dome.append(leftCard, centerStage, rightCard)
    return dome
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

    // 1. Featured Pet Holographic Hex-Dome Stage (full_00_00_23.jpg)
    const featuredPetId =
      this.selectedPetId ?? profile?.active_pet_id ?? CATALOG_PETS[0]?.id ?? null
    if (featuredPetId) {
      inner.append(this.renderHologramDomeShowcase(featuredPetId, profile, busy))
    }

    // 2. Compact Cyan Filter & Search Bar
    const headerBar = document.createElement('div')
    headerBar.className = 'pk-glass'
    headerBar.style.padding = '10px 14px'
    headerBar.style.display = 'grid'
    headerBar.style.gap = '8px'

    const topRow = document.createElement('div')
    topRow.style.display = 'flex'
    topRow.style.flexWrap = 'wrap'
    topRow.style.justifyContent = 'space-between'
    topRow.style.alignItems = 'center'
    topRow.style.gap = '10px'

    const heading = document.createElement('div')
    const title = document.createElement('strong')
    title.style.fontSize = '14.5px'
    title.style.color = '#ffffff'
    title.textContent = `Sổ Tay Linh Thú · ${ownedCount}/${CATALOG_PETS.length}`
    const sub = document.createElement('small')
    sub.style.display = 'block'
    sub.style.color = '#a8f2ff'
    sub.textContent = `${trios.length} nhánh tiến hóa · Duyên Phận: +${bondPct}% HP & Công · Chọn bất kỳ Pet để soi trên Vòm Lục Giác`
    heading.append(title, sub)

    const searchInput = document.createElement('input')
    searchInput.type = 'search'
    searchInput.placeholder = 'Tìm tên Linh Thú...'
    searchInput.value = this.searchQuery
    searchInput.dataset.codexSearch = 'true'
    searchInput.style.minWidth = '210px'
    searchInput.style.padding = '6px 12px'
    searchInput.style.borderRadius = '5px'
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

    // 3. Collapsible 11-Rank Pyramid Showcase (keeps all 11 [data-pyramid-rank] nodes)
    inner.append(this.renderRankPyramidShowcase())

    // 4. Filter 64 Evolution Families (192 Pets)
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
      empty.style.padding = '16px'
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
