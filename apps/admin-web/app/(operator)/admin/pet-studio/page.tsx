import PetStudio from '../../../../features/assets/modules/pet-studio/presentation/pet-studio';
import { getAdminAssetMode } from '../../../../server/asset-mode';

export const dynamic = 'force-dynamic';

export default async function AdminPetStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string }>;
}) {
  const { key } = await searchParams;
  return <PetStudio mode={getAdminAssetMode(process.env)} initialPetKey={key} />;
}
