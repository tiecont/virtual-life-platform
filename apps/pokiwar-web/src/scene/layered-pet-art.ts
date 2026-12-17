import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { createPetRigPhysics, fitPetArenaArt, layerMotion, PET_ARENA_FRAME, stepPetRigPhysics, type PetLayerRig, type PetPose, type RigRole } from '@aetheria/pet-layer-rig'
import type { ResolvedLayerRig } from '../assets/manifest-resolver'

import { BlenderRig } from './blender-rig'
import { jointArt } from './joint-art'
import { JointRig } from './skeleton'
import { createLayeredSkinController, type LayeredSkinController, type RelativeBoneInput } from './skinned-pet-mesh'

export interface LoadedLayerRig {
  bodySha256?: string
  rig: PetLayerRig
  textures: ReadonlyMap<RigRole, Texture>
  wholeSprite?: Texture
}

export async function loadLayerRigTextures(
  resolved: ResolvedLayerRig,
  loadTexture: (url: string) => Promise<Texture | undefined>,
): Promise<LoadedLayerRig | undefined> {
  const { rig, urls } = resolved
  try {
    const parts = await Promise.all(rig.layers.map(async ({ role }) => {
      const url = urls[role]
      if (!url) return undefined
      const texture = await loadTexture(url)
      if (!texture || texture.width !== rig.width || texture.height !== rig.height) return undefined
      return [role, texture] as const
    }))
    if (parts.some((part) => !part)) return
    return { rig, bodySha256: resolved.bodySha256, textures: new Map(parts.filter((part) => part !== undefined)) }
  } catch {
    return undefined
  }
}

export class LayeredPetArt {
  readonly root = new Container({ label: 'pet-layer-rig', sortableChildren: true })
  private readonly sprites = new Map<RigRole, Sprite>()
  private readonly paintedLayers: PetLayerRig['layers']
  private tailMask?: Graphics
  private physics = createPetRigPhysics()
  private lastFrame?: number
  readonly joints?: JointRig
  readonly performance?: BlenderRig
  readonly skin?: LayeredSkinController
  private readonly roleTransforms = new Map<RigRole, RelativeBoneInput>()
  effects = true

  constructor(
    private readonly rig: PetLayerRig,
    textures: ReadonlyMap<RigRole, Texture>,
    digest?: string,
    wholeSprite?: Texture,
  ) {
    const size = fitPetArenaArt(rig.width, rig.height)
    this.root.scale.set(size)
    const skeleton = digest && jointArt.get(digest)
    if (rig.performance) {
      this.performance = new BlenderRig(rig.performance, textures, wholeSprite)
      this.root.addChild(this.performance.root)
      this.root.scale.set(size * .79)
      this.root.y = 16
    } else if (skeleton && rig.width === 512 && rig.height === 512) {
      this.joints = new JointRig(skeleton, textures.get('body')!)
      this.root.addChild(this.joints.root)
    } else if (wholeSprite && rig.width === 512 && rig.height === 512) {
      this.skin = createLayeredSkinController(rig, textures, wholeSprite)
      this.skin.skin.root.position.set(
        -rig.width * PET_ARENA_FRAME.artAnchorX,
        -rig.height * PET_ARENA_FRAME.artAnchorY,
      )
      this.skin.skin.root.zIndex = 45
      this.root.addChild(this.skin.skin.root)
    }
    // Blender owns the articulated layers. Only the separate aura still uses
    // sprite physics. Keep all source textures available to the rig itself.
    this.paintedLayers = this.performance ? rig.layers.filter(layer => layer.role === 'back_aura') : rig.layers
    for (const layer of this.paintedLayers) {
      const sprite = new Sprite({ texture: textures.get(layer.role), label: layer.role })
      sprite.anchor.set(layer.pivot.x, layer.pivot.y)
      sprite.zIndex = layer.role === 'back_aura' ? -101 : layer.zIndex
      if (layer.role === 'back_aura') {
        sprite.blendMode = 'add'
        sprite.visible = false
        sprite.renderable = false
      }
      if (this.skin && layer.role !== 'back_aura') sprite.renderable = false
      this.sprites.set(layer.role, sprite)
      if (this.joints?.art.stance === 'duelist' && (layer.role === 'head' || layer.role === 'eyes_closed')) {
        this.joints.attachFace(sprite, layer.role === 'eyes_closed')
      } else this.root.addChild(sprite)
      if (layer.role === 'tail' && this.joints?.art.stance === 'duelist') {
        // The tail atlas includes a small detached sliver from the elbow.
        this.tailMask = new Graphics().poly([280,291,404,291,404,214,512,214,512,440,280,440]).fill(0xffffff)
        this.tailMask.pivot.set(layer.pivot.x * rig.width, layer.pivot.y * rig.height)
        this.root.addChild(this.tailMask)
        sprite.mask = this.tailMask
      }
    }
    this.paint()
  }

  setPose(pose: PetPose, progress = 0) {
    this.performance?.setPose(pose, progress)
    this.joints?.setPose(pose, progress)
    if (!this.joints && pose === this.physics.pose) return
    this.physics = stepPetRigPhysics(0, this.physics, pose)
    this.paint()
  }

  update(now: number, idleRate=1) {
    const elapsed = (now - (this.lastFrame ?? now)) / 1000
    this.lastFrame = now
    this.performance?.tick(elapsed * idleRate)
    if (!this.paintedLayers.length) return
    this.physics = stepPetRigPhysics(elapsed, this.physics, this.physics.pose)
    this.joints?.tick(this.physics.time)
    this.paint()
  }

  private paint() {
    const { width, height } = this.rig
    const { time, pose, poseTime, lean, sway } = this.physics
    const live = pose === 'faint' ? 0 : 1
    const breath = Math.sin(2.7 * time - .7) * live
    const impulse = live * Math.sin(poseTime * 13) * Math.exp(-poseTime * 5)
    const facing = (this.root.parent?.scale.x ?? 1) < 0 ? -1 : 1
    let eyesVisible = false
    if (this.skin) this.roleTransforms.clear()
    for (const layer of this.paintedLayers) {
      const sprite = this.sprites.get(layer.role)!
      const frame = layerMotion(this.physics, layer)
      sprite.position.set(
        (layer.pivot.x - PET_ARENA_FRAME.artAnchorX) * width + frame.x,
        (layer.pivot.y - PET_ARENA_FRAME.artAnchorY) * height + frame.y,
      )
      // Keep the face and eyelids on the same joint. The neck follows the
      // torso while the tail trails changes of direction.
      const face = layer.role === 'head' || layer.role === 'eyes_closed'
      const nod = face ? facing * (.049 * breath + .12 * impulse - .065 * lean.position) : 0
      const drag = layer.role === 'tail' ? facing * (.29 * impulse + .2 * sway.position) : 0
      sprite.rotation = frame.rotation + nod + drag
      if (face) sprite.y += 3 * breath
      if (layer.role === 'back_aura') sprite.rotation += live * .16 * Math.sin(time * 1.65)
      sprite.scale.set(frame.scaleX, frame.scaleY)
      sprite.alpha = layer.role === 'front_fx' ? .65 + live * .34 * Math.sin(6.7 * time) : frame.alpha
      if (face) this.joints?.followSpine(sprite)
      if (layer.role === 'tail') {
        this.joints?.followHip(sprite)
        if (this.tailMask) {
          this.tailMask.position.copyFrom(sprite.position)
          this.tailMask.rotation = sprite.rotation
          this.tailMask.scale.copyFrom(sprite.scale)
        }
      }
      if (layer.role === 'back_aura') {
        sprite.visible = false
        sprite.renderable = false
        continue
      }
      const effect = layer.role === 'front_fx'
      if (this.performance) {
        sprite.visible = false
        continue
      }
      sprite.visible = frame.visible && (layer.role !== 'body' || !this.joints)
        && (!effect || this.effects) && !(this.joints && layer.role === 'front_fx')
      if (this.skin) {
        if (layer.role === 'eyes_closed') {
          eyesVisible = sprite.visible
        } else if (layer.role !== 'front_fx') {
          this.roleTransforms.set(layer.role, {
            x: frame.x,
            y: frame.y + (face ? 3 * breath : 0),
            rotation: sprite.rotation,
            scaleX: frame.scaleX,
            scaleY: frame.scaleY,
            pivotX: layer.pivot.x * width,
            pivotY: layer.pivot.y * height,
          })
        }
      }
    }
    this.skin?.update(this.roleTransforms, eyesVisible)
  }
}
