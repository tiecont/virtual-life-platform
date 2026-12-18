import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_REGIONS,
  ELEMENT_LABELS,
  formatRankShort,
  getDefaultStarterPetId,
  getPet,
  getStagesForRegion,
  petLabel,
} from '../combat/catalog'
import { isStageUnlocked, type PlayerProfile } from '../progression/adapter'
import { formatMatchupBadge } from './element-matchup'

export interface PvePanelHandlers {
  onStartStage(stageId: string): void
  onSweepStage?(stageId: string, count: 1 | 3): void
  onSelectActivePet(petId: string): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
}

function buildPetThumb(url: string | undefined, alt: string): HTMLImageElement | null {
  if (!url) return null
  const img = document.createElement('img')
  img.className = 'pve-thumb'
  img.src = url
  img.alt = alt
  img.loading = 'lazy'
  img.onerror = () => img.remove()
  return img
}

export class PvePanel {
  private activeRegionId: string = CATALOG_REGIONS[0]?.id ?? 'region_1'
  private profile: PlayerProfile | null = null
  private busy = false
  private activeStageId: string | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PvePanelHandlers,
  ) {}

  private name(id: string) {
    return this.handlers.resolvePetAssets?.(id).displayName ?? getPet(id).name
  }

  render(profile: PlayerProfile, busy: boolean, activeStageId: string | null): void {
    this.profile = profile
    this.busy = busy
    this.activeStageId = activeStageId

    const ownedList = Object.values(profile.owned_pets)
    const activePetId = profile.active_pet_id ?? ownedList[0]?.pet_id ?? getDefaultStarterPetId()

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pve-tab-body'

    const topBar = document.createElement('div')
    topBar.className = 'pve-toolbar'

    const regionBar = document.createElement('div')
    regionBar.className = 'pve-regions'
    for (const region of CATALOG_REGIONS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.regionId = region.id
      btn.dataset.rank = region.recommended_rank
      btn.setAttribute('aria-pressed', String(this.activeRegionId === region.id))
      btn.textContent = `${region.order}. ${region.name} (${formatRankShort(region.recommended_rank)} · Dạng ${region.recommended_form})`
      btn.onclick = () => {
        this.activeRegionId = region.id
        if (this.profile) this.render(this.profile, this.busy, this.activeStageId)
      }
      regionBar.append(btn)
    }

    const petPick = document.createElement('label')
    petPick.className = 'inline-picker'
    petPick.textContent = 'Pet xuất trận PvE: '
    const select = document.createElement('select')
    select.disabled = busy || ownedList.length === 0
    for (const owned of ownedList) {
      const pet = getPet(owned.pet_id)
      const opt = document.createElement('option')
      opt.value = pet.id
      opt.textContent = `${pet.name} (${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]} · Lv${owned.level})`
      if (pet.id === activePetId) opt.selected = true
      select.append(opt)
    }
    select.onchange = () => this.handlers.onSelectActivePet(select.value)
    petPick.append(select)

    topBar.append(regionBar, petPick)
    wrap.append(topBar)

    const regionObj = CATALOG_REGIONS.find((r) => r.id === this.activeRegionId)
    if (regionObj) {
      const desc = document.createElement('p')
      desc.className = 'pve-region-desc'
      desc.textContent = regionObj.description
      wrap.append(desc)
    }

    const activePet = getPet(activePetId)
    const grid = document.createElement('div')
    grid.className = 'pve-stage-grid'
    for (const stage of getStagesForRegion(this.activeRegionId)) {
      const unlocked = isStageUnlocked(profile, stage)
      const prog = profile.stage_progress[stage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(stage.enemy_pet_id)
      const milestonePet = getPet(stage.milestone_pet_id)
      const matchup = formatMatchupBadge(activePet.element, enemy.element)

      const card = document.createElement('article')
      card.className = 'pve-stage-card rank-frame'
      card.dataset.element = enemy.element
      card.dataset.rank = enemy.rank
      if (stage.stage_kind === 'boss') card.classList.add('is-boss')
      if (!unlocked) card.classList.add('is-locked')
      if (activeStageId === stage.id) card.classList.add('is-active')

      const head = document.createElement('div')
      head.className = 'pve-card-head'
      const titleWrap = document.createElement('div')
      titleWrap.className = 'pve-card-title-row'
      const enemyArt = this.handlers.resolvePetAssets?.(enemy.id)
      const thumb = buildPetThumb(enemyArt?.portraitUrl ?? enemyArt?.spriteUrl, enemy.name)
      if (thumb) titleWrap.append(thumb)
      const title = document.createElement('strong')
      title.textContent = `${stage.order}. ${stage.name}`
      titleWrap.append(title)
      const badge = document.createElement('span')
      badge.className = 'pve-badge'
      badge.textContent = stage.stage_kind === 'boss' ? 'BOSS' : ELEMENT_LABELS[enemy.element]
      head.append(titleWrap, badge)

      const enemyLine = document.createElement('small')
      enemyLine.textContent = `Đối thủ: ${this.name(enemy.id)} (${petLabel(enemy)} · Lv ${stage.enemy_level})`

      const matchupPill = document.createElement('span')
      matchupPill.className = `matchup-pill is-${matchup.kind}`
      matchupPill.textContent = matchup.label

      const pct = Math.max(
        0,
        Math.min(100, Math.round((Math.min(prog.wins, stage.required_wins) / Math.max(1, stage.required_wins)) * 100)),
      )
      const progWrap = document.createElement('div')
      progWrap.className = 'stage-progress-track'
      const progFill = document.createElement('div')
      progFill.className = 'stage-progress-fill'
      progFill.style.width = `${pct}%`
      progWrap.append(progFill)

      const milestoneLine = document.createElement('small')
      milestoneLine.textContent = prog.milestone_claimed
        ? `Mốc thắng: ${prog.wins}/${stage.required_wins} (Đã nhận ${this.name(milestonePet.id)})`
        : `Mốc thắng: ${prog.wins}/${stage.required_wins} → Nhận ${this.name(milestonePet.id)}`

      const rewardLine = document.createElement('small')
      const rw = stage.per_win_rewards
      rewardLine.textContent = `Thưởng: ${rw.beri} Beri · ${rw.exp} EXP · ${rw.element_stones.amount} Đá ${ELEMENT_LABELS[rw.element_stones.element]}`

      const btn = document.createElement('button')
      btn.type = 'button'
      if (unlocked) btn.className = 'btn-primary'
      btn.dataset.startStage = stage.id
      btn.disabled = busy || !unlocked
      btn.textContent = !unlocked ? 'Chưa mở khóa' : activeStageId === stage.id ? 'Đang chiến đấu' : 'Đánh ải'
      btn.onclick = () => this.handlers.onStartStage(stage.id)

      const actionWrap = document.createElement('div')
      actionWrap.className = 'material-slot-row'
      actionWrap.append(btn)
      if (unlocked && prog.wins >= 1 && this.handlers.onSweepStage) {
        const s1 = document.createElement('button')
        s1.type = 'button'
        s1.dataset.sweepStage = `${stage.id}:1`
        s1.disabled = busy
        s1.textContent = 'Càn quét ×1'
        s1.onclick = () => this.handlers.onSweepStage?.(stage.id, 1)
        const s3 = document.createElement('button')
        s3.type = 'button'
        s3.dataset.sweepStage = `${stage.id}:3`
        s3.disabled = busy
        s3.textContent = '×3'
        s3.onclick = () => this.handlers.onSweepStage?.(stage.id, 3)
        actionWrap.append(s1, s3)
      }

      card.append(head, enemyLine, matchupPill, progWrap, milestoneLine, rewardLine, actionWrap)
      grid.append(card)
    }

    wrap.append(grid)
    this.host.append(wrap)
  }
}
