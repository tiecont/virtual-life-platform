import {
  isPetForm,
  isSPlusRank,
  normalizePetRank,
  type PetElement,
  type PetForm,
  type PetRank,
  type PetTier,
} from '@aetheria/asset-manifest-core';
import { normalizePetDesignAxes, type PetDesignAxes } from '@aetheria/pet-prompt-compiler';
import type { RigArchetype } from '@aetheria/pet-layer-rig';
import type { PetDraftState } from './pet-draft';

export interface PokiwarStudioPet {
  id: string;
  name: string;
  element: PetElement;
  rank: PetRank;
  form: PetForm;
  tier?: 'basic' | 's' | 'mega';
  rig_archetype: RigArchetype;
  evolves_from?: string | null;
  ultimate?: { id: string; name: string; description: string; owner_pet_id?: string; ends_turn: boolean };
}

export function studioRankAndForm(pet: PokiwarStudioPet): { rank: PetRank; form: PetForm } {
  const rank = normalizePetRank(pet.rank) ?? normalizePetRank(pet.tier) ?? 'B';
  const form: PetForm = isPetForm(pet.form) ? pet.form : 1;
  return { rank, form };
}

export function studioTier(pet: PokiwarStudioPet): PetTier {
  const { rank, form } = studioRankAndForm(pet);
  return !isSPlusRank(rank) && form === 1 ? 'common_1' : rank;
}

const fantasyElements: Partial<Record<PetElement, { material: PetDesignAxes['material']; signature: string }>> = {
  metal: { material: 'armored_metal', signature: 'a broken seal of folded silver plates framing a gold living core' },
  wood: { material: 'organic', signature: 'a crown of asymmetric jade shoots growing directly from the body with bright living veins' },
  water: { material: 'crystal', signature: 'a crescent of suspended current forming the dorsal silhouette around a bright water pearl' },
  fire: { material: 'pure_energy', signature: 'a swept-back silhouette formed by two large crimson flame shapes with ivory-hot cores' },
  earth: { material: 'crystal', signature: 'staggered ochre stone plates with one amber seam that reads through the whole silhouette' },
};

function elementalDesign(element: PetElement) {
  return fantasyElements[element] ?? { material: 'pure_energy' as const, signature: 'one bold elemental feature integrated into the body silhouette' };
}

function catalogFantasySeed(pet: PokiwarStudioPet): string {
  const { signature } = elementalDesign(pet.element);
  const { form } = studioRankAndForm(pet);
  const silhouette = pet.rig_archetype === 'walker'
    ? 'a grounded walker with clear points of contact and low weight distribution'
    : 'a floating spirit with a clear center of mass and one suspended shape';
  const budget = form === 1
    ? 'Use three major color groups, compact Form 1 proportions and one signature form.'
    : 'Keep one dominant silhouette feature and leave space between secondary shapes.';
  return `${pet.name} (${pet.id}), an original Pokiwar elemental spirit. Build its silhouette around ${signature}. Interpret the catalog name through this elemental shape language. Pose ${silhouette}. ${budget} Use tapered colored ink and sharply separated light and shadow planes. Test whether the silhouette still reads at 128 px. Avoid ordinary animal anatomy with decorative armor pasted on top.`;
}

export function catalogPetDraft(pet: PokiwarStudioPet, existing?: PetDraftState): PetDraftState {
  const { rank, form } = studioRankAndForm(pet);
  const axes = normalizePetDesignAxes({
    ...existing?.axes,
    element: pet.element,
    tier: studioTier(pet),
    rank,
    form,
    material: existing?.axes.material ?? elementalDesign(pet.element).material,
    silhouette_anchor: existing?.axes.silhouette_anchor ?? (pet.rig_archetype === 'walker' ? 'low_predator_coil' : 'orbiting_relics'),
    motion_rig: existing?.axes.motion_rig ?? (pet.rig_archetype === 'flyer' ? 'floating_hover' : 'grounded_agile'),
    vibe: existing?.axes.vibe ?? 'fierce_agile',
    seed: existing?.axes.seed ?? '',
  });
  return {
    axes: { ...axes, seed: axes.seed || catalogFantasySeed(pet) },
    petId: pet.id,
    petName: pet.name,
    attackStyle: existing?.attackStyle ?? 'melee',
    skillName: pet.ultimate?.name ?? existing?.skillName ?? '',
    skillDescription: pet.ultimate?.description ?? existing?.skillDescription ?? '',
    seedAutoSynced: false,
    activePresetId: null,
  };
}
