import { requireOperatorAuth } from '../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../server/asset-mode';
import { addFlowAsset, FLOW_IMAGE_LIMIT, listFlowAssets } from '../../../../../server/flow-library';
import { findRepoRoot } from '../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request);
  if (!auth.ok) return auth.response;
  try {
    return jsonNoStore(await listFlowAssets(findRepoRoot()));
  } catch {
    return jsonNoStore({ message: 'Không đọc được thư viện ảnh Flow local.' }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { requireCsrf: true });
  if (!auth.ok) return auth.response;

  try {
    if (Number(request.headers.get('content-length')) > FLOW_IMAGE_LIMIT + 32 * 1024) {
      return jsonNoStore({ message: 'Ảnh vượt quá 16 MiB.' }, 413);
    }
    const data = await request.formData();
    const file = data.get('image');
    if (!(file instanceof File) || !file.size) {
      return jsonNoStore({ message: 'Chọn một ảnh xuất từ Google Flow.' }, 400);
    }
    if (file.size > FLOW_IMAGE_LIMIT) {
      return jsonNoStore({ message: 'Ảnh vượt quá 16 MiB.' }, 413);
    }
    const result = await addFlowAsset(findRepoRoot(), Buffer.from(await file.arrayBuffer()), {
      originalName: file.name,
      classification: {
        title: data.get('title'),
        kind: data.get('kind'),
        petName: data.get('petName') || null,
        stage: data.get('stage'),
        theme: data.get('theme') || undefined,
        rank: data.get('rank') || undefined,
        form: data.get('form') || undefined,
      },
      source: {
        provider: 'Google Flow',
        url: data.get('sourceUrl'),
        model: data.get('model'),
        prompt: data.get('prompt') ?? '',
        referenceUrl: data.get('referenceUrl') || undefined,
      },
    });
    return jsonNoStore(result, result.created ? 201 : 200);
  } catch (err) {
    return jsonNoStore({ message: err instanceof Error ? err.message : 'Không lưu được ảnh Flow.' }, 400);
  }
}
