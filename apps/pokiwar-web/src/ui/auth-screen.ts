import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  CATALOG_STAGES,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
  getPetPassive,
  petHasUltimate,
  petLabel,
  type CatalogPet,
} from '../combat/catalog'

export interface AuthScreenHandlers {
  onLogin(username: string, password: string): Promise<void>
  onRegister(username: string, password: string, displayName: string, starterPetId: string): Promise<void>
  onGuest(starterPetId: string, displayName: string): Promise<void>
  onPlayOffline(): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
}

type AuthTab = 'login' | 'register' | 'guest'

export class AuthScreen {
  private activeTab: AuthTab = 'login'
  private starterPetId = getDefaultStarterPetId()
  private busy = false
  private errorMessage = ''
  private serverReachable = true

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: AuthScreenHandlers,
  ) {}

  setServerReachable(reachable: boolean): void {
    this.serverReachable = reachable
    this.render()
  }

  setError(message: string): void {
    this.errorMessage = message
    this.busy = false
    this.render()
  }

  setBusy(busy: boolean): void {
    this.busy = busy
    this.render()
  }

  render(): void {
    const starters = CATALOG_PETS.filter((p) => p.form === 1 && p.evolves_from === null && !petHasUltimate(p)).slice(0, 15)
    if (starters.length > 0 && !starters.some((p) => p.id === this.starterPetId)) {
      this.starterPetId = starters[0].id
    }
    this.host.innerHTML = ''

    const wrap = document.createElement('section')
    wrap.className = 'auth-shell'

    const hero = document.createElement('div')
    hero.className = 'auth-hero'
    const pillRow = document.createElement('div')
    pillRow.className = 'auth-hero-pills'
    const brandPill = document.createElement('span')
    brandPill.className = 'auth-pill'
    brandPill.textContent = 'POKIWAR · PET ARENA NGŨ HÀNH'
    const statusPill = document.createElement('span')
    statusPill.className = 'backend-badge'
    statusPill.dataset.authServerStatus = this.serverReachable ? 'server' : 'local'
    statusPill.textContent = this.serverReachable ? 'Máy Chủ Trực Tuyến' : 'Chế Độ Ngoại Tuyến'
    pillRow.append(brandPill, statusPill)

    const h1 = document.createElement('h1')
    h1.textContent = 'Đấu Trường Giải Đố Đối Kháng Ngũ Hành'
    const lead = document.createElement('p')
    lead.textContent = `Thu phục ${CATALOG_PETS.length} Linh Thú (64 nhánh × 3 dạng) qua ${CATALOG_STAGES.length} ải PvE, tiến hóa Dạng 1 → Dạng 2 (Lv 10) → Dạng 3 (Lv 20) trên 11 bậc phẩm chất D → Ancient, mở khóa Thẻ Ultimate từ Bậc S và tranh hạng PvP 1v1 / 3v3 / 5v5 thời gian thực.`

    const highlights = document.createElement('div')
    highlights.className = 'auth-highlights'
    const perks: [string, string][] = [
      ['5 Hệ Khắc Chế', 'Kim → Mộc → Thổ → Thủy → Hỏa · +25% khắc hệ'],
      ['Match-3 60fps', 'Liên hoàn thêm lượt · Đánh Nộ & Thẻ Ultimate'],
      ['PvP & Boss Raid', 'Đấu xếp hạng 1v1/3v3/5v5 · Xem lại Replay'],
    ]
    for (const [k, v] of perks) {
      const box = document.createElement('div')
      box.className = 'auth-highlight-card'
      const strong = document.createElement('strong')
      strong.textContent = k
      const small = document.createElement('small')
      small.textContent = v
      box.append(strong, small)
      highlights.append(box)
    }

    hero.append(pillRow, h1, lead, highlights)
    if (!this.serverReachable) {
      const offlineWarn = document.createElement('div')
      offlineWarn.className = 'auth-offline-banner'
      offlineWarn.innerHTML = `<strong>Máy chủ Game Runtime chưa phản hồi.</strong> Bạn vẫn có thể chơi chế độ ngoại tuyến (Local WASM) hoặc khởi động server rồi thử lại.`
      const offBtn = document.createElement('button')
      offBtn.type = 'button'
      offBtn.textContent = 'Vào chơi Ngoại tuyến (Local WASM)'
      offBtn.onclick = () => this.handlers.onPlayOffline()
      offlineWarn.append(offBtn)
      hero.append(offlineWarn)
    }

    const card = document.createElement('div')
    card.className = 'auth-card'

    const tabs = document.createElement('div')
    tabs.className = 'auth-tabs'
    const tabSpecs: { id: AuthTab; label: string }[] = [
      { id: 'login', label: 'Đăng nhập' },
      { id: 'register', label: 'Đăng ký mới' },
      { id: 'guest', label: 'Chơi nhanh (Khách)' },
    ]
    for (const tab of tabSpecs) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.authTab = tab.id
      btn.setAttribute('aria-pressed', String(this.activeTab === tab.id))
      btn.textContent = tab.label
      btn.disabled = this.busy
      btn.onclick = () => {
        this.activeTab = tab.id
        this.errorMessage = ''
        this.render()
      }
      tabs.append(btn)
    }
    card.append(tabs)

    if (this.errorMessage) {
      const err = document.createElement('p')
      err.className = 'auth-error'
      err.role = 'alert'
      err.textContent = this.errorMessage
      card.append(err)
    }

    if (this.activeTab === 'login') {
      card.append(this.buildLoginForm())
    } else if (this.activeTab === 'register') {
      card.append(this.buildRegisterForm(starters))
    } else {
      card.append(this.buildGuestForm(starters))
    }

    wrap.append(hero, card)
    this.host.append(wrap)
  }

  private buildLoginForm(): HTMLElement {
    const form = document.createElement('form')
    form.className = 'auth-form'
    form.innerHTML = `
      <label>Tên đăng nhập <input name="username" required minlength="3" maxlength="32" autocomplete="username" placeholder="vd: dev_trainer"></label>
      <label>Mật khẩu <input name="password" type="password" required minlength="6" autocomplete="current-password" placeholder="••••••"></label>
      <div class="auth-actions">
        <button type="submit" class="btn-primary" data-auth-submit="login">Vào Đấu Trường</button>
        <button type="button" class="btn-ghost" data-fill-dev="true" title="Điền nhanh tài khoản dev_trainer / pokiwar123">Tài khoản Dev</button>
      </div>
    `
    const userInput = form.querySelector<HTMLInputElement>('input[name="username"]')!
    const passInput = form.querySelector<HTMLInputElement>('input[name="password"]')!
    const submitBtn = form.querySelector<HTMLButtonElement>('[data-auth-submit="login"]')!
    submitBtn.disabled = this.busy
    form.querySelector<HTMLButtonElement>('[data-fill-dev="true"]')!.onclick = () => {
      userInput.value = 'dev_trainer'
      passInput.value = 'pokiwar123'
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      if (this.busy) return
      void this.handlers.onLogin(userInput.value.trim(), passInput.value)
    }
    return form
  }

  private buildRegisterForm(starters: CatalogPet[]): HTMLElement {
    const form = document.createElement('form')
    form.className = 'auth-form'
    form.innerHTML = `
      <label>Tên đăng nhập (3-32 ký tự chữ/số/_) <input name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" autocomplete="username" placeholder="trainer_vn"></label>
      <label>Tên hiển thị <input name="display_name" maxlength="32" placeholder="Đấu Sĩ Pokiwar"></label>
      <label>Mật khẩu (tối thiểu 6 ký tự) <input name="password" type="password" required minlength="6" autocomplete="new-password"></label>
    `
    form.append(this.buildStarterPicker(starters))
    const submit = document.createElement('button')
    submit.type = 'submit'
    submit.className = 'btn-primary'
    submit.dataset.authSubmit = 'register'
    submit.disabled = this.busy
    submit.textContent = 'Tạo tài khoản & Nhận Pet khởi đầu'
    form.append(submit)

    form.onsubmit = (e) => {
      e.preventDefault()
      if (this.busy) return
      const username = form.querySelector<HTMLInputElement>('input[name="username"]')!.value.trim()
      const displayName = form.querySelector<HTMLInputElement>('input[name="display_name"]')!.value.trim()
      const password = form.querySelector<HTMLInputElement>('input[name="password"]')!.value
      void this.handlers.onRegister(username, password, displayName || username, this.starterPetId)
    }
    return form
  }

  private buildGuestForm(starters: CatalogPet[]): HTMLElement {
    const form = document.createElement('form')
    form.className = 'auth-form'
    form.innerHTML = `
      <p class="auth-hint">Chơi ngay không cần mật khẩu. Bạn có thể nâng cấp lên tài khoản chính thức bất kỳ lúc nào mà vẫn giữ nguyên Pet và hạng PvP.</p>
      <label>Tên hiển thị (tuỳ chọn) <input name="display_name" maxlength="32" placeholder="Lữ Khách Ngũ Hành"></label>
    `
    form.append(this.buildStarterPicker(starters))
    const submit = document.createElement('button')
    submit.type = 'submit'
    submit.className = 'btn-primary'
    submit.dataset.authSubmit = 'guest'
    submit.disabled = this.busy
    submit.textContent = 'Vào chơi ngay (Guest)'
    form.append(submit)

    form.onsubmit = (e) => {
      e.preventDefault()
      if (this.busy) return
      const displayName = form.querySelector<HTMLInputElement>('input[name="display_name"]')!.value.trim()
      void this.handlers.onGuest(this.starterPetId, displayName)
    }
    return form
  }

  private buildStarterPicker(starters: CatalogPet[]): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'starter-picker'
    const label = document.createElement('span')
    label.className = 'starter-label'
    label.textContent = 'Chọn Pet đồng hành khởi đầu:'
    wrap.append(label)

    const grid = document.createElement('div')
    grid.className = 'starter-grid'
    for (const pet of starters) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'starter-option rank-frame'
      btn.dataset.starterPet = pet.id
      btn.dataset.element = pet.element
      btn.dataset.rank = pet.rank
      btn.setAttribute('aria-pressed', String(this.starterPetId === pet.id))
      const art = this.handlers.resolvePetAssets?.(pet.id)
      const imgUrl = art?.portraitUrl ?? art?.spriteUrl
      if (imgUrl) {
        const img = document.createElement('img')
        img.src = imgUrl
        img.alt = pet.name
        img.onerror = () => img.remove()
        btn.append(img)
      }
      const name = document.createElement('strong')
      name.textContent = pet.name
      const el = document.createElement('small')
      el.textContent = `${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]} · HP ${pet.max_hp}`
      const passive = getPetPassive(pet.id)
      const role = document.createElement('span')
      role.className = 'starter-passive-tag'
      role.textContent = passive.name
      btn.append(name, el, role)
      btn.onclick = () => {
        this.starterPetId = pet.id
        this.render()
      }
      grid.append(btn)
    }
    wrap.append(grid)
    return wrap
  }
}
