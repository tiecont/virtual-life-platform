import { describe, expect, it } from 'vitest'
import { seedCadence as attackCadence } from '../../../../tools/asset-pipeline/seed-cadence'
import { glide } from './attack-cadence'
import { absorbPose } from './gem-response'
import { blendPose, samplePose } from './blender-rig'
import type { PetVisualSpec } from './pet-rig'

describe('absorption on articulated branches', () => {
  for (const [label, names] of [
    ['paired', ['body','head','plumes','train','nearArm','upperArm','blade','forearm','second','talon','talonHinge','talonPad']],
    ['winged', ['body','head','jaw','crest','whip','tailBend','tailFin','paw','pawHinge','pawPad','wing','farWing','fan']],
  ] as const) {
    it(label + ' has five distinct reactions that resolve to the active pose', () => {
      const rest = [0,...names.flatMap((_,i) => [1,0,0,1,i*10,i*5])]
      const joints = new Map<string,number>(names.map((name,i) => [name,i*6+1]))
      const poses = new Set<string>()
      for (const gem of ['sword','shield','mana','rage','elemental'] as const) {
        const row = rest.slice()
        absorbPose(row,joints,gem,.35,1)
        expect(row).not.toEqual(rest)
        poses.add(JSON.stringify(row))
        for (const [name, i] of joints) {
          if (name.endsWith('Hinge') || name.endsWith('Pad') || joints.has(name+'Pad'))
            expect(row.slice(i, i+6)).toEqual(rest.slice(i, i+6))
        }
        for (const j of joints.values()) {
          expect(row[j]*row[j+3]-row[j+1]*row[j+2]).toBeCloseTo(1,7)
        }
        const end = rest.slice()
        absorbPose(end,joints,gem,1,1)
        expect(end).toEqual(rest)
      }
      expect(poses.size).toBe(5)
    })
  }
})

describe('motion continuity and rhythm', () => {
  it('fully overwrites reusable pose buffers at the loop seam and on exact frames', () => {
    const frames = [[0, 1, 0, 0, 1, 0, 4], [1, 1, 0, 0, 1, 6, 0], [0, 1, 0, 0, 1, 0, 4]]
    const original = structuredClone(frames)
    const out = new Array(20).fill(99)
    expect(samplePose(frames, .5, true, out)).toBe(out)
    expect(out).toEqual([.5, 1, 0, 0, 1, 3, 2])
    out.fill(-1)
    expect(samplePose(frames, 1, false, out)).toEqual(original[1])
    out.fill(-1)
    expect(frames).toEqual(original)
  })

  it('interpolates opposite orientations without losing the limb, while leaving source frames intact', () => {
    const idle = [0,1,0,0,1,0,0], opposite = [0,-1,0,0,-1,12,0]
    const pose = samplePose([idle,opposite],1,false)
    blendPose(pose,idle,.5)
    expect(pose[1]*pose[4]-pose[2]*pose[3]).toBeCloseTo(1)
    expect(pose[5]).toBe(6)
    expect(opposite[5]).toBe(12)
    expect(glide(0,.87)).toBe(0)
    expect(glide(.87,.87)).toBe(1)
  })
  it('separates the quick cut, dive, sustained breath and wing charge', () => {
    const rig: PetVisualSpec = { id:'fixture', rank:'S', form:2, element:'water', speed:106, rig_archetype:'flyer' }
    const dive = attackCadence(rig, 'sword_strike', false, true)
    const breath = attackCadence(rig, 'elemental_cast', false, true)
    const charged = attackCadence(rig, 'rage_skill', false, true)
    expect(dive.release).toBeLessThan(breath.release)
    expect(dive.focus).toBeLessThan(breath.focus)
    expect(charged.load).toBeGreaterThan(breath.load)
    expect(charged.settle).toBeGreaterThan(dive.settle)
    expect(attackCadence(rig, 'sword_strike', true, false).focus).toBeLessThan(dive.focus)
  })
  it('lets a heavy earth walker load and settle longer with a distinct release', () => {
    const spec: PetVisualSpec = { id:'fixture', rank:'S', form:2, element:'earth',speed:100,rig_archetype:'walker' }
    const heavy = attackCadence(spec,'sword_strike',false,false)
    const agile = attackCadence({...spec,element:'wood',speed:109},'sword_strike',true,false)
    const wing = attackCadence({...spec,element:'water',rig_archetype:'flyer'},'rage_skill',false,true)
    expect(heavy.load).toBeGreaterThan(heavy.release)
    expect(heavy.recover).toBeGreaterThan(agile.recover)
    expect(wing.release).toBeGreaterThan(agile.release)
    expect(wing).not.toHaveProperty('link')
    expect(attackCadence({...spec,speed:120},'sword_strike',false,false).load).toBeLessThan(heavy.load)
  })
})
