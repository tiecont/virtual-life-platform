// Run with node --env-file=.env --import tsx tools/pet-pipeline/sync-pet-review.mjs [--sync] [--batch=lo-09]
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';
import sharp from 'sharp';
import media from '../../apps/platform-api/src/features/gameplay/modules/pet-review/infrastructure/media.ts';
const { digest, storeOriginal } = media;
const root = path.resolve(import.meta.dirname, '../..');
const library = path.join(root, 'artifacts/pokiwar-production/library');
const cache = path.join(root, '.asset-cache/intake/flow-library');
const args = process.argv.slice(2),
  filter = args.find((a) => a.startsWith('--batch='))?.slice(8);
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
    assert(vote.key === key && vote.sha256 === sha256 && ['approved', 'revise'].includes(vote.status), key);
  hashes.add(sha256);
  slots.add(batch + key);
  rows.push({
    batch,
    pet,
    form: Number(form),
    sha256,
    file,
    rank: row.rank ?? row.classification?.rank ?? '',
    title: row.classification?.petName || 'Pet #' + pet,
    source: { ...source, sources, parents },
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
  }
  // Only named family artwork. Omit unclassified test renders and retired copies.
  for (const hash of await readdir(cache)) {
    if (!/^[a-f0-9]{64}$/.test(hash) || hashes.has(hash)) continue;
    const row = await parse(path.join(cache, hash, 'asset.json')),
      c = row.classification;
    const pet =
      { 'Kẻ Kiến Tạo': 'ke-kien-tao', 'Mầm Đèn': 'mam-den', 'Lam Ấn': 'lam-an' }[c.petName] ??
      (c.title.includes('Làm rõ nét 01') && c.petName?.match(/^Pet #(\d{4})$/)?.[1]);
    if (!pet || !c.form) continue;
    const key = pet + '-D' + c.form;
    let vote;
    if (pet === 'ke-kien-tao') {
      const file = path.join(library, pet, 'form-' + c.form, 'concept_raw.png');
      assert.equal(digest(await readFile(file)), hash);
      assert((await readFile(path.join(library, pet, 'README.md'), 'utf8')).includes('Đã duyệt concept'));
      vote = { key, sha256: hash, status: 'approved', note: 'Duyệt concept 11/12/2026' };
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
    Object.assign(r, { width: m.width, height: m.height, extension: m.format === 'jpeg' ? 'jpg' : m.format });
  }
}
let finished = 0;
async function sync(r) {
  const bytes = await readFile(r.file);
  const preview = await sharp(bytes)
    .resize(480, 480, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 92 })
    .toBuffer();
  const key = await storeOriginal(r, r.status, r.extension, bytes);
  const result = await db.query(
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
  if (++finished % 20 === 0) console.log('Verified', finished);
}
try {
  await load();
  console.log(
    'Verified local inputs',
    rows.length,
    Object.entries(Object.groupBy(rows, (r) => r.batch)).map(([b, a]) => [b, a.length]),
  );
  const existing = await db.query('SELECT sha256,batch,pet,form FROM pet_review_images');
  const pending = rows.filter((r) => {
    const old = existing.rows.find((x) => x.sha256 === r.sha256);
    if (old) assert(old.batch === r.batch && old.pet === r.pet && old.form === r.form);
    else
      assert(
        !existing.rows.some((x) => x.batch === r.batch && x.pet === r.pet && x.form === r.form),
        'Version conflict',
      );
    return !old;
  });
  console.log('New', pending.length);
  if (args.includes('--sync')) {
    const failures = [];
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (pending.length && !failures.length) {
          const r = pending.shift();
          try {
            await sync(r);
          } catch (e) {
            failures.push(r.batch + '/' + r.pet + '/' + r.form + ': ' + e.message);
          }
        }
      }),
    );
    if (failures.length) throw Error(failures.join('\n'));
    console.log('Verified and inserted', finished);
  }
} finally {
  await db.end();
}
