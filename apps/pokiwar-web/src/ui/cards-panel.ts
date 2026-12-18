import type { ResolvedCardAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import { shouldFlipPetArt } from '../combat/bespoke-registry'
import {
  CATALOG_CARDS,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  formatRankBadge,
  formatRankShort,
  getPet,
  petHasUltimate,
  petLabel,
  type PetRank,
} from '../combat/catalog'
import type { Element } from '../combat/wire'
import { buildMiniBoardGrid } from '../combat/pet-specs'
import type { PlayerProfile } from '../progression/adapter'

function cardCraftCostForRank(rank: PetRank): {
  beriCost: number
  stoneCost: number
  spiritCost: number
  soulCost: number
} {
  switch (rank) {
    case 'legendary':
      return { beriCost: 700, stoneCost: 8, spiritCost: 5, soulCost: 1 }
    case 'mega':
      return { beriCost: 1000, stoneCost: 12, spiritCost: 8, soulCost: 2 }
    case 'mega_s':
      return { beriCost: 1400, stoneCost: 16, spiritCost: 11, soulCost: 3 }
    case 'galaxy':
      return { beriCost: 1900, stoneCost: 20, spiritCost: 14, soulCost: 4 }
    case 'titan':
      return { beriCost: 2500, stoneCost: 25, spiritCost: 18, soulCost: 6 }
    case 'ancient':
      return { beriCost: 3200, stoneCost: 32, spiritCost: 24, soulCost: 8 }
    default:
      return { beriCost: 400, stoneCost: 5, spiritCost: 3, soulCost: 0 }
  }
}

export interface CardsPanelHandlers {
  onEquipCard(petId: string, cardId: string): void
  onUnequipCard(petId: string): void
  onUpgradeCard(cardId: string): void
  onCraftCard(cardId: string): void
  resolveCardAssets?(cardId: string, petId?: string): ResolvedCardAssets
  resolvePetAssets?(petId: string): ResolvedPetAssets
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
    wrap.className = 'pk-cards-stage pk-chamber-scroll'

    // Top Element Filter + Active Pet Selector Bar
    const topBar = document.createElement('div')
    topBar.className = 'pk-spire-topbar'

    const filterRow = document.createElement('div')
    filterRow.className = 'pk-seg-tabs'
    for (const f of CARD_ELEMENT_FILTERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.elementFilter === f.id ? 'is-active' : ''
      btn.dataset.cardElement = f.id
      btn.setAttribute('aria-pressed', String(this.elementFilter === f.id))
      btn.textContent = f.label
      btn.onclick = () => {
        this.elementFilter = f.id
        this.render(profile, busy)
      }
      filterRow.append(btn)
    }

    const targetBox = document.createElement('div')
    targetBox.className = 'pk-spire-top-actions'
    const petSelect = document.createElement('select')
    petSelect.disabled = busy || ownedPets.length === 0
    for (const owned of ownedPets) {
      const pet = getPet(owned.pet_id)
      const opt = document.createElement('option')
      opt.value = pet.id
      opt.textContent = `${pet.name} (${petLabel(pet)} · Lv.${owned.level}/${CATALOG_PROGRESSION.max_level})`
      if (pet.id === this.selectedPetId) opt.selected = true
      petSelect.append(opt)
    }
    petSelect.onchange = () => {
      this.selectedPetId = petSelect.value
      this.render(profile, busy)
    }
    targetBox.append(petSelect)

    const currentPet = this.selectedPetId ? profile.owned_pets[this.selectedPetId] : null
    const currentCatalogPet = currentPet ? getPet(currentPet.pet_id) : null
    const currentPetCanUseUlt = currentCatalogPet ? petHasUltimate(currentCatalogPet.rank) : false
    if (currentPet?.equipped_card_id) {
      const unequipBtn = document.createElement('button')
      unequipBtn.type = 'button'
      unequipBtn.className = 'pk-btn-soft'
      unequipBtn.disabled = busy
      unequipBtn.textContent = 'Tháo thẻ'
      unequipBtn.onclick = () => this.handlers.onUnequipCard(currentPet.pet_id)
      targetBox.append(unequipBtn)
    }

    topBar.append(filterRow, targetBox)
    wrap.append(topBar)

    if (currentCatalogPet && !currentPetCanUseUlt) {
      const gateNotice = document.createElement('div')
      gateNotice.className = 'pk-ult-gate-pill'
      gateNotice.dataset.ultimateGateLocked = 'true'
      gateNotice.textContent = `🔒 ${currentCatalogPet.name} (${formatRankBadge(currentCatalogPet.rank)}) · Thẻ Ultimate mở khóa từ Hạng S+`
      wrap.append(gateNotice)
    }

    // Authentic Vertical Pokiwar Trading Card Gallery
    const grid = document.createElement('div')
    grid.className = 'pk-tcg-gallery'

    const visibleCards = CATALOG_CARDS.filter(
      (c) => this.elementFilter === 'all' || (c.element ?? 'metal') === this.elementFilter,
    )

    for (const card of visibleCards) {
      const owned = ownedCards[card.id]
      const element = card.element ?? 'metal'
      const cardEl = document.createElement('article')
      cardEl.className = 'pk-tcg-card rank-frame'
      cardEl.dataset.element = element
      cardEl.dataset.rank = card.pet_rank
      cardEl.dataset.form = String(card.pet_form)
      cardEl.title = card.description
      const equippedHere = currentPet?.equipped_card_id === card.id
      if (equippedHere) cardEl.classList.add('is-active')

      // Corner Mana + CD Gem Badges
      const gemBar = document.createElement('div')
      gemBar.className = 'pk-tcg-top'
      const rankPill = document.createElement('span')
      rankPill.className = 'rank-badge'
      rankPill.dataset.rank = card.pet_rank
      rankPill.textContent = `${formatRankShort(card.pet_rank)} · D${card.pet_form}`
      const manaPill = document.createElement('span')
      manaPill.className = 'pk-tcg-mana'
      manaPill.textContent = `💧 ${card.cost.mana} · ⏳ ${card.cooldown}`
      gemBar.append(rankPill, manaPill)

      // Art Portrait Window + Owner Pet Crest
      const artStage = document.createElement('div')
      artStage.className = 'pk-tcg-art'
      const ownerId = card.owner_pet_id || this.selectedPetId
      const resolved = this.handlers.resolveCardAssets?.(card.id, ownerId)
      const ownerPetArt = ownerId ? this.handlers.resolvePetAssets?.(ownerId) : undefined
      const artUrl = resolved?.iconUrl || ownerPetArt?.spriteUrl || ownerPetArt?.portraitUrl
      if (artUrl) {
        const img = document.createElement('img')
        img.src = artUrl
        img.alt = card.name
        if (ownerId) {
          const ownerSpec = getPet(ownerId)
          if (shouldFlipPetArt(ownerId, 'right', ownerSpec.native_facing)) {
            img.className = 'is-flipped'
          }
        }
        img.onerror = () => img.remove()
        artStage.append(img)
      }
      if (card.owner_pet_id) {
        const ownerTag = document.createElement('span')
        ownerTag.className = 'pk-tcg-owner'
        ownerTag.textContent = getPet(card.owner_pet_id).name
        artStage.append(ownerTag)
      }
      if (owned) {
        const lvTag = document.createElement('span')
        lvTag.className = 'pk-tcg-lv'
        lvTag.textContent = `Lv.${owned.level}/${MAX_CARD_LEVEL}`
        artStage.append(lvTag)
      }

      const title = document.createElement('strong')
      title.className = 'pk-tcg-name'
      title.textContent = card.name

      const patternPreview =
        card.board_impact || card.ultimate_rule ? buildMiniBoardGrid(card.board_impact, true, card) : null
      let summaryEl: HTMLElement | null = null
      if (!patternPreview) {
        summaryEl = document.createElement('div')
        summaryEl.className = 'pk-tcg-effect-box'
        const elemTag = document.createElement('span')
        elemTag.className = 'pk-tcg-elem-tag'
        elemTag.textContent = `✦ ${ELEMENT_LABELS[element]} · Tuyệt Kỹ Độc Quyền`
        const brief = document.createElement('p')
        brief.className = 'pk-tcg-brief'
        brief.textContent = card.description
        summaryEl.append(elemTag, brief)
      }

      const actions = document.createElement('div')
      actions.className = 'pk-tcg-actions'

      if (owned) {
        const compatible =
          Boolean(currentCatalogPet) &&
          currentPetCanUseUlt &&
          card.pet_rank === currentCatalogPet!.rank &&
          card.pet_form === currentCatalogPet!.form &&
          (!card.owner_pet_id || card.owner_pet_id === currentCatalogPet!.id)
        const equipBtn = document.createElement('button')
        equipBtn.type = 'button'
        equipBtn.className = !equippedHere && compatible ? 'pk-btn-gold' : 'pk-btn-soft'
        equipBtn.disabled = busy || !currentPet || equippedHere || !compatible
        equipBtn.textContent = equippedHere
          ? '✓ Đang lắp'
          : !currentPetCanUseUlt
            ? 'Cần Hạng S+'
            : !compatible
              ? 'Riêng Pet'
              : 'Lắp thẻ'
        equipBtn.onclick = () => {
          if (currentPet && compatible) this.handlers.onEquipCard(currentPet.pet_id, card.id)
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
        upBtn.className = canUpgrade ? 'pk-btn-cyan' : 'pk-btn-soft'
        upBtn.disabled = busy || !canUpgrade
        upBtn.title = isMax
          ? 'Tối đa'
          : `${upBeri} Vàng · ${upStones} Đá ${ELEMENT_LABELS[element]} · ${upEssence} Linh Thể`
        upBtn.textContent = isMax ? 'MAX' : `↑ Lv.${owned.level + 1}`
        upBtn.onclick = () => this.handlers.onUpgradeCard(card.id)
        actions.append(upBtn)
      } else {
        const { beriCost, stoneCost, spiritCost, soulCost } = cardCraftCostForRank(card.pet_rank)
        const canCraft =
          profile.beri >= beriCost &&
          profile.element_stones[element] >= stoneCost &&
          profile.spirit_essence >= spiritCost &&
          profile.guardian_soul >= soulCost

        const craftBtn = document.createElement('button')
        craftBtn.type = 'button'
        craftBtn.className = canCraft ? 'pk-btn-gold' : 'pk-btn-soft'
        craftBtn.disabled = busy || !canCraft
        craftBtn.title = `${beriCost} Vàng · ${stoneCost} Đá ${ELEMENT_LABELS[element]} · ${spiritCost} Linh Thể${soulCost ? ` · ${soulCost} Hồn` : ''}`
        craftBtn.textContent = `Chế tạo (${beriCost})`
        craftBtn.onclick = () => this.handlers.onCraftCard(card.id)
        actions.append(craftBtn)
      }

      if (patternPreview) cardEl.append(gemBar, artStage, title, patternPreview, actions)
      else if (summaryEl) cardEl.append(gemBar, artStage, title, summaryEl, actions)
      else cardEl.append(gemBar, artStage, title, actions)
      grid.append(cardEl)
    }

    wrap.append(grid)
    this.host.append(wrap)
  }
}
