import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  getPet,
  petLabel,
} from '../combat/catalog'
import type { OrbOpenOutcome, PlayerProfile } from '../progression/adapter'

export interface OrbsPanelHandlers {
  onOpenOrb(tier: 1 | 2 | 3, count: number): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
}

interface SummonRevealItem {
  tier: 1 | 2 | 3
  outcome: OrbOpenOutcome
}

export class OrbsPanel {
  private history: string[] = []
  private latestPulls: SummonRevealItem[] = []

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: OrbsPanelHandlers,
  ) {}

  pushLog(entry: string): void {
    this.history = [entry, ...this.history].slice(0, 12)
  }

  setLatestPulls(tier: 1 | 2 | 3, outcomes: OrbOpenOutcome[]): void {
    this.latestPulls = outcomes.map((outcome) => ({ tier, outcome }))
  }

  clearLog(): void {
    this.history = []
    this.latestPulls = []
  }

  render(profile: PlayerProfile, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pve-tab-body summon-altar-wrap pk-chamber-scroll'

    const banner = document.createElement('div')
    banner.className = 'summon-altar-banner'
    const bannerTitle = document.createElement('strong')
    bannerTitle.textContent = 'Đài Triệu Hồi Tinh Cầu Ngũ Hành'
    const intro = document.createElement('p')
    intro.className = 'pve-region-desc'
    intro.textContent =
      'Tinh cầu mở ngoài trận theo bảng xác suất 1000‰ minh bạch (luôn rơi Dạng 1 theo bậc). Khi nhận Pet đã sở hữu, hệ thống tự động quy đổi sang Mảnh Pet theo 11 bậc (D +8 · C +10 · B +12 · A +15 · S +25 · Ancient +100).'
    banner.append(bannerTitle, intro)
    wrap.append(banner)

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
      card.className = `pve-orb-card orb-tier-${orb.tier}`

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
      open1.className = 'btn-primary'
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

    if (this.latestPulls.length > 0) {
      const revealSection = document.createElement('section')
      revealSection.className = 'summon-reveal-section'
      revealSection.dataset.summonReveal = 'true'
      const revealHead = document.createElement('div')
      revealHead.className = 'section-head'
      const heading = document.createElement('h4')
      heading.textContent = `Ánh Sáng Triệu Hồi (${this.latestPulls.length} kết quả)`
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.className = 'btn-ghost'
      clearBtn.textContent = 'Ẩn thẻ vừa mở'
      clearBtn.onclick = () => {
        this.latestPulls = []
        this.render(profile, busy)
      }
      revealHead.append(heading, clearBtn)
      revealSection.append(revealHead)

      const revealGrid = document.createElement('div')
      revealGrid.className = 'summon-reveal-grid'
      for (const { tier, outcome } of this.latestPulls) {
        revealGrid.append(this.buildRevealCard(tier, outcome))
      }
      revealSection.append(revealGrid)
      wrap.append(revealSection)
    }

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

  private buildRevealCard(tier: 1 | 2 | 3, outcome: OrbOpenOutcome): HTMLElement {
    const reward = outcome.reward
    const card = document.createElement('article')
    card.className = 'summon-reveal-card'
    card.dataset.summonCard = reward.kind
    card.dataset.orbTier = String(tier)

    if (reward.kind === 'pet') {
      const pet = getPet(reward.grant.pet_id)
      const art = this.handlers.resolvePetAssets?.(pet.id)
      const isDuplicate = reward.grant.kind === 'converted_duplicate_to_shards'
      card.dataset.element = pet.element
      card.dataset.rank = pet.rank
      card.dataset.form = String(pet.form)
      card.classList.add('rank-frame', isDuplicate ? 'is-duplicate' : 'is-new-pet')

      const stamp = document.createElement('span')
      stamp.className = `summon-stamp ${isDuplicate ? 'is-shard' : 'is-new'}`
      stamp.textContent =
        reward.grant.kind === 'converted_duplicate_to_shards'
          ? `TRÙNG · +${reward.grant.shards_awarded} MẢNH`
          : 'MỚI!'
      card.append(stamp)

      const imgUrl = art?.portraitUrl ?? art?.spriteUrl
      if (imgUrl) {
        const img = document.createElement('img')
        img.className = 'summon-pet-art'
        img.src = imgUrl
        img.alt = pet.name
        img.onerror = () => img.remove()
        card.append(img)
      }

      const title = document.createElement('strong')
      title.textContent = art?.displayName ?? pet.name
      const sub = document.createElement('small')
      sub.textContent = `${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]}`
      card.append(title, sub)
      return card
    }

    if (reward.kind === 'pet_shard') {
      const pet = getPet(reward.pet_id)
      const art = this.handlers.resolvePetAssets?.(pet.id)
      card.dataset.element = pet.element
      const stamp = document.createElement('span')
      stamp.className = 'summon-stamp is-shard'
      stamp.textContent = `MẢNH TIẾN HÓA`
      card.append(stamp)
      const imgUrl = art?.portraitUrl ?? art?.spriteUrl
      if (imgUrl) {
        const img = document.createElement('img')
        img.className = 'summon-pet-art'
        img.src = imgUrl
        img.alt = pet.name
        img.onerror = () => img.remove()
        card.append(img)
      }
      const title = document.createElement('strong')
      title.textContent = `+${reward.amount} Mảnh ${pet.name}`
      const sub = document.createElement('small')
      sub.textContent = `Nhánh ${reward.evolution_line}`
      card.append(title, sub)
      return card
    }

    const stamp = document.createElement('span')
    stamp.className = 'summon-stamp is-resource'
    stamp.textContent = `TINH CẦU C${tier}`
    const title = document.createElement('strong')
    const sub = document.createElement('small')
    if (reward.kind === 'element_stone') {
      card.dataset.element = reward.element
      title.textContent = `+${reward.amount} Đá ${ELEMENT_LABELS[reward.element]}`
      sub.textContent = 'Nguyên liệu tiến hóa & chế tạo thẻ'
    } else if (reward.kind === 'spirit_essence') {
      title.textContent = `+${reward.amount} Linh Thể`
      sub.textContent = 'Nguyên liệu tiến hóa Dạng 2 & Dạng 3'
    } else if (reward.kind === 'guardian_soul') {
      title.textContent = `+${reward.amount} Hồn Hộ Vệ`
      sub.textContent = 'Nguyên liệu tiến hóa Dạng 3 & Chế tạo thẻ S+'
    } else {
      title.textContent = `+${reward.amount} Beri`
      sub.textContent = 'Tiền tệ nâng cấp & mở Tinh Cầu'
    }
    card.append(stamp, title, sub)
    return card
  }
}
