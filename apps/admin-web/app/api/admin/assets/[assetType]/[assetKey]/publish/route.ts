import { requireOperatorAuth } from '../../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../../server/asset-mode';
import {
  assertValidAssetCoords,
  findRepoRoot,
  runPublishCli,
} from '../../../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface PublishBody {
  semver?: string;
  dryRun?: boolean;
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
    const { assetType: rawType, assetKey } = await params;
    const assetType = assertValidAssetCoords(rawType, assetKey);
    const body = (await request.json().catch(() => ({}))) as PublishBody;
    const semver = body.semver?.trim() || '1.0.0';
    const result = await runPublishCli(findRepoRoot(), assetType, assetKey, semver, Boolean(body.dryRun));
    return jsonNoStore(result);
  } catch (err) {
    return jsonNoStore(
      { error: 'PUBLISH_FAILED', message: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
}
