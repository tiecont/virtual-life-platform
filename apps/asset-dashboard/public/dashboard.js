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

const endpoint = (route, path) => route + '?' + new URLSearchParams({ path });
const stateLabels = { synced: 'Đã xác minh trên S3', pending: 'Chờ đồng bộ S3', missing: 'Thiếu tệp ảnh' };
const validRefPath = /^01_REFERENCES\/[a-zA-Z0-9_./-]+$/;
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

function assetStatus(asset) {
  if (!asset.image) return 'no-image';
  return asset.image.status === 'synced' ? 'synced' : 'pending';
}

function populateFolderFilter() {
  const previous = folderFilter.value;
  const counts = new Map();
  for (const asset of library.assets) {
    const slash = asset.path.lastIndexOf('/');
    const topFolder = slash === -1 ? '' : asset.path.slice(0, slash);
    const rootFolder = asset.path.includes('/') ? asset.path.split('/')[0] : '';
    if (topFolder) counts.set(topFolder, (counts.get(topFolder) || 0) + 1);
    if (rootFolder && rootFolder !== topFolder) counts.set(rootFolder, (counts.get(rootFolder) || 0) + 1);
  }
  const options = [new Option(`Tất cả thư mục (${library.assets.length})`, '')];
  for (const folder of [...counts.keys()].sort()) {
    options.push(new Option(`${folder} (${counts.get(folder)})`, folder));
  }
  folderFilter.replaceChildren(...options);
  folderFilter.value = [...counts.keys()].includes(previous) ? previous : '';
}

function renderList() {
  const query = byId('search').value.trim().toLowerCase();
  const folder = folderFilter.value;
  const status = statusFilter.value;
  const items = library.assets.filter(asset => {
    if (folder && !asset.path.startsWith(folder + '/')) return false;
    if (status !== 'all' && assetStatus(asset) !== status) return false;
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

  byId('list-count').textContent = `Hiển thị ${items.length} / ${library.assets.length} asset`;

  byId('asset-list').replaceChildren(...items.map(asset => {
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
    const statusText = asset.image ? stateLabels[asset.image.status] : 'Chưa có ảnh';
    const ratioText = asset.meta?.aspectRatio ? ` · ${asset.meta.aspectRatio}` : '';
    sub.textContent = `${asset.path}${ratioText} · ${statusText}`;

    button.append(header, sub);
    button.onclick = () => edit(asset);
    item.append(button);
    return item;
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
  if (meta.statusNote) {
    statusNote.textContent = meta.statusNote;
    statusNote.hidden = false;
  } else {
    statusNote.hidden = true;
  }

  const pills = [];
  if (meta.priority) pills.push(makePill(meta.priority, 'pill pill-priority'));
  if (meta.provider) pills.push(makePill(meta.provider));
  if (meta.aspectRatio) pills.push(makePill('Tỷ lệ ' + meta.aspectRatio));
  if (meta.resolution) pills.push(makePill(meta.resolution));
  if (meta.background) pills.push(makePill('Nền: ' + meta.background));
  if (meta.styleLock) pills.push(makePill(meta.styleLock));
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

  const refs = Array.isArray(meta.references)
    ? meta.references.filter(ref => typeof ref?.path === 'string' && validRefPath.test(ref.path) && !ref.path.includes('..'))
    : [];
  byId('meta-refs-wrap').hidden = !refs.length;
  byId('meta-refs').replaceChildren(...refs.map(ref => {
    const archiveUrl = '/archive/' + ref.path.split('/').map(encodeURIComponent).join('/');
    const card = document.createElement('div');
    card.className = 'ref-card';

    const thumbLink = document.createElement('a');
    thumbLink.href = archiveUrl;
    thumbLink.target = '_blank';
    thumbLink.rel = 'noopener noreferrer';
    const img = document.createElement('img');
    img.src = archiveUrl;
    img.alt = ref.label || ref.path;
    img.loading = 'lazy';
    thumbLink.append(img);

    const body = document.createElement('div');
    body.className = 'ref-info';
    const title = document.createElement('strong');
    title.textContent = ref.label || ref.path.split('/').pop();
    const role = document.createElement('span');
    role.textContent = ref.role || ref.path;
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
    links.append(view, dl);
    body.append(title, role, links);

    card.append(thumbLink, body);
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
  renderList();
  if (!initialized && !selected && library.assets.length > 0) {
    initialized = true;
    edit(library.assets[0]);
  }
}

function edit(asset = null) {
  selected = asset;
  const folder = folderPicker.value;
  assetForm.reset();
  folderPicker.value = folder;
  byId('editor-title').textContent = asset ? asset.name : 'Tạo prompt asset';
  const openProvider = byId('open-provider');
  if (asset?.meta?.provider === 'Google Flow') {
    openProvider.href = 'https://labs.google/fx/tools/flow';
    openProvider.textContent = 'Mở Google Flow ↗';
  } else {
    openProvider.href = 'https://gemini.google.com/';
    openProvider.textContent = 'Mở Gemini ↗';
  }
  byId('destination').hidden = !!asset;
  byId('asset-id').disabled = !!asset;
  byId('name').value = asset?.name ?? '';
  byId('prompt').value = asset?.prompt ?? '';
  updatePromptStats();
  renderMeta(asset);
  byId('current').hidden = !asset;
  const image = asset?.image;
  byId('image-label').textContent = image ? 'Thay ảnh (tuỳ chọn)' : 'Ảnh tải lên (tuỳ chọn)';
  byId('image-hint').textContent = image
    ? 'Ảnh thay thế dùng cùng định dạng ' + image.extension.toUpperCase() + ' để giữ đường dẫn.'
    : 'PNG, JPEG hoặc WebP · tối đa 20 MiB';
  byId('image-path').textContent = asset ? (image?.path ?? 'assets/creative/' + asset.path + '/asset.json') : '';
  byId('s3-key').textContent = image ? stateLabels[image.status] + (image.s3Key ? ' · ' + image.s3Key : '') : '';
  byId('preview').hidden = !image?.sha256;
  if (image?.sha256) byId('preview').src = endpoint('/api/image', asset.path) + '&sha=' + image.sha256;
  else byId('preview').removeAttribute('src');
  byId('retry').hidden = !image?.sha256;
  renderList();
  message('');
}

byId('create').onclick = () => {
  initialized = true;
  edit();
  byId('asset-id').focus();
};
byId('search').oninput = renderList;
folderFilter.onchange = renderList;
statusFilter.onchange = renderList;
byId('prompt').oninput = updatePromptStats;

byId('copy').onclick = async () => {
  if (!byId('prompt').value) return message('Chưa có prompt để sao chép.');
  try {
    await navigator.clipboard.writeText(byId('prompt').value);
    message('Đã sao chép prompt thuần (sẵn sàng dán vào Gemini).');
    byId('copy').textContent = 'Đã sao chép ✓';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { byId('copy').textContent = 'Sao chép prompt'; }, 1600);
  } catch {
    byId('prompt').select();
    message('Prompt đã được chọn. Dùng Ctrl+C để sao chép.');
  }
};

function busy(value) {
  for (const control of document.querySelectorAll('#asset-form input, #asset-form textarea, #asset-form select, #asset-form button, #create, .asset-item')) {
    control.disabled = value || (control.id === 'asset-id' && !!selected);
  }
}

async function save(url, body) {
  busy(true);
  message('Đang lưu và kiểm tra S3…');
  try {
    const result = await api(url, body);
    await refresh();
    edit(result.asset);
    message(result.syncError ?? (result.asset.image ? 'Đã lưu vào repo và xác minh ảnh trên S3.' : 'Đã lưu prompt vào repo.'), !!result.syncError);
  } catch (error) {
    message(error.message, true);
  } finally {
    busy(false);
  }
}

assetForm.onsubmit = event => {
  event.preventDefault();
  const data = new FormData(assetForm);
  if (selected) data.set('revision', selected.revision);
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
