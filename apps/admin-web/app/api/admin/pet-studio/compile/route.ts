import {
  compilePetPrompts,
  type CompilePetOptions,
  type PetDesignAxesInput,
} from '@aetheria/pet-prompt-compiler';
import { assertLocalAssetMode, jsonNoStore } from '../../../../../server/asset-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CompileBody {
  axes?: PetDesignAxesInput;
  options?: CompilePetOptions;
}

export async function POST(request: Request): Promise<Response> {
  const denied = assertLocalAssetMode();
  if (denied) return denied;
  try {
    const body = (await request.json()) as CompileBody;
    if (!body?.axes) {
      return jsonNoStore({ error: 'INVALID_PAYLOAD', message: 'axes object is required' }, 400);
    }
    const compiled = compilePetPrompts(body.axes, body.options);
    return jsonNoStore(compiled);
  } catch (err) {
    return jsonNoStore(
      { error: 'COMPILE_FAILED', message: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
}
