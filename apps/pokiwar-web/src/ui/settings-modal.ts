import { ELEMENT_LABELS } from '../combat/catalog'
import { SPEEDS } from '../combat/timing'
import { gems } from '../scene/constants'
import { ELEMENT_COUNTER_CYCLE } from './element-matchup'

const SETTINGS_STORAGE_KEY = 'pokiwar.player_settings.v1'

export interface PlayerSettingsState {
  musicVolume: number
  musicMuted: boolean
  sfxVolume: number
  sfxMuted: boolean
  speed: number
  shaderVfx: boolean
  reducedMotion: boolean
}

export interface SettingsModalHandlers {
  onChange(settings: PlayerSettingsState): void
}

function defaultSettings(): PlayerSettingsState {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return {
    musicVolume: 75,
    musicMuted: false,
    sfxVolume: 85,
    sfxMuted: false,
    speed: SPEEDS[0],
    shaderVfx: true,
    reducedMotion: prefersReduced,
  }
}

function loadSettings(): PlayerSettingsState {
  const base = defaultSettings()
  if (typeof window === 'undefined') return base
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<PlayerSettingsState>
    return {
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? Math.max(0, Math.min(100, Math.round(parsed.musicVolume)))
          : base.musicVolume,
      musicMuted: typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : base.musicMuted,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.max(0, Math.min(100, Math.round(parsed.sfxVolume)))
          : base.sfxVolume,
      sfxMuted: typeof parsed.sfxMuted === 'boolean' ? parsed.sfxMuted : base.sfxMuted,
      speed:
        typeof parsed.speed === 'number' && SPEEDS.includes(parsed.speed as (typeof SPEEDS)[number])
          ? parsed.speed
          : base.speed,
      shaderVfx: typeof parsed.shaderVfx === 'boolean' ? parsed.shaderVfx : base.shaderVfx,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : base.reducedMotion,
    }
  } catch {
    return base
  }
}

function saveSettings(state: PlayerSettingsState): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore restricted storage safely.
  }
}

export class SettingsModal {
  private settings: PlayerSettingsState = loadSettings()
  private openState = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: SettingsModalHandlers,
  ) {}

  getSettings(): PlayerSettingsState {
    return { ...this.settings }
  }

  update(patch: Partial<PlayerSettingsState>): void {
    this.settings = { ...this.settings, ...patch }
    saveSettings(this.settings)
    this.handlers.onChange(this.getSettings())
    if (this.openState) this.render()
  }

  cycleSpeed(): number {
    const idx = SPEEDS.findIndex((s) => s === this.settings.speed)
    const next = SPEEDS[(idx + 1) % SPEEDS.length]
    this.update({ speed: next })
    return next
  }

  open(): void {
    this.openState = true
    this.render()
  }

  close(): void {
    this.openState = false
    this.host.innerHTML = ''
    this.host.hidden = true
  }

  isOpen(): boolean {
    return this.openState
  }

  private render(): void {
    this.host.hidden = false
    this.host.innerHTML = ''

    const backdrop = document.createElement('div')
    backdrop.className = 'settings-backdrop'
    backdrop.onclick = (e) => {
      if (e.target === backdrop) this.close()
    }

    const panel = document.createElement('section')
    panel.className = 'settings-panel'
    panel.dataset.settingsModal = 'true'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', 'Cài Đặt & Cẩm Nang Ngũ Hành')

    const header = document.createElement('header')
    header.className = 'settings-head'
    const titleWrap = document.createElement('div')
    const title = document.createElement('h2')
    title.textContent = 'Cài Đặt & Cẩm Nang Ngũ Hành'
    const subtitle = document.createElement('p')
    subtitle.textContent = 'Tùy chỉnh âm thanh, tốc độ trận đấu, hiệu ứng đồ họa và tra cứu khắc hệ.'
    titleWrap.append(title, subtitle)

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.dataset.closeSettings = 'true'
    closeBtn.textContent = 'Đóng'
    closeBtn.onclick = () => this.close()
    header.append(titleWrap, closeBtn)

    const body = document.createElement('div')
    body.className = 'settings-grid'

    // Column 1: Audio & Visual Controls
    const audioBox = document.createElement('div')
    audioBox.className = 'settings-card'
    const audioTitle = document.createElement('h3')
    audioTitle.textContent = 'Âm Thanh & Trải Nghiệm'
    audioBox.append(audioTitle)

    audioBox.append(
      this.makeSliderRow(
        'Nhạc nền (BGM)',
        this.settings.musicVolume,
        this.settings.musicMuted,
        'music',
        (val) => this.update({ musicVolume: val }),
        (muted) => this.update({ musicMuted: muted }),
      ),
      this.makeSliderRow(
        'Hiệu ứng (SFX)',
        this.settings.sfxVolume,
        this.settings.sfxMuted,
        'effects',
        (val) => this.update({ sfxVolume: val }),
        (muted) => this.update({ sfxMuted: muted }),
      ),
    )

    const speedRow = document.createElement('div')
    speedRow.className = 'settings-row'
    const speedLbl = document.createElement('span')
    speedLbl.textContent = 'Tốc độ diễn hoạt trận đấu'
    const speedBtns = document.createElement('div')
    speedBtns.className = 'segmented'
    for (const sp of SPEEDS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.settingsSpeed = String(sp)
      btn.setAttribute('aria-pressed', String(this.settings.speed === sp))
      btn.textContent = `${sp.toFixed(1)}x`
      btn.onclick = () => this.update({ speed: sp })
      speedBtns.append(btn)
    }
    speedRow.append(speedLbl, speedBtns)
    audioBox.append(speedRow)

    audioBox.append(
      this.makeToggleRow(
        'Hiệu ứng VFX & Ánh Sáng Shader',
        this.settings.shaderVfx,
        'shader-vfx',
        (checked) => this.update({ shaderVfx: checked }),
      ),
      this.makeToggleRow(
        'Giảm rung lắc & chuyển động (Reduced Motion)',
        this.settings.reducedMotion,
        'reduced-motion',
        (checked) => this.update({ reducedMotion: checked }),
      ),
    )

    // Column 2: 5-Element Counter Cycle & Gem Guide
    const guideBox = document.createElement('div')
    guideBox.className = 'settings-card'
    const guideTitle = document.createElement('h3')
    guideTitle.textContent = 'Vòng Khắc Chế Ngũ Hành (+25% ST)'
    guideBox.append(guideTitle)

    const cycle = document.createElement('div')
    cycle.className = 'element-cycle-strip'
    ELEMENT_COUNTER_CYCLE.forEach((elKey, i) => {
      const pill = document.createElement('span')
      pill.className = 'element-pill'
      pill.dataset.element = elKey
      pill.textContent = ELEMENT_LABELS[elKey]
      cycle.append(pill)
      if (i < ELEMENT_COUNTER_CYCLE.length) {
        const arrow = document.createElement('span')
        arrow.className = 'cycle-arrow'
        arrow.textContent = i === ELEMENT_COUNTER_CYCLE.length - 1 ? '↻ Kim' : '→'
        cycle.append(arrow)
      }
    })
    guideBox.append(cycle)

    const rulesNote = document.createElement('p')
    rulesNote.className = 'settings-note'
    rulesNote.textContent =
      'Tấn công hệ bị khắc gây +25% sát thương; đánh ngược hệ giảm -20%. Ghép 4–5 viên hoặc chữ L/T để nhận Thêm Lượt và kích nổ Liên Hoàn!'
    guideBox.append(rulesNote)

    const gemList = document.createElement('div')
    gemList.className = 'settings-gem-list'
    const gemHints: Record<string, string> = {
      sword: 'Đánh thường theo chỉ số Công của Pet',
      shield: 'Tích Khiên hấp thụ sát thương',
      mana: 'Nạp Mana để kích hoạt Thẻ Bài Ultimate',
      rage: 'Nạp 100 Nộ để tung Tuyệt Kỹ Nộ',
      elemental: 'Tích điện tích Hệ & kích hoạt cộng hưởng',
    }
    for (const [kind, gem] of Object.entries(gems)) {
      const row = document.createElement('div')
      row.className = 'settings-gem-row'
      const dot = document.createElement('span')
      dot.className = 'gem-dot'
      dot.style.background = `#${gem.tone.toString(16).padStart(6, '0')}`
      const name = document.createElement('strong')
      name.textContent = gem.label
      const desc = document.createElement('small')
      desc.textContent = gemHints[kind] ?? ''
      row.append(dot, name, desc)
      gemList.append(row)
    }
    guideBox.append(gemList)

    body.append(audioBox, guideBox)
    panel.append(header, body)
    backdrop.append(panel)
    this.host.append(backdrop)
  }

  private makeSliderRow(
    label: string,
    volume: number,
    muted: boolean,
    key: string,
    onVolume: (v: number) => void,
    onMute: (m: boolean) => void,
  ): HTMLElement {
    const row = document.createElement('div')
    row.className = 'settings-slider-row'
    const lbl = document.createElement('span')
    lbl.textContent = `${label} (${muted ? 'Tắt' : `${volume}%`})`
    const input = document.createElement('input')
    input.type = 'range'
    input.min = '0'
    input.max = '100'
    input.value = String(volume)
    input.dataset.settingsVolume = key
    input.oninput = () => onVolume(input.valueAsNumber)
    const muteBtn = document.createElement('button')
    muteBtn.type = 'button'
    muteBtn.dataset.settingsMute = key
    muteBtn.setAttribute('aria-pressed', String(muted))
    muteBtn.textContent = muted ? 'Bật tiếng' : 'Tắt tiếng'
    muteBtn.onclick = () => onMute(!muted)
    row.append(lbl, input, muteBtn)
    return row
  }

  private makeToggleRow(
    label: string,
    checked: boolean,
    key: string,
    onToggle: (c: boolean) => void,
  ): HTMLElement {
    const wrap = document.createElement('label')
    wrap.className = 'settings-toggle-row'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = checked
    input.dataset.settingsToggle = key
    input.onchange = () => onToggle(input.checked)
    const span = document.createElement('span')
    span.textContent = label
    wrap.append(input, span)
    return wrap
  }
}
