import type { PetElement } from '@aetheria/asset-manifest-core';
import { normalizePetDesignAxes } from '@aetheria/pet-prompt-compiler';
import type { RigArchetype } from '@aetheria/pet-layer-rig';
import { buildAutoSyncedSeed, type PetDraftState } from './pet-draft';

export interface PokiwarStudioPet {
  id: string;
  name: string;
  element: PetElement;
  tier: 'basic' | 's' | 'mega';
  rig_archetype: RigArchetype;
}

export const studioTier = { basic: 'common_1', s: 'S', mega: 'mega' } as const;

export function catalogPetDraft(pet: PokiwarStudioPet, existing?: PetDraftState): PetDraftState {
  const axes = normalizePetDesignAxes({
    ...existing?.axes,
    element: pet.element,
    tier: studioTier[pet.tier],
    material: existing?.axes.material ?? 'organic',
    silhouette_anchor: existing?.axes.silhouette_anchor ?? 'asymmetric_limb',
    motion_rig: existing?.axes.motion_rig ?? (pet.rig_archetype === 'flyer' ? 'floating_hover' : 'grounded_agile'),
    vibe: existing?.axes.vibe ?? 'fierce_agile',
    seed: existing?.axes.seed ?? '',
  });
  return {
    axes: { ...axes, seed: axes.seed || buildAutoSyncedSeed(axes) },
    petId: pet.id,
    petName: pet.name,
    attackStyle: existing?.attackStyle ?? 'melee',
    skillName: existing?.skillName ?? '',
    skillDescription: existing?.skillDescription ?? '',
    seedAutoSynced: !axes.seed,
    activePresetId: null,
  };
}
