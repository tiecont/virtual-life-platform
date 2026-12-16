import PetStudio from '../../../../features/assets/modules/pet-studio/presentation/pet-studio';
import { getAdminAssetMode } from '../../../../server/asset-mode';

export const dynamic = 'force-dynamic';

export default async function AdminPetStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string }>;
}) {
  const { key } = await searchParams;
  const mode = getAdminAssetMode(process.env);
  return <PetStudio mode={mode} initialPetKey={key} />;
}
