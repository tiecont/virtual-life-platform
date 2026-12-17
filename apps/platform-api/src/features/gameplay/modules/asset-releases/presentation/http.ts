import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ASSET_TYPES, type AssetType } from '@aetheria/asset-manifest-core';
import type { Config } from '../../../../../shared/config/environment';
import { DomainError } from '../../../../../shared/common/errors';
import { apiErrorHandler } from '../../../../../shared/common/http-errors';
import type { OperatorService } from '../../../../identity/modules/operators/application/operator-service';
import type { UniversalAssetReleaseService } from '../application/service';

export {registerStudio} from './studio';
export {r2Inventory} from '../infrastructure/r2';

const AssetTypeSchema = z.enum(ASSET_TYPES);
const AssetKeySchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{1,95}$/);
const AssetRefSchema = z.strictObject({
  asset_type: AssetTypeSchema,
  asset_key: AssetKeySchema,
  version: z.string().regex(/^v\d+\.\d+\.\d+-[a-f0-9]{8}$/),
});

const ExecuteReleaseSchema = z.strictObject({
  items: z.array(AssetRefSchema).min(1).max(64),
  release_notes: z.string().max(500).optional(),
});

const RollbackSchema = z.strictObject({
  target_version: z.string().regex(/^v\d+\.\d+\.\d+-[a-f0-9]{8}$/),
  reason: z.string().max(500).optional(),
});

const StatusToggleSchema = z.strictObject({
  status: z.enum(['released', 'disabled']),
  reason: z.string().max(500).optional(),
});

const ManifestQuerySchema = z.object({
  since: z.coerce.number().int().min(0).optional(),
});

export function operatorToken(req: FastifyRequest, cookieName: string): string {
  const pairs = (req.headers.cookie ?? '')
    .split(';')
    .map((value) => value.trim())
    .filter((value) => value.startsWith(`${cookieName}=`));
  if (pairs.length !== 1 || !/^[a-f0-9]{64}$/.test(pairs[0].slice(cookieName.length + 1))) {
    throw new DomainError('UNAUTHENTICATED', 401, 'Operator authentication required');
  }
  return pairs[0].slice(cookieName.length + 1);
}

/**
 * Registers the SOP v3.2 runtime catalog manifest endpoint (`GET /api/catalog/manifest`)
 * and Production Release Control Tower endpoints (`/api/admin/releases/*`).
 */
export function registerUniversalAssetReleases(
  http: FastifyInstance,
  config: Config,
  service: UniversalAssetReleaseService,
  operator?: OperatorService,
): void {
  const cookieName = config.NODE_ENV === 'production' ? '__Host-city_operator' : 'city_operator';

  async function requireOperator(req: FastifyRequest, mutate: boolean): Promise<string> {
    if (!operator) {
      throw new DomainError('UNAUTHENTICATED',401,'Operator authentication required');
    }
    const token = operatorToken(req, cookieName);
    const identity = async (_tx: unknown, subject: string) => subject;
    return mutate
      ? operator.controlWrite(token, req.headers['x-csrf-token'], identity)
      : operator.controlRead(token, identity, undefined, false);
  }

  http.register(async (api) => {
    api.setErrorHandler(apiErrorHandler);

    api.get('/api/catalog/manifest', async (req, reply) => {
      const query = ManifestQuerySchema.parse(req.query ?? {});
      const snapshot = await service.getRuntimeManifest(query.since);
      reply
        .header('cache-control', 'public, max-age=5')
        .header('x-catalog-version', String(snapshot.catalog_version));
      return snapshot;
    });

    api.get('/api/admin/releases/queue', async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      await requireOperator(req, false);
      return service.getReleaseQueue();
    });

    api.get('/api/admin/releases/catalog', async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      await requireOperator(req, false);
      return service.listCatalog();
    });

    api.get('/api/admin/releases/:assetType/:assetKey/versions', async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      await requireOperator(req, false);
      const params = req.params as { assetType: string; assetKey: string };
      const assetType: AssetType = AssetTypeSchema.parse(params.assetType);
      const assetKey = AssetKeySchema.parse(params.assetKey);
      return {
        asset_type: assetType,
        asset_key: assetKey,
        versions: await service.listVersions(assetType, assetKey),
      };
    });

    api.post('/api/admin/releases/execute', async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const actor = await requireOperator(req, true);
      const body = ExecuteReleaseSchema.parse(req.body);
      return service.executeRelease({
        items: body.items,
        actor,
        releaseNotes: body.release_notes,
      });
    });

    api.post('/api/admin/releases/:assetType/:assetKey/rollback', async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const actor = await requireOperator(req, true);
      const params = req.params as { assetType: string; assetKey: string };
      const assetType: AssetType = AssetTypeSchema.parse(params.assetType);
      const assetKey = AssetKeySchema.parse(params.assetKey);
      const body = RollbackSchema.parse(req.body);
      return service.rollback({
        assetType,
        assetKey,
        targetVersion: body.target_version,
        actor,
        reason: body.reason,
      });
    });

    api.post('/api/admin/releases/:assetType/:assetKey/status', async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const actor = await requireOperator(req, true);
      const params = req.params as { assetType: string; assetKey: string };
      const assetType: AssetType = AssetTypeSchema.parse(params.assetType);
      const assetKey = AssetKeySchema.parse(params.assetKey);
      const body = StatusToggleSchema.parse(req.body);
      return service.setStatus({
        assetType,
        assetKey,
        status: body.status,
        actor,
        reason: body.reason,
      });
    });
  });
}
