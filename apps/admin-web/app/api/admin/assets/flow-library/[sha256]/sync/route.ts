import { requireOperatorAuth } from '../../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../../server/asset-mode';
import { syncFlowAsset } from '../../../../../../../server/flow-library';
import { findRepoRoot } from '../../../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sha256: string }> },
): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { requireCsrf: true });
  if (!auth.ok) return auth.response;
  try {
    const result = await syncFlowAsset(findRepoRoot(), (await params).sha256);
    return result ? jsonNoStore(result) : jsonNoStore({ message: 'Không tìm thấy ảnh.' }, 404);
  } catch (err) {
    return jsonNoStore({ message: err instanceof Error ? err.message : 'Đồng bộ storage thất bại.' }, 502);
  }
}
