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

function cleanBannerName(name: string): string {
  return name
    .replace(/\bMETAL\b/gi, 'Hệ Kim')
    .replace(/\bWOOD\b/gi, 'Hệ Mộc')
    .replace(/\bWATER\b/gi, 'Hệ Thủy')
    .replace(/\bFIRE\b/gi, 'Hệ Hỏa')
    .replace(/\bEARTH\b/gi, 'Hệ Thổ')
    .replace(/\[[^\]]+\]\s*/g, '')
    .trim()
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
    wrap.className = 'pk-chamber-body'
    wrap.dataset.bannersPanel = 'true'

    const inner = document.createElement('div')
    inner.className = 'pk-chamber-inner'

    if (this.banners.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'pk-glass'
      empty.style.padding = '20px'
      empty.style.textAlign = 'center'
      empty.textContent = 'Đang tải danh sách Triệu Hồi Tinh Tú...'
      inner.append(empty)
      wrap.append(inner)
      this.host.append(wrap)
      return
    }

    // Clean Banner Selector Pills (zero [LIMITED] / [LUÂN PHIÊN] Hệ METAL debug brackets!)
    const tabs = document.createElement('div')
    tabs.className = 'pk-seg-tabs'
    tabs.style.alignSelf = 'center'
    for (const banner of this.banners) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = banner.id === this.selectedBannerId ? 'is-active' : ''
      btn.dataset.bannerTab = banner.id
      btn.textContent = cleanBannerName(banner.name)
      btn.onclick = () => {
        this.selectedBannerId = banner.id
        this.render(profile, busy)
      }
      tabs.append(btn)
    }
    inner.append(tabs)

    const active = this.banners.find((b) => b.id === this.selectedBannerId) ?? this.banners[0]
    const pity = active.pity_state
    const pityPct = Math.min(100, Math.round((pity.pulls_since_ssr / Math.max(1, active.hard_pity)) * 100))

    // Airy Floating-Glass Hero Summon Showcase
    const hero = document.createElement('section')
    hero.className = 'pk-glass pk-banner-hero'
    hero.dataset.rank = active.featured_pet_rank

    const artStage = document.createElement('div')
    artStage.className = 'pk-banner-art'
    const art = this.handlers.resolvePetAssets?.(active.featured_pet_id)
    const imgUrl = art?.spriteUrl ?? art?.portraitUrl
    if (imgUrl) {
      const img = document.createElement('img')
      img.src = imgUrl
      img.alt = active.featured_pet_name
      img.onerror = () => img.remove()
      artStage.append(img)
    }

    const info = document.createElement('div')
    info.style.display = 'grid'
    info.style.gap = '10px'

    const h2 = document.createElement('h2')
    h2.style.margin = '0'
    h2.style.font = '800 24px/1.15 Georgia, serif'
    h2.style.color = '#fff6e4'
    h2.textContent = `${active.featured_pet_name} · ${cleanBannerName(active.name)}`

    const badgeRow = document.createElement('div')
    badgeRow.className = 'pk-cost-row'
    const rankTag = document.createElement('span')
    rankTag.className = 'rank-badge'
    rankTag.dataset.rank = active.featured_pet_rank
    rankTag.textContent = `${formatRankBadge(active.featured_pet_rank)} · ${ELEMENT_LABELS[active.featured_pet_element]}`
    badgeRow.append(rankTag)

    if (active.has_50_50_guarantee && pity.guaranteed_featured) {
      const gPill = document.createElement('span')
      gPill.className = 'pk-capture-pill'
      gPill.textContent = 'Bảo hiểm 100% lần S+ kế tiếp'
      badgeRow.append(gPill)
    }

    const pityWrap = document.createElement('div')
    pityWrap.style.display = 'grid'
    pityWrap.style.gap = '6px'
    const pityRow = document.createElement('div')
    pityRow.style.display = 'flex'
    pityRow.style.justifyContent = 'space-between'
    pityRow.style.fontSize = '12px'
    pityRow.style.color = '#c7daf4'
    const pLeft = document.createElement('span')
    pLeft.textContent = `Bảo hiểm S+: ${pity.pulls_since_ssr} / ${active.hard_pity}`
    const pRight = document.createElement('span')
    pRight.textContent = `Tỷ lệ hiện tại ${(active.current_ssr_rate_pm / 10).toFixed(1)}%`
    pityRow.append(pLeft, pRight)

    const track = document.createElement('div')
    track.className = 'pity-bar-track'
    const fill = document.createElement('div')
    fill.className = 'pity-bar-fill'
    fill.style.width = `${pityPct}%`
    track.append(fill)
    pityWrap.append(pityRow, track)

    info.append(h2, badgeRow, pityWrap)

    const pullCol = document.createElement('div')
    pullCol.style.display = 'grid'
    pullCol.style.gap = '8px'

    const balance = document.createElement('small')
    balance.style.color = '#b7cde8'
    balance.style.textAlign = 'center'
    balance.textContent =
      active.currency === 'friendship_points'
        ? `Điểm Bạn Bè: ${(profile.friendship_points ?? 0).toLocaleString('vi-VN')}`
        : `Vé Tinh Tú: ${profile.astral_tickets ?? 0} · Beri: ${profile.beri.toLocaleString('vi-VN')}`

    const pull10 = document.createElement('button')
    pull10.type = 'button'
    pull10.className = 'pk-btn-gold'
    pull10.style.padding = '11px 14px'
    pull10.dataset.bannerPull = `${active.id}:10`
    pull10.disabled = busy
    pull10.textContent = 'Triệu Hồi ×10'
    pull10.onclick = () => void this.handlers.onPull(active.id, 10)

    const pull1 = document.createElement('button')
    pull1.type = 'button'
    pull1.className = 'pk-btn-soft'
    pull1.style.padding = '9px 14px'
    pull1.dataset.bannerPull = `${active.id}:1`
    pull1.disabled = busy
    pull1.textContent = 'Triệu Hồi ×1'
    pull1.onclick = () => void this.handlers.onPull(active.id, 1)

    pullCol.append(balance, pull10, pull1)

    if (active.currency !== 'friendship_points') {
      const buyTickets = document.createElement('button')
      buyTickets.type = 'button'
      buyTickets.className = 'pk-btn-soft'
      buyTickets.style.padding = '7px 10px'
      buyTickets.style.fontSize = '11.5px'
      buyTickets.textContent = '+ Đổi Thêm Vé'
      buyTickets.onclick = () => this.handlers.onOpenAcquire('astral_tickets', 5)
      pullCol.append(buyTickets)
    }

    if (active.spark_cost > 0) {
      const sparkBtn = document.createElement('button')
      sparkBtn.type = 'button'
      sparkBtn.className = 'pk-btn-soft'
      sparkBtn.style.padding = '7px 10px'
      sparkBtn.style.fontSize = '11.5px'
      sparkBtn.dataset.bannerSpark = active.id
      sparkBtn.disabled = busy || pity.spark_tokens < active.spark_cost
      sparkBtn.textContent = `Đổi ${active.featured_pet_name} (${pity.spark_tokens}/${active.spark_cost})`
      sparkBtn.onclick = () => void this.handlers.onRedeemSpark(active.id)
      pullCol.append(sparkBtn)
    }

    const histBtn = document.createElement('button')
    histBtn.type = 'button'
    histBtn.className = 'pk-btn-soft'
    histBtn.style.padding = '6px 10px'
    histBtn.style.fontSize = '11px'
    histBtn.textContent = this.showHistory ? 'Ẩn Lịch Sử' : `Lịch Sử (${this.history.length})`
    histBtn.onclick = () => {
      this.showHistory = !this.showHistory
      this.render(profile, busy)
    }
    pullCol.append(histBtn)

    hero.append(artStage, info, pullCol)
    inner.append(hero)

    // Wishlist Selector (Standard Banner)
    if (active.supports_wishlist) {
      const wishCard = document.createElement('section')
      wishCard.className = 'pk-glass'
      wishCard.style.padding = '14px 18px'
      wishCard.style.display = 'grid'
      wishCard.style.gap = '10px'
      const curWish = new Set(pity.wishlist_pet_ids)
      const wTitle = document.createElement('strong')
      wTitle.style.color = '#ffd986'
      wTitle.style.fontSize = '12.5px'
      wTitle.textContent = `Tâm Nguyện (${curWish.size}/3 Linh Thú ưu tiên)`
      const wishGrid = document.createElement('div')
      wishGrid.className = 'pk-cost-row'
      const wishlistCandidates = [...CATALOG_PETS]
        .filter((p) => p.form === 1)
        .sort((a, b) => RANK_PROFILES[b.rank].order - RANK_PROFILES[a.rank].order || a.id.localeCompare(b.id))
        .slice(0, 12)
      for (const p of wishlistCandidates) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.dataset.rank = p.rank
        chip.className = curWish.has(p.id) ? 'pk-btn-gold' : 'pk-btn-soft'
        chip.style.padding = '5px 10px'
        chip.style.fontSize = '11.5px'
        chip.textContent = `${curWish.has(p.id) ? '★ ' : ''}${p.name} (${formatRankShort(p.rank)})`
        chip.onclick = () => {
          const next = new Set(curWish)
          if (next.has(p.id)) next.delete(p.id)
          else if (next.size < 3) next.add(p.id)
          void this.handlers.onSaveWishlist(active.id, [...next])
        }
        wishGrid.append(chip)
      }
      wishCard.append(wTitle, wishGrid)
      inner.append(wishCard)
    }

    // Last Pull Reveal Grid
    if (this.lastPull) {
      const reveal = document.createElement('section')
      reveal.className = 'pk-glass'
      reveal.style.padding = '16px 20px'
      reveal.dataset.bannerPullResult = 'true'
      const rTitle = document.createElement('strong')
      rTitle.style.color = '#ffd986'
      rTitle.style.display = 'block'
      rTitle.style.marginBottom = '10px'
      rTitle.textContent = `Kết Quả Triệu Hồi ×${this.lastPull.count}`
      const grid = document.createElement('div')
      grid.className = 'pull-reveal-grid'
      for (const item of this.lastPull.items) {
        const card = document.createElement('div')
        card.className = `pk-codex-tile ${item.grant.kind === 'unlocked_new' ? 'is-owned' : ''}`
        card.dataset.rank = item.rank
        card.dataset.form = String(item.form)
        const pet = getPet(item.pet_id)
        const pArt = this.handlers.resolvePetAssets?.(pet.id)
        const src = pArt?.spriteUrl ?? pArt?.portraitUrl
        if (src) {
          const im = document.createElement('img')
          im.src = src
          im.alt = item.pet_name
          im.onerror = () => im.remove()
          card.append(im)
        }
        const nm = document.createElement('strong')
        nm.textContent = item.pet_name
        const sm = document.createElement('small')
        sm.textContent = `${formatRankShort(item.rank)} · ${ELEMENT_LABELS[item.element]}`
        const gr = document.createElement('small')
        gr.style.color = item.grant.kind === 'unlocked_new' ? '#62efb2' : '#ffd986'
        gr.textContent =
          item.grant.kind === 'unlocked_new' ? 'Mới' : `+${item.grant.shards_awarded} Mảnh`
        card.append(nm, sm, gr)
        grid.append(card)
      }
      reveal.append(rTitle, grid)
      inner.append(reveal)
    }

    // Pull History Drawer
    if (this.showHistory) {
      const hist = document.createElement('section')
      hist.className = 'pk-glass'
      hist.style.padding = '14px 18px'
      const ht = document.createElement('strong')
      ht.style.color = '#ffd986'
      ht.style.fontSize = '12.5px'
      ht.textContent = 'Lịch Sử Triệu Hồi Gần Nhất'
      hist.append(ht)
      if (this.history.length === 0) {
        const emptyH = document.createElement('small')
        emptyH.style.display = 'block'
        emptyH.style.marginTop = '6px'
        emptyH.textContent = 'Chưa có lịch sử triệu hồi.'
        hist.append(emptyH)
      } else {
        const ul = document.createElement('ul')
        ul.style.listStyle = 'none'
        ul.style.padding = '0'
        ul.style.margin = '8px 0 0'
        ul.style.display = 'grid'
        ul.style.gap = '4px'
        for (const row of this.history.slice(0, 15)) {
          const li = document.createElement('li')
          li.style.fontSize = '12px'
          li.style.color = '#d2e2f8'
          li.textContent = `#${row.pull_index} · ${row.pet_name} (${formatRankShort(row.rank)} · Dạng ${row.form})${row.converted_shards ? ` → +${row.converted_shards} Mảnh` : ''}`
          ul.append(li)
        }
        hist.append(ul)
      }
      inner.append(hist)
    }

    wrap.append(inner)
    this.host.append(wrap)
  }
}
