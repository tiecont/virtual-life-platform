import { useImperativeHandle, useState, type Ref } from 'react';
import styles from './studio.module.css';
import type { Body, Pet, Strike, Rig, Joint, Cue, Result } from './model';
import { groups, stages } from './model';
export function Field({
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

const friendly: Record<string, string> = {
  max_hp: 'Máu tối đa',
  atk: 'Công',
  def: 'Giáp',
  speed: 'Tốc độ',
  max_shield: 'Khiên tối đa',
  max_mana: 'Mana tối đa',
  max_rage: 'Nộ tối đa',
  max_elemental_charge: 'Điện tích hệ',
  hp: 'Máu',
  shield: 'Khiên',
  mana: 'Mana',
  rage: 'Nộ',
  elemental_charge: 'Điện tích',
  base: 'Cơ bản',
  per_elemental: 'Mỗi ngọc hệ',
  cost: 'Chi phí',
  effect: 'Hiệu ứng',
  description: 'Mô tả',
  remaining_turns: 'Số lượt',
  cooldown: 'Hồi chiêu',
  ends_turn: 'Kết thúc lượt',
  name: 'Tên',
  magnitude_pm: 'Cường độ ‰',
  rage_cost: 'Nộ cần dùng',
  target_status: 'Trạng thái mục tiêu',
  self_status: 'Trạng thái bản thân',
};
function Tree({ name, value, update }: { name: string; value: unknown; update: (v: unknown) => void }) {
  const title = friendly[name] ?? name.replaceAll('_', ' ');
  if (!value && value !== 0 && value !== false && value !== '') return null;
  if (typeof value === 'object') {
    return (
      <details className={styles.branch}>
        <summary>{title}</summary>
        {Object.entries(value).map(([key, item]) => {
          const label = Array.isArray(value) ? (item?.name ?? item?.id ?? key) : key;
          return (
            <Tree
              key={key}
              name={label}
              value={item}
              update={(n) =>
                update(
                  Array.isArray(value)
                    ? value.map((v, i) => (i === Number(key) ? n : v))
                    : { ...value, [key]: n },
                )
              }
            />
          );
        })}
      </details>
    );
  }
  if (typeof value === 'boolean')
    return (
      <label>
        <input type="checkbox" checked={value} onChange={(e) => update(e.target.checked)} /> {title}
      </label>
    );
  if (typeof value === 'number')
    return (
      <label className={styles.quantity}>
        {title}
        <input
          type="number"
          min={0}
          value={value}
          onChange={(e) => {
            if (e.target.validity.valid && Number.isFinite(e.target.valueAsNumber))
              update(e.target.valueAsNumber);
          }}
        />
      </label>
    );
  if (!['name', 'description'].includes(name))
    return (
      <small>
        {title} · {String(value)}
      </small>
    );
  return (
    <label>
      {title}
      <textarea
        rows={name === 'name' ? 1 : 3}
        value={String(value)}
        onChange={(e) => update(e.target.value)}
      />
    </label>
  );
}
export function Catalog({
  doc,
  pet,
  patch,
}: {
  doc: Body;
  pet: Pet;
  patch: (change: Partial<Body>) => void;
}) {
  const { catalog: c } = doc;
  const set = (part: Partial<Body['catalog']>) => patch({ catalog: { ...c, ...part } });
  const update = (part: Partial<Pet>) =>
    set({
      pets_file: { ...c.pets_file, pets: c.pets_file.pets.map((p) => (p === pet ? { ...p, ...part } : p)) },
    });
  const loadout = c.loadouts_file.loadouts.find((l) => l.pet_id === pet.id);
  return (
    <>
      <label>
        Tên Pet
        <input value={pet.name} onChange={(e) => update({ name: e.target.value })} />
      </label>
      {Object.entries(pet).map(([key, n]) =>
        typeof n === 'number' && key !== 'form' ? (
          <Field
            key={key}
            title={friendly[key] ?? key}
            min={0}
            max={65535}
            step={1}
            value={n}
            change={(v) => update({ [key]: v })}
          />
        ) : null,
      )}
      {c.cards_file.cards
        .filter((card) => (loadout?.ultimate_card_id && card.id === loadout.ultimate_card_id) || card.owner_pet_id === pet.id)
        .map((card) => (
          <Tree
            key={card.id}
            name="Ultimate"
            value={card}
            update={(n) =>
              set({
                cards_file: {
                  ...c.cards_file,
                  cards: c.cards_file.cards.map((x) => (x === card ? (n as typeof card) : x)),
                },
              })
            }
          />
        ))}
      {(['passives', 'rage_skills'] as const).map((group) => {
        const key = group === 'passives' ? loadout?.passive_id : loadout?.rage_skill_id;
        const skill = c.skills_file[group].find((x) => x.id === key);
        if (!skill) return null;
        const shared = c.loadouts_file.loadouts.filter(
          (l) => (group === 'passives' ? l.passive_id : l.rage_skill_id) === key,
        ).length;
        return (
          <Tree
            key={group}
            name={(group === 'passives' ? 'Bị động' : 'Nộ') + ' · ' + shared + ' Pet dùng chung'}
            value={skill}
            update={(n) =>
              set({
                skills_file: {
                  ...c.skills_file,
                  [group]: c.skills_file[group].map((x) => (x === skill ? n : x)),
                },
              })
            }
          />
        );
      })}
      <h4>Quy tắc dùng chung</h4>
      <Tree
        name="Tiến trình và chiến đấu"
        value={c.progression_file}
        update={(n) => set({ progression_file: n as typeof c.progression_file })}
      />
      <Tree
        name="Chiến dịch"
        value={c.campaigns_file}
        update={(n) => set({ campaigns_file: n as typeof c.campaigns_file })}
      />
    </>
  );
}

export function Timing({ doc, patch }: { doc: Body; patch: (change: Partial<Body>) => void }) {
  const [group, pickGroup] = useState('board_refill');
  const timing = doc.timing;
  return (
    <>
      <p>Thay đổi tại đây áp dụng cho mọi Pet.</p>
      <select aria-label="Nhóm timing" value={group} onChange={(e) => pickGroup(e.target.value)}>
        {Object.keys(timing)
          .filter((k) => k !== 'schema_version')
          .map((k) => (
            <option key={k} value={k}>
              {groups[k] ?? k}
            </option>
          ))}
      </select>
      {Object.entries(timing[group]).map(([key, n]) => {
        const change = (v: unknown) =>
          patch({ timing: { ...timing, [group]: { ...timing[group], [key]: v } } });
        if (Array.isArray(n)) return <Tree key={key} name={key} value={n} update={change} />;
        if (typeof n !== 'number')
          return (
            <small key={key}>
              {key} · {String(n)}
            </small>
          );
        return (
          <Field
            key={key}
            title={key.replaceAll('_', ' ')}
            value={n}
            min={key.endsWith('_ms') ? 1 : 0}
            max={key.endsWith('_ms') ? 15000 : key.endsWith('px') ? 512 : key.includes('semitones') ? 24 : 1}
            step={key.endsWith('_ms') ? 1 : 0.005}
            change={change}
          />
        );
      })}
    </>
  );
}

export function JointEditor({
  rig,
  cue,
  clip,
  change,
  seek,
}: {
  rig: Rig;
  cue: Cue;
  clip: Strike;
  change: (p: Partial<Cue>) => void;
  seek: (frame: number, joints?: Cue['joints']) => void;
}) {
  const [name, pick] = useState(rig.joints[0]);
  const data = rig.clips[clip];
  if (!data) return null;
  const end = data.frames - 1;
  const key = cue.joints?.[name] ?? { at: data.contact / end, x: 0, y: 0, angle: 0 };
  const apply = (part: Partial<Joint>) => {
    const joint = { ...key, ...part };
    const joints = { ...cue.joints, [name]: joint };
    change({ joints });
    seek(Math.round(joint.at * end), joints);
  };
  return (
    <details open className={styles.branch}>
      <summary>Khớp · {rig.joints.length}</summary>
      <select aria-label="Chọn khớp" value={name} onChange={(e) => pick(e.target.value)}>
        {rig.joints.map((j) => (
          <option key={j} value={j}>
            {j}
            {cue.joints?.[j] ? ' · đã chỉnh' : ''}
          </option>
        ))}
      </select>
      <Field
        title="Khung chính"
        value={Math.round(key.at * end)}
        min={1}
        max={Math.max(1, end - 1)}
        step={1}
        change={(n) => apply({ at: n / end })}
      />
      <Field
        title="Góc xoay °"
        value={key.angle}
        min={-45}
        max={45}
        step={1}
        change={(angle) => apply({ angle })}
      />
      {(['x', 'y'] as const).map((axis) => (
        <Field
          key={axis}
          title={axis.toUpperCase() + ' · px'}
          value={key[axis]}
          min={-64}
          max={64}
          step={1}
          change={(n) => apply({ [axis]: n })}
        />
      ))}
      <button
        disabled={!cue.joints?.[name]}
        onClick={() => {
          const joints = { ...cue.joints };
          delete joints[name];
          change({ joints });
          seek(Math.round(key.at * end), joints);
        }}
      >
        Trả về dáng gốc
      </button>
    </details>
  );
}
type PlaybackControls = {
  rig: Rig | null;
  clip: Strike;
  playhead: Ref<(frame: number) => void>;
  seek: (f: number) => void;
  rest: () => void;
};

function Playhead({ rig, clip, playhead, seek, rest }: PlaybackControls) {
  const [frame, setFrame] = useState(0);
  useImperativeHandle(playhead, () => setFrame, []);
  const data = rig?.clips[clip];
  return (
    <>
      <div className={styles.line}>
        <strong>Nhịp chuyển động</strong>
        {data && (
          <>
            <small>
              {frame} / {data.frames - 1} f · {rig!.fps} fps
            </small>
            <button onClick={rest}>Dáng chờ</button>
          </>
        )}
      </div>
      {data && (
        <label className={styles.track}>
          Khung hình
          <input
            type="range"
            aria-label="Tua tư thế"
            min={0}
            max={data.frames - 1}
            value={frame}
            onChange={(e) => seek(e.target.valueAsNumber)}
          />
          <button title="Tới khung chạm" onClick={() => seek(data.contact)}>
            Chạm {data.contact}
          </button>
        </label>
      )}
    </>
  );
}

export function Timeline({
  cue,
  change,
  ...playback
}: PlaybackControls & {
  cue: Cue;
  change: (v: Partial<Cue>) => void;
}) {
  return (
    <div className={styles.timeline}>
      <Playhead {...playback} />
      <div className={styles.tracks}>
        {(['load', 'release', 'recover'] as const).map((k) => (
          <label key={k}>
            {stages[k]} · {cue[k].toFixed(2)}×
            <input
              aria-label={'Nhịp ' + stages[k]}
              type="range"
              min={0.2}
              max={4}
              step={0.01}
              value={cue[k]}
              onChange={(e) => change({ [k]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <label className={styles.track}>
        Âm thanh
        <input
          type="range"
          aria-label="Mốc âm thanh"
          min={0}
          max={1}
          step={0.01}
          value={cue.soundAt ?? 0}
          onChange={(e) => change({ soundAt: e.target.valueAsNumber })}
        />
        <small>{Math.round((cue.soundAt ?? 0) * 100)}% tới chạm</small>
      </label>
      <label className={styles.track}>
        Vệt hiệu ứng
        <input
          aria-label="Nhịp VFX"
          type="range"
          min={0.2}
          max={4}
          step={0.01}
          value={cue.linger}
          onChange={(e) => change({ linger: e.target.valueAsNumber })}
        />
        <small>{cue.linger.toFixed(2)}×</small>
      </label>
    </div>
  );
}
export function Outcome({ result }: { result: Result }) {
  return (
    <div className={styles.outcome} data-hash={result.hash}>
      <strong>
        Seed {result.seed} · {result.fps} FPS
      </strong>
      {result.sides.map((side, i) => (
        <span key={i}>
          {i ? 'Mục tiêu' : 'Pet'} ·{' '}
          {Object.entries(side)
            .filter(([, n]) => n !== 0)
            .map(([key, n]) => friendly[key] + ' ' + (n > 0 ? '+' : '') + n)
            .join(' / ') || 'Không đổi'}
        </span>
      ))}
      <span>
        {result.changes} ô thay đổi · {result.transforms} lần đổi loại {result.statuses.join(' · ')}
      </span>
    </div>
  );
}
