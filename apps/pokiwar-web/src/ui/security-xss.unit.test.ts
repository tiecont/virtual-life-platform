import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getDefaultStarterPetId } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import { LeaderboardPanel } from './leaderboard-panel'
import { PvpPanel } from './pvp-panel'

interface FakeNode {
  tagName: string
  className: string
  textContent: string
  innerHTML: string
  disabled: boolean
  value: string
  type: string
  placeholder: string
  maxLength: number
  dataset: Record<string, string>
  children: FakeNode[]
  attributes: Record<string, string>
  classList: { add: (...names: string[]) => void }
  append: (...nodes: (FakeNode | string)[]) => void
  setAttribute: (name: string, val: string) => void
  querySelector: (selector: string) => FakeNode | null
  onclick: (() => void) | null
  oninput: (() => void) | null
}

function makeFakeElement(tag: string): FakeNode {
  const classes = new Set<string>()
  const node: FakeNode = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    value: '',
    type: '',
    placeholder: '',
    maxLength: 0,
    dataset: {},
    children: [],
    attributes: {},
    classList: {
      add: (...names) => {
        for (const n of names) classes.add(n)
        node.className = [...classes].join(' ')
      },
    },
    append: (...items) => {
      for (const item of items) {
        if (typeof item === 'string') {
          node.textContent += item
        } else {
          node.children.push(item)
        }
      }
    },
    setAttribute: (name, val) => {
      node.attributes[name] = val
    },
    querySelector: (selector: string) => {
      if (selector === 'tbody') {
        const tbody = makeFakeElement('tbody')
        node.children.push(tbody)
        return tbody
      }
      return null
    },
    onclick: null,
    oninput: null,
  }
  return node
}

function collectTree(root: FakeNode): { texts: string[]; rawHtml: string[] } {
  const texts: string[] = []
  const rawHtml: string[] = []
  const walk = (n: FakeNode) => {
    if (n.textContent) texts.push(n.textContent)
    if (n.innerHTML) rawHtml.push(n.innerHTML)
    for (const child of n.children) walk(child)
  }
  walk(root)
  return { texts, rawHtml }
}

function makeProfile(): PlayerProfile {
  const starterId = getDefaultStarterPetId()
  return {
    beri: 1000,
    element_stones: { metal: 5, wood: 5, water: 5, fire: 5, earth: 5 },
    spirit_essence: 5,
    guardian_soul: 2,
    capture_orbs: { tier1: 3, tier2: 1, tier3: 0 },
    pet_shards: {},
    owned_pets: {
      [starterId]: {
        pet_id: starterId,
        level: 5,
        exp: 0,
        equipped_card_id: null,
      },
    },
    owned_cards: {},
    active_pet_id: starterId,
    squads: {
      pve_pet_id: starterId,
      pvp_1v1: [starterId],
      pvp_3v3: [starterId],
      pvp_5v5_attack: [starterId],
      pvp_5v5_defense: [starterId],
    },
    stage_progress: {},
    orb_rolls_count: 0,
  }
}

describe('Pokiwar UI DOM XSS protection', () => {
  const prevDoc = globalThis.document

  beforeEach(() => {
    ;(globalThis as unknown as { document: { createElement: (tag: string) => FakeNode } }).document =
      {
        createElement: (tag: string) => makeFakeElement(tag),
      }
  })

  afterEach(() => {
    ;(globalThis as unknown as { document: typeof prevDoc }).document = prevDoc
  })

  it('never interpolates attacker display_name into innerHTML on LeaderboardPanel', () => {
    const payload = '<img src=x onerror=alert("xss")>'
    const host = makeFakeElement('div')
    const panel = new LeaderboardPanel(host as unknown as HTMLElement, {
      onSelectMode: () => {},
      onRefresh: () => {},
    })
    panel.setData(
      [
        {
          rank: 1,
          player_id: 'attacker_1',
          display_name: payload,
          rating: 1450,
          wins: 10,
          losses: 2,
        },
      ],
      [],
      null,
    )
    panel.render('player_self', true, null)

    const { texts, rawHtml } = collectTree(host)
    expect(texts).toContain(payload)
    expect(rawHtml.join('\n')).not.toContain('onerror')
    expect(rawHtml.join('\n')).not.toContain(payload)
  })

  it('never interpolates attacker 5v5 defender display_name into innerHTML on PvpPanel', () => {
    const payload = '<script>alert("pvp")</script>'
    const host = makeFakeElement('div')
    const panel = new PvpPanel(host as unknown as HTMLElement, {
      onJoinQueue: () => {},
      onLeaveQueue: () => {},
      onRefreshTargets: () => {},
      onOpenSquadTab: () => {},
    })
    panel.setWsConnected(true)
    panel.set5v5Targets([
      {
        player_id: 'defender_evil',
        display_name: payload,
        rating_5v5: 1300,
        squad_pet_ids: [getDefaultStarterPetId()],
        squad_levels: [10],
      },
    ])
    // Switch mode to 5v5 via rendered mode button
    const profile = makeProfile()
    panel.render(profile, null, false, true)
    const findModeBtn = (node: FakeNode): FakeNode | null => {
      if (node.dataset.pvpMode === '5v5') return node
      for (const c of node.children) {
        const hit = findModeBtn(c)
        if (hit) return hit
      }
      return null
    }
    const mode5v5Btn = findModeBtn(host)
    expect(mode5v5Btn).not.toBeNull()
    mode5v5Btn!.onclick?.()

    const { texts, rawHtml } = collectTree(host)
    expect(texts).toContain(payload)
    expect(rawHtml.join('\n')).not.toContain('<script>')
    expect(rawHtml.join('\n')).not.toContain(payload)
  })
})
