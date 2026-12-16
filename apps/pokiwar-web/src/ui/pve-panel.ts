import {studio} from '../studio-config'
import {
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  CATALOG_REGIONS,
  CATALOG_STAGES,
  ELEMENT_LABELS,
  TIER_LABELS,
  getPet, petLabel,
  getStagesForRegion,
} from '../combat/catalog'
import { galleryPets, petTile } from './collection'
import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  isStageUnlocked,
  nextEvolutionTarget,
  type PlayerProfile,
} from '../progression/adapter'

export type PveTab = 'campaign' | 'pets' | 'orbs'

export interface PvePanelHandlers {
  onStartStage(stageId: string): void
  onSelectActivePet(petId: string): void
  onLevelUpPet(petId: string): void
  onEvolvePet(petId: string): void
  onOpenOrb(tier: 1 | 2 | 3): void
  onResetStarter(starterPetId: string): void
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
  private activeTab: PveTab = 'campaign'
  private starterChoice = studio.defaults.starter
  private profile: PlayerProfile | null = null
  private inspected?: string
  private busy = false
  private activeStageId: string | null = null
  private notice = ''
  private orbHistory: string[] = []

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PvePanelHandlers,
  ) {}

  private name(id: string) {
    return this.handlers.resolvePetAssets?.(id).displayName ?? getPet(id).name
  }

  pushOrbLog(entry: string): void {
    this.orbHistory = [entry, ...this.orbHistory].slice(0, 6)
  }

  setNotice(message: string): void {
    this.notice = message
    if (this.profile) {
      this.render(this.profile, this.busy, this.activeStageId)
    }
  }

  render(profile: PlayerProfile, busy: boolean, activeStageId: string | null, message = this.notice): void {
    this.notice = message
    this.profile = profile
    this.busy = busy
    this.activeStageId = activeStageId

    const basicStarters = CATALOG_PETS.filter((pet) => pet.tier === 'basic' && pet.form === 1)
    const activePetId = profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? studio.defaults.starter
    const activePetName = this.name(activePetId)
    const stones = profile.element_stones

    const tabButtons: { id: PveTab; label: string }[] = [
      { id: 'campaign', label: 'Chiến dịch (18 ải)' },
      { id: 'pets', label: `Kho Pet (${Object.keys(profile.owned_pets).length}/15)` },
      { id: 'orbs', label: 'Tinh cầu' },
    ]

    this.host.innerHTML = ''

    const resourcesRow = document.createElement('div')
    resourcesRow.className = 'pve-resources'
    const metrics: [string, string][] = [
      ['Pet xuất trận', activePetName],
      ['Beri', String(profile.beri)],
      ['Linh Thể', String(profile.spirit_essence)],
      ['Hồn Hộ Vệ', String(profile.guardian_soul)],
      ['Đá Kim/Mộc/Thủy/Hỏa/Thổ', `${stones.metal}/${stones.wood}/${stones.water}/${stones.fire}/${stones.earth}`],
      ['Tinh cầu C1/C2/C3', `${profile.capture_orbs.tier1}/${profile.capture_orbs.tier2}/${profile.capture_orbs.tier3}`],
    ]
    for (const [label, value] of metrics) {
      const chip = document.createElement('div')
      chip.className = 'pve-chip'
      const lbl = document.createElement('span')
      lbl.textContent = label
      const val = document.createElement('strong')
      val.textContent = value
      chip.append(lbl, val)
      resourcesRow.append(chip)
    }
    this.host.append(resourcesRow)

    const toolbar = document.createElement('div')
    toolbar.className = 'pve-toolbar'

    const tabs = document.createElement('div')
    tabs.className = 'pve-tabs'
    for (const tab of tabButtons) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.pveTab = tab.id
      btn.setAttribute('aria-pressed', String(this.activeTab === tab.id))
      btn.textContent = tab.label
      btn.onclick = () => {
        this.activeTab = tab.id
        if (this.profile) this.render(this.profile, this.busy, this.activeStageId)
      }
      tabs.append(btn)
    }

    const resetBox = document.createElement('div')
    resetBox.className = 'pve-reset'
    const starterSelect = document.createElement('select')
    starterSelect.setAttribute('aria-label', 'Chọn Pet khởi đầu')
    starterSelect.disabled = busy
    for (const starter of basicStarters) {
      const opt = document.createElement('option')
      opt.value = starter.id
      opt.textContent = `${this.name(starter.id)} (${ELEMENT_LABELS[starter.element]})`
      if (starter.id === this.starterChoice) opt.selected = true
      starterSelect.append(opt)
    }
    starterSelect.onchange = () => {
      this.starterChoice = starterSelect.value
    }
    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.dataset.resetProfile = 'true'
    resetBtn.disabled = busy
    resetBtn.textContent = 'Tạo lại hồ sơ PvE'
    resetBtn.onclick = () => {
      if (!window.confirm('Tạo lại hồ sơ sẽ thay thế tiến trình PvE đang chơi. Tiếp tục?')) return
      this.orbHistory = []
      this.notice = ''
      this.handlers.onResetStarter(this.starterChoice)
    }
    resetBox.append(starterSelect, resetBtn)

    toolbar.append(tabs, resetBox)
    this.host.append(toolbar)

    if (this.notice) {
      const noticeEl = document.createElement('p')
      noticeEl.className = 'pve-notice'
      noticeEl.textContent = this.notice
      this.host.append(noticeEl)
    }

    if (this.activeTab === 'campaign') {
      this.host.append(this.buildCampaignTab(profile, busy, activeStageId))
    } else if (this.activeTab === 'pets') {
      this.host.append(this.buildPetsTab(profile, busy, activePetId))
    } else {
      this.host.append(this.buildOrbsTab(profile, busy))
    }
  }

  private buildCampaignTab(
    profile: PlayerProfile,
    busy: boolean,
    activeStageId: string | null,
  ): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'pve-tab-body'

    const regionBar = document.createElement('div')
    regionBar.className = 'pve-regions'
    for (const region of CATALOG_REGIONS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.regionId = region.id
      btn.setAttribute('aria-pressed', String(this.activeRegionId === region.id))
      btn.textContent = `${region.order}. ${region.name} (${TIER_LABELS[region.recommended_tier]})`
      btn.onclick = () => {
        this.activeRegionId = region.id
        if (this.profile) this.render(this.profile, this.busy, this.activeStageId)
      }
      regionBar.append(btn)
    }
    wrap.append(regionBar)

    const regionObj = CATALOG_REGIONS.find((r) => r.id === this.activeRegionId)
    if (regionObj) {
      const desc = document.createElement('p')
      desc.className = 'pve-region-desc'
      desc.textContent = regionObj.description
      wrap.append(desc)
    }

    const grid = document.createElement('div')
    grid.className = 'pve-stage-grid'
    for (const stage of getStagesForRegion(this.activeRegionId)) {
      const unlocked = isStageUnlocked(profile, stage)
      const prog = profile.stage_progress[stage.id] ?? { wins: 0, milestone_claimed: false }
      const enemy = getPet(stage.enemy_pet_id)
      const milestonePet = getPet(stage.milestone_pet_id)

      const card = document.createElement('article')
      card.className = 'pve-stage-card'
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
      enemyLine.textContent = `Đối thủ: ${this.name(enemy.id)} (Lv ${stage.enemy_level})`

      const milestoneLine = document.createElement('small')
      milestoneLine.textContent = prog.milestone_claimed
        ? `Mốc thắng: ${prog.wins}/${stage.required_wins} (Đã nhận ${this.name(milestonePet.id)})`
        : `Mốc thắng: ${prog.wins}/${stage.required_wins} → Nhận ${this.name(milestonePet.id)}`

      const rewardLine = document.createElement('small')
      const rw = stage.per_win_rewards
      rewardLine.textContent = `Thưởng: ${rw.beri} Beri · ${rw.exp} EXP · ${rw.element_stones.amount} Đá ${ELEMENT_LABELS[rw.element_stones.element]}`

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.startStage = stage.id
      btn.disabled = busy || !unlocked
      btn.textContent = !unlocked ? 'Chưa mở khóa' : activeStageId === stage.id ? 'Đang chiến đấu' : 'Đánh ải'
      btn.onclick = () => this.handlers.onStartStage(stage.id)

      card.append(head, enemyLine, milestoneLine, rewardLine, btn)
      grid.append(card)
    }

    wrap.append(grid)
    return wrap
  }

  private buildPetsTab(
    profile: PlayerProfile,
    busy: boolean,
    activePetId: string,
  ): HTMLElement {
    const grid = document.createElement('div')
    grid.className = 'pve-pet-grid'

    const tiles = document.createElement('div')
    tiles.className = 'tiles'
    const selected = this.inspected ?? activePetId
    for (const pet of galleryPets) {
      const tile = petTile(pet.id, this.name(pet.id), this.handlers.resolvePetAssets?.(pet.id).spriteUrl)
      tile.setAttribute('aria-pressed', String(selected === pet.id))
      tile.classList.toggle('unowned', !profile.owned_pets[pet.id])
      if (pet.id === activePetId) tile.querySelector('span')!.textContent = 'Xuất trận'
      tile.onclick = () => {
        this.inspected = pet.id
        this.render(profile, busy, this.activeStageId)
      }
      tiles.append(tile)
    }
    grid.append(tiles)
    const owned = profile.owned_pets[selected]
    if (!owned) {
      const source = CATALOG_STAGES.find(stage => stage.milestone_pet_id === selected)
      const card = document.createElement('article')
      card.className = 'pve-pet-card'
      const thumb = buildPetThumb(this.handlers.resolvePetAssets?.(selected).spriteUrl, this.name(selected))
      if (thumb) card.append(thumb)
      const title = document.createElement('strong')
      title.textContent = this.name(selected)
      const hint = document.createElement('p')
      hint.textContent = source ? `Thắng ${source.required_wins} lần tại ải ${source.name} để nhận Pet này.` : 'Chưa sở hữu'
      card.append(title, hint)
      if (source) {
        const show = document.createElement('button')
        show.textContent = 'Xem ải'
        show.onclick = () => {
          this.activeTab = 'campaign'
          this.activeRegionId = source.region_id
          this.render(profile, busy, this.activeStageId)
        }
        card.append(show)
      }
      grid.append(card)
    } else {
      const pet = getPet(owned.pet_id)
      const levelEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
      const evo = nextEvolutionTarget(owned.pet_id)
      const shards = profile.pet_shards[pet.evolution_line] ?? 0
      const stones = profile.element_stones[pet.element]

      const card = document.createElement('article')
      card.className = 'pve-pet-card'
      if (owned.pet_id === activePetId) card.classList.add('is-active')

      const head = document.createElement('div')
      head.className = 'pve-card-head'
      const titleWrap = document.createElement('div')
      titleWrap.className = 'pve-card-title-row'
      const petArt = this.handlers.resolvePetAssets?.(pet.id)
      const thumb = buildPetThumb(petArt?.spriteUrl ?? petArt?.portraitUrl, this.name(pet.id))
      if (thumb) titleWrap.append(thumb)
      const title = document.createElement('strong')
      title.textContent = this.name(pet.id)
      titleWrap.append(title)
      const tier = document.createElement('span')
      tier.className = 'pve-badge'
      tier.textContent = `${ELEMENT_LABELS[pet.element]} · ${petLabel(pet)}`
      head.append(titleWrap, tier)

      const lvLine = document.createElement('small')
      const isMax = owned.level >= CATALOG_PROGRESSION.max_level
      lvLine.textContent = isMax
        ? `Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level} (Tối đa) · EXP dư: ${owned.exp}`
        : `Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level} · EXP: ${owned.exp}/${levelEntry?.exp_to_next ?? 0}`

      const shardLine = document.createElement('small')
      shardLine.textContent = `Mảnh ${ELEMENT_LABELS[pet.element]}: ${shards} · Đá ${ELEMENT_LABELS[pet.element]}: ${stones}`

      const actions = document.createElement('div')
      actions.className = 'pve-pet-actions'

      const selectBtn = document.createElement('button')
      selectBtn.type = 'button'
      selectBtn.disabled = busy || owned.pet_id === activePetId
      selectBtn.textContent = owned.pet_id === activePetId ? 'Đang xuất trận' : 'Chọn xuất trận'
      selectBtn.onclick = () => this.handlers.onSelectActivePet(owned.pet_id)
      actions.append(selectBtn)

      const canLevelUp =
        !isMax &&
        Boolean(levelEntry) &&
        owned.exp >= (levelEntry?.exp_to_next ?? Number.MAX_SAFE_INTEGER) &&
        profile.beri >= (levelEntry?.beri_to_next ?? Number.MAX_SAFE_INTEGER)
      const lvBtn = document.createElement('button')
      lvBtn.type = 'button'
      lvBtn.disabled = busy || !canLevelUp
      lvBtn.textContent = isMax
        ? 'Cấp tối đa'
        : `Lên cấp (${levelEntry?.beri_to_next ?? 0} Beri)`
      lvBtn.onclick = () => this.handlers.onLevelUpPet(owned.pet_id)
      actions.append(lvBtn)

      if (evo) {
        const { target, recipe } = evo
        const canEvolve =
          !profile.owned_pets[target.id] &&
          owned.level >= recipe.min_pet_level &&
          stones >= recipe.element_stones &&
          profile.spirit_essence >= recipe.spirit_essence &&
          profile.guardian_soul >= recipe.guardian_soul &&
          shards >= recipe.pet_shards &&
          profile.beri >= recipe.beri_cost
        const evoBtn = document.createElement('button')
        evoBtn.type = 'button'
        evoBtn.disabled = busy || !canEvolve
        evoBtn.title = `Cần Lv${recipe.min_pet_level}, ${recipe.element_stones} Đá, ${recipe.spirit_essence} Linh Thể, ${recipe.guardian_soul} Hồn Hộ Vệ, ${recipe.pet_shards} Mảnh, ${recipe.beri_cost} Beri`
        evoBtn.textContent = `Tiến hóa → ${this.name(target.id)}`
        evoBtn.onclick = () => this.handlers.onEvolvePet(owned.pet_id)
        actions.append(evoBtn)
      }

      card.append(head, lvLine, shardLine, actions)
      grid.append(card)
    }

    return grid
  }

  private buildOrbsTab(profile: PlayerProfile, busy: boolean): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'pve-tab-body'

    const grid = document.createElement('div')
    grid.className = 'pve-orb-grid'

    for (const orb of CATALOG_PROGRESSION.capture_orbs) {
      const count =
        orb.tier === 1
          ? profile.capture_orbs.tier1
          : orb.tier === 2
            ? profile.capture_orbs.tier2
            : profile.capture_orbs.tier3

      const card = document.createElement('article')
      card.className = 'pve-orb-card'

      const head = document.createElement('div')
      head.className = 'pve-card-head'
      const title = document.createElement('strong')
      title.textContent = orb.name
      const badge = document.createElement('span')
      badge.className = 'pve-badge'
      badge.textContent = `Sở hữu: ${count}`
      head.append(title, badge)

      const rates = document.createElement('small')
      rates.textContent = orb.drop_table.map((d) => `${d.label} (${d.weight_pm / 10}%)`).join(' · ')

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.openOrb = String(orb.tier)
      btn.disabled = busy || count < 1 || profile.beri < orb.beri_open_cost
      btn.textContent = `Mở (${orb.beri_open_cost} Beri)`
      btn.onclick = () => this.handlers.onOpenOrb(orb.tier)

      card.append(head, rates, btn)
      grid.append(card)
    }

    wrap.append(grid)

    if (this.orbHistory.length > 0) {
      const log = document.createElement('div')
      log.className = 'pve-orb-log'
      const heading = document.createElement('strong')
      heading.textContent = 'Lịch sử mở Tinh cầu gần đây'
      log.append(heading)
      const list = document.createElement('ul')
      for (const item of this.orbHistory) {
        const li = document.createElement('li')
        li.textContent = item
        list.append(li)
      }
      log.append(list)
      wrap.append(log)
    }

    return wrap
  }
}
