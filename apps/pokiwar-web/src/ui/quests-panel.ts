import type { QuestScope, QuestStatus } from '../progression/server-client'

export interface QuestsPanelHandlers {
  onRefresh(): void
  onClaim(questId: string): void
  onClaimAll?(questIds: string[]): void
}

const SCOPE_LABELS: Record<QuestScope, string> = {
  daily: 'Nhiệm Vụ Ngày',
  weekly: 'Nhiệm Vụ Tuần',
  achievement: 'Thành Tựu',
}

function formatRewards(q: QuestStatus): string {
  const parts: string[] = []
  if (q.reward_beri > 0) parts.push(`${q.reward_beri} Beri`)
  if (q.reward_spirit_essence > 0) parts.push(`${q.reward_spirit_essence} Linh Thể`)
  if (q.reward_guardian_soul > 0) parts.push(`${q.reward_guardian_soul} Hồn Hộ Vệ`)
  if (q.reward_tier1_orbs > 0) parts.push(`${q.reward_tier1_orbs} Tinh cầu C1`)
  if (q.reward_tier2_orbs > 0) parts.push(`${q.reward_tier2_orbs} Tinh cầu C2`)
  return parts.join(' · ') || 'Danh hiệu'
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
    wrap.className = 'quests-wrap'

    const head = document.createElement('div')
    head.className = 'section-head'

    const tabs = document.createElement('div')
    tabs.className = 'pve-tabs'
    const filters: { id: QuestScope | 'all'; label: string }[] = [
      { id: 'all', label: 'Tất cả' },
      { id: 'daily', label: SCOPE_LABELS.daily },
      { id: 'weekly', label: SCOPE_LABELS.weekly },
      { id: 'achievement', label: SCOPE_LABELS.achievement },
    ]
    for (const f of filters) {
      const btn = document.createElement('button')
      btn.type = 'button'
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
    rightActions.className = 'pve-pet-actions'
    const claimableIds = this.getClaimableIds()
    if (claimableIds.length > 0 && this.handlers.onClaimAll) {
      const claimAllBtn = document.createElement('button')
      claimAllBtn.type = 'button'
      claimAllBtn.className = 'btn-primary'
      claimAllBtn.dataset.claimAllQuests = 'true'
      claimAllBtn.disabled = this.loading || busy || this.claimingId !== null
      claimAllBtn.textContent = `Nhận Tất Cả (${claimableIds.length})`
      claimAllBtn.onclick = () => this.handlers.onClaimAll?.(claimableIds)
      rightActions.append(claimAllBtn)
    }

    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.disabled = this.loading || busy
    refreshBtn.textContent = this.loading ? 'Đang tải...' : 'Làm mới'
    refreshBtn.onclick = () => this.handlers.onRefresh()
    rightActions.append(refreshBtn)
    head.append(tabs, rightActions)
    wrap.append(head)

    if (this.notice) {
      const msg = document.createElement('p')
      msg.className = 'pve-region-desc'
      msg.textContent = this.notice
      wrap.append(msg)
    }

    if (!serverOnline && this.quests.length === 0) {
      const offlineMsg = document.createElement('p')
      offlineMsg.className = 'pve-region-desc'
      offlineMsg.textContent =
        'Nhiệm vụ Ngày / Tuần / Thành Tựu yêu cầu kết nối máy chủ Game Runtime hoặc bản WASM hỗ trợ.'
      wrap.append(offlineMsg)
      this.host.append(wrap)
      return
    }

    const visible =
      this.scope === 'all' ? this.quests : this.quests.filter((q) => q.scope === this.scope)

    if (visible.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'pve-region-desc'
      empty.textContent = this.loading ? 'Đang tải danh sách nhiệm vụ...' : 'Chưa có nhiệm vụ nào.'
      wrap.append(empty)
      this.host.append(wrap)
      return
    }

    const list = document.createElement('div')
    list.className = 'quests-list'
    for (const q of visible) {
      const card = document.createElement('div')
      card.className = 'quest-card'
      card.dataset.questId = q.id
      if (q.claimed) card.classList.add('is-claimed')
      else if (q.completed) card.classList.add('is-claimable')

      const top = document.createElement('div')
      top.className = 'pve-card-head'
      const title = document.createElement('strong')
      title.textContent = q.title
      const scopeBadge = document.createElement('span')
      scopeBadge.className = 'pve-badge'
      scopeBadge.textContent = SCOPE_LABELS[q.scope] ?? q.scope
      top.append(title, scopeBadge)

      const desc = document.createElement('small')
      desc.textContent = q.description

      const clampedProgress = Math.min(q.progress, Math.max(1, q.target))
      const pct = Math.max(0, Math.min(100, Math.round((clampedProgress / Math.max(1, q.target)) * 100)))
      const progressRow = document.createElement('div')
      progressRow.className = 'quest-progress-row'
      const track = document.createElement('div')
      track.className = 'quest-progress-track'
      const fill = document.createElement('div')
      fill.className = 'quest-progress-fill'
      fill.style.width = `${pct}%`
      track.append(fill)
      const count = document.createElement('span')
      count.className = 'quest-progress-count'
      count.textContent = `${q.progress}/${q.target}`
      progressRow.append(track, count)

      const foot = document.createElement('div')
      foot.className = 'quest-foot'
      const rewards = document.createElement('small')
      rewards.textContent = `Thưởng: ${formatRewards(q)}`

      const actionBtn = document.createElement('button')
      actionBtn.type = 'button'
      actionBtn.dataset.claimQuest = q.id
      if (q.claimed) {
        actionBtn.textContent = 'Đã nhận'
        actionBtn.disabled = true
      } else if (q.completed) {
        actionBtn.className = 'btn-primary'
        actionBtn.textContent = this.claimingId === q.id ? 'Đang nhận...' : 'Nhận Thưởng'
        actionBtn.disabled = busy || this.claimingId !== null
        actionBtn.onclick = () => this.handlers.onClaim(q.id)
      } else {
        actionBtn.textContent = 'Đang tiến hành'
        actionBtn.disabled = true
      }
      foot.append(rewards, actionBtn)

      card.append(top, desc, progressRow, foot)
      list.append(card)
    }

    wrap.append(list)
    this.host.append(wrap)
  }
}
