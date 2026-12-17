import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import { ELEMENT_LABELS } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import type { TowerOverviewPayload } from '../progression/commercial-types'

const TOWERS = [
  { id: 'spire', label: 'Tháp Chiến Thuật (30 Tầng)' },
  { id: 'metal', label: 'Tháp Hệ Kim' },
  { id: 'wood', label: 'Tháp Hệ Mộc' },
  { id: 'water', label: 'Tháp Hệ Thủy' },
  { id: 'fire', label: 'Tháp Hệ Hỏa' },
  { id: 'earth', label: 'Tháp Hệ Thổ' },
]

export interface TowerPanelHandlers {
  onSelectTower(towerId: string): Promise<void>
  onChallengeFloor(towerId: string, floor: number): Promise<void>
  onDailySweep(): Promise<void>
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
}

export class TowerPanel {
  private overview: TowerOverviewPayload | null = null
  private selectedTowerId = 'spire'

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
  }

  render(profile: PlayerProfile, activePetMerit: number, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'commercial-panel'
    wrap.dataset.towerPanel = 'true'

    const head = document.createElement('section')
    head.className = 'commercial-hero-card'
    const highest = this.overview?.highest_spire_floor ?? profile.tower_progress?.highest_spire_floor ?? 0
    head.innerHTML = `<div>
      <h2>Tháp Chiến Thuật & 5 Tháp Nguyên Tố</h2>
      <small>Mỗi tầng sở hữu cơ chế Boss riêng biệt: <strong>Sát Thủ 1 Đòn · Không Hồi Máu</strong>, Pháo Đài Thánh Giáp, Bàn Cờ Băng & Bom 3×3, Gương Gai Phản Đòn, Hư Không Hút Mana!</small>
    </div>`

    const rightControls = document.createElement('div')
    rightControls.className = 'material-slot-row'
    const meritBadge = document.createElement('span')
    meritBadge.className = 'sanctuary-merit-pill'
    meritBadge.textContent = `Chiến Tích Pet Xuất Trận: ${activePetMerit.toLocaleString('vi-VN')} · Tầng Cao Nhất: ${highest}/30`

    const sweepBtn = document.createElement('button')
    sweepBtn.type = 'button'
    sweepBtn.className = 'btn-primary'
    sweepBtn.dataset.towerSweep = 'true'
    sweepBtn.disabled = busy || highest === 0 || Boolean(this.overview?.swept_today)
    sweepBtn.textContent = this.overview?.swept_today
      ? 'Đã Càn Quét Hôm Nay'
      : `Càn Quét Hằng Ngày (${highest} Tầng)`
    sweepBtn.onclick = () => void this.handlers.onDailySweep()

    rightControls.append(meritBadge, sweepBtn)
    head.append(rightControls)
    wrap.append(head)

    // Tower switcher
    const tabs = document.createElement('div')
    tabs.className = 'pet-subtabs'
    for (const t of TOWERS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pet-subtab-btn ${this.selectedTowerId === t.id ? 'is-active' : ''}`
      btn.dataset.towerTab = t.id
      btn.textContent = t.label
      btn.onclick = () => {
        this.selectedTowerId = t.id
        void this.handlers.onSelectTower(t.id)
      }
      tabs.append(btn)
    }
    wrap.append(tabs)

    if (!this.overview) {
      const loading = document.createElement('p')
      loading.className = 'pve-notice'
      loading.textContent = 'Đang tải danh sách tầng Tháp...'
      wrap.append(loading)
      this.host.append(wrap)
      return
    }

    // Show unlocked frontier first + upcoming milestones cleanly
    const grid = document.createElement('div')
    grid.className = 'commercial-grid'
    for (const fl of this.overview.floors) {
      const card = document.createElement('div')
      card.className = `commercial-card ${fl.unlocked && !fl.cleared ? 'is-featured' : ''} ${!fl.unlocked ? 'is-locked' : ''}`
      card.dataset.towerFloor = String(fl.floor)

      const top = document.createElement('div')
      top.style.display = 'flex'
      top.style.justifyContent = 'space-between'
      top.style.alignItems = 'center'
      top.style.gap = '8px'
      const title = document.createElement('strong')
      title.textContent = `Tầng ${fl.floor} · ${fl.enemy_pet_name} (Lv${fl.enemy_level})`
      const el = document.createElement('span')
      el.className = 'pve-badge'
      el.textContent = ELEMENT_LABELS[fl.enemy_element]
      top.append(title, el)

      const mech = document.createElement('span')
      mech.className = `archetype-badge ${fl.archetype === 'one_hit_glass_executioner' ? 'is-onehit' : ''}`
      mech.textContent = fl.mechanic_badge

      const tip = document.createElement('small')
      tip.textContent = fl.counter_tip

      const underMerit = activePetMerit < fl.required_merit
      const meritLine = document.createElement('small')
      meritLine.style.color = underMerit ? '#ff9ea7' : '#8bf5be'
      meritLine.textContent = `Chiến Tích khuyến nghị: ${fl.required_merit.toLocaleString('vi-VN')} ${underMerit ? '(Đang bị Áp Chế!)' : '(Đạt chuẩn ✓)'}`

      const rewards = document.createElement('small')
      rewards.textContent = `Thưởng: +${fl.reward_beri} Beri · +${fl.reward_tower_emblems} Ấn Ký · +${fl.reward_exp_books} Sách EXP${fl.reward_guardian_soul ? ` · +${fl.reward_guardian_soul} Hồn Hộ Vệ · +1 Cổ Ngữ` : ''}`

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = fl.unlocked ? 'btn-primary' : ''
      btn.dataset.challengeTowerFloor = `${fl.tower_id}:${fl.floor}`
      btn.disabled = busy || !fl.unlocked
      btn.textContent = !fl.unlocked
        ? 'Chưa mở khóa'
        : fl.cleared
          ? 'Khiêu Chiến Lại'
          : 'Vào Trận Tháp →'
      btn.onclick = () => void this.handlers.onChallengeFloor(fl.tower_id, fl.floor)

      card.append(top, mech, tip, meritLine, rewards, btn)
      grid.append(card)
    }
    wrap.append(grid)
    this.host.append(wrap)
  }
}
