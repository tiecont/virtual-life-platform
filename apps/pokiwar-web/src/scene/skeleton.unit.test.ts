import { Container, Texture } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { jointArt } from './joint-art'
import { JointRig } from './skeleton'

function mount(stance: 'duelist' | 'quadruped') {
  const art = [...jointArt.values()].find(entry => entry.stance === stance)!
  const rig = new JointRig(art, Texture.WHITE)
  const stage = new Container()
  stage.addChild(rig.root)
  const at = (name: string) => {
    const bone = rig.joints.get(name)!
    return stage.toLocal(bone.pivot, bone)
  }
  return { rig, stage, at }
}

describe('articulated combat', () => {
  it('binds every piece inside the source texture and only matches known art', () => {
    expect(jointArt.get('unknown')).toBeUndefined()
    for (const [digest, art] of jointArt) {
      expect(digest).toMatch(/^[a-f0-9]{64}$/)
      const names = new Set(['root', 'spine'])
      for (const bone of art.bones) {
        expect(names.has(bone.name)).toBe(false)
        if (bone.parent === 'edgePlane') names.add('edgePlane')
        expect(names.has(bone.parent)).toBe(true)
        names.add(bone.name)
        const uv = bone.uv ?? bone.contour
        expect(uv.length).toBe(bone.contour.length)
        expect(uv.length % 2).toBe(0)
        expect(uv.every(p => p >= 0 && p <= 512)).toBe(true)
      }
    }
  })

  it('plants both feet through anticipation and glides low on a bent leg', () => {
    const { rig, at } = mount('duelist')
    const feet = rig.art.legs.map(leg => at(leg.bones[2]))
    const knee = rig.joints.get('frontKnee')!
    const standing = knee.angle
    rig.setPose('attack', .3)
    rig.art.legs.forEach((leg, i) => {
      const foot = at(leg.bones[2])
      expect(foot.x).toBeCloseTo(feet[i].x)
      expect(foot.y).toBeCloseTo(feet[i].y)
    })
    expect(Math.abs(knee.angle - standing)).toBeGreaterThan(10)
    rig.setPose('attack', .63)
    expect(at('rearFoot').y).toBeCloseTo(feet[1].y)
    expect(at('frontFoot').y).toBeLessThan(feet[0].y)
    expect(at('frontFoot').y).toBeGreaterThan(feet[0].y - 14)
  })

  it('projects a level cut from the wrist on both sides and restores the guard', () => {
    const { rig, stage, at } = mount('duelist')
    for (const dir of [1, -1]) {
      rig.root.scale.x = dir
      rig.setPose('idle', 0)
      const initial = rig.edge(stage)!
      const length = Math.hypot(initial.tip.x - initial.grip.x, initial.tip.y - initial.grip.y)
      for (let i = 0; i <= 80; i++) {
        if (i <= 40) rig.setPose('attack', i / 40)
        else rig.returnToStance((i - 40) / 40)
        const { tip, grip } = rig.edge(stage)!
        expect(grip.x).toBeCloseTo(at('wrist').x)
        expect(grip.y).toBeCloseTo(at('wrist').y)
        const span = Math.hypot(tip.x - grip.x, tip.y - grip.y)
        expect(span).toBeLessThanOrEqual(length + .01)
        if (i >= 12 && i <= 40) {
          expect(Math.abs(tip.y - grip.y)).toBeLessThan(length * .15)
          expect(span).toBeGreaterThan(length * .49)
        }
        if (i === 12) {
          expect(span).toBeLessThan(length * .6)
          expect((grip.x - initial.grip.x) * dir).toBeGreaterThan(105)
        }
        if (i === 40) {
          expect(dir * (grip.x - tip.x)).toBeGreaterThan(length * .95)
          expect(span).toBeCloseTo(length)
        }
      }
      expect(at('tip').y).toBeCloseTo(initial.tip.y)
    }
  })

  it('raises the forefoot before a stomp while the back foot bears weight', () => {
    const { rig, stage, at } = mount('quadruped')
    expect(rig.edge(stage)).toBeUndefined()
    const front = at('frontFoot'), rear = at('rearFoot')
    rig.setPose('cast', .31)
    expect(at('frontFoot').y).toBeLessThan(front.y - 35)
    expect(at('rearFoot').y).toBeCloseTo(rear.y)
    rig.setPose('cast', .87)
    expect(at('frontFoot').y).toBeCloseTo(front.y)
  })
})
