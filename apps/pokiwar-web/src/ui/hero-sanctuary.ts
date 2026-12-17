import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_PROGRESSION,
  CATALOG_STAGES,
  ELEMENT_LABELS,
  TIER_LABELS,
  getDefaultStarterPetId,
  getPet,
  getPetPassive,
  getPetUltimateCard,
} from '../combat/catalog'
import { isStageUnlocked, type PlayerProfile } from '../progression/adapter'
import type { HubTab } from './hub-shell'

function scaleStat(base: number, bonusPm: number): number {
  return base + Math.floor((base * bonusPm) / 1000)
}

export interface HeroSanctuaryOptions {
  profile: PlayerProfile
  busy: boolean
  resolvePetAssets?: (petId: string) => ResolvedPetAssets
  onNavigateTab: (tab: HubTab) => void
}

export function buildHeroSanctuary(options: HeroSanctuaryOptions): HTMLElement {
  const { profile, busy, resolvePetAssets, onNavigateTab } = options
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
  }
  const lvEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
  const passive = getPetPassive(pet.id)
  const ultId = owned.equipped_card_id ?? getPetUltimateCard(pet.id)?.id ?? null
  const ultCard = ultId ? CATALOG_CARDS_BY_ID.get(ultId) ?? null : null

  const hp = scaleStat(pet.max_hp, lvEntry?.hp_bonus_pm ?? 0)
  const atk = scaleStat(pet.atk, lvEntry?.atk_bonus_pm ?? 0)
  const def = scaleStat(pet.def, lvEntry?.def_bonus_pm ?? 0)
  const spd = scaleStat(pet.speed, lvEntry?.speed_bonus_pm ?? 0)

  const unlockedStages = CATALOG_STAGES.filter((s) => isStageUnlocked(profile, s))
  const nextStage =
    unlockedStages.find((s) => !(profile.stage_progress[s.id]?.milestone_claimed)) ??
    unlockedStages[unlockedStages.length - 1] ??
    CATALOG_STAGES[0]

  const banner = document.createElement('section')
  banner.className = 'hero-sanctuary'
  banner.dataset.heroSanctuary = 'true'
  banner.dataset.element = pet.element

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
  crest.className = 'hero-element-crest'
  crest.dataset.element = pet.element
  crest.textContent = `${ELEMENT_LABELS[pet.element]} · ${TIER_LABELS[pet.tier]}`
  visual.append(crest)

  const info = document.createElement('div')
  info.className = 'hero-sanctuary-info'

  const eyebrow = document.createElement('span')
  eyebrow.className = 'sanctuary-eyebrow'
  eyebrow.textContent = 'ĐỒNG HÀNH CHỦ LỰC'

  const headRow = document.createElement('div')
  headRow.className = 'hero-sanctuary-head'
  const nameEl = document.createElement('h2')
  nameEl.textContent = art?.displayName ?? pet.name
  const lvPill = document.createElement('span')
  lvPill.className = 'pve-badge'
  lvPill.textContent = `Lv ${owned.level}/${CATALOG_PROGRESSION.max_level}`
  headRow.append(nameEl, lvPill)

  const statsRow = document.createElement('div')
  statsRow.className = 'hero-stat-pills'
  const stats: [string, number][] = [
    ['HP', hp],
    ['Công', atk],
    ['Thủ', def],
    ['Tốc', spd],
  ]
  for (const [label, val] of stats) {
    const pill = document.createElement('span')
    pill.className = 'hero-stat-pill'
    const lbl = document.createElement('small')
    lbl.textContent = label
    const num = document.createElement('strong')
    num.textContent = String(val)
    pill.append(lbl, num)
    statsRow.append(pill)
  }

  const skillSummary = document.createElement('p')
  skillSummary.className = 'hero-skill-line'
  skillSummary.textContent = `Nội tại: ${passive.name} · Thẻ Ultimate: ${ultCard ? ultCard.name : 'Chưa lắp (mở bậc S+)'}`

  const progressNote = document.createElement('small')
  progressNote.className = 'hero-next-objective'
  progressNote.textContent = nextStage
    ? `Mục tiêu chiến dịch: ${nextStage.name} (${profile.stage_progress[nextStage.id]?.wins ?? 0}/${nextStage.required_wins} thắng)`
    : 'Sẵn sàng chinh phục Đấu trường Ngũ Hành!'

  const ctaRow = document.createElement('div')
  ctaRow.className = 'hero-cta-row'
  const ctas: { label: string; tab: HubTab; primary?: boolean; attr: string }[] = [
    { label: 'Tiếp Tục Chiến Dịch', tab: 'campaign', primary: true, attr: 'campaign' },
    { label: 'Nâng Cấp & Tiến Hóa', tab: 'pets', attr: 'pets' },
    { label: 'Triệu Hồi Tinh Cầu', tab: 'orbs', attr: 'orbs' },
    { label: 'Vào Đấu Trường PvP', tab: 'pvp', attr: 'pvp' },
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

  info.append(eyebrow, headRow, statsRow, skillSummary, progressNote, ctaRow)
  banner.append(visual, info)
  return banner
}
