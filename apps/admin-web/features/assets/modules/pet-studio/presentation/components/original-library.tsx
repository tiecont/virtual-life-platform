'use client';

import { useEffect, useState } from 'react';
import { useAdminSession } from '../../../../../operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../../../operations/modules/shell/presentation/admin-query-cache';
import type { OriginalPetImage, OriginalPetLibrary } from '../../../../../../server/original-pet-library';
import styles from './original-library.module.css';

const endpoint = '/api/admin/pet-studio/original';
const pageSize = 24;
const format = new Intl.NumberFormat('vi-VN');
const imageActionLabels = { keep: 'Đã chọn', remake: 'Cần làm rõ nét' };

function searchable(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

function OriginalImage({ image, name, stage }: { image: OriginalPetImage; name: string; stage?: number }) {
  const preview = `${endpoint}/${image.asset}.webp`;
  const full = image.asset.startsWith('web-') ? preview : `${endpoint}/${image.asset}.png`;
  const label = stage ? `Dạng ${stage}` : image.caption || 'Ảnh tham chiếu';
  return (
    <figure className={styles.image}>
      <a className={styles.preview} href={full} target="_blank" rel="noreferrer">
        <img src={preview} alt={`${name} · ${label}`} loading="lazy" />
      </a>
      <figcaption>
        <span className={image.action === 'remake' ? styles.remake : undefined}>
          {imageActionLabels[image.action]}
        </span>
        <span>{image.caption || image.audit_id}</span>
      </figcaption>
      {image.remake_note ? <p>{image.remake_note}</p> : null}
    </figure>
  );
}

export default function OriginalLibrary() {
  const { adminFetch, setNotice } = useAdminSession();
  const [catalog, setCatalog] = useState<OriginalPetLibrary | undefined>(() =>
    getAdminCache<OriginalPetLibrary>('pet-original-library'),
  );
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [rank, setRank] = useState('');
  const [formCount, setFormCount] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setNotice('');
    const controller = new AbortController();
    async function load() {
      try {
        const response = await adminFetch(endpoint, { signal: controller.signal, cache: 'no-store' });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || 'Không tải được thư viện Original.');
        setAdminCache('pet-original-library', payload as OriginalPetLibrary);
        setCatalog(payload);
      } catch (error) {
        if (!controller.signal.aborted && !getAdminCache<OriginalPetLibrary>('pet-original-library')) {
          setError(error instanceof Error ? error.message : 'Không tải được thư viện Original.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [adminFetch, setNotice]);

  if (error) return <section className="aetheria-card" role="alert">{error}</section>;
  if (!catalog) return <section className="aetheria-card" role="status">Đang tải thư viện Original…</section>;

  const needle = searchable(query.trim());
  const pets = catalog.pets.filter((pet) => {
    const images = [...pet.forms.flatMap((form) => form?.images ?? []), ...pet.unassigned];
    return (!needle || searchable([pet.name, pet.pet_id, pet.series, ...pet.aliases, ...images.map((image) => image.audit_id)].join(' ')).includes(needle))
      && (!rank || pet.rank === rank)
      && (!formCount || pet.forms.filter(Boolean).length === Number(formCount))
      && (!action || images.some((image) => image.action === action));
  });
  const pages = Math.max(1, Math.ceil(pets.length / pageSize));
  const start = (page - 1) * pageSize;
  return (
    <section className={styles.library} aria-labelledby="original-title">
      <section className="aetheria-card">
        <h1 id="original-title">Thư viện Pet Original</h1>
        <p>{format.format(catalog.stats.pet_count)} nhóm Pet · {format.format(catalog.stats.image_count)} ảnh đã duyệt ngoại hình · {format.format(catalog.stats.stages[3] ?? 0)} nhóm đủ ba dạng</p>
        <p className="muted">Khi làm rõ nét trên Flow, giữ nguyên tạo hình, màu sắc, tỉ lệ, tư thế và phụ kiện của ảnh đã duyệt.</p>
        <div className={styles.filters}>
          <label>Tìm Pet<input className="aetheria-field" type="search" value={query} placeholder="Tên Pet hoặc mã ảnh"
            onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label>
          <label>Bậc<select className="aetheria-field" value={rank}
            onChange={(event) => { setRank(event.target.value); setPage(1); }}>
            <option value="">Tất cả bậc</option>
            {Object.entries(catalog.rank_labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Số dạng<select className="aetheria-field" value={formCount}
            onChange={(event) => { setFormCount(event.target.value); setPage(1); }}>
            <option value="">Tất cả</option>
            {catalog.stats.stages[0] ? <option value="0">Chỉ có ảnh tham chiếu</option> : null}
            {[1, 2, 3].map((count) => <option key={count} value={count}>{count} dạng</option>)}
          </select></label>
          <label>Lựa chọn<select className="aetheria-field" value={action}
            onChange={(event) => { setAction(event.target.value); setPage(1); }}>
            <option value="">Tất cả lựa chọn</option>
            <option value="keep">{imageActionLabels.keep}</option>
            <option value="remake">{imageActionLabels.remake}</option>
          </select></label>
        </div>
      </section>

      <div className={styles.pager}>
        <span role="status">{format.format(pets.length)} nhóm · Trang {page}/{pages}</span>
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button>
        <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)}>Trang sau</button>
      </div>
      <div className={styles.cards}>
        {pets.slice(start, start + pageSize).map((pet) => (
          <article key={pet.pet_id} className="aetheria-card">
            <h2>{pet.name}</h2>
            <p className="muted">{[pet.element, catalog.rank_labels[pet.rank] ?? pet.rank, pet.series].filter(Boolean).join(' · ')}</p>
            <div className={styles.forms}>
              {pet.forms.map((form, index) => (
                <section key={index} className={styles.form} aria-label={`Dạng ${index + 1}`}>
                  <h3>Dạng {index + 1}</h3>
                  {form ? <OriginalImage image={form.images[0]} name={pet.name} stage={form.stage} />
                    : <p className={styles.placeholder}>Chưa có mẫu</p>}
                  {form && form.images.length > 1 ? (
                    <details>
                      <summary>{form.images.length - 1} ảnh cùng dạng</summary>
                      {form.images.slice(1).map((image) => (
                        <OriginalImage key={image.asset} image={image} name={pet.name} stage={form.stage} />
                      ))}
                    </details>
                  ) : null}
                </section>
              ))}
            </div>
            {pet.unassigned.length ? (
              <section className={styles.references}>
                <h3>Ảnh tham chiếu đã duyệt</h3>
                <p className="muted">Dùng để nhận diện Pet. Các ảnh này không được tính vào số dạng tiến hóa.</p>
                <div className={styles.forms}>
                  {pet.unassigned.map((image) => <OriginalImage key={image.asset} image={image} name={pet.name} />)}
                </div>
              </section>
            ) : null}
          </article>
        ))}
      </div>
      {!pets.length ? <p className="muted">Không có Pet khớp bộ lọc.</p> : null}
    </section>
  );
}
