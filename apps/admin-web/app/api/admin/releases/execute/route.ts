import { proxyProductionRelease } from '../../../../../server/asset-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return proxyProductionRelease(request, 'execute');
}
