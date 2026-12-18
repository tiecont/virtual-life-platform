'use client';
import { useCallback, useDeferredValue, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import Link from 'next/link';
import {
  PET_RANKS,
  RANK_VISUAL_TIERS,
  isPetRank,
  isSPlusRank,
  normalizePetRank,
  type PetRank,
} from '@aetheria/asset-manifest-core';
import { useAdminSession } from '../../../../features/operations/modules/shell/presentation/admin-session-context';
import {
  getAdminCache,
  setAdminCache,
} from '../../../../features/operations/modules/shell/presentation/admin-query-cache';
import styles from './studio.module.css';

import {
  labels,
  stages,
  tabs,
  differences,
  type Body,
  type Strike,
  type Workspace,
  type Rig,
  type Result,
  type Cue,
  type Profile,
  type BespokeBadgeInfo,
} from './model';
import { Field, Catalog, Timing, Timeline, JointEditor, Outcome, PetCombatSpecCard } from './controls';
async function request(
  fetcher: (input: string, init?: RequestInit) => Promise<Response>,
  csrf?: string,
  data?: unknown,
) {
  const res = await fetcher('/api/admin/pokiwar', {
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

const eventLabels: Record<string, string> = {
  pet_action_started: 'Ra đòn',
  damage_impact: 'Chạm đích',
  match_cleared: 'Ăn ngọc',
  card_cut_in_triggered: 'Ultimate',
  rage_skill_triggered: 'Nộ',
};
type Action = Strike | 'idle' | 'board';

// Match and impact messages arrive on the animation path. Keep those updates
// local to the live region instead of reconciling every control on each beat.
function PreviewStatus({ reporter }: { reporter: Ref<(text: string) => void> }) {
  const [text, setText] = useState('Đang tải cảnh…');
  useImperativeHandle(reporter, () => setText, []);
  return <span role="status" className={styles.badge}>{text}</span>;
}

const RANK_SHORT_LABEL: Record<PetRank, string> = {
  D: 'D',
  C: 'C',
  B: 'B',
  A: 'A',
  S: 'S',
  legendary: 'Legendary',
  mega: 'Mega',
  mega_s: 'Mega S',
  galaxy: 'Galaxy',
  titan: 'Titan',
  ancient: 'Ancient',
};

function resolvePetRank(pet: { rank?: string; tier?: string }): PetRank {
  return normalizePetRank(pet.rank) ?? normalizePetRank(pet.tier) ?? 'B';
}

function formatRank(rank: PetRank): string {
  return RANK_VISUAL_TIERS[rank].labelVi;
}

function formatRankShort(rank: PetRank): string {
  return RANK_SHORT_LABEL[rank];
}

export default function Studio({
  game,
  bespokeBadges,
}: {
  game: string;
  bespokeBadges?: Record<string, BespokeBadgeInfo>;
}) {
  const { session, adminFetch, assetMode } = useAdminSession();
  const [ws, setWs] = useState<Workspace | undefined>(() =>
    getAdminCache<Workspace>('pokiwar-workspace'),
  );
  const [doc, setDoc] = useState<Body | undefined>(
    () => getAdminCache<Workspace>('pokiwar-workspace')?.body ?? undefined,
  );
  const [id, select] = useState(() => {
      const cached = getAdminCache<Workspace>('pokiwar-workspace')?.body;
      if (!cached) return '';
      const requested =
        typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('pet') ?? '') : '';
      return requested && Object.hasOwn(cached.profiles, requested) ? requested : cached.defaults.player;
    }),
    [opponentId, selectOpponent] = useState(
      () => getAdminCache<Workspace>('pokiwar-workspace')?.body?.defaults.opponent ?? '',
    ),
    [kind, action] = useState<Strike>('sword_strike');
  const [filter, search] = useState(''),
    query = useDeferredValue(filter).trim().toLowerCase();
  const [rank, byRank] = useState(''),
    [element, byElement] = useState(''),
    [view, byView] = useState('');
  const [tab, open] = useState(0),
    [message, say] = useState('');
  const reporter = useRef<((text: string) => void) | null>(null);
  const [playing, play] = useState(false),
    [ready, connect] = useState(false),
    [saving, lock] = useState(false);
  const [paused, pause] = useState(false),
    [muted, mute] = useState(true),
    [rate, speed] = useState(1);
  const [seed, setSeed] = useState(42),
    [loop, repeat] = useState(false),
    [focus, expand] = useState(false);
  const [rig, bind] = useState<Rig | null>(null),
    [result, show] = useState<Result>();
  const [compare, compareToLive] = useState(false),
    [auto, autoSave] = useState(true);
  const [rankFeelPreview, setRankFeelPreview] = useState<PetRank | ''>('');
  const [busyId, setBusyId] = useState('');
  const playhead = useRef<((frame: number) => void) | null>(null);
  const move = (frame: number) => playhead.current?.(frame);
  const frame = useRef<HTMLIFrameElement>(null),
    container = useRef<HTMLElement>(null);
  const past = useRef<Body[]>([]),
    future = useRef<Body[]>([]),
    last = useRef(0),
    inFlight = useRef(false),
    failed = useRef<Body | undefined>(undefined);
  const dirtyRef = useRef(false);
  const load = useCallback(async (forceReset = false) => {
    const value: Workspace = await request(adminFetch);
    setAdminCache('pokiwar-workspace', value);
    const requested = new URLSearchParams(location.search).get('pet') ?? '';
    setWs(value);
    if (value.body && (forceReset || !dirtyRef.current)) {
      setDoc(value.body);
      select(
        (old) =>
          [old, requested].find((key) => Object.hasOwn(value.body!.profiles, key)) ??
          value.body!.defaults.player,
      );
      selectOpponent((old) =>
        old && Object.hasOwn(value.body!.profiles, old) ? old : value.body!.defaults.opponent,
      );
      past.current = [];
      future.current = [];
      compareToLive(false);
    }
  }, [adminFetch]);
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void load().catch((e) => say(e.message));
    }
  }, [load]);
  const baseline = ws?.baseline ?? (ws?.published === ws?.revision ? ws?.body : null);
  const model = compare && baseline ? baseline : doc;
  const profile = model?.profiles[id];
  const board = model?.board;
  const dirty = !!doc && doc !== ws?.body;
  dirtyRef.current = dirty;
  const undo = (redo = false) => {
    if (!doc || compare || inFlight.current) return;
    const next = (redo ? future : past).current.pop();
    if (!next) return;
    (redo ? past : future).current.push(doc);
    last.current = 0;
    setDoc(next);
    say('');
    if (!next.profiles[id]) select(next.defaults.player);
  };
  const changeDoc = (next: Body) => {
    if (doc) {
      const now = performance.now();
      if (!last.current || now - last.current > 320) {
        past.current.push(doc);
        if (past.current.length > 60) past.current.shift();
      }
      future.current = [];
      last.current = now;
    }
    setDoc(next);
    say('');
  };
  const controls = useCallback(
    (data: object) => {
      if (game) frame.current?.contentWindow?.postMessage({ type: 'pokiwar-transport', ...data }, game);
    },
    [game],
  );
  const send = useCallback(
    (cue: Action) => {
      if (!game || !ready || !profile || !model) return;
      if (cue === 'idle') {
        performance.clearMarks('studio-switch');
        performance.mark('studio-switch');
      }
      play(true);
      setBusyId(id);
      pause(false);
      move(0);
      show(undefined);
      reporter.current?.(cue === 'idle' ? 'Đang tải Pet…' : 'Đang phát…');
      controls({ pause: false, rate, muted });
      frame.current?.contentWindow?.postMessage(
        {
          type: 'pokiwar-preview',
          id,
          opponent: opponentId || model.defaults.opponent,
          action: cue,
          profile,
          board,
          timing: model.timing,
          catalog: model.catalog,
          frames: model.frames,
          seed,
          rankFeelPreview: rankFeelPreview || null,
        },
        game,
      );
    },
    [game, ready, profile, id, opponentId, model, board, rate, muted, controls, seed, rankFeelPreview],
  );
  const latest = useRef(send);
  useLayoutEffect(() => {
    latest.current = send;
  }, [send]);
  useLayoutEffect(() => {
    let timer: number | undefined;
    function receive(e: MessageEvent) {
      if (
        e.origin !== game ||
        e.source !== frame.current?.contentWindow ||
        e.data?.type !== 'pokiwar-preview'
      )
        return;
      const v = e.data;
      if (v.state === 'ready') {
        connect(true);
        return;
      }
      if (v.state === 'frame') {
        if (v.id === id && Number.isInteger(v.frame)) move(v.frame);
        return;
      }
      if (v.state === 'event') {
        reporter.current?.(eventLabels[v.detail] ?? 'Đang phát…');
        return;
      }
      if (v.id && id !== v.id) return;
      play(false);
      setBusyId('');
      reporter.current?.(v.detail);
      pause(false);
      if (v.state === 'done') {
        move(0);
        if (v.action === 'idle' && performance.getEntriesByName('studio-switch').length) {
          performance.measure('studio-pet-ready', 'studio-switch');
          performance.clearMarks('studio-switch');
        }
        bind(v.rig);
        show(v.result);
        if (loop && v.action !== 'idle') timer = window.setTimeout(() => latest.current(v.action), 300);
      } else repeat(false);
    }
    window.addEventListener('message', receive);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [game, id, loop]);
  useLayoutEffect(() => {
    if (ready) latest.current('idle');
  }, [ready, id, opponentId, board, compare, rankFeelPreview]);
  useEffect(() => {
    if (!ready || !profile) return;
    controls({ id, idle: profile.idle });
  }, [controls, ready, id, profile?.idle]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        expand(false);
        repeat(false);
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        if (dirty && !compare) void save('draft');
      }
      if (
        k === 'z' &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLInputElement && ['text', 'search'].includes(e.target.type))
      ) {
        e.preventDefault();
        undo(e.shiftKey);
      }
    }
    document.addEventListener('keydown', shortcuts);
    return () => document.removeEventListener('keydown', shortcuts);
  });
  async function save(command: 'draft' | 'publish' | 'rollback', target?: number, automatic = false) {
    if (!session || !ws || inFlight.current || compare) return;
    if (
      command !== 'draft' &&
      (dirty ||
        !window.confirm(
          (command === 'publish' ? 'Áp dụng bản nháp' : 'Khôi phục bản ' + target) +
            ' trên ' +
            assetMode +
            '?',
        ))
    )
      return;
    inFlight.current = true;
    lock(true);
    say('');
    try {
      const response = await request(adminFetch, session.csrfToken, {
        action: command,
        expected: ws.revision,
        target,
        body: command === 'draft' ? doc : undefined,
      });
      if (command === 'draft' && doc) {
        const revision = response.revision;
        const current = {
          id: revision,
          created_at: new Date().toISOString(),
          action: command,
          actor: 'Bạn',
        };
        const nextWs: Workspace = {
          ...ws,
          revision,
          baseline,
          body: doc,
          history: [current, ...(ws.history ?? [])].slice(0, 40),
        };
        setAdminCache('pokiwar-workspace', nextWs);
        setWs(nextWs);
        last.current = 0;
        say(automatic ? 'Đã tự lưu v' + revision : 'Đã lưu nháp');
      } else {
        connect(false);
        await load(true);
        say('Đã cập nhật bản đang chạy');
      }
    } catch (e) {
      failed.current = doc;
      say(String(e));
      autoSave(false);
    } finally {
      lock(false);
      inFlight.current = false;
    }
  }
  useEffect(() => {
    if (!auto || !dirty || saving || !ws || !session || !doc || failed.current === doc || compare) return;
    const id = window.setTimeout(() => void save('draft', undefined, true), 2300);
    return () => clearTimeout(id);
  }, [auto, dirty, saving, ws, session, doc, compare]);
  const changes = useMemo(
    () => (tab === 4 && baseline && doc ? differences(baseline, doc) : []),
    [tab, baseline, doc],
  );
  const art = useMemo(
    () => new Map(ws?.assets?.filter((a) => a.type === 'pet').map((a) => [a.key, a])),
    [ws?.assets],
  );
  const pets = model?.catalog.pets_file.pets;
  const list = useMemo(
    () =>
      pets
        ?.filter((p) => {
          const petRank = resolvePetRank(p);
          return (
            (
              p.name +
              ' ' +
              p.id +
              ' ' +
              p.element +
              ' ' +
              petRank +
              ' ' +
              formatRank(petRank) +
              ' ' +
              formatRankShort(petRank) +
              ' dang ' +
              (p.form ?? 1)
            )
              .toLowerCase()
              .includes(query) &&
            (!element || p.element === element) &&
            (!rank || petRank === rank) &&
            (!view || (view === 'live') === art.has(p.id))
          );
        })
        .sort((a, b) => Number(art.has(b.id)) - Number(art.has(a.id))) ?? [],
    [pets, query, element, rank, view, art],
  );
  const rankCounts = useMemo(() => {
    const counts = new Map<PetRank, number>();
    for (const r of PET_RANKS) counts.set(r, 0);
    for (const p of pets ?? []) {
      const r = resolvePetRank(p);
      counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    return counts;
  }, [pets]);
  const badge = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
  const petButtons = useMemo(
    () =>
      list.map((p) => {
        const image = art.get(p.id)?.portrait;
        const petRank = resolvePetRank(p);
        return (
          <button
            key={p.id}
            disabled={playing}
            aria-pressed={p.id === id}
            onFocus={() => controls({ warm: p.id })}
            onPointerEnter={() => controls({ warm: p.id })}
            onClick={() => {
              if (p.id === id) return;
              setBusyId(p.id);
              select(p.id);
              action('sword_strike');
              bind(null);
              show(undefined);
              say('');
              repeat(false);
            }}
          >
            {image && game ? (
              <img
                alt=""
                width={42}
                height={42}
                loading="lazy"
                decoding="async"
                src={game + '/api/catalog/media/' + image}
              />
            ) : (
              <span className={styles.avatar}>{p.name.slice(0, 2)}</span>
            )}
            <span>
              <strong>{p.name}</strong>
              <small className={styles.listMetaRow}>
                <span className={styles.listRankPill} data-rank={petRank}>
                  {formatRankShort(petRank)}
                </span>
                <span>
                  Dạng {p.form ?? 1} · {badge(p.element)}
                </span>
              </small>
            </span>
            {art.has(p.id) && <i title="Có gói R2" />}
          </button>
        );
      }),
    [list, art, game, id, playing, controls],
  );
  if (!ws)
    return (
      <div className={styles.loading} role="status">
        {message || 'Đang mở Combat Studio…'}
      </div>
    );
  const file = (
    <label>
      Nhập cấu hình
      <input
        type="file"
        accept=".json"
        onChange={async (e) => {
          try {
            const source = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!session || !source || inFlight.current || compare) return;
            if (source.size > 1024 * 1024) throw Error('Tệp quá lớn');
            const parsed = JSON.parse(await source.text());
            const checked = await request(adminFetch, session.csrfToken, {
              action: 'draft',
              body: parsed,
              expected: ws.revision,
              validateOnly: true,
            });
            if (!checked.validated) throw Error('Sai cấu trúc');
            action('sword_strike');
            changeDoc(parsed);
            select(parsed.defaults.player);
          } catch {
            say('Tệp cấu hình không hợp lệ.');
          }
        }}
      />
    </label>
  );
  if (!doc || !profile || !model || !pets)
    return (
      <section className={styles.surface}>
        <h2>Khởi tạo Pokiwar</h2>
        {file}
        {message}
      </section>
    );
  const pet = pets.find((p) => p.id === id)!;
  const petRank = resolvePetRank(pet);
  const loadout = model.catalog.loadouts_file.loadouts.find((l) => l.pet_id === id);
  const card = model.catalog.cards_file.cards.find(
    (c) => (loadout?.ultimate_card_id && c.id === loadout.ultimate_card_id) || c.owner_pet_id === id,
  );
  const rage = model.catalog.skills_file.rage_skills.find((r) => r.id === loadout?.rage_skill_id);
  const authenticHasUltimate = Boolean(card && isSPlusRank(petRank));
  const previewHasUltimate = Boolean(rankFeelPreview && isSPlusRank(rankFeelPreview));
  const canTriggerUltimate = authenticHasUltimate || previewHasUltimate;
  const effectivePreviewRank: PetRank = rankFeelPreview || petRank;
  const clip =
    (kind === 'card_cast' ? card : kind === 'rage_skill' ? rage : undefined)?.effect.type === 'guard_buff'
      ? 'guard_buff'
      : kind;
  const active = profile[kind];
  const patch = (part: Partial<Body>) => changeDoc({ ...doc, ...part });
  const update = (change: Partial<Profile>) =>
    patch({ profiles: { ...doc.profiles, [id]: { ...profile, ...change } } });
  const change = (fields: Partial<Cue>) => update({ [kind]: { ...active, ...fields } });
  const options = (type: string) =>
    ws.assets
      ?.filter((a) => a.type === type)
      .map((a) => (
        <option key={a.key} value={a.key}>
          {a.key} · {a.version}
        </option>
      ));
  const seek = (n: number, joints = active.joints) => {
    if (playing) return;
    move(n);
    controls({ id, frame: n, cue: clip, joints });
  };
  const blocked = playing || !ready || !!busyId;
  const frozen = saving || compare;
  const transport = (value: boolean) => {
    pause(value);
    controls({ pause: value });
  };
  return (
    <section ref={container} className={styles.surface} data-focus={focus}>
      <header className={styles.toolbar}>
        <div>
          <small>
            POKIWAR&#x3000;/&#x3000;{assetMode.toUpperCase()} · v{ws.published ?? '—'}
          </small>
          <h2>Combat Studio</h2>
        </div>
        <span role="status" className={styles.notice}>
          {saving ? 'Đang lưu…' : message || (dirty ? 'Chưa lưu' : 'Bản làm việc v' + ws.revision)}
        </span>
        <label className={styles.rankFeelPick} title="Xem thử UI/VFX/camera theo từng bậc D→Ancient (không ghi vào catalog)">
          <span>Rank Feel</span>
          <select
            aria-label="Thử Cảm Giác Bậc"
            data-testid="studio-rank-feel-select"
            disabled={playing}
            value={rankFeelPreview}
            onChange={(e) => {
              const raw = e.target.value;
              const next: PetRank | '' = isPetRank(raw) ? raw : '';
              setRankFeelPreview(next);
              repeat(false);
              if (kind === 'card_cast' && !authenticHasUltimate && (!next || !isSPlusRank(next))) {
                action('sword_strike');
              }
            }}
          >
            <option value="">Theo Pet ({formatRankShort(petRank)})</option>
            {PET_RANKS.map((r) => (
              <option key={r} value={r}>
                {formatRankShort(r)} · {formatRank(r)}
                {isSPlusRank(r) ? ' ★ Ultimate' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.autosave}>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              failed.current = undefined;
              autoSave(e.target.checked);
            }}
          />{' '}
          Tự lưu
        </label>
        <button
          aria-label="Hoàn tác"
          title="Ctrl Z"
          disabled={frozen || !past.current.length}
          onClick={() => undo()}
        >
          ↶
        </button>
        <button
          aria-label="Làm lại"
          title="Ctrl Shift Z"
          disabled={frozen || !future.current.length}
          onClick={() => undo(true)}
        >
          ↷
        </button>
        <button disabled={frozen || !dirty} onClick={() => save('draft')}>
          Lưu nháp
        </button>
        <button
          className={styles.primary}
          disabled={frozen || dirty || ws.history?.[0]?.action !== 'draft'}
          onClick={() => save('publish')}
        >
          Áp dụng
        </button>
      </header>
      <div className={styles.layout}>
        <aside className={styles.library}>
          <div className={styles.line}>
            <strong>Thư viện Pet</strong>
            <small>
              {list.length} / {pets.length}
            </small>
          </div>
          <input
            type="search"
            aria-label="Tìm Pet"
            placeholder="Tìm tên hoặc hệ…"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <div className={styles.filters}>
            <select aria-label="Hệ" value={element} onChange={(e) => byElement(e.target.value)}>
              <option value="">Hệ</option>
              {Array.from(new Set(pets.map((p) => p.element))).map((v) => (
                <option key={v} value={v}>
                  {badge(v)}
                </option>
              ))}
            </select>
            <select aria-label="Bậc" value={rank} onChange={(e) => byRank(e.target.value)}>
              <option value="">Tất cả 11 Bậc</option>
              {PET_RANKS.map((r) => (
                <option key={r} value={r}>
                  {formatRankShort(r)} · {formatRank(r)} ({rankCounts.get(r) ?? 0})
                </option>
              ))}
            </select>
          </div>
          <select aria-label="Trạng thái" value={view} onChange={(e) => byView(e.target.value)}>
            <option value="">Tất cả · {art.size} gói R2</option>
            <option value="live">Có gói R2</option>
            <option value="missing">Thiếu hình ảnh</option>
          </select>
          <div role="group" className={styles.list} aria-label="Danh sách Pet">
            {petButtons}
            {!list.length && <p>Không tìm thấy Pet.</p>}
          </div>
        </aside>
        <div className={styles.editor}>
          <div className={styles.line}>
            <div className={styles.stageTitle}>
              <h3>{pet.name}</h3>
              <span className={styles.tierPill} data-rank={petRank}>
                {formatRank(petRank)}
              </span>
              <span className={styles.formPill}>Dạng {pet.form ?? 1}</span>
              <span className={styles.elemPill}>{badge(pet.element)}</span>
              {rankFeelPreview && (
                <span className={styles.tierPill} data-rank={rankFeelPreview} data-testid="studio-rank-feel-pill">
                  Thử {formatRankShort(rankFeelPreview)}
                </span>
              )}
            </div>
            <label className={styles.targetPick}>
              <span>Mục tiêu</span>
              <select
                aria-label="Chọn Pet mục tiêu"
                disabled={playing}
                value={opponentId || model.defaults.opponent}
                onChange={(e) => {
                  selectOpponent(e.target.value);
                  repeat(false);
                }}
              >
                {pets.map((p) => {
                  const oppRank = resolvePetRank(p);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatRankShort(oppRank)} · D{p.form ?? 1})
                    </option>
                  );
                })}
              </select>
            </label>
            <button aria-label="Tập trung" aria-pressed={focus} onClick={() => expand(!focus)}>
              {focus ? 'Thu gọn' : '⛶'}
            </button>
          </div>
          <div
            className={styles.stage}
            data-pet={id}
            data-active={ready && !blocked}
          >
            {game && ws.published ? (
              <iframe
                key={ws.published}
                ref={frame}
                title="Xem thử trận đấu"
                allow="autoplay"
                src={game + '/?studio-preview'}
              />
            ) : (
              <p>Chưa có cấu hình đã áp dụng</p>
            )}
            <PreviewStatus reporter={reporter} />
            {result && <Outcome result={result} />}
          </div>
          <div className={styles.actions}>
            {(Object.keys(labels) as Strike[])
              .filter((k) => k !== 'guard_buff' && (k !== 'card_cast' || canTriggerUltimate))
              .map((k) => (
                <button
                  key={k}
                  disabled={blocked}
                  aria-pressed={kind === k}
                  data-rank={k === 'card_cast' ? effectivePreviewRank : undefined}
                  onClick={() => {
                    action(k);
                    send(k);
                  }}
                >
                  {k === 'card_cast' && !authenticHasUltimate
                    ? `Ultimate (Thử ${formatRankShort(effectivePreviewRank)})`
                    : labels[k]}
                </button>
              ))}
            <button disabled={blocked} onClick={() => send('board')}>
              Thử lượt ngọc
            </button>
            {!canTriggerUltimate && (
              <span className={styles.ultimateGateNote} data-testid="studio-ultimate-gate-note">
                Bậc D–A không có Ultimate · Mở khóa từ Bậc S
              </span>
            )}
          </div>
          <div className={styles.line}>
            <button disabled={blocked} className={styles.primary} onClick={() => send(kind)}>
              Phát lại
            </button>
            <button
              disabled={!playing}
              aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
              onClick={() => transport(!paused)}
            >
              {paused ? '▶' : 'Ⅱ'}
            </button>
            <button
              aria-label="Bước một khung"
              disabled={!playing}
              onClick={() => {
                pause(true);
                controls({ step: true });
              }}
            >
              ▸│
            </button>
            <button aria-label="Lặp" aria-pressed={loop} onClick={() => repeat(!loop)}>
              ↻
            </button>
            <button
              aria-label="Âm thanh"
              aria-pressed={!muted}
              onClick={() => {
                controls({ muted: !muted });
                mute(!muted);
              }}
            >
              {muted ? 'Bật âm' : 'Tắt âm'}
            </button>
            <select
              aria-label="Tốc độ xem"
              value={rate}
              onChange={(e) => {
                const rate = Number(e.target.value);
                speed(rate);
                controls({ rate });
              }}
            >
              {[0.25, 0.5, 1, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
            <input
              aria-label="Seed"
              type="number"
              min={0}
              max={4294967295}
              value={seed}
              onChange={(e) => {
                if (e.target.validity.valid && Number.isSafeInteger(e.target.valueAsNumber))
                  setSeed(e.target.valueAsNumber);
              }}
            />
            <button
              aria-pressed={compare}
              disabled={blocked || !baseline?.profiles[id]}
              onClick={() => compareToLive(!compare)}
            >
              {compare ? 'Về bản nháp' : 'Xem bản live'}
            </button>
          </div>
          <fieldset disabled={compare || playing}>
            <Timeline
              cue={active}
              rig={rig}
              clip={clip}
              change={change}
              playhead={playhead}
              seek={seek}
              rest={() => {
                move(0);
                controls({ rest: true, id });
              }}
            />
          </fieldset>
        </div>
        <aside className={styles.inspector}>
          <nav>
            {tabs.map((k, i) => (
              <button key={k} aria-pressed={tab === i} onClick={() => open(i)}>
                {k}
              </button>
            ))}
          </nav>
          <div className={styles.inspectorScroll}>
            {compare && <p>Đang xem bản đang áp dụng · chỉ đọc</p>}
            <fieldset className={styles.formSet} disabled={compare || saving || playing}>
            {tab === 0 && (
              <>
                <div className={styles.line}>
                  <h3>{labels[kind]}</h3>
                  <Link href={'/admin/pet-studio?key=' + encodeURIComponent(id)}>Pet Studio ↗</Link>
                </div>
                {kind === 'card_cast' && (
                  <p>
                    {card?.description ??
                      `Chế độ thử cảm giác Bậc ${formatRank(effectivePreviewRank)} (không sửa dữ liệu catalog Pet Sub-S).`}
                  </p>
                )}
                <PetCombatSpecCard
                  pet={pet}
                  card={card}
                  rage={rage}
                  bespoke={bespokeBadges?.[pet.id]}
                  activeKind={kind}
                  compact
                />
                <Field title="Nhịp chờ" min={0.2} value={profile.idle} change={(idle) => update({ idle })} />
                {Object.entries(stages)
                  .slice(0, 5)
                  .map(([key, title]) => (
                    <Field
                      key={key}
                      title={title}
                      value={active[key as keyof typeof stages]}
                      min={0.2}
                      change={(n) => change({ [key]: n })}
                    />
                  ))}
                <h4>Hiệu ứng · camera · âm thanh</h4>
                <div className={styles.effects}>
                  <input
                    aria-label="Màu"
                    type="color"
                    value={active.tint}
                    onChange={(e) => change({ tint: e.target.value })}
                  />
                  <select
                    aria-label="Hiệu ứng"
                    value={active.effect ?? ''}
                    onChange={(e) => change({ effect: e.target.value || null })}
                  >
                    <option value="">Hiệu ứng theo rig</option>
                    {options('vfx')}
                  </select>
                </div>
                <Field
                  title="Độ sáng"
                  max={1}
                  value={active.opacity}
                  change={(opacity) => change({ opacity })}
                />
                <Field
                  title="Dư ảnh"
                  min={0.2}
                  value={active.linger}
                  change={(linger) => change({ linger })}
                />
                <Field title="Rung cảnh" max={3} value={active.shake} change={(shake) => change({ shake })} />
                <Field
                  title="Chớp nền"
                  max={1}
                  value={active.flash ?? 1}
                  change={(flash) => change({ flash })}
                />
                <label>
                  Nguồn âm thanh
                  <select
                    value={active.soundSlot ?? ''}
                    onChange={(event) => change({ soundSlot: event.target.value || undefined })}
                  >
                    <option value="">Theo Pet và hệ</option>
                    {active.soundSlot && !ws.soundSlots?.includes(active.soundSlot) && (
                      <option disabled value={active.soundSlot}>
                        {active.soundSlot} · chưa có gói
                      </option>
                    )}
                    {ws.soundSlots?.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </label>
                {!ws.soundSlots?.length && <small>Chưa có gói SFX chung đang áp dụng.</small>}
                <Field
                  title="Âm lượng"
                  max={1}
                  value={active.sound ?? 1}
                  change={(sound) => change({ sound })}
                />
                {rig ? (
                  <JointEditor
                    key={id + kind}
                    rig={rig}
                    cue={active}
                    clip={clip}
                    change={change}
                    seek={seek}
                  />
                ) : (
                  <p>{ready ? 'Chưa có rig tách khớp.' : 'Đang tải rig…'}</p>
                )}
              </>
            )}
            {tab === 1 && <Timing doc={model} patch={patch} />}
            {tab === 2 && (
              <>
                <PetCombatSpecCard
                  pet={pet}
                  card={card}
                  rage={rage}
                  bespoke={bespokeBadges?.[pet.id]}
                  activeKind={kind}
                />
                <Catalog doc={model} pet={pet} patch={patch} />
                {file}
              </>
            )}
            {tab === 3 && (
              <>
                <label>
                  Bộ ngọc
                  <select value={model.board} onChange={(e) => patch({ board: e.target.value })}>
                    {options('board')}
                  </select>
                </label>
                {Object.keys(model.frames).map((key) => (
                  <label key={key}>
                    Khung · {key}
                    <select
                      value={model.frames[key] ?? ''}
                      onChange={(e) =>
                        patch({
                          frames: {
                            ...model.frames,
                            [key]: e.target.value || null,
                          },
                        })
                      }
                    >
                      <option value="">Mặc định</option>
                      {options('ui')}
                    </select>
                  </label>
                ))}
                <label>
                  Pet khởi đầu
                  <select
                    value={model.defaults.starter}
                    onChange={(e) =>
                      patch({
                        defaults: {
                          ...model.defaults,
                          starter: e.target.value,
                        },
                      })
                    }
                  >
                    {pets
                      .filter((p) => p.form === 1 && !p.evolves_from)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatRankShort(resolvePetRank(p))} · D1)
                        </option>
                      ))}
                  </select>
                </label>
                <Link href="/admin/assets">Quản lý phiên bản R2 ↗</Link>
              </>
            )}
            {tab === 4 && (
              <>
                <h4>
                  {changes.length} thay đổi so với v{ws.published}
                </h4>
                {changes.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
                {ws.history?.map((h) => (
                  <div key={h.id} className={styles.history}>
                    <strong>
                      v{h.id} · {h.action}
                    </strong>
                    <small>
                      {h.actor} · {new Date(h.created_at).toLocaleString('vi-VN')}
                    </small>
                    {h.action !== 'draft' && h.id !== ws.published && (
                      <button disabled={dirty} onClick={() => save('rollback', h.id)}>
                        Khôi phục
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
            </fieldset>
          </div>
        </aside>
      </div>
    </section>
  );
}
