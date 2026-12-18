import { CUES, createPetLayerRig, PET_POSES, type Performance } from '@aetheria/pet-layer-rig'
import { Texture, TextureSource } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { freshTiming } from '../combat/timing'
import { BlenderRig } from './blender-rig'
import { LayeredPetArt } from './layered-pet-art'
import { PetRig, type PetVisualSpec } from './pet-rig'
import {
  createPerformanceSkinController,
  inspectMeshTriangles,
  SKIN_GRID,
  SKIN_VERTEX_COUNT,
} from './skinned-pet-mesh'

function makeDummyTexture(width = 512, height = 512) {
  return new Texture({ source: new TextureSource({ width, height }) })
}

function makePerformanceWithTwistedWrist(): Performance {
  // Mirror metal_aetherblade_01 where `wrist` starts rotated ~138.7 deg at idle frame 0
  // and `blade` swings +84.5 deg at attack contact.
  const rad0 = (138.7 * Math.PI) / 180
  const c0 = Math.cos(rad0)
  const s0 = Math.sin(rad0)
  const radHit = (-145.3 * Math.PI) / 180
  const cH = Math.cos(radHit)
  const sH = Math.sin(radHit)
  const radBlade = (84.5 * Math.PI) / 180
  const cB = Math.cos(radBlade)
  const sB = Math.sin(radBlade)
  const radTorso = (26.0 * Math.PI) / 180
  const cT = Math.cos(radTorso)
  const sT = Math.sin(radTorso)

  const pieces: Performance['pieces'] = [
    {
      name: 'torso',
      role: 'body',
      vertices: [-54, -36, 54, -36, 54, 40, -54, 40],
      uv: [188, 338, 296, 338, 296, 414, 188, 414],
      triangles: [0, 1, 2, 0, 2, 3],
    },
    {
      name: 'wrist',
      role: 'body',
      vertices: [-28, -24, 16, -24, 16, 24, -28, 24],
      uv: [258, 336, 302, 336, 302, 384, 258, 384],
      triangles: [0, 1, 2, 0, 2, 3],
    },
    {
      name: 'blade',
      role: 'body',
      vertices: [-70, 0, 80, 0, 80, 50, -70, 50],
      uv: [216, 360, 366, 360, 366, 410, 216, 410],
      triangles: [0, 1, 2, 0, 2, 3],
    },
    {
      name: 'head',
      role: 'head',
      vertices: [-234, -344, 278, -344, 278, 168, -234, 168],
      uv: [0, 0, 512, 0, 512, 512, 0, 512],
      triangles: [0, 1, 2, 0, 2, 3],
    },
  ]

  const restRow = [
    0,
    1, 0, 0, 1, 242, 374,
    c0, s0, -s0, c0, 286, 360,
    1, 0, 0, 1, 286, 360,
    1, 0, 0, 1, 234, 344,
  ]
  const extremeRow = [
    1,
    cT, sT, -sT, cT, 271, 380,
    cH, sH, -sH, cH, 317, 387,
    cB, sB, -sB, cB, 317, 387,
    Math.cos(0.3), Math.sin(0.3), -Math.sin(0.3), Math.cos(0.3), 277, 350,
  ]

  const clips = Object.fromEntries(
    CUES.map((cue) => [
      cue,
      {
        title: cue,
        kind: cue === 'sword_strike' ? 'dash' : 'body',
        wind: 1,
        release: 2,
        contact: 3,
        gap: 150,
        frames: [restRow, restRow, extremeRow, extremeRow, restRow],
      },
    ]),
  ) as Performance['clips']

  return {
    schema: 'pokiwar-performance/v1',
    fps: 30,
    hashes: {},
    pieces,
    clips,
  }
}

describe('seamless continuous 2D SkinnedPetMesh', () => {
  it('guarantees exact identity at rest frame 0 even with a 138.7° rest-rotated wrist bone', () => {
    const perf = makePerformanceWithTwistedWrist()
    const tex = makeDummyTexture()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
      ['eyes_closed' as const, tex],
    ])
    const controller = createPerformanceSkinController(perf, textures, tex)
    controller.update(perf.clips.idle.frames[0], false)

    const verts = controller.skin.mesh.vertices as Float32Array
    const rest = controller.skin.restVertices
    let maxDelta = 0
    for (let i = 0; i < SKIN_VERTEX_COUNT * 2; i++) {
      const d = Math.abs(verts[i] - rest[i])
      if (d > maxDelta) maxDelta = d
    }
    expect(maxDelta).toBeLessThan(1e-4)

    const stats = inspectMeshTriangles(verts, SKIN_GRID)
    expect(stats.minSignedArea).toBeGreaterThan(200)
    expect(stats.maxEdgeRatio).toBeCloseTo(1, 4)
  })

  it('prevents triangle folding and tearing under extreme +84.5° blade swing', () => {
    const perf = makePerformanceWithTwistedWrist()
    const tex = makeDummyTexture()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
      ['eyes_closed' as const, tex],
    ])
    const rig = new BlenderRig(perf, textures, tex)
    expect(rig.skin).toBeDefined()
    rig.select('sword_strike')
    rig.scrub(3)

    const verts = rig.skin!.skin.mesh.vertices as Float32Array
    const stats = inspectMeshTriangles(verts, SKIN_GRID)
    // Every triangle remains positively oriented (zero folds / inversions / rubber smear)
    expect(stats.minSignedArea).toBeGreaterThan(80)
    expect(stats.maxEdgeRatio).toBeLessThan(1.65)
    // Underlying socket meshes remain transform-active for Combat Studio & VFX sockets
    const head = rig.root.getChildByLabel('head')!
    expect(head.x).toBeCloseTo(277, 1)
    expect(head.y).toBeCloseTo(350, 1)
  })

  it('deforms layered-physics Pets seamlessly across all PET_POSES without breaking back_aura layering', () => {
    const content = createPetLayerRig('walker')
    const tex = makeDummyTexture()
    const textures = new Map(content.layers.map((l) => [l.role, tex]))
    const spec: PetVisualSpec = {
      id: 'metal_aegis_knight_01',
      element: 'metal',
      rank: 'C',
      form: 1,
      rig_archetype: 'walker',
    }
    const pet = new PetRig('player', spec, {
      layered: { rig: content, textures, wholeSprite: tex },
      sprite: tex,
    })
    const layeredRig = pet.spriteHolder.getChildByLabel('pet-layer-rig')!
    const skinNode = layeredRig.getChildByLabel('skinned-pet-mesh')!
    expect(skinNode).toBeTruthy()
    const aura = layeredRig.getChildByLabel('back_aura')!
    expect(aura.zIndex).toBeLessThan(skinNode.zIndex)
    expect(aura.visible).toBe(false)
    expect(aura.renderable).toBe(false)
    expect(pet.backAuraHolder.children).toHaveLength(0)
    expect(pet.aura.context.instructions).toHaveLength(0)
    expect(layeredRig.getChildByLabel('body')!.renderable).toBe(false)

    const art = new LayeredPetArt(content, textures, undefined, tex)
    const timing = freshTiming()
    let elapsed = 0
    for (const pose of PET_POSES) {
      art.setPose(pose, 0.55)
      for (let i = 0; i < 8; i++) art.update((elapsed += 16))
      const verts = art.skin!.skin.mesh.vertices as Float32Array
      const stats = inspectMeshTriangles(verts, SKIN_GRID)
      expect(stats.minSignedArea, `pose ${pose} must keep positive triangle area`).toBeGreaterThan(80)
      expect(stats.maxEdgeRatio, `pose ${pose} must avoid seam stretching`).toBeLessThan(1.55)
      pet.applyPose(pose, 0.5)
      pet.updateIdle(elapsed, timing.pet_idle)
    }
  })
})
