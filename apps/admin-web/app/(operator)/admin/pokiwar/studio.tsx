'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAdminSession } from '../../../../features/operations/modules/shell/presentation/admin-session-context';
import styles from './studio.module.css';

const labels = {
  sword_strike: 'Đánh thường',
  elemental_cast: 'Chiêu hệ',
  rage_skill: 'Nộ',
  card_cast: 'Ultimate',
  guard_buff: 'Phòng thủ',
};
type Strike = keyof typeof labels;
type Cue = { tint: string; effect: string | null } & Record<
  'focus' | 'load' | 'release' | 'recover' | 'settle' | 'opacity' | 'linger' | 'shake',
  number
>;
type Profile = Record<Strike, Cue> & { idle: number };
type Pet = {
  id: string;
  name: string;
  tier: string;
  element: string;
  rank: string;
  form: number | null;
  rig_archetype: string;
  evolves_from: string | null;
};
type Body = {
  catalog: {
    pets_file: { pets: Pet[] };
    cards_file: { cards: { owner_pet_id: string; description: string }[] };
  };
  profiles: Record<string, Profile>;
  timing: Record<string, Record<string, unknown>>;
  defaults: Record<string, string>;
  board: string;
  frames: Record<string, string | null>;
};
type Workspace = {
  revision: number;
  published: number | null;
  body: Body | null;
  assets: { type: string; key: string; version: string }[] | null;
  history: { id: number; actor: string; action: string; created_at: string }[] | null;
};
const stages = {
  focus: 'Lấy đà',
  load: 'Tích lực',
  release: 'Ra đòn',
  recover: 'Thu đòn',
  settle: 'Về tư thế',
  opacity: 'Độ sáng',
  linger: 'Dư ảnh',
  shake: 'Rung màn hình',
};
const groups: Record<string, string> = {
  playback: 'Tốc độ',
  swap: 'Đổi ngọc',
  match_clear: 'Ăn ngọc',
  board_refill: 'Rơi ngọc',
  cascade: 'Liên kích',
  turn: 'Đổi lượt',
  impact: 'Va chạm',
  pet_idle: 'Nhịp thở',
  pet_action: 'Ra đòn',
  card_cutin: 'Thẻ bài',
  audio: 'Âm thanh',
  energy_orb: 'Tài nguyên',
  gem_transform: 'Đổi loại ngọc',
  resource_drain: 'Hút năng lượng',
  deadlock: 'Xáo bàn',
};
const tabs = ['Chuyển động', 'Timing', 'Catalog', 'Tài nguyên', 'Lịch sử'];
async function request(csrf?: string, data?: unknown) {
  const res = await fetch('/api/admin/pokiwar', {
    cache: 'no-store',
    ...(csrf
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const value = await res.json();
  if (!res.ok) throw Error(value.error?.message ?? value.message ?? 'Không thể đọc hoặc ghi cấu hình.');
  return value;
}

function Field({
  title,
  value,
  change,
  min = 0,
  max = 4,
  step = 0.01,
}: {
  title: string;
  value: number;
  change: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className={styles.field}>
      <span>{title}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
      <input
        aria-label={title}
        type="number"
        min={min}
        max={max}
        step="any"
        value={Number(value.toFixed(3))}
        onChange={(e) => {
          if (e.target.validity.valid && Number.isFinite(e.target.valueAsNumber))
            change(e.target.valueAsNumber);
        }}
      />
    </label>
  );
}
export default function Studio({ game }: { game: string }) {
  const { session, assetMode } = useAdminSession();
  const [ws, setWs] = useState<Workspace>();
  const [doc, setDoc] = useState<Body>();
  const [filter, search] = useState(''),
    [id, select] = useState(''),
    [kind, action] = useState<Strike>('sword_strike');
  const [tab, open] = useState(0),
    [group, pickGroup] = useState('board_refill');
  const [message, say] = useState(''),
    [status, report] = useState('Đang tải cảnh…');
  const [playing, play] = useState(false),
    [ready, connect] = useState(false),
    [saving, lock] = useState(false);
  const [raw, edit] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  const load = useCallback(async () => {
    const value: Workspace = await request();
    setWs(value);
    const pet = new URLSearchParams(location.search).get('pet') ?? '';
    if (value.body) {
      setDoc(value.body);
      select(
        (old) =>
          [old, pet].find((key) => Object.hasOwn(value.body!.profiles, key)) ?? value.body!.defaults.player,
      );
    }
    edit('');
  }, []);
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void load().catch((error) => say(error.message));
    }
  }, [load]);
  const profile = doc?.profiles[id],
    board = doc?.board,
    timing = doc?.timing;
  const send = useCallback(
    (cue: Strike | 'idle' | 'board') => {
      if (!game || !profile || !ready) return;
      play(true);
      report(cue === 'idle' ? 'Đang tải Pet…' : 'Đang phát…');
      frame.current?.contentWindow?.postMessage(
        { type: 'pokiwar-preview', id, action: cue, profile, board, timing },
        game,
      );
    },
    [game, ready, id, profile, board, timing],
  );
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        e.origin !== game ||
        e.source !== frame.current?.contentWindow ||
        e.data?.type !== 'pokiwar-preview'
      )
        return;
      if (e.data.state === 'ready') connect(true);
      else {
        play(false);
        report(e.data.detail);
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [game]);
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  }, [send]);
  useEffect(() => {
    if (ready) latest.current('idle');
  }, [ready, id, board, profile?.idle]);
  const dirty = doc !== ws?.body || !!raw;
  useEffect(() => {
    if (!dirty) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
  async function save(command: 'draft' | 'publish' | 'rollback', target?: number) {
    if (!session || !ws || saving) return;
    if (
      command !== 'draft' &&
      !window.confirm(
        (command === 'publish' ? 'Áp dụng bản nháp' : 'Khôi phục bản ' + target) + ' trên ' + assetMode + '?',
      )
    )
      return;
    lock(true);
    say('');
    try {
      await request(session.csrfToken, {
        action: command,
        expected: ws.revision,
        target,
        body: command === 'draft' ? doc : undefined,
      });
      if (command !== 'draft') connect(false);
      await load();
      say(command === 'draft' ? 'Đã lưu nháp' : 'Đã cập nhật bản đang chạy');
    } catch (e) {
      say(String(e));
    } finally {
      lock(false);
    }
  }
  if (!ws) return <div role="status">{message || 'Đang đọc PostgreSQL…'}</div>;
  const file = (
    <label>
      Nhập cấu hình
      <input
        type="file"
        accept=".json"
        onChange={async (e) => {
          try {
            const parsed = JSON.parse(await e.target.files![0].text());
            if (!parsed?.profiles?.[parsed?.defaults?.player] || !parsed?.catalog?.pets_file?.pets)
              throw Error('Sai cấu trúc');
            setDoc(parsed);
            select(parsed.defaults.player);
          } catch {
            say('Tệp cấu hình không hợp lệ.');
          }
        }}
      />
    </label>
  );
  if (!doc || !profile)
    return (
      <section className={styles.surface}>
        <h2>Khởi tạo Pokiwar</h2>
        {file}
        {message}
      </section>
    );
  const pets = doc.catalog.pets_file.pets,
    pet = pets.find((p) => p.id === id)!;
  const card = doc.catalog.cards_file.cards.find((c) => c.owner_pet_id === id);
  const active = profile[kind];
  const patch = (part: Partial<Body>) => setDoc({ ...doc, ...part });
  const update = (change: Partial<Profile>) =>
    patch({ profiles: { ...doc.profiles, [id]: { ...profile, ...change } } });
  const change = (fields: Partial<Cue>) => update({ [kind]: { ...active, ...fields } });
  const items = (type: string) => (ws.assets ?? []).filter((a) => a.type === type);
  const art = new Set(items('pet').map((a) => a.key));
  const list = pets
    .filter((p) => (p.name + ' ' + p.id + ' ' + p.element).toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => Number(art.has(b.id)) - Number(art.has(a.id)));
  const options = (type: string) =>
    items(type).map((a) => (
      <option key={a.key} value={a.key}>
        {a.key} · {a.version}
      </option>
    ));
  const frozen = saving || !!raw;
  return (
    <section className={styles.surface}>
      <header>
        <div>
          <small>
            POKIWAR　/　{assetMode.toUpperCase()}　·　v{ws.published ?? '—'}
          </small>
          <h2>Combat Studio</h2>
        </div>
        <span role="status">{message || (dirty ? 'Chưa lưu' : 'Bản làm việc v' + ws.revision)}</span>
        <button
          disabled={frozen || !dirty}
          onClick={() => {
            setDoc(ws.body ?? undefined);
            if (ws.body) select(ws.body.defaults.player);
          }}
        >
          Hoàn tác
        </button>
        <button disabled={frozen || !dirty} onClick={() => save('draft')}>
          Lưu nháp
        </button>
        <button
          className={styles.primary}
          disabled={saving || dirty || ws.history?.[0]?.action !== 'draft'}
          onClick={() => save('publish')}
        >
          Áp dụng
        </button>
      </header>
      <div className={styles.layout}>
        <aside>
          <input
            type="search"
            placeholder="Tìm Pet hoặc hệ"
            aria-label="Tìm Pet"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <small>
            {list.length} PET　·　{art.size} GÓI R2
          </small>
          <div className={styles.list}>
            {list.map((p) => (
              <button
                key={p.id}
                disabled={playing}
                aria-pressed={p.id === id}
                onClick={() => {
                  select(p.id);
                  action('sword_strike');
                  say('');
                }}
              >
                <strong>{p.name}</strong>
                <small>
                  {p.element} · {p.rank} {p.form ? ' / ' + p.form : ''} {art.has(p.id) ? ' · R2' : ''}
                </small>
              </button>
            ))}
          </div>
        </aside>
        <div className={styles.editor}>
          <div className={styles.line}>
            <h3>{pet.name}</h3>
            <span>
              {status}　·　Mục tiêu cố định · {pets.find((p) => p.id === ws.body?.defaults.opponent)?.name}
            </span>
          </div>
          {game && ws.published ? (
            <iframe key={ws.published} ref={frame} title="Xem thử trận đấu" src={game + '/?studio-preview'} />
          ) : (
            <p>Chưa có game hoặc cấu hình đã áp dụng.</p>
          )}
          <div className={styles.line}>
            {(Object.keys(labels) as Strike[])
              .filter((k) => k !== 'guard_buff' && (k !== 'card_cast' || !!card))
              .map((k) => (
                <button
                  disabled={!ready || playing}
                  key={k}
                  aria-pressed={k === kind}
                  onClick={() => {
                    action(k);
                    send(k);
                  }}
                >
                  {labels[k]}
                </button>
              ))}
            <button disabled={!ready || playing} onClick={() => send('board')}>
              Thử lượt ngọc
            </button>
            <button className={styles.primary} disabled={!ready || playing} onClick={() => send(kind)}>
              ▶ Phát lại
            </button>
          </div>
          {kind === 'card_cast' && <p>{card?.description}</p>}
          <nav>
            {tabs.map((name, i) => (
              <button key={name} aria-pressed={i === tab} onClick={() => open(i)}>
                {name}
              </button>
            ))}
          </nav>
          <fieldset disabled={saving}>
            {tab === 0 && (
              <>
                <div className={styles.line}>
                  <strong>{labels[kind]}</strong>
                  <label>
                    Màu{' '}
                    <input
                      type="color"
                      value={active.tint}
                      onChange={(e) => change({ tint: e.target.value })}
                    />
                  </label>
                  <select
                    aria-label="Hiệu ứng"
                    value={active.effect ?? ''}
                    onChange={(e) => change({ effect: e.target.value || null })}
                  >
                    <option value="">Hiệu ứng theo rig</option>
                    {options('vfx')}
                  </select>
                  <Link href={'/admin/pet-studio?key=' + encodeURIComponent(id)}>Sửa rig ↗</Link>
                </div>
                <div className={styles.grid}>
                  <Field
                    title="Nhịp chờ"
                    value={profile.idle}
                    min={0.2}
                    change={(idle) => update({ idle })}
                  />
                  {Object.entries(stages).map(([k, label]) => (
                    <Field
                      key={k}
                      title={label}
                      value={active[k as keyof typeof stages]}
                      change={(n) => change({ [k]: n })}
                      min={['shake', 'opacity'].includes(k) ? 0 : 0.2}
                      max={k === 'opacity' ? 1 : k === 'shake' ? 3 : 4}
                    />
                  ))}
                </div>
              </>
            )}
            {tab === 1 && (
              <>
                <select aria-label="Nhóm timing" value={group} onChange={(e) => pickGroup(e.target.value)}>
                  {Object.keys(timing!)
                    .filter((k) => k !== 'schema_version')
                    .map((k) => (
                      <option key={k} value={k}>
                        {groups[k] ?? k}
                      </option>
                    ))}
                </select>
                <div className={styles.grid}>
                  {Object.entries(timing![group]).map(([key, n]) =>
                    typeof n === 'number' ? (
                      <Field
                        key={key}
                        title={key.replaceAll('_', ' ')}
                        value={n}
                        min={key.endsWith('_ms') ? 1 : 0}
                        max={
                          key.endsWith('_ms')
                            ? 15000
                            : key.endsWith('px')
                              ? 512
                              : key.includes('semitones')
                                ? 24
                                : 1
                        }
                        step={key.endsWith('_ms') ? 1 : 0.005}
                        change={(value) =>
                          patch({ timing: { ...timing, [group]: { ...timing![group], [key]: value } } })
                        }
                      />
                    ) : null,
                  )}
                </div>
              </>
            )}
            {tab === 2 && (
              <>
                <div className={styles.line}>
                  <label>
                    Tên Pet{' '}
                    <input
                      value={pet.name}
                      onChange={(e) =>
                        patch({
                          catalog: {
                            ...doc.catalog,
                            pets_file: {
                              ...doc.catalog.pets_file,
                              pets: pets.map((p) => (p === pet ? { ...p, name: e.target.value } : p)),
                            },
                          },
                        })
                      }
                    />
                  </label>
                </div>
                <div className={styles.grid}>
                  {Object.entries(pet).map(([key, n]) =>
                    typeof n === 'number' && key !== 'form' ? (
                      <Field
                        key={key}
                        title={key}
                        min={1}
                        max={65535}
                        step={1}
                        value={n}
                        change={(value) =>
                          patch({
                            catalog: {
                              ...doc.catalog,
                              pets_file: {
                                ...doc.catalog.pets_file,
                                pets: pets.map((p) => (p === pet ? { ...p, [key]: value } : p)),
                              },
                            },
                          })
                        }
                      />
                    ) : null,
                  )}
                </div>
                <details>
                  <summary>Cấu hình nâng cao · JSON</summary>
                  <textarea
                    aria-label="Cấu hình"
                    value={raw || JSON.stringify(doc, null, 2)}
                    onChange={(e) => edit(e.target.value)}
                  />
                  <button
                    onClick={() => {
                      try {
                        const value = JSON.parse(raw);
                        if (
                          !value.profiles?.[id] ||
                          !value.catalog?.pets_file?.pets?.some((p: Pet) => p.id === id)
                        )
                          throw Error('Thiếu Pet');
                        setDoc(value);
                        edit('');
                      } catch {
                        say('Kiểm tra lại JSON');
                      }
                    }}
                  >
                    Dùng thay đổi
                  </button>
                  <button onClick={() => edit('')}>Bỏ chỉnh JSON</button>
                  {file}
                </details>
              </>
            )}
            {tab === 3 && (
              <div className={styles.grid}>
                <label>
                  Bộ ngọc
                  <select value={doc.board} onChange={(e) => patch({ board: e.target.value })}>
                    {options('board')}
                  </select>
                </label>
                {Object.keys(doc.frames).map((key) => (
                  <label key={key}>
                    Khung · {key}
                    <select
                      value={doc.frames[key] ?? ''}
                      onChange={(e) => patch({ frames: { ...doc.frames, [key]: e.target.value || null } })}
                    >
                      <option value="">Mặc định</option>
                      {options('ui')}
                    </select>
                  </label>
                ))}
                {Object.entries(doc.defaults)
                  .filter(([role]) => role === 'starter')
                  .map(([role, current]) => (
                    <label key={role}>
                      Pet khởi đầu
                      <select
                        value={current}
                        onChange={(e) => patch({ defaults: { ...doc.defaults, [role]: e.target.value } })}
                      >
                        {pets
                          .filter((p) => role !== 'starter' || (p.tier === 'basic' && !p.evolves_from))
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
                <Link href="/admin/assets">Quản lý phiên bản R2 ↗</Link>
              </div>
            )}
            {tab === 4 &&
              ws.history?.map((h) => (
                <div key={h.id} className={styles.line}>
                  <strong>
                    v{h.id} · {h.action}
                  </strong>
                  <span>
                    {h.actor} · {new Date(h.created_at).toLocaleString('vi-VN')}
                  </span>
                  {h.action !== 'draft' && h.id !== ws.published && (
                    <button disabled={dirty} onClick={() => save('rollback', h.id)}>
                      Khôi phục
                    </button>
                  )}
                </div>
              ))}
          </fieldset>
        </div>
      </div>
    </section>
  );
}
