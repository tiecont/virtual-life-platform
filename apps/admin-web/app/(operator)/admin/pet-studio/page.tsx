import PetStudio from '../../../../features/assets/modules/pet-studio/presentation/pet-studio';
import type { PokiwarStudioPet } from '../../../../features/assets/modules/pet-studio/presentation/helpers/pokiwar-catalog';
import { getAdminAssetMode } from '../../../../server/asset-mode';
import catalog from '../../../../../../packages/pokiwar-catalog/data/pets.json';

export const dynamic = 'force-dynamic';

export default async function AdminPetStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string }>;
}) {
  const { key } = await searchParams;
  const mode = getAdminAssetMode(process.env);
  const pets = mode === 'local' ? (catalog.pets as PokiwarStudioPet[]).map(({ id, name, element, tier, rig_archetype }) =>
    ({ id, name, element, tier, rig_archetype })) : [];
  return <PetStudio mode={mode} initialPetKey={key} catalogPets={pets} />;
}
