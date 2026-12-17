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
    wrap.className = 'commercial-panel'
    wrap.dataset.coopPanel = 'true'

    const head = document.createElement('section')
    head.className = 'commercial-hero-card'
    head.innerHTML = `<div>
      <h2>Liên Minh Bạn Bè & Boss Co-op Chiến Tích Cao</h2>
      <small>Mời bạn bè hoặc chiêu mộ Đồng Hành Hỗ Trợ lập tổ đội 2-3 vai trò khác nhau để kích hoạt <strong>Hào Quang Liên Kích (+25% Công · +20% Thủ · +30% Sát Thương Dồn Boss)</strong>!</small>
    </div>`
    const refreshBtn = document.createElement('button')
    refreshBtn.type = 'button'
    refreshBtn.textContent = 'Làm mới phòng Co-op'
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

    // Active Co-op Raid Room Lobby
    const activeRoom = this.rooms.find((r) => r.room_id === this.activeRoomId) ?? null
    if (activeRoom) {
      const roomCard = document.createElement('section')
      roomCard.className = 'commercial-card is-featured'
      roomCard.dataset.activeCoopRoom = activeRoom.room_id

      const hpPct = Math.round((activeRoom.current_hp / Math.max(1, activeRoom.max_hp)) * 100)
      roomCard.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h3>Phòng Co-op [${activeRoom.invite_code}] · ${activeRoom.boss.title}</h3>
        <span class="sanctuary-merit-pill">Chiến Tích Tổ Đội: ${activeRoom.party_merit.toLocaleString('vi-VN')} / ${activeRoom.boss.required_merit.toLocaleString('vi-VN')}</span>
      </div>
      <div class="pity-bar-track"><div class="pity-bar-fill" style="width:${hpPct}%"></div></div>
      <small>HP Boss Chung: ${activeRoom.current_hp.toLocaleString('vi-VN')} / ${activeRoom.max_hp.toLocaleString('vi-VN')} (${hpPct}%) · ${activeRoom.boss.mechanic_badge}</small>
      <div class="synergy-banner ${activeRoom.synergy_aura_active ? '' : 'is-warn'}">${activeRoom.synergy_label}</div>`

      const membersGrid = document.createElement('div')
      membersGrid.className = 'commercial-grid'
      for (const m of activeRoom.members) {
        const mc = document.createElement('div')
        mc.className = 'commercial-card'
        mc.innerHTML = `<strong>${m.display_name}</strong>
          <small>${m.pet_name} · Vai trò: ${m.combat_role.toUpperCase()} · Chiến Tích: ${m.merit.toLocaleString('vi-VN')}</small>
          <small>Sát thương đóng góp: ${m.damage_dealt.toLocaleString('vi-VN')}</small>`
        membersGrid.append(mc)
      }
      roomCard.append(membersGrid)

      const actions = document.createElement('div')
      actions.className = 'material-slot-row'
      if (activeRoom.members.length < 3) {
        const allyBtn = document.createElement('button')
        allyBtn.type = 'button'
        allyBtn.dataset.coopRecruitAlly = activeRoom.room_id
        allyBtn.disabled = busy
        allyBtn.textContent = '+ Chiêu Mộ Đồng Hành Hỗ Trợ (Kích Hào Quang Liên Kích)'
        allyBtn.onclick = () => void this.handlers.onRecruitAlly(activeRoom.room_id)
        actions.append(allyBtn)
      }
      const startBtn = document.createElement('button')
      startBtn.type = 'button'
      startBtn.className = 'btn-primary'
      startBtn.dataset.coopStartBattle = activeRoom.room_id
      startBtn.disabled = busy || activeRoom.defeated
      startBtn.textContent = activeRoom.defeated ? 'Boss Đã Bị Hạ Gục ✓' : 'Xuất Trận Đánh Boss Co-op →'
      startBtn.onclick = () => void this.handlers.onStartCoopBattle(activeRoom.room_id)

      const leaveBtn = document.createElement('button')
      leaveBtn.type = 'button'
      leaveBtn.textContent = 'Quay lại danh sách Boss'
      leaveBtn.onclick = () => {
        this.activeRoomId = null
        this.render(profile, backendMode, busy)
      }
      actions.append(startBtn, leaveBtn)
      roomCard.append(actions)

      // 8x8 Tactical Ping Quick-Comms
      const pingRow = document.createElement('div')
      pingRow.className = 'material-slot-row'
      for (const [label, cell] of [
        ['Ping Ô Băng (H3C3)', 18],
        ['Ping Dồn Ultimate!', 27],
        ['Ping Bật Khiên Chống 1-Hit!', 36],
      ] as [string, number][]) {
        const pb = document.createElement('button')
        pb.type = 'button'
        pb.textContent = `📍 ${label}`
        pb.onclick = () => void this.handlers.onPing(activeRoom.room_id, label, cell)
        pingRow.append(pb)
      }
      roomCard.append(pingRow)
      if (activeRoom.pings.length > 0) {
        const feed = document.createElement('div')
        feed.innerHTML = activeRoom.pings
          .slice(-4)
          .map((p) => `<small style="display:block">📍 <strong>${p.sender}</strong>: ${p.message}${p.cell != null ? ` (Ô #${p.cell})` : ''}</small>`)
          .join('')
        roomCard.append(feed)
      }

      wrap.append(roomCard)
    }

    // Co-op Boss Selection + Join by Invite Code
    const joinRow = document.createElement('div')
    joinRow.className = 'material-slot-row'
    const codeInput = document.createElement('input')
    codeInput.type = 'text'
    codeInput.placeholder = 'Nhập Mã Phòng Co-op của bạn bè...'
    const joinBtn = document.createElement('button')
    joinBtn.type = 'button'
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
      <small>HP Boss: ${boss.max_hp.toLocaleString('vi-VN')} · Thưởng: +${boss.reward_beri} Beri · +${boss.reward_tower_emblems} Ấn Ký · +${boss.reward_friendship_points} Tình Bạn · +${boss.reward_guardian_soul} Hồn Hộ Vệ</small>`
      const createBtn = document.createElement('button')
      createBtn.type = 'button'
      createBtn.className = 'btn-primary'
      createBtn.dataset.coopCreateBoss = boss.id
      createBtn.disabled = busy
      createBtn.textContent = 'Tạo Phòng Co-op Boss →'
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
      giftBtn.textContent = f.gifted_today ? 'Đã tặng hôm nay ✓' : 'Tặng Quà (+100 Điểm Tình Bạn)'
      giftBtn.onclick = () => void this.handlers.onGiftFriend(f.friend_player_id)
      fc.append(giftBtn)
      fGrid.append(fc)
    }
    friendsSec.append(fGrid)
    wrap.append(friendsSec)

    this.host.append(wrap)
  }
}
