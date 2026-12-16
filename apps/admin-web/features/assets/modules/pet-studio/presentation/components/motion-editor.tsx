'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CUES, checkMotionSources, motionFrame, validatePetLayerRig,
  type MotionCue, type MotionPiece, type Performance, type RigDraftBundle,
} from '@aetheria/pet-layer-rig';
import styles from './layer-rig-tools.module.css';

const labels: Record<MotionCue, string> = {
  idle:'Đứng chờ', sword_strike:'Đánh thường', elemental_cast:'Nguyên tố', rage_skill:'Nộ',
  card_cast:'Tuyệt kỹ', guard_buff:'Phòng thủ', hit:'Chịu đòn', faint:'Gục',
};

// Cache each cutout once. The same sampled matrices drive Pixi in the battle.
function cutout(part: MotionPiece, source: HTMLImageElement) {
  const { vertices:v, triangles:t, uv } = part;
  const xs = v.filter((_,i) => !(i%2)), ys = v.filter((_,i) => i%2);
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(Math.max(...xs)) - x + 1;
  canvas.height = Math.ceil(Math.max(...ys)) - y + 1;
  const ctx = canvas.getContext('2d')!;
  for (let j=0; j<t.length; j+=3) {
    const [a,b,c] = t.slice(j,j+3).map(i => 2*i);
    const basis = (p:number[]) => new DOMMatrix([
      p[b]-p[a], p[b+1]-p[a+1], p[c]-p[a], p[c+1]-p[a+1], p[a], p[a+1],
    ]);
    const transform = basis(v).multiply(basis(uv).inverse());
    if (!Number.isFinite(transform.a)) continue;
    ctx.save();
    ctx.translate(-x,-y);
    ctx.beginPath();
    ctx.moveTo(v[a],v[a+1]);
    ctx.lineTo(v[b],v[b+1]);
    ctx.lineTo(v[c],v[c+1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(transform.a,transform.b,transform.c,transform.d,transform.e,transform.f);
    ctx.drawImage(source,0,0);
    ctx.restore();
  }
  return {canvas,x,y};
}

async function inspect(bundle: RigDraftBundle, data: unknown) {
  if (!data) throw Error('Thiếu dữ liệu chuyển động');
  const result = validatePetLayerRig({...bundle.rig, performance:data});
  if (!result.valid || !result.rig.performance) throw Error(result.valid ? 'Thiếu chuyển động' : result.errors.join(', '));
  const motion = result.rig.performance;
  const hashes = await Promise.all(bundle.rig.layers.map(async ({role}) => {
    const src = bundle.parts[role];
    if (!src || !motion.hashes[role]) return [role,''];
    const bytes = Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return [role,Array.from(digest, n => n.toString(16).padStart(2,'0')).join('')];
  }));
  checkMotionSources(motion,Object.fromEntries(hashes));
  return motion;
}

export function MotionEditor({bundle, busy, onChange}: {
  bundle: RigDraftBundle; busy: boolean; onChange: (data?: Performance) => void;
}) {
  const data = bundle.rig.performance;
  const [cue,setCue] = useState<MotionCue>('card_cast');
  const [error,setError] = useState('');
  const [speed,setSpeed] = useState(1);
  const [playing,setPlaying] = useState(true);
  const [flip,setFlip] = useState(false);
  const frame = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const clip = data?.clips[cue];
  const request = useRef(0);
  useEffect(() => {
    return () => { request.current++ };
  }, [bundle]);
  useEffect(() => {
    if (!data || !clip || !canvas.current) return;
    let stopped = false, raf = 0;
    const ctx = canvas.current.getContext('2d')!;
    ctx.clearRect(0,0,960,440);
    async function start(motion: Performance, take: NonNullable<typeof clip>) {
      await inspect(bundle, motion);
      const images = new Map<string, HTMLImageElement>();
      for (const {role} of motion.pieces) {
        if (images.has(role)) continue;
        const image = new Image();
        image.src = bundle.parts[role]!;
        images.set(role,image);
      }
      await Promise.all([...images.values()].map(image => image.decode()));
      if (stopped) return;
      const parts = motion.pieces.map(p => cutout(p, images.get(p.role)!));
      // Include the complete path and extended attachments, with one camera
      // scale throughout the clip. Never zoom as the character changes pose.
      const dir = motion.edge && motion.edge.tip[0] < 0 ? -1 : 1;
      const origin = (row:number[]) => take.kind === 'dash' ? dir * (row[0]-.5)*540 : 0;
      let radiusX = 256, radiusY = 256;
      for (const row of take.frames) {
        motion.pieces.forEach(({vertices}, i) => {
          const j = 1 + 6*i;
          for (let k=0; k<vertices.length; k+=2) {
            const x = vertices[k], y = vertices[k+1];
            radiusX = Math.max(radiusX,Math.abs(row[j]*x + row[j+2]*y + row[j+4] + origin(row)-256));
            radiusY = Math.max(radiusY,Math.abs(row[j+1]*x + row[j+3]*y + row[j+5]-256));
          }
        });
      }
      const fit = Math.min(450/radiusX,200/radiusY);
      let previous = performance.now();
      let last = -1;
      function paint(now:number) {
        if (stopped) return;
        const count = take.frames.length;
        if (playing) frame.current = (frame.current + (now-previous)*speed*motion.fps/1000) % count;
        previous = now;
        const f = Math.min(count-1,frame.current);
        if (f !== last) {
          last = f;
          const row = motionFrame(take, f);
          ctx.clearRect(0,0,960,440);
          ctx.save();
          ctx.translate(480, 220);
          ctx.scale(flip ? -fit : fit, fit);
          ctx.translate(origin(row)-256,-256);
          parts.forEach(({canvas:surface,x,y},i) => {
            const j = 1 + 6*i;
            ctx.save();
            ctx.transform(row[j],row[j+1],row[j+2],row[j+3],row[j+4],row[j+5]);
            ctx.drawImage(surface,x,y);
            ctx.restore();
          });
          ctx.restore();
          if (scrub.current) scrub.current.value = String(Math.round(f));
          if (readout.current) readout.current.value = Math.round(f) + ' / ' + (count-1);
        }
        raf = requestAnimationFrame(paint);
      }
      paint(previous);
    }
    void start(data, clip).catch(e => { if (!stopped) setError(String(e)) });
    return () => { stopped = true; cancelAnimationFrame(raf) };
  }, [data,clip,bundle,flip,speed,playing]);

  return <section className="aetheria-card" aria-label="Chuyển động Blender">
    <h2>Chuyển động riêng của Pet</h2>
    <p className="small muted">Chỉnh tư thế bằng keyframe trong Blender. Các nút bên dưới tua đến mốc của từng đoạn. Khung này chỉ hiện nhân vật.</p>
    <p className="small muted">Xuất .zip bên dưới để dựng cảnh trong Blender. Nhập JSON đã xuất từ cảnh, kiểm tra các mốc rồi bấm Lưu rig vào Intake.</p>
    <div className={styles.toolbar}>
      <label className={styles.drop}>Nhập chuyển động Blender
        <input type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const token = ++request.current;
          try {
            if (file.size > 4*1024*1024) throw Error('Tệp vượt quá 4 MiB');
            const motion = await inspect(bundle,JSON.parse(await file.text()));
            if (token === request.current) { setError(''); frame.current = 0; onChange(motion) }
          } catch(e) { if (token === request.current) setError(String(e)) }
        }} />
      </label>
      {data && <button type="button" className="aetheria-button secondary" disabled={busy} onClick={() => {
        setError(''); onChange();
      }}>Gỡ chuyển động khỏi bản nháp</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {data && clip && <>
      <div className={styles.toolbar}>
        <label>Động tác<select className="aetheria-field" value={cue} onChange={event => {
          frame.current = 0; setCue(event.target.value as MotionCue);
        }}>{CUES.map(key => <option key={key} value={key}>{labels[key]} · {data.clips[key].title}</option>)}</select></label>
        <label>Tốc độ xem<select className="aetheria-field" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
          {[1,.5,.25].map(n => <option key={n} value={n}>{n}×</option>)}</select></label>
        <button type="button" className="aetheria-button" onClick={() => setPlaying(!playing)}>{playing ? 'Tạm dừng' : 'Phát'}</button>
        <button type="button" className="aetheria-button secondary" aria-pressed={flip} onClick={() => setFlip(!flip)}>Đổi hướng</button>
      </div>
      <canvas aria-label="Xem chuyển động riêng" ref={canvas} width={960} height={440} style={{width:'100%',background:'radial-gradient(ellipse at center,#51657f,#13233d)', borderRadius:12}}/>
      <label>Khung hình <output ref={readout}/> · {data.fps} fps · {data.pieces.length} mảnh
        <input type="range" ref={scrub} min={0} max={clip.frames.length-1} style={{width:'100%'}}
          onChange={e => {setPlaying(false); frame.current=e.target.valueAsNumber}}/>
      </label>
      <div className={styles.toolbar}>{(['wind','release','contact'] as const).map((key,i) =>
        <button key={key} type="button" className="aetheria-button secondary" onClick={() => {
          setPlaying(false); frame.current=clip[key];
        }}>{['Lấy đà','Phát chiêu','Chạm mục tiêu'][i]} · {Math.round(1000*clip[key]/data.fps)} ms</button>)}</div>
    </>}
  </section>;
}
