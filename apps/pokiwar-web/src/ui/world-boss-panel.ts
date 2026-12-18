import type { ResolvedArenaAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import { ELEMENT_LABELS, getPet } from '../combat/catalog'
import type { Element } from '../combat/wire'
import type { PlayerProfile } from '../progression/adapter'
import type {
  WorldBossMilestoneView,
  WorldBossStatusResponse,
} from '../progression/server-client'
import { getCounteringElement } from './element-matchup'

export interface WorldBossPanelHandlers {
  onRefresh(): void
  onStartRaid(petId: string): void
  onClaimMilestone(threshold: number): void
  onWatchReplay(matchId: string): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
  resolveArenaAssets?(regionId: string): ResolvedArenaAssets
}

function formatMilestoneRewards(m: WorldBossMilestoneView): string {
  const parts: string[] = []
  if (m.reward_beri > 0) parts.push(`${m.reward_beri.toLocaleString('vi-VN')} Beri`)
  if (m.reward_spirit_essence > 0) parts.push(`${m.reward_spirit_essence} Linh Thể`)
  if (m.reward_guardian_soul > 0) parts.push(`${m.reward_guardian_soul} Hồn Hộ Vệ`)
  if (m.reward_tier2_orbs > 0) parts.push(`${m.reward_tier2_orbs} Tinh cầu C2`)
  if (m.reward_tier3_orbs > 0) parts.push(`${m.reward_tier3_orbs} Tinh cầu C3`)
  return parts.join(' · ')
}

export class WorldBossPanel {
  private status: WorldBossStatusResponse | null = null
  private loading = false
  private claimingThreshold: number | null = null
  private selectedPetId: string | null = null
  private notice = ''

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: WorldBossPanelHandlers,
  ) {}

  setStatus(status: WorldBossStatusResponse): void {
    this.status = status
    this.loading = false
    this.claimingThreshold = null
  }

  getStatus(): WorldBossStatusResponse | null {
    return this.status
  }

  setLoading(loading: boolean): void {
    this.loading = loading
  }

  setClaiming(threshold: number | null): void {
    this.claimingThreshold = threshold
  }

  setNotice(notice: string): void {
    this.notice = notice
  }

  render(profile: PlayerProfile | null, serverOnline: boolean, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'wb-wrap pk-chamber-scroll'

    const head = document.createElement('div')
    head.className = 'section-head'
    const title = document.createElement('strong')
    title.textContent = 'Boss Thế Giới Hằng Ngày (20 lượt · 12.000 HP)'
    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.className = 'pk-cyan-pill'
    refreshBtn.disabled = this.loading || busy || !serverOnline
    refreshBtn.textContent = this.loading ? 'Đang đồng bộ...' : 'Làm mới Boss'
    refreshBtn.onclick = () => this.handlers.onRefresh()
    head.append(title, refreshBtn)
    wrap.append(head)

    if (!serverOnline) {
      const offline = document.createElement('p')
      offline.className = 'pve-notice'
      offline.textContent =
        'Đang chơi ngoại tuyến: hãy đăng nhập hoặc vào chế độ Khách trực tuyến để tham gia Boss Thế Giới và Bảng Xếp Hạng Raid.'
      wrap.append(offline)
      this.host.append(wrap)
      return
    }

    if (this.notice) {
      const note = document.createElement('p')
      note.className = 'pve-notice'
      note.textContent = this.notice
      wrap.append(note)
    }

    if (!this.status) {
      const empty = document.createElement('p')
      empty.className = 'pve-region-desc'
      empty.textContent = this.loading
        ? 'Đang tải thông tin Boss Thế Giới...'
        : 'Chưa có dữ liệu Boss Thế Giới.'
      wrap.append(empty)
      this.host.append(wrap)
      return
    }

    const st = this.status
    const attemptsUsed = st.player_cycle?.attempts_used ?? 0
    const attemptsLeft = Math.max(0, st.max_daily_attempts - attemptsUsed)
    const ownedIds = profile ? Object.keys(profile.owned_pets) : []
    if (!this.selectedPetId || !ownedIds.includes(this.selectedPetId)) {
      this.selectedPetId =
        (profile?.active_pet_id && ownedIds.includes(profile.active_pet_id)
          ? profile.active_pet_id
          : ownedIds[0]) ?? null
    }

    // Pokiwar VS Pedestal Stage (100% createElement, zero non-empty innerHTML!)
    const hero = document.createElement('section')
    hero.className = 'pk-vs-room'
    hero.style.height = 'auto'

    const arenaRow = document.createElement('div')
    arenaRow.className = 'pk-vs-arena-row'

    const info = document.createElement('div')
    info.className = 'wb-hero-info'
    const elLabel =
      ELEMENT_LABELS[st.boss_element as Element] ?? st.boss_element.toUpperCase()

    const heroHead = document.createElement('div')
    heroHead.className = 'pve-card-head'
    const bossTitle = document.createElement('strong')
    bossTitle.textContent = st.boss_name
    const bossElBadge = document.createElement('span')
    bossElBadge.className = 'pve-badge'
    bossElBadge.textContent = `Hệ ${elLabel} · Lv 30`
    heroHead.append(bossTitle, bossElBadge)

    const metaBadges = document.createElement('div')
    metaBadges.className = 'wb-meta-badges'
    const makeBadge = (text: string, className = 'pve-badge'): HTMLSpanElement => {
      const span = document.createElement('span')
      span.className = className
      span.textContent = text
      return span
    }
    metaBadges.append(
      makeBadge(`HP ${st.boss_max_hp.toLocaleString('vi-VN')}`),
      makeBadge(`Tối đa ${st.max_turns} lượt`),
      makeBadge(`Lượt hôm nay: ${attemptsLeft}/${st.max_daily_attempts}`),
      st.golden_hour_active
        ? makeBadge('Giờ Vàng x1.5 Thưởng Đang Bật!', 'season-tier-badge')
        : makeBadge('Giờ Vàng: 12:00–14:00 & 19:00–22:00 UTC'),
    )

    const dmgSummary = document.createElement('small')
    const totalPrefix = document.createElement('span')
    totalPrefix.textContent = 'Tổng sát thương hôm nay: '
    const totalDmgBold = document.createElement('b')
    totalDmgBold.textContent = (st.player_cycle?.total_damage ?? 0).toLocaleString('vi-VN')
    const bestPrefix = document.createElement('span')
    bestPrefix.textContent = ' · Kỷ lục 1 trận: '
    const bestDmgBold = document.createElement('b')
    bestDmgBold.textContent = (st.player_cycle?.best_single_damage ?? 0).toLocaleString('vi-VN')
    dmgSummary.append(totalPrefix, totalDmgBold, bestPrefix, bestDmgBold)

    const counterEl = getCounteringElement((st.boss_element as Element) ?? 'metal')
    const tipLine = document.createElement('span')
    tipLine.className = 'matchup-pill is-advantage'
    tipLine.textContent = `Gợi ý khắc hệ: Dùng Pet hệ ${ELEMENT_LABELS[counterEl]} (+25% sát thương lên ${st.boss_name})`

    const maxThreshold = st.milestones.reduce((acc, m) => Math.max(acc, m.threshold), 1)
    const totalDmg = st.player_cycle?.total_damage ?? 0
    const cyclePct = Math.max(0, Math.min(100, Math.round((totalDmg / maxThreshold) * 100)))
    const cycleTrack = document.createElement('div')
    cycleTrack.className = 'stage-progress-track'
    const cycleFill = document.createElement('div')
    cycleFill.className = 'stage-progress-fill'
    cycleFill.style.width = `${cyclePct}%`
    cycleTrack.append(cycleFill)

    const controls = document.createElement('div')
    controls.className = 'wb-action-row'
    const petSelect = document.createElement('select')
    petSelect.dataset.worldBossPetSelect = 'true'
    petSelect.disabled = busy || ownedIds.length === 0
    for (const petId of ownedIds) {
      const owned = profile!.owned_pets[petId]
      const meta = getPet(petId)
      const opt = document.createElement('option')
      opt.value = petId
      opt.selected = petId === this.selectedPetId
      opt.textContent = `${meta.name} (${ELEMENT_LABELS[meta.element]} · Lv ${owned.level})`
      petSelect.append(opt)
    }
    petSelect.onchange = () => {
      this.selectedPetId = petSelect.value
    }

    const startBtn = document.createElement('button')
    startBtn.type = 'button'
    startBtn.className = 'pk-crimson-cta'
    startBtn.dataset.testid = 'world-boss-start-btn'
    startBtn.disabled = busy || attemptsLeft <= 0 || !this.selectedPetId
    startBtn.textContent =
      attemptsLeft > 0 ? 'Vào Khiêu Chiến Raid' : 'Đã Hết Lượt Hôm Nay'
    startBtn.onclick = () => {
      if (this.selectedPetId) {
        this.handlers.onStartRaid(this.selectedPetId)
      }
    }
    controls.append(petSelect, startBtn)
    info.append(heroHead, metaBadges, tipLine, cycleTrack, dmgSummary, controls)

    const vsMid = document.createElement('div')
    vsMid.className = 'pk-vs-center'
    const vsTxt = document.createElement('div')
    vsTxt.className = 'pk-vs-emblem'
    vsTxt.textContent = 'VS'
    vsMid.append(vsTxt)

    const bossShowcase = document.createElement('div')
    bossShowcase.className = 'pk-boss-showcase'
    const bossBanner = document.createElement('div')
    bossBanner.className = 'pk-boss-banner'
    bossBanner.textContent = st.boss_name
    const bossVisual = document.createElement('div')
    bossVisual.className = 'pk-pedestal-stage'
    const beams = document.createElement('div')
    beams.className = 'pk-pedestal-beams'
    const ring = document.createElement('div')
    ring.className = 'pk-pedestal-ring'
    bossVisual.append(beams, ring)
    const art = this.handlers.resolvePetAssets?.(st.boss_pet_id)
    const imgUrl = art?.spriteUrl ?? art?.portraitUrl
    if (imgUrl) {
      const img = document.createElement('img')
      img.className = 'pk-pedestal-sprite'
      img.src = imgUrl
      img.alt = st.boss_name
      img.onerror = () => img.remove()
      bossVisual.append(img)
    }
    bossShowcase.append(bossBanner, bossVisual)

    arenaRow.append(info, vsMid, bossShowcase)
    hero.append(arenaRow)
    wrap.append(hero)

    const milestoneSection = document.createElement('section')
    milestoneSection.className = 'wb-milestones-section'
    const mTitle = document.createElement('h3')
    mTitle.className = 'codex-section-title'
    mTitle.textContent = 'Mốc Quà Tích Lũy Sát Thương Hằng Ngày'
    milestoneSection.append(mTitle)

    const mGrid = document.createElement('div')
    mGrid.className = 'wb-milestone-grid'
    for (const m of st.milestones) {
      const card = document.createElement('article')
      card.className = `wb-milestone-card ${m.claimed ? 'is-claimed' : m.claimable ? 'is-claimable' : ''}`
      card.dataset.wbMilestone = String(m.threshold)

      const mHead = document.createElement('div')
      mHead.className = 'pve-card-head'
      const mLabel = document.createElement('strong')
      mLabel.textContent = `Mốc ${m.threshold.toLocaleString('vi-VN')} ST`
      const mStatus = document.createElement('span')
      mStatus.className = 'pve-badge'
      mStatus.textContent = m.claimed ? 'Đã nhận' : m.claimable ? 'Có thể nhận' : 'Đang tích lũy'
      mHead.append(mLabel, mStatus)

      const desc = document.createElement('small')
      desc.textContent = formatMilestoneRewards(m)

      const claimBtn = document.createElement('button')
      claimBtn.type = 'button'
      claimBtn.dataset.claimWbMilestone = String(m.threshold)
      claimBtn.disabled = busy || !m.claimable || this.claimingThreshold === m.threshold
      claimBtn.textContent = m.claimed
        ? 'Đã Nhận'
        : this.claimingThreshold === m.threshold
          ? 'Đang nhận...'
          : 'Nhận Mốc'
      claimBtn.onclick = () => this.handlers.onClaimMilestone(m.threshold)

      card.append(mHead, desc, claimBtn)
      mGrid.append(card)
    }
    milestoneSection.append(mGrid)
    wrap.append(milestoneSection)

    const lbSection = document.createElement('section')
    lbSection.className = 'wb-leaderboard-section'
    const lbTitle = document.createElement('h3')
    lbTitle.className = 'codex-section-title'
    lbTitle.textContent = 'Bảng Xếp Hạng Sát Thương Boss Hôm Nay'
    lbSection.append(lbTitle)

    const lbBox = document.createElement('div')
    lbBox.className = 'wb-leaderboard-list'
    lbBox.dataset.worldBossLeaderboard = 'true'
    if (st.leaderboard.length === 0) {
      const emptyLb = document.createElement('p')
      emptyLb.className = 'pve-region-desc'
      emptyLb.textContent = 'Chưa có đấu sĩ nào hoàn thành lượt Raid hôm nay.'
      lbBox.append(emptyLb)
    } else {
      for (const entry of st.leaderboard) {
        const row = document.createElement('div')
        row.className = 'pvp-history-row'
        const left = document.createElement('div')
        const rankName = document.createElement('strong')
        rankName.textContent = `#${entry.rank} ${entry.display_name}`
        const lbStats = document.createElement('small')
        lbStats.textContent = ` (${entry.total_damage.toLocaleString('vi-VN')} tổng ST · Kỷ lục ${entry.best_single_damage.toLocaleString('vi-VN')} · ${entry.attempts_used}/${st.max_daily_attempts} lượt)`
        left.append(rankName, lbStats)
        row.append(left)

        if (entry.latest_match_id) {
          const watchBtn = document.createElement('button')
          watchBtn.type = 'button'
          watchBtn.dataset.watchWbReplay = entry.latest_match_id
          watchBtn.disabled = busy
          watchBtn.textContent = 'Xem Replay'
          watchBtn.onclick = () => this.handlers.onWatchReplay(entry.latest_match_id!)
          row.append(watchBtn)
        }
        lbBox.append(row)
      }
    }
    lbSection.append(lbBox)
    wrap.append(lbSection)

    this.host.append(wrap)
  }
}
