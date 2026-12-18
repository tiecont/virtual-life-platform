import { Container, Matrix, MeshSimple, type Texture } from 'pixi.js'
import type {ActionProfile} from '../studio-config'
import type { GemResponse } from './gem-response'
import { PET_ARENA_FRAME, type MotionCue, type Performance, type PetPose, type RigRole } from '@aetheria/pet-layer-rig'
import { createPerformanceSkinController, type PerformanceSkinController } from './skinned-pet-mesh'

// Sample the exported orthographic transforms. No asset-specific pose logic
// lives here. The state machine still owns the moment when damage commits.
export class BlenderRig {
  readonly root = new Container({ label: 'Blender performance' })
  readonly art: { tip?: number[] }
  private readonly meshes: MeshSimple[]
  private readonly matrix = new Matrix()
  private cue: MotionCue = 'idle'
  private clock = 0
  activeFrame = 0
  get activeCue() { return this.cue }
  absorption?: GemResponse
  private readonly joints = new Map<string, number>()
  private anticipation?: { cue: MotionCue, progress: number }
  // Track the windup already visible during focus. The next clip starts
  // at this phase, including when the same action is repeated.
  private lead?: { cue: MotionCue, frame: number, matched: boolean }
  private startFrame = 0
  private atRest = false
  private blendAge = 0
  private previous?: number[]
  private readonly displayed: number[] = []
  private readonly blendTarget: number[] = []
  private readonly eyes?: MeshSimple
  private readonly head: number
  readonly skin?: PerformanceSkinController
  get clip() { return this.data.clips[this.cue] }
  get recoveryMs() { return (this.clip.frames.length - 1 - this.clip.contact) * 1000 / this.data.fps }
  get hitMs() { return this.data.clips.hit.contact * 1000 / this.data.fps }

  constructor(readonly data: Performance, textures: ReadonlyMap<RigRole, Texture>, wholeSprite?: Texture) {
    this.root.zIndex = 20
    this.root.position.set(-512 * PET_ARENA_FRAME.artAnchorX, -512 * PET_ARENA_FRAME.artAnchorY)
    this.art = { tip: data.edge?.tip }
    this.head = data.pieces.findIndex(part => part.role === 'head')
    const eyelids = textures.get('eyes_closed')
    this.meshes = data.pieces.map((part, i) => {
      this.joints.set(part.name, 1 + 6*i)
      const mesh = new MeshSimple({
        texture: textures.get(part.role)!,
        vertices: Float32Array.from(part.vertices),
        uvs: Float32Array.from(part.uv, v => v / 512),
        indices: Uint32Array.from(part.triangles),
      })
      mesh.label = part.name
      mesh.autoUpdate = false
      if (wholeSprite) mesh.renderable = false
      return this.root.addChild(mesh)
    })
    // The eye layer is transparent except for the lids. Keep the face under it.
    if (eyelids && this.head >= 0) {
      const head = data.pieces[this.head]
      this.eyes = new MeshSimple({
        texture: eyelids, vertices: Float32Array.from(head.vertices),
        uvs: Float32Array.from(head.uv, v => v / 512), indices: Uint32Array.from(head.triangles),
      })
      this.eyes.autoUpdate = this.eyes.visible = false
      if (wholeSprite) this.eyes.renderable = false
      this.root.addChildAt(this.eyes, this.head + 1)
    }
    if (wholeSprite) {
      this.skin = createPerformanceSkinController(data, textures, wholeSprite)
      this.root.addChild(this.skin.skin.root)
    }
    this.draw(0)
  }

  // Lean into the upcoming pose while the idle and gem layers are live.
  prepare(cue: MotionCue, progress: number) {
    if (this.cue === 'idle') this.anticipation = { cue, progress }
  }

  // Stay on the outside of the swing while the offhand loads. A winged
  // diver needs more recovery to lift its torso before the turn.
  get linkRecovery() { return this.data.offhand && this.clip.kind === 'dash' ? .18 : .35 }

  // Carry the visible follow-through into the next windup. Sample only the
  // first part of recovery so we never blend with idle between contacts.
  connect(cue: MotionCue, progress: number) {
    const { frames, contact } = this.clip
    const t = Math.min(1, Math.max(0, progress))
    const fraction = this.linkRecovery + .17 * t * (2 - t)
    const frame = contact + (frames.length-1-contact) * fraction
    this.draw(frame, { cue, progress: t })
  }

  select(cue: MotionCue, reprise = false) {
    const lead = this.lead
    this.lead = undefined
    this.anticipation = undefined
    if (reprise || cue !== this.cue) {
      // A new action can begin on any frame of the breath cycle. Preserve
      // that pose for its first frame and let the authored anticipation take over.
      const prepared = lead?.cue === cue ? lead : undefined
      // The pose is overwritten on the next tick. Snapshot only at a transition.
      this.previous = prepared?.matched || (cue === 'idle' && this.atRest) ? undefined : this.displayed.slice()
      this.startFrame = prepared?.frame ?? 0
      this.blendAge = 0
    }
    this.cue = cue
    if (this.eyes) this.eyes.visible = cue === 'faint'
    return this.clip
  }

  setPose(pose: PetPose, progress: number) {
    if (pose === 'idle' && this.cue === 'idle') {
      this.anticipation = undefined
      this.lead = undefined
      return
    }
    if (pose !== 'attack' && pose !== 'cast') this.select(pose)
    this.draw(pose === 'idle' ? this.clock : progress * this.clip.contact)
  }

  tick(seconds: number) {
    this.clock = (this.clock + seconds * this.data.fps) % (this.data.clips.idle.frames.length - 1)
    if (this.cue !== 'idle') return
    this.blendAge += seconds
    if (this.eyes) {
      const untilBlink = this.clip.frames.length * .76 - this.clock
      this.eyes.visible = untilBlink > 0 && untilBlink < .095 * this.data.fps
    }
    this.draw(this.clock)
  }

  followThrough(seconds: number) {
    const { contact, frames } = this.clip
    this.draw(Math.min(frames.length - 1, contact + seconds * this.data.fps))
  }

  returnToStance(progress: number) {
    const { frames, contact } = this.clip
    return this.draw(contact + (frames.length - contact - 1) * progress)
  }

  joint(space: Container, name: string) {
    const slot = this.joints.get(name)
    if (slot !== undefined) return space.toLocal({ x: 0, y: 0 }, this.meshes[(slot-1)/6])
  }

  edge(space: Container, socket: 'edge' | 'offhand' | 'emitter' | 'wingL' | 'wingR' | 'fanL' | 'fanR' | 'claw' = 'edge') {
    const edge = this.data[socket]
    if (!edge) return
    const point = ([x, y]: number[]) => space.toLocal({ x, y }, this.meshes[edge.index])
    return { grip: point(edge.grip), tip: point(edge.tip) }
  }

  // Copy the visible joint transforms at a given instant, sharing the atlas.
  echo(parent: Container) {
    const ghost = parent.addChild(new Container())
    const inverse = parent.getGlobalTransform().invert()
    if (this.skin) {
      const image = ghost.addChild(this.skin.skin.cloneDeformedMesh(0x69ffab))
      image.setFromMatrix(inverse.clone().append(this.root.getGlobalTransform()))
      return ghost
    }
    this.meshes.forEach((mesh, i) => {
      const part = this.data.pieces[i]
      const image = ghost.addChild(new MeshSimple({
        texture: mesh.texture, vertices: Float32Array.from(part.vertices),
        uvs: Float32Array.from(part.uv, n => n / 512), indices: Uint32Array.from(part.triangles),
      }))
      image.setFromMatrix(inverse.clone().append(mesh.getGlobalTransform()))
      image.tint = 0x69ffab
      image.blendMode = 'add'
    })
    return ghost
  }

  adjustments?: ActionProfile['joints']
  scrub(frame:number) { this.draw(Math.max(0, Math.min(this.clip.frames.length-1,frame))) }

  private draw(frame: number, link?: { cue: MotionCue, progress: number }) {
    const idle = this.cue === 'idle'
    this.atRest = !idle && this.cue !== 'faint' && frame >= this.clip.frames.length-1
    const wind = this.clip.wind
    const sample = !idle && frame < wind
      ? this.startFrame + (wind - this.startFrame) * frame / wind : frame
    this.activeFrame = Math.round(sample)
    const row = samplePose(this.clip.frames, sample, idle, this.displayed)
    if (link) {
      const next = this.data.clips[link.cue]
      const t = link.progress
      // Finish the old arc while loading the next one. Reach the new
      // preparation pose before its clock takes over, without replaying rest.
      const frame = next.wind * .55 * t
      this.lead = { cue: link.cue, frame, matched: t === 1 }
      blendPose(row, samplePose(next.frames, frame, false, this.blendTarget), t*t*(3-2*t))
    }
    if (idle) {
      const pending = this.anticipation
      if (pending) {
        const next = this.data.clips[pending.cue]
        const t = pending.progress
        const frame = next.wind * .38 * t
        this.lead = { cue: pending.cue, frame, matched: false }
        blendPose(row, samplePose(next.frames, frame, false, this.blendTarget), .72*t*t*(3-2*t))
      }
      this.absorption?.pose(row, this.joints)
    }
    if (this.previous) {
      const duration = Math.max(1, Math.min(this.clip.wind || 2.4, this.data.fps * .19, this.clip.contact))
      const t = Math.min(1, idle ? this.blendAge / .235 : frame / duration)
      if (t === 1) this.previous = undefined
      else blendPose(row, this.previous, (1 - t) ** 2 * (1 + 2 * t))
    }
    // Land directly in the live breathing phase. The last third of a
    // recovery carries the next wing stroke instead of a fixed rest pose.
    if (!idle && this.cue !== 'faint') {
      const start = this.cue === 'hit' ? this.clip.contact * .52 : this.clip.contact
        + (this.clip.frames.length - 1 - this.clip.contact) * .58
      const t = Math.min(1, Math.max(0, (frame-start)/Math.max(1, this.clip.frames.length-1-start)))
      if (t > 0) blendPose(row, samplePose(this.data.clips.idle.frames, this.clock, true, this.blendTarget), t*t*(3-2*t))
    }
    // Render non-destructive joint keys in the exported coordinate space.
    // Endpoints return to the original animation for a continuous transition.
    if (!idle && this.adjustments && this.cue !== 'hit' && this.cue !== 'faint') {
      const t = Math.min(1,frame / Math.max(1,this.clip.frames.length-1))
      for (const [name,key] of Object.entries(this.adjustments)) {
        const j = this.joints.get(name)
        if (!j) continue
        const at = Math.max(.01,Math.min(.99,key.at))
        const u = t < at ? t/at : (1-t)/(1-at)
        const weight = u*u*(3-2*u)
        const a = weight*key.angle*Math.PI/180
        const c = Math.cos(a), s = Math.sin(a)
        for(const k of [j,j+2]){
          const x = row[k], y = row[k+1]
          row[k] = x*c-y*s
          row[k+1] = x*s+y*c
        }
        row[j+4]+=key.x*weight
        row[j+5]+=key.y*weight
      }
    }
    this.meshes.forEach((mesh, i) => {
      const j = 1 + 6 * i
      mesh.setFromMatrix(this.matrix.set(row[j],row[j+1],row[j+2],row[j+3],row[j+4],row[j+5]))
      if (this.eyes && i === this.head) this.eyes.setFromMatrix(this.matrix)
    })
    this.skin?.update(row, Boolean(this.eyes?.visible))
    return row[0]
  }
}

// Preserve the projected length of each axis during transitions. A straight
// matrix crossfade would collapse a limb when its two poses face apart.
export function blendPose(out: number[], from: number[], weight: number) {
  for (let i=1; i<out.length; i+=6) {
    let rotation = 0
    for (const j of [i,i+2]) {
      const angle = Math.atan2(out[j+1],out[j])
      const delta = Math.atan2(from[j+1],from[j]) - angle
      // Unwrap both axes in the same direction across the ±π seam.
      // Independent shortest paths can reflect a joint during a half turn.
      rotation += Math.atan2(Math.sin(delta-rotation),Math.cos(delta-rotation))
      const next = angle + weight * rotation
      const length = Math.hypot(out[j],out[j+1])*(1-weight) + Math.hypot(from[j],from[j+1])*weight
      out[j] = Math.cos(next)*length
      out[j+1] = Math.sin(next)*length
    }
    for (let j=i+4; j<i+6; j++) out[j] += (from[j]-out[j])*weight
  }
}

// Periodic cubic tangents at the idle seam. Approach is the first scalar
// and stays bounded, independently of joint overshoot.
export function samplePose(frames: number[][], frame: number, loop: boolean, out: number[] = []) {
  const end = frames.length-1
  const n = Math.max(0, Math.min(frame, end))
  const k = Math.floor(n), t = n-k
  const a = frames[k]
  out.length = a.length
  if (!t) {
    for (let j = 0; j < a.length; j++) out[j] = a[j]
    return out
  }
  const b = frames[k+1]
  const prev = frames[k-1] ?? (loop ? frames[end-1] : a)
  const next = frames[k+2] ?? (loop ? frames[1] : b)
  out[0] = a[0] + (b[0]-a[0])*t
  const weight = t*t*(3-2*t), tangent = t*(1-t)
  for (let j = 1; j < a.length; j++) {
    const v = a[j]
    const left = (b[j]-prev[j])*.5, right = (next[j]-v)*.5
    out[j] = v + (b[j]-v)*weight + tangent*(left*(1-t)-right*t)
  }
  return out
}
