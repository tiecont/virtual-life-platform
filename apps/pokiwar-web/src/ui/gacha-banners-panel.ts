import type { AssetManifestResolver, ResolvedPetAssets } from '../assets/manifest-resolver'
import { shouldFlipPetArt } from '../combat/bespoke-registry'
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
import { mountLivePetStage } from './live-pet-stage'

export interface GachaBannersPanelHandlers {
  onPull(bannerId: string, count: 1 | 10): Promise<void>
  onSaveWishlist(bannerId: string, petIds: string[]): Promise<void>
  onRedeemSpark(bannerId: string): Promise<void>
  onOpenAcquire(resourceKey: string, deficit: number): void
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
  assetResolver?: AssetManifestResolver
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
      empty.className = 'pk-room-window'
      empty.style.padding = '28px'
      empty.style.textAlign = 'center'
      empty.textContent = 'Đang triệu hồi Tinh Tú...'
      inner.append(empty)
      wrap.append(inner)
      this.host.append(wrap)
      return
    }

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

    // Radiant Celestial Astrolabe Summon Altar
    const hero = document.createElement('section')
    hero.className = 'pk-room-window pk-astrolabe-altar'
    hero.dataset.rank = active.featured_pet_rank

    const artStage = document.createElement('div')
    artStage.className = 'pk-astrolabe-stage'
    const ringOuter = document.createElement('div')
    ringOuter.className = 'pk-astrolabe-ring'
    artStage.append(ringOuter)

    const art = this.handlers.resolvePetAssets?.(active.featured_pet_id)
    const imgUrl = art?.spriteUrl ?? art?.portraitUrl
    if (this.handlers.assetResolver) {
      mountLivePetStage(artStage, {
        slot: 'sanctuary',
        petId: active.featured_pet_id,
        assetResolver: this.handlers.assetResolver,
        size: 204,
        facing: 'right',
        fallbackImgUrl: imgUrl,
        alt: active.featured_pet_name,
        interactive: true,
      })
    } else if (imgUrl) {
      const img = document.createElement('img')
      img.src = imgUrl
      img.alt = active.featured_pet_name
      const featPet = getPet(active.featured_pet_id)
      if (shouldFlipPetArt(active.featured_pet_id, 'right', featPet.native_facing)) {
        img.className = 'is-flipped'
      }
      img.onerror = () => img.remove()
      artStage.append(img)
    }

    const info = document.createElement('div')
    info.className = 'pk-astrolabe-info'

    const h2 = document.createElement('h2')
    h2.className = 'pk-astrolabe-title'
    h2.textContent = active.featured_pet_name

    const badgeRow = document.createElement('div')
    badgeRow.className = 'pk-loot-chips'
    const rankTag = document.createElement('span')
    rankTag.className = 'rank-badge'
    rankTag.dataset.rank = active.featured_pet_rank
    rankTag.textContent = `${formatRankBadge(active.featured_pet_rank)} · ${ELEMENT_LABELS[active.featured_pet_element]}`
    badgeRow.append(rankTag)

    if (active.has_50_50_guarantee && pity.guaranteed_featured) {
      const gPill = document.createElement('span')
      gPill.className = 'pk-capture-pill'
      gPill.textContent = '★ Bảo hiểm 100%'
      badgeRow.append(gPill)
    }

    const pityWrap = document.createElement('div')
    pityWrap.className = 'pk-spire-merit-gauge'
    const pityRow = document.createElement('div')
    pityRow.className = 'pk-spire-merit-row'
    const pLeft = document.createElement('span')
    pLeft.textContent = `Bảo hiểm S+ · ${pity.pulls_since_ssr}/${active.hard_pity}`
    const pRight = document.createElement('strong')
    pRight.textContent = `${(active.current_ssr_rate_pm / 10).toFixed(1)}%`
    pityRow.append(pLeft, pRight)
    const track = document.createElement('div')
    track.className = 'pity-bar-track'
    const fill = document.createElement('div')
    fill.className = 'pity-bar-fill'
    fill.style.width = `${pityPct}%`
    track.append(fill)
    pityWrap.append(pityRow, track)

    const pullRow = document.createElement('div')
    pullRow.className = 'pk-astrolabe-ctas'

    const pull10 = document.createElement('button')
    pull10.type = 'button'
    pull10.className = 'pk-btn-gold'
    pull10.dataset.bannerPull = `${active.id}:10`
    pull10.disabled = busy
    pull10.textContent = 'Triệu Hồi ×10'
    pull10.onclick = () => void this.handlers.onPull(active.id, 10)

    const pull1 = document.createElement('button')
    pull1.type = 'button'
    pull1.className = 'pk-btn-cyan'
    pull1.dataset.bannerPull = `${active.id}:1`
    pull1.disabled = busy
    pull1.textContent = '×1'
    pull1.onclick = () => void this.handlers.onPull(active.id, 1)

    pullRow.append(pull10, pull1)

    const utilRow = document.createElement('div')
    utilRow.className = 'pk-loot-chips'
    const balChip = document.createElement('span')
    balChip.className = 'pk-loot-chip'
    balChip.textContent =
      active.currency === 'friendship_points'
        ? `♥ ${(profile.friendship_points ?? 0).toLocaleString('vi-VN')} Bạn Bè`
        : `🎟 ${profile.astral_tickets ?? 0} Vé Tinh Tú`
    utilRow.append(balChip)

    if (active.currency !== 'friendship_points') {
      const buyTickets = document.createElement('button')
      buyTickets.type = 'button'
      buyTickets.className = 'pk-btn-soft'
      buyTickets.textContent = '+ Vé'
      buyTickets.onclick = () => this.handlers.onOpenAcquire('astral_tickets', 5)
      utilRow.append(buyTickets)
    }

    if (active.spark_cost > 0) {
      const sparkBtn = document.createElement('button')
      sparkBtn.type = 'button'
      sparkBtn.className = 'pk-btn-soft'
      sparkBtn.dataset.bannerSpark = active.id
      sparkBtn.disabled = busy || pity.spark_tokens < active.spark_cost
      sparkBtn.textContent = `✦ Spark ${pity.spark_tokens}/${active.spark_cost}`
      sparkBtn.onclick = () => void this.handlers.onRedeemSpark(active.id)
      utilRow.append(sparkBtn)
    }

    const histBtn = document.createElement('button')
    histBtn.type = 'button'
    histBtn.className = 'pk-btn-soft'
    histBtn.textContent = this.showHistory ? 'Ẩn' : `Lịch sử (${this.history.length})`
    histBtn.onclick = () => {
      this.showHistory = !this.showHistory
      this.render(profile, busy)
    }
    utilRow.append(histBtn)

    info.append(h2, badgeRow, pityWrap, pullRow, utilRow)
    hero.append(artStage, info)
    inner.append(hero)

    // Visual Portrait-Chip Wishlist (Standard Banner)
    if (active.supports_wishlist) {
      const wishCard = document.createElement('section')
      wishCard.className = 'pk-room-window pk-wishlist-bar'
      const curWish = new Set(pity.wishlist_pet_ids)
      const wTitle = document.createElement('strong')
      wTitle.className = 'pk-room-title'
      wTitle.textContent = `★ Tâm Nguyện (${curWish.size}/3)`
      const wishGrid = document.createElement('div')
      wishGrid.className = 'pk-wishlist-chips'
      const wishlistCandidates = [...CATALOG_PETS]
        .filter((p) => p.form === 1)
        .sort((a, b) => RANK_PROFILES[b.rank].order - RANK_PROFILES[a.rank].order || a.id.localeCompare(b.id))
        .slice(0, 10)
      for (const p of wishlistCandidates) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.dataset.rank = p.rank
        chip.className = `pk-wish-chip ${curWish.has(p.id) ? 'is-selected' : ''}`
        const wArt = this.handlers.resolvePetAssets?.(p.id)
        const wImg = wArt?.portraitUrl ?? wArt?.spriteUrl
        if (wImg) {
          const im = document.createElement('img')
          im.src = wImg
          im.alt = p.name
          im.onerror = () => im.remove()
          chip.append(im)
        }
        const sp = document.createElement('span')
        sp.textContent = `${p.name} (${formatRankShort(p.rank)})`
        chip.append(sp)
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

    if (this.lastPull) {
      const reveal = document.createElement('section')
      reveal.className = 'pk-room-window pk-summon-reveal-box'
      reveal.dataset.bannerPullResult = 'true'
      const rHead = document.createElement('div')
      rHead.className = 'pk-room-header'
      const rTitle = document.createElement('strong')
      rTitle.className = 'pk-room-title'
      rTitle.textContent = `✦ Kết Quả Triệu Hồi ×${this.lastPull.count}`
      rHead.append(rTitle)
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
          item.grant.kind === 'unlocked_new' ? '★ Mới' : `+${item.grant.shards_awarded} Mảnh`
        card.append(nm, sm, gr)
        grid.append(card)
      }
      reveal.append(rHead, grid)
      inner.append(reveal)
    }

    if (this.showHistory) {
      const hist = document.createElement('section')
      hist.className = 'pk-room-window pk-orb-ticker'
      const ul = document.createElement('ul')
      ul.className = 'orb-log'
      for (const row of this.history.slice(0, 8)) {
        const li = document.createElement('li')
        li.textContent = `#${row.pull_index} · ${row.pet_name} (${formatRankShort(row.rank)} · D${row.form})${row.converted_shards ? ` → +${row.converted_shards} Mảnh` : ''}`
        ul.append(li)
      }
      hist.append(ul)
      inner.append(hist)
    }

    wrap.append(inner)
    this.host.append(wrap)
  }
}
