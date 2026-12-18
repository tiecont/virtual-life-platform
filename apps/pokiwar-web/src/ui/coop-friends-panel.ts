import type { ResolvedArenaAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import { ELEMENT_LABELS } from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import type { CoopBossDef, CoopRaidRoom, FriendEntry } from '../progression/commercial-types'

export interface CoopFriendsPanelHandlers {
  onAddFriend(username: string): Promise<void>
  onGiftFriend(friendId: string): Promise<void>
  onCreateRoom(bossId: string): Promise<void>
  onJoinRoom(roomIdOrCode: string): Promise<void>
  onRecruitAlly(roomId: string, allyId?: string): Promise<void>
  onPing(roomId: string, message: string, cell?: number): Promise<void>
  onStartCoopBattle(roomId: string): Promise<void>
  onRefresh(): Promise<void>
  resolvePetAssets?(petId: string): ResolvedPetAssets
  resolveArenaAssets?(regionId: string): ResolvedArenaAssets
}

export class CoopFriendsPanel {
  private friends: FriendEntry[] = []
  private bosses: CoopBossDef[] = []
  private rooms: CoopRaidRoom[] = []
  private activeRoomId: string | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: CoopFriendsPanelHandlers,
  ) {}

  setData(friends: FriendEntry[], bosses: CoopBossDef[], rooms: CoopRaidRoom[]): void {
    this.friends = friends
    this.bosses = bosses
    this.rooms = rooms
    if (this.activeRoomId && !rooms.some((r) => r.room_id === this.activeRoomId)) {
      this.activeRoomId = null
    }
  }

  setActiveRoom(room: CoopRaidRoom): void {
    this.activeRoomId = room.room_id
    const idx = this.rooms.findIndex((r) => r.room_id === room.room_id)
    if (idx >= 0) this.rooms[idx] = room
    else this.rooms.unshift(room)
  }

  render(profile: PlayerProfile, backendMode: 'server' | 'local', busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'commercial-panel pk-chamber-scroll'
    wrap.dataset.coopPanel = 'true'

    const head = document.createElement('section')
    head.className = 'commercial-hero-card'
    head.innerHTML = `<div>
      <h2>Phòng Boss Tổ Đội & Liên Minh Bạn Bè</h2>
      <small>Mời bạn bè hoặc chiêu mộ Đồng Hành lập tổ đội 3 thành viên kích hoạt <strong>Hào Quang Liên Kích (+25% Công · +20% Thủ · +30% Dồn Sát Thương)</strong>.</small>
    </div>`
    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.className = 'pk-cyan-pill'
    refreshBtn.textContent = 'Làm mới phòng'
    refreshBtn.onclick = () => void this.handlers.onRefresh()
    head.append(refreshBtn)
    wrap.append(head)

    if (backendMode !== 'server') {
      const note = document.createElement('p')
      note.className = 'pve-notice'
      note.textContent = 'Cần đăng nhập Server Online để mời bạn bè & tham chiến Boss Co-op.'
      wrap.append(note)
      this.host.append(wrap)
      return
    }

    // Active Co-op Raid Room Lobby in authentic Pokiwar VS Room style!
    const activeRoom = this.rooms.find((r) => r.room_id === this.activeRoomId) ?? null
    if (activeRoom) {
      const roomCard = document.createElement('section')
      roomCard.className = 'pk-vs-room'
      roomCard.style.height = 'auto'
      roomCard.dataset.activeCoopRoom = activeRoom.room_id

      const hpPct = Math.round((activeRoom.current_hp / Math.max(1, activeRoom.max_hp)) * 100)
      const topBar = document.createElement('div')
      topBar.className = 'pk-vs-room-topbar'
      topBar.innerHTML = `<div class="pk-vs-room-topbar-left">
        <strong>Phòng Co-op [${activeRoom.invite_code}] · ${activeRoom.boss.title}</strong>
        <span class="pve-badge">${activeRoom.members.length}/3 thành viên</span>
      </div>
      <div class="pk-vs-room-topbar-right">
        <span class="sanctuary-merit-pill">Chiến Tích: ${activeRoom.party_merit.toLocaleString('vi-VN')} / ${activeRoom.boss.required_merit.toLocaleString('vi-VN')}</span>
      </div>`

      const arenaRow = document.createElement('div')
      arenaRow.className = 'pk-vs-arena-row'

      const pods = document.createElement('div')
      pods.className = 'pk-party-pods'
      for (let i = 0; i < 3; i++) {
        const m = activeRoom.members[i]
        const pod = document.createElement('div')
        pod.className = `pk-party-pod ${i === 0 ? 'is-host' : ''}`
        if (m) {
          const mHead = document.createElement('div')
          mHead.className = 'pk-pod-head'
          mHead.textContent = `${i === 0 ? 'Chủ phòng · ' : ''}${m.display_name}`
          const mPow = document.createElement('div')
          mPow.className = 'pk-pod-power'
          mPow.textContent = m.merit.toLocaleString('vi-VN')
          const mFoot = document.createElement('span')
          mFoot.className = 'pk-pod-foot'
          mFoot.textContent = `${m.pet_name} · ${m.combat_role.toUpperCase()}`
          pod.append(mHead, mPow, mFoot)
        } else {
          const mHead = document.createElement('div')
          mHead.className = 'pk-pod-head'
          mHead.textContent = 'Ô trống'
          const plus = document.createElement('button')
          plus.type = 'button'
          plus.className = 'pk-pod-plus'
          plus.dataset.coopRecruitAlly = activeRoom.room_id
          plus.disabled = busy
          plus.textContent = '+'
          plus.onclick = () => void this.handlers.onRecruitAlly(activeRoom.room_id)
          const mFoot = document.createElement('span')
          mFoot.className = 'pk-pod-foot'
          mFoot.textContent = 'Mời Đồng Hành'
          pod.append(mHead, plus, mFoot)
        }
        pods.append(pod)
      }

      const vsCenter = document.createElement('div')
      vsCenter.className = 'pk-vs-center'
      const vsEl = document.createElement('div')
      vsEl.className = 'pk-vs-emblem'
      vsEl.textContent = 'VS'
      const syn = document.createElement('span')
      syn.className = `pve-badge`
      syn.textContent = activeRoom.synergy_label
      vsCenter.append(vsEl, syn)

      const bossBox = document.createElement('div')
      bossBox.className = 'pk-boss-showcase'
      const banner = document.createElement('div')
      banner.className = 'pk-boss-banner'
      banner.textContent = activeRoom.boss.title
      const ped = document.createElement('div')
      ped.className = 'pk-pedestal-stage'
      ped.innerHTML = `<div class="pk-pedestal-beams"></div><div class="pk-pedestal-ring"></div>`
      const bossArt = this.handlers.resolvePetAssets?.(activeRoom.boss.boss_pet_id ?? '')
      const bossImg = bossArt?.spriteUrl ?? bossArt?.portraitUrl
      if (bossImg) {
        const img = document.createElement('img')
        img.className = 'pk-pedestal-sprite'
        img.src = bossImg
        img.alt = activeRoom.boss.title
        img.onerror = () => img.remove()
        ped.append(img)
      }
      const hpLine = document.createElement('div')
      hpLine.className = 'pk-boss-capture-line'
      hpLine.textContent = `HP Chung: ${activeRoom.current_hp.toLocaleString('vi-VN')} / ${activeRoom.max_hp.toLocaleString('vi-VN')} (${hpPct}%)`
      bossBox.append(banner, ped, hpLine)

      arenaRow.append(pods, vsCenter, bossBox)

      const dock = document.createElement('div')
      dock.className = 'pk-loadout-dock'
      dock.style.gridTemplateColumns = '1fr auto'

      const pingRow = document.createElement('div')
      pingRow.className = 'material-slot-row'
      for (const [label, cell] of [
        ['Ping Ô Băng', 18],
        ['Ping Dồn Ult', 27],
        ['Ping Bật Khiên', 36],
      ] as [string, number][]) {
        const pb = document.createElement('button')
        pb.type = 'button'
        pb.textContent = `📍 ${label}`
        pb.onclick = () => void this.handlers.onPing(activeRoom.room_id, label, cell)
        pingRow.append(pb)
      }
      if (activeRoom.pings.length > 0) {
        const latest = activeRoom.pings[activeRoom.pings.length - 1]
        const feed = document.createElement('small')
        feed.style.color = '#aee6ff'
        feed.textContent = `📍 ${latest.sender}: ${latest.message}`
        pingRow.append(feed)
      }

      const actions = document.createElement('div')
      actions.className = 'pk-dock-cta-buttons'
      const leaveBtn = document.createElement('button')
      leaveBtn.type = 'button'
      leaveBtn.textContent = 'Đóng phòng'
      leaveBtn.onclick = () => {
        this.activeRoomId = null
        this.render(profile, backendMode, busy)
      }
      const startBtn = document.createElement('button')
      startBtn.type = 'button'
      startBtn.className = 'pk-crimson-cta'
      startBtn.dataset.coopStartBattle = activeRoom.room_id
      startBtn.disabled = busy || activeRoom.defeated
      startBtn.textContent = activeRoom.defeated ? 'Boss Đã Hạ ✓' : 'Vào trận Co-op'
      startBtn.onclick = () => void this.handlers.onStartCoopBattle(activeRoom.room_id)
      actions.append(leaveBtn, startBtn)

      dock.append(pingRow, actions)
      roomCard.append(topBar, arenaRow, dock)
      wrap.append(roomCard)
    }

    // Join by Invite Code
    const joinRow = document.createElement('div')
    joinRow.className = 'material-slot-row'
    const codeInput = document.createElement('input')
    codeInput.type = 'text'
    codeInput.placeholder = 'Nhập Mã Phòng Co-op của bạn bè...'
    const joinBtn = document.createElement('button')
    joinBtn.type = 'button'
    joinBtn.className = 'pk-cyan-pill'
    joinBtn.textContent = 'Vào Phòng Theo Mã'
    joinBtn.onclick = () => {
      if (codeInput.value.trim()) void this.handlers.onJoinRoom(codeInput.value.trim())
    }
    joinRow.append(codeInput, joinBtn)
    wrap.append(joinRow)

    const bossGrid = document.createElement('div')
    bossGrid.className = 'commercial-grid'
    for (const boss of this.bosses) {
      const card = document.createElement('div')
      card.className = 'commercial-card'
      card.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px">
        <strong>${boss.title}</strong>
        <span class="pve-badge">${ELEMENT_LABELS[boss.element]}</span>
      </div>
      <span class="archetype-badge ${boss.archetype === 'one_hit_glass_executioner' ? 'is-onehit' : ''}">${boss.mechanic_badge}</span>
      <small>${boss.solo_warning}</small>
      <small>HP Boss: ${boss.max_hp.toLocaleString('vi-VN')} · Thưởng: +${boss.reward_beri} Beri · +${boss.reward_tower_emblems} Ấn Ký · +${boss.reward_friendship_points} Tình Bạn</small>`
      const createBtn = document.createElement('button')
      createBtn.type = 'button'
      createBtn.className = 'pk-crimson-cta'
      createBtn.dataset.coopCreateBoss = boss.id
      createBtn.disabled = busy
      createBtn.textContent = 'Tạo Phòng Boss →'
      createBtn.onclick = () => void this.handlers.onCreateRoom(boss.id)
      card.append(createBtn)
      bossGrid.append(card)
    }
    wrap.append(bossGrid)

    // Friends & Daily Gift Section
    const friendsSec = document.createElement('section')
    friendsSec.className = 'commercial-card'
    friendsSec.innerHTML = `<h3>Bạn Bè & Đồng Minh Hội (${this.friends.length}) · Điểm Tình Bạn: ${(profile.friendship_points ?? 0).toLocaleString('vi-VN')}</h3>`

    const addForm = document.createElement('div')
    addForm.className = 'material-slot-row'
    const userIn = document.createElement('input')
    userIn.type = 'text'
    userIn.placeholder = 'Nhập username bạn bè để kết bạn...'
    const addBtn = document.createElement('button')
    addBtn.type = 'button'
    addBtn.textContent = '+ Kết Bạn'
    addBtn.onclick = () => {
      if (userIn.value.trim()) {
        void this.handlers.onAddFriend(userIn.value.trim())
        userIn.value = ''
      }
    }
    addForm.append(userIn, addBtn)
    friendsSec.append(addForm)

    const fGrid = document.createElement('div')
    fGrid.className = 'commercial-grid'
    for (const f of this.friends) {
      const fc = document.createElement('div')
      fc.className = 'commercial-card'
      fc.innerHTML = `<strong>${f.display_name}</strong>
        <small>Pet Hỗ Trợ: ${f.support_pet_name} (${f.support_pet_role.toUpperCase()})</small>`
      const giftBtn = document.createElement('button')
      giftBtn.type = 'button'
      giftBtn.dataset.giftFriend = f.friend_player_id
      giftBtn.disabled = busy || f.gifted_today
      giftBtn.textContent = f.gifted_today ? 'Đã tặng hôm nay ✓' : 'Tặng Quà (+100 Tình Bạn)'
      giftBtn.onclick = () => void this.handlers.onGiftFriend(f.friend_player_id)
      fc.append(giftBtn)
      fGrid.append(fc)
    }
    friendsSec.append(fGrid)
    wrap.append(friendsSec)

    this.host.append(wrap)
  }
}
