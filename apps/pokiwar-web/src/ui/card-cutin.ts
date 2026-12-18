import { previewClock } from '../combat/preview-clock'
import { bindFrame } from '../studio-config'
import type { ResolvedCardAssets } from '../assets/manifest-resolver'
import { CARD_PRESENTATION, CATALOG_CARDS_BY_ID, getCardPresentation } from '../combat/catalog'
import { wait, type Playback } from '../combat/timing'
import type { EventOf } from '../combat/wire'
import { elementHue } from '../scene/paint'
import { icon } from './icons'

// A compact portrait card is shared by the deck, collection and cast cue.
// Only the accessible label carries text. Keep the full rules on the Pet sheet.
export function skillFace(cardId: string, art?: string) {
  const face = document.createElement('span')
  const card = CATALOG_CARDS_BY_ID.get(cardId)
  if (card?.element) bindFrame(face, card.element)
  if (card?.pet_rank) face.dataset.rank = card.pet_rank
  face.className = 'skill-face ultimate-face'
  face.setAttribute('aria-hidden', 'true')
  if (art) {
    const image = document.createElement('img')
    image.src = art
    image.alt = ''
    image.onerror = () => image.remove()
    face.append(image)
  }
  const gem = document.createElement('span')
  gem.innerHTML = icon(CARD_PRESENTATION[cardId]?.icon ?? getCardPresentation(cardId).icon ?? 'brand')
  face.append(gem)
  return face
}

export class CardCutIn {
  constructor(
    private readonly layer: HTMLElement,
    private readonly resolveCard?: (cardId: string, petId?: string) => ResolvedCardAssets,
  ) {}
  private entrance?: Animation

  hide() {
    this.entrance?.cancel()
    this.layer.hidden = true
  }

  async show(
    event: EventOf<'card_cut_in_triggered'>,
    playback: Playback,
    caster = event.card_name,
    art?: string,
  ) {
    const panel = this.layer.querySelector<HTMLElement>('.cutin-panel')!
    const resolvedArt = art ?? this.resolveCard?.(event.card_id)?.iconUrl
    panel.setAttribute('aria-label', caster + ' · Tuyệt kỹ')
    panel.replaceChildren(skillFace(event.card_id, resolvedArt))
    panel.style.setProperty('--card', '#' + elementHue[event.element].toString(16).padStart(6, '0'))
    this.layer.hidden = false
    this.entrance?.cancel()
    const sign = event.actor === 'player' ? -1 : 1
    const duration = playback.ms(playback.settings.card_cutin.enter_ms)
    this.entrance = panel.animate([
      { transform: `translateX(${sign * 90}%) rotate(${sign * 14}deg) scale(.68)`, opacity: 0 },
      { transform: 'translateX(0) rotate(0) scale(1.08)', opacity: 1, offset: .77 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration, easing: 'ease-out' })
    if (previewClock) {
      const animation = this.entrance
      const clock = previewClock
      const start = clock.now()
      animation.pause()
      const sync = () => {
        if (animation !== this.entrance || this.layer.hidden) return
        const elapsed = clock.now() - start
        animation.currentTime = Math.min(duration, elapsed)
        if (elapsed < duration) requestAnimationFrame(sync)
      }
      sync()
    }
    await wait(duration / 2)
  }
}
