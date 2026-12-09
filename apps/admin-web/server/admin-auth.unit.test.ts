import { describe, expect, it } from 'vitest';
import { extractOperatorCookie, requireOperatorAuth } from './admin-auth';

const ORIGIN = 'http://127.0.0.1:3400';
const API = 'http://127.0.0.1:4300';
const ENV = {
  NODE_ENV: 'test',
  ADMIN_ORIGIN: ORIGIN,
  ADMIN_API_ORIGIN: API,
};
const OP_COOKIE = `city_operator=${'c'.repeat(64)}`;
const CSRF = 'b'.repeat(64);
const VALID_SESSION = {
  subject: '11111111-1111-4111-8111-111111111111',
  audience: 'operator',
  expiresAt: '2027-01-01T00:00:00.000Z',
  idleExpiresAt: '2026-12-30T00:00:00.000Z',
  stepUpUntil: '2026-12-30T00:00:00.000Z',
  csrfToken: CSRF,
};

describe('requireOperatorAuth unified Admin API policy', () => {
  it('fails closed when admin config is unconfigured', async () => {
    const res = await requireOperatorAuth(new Request(`${ORIGIN}/api/admin/assets/local-overview`), {
      env: {},
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(503);
  });

  it('rejects missing, malformed, or duplicate operator cookies with 401 before upstream call', async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls += 1;
      return Response.json(VALID_SESSION);
    }) as typeof fetch;

    for (const cookieHeader of ['', 'city_operator=short', `${OP_COOKIE}; ${OP_COOKIE}`, 'city_session=player']) {
      const req = new Request(`${ORIGIN}/api/admin/assets/local-overview`, {
        headers: cookieHeader ? { cookie: cookieHeader } : {},
      });
      const res = await requireOperatorAuth(req, { env: ENV, fetcher });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.response.status).toBe(401);
    }
    expect(calls).toBe(0);
    expect(extractOperatorCookie(new Request(ORIGIN, { headers: { cookie: `city_session=1; ${OP_COOKIE}` } }), false)).toBe(
      OP_COOKIE,
    );
  });

  it('enforces exact Origin and matching session CSRF token on mutating calls', async () => {
    const fetcher = (async () => Response.json(VALID_SESSION)) as typeof fetch;

    const badOrigin = await requireOperatorAuth(
      new Request(`${ORIGIN}/api/admin/pet-studio/compile`, {
        method: 'POST',
        headers: { origin: 'https://attacker.invalid', cookie: OP_COOKIE, 'x-csrf-token': CSRF },
      }),
      { env: ENV, fetcher },
    );
    expect(badOrigin.ok).toBe(false);
    if (!badOrigin.ok) expect(badOrigin.response.status).toBe(403);

    const missingCsrf = await requireOperatorAuth(
      new Request(`${ORIGIN}/api/admin/pet-studio/compile`, {
        method: 'POST',
        headers: { origin: ORIGIN, cookie: OP_COOKIE },
      }),
      { env: ENV, fetcher },
    );
    expect(missingCsrf.ok).toBe(false);
    if (!missingCsrf.ok) expect(missingCsrf.response.status).toBe(403);

    const wrongCsrf = await requireOperatorAuth(
      new Request(`${ORIGIN}/api/admin/pet-studio/compile`, {
        method: 'POST',
        headers: { origin: ORIGIN, cookie: OP_COOKIE, 'x-csrf-token': 'f'.repeat(64) },
      }),
      { env: ENV, fetcher },
    );
    expect(wrongCsrf.ok).toBe(false);
    if (!wrongCsrf.ok) expect(wrongCsrf.response.status).toBe(403);

    const allowed = await requireOperatorAuth(
      new Request(`${ORIGIN}/api/admin/pet-studio/compile`, {
        method: 'POST',
        headers: { origin: ORIGIN, cookie: OP_COOKIE, 'x-csrf-token': CSRF },
      }),
      { env: ENV, fetcher },
    );
    expect(allowed.ok).toBe(true);
  });

  it('propagates upstream 401/403 and treats forged upstream payloads as 503', async () => {
    const unauth = await requireOperatorAuth(
      new Request(`${ORIGIN}/api/admin/assets/registries`, { headers: { cookie: OP_COOKIE } }),
      {
        env: ENV,
        fetcher: (async () => new Response('{}', { status: 401 })) as typeof fetch,
      },
    );
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) expect(unauth.response.status).toBe(401);

    const forged = await requireOperatorAuth(
      new Request(`${ORIGIN}/api/admin/assets/registries`, { headers: { cookie: OP_COOKIE } }),
      {
        env: ENV,
        fetcher: (async () => Response.json({ ...VALID_SESSION, audience: 'player' })) as typeof fetch,
      },
    );
    expect(forged.ok).toBe(false);
    if (!forged.ok) expect(forged.response.status).toBe(503);
  });
});
