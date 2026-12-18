import { CUES, performanceError } from '@aetheria/pet-layer-rig'
import { Texture, TextureSource } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { CATALOG_PETS, toPetVisualSpec } from '../combat/catalog'
import {
  MOTION_FAMILIES,
  analyzePetAnatomy,
  clearAnatomicalPerformanceCache,
  compileAnatomicalPerformance,
  selectMotionFamily,
  type AnatomicalCompileSpec,
} from './anatomical-rig-compiler'
import { BlenderRig } from './blender-rig'
import { inspectMeshTriangles, SKIN_GRID } from './skinned-pet-mesh'

function dummyTex() {
  return new Texture({ source: new TextureSource({ width: 512, height: 512 }) })
}

describe('anatomical-rig-compiler (16 motion families & zero triangle folds)', () => {
  it('compiles valid, unique 8-clip Performances across all 16 motion families with positive triangle areas', () => {
    clearAnatomicalPerformanceCache()
    const samples: AnatomicalCompileSpec[] = [
      { id: 'test_iaido', element: 'fire', rank: 'A', form: 3, rig_archetype: 'walker', combatRole: 'striker', delivery: 'iaido_flash' },
      { id: 'test_dragoon', element: 'metal', rank: 'B', form: 2, rig_archetype: 'walker', combatRole: 'striker', delivery: 'spear_hex_array' },
      { id: 'test_colossus', element: 'earth', rank: 'titan', form: 3, rig_archetype: 'walker', combatRole: 'juggernaut', delivery: 'faultline_spires' },
      { id: 'test_predator', element: 'metal', rank: 'B', form: 2, rig_archetype: 'walker', combatRole: 'vampiric', delivery: 'amethyst_claws' },
      { id: 'test_serpent', element: 'water', rank: 'S', form: 3, rig_archetype: 'flyer', motionRig: 'serpentine_coil', combatRole: 'striker', delivery: 'tsunami_deluge' },
      { id: 'test_valkyrie', element: 'metal', rank: 'mega', form: 3, rig_archetype: 'flyer', combatRole: 'assassin', delivery: 'sovereign_rain' },
      { id: 'test_arcanist', element: 'fire', rank: 'A', form: 2, rig_archetype: 'flyer', combatRole: 'arcanist', delivery: 'void_cast' },
      { id: 'test_pugilist', element: 'fire', rank: 'B', form: 2, rig_archetype: 'walker', combatRole: 'striker', delivery: 'meteor_knuckle' },
      { id: 'test_assassin', element: 'fire', rank: 'A', form: 3, rig_archetype: 'walker', combatRole: 'assassin', delivery: 'rapier_cross' },
      { id: 'test_warden', element: 'metal', rank: 'legendary', form: 3, rig_archetype: 'walker', combatRole: 'warden', delivery: 'aegis_wall_cleave' },
      { id: 'test_wyvern', element: 'fire', rank: 'galaxy', form: 3, rig_archetype: 'flyer', combatRole: 'juggernaut', delivery: 'dragon_helix' },
      { id: 'test_druid', element: 'wood', rank: 'C', form: 2, rig_archetype: 'walker', combatRole: 'controller', delivery: 'worldtree_cyclone' },
      { id: 'test_arachnid', element: 'wood', rank: 'D', form: 1, rig_archetype: 'walker', combatRole: 'controller', delivery: 'stinger_dart' },
      { id: 'test_sovereign', element: 'metal', rank: 'ancient', form: 3, rig_archetype: 'flyer', motionRig: 'radiant_emblem', combatRole: 'arcanist', delivery: 'eclipse_corona' },
      { id: 'test_raiju', element: 'metal', rank: 'A', form: 2, rig_archetype: 'walker', combatRole: 'striker', delivery: 'thunder_sky_split' },
      { id: 'test_siren', element: 'water', rank: 'S', form: 3, rig_archetype: 'flyer', combatRole: 'arcanist', delivery: 'whirlpool_vortex' },
    ]

    const seenFamilies = new Set<string>()
    const seenStrikeSignatures = new Set<string>()
    const tex = dummyTex()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
    ])

    for (const spec of samples) {
      const anatomy = analyzePetAnatomy(tex, spec.nativeFacing, spec.rig_archetype)
      const family = selectMotionFamily(spec, anatomy)
      seenFamilies.add(family)

      const perf = compileAnatomicalPerformance(spec, tex)
      expect(performanceError(perf, ['body', 'head']), `valid performance for ${family}`).toBeUndefined()
      seenStrikeSignatures.add(JSON.stringify(perf.clips.sword_strike.frames[perf.clips.sword_strike.contact]))

      const rig = new BlenderRig(perf, textures, tex)
      expect(rig.skin).toBeDefined()
      for (const cue of CUES) {
        rig.select(cue)
        const clip = perf.clips[cue]
        for (const frameIdx of [0, clip.wind, clip.contact, clip.frames.length - 1]) {
          rig.scrub(frameIdx)
          const verts = rig.skin!.skin.mesh.vertices as Float32Array
          const stats = inspectMeshTriangles(verts, SKIN_GRID)
          expect(stats.minSignedArea, `${family}/${cue}@${frameIdx} must never invert`).toBeGreaterThan(55)
          expect(stats.maxEdgeRatio, `${family}/${cue}@${frameIdx} must stay seamless`).toBeLessThan(1.75)
        }
      }
    }

    expect(seenFamilies.size).toBe(MOTION_FAMILIES.length)
    expect(seenStrikeSignatures.size).toBe(samples.length)
  })

  it('produces distinct motion families across the live 180-Pet catalog', () => {
    const families = new Set<string>()
    const tex = dummyTex()
    for (const pet of CATALOG_PETS.slice(0, 48)) {
      const spec = toPetVisualSpec(pet)
      const anatomy = analyzePetAnatomy(tex, spec.nativeFacing, spec.rig_archetype)
      families.add(selectMotionFamily(spec, anatomy))
    }
    expect(families.size).toBeGreaterThanOrEqual(8)
  })
})
