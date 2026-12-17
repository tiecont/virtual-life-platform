import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { OperatorService } from '../../../../identity/modules/operators/application/operator-service';
import { DomainError } from '../../../../../shared/common/errors';
import { apiErrorHandler } from '../../../../../shared/common/http-errors';
import { changeStudio, studioSoundSlots } from '../application/studio';
import type { UniversalAssetReleaseService } from '../application/service';
import { checkedMedia } from '../infrastructure/r2';
import { operatorToken } from './http';

export function registerStudio(
  http: FastifyInstance,
  db: Pick<Pool, 'query'>,
  operator: OperatorService | undefined,
  service: UniversalAssetReleaseService,
  cookie: string,
) {
  http.register(async (api) => {
    api.setErrorHandler(apiErrorHandler);
    if (operator) {
      api.get('/api/admin/pokiwar', async (req, reply) => {
        reply.header('cache-control', 'private,no-store');
        return operator.controlRead(
          operatorToken(req, cookie),
          async (tx) => {
            const { rows } = await tx.query(`SELECT coalesce(latest,0)::int AS revision,published::int,v.body,
          (SELECT body FROM pokiwar_studio_versions WHERE id=published AND published<>latest) AS baseline,
          (SELECT json_agg(h) FROM (SELECT id::int,action,actor,created_at,digest,origin::int FROM pokiwar_studio_versions ORDER BY id DESC LIMIT 40) h) AS history,
          (SELECT json_agg(json_build_object('type',asset_type,'key',asset_key,'version',active_version,
          'portrait',(SELECT f->>'r2_key' FROM jsonb_array_elements(active_manifest->'files') f WHERE f->>'path'='portrait_128.webp' LIMIT 1))) FROM game_assets WHERE status='released') AS assets
          FROM pokiwar_studio_state LEFT JOIN pokiwar_studio_versions v ON v.id=latest WHERE singleton`);
            const sounds = await tx.query(
              "SELECT asset_type,asset_key,active_manifest FROM game_assets WHERE asset_type='audio' AND status='released'",
            );
            return { ...rows[0], soundSlots: studioSoundSlots(sounds.rows) };
          },
          undefined,
          false,
        );
      });
      api.post('/api/admin/pokiwar', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
        reply.header('cache-control', 'private,no-store');
        const saved = await operator.controlWrite(
          operatorToken(req, cookie),
          req.headers['x-csrf-token'],
          (tx, actor) => changeStudio(tx, actor, req.body),
          { fresh: false },
        );
        if (saved.catalogVersion) await service.refreshCatalogCache(saved.catalogVersion);
        return saved;
      });
    }
    api.get('/api/catalog/pokiwar/version', async (_req, reply) => {
      reply.header('cache-control', 'no-store');
      const { rows } = await db.query(
        'SELECT active_catalog_version::int AS version FROM game_catalog_state WHERE singleton',
      );
      return rows[0];
    });
    api.get('/api/catalog/pokiwar', async (_req, reply) => {
      const { rows } =
        await db.query(`SELECT published::int AS revision,active_catalog_version::int AS catalog_version,v.digest,v.body,
         (SELECT coalesce(json_agg(a),'[]') FROM (SELECT asset_type,asset_key,status,active_manifest,active_version,active_r2_prefix
           FROM game_assets WHERE status='released') a) AS assets
         FROM pokiwar_studio_state s JOIN pokiwar_studio_versions v ON v.id=s.published CROSS JOIN game_catalog_state`);
      if (!rows.length) throw new DomainError('INVALID_REQUEST', 503, 'No published Pokiwar configuration');
      reply.header('cache-control', 'no-store');
      return rows[0];
    });
    api.get<{ Params: { '*': string } }>('/api/catalog/media/*', async (req, reply) => {
      const key = req.params['*'];
      if (
        !/^bundles\/[a-z]+\/[a-z0-9_-]+\/v\d+\.\d+\.\d+-[a-f0-9]{8}\/[a-zA-Z0-9_./-]+$/.test(key) ||
        key.includes('..')
      )
        return reply.code(404).send();
      const { rows } = await db.query(
        `SELECT f->>'sha256' AS hash,f->>'mime_type' AS mime FROM game_asset_versions v
        JOIN game_assets a USING(asset_type,asset_key), jsonb_array_elements(v.manifest->'files') f
        WHERE a.status='released' AND v.r2_prefix=$1 AND f->>'r2_key'=$2`,
        [key.split('/').slice(0, 4).join('/') + '/', key],
      );
      const file = rows[0];
      if (!file || !/^(image\/(png|webp|jpeg)|audio\/(mpeg|ogg|wav|webm)|application\/json)$/.test(file.mime))
        return reply.code(404).send();
      const bytes = await checkedMedia(key, file.hash);
      return reply
        .header('cache-control', 'public,max-age=31536000,immutable')
        .header('x-content-type-options', 'nosniff')
        .type(file.mime)
        .send(bytes);
    });
  });
}
