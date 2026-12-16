import { OperatorSessionSchema, type OperatorSession } from '@aetheria/contracts';
import { adminConfig } from './proxy';

const NO_STORE_JSON_HEADERS: Record<string, string> = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
  'x-content-type-options': 'nosniff',
  'content-type': 'application/json; charset=utf-8',
};

const HEX64_RE = /^[a-f0-9]{64}$/;

export function authJsonNoStore(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: NO_STORE_JSON_HEADERS,
  });
}

function authErrorResponse(status: number): Response {
  const code =
    status === 401
      ? 'UNAUTHENTICATED'
      : status === 403
        ? 'FORBIDDEN'
        : status === 429
          ? 'RATE_LIMITED'
          : 'UNAVAILABLE';
  const message =
    status === 401
      ? 'Sign in to continue'
      : status === 403
        ? 'Verification required or request denied'
        : status === 429
          ? 'Please wait before trying again'
          : 'Operator service unavailable';
  const extra: Record<string, string> = status === 429 ? { 'retry-after': '60' } : {};
  return new Response(JSON.stringify({ error: { code, message }, message }), {
    status,
    headers: { ...NO_STORE_JSON_HEADERS, ...extra },
  });
}

export function extractOperatorCookie(request: Request, production: boolean): string | undefined {
  const cookieName = production ? '__Host-city_operator' : 'city_operator';
  const rawCookie = request.headers.get('cookie') ?? '';
  const matches = rawCookie
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${cookieName}=`));
  if (matches.length !== 1) return undefined;
  const value = matches[0].slice(cookieName.length + 1);
  return HEX64_RE.test(value) ? `${cookieName}=${value}` : undefined;
}

export interface OperatorAuthOptions {
  env?: Readonly<Record<string, string | undefined>>;
  requireCsrf?: boolean;
  fetcher?: typeof fetch;
  originalLibraryRead?: boolean;
}

export type OperatorAuthResult =
  | {
      ok: true;
      session: OperatorSession;
      cookie: string;
      config: NonNullable<ReturnType<typeof adminConfig>>;
    }
  | {
      ok: false;
      response: Response;
    };

/**
 * Enforces one uniform Operator MFA session policy across every `/api/admin/*` route:
 * - Requires configured `ADMIN_ORIGIN` and `ADMIN_API_ORIGIN`
 * - Enforces exact `Origin` match and valid single `x-csrf-token` on mutating calls
 * - Verifies single hex-64 operator session cookie against upstream `/v1/operator/session`
 */
export async function requireOperatorAuth(
  request: Request,
  options: OperatorAuthOptions = {},
): Promise<OperatorAuthResult> {
  const env = options.env ?? process.env;
  const cfg = adminConfig(env);
  if (!cfg) {
    return { ok: false, response: authErrorResponse(503) };
  }

  const method = request.method.toUpperCase();
  const isMutating = method !== 'GET' && method !== 'HEAD';
  const requireCsrf = options.requireCsrf ?? isMutating;

  if (isMutating && request.headers.get('origin') !== cfg.origin) {
    return { ok: false, response: authErrorResponse(403) };
  }

  const cookie = extractOperatorCookie(request, cfg.production);
  if (!cookie) {
    return { ok: false, response: authErrorResponse(401) };
  }

  const csrfToken = request.headers.get('x-csrf-token') ?? '';
  if (requireCsrf && !HEX64_RE.test(csrfToken)) {
    return { ok: false, response: authErrorResponse(403) };
  }

  const fetcher = options.fetcher ?? fetch;
  try {
    const headers: Record<string, string> = { accept: 'application/json', cookie };
    if (options.originalLibraryRead && !isMutating && env.NODE_ENV === 'development') {
      headers['x-aetheria-studio-read'] = 'original';
    }
    const upstream = await fetcher(`${cfg.api}/v1/operator/session`, {
      method: 'GET',
      headers,
      cache: 'no-store',
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(2500),
    });

    if (!upstream.ok) {
      try {
        await upstream.body?.cancel();
      } catch {
        // Ignore upstream body cancellation errors when failing closed.
      }
      return {
        ok: false,
        response: authErrorResponse([401, 403, 429].includes(upstream.status) ? upstream.status : 503),
      };
    }

    const session = OperatorSessionSchema.parse(await upstream.json());
    if (requireCsrf && session.csrfToken !== csrfToken) {
      return { ok: false, response: authErrorResponse(403) };
    }

    return { ok: true, session, cookie, config: cfg };
  } catch {
    return { ok: false, response: authErrorResponse(503) };
  }
}
