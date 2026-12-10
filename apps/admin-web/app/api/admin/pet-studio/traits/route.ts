import { TRAIT_CATEGORIES, type TraitCategory } from '@aetheria/pet-prompt-compiler';
import { requireOperatorAuth } from '../../../../../server/admin-auth';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../server/asset-mode';
import {
  findRepoRoot,
  readPetTraitRegistry,
  upsertPetTrait,
} from '../../../../../server/local-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const registry = await readPetTraitRegistry(findRepoRoot());
    return jsonNoStore(registry);
  } catch (err) {
    return jsonNoStore(
      {
        error: 'TRAIT_REGISTRY_READ_FAILED',
        message: err instanceof Error ? err.message : String(err),
      },
      500,
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  const auth = await requireOperatorAuth(request, { requireCsrf: true });
  if (!auth.ok) return auth.response;

  let body: { category?: unknown; trait?: unknown };
  try {
    body = (await request.json()) as { category?: unknown; trait?: unknown };
  } catch {
    return jsonNoStore(
      { error: 'INVALID_PAYLOAD', message: 'Request body must be valid JSON' },
      400,
    );
  }

  const category = typeof body?.category === 'string' ? body.category : '';
  if (!(TRAIT_CATEGORIES as readonly string[]).includes(category)) {
    return jsonNoStore(
      {
        error: 'INVALID_TRAIT_CATEGORY',
        message: `category phải thuộc: ${TRAIT_CATEGORIES.join(', ')}`,
      },
      400,
    );
  }

  try {
    const { registry, saved } = await upsertPetTrait(
      category as TraitCategory,
      body.trait,
      findRepoRoot(),
    );
    return jsonNoStore({ ok: true, saved, registry });
  } catch (err) {
    return jsonNoStore(
      {
        error: 'TRAIT_SAVE_FAILED',
        message: err instanceof Error ? err.message : String(err),
      },
      400,
    );
  }
}
