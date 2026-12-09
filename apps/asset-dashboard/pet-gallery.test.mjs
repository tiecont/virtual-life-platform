import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { servePetGallery } from './pet-gallery.mjs';

const page = '/gallery/mvp-pets';
const bytes = Buffer.from('gallery test image');
const digest = createHash('sha256').update(bytes).digest('hex');
const card = { order: 38, file: 'base-aquatic.png', src: 'concepts-v2/base-aquatic.png', batch: 'v2',
  section: 'shared_race_base', name: 'Aquatic Race Base', id: 'base-rig-aquatic', element: null, archetype: 'rig_aquatic', sha: digest };
const manifest = cards => '<script>\nhistory.scrollRestoration = "manual";\nconst DATA = ' + JSON.stringify(cards) + ';\n</script>';
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'pet-gallery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = path.join(directory, 'gallery');
  await mkdir(path.join(root, 'concepts-v2'), { recursive: true });
  const writeCards = cards => writeFile(path.join(root, 'review-all.html'), manifest(cards));
  await writeCards([card]);
  await writeFile(path.join(root, card.src), bytes);
  async function request(route, method = 'GET') {
    const result = { headers: {} };
    result.handled = await servePetGallery({ method }, {
      setHeader(name, value) { result.headers[name] = value; },
      writeHead(status, headers) { result.status = status; Object.assign(result.headers, headers); },
      end(data) { result.data = data; },
    }, new URL(route, 'http://127.0.0.1:8769'), root);
    return result;
  }
  return { root, directory, writeCards, request };
}

test('renders the current list, safely labels private sources and supports read-only images', async t => {
  const { writeCards, request } = await fixture(t);
  const image = page + '/image/' + card.id;
  await writeCards([card, { ...card, id: 'gated', name: '<svg onload="oops">', section: 's_offrate' }]);
  const active = await request(page);
  assert.equal(active.status, 200);
  assert.ok(!active.data.includes(image) && !active.data.includes('/image/gated'));
  assert.ok(active.data.includes('href="' + page + '/references"'));
  const result = await request(page + '/references');
  assert.equal(result.status, 200);
  assert.ok(!result.data.includes('Saber · Hạng S'));
  assert.match(result.data, /Mẫu hình thể dùng chung \(1\)/);
  assert.match(result.data, /Off-rate S · ngoài phạm vi Full MVP \(1\)/);
  assert.ok(result.data.includes('&lt;svg onload=&quot;oops&quot;&gt;'));
  assert.ok(!result.data.includes('<svg') && !result.data.includes('<script'));
  assert.ok(result.data.includes(image));
  assert.deepEqual((await request(image)).data, bytes);
  const head = await request(image, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.headers['Content-Length'], bytes.length);
  assert.equal(head.data, undefined);
  assert.equal((await request('/other')).handled, false);
  const post = await request(page, 'POST');
  assert.equal(post.status, 405);
  assert.equal(post.headers.Allow, 'GET, HEAD');
  await writeCards([]);
  assert.equal((await request(image)).status, 404);
});

test('rejects missing, changed or unlisted files even when a URL has no hash', async t => {
  const { root, request } = await fixture(t);
  const image = page + '/image/' + card.id;
  await writeFile(path.join(root, card.src), 'changed');
  assert.equal((await request(image)).status, 409);
  assert.equal((await request(image, 'HEAD')).status, 409);
  assert.equal((await request(page + '/image/review-all.html')).status, 404);
  await unlink(path.join(root, card.src));
  assert.equal((await request(image)).status, 404);
  await unlink(path.join(root, 'review-all.html'));
  assert.equal((await request(page)).status, 404);
});

test('refuses escaping paths, symlinks and invalid image pins', async t => {
  const { root, directory, writeCards, request } = await fixture(t);
  const image = page + '/image/' + card.id;
  const outside = path.join(directory, 'private.png');
  await writeFile(outside, bytes);
  await unlink(path.join(root, card.src));
  await symlink(outside, path.join(root, card.src));
  assert.equal((await request(image)).status, 404);
  await writeCards([{ ...card, src: '../private.png' }]);
  assert.equal((await request(image)).status, 500);
  await writeCards([{ ...card, sha: 'invalid' }]);
  assert.equal((await request(image)).status, 500);
});

test('pins the separate Saber rank S preview ahead of historical cards and uses the retained references', async t => {
  const { request, writeCards } = await fixture(t);
  const coverage = JSON.parse(await readFile(new URL('../../config/mvp-asset-coverage.json', import.meta.url)));
  const named = coverage.reuse.find(asset => asset.id === 'pets/standard-s/cindrelis');
  const subject = { ...card, section: 'standard_gacha', name: 'Cindrelis', id: 'pet-v31-fire-cindrelis', sha: named.sha256 };
  await writeCards([card, subject, { ...subject, id: 'unbound-candidate', name: 'Unbound' }]);
  const list = (await request(page)).data;
  assert.match(list, /Mẫu nguồn của Pet MVP \(1\)/);
  assert.match(list, /30 Pet bản đồ thường/);
  assert.ok(list.includes(subject.name) && list.indexOf('Saber · Hạng S') < list.indexOf(subject.name));
  assert.ok(!list.includes('Unbound') && !list.includes(card.name));
  assert.ok(!(await request(page + '/references')).data.includes(subject.name));
  await writeCards([{ ...subject, sha: digest }]);
  assert.ok(!(await request(page)).data.includes(subject.name));
  assert.ok(list.includes('href="' + page + '/saber"'));
  const preview = await request(page + '/saber');
  assert.equal(preview.status, 200);
  assert.match(preview.data, /Saber · Hạng S/);
  assert.match(preview.data, /Hoạt ảnh mẫu riêng tư/);
  const saberSources = coverage.reuse.filter(source => source.path.includes('/01_REFERENCES/owner-saber/saber-'));
  assert.equal(saberSources.length, 5);
  for (const source of saberSources) {
    const target = source.id.endsWith('master-frame') ? list : preview.data;
    assert.ok(target.includes('/api/reference?path=' + source.path + '&amp;sha=' + source.sha256));
  }
  assert.equal((await request(page + '/saber.js')).status, 200);
});

test('timed Ultimate review links its source poses, full vortex film and both retained R02 plates', async t => {
  const { request } = await fixture(t);
  assert.ok((await request(page + '/saber')).data.includes(page + '/saber/ultimate'));
  const html = (await request(page + '/saber/ultimate?beam=r01')).data;
  const sources = [...html.matchAll(/(?:data-sheet|data-aura|data-glow|data-beam|src)="(\/api\/reference[^"]+)"/g)].map(match => match[1]);
  assert.equal(sources.length, 6);
  assert.ok(sources.some(source => source.endsWith('video-gold-vortex/r01/provider-audio.wav&amp;sha=bdd173063ebd082e1adfb439434cba8d0cc590dec69cf236364ed60f402eca47')));
  assert.ok(sources.every(source => /&amp;sha=[a-f0-9]{64}$/.test(source)));
  assert.match(html, /saber-ultimate\.png/);
  assert.match(html, /vfx-golden-aura\/r02-original\.png/);
  assert.match(html, /vfx-sword-glow\/r02-original\.png/);
  assert.match(html, /video-gold-vortex\/r01-original\.mp4/);
  assert.match(html, /data-beam="\/api\/reference\?path=artifacts\/asset-factory\/09_VFX\/vfx-ultimate-beam-and-impact\/r01-original\.png&amp;sha=23fdec6d8b26884f4e1a8587088dd4ac128dd42bd011e91000bd72587dfb6050"/);
  assert.match(html, /owner-saber\/master-combat\.png&amp;sha=6d833ceb041ba4b078073e546e82091f2c435a2c552998616f9303dc6fb7bd0b/);
  assert.match(html, /<video[^>]+muted playsinline/);
  assert.match(html, /type="range" min="0" max="8"/);
  assert.equal((await request(page + '/saber/ultimate.js')).status, 200);
});

test('R02 is the default release and links its separately pinned originals and RGBA extracts', async t => {
  const { request } = await fixture(t);
  const active = (await request(page + '/saber/ultimate')).data;
  const reference = (await request(page + '/saber/ultimate?beam=r01')).data;
  assert.match(active, /R02 · Gemini/);
  assert.match(reference, /R01 · Meshy/);
  assert.ok(active.includes('ultimate?beam=r01') && reference.includes('ultimate?beam=r02'));
  assert.match(active, /Dự án Krita R01/);
  assert.match(active, /Template Blender R01/);
  for (const name of ['beam', 'impact', 'motes']) {
    const attr = new RegExp('data-' + name + '="[^"]+/r02/' + name + '\\.png&amp;sha=[0-9a-f]{64}"');
    assert.match(active, attr);
    assert.doesNotMatch(reference, attr);
  }
  assert.match(active, /r02\/provider-original\.png&amp;sha=687b203640ad36f3cdfc6fac08f21b42ad5a344176b410de0616e468b8517ec4/);
  assert.match(active, /r02\/delivery-1920x1080\.png&amp;sha=271c023a2d995a5744cd63ebbb703be73040f2c6e1808ede00324dc85639c6ab/);
});

test('opens the current combat production plan with the first review sources', async t => {
  const { request } = await fixture(t);
  const result = await request(page + '/combat');
  assert.equal(result.status, 200);
  assert.match(result.data, /Saber hạng S/);
  assert.match(result.data, /Rain Song/);
  assert.match(result.data, /\/saber\/ultimate#t=5\.44/);
  assert.match(result.data, /#tidewren-tide-lance/);
});
