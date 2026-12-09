import { requireOperatorAuth } from '../../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../../server/asset-mode';
import {
  assertValidAssetCoords,
  canSkipSyncForAsset,
  createCliSseStream,
  findRepoRoot,
} from '../../../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface BuildBody {
  skipSync?: boolean;
  allowMissingRaw?: boolean;
  simMatches?: number;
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
    const body = (await request.json().catch(() => ({}))) as BuildBody;
    const repoRoot = findRepoRoot();

    if (assetType === 'pet') {
      const skipSync =
        body.skipSync ?? (await canSkipSyncForAsset(repoRoot, assetType, assetKey, process.env));
      const args = ['--key', assetKey, '--sim-matches', String(Math.max(20, Number(body.simMatches ?? 20)))];
      if (skipSync) args.push('--skip-sync');
      if (body.allowMissingRaw) args.push('--allow-missing-raw');

      const stream = createCliSseStream(repoRoot, 'tools/pet-pipeline/build-pet.mjs', args);
      return new Response(stream, {
        status: 200,
        headers: {
          'cache-control': 'private, no-store',
          'content-type': 'text/event-stream; charset=utf-8',
          connection: 'keep-alive',
        },
      });
    }

    const stream = createCliSseStream(repoRoot, 'tools/asset-pipeline/build-asset.mjs', [
      '--type',
      assetType,
      '--key',
      assetKey,
    ]);
    return new Response(stream, {
      status: 200,
      headers: {
        'cache-control': 'private, no-store',
        'content-type': 'text/event-stream; charset=utf-8',
        connection: 'keep-alive',
      },
    });
  } catch (err) {
    return jsonNoStore(
      { error: 'BUILD_START_FAILED', message: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
}
