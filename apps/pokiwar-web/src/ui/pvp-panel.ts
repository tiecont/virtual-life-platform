import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import { shouldFlipPetArt } from '../combat/bespoke-registry'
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
  resolvePetAssets?(petId: string): ResolvedPetAssets
}

const MODE_PORTALS: { mode: PvpMode; title: string; sizeLabel: string; emblem: string }[] = [
  { mode: '1v1', title: 'Chuyên Nghiệp', sizeLabel: '1v1', emblem: '⚔' },
  { mode: '3v3', title: 'Tự Do', sizeLabel: '3v3', emblem: '🛡' },
  { mode: '5v5', title: 'Thần Vực', sizeLabel: '5v5', emblem: '♛' },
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

  private ratingForMode(rating: PvpRatingRecord | null, mode: PvpMode): number {
    if (!rating) return 1000
    return mode === '1v1' ? rating.rating_1v1 : mode === '3v3' ? rating.rating_3v3 : rating.rating_5v5
  }

  render(profile: PlayerProfile, rating: PvpRatingRecord | null, busy: boolean, serverOnline: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pvp-hub-wrap pk-pvp-arena pk-chamber-scroll'

    // 1. Sleek Top Season & Signal Ribbon (zero .style mutations — safe with security-xss test mock!)
    const statusBar = document.createElement('div')
    statusBar.className = 'pk-room-header pk-pvp-status-bar'

    const wsBadge = document.createElement('span')
    wsBadge.className = this.wsConnected ? 'pk-merit-tag is-ready' : 'pk-merit-tag is-warn'
    wsBadge.textContent = !serverOnline
      ? '● Ngoại tuyến'
      : this.wsConnected
        ? '● Lôi Đài Sẵn Sàng'
        : '● Đang kết nối...'

    const eloSummary = document.createElement('span')
    eloSummary.className = 'pk-pvp-elo-ribbon'
    eloSummary.textContent = rating
      ? `1v1 ${rating.rating_1v1} (${rating.wins_1v1}W/${rating.losses_1v1}L) · 3v3 ${rating.rating_3v3} · 5v5 ${rating.rating_5v5}`
      : 'ELO 1000'
    statusBar.append(wsBadge, eloSummary)

    if (this.season) {
      const activeRating = this.ratingForMode(rating, this.selectedMode)
      const tier = resolveSeasonTier(activeRating, this.season)
      const seasonBadge = document.createElement('span')
      seasonBadge.className = 'season-tier-badge'
      seasonBadge.dataset.seasonBadge = 'true'
      seasonBadge.textContent = tier ? `${this.season.name} · ${tier.name}` : this.season.name
      statusBar.append(seasonBadge)
    }
    wrap.append(statusBar)

    // 2. Three Illustrated Holographic Arena Gate Portals
    const modeGrid = document.createElement('div')
    modeGrid.className = 'pk-pvp-portals'
    for (const portal of MODE_PORTALS) {
      const active = this.selectedMode === portal.mode
      const card = document.createElement('button')
      card.type = 'button'
      card.className = `pk-pvp-portal ${active ? 'is-selected' : ''}`
      card.dataset.pvpMode = portal.mode
      card.setAttribute('aria-pressed', String(active))

      const emblem = document.createElement('span')
      emblem.className = 'pk-portal-emblem'
      emblem.textContent = portal.emblem

      const titleEl = document.createElement('strong')
      titleEl.textContent = portal.title

      const metaEl = document.createElement('span')
      metaEl.className = 'pk-portal-elo'
      metaEl.textContent = `${portal.sizeLabel} · ELO ${this.ratingForMode(rating, portal.mode)}`

      card.append(emblem, titleEl, metaEl)
      card.onclick = () => {
        this.selectedMode = portal.mode
        if (portal.mode === '5v5') {
          this.handlers.onRefreshTargets()
        }
        this.render(profile, rating, busy, serverOnline)
      }
      modeGrid.append(card)
    }
    wrap.append(modeGrid)

    // 3. Visual Squad Pedestal Lineup (actual Pet portraits standing on cyan pods facing RIGHT!)
    const squadIds = this.resolveSquadIds(profile, this.selectedMode)
    const squadWindow = document.createElement('section')
    squadWindow.className = 'pk-room-window pk-pvp-console'

    const squadHead = document.createElement('div')
    squadHead.className = 'pk-room-header'
    const squadTitle = document.createElement('strong')
    squadTitle.className = 'pk-room-title'
    squadTitle.textContent = `Đội Hình Xuất Trận · ${this.selectedMode.toUpperCase()}`
    const editSquadBtn = document.createElement('button')
    editSquadBtn.type = 'button'
    editSquadBtn.className = 'pk-btn-cyan'
    editSquadBtn.textContent = 'Đổi đội hình'
    editSquadBtn.onclick = () => this.handlers.onOpenSquadTab()
    squadHead.append(squadTitle, editSquadBtn)

    const podRow = document.createElement('div')
    podRow.className = 'pk-squad-pods'
    const slotCount = this.selectedMode === '1v1' ? 1 : this.selectedMode === '3v3' ? 3 : 5
    for (let i = 0; i < slotCount; i++) {
      const petId = squadIds[i]
      const pod = document.createElement('div')
      pod.className = `pk-squad-pod ${petId ? 'is-filled' : 'is-empty'}`
      if (petId) {
        const p = getPet(petId)
        const lv = profile.owned_pets[petId]?.level ?? 1
        const art = this.handlers.resolvePetAssets?.(petId)
        const src = art?.spriteUrl ?? art?.portraitUrl
        if (src) {
          const im = document.createElement('img')
          im.src = src
          im.alt = p.name
          if (shouldFlipPetArt(petId, 'right', p.native_facing)) {
            im.classList.add('is-flipped')
          }
          pod.append(im)
        }
        const nm = document.createElement('strong')
        nm.textContent = art?.displayName ?? p.name
        const sub = document.createElement('small')
        sub.textContent = `${ELEMENT_LABELS[p.element]} · Lv.${lv}`
        pod.append(nm, sub)
      } else {
        const plus = document.createElement('span')
        plus.className = 'pk-squad-pod-empty'
        plus.textContent = '+'
        pod.append(plus)
      }
      podRow.append(pod)
    }

    // 4. Matchmaking Console
    const matchBox = document.createElement('div')
    matchBox.className = 'pvp-queue-box pk-pvp-queue-bar'
    if (this.queuedState) {
      const waitMsg = document.createElement('span')
      waitMsg.className = 'pvp-wait-msg'
      waitMsg.textContent = this.queuedState.roomCode
        ? `Đang chờ phòng "${this.queuedState.roomCode}" (${this.queuedState.mode.toUpperCase()})...`
        : `Đang tìm đối thủ ${this.queuedState.mode.toUpperCase()} (#${this.queuedState.position})...`
      const cancelBtn = document.createElement('button')
      cancelBtn.type = 'button'
      cancelBtn.className = 'pk-btn-soft'
      cancelBtn.dataset.leaveQueue = 'true'
      cancelBtn.textContent = 'Hủy tìm trận'
      cancelBtn.onclick = () => this.handlers.onLeaveQueue()
      matchBox.append(waitMsg, cancelBtn)
    } else {
      const roomInput = document.createElement('input')
      roomInput.type = 'text'
      roomInput.className = 'pk-room-code-input'
      roomInput.placeholder = 'Mã phòng riêng (tùy chọn)'
      roomInput.value = this.roomCode
      roomInput.maxLength = 32
      roomInput.oninput = () => {
        this.roomCode = roomInput.value
      }

      const findBtn = document.createElement('button')
      findBtn.type = 'button'
      findBtn.className = 'pk-btn-battle'
      findBtn.dataset.joinQueue = 'true'
      findBtn.disabled = busy || !serverOnline || !this.wsConnected || squadIds.length === 0
      findBtn.textContent = this.roomCode.trim()
        ? `Vào phòng "${this.roomCode.trim()}"`
        : `Tìm trận ${this.selectedMode.toUpperCase()}`
      findBtn.onclick = () =>
        this.handlers.onJoinQueue({
          mode: this.selectedMode,
          roomCode: this.roomCode.trim() || undefined,
        })

      const botBtn = document.createElement('button')
      botBtn.type = 'button'
      botBtn.className = 'pk-btn-cyan'
      botBtn.dataset.joinBot = 'true'
      botBtn.disabled = busy || !serverOnline || !this.wsConnected || squadIds.length === 0
      botBtn.textContent = `Đấu AI (${this.selectedMode.toUpperCase()})`
      botBtn.onclick = () =>
        this.handlers.onJoinQueue({
          mode: this.selectedMode,
          vsBot: true,
        })

      matchBox.append(roomInput, findBtn, botBtn)
    }

    squadWindow.append(squadHead, podRow, matchBox)
    wrap.append(squadWindow)

    // 5. 5v5 Thần Vực Defender Teams (visual Pet portraits facing LEFT!)
    if (this.selectedMode === '5v5') {
      const targetsWrap = document.createElement('section')
      targetsWrap.className = 'pk-room-window pk-pvp-defenders'

      const head = document.createElement('div')
      head.className = 'pk-room-header'
      const hTitle = document.createElement('strong')
      hTitle.className = 'pk-room-title'
      hTitle.textContent = 'Đội Hình Thủ Thành Thần Vực (5v5)'
      const refreshBtn = document.createElement('button')
      refreshBtn.type = 'button'
      refreshBtn.className = 'pk-btn-cyan'
      refreshBtn.disabled = busy || !serverOnline
      refreshBtn.textContent = '↻ Làm mới'
      refreshBtn.onclick = () => this.handlers.onRefreshTargets()
      head.append(hTitle, refreshBtn)
      targetsWrap.append(head)

      if (this.targets5v5.length === 0) {
        const empty = document.createElement('p')
        empty.className = 'pve-region-desc'
        empty.textContent = 'Chưa có đối thủ 5v5. Bấm Đấu AI (5V5) để luyện đội hình.'
        targetsWrap.append(empty)
      } else {
        const list = document.createElement('div')
        list.className = 'pk-defender-list'
        for (const target of this.targets5v5) {
          const card = document.createElement('article')
          card.className = 'pk-defender-card'

          const info = document.createElement('div')
          info.className = 'pk-defender-head'
          const defenderName = document.createElement('strong')
          defenderName.textContent = target.display_name
          const eloBadge = document.createElement('span')
          eloBadge.className = 'pk-merit-tag is-ready'
          eloBadge.textContent = `ELO ${target.rating_5v5}`
          info.append(defenderName, eloBadge)

          const teamRow = document.createElement('div')
          teamRow.className = 'pk-defender-pets'
          for (let i = 0; i < target.squad_pet_ids.length; i++) {
            const dId = target.squad_pet_ids[i]
            const dPet = getPet(dId)
            const dArt = this.handlers.resolvePetAssets?.(dId)
            const chip = document.createElement('span')
            chip.className = 'pk-defender-pet-chip'
            const src = dArt?.portraitUrl ?? dArt?.spriteUrl
            if (src) {
              const im = document.createElement('img')
              im.src = src
              im.alt = dPet.name
              if (shouldFlipPetArt(dId, 'left', dPet.native_facing)) {
                im.classList.add('is-flipped')
              }
              chip.append(im)
            }
            const tag = document.createElement('small')
            tag.textContent = `${dPet.name} Lv.${target.squad_levels[i] ?? 1}`
            chip.append(tag)
            teamRow.append(chip)
          }

          const challengeBtn = document.createElement('button')
          challengeBtn.type = 'button'
          challengeBtn.className = 'pk-btn-battle'
          challengeBtn.dataset.challenge5v5 = target.player_id
          challengeBtn.disabled = busy || !serverOnline || !this.wsConnected || squadIds.length === 0
          challengeBtn.textContent = 'Khiêu chiến'
          challengeBtn.onclick = () =>
            this.handlers.onJoinQueue({
              mode: '5v5',
              targetDefenderId: target.player_id,
            })

          card.append(info, teamRow, challengeBtn)
          list.append(card)
        }
        targetsWrap.append(list)
      }
      wrap.append(targetsWrap)
    }

    this.host.append(wrap)
  }
}
