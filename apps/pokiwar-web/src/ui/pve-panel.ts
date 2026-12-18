import type {
  AssetManifestResolver,
  ResolvedArenaAssets,
  ResolvedCardAssets,
  ResolvedPetAssets,
} from '../assets/manifest-resolver'
import { shouldFlipPetArt } from '../combat/bespoke-registry'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_REGIONS,
  ELEMENT_LABELS,
  formatRankShort,
  getDefaultStarterPetId,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  getStagesForRegion,
  petHasUltimate,
  petLabel,
} from '../combat/catalog'
import {
  computePetFullSpecs,
  computeStageRecommendedMerit,
  resolveStageBossTraitVi,
} from '../combat/pet-specs'
import { isStageUnlocked, type PlayerProfile } from '../progression/adapter'
import { formatMatchupBadge } from './element-matchup'
import { mountLivePetStage } from './live-pet-stage'

export interface PvePanelHandlers {
  onStartStage(stageId: string): void
  onSweepStage?(stageId: string, count: 1 | 3): void
  onSelectActivePet(petId: string): void
  onOpenPetsTab?(): void
  onOpenCardsTab?(): void
  onOpenCoopTab?(): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
  resolveArenaAssets?(regionId: string): ResolvedArenaAssets
  resolveCardAssets?(cardId: string, petId?: string): ResolvedCardAssets
  assetResolver?: AssetManifestResolver
}

const ISLAND_ART_SVGS: Record<number, string> = {
  1: `<svg viewBox="0 0 88 52" class="pk-island-svg" aria-hidden="true">
    <defs><linearGradient id="isl1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#87f7c4"/><stop offset="100%" stop-color="#198769"/></linearGradient></defs>
    <path d="M12 28 Q44 16 76 28 L66 44 Q44 52 22 44 Z" fill="#5e432b" stroke="#ffd885" stroke-width="1.4"/>
    <ellipse cx="44" cy="27" rx="33" ry="10" fill="url(#isl1)" stroke="#d9ffef" stroke-width="1.4"/>
    <polygon points="34,24 41,7 48,24" fill="#68ecff" stroke="#ffffff" stroke-width="1.2"/>
    <polygon points="48,26 55,13 61,26" fill="#a88cff" stroke="#ffffff" stroke-width="1.1"/>
    <circle cx="26" cy="22" r="5" fill="#46c978"/>
  </svg>`,
  2: `<svg viewBox="0 0 88 52" class="pk-island-svg" aria-hidden="true">
    <defs><linearGradient id="isl2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b8f4ff"/><stop offset="100%" stop-color="#2c84d6"/></linearGradient></defs>
    <path d="M10 29 Q44 17 78 29 L64 46 Q44 52 24 46 Z" fill="#2c4b75" stroke="#8ceeff" stroke-width="1.4"/>
    <ellipse cx="44" cy="28" rx="34" ry="10" fill="url(#isl2)" stroke="#e6fbff" stroke-width="1.4"/>
    <polygon points="28,26 39,5 49,26" fill="#8ff3ff" stroke="#ffffff" stroke-width="1.2"/>
    <polygon points="46,27 56,11 65,27" fill="#58b9ff" stroke="#e4fbff" stroke-width="1.1"/>
  </svg>`,
  3: `<svg viewBox="0 0 88 52" class="pk-island-svg" aria-hidden="true">
    <defs><linearGradient id="isl3" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffe89c"/><stop offset="100%" stop-color="#d4841c"/></linearGradient></defs>
    <path d="M12 29 Q44 18 76 29 L62 47 Q44 52 26 47 Z" fill="#4e3d6b" stroke="#ffe18a" stroke-width="1.4"/>
    <ellipse cx="44" cy="28" rx="33" ry="10" fill="url(#isl3)" stroke="#fff6d4" stroke-width="1.4"/>
    <path d="M32 25 L44 6 L56 25 Z" fill="#ffbe47" stroke="#fff7d4" stroke-width="1.3"/>
    <circle cx="44" cy="14" r="5" fill="#fff5b8"/>
  </svg>`,
  4: `<svg viewBox="0 0 88 52" class="pk-island-svg" aria-hidden="true">
    <defs><linearGradient id="isl4" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#a6ff96"/><stop offset="100%" stop-color="#1e824c"/></linearGradient></defs>
    <path d="M11 29 Q44 17 77 29 L64 46 Q44 52 24 46 Z" fill="#463626" stroke="#9cf59b" stroke-width="1.4"/>
    <ellipse cx="44" cy="28" rx="34" ry="10" fill="url(#isl4)" stroke="#e4ffd9" stroke-width="1.4"/>
    <rect x="41" y="14" width="6" height="14" rx="2" fill="#7d4f28"/>
    <circle cx="44" cy="12" r="10" fill="#5ee882" stroke="#e4ffd9" stroke-width="1.2"/>
    <circle cx="33" cy="17" r="6" fill="#3cd170"/>
    <circle cx="55" cy="17" r="6" fill="#3cd170"/>
  </svg>`,
  5: `<svg viewBox="0 0 88 52" class="pk-island-svg" aria-hidden="true">
    <defs><linearGradient id="isl5" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff9978"/><stop offset="100%" stop-color="#7c1e38"/></linearGradient></defs>
    <path d="M10 29 Q44 17 78 29 L65 46 Q44 52 23 46 Z" fill="#2c1736" stroke="#ff917a" stroke-width="1.4"/>
    <ellipse cx="44" cy="28" rx="34" ry="10" fill="url(#isl5)" stroke="#ffd2ba" stroke-width="1.4"/>
    <path d="M28 27 L41 6 L47 6 L60 27 Z" fill="#4f1c2e" stroke="#ff8261" stroke-width="1.3"/>
    <circle cx="44" cy="8" r="4.5" fill="#ffdf73"/>
  </svg>`,
}

export class PvePanel {
  private activeRegionId: string = CATALOG_REGIONS[0]?.id ?? 'region_1'
  private selectedStageId: string | null = null
  private viewMode: 'vs_room' | 'island_map' = 'vs_room'
  private profile: PlayerProfile | null = null
  private busy = false
  private activeStageId: string | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PvePanelHandlers,
  ) {}

  getActiveRegionId(): string {
    return this.activeRegionId
  }

  private name(id: string): string {
    return this.handlers.resolvePetAssets?.(id).displayName ?? getPet(id).name
  }

  render(profile: PlayerProfile, busy: boolean, activeStageId: string | null): void {
    this.profile = profile
    this.busy = busy
    this.activeStageId = activeStageId

    const ownedList = Object.values(profile.owned_pets)
    const activePetId = profile.active_pet_id ?? ownedList[0]?.pet_id ?? getDefaultStarterPetId()
    const activeOwned = profile.owned_pets[activePetId] ?? {
      pet_id: activePetId,
      level: 1,
      exp: 0,
      equipped_card_id: null,
      star_rank: 1,
      equipped_runes: {},
    }
    const activePet = getPet(activePetId)
    const activeSpecs = computePetFullSpecs(activePet, activeOwned.level, activeOwned.star_rank ?? 1)
    const activeRegion = CATALOG_REGIONS.find((r) => r.id === this.activeRegionId) ?? CATALOG_REGIONS[0]
    const stages = getStagesForRegion(this.activeRegionId)

    if (!this.selectedStageId || !stages.some((s) => s.id === this.selectedStageId)) {
      const firstFrontier =
        stages.find((s) => isStageUnlocked(profile, s) && !profile.stage_progress[s.id]?.milestone_claimed) ??
        stages.find((s) => isStageUnlocked(profile, s)) ??
        stages[0]
      this.selectedStageId = firstFrontier?.id ?? null
    }
    const selectedStage = stages.find((s) => s.id === this.selectedStageId) ?? stages[0]

    this.host.innerHTML = ''
    const regionBg = this.handlers.resolveArenaAssets?.(this.activeRegionId)?.backdropUrl
    const hubEl =
      typeof this.host.closest === 'function' ? (this.host.closest('.hub-mount') as HTMLElement | null) : null
    if (hubEl && regionBg) {
      hubEl.style.backgroundImage = `url("${regionBg}")`
    }

    const wrap = document.createElement('div')
    wrap.className = `pk-adventure-stage ${this.viewMode === 'island_map' ? 'is-map-view' : ''}`

    // 1. Scenic Floating-Island World Map Bar (5 Illustrated Fantasy Islands + Chiến Tích gate)
    const regionBar = document.createElement('div')
    regionBar.className = 'pve-regions pk-sky-islands'
    for (const region of CATALOG_REGIONS) {
      const rStages = getStagesForRegion(region.id)
      const clearedCount = rStages.filter((s) => profile.stage_progress[s.id]?.milestone_claimed).length
      const firstStageMerit = rStages[0] ? computeStageRecommendedMerit(rStages[0]) : 1500
      const isSelected = this.activeRegionId === region.id
      const regionUnlocked = rStages.some((s) => isStageUnlocked(profile, s))

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pk-island-card ${isSelected ? 'is-selected' : ''} ${!regionUnlocked ? 'is-locked' : ''}`
      btn.dataset.regionId = region.id
      btn.dataset.rank = region.recommended_rank
      btn.setAttribute('aria-pressed', String(isSelected))

      const artBox = document.createElement('div')
      artBox.className = 'pk-island-art'
      artBox.innerHTML = ISLAND_ART_SVGS[region.order] ?? ISLAND_ART_SVGS[1]

      const rankChip = document.createElement('span')
      rankChip.className = 'pk-island-rank'
      rankChip.textContent = formatRankShort(region.recommended_rank)
      artBox.append(rankChip)

      const info = document.createElement('div')
      info.className = 'pk-island-meta'
      const title = document.createElement('strong')
      title.textContent = region.name
      const sub = document.createElement('span')
      sub.className = `pk-merit-tag ${activeSpecs.meritEstimate >= firstStageMerit ? 'is-ready' : 'is-warn'}`
      sub.textContent = `⚔ ${firstStageMerit.toLocaleString('vi-VN')} · ★ ${clearedCount}/${rStages.length}`
      info.append(title, sub)

      btn.append(artBox, info)
      btn.onclick = () => {
        this.activeRegionId = region.id
        this.selectedStageId = null
        if (this.profile) this.render(this.profile, this.busy, this.activeStageId)
      }
      regionBar.append(btn)
    }
    wrap.append(regionBar)

    // 2. Scenic Island Boss Trail (6 Monster/Boss Totem Pedestals + Chiến Tích badge + Capture Orbs)
    const mapScene = document.createElement('section')
    mapScene.className = `pk-island-map-scene ${this.viewMode === 'island_map' ? 'is-expanded' : 'is-compact'}`
    mapScene.dataset.islandMap = this.activeRegionId

    const pins = document.createElement('div')
    pins.className = 'pk-stage-pins pk-boss-trail'
    pins.innerHTML =
      '<svg class="pk-trail-svg" viewBox="0 0 900 110" preserveAspectRatio="none" aria-hidden="true"><path d="M 55 58 C 165 18, 255 96, 365 54 C 475 16, 575 94, 685 52 C 745 30, 800 44, 845 54" fill="none" stroke="rgba(122,240,255,0.78)" stroke-width="4" stroke-dasharray="8 7" stroke-linecap="round"/></svg>'

    for (const stage of stages) {
      const unlocked = isStageUnlocked(profile, stage)
      const prog = profile.stage_progress[stage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(stage.enemy_pet_id)
      const isSelected = selectedStage?.id === stage.id
      const reqMerit = computeStageRecommendedMerit(stage)
      const underMerit = activeSpecs.meritEstimate < reqMerit

      const pin = document.createElement('div')
      pin.className = `pk-stage-pin pk-boss-node ${isSelected ? 'is-selected' : ''} ${stage.stage_kind === 'boss' ? 'is-boss' : ''} ${!unlocked ? 'is-locked' : ''} ${prog.milestone_claimed ? 'is-cleared' : ''}`
      pin.dataset.stageNode = stage.id
      pin.onclick = () => {
        this.selectedStageId = stage.id
        this.viewMode = 'vs_room'
        this.render(profile, busy, activeStageId)
      }

      const circle = document.createElement('button')
      circle.type = 'button'
      circle.className = 'pk-stage-pin-circle'
      circle.title = unlocked
        ? `${this.name(enemy.id)} · Yêu cầu ${reqMerit.toLocaleString('vi-VN')} Chiến Tích · ${prog.wins}/${stage.required_wins} thắng`
        : `${stage.name} · Chưa mở khóa`
      const eArt = this.handlers.resolvePetAssets?.(enemy.id)
      const eImg = eArt?.spriteUrl ?? eArt?.portraitUrl
      if (eImg) {
        const img = document.createElement('img')
        img.src = eImg
        img.alt = enemy.name
        if (shouldFlipPetArt(enemy.id, 'left', enemy.native_facing)) {
          img.className = 'is-flipped'
        }
        img.onerror = () => img.remove()
        circle.append(img)
      }

      if (stage.stage_kind === 'boss') {
        const crown = document.createElement('span')
        crown.className = 'pk-pin-badge is-boss'
        crown.textContent = '♛'
        pin.append(crown)
      } else if (prog.milestone_claimed) {
        const star = document.createElement('span')
        star.className = 'pk-pin-badge is-star'
        star.textContent = '★'
        pin.append(star)
      }

      const lbl = document.createElement('span')
      lbl.className = 'pk-stage-pin-label'
      lbl.textContent = stage.stage_kind === 'boss' ? `BOSS · ${this.name(enemy.id)}` : `Ải ${stage.order} · ${this.name(enemy.id)}`

      const meritPill = document.createElement('span')
      meritPill.className = `pk-node-merit ${underMerit ? 'is-warn' : 'is-ready'}`
      meritPill.textContent = `⚔ ${reqMerit.toLocaleString('vi-VN')} · ${prog.wins}/${stage.required_wins}`

      pin.append(circle, lbl, meritPill)
      pins.append(pin)
    }
    mapScene.append(pins)

    // In expanded Island Map mode, add a prominent floating button to open the selected Boss VS room
    if (this.viewMode === 'island_map' && selectedStage) {
      const enemy = getPet(selectedStage.enemy_pet_id)
      const reqMerit = computeStageRecommendedMerit(selectedStage)
      const mapBar = document.createElement('div')
      mapBar.className = 'pk-map-footer-bar'

      const summary = document.createElement('div')
      summary.className = 'pk-map-footer-info'
      const sTitle = document.createElement('strong')
      sTitle.textContent = `${activeRegion?.name ?? 'Đảo Bay'} — ${this.name(enemy.id)} (Lv.${selectedStage.enemy_level})`
      const sMerit = document.createElement('span')
      sMerit.className = `pk-merit-tag ${activeSpecs.meritEstimate >= reqMerit ? 'is-ready' : 'is-warn'}`
      sMerit.textContent = `⚔ Chiến Tích: ${activeSpecs.meritEstimate.toLocaleString('vi-VN')} / ${reqMerit.toLocaleString('vi-VN')} · ${resolveStageBossTraitVi(selectedStage)}`
      summary.append(sTitle, sMerit)

      const openVsBtn = document.createElement('button')
      openVsBtn.type = 'button'
      openVsBtn.className = 'pk-btn-battle'
      openVsBtn.dataset.openVsRoom = selectedStage.id
      openVsBtn.textContent = 'Mở Phòng Chiến Đấu'
      openVsBtn.onclick = () => {
        this.viewMode = 'vs_room'
        this.render(profile, busy, activeStageId)
      }

      // Keep [data-start-stage] immediately reachable even if expanded
      const quickStartBtn = document.createElement('button')
      quickStartBtn.type = 'button'
      quickStartBtn.className = 'pk-btn-cyan'
      quickStartBtn.dataset.startStage = selectedStage.id
      quickStartBtn.disabled = busy || !isStageUnlocked(profile, selectedStage)
      quickStartBtn.textContent = 'Vào trận ngay'
      quickStartBtn.onclick = () => this.handlers.onStartStage(selectedStage.id)

      mapBar.append(summary, openVsBtn, quickStartBtn)
      mapScene.append(mapBar)
    }
    wrap.append(mapScene)

    // 3. Original Pokiwar "Phòng Chiến Đấu · VS" Cyan Cosmic Room (media_1797581939490_f7697db9.jpg)
    if (this.viewMode === 'vs_room' && selectedStage) {
      const unlocked = isStageUnlocked(profile, selectedStage)
      const prog = profile.stage_progress[selectedStage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(selectedStage.enemy_pet_id)
      const milestonePet = getPet(selectedStage.milestone_pet_id)
      const matchup = formatMatchupBadge(activePet.element, enemy.element)
      const rw = selectedStage.per_win_rewards
      const reqMerit = computeStageRecommendedMerit(selectedStage)
      const underMerit = activeSpecs.meritEstimate < reqMerit
      const bossTrait = resolveStageBossTraitVi(selectedStage)

      const room = document.createElement('section')
      room.className = 'pk-room-window'
      room.dataset.rank = enemy.rank

      // Top Chamfered Room Header Bar
      const header = document.createElement('div')
      header.className = 'pk-room-header'

      const titleEl = document.createElement('div')
      titleEl.className = 'pk-room-title'
      titleEl.textContent = `Phòng chiến đấu · ${this.name(enemy.id)}`

      const metaRow = document.createElement('div')
      metaRow.className = 'pk-room-meta'
      const lvSpan = document.createElement('span')
      lvSpan.textContent = `Cấp độ ${selectedStage.enemy_level}`
      const meritSpan = document.createElement('span')
      meritSpan.className = `pk-merit-tag ${underMerit ? 'is-warn' : 'is-ready'}`
      meritSpan.textContent = underMerit
        ? `⚔ Yêu cầu ${reqMerit.toLocaleString('vi-VN')} (Áp chế)`
        : `⚔ Chiến tích ${reqMerit.toLocaleString('vi-VN')} ✓`
      const publishBtn = document.createElement('button')
      publishBtn.type = 'button'
      publishBtn.className = 'pk-btn-cyan'
      publishBtn.style.padding = '3px 10px'
      publishBtn.style.fontSize = '11px'
      publishBtn.textContent = 'Đăng phòng'
      publishBtn.onclick = () => this.handlers.onOpenCoopTab?.()
      metaRow.append(lvSpan, meritSpan, publishBtn)

      const rightHeader = document.createElement('div')
      rightHeader.style.display = 'flex'
      rightHeader.style.alignItems = 'center'
      rightHeader.style.gap = '8px'

      const regionTag = document.createElement('span')
      regionTag.className = 'pk-room-region-tag'
      regionTag.textContent = activeRegion?.name ?? 'Đảo Ngũ Hành'

      const mapToggleBtn = document.createElement('button')
      mapToggleBtn.type = 'button'
      mapToggleBtn.className = 'pk-room-close-btn'
      mapToggleBtn.dataset.toggleIslandMap = 'true'
      mapToggleBtn.title = 'Xem Bản Đồ Boss Toàn Đảo'
      mapToggleBtn.textContent = '✕ Bản đồ'
      mapToggleBtn.onclick = () => {
        this.viewMode = 'island_map'
        this.render(profile, busy, activeStageId)
      }
      rightHeader.append(regionTag, mapToggleBtn)

      header.append(titleEl, metaRow, rightHeader)
      room.append(header)

      // Main Stage Row: [Mời bạn] [Mời bạn] [Chủ phòng · Pet Chiến] [VS] [Boss Thruster Pedestal]
      const stageRow = document.createElement('div')
      stageRow.className = 'pk-room-stage'

      for (let i = 0; i < 2; i++) {
        const invite = document.createElement('button')
        invite.type = 'button'
        invite.className = 'pk-invite-pod'
        invite.title = 'Mời bạn cùng săn Boss Co-op'
        const plus = document.createElement('div')
        plus.className = 'pk-invite-plus'
        plus.textContent = '+'
        const lbl = document.createElement('span')
        lbl.textContent = 'Mời bạn'
        invite.append(plus, lbl)
        invite.onclick = () => this.handlers.onOpenCoopTab?.()
        stageRow.append(invite)
      }

      // Host Pod (Chủ phòng · Pet Chiến)
      const hostPod = document.createElement('div')
      hostPod.className = 'pk-host-pod'

      const hostHead = document.createElement('div')
      hostHead.className = 'pk-host-head'
      const hostLbl = document.createElement('span')
      hostLbl.innerHTML = `Chủ phòng · <strong>Lv.${activeOwned.level}</strong>`
      hostHead.append(hostLbl)

      if (ownedList.length > 1) {
        const petSelect = document.createElement('select')
        petSelect.disabled = busy
        petSelect.style.padding = '2px 6px'
        petSelect.style.fontSize = '10.5px'
        petSelect.style.maxWidth = '92px'
        for (const owned of ownedList) {
          const p = getPet(owned.pet_id)
          const opt = document.createElement('option')
          opt.value = p.id
          opt.textContent = `${p.name} (Lv.${owned.level})`
          if (p.id === activePetId) opt.selected = true
          petSelect.append(opt)
        }
        petSelect.onchange = () => this.handlers.onSelectActivePet(petSelect.value)
        hostHead.append(petSelect)
      } else if (this.handlers.onOpenPetsTab) {
        const swapBtn = document.createElement('button')
        swapBtn.type = 'button'
        swapBtn.className = 'pk-btn-soft'
        swapBtn.style.padding = '2px 7px'
        swapBtn.style.fontSize = '10px'
        swapBtn.textContent = 'Đổi Pet'
        swapBtn.onclick = () => this.handlers.onOpenPetsTab?.()
        hostHead.append(swapBtn)
      }

      const hostStage = document.createElement('div')
      hostStage.className = 'pk-host-stage'
      const playerArt = this.handlers.resolvePetAssets?.(activePetId)
      mountLivePetStage(hostStage, {
        slot: 'pve-player',
        petId: activePetId,
        assetResolver: this.handlers.assetResolver,
        size: 148,
        facing: 'right',
        fallbackImgUrl: playerArt?.spriteUrl ?? playerArt?.portraitUrl,
        alt: activePet.name,
        interactive: true,
      })

      const hostPower = document.createElement('div')
      hostPower.className = 'pk-host-power'
      hostPower.textContent = `⚔ ${activeSpecs.meritEstimate.toLocaleString('vi-VN')}`

      const hostPlaque = document.createElement('div')
      hostPlaque.className = 'pk-host-plaque'
      hostPlaque.textContent = `Pet Chiến · ${this.name(activePetId)}`

      hostPod.append(hostHead, hostStage, hostPower, hostPlaque)
      stageRow.append(hostPod)

      // Center VS + Matchup
      const vsMid = document.createElement('div')
      vsMid.className = 'pk-vs-mid'
      const vsEl = document.createElement('div')
      vsEl.className = 'pk-vs-text'
      vsEl.textContent = 'VS'
      const matchupPill = document.createElement('span')
      matchupPill.className = `matchup-pill is-${matchup.kind}`
      matchupPill.style.fontSize = '10px'
      matchupPill.style.padding = '2px 7px'
      matchupPill.textContent = matchup.kind === 'advantage' ? '+25% Khắc' : matchup.kind === 'disadvantage' ? '-15% Bị Khắc' : 'Cân bằng'
      matchupPill.title = matchup.label
      vsMid.append(vsEl, matchupPill)
      stageRow.append(vsMid)

      // Right Boss / Enemy Blue Thruster Pedestal
      const bossCol = document.createElement('div')
      bossCol.className = 'pk-boss-col'

      const bossBanner = document.createElement('div')
      bossBanner.className = 'pk-boss-name-banner'
      bossBanner.textContent = `${this.name(enemy.id)} · ${bossTrait}`

      const thrusterStage = document.createElement('div')
      thrusterStage.className = 'pk-thruster-stage'
      const beams = document.createElement('div')
      beams.className = 'pk-thruster-beams'
      const ring = document.createElement('div')
      ring.className = 'pk-thruster-ring'
      thrusterStage.append(beams, ring)
      const enemyArt = this.handlers.resolvePetAssets?.(enemy.id)
      mountLivePetStage(thrusterStage, {
        slot: 'pve-enemy',
        petId: enemy.id,
        assetResolver: this.handlers.assetResolver,
        size: 158,
        facing: 'left',
        fallbackImgUrl: enemyArt?.spriteUrl ?? enemyArt?.portraitUrl,
        alt: enemy.name,
        interactive: true,
      })

      const bossMeta = document.createElement('div')
      bossMeta.className = 'pk-boss-meta-line'
      bossMeta.textContent = `${petLabel(enemy)} (${ELEMENT_LABELS[enemy.element]}) · ⚔ ${reqMerit.toLocaleString('vi-VN')} · +${rw.beri} Vàng`

      const capPill = document.createElement('div')
      capPill.className = 'pk-capture-pill'
      capPill.textContent = prog.milestone_claimed
        ? `★ Đã thu phục ${this.name(milestonePet.id)} (${prog.wins}/${selectedStage.required_wins})`
        : `Thu phục ${this.name(milestonePet.id)} · ${prog.wins}/${selectedStage.required_wins} trận thắng`

      bossCol.append(bossBanner, thrusterStage, bossMeta, capPill)
      stageRow.append(bossCol)
      room.append(stageRow)

      // Bottom Tactical Deck Bar: [6 Vertical Card Slots + CHỌN THẺ] | [Pet hợp thể + CHỌN PET] | [Năng lượng + Vào trận]
      const bottomBar = document.createElement('div')
      bottomBar.className = 'pk-room-bottom-bar'

      const cardGroup = document.createElement('div')
      cardGroup.className = 'pk-room-slot-group'
      const cards6 = document.createElement('div')
      cards6.className = 'pk-room-cards-6'

      const passive = getPetPassive(activePetId)
      const rage = getPetRageSkill(activePetId)
      const ultId = activeOwned.equipped_card_id ?? (petHasUltimate(activePet.rank) ? getPetUltimateCard(activePetId)?.id ?? null : null)
      const ultCard = ultId ? CATALOG_CARDS_BY_ID.get(ultId) ?? null : null

      const slotDefs: { filled: boolean; label: string; img?: string; title: string }[] = [
        {
          filled: true,
          label: 'Nội tại',
          img: playerArt?.portraitUrl ?? playerArt?.spriteUrl,
          title: `Nội tại · ${passive.name}: ${passive.description}`,
        },
        {
          filled: true,
          label: `${rage.rage_cost} Nộ`,
          img: playerArt?.skillArt ?? playerArt?.portraitUrl,
          title: `Đánh Nộ · ${rage.name}: ${rage.description}`,
        },
        ultCard
          ? {
              filled: true,
              label: `${ultCard.cost.mana} MN`,
              img: this.handlers.resolveCardAssets?.(ultCard.id, activePetId)?.iconUrl ?? playerArt?.skillArt,
              title: `Ultimate · ${ultCard.name}: ${ultCard.description}`,
            }
          : { filled: false, label: '+', title: 'Lắp thẻ Ultimate (mở từ Hạng S)' },
        { filled: false, label: '+', title: 'Ô Thẻ Hỗ Trợ' },
        { filled: false, label: '+', title: 'Ô Thẻ Hỗ Trợ' },
        { filled: false, label: '+', title: 'Ô Thẻ Hỗ Trợ' },
      ]

      for (const sd of slotDefs) {
        const slot = document.createElement('button')
        slot.type = 'button'
        slot.className = `pk-room-card-slot ${sd.filled ? 'is-filled' : ''}`
        slot.title = sd.title
        if (sd.filled && sd.img) {
          const im = document.createElement('img')
          im.src = sd.img
          im.alt = sd.label
          im.onerror = () => im.remove()
          const tag = document.createElement('small')
          tag.textContent = sd.label
          slot.append(im, tag)
        } else if (sd.filled) {
          const tag = document.createElement('small')
          tag.textContent = sd.label
          slot.append(tag)
        } else {
          slot.textContent = '+'
        }
        slot.onclick = () => this.handlers.onOpenCardsTab?.()
        cards6.append(slot)
      }

      const pickCardsBtn = document.createElement('button')
      pickCardsBtn.type = 'button'
      pickCardsBtn.className = 'pk-btn-cyan'
      pickCardsBtn.style.padding = '4px 18px'
      pickCardsBtn.style.fontSize = '11px'
      pickCardsBtn.textContent = 'CHỌN THẺ'
      pickCardsBtn.onclick = () => this.handlers.onOpenCardsTab?.()
      cardGroup.append(cards6, pickCardsBtn)

      // Support / Fusion Pet Group
      const petGroup = document.createElement('div')
      petGroup.className = 'pk-room-slot-group'
      const supportEntry = ownedList.find((o) => o.pet_id !== activePetId) ?? null
      const fusionSlot = document.createElement('button')
      fusionSlot.type = 'button'
      fusionSlot.className = 'pk-room-fusion-slot'
      if (supportEntry) {
        const sArt = this.handlers.resolvePetAssets?.(supportEntry.pet_id)
        const sImg = sArt?.portraitUrl ?? sArt?.spriteUrl
        if (sImg) {
          const im = document.createElement('img')
          im.src = sImg
          im.alt = this.name(supportEntry.pet_id)
          im.onerror = () => im.remove()
          fusionSlot.append(im)
        }
        const sp = document.createElement('span')
        sp.textContent = this.name(supportEntry.pet_id)
        fusionSlot.append(sp)
      } else {
        fusionSlot.innerHTML = '<strong style="font-size:16px;color:#ffe46e">+</strong><span>Pet hợp thể</span>'
      }
      fusionSlot.onclick = () => this.handlers.onOpenPetsTab?.()

      const pickPetBtn = document.createElement('button')
      pickPetBtn.type = 'button'
      pickPetBtn.className = 'pk-btn-cyan'
      pickPetBtn.style.padding = '4px 16px'
      pickPetBtn.style.fontSize = '11px'
      pickPetBtn.textContent = 'CHỌN PET'
      pickPetBtn.onclick = () => this.handlers.onOpenPetsTab?.()
      petGroup.append(fusionSlot, pickPetBtn)

      // Energy + Crimson [Vào trận] CTA
      const ctaCol = document.createElement('div')
      ctaCol.className = 'pk-room-cta-col'

      const energyLine = document.createElement('div')
      energyLine.className = 'pk-room-energy'
      energyLine.textContent = `Năng lượng 80/80 · +${rw.element_stones.amount} Đá ${ELEMENT_LABELS[rw.element_stones.element]}/trận`

      const ctaRow = document.createElement('div')
      ctaRow.className = 'pk-room-cta-row'

      if (unlocked && prog.wins >= 1 && this.handlers.onSweepStage) {
        const s1 = document.createElement('button')
        s1.type = 'button'
        s1.className = 'pk-btn-cyan'
        s1.style.padding = '10px 14px'
        s1.style.fontSize = '12px'
        s1.dataset.sweepStage = `${selectedStage.id}:1`
        s1.disabled = busy
        s1.textContent = 'Càn quét'
        s1.onclick = () => this.handlers.onSweepStage?.(selectedStage.id, 1)
        ctaRow.append(s1)
      }

      const startBtn = document.createElement('button')
      startBtn.type = 'button'
      startBtn.className = unlocked ? 'pk-btn-battle' : 'pk-btn-soft'
      startBtn.dataset.startStage = selectedStage.id
      startBtn.disabled = busy || !unlocked
      startBtn.textContent = !unlocked
        ? 'Chưa mở khóa'
        : activeStageId === selectedStage.id
          ? 'Đang chiến đấu'
          : 'Vào trận'
      startBtn.onclick = () => this.handlers.onStartStage(selectedStage.id)
      ctaRow.append(startBtn)

      ctaCol.append(energyLine, ctaRow)
      bottomBar.append(cardGroup, petGroup, ctaCol)
      room.append(bottomBar)

      wrap.append(room)
    }

    this.host.append(wrap)
  }
}
