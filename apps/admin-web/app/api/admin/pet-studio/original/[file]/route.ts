import { requireOperatorAuth } from '../../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../../server/asset-mode';
import { readOriginalImage } from '../../../../../../server/original-pet-library';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { originalLibraryRead: true });
  if (!auth.ok) return auth.response;
  try {
    const image = await readOriginalImage((await params).file);
    if (!image) return jsonNoStore({ message: 'Ảnh chưa có trong thư viện Original.' }, 404);
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        'content-type': image.mime,
        'cache-control': 'private, max-age=3600, immutable',
        vary: 'Cookie',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return jsonNoStore({ message: 'Không tìm thấy tệp ảnh.' }, 404);
    }
    return jsonNoStore({ message: 'Không đọc được ảnh Original.' }, 500);
  }
}
