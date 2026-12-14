import type {
  CatalogCard,
  CatalogLoadout,
  CatalogPassive,
  CatalogPet,
  CatalogProgression,
  CatalogRageSkill,
  CatalogRegion,
  CatalogStage,
  PetTier,
  RigArchetype,
} from './catalog'
import type { Element, Status } from './wire'

export interface LiveCatalogBundleWire {
  catalog_version?: number
  pets_file: { schema_version: number; pets: CatalogPet[] }
  cards_file: { schema_version: number; cards: CatalogCard[] }
  skills_file: {
    schema_version: number
    passives: CatalogPassive[]
    rage_skills: CatalogRageSkill[]
  }
  loadouts_file: { schema_version: number; loadouts: CatalogLoadout[] }
  campaigns_file: {
    schema_version: number
    regions: CatalogRegion[]
    stages: CatalogStage[]
  }
  progression_file: CatalogProgression
}

interface ParsedSkillCard {
  id: string
  name: string
  description: string
  mana: number
  rage: number
  elementalCharge: number
  cooldown: number
  usesBoardOp: boolean
}

interface ParsedBlueprint {
  id: string
  name: string
  element: Element
  nextPetId: string | null
  rigArchetype: RigArchetype
  vfxProfile: string
  rawHp: number
  rawAtk: number
  rawDef: number
  rawSpeed: number | null
  rawMaxShield: number | null
  passiveId: string | null
  passiveName: string | null
  passiveDesc: string | null
  rageCard: ParsedSkillCard | null
  ultCard: ParsedSkillCard | null
}

const ELEMENT_TEMPLATES: Record<
  Element,
  {
    statusKind: Status
    statusPm: number
    rageBase: number
    ultBaseS: number
    ultBaseMega: number
    ultPerElMega: number
    passiveLabel: string
  }
> = {
  metal: {
    statusKind: 'atk_up',
    statusPm: 160,
    rageBase: 84,
    ultBaseS: 126,
    ultBaseMega: 92,
    ultPerElMega: 15,
    passiveLabel: 'Bản Năng Lôi Kim',
  },
  wood: {
    statusKind: 'poison',
    statusPm: 32,
    rageBase: 80,
    ultBaseS: 120,
    ultBaseMega: 88,
    ultPerElMega: 15,
    passiveLabel: 'Sinh Mệnh Cổ Thụ',
  },
  water: {
    statusKind: 'shield_regen',
    statusPm: 180,
    rageBase: 80,
    ultBaseS: 118,
    ultBaseMega: 88,
    ultPerElMega: 15,
    passiveLabel: 'Thủy Triều Hộ Mệnh',
  },
  fire: {
    statusKind: 'burn',
    statusPm: 32,
    rageBase: 84,
    ultBaseS: 128,
    ultBaseMega: 86,
    ultPerElMega: 15,
    passiveLabel: 'Huyết Hồn Chước Viêm',
  },
  earth: {
    statusKind: 'def_up',
    statusPm: 180,
    rageBase: 78,
    ultBaseS: 120,
    ultBaseMega: 94,
    ultPerElMega: 16,
    passiveLabel: 'Địa Mạch Tinh Thể',
  },
}

const TIER_BANDS: Record<
  PetTier,
  {
    hp: [number, number, number]
    atk: [number, number, number]
    def: [number, number, number]
    speed: [number, number, number]
    shield: [number, number, number]
  }
> = {
  basic: {
    hp: [1100, 1220, 1380],
    atk: [52, 58, 70],
    def: [26, 36, 44],
    speed: [88, 98, 108],
    shield: [380, 420, 480],
  },
  s: {
    hp: [1460, 1600, 1780],
    atk: [68, 74, 88],
    def: [36, 46, 56],
    speed: [96, 106, 118],
    shield: [460, 520, 590],
  },
  mega: {
    hp: [1860, 2040, 2280],
    atk: [84, 92, 108],
    def: [46, 58, 70],
    speed: [104, 114, 128],
    shield: [560, 620, 700],
  },
}

const VALID_ELEMENTS = new Set<Element>(['metal', 'wood', 'water', 'fire', 'earth'])

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function asString(v: unknown): string | null {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null
}

function asNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)))
}

function parseRigArchetype(bp: Record<string, unknown>): RigArchetype {
  const choreo = asRecord(bp.choreography)
  const pet = asRecord(bp.pet)
  const axes = asRecord(pet?.design_axes)
  const rig = (
    asString(choreo?.motion_rig) ??
    asString(axes?.motion_rig) ??
    asString(choreo?.motion_preset) ??
    ''
  ).toLowerCase()
  if (
    rig.includes('float') ||
    rig.includes('hover') ||
    rig.includes('fly') ||
    rig.includes('wing') ||
    rig.includes('serpentine') ||
    rig.includes('emblem')
  ) {
    return 'flyer'
  }
  return 'walker'
}

function parseSkillCards(bp: Record<string, unknown>): [ParsedSkillCard | null, ParsedSkillCard | null] {
  const cards = Array.isArray(bp.skill_cards) ? bp.skill_cards : []
  let rageCard: ParsedSkillCard | null = null
  let ultCard: ParsedSkillCard | null = null
  for (const rawCard of cards) {
    const card = asRecord(rawCard)
    const id = asString(card?.id)
    if (!card || !id) continue
    const cost = asRecord(card.cost)
    const seq = Array.isArray(card.execution_sequence) ? card.execution_sequence : []
    const parsed: ParsedSkillCard = {
      id,
      name: asString(card.name) ?? id,
      description: asString(card.description) ?? asString(card.name) ?? id,
      mana: Math.max(0, Math.round(asNum(cost?.mana) ?? 0)),
      rage: Math.max(0, Math.round(asNum(cost?.rage) ?? 0)),
      elementalCharge: clamp(asNum(cost?.elemental_charge) ?? 10, 0, 100),
      cooldown: clamp(asNum(card.cooldown_turns) ?? 2, 1, 5),
      usesBoardOp: seq.some((s) => asRecord(s)?.action === 'BOARD_MUTATE'),
    }
    if (parsed.rage > 0 && !rageCard) rageCard = parsed
    else if (parsed.mana > 0 && !ultCard) ultCard = parsed
    else if (!rageCard) rageCard = parsed
  }
  return [rageCard, ultCard]
}

function parseBlueprint(raw: Record<string, unknown>): ParsedBlueprint | null {
  const pet = asRecord(raw.pet)
  if (!pet) return null
  const id = asString(pet.id)
  const name = asString(pet.name)
  const elRaw = asString(pet.element)?.toLowerCase()
  if (!id || !name || !elRaw || !VALID_ELEMENTS.has(elRaw as Element)) return null
  const element = elRaw as Element
  const evo = asRecord(pet.evolution)
  const nextPetId = asString(evo?.next_pet_id)

  const combatProfile = asRecord(raw.combat_profile)
  const stats = asRecord(pet.base_stats) ?? asRecord(combatProfile?.base_stats)
  const choreo = asRecord(raw.choreography)
  const normalAtk = asRecord(choreo?.normal_attack)
  const idle = asRecord(choreo?.idle)
  const passive = asRecord(combatProfile?.passive)
  const [rageCard, ultCard] = parseSkillCards(raw)

  return {
    id,
    name,
    element,
    nextPetId,
    rigArchetype: parseRigArchetype(raw),
    vfxProfile: asString(normalAtk?.impact_vfx) ?? asString(idle?.ambient_vfx) ?? `vfx_${id}`,
    rawHp: Math.max(1, Math.round(asNum(stats?.hp) ?? asNum(stats?.max_hp) ?? 1220)),
    rawAtk: Math.max(1, Math.round(asNum(stats?.atk) ?? 58)),
    rawDef: Math.max(1, Math.round(asNum(stats?.def) ?? 36)),
    rawSpeed: asNum(stats?.speed),
    rawMaxShield: asNum(stats?.max_shield),
    passiveId: asString(passive?.id),
    passiveName: asString(passive?.name),
    passiveDesc: asString(passive?.description),
    rageCard,
    ultCard,
  }
}

function normalizeTrioStats(forms: [ParsedBlueprint, ParsedBlueprint, ParsedBlueprint]) {
  const scaleDown = forms[0].rawAtk > 95
  const tiers: PetTier[] = ['basic', 's', 'mega']
  const out = forms.map((bp, idx) => {
    const b = TIER_BANDS[tiers[idx]]
    const atk = scaleDown ? bp.rawAtk * 0.45 : bp.rawAtk
    const def = scaleDown ? bp.rawDef * 0.48 : bp.rawDef
    return {
      hp: clamp(bp.rawHp, b.hp[0], b.hp[2]),
      atk: clamp(atk, b.atk[0], b.atk[2]),
      def: clamp(def, b.def[0], b.def[2]),
      speed: clamp(bp.rawSpeed ?? b.speed[1], b.speed[0], b.speed[2]),
      shield: clamp(bp.rawMaxShield ?? b.shield[1], b.shield[0], b.shield[2]),
    }
  })
  for (let i = 1; i < 3; i++) {
    out[i].hp = Math.max(out[i].hp, out[i - 1].hp + 180)
    out[i].atk = Math.max(out[i].atk, out[i - 1].atk + 12)
    out[i].def = Math.max(out[i].def, out[i - 1].def + 8)
    out[i].speed = Math.max(out[i].speed, out[i - 1].speed + 5)
    out[i].shield = Math.max(out[i].shield, out[i - 1].shield + 60)
  }
  return out
}

function uniqueId(preferred: string, used: Set<string>): string {
  let candidate = preferred
  let suffix = 2
  while (used.has(candidate)) {
    candidate = `${preferred}_${suffix++}`
  }
  used.add(candidate)
  return candidate
}

function deriveLineSlug(basicPetId: string, usedLines: Set<string>): string {
  const base = basicPetId.replace(/_0?1$/, '')
  return uniqueId(`${base}_line`, usedLines)
}

function synthesizePassive(bp: ParsedBlueprint, tier: PetTier, used: Set<string>): CatalogPassive {
  const tpl = ELEMENT_TEMPLATES[bp.element]
  const id = uniqueId(bp.passiveId ?? `${bp.id}_passive`, used)
  const bump = tier === 'basic' ? 0 : tier === 's' ? 20 : 40
  let effect: CatalogPassive['effect']
  let fallbackDesc: string
  if (bp.element === 'earth' || bp.element === 'water') {
    const amount = tier === 'basic' ? 36 : tier === 's' ? 54 : 72
    effect = { type: 'turn_start_shield', amount }
    fallbackDesc = `Khởi đầu mỗi lượt nhận thêm ${amount} Khiên nguyên tố.`
  } else if (bp.element === 'metal') {
    const bonusPm = 140 + bump
    effect = { type: 'elemental_mastery', bonus_pm: bonusPm }
    fallbackDesc = `Tăng ${bonusPm / 10}% sát thương nguyên tố khi kích hoạt ngọc hệ.`
  } else {
    effect = {
      type: 'on_elemental_hit_status',
      status: { kind: tpl.statusKind, magnitude_pm: tpl.statusPm + Math.floor(bump / 5), remaining_turns: 2 },
    }
    fallbackDesc = 'Đòn tấn công nguyên tố kèm hiệu ứng duy trì 2 lượt.'
  }
  return {
    id,
    name: bp.passiveName ?? `${tpl.passiveLabel} - ${bp.name}`,
    element: bp.element,
    description: bp.passiveDesc ?? fallbackDesc,
    effect,
  }
}

function synthesizeRageSkill(bp: ParsedBlueprint, tier: PetTier, used: Set<string>): CatalogRageSkill {
  const tpl = ELEMENT_TEMPLATES[bp.element]
  const id = uniqueId(bp.rageCard?.id ?? `${bp.id}_rage`, used)
  const bonus = tier === 'basic' ? 0 : tier === 's' ? 16 : 32
  const isSelfBuff = tpl.statusKind === 'atk_up' || tpl.statusKind === 'def_up' || tpl.statusKind === 'shield_regen'
  return {
    id,
    name: bp.rageCard?.name ?? `Nộ Kích ${bp.name}`,
    element: bp.element,
    description: bp.rageCard?.description ?? `${bp.name} bộc phát nộ khí.`,
    rage_cost: bp.rageCard ? clamp(bp.rageCard.rage, 70, 100) : 95,
    ends_turn: true,
    effect: {
      type: 'power_strike',
      base: tpl.rageBase + bonus,
      self_status: isSelfBuff ? { kind: tpl.statusKind, magnitude_pm: tpl.statusPm, remaining_turns: 2 } : null,
      target_status: !isSelfBuff ? { kind: tpl.statusKind, magnitude_pm: tpl.statusPm, remaining_turns: 2 } : null,
    },
  }
}

function synthesizeUltimateCard(bp: ParsedBlueprint, tier: 's' | 'mega', used: Set<string>): CatalogCard {
  const tpl = ELEMENT_TEMPLATES[bp.element]
  const id = uniqueId(bp.ultCard?.id ?? `${bp.id}_ult`, used)
  const meta = bp.ultCard
  const isDebuff = tpl.statusKind === 'burn' || tpl.statusKind === 'poison'
  const isSelfBuff = tpl.statusKind === 'atk_up' || tpl.statusKind === 'def_up' || tpl.statusKind === 'shield_regen'
  let effect: CatalogCard['effect']
  if (tier === 'mega') {
    effect = {
      type: 'board_surge',
      base: tpl.ultBaseMega,
      per_elemental: tpl.ultPerElMega,
      target_status: isDebuff ? { kind: tpl.statusKind, magnitude_pm: tpl.statusPm, remaining_turns: 2 } : null,
    }
  } else if (bp.element === 'water') {
    effect = { type: 'gem_transform', from_gem: 'shield', to_gem: 'elemental' }
  } else {
    effect = {
      type: 'power_strike',
      base: tpl.ultBaseS,
      self_status: isSelfBuff ? { kind: tpl.statusKind, magnitude_pm: tpl.statusPm, remaining_turns: 2 } : null,
      target_status: isDebuff ? { kind: tpl.statusKind, magnitude_pm: tpl.statusPm, remaining_turns: 2 } : null,
    }
  }
  return {
    id,
    name: meta?.name ?? `Tuyệt Kỹ ${bp.name}`,
    element: bp.element,
    pet_tier: tier,
    description: meta?.description ?? `Thẻ Ultimate của ${bp.name}.`,
    cost: {
      mana: meta ? clamp(meta.mana, 28, 45) : 35,
      rage: 0,
      elemental_charge: meta?.elementalCharge ?? 10,
    },
    cooldown: meta?.cooldown ?? 3,
    ends_turn: true,
    effect,
  }
}

/**
 * Merges Pet Studio blueprints onto a live catalog bundle, discovering complete 3-form
 * evolution lines while skipping incomplete 1-form/2-form drafts and respecting disabled lines.
 */
export function mergeBlueprintsIntoCatalogFiles(
  base: LiveCatalogBundleWire,
  releasedBlueprints: readonly Record<string, unknown>[],
  disabledPetIds: readonly string[] = [],
): LiveCatalogBundleWire {
  if (releasedBlueprints.length === 0 && disabledPetIds.length === 0) return base

  const bundle: LiveCatalogBundleWire = structuredClone(base)
  const disabled = new Set(disabledPetIds)

  if (disabled.size > 0) {
    const byLine = new Map<string, string[]>()
    for (const pet of bundle.pets_file.pets) {
      const group = byLine.get(pet.evolution_line) ?? []
      group.push(pet.id)
      byLine.set(pet.evolution_line, group)
    }
    const disabledLines = new Set<string>()
    for (const [line, ids] of byLine) {
      if (ids.some((id) => disabled.has(id))) disabledLines.add(line)
    }
    if (disabledLines.size > 0 && byLine.size - disabledLines.size >= 1) {
      const removedPets = new Set(
        bundle.pets_file.pets.filter((p) => disabledLines.has(p.evolution_line)).map((p) => p.id),
      )
      const removedCards = new Set(
        bundle.loadouts_file.loadouts
          .filter((l) => removedPets.has(l.pet_id) && l.ultimate_card_id)
          .map((l) => l.ultimate_card_id!),
      )
      bundle.pets_file.pets = bundle.pets_file.pets.filter((p) => !removedPets.has(p.id))
      bundle.loadouts_file.loadouts = bundle.loadouts_file.loadouts.filter((l) => !removedPets.has(l.pet_id))
      bundle.cards_file.cards = bundle.cards_file.cards.filter((c) => !removedCards.has(c.id))
    }
  }

  const bpById = new Map<string, ParsedBlueprint>()
  const pointedTo = new Set<string>()
  for (const raw of releasedBlueprints) {
    const parsed = parseBlueprint(raw)
    if (!parsed) continue
    if (parsed.nextPetId) pointedTo.add(parsed.nextPetId)
    bpById.set(parsed.id, parsed)
  }

  const usedLines = new Set(bundle.pets_file.pets.map((p) => p.evolution_line))
  const usedPassives = new Set(bundle.skills_file.passives.map((p) => p.id))
  const usedRages = new Set(bundle.skills_file.rage_skills.map((r) => r.id))
  const usedCards = new Set(bundle.cards_file.cards.map((c) => c.id))

  for (const [rootId, rootBp] of [...bpById.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (pointedTo.has(rootId) || !rootBp.nextPetId) continue
    const midBp = bpById.get(rootBp.nextPetId)
    if (!midBp?.nextPetId) continue
    const apexBp = bpById.get(midBp.nextPetId)
    if (!apexBp || apexBp.nextPetId !== null) continue
    if (rootBp.element !== midBp.element || midBp.element !== apexBp.element) continue
    if (disabled.has(rootBp.id) || disabled.has(midBp.id) || disabled.has(apexBp.id)) continue

    const existing = new Set(bundle.pets_file.pets.map((p) => p.id))
    if (existing.has(rootBp.id) && existing.has(midBp.id) && existing.has(apexBp.id)) {
      for (const bp of [rootBp, midBp, apexBp]) {
        const pet = bundle.pets_file.pets.find((p) => p.id === bp.id)
        if (pet) {
          pet.name = bp.name
          pet.rig_archetype = bp.rigArchetype
          pet.vfx_profile = bp.vfxProfile
        }
      }
      continue
    }
    if (existing.has(rootBp.id) || existing.has(midBp.id) || existing.has(apexBp.id)) continue

    const lineId = deriveLineSlug(rootBp.id, usedLines)
    const stats = normalizeTrioStats([rootBp, midBp, apexBp])
    const forms: [ParsedBlueprint, ParsedBlueprint, ParsedBlueprint] = [rootBp, midBp, apexBp]
    const tiers: PetTier[] = ['basic', 's', 'mega']

    for (let i = 0; i < 3; i++) {
      const bp = forms[i]
      const tier = tiers[i]
      const s = stats[i]
      const passive = synthesizePassive(bp, tier, usedPassives)
      const rage = synthesizeRageSkill(bp, tier, usedRages)
      let ultCardId: string | null = null
      if (tier !== 'basic') {
        const card = synthesizeUltimateCard(bp, tier, usedCards)
        bundle.cards_file.cards.push(card)
        ultCardId = card.id
      }
      bundle.skills_file.passives.push(passive)
      bundle.skills_file.rage_skills.push(rage)
      bundle.pets_file.pets.push({
        id: bp.id,
        name: bp.name,
        element: bp.element,
        tier,
        evolution_line: lineId,
        evolves_from: i === 0 ? null : forms[i - 1].id,
        rig_archetype: bp.rigArchetype,
        vfx_profile: bp.vfxProfile,
        max_hp: s.hp,
        atk: s.atk,
        def: s.def,
        speed: s.speed,
        max_shield: s.shield,
        max_mana: 100,
        max_rage: 100,
        max_elemental_charge: 100,
      })
      bundle.loadouts_file.loadouts.push({
        pet_id: bp.id,
        element: bp.element,
        passive_id: passive.id,
        rage_skill_id: rage.id,
        ultimate_card_id: ultCardId,
      })
    }
  }

  // Rebalance stages round-robin when new lines arrive or disabled lines were removed.
  const validPets = new Set(bundle.pets_file.pets.map((p) => p.id))
  const byTier = new Map<PetTier, CatalogPet[]>()
  for (const pet of bundle.pets_file.pets) {
    const arr = byTier.get(pet.tier) ?? []
    arr.push(pet)
    byTier.set(pet.tier, arr)
  }
  const regionTier = new Map(bundle.campaigns_file.regions.map((r) => [r.id, r.recommended_tier]))
  const cursor = new Map<PetTier, number>()
  for (const stage of bundle.campaigns_file.stages) {
    const tier = regionTier.get(stage.region_id) ?? 'basic'
    const pool = byTier.get(tier) ?? byTier.get('basic') ?? []
    if (pool.length === 0) continue
    const enemyMissing = !validPets.has(stage.enemy_pet_id)
    const milestoneMissing = !validPets.has(stage.milestone_pet_id)
    const weaveNew = stage.stage_kind === 'pet' && pool.length > 2
    if (enemyMissing || milestoneMissing || weaveNew) {
      const idx = cursor.get(tier) ?? 0
      const chosen = pool[idx % pool.length]
      cursor.set(tier, idx + 1)
      if (enemyMissing || weaveNew) {
        stage.enemy_pet_id = chosen.id
        stage.per_win_rewards.element_stones.element = chosen.element
      }
      if (milestoneMissing || weaveNew) {
        stage.milestone_pet_id = chosen.id
      }
    }
  }

  return bundle
}
