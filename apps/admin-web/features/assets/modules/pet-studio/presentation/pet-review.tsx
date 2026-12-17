'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useAdminSession } from '../../../../operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../../operations/modules/shell/presentation/admin-query-cache';
import styles from './pet-review.module.css';

const api = '/api/admin/pet-review';
const labels = { pending: 'Chưa duyệt', approved: 'Đã duyệt', revise: 'Cần sửa', rejected: 'Đã bỏ' };
type Status = keyof typeof labels;
type ImageRow = {
  sha256: string;
  batch: string;
  pet: string;
  form: number;
  title: string;
  rank: string;
  status: Status;
  note: string;
  revision: number;
  updated_at: string;
  provider: string;
  model: string;
  r2_key: string;
  width: number;
  height: number;
};
type HistoryItem = Pick<ImageRow, 'revision' | 'status' | 'note'> & { created_at: string };
const batchName = (s: string) =>
  s === 'studio' ? 'Studio' : s.replace('lo-', 'Lô ').replace('-cu', ' · Bản cũ');
const size = (r: ImageRow) =>
  r.width === r.height && r.width % 1024 === 0 ? r.width / 1024 + 'K' : r.width + ' × ' + r.height;
const groupId = (r: ImageRow) => r.batch + '/' + r.pet;
const pageSize = 6;

function History({
  row,
  adminFetch,
}: {
  row: ImageRow;
  adminFetch: (input: string, init?: RequestInit) => Promise<Response>;
}) {
  const [history, setHistory] = useState<HistoryItem[]>();
  const [failed, setFailed] = useState(false);
  return (
    <details
      className={styles.details}
      onToggle={async (e) => {
        if (!e.currentTarget.open || history) return;
        try {
          const response = await adminFetch(api + '/' + row.sha256 + '/history');
          if (!response.ok) throw Error();
          setHistory((await response.json()).history);
        } catch {
          setFailed(true);
        }
      }}
    >
      <summary>Nguồn và lịch sử</summary>
      <p>
        {row.provider} · {row.model} · {row.width} × {row.height}
      </p>
      <code>{row.r2_key}</code>
      {history
        ? history.map((h) => (
            <p key={h.revision}>
              {new Date(h.created_at).toLocaleString('vi-VN')} · {labels[h.status]} {h.note}
            </p>
          ))
        : failed
          ? 'Không tải được lịch sử'
          : 'Đang đọc…'}
    </details>
  );
}

export default function PetReview() {
  const { session, adminFetch, authenticate, busy, refreshSession, setNotice: setShellNotice } =
    useAdminSession();
  const [verify, setVerify] = useState(false);
  const [rows, setRows] = useState<ImageRow[]>(
    () => getAdminCache<ImageRow[]>('pet-review-rows') ?? [],
  );
  const [batch, setBatch] = useState('');
  const [rankFilter, setRankFilter] = useState('');
  const [status, setStatus] = useState<Status | ''>('pending');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(
    () => getAdminCache<ImageRow[]>('pet-review-rows') === undefined,
  );
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [edit, setEdit] = useState<ImageRow | null>(null);
  const [note, setNote] = useState('');
  const [small, setSmall] = useState(false);
  const [lightbox, setLightbox] = useState<{ group: string; form: number } | null>(null);
  const lightboxRef = useRef<HTMLDialogElement>(null);
  async function load(signal?: AbortSignal) {
    setProblem('');
    if (!getAdminCache<ImageRow[]>('pet-review-rows')) setLoading(true);
    try {
      const response = await adminFetch(api, { signal });
      if (response.status === 403) {
        if (!signal?.aborted) setVerify(true);
        return;
      }
      if (!response.ok) throw Error();
      const body = await response.json();
      if (!Array.isArray(body.rows)) throw Error();
      if (!signal?.aborted) {
        setAdminCache('pet-review-rows', body.rows as ImageRow[]);
        setRows(body.rows);
        setVerify(false);
        setEdit((previous) =>
          previous &&
          body.rows.some((r: ImageRow) => r.sha256 === previous.sha256 && r.revision === previous.revision)
            ? previous
            : null,
        );
      }
    } catch {
      if (!signal?.aborted && !getAdminCache<ImageRow[]>('pet-review-rows'))
        setProblem('Không tải được thư viện từ máy chủ. Kiểm tra phiên đăng nhập và thử lại.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    setShellNotice('');
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [session?.expiresAt, session?.stepUpUntil, setShellNotice]);
  const batches = useMemo(() => [...new Set(rows.map((r) => r.batch))].sort().reverse(), [rows]);
  const ranks = useMemo(() => [...new Set(rows.map((r) => r.rank).filter(Boolean))].sort(), [rows]);
  const totals = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let revise = 0;
    let rejected = 0;
    for (const r of rows) {
      if (r.status === 'approved') approved++;
      else if (r.status === 'revise') revise++;
      else if (r.status === 'rejected') rejected++;
      else pending++;
    }
    return { total: rows.length, approved, pending, revise, rejected };
  }, [rows]);
  const scope = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!batch || r.batch === batch) &&
          (!rankFilter || r.rank === rankFilter) &&
          (r.pet + ' ' + r.title + ' ' + r.rank).toLowerCase().includes(term.trim().toLowerCase()),
      ),
    [rows, term, batch, rankFilter],
  );
  const familyMap = useMemo(() => {
    const map = new Map<string, ImageRow[]>();
    for (const r of rows) {
      const k = groupId(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    for (const list of map.values()) list.sort((a, b) => a.form - b.form);
    return map;
  }, [rows]);
  const lightboxFamily = lightbox ? (familyMap.get(lightbox.group) ?? []) : [];
  const lightboxRow = lightbox
    ? (lightboxFamily.find((r) => r.form === lightbox.form) ?? lightboxFamily[0] ?? null)
    : null;
  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;
    if (lightboxRow) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [lightboxRow]);
  useEffect(() => {
    if (!lightboxRow || !lightboxFamily.length) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const idx = lightboxFamily.findIndex((r) => r.form === lightboxRow.form);
        if (idx < 0) return;
        const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + lightboxFamily.length) % lightboxFamily.length;
        setLightbox({ group: groupId(lightboxRow), form: lightboxFamily[nextIdx].form });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxRow, lightboxFamily]);
  const groups = useMemo(() => {
    const map = new Map<string, ImageRow[]>();
    for (const r of scope) {
      const k = groupId(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return [...map.values()]
      .filter((g) => !status || g.some((r) => r.status === status))
      .sort(
        (a, b) =>
          Number(a[0].batch.endsWith('-cu')) - Number(b[0].batch.endsWith('-cu')) ||
          b[0].batch.localeCompare(a[0].batch, 'vi', { numeric: true }),
      );
  }, [scope, status]);
  const pages = Math.max(1, Math.ceil(groups.length / pageSize)),
    current = Math.min(page, pages - 1);
  const shown = groups.slice(current * pageSize, (current + 1) * pageSize);
  async function save(items: ImageRow[], next: Status, memo = '') {
    if (!session || saving) return;
    setSaving(true);
    setNotice('Đang xác minh ảnh trên R2…');
    setProblem('');
    try {
      const response = await adminFetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: items.map(({ sha256, revision }) => ({ sha256, revision })),
          status: next,
          note: memo,
        }),
      });
      if (response.status === 403) setVerify(true);
      if (!response.ok)
        throw Error(
          response.status === 409
            ? 'Đã có thay đổi. Tải lại trước khi duyệt.'
            : response.status === 403 || response.status === 401
              ? 'Cần xác thực lại phiên quản trị.'
              : 'Không thể xác nhận thay đổi. Tải lại để kiểm tra trạng thái.',
        );
      setNotice(
        items[0].title +
          ' · ' +
          (items.length > 1 ? 'Cả bộ' : 'Dạng ' + items[0].form) +
          ' · ' +
          labels[next],
      );
      setEdit(null);
      await load();
    } catch (e) {
      setNotice('');
      setProblem(e instanceof Error ? e.message : 'Lưu thất bại.');
    } finally {
      setSaving(false);
    }
  }
  function pager() {
    return (
      <div className={styles.pager}>
        <span>
          {groups.length} bộ · Trang {current + 1}/{pages}
        </span>
        <button disabled={!current || saving} onClick={() => setPage(current - 1)}>
          ← Trước
        </button>
        <button disabled={current + 1 >= pages || saving} onClick={() => setPage(current + 1)}>
          Sau →
        </button>
      </div>
    );
  }
  if (verify)
    return (
      <section className={styles.review}>
        <h1>Duyệt Pet</h1>
        <div className={styles.family}>
          <h2>Xác thực lại để xem thư viện</h2>
          <p>Phiên quản trị cần xác thực lại để tiếp tục duyệt ảnh. Sau khi xác thực, thư viện sẽ tự tải lại.</p>
          {problem && <p role="alert">{problem}</p>}
          <form
            className={styles.filters}
            method="post"
            action="/api/admin/step-up"
            onSubmit={(event) => void authenticate(event, true)}
          >
            <label>
              Mật khẩu{' '}
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                minLength={16}
                maxLength={128}
              />
            </label>
            <label>
              Mã xác thực{' '}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6 chữ số"
                pattern="[0-9]{6}"
                required
                maxLength={6}
              />
            </label>
            <button className={styles.primary} disabled={busy || loading}>
              {busy ? 'Đang xác thực…' : 'Xác thực và tải ảnh'}
            </button>
          </form>
          <button
            type="button"
            disabled={busy || loading}
            onClick={async () => {
              try {
                const current = await refreshSession();
                if (current?.stepUpUntil === session?.stepUpUntil) await load();
              } catch {
                setProblem('Không thể kiểm tra phiên. Vui lòng đăng nhập lại.');
              }
            }}
          >
            Đã xác thực ở tab khác · Tải lại
          </button>
        </div>
      </section>
    );
  if (!rows.length && (loading || problem))
    return (
      <section className={styles.review}>
        <h1>Duyệt Pet</h1>
        {loading ? (
          <p>Đang tải thư viện…</p>
        ) : (
          <>
            <p role="alert">{problem}</p>
            <button onClick={() => void load()}>Tải lại</button>
          </>
        )}
      </section>
    );
  return (
    <section className={styles.review} aria-busy={saving || loading}>
      <div className={styles.top}>
        <div>
          <h1>Duyệt Pet</h1>
          <p>
            {rows.length} ảnh trên R2 · {batches.length} nhóm · {familyMap.size} bộ Pet
          </p>
        </div>
        <button onClick={() => void load()} disabled={loading || saving}>
          Tải lại
        </button>
      </div>
      <div className={styles.kpis} aria-label="Tổng quan trạng thái duyệt">
        <button type="button" className={styles.kpiCard} data-tone="all" onClick={() => { setPage(0); setStatus(''); }}>
          <span>Tổng ảnh</span>
          <strong>{totals.total}</strong>
        </button>
        <button type="button" className={styles.kpiCard} data-tone="approved" onClick={() => { setPage(0); setStatus('approved'); }}>
          <span>Đã duyệt</span>
          <strong>{totals.approved}</strong>
        </button>
        <button type="button" className={styles.kpiCard} data-tone="pending" onClick={() => { setPage(0); setStatus('pending'); }}>
          <span>Chưa duyệt</span>
          <strong>{totals.pending}</strong>
        </button>
        <button type="button" className={styles.kpiCard} data-tone="revise" onClick={() => { setPage(0); setStatus('revise'); }}>
          <span>Cần sửa</span>
          <strong>{totals.revise}</strong>
        </button>
        <button type="button" className={styles.kpiCard} data-tone="rejected" onClick={() => { setPage(0); setStatus('rejected'); }}>
          <span>Đã bỏ</span>
          <strong>{totals.rejected}</strong>
        </button>
      </div>
      <div className={styles.filters}>
        <input
          type="search"
          aria-label="Tìm Pet"
          placeholder="Tìm tên, mã Pet hoặc bậc…"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="Chọn lô"
          value={batch}
          onChange={(e) => {
            setBatch(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Tất cả các lô</option>
          {batches.map((b) => (
            <option key={b} value={b}>
              {batchName(b)}
            </option>
          ))}
        </select>
        {ranks.length > 0 && (
          <select
            aria-label="Chọn bậc"
            value={rankFilter}
            onChange={(e) => {
              setRankFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">Tất cả bậc</option>
            {ranks.map((rk) => (
              <option key={rk} value={rk}>
                Bậc {rk}
              </option>
            ))}
          </select>
        )}
        <button aria-pressed={small} onClick={() => setSmall(!small)}>
          128 px
        </button>
      </div>
      <div className={styles.top}>
        <div className={styles.choices}>
          {(['pending', 'approved', 'revise', 'rejected', ''] as const).map((s) => (
            <button
              key={s}
              aria-pressed={s === status}
              onClick={() => {
                setPage(0);
                setStatus(s);
              }}
            >
              {s ? labels[s] : 'Tất cả'} <b>{scope.filter((r) => !s || s === r.status).length}</b>
            </button>
          ))}
        </div>
        {pager()}
      </div>
      {notice && <p role="status">{notice}</p>}
      {problem && <p role="alert">{problem}</p>}
      {loading ? <p>Đang tải thư viện…</p> : !problem && !shown.length ? <p>Không có ảnh phù hợp.</p> : null}
      {shown.map((g) => {
        const first = g[0],
          complete = g.length === 3,
          archived = first.batch.endsWith('-cu');
        return (
          <article key={groupId(first)} className={styles.family}>
            <div className={styles.top}>
              <div>
                <h2>{first.title}</h2>
                <span>
                  {batchName(first.batch)}
                  {first.rank ? ' · Bậc ' + first.rank : ''} · {g.length}/3 dạng
                </span>
              </div>
              {archived ? (
                <span>Lịch sử duyệt</span>
              ) : (
                <div className={styles.actions}>
                  {complete && g.some((r) => r.status !== 'approved') && (
                    <button
                      className={styles.primary}
                      disabled={!session || saving}
                      onClick={() => void save(g, 'approved')}
                    >
                      Duyệt cả 3 dạng
                    </button>
                  )}
                  {g.length > 1 && g.some((r) => r.status !== 'rejected') && (
                    <button
                      className={styles.rejectBtn}
                      disabled={!session || saving}
                      onClick={() => void save(g, 'rejected')}
                    >
                      Bỏ cả bộ
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className={styles.grid}>
              {[1, 2, 3].map((f) => {
                const r = g.find((v) => v.form === f);
                if (!r)
                  return (
                    <div className={styles.empty} key={f}>
                      Dạng {f} · Chưa có ảnh
                    </div>
                  );
                const active = edit?.sha256 === r.sha256;
                return (
                  <section key={r.sha256 + '-' + r.revision} className={styles.card}>
                    <div className={styles.top}>
                      <strong>
                        Dạng {f} · {size(r)}
                      </strong>
                      <span className={styles[r.status]}>{labels[r.status]}</span>
                    </div>
                    <button
                      type="button"
                      className={styles.image}
                      title="Phóng to xem chi tiết 3 dạng"
                      onClick={() => setLightbox({ group: groupId(r), form: r.form })}
                    >
                      <img
                        alt={r.title + ' · Dạng ' + f}
                        loading="lazy"
                        width={small ? 128 : 480}
                        height={small ? 128 : 480}
                        src={api + '/' + r.sha256 + '/preview'}
                      />
                    </button>
                    {r.note && <p className={styles.note}>{r.note}</p>}
                    {!archived && (
                      <div className={styles.actions}>
                        {r.status !== 'approved' && (
                          <button disabled={!session || saving} onClick={() => void save([r], 'approved')}>
                            Duyệt
                          </button>
                        )}
                        {r.status !== 'pending' && (
                          <button disabled={!session || saving} onClick={() => void save([r], 'pending')}>
                            Đưa về chờ
                          </button>
                        )}
                        <button
                          disabled={!session || saving}
                          onClick={() => {
                            setEdit(r);
                            setNote(r.status === 'revise' ? r.note : '');
                          }}
                        >
                          Cần sửa
                        </button>
                        {r.status !== 'rejected' && (
                          <button
                            className={styles.rejectBtn}
                            disabled={!session || saving}
                            onClick={() => void save([r], 'rejected')}
                          >
                            Bỏ
                          </button>
                        )}
                      </div>
                    )}
                    {active && (
                      <form
                        className={styles.form}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void save([r], 'revise', note.trim());
                        }}
                      >
                        <textarea
                          autoFocus
                          required
                          aria-label="Ghi chú cần sửa"
                          placeholder="Cần sửa chi tiết nào?"
                          value={note}
                          maxLength={1000}
                          onChange={(e) => setNote(e.target.value)}
                        />
                        <button disabled={saving || !note.trim()}>Lưu yêu cầu</button>{' '}
                        <button type="button" onClick={() => setEdit(null)}>
                          Hủy
                        </button>
                      </form>
                    )}
                    <History row={r} adminFetch={adminFetch} />
                  </section>
                );
              })}
            </div>
          </article>
        );
      })}
      {shown.length > 0 && pager()}
      <dialog
        ref={lightboxRef}
        className={styles.lightbox}
        aria-label="Xem phóng to Pet"
        onCancel={() => setLightbox(null)}
        onClick={(e) => {
          if (e.target === lightboxRef.current) setLightbox(null);
        }}
      >
        {lightboxRow && (
          <div className={styles.lightboxInner}>
            <div className={styles.lightboxHeader}>
              <div>
                <h2>
                  {lightboxRow.title} · Dạng {lightboxRow.form}
                </h2>
                <p>
                  {batchName(lightboxRow.batch)}
                  {lightboxRow.rank ? ' · Bậc ' + lightboxRow.rank : ''} · {size(lightboxRow)} ·{' '}
                  {lightboxRow.provider}
                </p>
              </div>
              <div className={styles.lightboxTools}>
                <span className={styles[lightboxRow.status]}>{labels[lightboxRow.status]}</span>
                <a
                  href={api + '/' + lightboxRow.sha256 + '/original'}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.originalLink}
                >
                  Mở ảnh gốc ↗
                </a>
                <button type="button" onClick={() => setLightbox(null)} aria-label="Đóng">
                  ✕
                </button>
              </div>
            </div>
            <div className={styles.lightboxStage}>
              {lightboxFamily.length > 1 && (
                <button
                  type="button"
                  className={styles.lightboxNav}
                  aria-label="Dạng trước"
                  onClick={() => {
                    const idx = lightboxFamily.findIndex((r) => r.form === lightboxRow.form);
                    const prev = lightboxFamily[(idx - 1 + lightboxFamily.length) % lightboxFamily.length];
                    setLightbox({ group: groupId(lightboxRow), form: prev.form });
                  }}
                >
                  ‹
                </button>
              )}
              <img
                key={lightboxRow.sha256}
                alt={lightboxRow.title + ' · Dạng ' + lightboxRow.form}
                src={api + '/' + lightboxRow.sha256 + '/original'}
              />
              {lightboxFamily.length > 1 && (
                <button
                  type="button"
                  className={styles.lightboxNav}
                  aria-label="Dạng sau"
                  onClick={() => {
                    const idx = lightboxFamily.findIndex((r) => r.form === lightboxRow.form);
                    const next = lightboxFamily[(idx + 1) % lightboxFamily.length];
                    setLightbox({ group: groupId(lightboxRow), form: next.form });
                  }}
                >
                  ›
                </button>
              )}
            </div>
            <div className={styles.lightboxFooter}>
              <div className={styles.choices}>
                {lightboxFamily.map((item) => (
                  <button
                    key={item.sha256}
                    type="button"
                    aria-pressed={item.form === lightboxRow.form}
                    onClick={() => setLightbox({ group: groupId(lightboxRow), form: item.form })}
                  >
                    Dạng {item.form} · {labels[item.status]}
                  </button>
                ))}
              </div>
              {!lightboxRow.batch.endsWith('-cu') && (
                <div className={styles.actions}>
                  {lightboxRow.status !== 'approved' && (
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={!session || saving}
                      onClick={() => void save([lightboxRow], 'approved')}
                    >
                      Duyệt Dạng {lightboxRow.form}
                    </button>
                  )}
                  {lightboxRow.status !== 'pending' && (
                    <button
                      type="button"
                      disabled={!session || saving}
                      onClick={() => void save([lightboxRow], 'pending')}
                    >
                      Đưa về chờ
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!session || saving}
                    onClick={() => {
                      setEdit(lightboxRow);
                      setNote(lightboxRow.status === 'revise' ? lightboxRow.note : '');
                      setLightbox(null);
                    }}
                  >
                    Cần sửa
                  </button>
                  {lightboxRow.status !== 'rejected' && (
                    <button
                      type="button"
                      className={styles.rejectBtn}
                      disabled={!session || saving}
                      onClick={() => void save([lightboxRow], 'rejected')}
                    >
                      Bỏ Dạng {lightboxRow.form}
                    </button>
                  )}
                  {lightboxFamily.length > 1 && lightboxFamily.some((r) => r.status !== 'rejected') && (
                    <button
                      type="button"
                      className={styles.rejectBtn}
                      disabled={!session || saving}
                      onClick={() => void save(lightboxFamily, 'rejected')}
                    >
                      Bỏ cả bộ
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
