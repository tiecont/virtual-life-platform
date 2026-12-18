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
  1: `<svg width="86" height="86" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orb1" cx="38%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#c9ffea"/>
        <stop offset="48%" stop-color="#35d49a"/>
        <stop offset="100%" stop-color="#0b4f41"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="48" r="38" fill="url(#orb1)" stroke="#9affd8" stroke-width="2.2"/>
    <ellipse cx="36" cy="33" rx="11" ry="6" transform="rotate(-28 36 33)" fill="rgba(255,255,255,0.52)"/>
    <circle cx="48" cy="48" r="24" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" stroke-dasharray="4 4"/>
  </svg>`,
  2: `<svg width="86" height="86" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orb2" cx="38%" cy="30%" r="68%">
        <stop offset="0%" stop-color="#d8f2ff"/>
        <stop offset="46%" stop-color="#4ba6ff"/>
        <stop offset="100%" stop-color="#172d78"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="48" r="38" fill="url(#orb2)" stroke="#9fd8ff" stroke-width="2.4"/>
    <ellipse cx="36" cy="33" rx="12" ry="6.5" transform="rotate(-26 36 33)" fill="rgba(255,255,255,0.56)"/>
    <path d="M48 22L54 42L74 48L54 54L48 74L42 54L22 48L42 42Z" fill="rgba(255,255,255,0.34)"/>
  </svg>`,
  3: `<svg width="86" height="86" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orb3" cx="38%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#fff9db"/>
        <stop offset="44%" stop-color="#f7b74a"/>
        <stop offset="100%" stop-color="#7c3214"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="48" r="39" fill="url(#orb3)" stroke="#ffe7a6" stroke-width="2.6"/>
    <ellipse cx="36" cy="32" rx="12" ry="6.5" transform="rotate(-26 36 32)" fill="rgba(255,255,255,0.65)"/>
    <path d="M48 18L55 41L78 48L55 55L48 78L41 55L18 48L41 41Z" fill="rgba(255,248,214,0.62)"/>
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

    const grid = document.createElement('div')
    grid.className = 'pk-orb-trio'

    for (const orb of CATALOG_PROGRESSION.capture_orbs) {
      const count =
        orb.tier === 1
          ? profile.capture_orbs.tier1
          : orb.tier === 2
            ? profile.capture_orbs.tier2
            : profile.capture_orbs.tier3

      const card = document.createElement('article')
      card.className = `pk-glass pk-orb-card orb-tier-${orb.tier}`

      const orbArt = document.createElement('div')
      orbArt.innerHTML = ORB_SVGS[orb.tier]

      const title = document.createElement('h3')
      title.textContent = orb.name

      const ownedPill = document.createElement('span')
      ownedPill.className = 'pk-capture-pill'
      ownedPill.textContent = `Đang có: ${count}`

      const rateChips = document.createElement('div')
      rateChips.className = 'pk-cost-row'
      rateChips.style.justifyContent = 'center'
      for (const drop of orb.drop_table) {
        const chip = document.createElement('span')
        chip.className = 'pk-cost-chip'
        chip.textContent = `${drop.label} ${(drop.weight_pm / 10).toFixed(0)}%`
        rateChips.append(chip)
      }

      const actions = document.createElement('div')
      actions.style.display = 'flex'
      actions.style.gap = '8px'
      actions.style.width = '100%'

      const open1 = document.createElement('button')
      open1.type = 'button'
      open1.className = 'pk-btn-gold'
      open1.style.flex = '1'
      open1.style.padding = '9px 12px'
      open1.dataset.openOrb = String(orb.tier)
      open1.disabled = busy || count < 1 || profile.beri < orb.beri_open_cost
      open1.textContent = `Mở ×1 (${orb.beri_open_cost} Beri)`
      open1.onclick = () => this.handlers.onOpenOrb(orb.tier, 1)

      const batchCount = Math.min(5, count)
      const open5 = document.createElement('button')
      open5.type = 'button'
      open5.className = 'pk-btn-soft'
      open5.style.padding = '9px 12px'
      open5.dataset.openOrbBatch = String(orb.tier)
      open5.disabled =
        busy || count < 2 || profile.beri < orb.beri_open_cost * Math.max(2, batchCount)
      open5.textContent = count >= 2 ? `Mở ×${batchCount}` : 'Mở nhanh'
      open5.onclick = () => this.handlers.onOpenOrb(orb.tier, Math.max(2, batchCount))

      actions.append(open1, open5)
      card.append(orbArt, title, ownedPill, rateChips, actions)
      grid.append(card)
    }

    inner.append(grid)

    if (this.latestPulls.length > 0) {
      const revealSection = document.createElement('section')
      revealSection.className = 'pk-glass'
      revealSection.style.padding = '16px 20px'
      revealSection.dataset.orbReveal = 'true'
      revealSection.dataset.summonReveal = 'true'

      const head = document.createElement('div')
      head.style.display = 'flex'
      head.style.justifyContent = 'space-between'
      head.style.alignItems = 'center'
      head.style.marginBottom = '10px'
      const hTitle = document.createElement('strong')
      hTitle.style.color = '#ffd986'
      hTitle.textContent = `Kết Quả Triệu Hồi (${this.latestPulls.length} Linh Thú)`
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.className = 'pk-btn-soft'
      clearBtn.style.padding = '4px 10px'
      clearBtn.style.fontSize = '11px'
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
              ? 'Mở Khóa Mới'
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
            meta.textContent = `+${reward.amount} Mảnh`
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
            name.textContent = 'Beri'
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
      logBox.className = 'pk-glass'
      logBox.style.padding = '12px 18px'
      const h = document.createElement('strong')
      h.style.fontSize = '12px'
      h.style.color = '#ffd986'
      h.textContent = 'Nhật Ký Triệu Hồi Gần Nhất'
      const list = document.createElement('ul')
      list.className = 'orb-log pve-orb-log'
      list.style.margin = '6px 0 0'
      for (const line of this.history.slice(0, 6)) {
        const li = document.createElement('li')
        li.textContent = line
        list.append(li)
      }
      logBox.append(h, list)
      inner.append(logBox)
    }

    wrap.append(inner)
    this.host.append(wrap)
  }
}
