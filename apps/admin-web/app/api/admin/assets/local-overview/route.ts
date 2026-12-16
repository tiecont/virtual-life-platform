import { requireOperatorAuth } from '../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../server/asset-mode';
import { findRepoRoot, scanLocalOverview,readRegistries,readPetTraitRegistry } from '../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request);
  if (!auth.ok) return auth.response;
  try {
    if(new URL(request.url).searchParams.get('scope')==='pets'){
      const root=findRepoRoot();
      const [overview,registries,traits]=await Promise.all([scanLocalOverview(root,process.env,true),readRegistries(root),readPetTraitRegistry(root)]);
      return jsonNoStore({overview,registries,traits});
    }
    const overview = await scanLocalOverview(findRepoRoot(), process.env);
    return jsonNoStore(overview);
  } catch (err) {
    return jsonNoStore(
      { error: 'LOCAL_OVERVIEW_FAILED', message: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
}
