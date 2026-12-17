import { requireOperatorAuth } from '../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../server/asset-mode';
import { readFlowImage, updateFlowAsset } from '../../../../../../server/flow-library';
import { readFlowPreview } from '../../../../../../server/flow-preview';
import { findRepoRoot } from '../../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ sha256: string }> };

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request);
  if (!auth.ok) return auth.response;
  try {
    const { sha256 } = await params;
    const preview = new URL(request.url).searchParams.get('size') === 'preview';
    const image = await (preview ? readFlowPreview : readFlowImage)(findRepoRoot(), sha256);
    if (!image) return jsonNoStore({ message: 'Không tìm thấy ảnh.' }, 404);
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        'content-type': image.contentType,
        'cache-control': 'private, max-age=3600, immutable',
        vary: 'Cookie',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return jsonNoStore({ message: 'Không đọc được ảnh local.' }, 400);
  }
}

export async function PATCH(request: Request, { params }: Context): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { requireCsrf: true });
  if (!auth.ok) return auth.response;
  try {
    const asset = await updateFlowAsset(findRepoRoot(), (await params).sha256, await request.json());
    return asset ? jsonNoStore(asset) : jsonNoStore({ message: 'Không tìm thấy ảnh.' }, 404);
  } catch (err) {
    return jsonNoStore({ message: err instanceof Error ? err.message : 'Không lưu được phân loại.' }, 400);
  }
}
