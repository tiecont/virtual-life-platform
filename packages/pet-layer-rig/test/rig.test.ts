import { describe, expect, it } from 'vitest';
import {
  createPetLayerRig, createPetRigPhysics, flowLayerPrompts, gridTileRects, keyFlatBackground, layerMotion,
  PET_POSES, quickLocalDecomposePixels, RIG_ROLES, stepPetRigPhysics, validatePetLayerRig,
} from '../src';

describe('Pet layer rig', () => {
  it('validates both presets and rejects invalid names, duplicate anatomy and missing body', () => {
    const flyer = createPetLayerRig('flyer');
    const walker = createPetLayerRig('walker');
    expect(flyer.layers.map((layer) => layer.role)).toEqual(RIG_ROLES);
    expect(walker.layers).toHaveLength(6);
    expect(validatePetLayerRig(flyer)).toMatchObject({ valid: true });
    expect(validatePetLayerRig(walker)).toMatchObject({ valid: true });
    const [layer, ...rest] = walker.layers;
    expect(validatePetLayerRig({ ...walker, width: Infinity, layers: [
      { ...layer, file: '../body.png', pivot: { x: -1, y: 0 } }, layer,
      ...rest.filter(({ role }) => role !== 'body'),
    ] })).toMatchObject({ valid: false, errors: expect.arrayContaining([
      'Invalid rig dimensions', 'Visible layer required: body', 'layers[1]: duplicate role back_aura',
    ]) });
  });

  it('keeps all transform components finite over five poses and delivers pose-specific motion', () => {
    const rig = createPetLayerRig('flyer');
    let state = createPetRigPhysics();
    const lift: number[] = [];
    for (const pose of PET_POSES) {
      for (let frame = 0; frame < 300; frame++) {
        const dt = frame % 50 === 0 ? 1 : frame % 73 === 0 ? NaN : 1 / 60;
        state = stepPetRigPhysics(dt, state, pose, frame === 0 ? { sway: 50 } : {});
        for (const layer of rig.layers) {
          const transform = layerMotion(state, layer);
          expect(Object.values(transform).every((value) => typeof value === 'boolean' || Number.isFinite(value))).toBe(true);
        }
      }
      lift.push(state.lift.position);
    }
    expect(lift[2]).toBeLessThan(-0.6);
    expect(lift[4]).toBeGreaterThan(0.9);
    const head = rig.layers.find(({ role }) => role === 'head')!;
    expect(layerMotion(state, head).rotation).toBeLessThan(0);
  });

  it('closes eyes during hit, faint, and periodic blink windows while differentiating secondary phase lag', () => {
    const rig = createPetLayerRig('flyer');
    const eyes = rig.layers.find(({ role }) => role === 'eyes_closed')!;
    const body = rig.layers.find(({ role }) => role === 'body')!;
    const head = rig.layers.find(({ role }) => role === 'head')!;
    const frontFx = rig.layers.find(({ role }) => role === 'front_fx')!;
    const base = createPetRigPhysics();

    expect(layerMotion({ ...base, time: 1.0, pose: 'idle' }, eyes).visible).toBe(false);
    expect(layerMotion({ ...base, time: 3.7, pose: 'idle' }, eyes).visible).toBe(true);
    expect(layerMotion({ ...base, time: 1.0, pose: 'hit' }, eyes).visible).toBe(true);
    expect(layerMotion({ ...base, time: 1.0, pose: 'faint' }, eyes).visible).toBe(true);

    const idleFrame = { ...base, time: 1.25, pose: 'idle' as const };
    expect(layerMotion(idleFrame, head).y - head.offset.y).not.toBeCloseTo(
      (layerMotion(idleFrame, body).y - body.offset.y) * (head.physicsWeight / body.physicsWeight),
      5,
    );
    expect(layerMotion(idleFrame, frontFx).rotation).not.toBe(0);
  });

  it('writes Flow instructions in row-major order with distinct anatomical parts', () => {
    const pet = { name: 'Hỏa Sư', element: 'fire', archetype: 'flyer' as const, description: 'Approved Battle Pet' };
    const singles = flowLayerPrompts(pet, 'green', 'single');
    const grids = flowLayerPrompts(pet, 'white', '2x3');
    expect(singles).toHaveLength(8);
    expect(singles[0].prompt).toMatch(/Nano Banana 3[\s\S]+#00FF00/);
    expect(singles[0].prompt).toContain('Single-Hop');
    expect(singles[2].prompt).toContain('anatomical left wing');
    expect(grids).toHaveLength(2);
    expect(grids[0].prompt).toMatch(/#FFFFFF[\s\S]+2×3[\s\S]+Tile 1:[\s\S]+Tile 6:/);
    expect(grids.flatMap(({ roles }) => roles)).toEqual(RIG_ROLES);
    expect(grids[1].prompt).toContain('Tile 3: background only');
    const wingless = flowLayerPrompts(pet, 'white', '2x3', false);
    expect(wingless.flatMap(({ roles }) => roles)).toEqual(createPetLayerRig('walker').layers.map(({ role }) => role));
    expect(wingless[0].prompt).toContain('Silhouette: flyer.');
    expect(wingless[0].prompt).toContain('NO WINGS');
  });

  it('keys only edge-connected white and keeps enclosed highlights', () => {
    const data = new Uint8ClampedArray(5 * 5 * 4).fill(255);
    for (const row of [1, 2, 3]) {
      for (const col of [1, 2, 3]) {
        if (row !== 2 || col !== 2) data.set([220, 20, 60, 255], 4 * (5 * row + col));
      }
    }
    const keyed = keyFlatBackground({ width: 5, height: 5, data }, { background: 'white', tolerance: 20, feather: true });
    expect(keyed.data[3]).toBe(0);
    expect(keyed.data[4 * 12 + 3]).toBe(255);
    expect(data[3]).toBe(255);
  });

  it('covers every pixel with grid tiles and preserves the source when the quick parts are composited', () => {
    const rects = gridTileRects(101, 151, '2x3');
    expect(rects).toHaveLength(6);
    const last = rects.at(-1)!;
    expect(last.x + last.width).toBe(101);
    expect(last.y + last.height).toBe(151);
    const data = new Uint8ClampedArray(10 * 10 * 4).fill(0);
    for (let y = 1; y < 9; y++) data.set([20, 30, 40, 255], 4 * (y * 10 + 5));
    const { body, head } = quickLocalDecomposePixels({ width: 10, height: 10, data });
    expect(head.data.some((byte) => byte > 0)).toBe(true);
    expect(body.data.some((byte) => byte > 0)).toBe(true);
    expect(body.data.map((byte, i) => byte + head.data[i])).toEqual(data);
  });
});
