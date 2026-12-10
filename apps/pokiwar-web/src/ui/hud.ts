import type { Arena } from '../scene/arena'
import { elementHue, gems } from '../scene/paint'
import { icon } from './icons'
import type {
  BattleEvent,
  EventOf,
  Gem,
  PassiveView,
  Pet,
  Resource,
  Side,
  Status,
  ViewState,
} from '../combat/wire'

export const resources: Record<Resource, string> = {
  shield: 'Khiên', mana: 'Mana', rage: 'Nộ', elemental_charge: 'Điện tích hệ',
}
const statuses: Record<Status, string> = {
  burn: 'Thiêu đốt', damage_reduction: 'Giảm sát thương', poison: 'Độc xuyên khiên',
  shield_regen: 'Hồi khiên', atk_up: 'Tăng công', def_up: 'Tăng thủ',
}
const sides = ['player', 'opponent'] as const
const bars = ['hp', 'shield', 'mana', 'rage', 'elemental_charge'] as const

export class Hud {
  private pets?: [Pet, Pet]
  private readonly tally: HTMLElement
  private readonly stage: HTMLElement
  private readonly tallyCounts = new Map<Gem, number>()
  private readonly flashes = new WeakMap<HTMLElement, Animation>()

  constructor(private readonly root: HTMLElement, private readonly arena: Arena) {
    this.stage = this.root.querySelector<HTMLElement>('.stage')!
    this.tally = this.stage.querySelector<HTMLElement>('.wave-tally')!
    for (const side of sides) {
      this.root.querySelector<HTMLElement>(`[data-pet="${side}"]`)!.innerHTML =
        `<div class="pet-heading"><span data-element></span><h2 data-name></h2></div>
          <div class="pet-passive" data-passive hidden></div>
          <div class="pet-bars">${bars.map((kind) => {
            const name = kind === 'hp' ? 'HP' : resources[kind]
            const graphic = icon(kind === 'elemental_charge' ? 'elemental' : kind)
            return `<div class="meter ${kind}" data-bar="${kind}"><span class="meter-title">${graphic} ${name}</span><span class="meter-value"></span><div class="track" role="progressbar" aria-label="${name}"><i></i></div></div>`
          }).join('')}</div><div class="statuses" data-statuses></div>`
    }
  }

  private panel(side: Side) { return this.root.querySelector<HTMLElement>(`[data-pet="${side}"]`)! }
  private pet(side: Side) { return this.pets?.[side === 'player' ? 0 : 1] }
  private turn(text: string) { this.root.querySelector<HTMLElement>('[data-turn]')!.textContent = text }

  showTally(waves: readonly EventOf<'match_cleared'>[]) {
    this.tallyCounts.clear()
    for (const { clusters } of waves) {
      for (const { gem, cells } of clusters) {
        this.tallyCounts.set(gem, (this.tallyCounts.get(gem) ?? 0) + cells.length)
      }
    }
    this.stage.dataset.boardFrozen = 'true'
    this.tally.hidden = false
    this.drawTally()
  }

  payTally({ clusters }: EventOf<'match_cleared'>) {
    for (const { gem, cells } of clusters) {
      const remaining = (this.tallyCounts.get(gem) ?? 0) - cells.length
      if (remaining > 0) this.tallyCounts.set(gem, remaining)
      else this.tallyCounts.delete(gem)
    }
    if (this.tallyCounts.size === 0) this.tally.hidden = true
    this.drawTally()
  }

  tallyPoint(gem: Gem) {
    const rect = this.tally.querySelector(`[data-gem="${gem}"] :first-child`)?.getBoundingClientRect()
    return rect && this.arena.mapPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
  }

  private drawTally() {
    this.tally.querySelector('[data-tally-rows]')!.replaceChildren(...Array.from(this.tallyCounts, ([kind, count]) => {
      const gem = gems[kind]
      const row = document.createElement('div')
      row.className = 'tally-row'
      row.dataset.gem = kind
      row.style.setProperty('--gem-tone', `#${gem.tone.toString(16)}`)
      row.innerHTML = icon(kind)
      const caption = document.createElement('span')
      caption.textContent = gem.label
      const quantity = document.createElement('strong')
      quantity.textContent = `x${count}`
      row.append(caption, quantity)
      return row
    }))
  }

  private clearTally() {
    this.tallyCounts.clear()
    this.tally.hidden = true
    delete this.stage.dataset.boardFrozen
  }

  setPassives(passives: [PassiveView | null, PassiveView | null]) {
    for (const [idx, side] of sides.entries()) {
      const box = this.panel(side).querySelector<HTMLElement>('[data-passive]')
      if (!box) continue
      const passive = passives[idx]
      if (!passive) {
        box.hidden = true
        box.textContent = ''
        box.removeAttribute('title')
      } else {
        box.hidden = false
        box.textContent = `Bị động: ${passive.name}`
        box.title = passive.description
      }
    }
  }

  private flashPassive(side: Side) {
    const box = this.panel(side).querySelector<HTMLElement>('[data-passive]')
    if (!box || box.hidden) return
    this.flashes.get(box)?.cancel()
    const anim = box.animate([{ filter: 'brightness(2)' }, { filter: 'brightness(1)' }], { duration: 420 })
    this.flashes.set(box, anim)
    void anim.finished.catch(() => {})
  }

  showResource(side: Side, resource: Resource, value: number): boolean {
    const pet = this.pet(side)
    if (!pet || pet[resource] === value) return false
    pet[resource] = value
    this.drawMeter(this.panel(side), pet, resource)
    return true
  }

  sync(state: ViewState) {
    this.clearTally()
    this.pets = structuredClone(state.pets)
    for (const side of sides) this.draw(side)
    if (state.phase.type === 'playing') this.showTurn(state.active_side, state.turn_number)
  }

  private showTurn(side: Side, number: number) {
    const opponentName = this.pet('opponent')?.stats.name ?? 'Đối thủ'
    this.turn(`Lượt ${number} - ${side === 'player' ? 'Đến lượt bạn' : `${opponentName} đang đi`}`)
    this.root.dataset.actor = side
  }

  update(event: BattleEvent) {
    switch (event.type) {
      case 'turn_started':
        this.showTurn(event.side, event.turn_number)
        break
      case 'passive_triggered':
        this.flashPassive(event.owner)
        break
      case 'resource_updated': {
        const pet = this.pet(event.side)
        if (!pet) break
        for (const key of Object.keys(resources) as Resource[]) this.showResource(event.side, key, event[key])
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
        this.turn(`Kết thúc - Lượt ${event.turn_number}`)
        break
    }
  }

  private draw(side: Side) {
    const pet = this.pet(side)
    if (!pet) return
    const panel = this.panel(side)
    panel.style.setProperty('--pet-color', `#${elementHue[pet.stats.element].toString(16).padStart(6, '0')}`)
    panel.querySelector('[data-name]')!.textContent = pet.stats.name
    panel.querySelector('[data-element]')!.textContent =
      { fire: 'Hỏa', water: 'Thủy', earth: 'Thổ', metal: 'Kim', wood: 'Mộc' }[pet.stats.element]
    for (const key of bars) this.drawMeter(panel, pet, key)
    const list = panel.querySelector('[data-statuses]')!
    list.replaceChildren(...pet.statuses.map((status) => {
      const description = statuses[status.kind]
      const badge = document.createElement('span')
      badge.className = `status ${status.kind}`
      badge.title = `${description} - ${status.remaining_turns} lượt`
      badge.setAttribute('aria-label', badge.title)
      badge.innerHTML = icon(status.kind)
      badge.append(String(status.remaining_turns))
      return badge
    }))
  }

  private drawMeter(panel: HTMLElement, pet: Pet, key: typeof bars[number]) {
    const bar = panel.querySelector<HTMLElement>(`[data-bar="${key}"]`)!
    const range = bar.querySelector('.track')!
    const max = pet.stats[`max_${key}`]
    bar.querySelector('.meter-value')!.textContent = `${pet[key]}`
    range.setAttribute('aria-valuemax', String(max))
    range.setAttribute('aria-valuenow', String(pet[key]))
    bar.querySelector<HTMLElement>('i')!.style.width = `${max ? pet[key] * 100 / max : 0}%`
  }

  point(side: Side, resource: Resource) {
    const rect = this.panel(side).querySelector(`[data-bar="${resource}"] .track`)!.getBoundingClientRect()
    return this.arena.mapPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
  }

  async flash(side: Side, resource: Resource, duration: number) {
    const bar = this.panel(side).querySelector<HTMLElement>(`[data-bar="${resource}"] .track`)!
    this.flashes.get(bar)?.cancel()
    const flash = bar.animate([{ filter: 'brightness(2.8)' }, { filter: 'brightness(1)' }], { duration })
    this.flashes.set(bar, flash)
    await flash.finished.catch(() => {})
    if (this.flashes.get(bar) === flash) this.flashes.delete(bar)
  }
}
