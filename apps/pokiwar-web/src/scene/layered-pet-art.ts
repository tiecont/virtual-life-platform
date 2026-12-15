import { Container, Sprite, type Texture } from 'pixi.js'
import {
  createPetRigPhysics,
  fitPetArenaArt,
  layerMotion,
  PET_ARENA_FRAME,
  stepPetRigPhysics,
  type PetLayerRig,
  type PetPose,
  type RigRole,
} from '@aetheria/pet-layer-rig'
import type { ResolvedLayerRig } from '../assets/manifest-resolver'

export interface LoadedLayerRig {
  rig: PetLayerRig
  textures: ReadonlyMap<RigRole, Texture>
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
    return { rig, textures: new Map(parts.filter((part) => part !== undefined)) }
  } catch {
    return undefined
  }
}

export class LayeredPetArt {
  readonly root = new Container({ label: 'pet-layer-rig', sortableChildren: true })
  private readonly sprites = new Map<RigRole, Sprite>()
  private physics = createPetRigPhysics()
  private lastFrame?: number

  constructor(private readonly rig: PetLayerRig, textures: ReadonlyMap<RigRole, Texture>) {
    const size = fitPetArenaArt(rig.width, rig.height)
    this.root.scale.set(size)
    for (const layer of rig.layers) {
      const sprite = new Sprite({ texture: textures.get(layer.role), label: layer.role })
      sprite.anchor.set(layer.pivot.x, layer.pivot.y)
      sprite.zIndex = layer.role === 'back_aura' ? -101 : layer.zIndex
      if (layer.role === 'back_aura') sprite.blendMode = 'add'
      this.sprites.set(layer.role, sprite)
      this.root.addChild(sprite)
    }
    this.paint()
  }

  setPose(pose: PetPose) {
    if (pose === this.physics.pose) return
    this.physics = stepPetRigPhysics(0, this.physics, pose)
    this.paint()
  }

  update(now: number) {
    const elapsed = (now - (this.lastFrame ?? now)) / 1000
    this.lastFrame = now
    this.physics = stepPetRigPhysics(elapsed, this.physics, this.physics.pose)
    this.paint()
  }

  private paint() {
    const { width, height } = this.rig
    for (const layer of this.rig.layers) {
      const sprite = this.sprites.get(layer.role)!
      const frame = layerMotion(this.physics, layer)
      sprite.position.set(
        (layer.pivot.x - PET_ARENA_FRAME.artAnchorX) * width + frame.x,
        (layer.pivot.y - PET_ARENA_FRAME.artAnchorY) * height + frame.y,
      )
      sprite.rotation = frame.rotation + (layer.role === 'back_aura' ? this.physics.time * 0.35 : 0)
      sprite.scale.set(frame.scaleX, frame.scaleY)
      sprite.alpha = frame.alpha
      sprite.visible = frame.visible
    }
  }
}
