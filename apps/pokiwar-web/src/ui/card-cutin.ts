import { wait, type Playback } from '../combat/timing'
import type { EventOf } from '../combat/wire'
import { animate, easeOut } from '../scene/arena'
import { elementHue } from '../scene/paint'

export class CardCutIn {
  constructor(private readonly layer: HTMLElement) {}

  async show(event: EventOf<'card_cut_in_triggered'>, playback: Playback) {
    const beat = playback.settings.card_cutin
    const backdrop = this.layer.querySelector<HTMLElement>('.cutin-backdrop')!
    const panel = this.layer.querySelector<HTMLElement>('.cutin-panel')!
    panel.textContent = event.card_name
    panel.style.setProperty('--cutin-accent', `#${elementHue[event.element].toString(16)}`)
    this.layer.hidden = false
    const travel = this.layer.clientWidth
    const slide = (x: number, opacity: number) => {
      panel.style.transform = `translateX(${Math.round(x)}px)`
      backdrop.style.opacity = String(opacity)
    }
    try {
      await animate(playback.ms(beat.enter_ms), (q) => slide(-travel * (1 - easeOut(q)), q * beat.backdrop_dim_alpha))
      await wait(playback.ms(beat.hold_ms))
      await animate(playback.ms(beat.exit_ms), (q) => slide(travel * q, (1 - q) * beat.backdrop_dim_alpha))
    } finally {
      this.layer.hidden = true
    }
  }
}
