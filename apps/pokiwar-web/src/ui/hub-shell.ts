import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  CATALOG_STAGES,
  ELEMENT_LABELS,
  getEvolutionLineTrios,
  type EvolutionLineTrio,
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
}

function getNavItems(): { id: HubTab; label: string }[] {
  return [
    { id: 'campaign', label: `Chiến Dịch PvE (${CATALOG_STAGES.length} ải)` },
    { id: 'tower', label: 'Tháp Chiến Thuật' },
    { id: 'world_boss', label: 'Boss Thế Giới' },
    { id: 'coop', label: 'Bạn Bè & Co-op Boss' },
    { id: 'pets', label: 'Kho Pet & Nâng Cấp' },
    { id: 'banners', label: 'Triệu Hồi Pity' },
    { id: 'shop', label: 'Cửa Hàng (5 Tab)' },
    { id: 'cards', label: 'Thẻ Bài Ultimate' },
    { id: 'orbs', label: 'Mở Tinh Cầu' },
    { id: 'codex', label: `Sổ Tay (${CATALOG_PETS.length})` },
    { id: 'quests', label: 'Nhiệm Vụ' },
    { id: 'pvp', label: 'Đấu Trường PvP' },
    { id: 'leaderboard', label: 'Bảng Xếp Hạng' },
  ]
}

export class HubShell {
  private activeTab: HubTab = 'campaign'
  private showUpgradeModal = false
  private showVaultDrawer = false
  private upgradeError = ''
  private upgrading = false
  private studioSwapped = false
  private claimableQuestsCount = 0
  private immersiveSanctuary = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: HubShellHandlers,
  ) {}

  setClaimableQuestsCount(count: number): void {
    this.claimableQuestsCount = Math.max(0, count)
  }

  getActiveTab(): HubTab {
    return this.activeTab
  }

  setActiveTab(tab: HubTab): void {
    this.activeTab = tab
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

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'hub-header-wrap'

    const topRow = document.createElement('div')
    topRow.className = 'hub-user-row'

    const identity = document.createElement('div')
    identity.className = 'hub-identity'
    const nameEl = document.createElement('strong')
    nameEl.textContent = account?.display_name ?? 'Đấu Sĩ Ngoại Tuyến'
    const subEl = document.createElement('small')
    subEl.textContent = account
      ? account.is_guest
        ? 'Tài khoản Khách'
        : `@${account.username ?? account.player_id}`
      : 'Local WASM'
    const eloEl = document.createElement('span')
    eloEl.className = 'pve-badge'
    eloEl.textContent = rating ? `ELO 1v1: ${rating.rating_1v1}` : 'PvE Local'
    identity.append(nameEl, subEl, eloEl)

    if (account?.is_guest && backendMode === 'server') {
      const upBtn = document.createElement('button')
      upBtn.type = 'button'
      upBtn.dataset.openUpgradeGuest = 'true'
      upBtn.textContent = 'Liên kết tài khoản'
      upBtn.onclick = () => {
        this.showUpgradeModal = !this.showUpgradeModal
        this.upgradeError = ''
        this.render(options)
      }
      identity.append(upBtn)
    }

    const actions = document.createElement('div')
    actions.className = 'hub-top-actions'

    const badge = document.createElement('span')
    badge.className = 'backend-badge'
    badge.dataset.backendStatus = backendMode
    badge.textContent = backendMode === 'server' ? 'Server Online' : 'Local Offline'

    const reloadBtn = document.createElement('button')
    reloadBtn.type = 'button'
    reloadBtn.textContent = 'Tải lại Asset'
    reloadBtn.onclick = () => this.handlers.onReloadAssets()

    const settingsBtn = document.createElement('button')
    settingsBtn.type = 'button'
    settingsBtn.dataset.openSettings = 'true'
    settingsBtn.textContent = 'Cài Đặt & Ngũ Hành'
    settingsBtn.onclick = () => this.handlers.onOpenSettings?.()

    const devBtn = document.createElement('button')
    devBtn.type = 'button'
    devBtn.dataset.toggleDev = 'true'
    devBtn.setAttribute('aria-pressed', String(devToolsOpen))
    devBtn.textContent = devToolsOpen ? 'Ẩn Dev Tools' : 'Dev Tools'
    devBtn.onclick = () => this.handlers.onToggleDevTools()

    const logoutBtn = document.createElement('button')
    logoutBtn.type = 'button'
    logoutBtn.dataset.logout = 'true'
    logoutBtn.disabled = busy
    logoutBtn.textContent = account ? 'Đăng xuất' : 'Đăng nhập Server'
    logoutBtn.onclick = () => this.handlers.onLogout()

    actions.append(badge, settingsBtn, reloadBtn, devBtn, logoutBtn)
    topRow.append(identity, actions)
    wrap.append(topRow)

    // Resources bar: 3 Primary Currencies + Pet/Card counter + expandable Vault Drawer
    const resRow = document.createElement('div')
    resRow.className = 'pve-resources'
    const primaryMetrics: [string, string, string | null][] = [
      ['Beri', profile.beri.toLocaleString('vi-VN'), 'beri'],
      ['Vé Tinh Tú', String(profile.astral_tickets ?? 0), 'astral_tickets'],
      ['Sách EXP', String(profile.exp_books ?? 0), 'exp_books'],
      ['Linh Thể / Hồn', `${profile.spirit_essence} / ${profile.guardian_soul}`, 'spirit_essence'],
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
        plus.title = `Nguồn bổ sung ${label}`
        plus.dataset.quickSource = resourceKey
        plus.textContent = '+'
        plus.onclick = () => this.handlers.onOpenResourceSource?.(resourceKey, 5)
        chip.append(plus)
      }
      resRow.append(chip)
    }

    const totalOrbs = orbs.tier1 + orbs.tier2 + orbs.tier3
    const totalStones =
      stones.metal + stones.wood + stones.water + stones.fire + stones.earth
    const vaultBtn = document.createElement('button')
    vaultBtn.type = 'button'
    vaultBtn.className = 'pve-chip vault-toggle-chip'
    vaultBtn.dataset.toggleVault = 'true'
    vaultBtn.setAttribute('aria-expanded', String(this.showVaultDrawer))
    const vaultLbl = document.createElement('span')
    vaultLbl.textContent = 'Kho Đá & Tinh Cầu'
    const vaultVal = document.createElement('strong')
    vaultVal.textContent = `${totalStones} Đá · ${totalOrbs} Cầu ${this.showVaultDrawer ? '▲' : '▼'}`
    vaultBtn.append(vaultLbl, vaultVal)
    vaultBtn.onclick = () => {
      this.showVaultDrawer = !this.showVaultDrawer
      this.render(options)
    }
    resRow.append(vaultBtn)
    wrap.append(resRow)

    if (this.showVaultDrawer) {
      const vault = document.createElement('div')
      vault.className = 'vault-drawer'
      vault.dataset.vaultDrawer = 'true'
      const stoneKeys = ['metal', 'wood', 'water', 'fire', 'earth'] as const
      for (const elKey of stoneKeys) {
        const pill = document.createElement('span')
        pill.className = 'vault-pill'
        pill.dataset.element = elKey
        pill.textContent = `Đá ${ELEMENT_LABELS[elKey]}: ${stones[elKey]}`
        vault.append(pill)
      }
      const orbPill = document.createElement('span')
      orbPill.className = 'vault-pill is-orb'
      orbPill.textContent = `Tinh cầu C1/C2/C3: ${orbs.tier1} / ${orbs.tier2} / ${orbs.tier3}`
      const extraPill = document.createElement('span')
      extraPill.className = 'vault-pill'
      extraPill.textContent = `Huy Hiệu PvP: ${profile.arena_medals ?? 0} · Ấn Ký Tháp: ${profile.tower_emblems ?? 0} · Tình Bạn: ${profile.friendship_points ?? 0} · Mảnh Vạn Năng S/M: ${profile.universal_shards_s ?? 0}/${profile.universal_shards_mega ?? 0}`
      vault.append(orbPill, extraPill)
      wrap.append(vault)
    }

    // Zero-Dead-End Return Context Banner (pinned whenever player jumped from Pet Upgrade to farm)
    if (options.returnContext && this.activeTab !== 'pets') {
      const bar = document.createElement('div')
      bar.className = 'return-context-bar'
      bar.dataset.returnContextBar = 'true'
      const msg = document.createElement('span')
      msg.textContent = `Đang gom ${options.returnContext.resourceLabel} cho ${options.returnContext.petName}`
      const acts = document.createElement('div')
      acts.className = 'return-context-actions'
      const backBtn = document.createElement('button')
      backBtn.type = 'button'
      backBtn.className = 'btn-primary'
      backBtn.dataset.returnToPetUpgrade = 'true'
      backBtn.textContent = `← Quay lại Nâng cấp ${options.returnContext.petName}`
      backBtn.onclick = () => this.handlers.onReturnToPetUpgrade?.()
      const dismissBtn = document.createElement('button')
      dismissBtn.type = 'button'
      dismissBtn.textContent = 'Ẩn'
      dismissBtn.onclick = () => this.handlers.onDismissReturnContext?.()
      acts.append(backBtn, dismissBtn)
      bar.append(msg, acts)
      wrap.append(bar)
    }

    // Living Sanctuary Companion Hero Showcase
    wrap.append(
      buildHeroSanctuary({
        profile,
        busy,
        accountMerit: options.accountMerit,
        accountRankTitle: options.accountRankTitle,
        immersive: this.immersiveSanctuary,
        resolvePetAssets: this.handlers.resolvePetAssets,
        onNavigateTab: (tab) => {
          this.activeTab = tab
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

    // Guest Upgrade Inline Form
    if (this.showUpgradeModal && account?.is_guest) {
      const form = document.createElement('form')
      form.className = 'guest-upgrade-bar'
      form.innerHTML = `
        <strong>Nâng cấp tài khoản Khách (giữ nguyên toàn bộ Pet & tiến độ):</strong>
        <input name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" placeholder="Tên đăng nhập">
        <input name="display_name" maxlength="32" placeholder="Tên hiển thị">
        <input name="password" type="password" required minlength="6" placeholder="Mật khẩu (>=6 ký tự)">
        <button type="submit" class="btn-primary">Xác nhận nâng cấp</button>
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

    // Quick-duel Pet Studio (3 Forms)
    const studioPair = this.pickStudioLinePair()
    if (studioPair && this.handlers.onQuickStudioDuel) {
      const [first, second] = studioPair
      const left = this.studioSwapped ? second : first
      const right = this.studioSwapped ? first : second

      const studioBar = document.createElement('div')
      studioBar.className = 'studio-duel-bar'

      const titleBox = document.createElement('div')
      titleBox.className = 'studio-duel-title'
      const title = document.createElement('strong')
      title.textContent = 'Đấu Thử Pet Studio (3 Dạng)'
      const subtitle = document.createElement('small')
      subtitle.textContent = `${left.form1.name} (${left.lineId}) vs ${right.form1.name} (${right.lineId})`
      titleBox.append(title, subtitle)

      const btns = document.createElement('div')
      btns.className = 'studio-duel-actions'
      const forms: { key: 'form1' | 'form2' | 'form3'; label: string }[] = [
        { key: 'form1', label: `Dạng 1: ${left.form1.name} vs ${right.form1.name}` },
        { key: 'form2', label: `Dạng 2: ${left.form2.name} vs ${right.form2.name}` },
        { key: 'form3', label: `Dạng 3: ${left.form3.name} vs ${right.form3.name}` },
      ]
      for (const formSpec of forms) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'btn-primary'
        btn.dataset.studioForm = formSpec.key
        btn.disabled = busy
        btn.textContent = formSpec.label
        btn.onclick = () => this.handlers.onQuickStudioDuel!(left[formSpec.key].id, right[formSpec.key].id)
        btns.append(btn)
      }

      const swapBtn = document.createElement('button')
      swapBtn.type = 'button'
      swapBtn.dataset.studioSwap = 'true'
      swapBtn.disabled = busy
      swapBtn.textContent = 'Đổi bên (Trái ↔ Phải)'
      swapBtn.onclick = () => {
        this.studioSwapped = !this.studioSwapped
        this.render(options)
      }
      btns.append(swapBtn)

      studioBar.append(titleBox, btns)
      wrap.append(studioBar)
    }

    // Navigation Tabs with notification badges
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
    nav.className = 'hub-nav'
    nav.setAttribute('aria-label', 'Điều hướng Sảnh chính')
    for (const item of getNavItems()) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.hubTab = item.id
      btn.setAttribute('aria-pressed', String(this.activeTab === item.id))
      btn.disabled = busy
      const txt = document.createElement('span')
      txt.textContent = item.label
      btn.append(txt)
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
        this.handlers.onSelectTab(item.id)
      }
      nav.append(btn)
    }
    wrap.append(nav)

    this.host.append(wrap)
  }

  private pickStudioLinePair(): [EvolutionLineTrio, EvolutionLineTrio] | null {
    const trios = getEvolutionLineTrios()
    if (trios.length < 2) return null
    const manifestTrios = this.handlers.resolvePetAssets
      ? trios.filter((trio) => this.handlers.resolvePetAssets!(trio.form1.id).source === 'manifest')
      : []
    const pool = manifestTrios.length >= 2 ? manifestTrios : trios
    return [pool[pool.length - 2], pool[pool.length - 1]]
  }
}
