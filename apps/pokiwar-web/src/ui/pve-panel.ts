import type {
  AssetManifestResolver,
  ResolvedArenaAssets,
  ResolvedCardAssets,
  ResolvedPetAssets,
} from '../assets/manifest-resolver'
import {
  CATALOG_REGIONS,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
  getPet,
  getStagesForRegion,
  petLabel,
} from '../combat/catalog'
import { computePetFullSpecs } from '../combat/pet-specs'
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

export class PvePanel {
  private activeRegionId: string = CATALOG_REGIONS[0]?.id ?? 'region_1'
  private selectedStageId: string | null = null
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
    const hubEl = typeof this.host.closest === 'function' ? (this.host.closest('.hub-mount') as HTMLElement | null) : null
    if (hubEl && regionBg) {
      hubEl.style.backgroundImage = `url("${regionBg}")`
    }
    const wrap = document.createElement('div')
    wrap.className = 'pk-adventure-stage'

    // 1. Clean 5-Island Pills (no verbose rank parenthetical clutter)
    const regionBar = document.createElement('div')
    regionBar.className = 'pve-regions'
    for (const region of CATALOG_REGIONS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.regionId = region.id
      btn.dataset.rank = region.recommended_rank
      btn.setAttribute('aria-pressed', String(this.activeRegionId === region.id))
      btn.textContent = `${region.order}. ${region.name}`
      btn.onclick = () => {
        this.activeRegionId = region.id
        this.selectedStageId = null
        if (this.profile) this.render(this.profile, this.busy, this.activeStageId)
      }
      regionBar.append(btn)
    }
    wrap.append(regionBar)

    // 2. Illustrated Winding 6-Stage Expedition Trail (curved SVG path + ★ / Boss badges)
    const pins = document.createElement('div')
    pins.className = 'pk-stage-pins'
    pins.innerHTML =
      '<svg class="pk-trail-svg" viewBox="0 0 600 64" preserveAspectRatio="none" aria-hidden="true"><path d="M 38 26 C 95 6, 130 50, 195 38 C 255 26, 290 8, 355 26 C 415 44, 465 50, 562 24" fill="none" stroke="rgba(122,226,255,0.42)" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/><path d="M 38 26 C 95 6, 130 50, 195 38 C 255 26, 290 8, 355 26 C 415 44, 465 50, 562 24" fill="none" stroke="rgba(255,217,134,0.34)" stroke-width="1.5" stroke-linecap="round"/></svg>'
    for (const stage of stages) {
      const unlocked = isStageUnlocked(profile, stage)
      const prog = profile.stage_progress[stage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(stage.enemy_pet_id)
      const isSelected = selectedStage?.id === stage.id

      const pin = document.createElement('div')
      pin.className = `pk-stage-pin ${isSelected ? 'is-selected' : ''} ${stage.stage_kind === 'boss' ? 'is-boss' : ''} ${!unlocked ? 'is-locked' : ''} ${prog.milestone_claimed ? 'is-cleared' : ''}`
      pin.dataset.stageNode = stage.id
      pin.onclick = () => {
        this.selectedStageId = stage.id
        this.render(profile, busy, activeStageId)
      }

      const circle = document.createElement('button')
      circle.type = 'button'
      circle.className = 'pk-stage-pin-circle'
      circle.title = unlocked
        ? `${stage.name} · ${prog.wins}/${stage.required_wins} thắng`
        : `${stage.name} · Chưa mở khóa`
      const eArt = this.handlers.resolvePetAssets?.(enemy.id)
      const eImg = eArt?.portraitUrl ?? eArt?.spriteUrl
      if (eImg) {
        const img = document.createElement('img')
        img.src = eImg
        img.alt = enemy.name
        img.onerror = () => img.remove()
        circle.append(img)
      }

      if (stage.stage_kind === 'boss') {
        const crown = document.createElement('span')
        crown.className = 'pk-pin-badge is-boss'
        crown.title = 'Boss Khu Vực'
        crown.textContent = '♛'
        pin.append(crown)
      } else if (prog.milestone_claimed) {
        const star = document.createElement('span')
        star.className = 'pk-pin-badge is-star'
        star.title = 'Đã Thu Phục'
        star.textContent = '★'
        pin.append(star)
      }

      const lbl = document.createElement('span')
      lbl.className = 'pk-stage-pin-label'
      lbl.textContent = stage.stage_kind === 'boss' ? 'Boss' : `Ải ${stage.order}`

      pin.append(circle, lbl)
      pins.append(pin)
    }
    wrap.append(pins)

    // 3. Spacious Floating-Glass 1v1 Live Articulated Encounter Card
    if (selectedStage) {
      const unlocked = isStageUnlocked(profile, selectedStage)
      const prog = profile.stage_progress[selectedStage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(selectedStage.enemy_pet_id)
      const milestonePet = getPet(selectedStage.milestone_pet_id)
      const matchup = formatMatchupBadge(activePet.element, enemy.element)
      const rw = selectedStage.per_win_rewards

      const card = document.createElement('section')
      card.className = 'pk-glass pk-encounter-card pk-encounter-crystal'
      card.dataset.rank = enemy.rank

      // Left Fighter: Live Articulated Active Player Pet
      const leftCol = document.createElement('div')
      leftCol.className = 'pk-fighter-col'

      const playerAura = document.createElement('div')
      playerAura.className = 'pk-aura-stage is-gold'
      const playerArt = this.handlers.resolvePetAssets?.(activePetId)
      mountLivePetStage(playerAura, {
        slot: 'pve-player',
        petId: activePetId,
        assetResolver: this.handlers.assetResolver,
        size: 190,
        facing: 'right',
        fallbackImgUrl: playerArt?.spriteUrl ?? playerArt?.portraitUrl,
        alt: activePet.name,
        interactive: true,
      })

      const pTitle = document.createElement('div')
      pTitle.className = 'pk-fighter-title'
      pTitle.textContent = this.name(activePetId)

      const pSub = document.createElement('div')
      pSub.className = 'pk-fighter-sub'
      pSub.textContent = `Lv.${activeOwned.level} · ${ELEMENT_LABELS[activePet.element]} · Lực ${activeSpecs.meritEstimate.toLocaleString('vi-VN')}`

      const pActions = document.createElement('div')
      pActions.style.display = 'flex'
      pActions.style.gap = '6px'
      pActions.style.alignItems = 'center'
      if (ownedList.length > 1) {
        const petSelect = document.createElement('select')
        petSelect.disabled = busy
        petSelect.style.padding = '4px 10px'
        petSelect.style.fontSize = '11.5px'
        petSelect.style.borderRadius = '999px'
        for (const owned of ownedList) {
          const p = getPet(owned.pet_id)
          const opt = document.createElement('option')
          opt.value = p.id
          opt.textContent = `${p.name} (Lv.${owned.level})`
          if (p.id === activePetId) opt.selected = true
          petSelect.append(opt)
        }
        petSelect.onchange = () => this.handlers.onSelectActivePet(petSelect.value)
        pActions.append(petSelect)
      } else if (this.handlers.onOpenPetsTab) {
        const swapBtn = document.createElement('button')
        swapBtn.type = 'button'
        swapBtn.className = 'pk-btn-soft'
        swapBtn.style.padding = '4px 12px'
        swapBtn.style.fontSize = '11px'
        swapBtn.textContent = 'Đổi Linh Thú'
        swapBtn.onclick = () => this.handlers.onOpenPetsTab?.()
        pActions.append(swapBtn)
      }

      leftCol.append(playerAura, pTitle, pSub, pActions)

      // Center Column: Stage Title, VS Crest, Capture Milestone, Rewards, Battle CTA
      const midCol = document.createElement('div')
      midCol.className = 'pk-encounter-mid'

      const stageName = document.createElement('div')
      stageName.style.fontSize = '12.5px'
      stageName.style.fontWeight = '750'
      stageName.style.color = '#ffd986'
      stageName.textContent = `${selectedStage.name} · Lv.${selectedStage.enemy_level}`

      const vsEl = document.createElement('div')
      vsEl.className = 'pk-vs-text'
      vsEl.textContent = 'VS'

      const matchupPill = document.createElement('span')
      matchupPill.className = `matchup-pill is-${matchup.kind}`
      matchupPill.textContent = matchup.label

      const capPill = document.createElement('div')
      capPill.className = 'pk-capture-pill'
      capPill.textContent = prog.milestone_claimed
        ? `Đã thu phục ${this.name(milestonePet.id)} (${prog.wins}/${selectedStage.required_wins})`
        : `Thu phục ${this.name(milestonePet.id)} · ${prog.wins}/${selectedStage.required_wins} thắng`

      const rewardLine = document.createElement('div')
      rewardLine.className = 'pk-fighter-sub'
      rewardLine.textContent = `+${rw.beri} Beri · +${rw.exp} EXP · +${rw.element_stones.amount} Đá ${ELEMENT_LABELS[rw.element_stones.element]}`

      const ctaRow = document.createElement('div')
      ctaRow.style.display = 'flex'
      ctaRow.style.alignItems = 'center'
      ctaRow.style.gap = '8px'
      ctaRow.style.marginTop = '4px'

      const startBtn = document.createElement('button')
      startBtn.type = 'button'
      startBtn.className = unlocked ? 'pk-btn-battle' : 'pk-btn-soft'
      startBtn.dataset.startStage = selectedStage.id
      startBtn.disabled = busy || !unlocked
      startBtn.textContent = !unlocked
        ? 'Chưa mở khóa'
        : activeStageId === selectedStage.id
          ? 'Đang chiến đấu'
          : 'Vào Trận'
      startBtn.onclick = () => this.handlers.onStartStage(selectedStage.id)
      ctaRow.append(startBtn)

      if (unlocked && prog.wins >= 1 && this.handlers.onSweepStage) {
        const s1 = document.createElement('button')
        s1.type = 'button'
        s1.className = 'pk-btn-soft'
        s1.style.padding = '10px 12px'
        s1.style.fontSize = '12px'
        s1.dataset.sweepStage = `${selectedStage.id}:1`
        s1.disabled = busy
        s1.textContent = 'Càn quét'
        s1.onclick = () => this.handlers.onSweepStage?.(selectedStage.id, 1)
        ctaRow.append(s1)
      }

      midCol.append(stageName, vsEl, matchupPill, capPill, rewardLine, ctaRow)

      // Right Fighter: Live Articulated Stage Enemy / Boss
      const rightCol = document.createElement('div')
      rightCol.className = 'pk-fighter-col'

      const enemyAura = document.createElement('div')
      enemyAura.className = 'pk-aura-stage'
      const enemyArt = this.handlers.resolvePetAssets?.(enemy.id)
      mountLivePetStage(enemyAura, {
        slot: 'pve-enemy',
        petId: enemy.id,
        assetResolver: this.handlers.assetResolver,
        size: 190,
        facing: 'left',
        fallbackImgUrl: enemyArt?.spriteUrl ?? enemyArt?.portraitUrl,
        alt: enemy.name,
        interactive: true,
      })

      const eTitle = document.createElement('div')
      eTitle.className = 'pk-fighter-title'
      eTitle.textContent = `${this.name(enemy.id)}${selectedStage.stage_kind === 'boss' ? ' · Boss' : ''}`

      const eSub = document.createElement('div')
      eSub.className = 'pk-fighter-sub'
      eSub.textContent = `${petLabel(enemy)} · ${ELEMENT_LABELS[enemy.element]}`

      rightCol.append(enemyAura, eTitle, eSub)

      card.append(leftCol, midCol, rightCol)
      wrap.append(card)
    }

    this.host.append(wrap)
  }
}
