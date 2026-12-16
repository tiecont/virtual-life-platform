// Read-only inventory. Full original verification happens before insert and on every original fetch.
import pg from 'pg';
import assert from 'node:assert/strict';
import { listR2Keys, r2TargetFromEnv } from '../asset-pipeline/r2-client.mjs';
const dbURL = new URL(process.env.DATABASE_URL);
assert(
  dbURL.hostname === '127.0.0.1' &&
    dbURL.pathname === '/virtual_city_dev' &&
    !dbURL.search &&
    process.env.NODE_ENV !== 'production',
);
const db = new pg.Pool({ connectionString: dbURL.href });
try {
  const keys = new Set(await listR2Keys(r2TargetFromEnv(), 'intake/pet-review/'));
  const { rows } = await db.query(`SELECT i.sha256,i.status,i.r2_key,i.batch,i.width,i.height,
  i.status=h.status AND i.note=h.note AND i.r2_key=h.r2_key AS audited
  FROM pet_review_images i LEFT JOIN pet_review_history h USING(sha256,revision)`);
  assert(rows.length > 0);
  const counts = {};
  for (const r of rows) {
    const prefix = { approved: 'da-duyet', revise: 'can-sua', pending: 'chua-duyet' }[r.status];
    assert(
      r.audited &&
        r.r2_key.startsWith('intake/pet-review/' + prefix + '/' + r.batch + '/') &&
        r.r2_key.includes('/' + r.sha256 + '.') &&
        keys.has(r.r2_key),
      r.sha256,
    );
    const group = (counts[r.batch] ??= {});
    group[r.status] = (group[r.status] ?? 0) + 1;
  }
  console.log(JSON.stringify({ total: rows.length, r2: keys.size, counts }, null, 2));
} finally {
  await db.end();
}
