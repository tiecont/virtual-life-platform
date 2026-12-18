import type { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { BespokePetEntry } from '../../combat/bespoke-registry'
import {
  RANK_PROFILES,
  type AtmosphereAllowance,
  type PetForm,
  type PetRank,
} from '../../combat/catalog'
import type { EventOf } from '../../combat/wire'
import type { BlenderRig } from '../blender-rig'
import type { DeliveryStage, SocketSample } from '../vfx-textures'

export const clamp = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (v: number) => {
  const t = clamp(v)
  return t * t * (3 - 2 * t)
}
export const easeOut = (v: number) => 1 - (1 - clamp(v)) ** 3

export type StrikeKind = EventOf<'pet_action_started'>['action_kind']

export interface RankGameFeelMetrics {
  readonly rank: PetRank
  readonly form: PetForm
  readonly order: number
  readonly hasUltimate: boolean
  readonly vfxScale: number
  readonly shakeMul: number
  readonly dimAlpha: number
  readonly hitstopMs: number
  readonly atmosphereAllowance: AtmosphereAllowance
  readonly maxEchoes: number
  readonly moteScale: number
  actionDimAlpha(actionKind: StrikeKind): number
}

const FORM_SCALE_MUL: Record<PetForm, number> = { 1: 0.94, 2: 1.0, 3: 1.06 }
const FORM_SHAKE_MUL: Record<PetForm, number> = { 1: 0.95, 2: 1.0, 3: 1.06 }
const FORM_HITSTOP_MUL: Record<PetForm, number> = { 1: 0.94, 2: 1.0, 3: 1.06 }

/**
 * Resolves monotonic 11-Rank × 3-Form VFX, camera, hit-stop, dim, and atmosphere budgets
 * purely from canonical `RANK_PROFILES` (100% data-driven, zero Pet-ID branching).
 */
export function resolveRankGameFeel(
  rank: PetRank = 'B',
  form: PetForm = 2,
): RankGameFeelMetrics {
  const safeRank: PetRank = rank in RANK_PROFILES ? rank : 'B'
  const safeForm: PetForm = form === 1 || form === 3 ? form : 2
  const profile = RANK_PROFILES[safeRank]
  const vfxScale = Number((profile.vfxScale * FORM_SCALE_MUL[safeForm]).toFixed(3))
  const shakeMul = Number((profile.shakeMul * FORM_SHAKE_MUL[safeForm]).toFixed(3))
  const hitstopMs = Math.round(profile.hitstopMs * FORM_HITSTOP_MUL[safeForm])
  const dimAlpha = profile.dimAlpha
  const maxEchoes =
    profile.order <= 1
      ? 0
      : profile.order === 2
        ? 1
        : profile.order <= 4
          ? 2
          : profile.order <= 6
            ? 3
            : 4
  const moteScale = Number((0.55 + (profile.order / 10) * 0.8 + (safeForm - 1) * 0.05).toFixed(3))

  return {
    rank: safeRank,
    form: safeForm,
    order: profile.order,
    hasUltimate: profile.hasUltimate,
    vfxScale,
    shakeMul,
    dimAlpha,
    hitstopMs,
    atmosphereAllowance: profile.atmosphereAllowance,
    maxEchoes,
    moteScale,
    actionDimAlpha(actionKind: StrikeKind): number {
      if (actionKind === 'sword_strike') return 0
      if (actionKind === 'elemental_cast') {
        return profile.hasUltimate ? Number(Math.min(0.18, dimAlpha * 0.24).toFixed(3)) : 0
      }
      if (actionKind === 'rage_skill') {
        if (!profile.hasUltimate) return dimAlpha
        return Number(Math.min(0.42, dimAlpha * 0.5).toFixed(3))
      }
      if (actionKind === 'card_cast') {
        return profile.hasUltimate ? dimAlpha : 0
      }
      return 0
    },
  }
}

export type DeliveryFormation =
  | 'greatsword_arc'
  | 'spear_hex_array'
  | 'sovereign_rain'
  | 'rapier_cross'
  | 'aegis_wall_cleave'
  | 'cathedral_cross'
  | 'electric_jaws'
  | 'magnetic_siphon'
  | 'railgun_matrix'
  | 'iaido_flash'
  | 'twin_crescent'
  | 'dragon_helix'
  | 'meteor_knuckle'
  | 'martial_barrage'
  | 'rising_geyser'
  | 'amethyst_claws'
  | 'faultline_spires'
  | 'orbital_geode'
  | 'stinger_dart'
  | 'venom_eruption'
  | 'hex_spiderweb'
  | 'spiral_bubbles'
  | 'whirlpool_vortex'
  | 'tsunami_deluge'
  | 'frost_paw_swipe'
  | 'ice_fang_wall'
  | 'whiteout_blizzard'
  | 'boomerang_leaves'
  | 'bramble_whips'
  | 'worldtree_cyclone'
  | 'figure8_wisps'
  | 'alchemy_prism'
  | 'canopy_dome'
  | 'thunder_sky_split'
  | 'glacial_breath_nova'
  | 'eclipse_corona'
  | 'primal_howl_pack'
  | 'obsidian_rift'

export type DeliveryRuneMode = 'floor' | 'caster_target' | 'vertical_shield' | 'sky_mandala' | 'eclipse'

export interface DeliverySignatureOverrides {
  readonly runeMode?: DeliveryRuneMode
  readonly projectileCount?: number
  readonly ribbonCount?: number
  readonly moteCount?: number
  readonly primaryScale?: number
  readonly impactSpin?: number
  readonly dramaticDim?: number
}

export interface DeliverySignature {
  readonly id: string
  readonly formation: DeliveryFormation
  readonly tierWeight: 1 | 2 | 3 | 4
  readonly runeMode: DeliveryRuneMode
  readonly projectileCount: number
  readonly ribbonCount: number
  readonly moteCount: number
  readonly primaryScale: number
  readonly primaryBlend: 'normal' | 'add' | 'screen'
  readonly impactSpin: number
  readonly dramaticDim: number
}

export interface DeliveryAttackContext {
  delivery?: string
  bespokeEntry?: BespokePetEntry
  effectiveRank?: PetRank
  petForm?: PetForm
  allowRankPreviewUltimate?: boolean
  vfxOverrides?: DeliverySignatureOverrides
  boardStyle?: string
  cinemaStyle?: string
  actionKind: StrikeKind
  world: Container
  back: Container
  front: Container
  backGfx: Graphics
  frontGfx: Graphics
  groundGfx: Graphics
  primarySprite?: Sprite
  runeSprite?: Sprite
  primaryTexture?: Texture
  impactTexture?: Texture
  runeTexture?: Texture
  weaponSamples?: readonly SocketSample[]
  offhandSamples?: readonly SocketSample[]
  motion?: BlenderRig
  homeX: number
  targetX: number
  dir: 1 | -1
  primary: number
  secondary: number
  backdropTint: number
  wind: number
  q: number
  decay: number
  emitted: number
  time: number
  echoes: { image: Container; birth: number }[]
  tintOverlay: Graphics
}

export interface DeliveryImpactContext {
  delivery?: string
  bespokeEntry?: BespokePetEntry
  effectiveRank?: PetRank
  petForm?: PetForm
  allowRankPreviewUltimate?: boolean
  vfxOverrides?: DeliverySignatureOverrides
  cinemaStyle?: string
  actionKind: StrikeKind
  flash: Graphics
  backFlash: Graphics
  frontContainer?: Container
  backContainer?: Container
  primaryTexture?: Texture
  impactTexture?: Texture
  runeTexture?: Texture
  targetX: number
  targetY: number
  pointX: number
  pointY: number
  recoil: 1 | -1
  primary: number
  secondary: number
  q: number
  flare: number
  charged: boolean
  shieldAbsorbed: number
  hpDamage: number
  elementRelation: 'advantage' | 'disadvantage' | 'neutral'
}

export interface DeliveryGuardContext {
  delivery?: string
  back: Container
  front: Container
  gfx: Graphics
  primaryTexture?: Texture
  runeTexture?: Texture
  cx: number
  cy: number
  primary: number
  secondary: number
  rise: number
  fade: number
  t: number
}

export interface ActionScaleMetrics {
  readonly scale: number
  readonly countMul: number
  readonly dimMul: number
  readonly intensity: number
}

export interface AttackFrame {
  readonly sig: DeliverySignature
  readonly act: ActionScaleMetrics
  readonly cinemaStyle?: string
  readonly backStage: DeliveryStage
  readonly frontStage: DeliveryStage
  readonly backGfx: Graphics
  readonly frontGfx: Graphics
  readonly groundGfx: Graphics
  readonly primaryTex?: Texture
  readonly impactTex?: Texture
  readonly homeX: number
  readonly targetX: number
  readonly span: number
  readonly casterY: number
  readonly targetY: number
  readonly floorY: number
  readonly dir: 1 | -1
  readonly primary: number
  readonly secondary: number
  readonly wind: number
  readonly q: number
  readonly energy: number
  readonly time: number
  readonly pSize: number
  readonly count: number
  readonly motes: number
}
