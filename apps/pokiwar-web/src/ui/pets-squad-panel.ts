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
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ff7c94" stroke-width="2.2"><path d="M12 21s-7-4.4-9-9a5.5 5.5 0 0 1 9-5.8A5.5 5.5 0 0 1 21 12c-2 4.6-9 9-9 9z"/></svg>',
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffcf54" stroke-width="2.2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/></svg>',
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#66e4ff" stroke-width="2.2"><path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"/></svg>',
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#5aff9a" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/></svg>',
]

function crystalSvg(color: string, inner: string, shape: 'gem' | 'orb' | 'book' | 'soul' = 'gem'): string {
  if (shape === 'orb') {
    return `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="14" fill="${color}" stroke="#e6fcff" stroke-width="1.6"/>
      <ellipse cx="14" cy="12" rx="4.5" ry="2.5" transform="rotate(-25 14 12)" fill="rgba(255,255,255,0.68)"/>
      <circle cx="18" cy="18" r="7" fill="${inner}" opacity="0.55"/>
    </svg>`
  }
  if (shape === 'book') {
    return `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect x="6" y="5" width="24" height="26" rx="4" fill="${color}" stroke="#fff4b8" stroke-width="1.6"/>
      <path d="M11 12h14M11 18h14M11 24h9" stroke="${inner}" stroke-width="2" stroke-linecap="round"/>
    </svg>`
  }
  if (shape === 'soul') {
    return `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M18 3L29 14L18 33L7 14Z" fill="${color}" stroke="#fff8cc" stroke-width="1.5"/>
      <circle cx="18" cy="15" r="5" fill="${inner}"/>
    </svg>`
  }
  return `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <polygon points="18,3 31,13 26,31 10,31 5,13" fill="${color}" stroke="#e8fcff" stroke-width="1.6"/>
    <polygon points="18,8 25,15 21,26 15,26 11,15" fill="${inner}" opacity="0.72"/>
  </svg>`
}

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
  private podPage = 0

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
    const lvEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
    const evo = nextEvolutionTarget(pet.id)

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-upgrade-chamber'
    wrap.dataset.petInspector = currentPetId
    wrap.dataset.rank = pet.rank
    wrap.dataset.form = String(pet.form)

    // =========================================================================
    // 1. TOP BAR: Mode Tabs + [Tự Xếp Đội] + 2 Classic Talisman [MUA] Strips
    // =========================================================================
    const topBar = document.createElement('div')
    topBar.className = 'pk-upgrade-topbar'

    const leftNav = document.createElement('div')
    leftNav.style.display = 'flex'
    leftNav.style.alignItems = 'center'
    leftNav.style.gap = '8px'

    const segTabs = document.createElement('div')
    segTabs.className = 'pk-seg-tabs'
    const normalizedTab: PetInspectorSubTab =
      this.activeSubTab === 'cards' || this.activeSubTab === 'runes' ? 'overview' : this.activeSubTab
    const tabs: { id: PetInspectorSubTab; label: string }[] = [
      { id: 'level', label: 'Nâng Cấp' },
      { id: 'evolve', label: 'Tiến Hóa' },
      { id: 'overview', label: 'Kỹ Năng & Cổ Ngữ' },
      { id: 'squad', label: 'Đội Hình PvP' },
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
    autoBtn.className = 'pk-btn-cyan'
    autoBtn.style.padding = '5px 11px'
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
    leftNav.append(segTabs, autoBtn)

    // 2 Classic Pokiwar Talisman Quick-Buy Cards (media_1797582054768_d42e602c.jpg top-right)
    const talismanRow = document.createElement('div')
    talismanRow.className = 'pk-talisman-row'
    const talismans = [
      {
        code: 'EXP',
        green: false,
        title: 'Sách Kinh Nghiệm',
        sub: `Đang có: ${profile.exp_books ?? 0} · Tăng cấp nhanh`,
        resourceKey: 'exp_books',
      },
      {
        code: 'ĐÁ',
        green: true,
        title: `Đá Hệ ${ELEMENT_LABELS[pet.element]}`,
        sub: `Đang có: ${profile.element_stones[pet.element]} · Tiến hóa`,
        resourceKey: `element_stones_${pet.element}`,
      },
    ]
    for (const t of talismans) {
      const card = document.createElement('div')
      card.className = 'pk-talisman-card'
      const ic = document.createElement('div')
      ic.className = `pk-talisman-icon ${t.green ? 'is-green' : ''}`
      ic.textContent = t.code
      const meta = document.createElement('div')
      meta.className = 'pk-talisman-meta'
      const strong = document.createElement('strong')
      strong.textContent = t.title
      const sm = document.createElement('small')
      sm.textContent = t.sub
      meta.append(strong, sm)
      const buyBtn = document.createElement('button')
      buyBtn.type = 'button'
      buyBtn.className = 'pk-talisman-buy'
      buyBtn.textContent = 'MUA'
      buyBtn.onclick = () =>
        this.handlers.onOpenMaterialAcquire?.(pet.id, displayName, t.resourceKey, 5, normalizedTab)
      card.append(ic, meta, buyBtn)
      talismanRow.append(card)
    }

    topBar.append(leftNav, talismanRow)
    wrap.append(topBar)

    // =========================================================================
    // 2. MAIN 3-COLUMN REACTOR ROOM
    //    Left Angled Blue Screen | Center Neon-Green Pad + NÂNG CẤP | Right 3 ĐÁ + 4x3 Grid
    // =========================================================================
    const mainRow = document.createElement('div')
    mainRow.className = 'pk-upgrade-main'

    // --- LEFT COLUMN: Holographic Readout Screen + Vàng Trong Túi Box ---
    const leftCol = document.createElement('div')
    leftCol.className = 'pk-upgrade-left'

    const screen = document.createElement('section')
    screen.className = 'pk-holo-screen'

    const screenHead = document.createElement('div')
    screenHead.style.display = 'flex'
    screenHead.style.justifyContent = 'space-between'
    screenHead.style.alignItems = 'center'
    screenHead.style.gap = '6px'
    const petTitle = document.createElement('h3')
    petTitle.textContent = `${displayName} · Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level}`
    const rankPill = document.createElement('span')
    rankPill.className = 'rank-badge'
    rankPill.dataset.rank = pet.rank
    rankPill.textContent = `${petLabel(pet)} · ${'★'.repeat(starRank)}`
    screenHead.append(petTitle, rankPill)
    screen.append(screenHead)

    if (normalizedTab === 'level') {
      this.renderLevelScreen(screen, profile, pet.id, displayName, owned, specs, busy)
    } else if (normalizedTab === 'evolve') {
      this.renderEvolutionScreen(screen, profile, pet.id, displayName, owned, busy)
    } else if (normalizedTab === 'overview') {
      this.renderSkillsAndRunesScreen(screen, profile, pet.id, owned, busy)
    } else {
      this.renderSquadScreen(screen, profile, squads, currentSpec, busy)
    }

    const beriBox = document.createElement('div')
    beriBox.className = 'pk-bag-beri-box'
    const beriLeft = document.createElement('div')
    beriLeft.innerHTML = `<div style="font-size:10.5px;opacity:0.82">Vàng trong túi</div><strong>${profile.beri.toLocaleString('vi-VN')} Beri</strong>`
    const activeBtn = document.createElement('button')
    activeBtn.type = 'button'
    activeBtn.className = currentPetId === activePetId ? 'pk-btn-soft' : 'pk-btn-gold'
    activeBtn.style.padding = '5px 10px'
    activeBtn.style.fontSize = '11px'
    activeBtn.disabled = busy || currentPetId === activePetId
    activeBtn.textContent = currentPetId === activePetId ? 'Đang Xuất Trận' : 'Chọn Xuất Trận'
    activeBtn.onclick = () => this.handlers.onSelectActivePet(pet.id)
    beriBox.append(beriLeft, activeBtn)

    leftCol.append(screen, beriBox)

    // --- CENTER COLUMN: Neon-Green Circular Reactor Platform + Front NÂNG CẤP Button ---
    const reactorCol = document.createElement('div')
    reactorCol.className = 'pk-reactor-col'

    const expPct = lvEntry
      ? Math.min(100, Math.round((owned.exp / Math.max(1, lvEntry.exp_to_next)) * 100))
      : 100
    const rateBadge = document.createElement('div')
    rateBadge.className = 'pk-reactor-rate-badge'
    rateBadge.textContent =
      normalizedTab === 'evolve' && evo
        ? `Tiến hóa Dạng ${evo.target.form} · Yêu cầu Lv.${evo.recipe.min_pet_level}`
        : `Tích lũy EXP: ${expPct}% · Lực chiến ${specs.meritEstimate.toLocaleString('vi-VN')}`

    const reactorStage = document.createElement('div')
    reactorStage.className = 'pk-reactor-stage'
    reactorStage.title = 'Chạm vào Linh Thú để xem động tác chiến đấu'
    const beams = document.createElement('div')
    beams.className = 'pk-reactor-beams'
    const pad = document.createElement('div')
    pad.className = 'pk-reactor-pad'
    reactorStage.append(beams, pad)
    mountLivePetStage(reactorStage, {
      slot: 'sanctuary',
      petId: pet.id,
      assetResolver: this.handlers.assetResolver,
      size: 214,
      facing: 'right',
      fallbackImgUrl: art?.spriteUrl ?? art?.portraitUrl,
      alt: displayName,
      interactive: true,
    })

    const caption = document.createElement('div')
    caption.className = 'pk-reactor-caption'
    caption.textContent = 'Đổi linh thú · Chạm xem chiêu'

    const canRawLv =
      Boolean(lvEntry) &&
      owned.level < CATALOG_PROGRESSION.max_level &&
      owned.exp >= lvEntry!.exp_to_next &&
      profile.beri >= lvEntry!.beri_to_next

    const ctaRow = document.createElement('div')
    ctaRow.className = 'pk-reactor-cta-row'

    const mainBtn = document.createElement('button')
    mainBtn.type = 'button'
    mainBtn.className = 'pk-btn-console'
    mainBtn.dataset.useExpBooks = `${pet.id}:1`
    mainBtn.disabled = busy || owned.level >= CATALOG_PROGRESSION.max_level
    mainBtn.textContent =
      owned.level >= CATALOG_PROGRESSION.max_level ? 'CẤP TỐI ĐA' : 'NÂNG CẤP'
    mainBtn.onclick = () => {
      triggerLivePetStagePose('sanctuary', 'rage_skill')
      if (canRawLv) this.handlers.onLevelUpPet(pet.id)
      else this.handlers.onUseExpBooks?.(pet.id, 1)
    }
    ctaRow.append(mainBtn)

    if (owned.level < CATALOG_PROGRESSION.max_level) {
      const up5 = document.createElement('button')
      up5.type = 'button'
      up5.className = 'pk-btn-cyan'
      up5.style.padding = '9px 12px'
      up5.style.fontSize = '12px'
      up5.dataset.useExpBooks = `${pet.id}:5`
      up5.disabled = busy
      up5.textContent = '+5 Cấp'
      up5.onclick = () => {
        triggerLivePetStagePose('sanctuary', 'rage_skill')
        this.handlers.onUseExpBooks?.(pet.id, 5)
      }
      ctaRow.append(up5)
    }

    reactorCol.append(rateBadge, reactorStage, caption, ctaRow)

    // --- RIGHT COLUMN: 3 Vertical ĐÁ Slots + Chamfered Cyan 4x3 (12-Cell) Glowing Inventory Grid ---
    const rightCol = document.createElement('div')
    rightCol.className = 'pk-upgrade-right'

    const slots3 = document.createElement('div')
    slots3.className = 'pk-stone-slots-3'
    const lineShards = profile.pet_shards[pet.evolution_line] ?? 0
    const stoneHave = profile.element_stones[pet.element]
    const slotItems = [
      {
        label: 'SÁCH',
        val: String(profile.exp_books ?? 0),
        short: (profile.exp_books ?? 0) < 1,
        key: 'exp_books',
        title: 'Sách EXP (bấm mua/gom thêm)',
      },
      {
        label: 'ĐÁ',
        val: String(stoneHave),
        short: Boolean(evo && stoneHave < evo.recipe.element_stones),
        key: `element_stones_${pet.element}`,
        title: `Đá ${ELEMENT_LABELS[pet.element]} (bấm mua/gom thêm)`,
      },
      {
        label: 'LINH',
        val: String(profile.spirit_essence),
        short: Boolean(evo && profile.spirit_essence < evo.recipe.spirit_essence),
        key: 'spirit_essence',
        title: 'Linh Thể tiến hóa (bấm mua/gom thêm)',
      },
    ]
    for (const s of slotItems) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pk-stone-slot ${s.short ? 'is-short' : ''}`
      btn.title = s.title
      btn.innerHTML = `<span>${s.label}</span><strong>${s.val}</strong>`
      btn.onclick = () =>
        this.handlers.onOpenMaterialAcquire?.(pet.id, displayName, s.key, 5, normalizedTab)
      slots3.append(btn)
    }

    const gridFrame = document.createElement('div')
    gridFrame.className = 'pk-material-grid-frame'
    const grid12 = document.createElement('div')
    grid12.className = 'pk-material-grid-12'

    const inventoryCells: {
      title: string
      qty: number
      svg: string
      acquireKey?: string
    }[] = [
      {
        title: 'Đá Kim',
        qty: profile.element_stones.metal,
        svg: crystalSvg('#d6dce8', '#ffffff'),
        acquireKey: 'element_stones_metal',
      },
      {
        title: 'Đá Mộc',
        qty: profile.element_stones.wood,
        svg: crystalSvg('#35d46e', '#c6ffd6'),
        acquireKey: 'element_stones_wood',
      },
      {
        title: 'Đá Thủy',
        qty: profile.element_stones.water,
        svg: crystalSvg('#26b4ff', '#d6f8ff'),
        acquireKey: 'element_stones_water',
      },
      {
        title: 'Đá Hỏa',
        qty: profile.element_stones.fire,
        svg: crystalSvg('#ff5838', '#ffe49e'),
        acquireKey: 'element_stones_fire',
      },
      {
        title: 'Đá Thổ',
        qty: profile.element_stones.earth,
        svg: crystalSvg('#e09a36', '#fff0b8'),
        acquireKey: 'element_stones_earth',
      },
      {
        title: 'Sách EXP',
        qty: profile.exp_books ?? 0,
        svg: crystalSvg('#2686e8', '#fff4b8', 'book'),
        acquireKey: 'exp_books',
      },
      {
        title: 'Linh Thể',
        qty: profile.spirit_essence,
        svg: crystalSvg('#9c54ff', '#f0d8ff', 'soul'),
        acquireKey: 'spirit_essence',
      },
      {
        title: 'Hồn Hộ Vệ',
        qty: profile.guardian_soul,
        svg: crystalSvg('#f5a623', '#fff8d0', 'soul'),
        acquireKey: 'guardian_soul',
      },
      {
        title: `Mảnh ${pet.name}`,
        qty: lineShards,
        svg: crystalSvg('#38e2d8', '#e2fffc', 'soul'),
      },
      {
        title: 'Tinh Cầu C1',
        qty: profile.capture_orbs.tier1,
        svg: crystalSvg('#2ad48e', '#c6ffea', 'orb'),
      },
      {
        title: 'Tinh Cầu C2',
        qty: profile.capture_orbs.tier2,
        svg: crystalSvg('#389eff', '#d8f2ff', 'orb'),
      },
      {
        title: 'Tinh Cầu C3',
        qty: profile.capture_orbs.tier3,
        svg: crystalSvg('#f7b236', '#fff8d4', 'orb'),
      },
    ]

    for (const cell of inventoryCells) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pk-mat-cell ${cell.qty === 0 ? 'is-empty' : ''}`
      btn.title = `${cell.title}: ${cell.qty}`
      btn.innerHTML = `${cell.svg}<span class="pk-mat-qty">${cell.qty}</span>`
      if (cell.acquireKey) {
        btn.onclick = () =>
          this.handlers.onOpenMaterialAcquire?.(pet.id, displayName, cell.acquireKey!, 5, normalizedTab)
      }
      grid12.append(btn)
    }

    gridFrame.append(grid12)
    rightCol.append(slots3, gridFrame)

    mainRow.append(leftCol, reactorCol, rightCol)
    wrap.append(mainRow)

    // =========================================================================
    // 3. BOTTOM CURVED SILVER-AND-ORANGE 6-POD PET CONSOLE BASE
    // =========================================================================
    const pageSize = 6
    const totalPages = Math.max(1, Math.ceil(ownedEntries.length / pageSize))
    if (this.podPage >= totalPages) this.podPage = totalPages - 1
    if (this.podPage < 0) this.podPage = 0
    const slice = ownedEntries.slice(this.podPage * pageSize, (this.podPage + 1) * pageSize)

    const dock = document.createElement('div')
    dock.className = 'pk-console-dock'

    const podsRow = document.createElement('div')
    podsRow.className = 'pk-console-pods-6'
    for (let i = 0; i < pageSize; i++) {
      const entry = slice[i]
      if (entry) {
        const p = getPet(entry.pet_id)
        const pArt = this.handlers.resolvePetAssets?.(p.id)
        const pod = document.createElement('button')
        pod.type = 'button'
        pod.className = `pk-console-pod ${p.id === currentPetId ? 'is-active' : ''}`
        pod.dataset.inspectPet = p.id
        pod.title = `${pArt?.displayName ?? p.name} · Lv.${entry.level}`
        const imgUrl = pArt?.portraitUrl ?? pArt?.spriteUrl
        if (imgUrl) {
          const im = document.createElement('img')
          im.src = imgUrl
          im.alt = p.name
          im.onerror = () => im.remove()
          pod.append(im)
        }
        const lvTag = document.createElement('span')
        lvTag.className = 'pk-console-pod-lv'
        lvTag.textContent = `Lv.${entry.level}`
        pod.append(lvTag)
        pod.onclick = () => {
          this.inspectedPetId = p.id
          this.render(profile, busy)
        }
        podsRow.append(pod)
      } else {
        const emptyPod = document.createElement('div')
        emptyPod.className = 'pk-console-pod is-empty'
        emptyPod.setAttribute('aria-hidden', 'true')
        podsRow.append(emptyPod)
      }
    }
    dock.append(podsRow)

    const pager = document.createElement('div')
    pager.className = 'pk-console-pager'
    const prevBtn = document.createElement('button')
    prevBtn.type = 'button'
    prevBtn.textContent = '‹'
    prevBtn.disabled = this.podPage <= 0
    prevBtn.onclick = () => {
      this.podPage = Math.max(0, this.podPage - 1)
      this.render(profile, busy)
    }
    const pageTxt = document.createElement('span')
    pageTxt.textContent = `${this.podPage + 1}/${totalPages}`
    const nextBtn = document.createElement('button')
    nextBtn.type = 'button'
    nextBtn.textContent = '›'
    nextBtn.disabled = this.podPage >= totalPages - 1
    nextBtn.onclick = () => {
      this.podPage = Math.min(totalPages - 1, this.podPage + 1)
      this.render(profile, busy)
    }
    pager.append(prevBtn, pageTxt, nextBtn)
    dock.append(pager)

    wrap.append(dock)
    this.host.append(wrap)
  }

  private renderLevelScreen(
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

    const statGrid = document.createElement('div')
    statGrid.className = 'pk-stat-grid-4'
    const coreStats = [
      { label: 'Máu', value: String(specs.maxHp), svg: STAT_SVGS[0] },
      { label: 'Công', value: String(specs.atk), svg: STAT_SVGS[1] },
      { label: 'Thủ', value: String(specs.def), svg: STAT_SVGS[2] },
      { label: 'Tốc', value: String(specs.spd), svg: STAT_SVGS[3] },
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

    const lvInfo = document.createElement('div')
    lvInfo.className = 'pk-section-box'
    const p1 = document.createElement('small')
    p1.style.color = '#d6f6ff'
    p1.textContent = lvEntry
      ? `EXP: ${owned.exp}/${lvEntry.exp_to_next} · Phí lên cấp: ${lvEntry.beri_to_next.toLocaleString('vi-VN')} Beri`
      : 'Đã đạt cấp độ tối đa (Lv.30)'
    const p2 = document.createElement('small')
    p2.style.color = '#9eeeff'
    p2.textContent = `Hệ ${ELEMENT_LABELS[pet.element]} · Chọn Đá bên phải hoặc bấm NÂNG CẤP trên bệ.`
    lvInfo.append(p1, p2)
    card.append(lvInfo)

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
    sTitle.style.fontSize = '12px'
    sTitle.style.color = '#ffe676'
    sTitle.textContent = `Đột Phá Sao (${starRank}/6 ★)`
    const sSub = document.createElement('small')
    sSub.style.color = '#b4eeff'
    sSub.textContent = '+7%/sao'
    starHead.append(sTitle, sSub)

    const sCosts = document.createElement('div')
    sCosts.className = 'pk-cost-row'
    sCosts.append(
      this.makeCostChip(`Mảnh: ${totalShards}/${reqShards}`, totalShards < reqShards),
      this.makeCostChip(`Beri: ${reqBeri}`, profile.beri < reqBeri, () =>
        this.handlers.onOpenMaterialAcquire?.(petId, displayName, 'beri', reqBeri, 'level'),
      ),
    )

    starBox.append(starHead, sCosts)
    if (starRank < 6) {
      const awBtn = document.createElement('button')
      awBtn.type = 'button'
      awBtn.className = 'pk-btn-gold'
      awBtn.style.padding = '6px 10px'
      awBtn.style.fontSize = '11.5px'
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

  private renderEvolutionScreen(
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
      nm.style.fontSize = '10.5px'
      nm.style.color = '#ffffff'
      nm.textContent = sArt?.displayName ?? stagePet.name
      const milestone = document.createElement('small')
      milestone.style.fontSize = '9.5px'
      milestone.style.color = '#9eeeff'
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
      header.style.fontSize = '12px'
      header.style.color = '#ffe676'
      header.textContent = `Tiến hóa → ${evo.target.name} (Dạng ${evo.target.form})`

      const costs = document.createElement('div')
      costs.className = 'pk-cost-row'
      costs.append(
        this.makeCostChip(`Lv.${owned.level}/${evo.recipe.min_pet_level}`, owned.level < evo.recipe.min_pet_level),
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
        this.makeCostChip(`Mảnh: ${shardsHave}/${evo.recipe.pet_shards}`, shardsHave < evo.recipe.pet_shards),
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
        this.makeCostChip(`Beri: ${evo.recipe.beri_cost}`, profile.beri < evo.recipe.beri_cost, () =>
          this.handlers.onOpenMaterialAcquire?.(petId, displayName, 'beri', evo.recipe.beri_cost, 'evolve'),
        ),
      )

      const evoBtn = document.createElement('button')
      evoBtn.type = 'button'
      evoBtn.className = 'pk-btn-gold'
      evoBtn.style.padding = '8px 14px'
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
      done.style.fontSize = '12px'
      done.style.color = '#ffe676'
      done.textContent = `${displayName} đã đạt hình thái Dạng 3 tối thượng (${formatRankBadge(pet.rank)}).`
      evoBox.append(done)
    }
    card.append(evoBox)
  }

  private renderSkillsAndRunesScreen(
    card: HTMLElement,
    profile: PlayerProfile,
    petId: string,
    owned: PlayerProfile['owned_pets'][string],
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
      row.style.fontSize = '11px'
      row.style.lineHeight = '1.38'
      const badge = document.createElement('strong')
      badge.style.color = color
      badge.textContent = `${tag}: ${title} — `
      const body = document.createElement('span')
      body.style.color = '#dcf5ff'
      body.textContent = desc
      row.append(badge, body)
      skillBox.append(row)
    }

    addSkillRow('Nội Tại', '#ffe676', passive.name, passive.description)
    addSkillRow(`Nộ (${rage.rage_cost} Nộ · 0 Phá Cờ)`, '#ff9c78', rage.name, rage.description)

    if (petHasUltimate(pet.rank) && ult) {
      addSkillRow(`Ultimate (${ult.cost.mana} MN)`, '#6ef0ff', ult.name, ult.description)
      if (ult.board_impact || ult.ultimate_rule) {
        skillBox.append(buildMiniBoardGrid(ult.board_impact, true, ult))
      }
    } else {
      const gate = document.createElement('small')
      gate.dataset.ultimateGateLocked = 'true'
      gate.style.color = '#9ceeff'
      gate.textContent = 'Tuyệt kỹ Ultimate mở khóa từ Hạng S trở lên.'
      skillBox.append(gate)
    }
    card.append(skillBox)

    // Compact Cổ Ngữ Section
    const runeBox = document.createElement('div')
    runeBox.className = 'pk-section-box'
    const equipped = owned.equipped_runes ?? {}
    const allRunes = Object.values(profile.runes ?? {})

    const runeHead = document.createElement('div')
    runeHead.style.display = 'flex'
    runeHead.style.justifyContent = 'space-between'
    runeHead.style.alignItems = 'center'
    const rTitle = document.createElement('strong')
    rTitle.style.fontSize = '11.5px'
    rTitle.style.color = '#ffffff'
    rTitle.textContent = `Cổ Ngữ (${Object.keys(equipped).length}/6)`

    const runeBtns = document.createElement('div')
    runeBtns.style.display = 'flex'
    runeBtns.style.gap = '5px'

    const autoRuneBtn = document.createElement('button')
    autoRuneBtn.type = 'button'
    autoRuneBtn.className = 'pk-btn-soft'
    autoRuneBtn.style.padding = '3px 8px'
    autoRuneBtn.style.fontSize = '10.5px'
    autoRuneBtn.dataset.autoEquipRunes = petId
    autoRuneBtn.disabled = busy || allRunes.length === 0
    autoRuneBtn.textContent = 'Tự Lắp'
    autoRuneBtn.onclick = () => this.handlers.onAutoEquipRunes?.(petId)

    const forgeBtn = document.createElement('button')
    forgeBtn.type = 'button'
    forgeBtn.className = 'pk-btn-gold'
    forgeBtn.style.padding = '3px 8px'
    forgeBtn.style.fontSize = '10.5px'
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
      cell.style.padding = '4px 7px'
      cell.style.fontSize = '10px'
      if (rune) {
        const lbl = document.createElement('span')
        lbl.textContent = `Ô${slot} ${RUNE_SET_LABELS[rune.set].name}`
        const val = document.createElement('strong')
        val.style.fontSize = '10px'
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
          eq.className = 'pk-btn-cyan'
          eq.style.padding = '1px 6px'
          eq.style.fontSize = '9.5px'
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

  private renderSquadScreen(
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
      b.style.padding = '4px 9px'
      b.style.fontSize = '11px'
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
      btn.style.padding = '4px 8px'
      btn.style.fontSize = '11px'
      btn.textContent = `${inSquad ? '✓ ' : ''}${p.name} (Lv.${owned.level})`
      btn.onclick = () => {
        if (inSquad) {
          squads[currentSpec.key] = selectedIds.filter((id) => id !== p.id)
        } else if (selectedIds.length < currentSpec.max) {
          squads[currentSpec.key] = [...selectedIds, p.id]
        } else {
          squads[currentSpec.key] = [...selectedIds.slice(1), p.id]
        }
        this.dirty = true
        this.render(profile, busy)
      }
      pickRow.append(btn)
    }

    const saveBtn = document.createElement('button')
    saveBtn.type = 'button'
    saveBtn.className = 'pk-btn-gold'
    saveBtn.style.padding = '7px 12px'
    saveBtn.dataset.saveSquads = 'true'
    saveBtn.disabled = busy || !this.dirty
    saveBtn.textContent = this.dirty ? 'Lưu Đội Hình PvP' : 'Đội Hình Đã Lưu'
    saveBtn.onclick = () => {
      this.dirty = false
      this.handlers.onSaveSquads({ ...squads })
    }

    listBox.append(pickRow, saveBtn)
    card.append(listBox)
  }

  private makeCostChip(label: string, isShort: boolean, onClick?: () => void): HTMLElement {
    const el = document.createElement(onClick ? 'button' : 'span')
    if (el instanceof HTMLButtonElement) el.type = 'button'
    el.className = `pk-cost-chip ${isShort ? 'is-short' : ''}`
    el.textContent = label
    if (onClick) el.onclick = onClick
    return el
  }
}
