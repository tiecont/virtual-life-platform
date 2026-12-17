'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createPetRigPhysics, fitPetArenaArt, layerMotion, PET_ARENA_FRAME, PET_ARENA_TIER_SCALE,
  PET_POSES, RIG_JSON_PATH, stepPetRigPhysics, validatePetLayerRig,
  type PetArenaTier, type PetPose, type RigDraftBundle, type RigLayer, type RigRole,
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

export function LiveRigPreview({ petKey, bundle, tier, allowWings, busy, canSave, onLayer, onSave }: {
  petKey: string;
  bundle: RigDraftBundle;
  tier: PetArenaTier;
  allowWings: boolean;
  busy: boolean;
  canSave: boolean;
  onLayer: (layer: RigLayer) => void;
  onSave: (bundle: RigDraftBundle) => Promise<void>;
}) {
  const [selectedRole, setSelectedRole] = useState<RigRole>('body');
  const layers = bundle.rig.layers.filter(({ role }) => allowWings || (role !== 'wing_l' && role !== 'wing_r'));
  const selected = layers.find(({ role }) => role === selectedRole) ?? layers[0];
  const [pose, setPose] = useState<PetPose>('idle');
  const [showGrid, setShowGrid] = useState(true);
  const [meshPreview, setMeshPreview] = useState(true);
  const elements = useRef(new Map<RigRole, HTMLImageElement>());
  const meshCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeRef = useRef<HTMLCanvasElement | null>(null);
  const physics = useRef(createPetRigPhysics());

  useEffect(() => {
    // Build an intact rest-frame composite from visible non-aura layers so continuous mesh preview never splits cut seams.
    let cancelled = false;
    const drawLayers = bundle.rig.layers
      .filter((l) => l.visible && l.role !== 'back_aura' && l.role !== 'eyes_closed' && bundle.parts[l.role])
      .sort((a, b) => a.zIndex - b.zIndex);
    if (!drawLayers.length) {
      compositeRef.current = null;
      return;
    }
    const imgs = drawLayers.map(
      (layer) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = bundle.parts[layer.role]!;
        }),
    );
    void Promise.all(imgs).then((loaded) => {
      if (cancelled) return;
      const off = document.createElement('canvas');
      off.width = bundle.rig.width;
      off.height = bundle.rig.height;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, off.width, off.height);
      for (const img of loaded) {
        if (img) ctx.drawImage(img, 0, 0, off.width, off.height);
      }
      compositeRef.current = off;
    });
    return () => {
      cancelled = true;
    };
  }, [bundle.rig.layers, bundle.rig.width, bundle.rig.height, bundle.parts]);

  useEffect(() => {
    let previous = performance.now();
    let nextFrame: number;
    function draw(now: number) {
      physics.current = stepPetRigPhysics((now - previous) / 1000, physics.current, pose);
      previous = now;
      if (meshPreview && meshCanvasRef.current && compositeRef.current) {
        const canvas = meshCanvasRef.current;
        const ctx = canvas.getContext('2d');
        const src = compositeRef.current;
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          ctx.clearRect(0, 0, W, H);
          const bodyLayer = bundle.rig.layers.find((l) => l.role === 'body');
          const headLayer = bundle.rig.layers.find((l) => l.role === 'head');
          const bf = bodyLayer ? layerMotion(physics.current, bodyLayer) : { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
          const hf = headLayer ? layerMotion(physics.current, headLayer) : bf;
          // Continuous horizontal-strip smooth bending (20 slices) keeps every limb, wing, and weapon 100% seamless!
          const slices = 20;
          const sliceH = H / slices;
          for (let i = 0; i < slices; i++) {
            const frac = (i + 0.5) / slices; // 0 = top (head/crest), 1 = bottom (planted feet)
            const groundHold = Math.max(0, Math.min(1, (frac - 0.72) / 0.28));
            const topFlex = Math.max(0, 1 - frac * 1.45);
            const dx = (bf.x * (1 - groundHold) + hf.x * topFlex * 0.45) * 0.7;
            const dy = (bf.y * (1 - groundHold) + hf.y * topFlex * 0.35) * 0.75;
            const tilt = (bf.rotation * (1 - groundHold) + hf.rotation * topFlex * 0.45) * 0.55;
            const sy = i * sliceH;
            ctx.save();
            ctx.translate(W * 0.5 + dx, sy + sliceH * 0.5 + dy);
            ctx.rotate(tilt);
            ctx.scale(bf.scaleX, bf.scaleY);
            ctx.drawImage(src, 0, sy, W, sliceH + 1, -W * 0.5, -sliceH * 0.5, W, sliceH + 1);
            ctx.restore();
          }
        }
      } else {
        for (const layer of bundle.rig.layers) {
          const image = elements.current.get(layer.role);
          if (!image) continue;
          const frame = layerMotion(physics.current, layer);
          image.style.opacity = String(frame.visible ? frame.alpha : 0);
          image.style.transform = 'translate(' + (100 * frame.x / bundle.rig.width) + '%,' +
            (100 * frame.y / bundle.rig.height) + '%) rotate(' + frame.rotation +
            'rad) scale(' + frame.scaleX + ',' + frame.scaleY + ')';
        }
      }
      nextFrame = requestAnimationFrame(draw);
    }
    nextFrame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(nextFrame);
  }, [bundle.rig, pose, meshPreview]);

  const ready = {
    ...bundle, rig: { ...bundle.rig, layers: layers.filter(({ role }) => bundle.parts[role]) },
  };
  const check = validatePetLayerRig(ready.rig);
  const update = (patch: Partial<RigLayer>) => onLayer({ ...selected, ...patch });
  const frame = PET_ARENA_FRAME;
  const fit = fitPetArenaArt(bundle.rig.width, bundle.rig.height) * PET_ARENA_TIER_SCALE[tier];
  const artWidth = 100 * fit * bundle.rig.width / frame.slotWidth;
  const artHeight = 100 * fit * bundle.rig.height / frame.boardTop;

  return (
    <section className="aetheria-card" aria-label="Live Rig Preview">
      <div className="studio-section-header"><h2>Live Rig Preview</h2></div>
      <div className={styles.previewGrid}>
        <div>
          <div className={styles.stage} data-pose={pose} aria-label="Khung chuyển động Pet"
            style={{ aspectRatio: frame.slotWidth / frame.boardTop }}>
            {showGrid && <div className={styles.stageGrid} aria-label="Lưới tham chiếu sân đấu" />}
            <div className={styles.ground} style={{ top: 100 * frame.groundY / frame.boardTop + '%' }} aria-label="Vạch bệ đứng" />
            <div className={styles.stageArt} style={{
              width: artWidth + '%', height: artHeight + '%',
              left: (50 - artWidth * frame.artAnchorX) + '%',
              top: (100 * frame.originY / frame.boardTop - artHeight * frame.artAnchorY) + '%',
            }}>
            {meshPreview ? (
              <canvas
                ref={meshCanvasRef}
                width={bundle.rig.width}
                height={bundle.rig.height}
                aria-label="Biến dạng mượt liên tục"
                style={{ width: '100%', height: '100%', display: 'block' }}
              />
            ) : (
              ready.rig.layers.map((layer) => (
                <img key={layer.role} src={bundle.parts[layer.role]} alt={roleNames[layer.role]}
                  ref={(image) => {
                    if (image) elements.current.set(layer.role, image);
                    else elements.current.delete(layer.role);
                  }}
                  style={{
                    zIndex: layer.role === 'back_aura' ? -101 : layer.zIndex, transformOrigin: (layer.pivot.x * 100) + '% ' + (layer.pivot.y * 100) + '%',
                    mixBlendMode: layer.role === 'back_aura' ? 'plus-lighter' : undefined,
                    opacity: layer.role === 'eyes_closed' || layer.role === 'back_aura' ? 0 : 1,
                  }} />
              ))
            )}
            </div>
            {!ready.rig.layers.length && <p className="muted">Nạp từng lớp hoặc tách nhanh từ tab Intake.</p>}
          </div>
          <div className={styles.toolbar}>
            <button type="button" className="aetheria-button secondary" aria-pressed={meshPreview}
              onClick={() => setMeshPreview((v) => !v)}>
              {meshPreview ? 'Chế độ: Biến dạng mượt (Mesh)' : 'Chế độ: Xem lớp tách (Layers)'}
            </button>
            <button type="button" className="aetheria-button secondary" aria-pressed={showGrid}
              onClick={() => setShowGrid((visible) => !visible)}>Lưới tham chiếu</button>
            <span className="small muted">Ô Pet {frame.slotWidth} × {frame.boardTop} px · {tier}</span>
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
              {layers.map(({ role }) => <option key={role} value={role}>{roleNames[role]}</option>)}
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
          <label>Scale ({selected.scale.toFixed(2)})
            <input type="range" min={0.1} max={4} step={0.01} value={selected.scale}
              onChange={(event) => update({ scale: event.target.valueAsNumber })} />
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
