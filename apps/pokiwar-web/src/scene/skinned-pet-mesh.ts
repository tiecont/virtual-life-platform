import { Container, MeshSimple, type Texture } from 'pixi.js'
import type { Performance, PetLayerRig, RigRole } from '@aetheria/pet-layer-rig'
import type { DetachedPartSpec } from '../combat/bespoke-registry'

export const SKIN_GRID = 24
export const SKIN_STRIDE = SKIN_GRID + 1
export const SKIN_VERTEX_COUNT = SKIN_STRIDE * SKIN_STRIDE
export const SKIN_CANVAS_SIZE = 512
export const SAT_SCAN_SIZE = 64
export const MAX_SATELLITE_BONES = 3

const MAX_DIFF_RAD = 0.26
const MAX_DIFF_PX = 12
const MAX_DIFF_SCALE = 0.14
const MAX_CHAIN_LOCAL_RAD = 0.09
const MAX_CHAIN_LOCAL_PX = 5.0
const MAX_CHAIN_LOCAL_SCALE = 0.05
const MAX_CHAIN_TOTAL_RAD = 0.25
const MAX_CHAIN_TOTAL_PX = 11.2
const MAX_CHAIN_TOTAL_SCALE = 0.10
const MAX_SAT_DIFF_RAD = 0.12
const MAX_SAT_DIFF_PX = 5.5
const MAX_SAT_DIFF_SCALE = 0.06
const MAX_ISOLATED_SAT_RAD = 0.32
const MAX_ISOLATED_SAT_PX = 14.5
const MAX_ISOLATED_SAT_SCALE = 0.1
const MAX_BONES_PER_VERTEX = 4

export const SATELLITE_BONE_ROLES = ['sat0', 'sat1', 'sat2'] as const
export type SatelliteBoneRole = (typeof SATELLITE_BONE_ROLES)[number]
export type LayeredBoneRole = RigRole | 'ground' | SatelliteBoneRole

export interface PerformanceBespokeMeta {
  readonly detachedParts: readonly DetachedPartSpec[]
  readonly chestCore: [number, number]
  readonly parentIndices?: readonly number[]
}

const COMPILED_PERFORMANCES = new WeakSet<Performance>()
const PERFORMANCE_BESPOKE_META = new WeakMap<Performance, PerformanceBespokeMeta>()

export function markCompiledPerformance(perf: Performance, meta?: PerformanceBespokeMeta): void {
  COMPILED_PERFORMANCES.add(perf)
  if (meta) PERFORMANCE_BESPOKE_META.set(perf, meta)
}

export function isCompiledPerformance(perf: Performance | undefined): boolean {
  return Boolean(perf && COMPILED_PERFORMANCES.has(perf))
}

export function getPerformanceBespokeMeta(perf: Performance | undefined): PerformanceBespokeMeta | undefined {
  return perf ? PERFORMANCE_BESPOKE_META.get(perf) : undefined
}

export interface DetachedSatelliteMasks {
  readonly satMasks: Float32Array[]
  readonly mainBodyMask: Float32Array
  readonly islandPixelCounts: number[]
}

/**
 * Runs a fast 64x64 8-connected alpha flood-fill on a Pet sprite to isolate
 * truly detached floating islands inside each `detachedPart.box` without EVER
 * tearing pixels connected to the main torso component.
 */
export function detectDetachedSatelliteMasks(
  wholeSprite: Texture | undefined,
  detachedParts: readonly DetachedPartSpec[],
  chestCore: [number, number] = [0.5, 0.55],
  explicitAlpha64?: Float32Array | null,
): DetachedSatelliteMasks | null {
  const parts = detachedParts.slice(0, MAX_SATELLITE_BONES)
  if (parts.length === 0) return null

  const alpha64 =
    explicitAlpha64 !== undefined
      ? explicitAlpha64
      : sampleTextureAlphaGrid(wholeSprite, SAT_SCAN_SIZE)
  if (!alpha64 || alpha64.length !== SAT_SCAN_SIZE * SAT_SCAN_SIZE) return null

  const N = SAT_SCAN_SIZE
  const total = N * N
  const labels = new Int32Array(total).fill(-1)
  const compSizes: number[] = []
  const queue = new Int32Array(total)
  const clampIdx = (v: number) => Math.max(0, Math.min(N - 1, v))

  const ALPHA_THRESH = 0.14
  for (let start = 0; start < total; start++) {
    if (labels[start] !== -1 || alpha64[start] <= ALPHA_THRESH) continue
    const compId = compSizes.length
    let head = 0
    let tail = 0
    labels[start] = compId
    queue[tail++] = start
    while (head < tail) {
      const idx = queue[head++]
      const cx = idx % N
      const cy = (idx - cx) / N
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy
        if (ny < 0 || ny >= N) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = cx + dx
          if (nx < 0 || nx >= N) continue
          const nIdx = ny * N + nx
          if (labels[nIdx] === -1 && alpha64[nIdx] > ALPHA_THRESH) {
            labels[nIdx] = compId
            queue[tail++] = nIdx
          }
        }
      }
    }
    compSizes.push(tail)
  }

  if (compSizes.length === 0) return null

  let largestComp = 0
  for (let c = 1; c < compSizes.length; c++) {
    if (compSizes[c] > compSizes[largestComp]) largestComp = c
  }
  const coreX = clampIdx(Math.round(chestCore[0] * (N - 1)))
  const coreY = clampIdx(Math.round(chestCore[1] * (N - 1)))
  let mainComp = labels[coreY * N + coreX]
  if (mainComp < 0 || compSizes[mainComp] < compSizes[largestComp] * 0.25) {
    let bestLocal = -1
    let bestLocalSize = -1
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const nx = clampIdx(coreX + dx)
        const ny = clampIdx(coreY + dy)
        const c = labels[ny * N + nx]
        if (c >= 0 && compSizes[c] > bestLocalSize) {
          bestLocal = c
          bestLocalSize = compSizes[c]
        }
      }
    }
    mainComp =
      bestLocal >= 0 && bestLocalSize >= compSizes[largestComp] * 0.25 ? bestLocal : largestComp
  }

  const claimedComps = new Set<number>([mainComp])
  const partComps: Set<number>[] = []
  const islandPixelCounts: number[] = []

  for (const part of parts) {
    const ix0 = clampIdx(Math.floor(part.box[0] * N))
    const iy0 = clampIdx(Math.floor(part.box[1] * N))
    const ix1 = clampIdx(Math.ceil(part.box[2] * N))
    const iy1 = clampIdx(Math.ceil(part.box[3] * N))

    const comps = new Set<number>()
    let pxCount = 0
    for (let y = iy0; y <= iy1; y++) {
      const row = y * N
      for (let x = ix0; x <= ix1; x++) {
        const c = labels[row + x]
        if (c >= 0 && !claimedComps.has(c)) comps.add(c)
      }
    }
    for (const c of comps) {
      claimedComps.add(c)
      pxCount += compSizes[c]
    }
    partComps.push(comps)
    islandPixelCounts.push(pxCount)
  }

  const mainBodyMask = new Float32Array(SKIN_VERTEX_COUNT)
  const satMasks = parts.map(() => new Float32Array(SKIN_VERTEX_COUNT))

  for (let row = 0; row < SKIN_STRIDE; row++) {
    const cy = Math.round((row / SKIN_GRID) * (N - 1))
    for (let col = 0; col < SKIN_STRIDE; col++) {
      const cx = Math.round((col / SKIN_GRID) * (N - 1))
      const vIdx = row * SKIN_STRIDE + col

      let touchesMain = false
      for (let dy = -1; dy <= 1 && !touchesMain; dy++) {
        const ny = clampIdx(cy + dy)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = clampIdx(cx + dx)
          if (labels[ny * N + nx] === mainComp) {
            touchesMain = true
            break
          }
        }
      }
      if (touchesMain) {
        mainBodyMask[vIdx] = 1
        continue
      }

      for (let p = 0; p < parts.length; p++) {
        const comps = partComps[p]
        if (comps.size === 0) continue
        let hits = 0
        for (let dy = -1; dy <= 1; dy++) {
          const ny = clampIdx(cy + dy)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = clampIdx(cx + dx)
            if (comps.has(labels[ny * N + nx])) hits++
          }
        }
        if (hits > 0) satMasks[p][vIdx] = Math.min(1, hits / 3)
      }
    }
  }

  for (let p = 0; p < parts.length; p++) {
    if (islandPixelCounts[p] === 0) continue
    const src = new Float32Array(satMasks[p])
    for (let row = 0; row < SKIN_STRIDE; row++) {
      for (let col = 0; col < SKIN_STRIDE; col++) {
        const idx = row * SKIN_STRIDE + col
        if (mainBodyMask[idx] > 0 || src[idx] > 0) continue
        let maxNbr = 0
        for (let dy = -1; dy <= 1; dy++) {
          const nr = row + dy
          if (nr < 0 || nr >= SKIN_STRIDE) continue
          for (let dx = -1; dx <= 1; dx++) {
            const nc = col + dx
            if (nc < 0 || nc >= SKIN_STRIDE) continue
            const nv = src[nr * SKIN_STRIDE + nc]
            if (nv > maxNbr) maxNbr = nv
          }
        }
        if (maxNbr > 0.25) satMasks[p][idx] = maxNbr * 0.72
      }
    }
  }

  return { satMasks, mainBodyMask, islandPixelCounts }
}

export interface Affine2D {
  a: number
  b: number
  c: number
  d: number
  tx: number
  ty: number
}

export interface RelativeBoneInput {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  pivotX: number
  pivotY: number
}

const IDENTITY_AFFINE: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }

function invertAffine(a: number, b: number, c: number, d: number, tx: number, ty: number): Affine2D {
  const det = a * d - b * c
  if (!Number.isFinite(det) || Math.abs(det) < 1e-6) return { ...IDENTITY_AFFINE }
  const inv = 1 / det
  const ia = d * inv
  const ib = -b * inv
  const ic = -c * inv
  const id = a * inv
  return {
    a: ia,
    b: ib,
    c: ic,
    d: id,
    tx: -(ia * tx + ic * ty),
    ty: -(ib * tx + id * ty),
  }
}

function multiplyAffine(m1: Affine2D, m2: Affine2D): Affine2D {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
    ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty,
  }
}

function buildPivotAffine(input: RelativeBoneInput): Affine2D {
  const cos = Math.cos(input.rotation)
  const sin = Math.sin(input.rotation)
  const a = cos * input.scaleX
  const b = sin * input.scaleX
  const c = -sin * input.scaleY
  const d = cos * input.scaleY
  const px = input.pivotX
  const py = input.pivotY
  return {
    a,
    b,
    c,
    d,
    tx: px + input.x - (a * px + c * py),
    ty: py + input.y - (b * px + d * py),
  }
}

function softLimit(value: number, limit: number): number {
  if (limit <= 0) return 0
  return limit * Math.tanh(value / limit)
}

function clampDifferentialWithLimits(
  delta: Affine2D,
  refDelta: Affine2D,
  refInv: Affine2D,
  pivotX: number,
  pivotY: number,
  maxRad: number,
  maxPx: number,
  maxScale: number,
): Affine2D {
  const local = multiplyAffine(refInv, delta)
  const scaleX = Math.hypot(local.a, local.b) || 1
  const scaleY = Math.hypot(local.c, local.d) || 1
  const safeScaleX = 1 + softLimit(scaleX - 1, maxScale)
  const safeScaleY = 1 + softLimit(scaleY - 1, maxScale)
  const rawAngle = Math.atan2(local.b, local.a)
  const safeAngle = softLimit(rawAngle, maxRad)

  const movedX = local.a * pivotX + local.c * pivotY + local.tx
  const movedY = local.b * pivotX + local.d * pivotY + local.ty
  const safeDx = softLimit(movedX - pivotX, maxPx)
  const safeDy = softLimit(movedY - pivotY, maxPx)

  const cos = Math.cos(safeAngle)
  const sin = Math.sin(safeAngle)
  const a = cos * safeScaleX
  const b = sin * safeScaleX
  const c = -sin * safeScaleY
  const d = cos * safeScaleY
  const safeLocal: Affine2D = {
    a,
    b,
    c,
    d,
    tx: pivotX + safeDx - (a * pivotX + c * pivotY),
    ty: pivotY + safeDy - (b * pivotX + d * pivotY),
  }
  return multiplyAffine(refDelta, safeLocal)
}

function clampDifferentialAffine(
  delta: Affine2D,
  refDelta: Affine2D,
  refInv: Affine2D,
  pivotX: number,
  pivotY: number,
  isSatellite = false,
  isIsolatedSatellite = false,
): Affine2D {
  // Express bone delta in the reference frame so whole-character root motion stays
  // 100% unclamped while internal joint shear stays strictly fold-free.
  const maxScale = isSatellite
    ? isIsolatedSatellite
      ? MAX_ISOLATED_SAT_SCALE
      : MAX_SAT_DIFF_SCALE
    : MAX_DIFF_SCALE
  const maxRad = isSatellite
    ? isIsolatedSatellite
      ? MAX_ISOLATED_SAT_RAD
      : MAX_SAT_DIFF_RAD
    : MAX_DIFF_RAD
  const maxPx = isSatellite
    ? isIsolatedSatellite
      ? MAX_ISOLATED_SAT_PX
      : MAX_SAT_DIFF_PX
    : MAX_DIFF_PX
  return clampDifferentialWithLimits(delta, refDelta, refInv, pivotX, pivotY, maxRad, maxPx, maxScale)
}

function createBaseGridGeometry(size = SKIN_CANVAS_SIZE, grid = SKIN_GRID) {
  const stride = grid + 1
  const restVertices = new Float32Array(stride * stride * 2)
  const uvs = new Float32Array(stride * stride * 2)
  const indices = new Uint32Array(grid * grid * 6)

  for (let row = 0; row < stride; row++) {
    const v = row / grid
    const y = v * size
    for (let col = 0; col < stride; col++) {
      const u = col / grid
      const x = u * size
      const idx = (row * stride + col) * 2
      restVertices[idx] = x
      restVertices[idx + 1] = y
      uvs[idx] = u
      uvs[idx + 1] = v
    }
  }

  let ptr = 0
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const i0 = row * stride + col
      const i1 = i0 + 1
      const i2 = i0 + stride
      const i3 = i2 + 1
      indices[ptr++] = i0
      indices[ptr++] = i1
      indices[ptr++] = i3
      indices[ptr++] = i0
      indices[ptr++] = i3
      indices[ptr++] = i2
    }
  }

  return { restVertices, uvs, indices }
}

export function sampleTextureAlphaGrid(texture: Texture | undefined, stride = SKIN_STRIDE): Float32Array | null {
  if (!texture || typeof document === 'undefined') return null
  const resource = (texture.source as { resource?: unknown } | undefined)?.resource
  if (!resource || typeof resource !== 'object') return null
  const drawable = resource as CanvasImageSource & { width?: number; height?: number; naturalWidth?: number }
  const width = drawable.naturalWidth ?? drawable.width ?? 0
  if (width < 32) return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = stride
    canvas.height = stride
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.clearRect(0, 0, stride, stride)
    ctx.drawImage(drawable, 0, 0, stride, stride)
    const data = ctx.getImageData(0, 0, stride, stride).data
    const out = new Float32Array(stride * stride)
    for (let i = 0; i < out.length; i++) {
      out[i] = data[i * 4 + 3] / 255
    }
    return out
  } catch {
    return null
  }
}

function smoothChannel(src: Float32Array, stride: number, passes: number): Float32Array {
  const cur = new Float32Array(src)
  const tmp = new Float32Array(src.length)
  for (let pass = 0; pass < passes; pass++) {
    // Horizontal [1, 2, 1] / 4
    for (let y = 0; y < stride; y++) {
      const row = y * stride
      for (let x = 0; x < stride; x++) {
        const l = cur[row + Math.max(0, x - 1)]
        const c = cur[row + x]
        const r = cur[row + Math.min(stride - 1, x + 1)]
        tmp[row + x] = (l + c * 2 + r) * 0.25
      }
    }
    // Vertical [1, 2, 1] / 4
    for (let y = 0; y < stride; y++) {
      const y0 = Math.max(0, y - 1) * stride
      const y1 = y * stride
      const y2 = Math.min(stride - 1, y + 1) * stride
      for (let x = 0; x < stride; x++) {
        cur[y1 + x] = (tmp[y0 + x] + tmp[y1 + x] * 2 + tmp[y2 + x]) * 0.25
      }
    }
  }
  return cur
}

export function smoothAndPackWeights(
  rawChannels: Float32Array[],
  fallbackBone: number,
  stride = SKIN_STRIDE,
  passes = 4,
): { boneIndices: Uint8Array; boneWeights: Float32Array } {
  const vertexCount = stride * stride
  const smoothed = rawChannels.map((ch) => smoothChannel(ch, stride, passes))
  const boneIndices = new Uint8Array(vertexCount * MAX_BONES_PER_VERTEX)
  const boneWeights = new Float32Array(vertexCount * MAX_BONES_PER_VERTEX)

  const topIdx = new Int32Array(MAX_BONES_PER_VERTEX)
  const topVal = new Float32Array(MAX_BONES_PER_VERTEX)

  for (let v = 0; v < vertexCount; v++) {
    topIdx.fill(fallbackBone)
    topVal.fill(0)

    for (let b = 0; b < smoothed.length; b++) {
      const w = smoothed[b][v]
      if (w <= 1e-5) continue
      // Insert into sorted top-4 descending.
      let pos = -1
      for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) {
        if (w > topVal[k]) {
          pos = k
          break
        }
      }
      if (pos >= 0) {
        for (let k = MAX_BONES_PER_VERTEX - 1; k > pos; k--) {
          topVal[k] = topVal[k - 1]
          topIdx[k] = topIdx[k - 1]
        }
        topVal[pos] = w
        topIdx[pos] = b
      }
    }

    let sum = 0
    for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) sum += topVal[k]
    const base = v * MAX_BONES_PER_VERTEX
    if (sum <= 1e-6) {
      boneIndices[base] = fallbackBone
      boneWeights[base] = 1
      for (let k = 1; k < MAX_BONES_PER_VERTEX; k++) {
        boneIndices[base + k] = fallbackBone
        boneWeights[base + k] = 0
      }
    } else {
      const inv = 1 / sum
      for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) {
        boneIndices[base + k] = topIdx[k]
        boneWeights[base + k] = topVal[k] * inv
      }
    }
  }

  return { boneIndices, boneWeights }
}

function pointToSegmentDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax
  const aby = by - ay
  const lenSq = abx * abx + aby * aby
  if (lenSq <= 1e-8) return (px - ax) ** 2 + (py - ay) ** 2
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq))
  const dx = px - (ax + abx * t)
  const dy = py - (ay + aby * t)
  return dx * dx + dy * dy
}

function distanceToPolygon(px: number, py: number, poly: number[]): { inside: boolean; distance: number } {
  const count = Math.floor(poly.length / 2)
  if (count < 3) return { inside: false, distance: 1e6 }
  let inside = false
  let minDistSq = Infinity
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const xi = poly[2 * i]
    const yi = poly[2 * i + 1]
    const xj = poly[2 * j]
    const yj = poly[2 * j + 1]
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
    const dSq = pointToSegmentDistSq(px, py, xi, yi, xj, yj)
    if (dSq < minDistSq) minDistSq = dSq
  }
  return { inside, distance: Math.sqrt(minDistSq) }
}

function isFullCanvasQuad(uv: number[]): boolean {
  if (uv.length !== 8) return false
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < uv.length; i += 2) {
    if (uv[i] < minX) minX = uv[i]
    if (uv[i] > maxX) maxX = uv[i]
    if (uv[i + 1] < minY) minY = uv[i + 1]
    if (uv[i + 1] > maxY) maxY = uv[i + 1]
  }
  return minX <= 4 && minY <= 4 && maxX >= SKIN_CANVAS_SIZE - 4 && maxY >= SKIN_CANVAS_SIZE - 4
}

export function inspectMeshTriangles(vertices: ArrayLike<number>, grid = SKIN_GRID) {
  const stride = grid + 1
  let minSignedArea = Infinity
  let maxEdgeRatio = 0
  const baseCell = SKIN_CANVAS_SIZE / grid

  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const i0 = (row * stride + col) * 2
      const i1 = (row * stride + col + 1) * 2
      const i2 = ((row + 1) * stride + col) * 2
      const i3 = ((row + 1) * stride + col + 1) * 2

      const x0 = vertices[i0]
      const y0 = vertices[i0 + 1]
      const x1 = vertices[i1]
      const y1 = vertices[i1 + 1]
      const x2 = vertices[i2]
      const y2 = vertices[i2 + 1]
      const x3 = vertices[i3]
      const y3 = vertices[i3 + 1]

      const area1 = 0.5 * ((x1 - x0) * (y3 - y0) - (y1 - y0) * (x3 - x0))
      const area2 = 0.5 * ((x3 - x0) * (y2 - y0) - (y3 - y0) * (x2 - x0))
      if (area1 < minSignedArea) minSignedArea = area1
      if (area2 < minSignedArea) minSignedArea = area2

      const e0 = Math.hypot(x1 - x0, y1 - y0) / baseCell
      const e1 = Math.hypot(x2 - x0, y2 - y0) / baseCell
      if (e0 > maxEdgeRatio) maxEdgeRatio = e0
      if (e1 > maxEdgeRatio) maxEdgeRatio = e1
    }
  }

  return { minSignedArea, maxEdgeRatio }
}

export class SkinnedPetMesh {
  readonly root = new Container({ label: 'skinned-pet-mesh' })
  readonly mesh: MeshSimple
  readonly eyesMesh?: MeshSimple
  readonly restVertices: Float32Array
  readonly uvs: Float32Array
  readonly indices: Uint32Array
  readonly boneIndices: Uint8Array
  readonly boneWeights: Float32Array
  private readonly workMatrices: Affine2D[]
  private readonly satelliteBoneIndices?: ReadonlySet<number>
  private readonly isolatedSatelliteIndices?: ReadonlySet<number>
  private readonly parentBoneIndices?: readonly number[]

  constructor(
    wholeSprite: Texture,
    eyesTexture: Texture | undefined,
    boneCount: number,
    boneIndices: Uint8Array,
    boneWeights: Float32Array,
    satelliteBoneIndices?: ReadonlySet<number>,
    parentBoneIndices?: readonly number[],
    isolatedSatelliteIndices?: ReadonlySet<number>,
  ) {
    const geom = createBaseGridGeometry()
    this.restVertices = geom.restVertices
    this.uvs = geom.uvs
    this.indices = geom.indices
    this.boneIndices = boneIndices
    this.boneWeights = boneWeights
    this.satelliteBoneIndices = satelliteBoneIndices
    this.parentBoneIndices = parentBoneIndices
    this.isolatedSatelliteIndices = isolatedSatelliteIndices
    this.workMatrices = Array.from({ length: boneCount }, () => ({ ...IDENTITY_AFFINE }))

    this.mesh = new MeshSimple({
      texture: wholeSprite,
      vertices: new Float32Array(this.restVertices),
      uvs: new Float32Array(this.uvs),
      indices: new Uint32Array(this.indices),
    })
    this.mesh.label = 'skinned-body'
    this.mesh.autoUpdate = false
    this.root.addChild(this.mesh)

    if (eyesTexture) {
      this.eyesMesh = new MeshSimple({
        texture: eyesTexture,
        vertices: new Float32Array(this.restVertices),
        uvs: new Float32Array(this.uvs),
        indices: new Uint32Array(this.indices),
      })
      this.eyesMesh.label = 'skinned-eyes'
      this.eyesMesh.autoUpdate = false
      this.eyesMesh.visible = false
      this.root.addChild(this.eyesMesh)
    }
  }

  setEyesClosed(visible: boolean) {
    if (this.eyesMesh) this.eyesMesh.visible = visible
  }

  applySafeDeltas(deltas: readonly Affine2D[], refBoneIndex: number, pivots: readonly [number, number][]) {
    const refDelta = deltas[refBoneIndex] ?? IDENTITY_AFFINE
    const refInv = invertAffine(refDelta.a, refDelta.b, refDelta.c, refDelta.d, refDelta.tx, refDelta.ty)

    for (let i = 0; i < this.workMatrices.length; i++) {
      const raw = deltas[i] ?? IDENTITY_AFFINE
      if (i === refBoneIndex) {
        this.workMatrices[i] = refDelta
      } else {
        const [px, py] = pivots[i] ?? [256, 256]
        const isSat = Boolean(this.satelliteBoneIndices?.has(i))
        const parentIdx = this.parentBoneIndices?.[i] ?? -1
        if (!isSat && parentIdx >= 0 && parentIdx !== refBoneIndex && parentIdx < i) {
          // Chained child limb (e.g. tail -> tailTip, wing -> wingTip): clamp locally against
          // its already-clamped parent joint, then enforce an outer envelope relative to torso.
          const pMat = this.workMatrices[parentIdx]
          const pInv = invertAffine(pMat.a, pMat.b, pMat.c, pMat.d, pMat.tx, pMat.ty)
          const childSafe = clampDifferentialWithLimits(
            raw,
            pMat,
            pInv,
            px,
            py,
            MAX_CHAIN_LOCAL_RAD,
            MAX_CHAIN_LOCAL_PX,
            MAX_CHAIN_LOCAL_SCALE,
          )
          this.workMatrices[i] = clampDifferentialWithLimits(
            childSafe,
            refDelta,
            refInv,
            px,
            py,
            MAX_CHAIN_TOTAL_RAD,
            MAX_CHAIN_TOTAL_PX,
            MAX_CHAIN_TOTAL_SCALE,
          )
        } else {
          const isIsoSat = Boolean(this.isolatedSatelliteIndices?.has(i))
          this.workMatrices[i] = clampDifferentialAffine(
            raw,
            refDelta,
            refInv,
            px,
            py,
            isSat,
            isIsoSat,
          )
        }
      }
    }

    const dst = this.mesh.vertices as Float32Array
    const rest = this.restVertices
    const bIdx = this.boneIndices
    const bW = this.boneWeights
    const mats = this.workMatrices

    for (let v = 0; v < SKIN_VERTEX_COUNT; v++) {
      const rx = rest[2 * v]
      const ry = rest[2 * v + 1]
      const base = v * MAX_BONES_PER_VERTEX
      let nx = 0
      let ny = 0
      for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) {
        const w = bW[base + k]
        if (w <= 0) continue
        const m = mats[bIdx[base + k]]
        nx += w * (m.a * rx + m.c * ry + m.tx)
        ny += w * (m.b * rx + m.d * ry + m.ty)
      }
      dst[2 * v] = nx
      dst[2 * v + 1] = ny
    }

    this.mesh.geometry.getBuffer('aPosition').update()
    if (this.eyesMesh) {
      const eyeDst = this.eyesMesh.vertices as Float32Array
      eyeDst.set(dst)
      this.eyesMesh.geometry.getBuffer('aPosition').update()
    }
  }

  cloneDeformedMesh(tint = 0x69ffab): MeshSimple {
    const ghost = new MeshSimple({
      texture: this.mesh.texture,
      vertices: new Float32Array(this.mesh.vertices as Float32Array),
      uvs: new Float32Array(this.uvs),
      indices: new Uint32Array(this.indices),
    })
    ghost.autoUpdate = false
    ghost.tint = tint
    ghost.blendMode = 'add'
    return ghost
  }
}

function smoothSatelliteMaskHarmonic(
  rawMask: Float32Array,
  mainBodyMask: Float32Array,
  stride = SKIN_STRIDE,
  passes = 4,
): Float32Array {
  const cur = new Float32Array(rawMask)
  const tmp = new Float32Array(rawMask.length)
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < stride; y++) {
      const row = y * stride
      for (let x = 0; x < stride; x++) {
        const idx = row + x
        if (mainBodyMask[idx] > 0) {
          tmp[idx] = 0
        } else if (rawMask[idx] >= 0.9) {
          tmp[idx] = 1
        } else {
          const l = cur[row + Math.max(0, x - 1)]
          const c = cur[idx]
          const r = cur[row + Math.min(stride - 1, x + 1)]
          tmp[idx] = (l + c * 2 + r) * 0.25
        }
      }
    }
    for (let y = 0; y < stride; y++) {
      const y0 = Math.max(0, y - 1) * stride
      const y1 = y * stride
      const y2 = Math.min(stride - 1, y + 1) * stride
      for (let x = 0; x < stride; x++) {
        const idx = y1 + x
        if (mainBodyMask[idx] > 0) {
          cur[idx] = 0
        } else if (rawMask[idx] >= 0.9) {
          cur[idx] = 1
        } else {
          cur[idx] = (tmp[y0 + x] + tmp[idx] * 2 + tmp[y2 + x]) * 0.25
        }
      }
    }
  }
  return cur
}

function packWeightChannels(
  smoothed: readonly Float32Array[],
  fallbackBone: number,
  vertexCount = SKIN_VERTEX_COUNT,
): { boneIndices: Uint8Array; boneWeights: Float32Array } {
  const boneIndices = new Uint8Array(vertexCount * MAX_BONES_PER_VERTEX)
  const boneWeights = new Float32Array(vertexCount * MAX_BONES_PER_VERTEX)
  const topIdx = new Int32Array(MAX_BONES_PER_VERTEX)
  const topVal = new Float32Array(MAX_BONES_PER_VERTEX)

  for (let v = 0; v < vertexCount; v++) {
    topIdx.fill(fallbackBone)
    topVal.fill(0)

    for (let b = 0; b < smoothed.length; b++) {
      const w = smoothed[b][v]
      if (w <= 1e-5) continue
      let pos = -1
      for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) {
        if (w > topVal[k]) {
          pos = k
          break
        }
      }
      if (pos >= 0) {
        for (let k = MAX_BONES_PER_VERTEX - 1; k > pos; k--) {
          topVal[k] = topVal[k - 1]
          topIdx[k] = topIdx[k - 1]
        }
        topVal[pos] = w
        topIdx[pos] = b
      }
    }

    let sum = 0
    for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) sum += topVal[k]
    const base = v * MAX_BONES_PER_VERTEX
    if (sum <= 1e-6) {
      boneIndices[base] = fallbackBone
      boneWeights[base] = 1
      for (let k = 1; k < MAX_BONES_PER_VERTEX; k++) {
        boneIndices[base + k] = fallbackBone
        boneWeights[base + k] = 0
      }
    } else {
      const inv = 1 / sum
      for (let k = 0; k < MAX_BONES_PER_VERTEX; k++) {
        boneIndices[base + k] = topIdx[k]
        boneWeights[base + k] = topVal[k] * inv
      }
    }
  }
  return { boneIndices, boneWeights }
}

export interface LayeredSkinOptions {
  readonly detachedParts?: readonly DetachedPartSpec[]
  readonly chestCore?: [number, number]
  readonly alpha64?: Float32Array | null
}

export interface LayeredSkinController {
  readonly skin: SkinnedPetMesh
  update(transforms: ReadonlyMap<RigRole | SatelliteBoneRole, RelativeBoneInput>, eyesVisible: boolean): void
}

export const LAYERED_BONE_ROLES: readonly LayeredBoneRole[] = [
  'ground',
  'body',
  'head',
  'tail',
  'wing_l',
  'wing_r',
  'front_fx',
  'sat0',
  'sat1',
  'sat2',
]

export function createLayeredSkinController(
  rig: PetLayerRig,
  textures: ReadonlyMap<RigRole, Texture>,
  wholeSprite: Texture,
  options?: LayeredSkinOptions,
): LayeredSkinController {
  const layerMap = new Map(rig.layers.map((layer) => [layer.role, layer]))
  const wholeAlpha = sampleTextureAlphaGrid(wholeSprite)
  const channels = LAYERED_BONE_ROLES.map(() => new Float32Array(SKIN_VERTEX_COUNT))
  const satParts = (options?.detachedParts ?? []).slice(0, MAX_SATELLITE_BONES)

  const pivots: [number, number][] = LAYERED_BONE_ROLES.map((role) => {
    if (role === 'ground') return [256, 468]
    if (role === 'sat0' || role === 'sat1' || role === 'sat2') {
      const idx = Number(role.slice(3))
      const part = satParts[idx]
      return part ? [part.anchor[0] * SKIN_CANVAS_SIZE, part.anchor[1] * SKIN_CANVAS_SIZE] : [256, 256]
    }
    const layer = layerMap.get(role)
    return layer ? [layer.pivot.x * SKIN_CANVAS_SIZE, layer.pivot.y * SKIN_CANVAS_SIZE] : [256, 256]
  })

  // Find lowest non-transparent row so grounded pets anchor feet cleanly.
  let soleY = 456
  if (wholeAlpha) {
    for (let row = SKIN_STRIDE - 1; row >= 0; row--) {
      let rowMax = 0
      for (let col = 0; col < SKIN_STRIDE; col++) {
        const a = wholeAlpha[row * SKIN_STRIDE + col]
        if (a > rowMax) rowMax = a
      }
      if (rowMax > 0.25) {
        soleY = (row / SKIN_GRID) * SKIN_CANVAS_SIZE
        break
      }
    }
  }

  const roleAlphas = new Map<RigRole, Float32Array | null>()
  for (const role of ['body', 'head', 'tail', 'wing_l', 'wing_r', 'front_fx'] as const) {
    roleAlphas.set(role, sampleTextureAlphaGrid(textures.get(role)))
  }

  const grounded = rig.archetype !== 'flyer'

  for (let row = 0; row < SKIN_STRIDE; row++) {
    const y = (row / SKIN_GRID) * SKIN_CANVAS_SIZE
    for (let col = 0; col < SKIN_STRIDE; col++) {
      const x = (col / SKIN_GRID) * SKIN_CANVAS_SIZE
      const idx = row * SKIN_STRIDE + col

      // Bone 0: Ground anchor for planted feet on walkers/heavy pets.
      if (grounded) {
        const footProximity = Math.max(0, Math.min(1, (y - (soleY - 42)) / 42))
        channels[0][idx] = footProximity * footProximity * 1.65
      }

      // Bones 1..6: body, head, tail, wing_l, wing_r, front_fx (bound cleanly with body continuity)
      for (let b = 1; b <= 6; b++) {
        const role = LAYERED_BONE_ROLES[b] as RigRole
        const layer = layerMap.get(role)
        if (!layer) continue
        const alphaGrid = roleAlphas.get(role)
        if (alphaGrid) {
          const boost = role === 'body' ? 1.15 : role === 'head' ? 1.1 : role === 'front_fx' ? 1.05 : 0.95
          channels[b][idx] = alphaGrid[idx] * boost
        } else {
          const [px, py] = pivots[b]
          const radius = role === 'body' ? 180 : role === 'head' ? 125 : 135
          const cy = role === 'head' ? py - 42 : py
          const dSq = (x - px) ** 2 + (y - cy) ** 2
          channels[b][idx] = Math.exp(-dSq / (2 * radius * radius)) * (role === 'body' ? 0.9 : 1.0)
        }
      }

      // Base torso fallback so transparent borders never collapse to 0 weight.
      channels[1][idx] += 0.08
    }
  }

  const satMasks =
    satParts.length > 0
      ? detectDetachedSatelliteMasks(wholeSprite, satParts, options?.chestCore, options?.alpha64)
      : null

  const smoothed = channels.map((ch, idx) => (idx <= 6 ? smoothChannel(ch, SKIN_STRIDE, 4) : ch))
  const satBoneSet = new Set<number>([7, 8, 9])

  if (satMasks) {
    for (let s = 0; s < satParts.length; s++) {
      if (satMasks.islandPixelCounts[s] === 0) continue
      const mask = smoothSatelliteMaskHarmonic(satMasks.satMasks[s], satMasks.mainBodyMask, SKIN_STRIDE, 4)
      const boneIdx = 7 + s
      for (let v = 0; v < SKIN_VERTEX_COUNT; v++) {
        const m = mask[v]
        if (m <= 0.005 || satMasks.mainBodyMask[v] > 0) continue
        let bodySum = 0
        for (let b = 0; b <= 6; b++) bodySum += smoothed[b][v]
        const baseScale = Math.max(0.1, bodySum)
        // Smoothly transition across transparent gap strictly between satK and torso (bone 1)
        for (let b = 0; b <= 6; b++) {
          smoothed[b][v] *= (1 - m) * (b === 1 ? 1 : 1 - m)
        }
        smoothed[1][v] += baseScale * (1 - m) * m
        smoothed[boneIdx][v] = baseScale * m
      }
    }
  }

  const { boneIndices, boneWeights } = packWeightChannels(smoothed, 1, SKIN_VERTEX_COUNT)
  const skin = new SkinnedPetMesh(
    wholeSprite,
    textures.get('eyes_closed'),
    LAYERED_BONE_ROLES.length,
    boneIndices,
    boneWeights,
    satBoneSet,
  )

  const deltas: Affine2D[] = LAYERED_BONE_ROLES.map(() => ({ ...IDENTITY_AFFINE }))

  return {
    skin,
    update(transforms, eyesVisible) {
      deltas[0] = IDENTITY_AFFINE
      for (let b = 1; b < LAYERED_BONE_ROLES.length; b++) {
        const role = LAYERED_BONE_ROLES[b] as RigRole | SatelliteBoneRole
        const input = transforms.get(role)
        deltas[b] = input ? buildPivotAffine(input) : IDENTITY_AFFINE
      }
      skin.applySafeDeltas(deltas, 1, pivots)
      skin.setEyesClosed(eyesVisible)
    },
  }
}

export interface PerformanceSkinOptions {
  readonly detachedParts?: readonly DetachedPartSpec[]
  readonly chestCore?: [number, number]
  readonly alpha64?: Float32Array | null
}

export interface PerformanceSkinController {
  readonly skin: SkinnedPetMesh
  update(row: readonly number[], eyesVisible: boolean): void
}

export function createPerformanceSkinController(
  data: Performance,
  textures: ReadonlyMap<RigRole, Texture>,
  wholeSprite: Texture,
  options?: PerformanceSkinOptions,
): PerformanceSkinController {
  const pieces = data.pieces
  const restFrame = data.clips.idle.frames[0]
  const restInverses: Affine2D[] = []
  const pivots: [number, number][] = []

  let refBoneIndex = pieces.findIndex((p) => p.name === 'torso' || p.name === 'body')
  if (refBoneIndex < 0) refBoneIndex = pieces.findIndex((p) => p.role === 'body')
  if (refBoneIndex < 0) refBoneIndex = 0

  const satelliteBoneIndices = new Set<number>()
  const satPieceOrder: number[] = []
  for (let i = 0; i < pieces.length; i++) {
    const j = 1 + 6 * i
    const a = restFrame[j] ?? 1
    const b = restFrame[j + 1] ?? 0
    const c = restFrame[j + 2] ?? 0
    const d = restFrame[j + 3] ?? 1
    const tx = restFrame[j + 4] ?? 256
    const ty = restFrame[j + 5] ?? 256
    restInverses.push(invertAffine(a, b, c, d, tx, ty))
    pivots.push([tx, ty])
    if (/^sat[0-2]$/.test(pieces[i].name)) {
      satelliteBoneIndices.add(i)
      satPieceOrder.push(i)
    }
  }

  const bespokeMeta = getPerformanceBespokeMeta(data)
  const detachedParts = (options?.detachedParts ?? bespokeMeta?.detachedParts ?? []).slice(
    0,
    MAX_SATELLITE_BONES,
  )
  const chestCore = options?.chestCore ?? bespokeMeta?.chestCore ?? [0.5, 0.55]
  const satMasks =
    satPieceOrder.length > 0 && detachedParts.length > 0
      ? detectDetachedSatelliteMasks(wholeSprite, detachedParts, chestCore, options?.alpha64)
      : null

  const pieceMaskRole = (pieceName: string, fallbackRole: RigRole): RigRole | null => {
    if (pieceName === 'head') return 'head'
    if (pieceName === 'tail' || pieceName === 'tailTip') return 'tail'
    if (pieceName === 'wing' || pieceName === 'wingL' || pieceName === 'wingTip' || pieceName === 'farWing')
      return 'wing_l'
    if (pieceName === 'wingR') return 'wing_r'
    if (pieceName === 'weaponArm') return 'front_fx'
    if (pieceName === 'torso' || pieceName === 'body') return 'body'
    return fallbackRole === 'body' ? null : fallbackRole
  }

  const roleAlphas = new Map<RigRole, Float32Array | null>()
  const isolatedPartAlphas = new Map<RigRole, Float32Array | null>()
  let hasAnyIsolatedMask = false
  const sampleCandidateRoles: RigRole[] = ['body', 'head', 'tail', 'wing_l', 'wing_r', 'front_fx']
  for (const role of sampleCandidateRoles) {
    const tex = textures.get(role)
    const alpha = sampleTextureAlphaGrid(tex)
    roleAlphas.set(role, alpha)
    if (alpha && tex && tex !== wholeSprite) {
      let opaqueCount = 0
      for (let v = 0; v < alpha.length; v++) {
        if (alpha[v] > 0.14) opaqueCount++
      }
      const validIsolated = opaqueCount >= 3 && opaqueCount <= SKIN_VERTEX_COUNT * 0.82
      isolatedPartAlphas.set(role, validIsolated ? alpha : null)
      if (validIsolated && role !== 'body') hasAnyIsolatedMask = true
    } else {
      isolatedPartAlphas.set(role, null)
    }
  }
  for (const piece of pieces) {
    if (!roleAlphas.has(piece.role)) {
      roleAlphas.set(piece.role, sampleTextureAlphaGrid(textures.get(piece.role)))
    }
  }

  const channels = pieces.map(() => new Float32Array(SKIN_VERTEX_COUNT))

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i]
    // When real 64x64 connected-component masks exist, satellite bones are assigned
    // exclusively from proven disconnected islands below (never tearing connected torso pixels).
    if (satMasks && satelliteBoneIndices.has(i)) continue

    const fullQuad = isFullCanvasQuad(piece.uv)
    const alphaGrid = fullQuad ? roleAlphas.get(piece.role) ?? null : null
    const maskRole = pieceMaskRole(piece.name, piece.role)
    const isolatedMask =
      i !== refBoneIndex && maskRole && maskRole !== 'body'
        ? isolatedPartAlphas.get(maskRole) ?? null
        : null
    const [px, py] = pivots[i]

    for (let row = 0; row < SKIN_STRIDE; row++) {
      const y = (row / SKIN_GRID) * SKIN_CANVAS_SIZE
      for (let col = 0; col < SKIN_STRIDE; col++) {
        const x = (col / SKIN_GRID) * SKIN_CANVAS_SIZE
        const idx = row * SKIN_STRIDE + col

        if (fullQuad) {
          if (alphaGrid) {
            channels[i][idx] = alphaGrid[idx]
          } else {
            const radius = piece.role === 'head' ? 115 : 130
            const dSq = (x - px) ** 2 + (y - py) ** 2
            channels[i][idx] = Math.exp(-dSq / (2 * radius * radius))
          }
        } else {
          const { inside, distance } = distanceToPolygon(x, y, piece.uv)
          const boxWeight = inside ? 2.6 : 2.6 * Math.exp(-((distance / 28) ** 2))
          if (isolatedMask) {
            // For chained sub-segments (tailTip, wingTip), intersect the segmented part alpha
            // with the segment's local UV box so base and tip cleanly partition the same part!
            const isChainSub = piece.name === 'tailTip' || piece.name === 'wingTip'
            if (isChainSub) {
              const segFocus = boxWeight / 2.6
              channels[i][idx] = isolatedMask[idx] * 3.4 * segFocus + boxWeight * 0.22
            } else {
              channels[i][idx] = isolatedMask[idx] * 3.2 + boxWeight * 0.25
            }
          } else {
            channels[i][idx] = boxWeight
          }
        }
      }
    }
  }

  // When real segmented part masks (parts/*.png) are active, carve mild torso dominance so
  // wings, tail, head, and weaponArm articulate crisply; keep untouched box-fallback weights
  // at 5 smooth passes so worst-case colliding anchor boxes stay strictly fold-free.
  const refChannel = channels[refBoneIndex]
  for (let v = 0; v < SKIN_VERTEX_COUNT; v++) {
    if (hasAnyIsolatedMask) {
      let maxLimb = 0
      for (let i = 0; i < pieces.length; i++) {
        if (i === refBoneIndex || satelliteBoneIndices.has(i)) continue
        const w = channels[i][v]
        if (w > maxLimb) maxLimb = w
      }
      if (maxLimb > 0.55) {
        const carve = Math.min(1, maxLimb / 3.0)
        refChannel[v] *= Math.max(0.32, 1 - 0.52 * carve)
      }
    }
    refChannel[v] += 0.05
  }

  const smoothPasses = hasAnyIsolatedMask ? 4 : 5
  const smoothed = channels.map((ch, i) =>
    satMasks && satelliteBoneIndices.has(i) ? ch : smoothChannel(ch, SKIN_STRIDE, smoothPasses),
  )

  const isolatedSatelliteIndices = new Set<number>()
  if (satMasks) {
    for (let s = 0; s < satPieceOrder.length && s < satMasks.satMasks.length; s++) {
      if (satMasks.islandPixelCounts[s] === 0) continue
      const boneIdx = satPieceOrder[s]
      isolatedSatelliteIndices.add(boneIdx)
      const mask = smoothSatelliteMaskHarmonic(satMasks.satMasks[s], satMasks.mainBodyMask, SKIN_STRIDE, 4)
      for (let v = 0; v < SKIN_VERTEX_COUNT; v++) {
        const m = mask[v]
        if (m <= 0.005 || satMasks.mainBodyMask[v] > 0) continue
        let bodySum = 0
        for (let b = 0; b < smoothed.length; b++) {
          if (!satelliteBoneIndices.has(b)) bodySum += smoothed[b][v]
        }
        const baseScale = Math.max(0.1, bodySum)
        // Harmonic membrane across transparent gap: blend strictly between satK and torso (refBoneIndex)
        for (let b = 0; b < smoothed.length; b++) {
          if (b === boneIdx || satelliteBoneIndices.has(b)) continue
          smoothed[b][v] *= (1 - m) * (b === refBoneIndex ? 1 : 1 - m)
        }
        smoothed[refBoneIndex][v] += baseScale * (1 - m) * m
        smoothed[boneIdx][v] = baseScale * m
      }
    }
  }

  const { boneIndices, boneWeights } = packWeightChannels(smoothed, refBoneIndex, SKIN_VERTEX_COUNT)
  const skin = new SkinnedPetMesh(
    wholeSprite,
    textures.get('eyes_closed'),
    pieces.length,
    boneIndices,
    boneWeights,
    satelliteBoneIndices.size > 0 ? satelliteBoneIndices : undefined,
    bespokeMeta?.parentIndices,
    isolatedSatelliteIndices.size > 0 ? isolatedSatelliteIndices : undefined,
  )

  const deltas: Affine2D[] = pieces.map(() => ({ ...IDENTITY_AFFINE }))

  return {
    skin,
    update(row, eyesVisible) {
      for (let i = 0; i < pieces.length; i++) {
        const j = 1 + 6 * i
        const cur: Affine2D = {
          a: row[j] ?? 1,
          b: row[j + 1] ?? 0,
          c: row[j + 2] ?? 0,
          d: row[j + 3] ?? 1,
          tx: row[j + 4] ?? 0,
          ty: row[j + 5] ?? 0,
        }
        // ΔM_i(t) = M_i(t) * inv(M_i(0)) -> EXACT Identity at rest frame 0 for every bone!
        deltas[i] = multiplyAffine(cur, restInverses[i])
      }
      skin.applySafeDeltas(deltas, refBoneIndex, pivots)
      skin.setEyesClosed(eyesVisible)
    },
  }
}
