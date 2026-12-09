import UniversalAssetManager from '../../../../features/assets/modules/manager/presentation/universal-asset-manager';
import { getAdminAssetMode } from '../../../../server/asset-mode';

export const dynamic = 'force-dynamic';

export default function AdminAssetsPage() {
  return <UniversalAssetManager mode={getAdminAssetMode(process.env)} />;
}
