import {
  resolveSeasonTier,
  type LeaderboardEntry,
  type PvpMatchRecord,
  type PvpRatingRecord,
  type SeasonInfo,
} from '../progression/server-client'
import type { PvpMode } from '../pvp/perspective'

export interface LeaderboardPanelHandlers {
  onSelectMode(mode: PvpMode): void
  onRefresh(): void
  onWatchReplay?(matchId: string): void
  onCopyReplayLink?(matchId: string): void
}

export class LeaderboardPanel {
  private mode: PvpMode = '1v1'
  private entries: LeaderboardEntry[] = []
  private history: PvpMatchRecord[] = []
  private season: SeasonInfo | null = null
  private loading = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: LeaderboardPanelHandlers,
  ) {}

  getMode(): PvpMode {
    return this.mode
  }

  setData(entries: LeaderboardEntry[], history: PvpMatchRecord[], season?: SeasonInfo | null): void {
    this.entries = entries
    this.history = history
    if (season !== undefined) this.season = season
    this.loading = false
  }

  setSeason(season: SeasonInfo | null): void {
    this.season = season
  }

  setLoading(loading: boolean): void {
    this.loading = loading
  }

  render(
    currentPlayerId: string | null,
    serverOnline: boolean,
    rating: PvpRatingRecord | null = null,
  ): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'leaderboard-wrap'

    const head = document.createElement('div')
    head.className = 'section-head'
    const tabs = document.createElement('div')
    tabs.className = 'pve-tabs'
    for (const m of ['1v1', '3v3', '5v5'] as PvpMode[]) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.lbMode = m
      btn.setAttribute('aria-pressed', String(this.mode === m))
      btn.textContent =
        m === '1v1' ? 'Xếp hạng 1v1' : m === '3v3' ? 'Xếp hạng 3v3' : 'Thần Vực 5v5'
      btn.onclick = () => {
        this.mode = m
        this.handlers.onSelectMode(m)
      }
      tabs.append(btn)
    }

    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.disabled = this.loading || !serverOnline
    refreshBtn.textContent = this.loading ? 'Đang tải...' : 'Cập nhật BXH'
    refreshBtn.onclick = () => this.handlers.onRefresh()
    head.append(tabs, refreshBtn)
    wrap.append(head)

    if (this.season) {
      const seasonBanner = document.createElement('div')
      seasonBanner.className = 'season-summary-bar'
      const myRating = rating
        ? this.mode === '1v1'
          ? rating.rating_1v1
          : this.mode === '3v3'
            ? rating.rating_3v3
            : rating.rating_5v5
        : 1000
      const tier = resolveSeasonTier(myRating, this.season)
      const nameSpan = document.createElement('strong')
      nameSpan.textContent = this.season.name
      const tierBadge = document.createElement('span')
      tierBadge.className = 'season-tier-badge'
      tierBadge.dataset.seasonBadge = 'true'
      tierBadge.textContent = tier ? `Bậc hiện tại: ${tier.name} (${myRating} ELO)` : `${myRating} ELO`
      const endSpan = document.createElement('small')
      endSpan.textContent = `Kết thúc: ${this.season.ends_at_iso.slice(0, 10)}`
      seasonBanner.append(nameSpan, tierBadge, endSpan)
      wrap.append(seasonBanner)
    }

    if (!serverOnline) {
      const msg = document.createElement('p')
      msg.className = 'pve-region-desc'
      msg.textContent = 'Bảng xếp hạng chỉ khả dụng khi kết nối máy chủ Game Runtime.'
      wrap.append(msg)
      this.host.append(wrap)
      return
    }

    const table = document.createElement('table')
    table.className = 'lb-table'
    table.innerHTML = `
      <thead>
        <tr><th>Hạng</th><th>Đấu sĩ</th><th>ELO</th><th>Thắng / Thua</th><th>Tỉ lệ</th></tr>
      </thead>
      <tbody></tbody>
    `
    const tbody = table.querySelector('tbody')!
    if (this.entries.length === 0) {
      const tr = document.createElement('tr')
      tr.innerHTML = `<td colspan="5">Chưa có dữ liệu xếp hạng.</td>`
      tbody.append(tr)
    } else {
      for (const entry of this.entries) {
        const total = entry.wins + entry.losses
        const wr = total > 0 ? `${Math.round((entry.wins * 100) / total)}%` : '—'
        const tr = document.createElement('tr')
        if (entry.player_id === currentPlayerId) tr.classList.add('is-self')
        const rankTd = document.createElement('td')
        rankTd.textContent = `#${entry.rank}`
        const nameTd = document.createElement('td')
        nameTd.textContent = entry.display_name
        const ratingTd = document.createElement('td')
        const ratingStrong = document.createElement('strong')
        ratingStrong.textContent = String(entry.rating)
        ratingTd.append(ratingStrong)
        const wlTd = document.createElement('td')
        wlTd.textContent = `${entry.wins}W / ${entry.losses}L`
        const wrTd = document.createElement('td')
        wrTd.textContent = wr
        tr.append(rankTd, nameTd, ratingTd, wlTd, wrTd)
        tbody.append(tr)
      }
    }
    wrap.append(table)

    const histTitle = document.createElement('h4')
    histTitle.className = 'section-title'
    histTitle.textContent = 'Lịch sử đấu PvP gần đây'
    wrap.append(histTitle)

    if (this.history.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'pve-region-desc'
      empty.textContent = 'Chưa có trận PvP nào được ghi nhận.'
      wrap.append(empty)
    } else {
      const ul = document.createElement('ul')
      ul.className = 'pvp-history-list'
      for (const m of this.history) {
        const li = document.createElement('li')
        li.className = 'pvp-history-row'
        const isA = m.player_a_id === currentPlayerId
        const myDelta = isA ? m.rating_delta_a : m.rating_delta_b
        const won =
          m.winner_id === null ? 'Hòa' : m.winner_id === currentPlayerId ? 'Thắng' : 'Thua'
        const deltaStr = myDelta >= 0 ? `+${myDelta}` : String(myDelta)
        const summary = document.createElement('span')
        summary.textContent = `[${m.mode.toUpperCase()}] ${won} (${deltaStr} ELO) · ${m.turns_played} lượt · Kết thúc: ${m.end_reason}`
        const actions = document.createElement('span')
        actions.className = 'pvp-history-actions'
        const watchBtn = document.createElement('button')
        watchBtn.type = 'button'
        watchBtn.dataset.watchReplay = m.match_id
        watchBtn.textContent = 'Xem Replay'
        watchBtn.onclick = () => this.handlers.onWatchReplay?.(m.match_id)
        const copyBtn = document.createElement('button')
        copyBtn.type = 'button'
        copyBtn.dataset.copyReplay = m.match_id
        copyBtn.textContent = 'Sao chép link'
        copyBtn.onclick = () => this.handlers.onCopyReplayLink?.(m.match_id)
        actions.append(watchBtn, copyBtn)
        li.append(summary, actions)
        ul.append(li)
      }
      wrap.append(ul)
    }

    this.host.append(wrap)
  }
}
