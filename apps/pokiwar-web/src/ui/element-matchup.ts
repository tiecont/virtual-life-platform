import { ELEMENT_LABELS } from '../combat/catalog'
import type { Element } from '../combat/wire'

export const ELEMENT_COUNTER_CYCLE: readonly Element[] = [
  'metal',
  'wood',
  'earth',
  'water',
  'fire',
]

export const ELEMENT_BEATS: Record<Element, Element> = {
  metal: 'wood',
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
}

export type ElementMatchup = 'advantage' | 'disadvantage' | 'neutral'

export function getElementMatchup(attacker: Element, defender: Element): ElementMatchup {
  if (ELEMENT_BEATS[attacker] === defender) return 'advantage'
  if (ELEMENT_BEATS[defender] === attacker) return 'disadvantage'
  return 'neutral'
}

export function getCounteringElement(target: Element): Element {
  for (const [attacker, beaten] of Object.entries(ELEMENT_BEATS) as [Element, Element][]) {
    if (beaten === target) return attacker
  }
  return 'metal'
}

export function formatMatchupBadge(
  attacker: Element,
  defender: Element,
): { kind: ElementMatchup; label: string } {
  const kind = getElementMatchup(attacker, defender)
  if (kind === 'advantage') {
    return {
      kind,
      label: `Khắc hệ ${ELEMENT_LABELS[attacker]} → ${ELEMENT_LABELS[defender]} (+25%)`,
    }
  }
  if (kind === 'disadvantage') {
    return {
      kind,
      label: `Bị khắc ${ELEMENT_LABELS[defender]} → ${ELEMENT_LABELS[attacker]} (-20%)`,
    }
  }
  return {
    kind,
    label: `Cân bằng (${ELEMENT_LABELS[attacker]} vs ${ELEMENT_LABELS[defender]})`,
  }
}
