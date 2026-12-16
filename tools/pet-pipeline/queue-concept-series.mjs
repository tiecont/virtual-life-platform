// New series. Only reviewed endpoints may become parent images.
import { constants } from 'node:fs';
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const batch = process.argv[2];
assert.match(batch, /^lo-\d+$/);
process.chdir(
  path.resolve(import.meta.dirname, '../../artifacts/pokiwar-production/library', batch, 'edition-2k'),
);
for (const dir of ['web', 'art', 'refs', 'receipts']) await mkdir(dir, { recursive: true });
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const project = await json('active-project.json');
assert.match(project, /^https:\/\/flow\.google\.com\/(u\/\d+\/)?project\/[a-f0-9-]+$/);
const catalog = (await json('../../original/catalog.json')).pets;
const direction = (await readFile('direction.txt', 'utf8'))
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split('|'));
const hash = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
const checked = new Map((await json('inspected.json')).map((x) => [x.key, x.sha256]));
const seen = new Map(),
  queue = [],
  rows = [],
  originals = [];
for (const file of await readdir('receipts'))
  for (const r of await json('receipts/' + file)) {
    assert(!seen.has(r.key) && r.sha256 === (await hash(r.file)));
    const m = await sharp(r.file).metadata();
    assert(m.width === 2048 && m.height === 2048);
    seen.set(r.key, r);
  }
const input = async (key, file) => ({
  key,
  path: path.resolve(file),
  name: path.basename(file),
  sha256: await hash(file),
});
for (const [id, identity, d1, d2, d3] of direction) {
  const pet = catalog.find((p) => p.pet_id === 'vision-' + id);
  assert(pet && identity && d1 && d2 && d3 && !originals.includes(pet));
  originals.push(pet);
  for (const stage of [1, 3, 2]) {
    const key = id + '-D' + stage;
    const asset = (pet.forms[stage - 1] ?? pet.forms[2] ?? pet.forms[0] ?? pet.forms[1]).images[0].asset;
    const original = await input(asset, '../../original/assets/' + asset + '.png');
    const parents = stage === 1 ? [] : stage === 3 ? [id + '-D1'] : [id + '-D1', id + '-D3'];
    if (!parents.every((k) => seen.has(k) && checked.get(k) === seen.get(k).sha256)) continue;
    const inputs = await Promise.all(
      parents.map(async (k) => {
        const r = seen.get(k);
        const f = 'refs/' + k + '-' + r.sha256.slice(0, 10) + path.extname(r.file);
        await copyFile(r.file, f, constants.COPYFILE_EXCL).catch((e) => {
          if (e.code !== 'EEXIST') throw e;
        });
        assert.equal(await hash(f), r.sha256);
        return input(k, f);
      }),
    );
    if (stage === 1 || (pet.forms[stage - 1] && stage === 3)) inputs.push(original);
    const prompt =
      'Vẽ một sprite Pokiwar Flash 2D duy nhất. ' +
      identity +
      '. ' +
      [null, d1, d2, d3][stage] +
      '. ' +
      [
        null,
        'Dạng 1 chibi chiến đấu đáng yêu tinh nhanh, đầu lớn thân gọn, mắt có thần, đơn giản đúng chất mẫu nhỏ, chưa có giáp hay hiệu ứng cấp cao.',
        'Dạng 2 đúng giữa hai mẫu về tỉ lệ, sức mạnh và họa tiết, tư thế mới.',
        'Dạng 3 trưởng thành mạnh mẽ, đầu gọn, tầm vóc lớn, ánh nhìn quyết liệt, hoàn thiện đặc điểm loài từ mẫu đầu.',
      ][stage] +
      ' Giữ ngữ pháp hình của mẫu. Mảng phẳng màu bão hòa, đường viền màu mực chuốt nhọn, bóng cel một mảng cắt sắc, vài chấm sáng đồ họa. Không lông sợi, không texture, không gương mặt người thật, không 3D. Không thêm chi cánh hoặc trang bị ngoài mẫu. Toàn thân 3/4 hướng PHẢI, đọc rõ ở 128 px. Nền phẳng xám lam nhạt, lề 15%, không chữ, không UI, không hiệu ứng nền hay bóng sàn.';
    const job = { key, id, stage, inputs, prompt, project, size: 2048, refs: [asset] };
    const r = seen.get(key);
    if (!r) {
      queue.push(job);
      continue;
    }
    assert.equal(r.prompt, prompt);
    assert.deepEqual(r.inputs, inputs);
    if (checked.get(key) !== r.sha256) continue;
    rows.push({
      key,
      id,
      stage,
      relative: r.file,
      sha256: r.sha256,
      parents: r.parents,
      rank: pet.rank,
      sources: [{ asset, sha256: original.sha256 }],
      source: { provider: 'Google Flow', model: 'Nano Banana 3', url: r.url, prompt },
    });
  }
}
const save = (f, o) => writeFile(f, JSON.stringify(o, null, 2) + '\n');
await save('../originals.json', originals);
await save('queue.json', queue);
await save('review.json', { batch, rows });
await writeFile(
  'web/queue.html',
  '<!doctype html><meta charset="utf-8"><pre>' +
    JSON.stringify(queue).replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
    '</pre>',
);
await copyFile(path.join(import.meta.dirname, 'flow-result-sheet.html'), 'web/index.html');
console.log({ waiting: queue.length, received: seen.size, checked: rows.length });
