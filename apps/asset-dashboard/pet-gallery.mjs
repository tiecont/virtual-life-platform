import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

const galleryPath = '/gallery/mvp-pets';
const saberPath = galleryPath + '/saber';
const saberPins = {
  'idle': '30c2c9f201fefb5b2bec814efa73b2059425e2504115545b1d70fd87c5f7a99c',
  'master-frame': '9ebfd99040fb1e8af919bbbaf11f49898f27b97482594810ef6e38e04ad135b0',
  'nomal-attack': '0ae7dcdf53cde4eecc5d0e15291f4c113e766f4ebc28b23fdbb4ea74aa09cba3',
  'skill': 'd3eabdbe947985c5aff91cfaf09dde56c6ce6d921b6ff2ee4b9796701bc3609b',
  'ultimate': '0a5301c2143ca7cc34e6be9315724d81c94c5a5e456cfe6cca1df0216a2046f5',
};
function saberImage(action) {
  return '/api/reference?path=artifacts/asset-factory/01_REFERENCES/owner-saber/saber-' + action + '.png&amp;sha=' + saberPins[action];
}
const studySource = (relative, sha) => '/api/reference?path=artifacts/asset-factory/' + relative + '&amp;sha=' + sha;
const styles = `
:root { color-scheme: dark; font: 16px/1.45 system-ui, sans-serif; background: #18212b; color: #ecedf0 }
body { max-width: 90rem; margin: auto; padding: 1.5rem } a { color: #a8d9ff }
ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: 1rem; list-style: none; padding: 0 }
li { padding: .65rem; background: #222e3b; border-radius: .5rem; overflow-wrap: anywhere }
img { display: block; width: 100%; aspect-ratio: 1; object-fit: contain; background: #151b23 }
.featured { display: flex; align-items: center; gap: 1rem; width: fit-content; background: #222e3b; border-radius: .5rem; padding: .65rem }
.featured img { width: 8rem } .comparison { margin: 1rem 0 } .comparison img { aspect-ratio: auto; height: auto }
#combat-actions { overflow-x: auto } #combat-actions table { border-collapse: collapse; width: 100% }
#combat-actions th, #combat-actions td { border-bottom: 1px solid #455462; text-align: left; padding: .45rem; vertical-align: top }
#combat-actions summary { cursor: pointer } main > section { margin-block: 1rem 1.5rem }
li figure { margin: .5rem 0 } audio { max-width: 100% }
canvas { display: block; width: min(100%, 28rem); height: auto; background: #151b23; margin: 1rem 0 }
.study-grid { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 1rem; align-items: start }
.study-grid figure { margin: 0; min-width: 0 }
.study-grid canvas, .study-grid video { width: 100%; height: auto; display: block; margin: 0; background: #151b23 }
.study-grid figcaption { padding: .5rem 0; color: #c0c8d2 }
.transport { display: flex; align-items: center; flex-wrap: wrap; gap: .6rem }
.transport input { width: min(20rem, 75vw) }
@media (max-width: 48rem) { .study-grid { grid-template-columns: 1fr } }
button, select { font: inherit; padding: .35rem .65rem }
.revision { display: inline }
strong, small { display: block; margin-top: .4rem } h2 { margin-top: 2rem }
`;
const escapeHtml = value => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function parseCards(html) {
  const match = html.match(/^const DATA = (\[[^\n]*\]);\s*$/m);
  if (!match) throw new Error('Invalid review gallery');
  const cards = JSON.parse(match[1]);
  const ids = new Set();
  if (!Array.isArray(cards)) throw new Error('Invalid review gallery');
  for (const card of cards) {
    if (!card || typeof card.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(card.id) || ids.has(card.id) ||
        typeof card.name !== 'string' || typeof card.section !== 'string' ||
        typeof card.sha !== 'string' || !/^[a-f0-9]{64}$/.test(card.sha) ||
        typeof card.src !== 'string' || !/^(?:concepts(?:-v[234])?|icarus)\/[a-z0-9_-]+\.png$/.test(card.src)) {
      throw new Error('Invalid gallery card');
    }
    ids.add(card.id);
  }
  return cards;
}

async function readRegular(root, relative) {
  const requested = path.join(root, relative);
  if (await realpath(requested) !== requested) return null;
  const handle = await open(requested, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    return (await handle.stat()).isFile() ? await handle.readFile() : null;
  } finally {
    await handle.close();
  }
}

const archivePath = galleryPath + '/references';
const namedSections = new Set(['dragon_family', 'bird_family', 'standard_gacha', 'map_legendary', 'limited_event_gacha']);

function cardSection(title, items, auditions = new Map()) {
  return `<section><h2>${title} (${items.length})</h2><ul>${items.map(card => {
    const src = galleryPath + '/image/' + card.id;
    const cue = auditions.get(card.id);
    const audio = cue ? `<figure id="tidewren-tide-lance"><figcaption>Tide Lance · nghe thử âm chiêu, 2,30 giây</figcaption><audio controls preload="none" aria-label="Nghe Tide Lance của Tidewren" src="/api/reference?path=${escapeHtml(cue.path)}&amp;sha=${cue.sha256}"></audio></figure>` : '';
    return `<li><a href="${src}"><img loading="lazy" src="${src}" alt="${escapeHtml(card.name)}"></a><strong>${escapeHtml(card.name)}</strong><small>${escapeHtml(card.id)}</small>${audio}</li>`;
  }).join('')}</ul></section>`;
}

function galleryPage(title, body) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="${galleryPath}/style.css"></head><body>${body}</body></html>`;
}

async function combatPlan() {
  const source = JSON.parse(await readFile(new URL('../../config/development-plan.json', import.meta.url), 'utf8'));
  const plan = source.mvpProgram.presentation.combatAudiovisual;
  const list = items => '<ol>' + items.map(text => '<li>' + escapeHtml(text) + '</li>').join('') + '</ol>';
  const frame = plan.referenceReview.reviewFrame;
  const comparison = studySource(frame.path, frame.sha256);
  const steps = plan.workOrder.map(({ title, deliver, evidence }) => `<section><h2>${escapeHtml(title)}</h2><p>${escapeHtml(deliver)}</p><p>${escapeHtml(evidence)}</p></section>`).join('');
  return galleryPage('Kế hoạch VFX và âm chiến đấu', `<a href="/">← Asset Dashboard</a><main><h1>Kế hoạch VFX và âm chiến đấu</h1>
<p>${escapeHtml(plan.objective)}</p><p><a href="${saberPath}/ultimate#t=5.44">Xem lớp va chạm của Saber</a> · <a href="${galleryPath}#tidewren-tide-lance">Nghe Tide Lance của Tidewren</a></p>
<section aria-labelledby="production-heading"><h2 id="production-heading">Sản xuất theo đòn</h2><label for="combat-subject">Pet, Boss hoặc bàn cờ</label> <select id="combat-subject" disabled></select><p id="combat-status" role="status">Đang tải danh mục…</p><div id="combat-actions"></div></section>
<script type="module" src="${galleryPath}/combat.js"></script>
${steps}<p><a href="/?collection=saber">Saber · Hàng sản xuất thủ công</a></p>
<section id="pokiwar"><h2>Đối chiếu Pokiwar và làm lại</h2><p><code>${escapeHtml(plan.referenceReview.root)}</code></p><p>${escapeHtml(plan.referenceReview.basis)}</p>${list(plan.referenceReview.checks)}<figure class="comparison"><a href="${comparison}"><img loading="lazy" src="${comparison}" alt="Foamcurl đánh Bellshade ở ba mốc phóng chiêu, trúng đòn và hồi thế"></a><figcaption>${escapeHtml(frame.note)}</figcaption></figure></section>
<section id="dung-luong"><h2>Dọn dung lượng /home</h2><p>${escapeHtml(plan.workspaceHygiene.cadence)}</p>${list(plan.workspaceHygiene.procedure)}</section>
<h2>Bàn giao cho game</h2>${list(plan.delivery)}<h2>Kiểm trong trận</h2>${list(plan.acceptance)}
<p><a href="/docs/development-plan">Kế hoạch MVP đầy đủ</a> · <a href="/docs/creative-catalog">Quy trình sản xuất</a></p></main>`);
}

function referenceGallery(cards) {
  const bases = cards.filter(card => card.section === 'shared_race_base');
  const offRate = cards.filter(card => card.section === 's_offrate');
  return galleryPage('Kho tham khảo Pet', `<a href="${galleryPath}">← Thư viện Pet MVP</a><h1>Kho tham khảo Pet</h1>
${cardSection('Mẫu hình thể dùng chung', bases)}${cardSection('Off-rate S · ngoài phạm vi Full MVP', offRate)}`);
}

function renderGallery(cards, coverage) {
  const namedPins = new Map();
  for (const asset of coverage.reuse) {
    if (asset.mediaType !== 'image' || !/^(pets|bosses)\//.test(asset.id)) continue;
    for (const requirement of asset.requirementIds) {
      if (requirement.startsWith('REQ-PET-')) namedPins.set(requirement.slice('REQ-PET-'.length), asset.sha256);
    }
  }
  const named = cards.filter(card => namedSections.has(card.section) && namedPins.get(card.id) === card.sha);
  const auditions = new Map();
  const tideLance = coverage.reuse.find(asset => asset.id === 'existing/sfx/bird-water-tidewren-tide-lance' && asset.mediaType === 'audio');
  if (tideLance) auditions.set('bird-water-tidewren', tideLance);
  const holds = coverage.assets.filter(asset => asset.kind === 'identity-hold' && asset.status === 'blocked-missing-gallery-identity').length;
  return galleryPage('Thư viện Pet MVP', `<a href="/">← Asset Dashboard</a><h1>Thư viện Pet MVP</h1><p><a href="${galleryPath}/combat">Kế hoạch VFX và âm chiến đấu</a></p>
<a class="featured" href="${saberPath}"><img src="${saberImage('master-frame')}" alt=""><span><strong>Saber · Hạng S</strong>Xem đánh thường, kỹ năng và tuyệt kỹ</span></a>
<p>${holds} Pet bản đồ thường đang chờ gắn mẫu nhận diện riêng.</p>
${cardSection('Mẫu nguồn của Pet MVP', named, auditions)}<a href="${archivePath}">Kho tham khảo · mẫu hình thể và Off-rate S</a>`);
}

function saberPreview() {
  const actions = [['idle', 'Chờ'], ['nomal-attack', 'Đánh thường'], ['skill', 'Kỹ năng'], ['ultimate', 'Tuyệt kỹ']];
  const options = actions.map(([key, label]) => `<option value="${key}" data-image="${saberImage(key)}">${label}</option>`).join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Saber · Hạng S</title><link rel="stylesheet" href="${galleryPath}/style.css"><script defer src="${saberPath}.js"></script></head><body><a href="${galleryPath}">← Thư viện Pet MVP</a><h1>Saber · Hạng S</h1><p>Hoạt ảnh mẫu riêng tư. Các sheet cũ cần chỉnh trạng thái kiếm.</p><p><a href="/?collection=saber">Mở hàng sản xuất thủ công Saber</a></p><p><a href="${saberPath}/ultimate">Xem nhịp Tuyệt kỹ · 8 giây</a></p><label>Động tác <select id="action">${options}</select></label><canvas width="512" height="512" aria-label="Hoạt ảnh Saber"></canvas><button id="play" type="button" disabled>Phát</button> <button id="replay" type="button" disabled>Phát lại</button><p id="status" role="status">Đang tải…</p></body></html>`;
}

const releaseR02 = Object.fromEntries(Object.entries({
  'provider-original': '687b203640ad36f3cdfc6fac08f21b42ad5a344176b410de0616e468b8517ec4',
  'delivery-1920x1080': '271c023a2d995a5744cd63ebbb703be73040f2c6e1808ede00324dc85639c6ab',
  beam: '5a76dc78466dfd15965df0823edc1d181a79c0749a4a3cb0e8e093b44f3fb25a',
  impact: 'c426e23cfe1e246e101c1923f5786f7864051de416189f1d949552af46a7ca02',
  motes: 'ffd649dcbda048983e36a5fa45af687617a9cb301e73cae1f3086fe99b93f091',
}).map(([file, sha]) => [file, studySource('09_VFX/vfx-ultimate-beam-and-impact/r02/' + file + '.png', sha)]));

function saberUltimateStudy(legacy) {
  const r02Downloads = [
    ['Krita R02', studySource('09_VFX/vfx-ultimate-beam-and-impact/r02/saber-effects-r02.kra', '516b2e049af6bcaa4497b33b26a7486ea14084b326ed8a987001ba0faba65fa0')],
    ['Blender R02', studySource('09_VFX/vfx-ultimate-beam-and-impact/r02/saber-effects-r02.blend', '73535edac6a8187f54c5b99be2d38041b9735127abdfd22e330d875f5a5841ca')],
    ['Xem bản render 1,5 giây', studySource('09_VFX/vfx-ultimate-beam-and-impact/r02/saber-effects-r02.mp4', 'a70d41e28be724d17712f324a3b69af8753b9d53c38d780668b228e804e6f70d')],
  ].map(([label, href]) => `<a href="${href}">${label}</a>`).join(' · ');
  const aura = studySource('16_REVISIONS/vfx-golden-aura/r02-original.png', 'fbca36b8dc46e6f116307f1bdc1c4c564fca25e558bc726b09e17a87e16a0042');
  const glow = studySource('16_REVISIONS/vfx-sword-glow/r02-original.png', '289683491a7f469be788d47c76254650f2335958f3fba261e37dd5821071307c');
  const beam = studySource('09_VFX/vfx-ultimate-beam-and-impact/r01-original.png', '23fdec6d8b26884f4e1a8587088dd4ac128dd42bd011e91000bd72587dfb6050');
  const release = legacy ? `data-beam="${beam}"` :
    `data-beam="${releaseR02.beam}" data-impact="${releaseR02.impact}" data-motes="${releaseR02.motes}"`;
  const combat = studySource('01_REFERENCES/owner-saber/master-combat.png', '6d833ceb041ba4b078073e546e82091f2c435a2c552998616f9303dc6fb7bd0b');
  const vortex = studySource('10_VIDEOS/video-gold-vortex/r01-original.mp4', 'f95d3f3cc7a113e15cabdea4615a2e97fd452cb1fc2b5beb7a6a9721d0c37b78');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Saber · Nhịp Tuyệt kỹ</title><link rel="stylesheet" href="${galleryPath}/style.css"><script type="module" src="${saberPath}/ultimate.js"></script></head>
<body><a href="${saberPath}">← Saber · Hạng S</a><h1>Saber · Nhịp Tuyệt kỹ</h1><p>Bản dựng riêng tư từ các lớp ảnh. Tua đến 5,22 giây để xem tia rời mũi kiếm, rồi đến 5,44 giây để xem lớp va chạm xuất hiện ở mục tiêu.</p>
<p>Hiệu ứng phóng · <strong class="revision">${legacy ? 'R01 · Meshy' : 'R02 · Gemini'}</strong> · <a id="compare" href="${saberPath}/ultimate?beam=${legacy ? 'r02' : 'r01'}">So sánh ${legacy ? 'R02' : 'R01'} tại cùng thời điểm</a></p>
<div class="study-grid"><figure><canvas width="960" height="560" data-sheet="${saberImage('ultimate')}" data-aura="${aura}" data-glow="${glow}" ${release} aria-label="Saber thi triển Tuyệt kỹ"></canvas><figcaption id="pose">Đang tải tư thế…</figcaption></figure>
<details id="flow-reference"><summary>Đối chiếu phim tham khảo của Flow</summary><figure><video width="1280" height="720" muted playsinline preload="none" data-src="${vortex}" aria-label="Phim tham khảo xoáy sáng"></video><figcaption>Phim gốc dùng đối chiếu chuyển động xoáy ở cùng mốc thời gian.</figcaption></figure></details></div>
<div class="transport"><button id="play" disabled>Phát</button><button id="replay" disabled>Phát lại</button><label>Thời gian <input id="time" type="range" min="0" max="8" step="0.01" value="0" disabled></label><output id="clock" for="time">0.00 / 8.00 s</output></div>
<p><a href="/?asset=reference/saber-beam-layers">Dự án Krita R01</a> · <a href="/?asset=reference/saber-beam-template">Template Blender R01</a></p>
<p id="status" role="status">Đang tải nguồn…</p><p>Hai dải sáng từ mẫu R02 xoay và dâng quanh Saber khi tụ lực, rồi tan khi phóng. Viền kiếm dùng bản R02. ${legacy ? 'R01 dùng tấm Meshy; đuôi tia chạm mép trái.' : 'R02 dùng ba lớp RGBA riêng cho tia, va chạm và hạt tàn. Dấu của nhà cung cấp được giữ trên lớp hạt.'}</p><p>Nguồn R02 · <a href="${releaseR02['provider-original']}">Bản gốc 2752×1536</a> · <a href="${releaseR02['delivery-1920x1080']}">Bản 1920×1080</a></p>
<figure id="am-goc-flow"><figcaption>Âm gốc của cảnh xoáy vàng · Google Flow, 8 giây</figcaption><audio controls preload="none" aria-label="Nghe âm gốc cảnh xoáy vàng" src="${studySource('13_PROCESSED/video-gold-vortex/r01/provider-audio.wav', 'bdd173063ebd082e1adfb439434cba8d0cc590dec69cf236364ed60f402eca47')}"></audio></figure>
<p>Nguồn dựng R02 · ${r02Downloads}</p><p><a href="${combat}">Mốc va chạm trên bố cục gốc</a> · móng trước phía dưới bên phải của Spectral Dragon.</p></body></html>`;
}

export async function servePetGallery(request, response, url, galleryRoot, coveragePath = process.env.COVERAGE_PATH ?? new URL('../../config/mvp-asset-coverage.json', import.meta.url)) {
  const route = url.pathname;
  if (route !== galleryPath && !route.startsWith(galleryPath + '/')) return false;
  function send(status, type, data) {
    response.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(data), 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : data);
    return true;
  }
  const unavailable = () => send(404, 'text/plain; charset=utf-8', 'Không tìm thấy mẫu.');
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.setHeader('Allow', 'GET, HEAD');
    return send(405, 'text/plain; charset=utf-8', 'Thư viện chỉ có thể đọc.');
  }
  if (route === galleryPath + '/style.css') return send(200, 'text/css; charset=utf-8', styles);
  if (route === galleryPath + '/combat.js') return send(200, 'text/javascript; charset=utf-8', await readFile(new URL('./public/combat-plan.js', import.meta.url)));
  if (route === galleryPath + '/combat') return send(200, 'text/html; charset=utf-8', await combatPlan());
  if (route === saberPath) return send(200, 'text/html; charset=utf-8', saberPreview());
  if (route === saberPath + '/ultimate') return send(200, 'text/html; charset=utf-8', saberUltimateStudy(url.searchParams.get('beam') === 'r01'));
  if (route === saberPath + '/ultimate.js') return send(200, 'text/javascript; charset=utf-8',
    await readFile(new URL('./public/saber-ultimate.js', import.meta.url)));
  if (route === saberPath + '.js') {
    const script = await readFile(new URL('./public/saber-preview.js', import.meta.url));
    return send(200, 'text/javascript; charset=utf-8', script);
  }
  const imageId = route.match(/^\/gallery\/mvp-pets\/image\/([a-z0-9][a-z0-9-]*)$/)?.[1];
  if (!galleryRoot || (!imageId && route !== galleryPath && route !== archivePath)) return unavailable();
  try {
    const root = await realpath(galleryRoot);
    const manifest = await readRegular(root, 'review-all.html');
    if (!manifest) return unavailable();
    const cards = parseCards(manifest.toString('utf8'));
    if (route === archivePath) return send(200, 'text/html; charset=utf-8', referenceGallery(cards));
    if (route === galleryPath) {
      const coverage = JSON.parse(await readFile(coveragePath, 'utf8'));
      return send(200, 'text/html; charset=utf-8', renderGallery(cards, coverage));
    }
    const card = cards.find(entry => entry.id === imageId);
    if (!card) return unavailable();
    const bytes = await readRegular(root, card.src);
    if (!bytes) return unavailable();
    if (createHash('sha256').update(bytes).digest('hex') !== card.sha) {
      return send(409, 'text/plain; charset=utf-8', 'Ảnh khác với bản trong danh mục.');
    }
    return send(200, 'image/png', bytes);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return unavailable();
    return send(500, 'text/plain; charset=utf-8', 'Không đọc được danh mục Pet.');
  }
}
