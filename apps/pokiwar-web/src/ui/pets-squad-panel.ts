import type { AssetManifestResolver, ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS_BY_ID,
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
import type { Gem } from '../combat/wire'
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
import { mountLivePetStage, triggerLivePetStagePose } from './live-pet-stage'

export type PetInspectorSubTab = 'overview' | 'level' | 'evolve' | 'cards' | 'runes' | 'squad'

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
  resolveBoardIcons?(): Partial<Record<Gem, string>> | undefined
  assetResolver?: AssetManifestResolver
}

type SquadSlotKey = 'pvp_1v1' | 'pvp_3v3' | 'pvp_5v5_attack' | 'pvp_5v5_defense'

const SQUAD_SPECS: { key: SquadSlotKey; label: string; max: number }[] = [
  { key: 'pvp_1v1', label: '1v1', max: 1 },
  { key: 'pvp_3v3', label: '3v3', max: 3 },
  { key: 'pvp_5v5_attack', label: '5v5 Công', max: 5 },
  { key: 'pvp_5v5_defense', label: '5v5 Thủ', max: 5 },
]

const STAT_SVGS = [
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ff7c94" stroke-width="2"><path d="M12 21s-7-4.4-9-9a5.5 5.5 0 0 1 9-5.8A5.5 5.5 0 0 1 21 12c-2 4.6-9 9-9 9z"/></svg>',
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffba63" stroke-width="2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/></svg>',
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#68ccff" stroke-width="2"><path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"/></svg>',
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#62efb2" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/></svg>',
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
  private activeSubTab: PetInspectorSubTab = 'level'
  private forgeSet: RuneSetKind = 'loi_sat'
  private forgeSlot = 1

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PetsSquadPanelHandlers,
  ) {}

  focusPet(petId: string, subTab: PetInspectorSubTab = 'level'): void {
    this.inspectedPetId = petId
    this.activeSubTab = subTab === 'cards' || subTab === 'runes' ? 'overview' : subTab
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
    const ownedEntries = Object.values(profile.owned_pets).sort(
      (a, b) => petCombatPower(profile, b.pet_id) - petCombatPower(profile, a.pet_id),
    )
    const activePetId =
      profile.active_pet_id ?? ownedEntries[0]?.pet_id ?? getDefaultStarterPetId()
    const currentPetId =
      this.inspectedPetId && profile.owned_pets[this.inspectedPetId]
        ? this.inspectedPetId
        : activePetId
    const owned = profile.owned_pets[currentPetId] ?? {
      pet_id: currentPetId,
      level: 1,
      exp: 0,
      equipped_card_id: null,
      star_rank: 1,
      equipped_runes: {},
    }
    const pet = getPet(currentPetId)
    const starRank = owned.star_rank ?? 1
    const specs = computePetFullSpecs(pet, owned.level, starRank)
    const art = this.handlers.resolvePetAssets?.(pet.id)
    const displayName = art?.displayName ?? pet.name

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-pet-sanctuary'
    wrap.dataset.petInspector = currentPetId
    wrap.dataset.rank = pet.rank
    wrap.dataset.form = String(pet.form)

    // =========================================================================
    // LEFT COLUMN: Live Articulated Pet Stage + Owned Portrait Strip
    // =========================================================================
    const leftCol = document.createElement('div')
    leftCol.className = 'pk-pet-showcase'

    const head = document.createElement('div')
    head.className = 'pk-pet-showcase-head'
    const h2 = document.createElement('h2')
    h2.textContent = `${displayName} ${'★'.repeat(starRank)}`

    const badges = document.createElement('div')
    badges.className = 'pk-pet-showcase-badges'

    const rankPill = document.createElement('span')
    rankPill.className = 'rank-badge'
    rankPill.dataset.rank = pet.rank
    rankPill.textContent = petLabel(pet)

    const elPill = document.createElement('span')
    elPill.className = 'pk-capture-pill'
    elPill.textContent = `${ELEMENT_LABELS[pet.element]} · Lv.${owned.level}/${CATALOG_PROGRESSION.max_level}`

    const activeBtn = document.createElement('button')
    activeBtn.type = 'button'
    activeBtn.className = currentPetId === activePetId ? 'pk-btn-soft' : 'pk-btn-gold'
    activeBtn.style.padding = '4px 12px'
    activeBtn.style.fontSize = '11px'
    activeBtn.disabled = busy || currentPetId === activePetId
    activeBtn.textContent = currentPetId === activePetId ? 'Đang Xuất Trận' : 'Chọn Xuất Trận'
    activeBtn.onclick = () => this.handlers.onSelectActivePet(pet.id)

    badges.append(rankPill, elPill, activeBtn)
    head.append(h2, badges)

    const auraStage = document.createElement('div')
    auraStage.className = 'pk-aura-stage is-gold'
    auraStage.title = 'Chạm vào Linh Thú để xem động tác chiến đấu'
    mountLivePetStage(auraStage, {
      slot: 'sanctuary',
      petId: pet.id,
      assetResolver: this.handlers.assetResolver,
      size: 256,
      facing: 'right',
      fallbackImgUrl: art?.spriteUrl ?? art?.portraitUrl,
      alt: displayName,
      interactive: true,
    })

    // Owned Pet Avatar Strip (strictly owned Pets, zero empty fake ovals!)
    const strip = document.createElement('div')
    strip.className = 'pk-pet-strip'
    for (const entry of ownedEntries) {
      const p = getPet(entry.pet_id)
      const pArt = this.handlers.resolvePetAssets?.(p.id)
      const thumb = document.createElement('button')
      thumb.type = 'button'
      thumb.className = `pk-pet-thumb-btn ${p.id === currentPetId ? 'is-active' : ''}`
      thumb.dataset.inspectPet = p.id
      thumb.title = `${pArt?.displayName ?? p.name} · Lv.${entry.level}`
      const imgUrl = pArt?.portraitUrl ?? pArt?.spriteUrl
      if (imgUrl) {
        const im = document.createElement('img')
        im.src = imgUrl
        im.alt = p.name
        im.onerror = () => im.remove()
        thumb.append(im)
      }
      const lvTag = document.createElement('span')
      lvTag.className = 'pk-pet-thumb-lv'
      lvTag.textContent = `Lv.${entry.level}`
      thumb.append(lvTag)
      thumb.onclick = () => {
        this.inspectedPetId = p.id
        this.render(profile, busy)
      }
      strip.append(thumb)
    }

    leftCol.append(head, auraStage, strip)

    // =========================================================================
    // RIGHT COLUMN: Single Focused Floating-Glass Management Card
    // =========================================================================
    const card = document.createElement('section')
    card.className = 'pk-glass pk-pet-card'

    const cardHeader = document.createElement('div')
    cardHeader.className = 'pk-pet-card-tabs'

    const segTabs = document.createElement('div')
    segTabs.className = 'pk-seg-tabs'
    const normalizedTab: PetInspectorSubTab =
      this.activeSubTab === 'cards' || this.activeSubTab === 'runes' ? 'overview' : this.activeSubTab
    const tabs: { id: PetInspectorSubTab; label: string }[] = [
      { id: 'level', label: 'Nâng Cấp' },
      { id: 'evolve', label: 'Tiến Hóa' },
      { id: 'overview', label: 'Kỹ Năng' },
      { id: 'squad', label: 'Đội Hình' },
    ]
    for (const t of tabs) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = normalizedTab === t.id ? 'is-active' : ''
      b.dataset.petSubtab = t.id
      b.textContent = t.label
      b.onclick = () => {
        this.activeSubTab = t.id
        this.render(profile, busy)
      }
      segTabs.append(b)
    }

    const currentSpec = SQUAD_SPECS.find((s) => s.key === this.activeSquadKey)!
    const autoBtn = document.createElement('button')
    autoBtn.type = 'button'
    autoBtn.className = 'pk-btn-soft'
    autoBtn.style.padding = '5px 10px'
    autoBtn.style.fontSize = '11px'
    autoBtn.dataset.autoSquad = 'true'
    autoBtn.disabled = busy || ownedEntries.length === 0
    autoBtn.textContent = 'Tự Xếp Đội'
    autoBtn.onclick = () => {
      const ranked = ownedEntries.map((o) => o.pet_id)
      squads[currentSpec.key] = ranked.slice(0, currentSpec.max)
      this.dirty = true
      this.activeSubTab = 'squad'
      this.render(profile, busy)
    }

    cardHeader.append(segTabs, autoBtn)
    card.append(cardHeader)

    if (normalizedTab === 'level') {
      this.renderLevelTab(card, profile, pet.id, displayName, owned, specs, busy)
    } else if (normalizedTab === 'evolve') {
      this.renderEvolutionTab(card, profile, pet.id, displayName, owned, busy)
    } else if (normalizedTab === 'overview') {
      this.renderSkillsAndRunesTab(card, profile, pet.id, owned, specs, busy)
    } else {
      this.renderSquadTab(card, profile, squads, currentSpec, busy)
    }

    wrap.append(leftCol, card)
    this.host.append(wrap)
  }

  private renderLevelTab(
    card: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    displayName: string,
    owned: PlayerProfile['owned_pets'][string],
    specs: ReturnType<typeof computePetFullSpecs>,
    busy: boolean,
  ): void {
    const pet = getPet(petId)
    const starRank = owned.star_rank ?? 1
    const lvEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)

    // 4 Clean Stat Pills with SVG icons (zero system emojis!)
    const statGrid = document.createElement('div')
    statGrid.className = 'pk-stat-grid-4'
    const coreStats = [
      { label: 'Máu', value: String(specs.maxHp), svg: STAT_SVGS[0] },
      { label: 'Tấn Công', value: String(specs.atk), svg: STAT_SVGS[1] },
      { label: 'Phòng Thủ', value: String(specs.def), svg: STAT_SVGS[2] },
      { label: 'Tốc Độ', value: String(specs.spd), svg: STAT_SVGS[3] },
    ]
    for (const s of coreStats) {
      const pill = document.createElement('div')
      pill.className = 'pk-stat-pill'
      const left = document.createElement('span')
      left.innerHTML = `${s.svg}${s.label}`
      const val = document.createElement('strong')
      val.textContent = s.value
      pill.append(left, val)
      statGrid.append(pill)
    }
    card.append(statGrid)

    // Level-Up Box
    const lvBox = document.createElement('div')
    lvBox.className = 'pk-section-box'

    const lvHead = document.createElement('div')
    lvHead.style.display = 'flex'
    lvHead.style.justifyContent = 'space-between'
    lvHead.style.fontSize = '12px'
    const lvTitle = document.createElement('strong')
    lvTitle.style.color = '#fff4da'
    lvTitle.textContent =
      owned.level >= CATALOG_PROGRESSION.max_level
        ? 'Đã đạt cấp độ tối đa (Lv.30)'
        : `Lên Cấp ${owned.level + 1}`
    const lvExp = document.createElement('span')
    lvExp.style.color = '#a9c4e6'
    lvExp.textContent = lvEntry ? `EXP ${owned.exp}/${lvEntry.exp_to_next}` : 'Tối đa'
    lvHead.append(lvTitle, lvExp)

    const costs = document.createElement('div')
    costs.className = 'pk-cost-row'
    if (lvEntry) {
      const beriShort = profile.beri < lvEntry.beri_to_next
      costs.append(
        this.makeCostChip(
          `Beri: ${profile.beri.toLocaleString('vi-VN')} / ${lvEntry.beri_to_next.toLocaleString('vi-VN')}`,
          beriShort,
          () =>
            this.handlers.onOpenMaterialAcquire?.(
              petId,
              displayName,
              'beri',
              Math.max(100, lvEntry.beri_to_next - profile.beri),
              'level',
            ),
        ),
        this.makeCostChip(
          `Sách EXP: ${profile.exp_books ?? 0}`,
          (profile.exp_books ?? 0) < 1 && owned.exp < lvEntry.exp_to_next,
          () =>
            this.handlers.onOpenMaterialAcquire?.(petId, displayName, 'exp_books', 5, 'level'),
        ),
      )
    }

    const actions = document.createElement('div')
    actions.style.display = 'flex'
    actions.style.gap = '8px'

    const canRawLv =
      Boolean(lvEntry) &&
      owned.level < CATALOG_PROGRESSION.max_level &&
      owned.exp >= lvEntry!.exp_to_next &&
      profile.beri >= lvEntry!.beri_to_next

    const mainBtn = document.createElement('button')
    mainBtn.type = 'button'
    mainBtn.className = 'pk-btn-gold'
    mainBtn.style.flex = '1'
    mainBtn.style.padding = '10px 14px'
    mainBtn.dataset.useExpBooks = `${petId}:1`
    mainBtn.disabled = busy || owned.level >= CATALOG_PROGRESSION.max_level
    mainBtn.textContent =
      owned.level >= CATALOG_PROGRESSION.max_level ? 'Đã Đạt Cấp Tối Đa' : 'Nâng Cấp'
    mainBtn.onclick = () => {
      triggerLivePetStagePose('sanctuary', 'rage_skill')
      if (canRawLv) this.handlers.onLevelUpPet(petId)
      else this.handlers.onUseExpBooks?.(petId, 1)
    }
    actions.append(mainBtn)

    if (owned.level < CATALOG_PROGRESSION.max_level) {
      const up5 = document.createElement('button')
      up5.type = 'button'
      up5.className = 'pk-btn-soft'
      up5.style.padding = '10px 12px'
      up5.style.fontSize = '12px'
      up5.dataset.useExpBooks = `${petId}:5`
      up5.disabled = busy
      up5.textContent = '+5 Cấp'
      up5.onclick = () => {
        triggerLivePetStagePose('sanctuary', 'rage_skill')
        this.handlers.onUseExpBooks?.(petId, 5)
      }
      actions.append(up5)
    }

    lvBox.append(lvHead, costs, actions)
    card.append(lvBox)

    // Star Awakening Box (1★ -> 6★)
    const reqShards = 15 + starRank * 15
    const reqBeri = 400 * starRank
    const lineShards = profile.pet_shards[pet.evolution_line] ?? 0
    const uniShards = isSPlusRank(pet.rank)
      ? profile.universal_shards_mega ?? 0
      : profile.universal_shards_s ?? 0
    const totalShards = lineShards + uniShards

    const starBox = document.createElement('div')
    starBox.className = 'pk-section-box'
    const starHead = document.createElement('div')
    starHead.style.display = 'flex'
    starHead.style.justifyContent = 'space-between'
    starHead.style.alignItems = 'center'
    const sTitle = document.createElement('strong')
    sTitle.style.fontSize = '12.5px'
    sTitle.style.color = '#ffd986'
    sTitle.textContent = `Đột Phá Sao (${starRank}/6 ★)`
    const sSub = document.createElement('small')
    sSub.style.color = '#a9c4e6'
    sSub.textContent = '+7% HP / Công / Thủ mỗi sao'
    starHead.append(sTitle, sSub)

    const sCosts = document.createElement('div')
    sCosts.className = 'pk-cost-row'
    sCosts.append(
      this.makeCostChip(`Mảnh Linh Thú: ${totalShards}/${reqShards}`, totalShards < reqShards),
      this.makeCostChip(`Beri: ${reqBeri.toLocaleString('vi-VN')}`, profile.beri < reqBeri),
    )

    starBox.append(starHead, sCosts)
    if (starRank < 6) {
      const awBtn = document.createElement('button')
      awBtn.type = 'button'
      awBtn.className = 'pk-btn-soft'
      awBtn.style.padding = '8px 12px'
      awBtn.dataset.awakenStar = petId
      awBtn.disabled = busy || totalShards < reqShards || profile.beri < reqBeri
      awBtn.textContent = `Đột Phá Lên ${starRank + 1}★`
      awBtn.onclick = () => {
        triggerLivePetStagePose('sanctuary', 'rage_skill')
        this.handlers.onAwakenPetStar?.(petId)
      }
      starBox.append(awBtn)
    }
    card.append(starBox)
  }

  private renderEvolutionTab(
    card: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    displayName: string,
    owned: PlayerProfile['owned_pets'][string],
    busy: boolean,
  ): void {
    const pet = getPet(petId)
    const chain = getEvolutionChainForPet(petId)
    const evo = nextEvolutionTarget(petId)

    const trio = document.createElement('div')
    trio.className = 'pk-evo-trio'
    for (const stagePet of chain) {
      const tile = document.createElement('div')
      tile.className = `pk-evo-card ${stagePet.id === pet.id ? 'is-current' : ''}`
      const sArt = this.handlers.resolvePetAssets?.(stagePet.id)
      const imgUrl = sArt?.portraitUrl ?? sArt?.spriteUrl
      if (imgUrl) {
        const img = document.createElement('img')
        img.src = imgUrl
        img.alt = stagePet.name
        img.onerror = () => img.remove()
        tile.append(img)
      }
      const nm = document.createElement('strong')
      nm.style.fontSize = '11.5px'
      nm.style.color = '#fff4da'
      nm.textContent = sArt?.displayName ?? stagePet.name
      const milestone = document.createElement('small')
      milestone.style.fontSize = '10px'
      milestone.style.color = '#a9c4e6'
      milestone.textContent =
        stagePet.form === 1 ? 'Dạng 1' : stagePet.form === 2 ? 'Dạng 2 · Lv.10' : 'Dạng 3 · Lv.20'
      tile.append(nm, milestone)
      trio.append(tile)
    }
    card.append(trio)

    const evoBox = document.createElement('div')
    evoBox.className = 'pk-section-box'

    if (evo) {
      const stonesHave = profile.element_stones[pet.element]
      const shardsHave = profile.pet_shards[pet.evolution_line] ?? 0
      const canEvo =
        owned.level >= evo.recipe.min_pet_level &&
        stonesHave >= evo.recipe.element_stones &&
        profile.spirit_essence >= evo.recipe.spirit_essence &&
        profile.guardian_soul >= evo.recipe.guardian_soul &&
        shardsHave >= evo.recipe.pet_shards &&
        profile.beri >= evo.recipe.beri_cost &&
        !profile.owned_pets[evo.target.id]

      const header = document.createElement('strong')
      header.style.fontSize = '13px'
      header.style.color = '#ffd986'
      header.textContent = `Tiến hóa sang ${evo.target.name} (Dạng ${evo.target.form}) · Giữ nguyên Lv.${owned.level}`

      const costs = document.createElement('div')
      costs.className = 'pk-cost-row'
      costs.append(
        this.makeCostChip(
          `Cấp độ: Lv.${owned.level} / Lv.${evo.recipe.min_pet_level}`,
          owned.level < evo.recipe.min_pet_level,
        ),
        this.makeCostChip(
          `Đá ${ELEMENT_LABELS[pet.element]}: ${stonesHave}/${evo.recipe.element_stones}`,
          stonesHave < evo.recipe.element_stones,
          () =>
            this.handlers.onOpenMaterialAcquire?.(
              petId,
              displayName,
              `element_stones_${pet.element}`,
              Math.max(1, evo.recipe.element_stones - stonesHave),
              'evolve',
            ),
        ),
        this.makeCostChip(
          `Mảnh ${pet.name}: ${shardsHave}/${evo.recipe.pet_shards}`,
          shardsHave < evo.recipe.pet_shards,
        ),
        this.makeCostChip(
          `Linh Thể: ${profile.spirit_essence}/${evo.recipe.spirit_essence}`,
          profile.spirit_essence < evo.recipe.spirit_essence,
          () =>
            this.handlers.onOpenMaterialAcquire?.(
              petId,
              displayName,
              'spirit_essence',
              Math.max(1, evo.recipe.spirit_essence - profile.spirit_essence),
              'evolve',
            ),
        ),
        this.makeCostChip(
          `Beri: ${evo.recipe.beri_cost.toLocaleString('vi-VN')}`,
          profile.beri < evo.recipe.beri_cost,
          () =>
            this.handlers.onOpenMaterialAcquire?.(
              petId,
              displayName,
              'beri',
              Math.max(100, evo.recipe.beri_cost - profile.beri),
              'evolve',
            ),
        ),
      )

      const evoBtn = document.createElement('button')
      evoBtn.type = 'button'
      evoBtn.className = 'pk-btn-gold'
      evoBtn.style.padding = '11px 16px'
      evoBtn.dataset.evolvePet = petId
      evoBtn.disabled = busy || !canEvo
      evoBtn.textContent = `Tiến Hóa Sang ${evo.target.name}`
      evoBtn.onclick = () => {
        triggerLivePetStagePose('sanctuary', 'rage_skill')
        this.handlers.onEvolvePet(petId)
      }

      evoBox.append(header, costs, evoBtn)
    } else {
      const done = document.createElement('p')
      done.style.margin = '0'
      done.style.fontSize = '13px'
      done.style.color = '#ffd986'
      done.textContent = `${displayName} đã đạt hình thái Dạng 3 tối thượng (${formatRankBadge(pet.rank)}).`
      evoBox.append(done)
    }
    card.append(evoBox)
  }

  private renderSkillsAndRunesTab(
    card: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    owned: PlayerProfile['owned_pets'][string],
    _specs: ReturnType<typeof computePetFullSpecs>,
    busy: boolean,
  ): void {
    const pet = getPet(petId)
    const passive = getPetPassive(petId)
    const rage = getPetRageSkill(petId)
    const equippedUltId = owned.equipped_card_id ?? getPetUltimateCard(petId)?.id ?? null
    const ult = equippedUltId ? CATALOG_CARDS_BY_ID.get(equippedUltId) ?? null : null

    const skillBox = document.createElement('div')
    skillBox.className = 'pk-section-box'

    const addSkillRow = (tag: string, color: string, title: string, desc: string) => {
      const row = document.createElement('div')
      row.style.fontSize = '12px'
      row.style.lineHeight = '1.45'
      const badge = document.createElement('strong')
      badge.style.color = color
      badge.textContent = `${tag}: ${title} — `
      const body = document.createElement('span')
      body.style.color = '#d5e4fa'
      body.textContent = desc
      row.append(badge, body)
      skillBox.append(row)
    }

    addSkillRow(
      'Đánh Thường & Chiêu Hệ',
      '#a9d8ff',
      `Hệ ${ELEMENT_LABELS[pet.element]}`,
      `Hệ số Đánh thường ${((pet.normal_atk_pm ?? 1000) / 10).toFixed(0)}% · Ngũ hành ${((pet.elemental_atk_pm ?? 1000) / 10).toFixed(0)}% · Kỹ năng ${((pet.skill_power_pm ?? 1000) / 10).toFixed(0)}%`,
    )
    addSkillRow('Nội Tại', '#ffd986', passive.name, passive.description)
    addSkillRow(
      `Kỹ Năng Nộ (${rage.rage_cost} Nộ · Đòn Cường Hóa, 0 Phá Cờ)`,
      '#ff9c80',
      rage.name,
      rage.description,
    )

    if (petHasUltimate(pet.rank) && ult) {
      addSkillRow(
        `Tuyệt Kỹ Ultimate (${ult.cost.mana} Mana · Phá Bàn Cờ 8×8)`,
        '#7be6ff',
        ult.name,
        ult.description,
      )
      if (ult.board_impact || ult.ultimate_rule) {
        skillBox.append(buildMiniBoardGrid(ult.board_impact, true, ult))
      }
    } else {
      const gate = document.createElement('small')
      gate.dataset.ultimateGateLocked = 'true'
      gate.style.color = '#9cb4d6'
      gate.textContent = 'Tuyệt kỹ Ultimate mở khóa cho Linh Thú từ Hạng S trở lên.'
      skillBox.append(gate)
    }
    card.append(skillBox)

    // Compact Cổ Ngữ (Runes) Section
    const runeBox = document.createElement('div')
    runeBox.className = 'pk-section-box'
    const equipped = owned.equipped_runes ?? {}
    const allRunes = Object.values(profile.runes ?? {})

    const runeHead = document.createElement('div')
    runeHead.style.display = 'flex'
    runeHead.style.justifyContent = 'space-between'
    runeHead.style.alignItems = 'center'
    const rTitle = document.createElement('strong')
    rTitle.style.fontSize = '12.5px'
    rTitle.style.color = '#fff4da'
    rTitle.textContent = `Cổ Ngữ (${Object.keys(equipped).length}/6)`

    const runeBtns = document.createElement('div')
    runeBtns.style.display = 'flex'
    runeBtns.style.gap = '6px'

    const autoRuneBtn = document.createElement('button')
    autoRuneBtn.type = 'button'
    autoRuneBtn.className = 'pk-btn-soft'
    autoRuneBtn.style.padding = '4px 10px'
    autoRuneBtn.style.fontSize = '11px'
    autoRuneBtn.dataset.autoEquipRunes = petId
    autoRuneBtn.disabled = busy || allRunes.length === 0
    autoRuneBtn.textContent = 'Tự Lắp'
    autoRuneBtn.onclick = () => this.handlers.onAutoEquipRunes?.(petId)

    const forgeBtn = document.createElement('button')
    forgeBtn.type = 'button'
    forgeBtn.className = 'pk-btn-gold'
    forgeBtn.style.padding = '4px 10px'
    forgeBtn.style.fontSize = '11px'
    forgeBtn.dataset.forgeRune = 'true'
    forgeBtn.disabled = busy
    forgeBtn.textContent = 'Rèn Cổ Ngữ'
    forgeBtn.onclick = () => this.handlers.onForgeRune?.(this.forgeSet, this.forgeSlot)

    runeBtns.append(autoRuneBtn, forgeBtn)
    runeHead.append(rTitle, runeBtns)
    runeBox.append(runeHead)

    const runeList = document.createElement('div')
    runeList.className = 'pk-stat-grid-4'
    for (let slot = 1; slot <= 6; slot++) {
      const uid = equipped[String(slot)]
      const rune = uid ? profile.runes?.[uid] : null
      const cell = document.createElement('div')
      cell.className = 'pk-stat-pill'
      cell.style.padding = '6px 9px'
      cell.style.fontSize = '11px'
      if (rune) {
        const lbl = document.createElement('span')
        lbl.textContent = `Ô ${slot} · ${RUNE_SET_LABELS[rune.set].name} +${rune.level}`
        const val = document.createElement('strong')
        val.style.fontSize = '11px'
        val.textContent = `${RUNE_STAT_LABELS[rune.main_stat]} ${formatRuneStatValue(rune.main_stat, rune.main_value)}`
        cell.append(lbl, val)
      } else {
        const lbl = document.createElement('span')
        lbl.textContent = `Ô ${slot} · Trống`
        cell.append(lbl)
        const match = allRunes.find((r) => r.slot === slot)
        if (match) {
          const eq = document.createElement('button')
          eq.type = 'button'
          eq.className = 'pk-btn-soft'
          eq.style.padding = '2px 7px'
          eq.style.fontSize = '10px'
          eq.disabled = busy
          eq.textContent = 'Lắp'
          eq.onclick = () => this.handlers.onEquipRune?.(petId, match.uid)
          cell.append(eq)
        }
      }
      runeList.append(cell)
    }
    runeBox.append(runeList)
    card.append(runeBox)
  }

  private renderSquadTab(
    card: HTMLElement,
    profile: PlayerProfile,
    squads: PlayerSquads,
    currentSpec: { key: SquadSlotKey; label: string; max: number },
    busy: boolean,
  ): void {
    const modeRow = document.createElement('div')
    modeRow.className = 'pk-cost-row'
    for (const sp of SQUAD_SPECS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = this.activeSquadKey === sp.key ? 'pk-btn-gold' : 'pk-btn-soft'
      b.style.padding = '5px 11px'
      b.style.fontSize = '11.5px'
      b.textContent = `${sp.label} (${squads[sp.key].length}/${sp.max})`
      b.onclick = () => {
        this.activeSquadKey = sp.key
        this.render(profile, busy)
      }
      modeRow.append(b)
    }
    card.append(modeRow)

    const listBox = document.createElement('div')
    listBox.className = 'pk-section-box'
    const selectedIds = squads[currentSpec.key]

    const pickRow = document.createElement('div')
    pickRow.className = 'pk-cost-row'
    for (const owned of Object.values(profile.owned_pets)) {
      const p = getPet(owned.pet_id)
      const inSquad = selectedIds.includes(p.id)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = inSquad ? 'pk-btn-gold' : 'pk-btn-soft'
      btn.style.padding = '6px 10px'
      btn.style.fontSize = '11.5px'
      btn.textContent = `${inSquad ? '✓ ' : ''}${p.name} (Lv.${owned.level})`
      btn.onclick = () => {
        if (inSquad) {
          squads[currentSpec.key] = selectedIds.filter((id) => id !== p.id)
        } else if (selectedIds.length < currentSpec.max) {
          squads[currentSpec.key] = [...selectedIds, p.id]
        }
        this.dirty = true
        this.render(profile, busy)
      }
      pickRow.append(btn)
    }

    const saveBtn = document.createElement('button')
    saveBtn.type = 'button'
    saveBtn.className = 'pk-btn-gold'
    saveBtn.style.padding = '9px 14px'
    saveBtn.dataset.saveSquads = 'true'
    saveBtn.disabled = busy || !this.dirty || selectedIds.length === 0
    saveBtn.textContent = this.dirty ? 'Lưu Đội Hình' : 'Đội Hình Đã Lưu'
    saveBtn.onclick = () => {
      this.dirty = false
      this.handlers.onSaveSquads(squads)
    }

    listBox.append(pickRow, saveBtn)
    card.append(listBox)
  }

  private makeCostChip(label: string, isShort: boolean, onClick?: () => void): HTMLElement {
    if (onClick) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pk-cost-chip ${isShort ? 'is-short' : ''}`
      btn.textContent = isShort ? `${label} · +` : label
      btn.onclick = onClick
      return btn
    }
    const span = document.createElement('span')
    span.className = `pk-cost-chip ${isShort ? 'is-short' : ''}`
    span.textContent = label
    return span
  }
}
