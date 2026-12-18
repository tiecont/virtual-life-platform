import { createPetLayerRig, type RigRole } from '@aetheria/pet-layer-rig'
import { Texture } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { getBespokePetEntry, resolveCanonicalArtFacing, shouldFlipPetArt } from '../combat/bespoke-registry'
import { CATALOG_PETS, toPetVisualSpec } from '../combat/catalog'
import type { Timing } from '../combat/timing'
import { compileAnatomicalPerformance } from './anatomical-rig-compiler'
import { PetRig } from './pet-rig'

describe('PetRig 100% Face-to-Face Orientation (192 Pets × 2 Sides)', () => {
  it('keeps every single one of all 192 Pets facing its opponent across rebuild, idle, attack, cast, hit, and reset', () => {
    expect(CATALOG_PETS.length).toBeGreaterThanOrEqual(192)
    let leftNativeCount = 0
    let rightNativeCount = 0

    for (const pet of CATALOG_PETS) {
      const nativeFacing = resolveCanonicalArtFacing(pet.id, pet.native_facing)
      if (nativeFacing === 'left') leftNativeCount++
      else rightNativeCount++

      const baseSpec = {
        ...toPetVisualSpec(pet),
        nativeFacing,
      }
      const bespokeEntry = getBespokePetEntry(pet.id)
      const perf = compileAnatomicalPerformance(
        {
          ...baseSpec,
          bespokeEntry,
        },
        Texture.WHITE,
      )
      const model = createPetLayerRig(pet.rig_archetype)
      model.layers = model.layers.filter(({ role }) => role === 'body' || role === 'head')
      model.performance = perf
      const textures = new Map<RigRole, Texture>([
        ['body', Texture.WHITE],
        ['head', Texture.WHITE],
      ])

      for (const side of ['player', 'opponent'] as const) {
        const dir = side === 'player' ? 1 : -1
        const expectedSign = dir * (nativeFacing === 'left' ? -1 : 1)
        const rig = new PetRig(side, baseSpec, {
          layered: { rig: model, textures, wholeSprite: Texture.WHITE },
          sprite: Texture.WHITE,
        })

        expect(Math.sign(rig.pivot.scale.x), `${pet.id} (${side}) after rebuild`).toBe(expectedSign)

        const idleTiming: Timing['pet_idle'] = {
          breath_cycle_ms: 2400,
          breath_scale_y: 0.03,
          float_cycle_ms: 2800,
          float_amplitude_px: 8,
        }
        rig.updateIdle(420, idleTiming)
        expect(Math.sign(rig.pivot.scale.x), `${pet.id} (${side}) after updateIdle`).toBe(expectedSign)

        for (const pose of ['attack', 'cast', 'hit', 'idle'] as const) {
          rig.applyPose(pose, 0.5)
          expect(Math.sign(rig.pivot.scale.x), `${pet.id} (${side}) during ${pose}`).toBe(expectedSign)
        }

        rig.resetAfterTurn()
        expect(Math.sign(rig.pivot.scale.x), `${pet.id} (${side}) after resetAfterTurn`).toBe(expectedSign)

        // Verify portrait & pedestal flip helper matches combat facing
        const desiredFacing: 'left' | 'right' = side === 'player' ? 'right' : 'left'
        expect(shouldFlipPetArt(pet.id, desiredFacing, pet.native_facing)).toBe(nativeFacing !== desiredFacing)
      }
    }

    expect(leftNativeCount).toBeGreaterThanOrEqual(40)
    expect(rightNativeCount).toBeGreaterThanOrEqual(80)
  })
})
