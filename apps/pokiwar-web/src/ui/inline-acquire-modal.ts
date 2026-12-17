import type { ItemSourceReport, ShopCurrency } from '../progression/commercial-types'
import type { HubTab } from './hub-shell'

const CURRENCY_LABEL: Record<ShopCurrency, string> = {
  beri: 'Beri',
  arena_medals: 'Huy Hiệu PvP',
  tower_emblems: 'Ấn Ký Tháp',
  spark_tokens: 'Điểm Spark',
  friendship_points: 'Điểm Tình Bạn',
}

export interface InlineAcquireModalHandlers {
  onQuickBuy(itemId: string, quantity: number): Promise<void>
  onSynthesize(recipeId: string, quantity: number): Promise<void>
  onSweepStage(stageId: string, count: 1 | 3): Promise<void>
  onJumpToSource(tab: HubTab, label: string): void
  onClose(): void
}

export function renderInlineAcquireModal(
  host: HTMLElement,
  report: ItemSourceReport,
  petContextName: string | null,
  handlers: InlineAcquireModalHandlers,
): void {
  host.innerHTML = ''
  host.hidden = false

  const card = document.createElement('div')
  card.className = 'acquire-modal-card'
  card.dataset.inlineAcquireModal = 'true'

  const head = document.createElement('div')
  head.className = 'acquire-modal-head'
  const titleWrap = document.createElement('div')
  const h3 = document.createElement('h3')
  h3.textContent = `Bổ Sung Nhanh: ${report.display_name}`
  const sub = document.createElement('small')
  sub.textContent = `Hiện có: ${report.current_balance.toLocaleString('vi-VN')} · Còn thiếu: ${report.deficit.toLocaleString('vi-VN')}${petContextName ? ` (cho ${petContextName})` : ''}`
  titleWrap.append(h3, sub)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.dataset.closeAcquireModal = 'true'
  closeBtn.textContent = 'Đóng'
  closeBtn.onclick = () => {
    host.hidden = true
    host.innerHTML = ''
    handlers.onClose()
  }
  head.append(titleWrap, closeBtn)
  card.append(head)

  const hint = document.createElement('p')
  hint.className = 'pve-notice'
  hint.textContent = report.hint
  card.append(hint)

  // 1. 1-Tap Inline Quick-Buy directly without leaving Pet screen!
  if (report.shop_offers.length > 0) {
    const sec = document.createElement('section')
    sec.innerHTML = '<h4>1. Mua Thẳng Tại Chỗ (Không Rời Màn Hình Nâng Cấp)</h4>'
    const grid = document.createElement('div')
    grid.className = 'commercial-grid'
    for (const offer of report.shop_offers) {
      const packsNeeded = Math.max(
        1,
        Math.min(offer.remaining_today || 1, Math.ceil(Math.max(1, report.deficit) / Math.max(1, offer.reward_amount))),
      )
      const totalCost = packsNeeded * offer.unit_price
      const itemCard = document.createElement('div')
      itemCard.className = 'commercial-card is-featured'
      const title = document.createElement('strong')
      title.textContent = offer.name
      const desc = document.createElement('small')
      desc.textContent = `${offer.description} (Còn ${offer.remaining_today}/${offer.daily_limit} hôm nay)`
      const buyBtn = document.createElement('button')
      buyBtn.type = 'button'
      buyBtn.className = 'btn-primary'
      buyBtn.dataset.inlineQuickBuy = offer.id
      buyBtn.disabled = offer.remaining_today < 1
      buyBtn.textContent =
        offer.remaining_today < 1
          ? 'Đã hết giới hạn hôm nay'
          : `Mua ngay x${packsNeeded} (+${packsNeeded * offer.reward_amount}) · ${totalCost.toLocaleString('vi-VN')} ${CURRENCY_LABEL[offer.currency]}`
      buyBtn.onclick = () => {
        buyBtn.disabled = true
        void handlers.onQuickBuy(offer.id, packsNeeded)
      }
      itemCard.append(title, desc, buyBtn)
      grid.append(itemCard)
    }
    sec.append(grid)
    card.append(sec)
  }

  // 2. Inline Alchemy Synthesis
  if (report.synthesis_recipes.length > 0) {
    const sec = document.createElement('section')
    sec.innerHTML = '<h4>2. Luyện Kim Hợp Thành Ngay</h4>'
    const grid = document.createElement('div')
    grid.className = 'commercial-grid'
    for (const recipe of report.synthesis_recipes) {
      const qty = Math.max(1, Math.ceil(Math.max(1, report.deficit) / Math.max(1, recipe.output_amount)))
      const c = document.createElement('div')
      c.className = 'commercial-card'
      const t = document.createElement('strong')
      t.textContent = recipe.name
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.inlineSynthesize = recipe.id
      btn.textContent = `Hợp thành x${qty} (Phí ${qty * recipe.beri_fee} Beri)`
      btn.onclick = () => void handlers.onSynthesize(recipe.id, qty)
      c.append(t, btn)
      grid.append(c)
    }
    sec.append(grid)
    card.append(sec)
  }

  // 3. Stage Drops (1-Tap Sweep or Contextual Jump with Return Banner)
  if (report.stage_drops.length > 0) {
    const sec = document.createElement('section')
    sec.innerHTML = '<h4>3. Càn Quét Ải Rơi Nguyên Liệu Hoặc Chuyển Hướng</h4>'
    const list = document.createElement('div')
    list.className = 'commercial-grid'
    for (const stage of report.stage_drops) {
      const c = document.createElement('div')
      c.className = 'commercial-card'
      const t = document.createElement('strong')
      t.textContent = stage.stage_name
      const d = document.createElement('small')
      d.textContent = stage.reward_preview
      const row = document.createElement('div')
      row.className = 'material-slot-row'
      if (stage.can_sweep) {
        const s1 = document.createElement('button')
        s1.type = 'button'
        s1.className = 'btn-primary'
        s1.dataset.inlineSweep = stage.stage_id
        s1.textContent = 'Càn quét x1'
        s1.onclick = () => void handlers.onSweepStage(stage.stage_id, 1)
        const s3 = document.createElement('button')
        s3.type = 'button'
        s3.textContent = 'Càn quét x3'
        s3.onclick = () => void handlers.onSweepStage(stage.stage_id, 3)
        row.append(s1, s3)
      }
      const goBtn = document.createElement('button')
      goBtn.type = 'button'
      goBtn.dataset.inlineJump = 'campaign'
      goBtn.textContent = stage.unlocked ? 'Đi tới Ải →' : 'Xem Chiến Dịch →'
      goBtn.onclick = () => {
        host.hidden = true
        host.innerHTML = ''
        handlers.onJumpToSource('campaign', report.display_name)
      }
      row.append(goBtn)
      c.append(t, d, row)
      list.append(c)
    }
    sec.append(list)
    card.append(sec)
  }

  // Fallback contextual shortcuts (Shop / Tower / Banners)
  const footer = document.createElement('div')
  footer.className = 'material-slot-row'
  const shortcuts: [HubTab, string][] = [
    ['shop', 'Mở Cửa Hàng 5 Tab →'],
    ['tower', 'Leo Tháp Chiến Thuật →'],
    ['banners', 'Quay Banner Pity →'],
  ]
  for (const [tab, label] of shortcuts) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.onclick = () => {
      host.hidden = true
      host.innerHTML = ''
      handlers.onJumpToSource(tab, report.display_name)
    }
    footer.append(b)
  }
  card.append(footer)

  host.append(card)
  host.onclick = (e) => {
    if (e.target === host) {
      host.hidden = true
      host.innerHTML = ''
      handlers.onClose()
    }
  }
}
