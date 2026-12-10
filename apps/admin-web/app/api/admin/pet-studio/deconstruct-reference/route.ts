import { requireOperatorAuth } from '../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../server/asset-mode';
import { findRepoRoot, readPetTraitRegistry } from '../../../../../server/local-studio';
import {
  deconstructReferenceImage,
  type DeconstructReferenceInput,
} from '../../../../../server/reference-deconstructor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { requireCsrf: true });
  if (!auth.ok) return auth.response;

  let body: DeconstructReferenceInput;
  try {
    body = (await request.json()) as DeconstructReferenceInput;
  } catch {
    return jsonNoStore(
      { error: 'INVALID_PAYLOAD', message: 'Request body must be valid JSON' },
      400,
    );
  }

  const traitRegistry = await readPetTraitRegistry(findRepoRoot()).catch(() => undefined);
  const result = await deconstructReferenceImage(
    body ?? {},
    process.env,
    fetch,
    traitRegistry,
  );
  return jsonNoStore(result, result.ok ? 200 : result.status);
}
