// Local database integration test. Temporary tables shadow the real review library.
import { Pool } from 'pg';
import assert from 'node:assert/strict';
import {
  decide,
  reviewCommand,
} from '../../apps/platform-api/src/features/gameplay/modules/pet-review/application/review';
import { reviewKey } from '../../apps/platform-api/src/features/gameplay/modules/pet-review/infrastructure/media';

async function testReview() {
  const url = new URL(process.env.DATABASE_URL!);
  assert(
    url.hostname === '127.0.0.1' &&
      url.pathname === '/virtual_city_dev' &&
      !url.search &&
      process.env.NODE_ENV !== 'production',
  );
  const db = new Pool({ connectionString: url.href });
  const tx = await db.connect();
  try {
    await tx.query('BEGIN');
    await tx.query(
      'CREATE TEMP TABLE pet_review_images (LIKE public.pet_review_images INCLUDING ALL) ON COMMIT DROP',
    );
    await tx.query(
      'CREATE TEMP TABLE pet_review_history (LIKE public.pet_review_history INCLUDING ALL) ON COMMIT DROP',
    );
    const rows = [1, 2, 3].map((form) => ({
      form,
      pet: 'test',
      batch: 'test',
      sha256: String(form).repeat(64),
      revision: 1,
    }));
    for (const row of rows) {
      await tx.query(
        `INSERT INTO pg_temp.pet_review_images(sha256,batch,pet,form,title,rank,width,height,source,preview,status,r2_key)
    VALUES($1,'test','test',$2,'test','B',1,1,'{}',''::bytea,'pending',$3)`,
        [row.sha256, row.form, reviewKey(row, 'pending', 'png')],
      );
    }
    const items = rows.map(({ sha256, revision }) => ({ sha256, revision }));
    const command = reviewCommand.parse({ items, status: 'approved' });
    const keys = new Map(rows.map((row) => [row.sha256, reviewKey(row, 'approved', 'png')]));
    await tx.query('SAVEPOINT incomplete');
    await assert.rejects(decide(tx, 'test', command, new Map([...keys].slice(0, 2))));
    await tx.query('ROLLBACK TO incomplete');
    assert.equal((await tx.query('SELECT count(*)::int AS n FROM pg_temp.pet_review_history')).rows[0].n, 0);
    await decide(tx, 'test', command, keys);
    await assert.rejects(decide(tx, 'test', command, keys), { status: 409 });
    const revise = reviewCommand.parse({
      items: [{ ...items[0], revision: 2 }],
      status: 'revise',
      note: 'test',
    });
    await decide(tx, 'test', revise, new Map([[rows[0].sha256, reviewKey(rows[0], 'revise', 'png')]]));
    const result = await tx.query('SELECT status,revision FROM pg_temp.pet_review_images ORDER BY form');
    assert.deepEqual(result.rows, [
      { status: 'revise', revision: 3 },
      { status: 'approved', revision: 2 },
      { status: 'approved', revision: 2 },
    ]);
    assert.equal((await tx.query('SELECT count(*)::int AS n FROM pg_temp.pet_review_history')).rows[0].n, 4);
    const rejectAll = reviewCommand.parse({
      items: [
        { ...items[0], revision: 3 },
        { ...items[1], revision: 2 },
        { ...items[2], revision: 2 },
      ],
      status: 'rejected',
    });
    await decide(
      tx,
      'test',
      rejectAll,
      new Map(rows.map((row) => [row.sha256, reviewKey(row, 'rejected', 'png')])),
    );
    const afterReject = await tx.query('SELECT status,revision,note FROM pg_temp.pet_review_images ORDER BY form');
    assert.deepEqual(afterReject.rows, [
      { status: 'rejected', revision: 4, note: '' },
      { status: 'rejected', revision: 3, note: '' },
      { status: 'rejected', revision: 3, note: '' },
    ]);
    assert.equal((await tx.query('SELECT count(*)::int AS n FROM pg_temp.pet_review_history')).rows[0].n, 7);
    console.log('PASS isolated rollback, family approval, stale rejection, revision, family reject and history');
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
    await db.end();
  }
}
void testReview();
