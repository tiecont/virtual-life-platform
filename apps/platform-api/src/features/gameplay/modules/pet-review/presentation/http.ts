import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DomainError } from '../../../../../shared/common/errors';
import { apiErrorHandler } from '../../../../../shared/common/http-errors';
import type { OperatorService } from '../../../../identity/modules/operators/application/operator-service';
import { operatorToken } from '../../asset-releases/presentation/http';
import { currentImages, decide, hashSchema, listReviews, reviewCommand } from '../application/review';
import { readOriginal, storeOriginal } from '../infrastructure/media';

const base = '/api/admin/pet-review';
export function registerPetReview(
  http: FastifyInstance,
  operator: OperatorService | undefined,
  cookie: string,
) {
  if (!operator) return;
  http.register(async (api) => {
    api.setErrorHandler(apiErrorHandler);
    api.addHook('onRequest', async (_req, reply) => {
      reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff');
    });
    api.get(base, (req) => operator.controlRead(operatorToken(req, cookie), listReviews, undefined, false));
    api.get(base + '/:hash/:kind', async (req, reply) => {
      const { hash, kind } = z
        .object({ hash: hashSchema, kind: z.enum(['preview', 'original', 'history']) })
        .parse(req.params);
      const result = await operator.controlRead(
        operatorToken(req, cookie),
        async (tx) => {
          if (kind === 'history')
            return {
              history: (
                await tx.query(
                  'SELECT revision,status,note,created_at FROM pet_review_history WHERE sha256=$1 ORDER BY revision DESC',
                  [hash],
                )
              ).rows,
            };
          const { rows } = await tx.query(
            'SELECT r2_key,CASE WHEN $2 THEN preview END AS preview FROM pet_review_images WHERE sha256=$1',
            [hash, kind === 'preview'],
          );
          if (!rows.length) throw new DomainError('INVALID_REQUEST', 404, 'Không có ảnh này.');
          return { key: String(rows[0].r2_key), preview: rows[0].preview as Buffer | null };
        },
        undefined,
        false,
      );
      if ('history' in result) return result;
      if (result.preview) return reply.type('image/webp').send(result.preview);
      const bytes = await readOriginal(result.key, hash);
      return reply
        .type(
          result.key.endsWith('.jpg')
            ? 'image/jpeg'
            : result.key.endsWith('.png')
              ? 'image/png'
              : 'image/webp',
        )
        .send(bytes);
    });
    api.post(base, { bodyLimit: 8192 }, async (req) => {
      const cmd = reviewCommand.parse(req.body);
      const token = operatorToken(req, cookie),
        csrf = req.headers['x-csrf-token'];
      // Recheck both CSRF and revision after R2 I/O. Never hold DB locks during transfers.
      const images = await operator.controlWrite(token, csrf, (tx) => currentImages(tx, cmd), { fresh: false });
      const keys = new Map<string, string>();
      await Promise.all(
        images.map(async (r) => {
          if (r.status === cmd.status) {
            keys.set(r.sha256, r.r2_key);
            return;
          }
          const bytes = await readOriginal(r.r2_key, r.sha256);
          keys.set(r.sha256, await storeOriginal(r, cmd.status, r.r2_key.split('.').pop()!, bytes));
        }),
      );
      return operator.controlWrite(token, csrf, (tx, actor) => decide(tx, actor, cmd, keys), { fresh: false });
    });
  });
}
