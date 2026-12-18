import { OperatorSessionSchema, type OperatorSession } from '@aetheria/contracts';
import { adminConfig } from './proxy';

const NO_STORE_JSON_HEADERS: Record<string, string> = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
  'x-content-type-options': 'nosniff',
  'content-type': 'application/json; charset=utf-8',
};

const HEX64_RE = /^[a-f0-9]{64}$/;
const SESSION_CACHE_TTL_MS = 5_000;
const SESSION_CACHE_LIMIT = 32;

interface CachedSessionEntry {
  session: OperatorSession;
  expiresAtMs: number;
}

const sessionReadCache = new Map<string, CachedSessionEntry>();
const inflightSessionReads = new Map<string, Promise<OperatorAuthResult>>();

export function clearOperatorAuthCache(cookie?: string): void {
  if (!cookie) {
    sessionReadCache.clear();
    return;
  }
  for (const key of sessionReadCache.keys()) {
    if (key.startsWith(`${cookie}:`)) sessionReadCache.delete(key);
  }
}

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

  const useReadCache = !isMutating && !requireCsrf && !options.fetcher;
  const cacheKey = useReadCache
    ? `${cookie}:${options.originalLibraryRead && env.NODE_ENV === 'development' ? '1' : '0'}:${cfg.api}`
    : '';
  if (useReadCache) {
    const cached = sessionReadCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return { ok: true, session: cached.session, cookie, config: cfg };
    }
    const inflight = inflightSessionReads.get(cacheKey);
    if (inflight) return inflight;
  }

  const fetcher = options.fetcher ?? fetch;
  const verify = async (): Promise<OperatorAuthResult> => {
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
        if (useReadCache) clearOperatorAuthCache(cookie);
        return {
          ok: false,
          response: authErrorResponse([401, 403, 429].includes(upstream.status) ? upstream.status : 503),
        };
      }

      const session = OperatorSessionSchema.parse(await upstream.json());
      if (requireCsrf && session.csrfToken !== csrfToken) {
        return { ok: false, response: authErrorResponse(403) };
      }

      if (useReadCache) {
        sessionReadCache.set(cacheKey, {
          session,
          expiresAtMs: Date.now() + SESSION_CACHE_TTL_MS,
        });
        while (sessionReadCache.size > SESSION_CACHE_LIMIT) {
          const oldest = sessionReadCache.keys().next().value;
          if (!oldest) break;
          sessionReadCache.delete(oldest);
        }
      }

      return { ok: true, session, cookie, config: cfg };
    } catch {
      return { ok: false, response: authErrorResponse(503) };
    }
  };

  if (!useReadCache) {
    return verify();
  }
  const pending = verify().finally(() => {
    inflightSessionReads.delete(cacheKey);
  });
  inflightSessionReads.set(cacheKey, pending);
  return pending;
}
