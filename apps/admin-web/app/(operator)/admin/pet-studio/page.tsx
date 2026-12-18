import PetStudioTabs, {
  type PetStudioTab,
} from '../../../../features/assets/modules/pet-studio/presentation/pet-studio-tabs';
import { getAdminAssetMode } from '../../../../server/asset-mode';

export const dynamic = 'force-dynamic';

export default async function AdminPetStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string; tab?: string }>;
}) {
  const { key, tab } = await searchParams;
  const mode = getAdminAssetMode(process.env);
  const initialTab: PetStudioTab =
    tab === 'review' ? 'review' : mode === 'local' && tab === 'original' ? 'original' : 'production';
  return <PetStudioTabs mode={mode} initialTab={initialTab} initialPetKey={key} />;
}
