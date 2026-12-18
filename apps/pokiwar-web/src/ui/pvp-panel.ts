import { ELEMENT_LABELS, getPet } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import {
  resolveSeasonTier,
  type DefenseTargetSummary,
  type PvpRatingRecord,
  type SeasonInfo,
} from '../progression/server-client'
import type { PvpMode } from '../pvp/perspective'

export interface PvpPanelHandlers {
  onJoinQueue(options: {
    mode: PvpMode
    roomCode?: string
    vsBot?: boolean
    targetDefenderId?: string
  }): void
  onLeaveQueue(): void
  onRefreshTargets(): void
  onOpenSquadTab(): void
}

const MODE_CARDS: { mode: PvpMode; title: string; subtitle: string; sizeLabel: string }[] = [
  {
    mode: '1v1',
    title: 'Chuyên Nghiệp (1v1)',
    subtitle: 'Đấu xếp hạng đối kháng trực tiếp 1 Pet vs 1 Pet, tính ELO chuẩn.',
    sizeLabel: '1 Pet',
  },
  {
    mode: '3v3',
    title: 'Tự Do (3v3)',
    subtitle: 'Đội hình 3 Pet, Pet kế tiếp tự động ra sân khi Pet trước gục.',
    sizeLabel: 'Tối đa 3 Pet',
  },
  {
    mode: '5v5',
    title: 'Thần Vực / Bá Vương (5v5)',
    subtitle: 'Đội hình 5 Pet Công/Thủ, đánh chiếm thứ hạng Thần Vực hoặc đấu trực tiếp.',
    sizeLabel: 'Tối đa 5 Pet',
  },
]

export class PvpPanel {
  private selectedMode: PvpMode = '1v1'
  private roomCode = ''
  private queuedState: { mode: PvpMode; roomCode: string | null; position: number } | null = null
  private wsConnected = false
  private targets5v5: DefenseTargetSummary[] = []
  private season: SeasonInfo | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PvpPanelHandlers,
  ) {}

  setWsConnected(connected: boolean): void {
    this.wsConnected = connected
  }

  setQueued(queued: { mode: PvpMode; roomCode: string | null; position: number } | null): void {
    this.queuedState = queued
  }

  set5v5Targets(targets: DefenseTargetSummary[]): void {
    this.targets5v5 = targets
  }

  setSeason(season: SeasonInfo | null): void {
    this.season = season
  }

  getMode(): PvpMode {
    return this.selectedMode
  }

  private resolveSquadIds(profile: PlayerProfile, mode: PvpMode): string[] {
    const sq = profile.squads
    const raw =
      mode === '1v1'
        ? sq?.pvp_1v1
        : mode === '3v3'
          ? sq?.pvp_3v3
          : sq?.pvp_5v5_attack
    const valid = (raw ?? []).filter((id) => Boolean(profile.owned_pets[id]))
    if (valid.length > 0) return valid
    const active = profile.active_pet_id ?? Object.keys(profile.owned_pets)[0]
    return active ? [active] : []
  }

  render(profile: PlayerProfile, rating: PvpRatingRecord | null, busy: boolean, serverOnline: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pvp-hub-wrap pk-chamber-scroll'

    const statusBar = document.createElement('div')
    statusBar.className = 'pvp-status-bar'
    const wsBadge = document.createElement('span')
    wsBadge.className = 'pve-badge'
    wsBadge.textContent = !serverOnline
      ? 'Cần kết nối Server để đấu PvP'
      : this.wsConnected
        ? 'WebSocket PvP: Đã kết nối'
        : 'WebSocket PvP: Đang kết nối...'
    const eloSummary = document.createElement('span')
    eloSummary.textContent = rating
      ? `Hạng ELO — 1v1: ${rating.rating_1v1} (${rating.wins_1v1}W/${rating.losses_1v1}L) · 3v3: ${rating.rating_3v3} · 5v5: ${rating.rating_5v5}`
      : 'Hạng ELO mặc định: 1000'
    statusBar.append(wsBadge, eloSummary)
    if (this.season) {
      const activeRating = rating
        ? this.selectedMode === '1v1'
          ? rating.rating_1v1
          : this.selectedMode === '3v3'
            ? rating.rating_3v3
            : rating.rating_5v5
        : 1000
      const tier = resolveSeasonTier(activeRating, this.season)
      const seasonBadge = document.createElement('span')
      seasonBadge.className = 'season-tier-badge'
      seasonBadge.dataset.seasonBadge = 'true'
      seasonBadge.textContent = tier
        ? `${this.season.name} · Bậc ${tier.name}`
        : this.season.name
      statusBar.append(seasonBadge)
    }
    wrap.append(statusBar)

    const modeGrid = document.createElement('div')
    modeGrid.className = 'pvp-mode-grid'
    for (const cardSpec of MODE_CARDS) {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'pvp-mode-card'
      card.dataset.pvpMode = cardSpec.mode
      card.setAttribute('aria-pressed', String(this.selectedMode === cardSpec.mode))
      const head = document.createElement('div')
      head.className = 'pve-card-head'
      const titleEl = document.createElement('strong')
      titleEl.textContent = cardSpec.title
      const sizeEl = document.createElement('span')
      sizeEl.className = 'pve-badge'
      sizeEl.textContent = cardSpec.sizeLabel
      head.append(titleEl, sizeEl)
      const subEl = document.createElement('small')
      subEl.textContent = cardSpec.subtitle
      card.append(head, subEl)
      card.onclick = () => {
        this.selectedMode = cardSpec.mode
        if (cardSpec.mode === '5v5') {
          this.handlers.onRefreshTargets()
        }
        this.render(profile, rating, busy, serverOnline)
      }
      modeGrid.append(card)
    }
    wrap.append(modeGrid)

    // Current Squad Preview
    const squadIds = this.resolveSquadIds(profile, this.selectedMode)
    const squadBox = document.createElement('div')
    squadBox.className = 'pvp-squad-preview'
    const squadInfo = document.createElement('div')
    const names = squadIds
      .map((id) => {
        const p = getPet(id)
        const lv = profile.owned_pets[id]?.level ?? 1
        return `${p.name} (${ELEMENT_LABELS[p.element]}, Lv${lv})`
      })
      .join(' → ')
    const squadLabel = document.createElement('strong')
    squadLabel.textContent = `Đội hình ${this.selectedMode.toUpperCase()} hiện tại: `
    const squadValue = document.createElement('small')
    squadValue.textContent = names || 'Chưa có Pet'
    squadInfo.append(squadLabel, squadValue)
    const editSquadBtn = document.createElement('button')
    editSquadBtn.type = 'button'
    editSquadBtn.textContent = 'Đổi đội hình'
    editSquadBtn.onclick = () => this.handlers.onOpenSquadTab()
    squadBox.append(squadInfo, editSquadBtn)
    wrap.append(squadBox)

    // Queue / Room / Bot Actions
    const matchBox = document.createElement('div')
    matchBox.className = 'pvp-queue-box'
    if (this.queuedState) {
      const waitMsg = document.createElement('p')
      waitMsg.className = 'pvp-wait-msg'
      waitMsg.textContent = this.queuedState.roomCode
        ? `Đang chờ đối thủ trong phòng "${this.queuedState.roomCode}" (${this.queuedState.mode.toUpperCase()})...`
        : `Đang tìm đối thủ xếp hạng ${this.queuedState.mode.toUpperCase()} (Vị trí hàng đợi #${this.queuedState.position})...`
      const cancelBtn = document.createElement('button')
      cancelBtn.type = 'button'
      cancelBtn.dataset.leaveQueue = 'true'
      cancelBtn.textContent = 'Hủy tìm trận'
      cancelBtn.onclick = () => this.handlers.onLeaveQueue()
      matchBox.append(waitMsg, cancelBtn)
    } else {
      const roomInput = document.createElement('input')
      roomInput.type = 'text'
      roomInput.placeholder = 'Mã phòng riêng (để trống = ghép tự động)'
      roomInput.value = this.roomCode
      roomInput.maxLength = 32
      roomInput.oninput = () => {
        this.roomCode = roomInput.value
      }

      const findBtn = document.createElement('button')
      findBtn.type = 'button'
      findBtn.className = 'btn-primary'
      findBtn.dataset.joinQueue = 'true'
      findBtn.disabled = busy || !serverOnline || !this.wsConnected || squadIds.length === 0
      findBtn.textContent = this.roomCode.trim()
        ? `Vào phòng "${this.roomCode.trim()}" (${this.selectedMode.toUpperCase()})`
        : `Tìm trận ${this.selectedMode.toUpperCase()}`
      findBtn.onclick = () =>
        this.handlers.onJoinQueue({
          mode: this.selectedMode,
          roomCode: this.roomCode.trim() || undefined,
        })

      const botBtn = document.createElement('button')
      botBtn.type = 'button'
      botBtn.dataset.joinBot = 'true'
      botBtn.disabled = busy || !serverOnline || !this.wsConnected || squadIds.length === 0
      botBtn.textContent = `Đấu tập với AI (${this.selectedMode.toUpperCase()})`
      botBtn.onclick = () =>
        this.handlers.onJoinQueue({
          mode: this.selectedMode,
          vsBot: true,
        })

      matchBox.append(roomInput, findBtn, botBtn)
    }
    wrap.append(matchBox)

    // 5v5 Defense Targets List
    if (this.selectedMode === '5v5') {
      const targetsWrap = document.createElement('div')
      targetsWrap.className = 'pvp-targets-wrap'
      const head = document.createElement('div')
      head.className = 'section-head'
      head.innerHTML = `<div><h4>Đội Hình Phòng Thủ Thần Vực (5v5 Async)</h4><p>Khiêu chiến trực tiếp đội hình thủ thành của người chơi khác để chiếm điểm ELO 5v5.</p></div>`
      const refreshBtn = document.createElement('button')
      refreshBtn.type = 'button'
      refreshBtn.disabled = busy || !serverOnline
      refreshBtn.textContent = 'Làm mới danh sách'
      refreshBtn.onclick = () => this.handlers.onRefreshTargets()
      head.append(refreshBtn)
      targetsWrap.append(head)

      if (this.targets5v5.length === 0) {
        const empty = document.createElement('p')
        empty.className = 'pve-region-desc'
        empty.textContent = 'Chưa có đối thủ 5v5 khác. Bạn có thể bấm "Đấu tập với AI (5V5)" hoặc tạo thêm tài khoản test.'
        targetsWrap.append(empty)
      } else {
        const list = document.createElement('div')
        list.className = 'pve-pet-grid'
        for (const target of this.targets5v5) {
          const card = document.createElement('article')
          card.className = 'pve-pet-card'
          const petsDesc = target.squad_pet_ids
            .map((id, i) => `${getPet(id).name} Lv${target.squad_levels[i] ?? 1}`)
            .join(' · ')
          const cardHead = document.createElement('div')
          cardHead.className = 'pve-card-head'
          const defenderName = document.createElement('strong')
          defenderName.textContent = target.display_name
          const eloBadge = document.createElement('span')
          eloBadge.className = 'pve-badge'
          eloBadge.textContent = `ELO ${target.rating_5v5}`
          cardHead.append(defenderName, eloBadge)
          const rosterLine = document.createElement('small')
          rosterLine.textContent = petsDesc
          card.append(cardHead, rosterLine)
          const challengeBtn = document.createElement('button')
          challengeBtn.type = 'button'
          challengeBtn.className = 'btn-primary'
          challengeBtn.dataset.challenge5v5 = target.player_id
          challengeBtn.disabled = busy || !serverOnline || !this.wsConnected || squadIds.length === 0
          challengeBtn.textContent = 'Khiêu chiến 5v5'
          challengeBtn.onclick = () =>
            this.handlers.onJoinQueue({
              mode: '5v5',
              targetDefenderId: target.player_id,
            })
          card.append(challengeBtn)
          list.append(card)
        }
        targetsWrap.append(list)
      }
      wrap.append(targetsWrap)
    }

    this.host.append(wrap)
  }
}
