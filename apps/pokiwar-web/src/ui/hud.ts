import type { Arena } from '../scene/arena'
import type { BattleEvent, Pet, Resource, Side, Status, ViewState } from '../combat/wire'

export const resources = {
  shield: ['⬟', 'Khiên'],
  mana: ['◈', 'Mana'],
  rage: ['ϟ', 'Nộ'],
  elemental_charge: ['❖', 'Điện tích hệ'],
} as const
const statuses: Record<Status, [string, string]> = {
  burn: ['✹', 'Thiêu đốt'], damage_reduction: ['⬟', 'Giảm sát thương'],
  poison: ['✦', 'Độc xuyên khiên'], shield_regen: ['◉', 'Hồi khiên'],
  atk_up: ['↑', 'Tăng công'], def_up: ['↑', 'Tăng thủ'],
}
const sides = ['player', 'opponent'] as const
const bars = ['hp', 'shield', 'mana', 'rage', 'elemental_charge'] as const

export class Hud {
  private pets?: [Pet, Pet]
  constructor(private readonly root: HTMLElement, private readonly arena: Arena) {
    for (const side of sides) {
      this.root.querySelector<HTMLElement>(`[data-pet="${side}"]`)!.innerHTML =
        `<div class="pet-heading"><span data-element></span><h2 data-name></h2></div>
          <div class="pet-bars">${bars.map((kind) => {
            const [icon, name] = kind === 'hp' ? ['♥','HP'] : resources[kind]
            return `<div class="meter ${kind}" data-bar="${kind}"><span class="meter-title"><span aria-hidden="true">${icon}</span> ${name}</span><span class="meter-value"></span><div class="track" role="progressbar" aria-label="${name}"><i></i></div></div>`
          }).join('')}</div><div class="statuses" data-statuses></div>`
    }
  }

  private panel(side: Side) { return this.root.querySelector<HTMLElement>(`[data-pet="${side}"]`)! }
  private pet(side: Side) { return this.pets?.[side === 'player' ? 0 : 1] }
  private turn(text: string) { this.root.querySelector<HTMLElement>('[data-turn]')!.textContent = text }

  sync(state: ViewState) {
    this.pets = structuredClone(state.pets)
    for (const side of sides) this.draw(side)
    if (state.phase.type === 'playing') this.showTurn(state.active_side, state.turn_number)
  }

  private showTurn(side: Side, number: number) {
    this.turn(`Lượt ${number} · ${side === 'player' ? 'Đến lượt bạn' : 'Thủy Long đang đi'}`)
    this.root.dataset.actor = side
  }

  update(event: BattleEvent) {
    switch (event.type) {
      case 'turn_started':
        this.showTurn(event.side, event.turn_number)
        break
      case 'resource_updated': {
        const pet = this.pet(event.side)
        if (!pet) break
        for (const key of Object.keys(resources) as Resource[]) pet[key] = event[key]
        this.draw(event.side)
        break
      }
      case 'resource_drained': {
        const source = this.pet(event.actor)
        const target = this.pet(event.target)
        if (!source || !target) break
        target.mana -= event.mana_drained
        target.rage -= event.rage_drained
        source.mana += event.mana_gained
        source.rage += event.rage_gained
        this.draw(event.actor)
        this.draw(event.target)
        break
      }
      case 'damage_impact':
      case 'status_ticked': {
        const pet = this.pet(event.target)
        if (!pet) break
        pet.hp = event.target_hp_after
        if (event.type === 'damage_impact') pet.shield = event.target_shield_after
        this.draw(event.target)
        break
      }
      case 'status_applied':
      case 'status_expired': {
        const pet = this.pet(event.target)
        if (!pet) break
        pet.statuses = pet.statuses.filter((status) => status.kind !== event.kind)
        if (event.type === 'status_applied') pet.statuses.push(event)
        this.draw(event.target)
        break
      }
      case 'match_ended':
        this.turn(`Kết thúc · Lượt ${event.turn_number}`)
        break
    }
  }

  private draw(side: Side) {
    const pet = this.pet(side)
    if (!pet) return
    const panel = this.panel(side)
    panel.querySelector('[data-name]')!.textContent = pet.stats.name
    panel.querySelector('[data-element]')!.textContent =
      { fire: 'Hỏa', water: 'Thủy', earth: 'Thổ', metal: 'Kim', wood: 'Mộc' }[pet.stats.element]
    for (const key of bars) {
      const bar = panel.querySelector<HTMLElement>(`[data-bar="${key}"]`)!
      const range = bar.querySelector('.track')!
      const max = pet.stats[`max_${key}`]
      bar.querySelector('.meter-value')!.textContent = `${pet[key]}`
      range.setAttribute('aria-valuemax', String(max))
      range.setAttribute('aria-valuenow', String(pet[key]))
      bar.querySelector<HTMLElement>('i')!.style.width = `${max ? pet[key] * 100 / max : 0}%`
    }
    const list = panel.querySelector('[data-statuses]')!
    list.replaceChildren(...pet.statuses.map((status) => {
      const [icon, description] = statuses[status.kind]
      const badge = document.createElement('span')
      badge.className = `status ${status.kind}`
      badge.title = `${description} · ${status.remaining_turns} lượt`
      badge.setAttribute('aria-label', badge.title)
      badge.textContent = `${icon} ${status.remaining_turns}`
      return badge
    }))
  }

  point(side: Side, resource: Resource) {
    const rect = this.panel(side).querySelector(`[data-bar="${resource}"] .track`)!.getBoundingClientRect()
    return this.arena.mapPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
  }

  async flash(side: Side, resource: Resource, duration: number) {
    const bar = this.panel(side).querySelector<HTMLElement>(`[data-bar="${resource}"] .track`)!
    await bar.animate([{ filter: 'brightness(2.8)' }, { filter: 'brightness(1)' }], { duration }).finished
  }
}
