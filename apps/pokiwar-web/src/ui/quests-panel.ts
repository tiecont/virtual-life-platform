import type { QuestScope, QuestStatus } from '../progression/server-client'

export interface QuestsPanelHandlers {
  onRefresh(): void
  onClaim(questId: string): void
  onClaimAll?(questIds: string[]): void
}

const SCOPE_LABELS: Record<QuestScope, string> = {
  daily: 'Ngày',
  weekly: 'Tuần',
  achievement: 'Thành Tựu',
}

function buildRewardChips(q: QuestStatus): string[] {
  const chips: string[] = []
  if (q.reward_beri > 0) chips.push(`💰 +${q.reward_beri}`)
  if (q.reward_spirit_essence > 0) chips.push(`✦ +${q.reward_spirit_essence}`)
  if (q.reward_guardian_soul > 0) chips.push(`🔮 +${q.reward_guardian_soul}`)
  if (q.reward_tier1_orbs > 0) chips.push(`🟢 +${q.reward_tier1_orbs}`)
  if (q.reward_tier2_orbs > 0) chips.push(`🔵 +${q.reward_tier2_orbs}`)
  return chips.length > 0 ? chips : ['🏅 Danh hiệu']
}

export class QuestsPanel {
  private quests: QuestStatus[] = []
  private scope: QuestScope | 'all' = 'all'
  private loading = false
  private claimingId: string | null = null
  private notice = ''

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: QuestsPanelHandlers,
  ) {}

  setQuests(quests: QuestStatus[]): void {
    this.quests = quests
    this.loading = false
    this.claimingId = null
  }

  setLoading(loading: boolean): void {
    this.loading = loading
  }

  setClaiming(questId: string | null): void {
    this.claimingId = questId
  }

  setNotice(notice: string): void {
    this.notice = notice
  }

  getClaimableIds(): string[] {
    return this.quests.filter((q) => q.completed && !q.claimed).map((q) => q.id)
  }

  render(serverOnline: boolean, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'quests-wrap pk-bounty-stage pk-chamber-scroll'

    const head = document.createElement('div')
    head.className = 'pk-spire-topbar'

    const tabs = document.createElement('div')
    tabs.className = 'pk-seg-tabs'
    const filters: { id: QuestScope | 'all'; label: string }[] = [
      { id: 'all', label: 'Tất cả' },
      { id: 'daily', label: '☀ Ngày' },
      { id: 'weekly', label: '★ Tuần' },
      { id: 'achievement', label: '🏆 Thành Tựu' },
    ]
    for (const f of filters) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.scope === f.id ? 'is-active' : ''
      btn.dataset.questScope = f.id
      btn.setAttribute('aria-pressed', String(this.scope === f.id))
      btn.textContent = f.label
      btn.onclick = () => {
        this.scope = f.id
        this.render(serverOnline, busy)
      }
      tabs.append(btn)
    }

    const rightActions = document.createElement('div')
    rightActions.className = 'pk-spire-top-actions'
    const claimableIds = this.getClaimableIds()
    if (claimableIds.length > 0 && this.handlers.onClaimAll) {
      const claimAllBtn = document.createElement('button')
      claimAllBtn.type = 'button'
      claimAllBtn.className = 'pk-btn-gold'
      claimAllBtn.dataset.claimAllQuests = 'true'
      claimAllBtn.disabled = this.loading || busy || this.claimingId !== null
      claimAllBtn.textContent = `Nhận Tất Cả (${claimableIds.length})`
      claimAllBtn.onclick = () => this.handlers.onClaimAll?.(claimableIds)
      rightActions.append(claimAllBtn)
    }

    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.className = 'pk-btn-cyan'
    refreshBtn.disabled = this.loading || busy
    refreshBtn.textContent = this.loading ? '...' : '↻ Làm mới'
    refreshBtn.onclick = () => this.handlers.onRefresh()
    rightActions.append(refreshBtn)

    head.append(tabs, rightActions)
    wrap.append(head)

    if (this.notice) {
      const msg = document.createElement('p')
      msg.className = 'pve-notice'
      msg.textContent = this.notice
      wrap.append(msg)
    }

    if (!serverOnline && this.quests.length === 0) {
      const offlineMsg = document.createElement('p')
      offlineMsg.className = 'pve-region-desc'
      offlineMsg.textContent = 'Cần kết nối máy chủ để đồng bộ Nhiệm Vụ.'
      wrap.append(offlineMsg)
      this.host.append(wrap)
      return
    }

    const visible =
      this.scope === 'all' ? this.quests : this.quests.filter((q) => q.scope === this.scope)

    if (visible.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'pve-region-desc'
      empty.textContent = this.loading ? 'Đang tải...' : 'Chưa có nhiệm vụ.'
      wrap.append(empty)
      this.host.append(wrap)
      return
    }

    const board = document.createElement('section')
    board.className = 'pk-room-window pk-bounty-board'
    const list = document.createElement('div')
    list.className = 'pk-bounty-list'

    for (const q of visible) {
      const card = document.createElement('div')
      card.className = 'pk-bounty-row'
      card.dataset.questId = q.id
      if (q.claimed) card.classList.add('is-claimed')
      else if (q.completed) card.classList.add('is-claimable')

      const medal = document.createElement('span')
      medal.className = 'pk-bounty-medal'
      medal.textContent = q.claimed ? '✓' : q.completed ? '🎁' : q.scope === 'achievement' ? '🏆' : '⚔'

      const center = document.createElement('div')
      center.className = 'pk-bounty-info'
      const top = document.createElement('div')
      top.className = 'pk-bounty-head'
      const title = document.createElement('strong')
      title.textContent = q.title
      const scopeBadge = document.createElement('span')
      scopeBadge.className = 'pk-loot-chip'
      scopeBadge.textContent = SCOPE_LABELS[q.scope] ?? q.scope
      top.append(title, scopeBadge)

      const clampedProgress = Math.min(q.progress, Math.max(1, q.target))
      const pct = Math.max(0, Math.min(100, Math.round((clampedProgress / Math.max(1, q.target)) * 100)))
      const progressRow = document.createElement('div')
      progressRow.className = 'quest-progress-row'
      const track = document.createElement('div')
      track.className = 'pity-bar-track'
      const fill = document.createElement('div')
      fill.className = 'pity-bar-fill'
      fill.style.width = `${pct}%`
      track.append(fill)
      const count = document.createElement('span')
      count.className = 'quest-progress-count'
      count.textContent = `${q.progress}/${q.target}`
      progressRow.append(track, count)
      center.append(top, progressRow)

      const rewardChips = document.createElement('div')
      rewardChips.className = 'pk-loot-chips'
      for (const chipTxt of buildRewardChips(q)) {
        const chip = document.createElement('span')
        chip.className = 'pk-loot-chip'
        chip.textContent = chipTxt
        rewardChips.append(chip)
      }

      const actionBtn = document.createElement('button')
      actionBtn.type = 'button'
      actionBtn.dataset.claimQuest = q.id
      if (q.claimed) {
        actionBtn.className = 'pk-btn-soft'
        actionBtn.textContent = '✓ Đã nhận'
        actionBtn.disabled = true
      } else if (q.completed) {
        actionBtn.className = 'pk-btn-gold'
        actionBtn.textContent = this.claimingId === q.id ? '...' : 'Nhận'
        actionBtn.disabled = busy || this.claimingId !== null
        actionBtn.onclick = () => this.handlers.onClaim(q.id)
      } else {
        actionBtn.className = 'pk-btn-soft'
        actionBtn.textContent = `${pct}%`
        actionBtn.disabled = true
      }

      card.append(medal, center, rewardChips, actionBtn)
      list.append(card)
    }

    board.append(list)
    wrap.append(board)
    this.host.append(wrap)
  }
}
