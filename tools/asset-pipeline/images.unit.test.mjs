import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { writeImageVariants } from './images.mjs';
import { packPixiAtlas } from './pack-atlas.mjs';

async function scratch(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pokiwar-image-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('Sharp encodes a smaller WebP with the same alpha and aspect ratio as PNG', async (t) => {
  const dir = await scratch(t);
  const pixels = Buffer.alloc(512 * 256 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = (i * 7) % 253;
    pixels[i + 1] = (i * 5) % 251;
    pixels[i + 2] = (i * 3) % 241;
    pixels[i + 3] = (i / 4) % 255;
  }
  const input = await sharp(pixels, { raw: { width: 512, height: 256, channels: 4 } }).png().toBuffer();
  const [png, webp] = await writeImageVariants(input, path.join(dir, 'jewel'), 200);
  assert.ok((await readFile(webp)).length < (await readFile(png)).length);
  const pngAlpha = await sharp(png).extractChannel('alpha').raw().toBuffer();
  const webpAlpha = await sharp(webp).extractChannel('alpha').raw().toBuffer();
  assert.deepEqual(webpAlpha, pngAlpha);
  const { format, width, height, hasAlpha } = await sharp(webp).metadata();
  assert.deepEqual({ format, width, height, hasAlpha }, { format: 'webp', width: 200, height: 100, hasAlpha: true });
});

test('Pixi Atlas emits matching PNG and WebP frames and valid texture bounds', async (t) => {
  const dir = await scratch(t);
  const pngs = ['jewel.png', 'pet.png'].map((name) => path.join(dir, name));
  await Promise.all(pngs.map((file, i) => sharp({
    create: { width: 8 + i, height: 6, channels: 4, background: '#54C68780' },
  }).png().toFile(file)));
  const files = await packPixiAtlas({ sources: pngs, outputStem: path.join(dir, 'battle') });
  assert.deepEqual(files.map((file) => path.basename(file)).sort(),
    ['battle.json', 'battle.png', 'battle.webp', 'battle.webp.json']);
  const png = JSON.parse(await readFile(path.join(dir, 'battle.json'), 'utf8'));
  const webp = JSON.parse(await readFile(path.join(dir, 'battle.webp.json'), 'utf8'));
  assert.equal(png.meta.image, 'battle.png');
  assert.equal(webp.meta.image, 'battle.webp');
  assert.deepEqual(png.frames, webp.frames);
  assert.deepEqual(Object.keys(png.frames).sort(), ['jewel.png', 'pet.png']);
  for (const atlas of [png, webp]) {
    const texture = path.join(dir, atlas.meta.image);
    const { width, height, hasAlpha } = await sharp(texture).metadata();
    assert.deepEqual(atlas.meta.size, { w: width, h: height });
    assert.equal(hasAlpha, true);
    for (const [i, name] of ['jewel.png', 'pet.png'].entries()) {
      const { x, y, w, h } = atlas.frames[name].frame;
      assert.deepEqual([w, h], [8 + i, 6]);
      assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height);
      const alpha = await sharp(texture).extract({ left: x, top: y, width: w, height: h }).extractChannel('alpha').raw().toBuffer();
      assert.ok(alpha.every((value) => value === 128));
    }
  }
});

test('Optional rembg hook reports install help and uses the input when the CLI is absent', () => {
  const result = execFileSync(process.execPath, ['--input-type=module', '-e', [
    'import { withImageSource } from "./tools/asset-pipeline/images.mjs";',
    'const result = await withImageSource("input.png", true, (value) => value, console.log);',
    'console.log(result);',
  ].join('\n')], { env: { ...process.env, PATH: '' }, encoding: 'utf8' });
  assert.match(result, /pip install "rembg\[gpu,cli\]"/);
  assert.match(result, /input\.png\n$/);
});
