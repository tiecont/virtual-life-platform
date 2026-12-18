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
    wrap.className = 'leaderboard-wrap pk-podium-stage pk-chamber-scroll'

    // 1. Top Mode Switcher + Season Crest (zero .style writes — compatible with security-xss mock!)
    const head = document.createElement('div')
    head.className = 'pk-spire-topbar'

    const tabs = document.createElement('div')
    tabs.className = 'pk-seg-tabs'
    for (const m of ['1v1', '3v3', '5v5'] as PvpMode[]) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.mode === m ? 'is-active' : ''
      btn.dataset.lbMode = m
      btn.setAttribute('aria-pressed', String(this.mode === m))
      btn.textContent = m === '1v1' ? '⚔ 1v1' : m === '3v3' ? '🛡 3v3' : '♛ 5v5'
      btn.onclick = () => {
        this.mode = m
        this.handlers.onSelectMode(m)
      }
      tabs.append(btn)
    }

    const rightControls = document.createElement('div')
    rightControls.className = 'pk-spire-top-actions'

    if (this.season) {
      const myRating = rating
        ? this.mode === '1v1'
          ? rating.rating_1v1
          : this.mode === '3v3'
            ? rating.rating_3v3
            : rating.rating_5v5
        : 1000
      const tier = resolveSeasonTier(myRating, this.season)
      const tierBadge = document.createElement('span')
      tierBadge.className = 'season-tier-badge'
      tierBadge.dataset.seasonBadge = 'true'
      tierBadge.textContent = tier
        ? `${this.season.name} · ${tier.name} (${myRating})`
        : `${this.season.name} · ${myRating}`
      rightControls.append(tierBadge)
    }

    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.className = 'pk-btn-cyan'
    refreshBtn.disabled = this.loading || !serverOnline
    refreshBtn.textContent = this.loading ? '...' : '↻ Cập nhật'
    refreshBtn.onclick = () => this.handlers.onRefresh()
    rightControls.append(refreshBtn)

    head.append(tabs, rightControls)
    wrap.append(head)

    if (!serverOnline) {
      const msg = document.createElement('p')
      msg.className = 'pve-region-desc'
      msg.textContent = 'Bảng Vàng yêu cầu kết nối trực tuyến.'
      wrap.append(msg)
      this.host.append(wrap)
      return
    }

    // 2. Top-3 Golden Champion Podium
    const top3 = this.entries.slice(0, 3)
    if (top3.length > 0) {
      const podium = document.createElement('div')
      podium.className = 'pk-champion-podium'
      const order = top3.length >= 3 ? [top3[1], top3[0], top3[2]] : top3
      for (const champ of order) {
        const card = document.createElement('div')
        card.className = `pk-podium-card is-rank-${champ.rank}`
        if (champ.player_id === currentPlayerId) card.classList.add('is-self')
        const crown = document.createElement('span')
        crown.className = 'pk-podium-crown'
        crown.textContent = champ.rank === 1 ? '👑 #1' : champ.rank === 2 ? '🥈 #2' : '🥉 #3'
        const nm = document.createElement('strong')
        nm.textContent = champ.display_name
        const elo = document.createElement('span')
        elo.className = 'pk-merit-tag is-ready'
        elo.textContent = `ELO ${champ.rating}`
        const wl = document.createElement('small')
        wl.textContent = `${champ.wins}W / ${champ.losses}L`
        card.append(crown, nm, elo, wl)
        podium.append(card)
      }
      wrap.append(podium)
    }

    // 3. Holographic Ranking Ladder Table (XSS-safe textContent cells)
    const ladderBox = document.createElement('section')
    ladderBox.className = 'pk-room-window pk-ladder-window'
    const table = document.createElement('table')
    table.className = 'lb-table pk-lb-table'
    table.innerHTML =
      '<thead><tr><th>Hạng</th><th>Đấu sĩ</th><th>ELO</th><th>Thắng/Thua</th><th>Tỉ lệ</th></tr></thead><tbody></tbody>'
    const tbody = table.querySelector('tbody')!
    if (this.entries.length === 0) {
      const tr = document.createElement('tr')
      const td = document.createElement('td')
      td.setAttribute('colspan', '5')
      td.textContent = 'Chưa có dữ liệu xếp hạng.'
      tr.append(td)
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
    ladderBox.append(table)
    wrap.append(ladderBox)

    // 4. Compact Replay Ribbon
    if (this.history.length > 0) {
      const histBox = document.createElement('section')
      histBox.className = 'pk-room-window pk-ladder-window'
      const hHead = document.createElement('div')
      hHead.className = 'pk-room-header'
      const hTitle = document.createElement('strong')
      hTitle.className = 'pk-room-title'
      hTitle.textContent = '▶ Replay Lôi Đài Gần Đây'
      hHead.append(hTitle)
      histBox.append(hHead)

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
        summary.textContent = `[${m.mode.toUpperCase()}] ${won} (${deltaStr} ELO) · ${m.turns_played} hiệp`
        const actions = document.createElement('span')
        actions.className = 'pvp-history-actions'
        const watchBtn = document.createElement('button')
        watchBtn.type = 'button'
        watchBtn.className = 'pk-btn-cyan'
        watchBtn.dataset.watchReplay = m.match_id
        watchBtn.textContent = '▶ Xem'
        watchBtn.onclick = () => this.handlers.onWatchReplay?.(m.match_id)
        const copyBtn = document.createElement('button')
        copyBtn.type = 'button'
        copyBtn.className = 'pk-btn-soft'
        copyBtn.dataset.copyReplay = m.match_id
        copyBtn.textContent = 'Sao chép'
        copyBtn.onclick = () => this.handlers.onCopyReplayLink?.(m.match_id)
        actions.append(watchBtn, copyBtn)
        li.append(summary, actions)
        ul.append(li)
      }
      histBox.append(ul)
      wrap.append(histBox)
    }

    this.host.append(wrap)
  }
}
