'use client';

import { useState } from 'react';
import {
  flowLayerPrompts, importRigGrid, importRigPart, quickLocalDecompose,
  type FlatBackground, type FlowPet, type RigDraftBundle, type RigGrid, type RigRole,
} from '@aetheria/pet-layer-rig';
import { RigFileDrop } from './rig-file-drop';
import styles from './layer-rig-tools.module.css';

export const roleNames: Record<RigRole, string> = {
  back_aura: 'Hào quang sau', tail: 'Đuôi', wing_l: 'Cánh trái', wing_r: 'Cánh phải',
  body: 'Thân', head: 'Đầu', eyes_closed: 'Mắt nhắm', front_fx: 'Hiệu ứng trước',
};

export function FlowLayerIntake({ pet, bundle, sourceUrl, busy, allowWings, catalogBound, onArchetype, onParts }: {
  pet: FlowPet;
  bundle: RigDraftBundle;
  sourceUrl: string;
  busy: boolean;
  allowWings: boolean;
  catalogBound: boolean;
  onArchetype: (archetype: FlowPet['archetype']) => void;
  onParts: (parts: RigDraftBundle['parts']) => void;
}) {
  const [grid, setGrid] = useState<RigGrid | 'single'>('single');
  const [sheetIndex, setSheetIndex] = useState(0);
  const [autoMatte, setAutoMatte] = useState(false);
  const [background, setBackground] = useState<FlatBackground>('green');
  const [tolerance, setTolerance] = useState(36);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');
  const prompts = flowLayerPrompts(pet, background, grid, allowWings);
  const selected = Math.min(sheetIndex, prompts.length - 1);
  const sheet = prompts[selected];
  const matte = autoMatte ? { background, tolerance, feather: true } : undefined;

  async function importParts(work: () => Promise<RigDraftBundle['parts']>) {
    setWorking(true);
    try {
      const parts = await work();
      onParts(parts);
      setStatus('Đã nạp ' + Object.keys(parts).length + ' lớp. Mở Blueprint để xem chuyển động.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không đọc được ảnh.');
    } finally {
      setWorking(false);
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(sheet.prompt);
      setStatus('Đã sao chép prompt Google Flow.');
    } catch {
      setStatus('Hãy chọn và sao chép nội dung trong ô prompt.');
    }
  }

  const disabled = busy || working;

  return (
    <section className="aetheria-card" aria-label="Google Flow Layer Intake">
      <div className="studio-section-header"><h2>Google Flow Layer Intake</h2></div>
      <p className="muted">Single-Hop · Mỗi lượt Nano Banana 3 đính kèm lại cùng ảnh Pet gốc đã duyệt. Các ảnh lớp và lưới dùng để nạp vào các slot bên dưới.</p>
      <div className={styles.toolbar}>
        <label>Dáng rig
          <select className="aetheria-field" value={pet.archetype} disabled={disabled || catalogBound}
            onChange={(event) => { onArchetype(event.target.value as FlowPet['archetype']); setSheetIndex(0); }}>
            <option value="walker">Walker</option>
            <option value="flyer">Flyer</option>
          </select>
        </label>
        <label>Kiểu prompt
          <select className="aetheria-field" value={grid} disabled={disabled}
            onChange={(event) => { setGrid(event.target.value as typeof grid); setSheetIndex(0); }}>
            <option value="single">Từng lớp</option><option value="2x2">Grid Sheet 2×2</option><option value="2x3">Grid Sheet 2×3</option>
          </select>
        </label>
        <label>{grid === 'single' ? 'Bộ phận' : 'Tờ lưới'}
          <select className="aetheria-field" value={selected} disabled={disabled} onChange={(event) => setSheetIndex(Number(event.target.value))}>
            {prompts.map(({ roles }, index) => <option key={roles.join()} value={index}>
              {grid === 'single' ? roleNames[roles[0]] : 'Tờ ' + (index + 1) + ' · ' + roles.map((role) => roleNames[role]).join(', ')}
            </option>)}
          </select>
        </label>
        <button className="aetheria-button secondary" type="button" onClick={() => void copyPrompt()}>Copy Prompt</button>
      </div>
      {!allowWings && <p className="small muted">Các slot cánh dùng với silhouette winged_majesty.</p>}
      <textarea className="aetheria-field" aria-label="Prompt Google Flow" value={sheet.prompt} readOnly rows={6} />
      <div className={styles.toolbar}>
        <label><input type="checkbox" checked={autoMatte} onChange={(event) => setAutoMatte(event.target.checked)} /> Tự xóa nền phẳng</label>
        <label>Màu nền
          <select className="aetheria-field" value={background} onChange={(event) => setBackground(event.target.value as FlatBackground)}>
            <option value="green">Xanh #00FF00</option><option value="white">Trắng #FFFFFF</option>
          </select>
        </label>
        <label>Độ nhạy {tolerance}
          <input type="range" min={0} max={120} value={tolerance} disabled={!autoMatte}
            onChange={(event) => setTolerance(event.target.valueAsNumber)} />
        </label>
      </div>
      {grid !== 'single' && (
        <RigFileDrop label="Thả ảnh Grid Sheet" disabled={disabled} onFile={(file) => void importParts(async () => {
          const images = await importRigGrid(file, grid, sheet.roles.length, matte);
          return Object.fromEntries(sheet.roles.map((role, index) => [role, images[index]]));
        })}>
          <span className="small muted">{sheet.roles.map((role) => roleNames[role]).join(' → ')}</span>
        </RigFileDrop>
      )}
      <div className={styles.slots}>
        {bundle.rig.layers.filter(({ role }) => allowWings || (role !== 'wing_l' && role !== 'wing_r')).map(({ role }) => (
          <RigFileDrop key={role} label={roleNames[role]} disabled={disabled}
            onFile={(file) => void importParts(async () => ({ [role]: await importRigPart(file, matte) }))}>
            {bundle.parts[role] && <img src={bundle.parts[role]} alt="" width={56} height={56} />}
          </RigFileDrop>
        ))}
      </div>
      <div className={styles.toolbar}>
        <RigFileDrop label="Ảnh nguồn cho tách nhanh Offline" disabled={disabled} onFile={(file) => void importParts(() => quickLocalDecompose(file, matte))} />
        {sourceUrl && (
          <button className="aetheria-button secondary" type="button" disabled={disabled} onClick={() => void importParts(async () =>
            quickLocalDecompose(await (await fetch(sourceUrl)).blob(), matte),
          )}>Tách nhanh Offline từ ảnh gốc</button>
        )}
      </div>
      <p className="small muted">Tách nhanh giữ bố cục ảnh gốc và ước lượng đường tách đầu/thân để thử rig.</p>
      <output aria-live="polite">{status}</output>
    </section>
  );
}
