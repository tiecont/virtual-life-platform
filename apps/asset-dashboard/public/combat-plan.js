const selector = document.querySelector('#combat-subject');
const actions = document.querySelector('#combat-actions');
const status = document.querySelector('#combat-status');

const productionLabels = {
  planned: 'Đã lên kế hoạch',
  'required-generation': 'Chờ sản xuất',
  ready: 'Sẵn sàng sản xuất',
  'awaiting-review': 'Có tệp · chờ duyệt',
  approved: 'Đã duyệt tệp',
  reused: 'Đã duyệt tái sử dụng',
  'reuse-review': 'Có bản nghe hoặc xem thử · chờ duyệt',
  'historical-reference': 'Tư liệu lịch sử',
  'optional-enhancement': 'Tuỳ chọn',
  'blocked-missing-gallery-identity': 'Chờ mẫu nhận diện riêng',
  'blocked-provider-capability': 'Chờ công cụ phù hợp',
  'blocked-owner-decision': 'Chờ quyết định của chủ dự án',
  'blocked-dependency': 'Chờ tham chiếu đã duyệt',
  'blocked-atlas-qualification': 'Chờ kiểm tra atlas',
  'paused-owner-direction': 'Tạm dừng theo quyết định của chủ dự án',
  'stale-dependency': 'Cần kiểm lại nguồn',
  'revision-requested': 'Cần sửa',
  missing: 'Chưa có tệp',
  retired: 'Đã lưu trữ',
};

const phaseLabels = {
  anticipation: 'Lấy đà', release: 'Phóng', travel: 'Di chuyển', contact: 'Chạm',
  hold: 'Giữ', application: 'Áp dụng hiệu ứng', recovery: 'Thu thế và tan',
  'hp-hit': 'Nhận sát thương', 'shield-hit': 'Khiên nhận đòn', 'phase-change': 'Đổi pha', defeat: 'Bị hạ',
  'sword-damage': 'Kiếm gây sát thương', 'heart-heal': 'Tim hồi máu', 'shield-grant': 'Nhận khiên',
  'mana-gain': 'Nhận mana', 'rage-gain': 'Nhận nộ', 'special-mana': 'Ô đặc biệt cộng mana',
  'special-rage': 'Ô đặc biệt cộng nộ', 'nature-cleanse': 'Thiên nhiên thanh tẩy',
  'chill-armed': 'Chuẩn bị làm lạnh', 'chill-consumed': 'Tiêu hao làm lạnh', 'astral-upgrade': 'Tinh tú nâng cấp ô',
};

const slotLabels = {
  normal: 'Đánh thường', guard: 'Phòng thủ', skill: 'Kỹ năng', signature: 'Chiêu đặc trưng',
  ultimate: 'Tuyệt kỹ', fireZone: 'Vùng lửa', 'fire-zone': 'Vùng lửa',
};

const asList = value => Array.isArray(value) ? value : [];
const phaseName = phase => phaseLabels[phase] ?? phase;
const assetHref = id => '/?' + new window.URLSearchParams({asset: id});

function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function collection(title, items) {
  if (!items.length) return null;
  const list = node('ul');
  list.append(...items);
  const section = node('div');
  section.append(node('h4', title), list);
  return section;
}

function actualStatus(entry) {
  if (!entry) return;
  const {asset, reuse} = entry;
  if (!reuse) return asset.productionState;
  if (asset.status === 'historical-reference') return asset.status;
  if (!asset.available) return 'missing';
  if (asset.sourceChanged) return 'stale-dependency';
  if (asset.review?.status === 'approved') return 'reused';
  if (asset.review?.status === 'rejected') return 'revision-requested';
  return 'reuse-review';
}

function deliverable(index, {assetId, label, phase, trigger, status: planned, bindingStatus}) {
  const element = node('li');
  const prefix = label ?? phaseName(phase);
  const entry = index.get(assetId);
  if (prefix) element.append(node('strong', prefix + ' · '));
  if (entry) {
    const link = node('a', entry.asset.name ?? assetId);
    link.href = assetHref(assetId);
    element.append(link, node('small', ' · ' + assetId));
  } else if (assetId) {
    element.append(node('code', assetId));
  }
  const state = actualStatus(entry) ?? planned;
  element.append(node('p', productionLabels[state] ?? (assetId ? 'Chưa xuất hiện trong thư viện' : 'Chưa lập đầu việc')));
  if (bindingStatus && bindingStatus !== state && productionLabels[bindingStatus]) {
    element.append(node('p', 'Gắn vào trận · ' + productionLabels[bindingStatus]));
  }
  if (trigger) element.append(node('p', trigger));
  return element;
}

function movePhases(move, audio) {
  const authored = asList(move.phases);
  const listed = authored.length ? authored : audio.map(item => item.phase);
  return [...new Set(listed.filter(Boolean))].map(phaseName);
}

function renderMove(subject, move, index) {
  const entry = node('section');
  const label = move.label === 'Normal attack' || move.label === 'Guard' ? slotLabels[move.slot] : move.label;
  entry.append(node('h3', label ?? slotLabels[move.slot] ?? move.slot));
  if (move.skillId) entry.append(node('code', move.skillId));
  if (move.direction) entry.append(node('p', move.direction));
  const audio = asList(subject.audioDeliverables).filter(item =>
    item.slot === move.slot && (!item.skillId || item.skillId === move.skillId));
  const phases = movePhases(move, audio);
  entry.append(node('p', phases.length ? 'Các mốc áp dụng · ' + phases.join(' → ') : 'Các mốc riêng đang chờ xác định.'));

  const outputs = audio.map(row => deliverable(index, row));
  if (subject.production?.vfx) {
    outputs.unshift(deliverable(index, {assetId: subject.production.vfx, label: 'Tấm VFX dùng chung'}));
  }
  if (!audio.some(row => row.assetId) && subject.production?.sfx) {
    outputs.push(deliverable(index, {assetId: subject.production.sfx, label: 'Đề bài âm của Pet'}));
  }
  const production = collection('Tệp sản xuất theo sự kiện', outputs);
  if (production) entry.append(production);

  const auditionId = move.auditionId ?? audio.find(row => row.auditionId)?.auditionId;
  const reference = collection('Tư liệu duyệt', [
    ...(move.source ? [{assetId: move.source, label: 'Mẫu động tác'}] : []),
    ...(auditionId ? [{assetId: auditionId, label: 'Bản nghe thử toàn đòn'}] : []),
  ].map(row => deliverable(index, row)));
  if (reference) entry.append(reference);

  const proof = move.playVerification;
  const verified = proof?.status === 'verified';
  const verification = node('p', verified ? 'Đã kiểm trong trận · ' + (proof.label ?? move.label)
    : 'Chưa có bằng chứng kiểm trong trận cho đòn này.');
  verification.dataset.verification = verified ? 'verified' : 'pending';
  entry.append(verification);
  return entry;
}

function renderPet(subject, index) {
  const output = [];
  if (subject.availability === 'private-study') {
    const link = node('a', 'Xem bản duyệt nhịp riêng tư của Saber');
    link.href = '/gallery/mvp-pets/saber/ultimate';
    const paragraph = node('p');
    paragraph.append(link);
    output.push(paragraph);
  }
  if (subject.identity) {
    output.push(collection('Nguồn nhận diện', [deliverable(index, {assetId: subject.identity, label: 'Mẫu Pet'})]));
  }
  output.push(...asList(subject.moves).map(move => renderMove(subject, move, index)));
  const forms = collection('Chiêu thay đổi theo dạng', asList(subject.formBindings)
    .filter(form => Object.keys(form.overrides ?? {}).length)
    .map(form => node('li', form.id + ' · Lv. ' + form.unlockLevel + ' · ' +
      Object.entries(form.overrides).map(([slot, id]) => (slotLabels[slot] ?? slot) + ' (' + id + ')').join(', '))));
  if (forms) output.push(forms);
  return output;
}

function renderWarden(subject, index) {
  const output = asList(subject.phases).map((description, i) => {
    const section = node('section');
    section.append(node('h3', 'Pha ' + (i === 0 ? 'I' : 'II')), node('p', description));
    if (subject.formSkillIds?.[i]) section.append(node('code', subject.formSkillIds[i]));
    if (i === 1 && subject.phase2Targets != null) {
      section.append(node('p', 'Số mục tiêu theo cấu hình · ' + subject.phase2Targets));
    }
    return section;
  });
  const artwork = collection('Báo hiệu và hiệu ứng đòn của Boss',
    subject.telegraphVfx ? [deliverable(index, {assetId: subject.telegraphVfx})] : []);
  const receiver = collection('Phản ứng của Boss nhận đòn',
    asList(subject.receiverCues).map(row => deliverable(index, row)));
  if (artwork) output.push(artwork);
  if (receiver) output.push(receiver);
  output.push(node('p', 'Chưa có bằng chứng kiểm trọn bộ Boss trong trận.'));
  return output;
}

function renderBoard(board, index) {
  const basic = [
    ...(board.vfx ? [{assetId: board.vfx, label: 'Tấm hiệu ứng bàn cờ'}] : []),
    ...asList(board.sfx).map(assetId => ({assetId})),
  ];
  return [
    collection('Hiệu ứng và âm thao tác bàn cờ', basic.map(row => deliverable(index, row))),
    collection('Phản ứng theo kết quả của ô', asList(board.effects).map(row => deliverable(index, row))),
    collection('Chiêu tác động lên bàn cờ', asList(board.skillEffects).map(row =>
      deliverable(index, {assetId: row.vfx, label: [row.skillId, phaseName(row.phase)].filter(Boolean).join(' · '),
        trigger: row.trigger, bindingStatus: row.status}))),
    node('p', 'Chưa có bằng chứng kiểm trọn bộ bàn cờ trong trận.'),
  ].filter(Boolean);
}

function group(label, entries) {
  const optgroup = node('optgroup');
  optgroup.label = label;
  for (const entry of entries) {
    const option = node('option', entry.label);
    option.value = entry.key;
    optgroup.append(option);
  }
  return optgroup;
}

async function load() {
  selector.disabled = true;
  actions.setAttribute('aria-busy', 'true');
  status.textContent = 'Đang tải danh mục sản xuất…';
  try {
    const response = await fetch('/api/library', {signal: window.AbortSignal.timeout(30_000)});
    if (!response.ok) throw new Error('Catalog unavailable');
    const library = await response.json();
    const catalog = library.combatPresentation;
    if (!catalog) throw new Error('Combat catalog unavailable');
    const index = new Map([
      ...asList(library.assets).map(asset => [asset.path, {asset, reuse: false}]),
      ...asList(library.reuse).map(asset => [asset.path ?? asset.id, {asset, reuse: true}]),
    ]);
    const pets = asList(catalog.queue).map(subject => ({
      key: 'pet:' + subject.petId, label: subject.name ?? subject.petId, subject, render: renderPet,
    }));
    const wardens = asList(catalog.wardens).map(subject => ({
      key: 'warden:' + subject.bossId, label: subject.name ?? subject.label ?? index.get(subject.telegraphVfx)?.asset.name ?? subject.bossId,
      subject, render: renderWarden,
    }));
    const board = catalog.layers?.board ? [{
      key: 'board', label: 'Bàn cờ', subject: catalog.layers.board, render: renderBoard,
    }] : [];
    const all = [...pets, ...wardens, ...board];
    if (!all.length) throw new Error('Empty combat catalog');
    const groups = [['Nhân vật và Pet', pets], ['Boss', wardens], ['Bàn cờ', board]];
    selector.replaceChildren(...groups.filter(([, entries]) => entries.length).map(([label, entries]) => group(label, entries)));
    selector.value = pets.some(pet => pet.key === 'pet:saber') ? 'pet:saber' : all[0].key;
    function render() {
      const active = all.find(entry => entry.key === selector.value);
      if (!active) return;
      actions.replaceChildren(node('h2', active.label), ...active.render(active.subject, index));
      status.textContent = active.subject.availability === 'private-study' ? 'Mẫu, nhịp và tư liệu duyệt riêng tư.'
        : productionLabels[active.subject.availability] ?? 'Đối chiếu từng tệp với trạng thái thư viện và bằng chứng trận đấu.';
    }
    selector.addEventListener('change', render);
    selector.disabled = false;
    render();
  } catch {
    actions.replaceChildren();
    status.textContent = 'Chưa tải được danh mục chiến đấu. Hãy tải lại trang.';
  } finally {
    actions.removeAttribute('aria-busy');
  }
}

if (selector && actions && status) void load();
