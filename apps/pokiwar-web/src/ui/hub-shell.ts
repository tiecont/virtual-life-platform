import type { PlayerProfile } from '../progression/adapter'
import type { PlayerAccount, PvpRatingRecord } from '../progression/server-client'

export type HubTab = 'campaign' | 'pets' | 'cards' | 'orbs' | 'pvp' | 'leaderboard'

export interface HubShellHandlers {
  onSelectTab(tab: HubTab): void
  onUpgradeGuest(username: string, password: string, displayName: string): Promise<void>
  onLogout(): void
  onReloadAssets(): void
  onToggleDevTools(): void
}

const NAV_ITEMS: { id: HubTab; label: string }[] = [
  { id: 'campaign', label: 'Chiến Dịch PvE (18 ải)' },
  { id: 'pets', label: 'Kho Pet & Đội Hình' },
  { id: 'cards', label: 'Thẻ Bài Ultimate' },
  { id: 'orbs', label: 'Mở Tinh Cầu' },
  { id: 'pvp', label: 'Đấu Trường PvP' },
  { id: 'leaderboard', label: 'Bảng Xếp Hạng' },
]

export class HubShell {
  private activeTab: HubTab = 'campaign'
  private showUpgradeModal = false
  private upgradeError = ''
  private upgrading = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: HubShellHandlers,
  ) {}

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

    actions.append(badge, reloadBtn, devBtn, logoutBtn)
    topRow.append(identity, actions)
    wrap.append(topRow)

    // Resources bar
    const resRow = document.createElement('div')
    resRow.className = 'pve-resources'
    const metrics: [string, string][] = [
      ['Beri', String(profile.beri)],
      ['Linh Thể', String(profile.spirit_essence)],
      ['Hồn Hộ Vệ', String(profile.guardian_soul)],
      ['Đá Kim/Mộc/Thủy/Hỏa/Thổ', `${stones.metal}/${stones.wood}/${stones.water}/${stones.fire}/${stones.earth}`],
      ['Tinh cầu C1/C2/C3', `${orbs.tier1}/${orbs.tier2}/${orbs.tier3}`],
      ['Pet / Thẻ', `${Object.keys(profile.owned_pets).length}/15 · ${Object.keys(profile.owned_cards ?? {}).length}/10`],
    ]
    for (const [label, value] of metrics) {
      const chip = document.createElement('div')
      chip.className = 'pve-chip'
      const lbl = document.createElement('span')
      lbl.textContent = label
      const val = document.createElement('strong')
      val.textContent = value
      chip.append(lbl, val)
      resRow.append(chip)
    }
    wrap.append(resRow)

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

    // Navigation Tabs
    const nav = document.createElement('nav')
    nav.className = 'hub-nav'
    nav.setAttribute('aria-label', 'Điều hướng Sảnh chính')
    for (const item of NAV_ITEMS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.hubTab = item.id
      btn.setAttribute('aria-pressed', String(this.activeTab === item.id))
      btn.disabled = busy
      btn.textContent = item.label
      btn.onclick = () => {
        this.activeTab = item.id
        this.handlers.onSelectTab(item.id)
      }
      nav.append(btn)
    }
    wrap.append(nav)

    this.host.append(wrap)
  }
}
