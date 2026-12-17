import { freshTiming, playback, SPEEDS, type TimingGroup } from '../combat/timing'

const groups: Record<TimingGroup, string> = {
  playback: 'Tốc độ phát', swap: 'Đổi ngọc', match_clear: 'Nổ cụm', energy_orb: 'Hạt năng lượng',
  card_cutin: 'Cắt cảnh thẻ', gem_transform: 'Đổi màu ngọc', resource_drain: 'Hút tài nguyên',
  pet_action: 'Động tác Pet', impact: 'Va chạm', board_refill: 'Rơi và sinh ngọc',
  cascade: 'Liên hoàn', deadlock: 'Xáo bàn', turn: 'Chuyển lượt', pet_idle: 'Chuyển động chờ', audio: 'Âm thanh',
}

export class Tuner {
  settings = freshTiming()
  speed = SPEEDS[0]
  private readonly knobs = new Map<string, HTMLInputElement | HTMLSelectElement>()
  private readonly speeds: HTMLButtonElement[] = []
  private readonly output: HTMLElement

  constructor(root: HTMLElement) {
    this.output = root.querySelector('[data-io]')!
    const speedRow = root.querySelector('[data-speeds]')!
    for (const speed of SPEEDS) {
      const button = document.createElement('button')
      button.textContent = `${speed.toFixed(1)}x`
      button.type = 'button'
      button.onclick = () => { this.speed = speed; this.paintSpeed() }
      this.speeds.push(button)
      speedRow.append(button)
    }
    this.paintSpeed()
    const list = root.querySelector('[data-knobs]')!
    if (list.hasAttribute('hidden'))return
    for (const [group, groupLabel] of Object.entries(groups)) {
      const section = document.createElement('details')
      section.open = group === 'swap'
      const title = document.createElement('summary')
      title.textContent = groupLabel
      section.append(title)
      for (const [key, initial] of Object.entries(this.settings[group as TimingGroup])) {
        if (Array.isArray(initial)) continue
        const row = document.createElement('label')
        const caption = document.createElement('span')
        caption.id = `timing-${group}-${key}`
        caption.textContent = key.replace(/_/g, ' ')
        row.append(caption)
        const control = typeof initial === 'string' ? document.createElement('select') : document.createElement('input')
        if (control instanceof HTMLSelectElement) {
          row.className = 'select-knob'
          control.append(new Option('easeOutCubic'), new Option('easeOutQuad'), new Option('linear'))
        } else {
          control.type = 'number'
          control.min = '0'
          if (key.endsWith('_cycle_ms')) control.min = '1'
          const ratio = key.endsWith('_alpha') || key.includes('_scale') || key.endsWith('_gain')
          control.max = key.endsWith('_ms') ? '10000' : ratio ? '1' : '500'
          control.step = key.endsWith('_ms') || key.endsWith('_px') ? '1' : 'any'
        }
        control.setAttribute('aria-labelledby', caption.id)
        control.value = String(initial)
        control.onchange = () => {
          const sectionValues = this.settings[group as TimingGroup] as Record<string, unknown>
          if (control instanceof HTMLSelectElement) sectionValues[key] = control.value
          else if (control.value.trim() && control.checkValidity() && Number.isFinite(control.valueAsNumber)) {
            sectionValues[key] = control.valueAsNumber
          } else control.value = String(sectionValues[key])
        }
        this.knobs.set(`${group}.${key}`, control)
        row.append(control)
        section.append(row)
      }
      list.append(section)
    }
    root.querySelector<HTMLButtonElement>('[data-reset]')!.onclick = () => this.reset()
    root.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = () => { void this.copy() }
    root.querySelector<HTMLButtonElement>('[data-export]')!.onclick = () => this.export()
  }

  current = () => playback(this.settings, this.speed)

  setSpeed(next: number): void {
    if (!SPEEDS.includes(next as (typeof SPEEDS)[number])) return
    this.speed = next as (typeof SPEEDS)[number]
    this.paintSpeed()
  }

  private paintSpeed() {
    this.speeds.forEach((button, i) => button.setAttribute('aria-pressed', String(SPEEDS[i] === this.speed)))
  }

  private reset() {
    this.settings = freshTiming()
    this.speed = SPEEDS[0]
    this.paintSpeed()
    for (const [name, control] of this.knobs) {
      const [group, key] = name.split('.') as [TimingGroup, string]
      const values = this.settings[group] as Record<string, unknown>
      control.value = String(values[key])
    }
    this.output.textContent = 'Đã khôi phục mặc định.'
  }

  private json() { return JSON.stringify(this.settings, null, 2) + '\n' }

  private async copy() {
    try {
      await navigator.clipboard.writeText(this.json())
      this.output.textContent = 'Đã sao chép JSON.'
    } catch {
      this.output.textContent = 'Trình duyệt chặn sao chép. Dùng nút Xuất JSON để lưu.'
    }
  }

  private export() {
    const url = URL.createObjectURL(new Blob([this.json()], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'animation-timing.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    this.output.textContent = 'Đã xuất animation-timing.json.'
  }
}
