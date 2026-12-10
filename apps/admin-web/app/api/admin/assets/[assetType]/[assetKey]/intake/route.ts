import { requireOperatorAuth } from '../../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../../server/asset-mode';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { readCachedPetRig } from '../../../../../../../server/pet-rig-intake';
import { assertValidAssetCoords, findRepoRoot, saveAssetIntake, type SaveIntakePayload } from '../../../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assetType: string; assetKey: string }> },
): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const { assetType, assetKey } = await params;
    if (assertValidAssetCoords(assetType, assetKey) !== 'pet') return jsonNoStore({ rigBundle: null });
    const root = findRepoRoot();
    const blueprint = await readFile(path.join(root, 'assets', 'intake', 'pet', assetKey, 'blueprint.json'), 'utf8')
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined;
        throw error;
      });
    const refs = blueprint ? JSON.parse(blueprint).rendering?.layer_rig : undefined;
    const rigBundle = refs ? await readCachedPetRig(root, assetKey, refs) : null;
    return jsonNoStore({ rigBundle });
  } catch (err) {
    return jsonNoStore(
      { error: 'RIG_INTAKE_READ_FAILED', message: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ assetType: string; assetKey: string }> },
): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { requireCsrf: true });
  if (!auth.ok) return auth.response;

  try {
    const { assetType, assetKey } = await params;
    const payload = (await request.json()) as SaveIntakePayload;
    const result = await saveAssetIntake(findRepoRoot(), assetType, assetKey, payload, process.env);
    return jsonNoStore(result);
  } catch (err) {
    return jsonNoStore(
      { error: 'INTAKE_SAVE_FAILED', message: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
}
