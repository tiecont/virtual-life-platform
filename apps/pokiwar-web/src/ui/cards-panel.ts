import type { ResolvedCardAssets } from '../assets/manifest-resolver'
import { CATALOG_CARDS, ELEMENT_LABELS, TIER_LABELS, getPet } from '../combat/catalog'
import type { Element } from '../combat/wire'
import { buildMiniBoardGrid } from '../combat/pet-specs'
import type { PlayerProfile } from '../progression/adapter'

export interface CardsPanelHandlers {
  onEquipCard(petId: string, cardId: string): void
  onUnequipCard(petId: string): void
  onUpgradeCard(cardId: string): void
  onCraftCard(cardId: string): void
  resolveCardAssets?(cardId: string, petId?: string): ResolvedCardAssets
}

const MAX_CARD_LEVEL = 5

const CARD_ELEMENT_FILTERS: { id: 'all' | Element; label: string }[] = [
  { id: 'all', label: 'Tất Cả' },
  { id: 'metal', label: 'Kim' },
  { id: 'wood', label: 'Mộc' },
  { id: 'water', label: 'Thủy' },
  { id: 'fire', label: 'Hỏa' },
  { id: 'earth', label: 'Thổ' },
]

export class CardsPanel {
  private selectedPetId = ''
  private elementFilter: 'all' | Element = 'all'

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: CardsPanelHandlers,
  ) {}

  render(profile: PlayerProfile, busy: boolean): void {
    const ownedPets = Object.values(profile.owned_pets)
    if (!this.selectedPetId || !profile.owned_pets[this.selectedPetId]) {
      this.selectedPetId = profile.active_pet_id ?? ownedPets[0]?.pet_id ?? ''
    }
    const ownedCards = profile.owned_cards ?? {}

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'cards-panel-wrap'

    const header = document.createElement('div')
    header.className = 'section-head'
    const titleBox = document.createElement('div')
    const h3 = document.createElement('h3')
    h3.textContent = 'Kho Thẻ Bài Ultimate'
    const p = document.createElement('p')
    p.textContent = `Lắp Thẻ Bài cho Pet xuất trận, nâng cấp tới Lv ${MAX_CARD_LEVEL} (+10% sức mạnh mỗi cấp) hoặc chế tạo thẻ mới.`
    titleBox.append(h3, p)

    const targetBox = document.createElement('label')
    targetBox.className = 'inline-picker'
    targetBox.textContent = 'Pet đang lắp thẻ: '
    const petSelect = document.createElement('select')
    petSelect.disabled = busy || ownedPets.length === 0
    for (const owned of ownedPets) {
      const pet = getPet(owned.pet_id)
      const opt = document.createElement('option')
      opt.value = pet.id
      opt.textContent = `${pet.name} (Lv ${owned.level})`
      if (pet.id === this.selectedPetId) opt.selected = true
      petSelect.append(opt)
    }
    petSelect.onchange = () => {
      this.selectedPetId = petSelect.value
      this.render(profile, busy)
    }
    targetBox.append(petSelect)

    const currentPet = this.selectedPetId ? profile.owned_pets[this.selectedPetId] : null
    if (currentPet?.equipped_card_id) {
      const unequipBtn = document.createElement('button')
      unequipBtn.type = 'button'
      unequipBtn.disabled = busy
      unequipBtn.textContent = 'Tháo thẻ đang lắp'
      unequipBtn.onclick = () => this.handlers.onUnequipCard(currentPet.pet_id)
      targetBox.append(unequipBtn)
    }
    header.append(titleBox, targetBox)
    wrap.append(header)

    const filterRow = document.createElement('div')
    filterRow.className = 'pve-tabs'
    for (const f of CARD_ELEMENT_FILTERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.cardElement = f.id
      btn.setAttribute('aria-pressed', String(this.elementFilter === f.id))
      btn.textContent = f.label
      btn.onclick = () => {
        this.elementFilter = f.id
        this.render(profile, busy)
      }
      filterRow.append(btn)
    }
    wrap.append(filterRow)

    const grid = document.createElement('div')
    grid.className = 'pve-pet-grid'

    const visibleCards = CATALOG_CARDS.filter(
      (c) => this.elementFilter === 'all' || (c.element ?? 'metal') === this.elementFilter,
    )

    for (const card of visibleCards) {
      const owned = ownedCards[card.id]
      const element = card.element ?? 'metal'
      const cardEl = document.createElement('article')
      cardEl.className = 'pve-pet-card armory-card'
      cardEl.dataset.element = element
      const equippedHere = currentPet?.equipped_card_id === card.id
      if (equippedHere) cardEl.classList.add('is-active')

      const head = document.createElement('div')
      head.className = 'pve-card-head'
      const titleRow = document.createElement('div')
      titleRow.className = 'pve-card-title-row'
      const resolved = this.handlers.resolveCardAssets?.(card.id, this.selectedPetId || card.owner_pet_id)
      if (resolved?.iconUrl) {
        const img = document.createElement('img')
        img.className = 'pve-thumb'
        img.src = resolved.iconUrl
        img.alt = card.name
        img.onerror = () => img.remove()
        titleRow.append(img)
      }
      const title = document.createElement('strong')
      title.textContent = owned ? `${card.name} (Lv ${owned.level}/${MAX_CARD_LEVEL})` : card.name
      titleRow.append(title)
      const badge = document.createElement('span')
      badge.className = 'pve-badge'
      badge.textContent = `${ELEMENT_LABELS[element]} · ${TIER_LABELS[card.pet_tier]}`
      head.append(titleRow, badge)

      const desc = document.createElement('small')
      desc.textContent = card.description
      const patternPreview =
        card.board_impact || card.ultimate_rule ? buildMiniBoardGrid(card.board_impact, true, card) : null

      const costLine = document.createElement('small')
      const bonusPct = owned ? (owned.level - 1) * 10 : 0
      costLine.textContent = `Chi phí: ${card.cost.mana} Mana${card.cost.elemental_charge ? ` + ${card.cost.elemental_charge} Hệ` : ''} · Hồi ${card.cooldown} lượt${bonusPct > 0 ? ` · Hiệu lực +${bonusPct}%` : ''}`

      const actions = document.createElement('div')
      actions.className = 'pve-pet-actions'

      if (owned) {
        const equipBtn = document.createElement('button')
        equipBtn.type = 'button'
        if (!equippedHere) equipBtn.className = 'btn-primary'
        equipBtn.disabled = busy || !currentPet || equippedHere
        equipBtn.textContent = equippedHere ? 'Đang lắp cho Pet này' : 'Lắp cho Pet đã chọn'
        equipBtn.onclick = () => {
          if (currentPet) this.handlers.onEquipCard(currentPet.pet_id, card.id)
        }
        actions.append(equipBtn)

        const isMax = owned.level >= MAX_CARD_LEVEL
        const upBeri = 200 * owned.level
        const upEssence = 2 * owned.level
        const upStones = 3 * owned.level
        const canUpgrade =
          !isMax &&
          profile.beri >= upBeri &&
          profile.spirit_essence >= upEssence &&
          profile.element_stones[element] >= upStones

        const upBtn = document.createElement('button')
        upBtn.type = 'button'
        upBtn.disabled = busy || !canUpgrade
        upBtn.title = isMax
          ? 'Đã đạt cấp tối đa'
          : `Cần ${upBeri} Beri, ${upStones} Đá ${ELEMENT_LABELS[element]}, ${upEssence} Linh Thể`
        upBtn.textContent = isMax
          ? 'Thẻ tối đa'
          : `Nâng cấp Lv${owned.level + 1} (${upBeri} Beri)`
        upBtn.onclick = () => this.handlers.onUpgradeCard(card.id)
        actions.append(upBtn)
      } else {
        const isMega = card.pet_tier === 'mega'
        const beriCost = isMega ? 1000 : 400
        const stoneCost = isMega ? 12 : 5
        const spiritCost = isMega ? 8 : 3
        const soulCost = isMega ? 2 : 0
        const canCraft =
          profile.beri >= beriCost &&
          profile.element_stones[element] >= stoneCost &&
          profile.spirit_essence >= spiritCost &&
          profile.guardian_soul >= soulCost

        const craftBtn = document.createElement('button')
        craftBtn.type = 'button'
        craftBtn.disabled = busy || !canCraft
        craftBtn.title = `Cần ${beriCost} Beri, ${stoneCost} Đá ${ELEMENT_LABELS[element]}, ${spiritCost} Linh Thể${soulCost ? `, ${soulCost} Hồn Hộ Vệ` : ''}`
        craftBtn.textContent = `Chế tạo (${beriCost} Beri · ${stoneCost} Đá)`
        craftBtn.onclick = () => this.handlers.onCraftCard(card.id)
        actions.append(craftBtn)
      }

      if (patternPreview) cardEl.append(head, desc, patternPreview, costLine, actions)
      else cardEl.append(head, desc, costLine, actions)
      grid.append(cardEl)
    }

    wrap.append(grid)
    this.host.append(wrap)
  }
}
