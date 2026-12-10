import type { PetLayerRig, RigRole } from './schema';

export interface RigAssetRef {
  r2_key: string;
  sha256: string;
}

export interface RigIntakeRefs {
  config: RigAssetRef;
  parts: Partial<Record<RigRole, RigAssetRef>>;
}

export interface RigDraftBundle {
  rig: PetLayerRig;
  parts: Partial<Record<RigRole, string>>;
}

export function rigIntakeKey(petKey: string, digest: string, filename: string): string {
  return 'intake/pet/' + petKey + '/rig/' + digest + '/' + filename;
}

export function validRigAssetRef(ref: unknown, petKey: string, filename: string): ref is RigAssetRef {
  if (!ref || typeof ref !== 'object') return false;
  const record = ref as Partial<RigAssetRef>;
  return typeof record.sha256 === 'string' && /^[a-f0-9]{64}$/.test(record.sha256) &&
    record.r2_key === rigIntakeKey(petKey, record.sha256, filename);
}
