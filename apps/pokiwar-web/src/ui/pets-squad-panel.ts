import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_PETS,
  CATALOG_PROGRESSION,
  ELEMENT_LABELS,
  TIER_LABELS,
  getDefaultStarterPetId,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
} from '../combat/catalog'
import {
  nextEvolutionTarget,
  type PlayerProfile,
  type PlayerSquads,
} from '../progression/adapter'

export interface PetsSquadPanelHandlers {
  onSelectActivePet(petId: string): void
  onLevelUpPet(petId: string): void
  onEvolvePet(petId: string): void
  onSaveSquads(squads: PlayerSquads): void
  resolvePetAssets?(petId: string): ResolvedPetAssets
}

type SquadSlotKey = 'pvp_1v1' | 'pvp_3v3' | 'pvp_5v5_attack' | 'pvp_5v5_defense'

const SQUAD_SPECS: { key: SquadSlotKey; label: string; max: number; desc: string }[] = [
  { key: 'pvp_1v1', label: 'Đội hình 1v1 (Chuyên nghiệp)', max: 1, desc: 'Chọn 1 Pet mạnh nhất để đấu xếp hạng 1v1.' },
  { key: 'pvp_3v3', label: 'Đội hình 3v3 (Tự do)', max: 3, desc: 'Tối đa 3 Pet, tự động lên sân kế tiếp khi Pet trước gục.' },
  { key: 'pvp_5v5_attack', label: '5v5 Thần Vực (Tấn công)', max: 5, desc: 'Tối đa 5 Pet khi đi khiêu chiến Thần Vực.' },
  { key: 'pvp_5v5_defense', label: '5v5 Thần Vực (Phòng thủ)', max: 5, desc: 'Đội hình 5 Pet bảo vệ thứ hạng khi người khác khiêu chiến bạn.' },
]

function scaleStat(base: number, bonusPm: number): number {
  return base + Math.floor((base * bonusPm) / 1000)
}

export class PetsSquadPanel {
  private activeSquadKey: SquadSlotKey = 'pvp_3v3'
  private draftSquads: PlayerSquads | null = null
  private dirty = false

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: PetsSquadPanelHandlers,
  ) {}

  syncProfile(profile: PlayerProfile): void {
    if (!this.dirty || !this.draftSquads) {
      this.draftSquads = this.normalizeSquads(profile)
      this.dirty = false
    }
  }

  private normalizeSquads(profile: PlayerProfile): PlayerSquads {
    const active = profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? null
    const sq = profile.squads
    return {
      pve_pet_id: sq?.pve_pet_id ?? active,
      pvp_1v1: sq?.pvp_1v1?.length ? [...sq.pvp_1v1] : active ? [active] : [],
      pvp_3v3: sq?.pvp_3v3?.length ? [...sq.pvp_3v3] : active ? [active] : [],
      pvp_5v5_attack: sq?.pvp_5v5_attack?.length ? [...sq.pvp_5v5_attack] : active ? [active] : [],
      pvp_5v5_defense: sq?.pvp_5v5_defense?.length ? [...sq.pvp_5v5_defense] : active ? [active] : [],
    }
  }

  render(profile: PlayerProfile, busy: boolean): void {
    this.syncProfile(profile)
    const squads = this.draftSquads!
    const activePetId =
      profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? getDefaultStarterPetId()

    this.host.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'pets-squad-wrap'

    // Section 1: Squad Builder
    const squadSection = document.createElement('section')
    squadSection.className = 'squad-builder'
    const squadHead = document.createElement('div')
    squadHead.className = 'section-head'
    squadHead.innerHTML = `<div><h3>Đội Hình Xuất Trận PvP</h3><p>Thiết lập đội hình cho 1v1, 3v3 và 5v5 Công/Thủ.</p></div>`

    const saveBtn = document.createElement('button')
    saveBtn.type = 'button'
    saveBtn.className = 'btn-primary'
    saveBtn.dataset.saveSquads = 'true'
    saveBtn.disabled = busy || !this.dirty
    saveBtn.textContent = this.dirty ? 'Lưu đội hình' : 'Đã đồng bộ đội hình'
    saveBtn.onclick = () => {
      this.dirty = false
      this.handlers.onSaveSquads(squads)
    }
    squadHead.append(saveBtn)
    squadSection.append(squadHead)

    const squadTabs = document.createElement('div')
    squadTabs.className = 'pve-tabs'
    for (const spec of SQUAD_SPECS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.squadMode = spec.key
      btn.setAttribute('aria-pressed', String(this.activeSquadKey === spec.key))
      btn.textContent = `${spec.label} (${squads[spec.key].length}/${spec.max})`
      btn.onclick = () => {
        this.activeSquadKey = spec.key
        this.render(profile, busy)
      }
      squadTabs.append(btn)
    }
    squadSection.append(squadTabs)

    const currentSpec = SQUAD_SPECS.find((s) => s.key === this.activeSquadKey)!
    const currentLineup = squads[currentSpec.key]
    const squadDesc = document.createElement('p')
    squadDesc.className = 'pve-region-desc'
    squadDesc.textContent = currentSpec.desc
    squadSection.append(squadDesc)

    const slotsRow = document.createElement('div')
    slotsRow.className = 'squad-slots'
    for (let i = 0; i < currentSpec.max; i++) {
      const slot = document.createElement('div')
      slot.className = 'squad-slot'
      const petId = currentLineup[i]
      if (petId && profile.owned_pets[petId]) {
        const pet = getPet(petId)
        const owned = profile.owned_pets[petId]
        slot.classList.add('is-filled')
        const title = document.createElement('strong')
        title.textContent = `#${i + 1} ${pet.name}`
        const meta = document.createElement('small')
        meta.textContent = `${ELEMENT_LABELS[pet.element]} · Lv ${owned.level}`
        const rm = document.createElement('button')
        rm.type = 'button'
        rm.disabled = busy
        rm.textContent = 'Gỡ'
        rm.onclick = () => {
          squads[currentSpec.key] = currentLineup.filter((id) => id !== petId)
          this.dirty = true
          this.render(profile, busy)
        }
        slot.append(title, meta, rm)
      } else {
        slot.innerHTML = `<span>Vị trí #${i + 1}</span><small>Chọn Pet bên dưới</small>`
      }
      slotsRow.append(slot)
    }
    squadSection.append(slotsRow)
    wrap.append(squadSection)

    // Section 2: Owned Pets Roster
    const rosterTitle = document.createElement('h3')
    rosterTitle.className = 'section-title'
    rosterTitle.textContent = `Kho Pet Sở Hữu (${Object.keys(profile.owned_pets).length}/${CATALOG_PETS.length})`
    wrap.append(rosterTitle)

    const grid = document.createElement('div')
    grid.className = 'pve-pet-grid'

    for (const owned of Object.values(profile.owned_pets)) {
      const pet = getPet(owned.pet_id)
      const levelEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
      const passive = getPetPassive(pet.id)
      const rage = getPetRageSkill(pet.id)
      const defaultUlt = getPetUltimateCard(pet.id)
      const equippedId = owned.equipped_card_id ?? defaultUlt?.id ?? null
      const equippedCard = equippedId ? CATALOG_CARDS_BY_ID.get(equippedId) : null
      const evo = nextEvolutionTarget(owned.pet_id)
      const shards = profile.pet_shards[pet.evolution_line] ?? 0
      const stones = profile.element_stones[pet.element]

      const hp = scaleStat(pet.max_hp, levelEntry?.hp_bonus_pm ?? 0)
      const atk = scaleStat(pet.atk, levelEntry?.atk_bonus_pm ?? 0)
      const def = scaleStat(pet.def, levelEntry?.def_bonus_pm ?? 0)
      const spd = scaleStat(pet.speed, levelEntry?.speed_bonus_pm ?? 0)

      const card = document.createElement('article')
      card.className = 'pve-pet-card'
      if (owned.pet_id === activePetId) card.classList.add('is-active')

      const head = document.createElement('div')
      head.className = 'pve-card-head'
      const titleWrap = document.createElement('div')
      titleWrap.className = 'pve-card-title-row'
      const petArt = this.handlers.resolvePetAssets?.(pet.id)
      const imgUrl = petArt?.portraitUrl ?? petArt?.spriteUrl
      if (imgUrl) {
        const thumb = document.createElement('img')
        thumb.className = 'pve-thumb'
        thumb.src = imgUrl
        thumb.alt = pet.name
        thumb.onerror = () => thumb.remove()
        titleWrap.append(thumb)
      }
      const title = document.createElement('strong')
      title.textContent = pet.name
      titleWrap.append(title)
      const badge = document.createElement('span')
      badge.className = 'pve-badge'
      badge.textContent = `${ELEMENT_LABELS[pet.element]} · ${TIER_LABELS[pet.tier]}`
      head.append(titleWrap, badge)

      const statsLine = document.createElement('small')
      statsLine.textContent = `HP ${hp} · Công ${atk} · Thủ ${def} · Tốc ${spd}`

      const lvLine = document.createElement('small')
      const isMax = owned.level >= CATALOG_PROGRESSION.max_level
      lvLine.textContent = isMax
        ? `Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level} (Tối đa) · EXP dư: ${owned.exp}`
        : `Cấp ${owned.level}/${CATALOG_PROGRESSION.max_level} · EXP: ${owned.exp}/${levelEntry?.exp_to_next ?? 0}`

      const skillLine = document.createElement('small')
      skillLine.textContent = `Nội tại: ${passive.name} · Nộ: ${rage.name} · Thẻ: ${equippedCard ? equippedCard.name : 'Chưa lắp'}`

      const matLine = document.createElement('small')
      matLine.textContent = `Mảnh ${pet.evolution_line}: ${shards} · Đá ${ELEMENT_LABELS[pet.element]}: ${stones}`

      const actions = document.createElement('div')
      actions.className = 'pve-pet-actions'

      const selectBtn = document.createElement('button')
      selectBtn.type = 'button'
      selectBtn.disabled = busy || owned.pet_id === activePetId
      selectBtn.textContent = owned.pet_id === activePetId ? 'Đang xuất trận PvE' : 'Xuất trận PvE'
      selectBtn.onclick = () => this.handlers.onSelectActivePet(owned.pet_id)
      actions.append(selectBtn)

      const inSquad = currentLineup.includes(owned.pet_id)
      const squadBtn = document.createElement('button')
      squadBtn.type = 'button'
      squadBtn.disabled = busy || (!inSquad && currentLineup.length >= currentSpec.max)
      squadBtn.textContent = inSquad ? 'Bỏ khỏi đội hình' : `+ Vào đội ${currentSpec.key.replace('pvp_', '').replace('_', ' ')}`
      squadBtn.onclick = () => {
        if (inSquad) {
          squads[currentSpec.key] = currentLineup.filter((id) => id !== owned.pet_id)
        } else if (currentLineup.length < currentSpec.max) {
          squads[currentSpec.key] = [...currentLineup, owned.pet_id]
        }
        this.dirty = true
        this.render(profile, busy)
      }
      actions.append(squadBtn)

      const canLevelUp =
        !isMax &&
        Boolean(levelEntry) &&
        owned.exp >= (levelEntry?.exp_to_next ?? Number.MAX_SAFE_INTEGER) &&
        profile.beri >= (levelEntry?.beri_to_next ?? Number.MAX_SAFE_INTEGER)
      const lvBtn = document.createElement('button')
      lvBtn.type = 'button'
      lvBtn.disabled = busy || !canLevelUp
      lvBtn.textContent = isMax
        ? 'Cấp tối đa'
        : `Lên cấp (${levelEntry?.beri_to_next ?? 0} Beri)`
      lvBtn.onclick = () => this.handlers.onLevelUpPet(owned.pet_id)
      actions.append(lvBtn)

      if (evo) {
        const { target, recipe } = evo
        const canEvolve =
          !profile.owned_pets[target.id] &&
          owned.level >= recipe.min_pet_level &&
          stones >= recipe.element_stones &&
          profile.spirit_essence >= recipe.spirit_essence &&
          profile.guardian_soul >= recipe.guardian_soul &&
          shards >= recipe.pet_shards &&
          profile.beri >= recipe.beri_cost
        const evoBtn = document.createElement('button')
        evoBtn.type = 'button'
        evoBtn.disabled = busy || !canEvolve
        evoBtn.title = `Cần Lv${recipe.min_pet_level}, ${recipe.element_stones} Đá, ${recipe.spirit_essence} Linh Thể, ${recipe.guardian_soul} Hồn Hộ Vệ, ${recipe.pet_shards} Mảnh, ${recipe.beri_cost} Beri`
        evoBtn.textContent = `Tiến hóa → ${target.name} (Lv${recipe.min_pet_level}+)`
        evoBtn.onclick = () => this.handlers.onEvolvePet(owned.pet_id)
        actions.append(evoBtn)
      }

      card.append(head, statsLine, lvLine, skillLine, matLine, actions)
      grid.append(card)
    }

    wrap.append(grid)
    this.host.append(wrap)
  }
}
