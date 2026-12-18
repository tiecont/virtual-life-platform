import { createHash } from 'node:crypto';
import { readReviewObject, putReviewObject } from '../../asset-releases/infrastructure/r2';

const folders = { pending: 'chua-duyet', approved: 'da-duyet', revise: 'can-sua', rejected: 'da-bo' };
export type ReviewStatus = keyof typeof folders;
export type ImageKey = { batch: string; pet: string; form: number; sha256: string };
export function reviewKey(row: ImageKey, status: ReviewStatus, extension: string) {
  if (
    !/^[a-z0-9-]{1,40}$/.test(row.batch) ||
    !/^[a-z0-9-]{1,48}$/.test(row.pet) ||
    ![1, 2, 3].includes(row.form) ||
    !/^[a-f0-9]{64}$/.test(row.sha256) ||
    !/^(png|jpg|webp)$/.test(extension)
  )
    throw Error('Invalid review image');
  return [
    'intake',
    'pet-review',
    folders[status],
    row.batch,
    row.pet,
    'D' + row.form,
    row.sha256 + '.' + extension,
  ].join('/');
}
export function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}
export async function readOriginal(key: string, hash: string) {
  if (!key.startsWith('intake/pet-review/') || !key.includes('/' + hash + '.'))
    throw Error('Invalid review key');
  const bytes = await readReviewObject(key);
  if (digest(bytes) !== hash) throw Error('Invalid review digest');
  return bytes;
}
export async function storeOriginal(row: ImageKey, status: ReviewStatus, extension: string, bytes: Buffer) {
  const key = reviewKey(row, status, extension);
  if (digest(bytes) !== row.sha256) throw Error('Invalid input digest');
  await putReviewObject(key, bytes, extension === 'jpg' ? 'image/jpeg' : 'image/' + extension);
  await readOriginal(key, row.sha256);
  return key;
}
