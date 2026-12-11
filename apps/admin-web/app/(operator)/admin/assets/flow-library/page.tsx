import { notFound } from 'next/navigation';
import FlowLibrary from '../../../../../features/assets/modules/manager/presentation/flow-library';
import { getAdminAssetMode } from '../../../../../server/asset-mode';

export const dynamic = 'force-dynamic';

export default function FlowLibraryPage() {
  if (getAdminAssetMode() !== 'local') notFound();
  return <FlowLibrary />;
}
