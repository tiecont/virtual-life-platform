'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAdminSession } from '../../../../operations/modules/shell/presentation/admin-session-context';
import styles from './pet-review.module.css';

const api = '/api/admin/pet-review';
const labels = { pending: 'Chưa duyệt', approved: 'Đã duyệt', revise: 'Cần sửa' };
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

function History({ row }: { row: ImageRow }) {
  const [history, setHistory] = useState<HistoryItem[]>();
  const [failed, setFailed] = useState(false);
  return (
    <details
      className={styles.details}
      onToggle={async (e) => {
        if (!e.currentTarget.open || history) return;
        try {
          const response = await fetch(api + '/' + row.sha256 + '/history');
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
  const { session } = useAdminSession();
  const [rows, setRows] = useState<ImageRow[]>([]);
  const [batch, setBatch] = useState('');
  const [status, setStatus] = useState<Status | ''>('pending');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [edit, setEdit] = useState<ImageRow | null>(null);
  const [note, setNote] = useState('');
  const [small, setSmall] = useState(false);
  async function load(signal?: AbortSignal) {
    setProblem('');
    try {
      const response = await fetch(api, { cache: 'no-store', signal });
      if (!response.ok) throw Error();
      const body = await response.json();
      if (!Array.isArray(body.rows)) throw Error();
      if (!signal?.aborted) {
        setRows(body.rows);
        setEdit(null);
      }
    } catch {
      if (!signal?.aborted)
        setProblem('Không tải được thư viện từ máy chủ. Kiểm tra phiên đăng nhập và thử lại.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);
  const batches = useMemo(() => [...new Set(rows.map((r) => r.batch))].sort().reverse(), [rows]);
  const scope = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!batch || r.batch === batch) &&
          (r.pet + ' ' + r.title + ' ' + r.rank).toLowerCase().includes(term.trim().toLowerCase()),
      ),
    [rows, term, batch],
  );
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
      const response = await fetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': session.csrfToken },
        body: JSON.stringify({
          items: items.map(({ sha256, revision }) => ({ sha256, revision })),
          status: next,
          note: memo,
        }),
      });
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
          (items.length === 3 ? 'Cả bộ' : 'Dạng ' + items[0].form) +
          ' · ' +
          labels[next],
      );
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
  return (
    <section className={styles.review} aria-busy={saving || loading}>
      <div className={styles.top}>
        <div>
          <h1>Duyệt Pet</h1>
          <p>
            {rows.length} ảnh trên R2 · {batches.length} nhóm
          </p>
        </div>
        <button onClick={() => void load()} disabled={loading || saving}>
          Tải lại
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
        <button aria-pressed={small} onClick={() => setSmall(!small)}>
          128 px
        </button>
      </div>
      <div className={styles.top}>
        <div className={styles.choices}>
          {(['pending', 'approved', 'revise', ''] as const).map((s) => (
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
                complete &&
                g.some((r) => r.status !== 'approved') && (
                  <button
                    className={styles.primary}
                    disabled={!session || saving || g.some((r) => r.status === 'revise')}
                    onClick={() => void save(g, 'approved')}
                  >
                    Duyệt cả 3 dạng
                  </button>
                )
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
                    <a
                      href={api + '/' + r.sha256 + '/original'}
                      className={styles.image}
                      target="_blank"
                      rel="noreferrer"
                      title="Mở ảnh gốc"
                    >
                      <img
                        alt={r.title + ' · Dạng ' + f}
                        loading="lazy"
                        width={small ? 128 : 480}
                        height={small ? 128 : 480}
                        src={api + '/' + r.sha256 + '/preview'}
                      />
                    </a>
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
                    <History row={r} />
                  </section>
                );
              })}
            </div>
          </article>
        );
      })}
      {shown.length > 0 && pager()}
    </section>
  );
}
