import { createPetLayerRig, type RigArchetype, type RigRole } from './schema';

export type RigGrid = '2x2' | '2x3' | '3x2';
export type FlatBackground = 'green' | 'white';

export interface FlowPet {
  name: string;
  element: string;
  archetype: RigArchetype;
  description: string;
}

const ROLES: Record<RigRole, string> = {
  back_aura: 'detached glow or energy behind the Pet; exclude every body pixel',
  tail: 'tail only; complete its concealed base for attachment',
  wing_l: 'the Pet’s anatomical left wing only, with its concealed root filled in',
  wing_r: 'the Pet’s anatomical right wing only, with its concealed root filled in',
  body: 'torso and limbs; exclude the head and complete the concealed neck seam',
  head: 'head with open eyes; complete pixels hidden underneath by other layers',
  eyes_closed: 'the closed eyelids only, exactly above the reference eyes; omit the rest of the head',
  front_fx: 'detached front-facing particles or effects; exclude the Pet body',
};

export function gridDimensions(grid: RigGrid): [number, number] {
  return grid === '2x2' ? [2, 2] : grid === '2x3' ? [2, 3] : [3, 2];
}

export function flowLayerPrompts(pet: FlowPet, background: FlatBackground, grid: RigGrid | 'single', allowWings = true) {
  const roles = createPetLayerRig(pet.archetype).layers.map(({ role }) => role)
    .filter((role) => allowWings || (role !== 'wing_l' && role !== 'wing_r'));
  const backdrop = background === 'green' ? 'solid flat green #00FF00' : 'solid pure white #FFFFFF';
  const instruction = [
    'Google Flow, Image mode, Nano Banana 3. Use the attached approved original Pet image as the only visual reference.',
    'Single-Hop: attach the same original Pet image again for each request. Never use a generated layer or sheet as a reference.',
    'Pet: ' + pet.name + '. Element: ' + pet.element + '. Silhouette: ' + pet.archetype + '.',
    pet.description.trim(),
    allowWings ? '' : 'NO WINGS. Do not add wings or feathered appendages.',
    'Preserve the original view, anatomy, colors, art style and relative scale. Keep 1:1 registration: every square tile is the full reference canvas; each part stays at its original coordinates. Fill in only the part’s hidden attachment area.',
    'Keep a uniform ' + backdrop + ' background and a 15% safety margin. No shadows or background texture. No text, grid lines, labels or additional parts.',
  ].filter(Boolean).join('\n');

  if (grid === 'single') return roles.map((role) => ({ roles: [role], prompt: instruction + '\nOutput only ' + ROLES[role] + '.' }));

  const [cols, rows] = gridDimensions(grid);
  const count = cols * rows;
  const sheets = [];
  for (let start = 0; start < roles.length; start += count) {
    const slots = roles.slice(start, start + count);
    const tiles = Array.from({ length: count }, (_, index) =>
      'Tile ' + (index + 1) + ': ' + (slots[index] ? ROLES[slots[index]] : 'background only'));
    sheets.push({
      roles: slots,
      prompt: instruction + '\nProduce one ' + cols + '×' + rows + ' sheet (' + cols +
        ' columns and ' + rows + ' rows) of equal square tiles, without gutters. Order left to right, then top to bottom.\n' + tiles.join('\n'),
    });
  }
  return sheets;
}
