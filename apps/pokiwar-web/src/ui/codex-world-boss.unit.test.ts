import { afterEach, describe, expect, it, vi } from 'vitest'
import { CATALOG_PETS } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import type { WorldBossStatusResponse } from '../progression/server-client'
import { CodexPanel } from './codex-panel'
import { WorldBossPanel } from './world-boss-panel'

interface MockEl {
  tagName: string
  className: string
  textContent: string
  value: string
  selected: boolean
  disabled: boolean
  type: string
  src: string
  alt: string
  dataset: Record<string, string>
  style: Record<string, string>
  attributes: Record<string, string>
  children: MockEl[]
  onclick: (() => void) | null
  onchange: (() => void) | null
  onerror: (() => void) | null
  append: (...nodes: MockEl[]) => void
  remove: () => void
  setAttribute: (k: string, v: string) => void
  set innerHTML(val: string)
  get innerHTML(): string
}

function createMockEl(tagName: string, nonEmptyInnerHtmlCalls: string[]): MockEl {
  const children: MockEl[] = []
  const el: MockEl = {
    tagName: tagName.toUpperCase(),
    className: '',
    textContent: '',
    value: '',
    selected: false,
    disabled: false,
    type: '',
    src: '',
    alt: '',
    dataset: {},
    style: {},
    attributes: {},
    children,
    onclick: null,
    onchange: null,
    onerror: null,
    append: (...nodes: MockEl[]) => children.push(...nodes),
    remove: () => {},
    setAttribute: (k: string, v: string) => {
      el.attributes[k] = v
    },
    set innerHTML(val: string) {
      if (val === '') {
        children.length = 0
      } else {
        nonEmptyInnerHtmlCalls.push(val)
      }
    },
    get innerHTML(): string {
      return ''
    },
  }
  return el
}

function collectByDataset(root: MockEl, key: string, value?: string): MockEl[] {
  const hits: MockEl[] = []
  const visit = (node: MockEl): void => {
    if (node.dataset[key] !== undefined && (value === undefined || node.dataset[key] === value)) {
      hits.push(node)
    }
    for (const child of node.children) visit(child)
  }
  visit(root)
  return hits
}

function collectByTag(root: MockEl, tagName: string): MockEl[] {
  const target = tagName.toUpperCase()
  const hits: MockEl[] = []
  const visit = (node: MockEl): void => {
    if (node.tagName === target) hits.push(node)
    for (const child of node.children) visit(child)
  }
  visit(root)
  return hits
}

function stubDom(): { host: MockEl; nonEmptyInnerHtmlCalls: string[] } {
  const nonEmptyInnerHtmlCalls: string[] = []
  vi.stubGlobal('document', {
    createElement: (tag: string) => createMockEl(tag, nonEmptyInnerHtmlCalls),
  })
  return {
    host: createMockEl('div', nonEmptyInnerHtmlCalls),
    nonEmptyInnerHtmlCalls,
  }
}

function makeProfile(): PlayerProfile {
  const starter = CATALOG_PETS.find((p) => p.form === 1)!
  return {
    beri: 1000,
    spirit_essence: 5,
    guardian_soul: 1,
    element_stones: { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 },
    capture_orbs: { tier1: 1, tier2: 0, tier3: 0 },
    pet_shards: {},
    owned_pets: {
      [starter.id]: { pet_id: starter.id, level: 5, exp: 0, equipped_card_id: null },
    },
    owned_cards: {},
    squads: {
      pve_pet_id: starter.id,
      pvp_1v1: [starter.id],
      pvp_3v3: [starter.id],
      pvp_5v5_attack: [starter.id],
      pvp_5v5_defense: [starter.id],
    },
    stage_progress: {},
    active_pet_id: starter.id,
    orb_rolls_count: 0,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('CodexPanel', () => {
  it('renders all 192 pets (64 3-form lines) + 11-Rank Pyramid Showcase and filters cleanly by element & rank', () => {
    const { host, nonEmptyInnerHtmlCalls } = stubDom()
    const panel = new CodexPanel(host as unknown as HTMLElement)
    const profile = makeProfile()

    panel.render(profile, false)
    expect(nonEmptyInnerHtmlCalls).toEqual([])
    const allCards = collectByDataset(host, 'codexPetId')
    expect(allCards).toHaveLength(192)
    expect(collectByDataset(host, 'codexLine')).toHaveLength(64)
    expect(collectByDataset(host, 'pyramidRank')).toHaveLength(11)

    const waterBtn = collectByDataset(host, 'codexElement', 'water')[0]
    expect(waterBtn).toBeTruthy()
    waterBtn.onclick?.()

    const waterCards = collectByDataset(host, 'codexPetId')
    expect(waterCards.length).toBeGreaterThan(0)
    expect(waterCards.every((c) => c.dataset.element === 'water')).toBe(true)

    const rankSBtn = collectByDataset(host, 'codexRank', 'S')[0]
    expect(rankSBtn).toBeTruthy()
    rankSBtn.onclick?.()
    const rankSCards = collectByDataset(host, 'codexPetId')
    expect(rankSCards).toHaveLength(9)
    expect(rankSCards.every((c) => c.dataset.rank === 'S')).toBe(true)
  })

  it('escapes pet names via textContent without innerHTML interpolation', () => {
    const { host, nonEmptyInnerHtmlCalls } = stubDom()
    const panel = new CodexPanel(host as unknown as HTMLElement)
    const targetPet = CATALOG_PETS.find((p) => p.form === 1)!
    const originalName = targetPet.name
    const xssPayload = '<img src=x onerror="window.__codexXss=1">'
    targetPet.name = xssPayload
    try {
      panel.render(makeProfile(), false)
      expect(nonEmptyInnerHtmlCalls).toEqual([])
      expect(collectByTag(host, 'img')).toHaveLength(0)
      const strongTexts = collectByTag(host, 'strong').map((el) => el.textContent)
      expect(strongTexts.some((t) => t.includes(xssPayload))).toBe(true)
    } finally {
      targetPet.name = originalName
    }
  })
})

describe('WorldBossPanel', () => {
  it('renders daily World Boss info, starts raid, claims milestone, and opens replay', () => {
    const { host, nonEmptyInnerHtmlCalls } = stubDom()
    const starter = CATALOG_PETS.find((p) => p.form === 1)!
    const boss = CATALOG_PETS.find((p) => p.form === 3 && p.id.startsWith('boss_')) ?? CATALOG_PETS.find((p) => p.form === 3)!
    const onStartRaid = vi.fn()
    const onClaimMilestone = vi.fn()
    const onWatchReplay = vi.fn()

    const panel = new WorldBossPanel(host as unknown as HTMLElement, {
      onRefresh: () => {},
      onStartRaid,
      onClaimMilestone,
      onWatchReplay,
    })

    const status: WorldBossStatusResponse = {
      day_bucket: 20400,
      boss_pet_id: boss.id,
      boss_name: boss.name,
      boss_element: boss.element,
      boss_max_hp: 12000,
      max_turns: 20,
      max_daily_attempts: 3,
      golden_hour_active: false,
      server_time_epoch: 1765000000,
      next_reset_epoch_secs: 1765065600,
      milestones: [
        {
          threshold: 2500,
          reward_beri: 600,
          reward_spirit_essence: 4,
          reward_guardian_soul: 0,
          reward_tier2_orbs: 1,
          reward_tier3_orbs: 0,
          claimed: false,
          claimable: true,
        },
        {
          threshold: 7500,
          reward_beri: 1400,
          reward_spirit_essence: 8,
          reward_guardian_soul: 2,
          reward_tier2_orbs: 1,
          reward_tier3_orbs: 0,
          claimed: false,
          claimable: false,
        },
      ],
      player_cycle: {
        day_bucket: 20400,
        player_id: 'p1',
        attempts_used: 1,
        best_single_damage: 3200,
        total_damage: 3200,
        claimed_milestones: [],
      },
      leaderboard: [
        {
          rank: 1,
          player_id: 'p1',
          display_name: 'Đấu Sĩ Test',
          total_damage: 3200,
          best_single_damage: 3200,
          attempts_used: 1,
          latest_match_id: 'wb_match_1',
        },
      ],
    }

    panel.setStatus(status)
    panel.render(makeProfile(), true, false)
    expect(nonEmptyInnerHtmlCalls).toEqual([])

    const startBtn = collectByDataset(host, 'testid', 'world-boss-start-btn')[0]
    expect(startBtn.disabled).toBe(false)
    startBtn.onclick?.()
    expect(onStartRaid).toHaveBeenCalledWith(starter.id)

    const claim2500 = collectByDataset(host, 'claimWbMilestone', '2500')[0]
    expect(claim2500.disabled).toBe(false)
    claim2500.onclick?.()
    expect(onClaimMilestone).toHaveBeenCalledWith(2500)

    const claim7500 = collectByDataset(host, 'claimWbMilestone', '7500')[0]
    expect(claim7500.disabled).toBe(true)

    const watchBtn = collectByDataset(host, 'watchWbReplay', 'wb_match_1')[0]
    watchBtn.onclick?.()
    expect(onWatchReplay).toHaveBeenCalledWith('wb_match_1')
  })

  it('prevents stored XSS in boss_name and leaderboard display_name by using textContent', () => {
    const { host, nonEmptyInnerHtmlCalls } = stubDom()
    const boss = CATALOG_PETS.find((p) => p.form === 3 && p.id.startsWith('boss_')) ?? CATALOG_PETS.find((p) => p.form === 3)!
    const panel = new WorldBossPanel(host as unknown as HTMLElement, {
      onRefresh: () => {},
      onStartRaid: () => {},
      onClaimMilestone: () => {},
      onWatchReplay: () => {},
    })

    const xssBossName = '<img src=x onerror="alert(1)">'
    const xssDisplayName = '<script>window.__wbXss=1</script><b>Hacker</b>'
    panel.setStatus({
      day_bucket: 20400,
      boss_pet_id: boss.id,
      boss_name: xssBossName,
      boss_element: boss.element,
      boss_max_hp: 12000,
      max_turns: 20,
      max_daily_attempts: 3,
      golden_hour_active: true,
      server_time_epoch: 1765000000,
      next_reset_epoch_secs: 1765065600,
      milestones: [
        {
          threshold: 2500,
          reward_beri: 600,
          reward_spirit_essence: 4,
          reward_guardian_soul: 0,
          reward_tier2_orbs: 1,
          reward_tier3_orbs: 0,
          claimed: false,
          claimable: false,
        },
      ],
      player_cycle: null,
      leaderboard: [
        {
          rank: 1,
          player_id: 'attacker',
          display_name: xssDisplayName,
          total_damage: 9000,
          best_single_damage: 4500,
          attempts_used: 2,
          latest_match_id: null,
        },
      ],
    })

    panel.render(makeProfile(), true, false)

    expect(nonEmptyInnerHtmlCalls).toEqual([])
    expect(collectByTag(host, 'script')).toHaveLength(0)
    expect(collectByTag(host, 'img')).toHaveLength(0)
    const strongTexts = collectByTag(host, 'strong').map((el) => el.textContent)
    expect(strongTexts).toContain(xssBossName)
    expect(strongTexts).toContain(`#1 ${xssDisplayName}`)
  })
})
