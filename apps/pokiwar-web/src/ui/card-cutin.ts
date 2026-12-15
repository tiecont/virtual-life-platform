import type { ResolvedCardAssets } from '../assets/manifest-resolver'
import { ELEMENT_LABELS } from '../combat/catalog'
import { wait, type Playback } from '../combat/timing'
import type { EventOf } from '../combat/wire'
import { animate, easeOut } from '../scene/arena'
import { elementHue } from '../scene/paint'

export class CardCutIn {
  constructor(
    private readonly layer: HTMLElement,
    private readonly resolveCard?: (cardId: string, petId?: string) => ResolvedCardAssets,
  ) {}

  async show(event: EventOf<'card_cut_in_triggered'>, playback: Playback, actorPetId?: string) {
    const beat = playback.settings.card_cutin
    const backdrop = this.layer.querySelector<HTMLElement>('.cutin-backdrop')!
    const panel = this.layer.querySelector<HTMLElement>('.cutin-panel')!
    const accentHex = `#${elementHue[event.element].toString(16).padStart(6, '0')}`
    panel.style.setProperty('--cutin-accent', accentHex)
    panel.dataset.element = event.element

    const cardAsset = this.resolveCard?.(event.card_id, actorPetId)
    panel.innerHTML = ''

    const speedLines = document.createElement('div')
    speedLines.className = 'cutin-speedlines'
    speedLines.setAttribute('aria-hidden', 'true')
    panel.append(speedLines)

    if (cardAsset?.iconUrl) {
      const artFrame = document.createElement('div')
      artFrame.className = 'cutin-art-frame'
      const img = document.createElement('img')
      img.className = 'cutin-art'
      img.src = cardAsset.iconUrl
      img.alt = event.card_name
      img.onerror = () => artFrame.remove()
      artFrame.append(img)
      panel.append(artFrame)
    }

    const meta = document.createElement('div')
    meta.className = 'cutin-meta'
    const tag = document.createElement('span')
    tag.className = 'cutin-tag'
    tag.textContent = `ULTIMATE · ${ELEMENT_LABELS[event.element].toUpperCase()}`
    const title = document.createElement('strong')
    title.textContent = event.card_name
    meta.append(tag, title)
    panel.append(meta)

    this.layer.hidden = false
    const travel = Math.max(420, this.layer.clientWidth)
    const dir = event.actor === 'opponent' ? -1 : 1
    const slide = (x: number, opacity: number) => {
      panel.style.transform = `translateX(${Math.round(x)}px) skewX(-8deg)`
      backdrop.style.opacity = String(opacity)
    }
    try {
      await animate(playback.ms(beat.enter_ms), (q) => slide(-dir * travel * (1 - easeOut(q)), q * beat.backdrop_dim_alpha))
      await wait(playback.ms(beat.hold_ms))
      await animate(playback.ms(beat.exit_ms), (q) => slide(dir * travel * q, (1 - q) * beat.backdrop_dim_alpha))
    } finally {
      this.layer.hidden = true
    }
  }
}
