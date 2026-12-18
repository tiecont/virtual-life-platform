import { createPetLayerRig, type RigRole } from '@aetheria/pet-layer-rig'
import { Application, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import type { AssetManifestResolver } from '../assets/manifest-resolver'
import { BOARD_X, BOARD_Y, coords, elementHue, gems, H, jewel, jewelSlots, PET_X, PET_Y, TILE, W } from './paint'
import { gemBadge } from '../ui/icons'
import {
  getDefaultRivalPetId,
  getDefaultStarterPetId,
  getPet,
  toPetVisualSpec,
} from '../combat/catalog'
import { loadLayerRigTextures } from './layered-pet-art'
import { compileAnatomicalPerformance } from './anatomical-rig-compiler'
import { isCompiledPerformance } from './bespoke-pet-rig'
import { getBespokePetEntry, resolveCanonicalArtFacing } from '../combat/bespoke-registry'
import { PetRig, type PetVisualSpec } from './pet-rig'
import type { Gem, Side } from '../combat/wire'
import { studio } from '../studio-config'
import type { Timing } from '../combat/timing'

import {previewClock} from '../combat/preview-clock'
export function animate(duration: number, draw: (progress: number) => void): Promise<void> {
  if (duration <= 0) {
    draw(1)
    return Promise.resolve()
  }
  const started = previewClock?.now() ?? performance.now()
  return new Promise((resolve, reject) => {
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, ((previewClock?.now() ?? now) - started) / duration))
      try {
        draw(progress)
      } catch (error) {
        reject(error)
        return
      }
      if (progress === 1) resolve()
      else requestAnimationFrame(tick)
    }
    draw(0)
    requestAnimationFrame(tick)
  })
}
export const easeOut = (p: number) => 1 - (1 - p) ** 3

const initialStarter = studio?.defaults?.player || getDefaultStarterPetId()
const initialRival = studio?.defaults?.opponent || getDefaultRivalPetId(initialStarter)
const DEFAULT_SPECS: Record<Side, PetVisualSpec> = {
  player: toPetVisualSpec(getPet(initialStarter)),
  opponent: toPetVisualSpec(getPet(initialRival)),
}

let cachedSoftwareWebGL: boolean | null = null

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareWebGL !== null) return cachedSoftwareWebGL
  if (typeof document === 'undefined') {
    cachedSoftwareWebGL = false
    return false
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const gl = canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')
    if (!gl || !('getParameter' in gl)) {
      cachedSoftwareWebGL = false
      return false
    }
    const webgl = gl as WebGLRenderingContext
    let renderer = String(webgl.getParameter(webgl.RENDERER) ?? '')
    const dbg = webgl.getExtension('WEBGL_debug_renderer_info')
    if (dbg) {
      const unmasked = webgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
      if (typeof unmasked === 'string' && unmasked.length > 0) {
        renderer = `${renderer} ${unmasked}`
      }
    }
    webgl.getExtension('WEBGL_lose_context')?.loseContext()
    cachedSoftwareWebGL = /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(renderer)
  } catch {
    cachedSoftwareWebGL = false
  }
  return cachedSoftwareWebGL
}

export class Arena {
  readonly app = new Application()
  readonly isSoftwareRenderer = detectSoftwareWebGL()
  readonly world = new Container()
  readonly backdropHolder = new Container()
  readonly dramaticOverlay = new Graphics()
  readonly floor = new Graphics()
  readonly lighting = new Container()
  readonly boardFrame = new Graphics()
  readonly effects = new Container()
  readonly pieces = new Container()
  readonly cells = new Map<number, Container>()
  private readonly jewels = new Map<Gem, Texture>()
  readonly pets = { player: new Container(), opponent: new Container() }
  readonly rigs = {
    player: new PetRig('player', DEFAULT_SPECS.player),
    opponent: new PetRig('opponent', DEFAULT_SPECS.opponent),
  }
  readonly cursor = new Graphics()
  private readonly boardLayer = new Container()
  battleEffects = true

  setBattleEffects(enabled: boolean) {
    this.battleEffects = enabled
    this.lighting.visible = this.effects.visible = enabled
    for (const rig of Object.values(this.rigs)) rig.setEffects(enabled)
  }

  private assetResolver?: AssetManifestResolver
  private opened = false
  private tickerActive = true
  private lastSpecs: Record<Side, PetVisualSpec> = DEFAULT_SPECS
  private activeArenaKey = 'default'
  private readonly textureCache = new Map<string, Texture>()
  private readonly loadingTextures = new Map<string, Promise<Texture | undefined>>()
  private boardFrameReady = false
  private readonly rigRequests: Record<Side, number> = { player: 0, opponent: 0 }

  setAssetResolver(resolver: AssetManifestResolver) {
    this.assetResolver = resolver
  }

  async open(
    host: HTMLElement,
    idle: () => Timing['pet_idle'],
    initialSpecs: Record<Side, PetVisualSpec> = DEFAULT_SPECS,
    arenaKey = 'default',
    resolution = Math.min(devicePixelRatio, 2),
  ) {
    await this.app.init({
      width: W,
      height: H,
      antialias: false,
      backgroundAlpha: 0,
      resolution: this.isSoftwareRenderer ? 1 : resolution,
      autoDensity: true,
      preference: 'webgl',
    })
    host.append(this.app.canvas)
    this.app.stage.addChild(this.world)
    this.boardLayer.addChild(this.boardFrame, this.pieces, this.cursor)
    // Refill starts above the board. Keep incoming jewels out of the HUD.
    this.pieces.mask = this.boardLayer.addChild(new Graphics()
      .rect(BOARD_X - 6, BOARD_Y - 6, 8 * TILE + 12, 8 * TILE + 12).fill(0xffffff))
    this.world.addChild(this.backdropHolder, this.floor, this.dramaticOverlay, this.lighting, this.boardLayer, this.effects)

    for (const side of ['player', 'opponent'] as const) {
      const pet = this.pets[side]
      pet.position.set(PET_X[side], PET_Y)
      pet.addChild(this.rigs[side].root)
      this.world.addChildAt(pet, 3)
    }

    await this.setPets(initialSpecs.player, initialSpecs.opponent, arenaKey)

    // Keep the renderer on the same RAF clock as joints and effects. A
    // fractional cap skips frames on high-refresh and variable-refresh displays.
    this.app.ticker.maxFPS = 0
    this.app.ticker.add(() => {
      const now = previewClock?.now() ?? performance.now()
      const settings = idle()
      this.rigs.player.updateIdle(now, settings)
      this.rigs.opponent.updateIdle(now, settings)
    })
    this.opened = true
    if (!this.tickerActive) {
      this.app.ticker.stop()
    }
  }

  setActive(active: boolean) {
    this.tickerActive = active
    if (!this.opened) return
    if (active) {
      this.app.ticker.start()
    } else {
      this.app.ticker.stop()
    }
  }

  async reloadAssets() {
    // Keep the current cells alive until the replacement set has loaded.
    this.textureCache.clear()
    this.loadingTextures.clear()
    await this.setPets(this.lastSpecs.player, this.lastSpecs.opponent, this.activeArenaKey)
    for (const piece of this.cells.values()) {
      const sprite = piece.children[0]
      const texture = this.jewels.get(piece.label as Gem)
      if (texture && sprite instanceof Sprite) sprite.texture = texture
    }
  }

  async setPets(playerSpec: PetVisualSpec, opponentSpec: PetVisualSpec, arenaKey = this.activeArenaKey) {
    const specs: Record<Side, PetVisualSpec> = { player: playerSpec, opponent: opponentSpec }
    this.lastSpecs = specs
    this.activeArenaKey = arenaKey
    this.drawFloor(specs)
    await Promise.all([
      this.loadBoard(),
      this.applyArenaBackdrop(arenaKey),
      this.loadSideRig('player', playerSpec),
      this.loadSideRig('opponent', opponentSpec),
    ])
  }

  async warmPet(id: string) {
    const resolved = this.assetResolver?.resolvePet(id)
    const rig = await this.assetResolver?.resolveLayerRig(id)
    await Promise.all([
      rig && loadLayerRigTextures(rig, url => this.loadTextureSafe(url)),
      this.loadTextureSafe(resolved?.spriteUrl),
      this.preloadEffects(id),
    ])
  }

  async setPreviewPet(player: PetVisualSpec, reloadBoard = true) {
    this.lastSpecs = { ...this.lastSpecs, player }
    this.drawFloor(this.lastSpecs)
    await Promise.all([reloadBoard && this.loadBoard(), this.loadSideRig('player', player)])
  }

  async preloadEffects(id: string) {
    const keys = new Set<string | undefined>([undefined])
    const profile = studio.profiles[id]
    if (profile) {
      for (const item of Object.values(profile)) {
        if (typeof item !== 'number' && typeof item.effect === 'string' && item.effect.trim().length > 0) {
          keys.add(item.effect.trim())
        }
      }
    }
    await Promise.all([...keys].map(async key => {
      const fx = this.assetResolver?.resolvePet(id, key)
      await Promise.all([fx?.impactUrl, fx?.primaryUrl, fx?.runeUrl].map(url => this.loadTextureSafe(url)))
    }))
  }

  setDramaticBackdrop(tintColor: number | null, alpha: number) {
    this.dramaticOverlay.clear()
    if (tintColor === null || alpha <= 0.005) return
    this.dramaticOverlay
      .rect(0, 0, W, H)
      .fill({ color: 0x050714, alpha: Math.min(0.64, alpha * 0.58) })
      .rect(0, 0, W, H)
      .fill({ color: tintColor, alpha: Math.min(0.14, alpha * 0.14) })
  }

  shake(amplitudePx: number, progress: number) {
    if (amplitudePx <= 0 || progress >= 1) {
      this.world.position.set(0, 0)
      return
    }
    const decay = Math.max(0, 1 - progress)
    this.world.position.set(
      Math.sin(progress * 33) * amplitudePx * decay,
      Math.cos(progress * 47) * amplitudePx * 0.45 * decay,
    )
  }

  async loadTextureSafe(url: string | undefined): Promise<Texture | undefined> {
    if (!url || typeof Image === 'undefined') return undefined
    const cached = this.textureCache.get(url) ?? this.loadingTextures.get(url)
    if (cached) return cached
    // Hover, focus and switch can request the same layer before it decodes.
    const request = new Promise<Texture | undefined>((resolve) => {
      const img = new Image()
      const finish = (texture?: Texture) => {
        clearTimeout(timeout)
        img.onload = null
        img.onerror = null
        resolve(texture)
      }
      const timeout = setTimeout(() => finish(), 5000)
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        try {
          const tex = Texture.from(img)
          finish(tex)
        } catch {
          finish()
        }
      }
      img.onerror = () => finish()
      img.src = url
    })
    this.loadingTextures.set(url, request)
    const texture = await request
    if (this.loadingTextures.get(url) === request) {
      this.loadingTextures.delete(url)
      if (texture) this.textureCache.set(url, texture)
    }
    return texture
  }

  private async applyArenaBackdrop(arenaKey: string) {
    for (const child of this.backdropHolder.removeChildren()) child.destroy()
    const resolved = this.assetResolver?.resolveArena(arenaKey)
    const tex = await this.loadTextureSafe(resolved?.backdropUrl)
    if (!tex) return

    const sprite = new Sprite(tex)
    sprite.anchor.set(0.5)
    sprite.position.set(W / 2, H / 2)
    const coverScale = Math.max(W / Math.max(1, sprite.width), H / Math.max(1, sprite.height))
    sprite.scale.set(coverScale)
    sprite.alpha = 1

    // Keep Original Pokiwar bright, vibrant daylight/celestial battle backdrops without a gloomy dark veil.
    this.backdropHolder.addChild(sprite)
  }

  private async loadSideRig(side: Side, spec: PetVisualSpec) {
    this.pets[side].position.set(PET_X[side], PET_Y)
    this.pets[side].angle = 0
    this.pets[side].alpha = 1
    this.pets[side].scale.set(1)

    const request = ++this.rigRequests[side]
    const resolved = this.assetResolver?.resolvePet(spec.id)
    const rig = this.rigs[side]
    const canonicalFacing = resolveCanonicalArtFacing(
      spec.id,
      spec.nativeFacing ?? resolved?.nativeFacing ?? resolved?.facing,
    )
    const enrichedSpec: PetVisualSpec = {
      ...spec,
      nativeFacing: canonicalFacing,
      motionRig: spec.motionRig ?? resolved?.motionRig,
      delivery: spec.delivery ?? resolved?.delivery,
    }
    // Horizontal mirroring is owned EXCLUSIVELY by PetRig.pivot.scale.x (`facingSign`);
    // never negate spriteHolder.scale.x here or left-facing Pets get double-flipped backward!
    rig.spriteHolder.scale.set(1.36, 1.36)
    rig.backAuraHolder.scale.set(1)
    const [layered, wholeSprite] = await Promise.all([
      this.assetResolver?.resolveLayerRig(spec.id).then(candidate => candidate ? loadLayerRigTextures(candidate, url => this.loadTextureSafe(url)) : undefined),
      this.loadTextureSafe(resolved?.spriteUrl),
      this.preloadEffects(spec.id),
    ])
    if (request !== this.rigRequests[side]) return
    // 1. Hand-authored Blender performance rigs (e.g. tidecrest 28-piece contour rig) render
    //    their native overlapping polygon meshes directly without clamping onto a rubber grid!
    if (layered?.rig.performance) {
      const useSkinSheet = isCompiledPerformance(layered.rig.performance)
      this.rigs[side].rebuild(
        { ...enrichedSpec, rig_archetype: layered.rig.archetype },
        {
          layered: useSkinSheet ? { ...layered, wholeSprite } : { ...layered, wholeSprite: undefined },
          sprite: wholeSprite,
        },
      )
      rig.setEffects(this.battleEffects)
      return
    }

    const sprite = wholeSprite
    if (request !== this.rigRequests[side]) return
    if (sprite && resolved?.atlasMotion) {
      const model = createPetLayerRig(spec.rig_archetype)
      model.layers = model.layers.filter(({ role }) => role === 'body' || role === 'head')
      model.performance = resolved.atlasMotion
      const useSkinSheet = isCompiledPerformance(resolved.atlasMotion)
      this.rigs[side].rebuild(enrichedSpec, { layered: {
        rig: model,
        textures: new Map([['body', sprite], ['head', sprite]]),
        ...(useSkinSheet ? { wholeSprite: sprite } : {}),
      }, sprite })
      rig.setEffects(this.battleEffects)
      return
    }

    // 2. For all other Pets with an intact sprite, compile a bespoke, seam-free anatomical
    //    Performance rig (preferring visually-audited bespoke choreography + detached satellites
    //    and real segmented part masks `parts/*.png` + `eyes_closed` when present).
    if (sprite) {
      const archetype = layered?.rig.archetype ?? enrichedSpec.rig_archetype
      const bespokeEntry = getBespokePetEntry(enrichedSpec.id)
      const layerPivots: Partial<Record<RigRole, [number, number]>> = {}
      if (layered?.rig.layers) {
        for (const layer of layered.rig.layers) {
          layerPivots[layer.role] = [layer.pivot.x, layer.pivot.y]
        }
      }
      const perf = compileAnatomicalPerformance(
        { ...enrichedSpec, rig_archetype: archetype, bespokeEntry, layerPivots },
        sprite,
      )
      const model = createPetLayerRig(archetype)
      model.layers = model.layers.filter(({ role }) => role === 'body' || role === 'head')
      model.performance = perf
      const skinTextures = new Map<RigRole, Texture>(layered?.textures)
      if (!skinTextures.has('body')) skinTextures.set('body', sprite)
      if (!skinTextures.has('head')) skinTextures.set('head', sprite)
      this.rigs[side].rebuild(
        { ...enrichedSpec, rig_archetype: archetype },
        {
          layered: {
            rig: model,
            textures: skinTextures,
            wholeSprite: sprite,
          },
          sprite,
        },
      )
      rig.setEffects(this.battleEffects)
      return
    }

    if (layered) {
      this.rigs[side].rebuild(
        { ...enrichedSpec, rig_archetype: layered.rig.archetype },
        { layered },
      )
      rig.setEffects(this.battleEffects)
      return
    }
    this.rigs[side].rebuild(enrichedSpec, undefined)
  }

  resetPose(side: Side) {
    if (this.rigs[side].state === 'faint') return
    this.rigs[side].resetAfterTurn()
    this.pets[side].position.set(PET_X[side], PET_Y)
    this.pets[side].scale.set(1)
  }

  private boardTransition = 0
  private boardVisible = true

  showBoard(visible: boolean) {
    if (this.boardVisible === visible) return
    this.boardVisible = visible
    const generation = ++this.boardTransition
    const setVisible = (value: boolean) => {
      this.boardFrame.visible = this.pieces.visible = this.cursor.visible = value
    }
    if (!this.boardLayer.parent) {
      setVisible(visible)
      return
    }
    const initial = this.boardLayer.alpha
    if (visible) setVisible(true)
    void animate(visible ? 134 : 95, q => {
      if (generation !== this.boardTransition) return
      const opacity = initial + (Number(visible) - initial) * easeOut(q)
      this.boardLayer.alpha = opacity
      this.boardLayer.y = -10 * (1 - opacity)
      if (q === 1) setVisible(visible)
    })
  }

  effectTexture(url?: string): Texture | undefined {
    return url ? this.textureCache.get(url) : undefined
  }

  effectSprite(url?: string, layer = this.effects) {
    const texture = this.effectTexture(url)
    if (!texture) return
    const sprite = new Sprite(texture)
    sprite.anchor.set(0.5)
    layer.addChild(sprite)
    return sprite
  }

  private drawFloor(specs: Record<Side, PetVisualSpec>) {
    const g = this.floor.clear()
    for (const side of ['player', 'opponent'] as const) {
      const x = PET_X[side]
      const color = elementHue[specs[side].element]
      const y = PET_Y + 81
      // Authentic Original Pokiwar glowing perspective elemental magic circle directly under each Pet's feet
      g.ellipse(x, y + 3, 126, 35).fill({ color, alpha: 0.22 })
        .ellipse(x, y + 1, 114, 28).stroke({ color: 0xffffff, alpha: 0.78, width: 2.2 })
        .ellipse(x, y + 1, 108, 25).stroke({ color, alpha: 0.92, width: 2 })
        .ellipse(x, y + 1, 86, 19).stroke({ color: 0xfff3b8, alpha: 0.72, width: 1.4 })
        .ellipse(x, y + 1, 58, 12).fill({ color, alpha: 0.26 }).stroke({ color: 0xffffff, alpha: 0.52, width: 1.1 })

      // Inscribed 6-point perspective rune hexagram + outer cardinal glyphs
      for (let tri = 0; tri < 2; tri++) {
        const pts: number[] = []
        for (let k = 0; k < 3; k++) {
          const a = (tri * Math.PI) / 3 + (k * 2 * Math.PI) / 3
          pts.push(x + Math.cos(a) * 84, y + 1 + Math.sin(a) * 18)
        }
        g.poly(pts).stroke({ color: 0xffffff, alpha: 0.45, width: 1.1 })
      }
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6
        const rx = x + Math.cos(a) * 100
        const ry = y + 1 + Math.sin(a) * 22
        g.circle(rx, ry, k % 2 === 0 ? 2.4 : 1.4).fill({ color: 0xfff8d4, alpha: 0.82 })
      }
    }
    // Geometry depends only on the fixed board dimensions, never on the Pet.
    if (this.boardFrameReady) return
    const frame = this.boardFrame
    const d = 8 * TILE
    const edge = (pad: number, cut: number) => {
      const left = BOARD_X - pad, right = BOARD_X + d + pad
      const top = BOARD_Y - pad, bottom = BOARD_Y + d + pad
      return frame.poly([left+cut,top, right-cut,top, right,top+cut, right,bottom-cut,
        right-cut,bottom, left+cut,bottom, left,bottom-cut, left,top+cut])
    }
    // Original Pokiwar bronze-gold + cyan-steel crisp beveled 8x8 frame
    edge(12, 14).fill(0x0b3562).stroke({ color: 0x5ef0ff, width: 2 })
    edge(9, 12).fill(0x6e4326).stroke({ color: 0xffdf7e, width: 1.8 })
    edge(5, 9).fill(0x284e78).stroke({ color: 0x7ef2ff, width: 1.1 })
    edge(3, 7).fill(0x0a2548).stroke({ color: 0xdba552, width: 1 })
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = BOARD_X + (sx > 0 ? d : 0), y = BOARD_Y + (sy > 0 ? d : 0)
      frame.moveTo(x - sx*42, y + sy*9).lineTo(x - sx*5, y + sy*9)
        .lineTo(x + sx*9, y - sy*5).lineTo(x + sx*9, y - sy*42)
        .stroke({ color: 0xffe680, width: 2.2 })
      const cx = x + sx*3, cy = y + sy*3
      frame.poly([cx-6.5,cy,cx,cy-6.5,cx+6.5,cy,cx,cy+6.5]).fill(0x1668b2).stroke({ color: 0xffe88c, width: 1.6 })
        .poly([cx-3.2,cy,cx,cy-3.6,cx+3.2,cy,cx,cy+3.6]).fill(0x96faff)
    }
    for (let i = 0; i < 64; i++) {
      const { x, y } = coords(i)
      frame.roundRect(x - TILE / 2 + 2, y - TILE / 2 + 2, TILE - 4, TILE - 4, 7)
        .fill((Math.floor(i / 8) + (i % 8)) % 2 ? 0x153564 : 0x1f487f)
        .stroke({ color: 0x6fdfff, width: 1, alpha: 0.24 })
    }
    this.boardFrameReady = true
  }

  name(side: Side, fallback: string) {
    return this.assetResolver?.resolvePet(this.rigs[side].spec.id).displayName ?? fallback
  }

  portraitUrl(side: Side): string | undefined {
    const resolved = this.assetResolver?.resolvePet(this.rigs[side].spec.id)
    return resolved?.portraitUrl ?? resolved?.spriteUrl
  }

  private boardIcons?: Record<Gem, string>

  gemImage(kind: Gem) {
    return this.boardIcons?.[kind] ?? gemBadge(kind)
  }

  private async loadBoard() {
    const icons = this.assetResolver?.resolveBoardIcons()
    const kinds = Object.keys(gems) as Gem[]
    if (icons) {
      if (this.boardIcons && kinds.every(gem => this.boardIcons?.[gem] === icons[gem])) return
      // Resolve all five first so a failed request cannot mix the two themes.
      const loaded = await Promise.all(kinds.map(async gem => {
        const tex = await this.loadTextureSafe(icons[gem])
        if (!tex || tex.width !== 128 || tex.height !== 128) throw Error('Invalid board icon ' + gem)
        return [gem, tex] as const
      }))
      for (const [gem, tex] of loaded) this.jewels.set(gem, tex)
      this.boardIcons = icons
      return
    }
    const url = this.assetResolver?.resolveBoard()
    if (!this.boardIcons && this.jewels.size === kinds.length) return
    const atlas = await this.loadTextureSafe(url)
    this.boardIcons = undefined
    await Promise.all(kinds.map(async gem => {
      const symbol = await this.loadTextureSafe(gemBadge(gem))
      if (!symbol) {
        this.jewels.delete(gem)
        return
      }
      if (!atlas || atlas.width !== 396 || atlas.height !== 396) {
        this.jewels.set(gem, symbol)
        return
      }
      const cell = jewelSlots[gem]
      const frame = new Rectangle(2 + cell % 3 * 132, 2 + Math.floor(cell / 3) * 132, 128, 128)
      // Fade the rim and face together. Per-sprite alpha would reveal the
      // original facet glyph through the resource icon during a surge.
      const chip = new Container()
      const facet = new Texture({ source: atlas.source, frame })
      const rim = chip.addChild(new Sprite(facet))
      const icon = chip.addChild(new Sprite(symbol))
      icon.anchor.set(.5)
      icon.position.set(rim.width / 2, rim.height / 2)
      icon.width = icon.height = rim.width * .96
      const composite = this.app.renderer.generateTexture({ target: chip, resolution: 1 })
      this.jewels.set(gem, composite)
      chip.destroy({ children: true })
      facet.destroy(false)
    }))
  }

  add(cell: number, gem: Gem) {
    const texture = this.jewels.get(gem)
    const piece = texture ? new Container() : jewel(gem)
    piece.label = gem
    if (texture) {
      const chip = piece.addChild(new Sprite(texture))
      chip.anchor.set(.5)
      chip.width = chip.height = TILE - 3
    }
    const { x, y } = coords(cell)
    piece.position.set(x, y)
    this.pieces.addChild(piece)
    this.cells.set(cell, piece)
    return piece
  }

  replace(cells: readonly (Gem | null)[]) {
    // A rehearsal presents both the opening and the committed board. Reuse
    // settled cells, including after swaps, but never an old theme's sprite.
    const detached = this.pieces.removeChildren()
    for (const [cell, piece] of this.cells) {
      const gem = cells[cell]
      const chip = !piece.destroyed && piece.children[0]
      const texture = chip instanceof Sprite ? chip.texture : undefined
      if (!gem || piece.destroyed || piece.label !== gem || texture !== this.jewels.get(gem)) {
        this.cells.delete(cell)
        continue
      }
      const { x, y } = coords(cell)
      piece.position.set(x, y)
      piece.scale.set(1)
      piece.alpha = 1
      piece.tint = 0xffffff
    }
    cells.forEach((gem, cell) => {
      if (!gem) return
      const retained = this.cells.get(cell)
      if (retained) this.pieces.addChild(retained)
      else this.add(cell, gem)
    })
    for (const piece of detached) if (!piece.parent) piece.destroy({ children: true })
  }

  select(cell?: number) {
    this.cursor.clear()
    if (cell === undefined) return
    const { x, y } = coords(cell)
    this.cursor.roundRect(x - 25, y - 25, 50, 50, 9)
      .fill({ color: 0xffecab, alpha: .24 }).stroke({ color: 0xfff2ae, width: 3 })
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      this.cursor.moveTo(x + 15 * u, y + 27 * v).lineTo(x + 27 * u, y + 27 * v)
        .lineTo(x + 27 * u, y + 15 * v).stroke({ color: 0xffffff, width: 3 })
    }
  }

  mapPoint(x: number, y: number) {
    const rect = this.app.canvas.getBoundingClientRect()
    return { x: ((x - rect.left) * W) / rect.width, y: ((y - rect.top) * H) / rect.height }
  }
}
