import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolveSeasonTier,
  type QuestStatus,
  type SeasonInfo,
} from '../progression/server-client'
import { LeaderboardPanel } from './leaderboard-panel'
import { QuestsPanel } from './quests-panel'

interface MockEl {
  tagName: string
  className: string
  textContent: string
  disabled: boolean
  type: string
  dataset: Record<string, string>
  style: Record<string, string>
  attributes: Record<string, string>
  classList: { add: (...names: string[]) => void; list: Set<string> }
  children: MockEl[]
  onclick: (() => void) | null
  append: (...nodes: MockEl[]) => void
  setAttribute: (k: string, v: string) => void
  querySelector: (sel: string) => MockEl | null
  set innerHTML(val: string)
  get innerHTML(): string
}

function createMockEl(tagName: string): MockEl {
  const children: MockEl[] = []
  const classes = new Set<string>()
  const el: MockEl = {
    tagName: tagName.toUpperCase(),
    className: '',
    textContent: '',
    disabled: false,
    type: '',
    dataset: {},
    style: {},
    attributes: {},
    classList: {
      list: classes,
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
    },
    children,
    onclick: null,
    append: (...nodes: MockEl[]) => {
      children.push(...nodes)
    },
    setAttribute: (k: string, v: string) => {
      el.attributes[k] = v
    },
    querySelector: (sel: string): MockEl | null => {
      const visit = (node: MockEl): MockEl | null => {
        if (sel === 'tbody' && node.tagName === 'TBODY') return node
        const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel)
        if (attrMatch) {
          const [, attr, expected] = attrMatch
          const dataKey = attr.startsWith('data-')
            ? attr.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
            : null
          const val = dataKey ? node.dataset[dataKey] : node.attributes[attr]
          if (val !== undefined && (expected === undefined || val === expected)) return node
        }
        for (const child of node.children) {
          const hit = visit(child)
          if (hit) return hit
        }
        return null
      }
      return visit(el)
    },
    set innerHTML(val: string) {
      if (val === '') {
        children.length = 0
        return
      }
      if (val.includes('<tbody></tbody>')) {
        children.length = 0
        children.push(createMockEl('tbody'))
      }
    },
    get innerHTML(): string {
      return ''
    },
  }
  return el
}

function stubDom(): MockEl {
  vi.stubGlobal('document', {
    createElement: (tag: string) => createMockEl(tag),
  })
  return createMockEl('div')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const SAMPLE_SEASON: SeasonInfo = {
  season_id: 's1',
  name: 'Mùa 1: Khởi Nguyên',
  ends_at_iso: '2027-01-31T00:00:00Z',
  tiers: [
    { id: 'bronze', name: 'Đồng', min_rating: 0, reward_beri: 100, reward_tier2_orbs: 0, reward_tier3_orbs: 0 },
    { id: 'silver', name: 'Bạc', min_rating: 1100, reward_beri: 250, reward_tier2_orbs: 1, reward_tier3_orbs: 0 },
    { id: 'gold', name: 'Vàng', min_rating: 1300, reward_beri: 600, reward_tier2_orbs: 2, reward_tier3_orbs: 1 },
  ],
}

describe('QuestsPanel and Season rank summary', () => {
  it('resolves the highest season tier matching rating', () => {
    expect(resolveSeasonTier(950, SAMPLE_SEASON)?.id).toBe('bronze')
    expect(resolveSeasonTier(1150, SAMPLE_SEASON)?.id).toBe('silver')
    expect(resolveSeasonTier(1450, SAMPLE_SEASON)?.id).toBe('gold')
    expect(resolveSeasonTier(1000, null)).toBeNull()
  })

  it('renders quests by scope and triggers onClaim for completed unclaimed quests', () => {
    const host = stubDom()
    const onClaim = vi.fn()
    const panel = new QuestsPanel(host as unknown as HTMLElement, { onRefresh: vi.fn(), onClaim })
    const quests: QuestStatus[] = [
      {
        id: 'daily_1',
        scope: 'daily',
        title: 'Thắng 1 trận',
        description: 'Hoàn thành 1 trận thắng',
        progress: 1,
        target: 1,
        completed: true,
        claimed: false,
        reward_beri: 150,
        reward_spirit_essence: 4,
        reward_guardian_soul: 0,
        reward_tier1_orbs: 1,
        reward_tier2_orbs: 0,
      },
      {
        id: 'weekly_1',
        scope: 'weekly',
        title: 'Chiến thắng 10 trận',
        description: 'Thắng 10 trận trong tuần',
        progress: 3,
        target: 10,
        completed: false,
        claimed: false,
        reward_beri: 500,
        reward_spirit_essence: 10,
        reward_guardian_soul: 2,
        reward_tier1_orbs: 0,
        reward_tier2_orbs: 1,
      },
    ]
    panel.setQuests(quests)
    panel.render(true, false)

    const claimBtn = host.querySelector('[data-claim-quest="daily_1"]')!
    expect(claimBtn.disabled).toBe(false)
    claimBtn.onclick?.()
    expect(onClaim).toHaveBeenCalledWith('daily_1')

    const weeklyBtn = host.querySelector('[data-claim-quest="weekly_1"]')!
    expect(weeklyBtn.disabled).toBe(true)
  })

  it('shows season rank badge and replay actions on LeaderboardPanel', () => {
    const host = stubDom()
    const onWatchReplay = vi.fn()
    const onCopyReplayLink = vi.fn()
    const panel = new LeaderboardPanel(host as unknown as HTMLElement, {
      onSelectMode: vi.fn(),
      onRefresh: vi.fn(),
      onWatchReplay,
      onCopyReplayLink,
    })
    panel.setData(
      [{ rank: 1, player_id: 'p1', display_name: 'Alice', rating: 1320, wins: 5, losses: 1 }],
      [
        {
          match_id: 'm_pvp_1',
          mode: '1v1',
          player_a_id: 'p1',
          player_b_id: 'p2',
          winner_id: 'p1',
          end_reason: 'knockout',
          rating_delta_a: 24,
          rating_delta_b: -24,
          turns_played: 6,
          final_state_hash: 123,
        },
      ],
      SAMPLE_SEASON,
    )
    panel.render('p1', true, {
      player_id: 'p1',
      display_name: 'Alice',
      rating_1v1: 1320,
      wins_1v1: 5,
      losses_1v1: 1,
      rating_3v3: 1000,
      wins_3v3: 0,
      losses_3v3: 0,
      rating_5v5: 1000,
      wins_5v5: 0,
      losses_5v5: 0,
    })

    expect(host.querySelector('[data-season-badge]')?.textContent).toContain('Vàng')
    host.querySelector('[data-watch-replay="m_pvp_1"]')!.onclick?.()
    expect(onWatchReplay).toHaveBeenCalledWith('m_pvp_1')
    host.querySelector('[data-copy-replay="m_pvp_1"]')!.onclick?.()
    expect(onCopyReplayLink).toHaveBeenCalledWith('m_pvp_1')
  })
})
