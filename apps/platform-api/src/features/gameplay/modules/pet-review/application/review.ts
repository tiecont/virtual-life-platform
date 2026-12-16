import type { PoolClient } from 'pg';
import { z } from 'zod';
import { DomainError } from '../../../../../shared/common/errors';
import type { ImageKey, ReviewStatus } from '../infrastructure/media';

export const hashSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const reviewCommand = z
  .strictObject({
    items: z
      .array(z.strictObject({ sha256: hashSchema, revision: z.number().int().positive() }))
      .min(1)
      .max(3),
    status: z.enum(['pending', 'approved', 'revise']),
    note: z.string().trim().max(1000).default(''),
  })
  .refine((c) => c.items.length === 1 || (c.status === 'approved' && c.items.length === 3))
  .refine((c) => c.status !== 'revise' || c.note.length > 0);
type Command = z.output<typeof reviewCommand>;
export type StoredImage = ImageKey & { status: ReviewStatus; revision: number; r2_key: string; note: string };
type Tx = Pick<PoolClient, 'query'>;
function conflict(): never {
  throw new DomainError('INVALID_REQUEST', 409, 'Ảnh đã thay đổi. Tải lại trước khi duyệt.');
}
export async function listReviews(tx: Tx) {
  const { rows } =
    await tx.query(`SELECT sha256,batch,pet,form,title,rank,width,height,status,note,revision,updated_at,
    source->>'provider' AS provider,source->>'model' AS model,r2_key
    FROM pet_review_images ORDER BY batch DESC,pet,form`);
  return { rows };
}
export async function currentImages(tx: Tx, cmd: Command, lock = false) {
  const { rows } = await tx.query<StoredImage>(
    `SELECT sha256,batch,pet,form,status,note,revision,r2_key FROM pet_review_images
    WHERE sha256=ANY($1::text[]) ORDER BY form${lock ? ' FOR UPDATE' : ''}`,
    [cmd.items.map((x) => x.sha256)],
  );
  if (
    rows.length !== cmd.items.length ||
    rows.some(
      (r) =>
        r.batch !== rows[0].batch ||
        r.pet !== rows[0].pet ||
        !cmd.items.some((i) => i.sha256 === r.sha256 && i.revision === r.revision),
    )
  )
    conflict();
  if (rows[0].batch.endsWith('-cu') || (rows.length === 3 && rows.some((r) => r.status === 'revise')))
    conflict();
  return rows;
}
export async function decide(tx: Tx, actor: string, cmd: Command, keys: Map<string, string>) {
  const images = await currentImages(tx, cmd, true);
  for (const r of images) {
    const key = keys.get(r.sha256);
    if (!key) conflict();
    if (r.status === cmd.status && (r.note === cmd.note || cmd.items.length > 1)) continue;
    const saved = await tx.query(
      `WITH changed AS (
      UPDATE pet_review_images SET status=$2,note=$3,r2_key=$4,revision=revision+1,updated_at=now()
      WHERE sha256=$1 AND revision=$5 RETURNING sha256,revision,status,note,r2_key)
      INSERT INTO pet_review_history(sha256,revision,status,note,r2_key,actor)
      SELECT sha256,revision,status,note,r2_key,$6 FROM changed`,
      [r.sha256, cmd.status, cmd.note, key, r.revision, actor],
    );
    if (saved.rowCount !== 1) conflict();
  }
  return { saved: images.length };
}
