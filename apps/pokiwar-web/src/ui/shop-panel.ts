import type { PlayerProfile } from '../progression/adapter'
import type { ShopCurrency, ShopItemView, ShopTab, SynthesizeRecipe } from '../progression/commercial-types'

const TAB_LABELS: { id: ShopTab; label: string }[] = [
  { id: 'beri_general', label: 'Tạp Hóa Beri' },
  { id: 'arena_medal', label: 'Shop Đấu Trường' },
  { id: 'tower_emblem', label: 'Shop Tháp & Boss' },
  { id: 'spark_exchange', label: 'Shop Tinh Hoa Spark' },
  { id: 'friendship_shop', label: 'Shop Tình Bạn' },
]

const CURRENCY_LABELS: Record<ShopCurrency, string> = {
  beri: 'Beri',
  arena_medals: 'Huy Hiệu Đấu Trường',
  tower_emblems: 'Ấn Ký Tháp',
  spark_tokens: 'Điểm Spark',
  friendship_points: 'Điểm Tình Bạn',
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
    wrap.className = 'commercial-panel'
    wrap.dataset.shopPanel = 'true'

    const totalSpark = Object.values(profile.banner_pity ?? {}).reduce(
      (acc, p) => acc + (p.spark_tokens ?? 0),
      0,
    )

    const head = document.createElement('section')
    head.className = 'commercial-hero-card'
    head.innerHTML = `<div>
      <h2>Thương Hội Ngũ Hành · Cửa Hàng Đa Tiền Tệ</h2>
      <small>Mua trực tiếp nguyên liệu nâng cấp, Vé Tinh Tú, Mảnh Vạn Năng hoặc Luyện Kim hợp thành tài nguyên cao cấp.</small>
    </div>
    <div class="material-slot-row">
      <span class="sanctuary-merit-pill">Beri: ${profile.beri.toLocaleString('vi-VN')}</span>
      <span class="sanctuary-merit-pill">Huy Hiệu PvP: ${profile.arena_medals ?? 0}</span>
      <span class="sanctuary-merit-pill">Ấn Ký Tháp: ${profile.tower_emblems ?? 0}</span>
      <span class="sanctuary-merit-pill">Spark: ${totalSpark}</span>
      <span class="sanctuary-merit-pill">Tình Bạn: ${profile.friendship_points ?? 0}</span>
    </div>`
    wrap.append(head)

    // 5 Shop tabs
    const tabs = document.createElement('div')
    tabs.className = 'pet-subtabs'
    for (const tab of TAB_LABELS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `pet-subtab-btn ${this.activeTab === tab.id ? 'is-active' : ''}`
      btn.dataset.shopTab = tab.id
      btn.textContent = tab.label
      btn.onclick = () => {
        this.activeTab = tab.id
        this.render(profile, busy)
      }
      tabs.append(btn)
    }
    wrap.append(tabs)

    const filtered = this.items.filter((i) => i.tab === this.activeTab)
    const grid = document.createElement('div')
    grid.className = 'commercial-grid'
    for (const item of filtered) {
      const card = document.createElement('div')
      card.className = 'commercial-card'
      const title = document.createElement('strong')
      title.textContent = item.name
      const desc = document.createElement('small')
      desc.textContent = item.description
      const limit = document.createElement('small')
      limit.textContent = `Còn lại hôm nay: ${item.remaining_today}/${item.daily_limit} · Giá: ${item.unit_price.toLocaleString('vi-VN')} ${CURRENCY_LABELS[item.currency]}`

      const row = document.createElement('div')
      row.className = 'material-slot-row'
      const buy1 = document.createElement('button')
      buy1.type = 'button'
      buy1.className = 'btn-primary'
      buy1.dataset.shopBuy = item.id
      buy1.disabled = busy || item.remaining_today < 1
      buy1.textContent = `Mua ×1 (${item.unit_price})`
      buy1.onclick = () => void this.handlers.onBuy(item.id, 1)

      const buy5 = document.createElement('button')
      buy5.type = 'button'
      buy5.disabled = busy || item.remaining_today < 5
      buy5.textContent = `Mua ×5 (${item.unit_price * 5})`
      buy5.onclick = () => void this.handlers.onBuy(item.id, 5)

      row.append(buy1, buy5)
      card.append(title, desc, limit, row)
      grid.append(card)
    }
    wrap.append(grid)

    // Inline Alchemy Synthesis Lab
    if (this.recipes.length > 0) {
      const lab = document.createElement('section')
      lab.className = 'commercial-card'
      lab.innerHTML = '<h3>Lò Luyện Kim Hợp Thành Nguyên Liệu</h3>'
      const rGrid = document.createElement('div')
      rGrid.className = 'commercial-grid'
      for (const rec of this.recipes) {
        const rc = document.createElement('div')
        rc.className = 'commercial-card'
        const rt = document.createElement('strong')
        rt.textContent = rec.name
        const fee = document.createElement('small')
        fee.textContent = `Phí luyện kim: ${rec.beri_fee} Beri / lần`
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.dataset.shopSynth = rec.id
        btn.disabled = busy
        btn.textContent = 'Hợp Thành ×1'
        btn.onclick = () => void this.handlers.onSynthesize(rec.id, 1)
        rc.append(rt, fee, btn)
        rGrid.append(rc)
      }
      lab.append(rGrid)
      wrap.append(lab)
    }

    this.host.append(wrap)
  }
}
