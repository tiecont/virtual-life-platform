import path from 'node:path';

const MIME_TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
};

export const runtimeMimeType = (file) =>
  MIME_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
