import { proxyPetReview } from '../../../../server/asset-mode';
export const dynamic = 'force-dynamic';
export const GET = (req: Request) => proxyPetReview(req);
export const POST = GET;
