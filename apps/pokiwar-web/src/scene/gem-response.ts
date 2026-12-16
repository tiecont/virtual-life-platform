import { Graphics, type Container } from 'pixi.js'
import type { Gem } from '../combat/wire'
import type { BlenderRig } from './blender-rig'
import { gems } from './paint'
import type { PetVisualSpec } from './pet-rig'

type Pulse = { gem: Gem, start: number, duration: number, gain: number }
type JointMap = ReadonlyMap<string, number>
const clamp = (t: number) => Math.max(0, Math.min(1, t))
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const beats: Record<Gem, number> = { sword: 435, shield: 510, mana: 630, rage: 460, elemental: 590 }

// A quick intake and a longer exhale. Offset the distal joints without
// starting a second clip or borrowing time from a falling jewel.
export function pulse(t: number, delay = 0) {
  const q = (t - delay) / (1 - delay)
  return ease(q / .29) * (1 - ease((q - .29) / .71))
}

const tail = ['whip','tailBend','tailBow','tailCurl','tailMid','tailDrift','tailEnd','tailFin']
const near = ['nearArm','forearm','second']
const far = ['upperArm','blade']
const face = ['head','jaw','crest']

// The exported matrices are in a common plane. Apply each parent rotation
// about its current joint to the entire branch, including the attachments.
export function absorbPose(row: number[], joints: JointMap, gem: Gem, t: number, gain: number) {
  const turn = (branch: string[], degrees: number, delay = 0) => {
    const pivot = joints.get(branch[0])
    if (pivot === undefined) return
    const angle = degrees * Math.PI / 180 * pulse(t, delay) * gain
    if (!angle) return
    const c = Math.cos(angle), s = Math.sin(angle)
    const x = row[pivot+4], y = row[pivot+5]
    for (const name of branch) {
      const j = joints.get(name)
      if (j === undefined) continue
      for (let i = j; i <= j+4; i += 2) {
        const dx = row[i] - (i === j+4 ? x : 0)
        const dy = row[i+1] - (i === j+4 ? y : 0)
        row[i] += (c-1)*dx - s*dy
        row[i+1] += s*dx + (c-1)*dy
      }
    }
  }
  const shift = (dx: number, dy: number, planted = false) => {
    for (const [name, j] of joints) {
      // Keep every joint in a planted chain together during an upper-body reaction.
      if (name.endsWith('Pad') || name.endsWith('Hinge') || joints.has(name+'Pad')) continue
      if (planted && (name === 'backFoot' || name === 'talon')) continue
      row[j+4] += dx * gain * pulse(t)
      row[j+5] += dy * gain * pulse(t)
    }
  }
  if (joints.has('whip') && joints.has('jaw')) {
    const wings = (pitch: number) => {
      turn(['wing'], pitch)
      turn(['farWing'], -pitch * .82, .04)
      turn(['fan'], pitch * 1.15, .11)
      turn(['farFan'], -pitch, .15)
    }
    switch (gem) {
      case 'sword':
        shift(12, -4)
        turn(face, 9)
        if (joints.has('pawPad')) wings(-8)
        else {
          turn(['paw','pawFold','pawToes'], -19, .09)
          turn(['farClaw','farClawFold','farClawToes'], -11)
        }
        break
      case 'shield': wings(-16); shift(-7, 10); turn(face, 11, .06); break
      case 'mana':
        shift(0, -9)
        for (let i = 0; i < tail.length; i++)
          turn(tail.slice(i), i < 2 ? 7 : -3.8, .075*i)
        turn(face, -6)
        break
      case 'rage': wings(13); shift(4, -14); turn(face, -11); turn(['jaw'], 13, .08); break
      case 'elemental': wings(9); shift(-3, -9); turn(['crest'], -13, .13); turn(['tailEnd','tailFin'], 14, .18); break
    }
  } else if (joints.has('nearArm') && joints.has('blade')) {
    switch (gem) {
      case 'sword': shift(10, 12, true); turn(far, -13); turn(['blade'], -12, .09); turn(near, 10); turn(face, 6); break
      case 'shield': shift(-7, 6, true); turn(near, -21); turn(['forearm','second'], -13, .05); turn(far, 21); break
      case 'mana': shift(0, -8, true); turn(['plumes'], -13, .12); turn(near, 12, .07); turn(face, -8); break
      case 'rage': shift(9, 6, true); turn(near, 16); turn(far, -9); turn(face, 10); turn(['train'], 16, .1); break
      case 'elemental': shift(-5, -6, true); turn(['plumes'], -11); turn(['train'], 17, .13); turn(near, 13); turn(far, -17, .08); break
    }
  } else {
    turn(face, gem === 'shield' ? 8 : -6)
    turn(['tail'], 11, .14)
  }
}

export class GemResponse {
  readonly light = new Graphics()
  private active: Pulse[] = []
  private now = 0
  private mix = 1
  constructor() { this.light.blendMode = 'add' }

  clear() {
    this.active.length = 0
    this.light.clear()
  }

  start(gem: Gem, count: number, durationScale: number, now = performance.now()) {
    this.active.push({ gem, start: now, duration: beats[gem] * durationScale, gain: Math.min(1.2, 1 + .06*(count-3)) })
  }

  advance(now: number) {
    this.now = now
    if (!this.active.length) return
    this.light.clear()
    this.active = this.active.filter(p => now - p.start < p.duration)
    this.mix = 1 / Math.max(1, this.active.reduce((sum, p) => sum + pulse((now-p.start)/p.duration), 0))
  }

  pose(row: number[], joints: JointMap) {
    for (const p of this.active) absorbPose(row, joints, p.gem, (this.now-p.start)/p.duration, p.gain * this.mix)
  }

  paint(parent: Container, motion: BlenderRig | undefined, spec: PetVisualSpec, dir: number, visible: boolean) {
    parent.position.set(0,0)
    parent.angle = 0
    for (const p of this.active) {
      const q = clamp((this.now-p.start)/p.duration)
      const strength = pulse(q) * p.gain * this.mix
      if (!motion) {
        const lift = { sword: -3, shield: -4, mana: 5, rage: 2, elemental: 7 }[p.gem]
        parent.y -= lift * strength * (spec.rig_archetype === 'flyer' ? 1.35 : .75)
        parent.angle += dir * (p.gem === 'shield' ? -4 : p.gem === 'sword' ? 5 : -2) * strength
      }
      if (!visible || !strength) continue
      const g = this.light
      const hue = gems[p.gem].tone
      const at = (name: string, x = 0, y = -50) => motion?.joint(g, name) ?? { x: dir*x, y }
      const body = at('body')
      const point = (x: number, y: number, r: number, light: number) => {
        for (let i = 1; i <= 5; i++) g.circle(x, y, r*i/5).fill({color:hue,alpha:.115*light})
        g.circle(x,y,r*.1).fill({ color:0xffffff, alpha:.87*light })
      }
      const dragon = !!motion?.data.emitter
      const { x, y } = body
      const a = strength
      point(x,y,48,a*.48)
      if (p.gem === 'sword') {
        const edge = motion?.edge(g, dragon ? 'claw' : 'edge')
        const from = edge?.grip ?? body, to = edge?.tip ?? at('paw', 52, -69)
        const u = ease(q*1.55)
        g.moveTo(from.x,from.y).lineTo(to.x,to.y).stroke({color:hue,width:3,alpha:.63*a})
        point(from.x + (to.x-from.x)*u, from.y + (to.y-from.y)*u, 27, a)
        if (dragon) { const hand = at('farClaw'); point(hand.x,hand.y,18,a) }
      } else if (p.gem === 'shield') {
        for (let i = 0; i < 3; i++) {
          const r = 39+i*11+14*ease(q)
          const start = dir === 1 ? -1.18 : Math.PI-1.18
          g.arc(x,y,r,start,start+2.36).stroke({color:hue,width:3-i*.7,alpha:a*(.93-i*.21)})
        }
      } else if (p.gem === 'rage') {
        const head = at('head', 20,-85)
        point(head.x+dir*12,head.y-5,27,a)
        for (let i = -2; i <= 2; i++) {
          const px = x+i*21, py = y+48-q*117-i*9
          g.moveTo(px,py).lineTo(px+dir*3,py-23).stroke({color:hue,width:2,alpha:a*.78})
        }
      } else if (p.gem === 'mana') {
        const joints = dragon ? tail : ['plumes','nearArm','forearm','second']
        joints.forEach((joint, i) => {
          const tip = at(joint, -12*i, -34-i*9)
          point(tip.x,tip.y,21,.76*pulse(q, i*.55/joints.length)*this.mix)
        })
        for (let i=0; i<6; i++) {
          const b = q*1.9 + i*Math.PI/3, r = 81*(1-ease(q))
          point(x+r*Math.cos(b), y+r*Math.sin(b), 12, a*(1-ease((q-.38)/.41)))
        }
      } else if (dragon) {
        for (const [i, socket] of (['wingL','wingR','fanL','fanR'] as const).entries()) {
          const line = motion?.edge(g, socket)
          if (!line) continue
          const u = ease((q-i*.057)*1.9)
          const px = x + (line.tip.x-x)*u, py = y + (line.tip.y-y)*u
          point(px,py,25,a)
          g.poly([px,py-13,px+5,py,px,py+13,px-5,py]).fill({color:0xdaffff,alpha:a})
        }
      } else {
        for (let i=0; i<7; i++) {
          const b = i*2*Math.PI/7 + 3*q
          const px = x + 77*Math.cos(b), py = y + 44*Math.sin(b) + 28-63*q
          const dx = Math.sin(b)*11, dy = -Math.cos(b)*9
          g.moveTo(px-dx,py-dy).quadraticCurveTo(px+dy,py-dx,px+dx,py+dy)
            .quadraticCurveTo(px-dy*.35,py+dx*.35,px-dx,py-dy).fill({color:hue,alpha:a})
        }
      }
    }
  }
}
