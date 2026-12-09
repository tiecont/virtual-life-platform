import { requireOperatorAuth } from '../../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../../server/asset-mode';
import { findRepoRoot, saveAssetIntake, type SaveIntakePayload } from '../../../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
