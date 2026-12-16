import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js'
import { PET_ARENA_FRAME } from '@aetheria/pet-layer-rig'
import type { AssetManifestResolver } from '../assets/manifest-resolver'
import { BOARD_X, BOARD_Y, coords, elementHue, H, jewel, PET_X, PET_Y, TILE, W } from './paint'
import {
  getDefaultRivalPetId,
  getDefaultStarterPetId,
  getPet,
  toPetVisualSpec,
} from '../combat/catalog'
import { loadLayerRigTextures } from './layered-pet-art'
import { PetRig, type PetVisualSpec } from './pet-rig'
import type { Gem, Side } from '../combat/wire'
import type { Timing } from '../combat/timing'

export function animate(duration: number, draw: (progress: number) => void): Promise<void> {
  if (duration <= 0) {
    draw(1)
    return Promise.resolve()
  }
  const started = performance.now()
  return new Promise((resolve, reject) => {
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - started) / duration))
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

const initialStarter = getDefaultStarterPetId()
const initialRival = getDefaultRivalPetId(initialStarter)
const DEFAULT_SPECS: Record<Side, PetVisualSpec> = {
  player: { ...toPetVisualSpec(getPet(initialStarter)), nativeFacing: 'left' },
  opponent: { ...toPetVisualSpec(getPet(initialRival)), nativeFacing: 'right' },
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
  readonly effects = new Container()
  readonly pieces = new Container()
  readonly cells = new Map<number, Graphics>()
  readonly pets = { player: new Container(), opponent: new Container() }
  readonly rigs = {
    player: new PetRig('player', DEFAULT_SPECS.player),
    opponent: new PetRig('opponent', DEFAULT_SPECS.opponent),
  }
  readonly cursor = new Graphics()
  frozen = false

  private assetResolver?: AssetManifestResolver
  private opened = false
  private tickerActive = true
  private lastSpecs: Record<Side, PetVisualSpec> = DEFAULT_SPECS
  private activeArenaKey = 'default'
  private readonly textureCache = new Map<string, Texture>()
  private readonly rigRequests: Record<Side, number> = { player: 0, opponent: 0 }

  setAssetResolver(resolver: AssetManifestResolver) {
    this.assetResolver = resolver
  }

  async open(
    host: HTMLElement,
    idle: () => Timing['pet_idle'],
    initialSpecs: Record<Side, PetVisualSpec> = DEFAULT_SPECS,
    arenaKey = 'default',
  ) {
    await this.app.init({
      width: W,
      height: H,
      antialias: !this.isSoftwareRenderer,
      backgroundAlpha: 0,
      resolution: this.isSoftwareRenderer ? 1 : Math.min(devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: 'webgl',
    })
    host.append(this.app.canvas)
    this.app.stage.addChild(this.world)
    this.world.addChild(this.backdropHolder, this.floor, this.dramaticOverlay, this.pieces, this.cursor, this.effects)

    for (const side of ['player', 'opponent'] as const) {
      const pet = this.pets[side]
      pet.position.set(PET_X[side], PET_Y)
      pet.addChild(this.rigs[side].root)
      this.world.addChildAt(pet, 3)
    }

    await this.setPets(initialSpecs.player, initialSpecs.opponent, arenaKey)

    this.app.ticker.add(() => {
      if (this.frozen) return
      const now = performance.now()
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
    this.textureCache.clear()
    await this.setPets(this.lastSpecs.player, this.lastSpecs.opponent, this.activeArenaKey)
  }

  async setPets(playerSpec: PetVisualSpec, opponentSpec: PetVisualSpec, arenaKey = this.activeArenaKey) {
    const specs: Record<Side, PetVisualSpec> = { player: playerSpec, opponent: opponentSpec }
    this.lastSpecs = specs
    this.activeArenaKey = arenaKey
    this.drawFloor(specs)
    await Promise.all([
      this.applyArenaBackdrop(arenaKey),
      this.loadSideRig('player', playerSpec),
      this.loadSideRig('opponent', opponentSpec),
    ])
  }

  setDramaticBackdrop(tintColor: number | null, alpha: number) {
    this.dramaticOverlay.clear()
    if (tintColor === null || alpha <= 0.005) return
    this.dramaticOverlay
      .rect(0, 0, W, H)
      .fill({ color: 0x050812, alpha: Math.min(0.82, alpha * 0.72) })
      .rect(0, 0, W, H)
      .fill({ color: tintColor, alpha: Math.min(0.6, alpha * 0.48) })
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
    const cached = this.textureCache.get(url)
    if (cached) return cached
    return new Promise((resolve) => {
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
          this.textureCache.set(url, tex)
          finish(tex)
        } catch {
          finish()
        }
      }
      img.onerror = () => finish()
      img.src = url
    })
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
    sprite.alpha = 0.48

    const shade = new Graphics()
      .rect(0, 0, W, H)
      .fill({ color: 0x090f1d, alpha: 0.4 })
      // Atmospheric top sky haze + bottom arena floor grounding + side vignette
      .rect(0, 0, W, 86)
      .fill({ color: 0x040711, alpha: 0.44 })
      .rect(0, H - 150, W, 150)
      .fill({ color: 0x060b16, alpha: 0.56 })
      .rect(0, 0, 110, H)
      .fill({ color: 0x040711, alpha: 0.28 })
      .rect(W - 110, 0, 110, H)
      .fill({ color: 0x040711, alpha: 0.28 })
    this.backdropHolder.addChild(sprite, shade)
  }

  private async loadSideRig(side: Side, spec: PetVisualSpec) {
    this.pets[side].position.set(PET_X[side], PET_Y)
    this.pets[side].angle = 0
    this.pets[side].alpha = 1
    this.pets[side].scale.set(1)

    const request = ++this.rigRequests[side]
    const resolved = this.assetResolver?.resolvePet(spec.id)
    const enrichedSpec: PetVisualSpec = {
      ...spec,
      nativeFacing: spec.nativeFacing ?? resolved?.nativeFacing ?? 'right',
      motionRig: spec.motionRig ?? resolved?.motionRig,
    }

    const candidate = await this.assetResolver?.resolveLayerRig(spec.id)
    if (request !== this.rigRequests[side]) return
    const layered = candidate ? await loadLayerRigTextures(candidate, (url) => this.loadTextureSafe(url)) : undefined
    if (request !== this.rigRequests[side]) return
    if (layered) {
      this.rigs[side].rebuild(enrichedSpec, { layered })
      return
    }

    const [sprite, backAura] = await Promise.all([
      this.loadTextureSafe(resolved?.spriteUrl),
      this.loadTextureSafe(resolved?.backAuraUrl),
    ])
    if (request !== this.rigRequests[side]) return
    this.rigs[side].rebuild(
      enrichedSpec,
      sprite ? { sprite, backAura, backAuraBlendMode: resolved?.backAuraBlendMode } : undefined,
    )
  }

  private drawFloor(specs: Record<Side, PetVisualSpec>) {
    const g = this.floor
    g.clear()
    for (const side of ['player', 'opponent'] as const) {
      const x = PET_X[side]
      const color = elementHue[specs[side].element]
      const y = PET_ARENA_FRAME.groundY
      g.ellipse(x, y + 4, 111, 29).fill({ color, alpha: 0.14 })
        .ellipse(x, y, 101, 18).stroke({ color, alpha: 0.56, width: 1 })
        .ellipse(x, y, 73, 12).stroke({ color, alpha: 0.28, width: 1 })
        .ellipse(x, y - 1, 62, 8).fill({ color: 0x080e1c, alpha: 0.54 })
      for (let i = 0; i < 14; i++) {
        const dx = ((i * 59) % 243) - 121
        const dy = (i * 37) % 157
        g.circle(x + dx, 48 + dy, i % 3 === 0 ? 1.8 : 0.85).fill({ color, alpha: 0.26 + (i % 3) * 0.16 })
      }
    }
    g.roundRect(BOARD_X - 10, BOARD_Y - 10, TILE * 8 + 20, TILE * 8 + 20, 19)
      .fill({ color: 0x080e1c, alpha: 0.92 }).stroke({ color: 0x344967, width: 1 })
    for (let i = 0; i < 64; i++) {
      const { x, y } = coords(i)
      g.roundRect(x - TILE / 2 + 2, y - TILE / 2 + 2, TILE - 4, TILE - 4, 8)
        .fill((Math.floor(i / 8) + (i % 8)) % 2 ? 0x151e31 : 0x1a253a)
    }
  }

  add(cell: number, gem: Gem) {
    const piece = jewel(gem)
    const { x, y } = coords(cell)
    piece.position.set(x, y)
    this.pieces.addChild(piece)
    this.cells.set(cell, piece)
    return piece
  }

  replace(cells: readonly (Gem | null)[]) {
    for (const piece of this.pieces.removeChildren()) piece.destroy()
    this.cells.clear()
    cells.forEach((gem, cell) => {
      if (gem) this.add(cell, gem)
    })
  }

  select(cell?: number) {
    this.cursor.clear()
    if (cell === undefined) return
    const { x, y } = coords(cell)
    this.cursor.roundRect(x - 21, y - 21, 42, 42, 9).stroke({ color: 0xffe0a0, width: 2.2 })
  }

  mapPoint(x: number, y: number) {
    const rect = this.app.canvas.getBoundingClientRect()
    return { x: ((x - rect.left) * W) / rect.width, y: ((y - rect.top) * H) / rect.height }
  }
}
