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

const ORB_SVGS: Record<1 | 2 | 3, string> = {
  1: `<svg width="102" height="102" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orb1" cx="38%" cy="30%" r="68%">
        <stop offset="0%" stop-color="#e3fff3"/>
        <stop offset="45%" stop-color="#35e3a4"/>
        <stop offset="100%" stop-color="#084c40"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="48" r="44" stroke="rgba(102,248,200,0.36)" stroke-width="1.5" stroke-dasharray="6 5"/>
    <circle cx="48" cy="48" r="36" fill="url(#orb1)" stroke="#a8ffe0" stroke-width="2.4"/>
    <ellipse cx="36" cy="32" rx="12" ry="6.5" transform="rotate(-28 36 32)" fill="rgba(255,255,255,0.62)"/>
    <circle cx="48" cy="48" r="22" stroke="rgba(255,255,255,0.38)" stroke-width="1.4" stroke-dasharray="4 4"/>
  </svg>`,
  2: `<svg width="102" height="102" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orb2" cx="38%" cy="28%" r="68%">
        <stop offset="0%" stop-color="#e8f8ff"/>
        <stop offset="44%" stop-color="#4cb6ff"/>
        <stop offset="100%" stop-color="#142b7c"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="48" r="44" stroke="rgba(110,215,255,0.42)" stroke-width="1.6" stroke-dasharray="7 4"/>
    <circle cx="48" cy="48" r="36" fill="url(#orb2)" stroke="#b3e4ff" stroke-width="2.4"/>
    <ellipse cx="36" cy="32" rx="12" ry="6.5" transform="rotate(-26 36 32)" fill="rgba(255,255,255,0.65)"/>
    <path d="M48 20L55 41L76 48L55 55L48 76L41 55L20 48L41 41Z" fill="rgba(255,255,255,0.44)"/>
  </svg>`,
  3: `<svg width="102" height="102" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orb3" cx="38%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#fffbe0"/>
        <stop offset="42%" stop-color="#ffbe47"/>
        <stop offset="100%" stop-color="#872e11"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="48" r="45" stroke="rgba(255,222,120,0.52)" stroke-width="1.8" stroke-dasharray="8 4"/>
    <circle cx="48" cy="48" r="37" fill="url(#orb3)" stroke="#ffefba" stroke-width="2.8"/>
    <ellipse cx="36" cy="31" rx="12" ry="6.5" transform="rotate(-26 36 31)" fill="rgba(255,255,255,0.72)"/>
    <path d="M48 16L56 40L80 48L56 56L48 80L40 56L16 48L40 40Z" fill="rgba(255,252,226,0.72)"/>
  </svg>`,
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
    wrap.className = 'pk-chamber-body'

    const inner = document.createElement('div')
    inner.className = 'pk-chamber-inner'

    // 3 Levitating Astral Orb Shrines over Glowing Magic Pedestals
    const grid = document.createElement('div')
    grid.className = 'pk-orb-trio pk-orb-shrines'

    for (const orb of CATALOG_PROGRESSION.capture_orbs) {
      const count =
        orb.tier === 1
          ? profile.capture_orbs.tier1
          : orb.tier === 2
            ? profile.capture_orbs.tier2
            : profile.capture_orbs.tier3

      const card = document.createElement('article')
      card.className = `pk-room-window pk-orb-shrine orb-tier-${orb.tier}`

      const countBadge = document.createElement('span')
      countBadge.className = 'pk-orb-stock-pill'
      countBadge.textContent = `×${count}`

      const pedestal = document.createElement('div')
      pedestal.className = 'pk-orb-pedestal'
      const orbArt = document.createElement('div')
      orbArt.className = 'pk-orb-float'
      orbArt.innerHTML = ORB_SVGS[orb.tier]
      const ring = document.createElement('div')
      ring.className = 'pk-orb-halo-ring'
      pedestal.append(orbArt, ring)

      const title = document.createElement('h3')
      title.className = 'pk-orb-title'
      title.textContent = orb.name

      const rateChips = document.createElement('div')
      rateChips.className = 'pk-loot-chips'
      for (const drop of orb.drop_table.slice(0, 3)) {
        const chip = document.createElement('span')
        chip.className = 'pk-loot-chip'
        chip.textContent = `${drop.label} ${(drop.weight_pm / 10).toFixed(0)}%`
        rateChips.append(chip)
      }

      const actions = document.createElement('div')
      actions.className = 'pk-orb-actions'

      const open1 = document.createElement('button')
      open1.type = 'button'
      open1.className = 'pk-btn-gold'
      open1.dataset.openOrb = String(orb.tier)
      open1.disabled = busy || count < 1 || profile.beri < orb.beri_open_cost
      open1.textContent = `Mở ×1 (${orb.beri_open_cost})`
      open1.onclick = () => this.handlers.onOpenOrb(orb.tier, 1)

      const batchCount = Math.min(5, count)
      const open5 = document.createElement('button')
      open5.type = 'button'
      open5.className = 'pk-btn-cyan'
      open5.dataset.openOrbBatch = String(orb.tier)
      open5.disabled =
        busy || count < 2 || profile.beri < orb.beri_open_cost * Math.max(2, batchCount)
      open5.textContent = count >= 2 ? `×${batchCount}` : '×5'
      open5.onclick = () => this.handlers.onOpenOrb(orb.tier, Math.max(2, batchCount))

      actions.append(open1, open5)
      card.append(countBadge, pedestal, title, rateChips, actions)
      grid.append(card)
    }

    inner.append(grid)

    if (this.latestPulls.length > 0) {
      const revealSection = document.createElement('section')
      revealSection.className = 'pk-room-window pk-summon-reveal-box'
      revealSection.dataset.orbReveal = 'true'
      revealSection.dataset.summonReveal = 'true'

      const head = document.createElement('div')
      head.className = 'pk-room-header'
      const hTitle = document.createElement('strong')
      hTitle.className = 'pk-room-title'
      hTitle.textContent = `✦ Kết Quả Triệu Hồi (${this.latestPulls.length})`
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.className = 'pk-btn-soft'
      clearBtn.textContent = 'Đóng'
      clearBtn.onclick = () => {
        this.latestPulls = []
        this.render(profile, busy)
      }
      head.append(hTitle, clearBtn)

      const revealGrid = document.createElement('div')
      revealGrid.className = 'orb-reveal-grid'
      for (const item of this.latestPulls) {
        const reward = item.outcome.reward
        const tile = document.createElement('article')
        tile.dataset.summonCard = 'true'
        if (reward.kind === 'pet') {
          const pet = getPet(reward.grant.pet_id)
          const art = this.handlers.resolvePetAssets?.(pet.id)
          const isNew = reward.grant.kind === 'unlocked_new'
          tile.className = `pk-codex-tile ${isNew ? 'is-owned' : ''}`
          tile.dataset.rank = pet.rank
          const imgUrl = art?.spriteUrl ?? art?.portraitUrl
          if (imgUrl) {
            const img = document.createElement('img')
            img.src = imgUrl
            img.alt = pet.name
            img.onerror = () => img.remove()
            tile.append(img)
          }
          const name = document.createElement('strong')
          name.textContent = art?.displayName ?? pet.name
          const meta = document.createElement('small')
          meta.textContent = `${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]}`
          const result = document.createElement('small')
          result.style.color = isNew ? '#62efb2' : '#ffd986'
          result.textContent =
            reward.grant.kind === 'unlocked_new'
              ? '★ Mới'
              : `+${reward.grant.shards_awarded} Mảnh`
          tile.append(name, meta, result)
        } else {
          tile.className = 'pk-codex-tile'
          const name = document.createElement('strong')
          const meta = document.createElement('small')
          if (reward.kind === 'pet_shard') {
            const pet = getPet(reward.pet_id)
            const art = this.handlers.resolvePetAssets?.(pet.id)
            const imgUrl = art?.spriteUrl ?? art?.portraitUrl
            if (imgUrl) {
              const img = document.createElement('img')
              img.src = imgUrl
              img.alt = pet.name
              img.onerror = () => img.remove()
              tile.append(img)
            }
            name.textContent = `Mảnh ${art?.displayName ?? pet.name}`
            meta.textContent = `+${reward.amount}`
          } else if (reward.kind === 'element_stone') {
            name.textContent = `Đá ${ELEMENT_LABELS[reward.element]}`
            meta.textContent = `+${reward.amount}`
          } else if (reward.kind === 'spirit_essence') {
            name.textContent = 'Linh Thể'
            meta.textContent = `+${reward.amount}`
          } else if (reward.kind === 'guardian_soul') {
            name.textContent = 'Hồn Hộ Vệ'
            meta.textContent = `+${reward.amount}`
          } else {
            name.textContent = 'Vàng'
            meta.textContent = `+${reward.amount.toLocaleString('vi-VN')}`
          }
          meta.style.color = '#ffd986'
          tile.append(name, meta)
        }
        revealGrid.append(tile)
      }

      revealSection.append(head, revealGrid)
      inner.append(revealSection)
    }

    if (this.history.length > 0) {
      const logBox = document.createElement('div')
      logBox.className = 'pk-orb-ticker'
      const list = document.createElement('ul')
      list.className = 'orb-log pve-orb-log'
      for (const line of this.history.slice(0, 3)) {
        const li = document.createElement('li')
        li.textContent = line
        list.append(li)
      }
      logBox.append(list)
      inner.append(logBox)
    }

    wrap.append(inner)
    this.host.append(wrap)
  }
}
