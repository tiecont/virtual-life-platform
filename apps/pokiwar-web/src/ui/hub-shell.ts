import type { ResolvedArenaAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
  getPet,
} from '../combat/catalog'
import { nextEvolutionTarget, type PlayerProfile } from '../progression/adapter'
import type { PlayerAccount, PvpRatingRecord } from '../progression/server-client'
import type { MaterialReturnContext } from '../app/state'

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

const PRIMARY_DOCK: {
  id: HubTab
  label: string
  matches: HubTab[]
  iconSvg: string
}[] = [
  {
    id: 'campaign',
    label: 'Đảo Phụ Bản',
    matches: ['campaign', 'tower'],
    iconSvg:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/></svg>',
  },
  {
    id: 'pets',
    label: 'Bệ Linh Thú',
    matches: ['pets', 'cards'],
    iconSvg:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/></svg>',
  },
  {
    id: 'orbs',
    label: 'Triệu Hồi',
    matches: ['orbs', 'banners', 'shop'],
    iconSvg:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1"><polygon points="12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9"/></svg>',
  },
  {
    id: 'world_boss',
    label: 'Săn Boss',
    matches: ['world_boss', 'coop'],
    iconSvg:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M4 17l3-10 5 4 5-4 3 10z"/><path d="M6 20h12"/></svg>',
  },
  {
    id: 'pvp',
    label: 'Lôi Đài',
    matches: ['pvp'],
    iconSvg:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/></svg>',
  },
  {
    id: 'codex',
    label: 'Sổ Tay',
    matches: ['codex'],
    iconSvg:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h7M8 11h7"/></svg>',
  },
]

const ICON_QUEST =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 4h12v16l-6-3-6 3z"/></svg>'
const ICON_TROPHY =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 21h8M12 17v4M5 4h14v5a7 7 0 0 1-14 0z"/></svg>'
const ICON_BAG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>'
const ICON_RELOAD =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>'
const ICON_GEAR =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
const ICON_WRENCH =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1z"/></svg>'
const ICON_POWER =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>'

export class HubShell {
  private activeTab: HubTab = 'campaign'
  private showUpgradeModal = false
  private showVaultDrawer = false
  private showWelfarePopover = false
  private upgradeError = ''
  private upgrading = false
  private claimableQuestsCount = 0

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
    this.showWelfarePopover = false
    this.showVaultDrawer = false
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
    const activePetId =
      profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? getDefaultStarterPetId()
    const activePet = getPet(activePetId)
    const activeOwned = profile.owned_pets[activePetId]
    const avatarArt = this.handlers.resolvePetAssets?.(activePetId)
    const unreadMail = (profile.sanctuary?.mail ?? []).filter((m) => !m.claimed).length
    const activeExp = (profile.sanctuary?.expeditions ?? [])[0] ?? null
    const checkinDay = profile.sanctuary?.checkin_day ?? 0

    this.host.innerHTML = ''
    const wrap = document.createElement('div')

    // 1. Single Airy Floating Top HUD
    const topHud = document.createElement('div')
    topHud.className = 'pk-top-hud'

    // Left: Trainer Avatar + Companion Welfare Pill ([data-hero-sanctuary="true"])
    const leftGroup = document.createElement('div')
    leftGroup.className = 'pk-top-left'

    const trainerPill = document.createElement('div')
    trainerPill.className = 'pk-trainer-pill'
    const avatar = document.createElement('div')
    avatar.className = 'pk-trainer-avatar'
    const avSrc = avatarArt?.portraitUrl ?? avatarArt?.spriteUrl
    if (avSrc) {
      const avImg = document.createElement('img')
      avImg.src = avSrc
      avImg.alt = account?.display_name ?? 'Đấu Sĩ'
      avImg.onerror = () => avImg.remove()
      avatar.append(avImg)
    }

    const meta = document.createElement('div')
    meta.className = 'pk-trainer-meta'
    const nameRow = document.createElement('div')
    nameRow.className = 'pk-trainer-name-row'
    const nameEl = document.createElement('strong')
    nameEl.textContent = account?.display_name ?? 'Hiệp Sĩ Poki'
    const badge = document.createElement('span')
    badge.className = 'backend-badge'
    badge.dataset.backendStatus = backendMode
    badge.textContent = backendMode === 'server' ? '●' : '○'
    badge.title = backendMode === 'server' ? 'Trực tuyến' : 'Ngoại tuyến'
    nameRow.append(nameEl, badge)

    const sub = document.createElement('span')
    sub.className = 'pk-trainer-sub'
    sub.textContent = rating ? `ELO ${rating.rating_1v1}` : 'Ngoại tuyến'
    meta.append(nameRow, sub)
    trainerPill.append(avatar, meta)

    // Integrated Sanctuary & Welfare Capsule (no 2nd full-width bar!)
    const companionBtn = document.createElement('button')
    companionBtn.type = 'button'
    companionBtn.className = 'pk-companion-pill'
    companionBtn.dataset.heroSanctuary = 'true'
    companionBtn.textContent = `${avatarArt?.displayName ?? activePet.name} · Lv.${activeOwned?.level ?? 1}`
    if (unreadMail > 0 || activeExp) {
      const dot = document.createElement('span')
      dot.className = 'pk-dot-alert'
      companionBtn.append(dot)
    }
    companionBtn.title = 'Phúc Lợi & Đồng Hành'
    companionBtn.onclick = () => {
      this.showWelfarePopover = !this.showWelfarePopover
      this.showVaultDrawer = false
      this.render(options)
    }

    leftGroup.append(trainerPill, companionBtn)
    if (account?.is_guest && backendMode === 'server') {
      const upBtn = document.createElement('button')
      upBtn.type = 'button'
      upBtn.className = 'pk-top-pill-btn'
      upBtn.dataset.openUpgradeGuest = 'true'
      upBtn.textContent = 'Liên kết TK'
      upBtn.onclick = () => {
        this.showUpgradeModal = !this.showUpgradeModal
        this.upgradeError = ''
        this.render(options)
      }
      leftGroup.append(upBtn)
    }

    // Right: 3 Clean Currency Pills + Bag + Quests + Rankings + 4 Icon Buttons
    const rightGroup = document.createElement('div')
    rightGroup.className = 'pk-top-right'

    const resRow = document.createElement('div')
    resRow.className = 'pve-resources'
    const metrics: [string, string, string | null][] = [
      ['Vàng', profile.beri.toLocaleString('vi-VN'), 'beri'],
      ['Vé', String(profile.astral_tickets ?? 0), 'astral_tickets'],
      ['Năng lượng', '80/80', null],
      [
        'Pet / Thẻ',
        `${Object.keys(profile.owned_pets).length}/${CATALOG_PETS.length} · ${Object.keys(profile.owned_cards ?? {}).length}/${CATALOG_CARDS.length}`,
        null,
      ],
    ]
    for (const [label, value, resourceKey] of metrics) {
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
    vaultBtn.className = 'pk-icon-btn'
    vaultBtn.title = 'Túi Đồ & Kho Đá'
    vaultBtn.dataset.toggleVault = 'true'
    vaultBtn.setAttribute('aria-expanded', String(this.showVaultDrawer))
    vaultBtn.innerHTML = `${ICON_BAG}<span class="sr-only">Kho Đá</span>`
    vaultBtn.onclick = () => {
      this.showVaultDrawer = !this.showVaultDrawer
      this.showWelfarePopover = false
      this.render(options)
    }

    // Top-right Quick Activity Pills: Quests & Leaderboard
    const questBtn = document.createElement('button')
    questBtn.type = 'button'
    questBtn.className = 'pk-top-pill-btn'
    questBtn.dataset.hubTab = 'quests'
    questBtn.setAttribute('aria-pressed', String(this.activeTab === 'quests'))
    questBtn.disabled = busy
    questBtn.innerHTML = `${ICON_QUEST}<span>Nhiệm Vụ</span>`
    if (this.claimableQuestsCount > 0) {
      const dot = document.createElement('span')
      dot.className = 'nav-badge'
      dot.textContent = String(this.claimableQuestsCount)
      questBtn.append(dot)
    }
    questBtn.onclick = () => {
      this.activeTab = 'quests'
      this.handlers.onSelectTab('quests')
    }

    const lbBtn = document.createElement('button')
    lbBtn.type = 'button'
    lbBtn.className = 'pk-top-pill-btn'
    lbBtn.dataset.hubTab = 'leaderboard'
    lbBtn.setAttribute('aria-pressed', String(this.activeTab === 'leaderboard'))
    lbBtn.disabled = busy
    lbBtn.innerHTML = `${ICON_TROPHY}<span>Bảng Vàng</span>`
    lbBtn.onclick = () => {
      this.activeTab = 'leaderboard'
      this.handlers.onSelectTab('leaderboard')
    }

    const reloadBtn = document.createElement('button')
    reloadBtn.type = 'button'
    reloadBtn.className = 'pk-icon-btn'
    reloadBtn.title = 'Tải lại Asset'
    reloadBtn.innerHTML = `${ICON_RELOAD}<span class="sr-only">Tải lại Asset</span>`
    reloadBtn.onclick = () => this.handlers.onReloadAssets()

    const settingsBtn = document.createElement('button')
    settingsBtn.type = 'button'
    settingsBtn.className = 'pk-icon-btn'
    settingsBtn.title = 'Cài Đặt'
    settingsBtn.dataset.openSettings = 'true'
    settingsBtn.innerHTML = `${ICON_GEAR}<span class="sr-only">Cài Đặt</span>`
    settingsBtn.onclick = () => this.handlers.onOpenSettings?.()

    const devBtn = document.createElement('button')
    devBtn.type = 'button'
    devBtn.className = 'pk-icon-btn'
    devBtn.title = devToolsOpen ? 'Ẩn Dev Tools' : 'Dev Tools'
    devBtn.dataset.toggleDev = 'true'
    devBtn.setAttribute('aria-pressed', String(devToolsOpen))
    devBtn.innerHTML = `${ICON_WRENCH}<span class="sr-only">Dev Tools</span>`
    devBtn.onclick = () => this.handlers.onToggleDevTools()

    const logoutBtn = document.createElement('button')
    logoutBtn.type = 'button'
    logoutBtn.className = 'pk-icon-btn'
    logoutBtn.title = account ? 'Đăng xuất' : 'Đăng nhập'
    logoutBtn.dataset.logout = 'true'
    logoutBtn.disabled = busy
    logoutBtn.innerHTML = `${ICON_POWER}<span class="sr-only">Đăng xuất</span>`
    logoutBtn.onclick = () => this.handlers.onLogout()

    rightGroup.append(resRow, vaultBtn, questBtn, lbBtn, settingsBtn, reloadBtn, devBtn, logoutBtn)
    topHud.append(leftGroup, rightGroup)
    wrap.append(topHud)

    // Floating Welfare Popover (when user clicks top-left companion pill)
    if (this.showWelfarePopover) {
      const pop = document.createElement('div')
      pop.className = 'pk-popover is-left'
      const h = document.createElement('strong')
      h.style.color = '#fff4d6'
      h.textContent = `Phúc Lợi · Chiến Tích ${(options.accountMerit ?? 0).toLocaleString('vi-VN')}`
      pop.append(h)

      if (this.handlers.onClaimCheckin) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'pk-btn-gold'
        b.dataset.sanctuaryCheckin = 'true'
        b.disabled = busy
        b.textContent = `Điểm Danh Ngày ${(checkinDay % 7) + 1}`
        b.onclick = () => this.handlers.onClaimCheckin?.()
        pop.append(b)
      }
      if (this.handlers.onClaimAllMail) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'pk-btn-soft'
        b.dataset.sanctuaryMail = 'true'
        b.disabled = busy || unreadMail === 0
        b.textContent = unreadMail > 0 ? `Nhận Quà Hộp Thư (${unreadMail})` : 'Hộp Thư (Trống)'
        b.onclick = () => this.handlers.onClaimAllMail?.()
        pop.append(b)
      }
      if (activeExp && this.handlers.onClaimExpedition) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'pk-btn-soft'
        b.dataset.sanctuaryClaimExpedition = activeExp.slot_id
        b.disabled = busy
        b.textContent = `Thu Hoạch Thám Hiểm (+${activeExp.reward_beri} Beri)`
        b.onclick = () => this.handlers.onClaimExpedition?.(activeExp.slot_id)
        pop.append(b)
      } else if (this.handlers.onStartExpedition) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'pk-btn-soft'
        b.dataset.sanctuaryStartExpedition = 'true'
        b.disabled = busy
        b.textContent = 'Cử Pet Thám Hiểm'
        b.onclick = () => this.handlers.onStartExpedition?.()
        pop.append(b)
      }
      wrap.append(pop)
    }

    // Floating Bag / Vault Popover
    if (this.showVaultDrawer) {
      const vault = document.createElement('div')
      vault.className = 'pk-popover is-center'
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
      orbPill.textContent = `Tinh Cầu: ${orbs.tier1} / ${orbs.tier2} / ${orbs.tier3}`
      const extraPill = document.createElement('span')
      extraPill.className = 'vault-pill'
      extraPill.textContent = `Sách EXP: ${profile.exp_books ?? 0} · Linh Thể: ${profile.spirit_essence} · Hồn Hộ Vệ: ${profile.guardian_soul}`
      vault.append(orbPill, extraPill)
      wrap.append(vault)
    }

    // Zero-Dead-End Return Context Banner
    if (options.returnContext && this.activeTab !== 'pets') {
      const bar = document.createElement('div')
      bar.className = 'return-context-bar'
      bar.style.margin = '2px 24px'
      bar.style.padding = '5px 14px'
      bar.dataset.returnContextBar = 'true'
      const msg = document.createElement('span')
      msg.textContent = `Đang gom ${options.returnContext.resourceLabel} cho ${options.returnContext.petName}`
      const acts = document.createElement('div')
      acts.className = 'return-context-actions'
      const backBtn = document.createElement('button')
      backBtn.type = 'button'
      backBtn.className = 'pk-btn-gold'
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

    // Guest Upgrade Popover
    if (this.showUpgradeModal && account?.is_guest) {
      const form = document.createElement('form')
      form.className = 'guest-upgrade-bar pk-popover is-center'
      form.innerHTML = `
        <strong>Liên kết tài khoản:</strong>
        <input name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" placeholder="Tên đăng nhập">
        <input name="display_name" maxlength="32" placeholder="Tên hiển thị">
        <input name="password" type="password" required minlength="6" placeholder="Mật khẩu (>=6 ký tự)">
        <button type="submit" class="pk-btn-gold">Xác nhận</button>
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

    this.host.append(wrap)

    // 2. Centered Floating 6-Icon Bottom Pill Dock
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
    nav.className = 'hub-nav pk-floating-dock'
    nav.setAttribute('aria-label', 'Điều hướng Sảnh chính')
    for (const item of PRIMARY_DOCK) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.hubTab = item.id
      btn.setAttribute('aria-pressed', String(item.matches.includes(this.activeTab)))
      btn.disabled = busy
      btn.innerHTML = `${item.iconSvg}<span>${item.label}</span>`

      if (item.id === 'orbs' && totalOrbs > 0) {
        const dot = document.createElement('span')
        dot.className = 'nav-badge'
        dot.textContent = String(totalOrbs)
        btn.append(dot)
      } else if (item.id === 'pets' && hasUpgradeablePet) {
        const dot = document.createElement('span')
        dot.className = 'nav-badge'
        dot.textContent = '!'
        btn.append(dot)
      }

      btn.onclick = () => {
        this.activeTab = item.id
        this.handlers.onSelectTab(item.id)
      }
      nav.append(btn)
    }

    if (this.footerHost) {
      this.footerHost.innerHTML = ''
      const channels = document.createElement('div')
      channels.className = 'pk-channel-strip'
      channels.setAttribute('aria-label', 'Kênh Pokiwar')
      for (const [idx, ch] of ['Thế giới', 'Server', 'Hiện tại', 'Hội quán'].entries()) {
        const tag = document.createElement('span')
        tag.className = `pk-channel-tab ${idx === 0 ? 'is-active' : ''}`
        tag.textContent = ch
        channels.append(tag)
      }
      this.footerHost.append(channels, nav)
    } else {
      wrap.append(nav)
    }
  }
}
