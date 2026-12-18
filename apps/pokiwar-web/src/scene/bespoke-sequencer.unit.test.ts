import { CUES, createPetLayerRig, performanceError } from '@aetheria/pet-layer-rig'
import { Container, Graphics, Texture, TextureSource } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import {
  ATMOSPHERE_KINDS,
  BESPOKE_STANCES,
  PET_FORMS,
  PET_RANKS,
  TRAJECTORY_PATTERNS,
  WEAPON_PROP_MOTIFS,
} from '../../../../packages/pokiwar-catalog/src/types'
import { validateBespokeChoreography } from '../../../../packages/pokiwar-catalog/src/validator'
import {
  ALL_BESPOKE_ENTRIES,
  getBespokePetEntry,
  resolveCanonicalArtFacing,
  resolveDeliveryClass,
  type AtmosphereKind,
  type BespokePetEntry,
  type BespokeStance,
  type DetachedPartSpec,
  type TrajectoryPattern,
  type WeaponPropMotif,
} from '../combat/bespoke-registry'
import { CATALOG_PETS, isSPlusRank, petHasUltimate, toPetVisualSpec } from '../combat/catalog'
import { clearAnatomicalPerformanceCache, compileAnatomicalPerformance } from './anatomical-rig-compiler'
import { compileBespokePerformance } from './bespoke-pet-rig'
import { BlenderRig } from './blender-rig'
import { paintDeliveryAttack, paintDeliveryImpact, resolveRankGameFeel } from './delivery-fx'
import { resolveImpactArchetype } from './delivery-fx/bespoke-sequencer'
import { PetRig } from './pet-rig'
import {
  SAT_SCAN_SIZE,
  SKIN_GRID,
  SKIN_STRIDE,
  SKIN_VERTEX_COUNT,
  createLayeredSkinController,
  createPerformanceSkinController,
  detectDetachedSatelliteMasks,
  inspectMeshTriangles,
} from './skinned-pet-mesh'

function makeDummyTexture(width = 512, height = 512) {
  return new Texture({ source: new TextureSource({ width, height }) })
}

function makeBespokeEntry(overrides?: {
  petId?: string
  stance?: BespokeStance
  motif?: WeaponPropMotif
  climaxMotif?: WeaponPropMotif
  trajectory?: TrajectoryPattern
  atmosphereKind?: AtmosphereKind
  detachedParts?: DetachedPartSpec[]
}): BespokePetEntry {
  const motif = overrides?.motif ?? 'yin_yang_dragon_cannons'
  const climaxMotif = overrides?.climaxMotif ?? motif
  const trajectory = overrides?.trajectory ?? 'escalating_cannon_barrage'
  const atmosphereKind = overrides?.atmosphereKind ?? 'yin_yang_eclipse'
  return {
    petId: overrides?.petId ?? 'test_bespoke_pet',
    evolutionLine: 'test_line',
    formIndex: 3,
    visualAudit: 'Synthetic visually audited test Pet with twin detached dragon cannons.',
    rig: {
      stance: overrides?.stance ?? 'floating_construct',
      facingInArt: 'right',
      headAnchor: [0.5, 0.28],
      chestCore: [0.5, 0.52],
      weaponGrip: [0.62, 0.48],
      weaponTip: [0.84, 0.36],
      castEmitter: [0.76, 0.34],
      tailTip: [0.24, 0.66],
      wingLeftTip: [0.22, 0.24],
      wingRightTip: [0.78, 0.22],
      detachedParts: overrides?.detachedParts ?? [
        {
          id: 'yin_cannon',
          box: [0.04, 0.06, 0.24, 0.28],
          anchor: [0.14, 0.17],
          behavior: 'orbit_cannon',
          phaseOffset: 0,
        },
        {
          id: 'yang_cannon',
          box: [0.76, 0.06, 0.96, 0.28],
          anchor: [0.86, 0.17],
          behavior: 'orbit_cannon',
          phaseOffset: 3.14,
        },
      ],
      idleHoverPx: 8,
      idleBreathHz: 0.65,
      windupLeanDeg: -14,
      strikeArcDeg: 28,
      leapHeightPx: 26,
      dashGapPx: 162,
      weaponSpinDeg: 180,
    },
    vfx: {
      basic: {
        motif,
        trajectory,
        primaryColor: '#38bdf8',
        secondaryColor: '#facc15',
        coreColor: '#ffffff',
        salvoCount: 2,
        scaleMul: 0.9,
        spinSpeed: 2.5,
      },
      elemental: {
        motif,
        trajectory,
        primaryColor: '#6366f1',
        secondaryColor: '#38bdf8',
        coreColor: '#e0f2fe',
        salvoCount: 4,
        scaleMul: 1.05,
        spinSpeed: 3.5,
      },
      rage: {
        motif,
        trajectory,
        primaryColor: '#f97316',
        secondaryColor: '#fde047',
        coreColor: '#fffbeb',
        salvoCount: 5,
        scaleMul: 1.2,
        spinSpeed: 4.5,
      },
      ultimate: {
        motif,
        trajectory,
        primaryColor: '#a855f7',
        secondaryColor: '#f59e0b',
        coreColor: '#ffffff',
        salvoCount: 7,
        scaleMul: 1.35,
        spinSpeed: 6,
        skyBackdropTint: '#090b1e',
        atmosphereKind,
        climaxMotif,
        quakeMul: 1.8,
      },
    },
    gameplay: {
      passiveNameVi: 'Âm Dương Hộ Tâm',
      passiveDescVi: 'Tăng sát thương kỹ năng khi hai pháo rồng cộng hưởng.',
      rageNameVi: 'Song Long Pháo Kích',
      rageDescVi: 'Khai hỏa hai đầu rồng Hắc Bạch quét ngang bàn cờ.',
      rageBoardShape: 'x_slash',
      rageFocusGem: 'elemental',
      ultimateCard: {
        nameVi: 'Thái Cực Nhật Thực Trận',
        descVi: 'Khai mở thiên khung Âm Dương, phóng 4 đợt pháo hội tụ tiêu diệt mục tiêu.',
        ruleKind: 'auto_pattern',
        favoredGem: 'elemental',
        boardShape: 'starburst8',
        boardAnchor: 'center',
        boardMode: 'devour_focus',
        radius: 2,
        count: 9,
      },
    },
  }
}

/**
 * Builds a synthetic 64x64 sprite alpha buffer containing:
 * - Main connected torso in the center `[22..42, 18..52]`
 * - Disconnected floating island #0 (top-left) `[4..14, 6..16]`
 * - Disconnected floating island #1 (top-right) `[50..60, 6..16]`
 * - A lower-left lobe `[14..24, 34..44]` CONNECTED to the main torso (must NEVER tear!)
 */
function buildSyntheticAlpha64(): Float32Array {
  const N = SAT_SCAN_SIZE
  const buf = new Float32Array(N * N)
  const fillRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        buf[y * N + x] = 1
      }
    }
  }
  fillRect(22, 18, 42, 52) // Main connected torso
  fillRect(4, 6, 14, 16) // Detached island 0
  fillRect(50, 6, 60, 16) // Detached island 1
  fillRect(14, 34, 24, 44) // Attached lobe touching torso at x=22..24
  return buf
}

describe('bespoke 29-motif / 12-trajectory / 12-atmosphere multi-phase VFX sequencer', () => {
  it('renders all 29 WeaponPropMotifs cleanly and guarantees sword_strike leaves tintOverlay.alpha === 0', () => {
    expect(WEAPON_PROP_MOTIFS).toHaveLength(29)

    for (let i = 0; i < WEAPON_PROP_MOTIFS.length; i++) {
      const motif = WEAPON_PROP_MOTIFS[i]
      const trajectory = TRAJECTORY_PATTERNS[i % TRAJECTORY_PATTERNS.length]
      const atmosphereKind = ATMOSPHERE_KINDS[i % ATMOSPHERE_KINDS.length]
      const entry = makeBespokeEntry({ motif, climaxMotif: motif, trajectory, atmosphereKind })

      // Tier 1: sword_strike MUST keep tintOverlay.alpha === 0
      const basicTint = new Graphics()
      const basicBack = new Container()
      const basicFront = new Container()
      const basicFrontGfx = new Graphics()
      const basicHandled = paintDeliveryAttack({
        bespokeEntry: entry,
        actionKind: 'sword_strike',
        world: new Container(),
        back: basicBack,
        front: basicFront,
        backGfx: new Graphics(),
        frontGfx: basicFrontGfx,
        groundGfx: new Graphics(),
        homeX: 180,
        targetX: 880,
        dir: 1,
        primary: 0x38bdf8,
        secondary: 0xfacc15,
        backdropTint: 0x090b1e,
        wind: 1,
        q: 0.72,
        decay: 0,
        emitted: 0.75,
        time: 0.85,
        echoes: [],
        tintOverlay: basicTint,
      })
      expect(basicHandled, `motif ${motif} sword_strike must render`).toBe(true)
      expect(basicTint.alpha, `motif ${motif} sword_strike must never darken viewport`).toBe(0)
      expect(
        basicFrontGfx.context.instructions.length +
          (basicFront.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0),
        `motif ${motif} sword_strike must draw recognizable primitives`,
      ).toBeGreaterThan(2)

      // Tier 4: card_cast must render full-screen spectacle + motif + climax
      const ultTint = new Graphics()
      const ultBack = new Container()
      const ultFront = new Container()
      const ultBackGfx = new Graphics()
      const ultFrontGfx = new Graphics()
      const ultGroundGfx = new Graphics()
      const ultHandled = paintDeliveryAttack({
        bespokeEntry: entry,
        effectiveRank: 'galaxy',
        petForm: 3,
        actionKind: 'card_cast',
        world: new Container(),
        back: ultBack,
        front: ultFront,
        backGfx: ultBackGfx,
        frontGfx: ultFrontGfx,
        groundGfx: ultGroundGfx,
        homeX: 180,
        targetX: 880,
        dir: 1,
        primary: 0xa855f7,
        secondary: 0xf59e0b,
        backdropTint: 0x090b1e,
        wind: 1,
        q: 0.82,
        decay: 0,
        emitted: 0.85,
        time: 1.1,
        echoes: [],
        tintOverlay: ultTint,
      })
      expect(ultHandled, `motif ${motif} card_cast must render`).toBe(true)
      expect(ultTint.alpha, `motif ${motif} card_cast must engage dramatic sky backdrop`).toBeGreaterThan(0.4)
      expect(
        ultBackGfx.context.instructions.length +
          ultFrontGfx.context.instructions.length +
          (ultBack.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0) +
          (ultFront.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0),
        `motif ${motif} card_cast must emit rich primitives`,
      ).toBeGreaterThan(10)
    }
  })

  it('renders all 12 TrajectoryPatterns and all 12 AtmosphereKinds with live satellite emitters and impact detonations', () => {
    expect(TRAJECTORY_PATTERNS).toHaveLength(12)
    expect(ATMOSPHERE_KINDS).toHaveLength(12)

    const tex = makeDummyTexture()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
    ])

    for (let i = 0; i < 12; i++) {
      const trajectory = TRAJECTORY_PATTERNS[i]
      const atmosphereKind = ATMOSPHERE_KINDS[i]
      const motif = WEAPON_PROP_MOTIFS[i]
      const climaxMotif = WEAPON_PROP_MOTIFS[(i + 7) % WEAPON_PROP_MOTIFS.length]
      const entry = makeBespokeEntry({ motif, climaxMotif, trajectory, atmosphereKind })
      const perf = compileBespokePerformance(entry)
      const rig = new BlenderRig(perf, textures, tex)
      rig.select('card_cast')
      rig.scrub(perf.clips.card_cast.contact)

      const world = new Container()
      world.addChild(rig.root)

      for (const actionKind of ['elemental_cast', 'rage_skill', 'card_cast'] as const) {
        const back = new Container()
        const front = new Container()
        const backGfx = new Graphics()
        const frontGfx = new Graphics()
        const groundGfx = new Graphics()
        const tintOverlay = new Graphics()
        const ok = paintDeliveryAttack({
          bespokeEntry: entry,
          actionKind,
          world,
          back,
          front,
          backGfx,
          frontGfx,
          groundGfx,
          motion: rig,
          homeX: 180,
          targetX: 880,
          dir: 1,
          primary: 0x38bdf8,
          secondary: 0xfacc15,
          backdropTint: 0x090b1e,
          wind: 1,
          q: 0.78,
          decay: 0.05,
          emitted: 0.8,
          time: 0.95,
          echoes: [],
          tintOverlay,
        })
        expect(ok, `${trajectory}/${atmosphereKind}/${actionKind}`).toBe(true)

        const flash = new Graphics()
        const backFlash = new Graphics()
        const impactFront = new Container()
        const impactBack = new Container()
        const impactOk = paintDeliveryImpact({
          bespokeEntry: entry,
          actionKind,
          flash,
          backFlash,
          frontContainer: impactFront,
          backContainer: impactBack,
          targetX: 880,
          targetY: 330,
          pointX: 880,
          pointY: 330,
          recoil: 1,
          primary: 0x38bdf8,
          secondary: 0xfacc15,
          q: 0.35,
          flare: 0.7,
          charged: actionKind !== 'elemental_cast',
          shieldAbsorbed: 0,
          hpDamage: 240,
          elementRelation: 'advantage',
        })
        expect(impactOk, `impact ${trajectory}/${actionKind}`).toBe(true)
        expect(flash.context.instructions.length).toBeGreaterThan(2)
        expect(impactFront.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0).toBeGreaterThan(4)
      }

      // Guard buff must NEVER be hijacked by bespoke attack/impact sequencer (preserves tidecrest!)
      expect(
        paintDeliveryAttack({
          bespokeEntry: entry,
          actionKind: 'guard_buff',
          world,
          back: new Container(),
          front: new Container(),
          backGfx: new Graphics(),
          frontGfx: new Graphics(),
          groundGfx: new Graphics(),
          homeX: 180,
          targetX: 880,
          dir: 1,
          primary: 0x38bdf8,
          secondary: 0xfacc15,
          backdropTint: 0x090b1e,
          wind: 1,
          q: 0.5,
          decay: 0,
          emitted: 0.5,
          time: 0.5,
          echoes: [],
          tintOverlay: new Graphics(),
        }),
      ).toBe(false)
    }
  })
})

describe('bespoke anatomical rig & connected-component detached satellite-bone skinner', () => {
  it('isolates disconnected satellite islands without tearing connected torso pixels and keeps minSignedArea > 55', () => {
    const alpha64 = buildSyntheticAlpha64()
    const detachedParts: DetachedPartSpec[] = [
      { id: 'left_dragon', box: [0.02, 0.04, 0.28, 0.3], anchor: [0.14, 0.17], behavior: 'orbit_cannon', phaseOffset: 0 },
      { id: 'right_dragon', box: [0.72, 0.04, 0.98, 0.3], anchor: [0.86, 0.17], behavior: 'orbit_cannon', phaseOffset: 3.14 },
      { id: 'connected_arm', box: [0.18, 0.5, 0.4, 0.72], anchor: [0.28, 0.6], behavior: 'hover_companion', phaseOffset: 1.2 },
    ]

    const masks = detectDetachedSatelliteMasks(undefined, detachedParts, [0.5, 0.52], alpha64)
    expect(masks).not.toBeNull()
    expect(masks!.islandPixelCounts[0]).toBeGreaterThan(50)
    expect(masks!.islandPixelCounts[1]).toBeGreaterThan(50)
    // Box #2 overlaps pixels connected to the main torso -> MUST NOT be torn off!
    expect(masks!.islandPixelCounts[2]).toBe(0)

    // Verify zero overlap between mainBodyMask and satellite island masks
    for (let v = 0; v < SKIN_VERTEX_COUNT; v++) {
      if (masks!.mainBodyMask[v] > 0) {
        expect(masks!.satMasks[0][v]).toBe(0)
        expect(masks!.satMasks[1][v]).toBe(0)
      }
    }

    const entry = makeBespokeEntry({ detachedParts })
    const perf = compileBespokePerformance(entry)
    expect(performanceError(perf, ['body', 'head'])).toBeUndefined()
    expect(perf.pieces.map((p) => p.name)).toContain('sat0')
    expect(perf.pieces.map((p) => p.name)).toContain('sat1')
    expect(perf.pieces.map((p) => p.name)).toContain('sat2')

    const tex = makeDummyTexture()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
    ])
    const controller = createPerformanceSkinController(perf, textures, tex, {
      detachedParts,
      chestCore: entry.rig.chestCore,
      alpha64,
    })

    // Exact identity at rest frame 0 with rest minSignedArea > 200
    controller.update(perf.clips.idle.frames[0], false)
    const restVerts = controller.skin.mesh.vertices as Float32Array
    const restStats = inspectMeshTriangles(restVerts, SKIN_GRID)
    expect(restStats.minSignedArea).toBeGreaterThan(200)
    expect(restStats.maxEdgeRatio).toBeCloseTo(1, 4)

    // Verify independent multi-part idle articulation across the full breath cycle
    // (wing & wingR flap in opposite signs, tail lags torso out of phase!)
    const pieceIdx = new Map(perf.pieces.map((p, i) => [p.name, i]))
    expect(pieceIdx.has('wing')).toBe(true)
    expect(pieceIdx.has('wingR')).toBe(true)
    const idleFrames = perf.clips.idle.frames
    const angleAt = (name: string, frameIndex: number) => {
      const idx = pieceIdx.get(name)!
      const row = idleFrames[frameIndex]
      const j = 1 + 6 * idx
      return Math.atan2(row[j + 1], row[j])
    }
    let wingPeakF = 0
    let maxWingL = -1
    let maxWingR = -1
    let tailPeakF = 0
    let tailPeakMag = -1
    let torsoPeakF = 0
    let torsoPeakMag = -1
    for (let f = 0; f < idleFrames.length; f++) {
      const tAng = angleAt('torso', f)
      const wL = Math.abs(angleAt('wing', f) - tAng)
      const wR = Math.abs(angleAt('wingR', f) - tAng)
      const tailRel = Math.abs(angleAt('tail', f) - tAng)
      if (wL > maxWingL) {
        maxWingL = wL
        wingPeakF = f
      }
      if (wR > maxWingR) maxWingR = wR
      if (Math.abs(tAng) > torsoPeakMag) {
        torsoPeakMag = Math.abs(tAng)
        torsoPeakF = f
      }
      if (tailRel > tailPeakMag) {
        tailPeakMag = tailRel
        tailPeakF = f
      }
    }
    const wingLAtPeak = angleAt('wing', wingPeakF) - angleAt('torso', wingPeakF)
    const wingRAtPeak = angleAt('wingR', wingPeakF) - angleAt('torso', wingPeakF)
    expect(maxWingL).toBeGreaterThan(0.12)
    expect(maxWingR).toBeGreaterThan(0.11)
    expect(wingLAtPeak * wingRAtPeak).toBeLessThan(0) // left & right wings flap symmetrically in opposite screen angles
    expect(tailPeakMag).toBeGreaterThan(0.14)
    expect(tailPeakF).not.toBe(torsoPeakF)
    // Verify 2-joint S-curve tail chain (`tail` -> `tailTip`) where tip lags base out of phase!
    expect(pieceIdx.has('tailTip')).toBe(true)
    let tailTipPeakF = 0
    let tailTipRelMag = -1
    for (let f = 0; f < idleFrames.length; f++) {
      const tipRel = Math.abs(angleAt('tailTip', f) - angleAt('tail', f))
      if (tipRel > tailTipRelMag) {
        tailTipRelMag = tipRel
        tailTipPeakF = f
      }
    }
    expect(tailTipRelMag).toBeGreaterThan(0.08)
    expect(tailTipPeakF).not.toBe(tailPeakF)

    // Every frame across all 8 clips keeps minSignedArea > 55 and maxEdgeRatio < 1.75
    for (const cue of CUES) {
      const clip = perf.clips[cue]
      for (const frameIdx of [0, clip.wind, clip.release, clip.contact, clip.frames.length - 1]) {
        controller.update(clip.frames[frameIdx], false)
        const verts = controller.skin.mesh.vertices as Float32Array
        const stats = inspectMeshTriangles(verts, SKIN_GRID)
        expect(stats.minSignedArea, `${cue}@${frameIdx} minSignedArea`).toBeGreaterThan(55)
        expect(stats.maxEdgeRatio, `${cue}@${frameIdx} maxEdgeRatio`).toBeLessThan(1.75)
      }
    }

    // Confirm layered skin controller also supports sat0..sat2 cleanly
    const layerRig = createPetLayerRig('flyer')
    const layerTextures = new Map(layerRig.layers.map((l) => [l.role, tex]))
    const layeredCtrl = createLayeredSkinController(layerRig, layerTextures, tex, {
      detachedParts,
      chestCore: entry.rig.chestCore,
      alpha64,
    })
    layeredCtrl.update(
      new Map([
        ['body', { x: 0, y: -4, rotation: 0.05, scaleX: 1, scaleY: 1, pivotX: 256, pivotY: 266 }],
        ['sat0', { x: 10, y: -8, rotation: 0.2, scaleX: 1.05, scaleY: 1.05, pivotX: 72, pivotY: 87 }],
        ['sat1', { x: -10, y: -6, rotation: -0.2, scaleX: 1.05, scaleY: 1.05, pivotX: 440, pivotY: 87 }],
      ]),
      false,
    )
    const layeredStats = inspectMeshTriangles(layeredCtrl.skin.mesh.vertices as Float32Array, SKIN_GRID)
    expect(layeredStats.minSignedArea).toBeGreaterThan(55)
    expect(layeredStats.maxEdgeRatio).toBeLessThan(1.75)
    expect(SKIN_STRIDE).toBe(25)
  })

  it('compiles valid 8-clip bespoke Performances for all 14 BespokeStances via compileAnatomicalPerformance', () => {
    clearAnatomicalPerformanceCache()
    const tex = makeDummyTexture()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
    ])
    expect(BESPOKE_STANCES).toHaveLength(14)

    for (const stance of BESPOKE_STANCES) {
      const entry = makeBespokeEntry({ petId: `pet_${stance}`, stance })
      const perf = compileAnatomicalPerformance(
        {
          id: entry.petId,
          element: 'metal',
          rank: 'S',
          form: 3,
          rig_archetype: stance.startsWith('winged') || stance.startsWith('floating') || stance === 'serpentine_siren' ? 'flyer' : 'walker',
          bespokeEntry: entry,
        },
        tex,
      )
      expect(performanceError(perf, ['body', 'head']), `stance ${stance} must be valid`).toBeUndefined()
      const rig = new BlenderRig(perf, textures, tex)
      rig.select('card_cast')
      rig.scrub(perf.clips.card_cast.contact)
      const stats = inspectMeshTriangles(rig.skin!.skin.mesh.vertices as Float32Array, SKIN_GRID)
      expect(stats.minSignedArea, `${stance} card_cast contact`).toBeGreaterThan(55)
      expect(stats.maxEdgeRatio, `${stance} card_cast contact`).toBeLessThan(1.75)
    }
  })

  it('validates bespoke choreography schema and rejects hex/anchor/enum/angle-bracket defects', () => {
    expect(validateBespokeChoreography({ schema_version: '1.0.0', entries: [] }).valid).toBe(true)

    const validEntry = makeBespokeEntry()
    expect(validateBespokeChoreography({ schema_version: '1.0.0', entries: [validEntry] }).valid).toBe(true)

    const badEntry = structuredClone(validEntry)
    badEntry.vfx.basic.primaryColor = 'not-a-hex'
    badEntry.rig.headAnchor = [1.4, -0.1]
    badEntry.gameplay.passiveDescVi = 'Chứa ký tự cấm <script>'
    const res = validateBespokeChoreography({ schema_version: '1.0.0', entries: [badEntry] })
    expect(res.valid).toBe(false)
    expect(res.errors.some((e) => e.includes('primaryColor'))).toBe(true)
    expect(res.errors.some((e) => e.includes('headAnchor'))).toBe(true)
    expect(res.errors.some((e) => e.includes('<'))).toBe(true)
  })
})

describe('live 192-Pet bespoke-choreography.json coverage, 11-Rank game-feel escalation & detached satellite rigs', () => {
  it('enforces monotonic 11-Rank (D..ancient) × 3-Form game-feel escalation, 0 Basic dim & 0 Sub-S sky-dome', () => {
    expect(PET_RANKS).toHaveLength(11)
    for (const form of PET_FORMS) {
      let prevScale = 0
      let prevShake = 0
      let prevHitstop = 0
      let prevDim = -1
      for (const rank of PET_RANKS) {
        const feel = resolveRankGameFeel(rank, form)
        expect(feel.vfxScale, `${rank}/F${form} vfxScale monotonic`).toBeGreaterThan(prevScale)
        expect(feel.shakeMul, `${rank}/F${form} shakeMul monotonic`).toBeGreaterThan(prevShake)
        expect(feel.hitstopMs, `${rank}/F${form} hitstopMs monotonic`).toBeGreaterThan(prevHitstop)
        expect(feel.dimAlpha, `${rank}/F${form} dimAlpha non-decreasing`).toBeGreaterThanOrEqual(prevDim)
        expect(feel.actionDimAlpha('sword_strike'), `${rank}/F${form} basic dim must be 0`).toBe(0)
        if (!isSPlusRank(rank)) {
          expect(feel.hasUltimate).toBe(false)
          expect(feel.atmosphereAllowance).toBe('none')
          expect(feel.actionDimAlpha('elemental_cast')).toBe(0)
          expect(feel.actionDimAlpha('rage_skill')).toBeLessThanOrEqual(0.08)
          expect(feel.actionDimAlpha('card_cast')).toBe(0)
        } else {
          expect(feel.hasUltimate).toBe(true)
          expect(feel.atmosphereAllowance).not.toBe('none')
          expect(feel.actionDimAlpha('card_cast')).toBeGreaterThanOrEqual(0.28)
        }
        prevScale = feel.vfxScale
        prevShake = feel.shakeMul
        prevHitstop = feel.hitstopMs
        prevDim = feel.dimAlpha
      }
    }

    // Verify all 11 ranks render cleanly in preview mode and dim escalates strictly on S..ancient Ultimates
    const sample = getBespokePetEntry('tidecrest')!
    let lastUltDim = 0
    for (const rank of PET_RANKS) {
      const tintOverlay = new Graphics()
      const back = new Container()
      const front = new Container()
      const backGfx = new Graphics()
      const frontGfx = new Graphics()
      const groundGfx = new Graphics()
      expect(
        paintDeliveryAttack({
          bespokeEntry: sample,
          effectiveRank: rank,
          petForm: 3,
          allowRankPreviewUltimate: true,
          actionKind: 'card_cast',
          world: new Container(),
          back,
          front,
          backGfx,
          frontGfx,
          groundGfx,
          homeX: 180,
          targetX: 880,
          dir: 1,
          primary: 0x38bdf8,
          secondary: 0xfacc15,
          backdropTint: 0x090b1e,
          wind: 1,
          q: 0.76,
          decay: 0,
          emitted: 0.8,
          time: 0.9,
          echoes: [],
          tintOverlay,
        }),
      ).toBe(true)
      if (!isSPlusRank(rank)) {
        expect(tintOverlay.alpha, `Sub-S ${rank} must never darken for card_cast`).toBe(0)
      } else {
        expect(tintOverlay.alpha, `S+ ${rank} dim must strictly escalate`).toBeGreaterThan(lastUltDim)
        lastUltDim = tintOverlay.alpha
      }
    }
  })

  it('renders ALL 192/192 live ALL_BESPOKE_ENTRIES with 0 Ultimate on Sub-S, 33 Ultimates on Rank S, and 0 basic dimming', () => {
    expect(ALL_BESPOKE_ENTRIES).toHaveLength(192)
    expect(CATALOG_PETS).toHaveLength(192)

    let runs = 0
    let subSCount = 0
    let sPlusCount = 0

    for (const pet of CATALOG_PETS) {
      const entry = getBespokePetEntry(pet.id)
      expect(entry, `live bespoke entry must exist for ${pet.id}`).toBeDefined()
      const isSPlus = petHasUltimate(pet.rank)
      if (isSPlus) {
        sPlusCount++
        expect(entry!.vfx.ultimate, `${pet.id} (Rank ${pet.rank}) must have vfx.ultimate`).not.toBeNull()
      } else {
        subSCount++
        expect(entry!.vfx.ultimate, `${pet.id} (Sub-S Rank ${pet.rank}) must have vfx.ultimate === null`).toBeNull()
      }

      const actions = isSPlus
        ? (['sword_strike', 'elemental_cast', 'rage_skill', 'card_cast'] as const)
        : (['sword_strike', 'elemental_cast', 'rage_skill'] as const)

      for (const actionKind of actions) {
        const back = new Container()
        const front = new Container()
        const backGfx = new Graphics()
        const frontGfx = new Graphics()
        const groundGfx = new Graphics()
        const tintOverlay = new Graphics()

        const ok = paintDeliveryAttack({
          bespokeEntry: entry,
          effectiveRank: pet.rank,
          petForm: pet.form,
          actionKind,
          world: new Container(),
          back,
          front,
          backGfx,
          frontGfx,
          groundGfx,
          homeX: 180,
          targetX: 880,
          dir: 1,
          primary: 0x38bdf8,
          secondary: 0xfacc15,
          backdropTint: 0x090b1e,
          wind: 1,
          q: 0.76,
          decay: 0,
          emitted: 0.8,
          time: 0.9,
          echoes: [],
          tintOverlay,
        })
        expect(ok, `${pet.id}/${actionKind} must render`).toBe(true)
        if (actionKind === 'sword_strike') {
          expect(tintOverlay.alpha, `${pet.id} sword_strike must keep tintOverlay.alpha === 0`).toBe(0)
        } else if (actionKind === 'elemental_cast' && !isSPlus) {
          expect(tintOverlay.alpha, `${pet.id} Sub-S elemental_cast must keep tintOverlay.alpha === 0`).toBe(0)
        } else if (actionKind === 'rage_skill' && !isSPlus) {
          expect(tintOverlay.alpha, `${pet.id} Sub-S rage dim <= 0.08`).toBeLessThanOrEqual(0.08)
        } else if (actionKind === 'card_cast') {
          expect(tintOverlay.alpha, `${pet.id} S+ card_cast must darken backdrop`).toBeGreaterThanOrEqual(0.25)
        }
        const primitiveCount =
          backGfx.context.instructions.length +
          frontGfx.context.instructions.length +
          groundGfx.context.instructions.length +
          (back.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0) +
          (front.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0)
        expect(primitiveCount, `${pet.id}/${actionKind} must emit primitives`).toBeGreaterThan(2)

        const flash = new Graphics()
        const backFlash = new Graphics()
        const impactFront = new Container()
        const impactBack = new Container()
        expect(
          paintDeliveryImpact({
            bespokeEntry: entry,
            effectiveRank: pet.rank,
            petForm: pet.form,
            actionKind,
            flash,
            backFlash,
            frontContainer: impactFront,
            backContainer: impactBack,
            targetX: 880,
            targetY: 330,
            pointX: 880,
            pointY: 330,
            recoil: 1,
            primary: 0x38bdf8,
            secondary: 0xfacc15,
            q: 0.35,
            flare: 0.65,
            charged: actionKind === 'rage_skill' || actionKind === 'card_cast',
            shieldAbsorbed: 0,
            hpDamage: 180,
            elementRelation: 'neutral',
          }),
          `${pet.id}/${actionKind} impact must render`,
        ).toBe(true)

        runs++
      }
    }

    expect(subSCount).toBe(159)
    expect(sPlusCount).toBe(33)
    expect(runs).toBe(159 * 3 + 33 * 4)
  })

  it('enforces combat facing (player faces Right, opponent faces Left), ranged anchor discipline, and 7 distinct Boss impact archetypes across all 192 Pets', () => {
    const archetypesSeen = new Set<string>()
    for (const pet of CATALOG_PETS) {
      const entry = getBespokePetEntry(pet.id)!
      const canonical = resolveCanonicalArtFacing(pet.id, pet.native_facing)
      const artDir = canonical === 'left' ? -1 : 1

      // Verify PetRig horizontal mirroring: player (+1 screen forward), opponent (-1 screen forward)
      const playerRig = new PetRig('player', { ...toPetVisualSpec(pet), nativeFacing: canonical })
      const oppRig = new PetRig('opponent', { ...toPetVisualSpec(pet), nativeFacing: canonical })
      const playerScreenForward = Math.sign(playerRig.pivot.scale.x) * artDir
      const oppScreenForward = Math.sign(oppRig.pivot.scale.x) * artDir
      expect(playerScreenForward, `${pet.id} on player side must face Right (+1)`).toBe(1)
      expect(oppScreenForward, `${pet.id} on opponent side must face Left (-1)`).toBe(-1)

      // Verify ranged ('wave') clips NEVER move forward after their projectile (`approach === 0`, `dx * artDir <= 2`)
      const perf = compileBespokePerformance(entry, canonical, pet.rig_archetype, pet.rank, pet.form, `check:${pet.id}`)
      const torsoRestX = perf.clips.idle.frames[0][5]
      for (const [cue, spec] of [
        ['sword_strike', entry.vfx.basic],
        ['elemental_cast', entry.vfx.elemental],
        ['rage_skill', entry.vfx.rage],
      ] as const) {
        const expectedKind = resolveDeliveryClass(spec.trajectory)
        const clip = perf.clips[cue]
        expect(clip.kind, `${pet.id}/${cue} clip kind must match trajectory ${spec.trajectory}`).toBe(expectedKind)
        if (expectedKind === 'wave') {
          for (let f = 0; f < clip.frames.length; f++) {
            expect(clip.frames[f][0], `${pet.id}/${cue}@${f} ranged clip approach must be 0`).toBe(0)
            const forwardDrift = (clip.frames[f][5] - torsoRestX) * artDir
            expect(forwardDrift, `${pet.id}/${cue}@${f} ranged caster must not walk forward after projectile`).toBeLessThanOrEqual(4)
          }
        }
        archetypesSeen.add(resolveImpactArchetype(spec.motif))
      }
    }
    expect(archetypesSeen.size).toBe(7)
  })

  it('compiles valid satellite-skinned meshes (minSignedArea > 55, maxEdgeRatio < 1.75) for all detached-part Pets', () => {
    const detachedEntries = ALL_BESPOKE_ENTRIES.filter(
      (entry) => (entry.rig.detachedParts?.length ?? 0) > 0,
    )
    expect(detachedEntries.length).toBeGreaterThanOrEqual(48)

    const tex = makeDummyTexture()
    const textures = new Map([
      ['body' as const, tex],
      ['head' as const, tex],
    ])
    const petById = new Map(CATALOG_PETS.map((p) => [p.id, p]))

    for (const entry of detachedEntries) {
      const catPet = petById.get(entry.petId)!
      const perf = compileBespokePerformance(
        entry,
        catPet.native_facing ?? 'right',
        catPet.rig_archetype,
        catPet.rank,
        catPet.form,
        `live:${entry.petId}`,
      )
      expect(
        performanceError(perf, ['body', 'head']),
        `${entry.petId} bespoke Performance must be valid`,
      ).toBeUndefined()
      expect(perf.pieces.some((p) => p.name === 'sat0')).toBe(true)

      const rig = new BlenderRig(perf, textures, tex)
      for (const cue of ['idle', 'sword_strike', 'rage_skill', 'card_cast'] as const) {
        rig.select(cue)
        const clip = perf.clips[cue]
        for (const f of [0, clip.wind, clip.contact, clip.frames.length - 1]) {
          rig.scrub(f)
          const stats = inspectMeshTriangles(rig.skin!.skin.mesh.vertices as Float32Array, SKIN_GRID)
          expect(stats.minSignedArea, `${entry.petId}/${cue}@${f} minSignedArea`).toBeGreaterThan(55)
          expect(stats.maxEdgeRatio, `${entry.petId}/${cue}@${f} maxEdgeRatio`).toBeLessThan(1.75)
        }
      }
    }
  })
})
