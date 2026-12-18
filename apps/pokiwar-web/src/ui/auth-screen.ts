import type { ResolvedArenaAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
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
  resolveArenaAssets?(regionId: string): ResolvedArenaAssets
}

type AuthTab = 'login' | 'register' | 'guest'

const CREST_SVG = `<svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <path d="M24 3L41 11V24C41 34.5 33.6 41.9 24 45C14.4 41.9 7 34.5 7 24V11L24 3Z" fill="url(#pkShield)" stroke="#FFE396" stroke-width="2.2"/>
  <path d="M24 9L34 14V23.5C34 30.2 29.7 35.4 24 37.8C18.3 35.4 14 30.2 14 23.5V14L24 9Z" fill="rgba(50,229,255,0.22)" stroke="#5BEBFF" stroke-width="1.4"/>
  <path d="M24 13L27.5 21L35 24L27.5 27L24 35L20.5 27L13 24L20.5 21L24 13Z" fill="#FFF3C8"/>
  <defs>
    <linearGradient id="pkShield" x1="24" y1="3" x2="24" y2="45" gradientUnits="userSpaceOnUse">
      <stop stop-color="#1E6DB8"/><stop offset="1" stop-color="#081C3E"/>
    </linearGradient>
  </defs>
</svg>`

function pickBalancedStarters(): CatalogPet[] {
  const pool = CATALOG_PETS.filter((p) => p.form === 1 && p.evolves_from === null && !petHasUltimate(p))
  const byElement: CatalogPet[] = []
  const seenIds = new Set<string>()
  for (const el of ['fire', 'water', 'wood', 'metal', 'earth'] as const) {
    const match = pool.find((p) => p.element === el)
    if (match) {
      byElement.push(match)
      seenIds.add(match.id)
    }
  }
  for (const p of pool) {
    if (byElement.length >= 10) break
    if (!seenIds.has(p.id)) {
      byElement.push(p)
      seenIds.add(p.id)
    }
  }
  return byElement
}

function pickGuardianPair(): [CatalogPet | null, CatalogPet | null] {
  const form3 = CATALOG_PETS.filter((p) => p.form === 3)
  const left = form3.find((p) => p.rank === 'S') ?? form3[0] ?? CATALOG_PETS[0] ?? null
  const right =
    form3.find((p) => p.id !== left?.id && p.element === 'fire') ??
    form3.find((p) => p.id !== left?.id) ??
    CATALOG_PETS[1] ??
    null
  return [left, right]
}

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

  private buildGuardianColumn(pet: CatalogPet | null, side: 'left' | 'right'): HTMLElement {
    const col = document.createElement('div')
    col.className = `pk-guardian-col is-${side}`
    if (!pet) return col

    const pedestal = document.createElement('div')
    pedestal.className = `pk-pedestal-stage ${side === 'left' ? 'is-emerald' : ''}`
    const beams = document.createElement('div')
    beams.className = 'pk-pedestal-beams'
    const ring = document.createElement('div')
    ring.className = 'pk-pedestal-ring'
    pedestal.append(beams, ring)

    const art = this.handlers.resolvePetAssets?.(pet.id)
    const imgUrl = art?.spriteUrl ?? art?.portraitUrl
    if (imgUrl) {
      const img = document.createElement('img')
      img.className = 'pk-pedestal-sprite'
      img.src = imgUrl
      img.alt = pet.name
      img.onerror = () => img.remove()
      pedestal.append(img)
    }

    const tag = document.createElement('span')
    tag.className = 'pk-guardian-tag'
    tag.textContent = `${art?.displayName ?? pet.name} · ${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]}`
    col.append(pedestal, tag)
    return col
  }

  render(): void {
    const starters = pickBalancedStarters()
    if (starters.length > 0 && !starters.some((p) => p.id === this.starterPetId)) {
      this.starterPetId = starters[0].id
    }
    this.host.innerHTML = ''

    const wrap = document.createElement('section')
    wrap.className = 'pk-splash'
    const backdrop = this.handlers.resolveArenaAssets?.('region_1')?.backdropUrl
    if (backdrop) {
      wrap.style.backgroundImage = `url("${backdrop}")`
    }

    // Winged Pokiwar Crest Logo Header
    const header = document.createElement('header')
    header.className = 'pk-splash-header'
    const titleRow = document.createElement('div')
    titleRow.className = 'pk-crest-title'
    titleRow.innerHTML = CREST_SVG
    const h1 = document.createElement('h1')
    h1.textContent = 'POKIWAR'
    titleRow.append(h1)

    const subRow = document.createElement('div')
    subRow.className = 'pk-crest-sub'
    const subtitleText = document.createElement('span')
    subtitleText.textContent = 'Đấu Trường Linh Thú Ngũ Hành'
    const statusPill = document.createElement('span')
    statusPill.className = 'backend-badge'
    statusPill.dataset.authServerStatus = this.serverReachable ? 'server' : 'local'
    statusPill.textContent = this.serverReachable ? '● Trực Tuyến' : '● Ngoại Tuyến'
    subRow.append(subtitleText, statusPill)

    header.append(titleRow, subRow)

    // Center 3-Column Stage: Left Guardian | Start Gate Medallion | Right Guardian
    const stage = document.createElement('div')
    stage.className = 'pk-splash-stage'
    const [leftGuardian, rightGuardian] = pickGuardianPair()

    const gate = document.createElement('div')
    gate.className = 'pk-frame pk-auth-gate'

    const tabs = document.createElement('div')
    tabs.className = 'auth-tabs'
    const tabSpecs: { id: AuthTab; label: string }[] = [
      { id: 'login', label: 'Đăng Nhập' },
      { id: 'register', label: 'Tạo Nhân Vật' },
      { id: 'guest', label: 'Chơi Nhanh' },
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
    gate.append(tabs)

    if (this.errorMessage) {
      const err = document.createElement('p')
      err.className = 'auth-error'
      err.role = 'alert'
      err.textContent = this.errorMessage
      gate.append(err)
    }

    if (this.activeTab === 'login') {
      gate.append(this.buildLoginForm())
    } else if (this.activeTab === 'register') {
      gate.append(this.buildRegisterForm(starters))
    } else {
      gate.append(this.buildGuestForm(starters))
    }

    if (!this.serverReachable) {
      const offlineWarn = document.createElement('div')
      offlineWarn.className = 'auth-offline-banner'
      const msg = document.createElement('small')
      msg.textContent = 'Máy chủ chưa phản hồi — có thể vào luyện tập Ngoại tuyến.'
      const offBtn = document.createElement('button')
      offBtn.type = 'button'
      offBtn.textContent = 'Vào Chơi Ngoại Tuyến'
      offBtn.onclick = () => this.handlers.onPlayOffline()
      offlineWarn.append(msg, offBtn)
      gate.append(offlineWarn)
    }

    stage.append(
      this.buildGuardianColumn(leftGuardian, 'left'),
      gate,
      this.buildGuardianColumn(rightGuardian, 'right'),
    )
    wrap.append(header, stage)
    this.host.append(wrap)
  }

  private buildLoginForm(): HTMLElement {
    const form = document.createElement('form')
    form.className = 'auth-form'
    form.innerHTML = `
      <label>Tên Đấu Sĩ <input name="username" required minlength="3" maxlength="32" autocomplete="username" placeholder="vd: dev_trainer"></label>
      <label>Mật Khẩu <input name="password" type="password" required minlength="6" autocomplete="current-password" placeholder="••••••"></label>
      <div class="auth-actions">
        <button type="submit" class="pk-crimson-cta" style="flex:1" data-auth-submit="login">Vào Thế Giới Pokiwar</button>
        <button type="button" class="btn-ghost" data-fill-dev="true" title="Điền nhanh tài khoản dev_trainer / pokiwar123">Điền Nhanh</button>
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
      <label>Tên đăng nhập <input name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" autocomplete="username" placeholder="trainer_vn"></label>
      <label>Tên hiển thị <input name="display_name" maxlength="32" placeholder="Đấu Sĩ Pokiwar"></label>
      <label>Mật khẩu <input name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự"></label>
    `
    form.append(this.buildStarterPicker(starters))
    const submit = document.createElement('button')
    submit.type = 'submit'
    submit.className = 'pk-crimson-cta'
    submit.dataset.authSubmit = 'register'
    submit.disabled = this.busy
    submit.textContent = 'Khởi Hành & Nhận Linh Thú'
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
      <label>Tên hiển thị (tuỳ chọn) <input name="display_name" maxlength="32" placeholder="Lữ Khách Ngũ Hành"></label>
    `
    form.append(this.buildStarterPicker(starters))
    const submit = document.createElement('button')
    submit.type = 'submit'
    submit.className = 'pk-crimson-cta'
    submit.dataset.authSubmit = 'guest'
    submit.disabled = this.busy
    submit.textContent = 'Vào Chơi Ngay'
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
    label.textContent = 'Chọn Linh Thú Đồng Hành:'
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
      el.textContent = ELEMENT_LABELS[pet.element]
      btn.append(name, el)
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
