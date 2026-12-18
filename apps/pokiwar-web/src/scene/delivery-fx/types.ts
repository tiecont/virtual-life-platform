import type { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { BespokePetEntry } from '../../combat/bespoke-registry'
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
