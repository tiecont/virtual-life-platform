import type { ResolvedArenaAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
} from '../combat/catalog'
import { nextEvolutionTarget, type PlayerProfile } from '../progression/adapter'
import type { PlayerAccount, PvpRatingRecord } from '../progression/server-client'
import type { MaterialReturnContext } from '../app/state'
import { buildHeroSanctuary } from './hero-sanctuary'

export type HubTab =
  | 'campaign'
  | 'tower'
  | 'world_boss'
  | 'coop'
  | 'pets'
  | 'banners'
  | 'shop'
  | 'cards'
  | 'orbs'
  | 'codex'
  | 'quests'
  | 'pvp'
  | 'leaderboard'

export interface HubShellHandlers {
  onSelectTab(tab: HubTab): void
  onUpgradeGuest(username: string, password: string, displayName: string): Promise<void>
  onLogout(): void
  onReloadAssets(): void
  onToggleDevTools(): void
  onOpenSettings?(): void
  onQuickStudioDuel?(playerPetId: string, opponentPetId: string): void
  onOpenResourceSource?(resourceKey: string, deficit: number): void
  onReturnToPetUpgrade?(): void
  onDismissReturnContext?(): void
  onClaimCheckin?(): void
  onClaimAllMail?(): void
  onStartExpedition?(): void
  onClaimExpedition?(slotId: string): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
  resolveArenaAssets?(regionId: string): ResolvedArenaAssets
}

const NAV_ITEMS: { id: HubTab; label: string; iconSvg: string }[] = [
  {
    id: 'campaign',
    label: 'Bản Đồ',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/></svg>',
  },
  {
    id: 'pets',
    label: 'Linh Thú',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/></svg>',
  },
  {
    id: 'banners',
    label: 'Triệu Hồi',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9"/></svg>',
  },
  {
    id: 'orbs',
    label: 'Tinh Cầu',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><circle cx="12" cy="12" r="3"/></svg>',
  },
  {
    id: 'cards',
    label: 'Thẻ Kỹ',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 9h6M9 13h6"/></svg>',
  },
  {
    id: 'tower',
    label: 'Tháp Cổ',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 21h10M9 21V9l3-6 3 6v12M8 13h8"/></svg>',
  },
  {
    id: 'world_boss',
    label: 'Boss TG',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 17l3-10 5 4 5-4 3 10z"/><path d="M6 20h12"/></svg>',
  },
  {
    id: 'coop',
    label: 'Phòng Boss',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 11a4 4 0 1 0-8 0"/><path d="M3 20c1.5-3.5 5-5 9-5s7.5 1.5 9 5"/></svg>',
  },
  {
    id: 'pvp',
    label: 'Đấu Trường',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/></svg>',
  },
  {
    id: 'shop',
    label: 'Tiệm Đồ',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="6 3 18 3 22 9 12 21 2 9"/></svg>',
  },
  {
    id: 'quests',
    label: 'Nhiệm Vụ',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 4h12v16l-6-3-6 3z"/></svg>',
  },
  {
    id: 'codex',
    label: 'Sổ Tay',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h7M8 11h7"/></svg>',
  },
  {
    id: 'leaderboard',
    label: 'Bảng Vàng',
    iconSvg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 21h8M12 17v4M5 4h14v5a7 7 0 0 1-14 0z"/></svg>',
  },
]

export class HubShell {
  private activeTab: HubTab = 'campaign'
  private showUpgradeModal = false
  private showVaultDrawer = false
  private upgradeError = ''
  private upgrading = false
  private claimableQuestsCount = 0
  private immersiveSanctuary = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: HubShellHandlers,
    private readonly footerHost?: HTMLElement,
  ) {}

  setClaimableQuestsCount(count: number): void {
    this.claimableQuestsCount = Math.max(0, count)
  }

  getActiveTab(): HubTab {
    return this.activeTab
  }

  setActiveTab(tab: HubTab): void {
    this.activeTab = tab
    if (tab !== 'campaign') this.immersiveSanctuary = false
  }

  render(options: {
    account: PlayerAccount | null
    profile: PlayerProfile
    rating: PvpRatingRecord | null
    backendMode: 'server' | 'local'
    devToolsOpen: boolean
    busy: boolean
    accountMerit?: number
    accountRankTitle?: string
    returnContext?: MaterialReturnContext | null
  }): void {
    const { account, profile, rating, backendMode, devToolsOpen, busy } = options
    const stones = profile.element_stones
    const orbs = profile.capture_orbs
    const totalOrbs = orbs.tier1 + orbs.tier2 + orbs.tier3
    const totalStones = stones.metal + stones.wood + stones.water + stones.fire + stones.earth
    const activePetId =
      profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? getDefaultStarterPetId()
    const avatarArt = this.handlers.resolvePetAssets?.(activePetId)

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-hub-top-stack'

    // 1. Sleek Top RPG Status Bar
    const topHud = document.createElement('div')
    topHud.className = 'pk-top-hud'

    // Left: Trainer Avatar Medallion + Name + ELO + Online Orb
    const plaque = document.createElement('div')
    plaque.className = 'pk-trainer-plaque'
    const avatar = document.createElement('div')
    avatar.className = 'pk-trainer-avatar'
    const avSrc = avatarArt?.portraitUrl ?? avatarArt?.spriteUrl
    if (avSrc) {
      const avImg = document.createElement('img')
      avImg.src = avSrc
      avImg.alt = account?.display_name ?? 'Trainer'
      avImg.onerror = () => avImg.remove()
      avatar.append(avImg)
    }

    const meta = document.createElement('div')
    meta.className = 'pk-trainer-meta'
    const nameRow = document.createElement('div')
    nameRow.className = 'pk-trainer-name-row'
    const nameEl = document.createElement('strong')
    nameEl.textContent = account?.display_name ?? 'Đấu Sĩ Pokiwar'
    const badge = document.createElement('span')
    badge.className = 'backend-badge'
    badge.dataset.backendStatus = backendMode
    badge.textContent = backendMode === 'server' ? '● Online' : '● Offline'
    nameRow.append(nameEl, badge)

    const subRow = document.createElement('div')
    subRow.className = 'pk-trainer-sub-row'
    const eloSpan = document.createElement('span')
    eloSpan.textContent = rating ? `ELO ${rating.rating_1v1}` : 'PvE Local'
    subRow.append(eloSpan)
    if (account?.is_guest && backendMode === 'server') {
      const upBtn = document.createElement('button')
      upBtn.type = 'button'
      upBtn.style.padding = '1px 7px'
      upBtn.style.fontSize = '10px'
      upBtn.dataset.openUpgradeGuest = 'true'
      upBtn.textContent = 'Liên kết TK'
      upBtn.onclick = () => {
        this.showUpgradeModal = !this.showUpgradeModal
        this.upgradeError = ''
        this.render(options)
      }
      subRow.append(upBtn)
    }
    meta.append(nameRow, subRow)
    plaque.append(avatar, meta)

    // Center: Game Currency Capsules
    const resRow = document.createElement('div')
    resRow.className = 'pve-resources'
    const primaryMetrics: [string, string, string | null][] = [
      ['Beri', profile.beri.toLocaleString('vi-VN'), 'beri'],
      ['Vé Tinh Tú', String(profile.astral_tickets ?? 0), 'astral_tickets'],
      ['Sách EXP', String(profile.exp_books ?? 0), 'exp_books'],
      [
        'Pet / Thẻ',
        `${Object.keys(profile.owned_pets).length}/${CATALOG_PETS.length} · ${Object.keys(profile.owned_cards ?? {}).length}/${CATALOG_CARDS.length}`,
        null,
      ],
    ]
    for (const [label, value, resourceKey] of primaryMetrics) {
      const chip = document.createElement('div')
      chip.className = 'pve-chip'
      const lbl = document.createElement('span')
      lbl.textContent = label
      const val = document.createElement('strong')
      val.textContent = value
      chip.append(lbl, val)
      if (resourceKey && this.handlers.onOpenResourceSource) {
        const plus = document.createElement('button')
        plus.type = 'button'
        plus.className = 'currency-plus-btn'
        plus.title = `Bổ sung ${label}`
        plus.dataset.quickSource = resourceKey
        plus.textContent = '+'
        plus.onclick = () => this.handlers.onOpenResourceSource?.(resourceKey, 5)
        chip.append(plus)
      }
      resRow.append(chip)
    }

    const vaultBtn = document.createElement('button')
    vaultBtn.type = 'button'
    vaultBtn.className = 'pve-chip vault-toggle-chip'
    vaultBtn.dataset.toggleVault = 'true'
    vaultBtn.setAttribute('aria-expanded', String(this.showVaultDrawer))
    const vaultLbl = document.createElement('span')
    vaultLbl.textContent = 'Kho Đá'
    const vaultVal = document.createElement('strong')
    vaultVal.textContent = `${totalStones} · ${totalOrbs} Cầu ${this.showVaultDrawer ? '▲' : '▼'}`
    vaultBtn.append(vaultLbl, vaultVal)
    vaultBtn.onclick = () => {
      this.showVaultDrawer = !this.showVaultDrawer
      this.render(options)
    }
    resRow.append(vaultBtn)

    // Right: Circular Game Utility Icon Buttons
    const utils = document.createElement('div')
    utils.className = 'pk-top-utilities'

    const reloadBtn = document.createElement('button')
    reloadBtn.type = 'button'
    reloadBtn.className = 'pk-icon-btn'
    reloadBtn.title = 'Tải lại Asset'
    reloadBtn.innerHTML = '↻<span class="sr-only">Tải lại Asset</span>'
    reloadBtn.onclick = () => this.handlers.onReloadAssets()

    const settingsBtn = document.createElement('button')
    settingsBtn.type = 'button'
    settingsBtn.className = 'pk-icon-btn'
    settingsBtn.title = 'Cài Đặt & Ngũ Hành'
    settingsBtn.dataset.openSettings = 'true'
    settingsBtn.innerHTML = '⚙<span class="sr-only">Cài Đặt</span>'
    settingsBtn.onclick = () => this.handlers.onOpenSettings?.()

    const devBtn = document.createElement('button')
    devBtn.type = 'button'
    devBtn.className = 'pk-icon-btn'
    devBtn.title = devToolsOpen ? 'Ẩn Dev Tools' : 'Mở Dev Tools'
    devBtn.dataset.toggleDev = 'true'
    devBtn.setAttribute('aria-pressed', String(devToolsOpen))
    devBtn.innerHTML = '⚒<span class="sr-only">Dev Tools</span>'
    devBtn.onclick = () => this.handlers.onToggleDevTools()

    const logoutBtn = document.createElement('button')
    logoutBtn.type = 'button'
    logoutBtn.className = 'pk-icon-btn'
    logoutBtn.title = account ? 'Đăng xuất' : 'Đăng nhập'
    logoutBtn.dataset.logout = 'true'
    logoutBtn.disabled = busy
    logoutBtn.innerHTML = '⏻<span class="sr-only">Đăng xuất</span>'
    logoutBtn.onclick = () => this.handlers.onLogout()

    utils.append(reloadBtn, settingsBtn, devBtn, logoutBtn)
    topHud.append(plaque, resRow, utils)
    wrap.append(topHud)

    // Floating Vault Popover (never pushes game stage)
    if (this.showVaultDrawer) {
      const vault = document.createElement('div')
      vault.className = 'pk-vault-popover'
      vault.dataset.vaultDrawer = 'true'
      for (const elKey of ['metal', 'wood', 'water', 'fire', 'earth'] as const) {
        const pill = document.createElement('span')
        pill.className = 'vault-pill'
        pill.dataset.element = elKey
        pill.textContent = `Đá ${ELEMENT_LABELS[elKey]}: ${stones[elKey]}`
        vault.append(pill)
      }
      const orbPill = document.createElement('span')
      orbPill.className = 'vault-pill is-orb'
      orbPill.textContent = `Tinh Cầu C1/C2/C3: ${orbs.tier1} / ${orbs.tier2} / ${orbs.tier3}`
      const extraPill = document.createElement('span')
      extraPill.className = 'vault-pill'
      extraPill.textContent = `Linh Thể: ${profile.spirit_essence} · Hồn Hộ Vệ: ${profile.guardian_soul} · Huy Hiệu PvP: ${profile.arena_medals ?? 0} · Ấn Ký Tháp: ${profile.tower_emblems ?? 0}`
      vault.append(orbPill, extraPill)
      wrap.append(vault)
    }

    // Zero-Dead-End Return Context Banner
    if (options.returnContext && this.activeTab !== 'pets') {
      const bar = document.createElement('div')
      bar.className = 'return-context-bar'
      bar.style.margin = '4px 14px'
      bar.style.padding = '5px 12px'
      bar.dataset.returnContextBar = 'true'
      const msg = document.createElement('span')
      msg.textContent = `Đang gom ${options.returnContext.resourceLabel} cho ${options.returnContext.petName}`
      const acts = document.createElement('div')
      acts.className = 'return-context-actions'
      const backBtn = document.createElement('button')
      backBtn.type = 'button'
      backBtn.className = 'pk-cyan-pill'
      backBtn.dataset.returnToPetUpgrade = 'true'
      backBtn.textContent = `← Về Nâng Cấp ${options.returnContext.petName}`
      backBtn.onclick = () => this.handlers.onReturnToPetUpgrade?.()
      const dismissBtn = document.createElement('button')
      dismissBtn.type = 'button'
      dismissBtn.textContent = '×'
      dismissBtn.onclick = () => this.handlers.onDismissReturnContext?.()
      acts.append(backBtn, dismissBtn)
      bar.append(msg, acts)
      wrap.append(bar)
    }

    // Guest Upgrade Inline Popover
    if (this.showUpgradeModal && account?.is_guest) {
      const form = document.createElement('form')
      form.className = 'guest-upgrade-bar'
      form.style.margin = '4px 14px'
      form.innerHTML = `
        <strong>Liên kết tài khoản:</strong>
        <input name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" placeholder="Tên đăng nhập">
        <input name="display_name" maxlength="32" placeholder="Tên hiển thị">
        <input name="password" type="password" required minlength="6" placeholder="Mật khẩu (>=6 ký tự)">
        <button type="submit" class="pk-cyan-pill">Xác nhận</button>
        <button type="button" data-cancel-upgrade="true">Đóng</button>
      `
      if (this.upgradeError) {
        const err = document.createElement('small')
        err.className = 'auth-error'
        err.textContent = this.upgradeError
        form.append(err)
      }
      form.querySelector<HTMLButtonElement>('[data-cancel-upgrade="true"]')!.onclick = () => {
        this.showUpgradeModal = false
        this.render(options)
      }
      form.onsubmit = (e) => {
        e.preventDefault()
        if (this.upgrading) return
        const username = form.querySelector<HTMLInputElement>('input[name="username"]')!.value.trim()
        const displayName = form.querySelector<HTMLInputElement>('input[name="display_name"]')!.value.trim()
        const password = form.querySelector<HTMLInputElement>('input[name="password"]')!.value
        this.upgrading = true
        void this.handlers
          .onUpgradeGuest(username, password, displayName || username)
          .then(() => {
            this.upgrading = false
            this.showUpgradeModal = false
            this.upgradeError = ''
          })
          .catch((err) => {
            this.upgrading = false
            this.upgradeError = err instanceof Error ? err.message : String(err)
            this.render(options)
          })
      }
      wrap.append(form)
    }

    // Compact Sky-Island Companion Strip on campaign tab (or full-stage Sanctuary overlay)
    if (this.activeTab === 'campaign' || this.immersiveSanctuary) {
      wrap.append(
        buildHeroSanctuary({
          profile,
          busy,
          accountMerit: options.accountMerit,
          accountRankTitle: options.accountRankTitle,
          immersive: this.immersiveSanctuary,
          resolvePetAssets: this.handlers.resolvePetAssets,
          resolveArenaAssets: this.handlers.resolveArenaAssets,
          onNavigateTab: (tab) => {
            this.activeTab = tab
            this.immersiveSanctuary = false
            this.handlers.onSelectTab(tab)
          },
          onToggleImmersive: () => {
            this.immersiveSanctuary = !this.immersiveSanctuary
            this.render(options)
          },
          onClaimCheckin: this.handlers.onClaimCheckin,
          onClaimAllMail: this.handlers.onClaimAllMail,
          onStartExpedition: this.handlers.onStartExpedition,
          onClaimExpedition: this.handlers.onClaimExpedition,
        }),
      )
    }

    this.host.append(wrap)

    // 2. Bottom RPG Icon Dock
    const hasUpgradeablePet = Object.values(profile.owned_pets).some((owned) => {
      const lv = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
      const canLv =
        owned.level < CATALOG_PROGRESSION.max_level &&
        Boolean(lv) &&
        owned.exp >= (lv?.exp_to_next ?? Number.MAX_SAFE_INTEGER) &&
        profile.beri >= (lv?.beri_to_next ?? Number.MAX_SAFE_INTEGER)
      const evo = nextEvolutionTarget(owned.pet_id)
      const canEvo =
        Boolean(evo) &&
        !profile.owned_pets[evo!.target.id] &&
        owned.level >= evo!.recipe.min_pet_level &&
        profile.beri >= evo!.recipe.beri_cost
      return canLv || canEvo
    })

    const nav = document.createElement('nav')
    nav.className = 'hub-nav pk-bottom-dock'
    nav.setAttribute('aria-label', 'Điều hướng Sảnh chính')
    for (const item of NAV_ITEMS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.hubTab = item.id
      btn.setAttribute('aria-pressed', String(this.activeTab === item.id))
      btn.disabled = busy

      const glyph = document.createElement('span')
      glyph.className = 'pk-dock-glyph'
      glyph.innerHTML = item.iconSvg
      const txt = document.createElement('span')
      txt.textContent = item.label
      btn.append(glyph, txt)

      if (item.id === 'orbs' && totalOrbs > 0) {
        const dot = document.createElement('span')
        dot.className = 'nav-badge'
        dot.textContent = String(totalOrbs)
        btn.append(dot)
      } else if (item.id === 'quests' && this.claimableQuestsCount > 0) {
        const dot = document.createElement('span')
        dot.className = 'nav-badge is-alert'
        dot.textContent = String(this.claimableQuestsCount)
        btn.append(dot)
      } else if (item.id === 'pets' && hasUpgradeablePet) {
        const dot = document.createElement('span')
        dot.className = 'nav-badge is-ready'
        dot.textContent = '!'
        btn.append(dot)
      }

      btn.onclick = () => {
        this.activeTab = item.id
        this.immersiveSanctuary = false
        this.handlers.onSelectTab(item.id)
      }
      nav.append(btn)
    }

    if (this.footerHost) {
      this.footerHost.innerHTML = ''
      this.footerHost.append(nav)
    } else {
      wrap.append(nav)
    }
  }
}
