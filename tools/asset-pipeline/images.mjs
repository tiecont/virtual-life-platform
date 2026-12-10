import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';

const run = promisify(execFile);
export const spriteSizes = [128, 200, 512];

export const optimizedImageExtension = (ext) => ext === '.png' || ext === '.webp';

export const encodeWebp = (input) =>
  sharp(input).webp({ quality: 88, alphaQuality: 100, effort: 5 }).toBuffer();

export async function writeImageVariants(input, outputStem, size) {
  if (!spriteSizes.includes(size)) throw new Error('Image size must be 128, 200 or 512 pixels');
  const png = await sharp(input).autoOrient().ensureAlpha()
    .resize({ width: size, height: size, fit: 'inside' }).png().toBuffer();
  const webp = await encodeWebp(png);
  const files = [outputStem + '.png', outputStem + '.webp'];
  await mkdir(path.dirname(outputStem), { recursive: true });
  await Promise.all([writeFile(files[0], png), writeFile(files[1], webp)]);
  return files;
}

export async function withImageSource(source, removeBg, processImage, warn = console.warn) {
  if (!removeBg) return processImage(source);
  const scratch = await mkdtemp(path.join(tmpdir(), 'pokiwar-rembg-'));
  try {
    const cutout = path.join(scratch, 'matte.png');
    try {
      await run('rembg', ['i', '-m', 'birefnet-general', '-a', source, cutout]);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      warn('rembg CLI unavailable. Install locally with pip install "rembg[gpu,cli]". Using the existing image alpha.');
      return await processImage(source);
    }
    return await processImage(cutout);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
