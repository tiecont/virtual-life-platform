import { describe, expect, it } from 'vitest';
import { CUES, checkMotionSources, createPetLayerRig, motionFrame, validatePetLayerRig, type Performance } from '../src';

function data(): Performance {
  const hash = 'a'.repeat(64);
  const mesh = { vertices:[0,0,4,0,0,4], uv:[0,0,4,0,0,4], triangles:[0,1,2] };
  return {
    schema:'pokiwar-performance/v1', hashes:{body:hash,head:hash}, fps:30,
    pieces:[{...mesh,name:'torso',role:'body'},{...mesh,name:'face',role:'head'}],
    clips:Object.fromEntries(CUES.map((cue,i) => [cue,{
      kind:'body', title:cue, wind:0, release:1, contact:2, gap:170,
      frames:[0,1,2,0].map(f => [0,1,0,0,1,1,0,1,0,0,1,(i+1)*f,0]),
    }])) as Performance['clips'],
  };
}

const valid = (performance: Performance) => validatePetLayerRig({...createPetLayerRig('walker'),performance}).valid;

describe('Pet Studio Blender performance', () => {
  it('supports authored floor contact without changing legacy rigs', () => {
    expect(valid(data())).toBe(true);
    expect(valid({ ...data(), sole: 413 })).toBe(true);
    for (const sole of [-1, 513, NaN, Infinity]) expect(valid({ ...data(), sole })).toBe(false);
  });

  it('validates independent secondary and emission attachments', () => {
    for (const socket of ['offhand', 'emitter'] as const) {
      const motion = data();
      motion[socket] = {index:1,tip:[100,10],grip:[0,0]};
      expect(valid(motion)).toBe(true);
      motion[socket]!.index = 2;
      expect(valid(motion)).toBe(false);
      motion[socket]!.index = 0;
      motion[socket]!.tip[0] = NaN;
      expect(valid(motion)).toBe(false);
    }
  });

  it('samples subframes and holds boundary poses', () => {
    const motion = data();
    expect(valid(motion)).toBe(true);
    const clip = motion.clips.idle;
    expect(motionFrame(clip, -1)).toEqual(clip.frames[0]);
    expect(motionFrame(clip, 1.25)[11]).toBe(1.25);
    expect(motionFrame(clip, 42)).toEqual(clip.frames[3]);
  });
  it('requires matching source bytes for each tracked layer', () => {
    const motion = data();
    expect(() => checkMotionSources(motion,motion.hashes)).not.toThrow();
    expect(() => checkMotionSources(motion,{...motion.hashes,body:'b'.repeat(64)})).toThrow(/body/);
    expect(() => checkMotionSources(motion,{body:motion.hashes.body})).toThrow(/head/);
  });
  it('rejects duplicate choreography, missing tracks and impossible cue markers', () => {
    const motion = data();
    motion.clips.card_cast = motion.clips.rage_skill;
    expect(valid(motion)).toBe(false);
    const broken = data();
    broken.clips.sword_strike.release = 3;
    expect(valid(broken)).toBe(false);
    const missing = data();
    Reflect.deleteProperty(missing.clips,'guard_buff');
    expect(valid(missing)).toBe(false);
  });
  it('rejects nonfinite transforms, invalid triangles and unbound sockets', () => {
    const motion = data();
    motion.clips.idle.frames[0][3] = NaN;
    expect(valid(motion)).toBe(false);
    const bad = data();
    bad.pieces[0].triangles[0] = 3;
    expect(valid(bad)).toBe(false);
    expect(valid({...data(),edge:{index:3,tip:[0,0],grip:[0,0]}})).toBe(false);
  });
});
