'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAdminSession } from '../../../features/operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../features/operations/modules/shell/presentation/admin-query-cache';
import type { Workspace } from './pokiwar/model';
import { DockIcon } from '../../../features/operations/modules/shell/presentation/admin-icons';

const versionActions: Record<string, string> = {
  draft: 'Lưu nháp',
  publish: 'Áp dụng',
  rollback: 'Khôi phục',
  seed: 'Khởi tạo',
};

const tierLabels: Record<string, string> = {
  basic: 'Basic',
  s: 'S',
  mega: 'Mega',
  legendary: 'Legendary',
  fixed_legendary: 'Boss',
};

const elementLabels: Record<string, string> = {
  metal: 'Kim',
  wood: 'Mộc',
  water: 'Thủy',
  fire: 'Hỏa',
  earth: 'Thổ',
};

function petTier(pet: { tier?: string; rank?: string }) {
  return (pet.tier || pet.rank || 'basic').toLowerCase();
}

function formatTier(tier: string) {
  return tierLabels[tier] ?? tier.toUpperCase();
}

function formatElement(element: string) {
  return elementLabels[element] ?? element;
}

export default function StudioOverview({ game }: { game: string }) {
  const { adminFetch } = useAdminSession();
  const [data, setData] = useState<Workspace | undefined>(() =>
    getAdminCache<Workspace>('pokiwar-workspace'),
  );
  const [failed, setFailed] = useState(false);
  const [attempt, reload] = useState(0);
  const [filter, setFilter] = useState('');
  const [term, search] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    setFailed(false);
    const timer = window.setTimeout(() => {
      void adminFetch('/api/admin/pokiwar', {
        signal: abort.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw Error();
          const workspace: Workspace = await res.json();
          if (!workspace.body) throw Error();
          if (!abort.signal.aborted) {
            setAdminCache('pokiwar-workspace', workspace);
            setData(workspace);
          }
        })
        .catch(() => {
          if (!abort.signal.aborted && !getAdminCache<Workspace>('pokiwar-workspace')) {
            setFailed(true);
          }
        });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [adminFetch, attempt]);
  const catalog = data?.body?.catalog.pets_file.pets ?? [];
  const bundles = new Map(data?.assets?.filter((a) => a.type === 'pet').map((a) => [a.key, a]));
  const matched = catalog.filter((p) => bundles.has(p.id));
  const ratio = catalog.length ? Math.round((matched.length * 100) / catalog.length) : 0;
  const elements = Array.from(new Set(catalog.map((p) => p.element)));
  const groups = elements.map((element) => {
    const pets = catalog.filter((p) => p.element === element);
    return {
      element,
      count: pets.length,
      ready: pets.filter((p) => bundles.has(p.id)).length,
    };
  });
  const scale = Math.max(1, ...groups.map((g) => g.count));
  const roster = catalog
    .filter(
      (p) =>
        (!filter || p.element === filter) &&
        (p.name + ' ' + petTier(p) + ' ' + formatTier(petTier(p)) + ' ' + p.element + ' ' + formatElement(p.element))
          .toLowerCase()
          .includes(term.toLowerCase().trim()),
    )
    .sort((a, b) => Number(bundles.has(b.id)) - Number(bundles.has(a.id)));
  const audioCount = data?.assets?.filter((a) => a.type === 'audio').length ?? 0;
  const arenaCount = data?.assets?.filter((a) => a.type === 'arena').length ?? 0;
  const vfxCount = data?.assets?.filter((a) => a.type === 'vfx').length ?? 0;
  const totalAssets = data?.assets?.length ?? 0;
  const missingCount = catalog.length - matched.length;
  const tiles = [
    {
      label: 'Pet có gói R2',
      value: matched.length,
      hint: ratio + '% catalog (' + totalAssets + ' gói R2)',
      icon: 'overview',
    },
    missingCount > 0
      ? {
          label: 'Thiếu gói R2',
          value: missingCount,
          hint: 'Cần bổ sung',
          icon: 'audit' as const,
        }
      : {
          label: 'Audio & Arena',
          value: audioCount + ' / ' + arenaCount,
          hint: 'SFX · Đấu trường R2',
          icon: 'audit' as const,
        },
    {
      label: 'Thẻ Ultimate',
      value: data?.body?.catalog.cards_file.cards.length ?? 0,
      hint: 'Trong catalog',
      icon: 'gameplay',
    },
    {
      label: 'Hiệu ứng VFX',
      value: vfxCount,
      hint: 'Gói đang dùng',
      icon: 'runtime',
    },
  ] as const;
  const link = (id: string) => '/admin/pokiwar?pet=' + encodeURIComponent(id);
  return (
    <section className="studio-summary" aria-label="Pokiwar" lang="vi">
      <div className="summary-heading">
        <h1 tabIndex={-1}>Tổng quan Pokiwar</h1>
        <p>Theo dõi Pet, tài nguyên và phiên bản đang dùng.</p>
      </div>
      {!data ? (
        <section className="aetheria-card summary-loading" role="status">
          <p>
            {failed ? 'Chưa đọc được catalog. ' : 'Đang tải catalog…'}
            {failed && (
              <button className="aetheria-button secondary" onClick={() => reload((x) => x + 1)}>
                Thử lại
              </button>
            )}
          </p>
          <Link href="/admin/pokiwar">Combat Studio ↗</Link>
        </section>
      ) : (
        <>
          <section className="aetheria-card summary-main">
            <div>
              Thư viện Pet <small>v{data.revision}</small>
            </div>
            <strong>{catalog.length} Pet</strong>
            <p>
              {elements.length} hệ · {new Set(catalog.map((p) => petTier(p))).size} bậc · {audioCount} SFX ·{' '}
              {arenaCount} đấu trường
            </p>
            <nav aria-label="Workspaces">
              <Link href="/admin/pokiwar">Combat Studio&#x2009;↗</Link>
              <Link href="/admin/pet-studio">Pet Studio&#x2009;↗</Link>
              <Link href="/admin/pet-studio?tab=review">Duyệt Pet&#x2009;↗</Link>
            </nav>
            <div className="spotlight">
              <span>Xem chuyển động</span>
              <div>
                {matched.slice(0, 3).map((p) => {
                  const key = bundles.get(p.id)?.portrait;
                  const tier = petTier(p);
                  return (
                    <Link prefetch={false} key={p.id} href={link(p.id)}>
                      <span className="pet-bust">
                        {p.name.slice(0, 2)}
                        {game && key && (
                          <img
                            alt=""
                            width="36"
                            height="36"
                            loading="lazy"
                            decoding="async"
                            src={game + '/api/catalog/media/' + key}
                            onError={(e) => {
                              e.currentTarget.hidden = true;
                            }}
                          />
                        )}
                      </span>
                      <b>{p.name}</b>
                      <small>
                        {formatTier(tier)} · {formatElement(p.element)}
                      </small>
                    </Link>
                  );
                })}
              </div>
              {!matched.length && <Link href="/admin/assets">Quản lý gói R2 ↗</Link>}
            </div>
          </section>
          <dl className="aetheria-card summary-tiles">
            {tiles.map((t) => (
              <div key={t.label}>
                <dt>
                  {t.label}
                  <DockIcon name={t.icon} />
                </dt>
                <dd>{t.value}</dd>
                <small>{t.hint}</small>
              </div>
            ))}
          </dl>
          <section className="aetheria-card summary-chart">
            <h2>Pet theo hệ</h2>
            <p>Chọn cột để lọc danh sách Pet.</p>
            <div>
              <span>Thiếu gói</span>
              <span>Có gói R2</span>
              <div className="element-bars">
                {groups.map((g) => (
                  <button
                    key={g.element}
                    type="button"
                    aria-pressed={filter === g.element}
                    aria-label={g.element + ' · ' + g.ready + '/' + g.count + ' Pet có gói R2'}
                    title={g.element + ' · ' + g.ready + '/' + g.count + ' Pet có gói R2'}
                    onClick={() => setFilter(filter === g.element ? '' : g.element)}
                  >
                    <b>{g.count}</b>
                    <svg viewBox={'0 0 40 ' + scale * 24} preserveAspectRatio="none" aria-hidden="true">
                      <defs>
                        <pattern
                          id={'hatch-' + g.element}
                          width="7"
                          height="7"
                          patternUnits="userSpaceOnUse"
                          patternTransform="rotate(38)"
                        >
                          <rect width="7" height="7" fill="var(--tone)" />
                          <path d="M0 0V7" stroke="#ffffff82" strokeWidth="3" />
                        </pattern>
                      </defs>
                      {g.count > g.ready && (
                        <rect
                          x="0"
                          y={(scale - g.count) * 24}
                          rx="6"
                          width="40"
                          height={(g.count - g.ready) * 24 - 2}
                          fill={'url(#hatch-' + g.element + ')'}
                        />
                      )}
                      {g.ready > 0 && (
                        <rect
                          x="0"
                          y={(scale - g.ready) * 24}
                          rx="6"
                          width="40"
                          height={g.ready * 24}
                          fill="currentColor"
                        />
                      )}
                    </svg>
                    {g.element}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <div className="summary-side">
            <section className="aetheria-card">
              <h2>Độ phủ gói Pet</h2>
              <progress aria-label="Số Pet có gói R2" max={catalog.length || 1} value={matched.length} />
              <div>
                <strong>
                  {matched.length} / {catalog.length} Pet
                </strong>
                <span>{ratio}%</span>
              </div>
            </section>
            <section className="revision-card aetheria-card">
              <h2>Phiên bản gần đây</h2>
              <p>{data.published ? 'Đang dùng · v' + data.published : 'Chưa áp dụng'}</p>
              {data.history?.length ? (
                <ol>
                  {data.history.slice(0, 5).map((v) => (
                    <li key={v.id}>
                      <b>v{v.id}</b>
                      <span>{versionActions[v.action] ?? v.action}</span>
                      <time dateTime={v.created_at}>
                        {new Date(v.created_at).toLocaleString('vi-VN', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>Chưa có lịch sử.</p>
              )}
              <Link href="/admin/assets">Quản lý tài nguyên ↗</Link>
            </section>
          </div>
          <section className="catalog-card aetheria-card">
            <div className="card-heading">
              <h2>
                Danh sách Pet <small>({roster.length})</small>
              </h2>
              <label>
                <DockIcon name="search" />
                <input
                  type="search"
                  aria-label="Tìm Pet"
                  placeholder="Tìm Pet"
                  value={term}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <select aria-label="Lọc Pet theo hệ" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">Tất cả hệ</option>
                {elements.map((el) => (
                  <option key={el} value={el}>
                    {el}
                  </option>
                ))}
              </select>
            </div>
            <div className="pet-table">
              <table>
                <thead>
                  <tr>
                    <th>Pet</th>
                    <th>Hệ</th>
                    <th>Bậc</th>
                    <th>Gói R2</th>
                    <th>Phiên bản</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.map((p) => {
                    const asset = bundles.get(p.id);
                    const tier = petTier(p);
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link href={link(p.id)} prefetch={false}>
                            <span className="pet-bust">
                              {p.name.slice(0, 2)}
                              {asset?.portrait && game && (
                                <img
                                  alt=""
                                  src={game + '/api/catalog/media/' + asset.portrait}
                                  height="34"
                                  width="34"
                                  decoding="async"
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.hidden = true;
                                  }}
                                />
                              )}
                            </span>
                            {p.name}
                          </Link>
                        </td>
                        <td>
                          <span className="element-pill" data-element={p.element}>
                            {formatElement(p.element)}
                          </span>
                        </td>
                        <td>
                          <span className="tier-badge" data-tier={tier}>
                            {formatTier(tier)}
                          </span>
                        </td>
                        <td>
                          <span className={asset ? 'ready' : 'missing'}>{asset ? 'Đã có' : 'Còn thiếu'}</span>
                        </td>
                        <td>{asset?.version ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!roster.length && <p role="status">Không tìm thấy Pet phù hợp.</p>}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
