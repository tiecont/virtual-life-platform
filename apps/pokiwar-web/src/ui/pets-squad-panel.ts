import type { ResolvedPetAssets } from '../assets/manifest-resolver'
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
  resolveBoardIcons?(): Partial<Record<Gem, string>> | undefined
}

type SquadSlotKey = 'pvp_1v1' | 'pvp_3v3' | 'pvp_5v5_attack' | 'pvp_5v5_defense'

const SQUAD_SPECS: { key: SquadSlotKey; label: string; max: number }[] = [
  { key: 'pvp_1v1', label: '1v1', max: 1 },
  { key: 'pvp_3v3', label: '3v3', max: 3 },
  { key: 'pvp_5v5_attack', label: '5v5 Công', max: 5 },
  { key: 'pvp_5v5_defense', label: '5v5 Thủ', max: 5 },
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
  private carouselPage = 0
  private showSquadDrawer = false
  private showAllSpecs = false
  private forgeSet: RuneSetKind = 'loi_sat'
  private forgeSlot = 1

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PetsSquadPanelHandlers,
  ) {}

  focusPet(petId: string, subTab: PetInspectorSubTab = 'level'): void {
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
    const ownedEntries = Object.values(profile.owned_pets).sort(
      (a, b) => petCombatPower(profile, b.pet_id) - petCombatPower(profile, a.pet_id),
    )
    const activePetId =
      profile.active_pet_id ?? ownedEntries[0]?.pet_id ?? getDefaultStarterPetId()
    const currentPetId =
      (this.inspectedPetId && profile.owned_pets[this.inspectedPetId]
        ? this.inspectedPetId
        : activePetId)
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
    const evo = nextEvolutionTarget(pet.id)
    const lvEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)

    const totalPages = Math.max(1, Math.ceil(ownedEntries.length / 6))
    if (this.carouselPage >= totalPages) this.carouselPage = totalPages - 1

    this.host.innerHTML = ''
    const chamber = document.createElement('div')
    chamber.className = 'pk-upgrade-chamber'
    chamber.dataset.petInspector = currentPetId
    chamber.dataset.rank = pet.rank
    chamber.dataset.form = String(pet.form)

    // 1. TOP CHAMBER STRIP: Mode Pills (Left) + Quick-Buy Charm Bar & Auto-Squad (Right)
    const topBar = document.createElement('div')
    topBar.className = 'pk-chamber-top'

    const modeTabs = document.createElement('div')
    modeTabs.className = 'pk-chamber-modes'
    const subTabs: { id: PetInspectorSubTab; label: string }[] = [
      { id: 'level', label: 'Nâng Cấp' },
      { id: 'evolve', label: 'Tiến Hóa' },
      { id: 'overview', label: 'Thuộc Tính' },
      { id: 'cards', label: 'Tuyệt Kỹ' },
      { id: 'runes', label: `Cổ Ngữ (${Object.keys(owned.equipped_runes ?? {}).length}/6)` },
    ]
    for (const t of subTabs) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.activeSubTab === t.id ? 'is-active' : ''
      btn.dataset.petSubtab = t.id
      btn.textContent = t.label
      btn.onclick = () => {
        this.activeSubTab = t.id
        this.render(profile, busy)
      }
      modeTabs.append(btn)
    }

    // Top-Right Quick-Buy Charm Cards + Auto-Squad + Squad Drawer Toggle
    const charmStrip = document.createElement('div')
    charmStrip.className = 'pk-charm-strip'

    const makeCharm = (
      glyph: string,
      isGreen: boolean,
      title: string,
      subtitle: string,
      resourceKey: string,
    ): HTMLElement => {
      const card = document.createElement('div')
      card.className = 'pk-charm-card'
      const tag = document.createElement('span')
      tag.className = `pk-charm-tag ${isGreen ? 'is-green' : ''}`
      tag.textContent = glyph
      const meta = document.createElement('div')
      meta.className = 'pk-charm-card-meta'
      const st = document.createElement('strong')
      st.textContent = title
      const sm = document.createElement('small')
      sm.textContent = subtitle
      meta.append(st, sm)
      const buyBtn = document.createElement('button')
      buyBtn.type = 'button'
      buyBtn.className = 'pk-charm-buy-btn'
      buyBtn.textContent = 'MUA'
      buyBtn.onclick = () =>
        this.handlers.onOpenMaterialAcquire?.(pet.id, displayName, resourceKey, 5, this.activeSubTab)
      card.append(tag, meta, buyBtn)
      return card
    }

    charmStrip.append(
      makeCharm('EXP', false, 'Sách Kinh Nghiệm', `Đang có: ${profile.exp_books ?? 0}`, 'exp_books'),
      makeCharm(
        'ĐÁ',
        true,
        `Đá ${ELEMENT_LABELS[pet.element]}`,
        `Đang có: ${profile.element_stones[pet.element]}`,
        `element_stones_${pet.element}`,
      ),
    )

    const currentSpec = SQUAD_SPECS.find((s) => s.key === this.activeSquadKey)!
    const autoBtn = document.createElement('button')
    autoBtn.type = 'button'
    autoBtn.className = 'pk-cyan-pill'
    autoBtn.style.padding = '5px 11px'
    autoBtn.style.fontSize = '10.5px'
    autoBtn.dataset.autoSquad = 'true'
    autoBtn.disabled = busy || ownedEntries.length === 0
    autoBtn.textContent = '⚡ Tự Xếp Đội'
    autoBtn.onclick = () => {
      const ranked = ownedEntries.map((o) => o.pet_id)
      squads[currentSpec.key] = ranked.slice(0, currentSpec.max)
      this.dirty = true
      this.showSquadDrawer = true
      this.render(profile, busy)
    }

    const squadToggleBtn = document.createElement('button')
    squadToggleBtn.type = 'button'
    squadToggleBtn.style.padding = '5px 10px'
    squadToggleBtn.style.fontSize = '10.5px'
    squadToggleBtn.textContent = this.showSquadDrawer ? 'Đóng Đội Hình' : 'Đội Hình PvP'
    squadToggleBtn.onclick = () => {
      this.showSquadDrawer = !this.showSquadDrawer
      this.render(profile, busy)
    }
    charmStrip.append(autoBtn, squadToggleBtn)

    topBar.append(modeTabs, charmStrip)
    chamber.append(topBar)

    // Floating PvP Squad Drawer (on demand)
    if (this.showSquadDrawer) {
      chamber.append(this.buildSquadPopover(profile, squads, currentSpec, busy))
    }

    // 2. MAIN 3-COLUMN CHAMBER STAGE
    const stage = document.createElement('div')
    stage.className = 'pk-chamber-stage'

    // --- LEFT WING: Angled Cyan Holographic Info Panel + Beri Plaque ---
    const leftCol = document.createElement('div')
    leftCol.className = 'pk-left-wing-col'

    const wing = document.createElement('section')
    wing.className = 'pk-holo-wing'

    const petHead = document.createElement('div')
    petHead.style.display = 'flex'
    petHead.style.justifyContent = 'space-between'
    petHead.style.alignItems = 'center'
    petHead.style.gap = '6px'
    const nameTitle = document.createElement('strong')
    nameTitle.style.fontSize = '15px'
    nameTitle.style.color = '#fff4d4'
    nameTitle.textContent = `${displayName} ${'★'.repeat(starRank)}`
    const rBadge = document.createElement('span')
    rBadge.className = 'rank-badge'
    rBadge.dataset.rank = pet.rank
    rBadge.textContent = petLabel(pet)
    petHead.append(nameTitle, rBadge)

    const subLine = document.createElement('small')
    subLine.style.color = '#9edaff'
    subLine.textContent = `Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level} · Hệ ${ELEMENT_LABELS[pet.element]} · Chiến Tích ${specs.meritEstimate.toLocaleString('vi-VN')}`
    wing.append(petHead, subLine)

    if (this.activeSubTab === 'overview') {
      this.renderOverviewWing(wing, pet.id, specs)
    } else if (this.activeSubTab === 'level') {
      this.renderLevelWing(wing, profile, pet.id, owned, specs, busy)
    } else if (this.activeSubTab === 'evolve') {
      this.renderEvolutionWing(wing, profile, pet.id, owned)
    } else if (this.activeSubTab === 'cards') {
      this.renderCardsWing(wing, profile, pet.id, owned, busy)
    } else {
      this.renderRunesWing(wing, profile, pet.id, owned, busy)
    }

    const beriPlaque = document.createElement('div')
    beriPlaque.className = 'pk-beri-plaque'
    const beriTxt = document.createElement('span')
    beriTxt.textContent = `Beri trong túi: ${profile.beri.toLocaleString('vi-VN')}`
    const mainBtn = document.createElement('button')
    mainBtn.type = 'button'
    mainBtn.style.padding = '3px 9px'
    mainBtn.style.fontSize = '10.5px'
    mainBtn.disabled = busy || currentPetId === activePetId
    mainBtn.textContent = currentPetId === activePetId ? 'Chủ Lực ✓' : 'Đặt Chủ Lực'
    mainBtn.onclick = () => this.handlers.onSelectActivePet(pet.id)
    beriPlaque.append(beriTxt, mainBtn)

    leftCol.append(wing, beriPlaque)

    // --- CENTER: Radar Ring + Emerald/Cyan Reactor Pedestal + Front Console Trigger + Curved 6-Pod Carousel ---
    const centerCol = document.createElement('div')
    centerCol.className = 'pk-reactor-center'

    const radarWrap = document.createElement('div')
    radarWrap.className = 'pk-radar-backdrop'

    const radarRing = document.createElement('div')
    radarRing.className = 'pk-radar-ring'
    radarWrap.append(radarRing)

    // Gauge badge (matching '68% · Cấp 4/14' top-left of radar ring in Ref #2)
    const gauge = document.createElement('div')
    gauge.className = 'pk-gauge-badge'
    const readinessPct =
      this.activeSubTab === 'evolve' && evo
        ? Math.min(100, Math.round((owned.level / Math.max(1, evo.recipe.min_pet_level)) * 100))
        : Math.min(100, Math.round((owned.level / CATALOG_PROGRESSION.max_level) * 100))
    const gStrong = document.createElement('strong')
    gStrong.textContent = `${readinessPct}%`
    const gSmall = document.createElement('small')
    gSmall.textContent =
      this.activeSubTab === 'evolve' && evo
        ? `Cấp ${owned.level}/${evo.recipe.min_pet_level} → Dạng ${evo.target.form}`
        : `Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level}`
    gauge.append(gStrong, gSmall)
    radarWrap.append(gauge)

    // Emerald-Cyan Glowing Circular Reactor Pedestal holding the Giant Live Pet Sprite
    const pedestal = document.createElement('div')
    pedestal.className = 'pk-pedestal-stage is-emerald'
    const beams = document.createElement('div')
    beams.className = 'pk-pedestal-beams'
    const ring = document.createElement('div')
    ring.className = 'pk-pedestal-ring'
    pedestal.append(beams, ring)
    const spriteUrl = art?.spriteUrl ?? art?.portraitUrl
    if (spriteUrl) {
      const sprite = document.createElement('img')
      sprite.className = 'pk-pedestal-sprite'
      sprite.src = spriteUrl
      sprite.alt = displayName
      sprite.onerror = () => sprite.remove()
      pedestal.append(sprite)
    }
    radarWrap.append(pedestal)

    // Front Console Primary Trigger Button directly on the Reactor Pedestal face
    const consoleRow = document.createElement('div')
    consoleRow.className = 'pk-pedestal-console-row'

    const primaryBtn = document.createElement('button')
    primaryBtn.type = 'button'
    primaryBtn.className = 'pk-pedestal-console-btn'

    if (this.activeSubTab === 'evolve') {
      const stonesHave = profile.element_stones[pet.element]
      const shardsHave = profile.pet_shards[pet.evolution_line] ?? 0
      const canEvo =
        Boolean(evo) &&
        owned.level >= evo!.recipe.min_pet_level &&
        stonesHave >= evo!.recipe.element_stones &&
        profile.spirit_essence >= evo!.recipe.spirit_essence &&
        profile.guardian_soul >= evo!.recipe.guardian_soul &&
        shardsHave >= evo!.recipe.pet_shards &&
        profile.beri >= evo!.recipe.beri_cost &&
        !profile.owned_pets[evo!.target.id]
      primaryBtn.dataset.evolvePet = pet.id
      primaryBtn.disabled = busy || !canEvo
      primaryBtn.textContent = evo ? 'TIẾN HÓA' : 'TỐI THƯỢNG'
      primaryBtn.onclick = () => this.handlers.onEvolvePet(pet.id)
    } else if (this.activeSubTab === 'runes') {
      primaryBtn.dataset.forgeRune = 'true'
      primaryBtn.disabled = busy
      primaryBtn.textContent = 'RÈN CỔ NGỮ'
      primaryBtn.onclick = () => this.handlers.onForgeRune?.(this.forgeSet, this.forgeSlot)
    } else {
      const canRawLv =
        Boolean(lvEntry) &&
        owned.level < CATALOG_PROGRESSION.max_level &&
        owned.exp >= lvEntry!.exp_to_next &&
        profile.beri >= lvEntry!.beri_to_next
      primaryBtn.dataset.useExpBooks = `${pet.id}:1`
      primaryBtn.disabled = busy || owned.level >= CATALOG_PROGRESSION.max_level
      primaryBtn.textContent =
        owned.level >= CATALOG_PROGRESSION.max_level ? 'CẤP TỐI ĐA' : 'NÂNG CẤP'
      primaryBtn.onclick = () => {
        if (canRawLv) this.handlers.onLevelUpPet(pet.id)
        else this.handlers.onUseExpBooks?.(pet.id, 1)
      }
    }
    consoleRow.append(primaryBtn)

    if ((this.activeSubTab === 'level' || this.activeSubTab === 'overview') && owned.level < CATALOG_PROGRESSION.max_level) {
      const boost5 = document.createElement('button')
      boost5.type = 'button'
      boost5.className = 'pk-cyan-pill'
      boost5.style.padding = '7px 12px'
      boost5.style.fontSize = '11px'
      boost5.dataset.useExpBooks = `${pet.id}:5`
      boost5.disabled = busy
      boost5.textContent = '+5 Cấp'
      boost5.onclick = () => this.handlers.onUseExpBooks?.(pet.id, 5)
      consoleRow.append(boost5)
    }

    // Curved 6-Pod Metal-and-Orange Pet Carousel Tray wrapping around Pedestal Base
    const carousel = document.createElement('div')
    carousel.className = 'pk-curved-carousel'
    const podsGrid = document.createElement('div')
    podsGrid.className = 'pk-carousel-pods'

    const pageSlice = ownedEntries.slice(this.carouselPage * 6, this.carouselPage * 6 + 6)
    for (let i = 0; i < 6; i++) {
      const item = pageSlice[i]
      const podBtn = document.createElement('button')
      podBtn.type = 'button'
      if (item) {
        const p = getPet(item.pet_id)
        const pArt = this.handlers.resolvePetAssets?.(p.id)
        const pImg = pArt?.portraitUrl ?? pArt?.spriteUrl
        podBtn.className = `pk-carousel-pod ${item.pet_id === currentPetId ? 'is-active' : ''}`
        podBtn.dataset.inspectPet = item.pet_id
        podBtn.dataset.ownedPetId = item.pet_id
        podBtn.title = `${pArt?.displayName ?? p.name} (Lv ${item.level})`
        if (pImg) {
          const im = document.createElement('img')
          im.src = pImg
          im.alt = p.name
          im.onerror = () => im.remove()
          podBtn.append(im)
        }
        const lvTag = document.createElement('span')
        lvTag.className = 'pk-carousel-pod-lv'
        lvTag.textContent = `Lv.${item.level}`
        podBtn.append(lvTag)
        podBtn.onclick = () => {
          this.inspectedPetId = item.pet_id
          this.render(profile, busy)
        }
      } else {
        podBtn.className = 'pk-carousel-pod is-empty'
        podBtn.disabled = true
        podBtn.title = 'Ô linh thú trống'
      }
      podsGrid.append(podBtn)
    }

    const pager = document.createElement('div')
    pager.className = 'pk-carousel-pager'
    const prevBtn = document.createElement('button')
    prevBtn.type = 'button'
    prevBtn.disabled = this.carouselPage <= 0
    prevBtn.textContent = '◀'
    prevBtn.onclick = () => {
      this.carouselPage = Math.max(0, this.carouselPage - 1)
      this.render(profile, busy)
    }
    const pageInfo = document.createElement('span')
    pageInfo.textContent = `${this.carouselPage + 1}/${totalPages} (${ownedEntries.length} Linh Thú)`
    const nextBtn = document.createElement('button')
    nextBtn.type = 'button'
    nextBtn.disabled = this.carouselPage >= totalPages - 1
    nextBtn.textContent = '▶'
    nextBtn.onclick = () => {
      this.carouselPage = Math.min(totalPages - 1, this.carouselPage + 1)
      this.render(profile, busy)
    }
    pager.append(prevBtn, pageInfo, nextBtn)

    carousel.append(podsGrid, pager)
    centerCol.append(radarWrap, consoleRow, carousel)

    // --- RIGHT BAY: 3 Vertical Material Sockets + Chamfered 4x3 Glowing Stone/Item Grid ---
    const rightBay = document.createElement('div')
    rightBay.className = 'pk-right-bay'

    const socketCol = document.createElement('div')
    socketCol.className = 'pk-socket-col'
    const shardLabel = `Mảnh ${displayName}`
    const lineShards = profile.pet_shards[pet.evolution_line] ?? 0
    const expDeficit = lvEntry ? Math.max(0, lvEntry.exp_to_next - owned.exp) : 0
    const booksNeeded = Math.ceil(expDeficit / 120)

    const socketDefs: { label: string; have: number; need: number; key: string }[] =
      this.activeSubTab === 'evolve' && evo
        ? [
            {
              label: `Đá ${ELEMENT_LABELS[pet.element]}`,
              have: profile.element_stones[pet.element],
              need: evo.recipe.element_stones,
              key: `element_stones_${pet.element}`,
            },
            {
              label: 'Linh Thể',
              have: profile.spirit_essence,
              need: evo.recipe.spirit_essence,
              key: 'spirit_essence',
            },
            {
              label: shardLabel,
              have: lineShards,
              need: evo.recipe.pet_shards,
              key: `pet_shards_${pet.evolution_line}`,
            },
          ]
        : [
            {
              label: 'Sách EXP',
              have: profile.exp_books ?? 0,
              need: Math.max(1, booksNeeded),
              key: 'exp_books',
            },
            {
              label: `Đá ${ELEMENT_LABELS[pet.element]}`,
              have: profile.element_stones[pet.element],
              need: evo?.recipe.element_stones ?? 3,
              key: `element_stones_${pet.element}`,
            },
            {
              label: shardLabel,
              have: lineShards,
              need: 15 + starRank * 15,
              key: `pet_shards_${pet.evolution_line}`,
            },
          ]

    for (const sock of socketDefs) {
      const deficit = Math.max(0, sock.need - sock.have)
      const sBtn = document.createElement('button')
      sBtn.type = 'button'
      sBtn.className = `pk-socket-slot ${deficit > 0 ? 'is-deficit' : 'is-ready'}`
      sBtn.dataset.materialSlot = sock.key
      sBtn.title = `${sock.label}: ${sock.have}/${sock.need}${deficit > 0 ? ' (Bấm Mua Nhanh)' : ' (Đủ)'}`
      const lEl = document.createElement('span')
      lEl.textContent = sock.label.length > 10 ? sock.label.slice(0, 9) + '…' : sock.label
      const vEl = document.createElement('strong')
      vEl.textContent = `${sock.have}/${sock.need}`
      sBtn.append(lEl, vEl)
      sBtn.onclick = () =>
        this.handlers.onOpenMaterialAcquire?.(
          pet.id,
          displayName,
          sock.key,
          Math.max(1, deficit),
          this.activeSubTab,
        )
      socketCol.append(sBtn)
    }

    // Chamfered 4x3 Glowing Square Inventory Grid (12 tactile item slots with numeric counts!)
    const invBox = document.createElement('div')
    invBox.className = 'pk-inv-grid-box'
    const invHead = document.createElement('div')
    invHead.className = 'pk-inv-grid-title'
    invHead.innerHTML = `<span>Kho Đá &amp; Nguyên Liệu</span><span>Bấm ô để bổ sung</span>`

    const grid4x3 = document.createElement('div')
    grid4x3.className = 'pk-inv-4x3'
    const gemIcons = this.handlers.resolveBoardIcons?.()
    const uniShards = isSPlusRank(pet.rank)
      ? profile.universal_shards_mega ?? 0
      : profile.universal_shards_s ?? 0

    const invItems: { label: string; qty: number; key: string; iconUrl?: string; glyph: string }[] = [
      { label: 'Đá Kim', qty: profile.element_stones.metal, key: 'element_stones_metal', iconUrl: gemIcons?.sword, glyph: '⚔' },
      { label: 'Đá Mộc', qty: profile.element_stones.wood, key: 'element_stones_wood', iconUrl: gemIcons?.shield, glyph: '🍃' },
      { label: 'Đá Thủy', qty: profile.element_stones.water, key: 'element_stones_water', iconUrl: gemIcons?.mana, glyph: '💧' },
      { label: 'Đá Hỏa', qty: profile.element_stones.fire, key: 'element_stones_fire', iconUrl: gemIcons?.rage, glyph: '🔥' },
      { label: 'Đá Thổ', qty: profile.element_stones.earth, key: 'element_stones_earth', iconUrl: gemIcons?.elemental, glyph: '✦' },
      { label: 'Sách EXP', qty: profile.exp_books ?? 0, key: 'exp_books', glyph: '📘' },
      { label: 'Linh Thể', qty: profile.spirit_essence, key: 'spirit_essence', glyph: '💠' },
      { label: 'Hồn Hộ Vệ', qty: profile.guardian_soul, key: 'guardian_soul', glyph: '🔮' },
      { label: shardLabel, qty: lineShards, key: `pet_shards_${pet.evolution_line}`, iconUrl: art?.portraitUrl ?? art?.spriteUrl, glyph: '❖' },
      { label: 'Mảnh Vạn Năng', qty: uniShards, key: 'universal_shards_s', glyph: '★' },
      { label: 'Tinh Cầu C1', qty: profile.capture_orbs.tier1, key: 'capture_orb_1', glyph: '🔵' },
      { label: 'Tinh Cầu C2/3', qty: profile.capture_orbs.tier2 + profile.capture_orbs.tier3, key: 'capture_orb_2', glyph: '🟡' },
    ]

    for (const item of invItems) {
      const cell = document.createElement('button')
      cell.type = 'button'
      cell.className = `pk-inv-cell ${item.qty <= 0 ? 'is-zero' : ''}`
      cell.title = `${item.label}: ${item.qty} (Bấm để mua nhanh)`
      if (item.iconUrl) {
        const im = document.createElement('img')
        im.src = item.iconUrl
        im.alt = item.label
        im.onerror = () => im.remove()
        cell.append(im)
      } else {
        const g = document.createElement('span')
        g.className = 'pk-inv-cell-glyph'
        g.textContent = item.glyph
        cell.append(g)
      }
      const qty = document.createElement('span')
      qty.className = 'pk-inv-cell-qty'
      qty.textContent = String(item.qty)
      cell.append(qty)
      cell.onclick = () =>
        this.handlers.onOpenMaterialAcquire?.(pet.id, displayName, item.key, 5, this.activeSubTab)
      grid4x3.append(cell)
    }

    invBox.append(invHead, grid4x3)
    rightBay.append(socketCol, invBox)

    stage.append(leftCol, centerCol, rightBay)
    chamber.append(stage)
    this.host.append(chamber)
  }

  private buildSquadPopover(
    profile: PlayerProfile,
    squads: PlayerSquads,
    currentSpec: { key: SquadSlotKey; label: string; max: number },
    busy: boolean,
  ): HTMLElement {
    const pop = document.createElement('section')
    pop.className = 'pk-squad-popover'

    const head = document.createElement('div')
    head.style.display = 'flex'
    head.style.justifyContent = 'space-between'
    head.style.alignItems = 'center'
    head.style.gap = '8px'
    const title = document.createElement('strong')
    title.style.color = '#fff4d4'
    title.textContent = `Đội Hình PvP (${currentSpec.label})`
    const saveBtn = document.createElement('button')
    saveBtn.type = 'button'
    saveBtn.className = 'pk-cyan-pill'
    saveBtn.dataset.saveSquads = 'true'
    saveBtn.disabled = busy || !this.dirty
    saveBtn.textContent = this.dirty ? 'Lưu Đội Hình' : 'Đã Lưu ✓'
    saveBtn.onclick = () => {
      this.dirty = false
      this.handlers.onSaveSquads(squads)
    }
    head.append(title, saveBtn)

    const modeTabs = document.createElement('div')
    modeTabs.className = 'pk-chamber-modes'
    for (const spec of SQUAD_SPECS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = spec.key === this.activeSquadKey ? 'is-active' : ''
      b.textContent = `${spec.label} (${squads[spec.key].length}/${spec.max})`
      b.onclick = () => {
        this.activeSquadKey = spec.key
        this.render(profile, busy)
      }
      modeTabs.append(b)
    }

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
        slot.textContent = `#${i + 1} Trống`
        slot.disabled = true
      }
      slotRow.append(slot)
    }

    // Quick add current pet button
    if (this.inspectedPetId && profile.owned_pets[this.inspectedPetId]) {
      const pid = this.inspectedPetId
      const inSq = squads[currentSpec.key].includes(pid)
      const toggleCur = document.createElement('button')
      toggleCur.type = 'button'
      toggleCur.disabled = busy || (!inSq && squads[currentSpec.key].length >= currentSpec.max)
      toggleCur.textContent = inSq
        ? `Rút ${getPet(pid).name} khỏi ${currentSpec.label}`
        : `+ Đưa ${getPet(pid).name} vào ${currentSpec.label}`
      toggleCur.onclick = () => {
        squads[currentSpec.key] = inSq
          ? squads[currentSpec.key].filter((id) => id !== pid)
          : [...squads[currentSpec.key], pid]
        this.dirty = true
        this.render(profile, busy)
      }
      pop.append(head, modeTabs, slotRow, toggleCur)
    } else {
      pop.append(head, modeTabs, slotRow)
    }

    return pop
  }

  private renderOverviewWing(
    wing: HTMLElement,
    petId: string,
    specs: ReturnType<typeof computePetFullSpecs>,
  ): void {
    const statGrid = document.createElement('div')
    statGrid.className = 'pk-holo-stat-grid'
    const rowsToShow = this.showAllSpecs ? specs.rows : specs.rows.slice(0, 6)
    for (const row of rowsToShow) {
      const cell = document.createElement('div')
      cell.className = 'pk-holo-stat'
      cell.title = row.formula
      const lbl = document.createElement('span')
      lbl.textContent = row.label.split(' ')[0]
      const val = document.createElement('strong')
      val.textContent = row.value.split(' ')[0]
      cell.append(lbl, val)
      statGrid.append(cell)
    }
    wing.append(statGrid)

    const moreBtn = document.createElement('button')
    moreBtn.type = 'button'
    moreBtn.style.padding = '3px 8px'
    moreBtn.style.fontSize = '10px'
    moreBtn.textContent = this.showAllSpecs ? 'Thu gọn chỉ số ▲' : 'Xem đủ 18 hệ số ▼'
    moreBtn.onclick = () => {
      this.showAllSpecs = !this.showAllSpecs
      // Re-render triggered cleanly on next click via parent; update inline quickly
      statGrid.innerHTML = ''
      for (const row of this.showAllSpecs ? specs.rows : specs.rows.slice(0, 6)) {
        const cell = document.createElement('div')
        cell.className = 'pk-holo-stat'
        cell.title = row.formula
        cell.innerHTML = `<span>${row.label.split(' ')[0]}</span><strong>${row.value.split(' ')[0]}</strong>`
        statGrid.append(cell)
      }
      moreBtn.textContent = this.showAllSpecs ? 'Thu gọn chỉ số ▲' : 'Xem đủ 18 hệ số ▼'
    }
    wing.append(moreBtn)

    const passive = getPetPassive(petId)
    const rage = getPetRageSkill(petId)
    const ult = getPetUltimateCard(petId)

    const skillBox = document.createElement('div')
    skillBox.style.display = 'grid'
    skillBox.style.gap = '6px'
    skillBox.style.fontSize = '11px'
    skillBox.style.color = '#d2efff'
    skillBox.innerHTML = `
      <div><strong style="color:#ffe296">Nội tại:</strong> ${passive.name} — ${passive.description}</div>
      <div><strong style="color:#ff9b7d">Nộ (${rage.rage_cost}):</strong> ${rage.name} — ${rage.description}</div>
      <div><strong style="color:#86eaff">Ultimate:</strong> ${
        ult ? `${ult.name} (${ult.cost.mana} Mana) — ${ult.description}` : 'Mở khóa từ Bậc S trở lên'
      }</div>
    `
    wing.append(skillBox)
    if (ult && (ult.board_impact || ult.ultimate_rule)) {
      wing.append(buildMiniBoardGrid(ult.board_impact, true, ult))
    } else if (rage.board_impact) {
      wing.append(buildMiniBoardGrid(rage.board_impact, true))
    }
  }

  private renderLevelWing(
    wing: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    owned: PlayerProfile['owned_pets'][string],
    specs: ReturnType<typeof computePetFullSpecs>,
    busy: boolean,
  ): void {
    const pet = getPet(petId)
    const starRank = owned.star_rank ?? 1
    const lv = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)

    const statGrid = document.createElement('div')
    statGrid.className = 'pk-holo-stat-grid'
    for (const row of specs.rows.slice(0, 4)) {
      const cell = document.createElement('div')
      cell.className = 'pk-holo-stat'
      cell.innerHTML = `<span>${row.label.split(' ')[0]}</span><strong>${row.value.split(' ')[0]}</strong>`
      statGrid.append(cell)
    }
    wing.append(statGrid)

    const expInfo = document.createElement('small')
    expInfo.style.color = '#c7ecff'
    expInfo.textContent = lv
      ? `Kinh nghiệm hiện có: ${owned.exp}/${lv.exp_to_next} · Phí lên cấp: ${lv.beri_to_next} Beri`
      : 'Linh thú đã đạt cấp độ tối đa Lv 30!'
    wing.append(expInfo)

    // Star Awakening 1★ -> 6★
    const reqShards = 15 + starRank * 15
    const reqBeri = 400 * starRank
    const lineShards = profile.pet_shards[pet.evolution_line] ?? 0
    const uniShards = isSPlusRank(pet.rank)
      ? profile.universal_shards_mega ?? 0
      : profile.universal_shards_s ?? 0
    const totalShards = lineShards + uniShards

    const starBox = document.createElement('div')
    starBox.style.padding = '8px'
    starBox.style.borderRadius = '8px'
    starBox.style.background = 'rgba(4, 18, 44, 0.72)'
    starBox.style.border = '1px solid rgba(255, 217, 132, 0.35)'
    starBox.style.display = 'grid'
    starBox.style.gap = '6px'
    starBox.innerHTML = `<strong style="font-size:12px;color:#ffe294">Đột Phá Sao (${'★'.repeat(starRank)}${'☆'.repeat(Math.max(0, 6 - starRank))})</strong>
      <small style="color:#b8e2ff">+7% HP/ATK/DEF mỗi Sao · Mảnh: ${totalShards}/${reqShards} · ${reqBeri} Beri</small>`

    if (starRank < 6) {
      const awBtn = document.createElement('button')
      awBtn.type = 'button'
      awBtn.className = 'pk-cyan-pill'
      awBtn.style.padding = '5px 10px'
      awBtn.style.fontSize = '11px'
      awBtn.dataset.awakenStar = petId
      awBtn.disabled = busy || totalShards < reqShards || profile.beri < reqBeri
      awBtn.textContent = `Đột Phá Lên ${starRank + 1}★`
      awBtn.onclick = () => this.handlers.onAwakenPetStar?.(petId)
      starBox.append(awBtn)
    }
    wing.append(starBox)
  }

  private renderEvolutionWing(
    wing: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    owned: PlayerProfile['owned_pets'][string],
  ): void {
    const pet = getPet(petId)
    const chain = getEvolutionChainForPet(petId)
    const evo = nextEvolutionTarget(petId)

    const note = document.createElement('small')
    note.style.color = '#c4ecff'
    note.textContent = `Chuỗi 3 Dạng (${formatRankBadge(pet.rank)}) · Chung cấp Lv ${owned.level}, bảo toàn EXP, Sao & Cổ Ngữ.`
    wing.append(note)

    if (chain.length > 0) {
      const strip = document.createElement('div')
      strip.style.display = 'grid'
      strip.style.gap = '6px'
      for (const stagePet of chain) {
        const row = document.createElement('div')
        row.style.display = 'flex'
        row.style.alignItems = 'center'
        row.style.gap = '8px'
        row.style.padding = '5px 8px'
        row.style.borderRadius = '8px'
        row.style.background =
          stagePet.id === pet.id ? 'rgba(34, 128, 206, 0.36)' : 'rgba(5, 20, 48, 0.68)'
        row.style.border =
          stagePet.id === pet.id
            ? '1px solid #ffd984'
            : '1px solid rgba(72, 188, 240, 0.25)'
        const sArt = this.handlers.resolvePetAssets?.(stagePet.id)
        const sImg = sArt?.portraitUrl ?? sArt?.spriteUrl
        if (sImg) {
          const img = document.createElement('img')
          img.src = sImg
          img.alt = stagePet.name
          img.style.width = '34px'
          img.style.height = '34px'
          img.style.objectFit = 'contain'
          img.onerror = () => img.remove()
          row.append(img)
        }
        const meta = document.createElement('div')
        meta.style.fontSize = '11px'
        const milestone = stagePet.form === 1 ? 'Dạng 1' : stagePet.form === 2 ? 'Dạng 2 (Lv10)' : 'Dạng 3 (Lv20)'
        meta.innerHTML = `<strong style="display:block;color:#fff4d8">${stagePet.name}</strong>
          <small style="color:#9edaff">${milestone} · HP ${stagePet.max_hp} · ATK ${stagePet.atk}</small>`
        row.append(meta)
        strip.append(row)
      }
      wing.append(strip)
    }

    const reqMsg = document.createElement('small')
    reqMsg.style.color = '#ffe29c'
    reqMsg.textContent = evo
      ? `Mục tiêu: ${evo.target.name} (Yêu cầu Lv ${evo.recipe.min_pet_level} · ${evo.recipe.beri_cost} Beri). Bấm các ô nguyên liệu bên phải để mua nhanh!`
      : `${pet.name} đã đạt Dạng 3 tối thượng!`
    wing.append(reqMsg)
  }

  private renderCardsWing(
    wing: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    owned: PlayerProfile['owned_pets'][string],
    busy: boolean,
  ): void {
    const pet = getPet(petId)
    if (!petHasUltimate(pet.rank)) {
      const locked = document.createElement('div')
      locked.className = 'ultimate-gate-notice'
      locked.dataset.ultimateGateLocked = 'true'
      locked.innerHTML = `<strong>🔒 Mở khóa Ultimate từ Bậc S trở lên</strong>
        <small>${pet.name} thuộc ${formatRankBadge(pet.rank)} (Dạng ${pet.form}), sử dụng Nội Tại + Đánh Thường + Chiêu Ngũ Hành + Kỹ Năng Nộ.</small>`
      wing.append(locked)
      return
    }

    const equippedId = owned.equipped_card_id ?? getPetUltimateCard(petId)?.id ?? null
    const equipped = equippedId ? CATALOG_CARDS_BY_ID.get(equippedId) ?? null : null
    const cardTitle = document.createElement('strong')
    cardTitle.style.color = '#ffe294'
    cardTitle.style.fontSize = '12.5px'
    cardTitle.textContent = `Ultimate: ${equipped ? equipped.name : 'Chưa lắp'}`
    wing.append(cardTitle)
    if (equipped) {
      const desc = document.createElement('small')
      desc.style.color = '#c7ebff'
      desc.textContent = equipped.description
      wing.append(desc)
      if (equipped.board_impact || equipped.ultimate_rule) {
        wing.append(buildMiniBoardGrid(equipped.board_impact, true, equipped))
      }
      if (owned.equipped_card_id && this.handlers.onUnequipCard) {
        const un = document.createElement('button')
        un.type = 'button'
        un.disabled = busy
        un.textContent = 'Tháo Thẻ Ultimate'
        un.onclick = () => this.handlers.onUnequipCard?.(petId)
        wing.append(un)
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
    for (const oc of ownedCards) {
      const meta = CATALOG_CARDS_BY_ID.get(oc.card_id)!
      const b = document.createElement('button')
      b.type = 'button'
      b.className = owned.equipped_card_id === oc.card_id ? 'pk-cyan-pill' : ''
      b.disabled = busy || owned.equipped_card_id === oc.card_id
      b.textContent = `${meta.name} (Lv${oc.level})`
      b.onclick = () => this.handlers.onEquipCard?.(petId, oc.card_id)
      wing.append(b)
    }
  }

  private renderRunesWing(
    wing: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    owned: PlayerProfile['owned_pets'][string],
    busy: boolean,
  ): void {
    const equipped = owned.equipped_runes ?? {}
    const allRunes = Object.values(profile.runes ?? {})

    const autoBtn = document.createElement('button')
    autoBtn.type = 'button'
    autoBtn.className = 'pk-cyan-pill'
    autoBtn.style.padding = '5px 10px'
    autoBtn.style.fontSize = '11px'
    autoBtn.dataset.autoEquipRunes = petId
    autoBtn.disabled = busy || allRunes.length === 0
    autoBtn.textContent = 'Tự Lắp Bộ Cổ Ngữ Mạnh Nhất'
    autoBtn.onclick = () => this.handlers.onAutoEquipRunes?.(petId)
    wing.append(autoBtn)

    const forgeRow = document.createElement('div')
    forgeRow.style.display = 'flex'
    forgeRow.style.gap = '4px'
    const setSelect = document.createElement('select')
    setSelect.style.flex = '1'
    setSelect.style.fontSize = '10.5px'
    for (const [k, info] of Object.entries(RUNE_SET_LABELS)) {
      const opt = document.createElement('option')
      opt.value = k
      opt.textContent = info.name
      opt.selected = k === this.forgeSet
      setSelect.append(opt)
    }
    setSelect.onchange = () => {
      this.forgeSet = setSelect.value as RuneSetKind
    }
    const slotSelect = document.createElement('select')
    slotSelect.style.width = '64px'
    slotSelect.style.fontSize = '10.5px'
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
    forgeRow.append(setSelect, slotSelect)
    wing.append(forgeRow)

    const list = document.createElement('div')
    list.style.display = 'grid'
    list.style.gap = '4px'
    for (let slot = 1; slot <= 6; slot++) {
      const uid = equipped[String(slot)]
      const rune = uid ? profile.runes?.[uid] : null
      const row = document.createElement('div')
      row.className = 'pk-holo-stat'
      if (rune) {
        const lbl = document.createElement('span')
        lbl.textContent = `Ô ${slot} · ${RUNE_SET_LABELS[rune.set].name} +${rune.level} (${RUNE_STAT_LABELS[rune.main_stat]} ${formatRuneStatValue(rune.main_stat, rune.main_value)})`
        const up = document.createElement('button')
        up.type = 'button'
        up.style.padding = '2px 6px'
        up.style.fontSize = '9.5px'
        up.disabled = busy || rune.level >= 15
        up.textContent = rune.level >= 15 ? 'Max' : '+1'
        up.onclick = () => this.handlers.onUpgradeRune?.(rune.uid)
        row.append(lbl, up)
      } else {
        const lbl = document.createElement('span')
        lbl.textContent = `Ô ${slot} · Trống`
        const match = allRunes.find((r) => r.slot === slot)
        row.append(lbl)
        if (match) {
          const eq = document.createElement('button')
          eq.type = 'button'
          eq.style.padding = '2px 6px'
          eq.style.fontSize = '9.5px'
          eq.disabled = busy
          eq.textContent = 'Lắp'
          eq.onclick = () => this.handlers.onEquipRune?.(petId, match.uid)
          row.append(eq)
        }
      }
      list.append(row)
    }
    wing.append(list)
  }
}
