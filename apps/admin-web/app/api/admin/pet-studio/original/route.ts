import { requireOperatorAuth } from '../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../server/asset-mode';
import { readOriginalLibrary } from '../../../../../server/original-pet-library';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { originalLibraryRead: true });
  if (!auth.ok) return auth.response;
  try {
    return jsonNoStore(await readOriginalLibrary());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return jsonNoStore({ message: 'Chưa có lượt duyệt Original đã nhập.' }, 404);
    }
    return jsonNoStore({ message: 'Không đọc được thư viện Original.' }, 500);
  }
}
