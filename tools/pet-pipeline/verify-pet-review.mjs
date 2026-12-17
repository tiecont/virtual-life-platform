// Read-only inventory. Full original verification happens before insert and on every original fetch.
import pg from 'pg';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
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
    const prefix = { approved: 'da-duyet', revise: 'can-sua', pending: 'chua-duyet', rejected: 'da-bo' }[
      r.status
    ];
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
  // Run with --import tsx and --check-library to exercise the Admin data sources read-only.
  const series = process.argv.find((arg) => arg.startsWith('--series='))?.slice(9);
  if (series) {
    assert.match(series, /^lo-\d\d$/);
    const dir = resolve(
      import.meta.dirname,
      '../../artifacts/pokiwar-production/library',
      series,
      'edition-2k',
    );
    const json = async (file) => JSON.parse(await readFile(resolve(dir, file), 'utf8'));
    const plan = await json('review.json');
    const originals = await json('../originals.json');
    const checked = new Map((await json('inspected.json')).map((r) => [r.key, r.sha256]));
    assert.equal(plan.batch, series);
    assert.deepEqual(await json('queue.json'), []);
    const expected = new Set(originals.flatMap((p) => [1, 2, 3].map((n) => p.pet_id.slice(-4) + '-D' + n)));
    assert(expected.size > 0 && expected.size === 3 * originals.length);
    const result = await db.query(
      'SELECT pet,form,sha256,source,width,height FROM pet_review_images WHERE batch=$1',
      [series],
    );
    const actual = new Map(result.rows.map((r) => [r.pet + '-D' + r.form, r]));
    assert.equal(result.rows.length, expected.size);
    const urls = new Set(),
      sizes = {};
    for (const row of plan.rows) {
      assert(expected.delete(row.key), row.key);
      const r = actual.get(row.key);
      assert.equal(r?.sha256, row.sha256, row.key);
      assert.equal(checked.get(row.key), row.sha256, row.key);
      assert.deepEqual(r.source.parents, row.parents, row.key);
      assert.equal(r.source.url, row.source.url, row.key);
      assert.equal(r.source.prompt, row.source.prompt, row.key);
      assert(!urls.has(r.source.url), row.key);
      urls.add(r.source.url);
      assert(r.width === r.height && [1024, 2048].includes(r.width), row.key);
      sizes[r.width] = (sizes[r.width] ?? 0) + 1;
    }
    assert.equal(expected.size, 0, 'Missing forms: ' + [...expected].join(', '));
    console.error('Verified complete series', series, originals.length, 'families', sizes);
  }
  if (process.argv.includes('--check-library')) {
    const review = await import(
      '../../apps/platform-api/src/features/gameplay/modules/pet-review/application/review.ts'
    );
    const media = await import(
      '../../apps/platform-api/src/features/gameplay/modules/pet-review/infrastructure/media.ts'
    );
    const { default: sharp } = await import('sharp');
    const library = await (review.default ?? review).listReviews(db);
    const index = new Map(rows.map((r) => [r.sha256, r.r2_key]));
    assert.equal(library.rows.length, index.size);
    const batches = new Map();
    for (const r of library.rows) {
      assert.equal(index.get(r.sha256), r.r2_key);
      index.delete(r.sha256);
      if (!batches.has(r.batch)) batches.set(r.batch, r);
    }
    const { rows: missing } = await db.query(
      'SELECT sha256 FROM pet_review_images WHERE preview IS NULL OR octet_length(preview)=0',
    );
    assert.equal(missing.length, 0, 'Missing previews');
    for (const r of batches.values()) {
      const original = await (media.default ?? media).readOriginal(r.r2_key, r.sha256);
      const info = await sharp(original).metadata();
      assert.deepEqual([info.width, info.height], [r.width, r.height]);
      const { rows: previews } = await db.query('SELECT preview FROM pet_review_images WHERE sha256=$1', [
        r.sha256,
      ]);
      await sharp(previews[0].preview).raw().toBuffer();
    }
    console.error('Verified backend list and sampled one original and preview per batch:', batches.size);
  }
  console.log(JSON.stringify({ total: rows.length, r2: keys.size, counts }, null, 2));
} finally {
  await db.end();
}
