import { gridDimensions, type FlatBackground, type RigGrid } from './flow-prompts';
import { RIG_SIZE } from './schema';

interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface MatteOptions {
  background: FlatBackground;
  tolerance: number;
  feather?: boolean;
}

// Only key pixels connected to the frame edge. Enclosed highlights of the
// same color, and transparent sources imported with keying off, keep their alpha.
export function keyFlatBackground(pixels: Pixels, options: MatteOptions): Pixels {
  const { width, height, data } = pixels;
  const background = options.background === 'green' ? [0, 255, 0] : [255, 255, 255];
  const tolerance = Math.min(120, Math.max(0, options.tolerance));
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(visited.length);
  let queued = 0;
  const distance = (offset: number) => Math.max(
    Math.abs(data[offset] - background[0]), Math.abs(data[offset + 1] - background[1]), Math.abs(data[offset + 2] - background[2]),
  );
  function enqueue(pixel: number) {
    const offset = pixel * 4;
    if (visited[pixel] || (data[offset + 3] > 0 && distance(offset) > tolerance)) return;
    visited[pixel] = 1;
    queue[queued++] = pixel;
  }
  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  for (let cursor = 0; cursor < queued; cursor++) {
    const pixel = queue[cursor];
    const x = pixel % width;
    if (x > 0) enqueue(pixel - 1);
    if (x + 1 < width) enqueue(pixel + 1);
    if (pixel >= width) enqueue(pixel - width);
    if (pixel + width < visited.length) enqueue(pixel + width);
  }

  const result = new Uint8ClampedArray(data);
  for (let pixel = 0; pixel < visited.length; pixel++) {
    const offset = pixel * 4;
    if (visited[pixel]) {
      result.fill(0, offset, offset + 4);
      continue;
    }
    if (!options.feather || result[offset + 3] === 0) continue;
    const x = pixel % width;
    const touchesBackground = (x > 0 && visited[pixel - 1]) || (x + 1 < width && visited[pixel + 1]) ||
      (pixel >= width && visited[pixel - width]) || visited[pixel + width];
    const alpha = Math.min(1, Math.max(0.15, (distance(offset) - tolerance) / 36));
    if (touchesBackground && alpha < 1) {
      result[offset + 3] *= alpha;
      for (let color = 0; color < 3; color++) {
        result[offset + color] = (data[offset + color] - (1 - alpha) * background[color]) / alpha;
      }
    }
  }
  return { width, height, data: result };
}

export function quickLocalDecomposePixels(pixels: Pixels): Record<'head' | 'body', Pixels> {
  const { width, height, data } = pixels;
  const widths = Array<number>(height).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[4 * (y * width + x) + 3] > 32) widths[y]++;
    }
  }
  const top = widths.findIndex(Boolean);
  let bottom = height - 1;
  while (bottom >= 0 && widths[bottom] === 0) bottom--;
  if (top < 0 || bottom - top < 4) throw new Error('Ảnh cần có thân Pet nhìn thấy để tách nhanh.');
  const heightOfPet = bottom - top + 1;
  const center = top + heightOfPet * 0.45;
  let seam = Math.round(center);
  let bestScore = Infinity;
  for (let row = Math.ceil(top + heightOfPet * 0.31); row <= top + heightOfPet * 0.58; row++) {
    const score = widths[row] + Math.abs(row - center) * 0.20;
    if (widths[row] > 0 && score < bestScore) {
      bestScore = score;
      seam = row;
    }
  }
  const split = seam * width * 4;
  const head = new Uint8ClampedArray(data.length);
  const body = new Uint8ClampedArray(data.length);
  head.set(data.subarray(0, split));
  body.set(data.subarray(split), split);
  return { head: { width, height, data: head }, body: { width, height, data: body } };
}

export function gridTileRects(width: number, height: number, grid: RigGrid) {
  const [cols, rows] = gridDimensions(grid);
  return Array.from({ length: cols * rows }, (_, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = Math.round(col * width / cols);
    const y = Math.round(row * height / rows);
    return {
      x, y,
      width: Math.round((col + 1) * width / cols) - x,
      height: Math.round((row + 1) * height / rows) - y,
    };
  });
}

function createRigCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RIG_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Trình duyệt không mở được Canvas 2D.');
  return { canvas, context };
}

function tilePixels(bitmap: ImageBitmap, tile = { x: 0, y: 0, width: bitmap.width, height: bitmap.height }): ImageData {
  const { context } = createRigCanvas();
  const scale = RIG_SIZE / Math.max(tile.width, tile.height);
  const width = Math.round(tile.width * scale);
  const height = Math.round(tile.height * scale);
  context.drawImage(bitmap, tile.x, tile.y, tile.width, tile.height, (RIG_SIZE - width) / 2, (RIG_SIZE - height) / 2, width, height);
  return context.getImageData(0, 0, RIG_SIZE, RIG_SIZE);
}

function encodePng(pixels: Pixels): string {
  const { canvas, context } = createRigCanvas();
  const image = context.createImageData(pixels.width, pixels.height);
  image.data.set(pixels.data);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

async function decode<T>(file: Blob, use: (bitmap: ImageBitmap) => T): Promise<T> {
  if (!/^image\/(png|webp|jpeg)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
    throw new Error('Chọn ảnh PNG, WebP hoặc JPEG tối đa 15 MiB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.min(bitmap.width, bitmap.height) < 16 || Math.max(bitmap.width, bitmap.height) > 8192) {
      throw new Error('Kích thước ảnh phải nằm trong khoảng 16–8192 px.');
    }
    return use(bitmap);
  } finally {
    bitmap.close();
  }
}

export async function importRigPart(file: Blob, matte?: MatteOptions): Promise<string> {
  return decode(file, (bitmap) => {
    const image = tilePixels(bitmap);
    return encodePng(matte ? keyFlatBackground(image, matte) : image);
  });
}

export async function importRigGrid(file: Blob, grid: RigGrid, count: number, matte?: MatteOptions): Promise<string[]> {
  return decode(file, (bitmap) => gridTileRects(bitmap.width, bitmap.height, grid).slice(0, count).map((tile) => {
    const image = tilePixels(bitmap, tile);
    return encodePng(matte ? keyFlatBackground(image, matte) : image);
  }));
}

export async function quickLocalDecompose(file: Blob, matte?: MatteOptions): Promise<Record<'head' | 'body', string>> {
  return decode(file, (bitmap) => {
    const image = tilePixels(bitmap);
    const { head, body } = quickLocalDecomposePixels(matte ? keyFlatBackground(image, matte) : image);
    return { head: encodePng(head), body: encodePng(body) };
  });
}
