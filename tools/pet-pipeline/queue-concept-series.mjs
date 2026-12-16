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
// A rejected draft remains in its original receipt. Only the exact SHA can be superseded.
const redo = await json('rework.json').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
const archived = new Map();
// A second visual pass can disqualify a local candidate before its first import.
// Retain that receipt and the exact file for provenance.
const excluded = new Map(
  (await json('excluded-candidates.json').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return [];
  })).map(({ sha256, key }) => [sha256, key]),
);
const styles = await json('style-refs.json').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
const seen = new Map(),
  queue = [],
  rows = [],
  originals = [];
for (const file of await readdir('receipts'))
  for (const r of await json('receipts/' + file)) {
    assert.equal(r.sha256, await hash(r.file));
    const m = await sharp(r.file).metadata();
    assert(m.width === 2048 && m.height === 2048);
    if (excluded.has(r.sha256)) {
      assert.equal(excluded.get(r.sha256), r.key);
      assert.notEqual(redo[r.key], r.sha256);
      excluded.delete(r.sha256);
      continue;
    }
    const target = redo[r.key] === r.sha256 ? archived : seen;
    assert(!target.has(r.key), r.key);
    target.set(r.key, r);
  }
for (const key of Object.keys(redo)) assert(archived.has(key), key);
assert.equal(excluded.size, 0, 'Missing excluded receipt');
const input = async (key, file) => ({
  key,
  path: path.resolve(file),
  name: path.basename(file),
  sha256: await hash(file),
});
for (const [id, identity, d1, d2, d3, intermediateIdentity, matureIdentity] of direction) {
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
    const r = seen.get(key);
    const style = stage === 1 && styles[id];
    if (style) {
      assert(['1951-D1', '2997-D1'].includes(style));
      const name =
        style === '1951-D1' ? 'Ve_lai_thu_non_2D_70eab24b.png' : 'Vẽ_lại_nhân_vật_pet_ff3daf80.png';
      const sample = await input(style, '../../lo-08/edition-2k/' + name);
      const approved = await json('../../lo-08/redo/audit/d1-v2/source.json');
      assert.equal(sample.sha256, approved.refs[style], style);
      inputs.push(sample);
    }
    const legacy = r && r.styleVersion === undefined;
    const pose = [null, d1, d2, d3][stage];
    const prompt = legacy
      ? 'Vẽ một sprite Pokiwar Flash 2D duy nhất. ' +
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
        ' Giữ ngữ pháp hình của mẫu. Mảng phẳng màu bão hòa, đường viền màu mực chuốt nhọn, bóng cel một mảng cắt sắc, vài chấm sáng đồ họa. Không lông sợi, không texture, không gương mặt người thật, không 3D. Không thêm chi cánh hoặc trang bị ngoài mẫu. Toàn thân 3/4 hướng PHẢI, đọc rõ ở 128 px. Nền phẳng xám lam nhạt, lề 15%, không chữ, không UI, không hiệu ứng nền hay bóng sàn.'
      : [
          'Vẽ một sprite chibi chiến đấu Pokiwar Flash 2D đơn giản. Nét viền màu liền mạch bao mảng tô trơn lớn, rất ít nét trong, một bóng cel phẳng cắt sắc, chấm sáng nhỏ ở mắt. Để trống các mặt phẳng.',
          [
            null,
            style
              ? 'Chỉ vẽ lại nhân vật ảnh 1 thành Dạng 1 chibi sẵn sàng vào trận. Ảnh 2 CHỈ làm chuẩn nét, tỉ lệ đầu và thân, mảng màu. Không lấy mặt, màu, giải phẫu hay phụ kiện ảnh 2. Cao hai đầu, thân tí hon, chi ngắn. Lược bỏ 80% trang trí và giáp trưởng thành, giữ dấu hiệu riêng của ảnh 1.'
              : 'Ảnh Original là nhân vật duy nhất. D1 đầu hơi lớn, thân gọn, chi ngắn, lanh lợi sẵn sàng vào trận. Rút gọn giáp và trang trí. Giữ cách di chuyển và cấu trúc riêng của mẫu.',
            'Ảnh đầu là D1, ảnh sau là D3. D2 vẫn chibi gọn và đơn giản, tỉ lệ giữa hai mốc, chỉ phát triển một phần đặc điểm chính. Đổi trục thân và điểm tựa so với cả hai.',
            (inputs.length === 2
              ? 'Vẽ D3 từ cấu trúc và màu của ảnh Original thứ hai. Ảnh đầu D1 chỉ giữ nhận diện và nét vẽ, tuyệt đối không sao chép dáng và tỉ lệ non.'
              : 'Vẽ D3 phát triển trực tiếp từ ảnh D1, đổi hẳn dáng và tỉ lệ non.') +
              ' D3 TRƯỞNG THÀNH RÕ, vẫn là chibi gọn. Đầu nhỏ hơn so với thân, đổi trục thân và điểm tựa. Nếu có mắt thì hạ mí trên, ánh nhìn sắc, bỏ vẻ cười non. Thể hiện lực qua tư thế đúng loài. Giữ nét và mảng màu đơn giản.',
          ][stage],
          ([null, identity, intermediateIdentity, matureIdentity][stage] || identity) + '.',
          pose + '.',
          'Bám mẫu. Không đổi loài, tự thêm chi, cánh, phụ kiện, lông sợi, chất liệu, khuôn mặt người hoặc hiệu ứng. Không bóng mềm, không khối 3D. Toàn thân 3/4 hướng PHẢI, rõ ở 128 px. Nền xám lam nhạt phẳng, lề 15%, không chữ, khung, bóng sàn hay cảnh.',
        ].join(' ');
    const job = {
      key,
      id,
      stage,
      inputs,
      prompt,
      project,
      size: 2048,
      refs: [asset],
      styleVersion: 2,
      replaces: redo[key],
    };
    if (!r) {
      queue.push(job);
      continue;
    }
    assert.equal(r.prompt, prompt);
    if (!legacy) assert.equal(r.styleVersion, job.styleVersion);
    assert.equal(r.replaces, job.replaces);
    assert.deepEqual(r.inputs, inputs);
    if (checked.get(key) !== r.sha256) continue;
    rows.push({
      key,
      id,
      stage,
      relative: r.file,
      sha256: r.sha256,
      replaces: r.replaces,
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
