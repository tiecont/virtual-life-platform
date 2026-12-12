import type { LeaderboardEntry, PvpMatchRecord } from '../progression/server-client'
import type { PvpMode } from '../pvp/perspective'

export interface LeaderboardPanelHandlers {
  onSelectMode(mode: PvpMode): void
  onRefresh(): void
}

export class LeaderboardPanel {
  private mode: PvpMode = '1v1'
  private entries: LeaderboardEntry[] = []
  private history: PvpMatchRecord[] = []
  private loading = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: LeaderboardPanelHandlers,
  ) {}

  getMode(): PvpMode {
    return this.mode
  }

  setData(entries: LeaderboardEntry[], history: PvpMatchRecord[]): void {
    this.entries = entries
    this.history = history
    this.loading = false
  }

  setLoading(loading: boolean): void {
    this.loading = loading
  }

  render(currentPlayerId: string | null, serverOnline: boolean): void {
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
        tr.innerHTML = `
          <td>#${entry.rank}</td>
          <td>${entry.display_name}</td>
          <td><strong>${entry.rating}</strong></td>
          <td>${entry.wins}W / ${entry.losses}L</td>
          <td>${wr}</td>
        `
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
        const isA = m.player_a_id === currentPlayerId
        const myDelta = isA ? m.rating_delta_a : m.rating_delta_b
        const won =
          m.winner_id === null ? 'Hòa' : m.winner_id === currentPlayerId ? 'Thắng' : 'Thua'
        const deltaStr = myDelta >= 0 ? `+${myDelta}` : String(myDelta)
        li.textContent = `[${m.mode.toUpperCase()}] ${won} (${deltaStr} ELO) · ${m.turns_played} lượt · Kết thúc: ${m.end_reason}`
        ul.append(li)
      }
      wrap.append(ul)
    }

    this.host.append(wrap)
  }
}
