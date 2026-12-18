import { createPetLayerRig, type MotionCue, type RigRole } from '@aetheria/pet-layer-rig'
import { Application, Container, Texture } from 'pixi.js'
import type { AssetManifestResolver } from '../assets/manifest-resolver'
import { getBespokePetEntry, resolveCanonicalArtFacing } from '../combat/bespoke-registry'
import { getPet, toPetVisualSpec } from '../combat/catalog'
import { compileAnatomicalPerformance } from '../scene/anatomical-rig-compiler'
import { detectSoftwareWebGL } from '../scene/arena'
import { isCompiledPerformance } from '../scene/bespoke-pet-rig'
import { BlenderRig } from '../scene/blender-rig'
import { loadLayerRigTextures } from '../scene/layered-pet-art'

export type LivePetStageSlot = 'sanctuary' | 'pve-player' | 'pve-enemy'

export interface LivePetStageOptions {
  slot: LivePetStageSlot
  petId: string
  assetResolver?: AssetManifestResolver
  size?: number
  facing?: 'left' | 'right'
  fallbackImgUrl?: string
  alt?: string
  interactive?: boolean
}

export interface LivePetStageHandle {
  triggerPose(cue?: 'sword_strike' | 'rage_skill' | 'guard_buff'): void
  destroy(): void
}

interface ActivePosePlayback {
  cue: MotionCue
  elapsed: number
  duration: number
}

interface PooledSlot {
  app: Application
  stageHolder: Container
  rig: BlenderRig | null
  petId: string | null
  facing: 'left' | 'right'
  size: number
  loadSeq: number
  ready: Promise<void>
  activePose: ActivePosePlayback | null
  poseToggle: number
  lastFallbackImg: HTMLImageElement | null
}

const slotPool = new Map<LivePetStageSlot, PooledSlot>()
const sharedTextureCache = new Map<string, Texture>()
const pendingTextures = new Map<string, Promise<Texture | undefined>>()

function canUseLivePixi(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false
  if (typeof WebGLRenderingContext === 'undefined') return false
  return true
}

async function loadTextureSafe(url: string | undefined): Promise<Texture | undefined> {
  if (!url || typeof Image === 'undefined') return undefined
  const existing = sharedTextureCache.get(url)
  if (existing) return existing
  const inFlight = pendingTextures.get(url)
  if (inFlight) return inFlight

  const req = new Promise<Texture | undefined>((resolve) => {
    const img = new Image()
    const done = (tex?: Texture) => {
      clearTimeout(timer)
      img.onload = null
      img.onerror = null
      resolve(tex)
    }
    const timer = setTimeout(() => done(), 5000)
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        done(Texture.from(img))
      } catch {
        done()
      }
    }
    img.onerror = () => done()
    img.src = url
  })

  pendingTextures.set(url, req)
  const tex = await req
  if (pendingTextures.get(url) === req) {
    pendingTextures.delete(url)
    if (tex) sharedTextureCache.set(url, tex)
  }
  return tex
}

function getOrCreateSlot(slotId: LivePetStageSlot, size: number): PooledSlot {
  const existing = slotPool.get(slotId)
  if (existing) return existing

  const app = new Application()
  const stageHolder = new Container({ label: `live-pet-${slotId}` })
  const pooled: PooledSlot = {
    app,
    stageHolder,
    rig: null,
    petId: null,
    facing: 'right',
    size,
    loadSeq: 0,
    activePose: null,
    poseToggle: 0,
    lastFallbackImg: null,
    ready: Promise.resolve(),
  }

  const isSoftware = detectSoftwareWebGL()
  pooled.ready = app
    .init({
      width: size,
      height: size,
      backgroundAlpha: 0,
      antialias: !isSoftware,
      autoDensity: true,
      resolution: isSoftware ? 1 : Math.min(2, window.devicePixelRatio || 1),
    })
    .then(() => {
      app.stage.addChild(stageHolder)
      app.canvas.className = 'pk-live-pet-canvas'
      app.canvas.style.width = '100%'
      app.canvas.style.height = '100%'
      app.canvas.style.display = 'block'
      app.ticker.maxFPS = isSoftware ? 12 : 30
      app.ticker.add((ticker) => {
        if (!app.canvas.isConnected) {
          app.ticker.stop()
          return
        }
        if (!pooled.rig) return
        const dt = Math.min(0.05, ticker.deltaMS / 1000)
        if (pooled.activePose) {
          pooled.activePose.elapsed += dt
          const clip = pooled.rig.clip
          const frame = pooled.activePose.elapsed * pooled.rig.data.fps
          if (frame >= clip.frames.length - 1) {
            pooled.activePose = null
            pooled.rig.select('idle')
          } else {
            pooled.rig.scrub(frame)
          }
          return
        }
        pooled.rig.tick(dt)
      })
    })
    .catch(() => {
      // Keep static fallback image visible when WebGL context initialization is unavailable.
    })

  slotPool.set(slotId, pooled)
  return pooled
}

function positionRigInStage(pooled: PooledSlot, nativeFacing: 'left' | 'right', desiredFacing: 'left' | 'right') {
  const flip = nativeFacing !== desiredFacing ? -1 : 1
  const scale = (pooled.size / 512) * 0.88
  // BlenderRig centers its root around PET_ARENA_FRAME.artAnchorY (~0.58), so placing
  // stageHolder at 0.54 keeps every Pet's feet squarely atop the glowing thruster/reactor disc.
  pooled.stageHolder.position.set(pooled.size * 0.5, pooled.size * 0.54)
  pooled.stageHolder.scale.set(scale * flip, scale)
}

function playPoseOnSlot(pooled: PooledSlot, cue?: 'sword_strike' | 'rage_skill' | 'guard_buff') {
  if (!pooled.rig) return
  const chosen: MotionCue =
    cue ?? (pooled.poseToggle++ % 2 === 0 ? 'sword_strike' : 'rage_skill')
  const clip = pooled.rig.select(chosen, true)
  pooled.activePose = {
    cue: chosen,
    elapsed: 0,
    duration: Math.max(0.45, (clip.frames.length - 1) / pooled.rig.data.fps),
  }
}

export function triggerLivePetStagePose(
  slotId: LivePetStageSlot,
  cue: 'sword_strike' | 'rage_skill' | 'guard_buff' = 'rage_skill',
): void {
  const pooled = slotPool.get(slotId)
  if (pooled) playPoseOnSlot(pooled, cue)
}

export function mountLivePetStage(
  host: HTMLElement,
  options: LivePetStageOptions,
): LivePetStageHandle {
  const size = options.size ?? 260
  const desiredFacing = options.facing ?? 'right'

  const wrap = document.createElement('div')
  wrap.className = 'pk-live-pet-wrap'
  wrap.dataset.livePetSlot = options.slot
  wrap.dataset.livePetId = options.petId

  const previewPet = getPet(options.petId)
  const initialNativeFacing = resolveCanonicalArtFacing(
    options.petId,
    options.assetResolver?.resolvePet(options.petId).nativeFacing ?? previewPet.native_facing,
  )

  let fallbackImg: HTMLImageElement | null = null
  if (options.fallbackImgUrl) {
    fallbackImg = document.createElement('img')
    fallbackImg.className = 'pk-aura-sprite pk-live-pet-fallback'
    fallbackImg.src = options.fallbackImgUrl
    fallbackImg.alt = options.alt ?? options.petId
    if (initialNativeFacing !== desiredFacing) {
      fallbackImg.classList.add('is-flipped')
    }
    fallbackImg.onerror = () => fallbackImg?.remove()
    wrap.append(fallbackImg)
  }
  host.append(wrap)

  if (!canUseLivePixi() || !options.assetResolver) {
    return {
      triggerPose() {},
      destroy() {
        wrap.remove()
      },
    }
  }

  const pooled = getOrCreateSlot(options.slot, size)
  const seq = ++pooled.loadSeq
  pooled.lastFallbackImg = fallbackImg
  const resolver = options.assetResolver

  void pooled.ready.then(async () => {
    if (seq !== pooled.loadSeq || !wrap.isConnected) return
    if (pooled.size !== size) {
      pooled.size = size
      pooled.app.renderer.resize(size, size)
    }

    const canvas = pooled.app.canvas
    if (!canvas) return
    if (canvas.parentElement !== wrap) {
      wrap.append(canvas)
    }
    if (!pooled.app.ticker.started) {
      pooled.app.ticker.start()
    }
    canvas.style.cursor = options.interactive === false ? 'default' : 'pointer'
    canvas.onclick =
      options.interactive === false
        ? null
        : () => {
            playPoseOnSlot(pooled)
          }

    const pet = getPet(options.petId)
    const resolved = resolver.resolvePet(pet.id)
    const nativeFacing = resolveCanonicalArtFacing(
      pet.id,
      resolved.nativeFacing ?? pet.native_facing,
    )

    // If same pet is already loaded in this slot, just update facing and remove static fallback immediately!
    if (pooled.petId === pet.id && pooled.rig) {
      pooled.facing = desiredFacing
      positionRigInStage(pooled, nativeFacing, desiredFacing)
      wrap.dataset.liveRigReady = 'true'
      fallbackImg?.remove()
      return
    }

    const [layered, wholeSprite] = await Promise.all([
      resolver
        .resolveLayerRig(pet.id)
        .then((candidate) => (candidate ? loadLayerRigTextures(candidate, loadTextureSafe) : undefined)),
      loadTextureSafe(resolved.spriteUrl),
    ])

    if (seq !== pooled.loadSeq || !wrap.isConnected) return

    let nextRig: BlenderRig | null = null
    if (layered?.rig.performance) {
      const skinTex = isCompiledPerformance(layered.rig.performance) ? wholeSprite : undefined
      nextRig = new BlenderRig(layered.rig.performance, layered.textures, skinTex)
    } else if (wholeSprite) {
      const archetype = layered?.rig.archetype ?? pet.rig_archetype
      const spec = toPetVisualSpec(pet)
      const bespokeEntry = getBespokePetEntry(pet.id)
      const layerPivots: Partial<Record<RigRole, [number, number]>> = {}
      if (layered?.rig.layers) {
        for (const layer of layered.rig.layers) {
          layerPivots[layer.role] = [layer.pivot.x, layer.pivot.y]
        }
      }
      const perf = compileAnatomicalPerformance(
        {
          ...spec,
          rig_archetype: archetype,
          nativeFacing,
          motionRig: resolved.motionRig,
          delivery: resolved.delivery,
          bespokeEntry,
          layerPivots,
        },
        wholeSprite,
      )
      const model = createPetLayerRig(archetype)
      model.layers = model.layers.filter(({ role }) => role === 'body' || role === 'head')
      model.performance = perf
      const skinTextures = new Map<RigRole, Texture>(layered?.textures)
      if (!skinTextures.has('body')) skinTextures.set('body', wholeSprite)
      if (!skinTextures.has('head')) skinTextures.set('head', wholeSprite)
      nextRig = new BlenderRig(perf, skinTextures, wholeSprite)
    }

    if (!nextRig) return

    for (const child of pooled.stageHolder.removeChildren()) {
      child.destroy({ children: true })
    }
    pooled.rig = nextRig
    pooled.petId = pet.id
    pooled.facing = desiredFacing
    pooled.activePose = null
    pooled.rig.select('idle')
    pooled.stageHolder.addChild(nextRig.root)
    positionRigInStage(pooled, nativeFacing, desiredFacing)
    wrap.dataset.liveRigReady = 'true'
    fallbackImg?.remove()
  })

  return {
    triggerPose(cue) {
      playPoseOnSlot(pooled, cue)
    },
    destroy() {
      wrap.remove()
      const p = slotPool.get(options.slot)
      if (p && !p.app.canvas?.isConnected) p.app.ticker?.stop()
    },
  }
}
