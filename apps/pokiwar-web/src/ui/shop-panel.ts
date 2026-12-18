import type { PlayerProfile } from '../progression/adapter'
import type { ShopCurrency, ShopItemView, ShopTab, SynthesizeRecipe } from '../progression/commercial-types'

const TAB_LABELS: { id: ShopTab; label: string; glyph: string }[] = [
  { id: 'beri_general', label: 'Tạp Hóa', glyph: '💰' },
  { id: 'arena_medal', label: 'Lôi Đài', glyph: '⚔' },
  { id: 'tower_emblem', label: 'Tháp Cổ', glyph: '💠' },
  { id: 'spark_exchange', label: 'Tinh Hoa', glyph: '✦' },
  { id: 'friendship_shop', label: 'Tình Bạn', glyph: '♥' },
]

const CURRENCY_SHORT: Record<ShopCurrency, string> = {
  beri: 'Vàng',
  arena_medals: 'Huy Hiệu',
  tower_emblems: 'Ấn Ký',
  spark_tokens: 'Spark',
  friendship_points: 'Tình Bạn',
}

function resolveItemSvg(idOrName: string): string {
  const s = idOrName.toLowerCase()
  if (s.includes('ticket') || s.includes('vé')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><defs><linearGradient id="itT" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff4b8"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient></defs><rect x="8" y="16" width="48" height="32" rx="7" fill="url(#itT)" stroke="#ffffff" stroke-width="2"/><path d="M32 22 L35 30 L43 32 L35 34 L32 42 L29 34 L21 32 L29 30 Z" fill="#fffbeb"/></svg>`
  }
  if (s.includes('fire') || s.includes('hỏa')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><polygon points="32,8 52,28 42,54 22,54 12,28" fill="#ff5a36" stroke="#ffe0a3" stroke-width="2.2"/><polygon points="32,16 44,30 37,46 27,46 20,30" fill="#ffb347"/></svg>`
  }
  if (s.includes('water') || s.includes('thủy')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><path d="M32 8 C46 26 52 38 48 48 C44 56 20 56 16 48 C12 38 18 26 32 8 Z" fill="#29b6f6" stroke="#d8f8ff" stroke-width="2.2"/><ellipse cx="26" cy="34" rx="5" ry="9" fill="rgba(255,255,255,0.45)"/></svg>`
  }
  if (s.includes('wood') || s.includes('mộc')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><polygon points="32,8 50,24 46,52 18,52 14,24" fill="#22c55e" stroke="#d9ffe2" stroke-width="2.2"/><polygon points="32,16 42,28 38,44 26,44 22,28" fill="#86efac"/></svg>`
  }
  if (s.includes('metal') || s.includes('kim')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><polygon points="32,8 52,22 46,52 18,52 12,22" fill="#cbd5e1" stroke="#ffffff" stroke-width="2.2"/><polygon points="32,16 44,26 38,44 26,44 20,26" fill="#fef08a"/></svg>`
  }
  if (s.includes('earth') || s.includes('thổ')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><polygon points="22,10 42,10 54,32 42,54 22,54 10,32" fill="#d97706" stroke="#fde68a" stroke-width="2.2"/><polygon points="26,18 38,18 46,32 38,46 26,46 18,32" fill="#fbbf24"/></svg>`
  }
  if (s.includes('soul') || s.includes('hồn')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><circle cx="32" cy="32" r="20" fill="#a855f7" stroke="#f5d0fe" stroke-width="2.4"/><path d="M32 16 L38 28 L50 32 L38 36 L32 48 L26 36 L14 32 L26 28 Z" fill="#ffffff"/></svg>`
  }
  if (s.includes('exp') || s.includes('book') || s.includes('sách')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><rect x="14" y="10" width="36" height="44" rx="5" fill="#2563eb" stroke="#93c5fd" stroke-width="2.2"/><rect x="20" y="16" width="24" height="6" rx="2" fill="#fde047"/><rect x="20" y="28" width="18" height="4" rx="2" fill="#bfdbfe"/></svg>`
  }
  if (s.includes('shard') || s.includes('mảnh') || s.includes('orb') || s.includes('cầu')) {
    return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><circle cx="32" cy="32" r="21" fill="#06b6d4" stroke="#cffafe" stroke-width="2.4"/><ellipse cx="25" cy="24" rx="7" ry="4" transform="rotate(-28 25 24)" fill="rgba(255,255,255,0.65)"/></svg>`
  }
  return `<svg viewBox="0 0 64 64" class="pk-item-svg" aria-hidden="true"><polygon points="32,8 52,32 32,56 12,32" fill="#38bdf8" stroke="#e0f2fe" stroke-width="2.4"/><polygon points="32,18 42,32 32,46 22,32" fill="#ffffff"/></svg>`
}

export interface ShopPanelHandlers {
  onBuy(itemId: string, quantity: number): Promise<void>
  onSynthesize(recipeId: string, quantity: number): Promise<void>
}

export class ShopPanel {
  private items: ShopItemView[] = []
  private recipes: SynthesizeRecipe[] = []
  private activeTab: ShopTab = 'beri_general'

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: ShopPanelHandlers,
  ) {}

  setData(items: ShopItemView[], recipes: SynthesizeRecipe[]): void {
    this.items = items
    this.recipes = recipes
  }

  render(profile: PlayerProfile, busy: boolean): void {
    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pk-shop-stage pk-chamber-scroll'
    wrap.dataset.shopPanel = 'true'

    const totalSpark = Object.values(profile.banner_pity ?? {}).reduce(
      (acc, p) => acc + (p.spark_tokens ?? 0),
      0,
    )

    // 1. Sleek Top Currency Ribbon + Shop Category Tabs
    const topBar = document.createElement('div')
    topBar.className = 'pk-spire-topbar'

    const tabs = document.createElement('div')
    tabs.className = 'pk-seg-tabs'
    for (const tab of TAB_LABELS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = this.activeTab === tab.id ? 'is-active' : ''
      btn.dataset.shopTab = tab.id
      btn.textContent = `${tab.glyph} ${tab.label}`
      btn.onclick = () => {
        this.activeTab = tab.id
        this.render(profile, busy)
      }
      tabs.append(btn)
    }

    const wallet = document.createElement('div')
    wallet.className = 'pk-loot-chips'
    for (const txt of [
      `💰 ${profile.beri.toLocaleString('vi-VN')}`,
      `⚔ ${profile.arena_medals ?? 0}`,
      `💠 ${profile.tower_emblems ?? 0}`,
      `✦ ${totalSpark}`,
      `♥ ${profile.friendship_points ?? 0}`,
    ]) {
      const chip = document.createElement('span')
      chip.className = 'pk-loot-chip'
      chip.textContent = txt
      wallet.append(chip)
    }

    topBar.append(tabs, wallet)
    wrap.append(topBar)

    // 2. Treasure Shelf Grid (Jewel-Framed Visual Item Tiles — zero paragraph walls!)
    const shelf = document.createElement('section')
    shelf.className = 'pk-room-window pk-treasure-shelf'

    const filtered = this.items.filter((i) => i.tab === this.activeTab)
    const grid = document.createElement('div')
    grid.className = 'pk-shop-grid'
    for (const item of filtered) {
      const tile = document.createElement('article')
      tile.className = 'pk-shop-tile'
      tile.title = item.description

      const stock = document.createElement('span')
      stock.className = 'pk-shop-stock'
      stock.textContent = `${item.remaining_today}/${item.daily_limit}`

      const iconWrap = document.createElement('div')
      iconWrap.className = 'pk-shop-icon-frame'
      iconWrap.innerHTML = resolveItemSvg(`${item.id} ${item.name}`)

      const title = document.createElement('strong')
      title.className = 'pk-shop-item-name'
      title.textContent = item.name

      const actions = document.createElement('div')
      actions.className = 'pk-shop-buy-row'

      const buy1 = document.createElement('button')
      buy1.type = 'button'
      buy1.className = 'pk-btn-gold'
      buy1.dataset.shopBuy = item.id
      buy1.disabled = busy || item.remaining_today < 1
      buy1.textContent = `${item.unit_price.toLocaleString('vi-VN')} ${CURRENCY_SHORT[item.currency]}`
      buy1.onclick = () => void this.handlers.onBuy(item.id, 1)

      const buy5 = document.createElement('button')
      buy5.type = 'button'
      buy5.className = 'pk-btn-cyan'
      buy5.disabled = busy || item.remaining_today < 5
      buy5.textContent = '×5'
      buy5.onclick = () => void this.handlers.onBuy(item.id, 5)

      actions.append(buy1, buy5)
      tile.append(stock, iconWrap, title, actions)
      grid.append(tile)
    }
    shelf.append(grid)
    wrap.append(shelf)

    // 3. Visual Alchemy Fusion Crucible (A + B ➔ C)
    if (this.recipes.length > 0) {
      const lab = document.createElement('section')
      lab.className = 'pk-room-window pk-alchemy-crucible'

      const labHead = document.createElement('div')
      labHead.className = 'pk-room-header'
      const labTitle = document.createElement('strong')
      labTitle.className = 'pk-room-title'
      labTitle.textContent = '⚗ Lò Luyện Kim Hợp Thành'
      labHead.append(labTitle)
      lab.append(labHead)

      const rGrid = document.createElement('div')
      rGrid.className = 'pk-alchemy-grid'
      for (const rec of this.recipes) {
        const rc = document.createElement('div')
        rc.className = 'pk-alchemy-tile'

        const iconBox = document.createElement('div')
        iconBox.className = 'pk-shop-icon-frame is-sm'
        iconBox.innerHTML = resolveItemSvg(`${rec.id} ${rec.name}`)

        const info = document.createElement('div')
        info.className = 'pk-alchemy-info'
        const rt = document.createElement('strong')
        rt.textContent = rec.name
        const fee = document.createElement('span')
        fee.className = 'pk-loot-chip'
        fee.textContent = `💰 ${rec.beri_fee} Vàng`
        info.append(rt, fee)

        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'pk-btn-cyan'
        btn.dataset.shopSynth = rec.id
        btn.disabled = busy
        btn.textContent = 'Hợp Thành'
        btn.onclick = () => void this.handlers.onSynthesize(rec.id, 1)

        rc.append(iconBox, info, btn)
        rGrid.append(rc)
      }
      lab.append(rGrid)
      wrap.append(lab)
    }

    this.host.append(wrap)
  }
}
