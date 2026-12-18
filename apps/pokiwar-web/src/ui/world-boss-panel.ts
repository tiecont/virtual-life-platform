import type {
  AssetManifestResolver,
  ResolvedArenaAssets,
  ResolvedPetAssets,
} from '../assets/manifest-resolver'
import { shouldFlipPetArt } from '../combat/bespoke-registry'
import { ELEMENT_LABELS, getPet } from '../combat/catalog'
import type { Element } from '../combat/wire'
import type { PlayerProfile } from '../progression/adapter'
import type {
  WorldBossMilestoneView,
  WorldBossStatusResponse,
} from '../progression/server-client'
import { getCounteringElement } from './element-matchup'
import { mountLivePetStage } from './live-pet-stage'

export interface WorldBossPanelHandlers {
  onRefresh(): void
  onStartRaid(petId: string): void
  onClaimMilestone(threshold: number): void
  onWatchReplay(matchId: string): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
  resolveArenaAssets?(regionId: string): ResolvedArenaAssets
  assetResolver?: AssetManifestResolver
}

function formatMilestoneRewards(m: WorldBossMilestoneView): string {
  const parts: string[] = []
  if (m.reward_beri > 0) parts.push(`+${m.reward_beri.toLocaleString('vi-VN')} Vàng`)
  if (m.reward_spirit_essence > 0) parts.push(`+${m.reward_spirit_essence} Linh Thể`)
  if (m.reward_guardian_soul > 0) parts.push(`+${m.reward_guardian_soul} Hồn`)
  if (m.reward_tier2_orbs > 0) parts.push(`+${m.reward_tier2_orbs} Cầu C2`)
  if (m.reward_tier3_orbs > 0) parts.push(`+${m.reward_tier3_orbs} Cầu C3`)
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
    wrap.className = 'pk-raid-stage pk-chamber-scroll'

    if (!serverOnline) {
      const offline = document.createElement('p')
      offline.className = 'pve-notice'
      offline.textContent = 'Cần đăng nhập trực tuyến để tham gia Săn Boss Thế Giới.'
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
      empty.textContent = this.loading ? 'Đang triệu hồi Boss Thế Giới...' : 'Chưa có Boss Thế Giới.'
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

    // 1. Colossal Raid Altar Window (100% createElement — zero non-empty innerHTML, zero classList!)
    const hero = document.createElement('section')
    hero.className = 'pk-room-window pk-raid-altar'

    const topBar = document.createElement('div')
    topBar.className = 'pk-room-header'
    const bossTitle = document.createElement('strong')
    bossTitle.className = 'pk-room-title'
    bossTitle.textContent = st.boss_name

    const elLabel = ELEMENT_LABELS[st.boss_element as Element] ?? st.boss_element.toUpperCase()
    const counterEl = getCounteringElement((st.boss_element as Element) ?? 'metal')

    const headerBadges = document.createElement('div')
    headerBadges.className = 'pk-room-meta'
    const mkPill = (text: string, cls = 'pk-loot-chip'): HTMLSpanElement => {
      const s = document.createElement('span')
      s.className = cls
      s.textContent = text
      return s
    }
    headerBadges.append(
      mkPill(`♥ ${st.boss_max_hp.toLocaleString('vi-VN')} HP`),
      mkPill(`⏳ ${st.max_turns} Hiệp`),
      mkPill(`🎟 ${attemptsLeft}/${st.max_daily_attempts} Lượt`),
      mkPill(`⚔ Khắc: ${ELEMENT_LABELS[counterEl]} +25%`, 'matchup-pill is-advantage'),
    )
    if (st.golden_hour_active) {
      headerBadges.append(mkPill('★ Giờ Vàng ×1.5', 'season-tier-badge'))
    }

    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.className = 'pk-btn-cyan'
    refreshBtn.disabled = this.loading || busy || !serverOnline
    refreshBtn.textContent = this.loading ? '...' : '↻ Làm mới'
    refreshBtn.onclick = () => this.handlers.onRefresh()

    topBar.append(bossTitle, headerBadges, refreshBtn)
    hero.append(topBar)

    const altarBody = document.createElement('div')
    altarBody.className = 'pk-raid-body'

    // Left: Challenger Squad Picker + Raid Damage Gauge + Crimson CTA
    const leftCol = document.createElement('div')
    leftCol.className = 'pk-raid-left'

    const dmgStats = document.createElement('div')
    dmgStats.className = 'pk-raid-stats-row'
    const totalBox = document.createElement('div')
    totalBox.className = 'pk-raid-stat-box'
    const tLbl = document.createElement('span')
    tLbl.textContent = 'Tổng Sát Thương'
    const tVal = document.createElement('strong')
    tVal.textContent = (st.player_cycle?.total_damage ?? 0).toLocaleString('vi-VN')
    totalBox.append(tLbl, tVal)

    const bestBox = document.createElement('div')
    bestBox.className = 'pk-raid-stat-box'
    const bLbl = document.createElement('span')
    bLbl.textContent = 'Kỷ Lục 1 Trận'
    const bVal = document.createElement('strong')
    bVal.textContent = (st.player_cycle?.best_single_damage ?? 0).toLocaleString('vi-VN')
    bestBox.append(bLbl, bVal)
    dmgStats.append(totalBox, bestBox)

    const maxThreshold = st.milestones.reduce((acc, m) => Math.max(acc, m.threshold), 1)
    const totalDmg = st.player_cycle?.total_damage ?? 0
    const cyclePct = Math.max(0, Math.min(100, Math.round((totalDmg / maxThreshold) * 100)))
    const cycleTrack = document.createElement('div')
    cycleTrack.className = 'pity-bar-track'
    const cycleFill = document.createElement('div')
    cycleFill.className = 'pity-bar-fill'
    cycleFill.style.width = `${cyclePct}%`
    cycleTrack.append(cycleFill)

    // Visual Treasure Chest Milestone Strip right on the Raid Altar
    const mGrid = document.createElement('div')
    mGrid.className = 'pk-chest-track'
    for (const m of st.milestones) {
      const chest = document.createElement('div')
      chest.className = `pk-chest-node ${m.claimed ? 'is-claimed' : m.claimable ? 'is-claimable' : ''}`
      chest.dataset.wbMilestone = String(m.threshold)

      const iconEl = document.createElement('span')
      iconEl.className = 'pk-chest-icon'
      iconEl.textContent = m.claimed ? '✓' : m.claimable ? '🎁' : '🔒'

      const mLabel = document.createElement('strong')
      mLabel.textContent = `${m.threshold.toLocaleString('vi-VN')} ST`

      const desc = document.createElement('small')
      desc.textContent = formatMilestoneRewards(m)

      const claimBtn = document.createElement('button')
      claimBtn.type = 'button'
      claimBtn.className = m.claimable ? 'pk-btn-gold' : 'pk-btn-soft'
      claimBtn.dataset.claimWbMilestone = String(m.threshold)
      claimBtn.disabled = busy || !m.claimable || this.claimingThreshold === m.threshold
      claimBtn.textContent = m.claimed
        ? 'Đã nhận'
        : this.claimingThreshold === m.threshold
          ? '...'
          : 'Mở rương'
      claimBtn.onclick = () => this.handlers.onClaimMilestone(m.threshold)

      chest.append(iconEl, mLabel, desc, claimBtn)
      mGrid.append(chest)
    }

    const controls = document.createElement('div')
    controls.className = 'pk-raid-controls'
    const petSelect = document.createElement('select')
    petSelect.dataset.worldBossPetSelect = 'true'
    petSelect.disabled = busy || ownedIds.length === 0
    for (const petId of ownedIds) {
      const owned = profile!.owned_pets[petId]
      const meta = getPet(petId)
      const opt = document.createElement('option')
      opt.value = petId
      opt.selected = petId === this.selectedPetId
      opt.textContent = `${meta.name} (${ELEMENT_LABELS[meta.element]} · Lv.${owned.level})`
      petSelect.append(opt)
    }
    petSelect.onchange = () => {
      this.selectedPetId = petSelect.value
    }

    const startBtn = document.createElement('button')
    startBtn.type = 'button'
    startBtn.className = 'pk-btn-battle'
    startBtn.dataset.testid = 'world-boss-start-btn'
    startBtn.disabled = busy || attemptsLeft <= 0 || !this.selectedPetId
    startBtn.textContent = attemptsLeft > 0 ? 'Vào Raid Boss' : 'Hết lượt'
    startBtn.onclick = () => {
      if (this.selectedPetId) {
        this.handlers.onStartRaid(this.selectedPetId)
      }
    }
    controls.append(petSelect, startBtn)

    leftCol.append(dmgStats, cycleTrack, mGrid, controls)

    // Right: Colossal World Boss Thruster Pedestal (facing LEFT!)
    const bossCol = document.createElement('div')
    bossCol.className = 'pk-boss-col pk-raid-boss-col'
    const bossTag = document.createElement('div')
    bossTag.className = 'pk-boss-name-banner'
    bossTag.textContent = `${elLabel} · Lv.30`

    const thruster = document.createElement('div')
    thruster.className = 'pk-thruster-stage pk-raid-pedestal'
    const beams = document.createElement('div')
    beams.className = 'pk-thruster-beams'
    const ring = document.createElement('div')
    ring.className = 'pk-thruster-ring'
    thruster.append(beams, ring)

    const art = this.handlers.resolvePetAssets?.(st.boss_pet_id)
    const imgUrl = art?.spriteUrl ?? art?.portraitUrl
    if (this.handlers.assetResolver) {
      mountLivePetStage(thruster, {
        slot: 'pve-enemy',
        petId: st.boss_pet_id,
        assetResolver: this.handlers.assetResolver,
        size: 196,
        facing: 'left',
        fallbackImgUrl: imgUrl,
        alt: st.boss_name,
        interactive: true,
      })
    } else if (imgUrl) {
      const img = document.createElement('img')
      const bossPet = getPet(st.boss_pet_id)
      const flipCls = shouldFlipPetArt(st.boss_pet_id, 'left', bossPet.native_facing)
        ? ' is-flipped'
        : ''
      img.className = `pk-pedestal-sprite${flipCls}`
      img.src = imgUrl
      img.alt = st.boss_name
      img.onerror = () => img.remove()
      thruster.append(img)
    }

    bossCol.append(bossTag, thruster)
    altarBody.append(leftCol, bossCol)
    hero.append(altarBody)
    wrap.append(hero)

    // 2. Compact Top Raiders Podium List
    const lbSection = document.createElement('section')
    lbSection.className = 'pk-room-window pk-raid-podium'
    const lbHead = document.createElement('div')
    lbHead.className = 'pk-room-header'
    const lbTitle = document.createElement('span')
    lbTitle.className = 'pk-room-title'
    lbTitle.textContent = 'Bảng Vàng Săn Boss Hôm Nay'
    lbHead.append(lbTitle)
    lbSection.append(lbHead)

    const lbBox = document.createElement('div')
    lbBox.className = 'wb-leaderboard-list pk-raid-lb-list'
    lbBox.dataset.worldBossLeaderboard = 'true'
    if (st.leaderboard.length === 0) {
      const emptyLb = document.createElement('p')
      emptyLb.className = 'pve-region-desc'
      emptyLb.textContent = 'Chưa có đấu sĩ lập kỷ lục hôm nay.'
      lbBox.append(emptyLb)
    } else {
      for (const entry of st.leaderboard) {
        const row = document.createElement('div')
        row.className = `pvp-history-row ${entry.rank <= 3 ? `is-top-${entry.rank}` : ''}`
        const left = document.createElement('div')
        const rankName = document.createElement('strong')
        rankName.textContent = `#${entry.rank} ${entry.display_name}`
        const lbStats = document.createElement('small')
        lbStats.textContent = ` · ${entry.total_damage.toLocaleString('vi-VN')} ST (Kỷ lục ${entry.best_single_damage.toLocaleString('vi-VN')})`
        left.append(rankName, lbStats)
        row.append(left)

        if (entry.latest_match_id) {
          const watchBtn = document.createElement('button')
          watchBtn.type = 'button'
          watchBtn.className = 'pk-btn-cyan'
          watchBtn.dataset.watchWbReplay = entry.latest_match_id
          watchBtn.disabled = busy
          watchBtn.textContent = '▶ Replay'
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
