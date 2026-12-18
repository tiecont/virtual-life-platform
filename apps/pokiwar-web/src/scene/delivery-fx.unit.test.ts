import { Container, Graphics, Texture } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import {
  DELIVERY_SIGNATURES,
  hasCustomDeliveryAttack,
  paintDeliveryAttack,
  paintDeliveryGuard,
  paintDeliveryImpact,
  resolveDeliverySignature,
  ULTIMATE_CINEMA_STYLES,
  type StrikeKind,
} from './delivery-fx'
import { CATALOG_PETS } from '../combat/catalog'
import { classifyDeliveryArchetype, DELIVERY_ARCHETYPES, impactShader } from './vfx'

vi.mock('pixi-filters', () => {
  class MockFilter {
    constructor(public readonly options?: unknown) {}
    destroy = vi.fn()
  }
  return {
    BulgePinchFilter: MockFilter,
    GlowFilter: MockFilter,
    RGBSplitFilter: MockFilter,
    ZoomBlurFilter: MockFilter,
  }
})

const STRIKES: readonly StrikeKind[] = [
  'sword_strike',
  'elemental_cast',
  'rage_skill',
  'card_cast',
  'guard_buff',
]

const ALL_38_CATALOG_DELIVERIES: readonly string[] = [
  'abyssal_deluge',
  'abyssal_web',
  'aegis_cleave',
  'blade_shift',
  'blizzard_fang',
  'bloom_alchemy',
  'bubble_jet',
  'canopy_sanctuary',
  'crescent_rend',
  'crimson_combo',
  'crystal_claw',
  'crystal_quake',
  'dragon_fist',
  'dragon_inferno',
  'ember_cut',
  'ember_jab',
  'emerald_howl',
  'frost_nova',
  'frost_paw',
  'geode_cataclysm',
  'glacier_rend',
  'judgement_cross',
  'lance_array',
  'leaf_dart',
  'maelstrom_veil',
  'obsidian_cataclysm',
  'petal_wisp',
  'shard_sting',
  'silver_slash',
  'solar_cataclysm',
  'sovereign_core',
  'spark_bite',
  'thorn_flurry',
  'thunder_cleave',
  'thunder_matrix',
  'venom_crystal',
  'volt_siphon',
  'worldtree_storm',
]

describe('data-driven 38-Pet unique multi-layer texture & UV-ribbon delivery VFX', () => {
  it('gives all 38 catalog deliveries 38 distinct formations (1-to-1, zero Pet ID hardcoding)', () => {
    const coveredArchetypes = new Set<string>()
    const distinctFormations = new Set<string>()

    expect(Object.keys(DELIVERY_SIGNATURES)).toHaveLength(38)
    for (const delivery of ALL_38_CATALOG_DELIVERIES) {
      const archetype = classifyDeliveryArchetype(delivery)
      expect(archetype, `delivery ${delivery} must not fall back to default`).not.toBe('default')
      expect(hasCustomDeliveryAttack(delivery)).toBe(true)
      coveredArchetypes.add(archetype)

      const sig = resolveDeliverySignature(delivery)
      expect(sig, `delivery ${delivery} must have a dedicated signature`).toBeDefined()
      distinctFormations.add(sig!.formation)
    }

    expect(coveredArchetypes.size).toBe(DELIVERY_ARCHETYPES.length)
    expect(distinctFormations.size).toBe(38)
    expect(hasCustomDeliveryAttack(undefined)).toBe(false)
    expect(classifyDeliveryArchetype('unknown_placeholder')).toBe('default')
  })

  it('selects heavy impact shader for cinematic delivery archetypes', () => {
    const baseEvent = {
      type: 'damage_impact' as const,
      actor: 'player' as const,
      target: 'opponent' as const,
      raw_damage: 180,
      mitigated_damage: 180,
      shield_absorbed: 0,
      hp_damage: 180,
      target_hp_after: 500,
      target_shield_after: 0,
      element_relation: 'neutral' as const,
      vfx_key: 'custom_vfx',
      hit_stop_tier: 'light' as const,
      combo_index: 1,
    }
    for (const delivery of ['lance_array', 'sovereign_core', 'solar_cataclysm', 'thunder_matrix', 'abyssal_deluge', 'geode_cataclysm']) {
      expect(impactShader(baseEvent, delivery)).toBeDefined()
    }
  })

  it('renders textured sprites, UV ribbons, impact bursts, and guard domes across all 38 deliveries × 5 contexts (190 runs)', () => {
    for (const delivery of ALL_38_CATALOG_DELIVERIES) {
      for (const actionKind of STRIKES) {
        const world = new Container()
        const back = new Container()
        const front = new Container()
        const backGfx = new Graphics()
        const frontGfx = new Graphics()
        const groundGfx = new Graphics()
        const tintOverlay = new Graphics()

        const handled = paintDeliveryAttack({
          delivery,
          actionKind,
          world,
          back,
          front,
          backGfx,
          frontGfx,
          groundGfx,
          primaryTexture: Texture.WHITE,
          impactTexture: Texture.WHITE,
          runeTexture: Texture.WHITE,
          weaponSamples: [
            { time: 0.72, tip: { x: 240, y: 290 }, grip: { x: 210, y: 340 } },
            { time: 0.85, tip: { x: 310, y: 270 }, grip: { x: 255, y: 330 } },
          ],
          homeX: 180,
          targetX: 880,
          dir: 1,
          primary: 0x00e5ff,
          secondary: 0xfff099,
          backdropTint: 0x051326,
          wind: 1,
          q: 0.72,
          decay: 0.1,
          emitted: 0.75,
          time: 0.85,
          echoes: [],
          tintOverlay,
        })
        expect(handled).toBe(true)

        const backStage = back.getChildByLabel('vfx-delivery-stage')
        const frontStage = front.getChildByLabel('vfx-delivery-stage')
        expect(backStage, `${delivery}/${actionKind} must attach back delivery stage`).toBeTruthy()
        expect(frontStage, `${delivery}/${actionKind} must attach front delivery stage`).toBeTruthy()
        expect(
          (backStage?.children.length ?? 0) + (frontStage?.children.length ?? 0),
          `${delivery}/${actionKind} must emit textured sprites or UV ribbons`,
        ).toBeGreaterThan(2)

        const flash = new Graphics()
        const backFlash = new Graphics()
        const impactFront = new Container()
        const impactBack = new Container()
        const impactHandled = paintDeliveryImpact({
          delivery,
          actionKind,
          flash,
          backFlash,
          frontContainer: impactFront,
          backContainer: impactBack,
          primaryTexture: Texture.WHITE,
          impactTexture: Texture.WHITE,
          runeTexture: Texture.WHITE,
          targetX: 880,
          targetY: 330,
          pointX: 880,
          pointY: 330,
          recoil: 1,
          primary: 0x00e5ff,
          secondary: 0xfff099,
          q: 0.35,
          flare: 0.6,
          charged: actionKind === 'rage_skill' || actionKind === 'card_cast',
          shieldAbsorbed: actionKind === 'sword_strike' ? 40 : 0,
          hpDamage: 140,
          elementRelation: actionKind === 'card_cast' ? 'advantage' : 'neutral',
        })
        expect(impactHandled).toBe(true)
        expect(flash.context.instructions.length).toBeGreaterThan(0)
        expect(backFlash.context.instructions.length).toBeGreaterThan(0)
        expect(impactFront.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0).toBeGreaterThan(3)
      }

      const guardBack = new Container()
      const guardFront = new Container()
      const guardGfx = new Graphics()
      expect(
        paintDeliveryGuard({
          delivery,
          back: guardBack,
          front: guardFront,
          gfx: guardGfx,
          primaryTexture: Texture.WHITE,
          runeTexture: Texture.WHITE,
          cx: 220,
          cy: 330,
          primary: 0x00e5ff,
          secondary: 0xfff099,
          rise: 0.85,
          fade: 0.1,
          t: 0.5,
        }),
      ).toBe(true)
      expect(guardFront.getChildByLabel('vfx-delivery-stage')?.children.length ?? 0).toBeGreaterThan(3)
    }
  })

  it('gives all 192 catalog Pets unique vfx_profile keys and merges per-bundle metadata overrides cleanly', () => {
    expect(CATALOG_PETS).toHaveLength(192)
    const profiles = new Set(CATALOG_PETS.map((pet) => pet.vfx_profile))
    expect(profiles.size).toBe(192)

    const base = resolveDeliverySignature('dragon_inferno')
    expect(base).toBeDefined()
    const overridden = resolveDeliverySignature('dragon_inferno', {
      runeMode: 'sky_mandala',
      projectileCount: 7,
      ribbonCount: 6,
      moteCount: 30,
      primaryScale: 325,
      impactSpin: 1.18,
      dramaticDim: 0.52,
    })
    expect(overridden).toMatchObject({
      id: base!.id,
      formation: base!.formation,
      runeMode: 'sky_mandala',
      projectileCount: 7,
      ribbonCount: 6,
      moteCount: 30,
      primaryScale: 325,
      impactSpin: 1.18,
      dramaticDim: 0.52,
    })
    expect(DELIVERY_SIGNATURES.dragon_inferno.projectileCount).toBe(base!.projectileCount)
  })

  it('separates 4 action tiers cleanly (sword_strike leaves tintOverlay at 0) and renders all 12 full-screen Ultimate Cinema styles', () => {
    expect(ULTIMATE_CINEMA_STYLES).toHaveLength(12)

    const basicTint = new Graphics()
    paintDeliveryAttack({
      delivery: 'dragon_inferno',
      actionKind: 'sword_strike',
      world: new Container(),
      back: new Container(),
      front: new Container(),
      backGfx: new Graphics(),
      frontGfx: new Graphics(),
      groundGfx: new Graphics(),
      primaryTexture: Texture.WHITE,
      impactTexture: Texture.WHITE,
      runeTexture: Texture.WHITE,
      homeX: 180,
      targetX: 880,
      dir: 1,
      primary: 0xff5a1f,
      secondary: 0xffe066,
      backdropTint: 0x1a0805,
      wind: 1,
      q: 0.65,
      decay: 0,
      emitted: 0.7,
      time: 0.7,
      echoes: [],
      tintOverlay: basicTint,
    })
    expect(basicTint.alpha).toBe(0)

    for (const style of ULTIMATE_CINEMA_STYLES) {
      const back = new Container()
      const front = new Container()
      const backGfx = new Graphics()
      const frontGfx = new Graphics()
      const groundGfx = new Graphics()
      const tintOverlay = new Graphics()
      const ok = paintDeliveryAttack({
        delivery: 'dragon_inferno',
        cinemaStyle: style,
        effectiveRank: 'galaxy',
        petForm: 3,
        actionKind: 'card_cast',
        world: new Container(),
        back,
        front,
        backGfx,
        frontGfx,
        groundGfx,
        primaryTexture: Texture.WHITE,
        impactTexture: Texture.WHITE,
        runeTexture: Texture.WHITE,
        homeX: 180,
        targetX: 880,
        dir: 1,
        primary: 0x00e5ff,
        secondary: 0xfff099,
        backdropTint: 0x051326,
        wind: 1,
        q: 0.72,
        decay: 0.05,
        emitted: 0.75,
        time: 0.85,
        echoes: [],
        tintOverlay,
      })
      expect(ok, `Ultimate cinema ${style} must render`).toBe(true)
      expect(tintOverlay.alpha, `Ultimate cinema ${style} must engage dramatic dimming`).toBeGreaterThan(0.4)
      const backStage = back.getChildByLabel('vfx-delivery-stage')
      const frontStage = front.getChildByLabel('vfx-delivery-stage')
      const totalPrimitives =
        (backStage?.children.length ?? 0) +
        (frontStage?.children.length ?? 0) +
        backGfx.context.instructions.length +
        frontGfx.context.instructions.length +
        groundGfx.context.instructions.length
      expect(totalPrimitives, `Ultimate cinema ${style} must emit rich full-screen primitives`).toBeGreaterThan(8)
    }
  })
})
