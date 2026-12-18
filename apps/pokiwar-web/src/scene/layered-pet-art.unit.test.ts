import { createPetLayerRig, PET_POSES } from '@aetheria/pet-layer-rig'
import { Sprite, Texture, TextureSource } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { freshTiming } from '../combat/timing'
import { loadLayerRigTextures } from './layered-pet-art'
import { PetRig, type PetVisualSpec } from './pet-rig'

const spec: PetVisualSpec = { id: 'fire_hac_viem_dao_01', element: 'fire', rank: 'C', form: 1, rig_archetype: 'walker' }
const content = createPetLayerRig('walker')
const urls = Object.fromEntries(content.layers.map(({ role, file }) => [role, '/' + file]))
const texture = new Texture({ source: new TextureSource({ width: content.width, height: content.height }) })

describe('layered Pet playback', () => {
  it('ticks through all five cue poses and sorts the additive aura behind the body', async () => {
    const loaded = await loadLayerRigTextures({ rig: content, urls }, async () => texture)
    expect(loaded?.textures.size).toBe(content.layers.length)
    const pet = new PetRig('player', spec, { layered: loaded })
    const rig = pet.spriteHolder.getChildByLabel('pet-layer-rig')!
    const aura = rig.getChildByLabel('back_aura') as Sprite
    const head = rig.getChildByLabel('head') as Sprite
    const eyes = rig.getChildByLabel('eyes_closed') as Sprite
    expect(aura.zIndex).toBeLessThan(head.zIndex)
    expect(aura.blendMode).toBe('add')
    const timing = freshTiming()
    let elapsed = 0
    for (const pose of PET_POSES) {
      pet.applyPose(pose, 0.55)
      for (let i = 0; i < 12; i++) pet.updateIdle(elapsed += 16, timing.pet_idle)
      expect(pet.state).toBe(pose)
      expect([head.x, head.y, head.rotation].every(Number.isFinite)).toBe(true)
    }
    expect(eyes.visible).toBe(true)
    expect(head.rotation).toBeLessThan(0)
  })

  it('drops incomplete rig textures and switches cleanly between flat and procedural art', async () => {
    const load = vi.fn(async (url: string) => url.endsWith('head.png') ? undefined : texture)
    const layered = await loadLayerRigTextures({ rig: content, urls }, load)
    expect(layered).toBeUndefined()
    const pet = new PetRig('player', spec, { sprite: texture, layered })
    expect(pet.spriteHolder.children[0]).toBeInstanceOf(Sprite)
    pet.rebuild(spec)
    expect(pet.spriteHolder.children).toHaveLength(0)
    expect(pet.body.context.instructions.length).toBeGreaterThan(0)
  })
})
