import { requireOperatorAuth } from './admin-auth';
import { adminConfig } from './proxy';

export type AdminAssetMode = 'local' | 'production';

const NO_STORE_HEADERS = {
  'cache-control': 'private, no-store',
  'content-type': 'application/json; charset=utf-8',
};

export function jsonNoStore(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export function getAdminAssetMode(
  env: Readonly<Record<string, string | undefined>> = process.env,
): AdminAssetMode {
  return env.ADMIN_ASSET_MODE === 'production' ? 'production' : 'local';
}

export function assertLocalAssetMode(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Response | null {
  const mode = getAdminAssetMode(env);
  if (mode !== 'local') {
    return jsonNoStore(
      {
        error: 'MODE_FORBIDDEN',
        mode,
        required_mode: 'local',
        message: 'Local Studio intake/build/publish routes are disabled in production mode.',
      },
      403,
    );
  }
  return null;
}

export function assertProductionAssetMode(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Response | null {
  const mode = getAdminAssetMode(env);
  if (mode !== 'production') {
    return jsonNoStore(
      {
        error: 'MODE_FORBIDDEN',
        mode,
        required_mode: 'production',
        message: 'Production Release Control Tower endpoints are disabled in local mode.',
      },
      403,
    );
  }
  return null;
}

export async function proxyProductionRelease(
  request: Request,
  subpath: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<Response> {
  const denied = assertProductionAssetMode(env);
  if (denied) return denied;

  return proxyOperatorApi(request,'/api/admin/releases/'+subpath.replace(/^\/+/,''),env);
}

export async function proxyPokiwar(request:Request):Promise<Response>{
  const cfg=adminConfig(process.env);
  if (!cfg || (getAdminAssetMode()==='local' && !['localhost','127.0.0.1','[::1]'].includes(new URL(cfg.api).hostname))) {
    return jsonNoStore({error:'ADMIN_API_UNCONFIGURED'},503);
  }
  return proxyOperatorApi(request,'/api/admin/pokiwar',process.env);
}

async function proxyOperatorApi(request:Request, apiPath:string, env:Readonly<Record<string,string|undefined>>){
  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const auth = await requireOperatorAuth(request, { env, requireCsrf: hasBody });
  if (!auth.ok) return auth.response;

  const cfg = adminConfig(env);
  const rawApi = cfg?.api ?? env.ADMIN_API_ORIGIN;
  if (!rawApi) {
    return jsonNoStore(
      {
        error: 'ADMIN_API_UNCONFIGURED',
        message: 'ADMIN_API_ORIGIN (and optional ADMIN_ORIGIN) must be configured in production mode.',
      },
      503,
    );
  }

  const url = rawApi.replace(/\/+$/, '')+apiPath;
  const headers = new Headers();
  headers.set('cookie', auth.cookie);
  for (const name of ['x-csrf-token', 'content-type', 'accept']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (cfg?.origin) {
    headers.set('origin', cfg.origin);
  }

  const body = hasBody ? await request.text() : undefined;

  try {
    const upstream = await fetch(url, {
      method,
      headers,
      body,
      redirect: 'manual',
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'cache-control': 'private, no-store',
        'content-type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
      },
    });
  } catch (err) {
    return jsonNoStore(
      {
        error: 'UPSTREAM_UNREACHABLE',
        message: err instanceof Error ? err.message : 'Failed to reach Platform API release tower',
      },
      502,
    );
  }
}
