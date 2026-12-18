import type { ResolvedArenaAssets, ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
  getPet,
  getPetPassive,
  getPetUltimateCard,
  petHasUltimate,
  petLabel,
} from '../combat/catalog'
import { computePetFullSpecs } from '../combat/pet-specs'
import type { PlayerProfile } from '../progression/adapter'
import type { HubTab } from './hub-shell'

export interface HeroSanctuaryOptions {
  profile: PlayerProfile
  accountMerit?: number
  accountRankTitle?: string
  immersive?: boolean
  busy: boolean
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
  resolveArenaAssets?: (regionId: string) => ResolvedArenaAssets
  onNavigateTab: (tab: HubTab) => void
  onToggleImmersive?: () => void
  onClaimCheckin?: () => void
  onClaimAllMail?: () => void
  onStartExpedition?: () => void
  onClaimExpedition?: (slotId: string) => void
}

export function buildHeroSanctuary(options: HeroSanctuaryOptions): HTMLElement {
  const { profile, busy, resolvePetAssets, resolveArenaAssets, onNavigateTab, immersive } = options
  const ownedIds = Object.keys(profile.owned_pets)
  const activeId =
    (profile.active_pet_id && profile.owned_pets[profile.active_pet_id]
      ? profile.active_pet_id
      : ownedIds[0]) ?? getDefaultStarterPetId()
  const pet = getPet(activeId)
  const owned = profile.owned_pets[activeId] ?? {
    pet_id: activeId,
    level: 1,
    exp: 0,
    equipped_card_id: null,
    star_rank: 1,
    equipped_runes: {},
  }
  const starRank = owned.star_rank ?? 1
  const specs = computePetFullSpecs(pet, owned.level, starRank)
  const passive = getPetPassive(pet.id)
  const ultId = owned.equipped_card_id ?? getPetUltimateCard(pet.id)?.id ?? null
  const ultCard = ultId ? CATALOG_CARDS_BY_ID.get(ultId) ?? null : null
  const totalMerit = options.accountMerit ?? specs.meritEstimate

  const unreadMail = (profile.sanctuary?.mail ?? []).filter((m) => !m.claimed).length
  const activeExp = (profile.sanctuary?.expeditions ?? [])[0] ?? null
  const checkinDay = profile.sanctuary?.checkin_day ?? 0
  const art = resolvePetAssets?.(pet.id)
  const imgUrl = art?.spriteUrl ?? art?.portraitUrl

  // Full-Stage Sky-Island Sanctuary Showcase when immersive is toggled ON
  if (immersive) {
    const stage = document.createElement('section')
    stage.className = 'pk-sanctuary-fullstage'
    stage.dataset.heroSanctuary = 'true'
    stage.dataset.element = pet.element
    stage.dataset.rank = pet.rank
    stage.dataset.form = String(pet.form)
    const bgUrl = resolveArenaAssets?.('region_1')?.backdropUrl
    if (bgUrl) stage.style.backgroundImage = `url("${bgUrl}")`

    const pedestal = document.createElement('div')
    pedestal.className = 'pk-pedestal-stage is-emerald'
    const beams = document.createElement('div')
    beams.className = 'pk-pedestal-beams'
    const ring = document.createElement('div')
    ring.className = 'pk-pedestal-ring'
    pedestal.append(beams, ring)
    if (imgUrl) {
      const img = document.createElement('img')
      img.className = 'pk-pedestal-sprite'
      img.src = imgUrl
      img.alt = pet.name
      img.onerror = () => img.remove()
      pedestal.append(img)
    }

    const card = document.createElement('div')
    card.className = 'pk-frame'
    card.style.padding = '18px 20px'
    card.style.display = 'grid'
    card.style.gap = '12px'

    const head = document.createElement('div')
    head.style.display = 'flex'
    head.style.justifyContent = 'space-between'
    head.style.alignItems = 'center'
    head.style.gap = '10px'
    const titleWrap = document.createElement('div')
    const title = document.createElement('h2')
    title.style.margin = '0'
    title.style.color = '#fff4d6'
    title.textContent = `${art?.displayName ?? pet.name} ${'★'.repeat(starRank)}`
    const sub = document.createElement('small')
    sub.style.color = '#9edaff'
    sub.textContent = `${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]} · Lv ${owned.level}/${CATALOG_PROGRESSION.max_level}`
    titleWrap.append(title, sub)
    const merit = document.createElement('span')
    merit.className = 'sanctuary-merit-pill'
    merit.dataset.accountMerit = 'true'
    merit.textContent = `Chiến Tích: ${totalMerit.toLocaleString('vi-VN')}`
    head.append(titleWrap, merit)

    const statGrid = document.createElement('div')
    statGrid.className = 'pk-holo-stat-grid'
    for (const row of specs.rows.slice(0, 6)) {
      const s = document.createElement('div')
      s.className = 'pk-holo-stat'
      const lbl = document.createElement('span')
      lbl.textContent = row.label.split(' ')[0]
      const val = document.createElement('strong')
      val.textContent = row.value.split(' ')[0]
      s.append(lbl, val)
      statGrid.append(s)
    }

    const skillP = document.createElement('p')
    skillP.style.margin = '0'
    skillP.style.fontSize = '12px'
    skillP.style.color = '#d2edff'
    skillP.textContent = `Nội tại: ${passive.name} · Tuyệt kỹ: ${
      ultCard ? ultCard.name : !petHasUltimate(pet.rank) ? 'Mở khóa từ Bậc S' : 'Chưa lắp thẻ'
    }`

    const actions = document.createElement('div')
    actions.style.display = 'flex'
    actions.style.flexWrap = 'wrap'
    actions.style.gap = '8px'
    const upBtn = document.createElement('button')
    upBtn.type = 'button'
    upBtn.className = 'pk-cyan-pill'
    upBtn.dataset.sanctuaryCta = 'pets'
    upBtn.textContent = 'Vào Đài Nâng Cấp'
    upBtn.onclick = () => {
      options.onToggleImmersive?.()
      onNavigateTab('pets')
    }
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.dataset.toggleImmersive = 'true'
    closeBtn.textContent = '← Đóng Thánh Địa'
    closeBtn.onclick = () => options.onToggleImmersive?.()
    actions.append(upBtn, closeBtn)

    card.append(head, statGrid, skillP, actions)
    stage.append(pedestal, card)
    return stage
  }

  // Compact Floating Sky-Island Companion Strip (integrated cleanly above World Map Stage)
  const strip = document.createElement('section')
  strip.className = 'pk-sanctuary-strip'
  strip.dataset.heroSanctuary = 'true'
  strip.dataset.element = pet.element
  strip.dataset.rank = pet.rank
  strip.dataset.form = String(pet.form)

  const left = document.createElement('div')
  left.className = 'pk-sanctuary-strip-left'

  const miniPad = document.createElement('div')
  miniPad.className = 'pk-sanctuary-mini-pad'
  if (imgUrl) {
    const img = document.createElement('img')
    img.src = imgUrl
    img.alt = pet.name
    img.onerror = () => img.remove()
    miniPad.append(img)
  }

  const titleRow = document.createElement('div')
  titleRow.className = 'pk-sanctuary-strip-title'
  const nameEl = document.createElement('strong')
  nameEl.textContent = `${art?.displayName ?? pet.name} ${'★'.repeat(starRank)}`
  const badge = document.createElement('span')
  badge.className = 'rank-badge'
  badge.dataset.rank = pet.rank
  badge.textContent = `${petLabel(pet)} · Lv ${owned.level}`
  const meritPill = document.createElement('span')
  meritPill.className = 'sanctuary-merit-pill'
  meritPill.dataset.accountMerit = 'true'
  meritPill.textContent = `⚔ ${totalMerit.toLocaleString('vi-VN')}${options.accountRankTitle ? ` · ${options.accountRankTitle}` : ''}`
  titleRow.append(nameEl, badge, meritPill)
  left.append(miniPad, titleRow)

  const right = document.createElement('div')
  right.className = 'pk-sanctuary-strip-actions'

  if (options.onClaimCheckin) {
    const ciBtn = document.createElement('button')
    ciBtn.type = 'button'
    ciBtn.dataset.sanctuaryCheckin = 'true'
    ciBtn.disabled = busy
    ciBtn.textContent = `Điểm Danh (N${(checkinDay % 7) + 1})`
    ciBtn.onclick = () => options.onClaimCheckin?.()
    right.append(ciBtn)
  }

  if (options.onClaimAllMail) {
    const mailBtn = document.createElement('button')
    mailBtn.type = 'button'
    mailBtn.dataset.sanctuaryMail = 'true'
    mailBtn.disabled = busy || unreadMail === 0
    mailBtn.textContent = unreadMail > 0 ? `Hộp Thư (${unreadMail})` : 'Hộp Thư'
    mailBtn.onclick = () => options.onClaimAllMail?.()
    right.append(mailBtn)
  }

  if (activeExp && options.onClaimExpedition) {
    const claimExp = document.createElement('button')
    claimExp.type = 'button'
    claimExp.dataset.sanctuaryClaimExpedition = activeExp.slot_id
    claimExp.disabled = busy
    claimExp.textContent = `Thu Hoạch (+${activeExp.reward_beri})`
    claimExp.onclick = () => options.onClaimExpedition?.(activeExp.slot_id)
    right.append(claimExp)
  } else if (options.onStartExpedition) {
    const startExp = document.createElement('button')
    startExp.type = 'button'
    startExp.dataset.sanctuaryStartExpedition = 'true'
    startExp.disabled = busy
    startExp.textContent = 'Thám Hiểm'
    startExp.onclick = () => options.onStartExpedition?.()
    right.append(startExp)
  }

  if (options.onToggleImmersive) {
    const immBtn = document.createElement('button')
    immBtn.type = 'button'
    immBtn.dataset.toggleImmersive = 'true'
    immBtn.textContent = 'Thánh Địa'
    immBtn.onclick = () => options.onToggleImmersive?.()
    right.append(immBtn)
  }

  strip.append(left, right)
  return strip
}
