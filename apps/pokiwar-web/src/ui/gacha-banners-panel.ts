import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  ELEMENT_LABELS,
  RANK_PROFILES,
  formatRankBadge,
  formatRankShort,
  getPet,
} from '../combat/catalog'
import type { PlayerProfile } from '../progression/adapter'
import type { BannerInfo, BannerPullOutcome, PullHistoryEntry } from '../progression/commercial-types'

export interface GachaBannersPanelHandlers {
  onPull(bannerId: string, count: 1 | 10): Promise<void>
  onSaveWishlist(bannerId: string, petIds: string[]): Promise<void>
  onRedeemSpark(bannerId: string): Promise<void>
  onOpenAcquire(resourceKey: string, deficit: number): void
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
}

export class GachaBannersPanel {
  private banners: BannerInfo[] = []
  private history: PullHistoryEntry[] = []
  private selectedBannerId = 'limited_astral_sovereign'
  private lastPull: BannerPullOutcome | null = null
  private showHistory = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: GachaBannersPanelHandlers,
  ) {}

  setData(banners: BannerInfo[], history: PullHistoryEntry[]): void {
    this.banners = banners
    this.history = history
    if (banners.length > 0 && !banners.some((b) => b.id === this.selectedBannerId)) {
      this.selectedBannerId = banners[0].id
    }
  }

  setLastPull(outcome: BannerPullOutcome | null): void {
    this.lastPull = outcome
  }

  render(profile: PlayerProfile, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'commercial-panel pk-chamber-scroll'
    wrap.dataset.bannersPanel = 'true'

    if (this.banners.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'pve-notice'
      empty.textContent = 'Đang tải danh sách Banner Triệu Hồi Pity...'
      wrap.append(empty)
      this.host.append(wrap)
      return
    }

    // Banner selector strip
    const tabs = document.createElement('div')
    tabs.className = 'pet-subtabs'
    for (const banner of this.banners) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pet-subtab-btn ${banner.id === this.selectedBannerId ? 'is-active' : ''}`
      btn.dataset.bannerTab = banner.id
      btn.textContent = `[${banner.badge}] ${banner.name}`
      btn.onclick = () => {
        this.selectedBannerId = banner.id
        this.render(profile, busy)
      }
      tabs.append(btn)
    }
    wrap.append(tabs)

    const active = this.banners.find((b) => b.id === this.selectedBannerId) ?? this.banners[0]
    const pity = active.pity_state
    const pityPct = Math.min(100, Math.round((pity.pulls_since_ssr / Math.max(1, active.hard_pity)) * 100))

    // Hero Altar Card
    const hero = document.createElement('section')
    hero.className = 'commercial-hero-card rank-frame'
    hero.dataset.rank = active.featured_pet_rank

    const artWrap = document.createElement('div')
    artWrap.style.display = 'flex'
    artWrap.style.alignItems = 'center'
    artWrap.style.gap = '16px'
    const art = this.handlers.resolvePetAssets?.(active.featured_pet_id)
    const imgUrl = art?.spriteUrl ?? art?.portraitUrl
    if (imgUrl) {
      const circle = document.createElement('div')
      circle.className = 'pk-summon-circle'
      const img = document.createElement('img')
      img.src = imgUrl
      img.alt = active.featured_pet_name
      img.style.width = '132px'
      img.style.height = '132px'
      img.style.objectFit = 'contain'
      img.style.position = 'relative'
      img.style.zIndex = '2'
      img.className = 'hero-sanctuary-art'
      img.onerror = () => {
        img.hidden = true
      }
      circle.append(img)
      artWrap.append(circle)
    }

    const info = document.createElement('div')
    info.style.maxWidth = '540px'
    const h2 = document.createElement('h2')
    h2.textContent = `${active.name} · ${active.featured_pet_name}`
    const badges = document.createElement('div')
    badges.className = 'material-slot-row'
    const b1 = document.createElement('span')
    b1.className = 'rank-badge'
    b1.dataset.rank = active.featured_pet_rank
    b1.textContent = active.exclusive_featured
      ? `★ ĐỘC QUYỀN ${formatRankBadge(active.featured_pet_rank)} · Dạng ${active.featured_pet_form}`
      : `★ Chủ Lực ${formatRankShort(active.featured_pet_rank)} · Dạng ${active.featured_pet_form} · ${ELEMENT_LABELS[active.featured_pet_element]}`
    badges.append(b1)
    if (active.has_50_50_guarantee) {
      const gPill = document.createElement('span')
      gPill.className = 'archetype-badge'
      gPill.textContent = pity.guaranteed_featured
        ? 'BẢO HIỂM 100% ĐÃ KÍCH HOẠT (Lần SSR tới chắc chắn trúng Pet Độc Quyền!)'
        : 'Luật 50/50 + Bảo Hiểm Kế Thừa (Lệch 1 lần → Lần sau 100% trúng)'
      badges.append(gPill)
    }
    const sub = document.createElement('p')
    sub.textContent = active.subtitle

    // Soft/Hard Pity progress bar
    const pityBox = document.createElement('div')
    pityBox.style.marginTop = '8px'
    const pityHead = document.createElement('div')
    pityHead.style.display = 'flex'
    pityHead.style.justifyContent = 'space-between'
    pityHead.style.fontSize = '0.82rem'
    pityHead.innerHTML = `<span>Bộ đếm Pity: <strong>${pity.pulls_since_ssr} / ${active.hard_pity}</strong> (Soft Pity từ lượt ${active.soft_pity_start})</span>
      <span>Tỷ lệ SSR hiện tại: <strong>${(active.current_ssr_rate_pm / 10).toFixed(1)}%</strong></span>`
    const track = document.createElement('div')
    track.className = 'pity-bar-track'
    const fill = document.createElement('div')
    fill.className = 'pity-bar-fill'
    fill.style.width = `${pityPct}%`
    track.append(fill)
    pityBox.append(pityHead, track)

    info.append(h2, badges, sub, pityBox)
    artWrap.append(info)
    hero.append(artWrap)

    // Action Pull Box
    const pullBox = document.createElement('div')
    pullBox.style.display = 'flex'
    pullBox.style.flexDirection = 'column'
    pullBox.style.gap = '8px'
    pullBox.style.minWidth = '250px'

    const balance = document.createElement('small')
    balance.textContent =
      active.currency === 'friendship_points'
        ? `Điểm Tình Bạn: ${(profile.friendship_points ?? 0).toLocaleString('vi-VN')} (Cần ${active.friendship_cost}/lượt)`
        : `Vé Tinh Tú: ${profile.astral_tickets ?? 0} · Beri: ${profile.beri.toLocaleString('vi-VN')} (1 Vé hoặc ${active.beri_fallback_cost} Beri/lượt)`

    const pull1 = document.createElement('button')
    pull1.type = 'button'
    pull1.className = 'btn-primary'
    pull1.dataset.bannerPull = `${active.id}:1`
    pull1.disabled = busy
    pull1.textContent = 'Triệu Hồi ×1'
    pull1.onclick = () => void this.handlers.onPull(active.id, 1)

    const pull10 = document.createElement('button')
    pull10.type = 'button'
    pull10.className = 'btn-primary'
    pull10.dataset.bannerPull = `${active.id}:10`
    pull10.disabled = busy
    pull10.textContent = 'Triệu Hồi ×10 (Chắc chắn ≥ 1 Pet S+)'
    pull10.onclick = () => void this.handlers.onPull(active.id, 10)

    const buyTickets = document.createElement('button')
    buyTickets.type = 'button'
    buyTickets.textContent = '+ Mua thêm Vé Tinh Tú'
    buyTickets.onclick = () => this.handlers.onOpenAcquire('astral_tickets', 5)

    pullBox.append(balance, pull1, pull10)
    if (active.currency !== 'friendship_points') pullBox.append(buyTickets)

    if (active.spark_cost > 0) {
      const sparkBtn = document.createElement('button')
      sparkBtn.type = 'button'
      sparkBtn.dataset.bannerSpark = active.id
      sparkBtn.disabled = busy || pity.spark_tokens < active.spark_cost
      sparkBtn.textContent = `Đổi Spark (${pity.spark_tokens}/${active.spark_cost}) → ${active.featured_pet_name}`
      sparkBtn.onclick = () => void this.handlers.onRedeemSpark(active.id)
      pullBox.append(sparkBtn)
    }

    const histBtn = document.createElement('button')
    histBtn.type = 'button'
    histBtn.textContent = this.showHistory
      ? 'Ẩn Lịch Sử Quay'
      : `Xem Lịch Sử Quay (${this.history.length})`
    histBtn.onclick = () => {
      this.showHistory = !this.showHistory
      this.render(profile, busy)
    }
    pullBox.append(histBtn)

    hero.append(pullBox)
    wrap.append(hero)

    // Wishlist Selector (Standard Banner)
    if (active.supports_wishlist) {
      const wishCard = document.createElement('section')
      wishCard.className = 'commercial-card'
      const curWish = new Set(pity.wishlist_pet_ids)
      wishCard.innerHTML = `<strong>Danh Sách Tâm Nguyện (Đã chọn ${curWish.size}/3 Pet Bậc Cao Dạng 1 · Tăng 75% tỷ lệ nổ khi ra SSR)</strong>`
      const wishGrid = document.createElement('div')
      wishGrid.className = 'material-slot-row'
      const wishlistCandidates = [...CATALOG_PETS]
        .filter((p) => p.form === 1)
        .sort((a, b) => RANK_PROFILES[b.rank].order - RANK_PROFILES[a.rank].order || a.id.localeCompare(b.id))
        .slice(0, 12)
      for (const p of wishlistCandidates) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.dataset.rank = p.rank
        chip.className = `pet-subtab-btn ${curWish.has(p.id) ? 'is-active' : ''}`
        chip.textContent = `${curWish.has(p.id) ? '★ ' : ''}[${formatRankShort(p.rank)}] ${p.name}`
        chip.onclick = () => {
          const next = new Set(curWish)
          if (next.has(p.id)) next.delete(p.id)
          else if (next.size < 3) next.add(p.id)
          void this.handlers.onSaveWishlist(active.id, [...next])
        }
        wishGrid.append(chip)
      }
      wishCard.append(wishGrid)
      wrap.append(wishCard)
    }

    // Last Pull Reveal Grid
    if (this.lastPull) {
      const reveal = document.createElement('section')
      reveal.className = 'commercial-card is-featured'
      reveal.dataset.bannerPullResult = 'true'
      reveal.innerHTML = `<strong>Kết Quả Triệu Hồi ×${this.lastPull.count} (+${this.lastPull.spark_tokens_gained} Điểm Spark)</strong>`
      const grid = document.createElement('div')
      grid.className = 'pull-reveal-grid'
      for (const item of this.lastPull.items) {
        const card = document.createElement('div')
        card.className = `pull-reveal-card rank-frame rank-${item.rank}`
        card.dataset.rank = item.rank
        card.dataset.form = String(item.form)
        const pet = getPet(item.pet_id)
        const pArt = this.handlers.resolvePetAssets?.(pet.id)
        const src = pArt?.spriteUrl ?? pArt?.portraitUrl
        card.innerHTML = `${src ? `<img src="${src}" alt="" style="width:68px;height:68px;object-fit:contain">` : ''}
          <div><strong>${item.pet_name}</strong></div>
          <span class="rank-badge" data-rank="${item.rank}">${formatRankShort(item.rank)} · Dạng ${item.form}</span>
          <small>${ELEMENT_LABELS[item.element]}${item.was_featured ? ' · ★ ĐỘC QUYỀN' : ''}${item.was_pity ? ' · PITY' : ''}</small>
          <div><small>${item.grant.kind === 'unlocked_new' ? 'MỞ KHÓA MỚI!' : `Trùng → +${item.grant.shards_awarded} Mảnh`}</small></div>`
        grid.append(card)
      }
      reveal.append(grid)
      wrap.append(reveal)
    }

    // Pull History Drawer
    if (this.showHistory) {
      const hist = document.createElement('section')
      hist.className = 'commercial-card'
      hist.innerHTML = `<strong>Lịch Sử 50 Lượt Triệu Hồi Gần Nhất</strong>`
      if (this.history.length === 0) {
        hist.innerHTML += '<small>Chưa có lịch sử triệu hồi.</small>'
      } else {
        const ul = document.createElement('ul')
        ul.style.listStyle = 'none'
        ul.style.padding = '0'
        ul.style.display = 'grid'
        ul.style.gap = '4px'
        for (const row of this.history.slice(0, 20)) {
          const li = document.createElement('li')
          li.style.fontSize = '0.8rem'
          li.textContent = `#${row.pull_index} [${row.banner_id}] ${row.pet_name} (${formatRankShort(row.rank)} · Dạng ${row.form})${row.was_featured ? ' ★ Featured' : ''}${row.was_pity ? ' · Pity' : ''}${row.converted_shards ? ` → +${row.converted_shards} Mảnh` : ''}`
          ul.append(li)
        }
        hist.append(ul)
      }
      wrap.append(hist)
    }

    this.host.append(wrap)
  }
}
