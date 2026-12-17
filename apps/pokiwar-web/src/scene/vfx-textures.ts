import { Container, MeshSimple, Sprite, Texture } from 'pixi.js'

export interface VfxTextureAtlas {
  readonly softGlow: Texture
  readonly shockRing: Texture
  readonly slashArc: Texture
  readonly beamStrip: Texture
  readonly sparkFlare: Texture
  readonly emberMote: Texture
}

let cachedAtlas: VfxTextureAtlas | undefined

function makeCanvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): Texture {
  if (typeof document === 'undefined') return Texture.WHITE
  try {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return Texture.WHITE
    ctx.clearRect(0, 0, width, height)
    draw(ctx, width, height)
    return Texture.from(canvas)
  } catch {
    return Texture.WHITE
  }
}

export function getVfxAtlas(): VfxTextureAtlas {
  if (cachedAtlas) return cachedAtlas

  // 1. Exponential HDR radial glow for blooms, light cores, ground lighting pools.
  const softGlow = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.5)
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)')
    g.addColorStop(0.16, 'rgba(255,255,255,0.82)')
    g.addColorStop(0.36, 'rgba(255,255,255,0.38)')
    g.addColorStop(0.64, 'rgba(255,255,255,0.11)')
    g.addColorStop(0.86, 'rgba(255,255,255,0.025)')
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  })

  // 2. Refractive caustic shockwave ring with crisp hot rim and feathered inner/outer glow.
  const shockRing = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const r = w * 0.5
    const g = ctx.createRadialGradient(cx, cy, r * 0.36, cx, cy, r)
    g.addColorStop(0.0, 'rgba(255,255,255,0.0)')
    g.addColorStop(0.42, 'rgba(255,255,255,0.06)')
    g.addColorStop(0.68, 'rgba(255,255,255,0.34)')
    g.addColorStop(0.79, 'rgba(255,255,255,0.96)')
    g.addColorStop(0.84, 'rgba(255,255,255,0.72)')
    g.addColorStop(0.92, 'rgba(255,255,255,0.16)')
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)

    // Delicate inner secondary caustic filament
    const g2 = ctx.createRadialGradient(cx, cy, r * 0.52, cx, cy, r * 0.72)
    g2.addColorStop(0.0, 'rgba(255,255,255,0.0)')
    g2.addColorStop(0.55, 'rgba(255,255,255,0.32)')
    g2.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g2
    ctx.fillRect(0, 0, w, h)
  })

  // 3. Feathered crescent energy slash wave (oriented opening left -> cutting right).
  const slashArc = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const drawCrescent = (outerR: number, innerR: number, offsetX: number, blur: number, alpha: number) => {
      ctx.save()
      ctx.filter = blur > 0 ? `blur(${blur}px)` : 'none'
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.arc(cx - 12, cy, outerR, -Math.PI * 0.44, Math.PI * 0.44, false)
      ctx.arc(cx - 12 - offsetX, cy, innerR, Math.PI * 0.42, -Math.PI * 0.42, true)
      ctx.closePath()
      const grad = ctx.createLinearGradient(cx - 40, cy, cx + outerR, cy)
      grad.addColorStop(0.0, 'rgba(255,255,255,0.0)')
      grad.addColorStop(0.45, 'rgba(255,255,255,0.65)')
      grad.addColorStop(0.88, 'rgba(255,255,255,1.0)')
      grad.addColorStop(1.0, 'rgba(255,255,255,0.95)')
      ctx.fillStyle = grad
      ctx.fill()
      ctx.restore()
    }
    drawCrescent(106, 84, 34, 10, 0.42)
    drawCrescent(104, 88, 22, 3, 0.78)
    drawCrescent(102, 95, 10, 0, 1.0)
  })

  // 4. Axial beam / ribbon strip: transverse Gaussian glow + longitudinal smooth tip taper.
  const beamStrip = makeCanvasTexture(256, 64, (ctx, w, h) => {
    const gY = ctx.createLinearGradient(0, 0, 0, h)
    gY.addColorStop(0.0, 'rgba(255,255,255,0.0)')
    gY.addColorStop(0.18, 'rgba(255,255,255,0.22)')
    gY.addColorStop(0.38, 'rgba(255,255,255,0.78)')
    gY.addColorStop(0.5, 'rgba(255,255,255,1.0)')
    gY.addColorStop(0.62, 'rgba(255,255,255,0.78)')
    gY.addColorStop(0.82, 'rgba(255,255,255,0.22)')
    gY.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = gY
    ctx.fillRect(0, 0, w, h)

    // Taper left and right ends gently so ribbon caps never clip hard.
    ctx.globalCompositeOperation = 'destination-in'
    const gX = ctx.createLinearGradient(0, 0, w, 0)
    gX.addColorStop(0.0, 'rgba(255,255,255,0.0)')
    gX.addColorStop(0.09, 'rgba(255,255,255,0.92)')
    gX.addColorStop(0.88, 'rgba(255,255,255,1.0)')
    gX.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = gX
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-over'
  })

  // 5. Anamorphic 4-point star lens flare with soft bloom core.
  const sparkFlare = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.42)
    core.addColorStop(0.0, 'rgba(255,255,255,1.0)')
    core.addColorStop(0.2, 'rgba(255,255,255,0.68)')
    core.addColorStop(0.55, 'rgba(255,255,255,0.14)')
    core.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = core
    ctx.fillRect(0, 0, w, h)

    const spike = (angle: number, rx: number, ry: number, alpha: number) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(angle)
      ctx.scale(1, ry / rx)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
      g.addColorStop(0.0, `rgba(255,255,255,${alpha})`)
      g.addColorStop(0.38, `rgba(255,255,255,${alpha * 0.55})`)
      g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(0, 0, rx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    spike(0, 62, 6, 0.96)
    spike(Math.PI / 2, 54, 5.5, 0.92)
    spike(Math.PI / 4, 28, 3.2, 0.55)
    spike(-Math.PI / 4, 28, 3.2, 0.55)
  })

  // 6. Soft luminous ember / droplet / crystal mote particle sprite.
  const emberMote = makeCanvasTexture(64, 64, (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.48)
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)')
    g.addColorStop(0.32, 'rgba(255,255,255,0.88)')
    g.addColorStop(0.62, 'rgba(255,255,255,0.28)')
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  })

  cachedAtlas = { softGlow, shockRing, slashArc, beamStrip, sparkFlare, emberMote }
  return cachedAtlas
}

const RIBBON_SEGMENTS = 22
const RIBBON_VERTICES = (RIBBON_SEGMENTS + 1) * 2

export interface SocketSample {
  time: number
  tip: { x: number; y: number }
  grip: { x: number; y: number }
}

export class TexturedRibbon {
  readonly mesh: MeshSimple
  private readonly ptsX = new Float32Array(RIBBON_SEGMENTS + 1)
  private readonly ptsY = new Float32Array(RIBBON_SEGMENTS + 1)
  private readonly widths = new Float32Array(RIBBON_SEGMENTS + 1)

  constructor() {
    const atlas = getVfxAtlas()
    const vertices = new Float32Array(RIBBON_VERTICES * 2)
    const uvs = new Float32Array(RIBBON_VERTICES * 2)
    const indices = new Uint32Array(RIBBON_SEGMENTS * 6)

    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const u = i / RIBBON_SEGMENTS
      uvs[i * 4] = u
      uvs[i * 4 + 1] = 0
      uvs[i * 4 + 2] = u
      uvs[i * 4 + 3] = 1
    }
    let ptr = 0
    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      indices[ptr++] = a
      indices[ptr++] = c
      indices[ptr++] = b
      indices[ptr++] = b
      indices[ptr++] = c
      indices[ptr++] = d
    }

    this.mesh = new MeshSimple({
      texture: atlas.beamStrip,
      vertices,
      uvs,
      indices,
    })
    this.mesh.autoUpdate = false
    this.mesh.blendMode = 'add'
    this.mesh.visible = false
  }

  private commitSpine(tint: number, alpha: number) {
    if (alpha <= 0.005) {
      this.mesh.visible = false
      return
    }
    const dst = this.mesh.vertices as Float32Array
    const n = RIBBON_SEGMENTS
    for (let i = 0; i <= n; i++) {
      const prev = Math.max(0, i - 1)
      const next = Math.min(n, i + 1)
      const tx = this.ptsX[next] - this.ptsX[prev]
      const ty = this.ptsY[next] - this.ptsY[prev]
      const len = Math.hypot(tx, ty) || 1
      const nx = -ty / len
      const ny = tx / len
      const halfW = this.widths[i] * 0.5
      const x = this.ptsX[i]
      const y = this.ptsY[i]
      dst[i * 4] = x + nx * halfW
      dst[i * 4 + 1] = y + ny * halfW
      dst[i * 4 + 2] = x - nx * halfW
      dst[i * 4 + 3] = y - ny * halfW
    }
    this.mesh.tint = tint
    this.mesh.alpha = Math.max(0, Math.min(1, alpha))
    this.mesh.visible = true
    this.mesh.geometry.getBuffer('aPosition').update()
  }

  setSpline(
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    wStart: number,
    wMid: number,
    wEnd: number,
    tint: number,
    alpha: number,
  ) {
    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const t = i / RIBBON_SEGMENTS
      const mt = 1 - t
      this.ptsX[i] = mt * mt * x0 + 2 * mt * t * cx + t * t * x1
      this.ptsY[i] = mt * mt * y0 + 2 * mt * t * cy + t * t * y1
      const midW = 4 * t * mt
      this.widths[i] = wStart * mt + wEnd * t + (wMid - (wStart + wEnd) * 0.5) * midW
    }
    this.commitSpine(tint, alpha)
  }

  setWave(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    amplitude: number,
    frequency: number,
    phase: number,
    wStart: number,
    wEnd: number,
    tint: number,
    alpha: number,
  ) {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const t = i / RIBBON_SEGMENTS
      const env = Math.sin(t * Math.PI)
      const wave = Math.sin(t * frequency * Math.PI * 2 + phase) * amplitude * env
      this.ptsX[i] = x0 + dx * t + nx * wave
      this.ptsY[i] = y0 + dy * t + ny * wave
      this.widths[i] = wStart + (wEnd - wStart) * t
    }
    this.commitSpine(tint, alpha)
  }

  setArc(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    startAng: number,
    endAng: number,
    maxWidth: number,
    tint: number,
    alpha: number,
  ) {
    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const t = i / RIBBON_SEGMENTS
      const a = startAng + (endAng - startAng) * t
      this.ptsX[i] = cx + Math.cos(a) * rx
      this.ptsY[i] = cy + Math.sin(a) * ry
      this.widths[i] = maxWidth * Math.sin(t * Math.PI) ** 0.72
    }
    this.commitSpine(tint, alpha)
  }

  setSocketTrail(
    samples: readonly SocketSample[],
    now: number,
    life: number,
    innerRatio: number,
    tint: number,
    alpha: number,
  ) {
    if (samples.length < 2 || alpha <= 0.005) {
      this.mesh.visible = false
      return
    }
    const dst = this.mesh.vertices as Float32Array
    const lastIdx = samples.length - 1
    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const f = (i / RIBBON_SEGMENTS) * lastIdx
      const k = Math.min(lastIdx - 1, Math.floor(f))
      const u = f - k
      const a = samples[k]
      const b = samples[k + 1]
      const tipX = a.tip.x + (b.tip.x - a.tip.x) * u
      const tipY = a.tip.y + (b.tip.y - a.tip.y) * u
      const gripX = a.grip.x + (b.grip.x - a.grip.x) * u
      const gripY = a.grip.y + (b.grip.y - a.grip.y) * u
      const sampleTime = a.time + (b.time - a.time) * u
      const age = Math.max(0, Math.min(1, 1 - (now - sampleTime) / Math.max(0.01, life)))
      const taper = age * age * (3 - 2 * age)
      const inX = tipX + (gripX - tipX) * innerRatio * taper
      const inY = tipY + (gripY - tipY) * innerRatio * taper
      dst[i * 4] = tipX
      dst[i * 4 + 1] = tipY
      dst[i * 4 + 2] = inX
      dst[i * 4 + 3] = inY
    }
    this.mesh.tint = tint
    this.mesh.alpha = Math.max(0, Math.min(1, alpha))
    this.mesh.visible = true
    this.mesh.geometry.getBuffer('aPosition').update()
  }
}

export interface SpritePlaceOptions {
  x: number
  y: number
  scaleX: number
  scaleY?: number
  rotation?: number
  tint?: number
  alpha: number
  blendMode?: 'normal' | 'add' | 'screen'
  anchorX?: number
  anchorY?: number
}

export class DeliveryStage {
  readonly layer = new Container({ label: 'vfx-delivery-stage' })
  private readonly sprites: Sprite[] = []
  private readonly floorDiscs: { holder: Container; sprite: Sprite }[] = []
  private readonly ribbons: TexturedRibbon[] = []
  private spriteCursor = 0
  private floorCursor = 0
  private ribbonCursor = 0
  readonly atlas = getVfxAtlas()

  constructor(parent: Container) {
    parent.addChild(this.layer)
  }

  beginFrame() {
    for (let i = 0; i < this.spriteCursor; i++) {
      this.sprites[i].visible = false
    }
    for (let i = 0; i < this.floorCursor; i++) {
      this.floorDiscs[i].holder.visible = false
    }
    for (let i = 0; i < this.ribbonCursor; i++) {
      this.ribbons[i].mesh.visible = false
    }
    this.spriteCursor = 0
    this.floorCursor = 0
    this.ribbonCursor = 0
  }

  // Rotates a circular disc/rune inside a tilted parent container so the circle
  // spins flat on the 3D arena floor instead of skewing sideways.
  placeFloorDisc(
    texture: Texture | undefined,
    x: number,
    y: number,
    radius: number,
    spin: number,
    tint: number,
    alpha: number,
    tiltY = 0.28,
    blendMode: 'normal' | 'add' | 'screen' = 'add',
  ): Sprite | undefined {
    if (!texture || alpha <= 0.005 || radius <= 1) return undefined
    let slot = this.floorDiscs[this.floorCursor]
    if (!slot) {
      const holder = new Container()
      const sprite = new Sprite(texture)
      sprite.anchor.set(0.5)
      holder.addChild(sprite)
      this.layer.addChild(holder)
      slot = { holder, sprite }
      this.floorDiscs.push(slot)
    } else if (slot.sprite.texture !== texture) {
      slot.sprite.texture = texture
    }
    this.floorCursor++
    const s = (radius * 2) / Math.max(1, texture.width)
    slot.holder.position.set(x, y)
    slot.holder.scale.set(1, tiltY)
    slot.holder.visible = true
    slot.sprite.scale.set(s, s)
    slot.sprite.rotation = spin
    slot.sprite.tint = tint
    slot.sprite.alpha = Math.max(0, Math.min(1, alpha))
    slot.sprite.blendMode = blendMode
    return slot.sprite
  }

  placeSprite(texture: Texture | undefined, opts: SpritePlaceOptions): Sprite | undefined {
    if (!texture || opts.alpha <= 0.005) return undefined
    let sprite = this.sprites[this.spriteCursor]
    if (!sprite) {
      sprite = new Sprite(texture)
      this.sprites.push(sprite)
      this.layer.addChild(sprite)
    } else if (sprite.texture !== texture) {
      sprite.texture = texture
    }
    this.spriteCursor++
    sprite.anchor.set(opts.anchorX ?? 0.5, opts.anchorY ?? 0.5)
    sprite.position.set(opts.x, opts.y)
    sprite.scale.set(opts.scaleX, opts.scaleY ?? opts.scaleX)
    sprite.rotation = opts.rotation ?? 0
    sprite.tint = opts.tint ?? 0xffffff
    sprite.alpha = Math.max(0, Math.min(1, opts.alpha))
    sprite.blendMode = opts.blendMode ?? 'add'
    sprite.visible = true
    return sprite
  }

  placeGlow(x: number, y: number, radius: number, tint: number, alpha: number, aspectY = 1, blendMode: 'add' | 'screen' = 'add') {
    const tex = this.atlas.softGlow
    const base = Math.max(1, tex.width)
    const sx = (radius * 2) / base
    return this.placeSprite(tex, { x, y, scaleX: sx, scaleY: sx * aspectY, tint, alpha, blendMode })
  }

  placeRing(
    x: number,
    y: number,
    radius: number,
    tint: number,
    alpha: number,
    aspectY = 1,
    rotation = 0,
    blendMode: 'add' | 'screen' = 'add',
  ) {
    if (Math.abs(aspectY - 1) > 0.05 && Math.abs(rotation) > 0.001) {
      return this.placeFloorDisc(this.atlas.shockRing, x, y, radius, rotation, tint, alpha, aspectY, blendMode)
    }
    const tex = this.atlas.shockRing
    const base = Math.max(1, tex.width)
    const sx = (radius * 2) / base
    return this.placeSprite(tex, { x, y, scaleX: sx, scaleY: sx * aspectY, rotation, tint, alpha, blendMode })
  }

  placeSlash(
    x: number,
    y: number,
    radius: number,
    tint: number,
    alpha: number,
    rotation = 0,
    scaleX = 1,
    scaleY = 1,
    blendMode: 'add' | 'screen' = 'add',
  ) {
    const tex = this.atlas.slashArc
    const base = Math.max(1, tex.width)
    const s = (radius * 2) / base
    return this.placeSprite(tex, {
      x,
      y,
      scaleX: s * scaleX,
      scaleY: s * scaleY,
      rotation,
      tint,
      alpha,
      blendMode,
    })
  }

  placeFlare(x: number, y: number, radius: number, tint: number, alpha: number, rotation = 0) {
    const tex = this.atlas.sparkFlare
    const base = Math.max(1, tex.width)
    const s = (radius * 2) / base
    return this.placeSprite(tex, { x, y, scaleX: s, scaleY: s, rotation, tint, alpha, blendMode: 'add' })
  }

  placeMote(
    x: number,
    y: number,
    radius: number,
    tint: number,
    alpha: number,
    stretchX = 1,
    stretchY = 1,
    rotation = 0,
  ) {
    const tex = this.atlas.emberMote
    const base = Math.max(1, tex.width)
    const s = (radius * 2) / base
    return this.placeSprite(tex, {
      x,
      y,
      scaleX: s * stretchX,
      scaleY: s * stretchY,
      rotation,
      tint,
      alpha,
      blendMode: 'add',
    })
  }

  allocRibbon(): TexturedRibbon {
    let ribbon = this.ribbons[this.ribbonCursor]
    if (!ribbon) {
      ribbon = new TexturedRibbon()
      this.ribbons.push(ribbon)
      this.layer.addChild(ribbon.mesh)
    }
    this.ribbonCursor++
    return ribbon
  }
}

const stagePool = new WeakMap<Container, DeliveryStage>()

export function getDeliveryStage(container: Container): DeliveryStage {
  let stage = stagePool.get(container)
  if (!stage || stage.layer.destroyed) {
    stage = new DeliveryStage(container)
    stagePool.set(container, stage)
  }
  return stage
}
