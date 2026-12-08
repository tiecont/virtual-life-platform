import { Application, Assets, Container, Graphics, Sprite } from 'pixi.js'
import { BOARD_X, BOARD_Y, coords, H, jewel, petShape, PET_X, PET_Y, TILE, W } from './paint'
import type { Gem, Side } from '../combat/wire'
import type { Timing } from '../combat/timing'

const localPetArt = import.meta.glob<string>([
  '../../../../assets/creative/**/{pyreclaw,tidelume}.{png,webp,jpg,jpeg,avif}',
  '../../../../assets/creative/**/{pyreclaw,tidelume}/**/*.{png,webp,jpg,jpeg,avif}',
], { eager: true, query: '?url', import: 'default' })

export function animate(duration: number, draw: (progress: number) => void): Promise<void> {
  if (duration <= 0) {
    draw(1)
    return Promise.resolve()
  }
  const started = performance.now()
  return new Promise((resolve) => {
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - started) / duration))
      draw(progress)
      if (progress === 1) resolve()
      else requestAnimationFrame(tick)
    }
    draw(0)
    requestAnimationFrame(tick)
  })
}
export const easeOut = (p: number) => 1 - (1 - p) ** 3

export class Arena {
  readonly app = new Application()
  readonly world = new Container()
  readonly effects = new Container()
  readonly pieces = new Container()
  readonly cells = new Map<number, Graphics>()
  readonly pets = { player: new Container(), opponent: new Container() }
  readonly bodies = { player: new Container(), opponent: new Container() }
  readonly cursor = new Graphics()
  frozen = false

  async open(host: HTMLElement, idle: () => Timing['pet_idle']) {
    await this.app.init({ width: W, height: H, antialias: true, backgroundAlpha: 0,
      resolution: Math.min(devicePixelRatio, 2), autoDensity: true, preference: 'webgl' })
    host.append(this.app.canvas)
    this.app.stage.addChild(this.world)
    this.world.addChild(this.buildFloor(), this.pieces, this.cursor, this.effects)
    for (const side of ['player', 'opponent'] as const) {
      const pet = this.pets[side]
      pet.position.set(PET_X[side], PET_Y)
      pet.addChild(this.bodies[side])
      this.world.addChildAt(pet, 1)
    }
    await Promise.all([this.loadPet('player', 'pyreclaw'), this.loadPet('opponent', 'tidelume')])
    this.app.ticker.add(() => {
      if (this.frozen) return
      const now = performance.now()
      const settings = idle()
      for (const [index, side] of (['player', 'opponent'] as const).entries()) {
        const pet = this.bodies[side]
        const wave = (cycle: number) => Math.sin(now * Math.PI * 2 / Math.max(1, cycle) + index)
        pet.y = wave(settings.float_cycle_ms) * settings.float_amplitude_px
        pet.scale.y = 1 + wave(settings.breath_cycle_ms) * settings.breath_scale_y
      }
    })
  }

  private async loadPet(side: Side, id: string) {
    const key = Object.keys(localPetArt).sort().find((path) => path.includes(`/${id}/`) || path.split('/').at(-1)?.startsWith(`${id}.`))
    if (key) {
      try {
        const texture = await Assets.load(localPetArt[key])
        const art = new Sprite(texture)
        art.anchor.set(0.5, 0.64)
        art.scale.set(Math.min(230 / art.width, 174 / art.height))
        this.bodies[side].addChild(art)
        return
      } catch {
        // A local asset can fail to decode. The stage stays playable.
      }
    }
    const fallback = petShape(side)
    fallback.scale.set(side === 'player' ? 1.16 : -1.16, 1.16)
    this.bodies[side].addChild(fallback)
  }

  private buildFloor() {
    const g = new Graphics()
    for (const side of ['player', 'opponent'] as const) {
      const x = PET_X[side]
      const color = side === 'player' ? 0xec8059 : 0x57c6e2
      g.ellipse(x, 199, 111, 29).fill({ color, alpha: 0.12 })
        .ellipse(x, 195, 101, 18).stroke({ color, alpha: 0.54, width: 1 })
        .ellipse(x, 195, 73, 12).stroke({ color, alpha: 0.24, width: 1 })
        .ellipse(x, 194, 62, 8).fill({ color: 0x080e1c, alpha: 0.54 })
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
        .fill((Math.floor(i / 8) + i % 8) % 2 ? 0x151e31 : 0x1a253a)
    }
    return g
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
    cells.forEach((gem, cell) => { if (gem) this.add(cell, gem) })
  }

  select(cell?: number) {
    this.cursor.clear()
    if (cell === undefined) return
    const { x, y } = coords(cell)
    this.cursor.roundRect(x - 21, y - 21, 42, 42, 9).stroke({ color: 0xffe0a0, width: 2.2 })
  }

  mapPoint(x: number, y: number) {
    const rect = this.app.canvas.getBoundingClientRect()
    return { x: (x - rect.left) * W / rect.width, y: (y - rect.top) * H / rect.height }
  }
}
