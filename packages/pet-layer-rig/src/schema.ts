import { performanceError, type Performance } from './performance';
export const PET_RIG_SCHEMA = 'pokiwar-pet-rig/v1';
export const RIG_SIZE = 512;
export const RIG_ROLES = ['back_aura', 'tail', 'wing_l', 'wing_r', 'body', 'head', 'eyes_closed', 'front_fx'] as const;

export type RigRole = typeof RIG_ROLES[number];
export type RigArchetype = 'walker' | 'flyer';
export type SwayAxis = 'x' | 'y' | 'rotation';
export type RigPoint = { x: number; y: number };

export interface RigLayer {
  role: RigRole;
  file: string;
  zIndex: number;
  pivot: RigPoint;
  offset: RigPoint;
  scale: number;
  physicsWeight: number;
  swayAxis: SwayAxis;
  meshCols: number;
  meshRows: number;
  visible: boolean;
}

export interface PetLayerRig {
  schema: typeof PET_RIG_SCHEMA;
  archetype: RigArchetype;
  width: number;
  height: number;
  layers: RigLayer[];
  performance?: Performance;
}

export const rigPartPath = (role: RigRole): string => 'parts/' + role + '.png';
export const RIG_REQUIRED_ROLES = ['body', 'head'] as const;
export const RIG_JSON_PATH = 'pet-rig.json';

const LAYER_DEFAULTS: Record<RigRole, [number, number, number, SwayAxis]> = {
  back_aura: [0.5, 0.5, 0.65, 'y'],
  tail: [0.55, 0.66, 0.9, 'rotation'],
  wing_l: [0.4, 0.48, 1, 'rotation'],
  wing_r: [0.6, 0.48, 1, 'rotation'],
  body: [0.5, 0.68, 0.35, 'y'],
  head: [0.5, 0.52, 0.5, 'rotation'],
  eyes_closed: [0.5, 0.52, 0.5, 'rotation'],
  front_fx: [0.5, 0.5, 0.45, 'x'],
};

export function createPetLayerRig(archetype: RigArchetype): PetLayerRig {
  const roles = RIG_ROLES.filter((role) => archetype === 'flyer' || (role !== 'wing_l' && role !== 'wing_r'));
  return {
    schema: PET_RIG_SCHEMA, archetype, width: RIG_SIZE, height: RIG_SIZE,
    layers: roles.map((role) => {
      const [x, y, physicsWeight, swayAxis] = LAYER_DEFAULTS[role];
      return {
        role, file: rigPartPath(role), zIndex: RIG_ROLES.indexOf(role) * 10,
        pivot: { x, y }, offset: { x: 0, y: 0 }, scale: 1, physicsWeight, swayAxis,
        meshCols: 4, meshRows: 4, visible: true,
      };
    }),
  };
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const numberIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const integerIn = (value: unknown, min: number, max: number): value is number =>
  numberIn(value, min, max) && Number.isInteger(value);
const pointIn = (value: unknown, min: number, max: number) =>
  object(value) && numberIn(value.x, min, max) && numberIn(value.y, min, max);

export function validatePetLayerRig(value: unknown): { valid: true; rig: PetLayerRig } | { valid: false; errors: string[] } {
  if (!object(value)) return { valid: false, errors: ['Expected an object'] };
  const errors: string[] = [];
  if (value.schema !== PET_RIG_SCHEMA) errors.push('Expected schema ' + PET_RIG_SCHEMA);
  if (value.archetype !== 'walker' && value.archetype !== 'flyer') errors.push('Invalid archetype');
  if (!integerIn(value.width, 16, 2048) || !integerIn(value.height, 16, 2048)) errors.push('Invalid rig dimensions');
  if (!Array.isArray(value.layers) || value.layers.length > RIG_ROLES.length) {
    return { valid: false, errors: [...errors, 'Invalid layer list'] };
  }
  const roles = new Set<RigRole>();
  const visibleRoles = new Set<RigRole>();
  for (const [i, layer] of value.layers.entries()) {
    const prefix = 'layers[' + i + ']';
    if (!object(layer) || !RIG_ROLES.includes(layer.role as RigRole)) {
      errors.push(prefix + ': unknown role');
      continue;
    }
    const role = layer.role as RigRole;
    if (roles.has(role)) errors.push(prefix + ': duplicate role ' + role);
    roles.add(role);
    if (layer.visible === true) visibleRoles.add(role);
    if (value.archetype === 'walker' && (role === 'wing_l' || role === 'wing_r')) errors.push(prefix + ': wing requires flyer rig');
    if (layer.file !== rigPartPath(role)) errors.push(prefix + ': expected path ' + rigPartPath(role));
    if (!integerIn(layer.zIndex, -100, 100) || !pointIn(layer.pivot, 0, 1) || !pointIn(layer.offset, -2048, 2048)) {
      errors.push(prefix + ': invalid zIndex, pivot or offset');
    }
    if (!numberIn(layer.scale, 0.1, 4) || !numberIn(layer.physicsWeight, 0, 2)) errors.push(prefix + ': invalid scale or weight');
    if (layer.swayAxis !== 'x' && layer.swayAxis !== 'y' && layer.swayAxis !== 'rotation') errors.push(prefix + ': invalid sway axis');
    if (!integerIn(layer.meshCols, 2, 16) || !integerIn(layer.meshRows, 2, 16) || typeof layer.visible !== 'boolean') {
      errors.push(prefix + ': invalid mesh grid or visibility');
    }
  }
  for (const role of RIG_REQUIRED_ROLES) {
    if (!visibleRoles.has(role)) errors.push('Visible layer required: ' + role);
  }
  if (value.performance !== undefined) {
    if (value.width !== 512 || value.height !== 512) errors.push('Blender motion requires a 512px rig');
    const error = performanceError(value.performance, [...visibleRoles]);
    if (error) errors.push(error);
  }
  return errors.length ? { valid: false, errors } : { valid: true, rig: value as unknown as PetLayerRig };
}
