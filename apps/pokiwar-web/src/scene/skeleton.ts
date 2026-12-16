import { Container, MeshSimple, earcut, type Texture } from 'pixi.js'
import { PET_ARENA_FRAME, type PetPose } from '@aetheria/pet-layer-rig'
import type { Leg, Skeleton } from './joint-art'

type XY = readonly [number, number]
const angle = (a: XY, b: XY) => Math.atan2(b[1] - a[1], b[0] - a[0])
const distance = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1])
const limit = (n: number) => Math.max(-1, Math.min(1, n))
const phase = (q: number, a: number, b: number) => {
  const x = Math.max(0, Math.min(1, (q - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

// Solve the two rigid segments to the foot contact, preserving the rest bend.
// An unreachable foot extends only to the sum of the two segment lengths.
export function solveLeg({ hip, knee, ankle }: Leg, start: XY, foot: XY) {
  const a = distance(hip, knee), b = distance(knee, ankle)
  const d = Math.max(Math.abs(a - b), .001, Math.min(a + b, distance(start, foot)))
  const sign = Math.sign(Math.sin(angle(hip, knee) - angle(hip, ankle))) || 1
  const ray = angle(start, foot)
  const upper = ray + sign * Math.acos(limit((a*a + d*d - b*b) / (2*a*d))) - angle(hip, knee)
  const lower = ray - sign * Math.acos(limit((b*b + d*d - a*a) / (2*b*d))) - angle(knee, ankle)
  return [upper, lower - upper, -lower]
}

const ax = PET_ARENA_FRAME.artAnchorX * 512
const ay = PET_ARENA_FRAME.artAnchorY * 512

export class JointRig {
  readonly root = new Container({ label: 'skeleton', sortableChildren: true })
  readonly joints = new Map<string, Container>()
  private readonly spine: Container
  private readonly grip?: Container
  private readonly tip?: Container
  private pose: PetPose = 'idle'
  private progress = 0
  private recovery = 0
  private time = 0
  private readonly agile: boolean

  constructor(readonly art: Skeleton, texture: Texture) {
    this.root.position.set(-ax, -ay)
    this.root.zIndex = 20
    this.joints.set('root', this.root)
    this.spine = this.attach('spine', 'root', art.spine, 9)
    this.agile = art.stance === 'duelist'
    for (const { name, parent, pivot, depth, contour, uv = contour } of art.bones) {
      if (parent === 'edgePlane') this.attach('edgePlane', 'wrist', pivot, depth)
      const bone = this.attach(name, parent, pivot, depth)
      if (uv.length !== contour.length) throw new Error('UV count mismatch: ' + name)
      const part = new MeshSimple({
        texture,
        vertices: new Float32Array(contour),
        uvs: new Float32Array(uv.map(v => v / 512)),
        indices: new Uint32Array(earcut(contour)),
      })
      part.autoUpdate = false
      part.label = name + '-art'
      bone.addChild(part)
    }
    if (art.tip) {
      this.tip = this.attach('tip', 'blade', art.tip, 0)
      this.grip = this.attach('grip', 'wrist', art.bones.find(bone => bone.name === 'blade')!.pivot, 0)
    }
    this.draw()
  }

  private attach(name: string, parent: string, pivot: XY, depth: number) {
    const joint = new Container({ label: name, sortableChildren: true })
    joint.position.set(...pivot)
    joint.pivot.set(...pivot)
    joint.zIndex = depth
    this.joints.get(parent)!.addChild(joint)
    this.joints.set(name, joint)
    return joint
  }

  edge(space: Container) {
    if (!this.grip || !this.tip) return
    return {
      grip: space.toLocal(this.grip.pivot, this.grip),
      tip: space.toLocal(this.tip.pivot, this.tip),
    }
  }

  // Near arm crosses in front of the helmet during the stroke.
  attachFace(part: Container, eyelids: boolean) {
    part.zIndex = eyelids ? 12 : 11
    this.spine.addChild(part)
  }

  followSpine(part: Container) {
    if (part.parent === this.spine) {
      part.x += ax
      part.y += ay
      return
    }
    const [x, y] = this.art.spine
    const dx = part.x + ax - x, dy = part.y + ay - y
    const c = Math.cos(this.spine.rotation), s = Math.sin(this.spine.rotation)
    part.position.set(this.spine.x - ax + dx*c - dy*s, this.spine.y - ay + dx*s + dy*c)
    part.rotation += this.spine.rotation
    if (!this.agile && (this.pose === 'cast' || this.pose === 'attack')) {
      const thrust = phase(this.progress, .55, .93) * (1 - phase(this.recovery, 0, .8))
      part.x += 13 * thrust
      part.angle += 8 * thrust
    }
  }

  followHip(part: Container) {
    part.x += this.spine.x - this.art.spine[0]
    part.y += this.spine.y - this.art.spine[1]
    part.rotation *= .66
  }

  setPose(pose: PetPose, q: number) {
    this.pose = pose
    this.progress = q
    this.recovery = 0
    this.draw()
  }

  returnToStance(q: number) {
    this.recovery = q
    this.draw()
  }

  tick(time: number) {
    this.time = time
    this.draw()
  }

  private draw() {
    const t = this.progress, r = this.recovery
    const action = this.pose === 'attack' || this.pose === 'cast'
    const cast = this.pose === 'cast'
    const energy = action ? 1 - phase(r, .07, .97) : 0
    const load = phase(t, 0, .31) * energy
    const drive = phase(t, .4, .84) * energy
    const swing = phase(t, cast ? .5 : .64, .99) * energy
    const rebound = Math.sin(Math.PI * phase(r, .01, .36))
    const brake = Math.sin(Math.PI * phase(r, .66, 1))
    const hit = this.pose === 'hit' ? Math.sin(Math.PI * Math.pow(t, .59)) : 0
    const faint = this.pose === 'faint' ? t : 0
    const breath = Math.sin(this.time * 2.7) * (1 - energy) * (1 - faint)
    const glide = cast ? 0 : Math.sin(Math.PI * phase(t, .31, .91)) * energy
    const retreat = cast ? 0 : Math.sin(Math.PI * phase(r, .1, .81))
    const crouch = load - drive + brake * .55 + glide * .3
    const dx = this.agile ? 15 * load - (cast ? 22 : 42) * drive + 16 * hit : -9 * load + 13 * drive - 7 * hit
    const dy = this.agile
      ? 27 * crouch + (cast ? 10 : 20) * drive + 7 * hit + 31 * faint + 3 * breath
      : 8 * crouch + 6 * drive + 7 * hit + 16 * faint + 2 * breath
    const [x,y] = this.art.spine
    this.spine.position.set(x + dx, y + dy)
    this.spine.angle = this.agile
      ? 8 * load - 23 * drive - 18 * glide - 5 * rebound + 14 * hit + 20 * faint + breath
      : -9 * load + 14 * drive + 4 * rebound - 10 * hit + 12 * faint + breath

    for (const [i, leg] of this.art.legs.entries()) {
      const lead = i === 0
      const [upper, lower, foot] = leg.bones.map(key => this.joints.get(key)!)
      const origin: XY = [leg.hip[0] + dx, leg.hip[1] + dy]
      upper.position.set(...origin)
      // Transfer support to the forward foot before the rear one slides in.
      const step = this.agile
        ? (lead ? glide : retreat)
        : cast ? (load - drive) * (lead ? 1 : i === 2 ? .78 : 0) : (lead ? glide : retreat)
      const reach = this.agile ? (lead ? -35 * (glide + drive) : 15 * retreat - 14 * drive)
        : (lead ? 12 : -10) * step
      const lift = this.agile ? 11 * step : (cast ? lead ? 48 : 28 : 11) * step
      const goal: XY = [leg.ankle[0] + reach, leg.ankle[1] - lift]
      const [a,b,c] = solveLeg(leg, origin, goal)
      upper.rotation = a
      lower.rotation = b
      foot.rotation = c + (lead ? .22 : -.33) * step
    }
    if (!this.agile) return
    // Local rotations are relative to the previous joint. Torso initiates the
    // strike, then upper arm, elbow and finally the grip pass through contact.
    const shoulder = this.joints.get('upperArm')!
    const elbow = this.joints.get('elbow')!
    const wrist = this.joints.get('wrist')!
    shoulder.angle = -54 * load + 108 * drive + 7 * rebound + 9 * hit
    elbow.angle = -48 * load + 35 * phase(t, .53, .92) * energy - 7 * hit
    // A waist-level cut turns in depth. Project the rigid edge about the
    // grip, with the viewing elevation giving the near edge a shallow arc.
    const rest = Math.atan2(this.grip!.pivot.y - this.tip!.pivot.y,
      this.grip!.pivot.x - this.tip!.pivot.x) * 180 / Math.PI
    const wind = load - swing
    const yaw = wind * 1.04
    const side = Math.sin(yaw)
    const projection = this.joints.get('edgePlane')!
    projection.scale.set(Math.hypot(Math.cos(yaw), side * .125), Math.hypot(.64 * side, 1))
    projection.skew.set(Math.atan(.64 * side), Math.atan2(-.18 * side, Math.cos(yaw)))
    this.joints.get('blade')!.angle = -rest
    const bladeAngle = -42 * load + (cast ? 7 : 1.5) * swing
      + 2 * rebound + 19 * hit
    wrist.angle = rest + bladeAngle + 1.9 * breath - shoulder.angle - elbow.angle - this.spine.angle
    this.joints.get('farArm')!.angle = 16 * load - 38 * drive + 15 * hit
    this.joints.get('farElbow')!.angle = -18 * load + 38 * drive + 10 * hit
  }
}
