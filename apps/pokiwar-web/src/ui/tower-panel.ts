import type { AssetManifestResolver, ResolvedPetAssets } from '../assets/manifest-resolver'
import { shouldFlipPetArt } from '../combat/bespoke-registry'
import { ELEMENT_LABELS, getPet } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import type { TowerOverviewPayload } from '../progression/commercial-types'
import { mountLivePetStage } from './live-pet-stage'

const TOWERS = [
  { id: 'spire', label: 'Tháp Cổ 30T', glyph: '❖' },
  { id: 'metal', label: 'Tháp Kim', glyph: '⚔' },
  { id: 'wood', label: 'Tháp Mộc', glyph: '✦' },
  { id: 'water', label: 'Tháp Thủy', glyph: '◈' },
  { id: 'fire', label: 'Tháp Hỏa', glyph: '🔥' },
  { id: 'earth', label: 'Tháp Thổ', glyph: '⬡' },
]

export interface TowerPanelHandlers {
  onSelectTower(towerId: string): Promise<void>
  onChallengeFloor(towerId: string, floor: number): Promise<void>
  onDailySweep(): Promise<void>
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
  assetResolver?: AssetManifestResolver
}

export class TowerPanel {
  private overview: TowerOverviewPayload | null = null
  private selectedTowerId = 'spire'
  private selectedFloor: number | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: TowerPanelHandlers,
  ) {}

  getSelectedTowerId(): string {
    return this.selectedTowerId
  }

  setOverview(overview: TowerOverviewPayload): void {
    this.overview = overview
    this.selectedTowerId = overview.tower_id
    const frontier =
      overview.floors.find((f) => f.unlocked && !f.cleared) ??
      overview.floors.find((f) => f.unlocked) ??
      overview.floors[0]
    this.selectedFloor = frontier?.floor ?? null
  }

  render(profile: PlayerProfile, activePetMerit: number, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-spire-stage'
    wrap.dataset.towerPanel = 'true'

    const highest = this.overview?.highest_spire_floor ?? profile.tower_progress?.highest_spire_floor ?? 0

    // Top Spire Elemental Crest Bar + Daily Sweep Action
    const topRow = document.createElement('div')
    topRow.className = 'pk-spire-topbar'

    const tabs = document.createElement('div')
    tabs.className = 'pk-seg-tabs'
    for (const t of TOWERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.selectedTowerId === t.id ? 'is-active' : ''
      btn.dataset.towerTab = t.id
      btn.textContent = `${t.glyph} ${t.label}`
      btn.onclick = () => {
        this.selectedTowerId = t.id
        void this.handlers.onSelectTower(t.id)
      }
      tabs.append(btn)
    }

    const rightControls = document.createElement('div')
    rightControls.className = 'pk-spire-top-actions'

    const meritBadge = document.createElement('span')
    meritBadge.className = 'pk-merit-tag is-ready'
    meritBadge.textContent = `⚔ Chiến Tích ${activePetMerit.toLocaleString('vi-VN')} · Đỉnh Tầng ${highest}/30`

    const sweepBtn = document.createElement('button')
    sweepBtn.type = 'button'
    sweepBtn.className = 'pk-btn-gold'
    sweepBtn.dataset.towerSweep = 'true'
    sweepBtn.disabled = busy || highest === 0 || Boolean(this.overview?.swept_today)
    sweepBtn.textContent = this.overview?.swept_today ? '✓ Đã Càn Quét' : `Càn Quét (${highest}T)`
    sweepBtn.onclick = () => void this.handlers.onDailySweep()

    rightControls.append(meritBadge, sweepBtn)
    topRow.append(tabs, rightControls)
    wrap.append(topRow)

    if (!this.overview || this.overview.floors.length === 0) {
      const loading = document.createElement('div')
      loading.className = 'pk-room-window'
      loading.style.padding = '36px'
      loading.style.textAlign = 'center'
      loading.textContent = 'Đang kết nối Tháp Cổ Ngũ Hành...'
      wrap.append(loading)
      this.host.append(wrap)
      return
    }

    const activeFloor =
      this.overview.floors.find((f) => f.floor === this.selectedFloor) ??
      this.overview.floors.find((f) => f.unlocked && !f.cleared) ??
      this.overview.floors[0]
    this.selectedFloor = activeFloor.floor

    // 2-Column Scenic Fantasy Spire: Left Ascending Floor Ladder | Right Grand Boss Altar
    const body = document.createElement('div')
    body.className = 'pk-spire-layout'

    const ladder = document.createElement('aside')
    ladder.className = 'pk-spire-ladder'
    for (const fl of this.overview.floors) {
      const row = document.createElement('button')
      row.type = 'button'
      row.className = `pk-spire-step ${fl.floor === activeFloor.floor ? 'is-selected' : ''} ${fl.cleared ? 'is-cleared' : ''} ${!fl.unlocked ? 'is-locked' : ''} ${fl.archetype === 'one_hit_glass_executioner' ? 'is-onehit' : ''}`
      row.dataset.towerFloor = String(fl.floor)

      const num = document.createElement('span')
      num.className = 'pk-spire-floor-num'
      num.textContent = `T${fl.floor}`

      const thumb = document.createElement('div')
      thumb.className = 'pk-spire-thumb'
      const art = this.handlers.resolvePetAssets?.(fl.enemy_pet_id)
      const imgUrl = art?.portraitUrl ?? art?.spriteUrl
      if (imgUrl) {
        const im = document.createElement('img')
        im.src = imgUrl
        im.alt = fl.enemy_pet_name
        const catPet = getPet(fl.enemy_pet_id)
        if (shouldFlipPetArt(fl.enemy_pet_id, 'left', catPet.native_facing)) {
          im.className = 'is-flipped'
        }
        im.onerror = () => im.remove()
        thumb.append(im)
      }

      const meta = document.createElement('div')
      meta.className = 'pk-spire-step-meta'
      const nm = document.createElement('strong')
      nm.textContent = fl.enemy_pet_name
      const sub = document.createElement('span')
      sub.textContent = `${ELEMENT_LABELS[fl.enemy_element]} · ⚔ ${fl.required_merit.toLocaleString('vi-VN')}`
      meta.append(nm, sub)

      const stateIcon = document.createElement('span')
      stateIcon.className = 'pk-spire-step-state'
      stateIcon.textContent = fl.cleared ? '★' : fl.unlocked ? '▶' : '🔒'

      row.append(num, thumb, meta, stateIcon)
      row.onclick = () => {
        this.selectedFloor = fl.floor
        this.render(profile, activePetMerit, busy)
      }
      ladder.append(row)
    }

    // Right Grand Spire Boss Altar
    const altar = document.createElement('section')
    altar.className = 'pk-room-window pk-spire-altar'

    const altarHead = document.createElement('div')
    altarHead.className = 'pk-room-header'
    const aTitle = document.createElement('div')
    aTitle.className = 'pk-room-title'
    aTitle.textContent = `Tầng ${activeFloor.floor} · ${activeFloor.enemy_pet_name} (Lv.${activeFloor.enemy_level})`
    const mechCrest = document.createElement('span')
    mechCrest.className = `archetype-badge ${activeFloor.archetype === 'one_hit_glass_executioner' ? 'is-onehit' : ''}`
    mechCrest.textContent = activeFloor.mechanic_badge
    altarHead.append(aTitle, mechCrest)

    const stageWrap = document.createElement('div')
    stageWrap.className = 'pk-spire-boss-stage'

    const pedestal = document.createElement('div')
    pedestal.className = 'pk-thruster-stage pk-spire-pedestal'
    const beams = document.createElement('div')
    beams.className = 'pk-thruster-beams'
    const ring = document.createElement('div')
    ring.className = 'pk-thruster-ring'
    pedestal.append(beams, ring)
    const bossArt = this.handlers.resolvePetAssets?.(activeFloor.enemy_pet_id)
    mountLivePetStage(pedestal, {
      slot: 'pve-enemy',
      petId: activeFloor.enemy_pet_id,
      assetResolver: this.handlers.assetResolver,
      size: 184,
      facing: 'left',
      fallbackImgUrl: bossArt?.spriteUrl ?? bossArt?.portraitUrl,
      alt: activeFloor.enemy_pet_name,
      interactive: true,
    })

    const underMerit = activePetMerit < activeFloor.required_merit
    const meritRatio = Math.min(100, Math.round((activePetMerit / Math.max(1, activeFloor.required_merit)) * 100))

    const gaugeBox = document.createElement('div')
    gaugeBox.className = 'pk-spire-merit-gauge'
    const gaugeHead = document.createElement('div')
    gaugeHead.className = 'pk-spire-merit-row'
    const mLeft = document.createElement('span')
    mLeft.textContent = `⚔ Chiến Tích: ${activePetMerit.toLocaleString('vi-VN')} / ${activeFloor.required_merit.toLocaleString('vi-VN')}`
    const mRight = document.createElement('strong')
    mRight.className = underMerit ? 'is-warn' : 'is-ready'
    mRight.textContent = underMerit ? 'Đang bị Áp Chế' : 'Đạt chuẩn ✓'
    gaugeHead.append(mLeft, mRight)
    const track = document.createElement('div')
    track.className = 'pity-bar-track'
    const fill = document.createElement('div')
    fill.className = `pity-bar-fill ${underMerit ? 'is-warn' : ''}`
    fill.style.width = `${meritRatio}%`
    track.append(fill)
    gaugeBox.append(gaugeHead, track)

    const lootRow = document.createElement('div')
    lootRow.className = 'pk-loot-chips'
    const lootItems: string[] = [
      `💰 +${activeFloor.reward_beri} Vàng`,
      `💠 +${activeFloor.reward_tower_emblems} Ấn Ký`,
      `📘 +${activeFloor.reward_exp_books} Sách EXP`,
    ]
    if (activeFloor.reward_guardian_soul) {
      lootItems.push(`✨ +${activeFloor.reward_guardian_soul} Hồn Hộ Vệ`)
    }
    for (const txt of lootItems) {
      const chip = document.createElement('span')
      chip.className = 'pk-loot-chip'
      chip.textContent = txt
      lootRow.append(chip)
    }

    const ctaRow = document.createElement('div')
    ctaRow.className = 'pk-spire-cta-row'
    const tipTag = document.createElement('span')
    tipTag.className = 'pk-boss-meta-line'
    tipTag.textContent = `${ELEMENT_LABELS[activeFloor.enemy_element]} · ${activeFloor.counter_tip}`

    const challengeBtn = document.createElement('button')
    challengeBtn.type = 'button'
    challengeBtn.className = activeFloor.unlocked ? 'pk-btn-battle' : 'pk-btn-soft'
    challengeBtn.dataset.challengeTowerFloor = `${activeFloor.tower_id}:${activeFloor.floor}`
    challengeBtn.disabled = busy || !activeFloor.unlocked
    challengeBtn.textContent = !activeFloor.unlocked
      ? '🔒 Chưa mở'
      : activeFloor.cleared
        ? 'Khiêu chiến lại'
        : 'Vào trận'
    challengeBtn.onclick = () => void this.handlers.onChallengeFloor(activeFloor.tower_id, activeFloor.floor)

    ctaRow.append(tipTag, challengeBtn)
    stageWrap.append(pedestal, gaugeBox, lootRow, ctaRow)
    altar.append(altarHead, stageWrap)

    body.append(ladder, altar)
    wrap.append(body)
    this.host.append(wrap)
  }
}
