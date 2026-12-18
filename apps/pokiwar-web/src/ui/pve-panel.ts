import type {
  ResolvedArenaAssets,
  ResolvedCardAssets,
  ResolvedPetAssets,
} from '../assets/manifest-resolver'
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
import { computePetFullSpecs } from '../combat/pet-specs'
import { isStageUnlocked, type PlayerProfile } from '../progression/adapter'
import { formatMatchupBadge } from './element-matchup'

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

    // Default selected stage to first unlocked unfinished stage (r1_s1 for fresh players)
    if (!this.selectedStageId || !stages.some((s) => s.id === this.selectedStageId)) {
      const firstFrontier =
        stages.find((s) => isStageUnlocked(profile, s) && !profile.stage_progress[s.id]?.milestone_claimed) ??
        stages.find((s) => isStageUnlocked(profile, s)) ??
        stages[0]
      this.selectedStageId = firstFrontier?.id ?? null
    }
    const selectedStage = stages.find((s) => s.id === this.selectedStageId) ?? stages[0]
    const regionObj = CATALOG_REGIONS.find((r) => r.id === this.activeRegionId)

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-world-stage'
    const regionBg = this.handlers.resolveArenaAssets?.(this.activeRegionId)?.backdropUrl
    if (regionBg) {
      wrap.style.backgroundImage = `url("${regionBg}")`
    }

    // 1. Top 5-Region Island Compass Bar (all 5 [data-region-id] always visible!)
    const regionBar = document.createElement('div')
    regionBar.className = 'pve-regions'
    for (const region of CATALOG_REGIONS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.regionId = region.id
      btn.dataset.rank = region.recommended_rank
      btn.setAttribute('aria-pressed', String(this.activeRegionId === region.id))
      btn.textContent = `${region.order}. ${region.name} (${formatRankShort(region.recommended_rank)})`
      btn.onclick = () => {
        this.activeRegionId = region.id
        this.selectedStageId = null
        if (this.profile) this.render(this.profile, this.busy, this.activeStageId)
      }
      regionBar.append(btn)
    }
    wrap.append(regionBar)

    // 2. Winding 6-Stage Adventure Trail Strip
    const trail = document.createElement('div')
    trail.className = 'pk-stage-trail'
    for (const stage of stages) {
      const unlocked = isStageUnlocked(profile, stage)
      const prog = profile.stage_progress[stage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(stage.enemy_pet_id)
      const isSelected = selectedStage?.id === stage.id

      const node = document.createElement('div')
      node.className = `pk-stage-node ${isSelected ? 'is-selected' : ''} ${stage.stage_kind === 'boss' ? 'is-boss' : ''} ${!unlocked ? 'is-locked' : ''}`
      node.dataset.stageNode = stage.id
      node.onclick = () => {
        this.selectedStageId = stage.id
        this.render(profile, busy, activeStageId)
      }

      const av = document.createElement('div')
      av.className = 'pk-stage-node-avatar'
      const eArt = this.handlers.resolvePetAssets?.(enemy.id)
      const eImg = eArt?.portraitUrl ?? eArt?.spriteUrl
      if (eImg) {
        const img = document.createElement('img')
        img.src = eImg
        img.alt = enemy.name
        img.onerror = () => img.remove()
        av.append(img)
      }

      const meta = document.createElement('div')
      meta.className = 'pk-stage-node-meta'
      const title = document.createElement('strong')
      title.textContent = stage.stage_kind === 'boss' ? `👑 ${stage.name}` : `${stage.order}. ${stage.name}`
      const sub = document.createElement('small')
      sub.textContent = unlocked
        ? `${prog.wins}/${stage.required_wins} thắng · Lv${stage.enemy_level}`
        : '🔒 Khóa'
      meta.append(title, sub)

      node.append(av, meta)

      // Keep unique [data-start-stage] on unselected nodes so clicking any stage works directly
      if (!isSelected) {
        const qBtn = document.createElement('button')
        qBtn.type = 'button'
        qBtn.className = 'pk-node-quickfight'
        qBtn.dataset.startStage = stage.id
        qBtn.disabled = busy || !unlocked
        qBtn.title = unlocked ? `Vào trận ${stage.name}` : 'Chưa mở khóa'
        qBtn.textContent = unlocked ? '⚔' : '🔒'
        qBtn.onclick = (e) => {
          e.stopPropagation()
          this.handlers.onStartStage(stage.id)
        }
        node.append(qBtn)
      }

      trail.append(node)
    }
    wrap.append(trail)

    // 3. Main Authentic Pokiwar 'VS' Battle Prep Room (Direct Tribute to Reference #1)
    if (selectedStage) {
      const unlocked = isStageUnlocked(profile, selectedStage)
      const prog = profile.stage_progress[selectedStage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(selectedStage.enemy_pet_id)
      const milestonePet = getPet(selectedStage.milestone_pet_id)
      const matchup = formatMatchupBadge(activePet.element, enemy.element)
      const rw = selectedStage.per_win_rewards

      const room = document.createElement('section')
      room.className = 'pk-vs-room'
      room.dataset.rank = enemy.rank

      // Room Header Strip
      const topBar = document.createElement('div')
      topBar.className = 'pk-vs-room-topbar'
      const topLeft = document.createElement('div')
      topLeft.className = 'pk-vs-room-topbar-left'
      const roomTitle = document.createElement('strong')
      roomTitle.textContent = `Phòng Chiến Dịch · ${this.name(enemy.id)}`
      const lvTag = document.createElement('span')
      lvTag.className = 'pve-badge'
      lvTag.textContent = `Cấp ${selectedStage.enemy_level} · ${selectedStage.name}`
      topLeft.append(roomTitle, lvTag)

      const topRight = document.createElement('div')
      topRight.className = 'pk-vs-room-topbar-right'
      const regionTag = document.createElement('span')
      regionTag.textContent = regionObj ? `${regionObj.name} (${ELEMENT_LABELS[enemy.element]})` : ''
      const petSelect = document.createElement('select')
      petSelect.disabled = busy || ownedList.length === 0
      petSelect.style.padding = '3px 8px'
      petSelect.style.fontSize = '11px'
      for (const owned of ownedList) {
        const p = getPet(owned.pet_id)
        const opt = document.createElement('option')
        opt.value = p.id
        opt.textContent = `${p.name} (${ELEMENT_LABELS[p.element]} · Lv${owned.level})`
        if (p.id === activePetId) opt.selected = true
        petSelect.append(opt)
      }
      petSelect.onchange = () => this.handlers.onSelectActivePet(petSelect.value)
      topRight.append(regionTag, petSelect)
      topBar.append(topLeft, topRight)

      // Center Stage Row: Left 3 Illuminated Party Pods | Center VS | Right Giant Boss Pedestal
      const arenaRow = document.createElement('div')
      arenaRow.className = 'pk-vs-arena-row'

      const pods = document.createElement('div')
      pods.className = 'pk-party-pods'
      const reserveIds = ownedList
        .map((o) => o.pet_id)
        .filter((id) => id !== activePetId)
        .slice(0, 2)

      // Pods 1 & 2: Reserve Squad or '+ Mời bạn'
      for (let idx = 0; idx < 2; idx++) {
        const pod = document.createElement('div')
        pod.className = 'pk-party-pod'
        const rId = reserveIds[idx]
        if (rId && profile.owned_pets[rId]) {
          const rPet = getPet(rId)
          const rOwned = profile.owned_pets[rId]
          const rArt = this.handlers.resolvePetAssets?.(rId)
          const rSpecs = computePetFullSpecs(rPet, rOwned.level, rOwned.star_rank ?? 1)
          const head = document.createElement('div')
          head.className = 'pk-pod-head'
          head.textContent = `Dự Bị · Lv.${rOwned.level}`
          const img = document.createElement('img')
          img.className = 'pk-pod-sprite'
          img.style.width = '88px'
          img.style.height = '88px'
          img.src = rArt?.spriteUrl ?? rArt?.portraitUrl ?? ''
          img.alt = rPet.name
          img.onerror = () => img.remove()
          const foot = document.createElement('button')
          foot.type = 'button'
          foot.className = 'pk-pod-foot'
          foot.textContent = `${rPet.name} (${rSpecs.meritEstimate.toLocaleString('vi-VN')})`
          foot.onclick = () => this.handlers.onSelectActivePet(rId)
          pod.append(head, img, foot)
        } else {
          const head = document.createElement('div')
          head.className = 'pk-pod-head'
          head.textContent = 'Đồng Đội Hỗ Trợ'
          const plus = document.createElement('button')
          plus.type = 'button'
          plus.className = 'pk-pod-plus'
          plus.textContent = '+'
          plus.title = 'Mở Phòng Co-op & Mời Bạn'
          plus.onclick = () => this.handlers.onOpenCoopTab?.()
          const foot = document.createElement('span')
          foot.className = 'pk-pod-foot'
          foot.textContent = 'Mời bạn'
          pod.append(head, plus, foot)
        }
        pods.append(pod)
      }

      // Pod 3: Host Active Fighter Pod (glowing cyan floor ring + bold Combat Power + 'Pet Chiến')
      const hostPod = document.createElement('div')
      hostPod.className = 'pk-party-pod is-host'
      const hostHead = document.createElement('div')
      hostHead.className = 'pk-pod-head'
      hostHead.textContent = `Chủ phòng · Lv.${activeOwned.level} ${activePet.name}`

      const hostArt = this.handlers.resolvePetAssets?.(activePetId)
      const hostImgUrl = hostArt?.spriteUrl ?? hostArt?.portraitUrl
      const hostSpriteWrap = document.createElement('div')
      hostSpriteWrap.style.display = 'grid'
      hostSpriteWrap.style.justifyItems = 'center'
      hostSpriteWrap.style.gap = '2px'
      if (hostImgUrl) {
        const hImg = document.createElement('img')
        hImg.className = 'pk-pod-sprite'
        hImg.src = hostImgUrl
        hImg.alt = activePet.name
        hImg.onerror = () => hImg.remove()
        hostSpriteWrap.append(hImg)
      }
      const powerEl = document.createElement('div')
      powerEl.className = 'pk-pod-power'
      powerEl.textContent = activeSpecs.meritEstimate.toLocaleString('vi-VN')
      hostSpriteWrap.append(powerEl)

      const hostFoot = document.createElement('span')
      hostFoot.className = 'pk-pod-foot'
      hostFoot.textContent = 'Pet Chiến'
      hostPod.append(hostHead, hostSpriteWrap, hostFoot)
      pods.append(hostPod)

      // Center VS + Matchup Crest
      const vsCenter = document.createElement('div')
      vsCenter.className = 'pk-vs-center'
      const vsText = document.createElement('div')
      vsText.className = 'pk-vs-emblem'
      vsText.textContent = 'VS'
      const matchupPill = document.createElement('span')
      matchupPill.className = `matchup-pill is-${matchup.kind}`
      matchupPill.textContent = matchup.label
      vsCenter.append(vsText, matchupPill)

      // Right Giant Boss / Enemy Pedestal Stage
      const bossBox = document.createElement('div')
      bossBox.className = 'pk-boss-showcase'
      const bossBanner = document.createElement('div')
      bossBanner.className = 'pk-boss-banner'
      bossBanner.textContent = `${this.name(enemy.id)}${selectedStage.stage_kind === 'boss' ? ' · BOSS' : ''}`

      const bossPedestal = document.createElement('div')
      bossPedestal.className = 'pk-pedestal-stage'
      const beams = document.createElement('div')
      beams.className = 'pk-pedestal-beams'
      const ring = document.createElement('div')
      ring.className = 'pk-pedestal-ring'
      bossPedestal.append(beams, ring)
      const enemyArt = this.handlers.resolvePetAssets?.(enemy.id)
      const enemyImgUrl = enemyArt?.spriteUrl ?? enemyArt?.portraitUrl
      if (enemyImgUrl) {
        const bImg = document.createElement('img')
        bImg.className = 'pk-pedestal-sprite'
        bImg.src = enemyImgUrl
        bImg.alt = enemy.name
        bImg.onerror = () => bImg.remove()
        bossPedestal.append(bImg)
      }

      const bossMeta = document.createElement('div')
      bossMeta.className = 'pk-boss-meta'
      const line1 = document.createElement('small')
      line1.textContent = `Cấp ${selectedStage.enemy_level} · ${petLabel(enemy)} · +${rw.beri} Beri · +${rw.exp} EXP · +${rw.element_stones.amount} Đá ${ELEMENT_LABELS[rw.element_stones.element]}`
      const capLine = document.createElement('div')
      capLine.className = 'pk-boss-capture-line'
      capLine.textContent = prog.milestone_claimed
        ? `Đã thu phục ${this.name(milestonePet.id)} · ${prog.wins}/${selectedStage.required_wins} trận thắng ✓`
        : `Thu phục ${this.name(milestonePet.id)} · ${prog.wins}/${selectedStage.required_wins} trận thắng`
      bossMeta.append(line1, capLine)
      bossBox.append(bossBanner, bossPedestal, bossMeta)

      arenaRow.append(pods, vsCenter, bossBox)

      // Bottom Loadout Dock: 6 Skill/Card Slots | Companion Pet Slot | Crimson 'Vào trận'
      const dock = document.createElement('div')
      dock.className = 'pk-loadout-dock'

      // 6 Card/Skill Slots + 'CHỌN THẺ'
      const cardsGroup = document.createElement('div')
      cardsGroup.className = 'pk-dock-group'
      const slotRow = document.createElement('div')
      slotRow.className = 'pk-card-slots-row'

      const passive = getPetPassive(activePetId)
      const rage = getPetRageSkill(activePetId)
      const ultId = activeOwned.equipped_card_id ?? getPetUltimateCard(activePetId)?.id ?? null
      const ultCard = ultId ? CATALOG_CARDS_BY_ID.get(ultId) ?? null : null
      const runeCount = Object.keys(activeOwned.equipped_runes ?? {}).length

      const slotSpecs: { label: string; filled: boolean; imgUrl?: string; glyph?: string }[] = [
        { label: passive.name, filled: true, glyph: '✦' },
        { label: rage.name, filled: true, glyph: '🔥' },
        {
          label: ultCard ? ultCard.name : petHasUltimate(activePet.rank) ? 'Thẻ Ult' : 'Bậc S+',
          filled: Boolean(ultCard),
          imgUrl: ultCard ? this.handlers.resolveCardAssets?.(ultCard.id, activePetId)?.iconUrl : undefined,
          glyph: petHasUltimate(activePet.rank) ? '+' : '🔒',
        },
        { label: runeCount > 0 ? `Cổ Ngữ ${runeCount}/6` : '+', filled: runeCount > 0, glyph: runeCount > 0 ? '◈' : '+' },
        { label: '+', filled: false, glyph: '+' },
        { label: '+', filled: false, glyph: '+' },
      ]

      for (const spec of slotSpecs) {
        const slot = document.createElement('div')
        slot.className = `pk-card-slot ${spec.filled ? 'is-filled' : ''}`
        slot.title = spec.label
        if (spec.imgUrl) {
          const im = document.createElement('img')
          im.src = spec.imgUrl
          im.alt = spec.label
          im.onerror = () => im.remove()
          slot.append(im)
        } else {
          const g = document.createElement('strong')
          g.style.fontSize = '16px'
          g.textContent = spec.glyph ?? '+'
          slot.append(g)
        }
        const lbl = document.createElement('span')
        lbl.textContent = spec.label
        slot.append(lbl)
        slotRow.append(slot)
      }

      const pickCardBtn = document.createElement('button')
      pickCardBtn.type = 'button'
      pickCardBtn.className = 'pk-cyan-pill'
      pickCardBtn.style.padding = '4px 16px'
      pickCardBtn.style.fontSize = '11px'
      pickCardBtn.textContent = 'CHỌN THẺ'
      pickCardBtn.onclick = () => this.handlers.onOpenCardsTab?.()
      cardsGroup.append(slotRow, pickCardBtn)

      // Companion Pet Gold Slot + 'CHỌN PET'
      const petGroup = document.createElement('div')
      petGroup.className = 'pk-dock-group'
      const petSlot = document.createElement('div')
      petSlot.className = 'pk-card-slot is-gold'
      if (hostImgUrl) {
        const im = document.createElement('img')
        im.src = hostImgUrl
        im.alt = activePet.name
        im.onerror = () => im.remove()
        petSlot.append(im)
      }
      const pSpan = document.createElement('span')
      pSpan.textContent = activePet.name
      petSlot.append(pSpan)

      const pickPetBtn = document.createElement('button')
      pickPetBtn.type = 'button'
      pickPetBtn.className = 'pk-cyan-pill'
      pickPetBtn.style.padding = '4px 16px'
      pickPetBtn.style.fontSize = '11px'
      pickPetBtn.textContent = 'CHỌN PET'
      pickPetBtn.onclick = () => this.handlers.onOpenPetsTab?.()
      petGroup.append(petSlot, pickPetBtn)

      // Right CTA: Energy/Status + Sweep Pills + Bold Crimson 'Vào trận'
      const ctaCol = document.createElement('div')
      ctaCol.className = 'pk-dock-cta-col'
      const ctaMeta = document.createElement('div')
      ctaMeta.className = 'pk-dock-cta-meta'
      ctaMeta.textContent = unlocked
        ? `Thể lực: Sẵn sàng · Mục tiêu: ${selectedStage.name}`
        : 'Hoàn thành ải trước để mở khóa'

      const ctaBtns = document.createElement('div')
      ctaBtns.className = 'pk-dock-cta-buttons'
      if (unlocked && prog.wins >= 1 && this.handlers.onSweepStage) {
        const s1 = document.createElement('button')
        s1.type = 'button'
        s1.dataset.sweepStage = `${selectedStage.id}:1`
        s1.disabled = busy
        s1.textContent = 'Càn quét ×1'
        s1.onclick = () => this.handlers.onSweepStage?.(selectedStage.id, 1)
        const s3 = document.createElement('button')
        s3.type = 'button'
        s3.dataset.sweepStage = `${selectedStage.id}:3`
        s3.disabled = busy
        s3.textContent = '×3'
        s3.onclick = () => this.handlers.onSweepStage?.(selectedStage.id, 3)
        ctaBtns.append(s1, s3)
      }

      const startBtn = document.createElement('button')
      startBtn.type = 'button'
      startBtn.className = unlocked ? 'pk-crimson-cta' : ''
      startBtn.dataset.startStage = selectedStage.id
      startBtn.disabled = busy || !unlocked
      startBtn.textContent = !unlocked
        ? 'Chưa mở khóa'
        : activeStageId === selectedStage.id
          ? 'Đang chiến đấu'
          : 'Vào trận'
      startBtn.onclick = () => this.handlers.onStartStage(selectedStage.id)
      ctaBtns.append(startBtn)

      ctaCol.append(ctaMeta, ctaBtns)
      dock.append(cardsGroup, petGroup, ctaCol)

      room.append(topBar, arenaRow, dock)
      wrap.append(room)
    }

    this.host.append(wrap)
  }
}
