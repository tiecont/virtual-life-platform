import type { MotionClip, MotionCue, MotionPiece, Performance, RigRole } from '@aetheria/pet-layer-rig'
import type { Texture } from 'pixi.js'
import { getBespokePetEntry, type BespokePetEntry } from '../combat/bespoke-registry'
import { getRankIndex, type CombatRole, type PetForm, type PetRank, type RigArchetype } from '../combat/catalog'
import type { Element } from '../combat/wire'
import { compileBespokePerformance } from './bespoke-pet-rig'
import { markCompiledPerformance, sampleTextureAlphaGrid } from './skinned-pet-mesh'

export const MOTION_FAMILIES = [
  'iaido_katana_slash',
  'dragoon_lance_thrust',
  'colossus_seismic_slam',
  'predator_feral_pounce',
  'serpent_tidal_coil',
  'valkyrie_aerial_swoop',
  'arcanist_mystic_channel',
  'pugilist_meteor_combo',
  'assassin_shadow_blink',
  'warden_aegis_bastion',
  'wyvern_draconic_breath',
  'druid_thorn_whip',
  'arachnid_venom_dart',
  'sovereign_astral_emblem',
  'raiju_thunder_flash',
  'siren_megiddo_grace',
] as const

export type MotionFamilyId = (typeof MOTION_FAMILIES)[number]

export interface AnatomicalCompileSpec {
  id: string
  element: Element
  rank: PetRank
  form: PetForm
  rig_archetype: RigArchetype
  motionRig?: string
  nativeFacing?: 'left' | 'right'
  combatRole?: CombatRole
  delivery?: string
  bespokeEntry?: BespokePetEntry
  layerPivots?: Partial<Record<RigRole, [number, number]>>
}

export interface SilhouetteAnatomy {
  minX: number
  maxX: number
  minY: number
  maxY: number
  width: number
  height: number
  comX: number
  comY: number
  soleY: number
  aspectRatio: number
  headPivot: [number, number]
  headBox: [number, number, number, number]
  torsoPivot: [number, number]
  torsoBox: [number, number, number, number]
  weaponPivot: [number, number]
  weaponTip: [number, number]
  weaponBox: [number, number, number, number]
  wingPivot: [number, number]
  wingTip: [number, number]
  wingBox: [number, number, number, number]
  tailPivot: [number, number]
  tailTip: [number, number]
  tailBox: [number, number, number, number]
  rearLegPivot: [number, number]
  rearLegBox: [number, number, number, number]
  leadLegPivot: [number, number]
  leadLegBox: [number, number, number, number]
  hasWingLobe: boolean
  hasLongTail: boolean
}

const CANVAS = 512
const SCAN_GRID = 48
const SCAN_STRIDE = SCAN_GRID + 1
const RAD = Math.PI / 180

const clamp512 = (v: number) => Math.max(0, Math.min(CANVAS, v))

function fnv1a(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function deterministicHex64(seedText: string): string {
  const parts: string[] = []
  for (let i = 0; i < 8; i++) {
    parts.push(fnv1a(`${seedText}#${i}`).toString(16).padStart(8, '0'))
  }
  return parts.join('')
}

function makeQuadBox(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
  const a = clamp512(Math.min(x0, x1))
  const b = clamp512(Math.min(y0, y1))
  const c = clamp512(Math.max(x0, x1))
  const d = clamp512(Math.max(y0, y1))
  return [a, b, Math.max(a + 12, c), Math.max(b + 12, d)]
}

function boxToPiece(name: string, role: 'body' | 'head', pivot: [number, number], box: [number, number, number, number]): MotionPiece {
  const [x0, y0, x1, y1] = box
  const [px, py] = pivot
  return {
    name,
    role,
    vertices: [x0 - px, y0 - py, x1 - px, y0 - py, x1 - px, y1 - py, x0 - px, y1 - py],
    uv: [x0, y0, x1, y0, x1, y1, x0, y1],
    triangles: [0, 1, 2, 0, 2, 3],
  }
}

/**
 * Analyzes the actual 512x512 alpha silhouette of a Pet sprite to extract
 * non-overlapping, laterally-constrained anatomical regions and limb extremities.
 * Never assigns raised weapons, wings, or tails to the `head` bone.
 */
export function analyzePetAnatomy(
  wholeSprite: Texture | undefined,
  nativeFacing: 'left' | 'right' = 'right',
  rigArchetype: RigArchetype = 'walker',
): SilhouetteAnatomy {
  const alpha = sampleTextureAlphaGrid(wholeSprite, SCAN_STRIDE)
  const forwardRight = nativeFacing !== 'left'

  let minX = CANVAS
  let maxX = 0
  let minY = CANVAS
  let maxY = 0
  let sumX = 0
  let sumY = 0
  let count = 0

  if (alpha) {
    for (let row = 0; row < SCAN_STRIDE; row++) {
      const y = (row / SCAN_GRID) * CANVAS
      for (let col = 0; col < SCAN_STRIDE; col++) {
        const a = alpha[row * SCAN_STRIDE + col]
        if (a <= 0.18) continue
        const x = (col / SCAN_GRID) * CANVAS
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        sumX += x * a
        sumY += y * a
        count += a
      }
    }
  }

  // Fallback synthetic silhouette metrics when running in headless Node/Vitest without Canvas2D pixels.
  if (count < 8) {
    minX = 96
    maxX = 416
    minY = rigArchetype === 'flyer' ? 68 : 92
    maxY = rigArchetype === 'flyer' ? 404 : 458
    sumX = 256 * 100
    sumY = (rigArchetype === 'flyer' ? 236 : 284) * 100
    count = 100
  }

  const width = Math.max(64, maxX - minX)
  const height = Math.max(64, maxY - minY)
  const comX = clamp512(sumX / count)
  const comY = clamp512(sumY / count)
  const soleY = clamp512(maxY)
  const dir = forwardRight ? 1 : -1

  // Measure actual regional centroids & extremities inside the Pet's real pixel silhouette.
  let headSx = 0
  let headSy = 0
  let headN = 0
  let frontTipX = clamp512(comX + dir * width * 0.44)
  let frontTipY = clamp512(comY - height * 0.08)
  let bestFrontReach = -Infinity
  let wingTipX = clamp512(comX - dir * width * 0.34)
  let wingTipY = clamp512(minY + height * 0.22)
  let bestWingScore = -Infinity
  let wingPixels = 0
  let tailTipX = clamp512(comX - dir * width * 0.44)
  let tailTipY = clamp512(comY + height * 0.1)
  let bestTailReach = -Infinity
  let tailPixels = 0

  if (alpha) {
    const headBandY = minY + height * 0.42
    const headMinX = comX - width * 0.24
    const headMaxX = comX + width * 0.28
    for (let row = 0; row < SCAN_STRIDE; row++) {
      const y = (row / SCAN_GRID) * CANVAS
      for (let col = 0; col < SCAN_STRIDE; col++) {
        const a = alpha[row * SCAN_STRIDE + col]
        if (a <= 0.22) continue
        const x = (col / SCAN_GRID) * CANVAS
        const relFwd = (x - comX) * dir

        // Laterally bounded cranial column prevents raised weapons/wings from leaking into head!
        if (y <= headBandY && x >= headMinX && x <= headMaxX) {
          headSx += x * a
          headSy += y * a
          headN += a
        }
        // Forward weapon/claw/snout extremity
        if (relFwd > width * 0.12 && y >= minY + height * 0.08 && y <= maxY - height * 0.12) {
          const reach = relFwd - Math.abs(y - (comY - height * 0.08)) * 0.32
          if (reach > bestFrontReach) {
            bestFrontReach = reach
            frontTipX = x
            frontTipY = y
          }
        }
        // Upper dorsal wing / crest lobe
        if (y < comY && relFwd < -width * 0.12) {
          wingPixels += a
          const score = -relFwd + (comY - y) * 1.15
          if (score > bestWingScore) {
            bestWingScore = score
            wingTipX = x
            wingTipY = y
          }
        }
        // Rear caudal tail / cape lobe
        if (relFwd < -width * 0.18 && y >= comY - height * 0.12) {
          tailPixels += a
          if (-relFwd > bestTailReach) {
            bestTailReach = -relFwd
            tailTipX = x
            tailTipY = y
          }
        }
      }
    }
  }

  const headCx = headN > 2 ? clamp512(headSx / headN) : clamp512(comX + dir * width * 0.06)
  const headCy = headN > 2 ? clamp512(headSy / headN) : clamp512(minY + height * 0.24)
  const headPivot: [number, number] = [headCx, clamp512(headCy + height * 0.13)]
  const headBox = makeQuadBox(
    headCx - width * 0.18,
    minY,
    headCx + width * 0.19,
    headPivot[1] + height * 0.04,
  )

  const torsoPivot: [number, number] = [comX, clamp512(comY + height * 0.04)]
  const torsoBox = makeQuadBox(
    comX - width * 0.22,
    headPivot[1] - height * 0.03,
    comX + width * 0.22,
    comY + height * 0.24,
  )

  const weaponPivot: [number, number] = [
    clamp512(comX + dir * width * 0.16),
    clamp512(comY - height * 0.04),
  ]
  const weaponBox = makeQuadBox(
    Math.min(weaponPivot[0], frontTipX) - width * 0.06,
    Math.min(weaponPivot[1], frontTipY) - height * 0.12,
    Math.max(weaponPivot[0], frontTipX) + width * 0.06,
    Math.max(weaponPivot[1], frontTipY) + height * 0.14,
  )

  const wingPivot: [number, number] = [
    clamp512(comX - dir * width * 0.12),
    clamp512(comY - height * 0.12),
  ]
  const wingBox = makeQuadBox(
    Math.min(wingPivot[0], wingTipX) - width * 0.05,
    Math.min(minY, wingTipY),
    Math.max(wingPivot[0], wingTipX) + width * 0.05,
    comY + height * 0.02,
  )

  const tailPivot: [number, number] = [
    clamp512(comX - dir * width * 0.17),
    clamp512(comY + height * 0.08),
  ]
  const tailBox = makeQuadBox(
    Math.min(tailPivot[0], tailTipX) - width * 0.05,
    Math.min(tailPivot[1], tailTipY) - height * 0.1,
    Math.max(tailPivot[0], tailTipX) + width * 0.04,
    Math.max(tailPivot[1], tailTipY) + height * 0.12,
  )

  const hipY = clamp512(comY + height * 0.22)
  const rearLegPivot: [number, number] = [clamp512(comX - dir * width * 0.16), hipY]
  const rearLegBox = makeQuadBox(
    rearLegPivot[0] - width * 0.13,
    hipY - height * 0.02,
    comX - width * 0.05,
    soleY,
  )

  const leadLegPivot: [number, number] = [clamp512(comX + dir * width * 0.16), hipY]
  const leadLegBox = makeQuadBox(
    comX + width * 0.05,
    hipY - height * 0.02,
    leadLegPivot[0] + width * 0.13,
    soleY,
  )

  return {
    minX,
    maxX,
    minY,
    maxY,
    width,
    height,
    comX,
    comY,
    soleY,
    aspectRatio: width / height,
    headPivot,
    headBox,
    torsoPivot,
    torsoBox,
    weaponPivot,
    weaponTip: [clamp512(frontTipX), clamp512(frontTipY)],
    weaponBox,
    wingPivot,
    wingTip: [clamp512(wingTipX), clamp512(wingTipY)],
    wingBox,
    tailPivot,
    tailTip: [clamp512(tailTipX), clamp512(tailTipY)],
    tailBox,
    rearLegPivot,
    rearLegBox,
    leadLegPivot,
    leadLegBox,
    hasWingLobe: rigArchetype === 'flyer' || wingPixels > count * 0.08,
    hasLongTail: tailPixels > count * 0.07 || width / height > 1.15,
  }
}

/**
 * Deterministically assigns each Pet to one of 16 distinct combat motion families
 * based strictly on its authored data (delivery, motionRig, rig_archetype, combatRole, element, anatomy).
 * Zero Pet-ID branching (SOP v3.3 Rule 7).
 */
export function selectMotionFamily(
  spec: AnatomicalCompileSpec,
  anatomy: SilhouetteAnatomy,
): MotionFamilyId {
  const delivery = (spec.delivery ?? '').toLowerCase()
  const motion = (spec.motionRig ?? '').toLowerCase()
  const role = spec.combatRole ?? 'striker'

  if (delivery.includes('iaido') || delivery.includes('crescent') || delivery.includes('greatsword') || delivery.includes('rapier')) {
    return role === 'assassin' ? 'assassin_shadow_blink' : 'iaido_katana_slash'
  }
  if (delivery.includes('spear') || delivery.includes('lance') || delivery.includes('sovereign_rain')) {
    return spec.rig_archetype === 'flyer' ? 'valkyrie_aerial_swoop' : 'dragoon_lance_thrust'
  }
  if (delivery.includes('knuckle') || delivery.includes('martial') || delivery.includes('rising_geyser')) {
    return 'pugilist_meteor_combo'
  }
  if (delivery.includes('stinger') || delivery.includes('venom') || delivery.includes('spiderweb')) {
    return 'arachnid_venom_dart'
  }
  if (delivery.includes('bramble') || delivery.includes('leaves') || delivery.includes('worldtree') || delivery.includes('canopy')) {
    return 'druid_thorn_whip'
  }
  if (delivery.includes('tsunami') || delivery.includes('whirlpool') || delivery.includes('bubbles')) {
    return role === 'arcanist' || role === 'controller' ? 'siren_megiddo_grace' : 'serpent_tidal_coil'
  }
  if (delivery.includes('thunder') || delivery.includes('electric') || delivery.includes('railgun')) {
    return 'raiju_thunder_flash'
  }
  if (delivery.includes('eclipse') || delivery.includes('alchemy') || delivery.includes('figure8') || motion === 'radiant_emblem') {
    return 'sovereign_astral_emblem'
  }
  if (delivery.includes('faultline') || delivery.includes('orbital_geode') || delivery.includes('obsidian')) {
    return 'colossus_seismic_slam'
  }
  if (delivery.includes('aegis') || delivery.includes('cathedral')) {
    return 'warden_aegis_bastion'
  }
  if (delivery.includes('claw') || delivery.includes('howl') || delivery.includes('frost_paw') || delivery.includes('ice_fang')) {
    return 'predator_feral_pounce'
  }
  if (delivery.includes('glacial_breath') || delivery.includes('dragon_helix')) {
    return 'wyvern_draconic_breath'
  }

  // Fallback strictly from motionRig + combatRole + element + silhouette anatomy
  if (motion === 'serpentine_coil') return 'serpent_tidal_coil'
  if (motion === 'floating_hover' || spec.rig_archetype === 'flyer') {
    if (role === 'arcanist') return spec.element === 'water' ? 'siren_megiddo_grace' : 'arcanist_mystic_channel'
    if (role === 'juggernaut' || spec.element === 'fire') return 'wyvern_draconic_breath'
    if (role === 'controller') return 'sovereign_astral_emblem'
    return 'valkyrie_aerial_swoop'
  }
  if (motion === 'grounded_heavy' || role === 'juggernaut') return 'colossus_seismic_slam'
  if (role === 'warden' || role === 'vanguard') return 'warden_aegis_bastion'
  if (role === 'assassin') return 'assassin_shadow_blink'
  if (role === 'arcanist') return spec.element === 'water' ? 'siren_megiddo_grace' : 'arcanist_mystic_channel'
  if (role === 'controller') return spec.element === 'wood' ? 'druid_thorn_whip' : 'arachnid_venom_dart'
  if (role === 'vampiric') return anatomy.aspectRatio > 1.1 ? 'predator_feral_pounce' : 'iaido_katana_slash'
  if (spec.element === 'metal') return 'dragoon_lance_thrust'
  if (spec.element === 'fire') return 'pugilist_meteor_combo'
  if (spec.element === 'wood') return 'druid_thorn_whip'
  if (spec.element === 'water') return 'serpent_tidal_coil'
  return 'predator_feral_pounce'
}

interface PoseKey {
  f: number
  approach?: number
  dx?: number
  dy?: number
  spine?: number
  head?: number
  weapon?: number
  wing?: number
  tail?: number
  leadLeg?: number
  rearLeg?: number
  scaleY?: number
}

interface ClipSpec {
  title: string
  kind: 'body' | 'dash' | 'wave' | 'field'
  wind: number
  release: number
  contact: number
  gap: number
  keys: PoseKey[]
}

interface FamilyBlueprint {
  airborne: boolean
  useClawSocket?: boolean
  useWingSocket?: boolean
  useOffhandSocket?: boolean
  useEmitterOnHead?: boolean
  idleBob: number
  idleSpine: number
  idleHead: number
  idleWeapon: number
  idleWing: number
  idleTail: number
  idleFrames: number
  strikeKind: 'dash' | 'wave' | 'field' | 'body'
  strikeTitle: string
  strikeGap: number
  strikeCrouchY: number
  strikeLungeX: number
  strikeArcY: number
  strikeTorsoWind: number
  strikeTorsoHit: number
  strikeWeaponWind: number
  strikeWeaponHit: number
  castKind: 'wave' | 'field' | 'body' | 'dash'
  castTitle: string
  castLiftY: number
  castTorsoBack: number
  castTorsoFwd: number
  castWeaponLift: number
  castWingFlare: number
  rageKind: 'dash' | 'wave' | 'field' | 'body'
  rageTitle: string
  rageGap: number
  rageDoubleBeat: boolean
  rageLiftY: number
  rageTorsoSnap: number
  rageWeaponArc: number
  ultKind: 'wave' | 'field' | 'dash' | 'body'
  ultTitle: string
  ultGap: number
  ultAscendY: number
  ultBackArch: number
  ultReleaseFwd: number
  ultWeaponRaise: number
  ultWingSpread: number
  guardTitle: string
  guardCrouchY: number
  guardLean: number
  guardWeapon: number
  hitRecoilX: number
  hitTilt: number
}

const FAMILY_BLUEPRINTS: Record<MotionFamilyId, FamilyBlueprint> = {
  iaido_katana_slash: {
    airborne: false,
    useOffhandSocket: true,
    idleBob: 3.5, idleSpine: 2.8, idleHead: -2.2, idleWeapon: 5, idleWing: 4, idleTail: 11, idleFrames: 60,
    strikeKind: 'dash', strikeTitle: 'Cư Hợp Trảm', strikeGap: 156,
    strikeCrouchY: 16, strikeLungeX: 16, strikeArcY: -8, strikeTorsoWind: -14, strikeTorsoHit: 21, strikeWeaponWind: -32, strikeWeaponHit: 36,
    castKind: 'wave', castTitle: 'Kiếm Khí Hoành Tảo', castLiftY: -10, castTorsoBack: -12, castTorsoFwd: 16, castWeaponLift: -28, castWingFlare: 14,
    rageKind: 'dash', rageTitle: 'Song Trảm Liên Hoàn', rageGap: 148, rageDoubleBeat: true, rageLiftY: -14, rageTorsoSnap: 24, rageWeaponArc: 40,
    ultKind: 'dash', ultTitle: 'Thiên Địa Nhất Kiếm', ultGap: 152, ultAscendY: -36, ultBackArch: -18, ultReleaseFwd: 26, ultWeaponRaise: -38, ultWingSpread: 24,
    guardTitle: 'Hoành Đao Hộ Thể', guardCrouchY: 10, guardLean: -9, guardWeapon: 24, hitRecoilX: -14, hitTilt: -14,
  },
  dragoon_lance_thrust: {
    airborne: false,
    idleBob: 3, idleSpine: 2.2, idleHead: -1.8, idleWeapon: 3.5, idleWing: 7, idleTail: 10, idleFrames: 56,
    strikeKind: 'dash', strikeTitle: 'Long Thương Xuyên Phá', strikeGap: 174,
    strikeCrouchY: 11, strikeLungeX: 20, strikeArcY: -5, strikeTorsoWind: -16, strikeTorsoHit: 18, strikeWeaponWind: -22, strikeWeaponHit: 28,
    castKind: 'wave', castTitle: 'Quang Thương Phóng Xạ', castLiftY: -14, castTorsoBack: -14, castTorsoFwd: 14, castWeaponLift: -24, castWingFlare: 18,
    rageKind: 'dash', rageTitle: 'Tam Liên Đột Kích', rageGap: 168, rageDoubleBeat: true, rageLiftY: -18, rageTorsoSnap: 20, rageWeaponArc: 32,
    ultKind: 'dash', ultTitle: 'Phi Long Giáng Thế', ultGap: 162, ultAscendY: -46, ultBackArch: -16, ultReleaseFwd: 24, ultWeaponRaise: -34, ultWingSpread: 28,
    guardTitle: 'Thương Trận Phòng Thủ', guardCrouchY: 8, guardLean: -7, guardWeapon: 20, hitRecoilX: -12, hitTilt: -12,
  },
  colossus_seismic_slam: {
    airborne: false,
    useClawSocket: true,
    idleBob: 2.2, idleSpine: 1.6, idleHead: 1.4, idleWeapon: 2.8, idleWing: 3, idleTail: 5, idleFrames: 72,
    strikeKind: 'field', strikeTitle: 'Địa Chấn Trọng Chùy', strikeGap: 176,
    strikeCrouchY: 14, strikeLungeX: 10, strikeArcY: -18, strikeTorsoWind: -12, strikeTorsoHit: 16, strikeWeaponWind: -28, strikeWeaponHit: 30,
    castKind: 'field', castTitle: 'Nham Thạch Bộc Phá', castLiftY: -16, castTorsoBack: -14, castTorsoFwd: 14, castWeaponLift: -26, castWingFlare: 12,
    rageKind: 'field', rageTitle: 'Song Đập Nứt Đất', rageGap: 170, rageDoubleBeat: true, rageLiftY: -24, rageTorsoSnap: 20, rageWeaponArc: 34,
    ultKind: 'field', ultTitle: 'Sơn Băng Địa Liệt', ultGap: 175, ultAscendY: -34, ultBackArch: -16, ultReleaseFwd: 22, ultWeaponRaise: -34, ultWingSpread: 20,
    guardTitle: 'Bất Động Thiết Bích', guardCrouchY: 12, guardLean: -5, guardWeapon: 16, hitRecoilX: -8, hitTilt: -8,
  },
  predator_feral_pounce: {
    airborne: false,
    useClawSocket: true,
    useEmitterOnHead: true,
    idleBob: 4.5, idleSpine: 3.4, idleHead: -3.2, idleWeapon: 6, idleWing: 5, idleTail: 16, idleFrames: 50,
    strikeKind: 'dash', strikeTitle: 'Mãnh Thú Phốc Trảo', strikeGap: 150,
    strikeCrouchY: 18, strikeLungeX: 18, strikeArcY: -22, strikeTorsoWind: -15, strikeTorsoHit: 22, strikeWeaponWind: -26, strikeWeaponHit: 34,
    castKind: 'wave', castTitle: 'Hống Khiếu Xung Ba', castLiftY: -12, castTorsoBack: -16, castTorsoFwd: 15, castWeaponLift: -18, castWingFlare: 14,
    rageKind: 'dash', rageTitle: 'Cuồng Trảo Liên Kích', rageGap: 144, rageDoubleBeat: true, rageLiftY: -24, rageTorsoSnap: 24, rageWeaponArc: 38,
    ultKind: 'dash', ultTitle: 'Huyết Nguyệt Bá Vương', ultGap: 148, ultAscendY: -38, ultBackArch: -20, ultReleaseFwd: 26, ultWeaponRaise: -32, ultWingSpread: 22,
    guardTitle: 'Phục Thân Thủ Thế', guardCrouchY: 14, guardLean: -10, guardWeapon: 18, hitRecoilX: -15, hitTilt: -15,
  },
  serpent_tidal_coil: {
    airborne: true,
    useEmitterOnHead: true,
    idleBob: 9.5, idleSpine: 5.5, idleHead: -5.0, idleWeapon: 8, idleWing: 10, idleTail: 20, idleFrames: 64,
    strikeKind: 'dash', strikeTitle: 'Thủy Xà Đột Tập', strikeGap: 164,
    strikeCrouchY: 10, strikeLungeX: 18, strikeArcY: -16, strikeTorsoWind: -18, strikeTorsoHit: 20, strikeWeaponWind: -22, strikeWeaponHit: 28,
    castKind: 'wave', castTitle: 'Thương Hải Long Quyển', castLiftY: -20, castTorsoBack: -16, castTorsoFwd: 16, castWeaponLift: -24, castWingFlare: 20,
    rageKind: 'wave', rageTitle: 'Bàn Long Cuộn Sóng', rageGap: 162, rageDoubleBeat: true, rageLiftY: -26, rageTorsoSnap: 22, rageWeaponArc: 30,
    ultKind: 'wave', ultTitle: 'Thâm Uyên Nộ Triều', ultGap: 168, ultAscendY: -44, ultBackArch: -22, ultReleaseFwd: 24, ultWeaponRaise: -30, ultWingSpread: 28,
    guardTitle: 'Thủy Mạc Bàn Cuộn', guardCrouchY: 6, guardLean: -11, guardWeapon: 18, hitRecoilX: -14, hitTilt: -16,
  },
  valkyrie_aerial_swoop: {
    airborne: true,
    useWingSocket: true,
    idleBob: 11, idleSpine: 3.2, idleHead: -2.4, idleWeapon: 4.5, idleWing: 19, idleTail: 12, idleFrames: 54,
    strikeKind: 'dash', strikeTitle: 'Thiên Dực Phủ Xung', strikeGap: 162,
    strikeCrouchY: -14, strikeLungeX: 18, strikeArcY: 14, strikeTorsoWind: -14, strikeTorsoHit: 22, strikeWeaponWind: -28, strikeWeaponHit: 34,
    castKind: 'wave', castTitle: 'Thánh Vũ Quang Trận', castLiftY: -26, castTorsoBack: -12, castTorsoFwd: 14, castWeaponLift: -26, castWingFlare: 32,
    rageKind: 'dash', rageTitle: 'Bạch Dực Liên Trảm', rageGap: 154, rageDoubleBeat: true, rageLiftY: -28, rageTorsoSnap: 24, rageWeaponArc: 36,
    ultKind: 'wave', ultTitle: 'Thiên Sứ Phán Quyết', ultGap: 166, ultAscendY: -52, ultBackArch: -18, ultReleaseFwd: 20, ultWeaponRaise: -36, ultWingSpread: 38,
    guardTitle: 'Thánh Dực Hộ Thuẫn', guardCrouchY: -6, guardLean: -8, guardWeapon: 22, hitRecoilX: -14, hitTilt: -15,
  },
  arcanist_mystic_channel: {
    airborne: true,
    useOffhandSocket: true,
    idleBob: 9, idleSpine: 2.6, idleHead: -2.0, idleWeapon: 5.5, idleWing: 11, idleTail: 11, idleFrames: 66,
    strikeKind: 'wave', strikeTitle: 'Ma Pháp Quang Đạn', strikeGap: 188,
    strikeCrouchY: -6, strikeLungeX: 8, strikeArcY: -10, strikeTorsoWind: -12, strikeTorsoHit: 14, strikeWeaponWind: -24, strikeWeaponHit: 26,
    castKind: 'wave', castTitle: 'Tinh Tú Pháp Trận', castLiftY: -24, castTorsoBack: -15, castTorsoFwd: 16, castWeaponLift: -30, castWingFlare: 22,
    rageKind: 'wave', rageTitle: 'Song Ấn Ma Bộc', rageGap: 184, rageDoubleBeat: true, rageLiftY: -30, rageTorsoSnap: 18, rageWeaponArc: 32,
    ultKind: 'wave', ultTitle: 'Hư Không Thiên Phạt', ultGap: 192, ultAscendY: -48, ultBackArch: -22, ultReleaseFwd: 22, ultWeaponRaise: -36, ultWingSpread: 32,
    guardTitle: 'Kết Giới Ma Thuẫn', guardCrouchY: -4, guardLean: -6, guardWeapon: 20, hitRecoilX: -13, hitTilt: -14,
  },
  pugilist_meteor_combo: {
    airborne: false,
    useClawSocket: true,
    useOffhandSocket: true,
    idleBob: 5.2, idleSpine: 4.0, idleHead: -2.6, idleWeapon: 8, idleWing: 5, idleTail: 11, idleFrames: 44,
    strikeKind: 'dash', strikeTitle: 'Toái Tinh Chính Quyền', strikeGap: 146,
    strikeCrouchY: 14, strikeLungeX: 18, strikeArcY: -6, strikeTorsoWind: -16, strikeTorsoHit: 22, strikeWeaponWind: -30, strikeWeaponHit: 36,
    castKind: 'wave', castTitle: 'Khí Kình Xung Ba', castLiftY: -8, castTorsoBack: -14, castTorsoFwd: 18, castWeaponLift: -22, castWingFlare: 14,
    rageKind: 'dash', rageTitle: 'Tứ Liên Loạn Quyền', rageGap: 142, rageDoubleBeat: true, rageLiftY: -12, rageTorsoSnap: 26, rageWeaponArc: 40,
    ultKind: 'dash', ultTitle: 'Bá Long Thiên Phá Quyền', ultGap: 146, ultAscendY: -30, ultBackArch: -18, ultReleaseFwd: 28, ultWeaponRaise: -34, ultWingSpread: 22,
    guardTitle: 'Thiết Sơn Kháo Thủ', guardCrouchY: 12, guardLean: -8, guardWeapon: 22, hitRecoilX: -12, hitTilt: -12,
  },
  assassin_shadow_blink: {
    airborne: false,
    useOffhandSocket: true,
    idleBob: 4.8, idleSpine: 4.5, idleHead: -3.5, idleWeapon: 7.5, idleWing: 6, idleTail: 14, idleFrames: 42,
    strikeKind: 'dash', strikeTitle: 'Ảnh Bộ Đoạn Hầu', strikeGap: 144,
    strikeCrouchY: 18, strikeLungeX: 22, strikeArcY: -10, strikeTorsoWind: -16, strikeTorsoHit: 24, strikeWeaponWind: -34, strikeWeaponHit: 38,
    castKind: 'dash', castTitle: 'Huyết Ảnh Xuyên Tâm', castLiftY: -12, castTorsoBack: -14, castTorsoFwd: 22, castWeaponLift: -28, castWingFlare: 16,
    rageKind: 'dash', rageTitle: 'Thập Tự Ảnh Trảm', rageGap: 138, rageDoubleBeat: true, rageLiftY: -18, rageTorsoSnap: 26, rageWeaponArc: 42,
    ultKind: 'dash', ultTitle: 'Lục Ảnh Đoạt Mệnh', ultGap: 142, ultAscendY: -36, ultBackArch: -18, ultReleaseFwd: 28, ultWeaponRaise: -38, ultWingSpread: 26,
    guardTitle: 'Ẩn Thân Phản Kích', guardCrouchY: 16, guardLean: -12, guardWeapon: 24, hitRecoilX: -16, hitTilt: -16,
  },
  warden_aegis_bastion: {
    airborne: false,
    idleBob: 2.4, idleSpine: 1.8, idleHead: -1.4, idleWeapon: 3.2, idleWing: 4, idleTail: 6, idleFrames: 68,
    strikeKind: 'dash', strikeTitle: 'Thuẫn Kích Trọng Trảm', strikeGap: 164,
    strikeCrouchY: 10, strikeLungeX: 14, strikeArcY: -4, strikeTorsoWind: -12, strikeTorsoHit: 16, strikeWeaponWind: -24, strikeWeaponHit: 28,
    castKind: 'field', castTitle: 'Thánh Vực Chấn Động', castLiftY: -12, castTorsoBack: -10, castTorsoFwd: 14, castWeaponLift: -24, castWingFlare: 16,
    rageKind: 'field', rageTitle: 'Pháo Đài Phản Chấn', rageGap: 160, rageDoubleBeat: true, rageLiftY: -16, rageTorsoSnap: 18, rageWeaponArc: 30,
    ultKind: 'field', ultTitle: 'Thần Khiên Phán Quyết', ultGap: 166, ultAscendY: -28, ultBackArch: -14, ultReleaseFwd: 20, ultWeaponRaise: -32, ultWingSpread: 24,
    guardTitle: 'Tuyệt Đối Thánh Thuẫn', guardCrouchY: 11, guardLean: -5, guardWeapon: 24, hitRecoilX: -8, hitTilt: -9,
  },
  wyvern_draconic_breath: {
    airborne: true,
    useWingSocket: true,
    useClawSocket: true,
    useEmitterOnHead: true,
    idleBob: 10, idleSpine: 3.8, idleHead: -3.2, idleWeapon: 5, idleWing: 22, idleTail: 16, idleFrames: 58,
    strikeKind: 'dash', strikeTitle: 'Long Trảo Phá Không', strikeGap: 160,
    strikeCrouchY: -12, strikeLungeX: 18, strikeArcY: 12, strikeTorsoWind: -15, strikeTorsoHit: 21, strikeWeaponWind: -26, strikeWeaponHit: 32,
    castKind: 'wave', castTitle: 'Long Tức Phần Thiên', castLiftY: -22, castTorsoBack: -18, castTorsoFwd: 18, castWeaponLift: -22, castWingFlare: 34,
    rageKind: 'wave', rageTitle: 'Bạo Long Cuồng Tức', rageGap: 158, rageDoubleBeat: true, rageLiftY: -30, rageTorsoSnap: 22, rageWeaponArc: 32,
    ultKind: 'wave', ultTitle: 'Diệt Thế Long Hoàng', ultGap: 164, ultAscendY: -54, ultBackArch: -22, ultReleaseFwd: 24, ultWeaponRaise: -34, ultWingSpread: 40,
    guardTitle: 'Long Dực Hộ Thân', guardCrouchY: -6, guardLean: -10, guardWeapon: 20, hitRecoilX: -14, hitTilt: -14,
  },
  druid_thorn_whip: {
    airborne: false,
    idleBob: 4.2, idleSpine: 3.6, idleHead: -2.5, idleWeapon: 6.5, idleWing: 9, idleTail: 14, idleFrames: 62,
    strikeKind: 'wave', strikeTitle: 'Đằng Mạn Tiên Kích', strikeGap: 178,
    strikeCrouchY: 9, strikeLungeX: 12, strikeArcY: -8, strikeTorsoWind: -14, strikeTorsoHit: 18, strikeWeaponWind: -28, strikeWeaponHit: 32,
    castKind: 'field', castTitle: 'Thần Mộc Triệu Hoán', castLiftY: -16, castTorsoBack: -14, castTorsoFwd: 14, castWeaponLift: -26, castWingFlare: 20,
    rageKind: 'field', rageTitle: 'Kinh Cức Phược Địa', rageGap: 174, rageDoubleBeat: true, rageLiftY: -20, rageTorsoSnap: 20, rageWeaponArc: 34,
    ultKind: 'field', ultTitle: 'Thế Giới Thụ Bộc Nở', ultGap: 180, ultAscendY: -40, ultBackArch: -18, ultReleaseFwd: 20, ultWeaponRaise: -34, ultWingSpread: 30,
    guardTitle: 'Mộc Giáp Sinh Cơ', guardCrouchY: 8, guardLean: -7, guardWeapon: 20, hitRecoilX: -12, hitTilt: -13,
  },
  arachnid_venom_dart: {
    airborne: false,
    useClawSocket: true,
    idleBob: 4.4, idleSpine: 3.2, idleHead: -3.4, idleWeapon: 7, idleWing: 6, idleTail: 18, idleFrames: 46,
    strikeKind: 'dash', strikeTitle: 'Độc Châm Ám Tập', strikeGap: 152,
    strikeCrouchY: 15, strikeLungeX: 19, strikeArcY: -12, strikeTorsoWind: -14, strikeTorsoHit: 21, strikeWeaponWind: -28, strikeWeaponHit: 34,
    castKind: 'wave', castTitle: 'Kịch Độc Phun Xạ', castLiftY: -10, castTorsoBack: -15, castTorsoFwd: 16, castWeaponLift: -24, castWingFlare: 14,
    rageKind: 'dash', rageTitle: 'Bách Độc Liên Châm', rageGap: 146, rageDoubleBeat: true, rageLiftY: -16, rageTorsoSnap: 22, rageWeaponArc: 36,
    ultKind: 'field', ultTitle: 'Thiên Võng Độc Vực', ultGap: 158, ultAscendY: -34, ultBackArch: -18, ultReleaseFwd: 22, ultWeaponRaise: -32, ultWingSpread: 24,
    guardTitle: 'Kết Võng Tự Vệ', guardCrouchY: 13, guardLean: -9, guardWeapon: 18, hitRecoilX: -14, hitTilt: -14,
  },
  sovereign_astral_emblem: {
    airborne: true,
    useOffhandSocket: true,
    idleBob: 10.5, idleSpine: 2.4, idleHead: -1.8, idleWeapon: 6, idleWing: 16, idleTail: 14, idleFrames: 64,
    strikeKind: 'wave', strikeTitle: 'Tinh Quang Cộng Hưởng', strikeGap: 190,
    strikeCrouchY: -8, strikeLungeX: 8, strikeArcY: -12, strikeTorsoWind: -10, strikeTorsoHit: 14, strikeWeaponWind: -22, strikeWeaponHit: 26,
    castKind: 'wave', castTitle: 'Nhật Thực Quang Luân', castLiftY: -26, castTorsoBack: -14, castTorsoFwd: 16, castWeaponLift: -28, castWingFlare: 26,
    rageKind: 'wave', rageTitle: 'Lăng Kính Xoay Chuyển', rageGap: 186, rageDoubleBeat: true, rageLiftY: -32, rageTorsoSnap: 18, rageWeaponArc: 32,
    ultKind: 'wave', ultTitle: 'Thái Dương Hắc Động', ultGap: 194, ultAscendY: -50, ultBackArch: -20, ultReleaseFwd: 20, ultWeaponRaise: -36, ultWingSpread: 36,
    guardTitle: 'Thánh Ấn Bất Xâm', guardCrouchY: -6, guardLean: -6, guardWeapon: 18, hitRecoilX: -12, hitTilt: -12,
  },
  raiju_thunder_flash: {
    airborne: false,
    useClawSocket: true,
    idleBob: 5.0, idleSpine: 4.2, idleHead: -3.0, idleWeapon: 7, idleWing: 8, idleTail: 19, idleFrames: 42,
    strikeKind: 'dash', strikeTitle: 'Lôi Thiểm Đột Kích', strikeGap: 148,
    strikeCrouchY: 16, strikeLungeX: 21, strikeArcY: -16, strikeTorsoWind: -16, strikeTorsoHit: 23, strikeWeaponWind: -28, strikeWeaponHit: 36,
    castKind: 'wave', castTitle: 'Điện Hồ Xung Kích', castLiftY: -14, castTorsoBack: -14, castTorsoFwd: 18, castWeaponLift: -26, castWingFlare: 18,
    rageKind: 'dash', rageTitle: 'Cửu Thiểm Lôi Bộc', rageGap: 144, rageDoubleBeat: true, rageLiftY: -24, rageTorsoSnap: 25, rageWeaponArc: 38,
    ultKind: 'field', ultTitle: 'Cửu Thiên Lôi Ngục', ultGap: 152, ultAscendY: -44, ultBackArch: -18, ultReleaseFwd: 24, ultWeaponRaise: -34, ultWingSpread: 28,
    guardTitle: 'Từ Trường Hộ Giáp', guardCrouchY: 11, guardLean: -9, guardWeapon: 20, hitRecoilX: -15, hitTilt: -15,
  },
  siren_megiddo_grace: {
    airborne: true,
    useWingSocket: true,
    useOffhandSocket: true,
    idleBob: 10, idleSpine: 3.4, idleHead: -2.6, idleWeapon: 6, idleWing: 15, idleTail: 17, idleFrames: 60,
    strikeKind: 'wave', strikeTitle: 'Thủy Tiễn Xuyên Tâm', strikeGap: 186,
    strikeCrouchY: -8, strikeLungeX: 10, strikeArcY: -10, strikeTorsoWind: -12, strikeTorsoHit: 16, strikeWeaponWind: -24, strikeWeaponHit: 28,
    castKind: 'wave', castTitle: 'Thủy Kính Khúc Xạ', castLiftY: -24, castTorsoBack: -14, castTorsoFwd: 16, castWeaponLift: -28, castWingFlare: 24,
    rageKind: 'wave', rageTitle: 'Liên Hoàn Thủy Quang', rageGap: 182, rageDoubleBeat: true, rageLiftY: -30, rageTorsoSnap: 20, rageWeaponArc: 32,
    ultKind: 'wave', ultTitle: 'Thần Chi Nộ Megiddo', ultGap: 190, ultAscendY: -50, ultBackArch: -20, ultReleaseFwd: 22, ultWeaponRaise: -36, ultWingSpread: 34,
    guardTitle: 'Thủy Kính Phản Quang', guardCrouchY: -6, guardLean: -7, guardWeapon: 20, hitRecoilX: -13, hitTilt: -13,
  },
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function smoothStep(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function sampleKeys(keys: PoseKey[], frame: number): Required<PoseKey> {
  let prev = keys[0]
  let next = keys[keys.length - 1]
  for (let i = 0; i < keys.length - 1; i++) {
    if (frame >= keys[i].f && frame <= keys[i + 1].f) {
      prev = keys[i]
      next = keys[i + 1]
      break
    }
  }
  const span = Math.max(1, next.f - prev.f)
  const u = smoothStep((frame - prev.f) / span)
  return {
    f: frame,
    approach: lerp(prev.approach ?? 0, next.approach ?? 0, u),
    dx: lerp(prev.dx ?? 0, next.dx ?? 0, u),
    dy: lerp(prev.dy ?? 0, next.dy ?? 0, u),
    spine: lerp(prev.spine ?? 0, next.spine ?? 0, u),
    head: lerp(prev.head ?? 0, next.head ?? 0, u),
    weapon: lerp(prev.weapon ?? 0, next.weapon ?? 0, u),
    wing: lerp(prev.wing ?? 0, next.wing ?? 0, u),
    tail: lerp(prev.tail ?? 0, next.tail ?? 0, u),
    leadLeg: lerp(prev.leadLeg ?? 0, next.leadLeg ?? 0, u),
    rearLeg: lerp(prev.rearLeg ?? 0, next.rearLeg ?? 0, u),
    scaleY: lerp(prev.scaleY ?? 1, next.scaleY ?? 1, u),
  }
}

function bakePieceMatrix(
  spineOrigin: [number, number],
  pivot: [number, number],
  dx: number,
  dy: number,
  spineRad: number,
  localRad: number,
  scaleY: number,
  plantedWeight: number,
): [number, number, number, number, number, number] {
  const sx = spineOrigin[0]
  const sy = spineOrigin[1]
  const rx = pivot[0] - sx
  const ry = pivot[1] - sy
  const cs = Math.cos(spineRad)
  const ss = Math.sin(spineRad)
  // World position of child pivot under torso spine transform, blended toward planted anchor when grounded.
  const freeTx = sx + dx + rx * cs - ry * ss
  const freeTy = sy + dy + rx * ss + ry * cs
  const tx = lerp(freeTx, pivot[0] + dx * 0.15, plantedWeight)
  const ty = lerp(freeTy, pivot[1], plantedWeight)
  const totalRad = spineRad * (1 - plantedWeight * 0.78) + localRad
  const ca = Math.cos(totalRad)
  const sa = Math.sin(totalRad)
  return [ca, sa, -sa * scaleY, ca * scaleY, tx, ty]
}

function bakeClip(
  spec: ClipSpec,
  pivots: [number, number][],
  spineOrigin: [number, number],
  grounded: boolean,
  dir: 1 | -1,
): MotionClip {
  const totalFrames = spec.keys[spec.keys.length - 1].f + 1
  const frames: number[][] = []
  for (let f = 0; f < totalFrames; f++) {
    const p = sampleKeys(spec.keys, f)
    const approach = spec.kind === 'dash' ? Math.max(0, Math.min(1, p.approach)) : 0
    const dx = p.dx * dir
    const dy = p.dy
    const spineRad = p.spine * dir * RAD
    const airborneNow = !grounded || Math.abs(dy) > 10 || approach > 0.12
    const legPlant = airborneNow ? 0 : 0.38

    const row: number[] = [Number(approach.toFixed(4))]
    // Keep internal limb differentials smooth relative to spine so the continuous mesh never pinches
    // while preserving 100% unclamped whole-body spine lean, leap, crouch, and recoil motion.
    const localRads = [
      p.rearLeg * 0.52 * dir * RAD, // 0: rearLeg
      p.leadLeg * 0.52 * dir * RAD, // 1: leadLeg
      p.tail * 0.62 * dir * RAD, // 2: tail
      p.wing * 0.62 * dir * RAD, // 3: wing
      0, // 4: torso
      p.head * 0.58 * dir * RAD, // 5: head
      p.weapon * 0.58 * dir * RAD, // 6: weaponArm
    ]
    for (let i = 0; i < pivots.length; i++) {
      const planted = i <= 1 ? legPlant : 0
      const m = bakePieceMatrix(spineOrigin, pivots[i], dx, dy, spineRad, localRads[i], p.scaleY, planted)
      for (const n of m) row.push(Number(n.toFixed(4)))
    }
    frames.push(row)
  }
  return {
    title: spec.title,
    kind: spec.kind,
    wind: spec.wind,
    release: spec.release,
    contact: spec.contact,
    gap: spec.gap,
    frames,
  }
}

const performanceCache = new Map<string, Performance>()

export function clearAnatomicalPerformanceCache() {
  performanceCache.clear()
}

/**
 * Compiles a unique, seam-free 7-bone, 8-clip `Performance` tailored to this Pet's
 * real pixel silhouette, evolution form, combat role, motion rig, and delivery style.
 */
export function compileAnatomicalPerformance(
  spec: AnatomicalCompileSpec,
  wholeSprite: Texture | undefined,
): Performance {
  const bespokeEntry = spec.bespokeEntry ?? getBespokePetEntry(spec.id)
  const texKey = wholeSprite ? `${wholeSprite.width}x${wholeSprite.height}:${wholeSprite.uid}` : 'headless'
  const cacheKey = `${spec.id}|${bespokeEntry ? `bespoke:${bespokeEntry.rig.stance}` : 'anat'}|${spec.delivery ?? ''}|${spec.motionRig ?? ''}|${spec.combatRole ?? ''}|${texKey}`
  const cached = performanceCache.get(cacheKey)
  if (cached) return cached

  if (bespokeEntry) {
    const bespokePerf = compileBespokePerformance(
      bespokeEntry,
      spec.nativeFacing ?? 'right',
      spec.rig_archetype,
      spec.rank,
      spec.form,
      texKey,
      spec.layerPivots,
    )
    performanceCache.set(cacheKey, bespokePerf)
    return bespokePerf
  }

  const anatomy = analyzePetAnatomy(wholeSprite, spec.nativeFacing, spec.rig_archetype)
  const familyId = selectMotionFamily(spec, anatomy)
  const fam = FAMILY_BLUEPRINTS[familyId]
  const h = fnv1a(`${spec.id}:${familyId}:${spec.rank}:${spec.form}`)

  // Individualize every Pet's motion amplitude, tempo, and cadence by rank, form & deterministic hash.
  const formAmp = spec.form === 3 ? 1.1 : spec.form === 2 ? 1.0 : 0.91
  const rankAmp = 0.94 + (getRankIndex(spec.rank) / 10) * 0.16
  const tierAmp = Math.max(0.86, Math.min(1.18, formAmp * rankAmp))
  const jitter = 0.88 + ((h & 0x1f) / 31) * 0.24 // 0.88..1.12
  const altSign = ((h >>> 5) & 1) === 0 ? 1 : -1
  const amp = tierAmp * jitter
  const dir: 1 | -1 = spec.nativeFacing === 'left' ? -1 : 1
  const grounded = !fam.airborne && spec.rig_archetype !== 'flyer' && spec.motionRig !== 'floating_hover'

  const pieces: MotionPiece[] = [
    boxToPiece('rearLeg', 'body', anatomy.rearLegPivot, anatomy.rearLegBox),
    boxToPiece('leadLeg', 'body', anatomy.leadLegPivot, anatomy.leadLegBox),
    boxToPiece('tail', 'body', anatomy.tailPivot, anatomy.tailBox),
    boxToPiece('wing', 'body', anatomy.wingPivot, anatomy.wingBox),
    boxToPiece('torso', 'body', anatomy.torsoPivot, anatomy.torsoBox),
    boxToPiece('head', 'head', anatomy.headPivot, anatomy.headBox),
    boxToPiece('weaponArm', 'body', anatomy.weaponPivot, anatomy.weaponBox),
  ]
  const pivots: [number, number][] = [
    anatomy.rearLegPivot,
    anatomy.leadLegPivot,
    anatomy.tailPivot,
    anatomy.wingPivot,
    anatomy.torsoPivot,
    anatomy.headPivot,
    anatomy.weaponPivot,
  ]
  const spineOrigin = anatomy.torsoPivot

  // 1. Idle (unique periodic stance, breathing, wingbeat / hover / tail inertia)
  const idleEnd = fam.idleFrames
  const q1 = Math.round(idleEnd * 0.25)
  const q2 = Math.round(idleEnd * 0.5)
  const q3 = Math.round(idleEnd * 0.75)
  const idleSpec: ClipSpec = {
    title: 'Thế Chờ',
    kind: 'body',
    wind: 0,
    release: 0,
    contact: idleEnd,
    gap: fam.strikeGap,
    keys: [
      { f: 0, dx: 0, dy: 0, spine: 0, head: 0, weapon: 0, wing: 0, tail: 0, leadLeg: 0, rearLeg: 0, scaleY: 1 },
      {
        f: q1,
        dx: 1.5 * altSign,
        dy: -fam.idleBob * amp,
        spine: -fam.idleSpine * amp,
        head: fam.idleHead * amp,
        weapon: -fam.idleWeapon * amp,
        wing: -fam.idleWing * amp,
        tail: fam.idleTail * amp,
        leadLeg: grounded ? 0 : 6,
        rearLeg: grounded ? 0 : -5,
        scaleY: 1.018,
      },
      {
        f: q2,
        dx: 0,
        dy: fam.idleBob * 0.45 * amp,
        spine: fam.idleSpine * 0.7 * amp,
        head: -fam.idleHead * 0.8 * amp,
        weapon: fam.idleWeapon * 0.85 * amp,
        wing: fam.idleWing * 0.9 * amp,
        tail: -fam.idleTail * 0.85 * amp,
        leadLeg: grounded ? 0 : -4,
        rearLeg: grounded ? 0 : 4,
        scaleY: 0.985,
      },
      {
        f: q3,
        dx: -1.4 * altSign,
        dy: -fam.idleBob * 0.6 * amp,
        spine: -fam.idleSpine * 0.5 * amp,
        head: fam.idleHead * 0.65 * amp,
        weapon: -fam.idleWeapon * 0.55 * amp,
        wing: -fam.idleWing * 0.65 * amp,
        tail: fam.idleTail * 0.6 * amp,
        leadLeg: grounded ? 0 : 4,
        rearLeg: grounded ? 0 : -3,
        scaleY: 1.012,
      },
      { f: idleEnd, dx: 0, dy: 0, spine: 0, head: 0, weapon: 0, wing: 0, tail: 0, leadLeg: 0, rearLeg: 0, scaleY: 1 },
    ],
  }

  // 2. Sword Strike (distinct crisp physical strike per motion family)
  const strikeSpec: ClipSpec = {
    title: fam.strikeTitle,
    kind: fam.strikeKind,
    wind: 6,
    release: 9,
    contact: 13,
    gap: fam.strikeGap,
    keys: [
      { f: 0 },
      {
        f: 6,
        approach: 0,
        dx: -7 * amp,
        dy: fam.strikeCrouchY * amp,
        spine: fam.strikeTorsoWind * amp,
        head: -fam.strikeTorsoWind * 0.45,
        weapon: fam.strikeWeaponWind * amp,
        wing: -fam.castWingFlare * 0.6,
        tail: -16 * amp,
        leadLeg: -10,
        rearLeg: 12,
        scaleY: 0.96,
      },
      {
        f: 9,
        approach: fam.strikeKind === 'dash' ? 0.48 : 0,
        dx: fam.strikeLungeX * 0.45,
        dy: fam.strikeArcY * amp,
        spine: fam.strikeTorsoHit * 0.35,
        head: -4,
        weapon: fam.strikeWeaponWind * 0.5,
        wing: fam.castWingFlare * 0.5,
        tail: 12 * amp,
        leadLeg: 16,
        rearLeg: -14,
        scaleY: 1.04,
      },
      {
        f: 13,
        approach: fam.strikeKind === 'dash' ? 1 : 0,
        dx: fam.strikeLungeX * amp,
        dy: (fam.strikeKind === 'field' ? 10 : fam.strikeArcY * 0.4) * amp,
        spine: fam.strikeTorsoHit * amp,
        head: -fam.strikeTorsoHit * 0.32,
        weapon: fam.strikeWeaponHit * amp,
        wing: fam.castWingFlare * 0.8,
        tail: 22 * amp,
        leadLeg: 12,
        rearLeg: -18,
        scaleY: 0.97,
      },
      {
        f: 18,
        approach: fam.strikeKind === 'dash' ? 1 : 0,
        dx: fam.strikeLungeX * 0.55,
        dy: 4,
        spine: fam.strikeTorsoHit * 0.55,
        head: -3,
        weapon: fam.strikeWeaponHit * 0.72,
        wing: 8,
        tail: 10,
        leadLeg: 5,
        rearLeg: -6,
        scaleY: 1,
      },
      { f: 27, approach: fam.strikeKind === 'dash' ? 1 : 0 },
    ],
  }

  // 3. Elemental Cast (distinct elemental projection / breath / rune cast)
  const castSpec: ClipSpec = {
    title: fam.castTitle,
    kind: fam.castKind,
    wind: 8,
    release: 12,
    contact: 16,
    gap: Math.min(240, fam.strikeGap + 14),
    keys: [
      { f: 0 },
      {
        f: 8,
        approach: 0,
        dx: -9 * amp,
        dy: fam.castLiftY * amp,
        spine: fam.castTorsoBack * amp,
        head: -10 * amp,
        weapon: fam.castWeaponLift * amp,
        wing: -fam.castWingFlare * amp,
        tail: -18 * amp,
        leadLeg: -12,
        rearLeg: 10,
        scaleY: 1.04,
      },
      {
        f: 12,
        approach: fam.castKind === 'dash' ? 0.62 : 0,
        dx: 6 * amp,
        dy: fam.castLiftY * 0.55 * amp,
        spine: fam.castTorsoFwd * 0.5 * amp,
        head: 5,
        weapon: 10 * amp,
        wing: fam.castWingFlare * 0.7 * amp,
        tail: 14 * amp,
        leadLeg: 10,
        rearLeg: -12,
        scaleY: 1.02,
      },
      {
        f: 16,
        approach: fam.castKind === 'dash' ? 1 : 0,
        dx: 13 * amp,
        dy: (fam.castKind === 'field' ? 10 : -4) * amp,
        spine: fam.castTorsoFwd * amp,
        head: -6 * amp,
        weapon: 26 * amp,
        wing: fam.castWingFlare * amp,
        tail: 22 * amp,
        leadLeg: 14,
        rearLeg: -14,
        scaleY: 0.98,
      },
      {
        f: 23,
        approach: fam.castKind === 'dash' ? 1 : 0,
        dx: 5,
        dy: 0,
        spine: 5,
        head: -2,
        weapon: 10,
        wing: 8,
        tail: 8,
      },
      { f: 31, approach: fam.castKind === 'dash' ? 1 : 0 },
    ],
  }

  // 4. Rage Skill (furious multi-beat signature burst)
  const rageSpec: ClipSpec = {
    title: fam.rageTitle,
    kind: fam.rageKind,
    wind: 9,
    release: 14,
    contact: 19,
    gap: fam.rageGap,
    keys: [
      { f: 0 },
      {
        f: 6,
        approach: 0,
        dx: -8 * amp,
        dy: 12 * amp,
        spine: -14 * amp,
        head: 8 * amp,
        weapon: -28 * amp,
        wing: -22 * amp,
        tail: -20 * amp,
        leadLeg: -14,
        rearLeg: 14,
        scaleY: 0.94,
      },
      {
        f: 9,
        approach: fam.rageKind === 'dash' ? 0.22 : 0,
        dx: -4 * amp,
        dy: fam.rageLiftY * amp,
        spine: (fam.rageDoubleBeat ? 10 : -16) * amp,
        head: -8 * amp,
        weapon: (fam.rageDoubleBeat ? 22 : -34) * amp,
        wing: 22 * amp,
        tail: 16 * amp,
        leadLeg: 14,
        rearLeg: -12,
        scaleY: 1.06,
      },
      {
        f: 14,
        approach: fam.rageKind === 'dash' ? 0.72 : 0,
        dx: 8 * amp,
        dy: fam.rageLiftY * 0.7 * amp,
        spine: -10 * amp,
        head: -5 * amp,
        weapon: -30 * amp,
        wing: -16 * amp,
        tail: -18 * amp,
        leadLeg: -10,
        rearLeg: 14,
        scaleY: 1.03,
      },
      {
        f: 19,
        approach: fam.rageKind === 'dash' ? 1 : 0,
        dx: 16 * amp,
        dy: (fam.rageKind === 'field' ? 12 : -6) * amp,
        spine: fam.rageTorsoSnap * amp,
        head: -fam.rageTorsoSnap * 0.35,
        weapon: fam.rageWeaponArc * amp,
        wing: 28 * amp,
        tail: 26 * amp,
        leadLeg: 16,
        rearLeg: -18,
        scaleY: 0.96,
      },
      {
        f: 26,
        approach: fam.rageKind === 'dash' ? 1 : 0,
        dx: 7,
        dy: 3,
        spine: 10,
        head: -3,
        weapon: 18,
        wing: 12,
        tail: 12,
      },
      { f: 36, approach: fam.rageKind === 'dash' ? 1 : 0 },
    ],
  }

  // 5. Ultimate Card Cast (grand full-body ascension / invocation / execution cleave)
  const ultSpec: ClipSpec = {
    title: fam.ultTitle,
    kind: fam.ultKind,
    wind: 12,
    release: 17,
    contact: 22,
    gap: fam.ultGap,
    keys: [
      { f: 0 },
      {
        f: 6,
        approach: 0,
        dx: -8 * amp,
        dy: 14 * amp,
        spine: -12 * amp,
        head: 10 * amp,
        weapon: -24 * amp,
        wing: -22 * amp,
        tail: -18 * amp,
        leadLeg: -14,
        rearLeg: 14,
        scaleY: 0.93,
      },
      {
        f: 12,
        approach: fam.ultKind === 'dash' ? 0.2 : 0,
        dx: -12 * amp,
        dy: fam.ultAscendY * amp,
        spine: fam.ultBackArch * amp,
        head: -14 * amp,
        weapon: fam.ultWeaponRaise * amp,
        wing: -fam.ultWingSpread * amp,
        tail: -26 * amp,
        leadLeg: -16,
        rearLeg: -12,
        scaleY: 1.08,
      },
      {
        f: 17,
        approach: fam.ultKind === 'dash' ? 0.68 : 0,
        dx: 4 * amp,
        dy: fam.ultAscendY * 0.55 * amp,
        spine: fam.ultReleaseFwd * 0.45 * amp,
        head: -6 * amp,
        weapon: 12 * amp,
        wing: fam.ultWingSpread * 0.65 * amp,
        tail: 16 * amp,
        leadLeg: 14,
        rearLeg: -16,
        scaleY: 1.04,
      },
      {
        f: 22,
        approach: fam.ultKind === 'dash' ? 1 : 0,
        dx: 18 * amp,
        dy: (fam.ultKind === 'field' ? 14 : -8) * amp,
        spine: fam.ultReleaseFwd * amp,
        head: -fam.ultReleaseFwd * 0.35,
        weapon: 38 * amp,
        wing: fam.ultWingSpread * amp,
        tail: 28 * amp,
        leadLeg: 18,
        rearLeg: -20,
        scaleY: 0.96,
      },
      {
        f: 30,
        approach: fam.ultKind === 'dash' ? 1 : 0,
        dx: 9,
        dy: 2,
        spine: 11,
        head: -4,
        weapon: 20,
        wing: 14,
        tail: 14,
      },
      { f: 40, approach: fam.ultKind === 'dash' ? 1 : 0 },
    ],
  }

  // 6. Guard Buff (defensive stance / shield fold / wing shelter)
  const guardSpec: ClipSpec = {
    title: fam.guardTitle,
    kind: 'body',
    wind: 7,
    release: 10,
    contact: 14,
    gap: fam.strikeGap,
    keys: [
      { f: 0 },
      {
        f: 7,
        dx: -4 * amp,
        dy: fam.guardCrouchY * amp,
        spine: fam.guardLean * amp,
        head: 5 * amp,
        weapon: fam.guardWeapon * amp,
        wing: 18 * amp,
        tail: -12 * amp,
        leadLeg: -6,
        rearLeg: 8,
        scaleY: 0.96,
      },
      {
        f: 14,
        dx: 2 * amp,
        dy: (fam.guardCrouchY - 4) * amp,
        spine: (fam.guardLean * 0.4) * amp,
        head: -4 * amp,
        weapon: fam.guardWeapon * 1.15 * amp,
        wing: 24 * amp,
        tail: 10 * amp,
        scaleY: 1.02,
      },
      { f: 22, dx: 0, dy: 2, spine: -2, weapon: 10, wing: 10, tail: 4 },
      { f: 29 },
    ],
  }

  // 7. Hit Recoil
  const hitSpec: ClipSpec = {
    title: 'Trúng Đòn',
    kind: 'body',
    wind: 2,
    release: 4,
    contact: 6,
    gap: fam.strikeGap,
    keys: [
      { f: 0 },
      {
        f: 3,
        dx: fam.hitRecoilX * amp,
        dy: -7 * amp,
        spine: fam.hitTilt * amp,
        head: fam.hitTilt * 0.85 * amp,
        weapon: -18 * amp,
        wing: -16 * amp,
        tail: -18 * amp,
        leadLeg: 10,
        rearLeg: -10,
        scaleY: 0.95,
      },
      {
        f: 6,
        dx: fam.hitRecoilX * 0.7 * amp,
        dy: 4 * amp,
        spine: fam.hitTilt * 0.65 * amp,
        head: 10 * amp,
        weapon: -12 * amp,
        wing: 12 * amp,
        tail: 14 * amp,
      },
      { f: 12, dx: 2, dy: 2, spine: 4, head: -3, weapon: 6, tail: 6 },
      { f: 18 },
    ],
  }

  // 8. Faint Collapse
  const faintSpec: ClipSpec = {
    title: 'Gục Ngã',
    kind: 'body',
    wind: 5,
    release: 10,
    contact: 23,
    gap: fam.strikeGap,
    keys: [
      { f: 0 },
      { f: 5, dx: -6, dy: -4, spine: -8, head: -10, weapon: -12, wing: -12, tail: -10 },
      { f: 12, dx: -12, dy: 14, spine: -16, head: 14, weapon: 22, wing: 20, tail: 16, scaleY: 0.94 },
      { f: 23, dx: -18, dy: 28, spine: -24, head: 24, weapon: 34, wing: 28, tail: 22, scaleY: 0.88 },
    ],
  }

  const clipSpecs: Record<MotionCue, ClipSpec> = {
    idle: idleSpec,
    sword_strike: strikeSpec,
    elemental_cast: castSpec,
    rage_skill: rageSpec,
    card_cast: ultSpec,
    guard_buff: guardSpec,
    hit: hitSpec,
    faint: faintSpec,
  }
  const clips = Object.fromEntries(
    (Object.keys(clipSpecs) as MotionCue[]).map((cue) => [
      cue,
      bakeClip(clipSpecs[cue], pivots, spineOrigin, grounded, dir),
    ]),
  ) as Performance['clips']

  const weaponTipLocal: [number, number] = [
    anatomy.weaponTip[0] - anatomy.weaponPivot[0],
    anatomy.weaponTip[1] - anatomy.weaponPivot[1],
  ]
  const wingTipLocal: [number, number] = [
    anatomy.wingTip[0] - anatomy.wingPivot[0],
    anatomy.wingTip[1] - anatomy.wingPivot[1],
  ]
  const emitterIndex = fam.useEmitterOnHead ? 5 : 6
  const emitterTipLocal: [number, number] = fam.useEmitterOnHead
    ? [dir * anatomy.width * 0.14, -anatomy.height * 0.04]
    : weaponTipLocal

  const digest = deterministicHex64(cacheKey)
  const perf: Performance = {
    schema: 'pokiwar-performance/v1',
    fps: 30,
    hashes: { body: digest, head: digest },
    ...(grounded ? { sole: Math.round(anatomy.soleY) } : {}),
    pieces,
    edge: { index: 6, grip: [0, 0], tip: weaponTipLocal },
    emitter: { index: emitterIndex, grip: [0, 0], tip: emitterTipLocal },
    ...(fam.useClawSocket ? { claw: { index: 6, grip: [0, 0], tip: weaponTipLocal } } : {}),
    ...(fam.useWingSocket || anatomy.hasWingLobe
      ? {
          wingL: { index: 3, grip: [0, 0], tip: wingTipLocal },
          wingR: { index: 3, grip: [0, 0], tip: [wingTipLocal[0] * 0.65, wingTipLocal[1] * 0.85] },
        }
      : {}),
    ...(fam.useOffhandSocket
      ? { offhand: { index: 3, grip: [0, 0], tip: [dir * 18, -12] } }
      : {}),
    clips,
  }

  markCompiledPerformance(perf)
  performanceCache.set(cacheKey, perf)
  return perf
}
