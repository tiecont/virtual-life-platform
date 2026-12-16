import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { PET_ARENA_TIER_SCALE as TIER_SCALE } from '@aetheria/pet-layer-rig'
import { LayeredPetArt, type LoadedLayerRig } from './layered-pet-art'
import {studio} from '../studio-config'
import type { Timing } from '../combat/timing'
import { GemResponse } from './gem-response'
import type { Element, Side } from '../combat/wire'
import type { PetTier, RigArchetype } from '../combat/catalog'

export type RigState = 'idle' | 'attack' | 'cast' | 'hit' | 'faint'

export interface PetVisualSpec {
  id: string
  element: Element
  tier: PetTier
  speed?: number
  rig_archetype: RigArchetype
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

  state: RigState = 'idle'
  private readonly dir: 1 | -1
  private layered?: LayeredPetArt
  readonly absorption = new GemResponse()
  private readonly responsePivot = new Container()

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
    )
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
    this.pivot.scale.set(this.dir * TIER_SCALE[spec.tier], TIER_SCALE[spec.tier])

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
      if (!textures.layered && !textures.backAura) this.drawTierAura(palette, spec.tier)
      if (textures.layered) {
        this.layered = new LayeredPetArt(textures.layered.rig, textures.layered.textures, textures.layered.bodySha256)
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

      if (textures.backAura) {
        const auraSprite = new Sprite(textures.backAura)
        auraSprite.anchor.set(0.5, 0.64)
        const auraFit = Math.min(246 / Math.max(1, auraSprite.width), 192 / Math.max(1, auraSprite.height))
        auraSprite.scale.set(auraFit, auraFit)
        auraSprite.alpha = 0.85
        auraSprite.blendMode = textures.backAuraBlendMode === 'normal' ? 'normal' : 'add'
        this.backAuraHolder.addChild(auraSprite)
      }

      const art = new Sprite(textures.sprite)
      art.anchor.set(0.5, 0.64)
      const fitScale = Math.min(220 / Math.max(1, art.width), 168 / Math.max(1, art.height))
      art.scale.set(fitScale, fitScale)
      this.spriteHolder.addChild(art)
      return
    }

    if (spec.rig_archetype === 'flyer') {
      this.buildFlyer(palette, spec.tier, spec.element)
    } else {
      this.buildWalker(palette, spec.tier, spec.element)
    }
  }

  private drawTierAura(palette: ElementPalette, tier: PetTier) {
    if (tier === 'basic') {
      this.aura.circle(0, 0, 56).stroke({ color: palette.aura, alpha: 0.14, width: 1.5 })
      return
    }
    if (tier === 's') {
      this.aura
        .circle(0, -2, 62)
        .stroke({ color: palette.aura, alpha: 0.28, width: 2 })
        .circle(0, -2, 48)
        .stroke({ color: palette.bright, alpha: 0.22, width: 1.2 })
      return
    }
    // Mega: double runic ring + radiant spikes
    this.aura
      .circle(0, -4, 68)
      .stroke({ color: palette.aura, alpha: 0.42, width: 2.5 })
      .circle(0, -4, 54)
      .stroke({ color: palette.bright, alpha: 0.3, width: 1.4 })
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      this.aura
        .moveTo(Math.cos(a) * 58, -4 + Math.sin(a) * 58)
        .lineTo(Math.cos(a) * 74, -4 + Math.sin(a) * 74)
        .stroke({ color: palette.bright, alpha: 0.55, width: 2 })
    }
  }

  private drawElementCrest(g: Graphics, palette: ElementPalette, element: Element, tier: PetTier, ox: number, oy: number) {
    const size = tier === 'mega' ? 1.28 : tier === 's' ? 1.12 : 1.0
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
    if (tier === 'mega') {
      g.poly([ox + 2, oy - 32 * size, ox + 7, oy - 25 * size, ox + 2, oy - 18 * size, ox - 3, oy - 25 * size])
        .fill(0xffffff)
    }
  }

  private buildWalker(palette: ElementPalette, tier: PetTier, element: Element) {
    this.shadow.ellipse(0, 44, 62, 11).fill({ color: 0x060b16, alpha: 0.52 })
    this.drawTierAura(palette, tier)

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
    this.drawElementCrest(this.head, palette, element, tier, 2, -14)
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

  private buildFlyer(palette: ElementPalette, tier: PetTier, element: Element) {
    this.shadow.ellipse(0, 56, 44, 9).fill({ color: 0x060b16, alpha: 0.36 })
    this.drawTierAura(palette, tier)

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
    this.drawElementCrest(this.head, palette, element, tier, 0, -14)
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
    if (this.layered) this.layered.effects = enabled
    this.aura.visible = this.backAuraHolder.visible = enabled
  }

  // Flight is authored on the spine inside the Blender rig. Project its
  // centre to the floor even when the combat slot itself has not moved.
  trackFlightShadow() {
    const motion = this.performance
    if (!motion?.data.wingL) return
    const centre = motion.joint(this.root, 'body')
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
    this.absorption.paint(this.responsePivot, this.performance, this.spec, this.dir, this.aura.visible)
    this.trackFlightShadow()
    if (this.state !== 'idle' || this.skeleton) return
    const phaseOffset = this.side === 'player' ? 0 : 1.35
    const breathWave = Math.sin((nowMs * Math.PI * 2) / Math.max(1, idle.breath_cycle_ms) + phaseOffset)
    const floatWave = Math.sin((nowMs * Math.PI * 2) / Math.max(1, idle.float_cycle_ms) + phaseOffset)
    const baseScale = TIER_SCALE[this.spec.tier]

    if (this.layered) {
      this.pivot.scale.set(this.dir * baseScale, baseScale)
      this.pivot.y = this.spec.rig_archetype === 'flyer' ? floatWave * idle.float_amplitude_px - 10 : -3 * breathWave
      this.pivot.angle = this.dir * .95 * floatWave
      return
    }

    if (this.spec.rig_archetype === 'flyer') {
      const hover = floatWave * Math.max(5, idle.float_amplitude_px * 1.45) - 10
      this.pivot.y = hover
      this.pivot.scale.set(this.dir * baseScale, baseScale * (1 + breathWave * idle.breath_scale_y * 0.65))
      this.wingFront.angle = -10 + Math.sin((nowMs * Math.PI * 2) / 680 + phaseOffset) * 18
      this.wingBack.angle = 8 - Math.sin((nowMs * Math.PI * 2) / 680 + phaseOffset) * 14
      this.tail.angle = floatWave * 8
      this.head.angle = breathWave * 2.5
      this.aura.angle = ((nowMs / 40) % 360) * this.dir
      this.backAuraHolder.scale.set(1 + breathWave * 0.04)
      this.shadow.scale.set(1 - (hover + 10) * 0.008)
    } else {
      this.pivot.y = Math.abs(breathWave) * -2.2
      this.pivot.scale.set(
        this.dir * baseScale * (1 - breathWave * idle.breath_scale_y * 0.35),
        baseScale * (1 + breathWave * idle.breath_scale_y),
      )
      this.tail.angle = Math.sin((nowMs * Math.PI * 2) / 1400 + phaseOffset) * 10
      this.head.angle = breathWave * 2
      this.aura.angle = ((nowMs / 75) % 360) * this.dir
      this.backAuraHolder.scale.set(1 + breathWave * 0.03)
      this.shadow.scale.set(1)
    }
  }

  applyPose(state: RigState, q: number) {
    this.state = state
    this.layered?.setPose(state, q)
    // Position and angle come from the same windup / release clock.
    const baseScale = TIER_SCALE[this.spec.tier]
    const flyer = this.spec.rig_archetype === 'flyer'

    // The articulated layers already animate independently. Keep the body rigid
    // and drive the weight transfer from its pivot, mirrored for the far side.
    if (this.performance || (this.skeleton && state !== 'faint')) {
      this.pivot.angle = this.pivot.y = 0
      this.pivot.scale.set(this.dir * baseScale, baseScale)
      return
    }
    if (this.layered && state !== 'idle') {
      const arc = Math.sin(q * Math.PI)
      this.pivot.scale.set(this.dir * baseScale, baseScale)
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
        this.pivot.scale.set(this.dir * baseScale, baseScale)
        this.wingFront.angle = 0
        this.wingBack.angle = 0
        this.head.angle = 0
        break
      case 'attack':
        if (flyer) {
          this.pivot.angle = Math.sin(q * Math.PI) * 14
          this.wingFront.angle = -26 + q * 48
          this.wingBack.angle = 20 - q * 36
          this.head.angle = 8 * Math.sin(q * Math.PI)
        } else {
          this.pivot.angle = Math.sin(q * Math.PI) * 7
          this.pivot.scale.set(this.dir * baseScale * (1 + 0.08 * Math.sin(q * Math.PI)), baseScale * (1 - 0.08 * Math.sin(q * Math.PI)))
          this.tail.angle = -14 * Math.sin(q * Math.PI)
        }
        break
      case 'cast':
        if (flyer) {
          this.pivot.angle = -8 * Math.sin(q * Math.PI)
          this.wingFront.angle = -30 * Math.sin(q * Math.PI)
          this.wingBack.angle = 26 * Math.sin(q * Math.PI)
          this.aura.scale.set(1 + 0.25 * q)
          this.backAuraHolder.scale.set(1 + 0.28 * q)
        } else {
          this.pivot.scale.set(this.dir * baseScale, baseScale * (0.9 + 0.22 * q))
          this.head.angle = -10 * Math.sin(q * Math.PI)
          this.aura.scale.set(1 + 0.22 * q)
          this.backAuraHolder.scale.set(1 + 0.24 * q)
        }
        break
      case 'hit': {
        const jolt = Math.sin(q * Math.PI)
        this.pivot.angle = -10 * jolt
        this.pivot.y = flyer ? -8 * jolt : 3 * jolt
        if (flyer) {
          this.wingFront.angle = 24 * jolt
          this.wingBack.angle = -20 * jolt
        }
        break
      }
      case 'faint':
        if (flyer) {
          this.pivot.angle = -24 * q
          this.pivot.y = 42 * q
          this.wingFront.angle = 36 * q
          this.wingBack.angle = 28 * q
        } else {
          this.pivot.angle = -16 * q
          this.pivot.y = 18 * q
          this.pivot.scale.set(this.dir * baseScale, baseScale * (1 - 0.18 * q))
        }
        this.root.alpha = 1 - 0.68 * q
        break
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

  resetAfterTurn() {
    if (this.state === 'faint') return
    this.state = 'idle'
    this.aura.scale.set(1)
    this.backAuraHolder.scale.set(1)
    this.root.alpha = 1
    this.root.angle = 0
    this.shadow.y = 36
    this.shadow.scale.set(1)
    this.applyPose('idle', 0)
    this.trackFlightShadow()
  }
}
