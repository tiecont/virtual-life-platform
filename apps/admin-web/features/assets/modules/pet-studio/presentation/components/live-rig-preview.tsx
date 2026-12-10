'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createPetRigPhysics, layerMotion, PET_POSES, RIG_JSON_PATH, stepPetRigPhysics, validatePetLayerRig,
  type PetPose, type RigDraftBundle, type RigLayer, type RigRole,
} from '@aetheria/pet-layer-rig';
import { strToU8, zipSync } from 'fflate';
import { roleNames } from './flow-layer-intake';
import styles from './layer-rig-tools.module.css';

function downloadRig(bundle: RigDraftBundle, name: string) {
  const files: Record<string, Uint8Array> = { [RIG_JSON_PATH]: strToU8(JSON.stringify(bundle.rig, null, 2) + '\n') };
  for (const { role, file } of bundle.rig.layers) {
    const base64 = bundle.parts[role]?.split(',')[1];
    if (base64) files[file] = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  }
  const url = URL.createObjectURL(new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '-rig.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LiveRigPreview({ petKey, bundle, busy, canSave, onLayer, onSave }: {
  petKey: string;
  bundle: RigDraftBundle;
  busy: boolean;
  canSave: boolean;
  onLayer: (layer: RigLayer) => void;
  onSave: (bundle: RigDraftBundle) => Promise<void>;
}) {
  const [selectedRole, setSelectedRole] = useState<RigRole>('body');
  const selected = bundle.rig.layers.find(({ role }) => role === selectedRole) ?? bundle.rig.layers[0];
  const [pose, setPose] = useState<PetPose>('idle');
  const elements = useRef(new Map<RigRole, HTMLImageElement>());
  const physics = useRef(createPetRigPhysics());

  useEffect(() => {
    let previous = performance.now();
    let nextFrame: number;
    function draw(now: number) {
      physics.current = stepPetRigPhysics((now - previous) / 1000, physics.current, pose);
      previous = now;
      for (const layer of bundle.rig.layers) {
        const image = elements.current.get(layer.role);
        if (!image) continue;
        const frame = layerMotion(physics.current, layer);
        image.style.opacity = String(frame.visible ? frame.alpha : 0);
        image.style.transform = 'translate(' + (100 * frame.x / bundle.rig.width) + '%,' +
          (100 * frame.y / bundle.rig.height) + '%) rotate(' + frame.rotation +
          'rad) scale(' + frame.scaleX + ',' + frame.scaleY + ')';
      }
      nextFrame = requestAnimationFrame(draw);
    }
    nextFrame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(nextFrame);
  }, [bundle.rig, pose]);

  const ready = {
    ...bundle, rig: { ...bundle.rig, layers: bundle.rig.layers.filter(({ role }) => bundle.parts[role]) },
  };
  const check = validatePetLayerRig(ready.rig);
  const update = (patch: Partial<RigLayer>) => onLayer({ ...selected, ...patch });

  return (
    <section className="aetheria-card" aria-label="Live Rig Preview">
      <div className="studio-section-header"><h2>Live Rig Preview</h2></div>
      <div className={styles.previewGrid}>
        <div>
          <div className={styles.stage} data-pose={pose} aria-label="Khung chuyển động Pet">
            {ready.rig.layers.map((layer) => (
              <img key={layer.role} src={bundle.parts[layer.role]} alt={roleNames[layer.role]}
                ref={(image) => {
                  if (image) elements.current.set(layer.role, image);
                  else elements.current.delete(layer.role);
                }}
                style={{
                  zIndex: layer.role === 'back_aura' ? -101 : layer.zIndex, transformOrigin: (layer.pivot.x * 100) + '% ' + (layer.pivot.y * 100) + '%',
                  mixBlendMode: layer.role === 'back_aura' ? 'plus-lighter' : undefined,
                  opacity: layer.role === 'eyes_closed' ? 0 : 1,
                }} />
            ))}
            {!ready.rig.layers.length && <p className="muted">Nạp từng lớp hoặc tách nhanh từ tab Intake.</p>}
          </div>
          <div className={styles.toolbar} aria-label="Trạng thái rig">
            {PET_POSES.map((item) => (
              <button key={item} type="button" className="aetheria-button secondary" aria-pressed={pose === item}
                onClick={() => setPose(item)}>{item[0].toUpperCase() + item.slice(1)}</button>
            ))}
          </div>
        </div>
        <div className={styles.knobs}>
          <label>Lớp đang chỉnh
            <select className="aetheria-field" value={selected.role} onChange={(event) => setSelectedRole(event.target.value as RigRole)}>
              {bundle.rig.layers.map(({ role }) => <option key={role} value={role}>{roleNames[role]}</option>)}
            </select>
          </label>
          {(['x', 'y'] as const).map((axis) => (
            <div className={styles.knobRow} key={axis}>
              <label>Pivot {axis.toUpperCase()} ({selected.pivot[axis].toFixed(2)})
                <input type="range" min={0} max={1} step={0.01} value={selected.pivot[axis]}
                  onChange={(event) => update({ pivot: { ...selected.pivot, [axis]: event.target.valueAsNumber } })} />
              </label>
              <label>Offset {axis.toUpperCase()} ({selected.offset[axis]} px)
                <input type="range" min={-2048} max={2048} step={1} value={selected.offset[axis]}
                  onChange={(event) => update({ offset: { ...selected.offset, [axis]: event.target.valueAsNumber } })} />
              </label>
            </div>
          ))}
          <label>Z index ({selected.zIndex})
            <input type="range" min={-100} max={100} step={1} value={selected.zIndex} disabled={selected.role === 'back_aura'}
              onChange={(event) => update({ zIndex: event.target.valueAsNumber })} />
          </label>
          <label>Physics weight ({selected.physicsWeight.toFixed(2)})
            <input type="range" min={0} max={2} step={0.05} value={selected.physicsWeight}
              onChange={(event) => update({ physicsWeight: event.target.valueAsNumber })} />
          </label>
          <div className={styles.toolbar}>
            <button className="aetheria-button" type="button" disabled={busy || !canSave || !check.valid}
              onClick={() => void onSave(ready)}>Lưu rig vào Intake</button>
            <button className="aetheria-button secondary" type="button" disabled={!check.valid}
              onClick={() => downloadRig(ready, petKey || 'pet')}>Xuất .zip</button>
          </div>
          <p className="small muted">Rig cần lớp đầu và thân. Sau khi lưu, chạy Build ở tab Publish để đưa rig vào manifest.</p>
        </div>
      </div>
    </section>
  );
}
