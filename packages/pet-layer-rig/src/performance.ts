import type { RigRole } from './schema';

export const CUES = ['idle','sword_strike','elemental_cast','rage_skill','card_cast','guard_buff','hit','faint'] as const;
export type MotionCue = typeof CUES[number];
export type MotionPiece = {
  name: string; role: RigRole;
  vertices: number[]; uv: number[]; triangles: number[];
};
export type MotionClip = {
  title: string;
  kind: 'body' | 'dash' | 'wave' | 'field';
  wind: number; release: number; contact: number;
  gap: number;
  // Each row stores approach (0..1), then one world-space 2x3 matrix per piece.
  frames: number[][];
};
type Attachment = { index: number; tip: [number,number]; grip: [number,number] };
export type Performance = {
  schema: 'pokiwar-performance/v1';
  hashes: Partial<Record<RigRole, string>>;
  /** Ground contact in source pixels for rigs without ankle markers. */
  sole?: number;
  pieces: MotionPiece[];
  edge?: Attachment;
  offhand?: Attachment;
  emitter?: Attachment;
  wingL?: Attachment;
  wingR?: Attachment;
  fanL?: Attachment;
  fanR?: Attachment;
  claw?: Attachment;
  clips: Record<MotionCue, MotionClip>;
  fps: number;
};
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const between = (v: unknown, a: number, b: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const index = (v: unknown, length: number): v is number => between(v, 0, length - 1) && Number.isInteger(v);
const vector = (v: unknown, n: number, min: number, max: number) =>
  Array.isArray(v) && v.length === n && v.every(x => between(x, min, max));

export function performanceError(data: unknown, roles: string[]): string | undefined {
  if (!object(data) || data.schema !== 'pokiwar-performance/v1' || !object(data.clips) ||
      !object(data.hashes) || !Array.isArray(data.pieces) || !between(data.pieces.length, 2, 48) ||
      ('sole' in data && !between(data.sole, 0, 512)) ||
      !between(data.fps, 12, 60) || !Number.isInteger(data.fps)) return 'Invalid Blender performance';
  const names = new Set<string>();
  const used = new Set<string>();
  for (const [i, part] of data.pieces.entries()) {
    if (!object(part) || typeof part.name !== 'string' || !part.name || part.name.length > 80 ||
        names.has(part.name) || typeof part.role !== 'string' || !roles.includes(part.role) ||
        !Array.isArray(part.vertices) || !between(part.vertices.length, 6, 512) ||
        part.vertices.length % 2 || !vector(part.vertices, part.vertices.length, -1024, 1024) ||
        !vector(part.uv, part.vertices.length, 0, 512) || !Array.isArray(part.triangles) ||
        !between(part.triangles.length, 3, 1536) || part.triangles.length % 3 ||
        !part.triangles.every((x: unknown) => index(x, (part.vertices as number[]).length / 2))) return 'Invalid motion piece ' + i;
    names.add(part.name);
    used.add(part.role);
    const digest = data.hashes[part.role];
    if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return 'Missing source digest for ' + part.role;
  }
  if (!used.has('body') || !used.has('head') || Object.keys(data.hashes).some(role => !used.has(role)))
    return 'Invalid motion layer binding';
  for (const edge of [data.edge, data.offhand, data.emitter, data.wingL, data.wingR, data.fanL, data.fanR, data.claw]) {
    if (edge !== undefined && (!object(edge) || !index(edge.index, data.pieces.length) ||
        !vector(edge.tip, 2, -1024, 1024) || !vector(edge.grip, 2, -1024, 1024))) return 'Invalid attachment';
  }
  if (Object.keys(data.clips).length !== CUES.length) return 'Unexpected motion cue count';
  const signatures = new Set<string>();
  for (const key of CUES) {
    const c = data.clips[key];
    if (!object(c) || typeof c.title !== 'string' || !c.title.trim() || c.title.length > 96 ||
        !Array.isArray(c.frames) || !between(c.frames.length, 3, 241) ||
        !index(c.contact, c.frames.length) || !c.contact || !index(c.release, c.contact + 1) ||
        !index(c.wind, c.release + 1) || !between(c.gap, 100, 480) ||
        typeof c.kind !== 'string' || !['body','dash','wave','field'].includes(c.kind))
      return 'Invalid timing or missing cue ' + key;
    if (!['idle','hit','faint'].includes(key) && (c.contact >= c.frames.length - 1 || c.wind >= c.contact ||
        (c.kind !== 'dash' && c.release >= c.contact))) return 'Missing release or recovery for ' + key;
    for (const row of c.frames) {
      if (!vector(row, 1 + 6 * data.pieces.length, -2048, 2048) || !between(row[0], 0, 1) ||
          (c.kind !== 'dash' && row[0] !== 0)) return 'Invalid pose in ' + key;
      for (let j = 1; j < row.length; j += 6) {
        if (row.slice(j, j + 4).some((n: number) => Math.abs(n) > 4)) return 'Invalid matrix in ' + key;
      }
    }
    const signature = JSON.stringify(c.frames);
    if (signatures.has(signature) || c.frames.every((row: number[]) => row.every((v, i) => v === (c.frames as number[][])[0][i])))
      return 'Duplicate or static motion in ' + key;
    signatures.add(signature);
  }
}

export function checkMotionSources(motion: Performance | undefined, hashes: Partial<Record<RigRole, string>>) {
  if (!motion) return;
  for (const key of Object.keys(motion.hashes) as RigRole[]) {
    if (motion.hashes[key] !== hashes[key]) throw new Error('Motion source SHA-256 mismatch: ' + key);
  }
}

export function motionFrame(clip: MotionClip, frame: number) {
  const n = Math.max(0, Math.min(clip.frames.length - 1, frame));
  const i = Math.floor(n), a = clip.frames[i], b = clip.frames[i+1];
  return b ? a.map((v, j) => v + (b[j] - v) * (n-i)) : a;
}
