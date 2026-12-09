import { proxyProductionRelease } from '../../../../../../../server/asset-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ assetType: string; assetKey: string }> },
): Promise<Response> {
  const { assetType, assetKey } = await params;
  return proxyProductionRelease(
    request,
    `${encodeURIComponent(assetType)}/${encodeURIComponent(assetKey)}/rollback`,
  );
}
