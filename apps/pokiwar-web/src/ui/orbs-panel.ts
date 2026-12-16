import { CATALOG_PROGRESSION } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'

export interface OrbsPanelHandlers {
  onOpenOrb(tier: 1 | 2 | 3, count: number): void
}

export class OrbsPanel {
  private history: string[] = []

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: OrbsPanelHandlers,
  ) {}

  pushLog(entry: string): void {
    this.history = [entry, ...this.history].slice(0, 12)
  }

  clearLog(): void {
    this.history = []
  }

  render(profile: PlayerProfile, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pve-tab-body'

    const intro = document.createElement('p')
    intro.className = 'pve-region-desc'
    intro.textContent =
      'Tinh cầu mở ngoài trận theo bảng xác suất 1000‰ minh bạch. Khi nhận Pet đã sở hữu, hệ thống tự động quy đổi sang Mảnh Pet tiến hóa.'
    wrap.append(intro)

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

      const rates = document.createElement('ul')
      rates.className = 'orb-rates'
      for (const drop of orb.drop_table) {
        const li = document.createElement('li')
        li.textContent = `${drop.label}: ${(drop.weight_pm / 10).toFixed(1)}%`
        rates.append(li)
      }

      const actions = document.createElement('div')
      actions.className = 'pve-pet-actions'

      const open1 = document.createElement('button')
      open1.type = 'button'
      open1.dataset.openOrb = String(orb.tier)
      open1.disabled = busy || count < 1 || profile.beri < orb.beri_open_cost
      open1.textContent = `Mở x1 (${orb.beri_open_cost} Beri)`
      open1.onclick = () => this.handlers.onOpenOrb(orb.tier, 1)
      actions.append(open1)

      const batchCount = Math.min(5, count)
      const open5 = document.createElement('button')
      open5.type = 'button'
      open5.dataset.openOrbBatch = String(orb.tier)
      open5.disabled =
        busy || count < 2 || profile.beri < orb.beri_open_cost * Math.max(2, batchCount)
      open5.textContent =
        count >= 2
          ? `Mở x${batchCount} (${orb.beri_open_cost * batchCount} Beri)`
          : 'Mở nhanh (cần >= 2)'
      open5.onclick = () => this.handlers.onOpenOrb(orb.tier, Math.max(2, batchCount))
      actions.append(open5)

      card.append(head, rates, actions)
      grid.append(card)
    }

    wrap.append(grid)

    if (this.history.length > 0) {
      const log = document.createElement('div')
      log.className = 'pve-orb-log'
      const heading = document.createElement('strong')
      heading.textContent = 'Kết quả triệu hồi gần đây'
      log.append(heading)
      const list = document.createElement('ul')
      for (const item of this.history) {
        const li = document.createElement('li')
        li.textContent = item
        list.append(li)
      }
      log.append(list)
      wrap.append(log)
    }

    this.host.append(wrap)
  }
}
