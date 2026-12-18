import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_PROGRESSION,
  CATALOG_STAGES,
  ELEMENT_LABELS,
  getDefaultStarterPetId,
  getPet,
  getPetPassive,
  getPetUltimateCard,
  petHasUltimate,
  petLabel,
} from '../combat/catalog'
import { computePetFullSpecs } from '../combat/pet-specs'
import { isStageUnlocked, type PlayerProfile } from '../progression/adapter'
import type { HubTab } from './hub-shell'

export interface HeroSanctuaryOptions {
  profile: PlayerProfile
  accountMerit?: number
  accountRankTitle?: string
  immersive?: boolean
  busy: boolean
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
  onNavigateTab: (tab: HubTab) => void
  onToggleImmersive?: () => void
  onClaimCheckin?: () => void
  onClaimAllMail?: () => void
  onStartExpedition?: () => void
  onClaimExpedition?: (slotId: string) => void
}

export function buildHeroSanctuary(options: HeroSanctuaryOptions): HTMLElement {
  const { profile, busy, resolvePetAssets, onNavigateTab, immersive } = options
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

  const unlockedStages = CATALOG_STAGES.filter((s) => isStageUnlocked(profile, s))
  const nextStage =
    unlockedStages.find((s) => !profile.stage_progress[s.id]?.milestone_claimed) ??
    unlockedStages[unlockedStages.length - 1] ??
    CATALOG_STAGES[0]

  const unreadMail = (profile.sanctuary?.mail ?? []).filter((m) => !m.claimed).length
  const activeExp = (profile.sanctuary?.expeditions ?? [])[0] ?? null
  const checkinDay = profile.sanctuary?.checkin_day ?? 0

  const banner = document.createElement('section')
  banner.className = `hero-sanctuary rank-frame ${immersive ? 'is-immersive' : ''}`
  banner.dataset.heroSanctuary = 'true'
  banner.dataset.element = pet.element
  banner.dataset.rank = pet.rank
  banner.dataset.form = String(pet.form)

  const visual = document.createElement('div')
  visual.className = 'hero-sanctuary-stage'
  const art = resolvePetAssets?.(pet.id)
  const imgUrl = art?.spriteUrl ?? art?.portraitUrl
  if (imgUrl) {
    const img = document.createElement('img')
    img.className = 'hero-sanctuary-art'
    img.src = imgUrl
    img.alt = pet.name
    img.onerror = () => img.remove()
    visual.append(img)
  }
  const crest = document.createElement('span')
  crest.className = 'hero-element-crest rank-badge'
  crest.dataset.element = pet.element
  crest.dataset.rank = pet.rank
  crest.textContent = `${petLabel(pet)} · ${ELEMENT_LABELS[pet.element]} · ${specs.role.badge}`
  visual.append(crest)

  const info = document.createElement('div')
  info.className = 'hero-sanctuary-info'

  const eyebrow = document.createElement('div')
  eyebrow.className = 'material-slot-row'
  eyebrow.style.margin = '0'
  const eyText = document.createElement('span')
  eyText.className = 'sanctuary-eyebrow'
  eyText.textContent = 'THÁNH ĐỊA LINH THÚ · ĐỒNG HÀNH CHỦ LỰC'
  const meritPill = document.createElement('span')
  meritPill.className = 'sanctuary-merit-pill'
  meritPill.dataset.accountMerit = 'true'
  const totalMerit = options.accountMerit ?? specs.meritEstimate
  meritPill.textContent = `Chiến Tích: ${totalMerit.toLocaleString('vi-VN')}${options.accountRankTitle ? ` · ${options.accountRankTitle}` : ''}`
  eyebrow.append(eyText, meritPill)

  const headRow = document.createElement('div')
  headRow.className = 'hero-sanctuary-head'
  const nameEl = document.createElement('h2')
  nameEl.textContent = `${art?.displayName ?? pet.name} ${'★'.repeat(starRank)}`
  const lvPill = document.createElement('span')
  lvPill.className = 'pve-badge'
  lvPill.textContent = `Lv ${owned.level}/${CATALOG_PROGRESSION.max_level}`
  headRow.append(nameEl, lvPill)

  const statsRow = document.createElement('div')
  statsRow.className = 'hero-stat-pills'
  for (const row of specs.rows.slice(0, 4)) {
    const pill = document.createElement('span')
    pill.className = 'hero-stat-pill'
    const lbl = document.createElement('small')
    lbl.textContent = row.label.split(' ')[0]
    const num = document.createElement('strong')
    num.textContent = row.value.split(' ')[0]
    pill.append(lbl, num)
    statsRow.append(pill)
  }

  const skillSummary = document.createElement('p')
  skillSummary.className = 'hero-skill-line'
  skillSummary.textContent = `Vai trò: ${specs.role.title} · Nội tại: ${passive.name} · Ultimate: ${
    ultCard
      ? ultCard.name
      : !petHasUltimate(pet.rank)
        ? 'Mở khóa từ Bậc S trở lên'
        : 'Chưa lắp thẻ'
  }`

  const progressNote = document.createElement('small')
  progressNote.className = 'hero-next-objective'
  progressNote.textContent = nextStage
    ? `Mục tiêu chiến dịch: ${nextStage.name} (${profile.stage_progress[nextStage.id]?.wins ?? 0}/${nextStage.required_wins} thắng) · Tháp Chiến Thuật: Tầng ${profile.tower_progress?.highest_spire_floor ?? 0}/30`
    : 'Sẵn sàng chinh phục Đấu trường Ngũ Hành!'

  const ctaRow = document.createElement('div')
  ctaRow.className = 'hero-cta-row'
  const ctas: { label: string; tab: HubTab; primary?: boolean; attr: string }[] = [
    { label: 'Tiếp Tục Chiến Dịch', tab: 'campaign', primary: true, attr: 'campaign' },
    { label: 'Nâng Cấp Pet (5 Tab)', tab: 'pets', attr: 'pets' },
    { label: 'Triệu Hồi Banner Pity', tab: 'banners', attr: 'banners' },
    { label: 'Leo Tháp Chiến Thuật', tab: 'tower', attr: 'tower' },
    { label: 'Boss Co-op & Bạn Bè', tab: 'coop', attr: 'coop' },
  ]
  for (const cta of ctas) {
    const btn = document.createElement('button')
    btn.type = 'button'
    if (cta.primary) btn.className = 'btn-primary'
    btn.dataset.sanctuaryCta = cta.attr
    btn.disabled = busy
    btn.textContent = cta.label
    btn.onclick = () => onNavigateTab(cta.tab)
    ctaRow.append(btn)
  }

  // Sanctuary LiveOps Dock: Check-In, Mail Inbox, Idle Expedition, Immersive View
  const dock = document.createElement('div')
  dock.className = 'sanctuary-quick-dock sanctuary-immersive-bar'

  if (options.onClaimCheckin) {
    const ciBtn = document.createElement('button')
    ciBtn.type = 'button'
    ciBtn.className = 'sanctuary-dock-btn'
    ciBtn.dataset.sanctuaryCheckin = 'true'
    ciBtn.disabled = busy
    ciBtn.textContent = `Điểm Danh 7 Ngày (Ngày ${(checkinDay % 7) + 1})`
    ciBtn.onclick = () => options.onClaimCheckin?.()
    dock.append(ciBtn)
  }

  if (options.onClaimAllMail) {
    const mailBtn = document.createElement('button')
    mailBtn.type = 'button'
    mailBtn.className = 'sanctuary-dock-btn'
    mailBtn.dataset.sanctuaryMail = 'true'
    mailBtn.disabled = busy || unreadMail === 0
    mailBtn.innerHTML =
      unreadMail > 0
        ? `Hộp Thư Quà <span class="sanctuary-badge-dot">${unreadMail}</span>`
        : 'Hộp Thư (Đã nhận hết)'
    mailBtn.onclick = () => options.onClaimAllMail?.()
    dock.append(mailBtn)
  }

  if (activeExp && options.onClaimExpedition) {
    const claimExp = document.createElement('button')
    claimExp.type = 'button'
    claimExp.className = 'sanctuary-dock-btn'
    claimExp.dataset.sanctuaryClaimExpedition = activeExp.slot_id
    claimExp.disabled = busy
    claimExp.textContent = `Thu Hoạch Thám Hiểm (+${activeExp.reward_beri} Beri · +${activeExp.reward_exp_books} Sách EXP)`
    claimExp.onclick = () => options.onClaimExpedition?.(activeExp.slot_id)
    dock.append(claimExp)
  } else if (options.onStartExpedition) {
    const startExp = document.createElement('button')
    startExp.type = 'button'
    startExp.className = 'sanctuary-dock-btn'
    startExp.dataset.sanctuaryStartExpedition = 'true'
    startExp.disabled = busy
    startExp.textContent = 'Cử Pet Thám Hiểm Nhàn Rỗi (Idle)'
    startExp.onclick = () => options.onStartExpedition?.()
    dock.append(startExp)
  }

  if (options.onToggleImmersive) {
    const immBtn = document.createElement('button')
    immBtn.type = 'button'
    immBtn.className = 'sanctuary-dock-btn'
    immBtn.dataset.toggleImmersive = 'true'
    immBtn.textContent = immersive ? 'Hiện Đầy Đủ HUD' : 'Ngắm Pet Toàn Cảnh'
    immBtn.onclick = () => options.onToggleImmersive?.()
    dock.append(immBtn)
  }

  info.append(eyebrow, headRow, statsRow, skillSummary, progressNote, ctaRow, dock)
  banner.append(visual, info)
  return banner
}
