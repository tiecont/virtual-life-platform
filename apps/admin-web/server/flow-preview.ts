import sharp from 'sharp';
import { readFlowImage } from './flow-library';

// Operator-only previews. Originals are still checked for integrity by readFlowImage
// on every request. Cache only the small derived WebP by verified content digest.
const previews = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
const MAX_BYTES = 12 * 1024 * 1024;
let retained = 0;

export async function readFlowPreview(root: string, id: string) {
  const image = await readFlowImage(root, id);
  if (!image) return;
  const cached = previews.get(id);
  if (cached) {
    previews.delete(id);
    previews.set(id, cached);
    return { bytes: cached, contentType: 'image/webp' };
  }
  const inflight = pending.get(id);
  if (inflight) return { bytes: await inflight, contentType: 'image/webp' };
  const conversion = sharp(image.bytes, { limitInputPixels: 48_000_000 })
    .rotate()
    .resize({
      width: 520,
      height: 392,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 82, effort: 2 })
    .toBuffer()
    .then((bytes) => {
      previews.set(id, bytes);
      retained += bytes.byteLength;
      for (const [key, value] of previews) {
        if (retained <= MAX_BYTES) break;
        retained -= value.byteLength;
        previews.delete(key);
      }
      return bytes;
    })
    .finally(() => pending.delete(id));
  pending.set(id, conversion);
  return { bytes: await conversion, contentType: 'image/webp' };
}
