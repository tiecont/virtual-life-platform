/* global FormData, Option, URLSearchParams, localStorage, navigator */
const byId = id => document.getElementById(id);
const assetForm = byId('asset-form');
const folderForm = byId('folder-form');
const folderDialog = byId('folder-dialog');
const folderPicker = byId('folder');
const folderFilter = byId('folder-filter');
const statusFilter = byId('status-filter');
const checklistKey = 'aetheria-creative-checklist';

let library = { assets: [], folders: [''] };
let selected = null;
let initialized = false;
let copyTimer = null;
const saberCollection = new URL(window.location.href).searchParams.get('collection') === 'saber';

const endpoint = (route, path) => route + '?' + new URLSearchParams({ path });
const stateLabels = { synced: 'Đã xác minh trên S3', pending: 'Chờ đồng bộ S3', missing: 'Thiếu tệp ảnh' };
const validRefPath = /^(artifacts|assets)\/[a-zA-Z0-9_./-]+$/;
const providerRoutes = new Map([
  ['image', [
    ['1. Meshy', 'https://www.meshy.ai/workspace'],
    ['2. Tripo Studio', 'https://studio.tripo3d.ai/'],
    ['3. Gemini Pro (dự phòng)', 'https://gemini.google.com/'],
  ]],
  ['audio', [['Mondo Sónico · kiểm tra xuất âm riêng', 'https://flow.google.com/shared/tool/3bc30441-f559-4ab8-a1b7-6e7046613ad2']]],
  ['music', [['Gemini Music', 'https://gemini.google.com/']]],
  ['video', [['Google Flow', 'https://flow.google.com/']]],
]);
const productionLabels = {
  ready: 'Sẵn sàng', 'blocked-dependency': 'Chờ tham chiếu đã duyệt', 'blocked-owner-decision': 'Chờ chủ sở hữu',
  'blocked-missing-gallery-identity': 'Chưa có ảnh định danh trong gallery MVP',
  'blocked-atlas-qualification': 'Chờ kiểm tra atlas thử nghiệm', 'stale-dependency': 'Cần duyệt lại nguồn', retired: 'Đã lưu trữ', 'historical-reference': 'Tham chiếu lịch sử',
  'blocked-provider-capability': 'Công cụ chưa đáp ứng', 'paused-owner-direction': 'Tạm dừng',
  'optional-enhancement': 'Tuỳ chọn', 'reuse-review': 'Duyệt để tái sử dụng', 'awaiting-review': 'Chờ duyệt',
  'revision-requested': 'Cần sửa', approved: 'Đã duyệt', reused: 'Tái sử dụng', missing: 'Thiếu tệp',
};

function productionState(asset) {
  if (asset.status === 'historical-reference') return asset.status;
  if (asset.kind === 'reuse') return !asset.available ? 'missing' : asset.sourceChanged ? 'stale-dependency' :
    ({ approved: 'reused', rejected: 'revision-requested' }[asset.review?.status] ?? 'reuse-review');
  return asset.productionState ?? (asset.review?.status === 'approved' ? 'approved' : asset.image ? 'awaiting-review' : 'ready');
}

function assetEntries() {
  return saberCollection ? library.assets.filter(asset => asset.meta?.saberManual)
    : [...library.assets, ...(library.reuse ?? [])];
}

function setAssetBookmark(path = null) {
  const url = new URL(window.location.href);
  if (url.searchParams.get('asset') === path) return;
  if (path === null) url.searchParams.delete('asset');
  else url.searchParams.set('asset', path);
  window.history.replaceState(window.history.state, '', url);
}

const validHex = /^#[0-9a-fA-F]{6}$/;

function loadChecklistState() {
  try {
    return JSON.parse(localStorage.getItem(checklistKey) || '{}');
  } catch {
    return {};
  }
}

function saveChecklistState(state) {
  try {
    localStorage.setItem(checklistKey, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted contexts.
  }
}

async function api(url, body) {
  const response = await fetch(url, body ? { method: 'POST', body } : undefined);
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

function message(text, failed = false) {
  byId('message').textContent = text;
  byId('message').classList.toggle('error', failed);
}

function updatePromptStats() {
  const text = byId('prompt').value;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  byId('prompt-stats').textContent = `${text.length} ký tự · ${words} từ`;
}

function populateFolderFilter() {
  const previous = folderFilter.value;
  const counts = new Map();
  for (const asset of assetEntries()) {
    const slash = asset.path.lastIndexOf('/');
    const topFolder = slash === -1 ? '' : asset.path.slice(0, slash);
    const rootFolder = asset.path.includes('/') ? asset.path.split('/')[0] : '';
    if (topFolder) counts.set(topFolder, (counts.get(topFolder) || 0) + 1);
    if (rootFolder && rootFolder !== topFolder) counts.set(rootFolder, (counts.get(rootFolder) || 0) + 1);
  }
  const options = [new Option(`Tất cả thư mục (${assetEntries().length})`, '')];
  for (const folder of [...counts.keys()].sort()) {
    options.push(new Option(`${folder} (${counts.get(folder)})`, folder));
  }
  folderFilter.replaceChildren(...options);
  folderFilter.value = [...counts.keys()].includes(previous) ? previous : '';
}

function renderSaberCollection() {
  const panel = byId('saber-collection');
  const review = library.saberManual;
  if (!saberCollection || !review) return;
  panel.hidden = false;
  const images = library.assets.filter(asset => asset.meta?.saberManual?.assignment === 'OWNER_IMAGE_GENERATION').length;
  const videos = assetEntries().length - images;
  byId('saber-summary').textContent = `${images} mục ảnh · ${videos} video tham khảo tùy chọn. Bắt đầu với standby giấu kiếm.`;
  byId('saber-reuse').replaceChildren(...review.reuse.map(({id, note}) => {
    const reference = library.reuse.find(asset => asset.id === id);
    const item = document.createElement('li');
    if (reference?.available && !reference.sourceChanged) {
      const link = document.createElement('a');
      link.href = endpoint('/api/reference', reference.referencePath) + '&sha=' + reference.sourceSha256;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = reference.name;
      item.append(link);
    } else {
      item.textContent = (reference?.name ?? id) + ' · Chưa có tệp khớp';
    }
    const description = document.createElement('p');
    description.textContent = note;
    item.append(description);
    return item;
  }));
  byId('saber-technical').replaceChildren(...review.technical.map(task => {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = task.name;
    const description = document.createElement('p');
    description.textContent = task.assignment + ' · ' + task.work;
    item.append(name, description);
    return item;
  }));
}

function renderList() {
  const query = byId('search').value.trim().toLowerCase();
  const folder = folderFilter.value;
  const status = statusFilter.value;
  const items = assetEntries().filter(asset => {
    if (folder && !asset.path.startsWith(folder + '/')) return false;
    if (status !== 'all' && productionState(asset) !== status) return false;
    if (!query) return true;
    const haystack = [
      asset.name,
      asset.path,
      asset.meta?.category ?? '',
      asset.meta?.styleLock ?? '',
      asset.prompt ?? '',
    ].join(' ').toLowerCase();
    return haystack.includes(query);
  });

  const order = asset => asset.meta?.saberManual?.order ?? asset.order ?? (asset.kind === 'reuse' ? 0 : 99999);
  items.sort((a, b) => order(a) - order(b) || a.path.localeCompare(b.path));

  byId('list-count').textContent = `Hiển thị ${items.length} / ${assetEntries().length} asset`;

  let lastStage;
  byId('asset-list').replaceChildren(...items.flatMap(asset => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'asset-item';
    button.setAttribute('aria-pressed', String(selected?.path === asset.path));

    const header = document.createElement('div');
    header.className = 'asset-item-head';
    const name = document.createElement('strong');
    name.textContent = asset.name;
    header.append(name);
    if (asset.meta?.priority) {
      const badge = document.createElement('em');
      badge.className = 'mini-badge';
      badge.textContent = asset.meta.priority;
      header.append(badge);
    }

    const sub = document.createElement('span');
    const statusText = productionLabels[productionState(asset)];
    const ratioText = asset.meta?.aspectRatio ? ` · ${asset.meta.aspectRatio}` : '';
    sub.textContent = `${asset.path}${ratioText} · ${statusText}`;

    button.append(header, sub);
    button.onclick = () => edit(asset);
    item.append(button);
    const manual = asset.meta?.saberManual;
    if (!saberCollection || manual.stage === lastStage) return [item];
    lastStage = manual.stage;
    const heading = document.createElement('li');
    heading.className = 'meta-label';
    heading.textContent = manual.stage + ' · ' + manual.stageName;
    return [heading, item];
  }));

  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'empty-item';
    empty.textContent = (query || folder || status !== 'all')
      ? 'Không có asset phù hợp bộ lọc.'
      : 'Chưa có asset trong thư mục này.';
    byId('asset-list').append(empty);
  }
}

function makePill(text, className = 'pill') {
  const pill = document.createElement('span');
  pill.className = className;
  pill.textContent = text;
  return pill;
}

function renderMeta(asset) {
  const panel = byId('meta-panel');
  const meta = asset?.meta;
  if (!meta) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;

  const statusNote = byId('meta-status-note');
  if (meta.statusNote || asset.missingGalleryIdentity) {
    statusNote.textContent = meta.statusNote || 'Chờ ảnh định danh của Pet.';
    if (asset.missingGalleryIdentity) {
      const link = document.createElement('a');
      link.href = '/gallery/mvp-pets';
      link.textContent = 'Xem danh sách hình Pet MVP';
      statusNote.append(' ', link);
    }
    statusNote.hidden = false;
  } else {
    statusNote.hidden = true;
  }

  const pills = [];
  if (meta.priority) pills.push(makePill(meta.priority, 'pill pill-priority'));
  if (meta.provider) pills.push(makePill('Đề xuất của catalog · ' + meta.provider));
  if (meta.aspectRatio) pills.push(makePill('Tỷ lệ ' + meta.aspectRatio));
  if (meta.resolution) pills.push(makePill(meta.resolution));
  if (meta.background) pills.push(makePill('Nền: ' + meta.background));
  if (meta.styleLock) pills.push(makePill(meta.styleLock));
  if (Array.isArray(meta.dependsOn) && meta.dependsOn.length) pills.push(makePill('Phụ thuộc: ' + meta.dependsOn.join(', ')));
  pills.push(makePill(productionLabels[productionState(asset)]));
  if (asset.prerequisites?.length) pills.push(makePill('Chờ duyệt: ' + asset.prerequisites.join(', ')));
  if (asset.missingReferences?.length) pills.push(makePill('Thiếu tham chiếu: ' + asset.missingReferences.join(', ')));
  if (asset.baselinePrompt && asset.prompt !== asset.baselinePrompt) pills.push(makePill('Prompt chủ sở hữu'));
  if (asset.staleInputs) pills.push(makePill('Tệp tải lên cần xác minh lại nguồn và prompt'));
  byId('meta-pills').replaceChildren(...pills);

  const palette = Array.isArray(meta.palette) ? meta.palette.filter(hex => validHex.test(hex)) : [];
  byId('meta-palette-wrap').hidden = !palette.length;
  byId('meta-palette').replaceChildren(...palette.map(hex => {
    const chip = document.createElement('span');
    chip.className = 'swatch';
    const dot = document.createElement('i');
    dot.className = 'swatch-dot swatch-' + hex.slice(1).toLowerCase();
    const label = document.createElement('code');
    label.textContent = hex.toUpperCase();
    chip.append(dot, label);
    return chip;
  }));

  const manual = meta.saberManual;
  byId('manual-job').hidden = !manual;
  if (manual) {
    byId('manual-purpose').textContent = manual.purpose;
    byId('manual-output').textContent = [meta.outputContract, 'Tên file ' + meta.sourceFile, 'Lưu tại ' + meta.destination].join(' · ');
    byId('manual-rejection').textContent = 'Cần sửa nếu ' + meta.rejection;
    byId('manual-correction').value = manual.correction;
    byId('copy-correction').disabled = Boolean(asset.hasInputs && !asset.inputVersions);
  }
  const entries = asset.previewReferences ?? meta.references;
  const refs = Array.isArray(entries)
    ? entries.filter(ref => typeof ref?.path === 'string' && validRefPath.test(ref.path) && !ref.path.includes('..'))
    : [];
  byId('meta-refs-wrap').hidden = !refs.length;
  byId('meta-refs').replaceChildren(...refs.map((ref, index) => {
    const input = asset.inputVersions?.references.find(entry => ref.assetId ? entry.assetId === ref.assetId : entry.path === ref.path);
    const referencePath = input?.path ?? ref.path;
    let archiveUrl = referencePath.startsWith('assets/creative/') ? endpoint('/api/image', ref.assetId) : endpoint('/api/reference', referencePath);
    const pinnedHash = input?.sha256 ?? ref.sha256;
    if (pinnedHash) archiveUrl += '&sha=' + pinnedHash;
    const previewAvailable = !ref.unavailable && (!manual || !ref.assetId || Boolean(pinnedHash));
    const card = document.createElement('div');
    card.className = 'ref-card';

    const thumbLink = document.createElement('a');
    thumbLink.href = archiveUrl;
    thumbLink.target = '_blank';
    thumbLink.rel = 'noopener noreferrer';
    const img = document.createElement('img');
    if (previewAvailable) img.src = archiveUrl;
    img.alt = ref.label || ref.path;
    img.loading = 'lazy';
    thumbLink.append(img);

    const body = document.createElement('div');
    body.className = 'ref-info';
    const title = document.createElement('strong');
    title.textContent = (manual ? (index + 1) + '. ' : '') + (ref.label || ref.path.split('/').pop());
    const role = document.createElement('span');
    role.textContent = (ref.role || ref.path) + (ref.candidate ? ' · Bản tải lên đang chờ duyệt.' : '');
    if (!previewAvailable) role.textContent += ref.assetId ? ' · Chờ tệp từ mục phụ thuộc.' : ' · Thiếu tệp khớp.';
    const links = document.createElement('div');
    links.className = 'ref-links';
    const view = document.createElement('a');
    view.href = archiveUrl;
    view.target = '_blank';
    view.rel = 'noopener noreferrer';
    view.textContent = 'Xem lớn';
    const dl = document.createElement('a');
    dl.href = archiveUrl;
    dl.download = ref.path.split('/').pop();
    dl.textContent = 'Tải ảnh';
    if (previewAvailable) links.append(view, dl);
    else if (ref.assetId) {
      const job = document.createElement('a');
      job.href = '/?' + new URLSearchParams({collection: 'saber', asset: ref.assetId});
      job.textContent = 'Mở mục phụ thuộc';
      links.append(job);
    }
    body.append(title, role, links);

    if (previewAvailable) card.append(thumbLink);
    card.append(body);
    return card;
  }));

  byId('meta-workflow-wrap').hidden = !meta.workflowNotes;
  byId('meta-workflow').textContent = meta.workflowNotes || '';

  const checks = Array.isArray(meta.checklist) ? meta.checklist : [];
  byId('meta-checklist-wrap').hidden = !checks.length;
  const savedChecks = loadChecklistState();
  const assetChecks = savedChecks[asset.path] || {};
  byId('meta-checklist').replaceChildren(...checks.map((text, index) => {
    const li = document.createElement('li');
    const label = document.createElement('label');
    label.className = 'check-row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!assetChecks[index];
    input.onchange = () => {
      const latest = loadChecklistState();
      const row = latest[asset.path] || {};
      row[index] = input.checked;
      latest[asset.path] = row;
      saveChecklistState(latest);
    };
    const span = document.createElement('span');
    span.textContent = text;
    label.append(input, span);
    li.append(label);
    return li;
  }));
}

async function refresh(folder = folderPicker.value) {
  library = await api('/api/library');
  folderPicker.replaceChildren(...library.folders.map(value => new Option(value || 'assets/creative', value)));
  folderPicker.value = library.folders.includes(folder) ? folder : '';
  populateFolderFilter();
  renderSaberCollection();
  renderList();
  if (!initialized && !selected) {
    initialized = true;
    const assets = assetEntries();
    const requested = new URL(window.location.href).searchParams.get('asset');
    const asset = assets.find(entry => entry.path === requested);
    if (!asset) setAssetBookmark();
    const first = saberCollection ? assets.find(item => item.meta.saberManual.order === 1) : library.assets[0] ?? assets[0];
    edit(asset ?? first, false);
  }
}

function waitingForManualInputs(asset) {
  return Boolean(asset?.meta?.saberManual && asset.hasInputs && !asset.inputVersions);
}

function renderProviderRouting(asset, reviewOnly) {
  const mediaType = asset?.meta?.mediaType;
  const status = asset ? productionState(asset) : '';
  const generationRoute = asset && !reviewOnly && status !== 'reused' && !status.startsWith('paused-');
  const manual = asset?.meta?.saberManual;
  const imageGuide = generationRoute && mediaType === 'image' && !manual;
  const guide = byId('image-provider-guide');
  guide.hidden = !imageGuide;
  const prompt = byId('prompt');
  if (imageGuide) prompt.setAttribute('aria-describedby', guide.id);
  else prompt.removeAttribute('aria-describedby');

  const canInspectAudioTool = mediaType === 'audio' && status === 'blocked-provider-capability';
  const routes = !generationRoute || (status.startsWith('blocked-') && !canInspectAudioTool) ? []
    : manual && mediaType === 'image' ? [['Gemini Image', 'https://gemini.google.com/']]
    : providerRoutes.get(mediaType) ?? [];
  const links = byId('provider-links');
  links.hidden = !routes.length;
  links.replaceChildren(...routes.map(([label, href]) => {
    const link = document.createElement('a');
    link.className = 'btn-link';
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label + ' ↗';
    return link;
  }));
}

function edit(asset = null, updateBookmark = true) {
  selected = asset;
  if (updateBookmark) setAssetBookmark(asset?.path);
  const folder = folderPicker.value;
  assetForm.reset();
  folderPicker.value = folder;
  byId('editor-title').textContent = asset ? asset.name : 'Tạo prompt asset';
  byId('destination').hidden = !!asset;
  byId('asset-id').disabled = !!asset;
  byId('name').value = asset?.name ?? '';
  byId('prompt').value = asset?.prompt ?? '';
  updatePromptStats();
  renderMeta(asset);
  byId('current').hidden = !asset;
  const image = asset?.image;
  const reuse = asset?.kind === 'reuse';
  const missingIdentity = asset?.missingGalleryIdentity;
  const reviewOnly = reuse || asset?.kind === 'reuse-task' || asset?.productionState === 'retired' || missingIdentity;
  byId('creative-edit').hidden = reviewOnly;
  renderProviderRouting(asset, reviewOnly);
  byId('baseline-wrap').hidden = !asset?.baselinePrompt || asset.baselinePrompt === asset.prompt;
  byId('baseline-prompt').value = asset?.baselinePrompt ?? '';
  byId('copy').hidden = reviewOnly || Boolean(asset?.hasInputs && !asset.inputVersions);
  const waitingForInputs = waitingForManualInputs(asset);
  byId('image').disabled = waitingForInputs;
  byId('image-hint').textContent = waitingForInputs ? 'Lưu nguồn và duyệt các mục phụ thuộc trước khi tải bản tạo.'
    : 'PNG, JPEG, WebP, WAV, MP3, OGG, MP4, WebM · tối đa 64 MiB';
  byId('image-path').textContent = asset?.referencePath ?? image?.path ?? asset?.meta?.destination ?? '';
  byId('s3-key').textContent = image ? stateLabels[image.status] + (image.s3Key ? ' · ' + image.s3Key : '') : '';
  byId('asset-note').textContent = asset?.notes ?? '';
  const sourceDownload = byId('source-download');
  sourceDownload.hidden = !(reuse && asset.mediaType === 'source-project' && asset.available && !asset.sourceChanged);
  sourceDownload.removeAttribute('href');
  if (!sourceDownload.hidden) sourceDownload.href = endpoint('/api/reference', asset.referencePath) + '&sha=' + asset.sha256;
  const preview = byId('preview');
  byId('media-preview')?.remove();
  const extension = image?.extension ?? asset?.referencePath?.split('.').pop();
  const imageAvailable = reuse ? asset.available && ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'ogg', 'wav', 'mp3'].includes(extension) : Boolean(image?.sha256);
  const isVideo = ['mp4', 'webm'].includes(extension);
  const isAudio = ['wav', 'mp3', 'ogg'].includes(extension);
  const source = reuse ? endpoint('/api/reference', asset.referencePath) :
    asset ? endpoint('/api/image', asset.path) + '&sha=' + (image?.sha256 ?? '') : '';
  preview.hidden = !imageAvailable || isAudio || isVideo;
  preview.removeAttribute('src');
  if (imageAvailable && (isAudio || isVideo)) {
    const media = document.createElement(isVideo ? 'video' : 'audio');
    media.id = 'media-preview';
    media.controls = true;
    media.preload = 'metadata';
    media.src = source;
    preview.after(media);
  } else if (imageAvailable) {
    preview.src = source;
  }
  byId('retry').hidden = reuse || !image?.sha256;
  byId('submit').hidden = reviewOnly;
  byId('review-panel').hidden = !asset || missingIdentity || asset.kind === 'reuse-task' || (reuse && (!asset.available || asset.status === 'historical-reference'));
  byId('review-status').value = asset?.review?.status ?? 'pending';
  byId('review-note').value = asset?.review?.note ?? '';
  const history = byId('revision-history');
  history.hidden = !asset?.revisionHistory?.length;
  byId('revision-list').replaceChildren(...(asset?.revisionHistory ?? []).slice().reverse().map(entry => {
    const item = document.createElement('li');
    item.textContent = [entry.updatedAt, entry.revision, entry.review?.status, entry.mediaSha256].filter(Boolean).join(' · ');
    if (!reuse && entry.promptSha256) {
      const download = document.createElement('a');
      download.href = endpoint('/api/revision', asset.path) + '&revision=' + encodeURIComponent(entry.revision);
      download.textContent = 'Tải phiên bản';
      item.append(' · ', download);
    }
    return item;
  }));
  const candidate = byId('reuse-candidate');
  candidate.hidden = !asset?.reuseCandidate;
  candidate.onclick = () => edit(library.reuse.find(entry => entry.id === asset.reuseCandidate));
  const commentsWrap = byId('comments-wrap');
  if (asset) {
    commentsWrap.hidden = false;
    const list = byId('comments-list');
    list.replaceChildren(...(asset.ownerComments ?? []).map(comment => {
      const li = document.createElement('li');
      li.textContent = comment.at + ' · ' + comment.text;
      return li;
    }));
  } else {
    commentsWrap.hidden = true;
  }
  renderList();
  message('');
}

byId('create').onclick = () => {
  initialized = true;
  edit();
  byId('asset-id').focus();
};
byId('export').onclick = async () => {
  try {
    const data = await api('/api/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aetheria-asset-manifest.json';
    a.click();
    URL.revokeObjectURL(url);
    message('Đã xuất manifest.');
  } catch (error) {
    message(error.message, true);
  }
};

async function ownerUpdate(route, fields, success) {
  if (!selected) return;
  const current = selected;
  const body = new FormData();
  body.set('revision', current.revision);
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  try {
    await api(endpoint(current.kind === 'reuse' ? '/api/reuse-review' : route, current.path), body);
    await refresh();
    edit(assetEntries().find(asset => asset.path === current.path));
    message(success);
  } catch (error) {
    message(error.message, true);
  }
}

byId('add-comment').onclick = () => {
  const comment = byId('comment').value.trim();
  if (comment) void ownerUpdate('/api/comment', { comment }, 'Đã thêm nhận xét.');
};
byId('save-review').onclick = () => void ownerUpdate('/api/review', {
  status: byId('review-status').value, note: byId('review-note').value.trim(),
}, 'Đã lưu quyết định duyệt.');

byId('search').oninput = renderList;
folderFilter.onchange = renderList;
statusFilter.onchange = renderList;
byId('prompt').oninput = updatePromptStats;

const inputKey = asset => 'creative-inputs:' + asset.path;

byId('copy').onclick = async () => {
  let prompt = byId('prompt').value;
  if (!prompt) return message('Chưa có prompt để sao chép.');
  if (selected?.hasInputs && !selected.inputVersions) return message('Chờ tham chiếu đã duyệt trước khi sao chép.', true);
  if (selected?.inputVersions) {
    if (prompt !== selected.prompt.replace(/\r\n?/g, '\n')) return message('Lưu prompt đã sửa trước khi sao chép.', true);
    prompt = selected.prompt;
    localStorage.setItem(inputKey(selected), JSON.stringify(selected.inputVersions));
  }
  try {
    await navigator.clipboard.writeText(prompt);
    message('Đã sao chép prompt.');
    byId('copy').textContent = 'Đã sao chép ✓';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { byId('copy').textContent = 'Sao chép prompt'; }, 1600);
  } catch {
    byId('prompt').select();
    message('Prompt đã được chọn. Dùng Ctrl+C để sao chép.');
  }
};

byId('copy-correction').onclick = async () => {
  if (!selected?.inputVersions) return;
  const correction = byId('manual-correction');
  localStorage.setItem(inputKey(selected), JSON.stringify(selected.inputVersions));
  try {
    await navigator.clipboard.writeText(correction.value);
    message('Đã sao chép prompt sửa.');
  } catch {
    correction.select();
    message('Prompt sửa đã được chọn. Dùng Ctrl+C để sao chép.');
  }
};

function busy(value) {
  for (const control of document.querySelectorAll('#asset-form input, #asset-form textarea, #asset-form select, #asset-form button, #create, .asset-item')) {
    control.disabled = value || (control.id === 'asset-id' && !!selected) ||
      (control.id === 'image' && waitingForManualInputs(selected));
  }
}

async function save(url, body) {
  busy(true);
  message('Đang xử lý…');
  try {
    const result = await api(url, body);
    await refresh();
    edit(assetEntries().find(asset => asset.path === result.asset.path) ?? result.asset);
    message(result.syncError ?? (url.startsWith('/api/sync') ? 'Đã xác minh tệp trên S3.' : 'Đã lưu cục bộ.'), !!result.syncError);
  } catch (error) {
    message(error.message, true);
  } finally {
    busy(false);
  }
}

assetForm.onsubmit = event => {
  event.preventDefault();
  const data = new FormData(assetForm);
  if (selected) {
    data.set('revision', selected.revision);
    const captured = localStorage.getItem(inputKey(selected));
    if (captured && data.get('image')?.size) data.set('inputVersions', captured);
  }
  void save(selected ? endpoint('/api/asset', selected.path) : '/api/asset', data);
};
byId('retry').onclick = () => void save(endpoint('/api/sync', selected.path), new FormData());
byId('add-folder').onclick = () => {
  folderForm.reset();
  byId('folder-parent').textContent = 'assets/creative/' + folderPicker.value;
  byId('folder-message').textContent = '';
  folderDialog.showModal();
};
byId('cancel-folder').onclick = () => folderDialog.close();
folderForm.onsubmit = async event => {
  event.preventDefault();
  const button = folderForm.querySelector('[type=submit]');
  const data = new FormData(folderForm);
  data.set('parent', folderPicker.value);
  button.disabled = true;
  try {
    const result = await api('/api/folder', data);
    await refresh(result.folder);
    folderDialog.close();
  } catch (error) {
    byId('folder-message').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

refresh().catch(error => message(error.message, true));
