'use client';

import Link from 'next/link';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAdminSession } from '../../../../operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../../operations/modules/shell/presentation/admin-query-cache';
import type { FlowAssetClassification, FlowAssetRow, FlowLibraryListing } from '../../../../../server/flow-library';
import styles from './flow-library.module.css';

const ENDPOINT = '/api/admin/assets/flow-library';
const kinds = { pet: 'Pet', vfx: 'VFX', arena: 'Sân đấu', board: 'Bàn ngọc', ui: 'Giao diện', item: 'Vật phẩm' } as const;
const stages = { concept: 'Concept', 'clean-pass': 'Clean Pass', master: 'Master' } as const;
const forms = { '1': 'Dạng 1 · Baby chibi', '2': 'Dạng 2 · Cỡ vừa, chiến đấu', '3': 'Dạng 3 · Trưởng thành, có aura' } as const;
const suggestedRanks = ['B', 'A', 'S', 'Huyền thoại'];
const defaultClassification: FlowAssetClassification = { title: '', kind: 'pet', petName: null, stage: 'concept' };

async function json<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { message?: string };
  if (!res.ok) throw new Error(data.message ?? `Yêu cầu thất bại (HTTP ${res.status}).`);
  return data;
}

function Fields({
  value, onChange,
}: {
  value: FlowAssetClassification;
  onChange: (value: FlowAssetClassification) => void;
}) {
  return (
    <div className={styles.fields}>
      <label>Tên ảnh
        <input className="aetheria-field" required maxLength={120} value={value.title}
          onChange={(e) => onChange({ ...value, title: e.target.value })} />
      </label>
      <label>Loại asset
        <select className="aetheria-field" value={value.kind} onChange={(e) => {
          const kind = e.target.value as FlowAssetClassification['kind'];
          onChange({ ...value, kind, petName: kind === 'pet' ? value.petName : null,
            rank: kind === 'pet' ? value.rank : undefined, form: kind === 'pet' ? value.form : undefined });
        }}>
          {Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      {value.kind === 'pet' && <label>Tên Pet trong thư viện
        <input className="aetheria-field" list="flow-pet-names" maxLength={96} value={value.petName ?? ''}
          onChange={(e) => onChange({ ...value, petName: e.target.value, form: e.target.value.trim() ? value.form : undefined })} />
      </label>}
      {value.kind === 'pet' && <label>Bậc thư viện
        <input className="aetheria-field" list="flow-pet-ranks" maxLength={24} value={value.rank ?? ''}
          onChange={(e) => onChange({ ...value, rank: e.target.value })} />
      </label>}
      {value.petName?.trim() && <label>Dạng hình ảnh
        <select className="aetheria-field" value={value.form ?? ''} onChange={(e) => {
          const form = e.target.value as FlowAssetClassification['form'] | '';
          onChange({ ...value, form: form || undefined });
        }}>
          <option value="">Chưa gán dạng</option>
          {Object.entries(forms).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>}
      <label>Công đoạn
        <select className="aetheria-field" value={value.stage} onChange={(e) =>
          onChange({ ...value, stage: e.target.value as FlowAssetClassification['stage'] })}>
          {Object.entries(stages).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <label>Chủ đề mỹ thuật
        <input className="aetheria-field" list="flow-art-themes" maxLength={48} value={value.theme ?? ''}
          onChange={(e) => onChange({ ...value, theme: e.target.value || undefined })} />
      </label>
    </div>
  );
}

// Only request the visible grid and a small margin for scrolling.
const FlowPreview = memo(function FlowPreview({ url, title }: { url: string; title: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, reveal] = useState(false);
  useEffect(() => {
    const image = ref.current;
    if (!image || visible) return;
    if (typeof IntersectionObserver === 'undefined') return reveal(true);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        reveal(true);
      }
    }, { rootMargin: '80px' });
    observer.observe(image);
    return () => observer.disconnect();
  }, [visible]);
  return <img ref={ref} src={visible ? url + '?size=preview' : undefined}
    onError={e => { if (e.currentTarget.src.endsWith('?size=preview')) e.currentTarget.src = url; }} width={260} height={196}
    className={styles.preview} alt={title} decoding="async" />;
});

const FlowDetails = memo(function FlowDetails({ asset }: { asset: FlowAssetRow }) {
  const info = asset.classification;
  return (
    <>
      <p>{kinds[info.kind]}{info.petName && ` · ${info.petName}`} · {stages[info.stage]}</p>
      {info.rank && <p>Bậc {info.rank}</p>}
      {info.form && <p>{forms[info.form]}</p>}
      {info.theme && <p>{info.theme}</p>}
      <p>{asset.source.model} · {asset.storageSynced ? 'Đã sync' : 'Local'} · <a href={asset.source.url} target="_blank" rel="noreferrer">Nguồn Flow ↗</a></p>
      {asset.source.referenceUrl && <p><a href={asset.source.referenceUrl} target="_blank" rel="noreferrer">Ảnh tham khảo ↗</a></p>}
      {asset.source.prompt && <details><summary>Xem prompt</summary><p>{asset.source.prompt}</p></details>}
    </>
  );
});

export default function FlowLibrary() {
  const { session, adminFetch } = useAdminSession();
  const csrf = session?.csrfToken;
  const [library, setLibrary] = useState<FlowLibraryListing | null>(
    () => getAdminCache<FlowLibraryListing>('flow-library-list') ?? null,
  );
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(
    () => getAdminCache<FlowLibraryListing>('flow-library-list') === undefined,
  );
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState(defaultClassification);
  const [filter, setFilter] = useState('all');
  const [themeFilter, setThemeFilter] = useState('');
  const [petFilter, setPetFilter] = useState('');
  const [rankFilter, setRankFilter] = useState('');
  const [formFilter, setFormFilter] = useState('');
  const [search, setSearch] = useState('');
  const [checked, setChecked] = useState<Set<string>>(()=>new Set());
  const [visible, setVisible] = useState(24);
  const [editing, setEditing] = useState<{ id: string; value: FlowAssetClassification } | null>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await json<FlowLibraryListing>(await adminFetch(ENDPOINT, { signal }));
    if (!signal?.aborted) {
      setAdminCache('flow-library-list', response);
      setLibrary(response);
    }
  }, [adminFetch]);

  useEffect(() => {
    if (!csrf) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal).catch((error: Error) => {
      if (!controller.signal.aborted) setNotice(error.message);
    }).finally(() => {if (!controller.signal.aborted) setLoading(false)}), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [csrf, load]);

  async function mutate(action: () => Promise<string>) {
    if (!csrf || busy) return;
    setBusy(true);
    setNotice('');
    try {
      setNotice(await action());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Thao tác thất bại.');
    } finally {
      try {
        await load();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Không tải lại được thư viện.');
      }
      setBusy(false);
    }
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    for (const [key, value] of Object.entries(input)) data.set(key, value?.trim() ?? '');
    void mutate(async () => {
      const result = await json<{ created: boolean }>(await adminFetch(ENDPOINT, {
        method: 'POST', body: data,
      }));
      form.reset();
      setInput({ ...input, title: '' });
      return result.created ? 'Đã lưu ảnh Flow về thư viện local.' : 'Ảnh đã có trong thư viện. Đã bỏ qua bản trùng.';
    });
  }

  function classify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    void mutate(async () => {
      await json(await adminFetch(`${ENDPOINT}/${editing.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...editing.value, petName: editing.value.petName?.trim() || null, rank: editing.value.rank?.trim() || undefined }),
      }));
      setEditing(null);
      return 'Đã lưu phân loại.';
    });
  }

  function sync(rows: FlowAssetRow[]) {
    void mutate(async () => {
      let synced = 0;
      const failures: string[] = [];
      for (const asset of rows) {
        try {
          await json(await adminFetch(`${ENDPOINT}/${asset.sha256}/sync`, {
            method: 'POST',
          }));
          synced += 1;
          setChecked(old=>{const next=new Set(old);next.delete(asset.sha256);return next});
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Yêu cầu thất bại.';
          failures.push(`${asset.classification.title} (${message})`);
        }
      }
      return [`Đã sync ${synced}/${rows.length} ảnh.`, ...failures].join(' ');
    });
  }

  const assets = library?.assets ?? [];
  const pets = library?.pets ?? [];
  const { pending, themes, ranks } = useMemo(() => {
    const pending = assets.filter((asset) => !asset.storageSynced);
    const themes = [...new Set(assets.flatMap(({ classification }) => classification.theme ? [classification.theme] : []))]
      .sort((a, b) => a.localeCompare(b, 'vi'));
    const ranks = [...new Set([...suggestedRanks, ...assets.flatMap(({ classification }) => classification.rank ? [classification.rank] : [])])];
    return { pending, themes, ranks };
  }, [assets]);
  const selectedPet = pets.find((pet) => pet.name === petFilter);
  const filledSlots = pets.reduce((total, pet) => total + pet.forms.length, 0);
  const query = useDeferredValue(search).trim().toLocaleLowerCase('vi');
  const shown = useMemo(()=>assets.filter(({ classification: { title, petName, kind, theme, form, rank }, originalName }) => {
    if (filter === 'unassigned' && (kind !== 'pet' || petName)) return false;
    if (filter !== 'all' && filter !== 'unassigned' && filter !== kind) return false;
    if (themeFilter && themeFilter !== theme) return false;
    if (petFilter && petFilter !== petName) return false;
    if (rankFilter && rankFilter !== rank) return false;
    if (formFilter && formFilter !== form) return false;
    return `${title} ${petName ?? ''} ${theme ?? ''} ${rank ?? ''} ${originalName}`.toLocaleLowerCase('vi').includes(query);
  }),[assets,filter,themeFilter,petFilter,rankFilter,formFilter,query]);

  const selected=pending.filter(row=>checked.has(row.sha256));
  const batch=shown.slice(0,visible).filter(row=>!row.storageSynced);
  return (
    <section className={styles.library}>
      <header>
        <Link href="/admin/assets">← Quản lý asset</Link>
        <h1>Thư viện ảnh Google Flow</h1>
        <p>Dùng cùng tên Pet để gom ảnh của cả ba dạng.</p>
      </header>
      <datalist id="flow-pet-names">
        {pets.map(({ name }) => <option key={name} value={name} />)}
      </datalist>
      <datalist id="flow-pet-ranks">
        {ranks.map((rank) => <option key={rank} value={rank} />)}
      </datalist>
      <datalist id="flow-art-themes">
        {themes.map((theme) => <option key={theme} value={theme} />)}
      </datalist>
      <details className="aetheria-card flow-import">
        <summary>Nhập ảnh Flow</summary>
        <form onSubmit={upload}>
        <fieldset disabled={!csrf || busy} className={styles.formFields}>
          <Fields value={input} onChange={setInput} />
          <div className={styles.fields}>
            <label>Ảnh PNG, JPEG hoặc WebP
              <input className="aetheria-field" name="image" type="file" accept="image/png,image/jpeg,image/webp" required
                onChange={(e) => {
                  const name = e.target.files?.[0]?.name;
                  if (name && !input.title) setInput({ ...input, title: name.replace(/\.[^.]+$/, '').slice(0, 120) });
                }} />
            </label>
            <label>Link ảnh hoặc project Flow
              <input className="aetheria-field" name="sourceUrl" type="url" required maxLength={400} />
            </label>
            <label>Link ảnh tham khảo
              <input className="aetheria-field" name="referenceUrl" type="url" maxLength={400} />
            </label>
            <label>Model
              <input className="aetheria-field" name="model" placeholder="Model đã dùng" required maxLength={80} />
            </label>
            <label>Prompt
              <textarea className="aetheria-field" name="prompt" rows={2} maxLength={12000} />
            </label>
          </div>
          <button className="aetheria-button" type="submit">Lưu ảnh local</button>
        </fieldset>
        </form>
      </details>
      <div className={styles.toolbar}>
        <label>Tìm ảnh
          <input className="aetheria-field" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setVisible(24); }} />
        </label>
        <label>Loại asset
          <select className="aetheria-field" value={filter} onChange={(e) => { setFilter(e.target.value); setVisible(24); }}>
            <option value="all">Tất cả</option>
            <option value="unassigned">Pet chưa đặt tên</option>
            {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Chủ đề mỹ thuật
          <select className="aetheria-field" value={themeFilter} onChange={(e) => { setThemeFilter(e.target.value); setVisible(24); }}>
            <option value="">Tất cả chủ đề</option>
            {themes.map((theme) => <option key={theme} value={theme}>{theme}</option>)}
          </select>
        </label>
        <label>Lọc theo Pet
          <select className="aetheria-field" value={petFilter} onChange={(e) => { setPetFilter(e.target.value); setVisible(24); }}>
            <option value="">Tất cả Pet và asset</option>
            {pets.map((pet) => <option key={pet.name} value={pet.name}>{pet.name} · {pet.forms.length}/3</option>)}
          </select>
        </label>
        <label>Lọc theo dạng
          <select className="aetheria-field" value={formFilter} onChange={(e) => { setFormFilter(e.target.value); setVisible(24); }}>
            <option value="">Tất cả dạng</option>
            {Object.entries(forms).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Lọc theo bậc
          <select className="aetheria-field" value={rankFilter} onChange={(e) => { setRankFilter(e.target.value); setVisible(24); }}>
            <option value="">Tất cả bậc</option>
            {ranks.map((rank) => <option key={rank} value={rank}>{rank}</option>)}
          </select>
        </label>
        <div>
          <p>{library?.storage.configured ? `Storage S3 · ${library.storage.bucket}` : 'Storage S3 chưa được cấu hình'}</p>
          <button className="aetheria-button secondary" type="button"
            disabled={!csrf || busy || !library?.storage.configured || !pending.length}
            onClick={() => sync(pending)}>Sync storage ({pending.length})</button>
        </div>
      </div>
      {library && <p>{filledSlots}/{pets.length * 3} ô dạng đã có ảnh.
        {selectedPet && ` ${selectedPet.name}: ${Object.entries(forms).map(([id, label]) =>
          `${label} ${selectedPet.forms.includes(id) ? 'có ảnh' : 'còn thiếu'}`).join(' · ')}.`}
      </p>}
      <p role="status" aria-busy={loading} className={styles.status}>{notice || (loading ? 'Đang tải thư viện…' : `${shown.length}/${assets.length} ảnh`)}</p>
      {editing && (
        <form className="aetheria-card" onSubmit={classify}>
          <h2>Chỉnh phân loại</h2>
          <Fields value={editing.value} onChange={(value) => setEditing({ ...editing, value })} />
          <button className="aetheria-button" type="submit" disabled={busy}>Lưu phân loại</button>{' '}
          <button className="aetheria-button secondary" type="button" onClick={() => setEditing(null)}>Hủy</button>
        </form>
      )}
      <div className={styles.actions} role="group" aria-label="Chọn ảnh hàng loạt">
        <button type="button" className="aetheria-button secondary" disabled={busy||!batch.length} onClick={()=>setChecked(new Set(batch.map(row=>row.sha256)))}>Chọn ảnh chưa đồng bộ đang hiện ({batch.length})</button>
        <button type="button" className="aetheria-button secondary" disabled={busy||!selected.length} onClick={()=>setChecked(new Set())}>Bỏ chọn</button>
        <button type="button" className="aetheria-button" disabled={busy||!csrf||!library?.storage.configured||!selected.length} onClick={()=>sync(selected)}>Đồng bộ {selected.length} ảnh đã chọn</button>
      </div>
      <div className={styles.grid}>
        {shown.slice(0, visible).map((asset) => {
          const info = asset.classification;
          const url = `${ENDPOINT}/${asset.sha256}`;
          return (
            <article className="aetheria-card" key={asset.sha256}>
              <a href={url} target="_blank" rel="noreferrer" aria-label={`Xem ảnh gốc ${info.title}`}>
                <FlowPreview url={url} title={info.title} />
              </a>
              <h3>{info.title}</h3>
              {!asset.storageSynced&&<label><input type="checkbox" disabled={busy} checked={checked.has(asset.sha256)} onChange={event=>{
                const next=new Set(checked);
                if(event.currentTarget.checked)next.add(asset.sha256);else next.delete(asset.sha256);
                setChecked(next);
              }}/> Chọn đồng bộ</label>}
              <FlowDetails asset={asset} />
              <div className={styles.actions}>
                <button className="aetheria-button secondary" type="button" disabled={busy}
                  onClick={() => setEditing({ id: asset.sha256, value: info })}>Phân loại</button>
                <button className="aetheria-button secondary" type="button"
                  disabled={busy || asset.storageSynced || !library?.storage.configured}
                  onClick={() => sync([asset])}>Sync</button>
              </div>
            </article>
          );
        })}
      </div>
      {shown.length > visible && <button type="button" className="aetheria-button secondary"
        onClick={() => setVisible(visible + 24)}>Xem thêm ảnh</button>}
    </section>
  );
}
