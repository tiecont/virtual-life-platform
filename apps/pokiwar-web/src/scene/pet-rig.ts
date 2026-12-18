import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { PET_ARENA_TIER_SCALE as TIER_SCALE } from '@aetheria/pet-layer-rig'
import { LayeredPetArt, type LoadedLayerRig } from './layered-pet-art'
import { isCompiledPerformance } from './skinned-pet-mesh'
import {studio} from '../studio-config'
import type { Timing } from '../combat/timing'
import { GemResponse } from './gem-response'
import type { Element, Side } from '../combat/wire'
import type { CombatRole, PetForm, PetRank, RigArchetype } from '../combat/catalog'
import { getRankIndex } from '../combat/catalog'

export type RigState = 'idle' | 'attack' | 'cast' | 'hit' | 'faint' | 'victory'

export interface PetVisualSpec {
  id: string
  element: Element
  rank: PetRank
  form: PetForm
  effectiveRank?: PetRank
  speed?: number
  rig_archetype: RigArchetype
  nativeFacing?: 'left' | 'right'
  motionRig?: string
  combatRole?: CombatRole
  vfxProfile?: string
  delivery?: string
}

function formToArenaScale(form: PetForm, rank: PetRank): number {
  const baseKey = form === 3 ? 'mega' : form === 2 ? 's' : 'basic'
  const rankBoost = 1 + Math.max(0, getRankIndex(rank) - 2) * 0.008
  return Number((TIER_SCALE[baseKey] * rankBoost).toFixed(4))
}

export interface PetRigTextures {
  sprite?: Texture
  backAura?: Texture
  backAuraBlendMode?: 'add' | 'normal'
  layered?: LoadedLayerRig
}

interface ElementPalette {
  bright: number
  mid: number
  dark: number
  eye: number
  aura: number
}

const PALETTES: Record<Element, ElementPalette> = {
  fire: { bright: 0xffba78, mid: 0xd05044, dark: 0x6a283e, eye: 0xfff3ba, aura: 0xff814f },
  water: { bright: 0x8ceffc, mid: 0x3d8fbc, dark: 0x223e68, eye: 0xe6fbff, aura: 0x57d6f0 },
  metal: { bright: 0xf7ebd2, mid: 0xaab4c7, dark: 0x454e66, eye: 0xffe49e, aura: 0xe8d294 },
  wood: { bright: 0xb0f296, mid: 0x3b9d68, dark: 0x1e4c3d, eye: 0xf4ffd4, aura: 0x7ae388 },
  earth: { bright: 0xf0c784, mid: 0x9e6f3d, dark: 0x4a3426, eye: 0xffe9b5, aura: 0xd9a45b },
}

export class PetRig {
  readonly root = new Container()
  readonly pivot = new Container()
  readonly shadow = new Graphics()
  readonly aura = new Graphics()
  readonly backAuraHolder = new Container()
  readonly wingBack = new Graphics()
  readonly tail = new Graphics()
  readonly legs = new Graphics()
  readonly body = new Graphics()
  readonly head = new Graphics()
  readonly wingFront = new Graphics()
  readonly spriteHolder = new Container()
  readonly hitFlash = new Graphics()

  state: RigState = 'idle'
  private readonly dir: 1 | -1
  private layered?: LayeredPetArt
  private effectsEnabled = true
  readonly absorption = new GemResponse()
  private readonly responsePivot = new Container()

  private get facingSign(): 1 | -1 {
    return (this.dir * (this.spec.nativeFacing === 'left' ? -1 : 1)) as 1 | -1
  }

  private resolveMotionRig(): 'grounded_small' | 'grounded_agile' | 'grounded_heavy' | 'floating_hover' {
    const raw = this.spec.motionRig
    if (
      raw === 'grounded_small' ||
      raw === 'grounded_agile' ||
      raw === 'grounded_heavy' ||
      raw === 'floating_hover'
    ) {
      return raw
    }
    if (raw === 'serpentine_coil' || raw === 'radiant_emblem' || this.spec.rig_archetype === 'flyer') {
      return 'floating_hover'
    }
    return 'grounded_agile'
  }

  constructor(
    public readonly side: Side,
    public spec: PetVisualSpec,
    textures?: Texture | PetRigTextures,
  ) {
    this.dir = side === 'player' ? 1 : -1
    this.root.addChild(this.shadow, this.responsePivot, this.absorption.light)
    this.responsePivot.addChild(this.pivot)
    this.pivot.addChild(
      this.aura,
      this.backAuraHolder,
      this.wingBack,
      this.tail,
      this.legs,
      this.body,
      this.head,
      this.wingFront,
      this.spriteHolder,
      this.hitFlash,
    )
    this.hitFlash.blendMode = 'add'
    this.hitFlash.alpha = 0
    this.aura.visible = false
    this.backAuraHolder.visible = false
    this.rebuild(spec, textures)
  }

  rebuild(spec: PetVisualSpec, textureInput?: Texture | PetRigTextures) {
    this.absorption.clear()
    this.spec = spec
    this.root.position.set(0, 0)
    this.shadow.position.set(0, 36)
    this.shadow.alpha = 1
    this.state = 'idle'
    this.root.alpha = 1
    this.root.angle = 0
    this.pivot.position.set(0, 0)
    this.pivot.angle = 0
    const scale = formToArenaScale(spec.form, spec.rank)
    this.pivot.scale.set(this.facingSign * scale, scale)

    const palette = PALETTES[spec.element]
    this.shadow.clear()
    this.aura.clear()
    this.wingBack.clear()
    this.tail.clear()
    this.legs.clear()
    this.body.clear()
    this.head.clear()
    this.wingFront.clear()
    for (const child of this.backAuraHolder.removeChildren()) child.destroy()
    for (const child of this.spriteHolder.removeChildren()) child.destroy({ children: true })
    this.layered = undefined
    this.hitFlash.clear()
    this.hitFlash.ellipse(0, -10, 62, 54).fill({ color: 0xffffff, alpha: 0.9 })
    this.hitFlash.alpha = 0

    const textures: PetRigTextures | undefined =
      textureInput && typeof textureInput === 'object' && ('sprite' in textureInput || 'backAura' in textureInput || 'layered' in textureInput)
        ? textureInput
        : textureInput
          ? { sprite: textureInput as Texture }
          : undefined

    if (textures?.layered || textures?.sprite) {
      // Leave room for the whole support polygon, including a landed flyer.
      const pads = textures.layered?.rig.performance?.pieces.filter(part => part.name.endsWith('Pad')).length ?? 0
      const radius = pads ? (pads > 2 ? 66 : 55) : spec.rig_archetype === 'flyer' ? 48 : 62
      const airborne = !pads && textures.layered?.rig.performance?.wingL
      this.shadow
        .ellipse(0, 44, airborne ? 41 : radius, airborne ? 8 : 11)
        .fill({ color: 0x050914, alpha: airborne ? .3 : pads ? .4 : .62 })
      if (textures.layered) {
        this.layered = new LayeredPetArt(
          textures.layered.rig,
          textures.layered.textures,
          textures.layered.bodySha256,
          textures.layered.wholeSprite ?? textures.sprite,
        )
        if (pads || textures.layered.rig.performance?.sole != null) {
          // The projected ankle markers share the atlas coordinate frame.
          // Align the mean sole with the ring once, never chase a foot mid-flight.
          const motion = this.layered.performance!.data
          const rest = motion.clips.idle.frames[0]
          const heel = motion.pieces.reduce((sum, part, i) =>
            sum + (part.name.endsWith('Pad') ? rest[6*i+6] : 0), 0) / (pads || 1)
          const root = this.layered.root
          const ground = 80 / (this.pivot.scale.y * this.spriteHolder.scale.y)
          root.y = ground - ((motion.sole ?? heel + 38) + this.layered.performance!.root.y) * root.scale.y
        }
        this.spriteHolder.addChild(this.layered.root)
        return
      }

      const art = new Sprite(textures.sprite)
      art.anchor.set(0.5, 0.64)
      const fitScale = Math.min(220 / Math.max(1, art.width), 168 / Math.max(1, art.height))
      art.scale.set(fitScale, fitScale)
      this.spriteHolder.addChild(art)
      return
    }

    if (spec.rig_archetype === 'flyer') {
      this.buildFlyer(palette, spec.form, spec.element)
    } else {
      this.buildWalker(palette, spec.form, spec.element)
    }
  }

  private drawTierAura(_palette: ElementPalette, _form: PetForm) {
    // Back aura rings behind Pets are intentionally disabled per owner direction.
  }

  private drawElementCrest(g: Graphics, palette: ElementPalette, element: Element, form: PetForm, ox: number, oy: number) {
    const size = form === 3 ? 1.28 : form === 2 ? 1.12 : 1.0
    switch (element) {
      case 'fire':
        g.moveTo(ox - 10, oy)
          .lineTo(ox - 18 * size, oy - 34 * size)
          .lineTo(ox + 2, oy - 18 * size)
          .lineTo(ox + 10 * size, oy - 40 * size)
          .lineTo(ox + 20 * size, oy - 12 * size)
          .fill(palette.mid)
          .stroke({ color: palette.bright, width: 1.6 })
        break
      case 'water':
        g.moveTo(ox - 8, oy)
          .quadraticCurveTo(ox - 24 * size, oy - 24 * size, ox - 6, oy - 36 * size)
          .quadraticCurveTo(ox + 8, oy - 22 * size, ox + 14 * size, oy - 32 * size)
          .lineTo(ox + 18, oy - 4)
          .fill(palette.mid)
          .stroke({ color: palette.bright, width: 1.6 })
        break
      case 'metal':
        g.poly([ox - 8, oy, ox - 2, oy - 36 * size, ox + 8, oy - 16 * size, ox + 18, oy - 34 * size, ox + 20, oy])
          .fill(palette.bright)
          .stroke({ color: palette.dark, width: 1.6 })
        break
      case 'wood':
        g.moveTo(ox - 6, oy)
          .quadraticCurveTo(ox - 24 * size, oy - 26 * size, ox + 4, oy - 34 * size)
          .quadraticCurveTo(ox + 18 * size, oy - 16 * size, ox + 12, oy)
          .fill(palette.bright)
          .stroke({ color: palette.dark, width: 1.4 })
        break
      case 'earth':
        g.poly([ox - 12, oy, ox - 8, oy - 24 * size, ox + 4, oy - 32 * size, ox + 16, oy - 20 * size, ox + 18, oy])
          .fill(palette.mid)
          .stroke({ color: palette.bright, width: 1.8 })
        break
    }
    if (form === 3) {
      g.poly([ox + 2, oy - 32 * size, ox + 7, oy - 25 * size, ox + 2, oy - 18 * size, ox - 3, oy - 25 * size])
        .fill(0xffffff)
    }
  }

  private buildWalker(palette: ElementPalette, form: PetForm, element: Element) {
    this.shadow.ellipse(0, 44, 62, 11).fill({ color: 0x060b16, alpha: 0.52 })
    this.drawTierAura(palette, form)

    // Tail anchored near rear hip (-42, 10)
    this.tail.position.set(-42, 10)
    this.tail
      .moveTo(0, 0)
      .quadraticCurveTo(-36, -6, -46, -28)
      .quadraticCurveTo(-24, -22, -16, -6)
      .quadraticCurveTo(-30, -34, -52, -46)
      .quadraticCurveTo(-18, -32, 4, -8)
      .fill(palette.dark)
      .stroke({ color: palette.bright, width: 1.6 })

    // Grounded paws & legs
    this.legs
      .moveTo(-46, 22)
      .quadraticCurveTo(-36, 12, -24, 22)
      .lineTo(-16, 42)
      .lineTo(-50, 42)
      .closePath()
      .fill(palette.dark)
      .stroke({ color: palette.mid, width: 1.4 })
      .moveTo(10, 20)
      .quadraticCurveTo(26, 10, 38, 22)
      .lineTo(46, 43)
      .lineTo(8, 43)
      .closePath()
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.4 })

    // Muscular walker torso
    this.body
      .moveTo(-54, 14)
      .quadraticCurveTo(-68, -16, -44, -32)
      .quadraticCurveTo(-12, -44, 24, -22)
      .quadraticCurveTo(54, -2, 34, 28)
      .quadraticCurveTo(4, 42, -34, 28)
      .closePath()
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.5 })
      .moveTo(-24, 16)
      .quadraticCurveTo(-10, 2, 10, 4)
      .quadraticCurveTo(26, 12, 32, 28)
      .quadraticCurveTo(10, 36, -24, 16)
      .fill(palette.bright)

    // Head + jaw + eye + element crest
    this.head.position.set(20, -22)
    this.drawElementCrest(this.head, palette, element, form, 2, -14)
    this.head
      .moveTo(-24, -4)
      .quadraticCurveTo(-16, -28, 16, -22)
      .quadraticCurveTo(36, -18, 44, 0)
      .lineTo(52, 6)
      .quadraticCurveTo(46, 22, 20, 24)
      .quadraticCurveTo(-8, 22, -24, -4)
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.5 })
      .moveTo(8, 12)
      .quadraticCurveTo(32, 6, 46, 4)
      .quadraticCurveTo(42, 20, 18, 22)
      .fill(palette.bright)
      .poly([12, -8, 32, -9, 25, 1, 14, -1])
      .fill(0x0f192b)
      .ellipse(24, -4, 3.2, 4)
      .fill(palette.eye)
      .circle(25, -5, 1.2)
      .fill(0xffffff)
  }

  private buildFlyer(palette: ElementPalette, form: PetForm, element: Element) {
    this.shadow.ellipse(0, 56, 44, 9).fill({ color: 0x060b16, alpha: 0.36 })
    this.drawTierAura(palette, form)

    // Back wing
    this.wingBack.position.set(-8, -14)
    this.wingBack
      .moveTo(0, 0)
      .quadraticCurveTo(-34, -48, -68, -32)
      .quadraticCurveTo(-48, -12, -56, 4)
      .quadraticCurveTo(-28, -4, 0, 8)
      .fill(palette.dark)
      .stroke({ color: palette.mid, width: 1.6 })

    // Flowing sky-ribbon tail
    this.tail.position.set(-34, 8)
    this.tail
      .moveTo(0, 0)
      .quadraticCurveTo(-42, 16, -74, -4)
      .quadraticCurveTo(-52, 26, -18, 20)
      .quadraticCurveTo(-8, 16, 0, 10)
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.4 })

    // Sleek aerial body
    this.body
      .moveTo(-40, 8)
      .quadraticCurveTo(-48, -16, -18, -24)
      .quadraticCurveTo(16, -28, 36, -6)
      .quadraticCurveTo(44, 14, 18, 24)
      .quadraticCurveTo(-14, 28, -40, 8)
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.6 })
      .moveTo(-16, 10)
      .quadraticCurveTo(4, -2, 26, 8)
      .quadraticCurveTo(12, 22, -16, 10)
      .fill(palette.bright)

    // Head
    this.head.position.set(24, -18)
    this.drawElementCrest(this.head, palette, element, form, 0, -14)
    this.head
      .moveTo(-18, 0)
      .quadraticCurveTo(-10, -24, 16, -20)
      .quadraticCurveTo(38, -14, 46, 2)
      .quadraticCurveTo(32, 16, 8, 16)
      .quadraticCurveTo(-10, 14, -18, 0)
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.6 })
      .poly([10, -6, 28, -7, 22, 2, 12, 0])
      .fill(0x0f192b)
      .ellipse(21, -2.5, 3, 3.8)
      .fill(palette.eye)
      .circle(22, -3.5, 1.1)
      .fill(0xffffff)

    // Front wing
    this.wingFront.position.set(-14, -8)
    this.wingFront
      .moveTo(0, 0)
      .quadraticCurveTo(-28, -56, -78, -42)
      .quadraticCurveTo(-56, -16, -68, 6)
      .quadraticCurveTo(-36, -4, -12, 14)
      .closePath()
      .fill(palette.mid)
      .stroke({ color: palette.bright, width: 1.8 })
      .moveTo(-8, -4)
      .quadraticCurveTo(-32, -32, -60, -28)
      .stroke({ color: palette.bright, alpha: 0.7, width: 1.3 })
  }

  get performance() { return this.layered?.performance }
  get skeleton() { return this.performance ?? this.layered?.joints }

  setEffects(enabled: boolean) {
    this.effectsEnabled = enabled
    if (this.layered) this.layered.effects = enabled
    this.aura.visible = false
    this.backAuraHolder.visible = false
  }

  // Flight is authored on the spine inside the Blender rig. Project its
  // centre to the floor even when the combat slot itself has not moved.
  trackFlightShadow() {
    const motion = this.performance
    if (!motion?.data.wingL) return
    const centre = motion.joint(this.root, 'body') ?? motion.joint(this.root, 'torso')
    if (!centre) return
    const height = Math.max(0, Math.min(1, (this.shadow.y - 36 - centre.y) / 156))
    this.shadow.x = centre.x
    this.shadow.alpha = 1 - .52 * height
    this.shadow.scale.x = 1 - .38 * height
  }

  fixedIdleRate?:number
  updateIdle(nowMs: number, idle: Timing['pet_idle']) {
    this.absorption.advance(nowMs)
    if (this.performance) this.performance.absorption = this.absorption
    const rate=this.fixedIdleRate??studio.profiles[this.spec.id]?.idle??1
    this.layered?.update(nowMs,rate)
    nowMs*=rate
    this.absorption.paint(this.responsePivot, this.performance, this.spec, this.dir, this.effectsEnabled)
    this.trackFlightShadow()
    if (this.state !== 'idle' || this.skeleton) return
    const phaseOffset = this.side === 'player' ? 0 : 1.35
    const breathWave = Math.sin((nowMs * Math.PI * 2) / Math.max(1, idle.breath_cycle_ms) + phaseOffset)
    const floatWave = Math.sin((nowMs * Math.PI * 2) / Math.max(1, idle.float_cycle_ms) + phaseOffset)
    const baseScale = formToArenaScale(this.spec.form, this.spec.rank)
    const facing = this.facingSign
    const motion = this.resolveMotionRig()

    if (this.layered) {
      this.pivot.scale.set(facing * baseScale, baseScale)
      if (this.performance && isCompiledPerformance(this.performance.data) && this.spec.rig_archetype !== 'flyer') {
        // Keep grounded compiled Pets firmly planted on their magic circle; internal selective idle animates chest/arms/tail/eyes.
        this.pivot.y = 0
        this.pivot.angle = 0
      } else {
        this.pivot.y = this.spec.rig_archetype === 'flyer' ? floatWave * idle.float_amplitude_px - 10 : -3 * breathWave
        this.pivot.angle = this.dir * .95 * floatWave
      }
      return
    }

    this.backAuraHolder.angle = ((nowMs / 55) % 360) * this.dir
    this.backAuraHolder.scale.set(1 + breathWave * 0.04)

    switch (motion) {
      case 'floating_hover': {
        const hover = floatWave * Math.max(5, idle.float_amplitude_px * 1.45) - 10
        this.pivot.y = hover
        this.pivot.angle = 0
        this.pivot.scale.set(facing * baseScale, baseScale * (1 + breathWave * idle.breath_scale_y * 0.65))
        this.wingFront.angle = -10 + Math.sin((nowMs * Math.PI * 2) / 680 + phaseOffset) * 18
        this.wingBack.angle = 8 - Math.sin((nowMs * Math.PI * 2) / 680 + phaseOffset) * 14
        this.tail.angle = floatWave * 8
        this.head.angle = breathWave * 2.5
        this.aura.angle = ((nowMs / 40) % 360) * this.dir
        this.shadow.scale.set(1 - (hover + 10) * 0.008)
        break
      }
      case 'grounded_small': {
        const hop = Math.abs(Math.sin((nowMs * Math.PI * 2) / 960 + phaseOffset))
        this.pivot.y = -hop * 6.5
        this.pivot.angle = Math.sin((nowMs * Math.PI * 2) / 960 + phaseOffset) * 2.2 * this.dir
        this.pivot.scale.set(
          facing * baseScale * (1 + (0.5 - hop) * 0.05),
          baseScale * (1 - (0.5 - hop) * 0.055),
        )
        this.tail.angle = Math.sin((nowMs * Math.PI * 2) / 720 + phaseOffset) * 16
        this.head.angle = breathWave * 3.5
        this.aura.angle = ((nowMs / 65) % 360) * this.dir
        this.shadow.scale.set(1 - hop * 0.08)
        break
      }
      case 'grounded_heavy': {
        const heavyWave = Math.sin((nowMs * Math.PI * 2) / (Math.max(1, idle.breath_cycle_ms) * 1.3) + phaseOffset)
        this.pivot.y = Math.max(0, -heavyWave) * -1.4
        this.pivot.angle = 0
        this.pivot.scale.set(
          facing * baseScale * (1 - heavyWave * idle.breath_scale_y * 0.5),
          baseScale * (1 + heavyWave * idle.breath_scale_y * 1.15),
        )
        this.tail.angle = heavyWave * 5
        this.head.angle = heavyWave * 1.4
        this.aura.angle = ((nowMs / 95) % 360) * this.dir
        this.shadow.scale.set(1.06 + heavyWave * 0.02)
        break
      }
      case 'grounded_agile':
      default: {
        this.pivot.y = Math.abs(breathWave) * -2.6
        this.pivot.angle = (1.6 + breathWave * 1.5) * this.dir
        this.pivot.scale.set(
          facing * baseScale * (1 + breathWave * idle.breath_scale_y * 0.45),
          baseScale * (1 - breathWave * idle.breath_scale_y * 0.65),
        )
        this.tail.angle = Math.sin((nowMs * Math.PI * 2) / 1100 + phaseOffset) * 14
        this.head.angle = breathWave * 2
        this.aura.angle = ((nowMs / 68) % 360) * this.dir
        this.shadow.scale.set(1)
        break
      }
    }
  }

  applyPose(state: RigState, q: number) {
    this.state = state
    this.layered?.setPose(state === 'victory' ? 'cast' : state, q)
    // Position and angle come from the same windup / release clock.
    const baseScale = formToArenaScale(this.spec.form, this.spec.rank)
    const facing = this.facingSign
    const motion = this.resolveMotionRig()
    const flyer = motion === 'floating_hover'

    // Hand-authored multi-piece Blender rigs bake large body pitch inside Blender; keep their pivot rigid.
    if ((this.performance && !isCompiledPerformance(this.performance.data)) || (!this.performance && this.skeleton && state !== 'faint')) {
      this.pivot.angle = this.pivot.y = 0
      this.pivot.scale.set(facing * baseScale, baseScale)
      return
    }
    // Compiled single-sprite anatomical performances combine fold-free internal limb articulation
    // with crisp whole-body athletic crouch, lunge pitch, cast recoil, and hit-flinch squash/stretch on pivot.
    if (this.performance && isCompiledPerformance(this.performance.data)) {
      const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
      const smooth01 = (v: number) => {
        const x = clamp01(v)
        return x * x * (3 - 2 * x)
      }
      const cq = clamp01(q)
      switch (state) {
        case 'idle':
          this.pivot.position.set(0, 0)
          this.pivot.angle = 0
          this.pivot.scale.set(facing * baseScale, baseScale)
          return
        case 'attack': {
          const load = smooth01(cq / 0.28)
          const swing = smooth01((cq - 0.28) / 0.52)
          const settle = smooth01((cq - 0.82) / 0.18)
          const leanDeg = (-8.5 * load * (1 - swing) + 15.5 * swing) * (1 - 0.55 * settle)
          const crouchY = (flyer ? -6 : 7.5) * load * (1 - swing) - (flyer ? 10 : 5) * Math.sin(swing * Math.PI)
          const stretchX = 1 - 0.045 * load * (1 - swing) + 0.075 * Math.sin(swing * Math.PI)
          const stretchY = 1 + 0.04 * load * (1 - swing) - 0.055 * Math.sin(swing * Math.PI)
          this.pivot.angle = this.dir * leanDeg
          this.pivot.y = crouchY
          this.pivot.scale.set(facing * baseScale * stretchX, baseScale * stretchY)
          return
        }
        case 'cast': {
          const charge = smooth01(cq / 0.38)
          const fire = smooth01((cq - 0.38) / 0.34)
          const relax = smooth01((cq - 0.74) / 0.26)
          const leanDeg = (-7.5 * charge * (1 - fire) + 10.5 * fire - 3.5 * relax) * (1 - 0.4 * relax)
          const liftY = flyer ? -14 * Math.sin(cq * Math.PI) : 3.5 * charge * (1 - fire)
          const stretchX = 1 - 0.03 * charge * (1 - fire) + 0.05 * fire * (1 - relax)
          const stretchY = 1 + 0.04 * charge * (1 - fire) - 0.03 * fire * (1 - relax)
          this.pivot.angle = this.dir * leanDeg
          this.pivot.y = liftY
          this.pivot.scale.set(facing * baseScale * stretchX, baseScale * stretchY)
          return
        }
        case 'hit': {
          const jolt = Math.sin(Math.PI * Math.pow(cq, 0.62)) * (1 - cq * 0.55)
          this.pivot.angle = -this.dir * 13.5 * jolt
          this.pivot.y = flyer ? -9 * jolt : 3.5 * jolt
          this.pivot.scale.set(facing * baseScale * (1 - 0.06 * jolt), baseScale * (1 + 0.05 * jolt))
          return
        }
        case 'victory': {
          const jump = Math.abs(Math.sin(cq * Math.PI * 2))
          this.pivot.y = -(flyer ? 16 : 11) * jump
          this.pivot.angle = this.dir * Math.sin(cq * Math.PI * 2) * 4.5
          this.pivot.scale.set(facing * baseScale * (1 + 0.04 * jump), baseScale * (1 + 0.05 * jump))
          return
        }
        case 'faint':
          this.pivot.angle = -this.dir * 25 * cq
          this.pivot.y = 22 * cq
          this.pivot.scale.set(facing * baseScale, baseScale * (1 - 0.12 * cq))
          this.root.alpha = 1 - 0.75 * cq
          return
      }
    }
    if (this.layered && state !== 'idle') {
      const arc = Math.sin(q * Math.PI)
      this.pivot.scale.set(facing * baseScale, baseScale)
      switch (state) {
        case 'attack':
        case 'cast': {
          const attack = state === 'attack'
          const release = Math.max(0, Math.min(1, (q - (attack ? .51 : .39)) / (attack ? .48 : .39)))
          const load = Math.min(1, q / .3)
          const swing = release * release * (3 - 2 * release)
          this.pivot.angle = this.dir * (-13 * load + (attack ? 32 : 23) * swing)
          this.pivot.y = 6 * load * (1 - swing) - 6 * arc * swing
          break
        }
        case 'hit':
          this.pivot.angle = -this.dir * 17 * Math.sin(Math.PI * Math.pow(q, .66)) * (1 - q * .65)
          this.pivot.y = -15 * Math.sin(Math.PI * Math.pow(q, .7))
          break
        case 'faint':
          this.pivot.angle = -this.dir * 27 * q
          this.pivot.y = 24 * q
          this.root.alpha = 1 - .8 * q
          break
      }
      return
    }
    switch (state) {
      case 'idle':
        this.pivot.position.set(0, 0)
        this.pivot.angle = 0
        this.pivot.scale.set(facing * baseScale, baseScale)
        this.wingFront.angle = 0
        this.wingBack.angle = 0
        this.head.angle = 0
        this.tail.angle = 0
        break
      case 'attack':
        if (flyer) {
          this.pivot.angle = this.dir * Math.sin(q * Math.PI) * 14
          this.pivot.scale.set(facing * baseScale, baseScale)
          this.wingFront.angle = -26 + q * 48
          this.wingBack.angle = 20 - q * 36
          this.head.angle = 8 * Math.sin(q * Math.PI)
        } else if (motion === 'grounded_small') {
          const arc = Math.sin(q * Math.PI)
          this.pivot.y = -16 * arc
          this.pivot.angle = this.dir * arc * 10
          this.pivot.scale.set(facing * baseScale * (1 + 0.1 * arc), baseScale * (1 - 0.1 * arc))
          this.tail.angle = -16 * arc
        } else if (motion === 'grounded_heavy') {
          if (q < 0.45) {
            const lift = q / 0.45
            this.pivot.y = -14 * lift
            this.pivot.angle = -this.dir * 6 * lift
            this.pivot.scale.set(facing * baseScale * (1 - 0.06 * lift), baseScale * (1 + 0.1 * lift))
          } else {
            const slam = (q - 0.45) / 0.55
            const impactCurve = Math.sin(slam * Math.PI)
            this.pivot.y = -14 * (1 - slam) + 5 * impactCurve
            this.pivot.angle = this.dir * 8 * impactCurve
            this.pivot.scale.set(facing * baseScale * (1 + 0.13 * impactCurve), baseScale * (1 - 0.14 * impactCurve))
          }
          this.tail.angle = -10 * Math.sin(q * Math.PI)
        } else {
          // grounded_agile predator dash
          const arc = Math.sin(q * Math.PI)
          this.pivot.angle = this.dir * arc * 15
          this.pivot.scale.set(facing * baseScale * (1 + 0.14 * arc), baseScale * (1 - 0.1 * arc))
          this.tail.angle = -18 * arc
        }
        break
      case 'cast':
        if (flyer) {
          this.pivot.angle = -this.dir * 8 * Math.sin(q * Math.PI)
          this.wingFront.angle = -30 * Math.sin(q * Math.PI)
          this.wingBack.angle = 26 * Math.sin(q * Math.PI)
          this.aura.scale.set(1 + 0.25 * q)
          this.backAuraHolder.scale.set(1 + 0.28 * q)
        } else if (motion === 'grounded_heavy') {
          const brace = Math.sin(q * Math.PI)
          this.pivot.y = -4 * brace
          this.pivot.scale.set(facing * baseScale * (1 + 0.08 * brace), baseScale * (0.94 + 0.18 * q))
          this.head.angle = -8 * brace
          this.aura.scale.set(1 + 0.26 * q)
          this.backAuraHolder.scale.set(1 + 0.3 * q)
        } else {
          this.pivot.y = -10 * Math.sin(q * Math.PI)
          this.pivot.scale.set(facing * baseScale, baseScale * (0.9 + 0.22 * q))
          this.head.angle = -10 * Math.sin(q * Math.PI)
          this.aura.scale.set(1 + 0.22 * q)
          this.backAuraHolder.scale.set(1 + 0.26 * q)
        }
        break
      case 'hit': {
        const jolt = Math.sin(q * Math.PI)
        this.pivot.angle = -this.dir * 10 * jolt
        this.pivot.y = flyer ? -8 * jolt : motion === 'grounded_heavy' ? 2 * jolt : 4 * jolt
        if (flyer) {
          this.wingFront.angle = 24 * jolt
          this.wingBack.angle = -20 * jolt
        }
        break
      }
      case 'faint':
        if (flyer) {
          this.pivot.angle = -this.dir * 24 * q
          this.pivot.y = 42 * q
          this.wingFront.angle = 36 * q
          this.wingBack.angle = 28 * q
        } else {
          this.pivot.angle = -this.dir * 16 * q
          this.pivot.y = 18 * q
          this.pivot.scale.set(facing * baseScale, baseScale * (1 - 0.18 * q))
        }
        this.root.alpha = 1 - 0.68 * q
        break
      case 'victory': {
        const jump = Math.abs(Math.sin(q * Math.PI * 2))
        const liftPx = flyer ? 18 : motion === 'grounded_heavy' ? 10 : 15
        this.pivot.y = -liftPx * jump
        this.pivot.angle = this.dir * Math.sin(q * Math.PI * 2) * 5
        this.pivot.scale.set(facing * baseScale * (1 + 0.06 * jump), baseScale * (1 + 0.08 * jump))
        this.aura.scale.set(1 + 0.18 * jump)
        this.backAuraHolder.scale.set(1 + 0.22 * jump)
        if (flyer) {
          this.wingFront.angle = -18 * jump
          this.wingBack.angle = 16 * jump
        }
        break
      }
    }
  }

  // Release secondary joints before the root finishes the landing.
  releasePose(q: number) {
    if (this.skeleton) {
      this.skeleton.returnToStance(q)
      return
    }
    if (q > .5) this.layered?.setPose('idle')
  }

  setHitFlash(intensity: number) {
    const clamped = Math.max(0, Math.min(1, intensity))
    this.hitFlash.alpha = clamped * 0.72
    this.spriteHolder.tint = clamped > 0.25 ? 0xfff0dd : 0xffffff
  }

  resetAfterTurn() {
    if (this.state === 'faint') return
    this.state = 'idle'
    this.aura.scale.set(1)
    this.backAuraHolder.scale.set(1)
    this.setHitFlash(0)
    this.root.alpha = 1
    this.root.angle = 0
    this.shadow.y = 36
    this.shadow.scale.set(1)
    this.applyPose('idle', 0)
    this.trackFlightShadow()
  }
}
