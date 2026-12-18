// Run with node --env-file=.env --import tsx tools/pet-pipeline/sync-pet-review.mjs [--sync] [--batch=lo-09]
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';
import sharp from 'sharp';
import { listR2Keys, r2TargetFromEnv } from '../asset-pipeline/r2-client.mjs';
import media from '../../apps/platform-api/src/features/gameplay/modules/pet-review/infrastructure/media.ts';
const { digest, storeOriginal, reviewKey } = media;
const root = path.resolve(import.meta.dirname, '../..');
const library = path.join(root, 'artifacts/pokiwar-production/library');
const cache = path.join(root, '.asset-cache/intake/flow-library');
const args = process.argv.slice(2),
  filter = args.find((a) => a.startsWith('--batch='))?.slice(8);
// --restore-index [--sync] reconstructs only an empty local index. Never PUT to R2.
const restore = args.includes('--restore-index');
if (restore) assert(args.every((a) => ['--restore-index', '--sync'].includes(a)));
const parse = async (file) => JSON.parse(await readFile(file, 'utf8'));
const url = new URL(process.env.DATABASE_URL);
assert(
  url.hostname === '127.0.0.1' &&
    url.pathname === '/virtual_city_dev' &&
    !url.search &&
    process.env.NODE_ENV !== 'production',
  'Development DB only',
);
const db = new pg.Pool({ connectionString: url.href, max: 6 });
const rows = [],
  slots = new Set(),
  hashes = new Set();
function add(batch, row, file, vote) {
  if (filter && filter !== batch) return;
  const { key, sha256, source, sources = [], parents = [] } = row;
  const [pet, form] = key.split('-D');
  assert.equal(Number(form), Number(row.stage), key);
  assert.match(sha256, /^[a-f0-9]{64}$/);
  assert(!hashes.has(sha256) && !slots.has(batch + key), key);
  assert(source?.provider && (source.url || source.task_id), key);
  if (vote)
    assert(
      vote.key === key && vote.sha256 === sha256 && ['approved', 'revise', 'rejected'].includes(vote.status),
      key,
    );
  hashes.add(sha256);
  slots.add(batch + key);
  rows.push({
    batch,
    pet,
    form: Number(form),
    sha256,
    replaces: row.replaces,
    file,
    rank: row.rank ?? row.classification?.rank ?? '',
    title: row.classification?.petName || 'Pet #' + pet,
    source: { ...source, sources, parents, replaces: row.replaces },
    status: vote?.status ?? 'pending',
    note: vote?.note ?? '',
  });
}
async function load() {
  const batches = (await readdir(library)).filter((s) => /^lo-\d\d$/.test(s)).sort();
  for (const batch of batches) {
    if (batch === 'lo-01' || (filter && filter !== batch && filter !== batch + '-cu')) continue;
    const early = batch < 'lo-08',
      base = path.join(library, batch, early ? 'flow' : 'edition-2k');
    const list = early ? await parse(base + '/manifest.json') : (await parse(base + '/review.json')).rows;
    const votes =
      batch > 'lo-08' ? [] : (await parse(base + (early ? '/approved.json' : '/owner.json'))).decisions;
    if (early) assert.equal(votes.length, list.length);
    for (const v of votes) assert(list.some((x) => x.key === v.key && x.sha256 === v.sha256));
    for (const row of list) {
      if (row.pending) continue;
      const file = early
        ? path.join(
            cache,
            row.sha256,
            'original.' + (await parse(path.join(cache, row.sha256, 'asset.json'))).extension,
          )
        : path.resolve(base, row.relative);
      add(
        batch,
        row,
        file,
        votes.find((v) => v.key === row.key),
      );
    }
    if (batch === 'lo-08') {
      const old = (await parse(base + '/../flow/review.json')).rows;
      for (const vote of (await parse(base + '/../redo/owner.json')).decisions) {
        const row = old.find((r) => r.key === vote.key && r.sha256 === vote.sha256);
        assert(row, vote.key);
        add(batch + '-cu', row, path.resolve(base, '../flow', row.relative), vote);
      }
    }
    if (restore && batch >= 'lo-09') {
      const legacy =
        batch === 'lo-09' ? ['review-pre21.json', 'audit50/review.json', 'growth/baseline.json'] : [];
      const prior = (await Promise.all(legacy.map((name) => parse(path.join(base, name))))).flatMap(
        (snapshot) => snapshot.rows,
      );
      const snapshot = await parse(path.join(base, 'growth/style-baseline.json')).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (snapshot) {
        assert.equal(snapshot.batch, batch);
        prior.push(...snapshot.rows);
      }
      prior.push(
        ...(await parse(path.join(base, 'growth/revisions.json')).catch((error) => {
          if (error.code === 'ENOENT') return [];
          throw error;
        })),
      );
      for (const replacement of list.filter((r) => r.replaces)) {
        const chain = [];
        let cursor = replacement;
        while (cursor.replaces) {
          const original = prior.find((r) => r.key === replacement.key && r.sha256 === cursor.replaces);
          assert(original && !chain.includes(original), 'Invalid original chain ' + replacement.key);
          chain.unshift(original);
          cursor = original;
        }
        chain.forEach((original, i) =>
          add(archiveGroup(batch, i), original, path.resolve(base, original.relative)),
        );
      }
    }
  }
  // Only named family artwork. Omit unclassified test renders and retired copies.
  for (const hash of await readdir(cache)) {
    if (!/^[a-f0-9]{64}$/.test(hash) || hashes.has(hash)) continue;
    const row = await parse(path.join(cache, hash, 'asset.json')),
      c = row.classification;
    const pet =
      {
        'Kẻ Kiến Tạo': 'ke-kien-tao',
        'Mầm Đèn': 'mam-den',
        'Lam Ấn': 'lam-an',
      }[c.petName] ??
      (c.title.includes('Làm rõ nét 01') && c.petName?.match(/^Pet #(\d{4})$/)?.[1]);
    if (!pet || !c.form) continue;
    const key = pet + '-D' + c.form;
    let vote;
    if (pet === 'ke-kien-tao') {
      const file = path.join(library, pet, 'form-' + c.form, 'concept_raw.png');
      assert.equal(digest(await readFile(file)), hash);
      // The studio README changes as production advances. A previous approval
      // must still be backed by the exact approved original on R2.
      if (!(await readFile(path.join(library, pet, 'README.md'), 'utf8')).includes('Đã duyệt concept')) {
        const key = reviewKey(
          { batch: 'studio', pet, form: Number(c.form), sha256: hash },
          'approved',
          'png',
        );
        await media.readOriginal(key, hash);
      }
      vote = {
        key,
        sha256: hash,
        status: 'approved',
        note: 'Duyệt concept 11/12/2026',
      };
    }
    add(
      /^\d+$/.test(pet) ? 'lo-01' : 'studio',
      { ...row, key, stage: Number(c.form) },
      path.join(cache, hash, 'original.' + row.extension),
      vote,
    );
  }
  assert(rows.length);
  for (const r of rows) {
    assert(r.file.startsWith(library + '/') || r.file.startsWith(cache + '/'));
    const bytes = await readFile(r.file);
    assert.equal(digest(bytes), r.sha256, r.file);
    const m = await sharp(bytes).metadata();
    assert(['jpeg', 'png', 'webp'].includes(m.format));
    Object.assign(r, {
      width: m.width,
      height: m.height,
      extension: m.format === 'jpeg' ? 'jpg' : m.format,
    });
  }
}
async function makePreview(r) {
  const bytes = await readFile(r.file);
  assert.equal(digest(bytes), r.sha256);
  const preview = await sharp(bytes)
    .resize(480, 480, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 92 })
    .toBuffer();
  return { bytes, preview };
}

async function restoreIndex() {
  const keys = new Set(await listR2Keys(r2TargetFromEnv(), 'intake/pet-review/'));
  const expected = new Set();
  for (const r of rows) {
    r.key = reviewKey(r, r.status, r.extension);
    expected.add(r.key);
    if (/^lo-09(?:-v\d+)?-cu$/.test(r.batch)) {
      r.firstKey = reviewKey({ ...r, batch: 'lo-09' }, 'pending', r.extension);
      expected.add(r.firstKey);
    }
  }
  assert.deepEqual(
    keys,
    expected,
    'R2 review inventory differs from local records. Reconcile before recovery.',
  );
  console.log('Verified R2 keys', keys.size);
  if (!args.includes('--sync')) return;
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE pet_review_images, pet_review_history IN SHARE ROW EXCLUSIVE MODE NOWAIT');
    for (const table of ['pet_review_images', 'pet_review_history']) {
      assert.equal(
        (await client.query('SELECT 1 FROM ' + table + ' LIMIT 1')).rowCount,
        0,
        'Index is not empty',
      );
    }
    for (const r of rows) {
      const { preview } = await makePreview(r);
      await client.query(
        `INSERT INTO pet_review_images
        (sha256,batch,pet,form,title,rank,width,height,source,preview,status,note,r2_key,revision)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          r.sha256,
          r.batch,
          r.pet,
          r.form,
          r.title,
          r.rank,
          r.width,
          r.height,
          r.source,
          preview,
          r.status,
          r.note,
          r.key,
          r.firstKey ? 2 : 1,
        ],
      );
      await client.query(
        `INSERT INTO pet_review_history(sha256,revision,actor,status,note,r2_key)
         VALUES ($1,1,'restore-index',$2,$3,$4)`,
        [r.sha256, r.status, r.note, r.firstKey ?? r.key],
      );
      if (r.firstKey)
        await client.query(
          `INSERT INTO pet_review_history(sha256,revision,actor,status,note,r2_key)
         VALUES ($1,2,'restore-archive','pending','',$2)`,
          [r.sha256, r.key],
        );
    }
    await client.query('COMMIT');
    console.log('Restored', rows.length, 'records and', keys.size, 'history entries');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

let finished = 0;
function archiveGroup(batch, index) {
  return batch + (index ? '-v' + (index + 1) : '') + '-cu';
}
// Only retry transient transport failures on content-addressed, conditional R2 writes
// and digest-verified reads. Never replay a local transaction automatically.
async function transfer(operation) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (
        attempt >= 3 ||
        (!['ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(error.code) &&
          error.message !== 'R2 request timed out')
      )
        throw error;
    }
  }
}
async function prepareImage(r) {
  const { bytes, preview } = await makePreview(r);
  const key = await transfer(() => storeOriginal(r, r.status, r.extension, bytes));
  // Keep the original object and its audit row. Never archive an operator decision.
  let archive;
  if (r.previous) {
    const original = await transfer(() => media.readOriginal(r.previous.r2_key, r.previous.sha256));
    const batch = r.archiveBatch;
    const ext = path.extname(r.previous.r2_key).slice(1);
    const archivedKey = await transfer(() =>
      storeOriginal({ ...r.previous, batch }, 'pending', ext, original),
    );
    archive = { batch, archivedKey };
  }
  return { r, key, archive, preview };
}
async function sync(group) {
  const prepared = [];
  for (const r of group) prepared.push(await prepareImage(r));
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const { r, key, archive, preview } of prepared) {
      if (archive) {
        const changed = await client.query(
          `WITH archived AS (
           UPDATE pet_review_images SET batch=$5,r2_key=$6,revision=revision+1,updated_at=now()
           WHERE sha256=$1 AND batch=$2 AND pet=$3 AND form=$4
             AND revision=1 AND status='pending' AND note='' AND r2_key=$7
           RETURNING sha256,revision,status,note,r2_key)
         INSERT INTO pet_review_history(sha256,revision,actor,status,note,r2_key)
         SELECT sha256,revision,'archive-pending',status,note,r2_key FROM archived`,
          [r.replaces, r.batch, r.pet, r.form, archive.batch, archive.archivedKey, r.previous.r2_key],
        );
        assert.equal(changed.rowCount, 1, 'Pending version changed');
      }
      const result = await client.query(
        `WITH inserted AS (
 INSERT INTO pet_review_images (sha256,batch,pet,form,title,rank,width,height,source,preview,status,note,r2_key)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(sha256) DO NOTHING
 RETURNING sha256,revision,status,note,r2_key)
 INSERT INTO pet_review_history (sha256,revision,actor,status,note,r2_key)
 SELECT sha256,revision,'import',status,note,r2_key FROM inserted`,
        [
          r.sha256,
          r.batch,
          r.pet,
          r.form,
          r.title,
          r.rank,
          r.width,
          r.height,
          r.source,
          preview,
          r.status,
          r.note,
          key,
        ],
      );
      if (result.rowCount !== 1) throw Error('Concurrent import, restart to reconcile');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  finished += prepared.length;
  if (finished % 20 === 0) console.log('Verified', finished);
}
async function run() {
  await load();
  console.log(
    'Verified local inputs',
    rows.length,
    Object.entries(Object.groupBy(rows, (r) => r.batch)).map(([b, a]) => [b, a.length]),
  );
  if (restore) return restoreIndex();
  const existing = await db.query(
    'SELECT sha256,batch,pet,form,revision,status,note,r2_key FROM pet_review_images',
  );
  const pending = rows.filter((r) => {
    const old = existing.rows.find((x) => x.sha256 === r.sha256);
    if (old) assert(old.batch === r.batch && old.pet === r.pet && old.form === r.form);
    else {
      const previous = existing.rows.find((x) => x.batch === r.batch && x.pet === r.pet && x.form === r.form);
      if (
        previous &&
        args.includes('--archive-pending') &&
        filter === r.batch &&
        r.batch > 'lo-08' &&
        /^lo-\d{2}$/.test(r.batch) &&
        previous.sha256 === r.replaces &&
        r.status === 'pending' &&
        previous.revision === 1 &&
        previous.status === 'pending' &&
        previous.note === ''
      ) {
        r.previous = previous;
        let version = 0;
        while (
          existing.rows.some(
            (x) => x.batch === archiveGroup(r.batch, version) && x.pet === r.pet && x.form === r.form,
          )
        )
          version++;
        r.archiveBatch = archiveGroup(r.batch, version);
        console.log('Archive pending', r.pet, r.form, previous.sha256);
        return true;
      }
      assert(!previous, 'Version conflict');
    }
    return !old;
  });
  console.log('New', pending.length);
  if (args.includes('--sync')) {
    const failures = [];
    const groups = Object.values(Object.groupBy(pending, (r) => r.batch + '/' + r.pet));
    await Promise.all(
      Array.from({ length: args.includes('--archive-pending') ? 3 : 6 }, async () => {
        while (groups.length && !failures.length) {
          const group = groups.shift();
          try {
            await sync(group);
          } catch (e) {
            failures.push(group[0].batch + '/' + group[0].pet + ': ' + e.message);
          }
        }
      }),
    );
    if (failures.length) throw Error(failures.join('\n'));
    console.log('Verified and inserted', finished);
  }
}
try {
  await run();
} finally {
  await db.end();
}
