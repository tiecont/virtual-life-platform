import { shouldFlipPetArt } from '../combat/bespoke-registry'
import { CATALOG_PETS_BY_ID, formatRankShort } from '../combat/catalog'
import { animate, type Arena } from '../scene/arena'
import type { Playback } from '../combat/timing'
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
  burn: 'Thiêu đốt',
  damage_reduction: 'Giảm sát thương',
  poison: 'Độc xuyên khiên',
  shield_regen: 'Hồi khiên',
  atk_up: 'Tăng công',
  def_up: 'Tăng thủ',
  hp_regen: 'Hồi huyết',
  crit_up: 'Tăng bạo kích',
  thorns: 'Phản đòn gai',
  undying: 'Bất tử 1 HP',
  armor_break: 'Phá giáp',
  weaken: 'Suy nhược',
  grievous_wounds: 'Trọng thương',
  silence: 'Câm lặng',
}
const sides = ['player', 'opponent'] as const
const bars = ['hp', 'shield', 'mana', 'rage', 'elemental_charge'] as const

export class Hud {
  private pets?: [Pet, Pet]
  private readonly tally: HTMLElement
  private readonly stage: HTMLElement
  private readonly tallyCounts = new Map<Gem, number>()
  private readonly flashes = new WeakMap<HTMLElement, Animation>()
  private qteRunId = 0

  constructor(private readonly root: HTMLElement, private readonly arena: Arena) {
    this.stage = this.root.querySelector<HTMLElement>('.stage')!
    this.tally = this.stage.querySelector<HTMLElement>('.wave-tally')!
    for (const side of sides) {
      this.root.querySelector<HTMLElement>(`[data-pet="${side}"]`)!.innerHTML =
        `<div class="portrait"><img alt=""></div><div class="pet-heading"><span data-element></span><h2 data-name></h2></div>
          <div class="pet-passive" data-passive hidden></div>
          <div class="pet-bars">${bars.map((kind) => {
            const name = kind === 'hp' ? 'Máu' : resources[kind]
            const graphic = icon(kind === 'elemental_charge' ? 'elemental' : kind)
            return `<div class="meter ${kind}" data-bar="${kind}"><span class="meter-title">${graphic} ${name}</span><span class="meter-value"></span><div class="track" role="progressbar" aria-label="${name}"><i></i></div></div>`
          }).join('')}</div><div class="pet-domain-gauge" data-domain hidden></div><div class="statuses" data-statuses></div>`
    }
  }

  private panel(side: Side) { return this.root.querySelector<HTMLElement>(`[data-pet="${side}"]`)! }
  private pet(side: Side) { return this.pets?.[side === 'player' ? 0 : 1] }
  private turn(text: string) { this.root.querySelector<HTMLElement>('[data-turn]')!.textContent = text }

  async showTally(waves: readonly EventOf<'match_cleared'>[], attacking: boolean, timing: Playback) {
    this.tallyCounts.clear()
    for (const { clusters } of waves) {
      for (const { gem, cells } of clusters) {
        this.tallyCounts.set(gem, (this.tallyCounts.get(gem) ?? 0) + cells.length)
      }
    }
    this.stage.dataset.boardFrozen = 'true'
    if (!attacking || !this.tallyCounts.size) return
    this.arena.showBoard(false)
    this.tally.hidden = false
    const title = this.tally.querySelector('strong')!
    title.hidden = waves.length < 2
    title.textContent = 'Liên hoàn ×' + waves.length
    if (waves.length >= 2) {
      this.showQteCombo(waves.length >= 3 ? 'perfect' : 'good', timing.ms(860))
    }
    this.drawTally()
    const rows = Array.from(this.tally.querySelectorAll<HTMLElement>('.tally-row'))
    const { tally_ms, tally_stagger_ms } = timing.settings.cascade
    const duration = tally_ms + (rows.length - 1) * tally_stagger_ms
    await animate(timing.ms(duration), progress => {
      rows.forEach((row, index) => {
        const t = Math.max(0, Math.min(1, (progress * duration - index * tally_stagger_ms) / Math.max(1, tally_ms * .52)))
        row.style.opacity = String(.2 + .8 * t)
        row.style.transform = 'translateY(' + (1 - t) * .35 + 'em) scale(' + (1 + .12 * Math.sin(t * Math.PI)) + ')'
      })
    })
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
      const chip = document.createElement('img')
      chip.className = 'gem-chip'
      chip.alt = ''
      chip.src = this.arena.gemImage(kind)
      row.append(chip)
      const caption = document.createElement('span')
      caption.textContent = gem.label
      const quantity = document.createElement('strong')
      quantity.textContent = String(count)
      row.append(caption, quantity)
      return row
    }))
  }

  private clearTally() {
    this.tallyCounts.clear()
    this.tally.hidden = true
    this.arena.showBoard(true)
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
        box.innerHTML = icon('brand')
        box.setAttribute('aria-label', passive.description)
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

  private showGains(event: EventOf<'resource_updated'>) {
    const panel = this.panel(event.side)
    for (const key of Object.keys(resources) as Resource[]) {
      const gain = key === 'elemental_charge' ? event.delta_elemental : event[`delta_${key}`]
      if (gain <= 0) continue
      const bar = panel.querySelector(`[data-bar="${key}"]`)!
      bar.querySelector('.meter-gain')?.remove()
      const popup = document.createElement('span')
      popup.className = 'meter-gain'
      popup.textContent = '+' + gain
      bar.append(popup)
      const anim = popup.animate([
        { transform: 'translate(-50%, 0)', opacity: 0 },
        { transform: 'translate(-50%, 65%)', opacity: 1, offset: .18 },
        { transform: 'translate(-50%, 75%)', opacity: 1, offset: .7 },
        { transform: 'translate(-50%, 110%)', opacity: 0 },
      ], { duration: 680 })
      anim.onfinish = () => popup.remove()
    }
  }

  sync(state: ViewState) {
    this.clearTally()
    this.pets = structuredClone(state.pets)
    for (const side of sides) this.draw(side)
    if (state.phase.type === 'playing') this.showTurn(state.active_side, state.turn_number)
  }

  showQteCombo(grade: 'good' | 'perfect', durationMs = 900) {
    const box = this.stage?.querySelector<HTMLElement>('[data-qte-combo]')
    if (!box || !this.arena.battleEffects) return
    const runId = ++this.qteRunId
    const glyphs = grade === 'perfect' ? ['↓', '→', '↑', '↑', '↓', '↑', '↓'] : ['→', '↑', '↓', '→', '↑']
    box.replaceChildren()

    const top = document.createElement('div')
    top.className = 'pk-qte-top'
    const gauge = document.createElement('div')
    gauge.className = 'pk-qte-gauge'
    const fill = document.createElement('i')
    gauge.append(fill)
    const label = document.createElement('span')
    label.className = 'pk-qte-grade'
    label.textContent = grade === 'perfect' ? 'perfect!' : 'good!'
    top.append(gauge, label)

    const row = document.createElement('div')
    row.className = 'pk-qte-arrows'
    const dots: HTMLElement[] = glyphs.map((g) => {
      const d = document.createElement('span')
      d.className = 'pk-qte-arrow'
      d.textContent = g
      row.append(d)
      return d
    })
    box.append(top, row)
    box.hidden = false

    const total = Math.max(260, durationMs)
    void animate(total, (q) => {
      if (runId !== this.qteRunId) return
      const litCount = Math.floor(q * (dots.length + 1.5))
      dots.forEach((d, idx) => d.classList.toggle('is-lit', idx < litCount))
      fill.style.transform = `scaleX(${Math.max(0.08, Math.min(1, q * 1.15))})`
      label.style.opacity = String(q > 0.35 ? 1 : q / 0.35)
      if (q >= 1) box.hidden = true
    })
  }

  private showTurn(side: Side, number: number) {
    const opponentName = this.arena.name('opponent', this.pet('opponent')?.stats.name ?? 'Đối thủ')
    this.turn(side === 'player' ? 'ĐẾN LƯỢT BẠN' : `${opponentName} ĐANG ĐI`)
    this.root.dataset.actor = side
    const roundEl = this.root.querySelector<HTMLElement>('[data-round]')
    if (roundEl) roundEl.textContent = String(number)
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
        this.showGains(event)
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
        const panel = this.panel(event.target)
        if (event.type === 'damage_impact' || event.damage > 0) {
          panel.querySelector('.portrait')?.animate([
            { filter: 'brightness(2.4)' }, { filter: 'brightness(1)' },
          ], { duration: 280 })
        }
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
      case 'domain_rule_activated': {
        const pet = this.pet(event.actor)
        if (!pet) break
        pet.active_domain = {
          card_id: event.card_id,
          card_name: event.rule_name,
          rule: {
            kind: event.rule_kind,
            favored_gem: event.favored_gem,
            alt_gem: event.alt_gem ?? undefined,
          },
          stacks: 0,
          max_stacks: event.max_stacks,
          bonus_atk_pm: 0,
          remaining_turns: event.remaining_turns,
        }
        this.draw(event.actor)
        break
      }
      case 'domain_rule_progressed': {
        const pet = this.pet(event.actor)
        if (!pet?.active_domain) break
        pet.active_domain.stacks = event.stacks
        pet.active_domain.max_stacks = event.max_stacks
        pet.active_domain.bonus_atk_pm = event.bonus_atk_pm
        this.draw(event.actor)
        const box = this.panel(event.actor).querySelector<HTMLElement>('[data-domain]')
        box?.animate([{ filter: 'brightness(2.2)' }, { filter: 'brightness(1)' }], { duration: 420 })
        break
      }
      case 'domain_finisher_unleashed': {
        const pet = this.pet(event.actor)
        if (!pet) break
        pet.active_domain = null
        this.draw(event.actor)
        break
      }
      case 'turn_ended': {
        const pet = this.pet(event.side)
        if (pet?.active_domain) {
          pet.active_domain.remaining_turns = Math.max(0, pet.active_domain.remaining_turns - 1)
          if (pet.active_domain.remaining_turns <= 0) pet.active_domain = null
          this.draw(event.side)
        }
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
    const catPet = CATALOG_PETS_BY_ID.get(pet.stats.id)
    const portraitImg = panel.querySelector<HTMLImageElement>('.portrait img')
    const portraitSrc = this.arena.portraitUrl?.(side)
    if (portraitImg) {
      if (portraitSrc && portraitImg.getAttribute('src') !== portraitSrc) {
        portraitImg.src = portraitSrc
        portraitImg.alt = pet.stats.name
      }
      const desiredFacing: 'left' | 'right' = side === 'player' ? 'right' : 'left'
      portraitImg.classList.toggle(
        'is-flipped',
        shouldFlipPetArt(pet.stats.id, desiredFacing, catPet?.native_facing),
      )
    }
    panel.querySelector('[data-name]')!.textContent = this.arena.name(side, pet.stats.name)
    const element = { fire: 'Hỏa', water: 'Thủy', earth: 'Thổ', metal: 'Kim', wood: 'Mộc' }[pet.stats.element]
    const effectiveRank = this.arena.rigs[side]?.spec.effectiveRank ?? catPet?.rank
    if (effectiveRank) panel.dataset.rank = effectiveRank
    else delete panel.dataset.rank
    if (catPet?.form) panel.dataset.form = String(catPet.form)
    panel.querySelector('[data-element]')!.textContent = catPet
      ? `${formatRankShort(effectiveRank ?? catPet.rank)} · Dạng ${catPet.form} · ${element}`
      : element
    this.drawFootplate(side, pet, element, effectiveRank ?? catPet?.rank, catPet?.form)
    for (const key of bars) this.drawMeter(panel, pet, key)
    this.drawDomain(panel, pet)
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

  private drawFootplate(
    side: Side,
    pet: Pet,
    elementVi: string,
    rank: string | undefined,
    form: number | undefined,
  ) {
    const foot = this.stage?.querySelector<HTMLElement>(`[data-footplate="${side}"]`)
    if (!foot) return
    const catPet = CATALOG_PETS_BY_ID.get(pet.stats.id)
    const displayName = this.arena.name(side, pet.stats.name)
    const powerEst = Math.round(
      pet.stats.max_hp + (catPet?.atk ?? 60) * 18 + (catPet?.def ?? 36) * 12,
    )

    foot.replaceChildren()
    const trainer = document.createElement('div')
    trainer.className = 'pk-foot-trainer'
    trainer.textContent = side === 'player' ? 'Hiệp Sĩ Poki' : displayName

    const row = document.createElement('div')
    row.className = 'pk-foot-row'

    const plate = document.createElement('div')
    plate.className = 'pk-foot-plate'

    const crest = document.createElement('span')
    crest.className = 'pk-foot-crest'
    crest.textContent = elementVi.slice(0, 1).toUpperCase()

    const text = document.createElement('div')
    text.className = 'pk-foot-text'
    const title = document.createElement('strong')
    title.textContent = displayName
    const meta = document.createElement('small')
    meta.textContent = rank && form ? `${formatRankShort(rank as never)} · Dạng ${form} · ${elementVi}` : elementVi
    text.append(title, meta)

    plate.append(crest, text)

    const power = document.createElement('span')
    power.className = 'pk-foot-power'
    power.textContent = `(+${powerEst.toLocaleString('vi-VN')})`

    row.append(plate, power)
    foot.append(trainer, row)
  }

  private drawDomain(panel: HTMLElement, pet: Pet) {
    const box = panel.querySelector<HTMLElement>('[data-domain]')
    if (!box) return
    const domain = pet.active_domain
    if (!domain) {
      box.hidden = true
      box.replaceChildren()
      return
    }
    box.hidden = false
    const pctFill = domain.max_stacks > 0 ? Math.min(100, Math.round((domain.stacks / domain.max_stacks) * 100)) : 0
    const kindTag =
      domain.rule.kind === 'inner_qi_stance'
        ? '🔥 Nội Năng'
        : domain.rule.kind === 'runic_gem_bounty'
          ? '💠 Khắc Ấn'
          : '⏳ Thiên Ấn'
    const fav = domain.rule.favored_gem ? gems[domain.rule.favored_gem]?.label : ''
    const alt = domain.rule.alt_gem ? `/${gems[domain.rule.alt_gem]?.label}` : ''
    const atkPct = Math.round(domain.bonus_atk_pm / 10)
    box.className = `pet-domain-gauge${pctFill >= 75 ? ' is-near-full' : ''}`
    box.replaceChildren()
    const head = document.createElement('div')
    head.className = 'domain-head'
    const title = document.createElement('strong')
    title.textContent = `${kindTag}: ${domain.card_name}`
    const stat = document.createElement('span')
    stat.textContent = `${domain.stacks}/${domain.max_stacks}${atkPct > 0 ? ` · +${atkPct}% Công` : ''} · ${domain.remaining_turns}L`
    head.append(title, stat)
    const track = document.createElement('div')
    track.className = 'domain-track'
    const fill = document.createElement('i')
    fill.style.width = `${pctFill}%`
    track.append(fill)
    const sub = document.createElement('small')
    sub.textContent = fav ? `Ăn ngọc ${fav}${alt} để tích tầng & giáng Thiên Phạt` : 'Tích đủ tầng để giáng Thiên Phạt'
    box.append(head, track, sub)
  }

  private drawMeter(panel: HTMLElement, pet: Pet, key: typeof bars[number]) {
    const bar = panel.querySelector<HTMLElement>(`[data-bar="${key}"]`)!
    const range = bar.querySelector('.track')!
    const max = pet.stats[`max_${key}`]
    bar.querySelector('.meter-value')!.textContent = key === 'hp' ? `${pet.hp} / ${max}` : `${pet[key]}`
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
