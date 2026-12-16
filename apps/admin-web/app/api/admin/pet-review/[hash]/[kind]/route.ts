import { proxyPetReview, jsonNoStore } from '../../../../../../server/asset-mode';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, ctx: { params: Promise<{ hash: string; kind: string }> }) {
  const { hash, kind } = await ctx.params;
  if (!/^[0-9a-f]{64}$/.test(hash) || !['original', 'preview', 'history'].includes(kind))
    return jsonNoStore({ error: 'NOT_FOUND' }, 404);
  return proxyPetReview(req, '/' + hash + '/' + kind);
}
