/* global module, process, URL, Buffer, clearTimeout, setTimeout */
const assert = process.getBuiltinModule('node:assert/strict');
const { createHash, createHmac } = process.getBuiltinModule('node:crypto');
const https = process.getBuiltinModule('node:https');
const { URLSearchParams } = process.getBuiltinModule('node:url');

const SAFE_KEY_RE = /^(?:intake|bundles)\/[A-Za-z0-9._/-]+$/;

function r2TargetFromEnv(env = process.env) {
  const endpointRaw = env.S3_ENDPOINT?.trim() || '';
  const bucket = env.S3_BUCKET?.trim() || '';
  const region = env.S3_REGION?.trim() || 'auto';
  const accessKeyId = env.S3_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim() || '';

  assert(endpointRaw.length > 0, 'S3_ENDPOINT is required');
  assert(bucket.length > 0, 'S3_BUCKET is required');
  assert(accessKeyId.length > 0, 'S3_ACCESS_KEY_ID is required');
  assert(secretAccessKey.length > 0, 'S3_SECRET_ACCESS_KEY is required');

  const url = new URL(endpointRaw);
  assert(url.protocol === 'https:' && url.origin === endpointRaw, 'S3_ENDPOINT must be HTTPS origin');
  return {
    endpoint: url.origin,
    bucket,
    region,
    credentials: { accessKeyId, secretAccessKey },
  };
}

function hmacSha256(key, value) {
  return createHmac('sha256', key).update(value).digest();
}

function encodePath(value) {
  return value.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function canonicalizeQuery(query) {
  if (!query) return '';
  const entries = [...new URLSearchParams(query).entries()].sort(([ak, av], [bk, bv]) =>
    ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0,
  );
  return entries.map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`).join('&');
}

function decodeXmlEntities(value) {
  return value.replace(
    /&(amp|lt|gt|quot|apos);/g,
    (_, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[entity],
  );
}

function assertSafeR2Key(key) {
  assert(
    typeof key === 'string' &&
      SAFE_KEY_RE.test(key) &&
      !key.split('/').some((part) => part === '' || part === '.' || part === '..'),
    `Unsafe R2 object key: ${String(key)}`,
  );
}

function signedR2Request({
  target,
  method,
  key = '',
  query = '',
  body = Buffer.alloc(0),
  headers = {},
  now = new Date(),
}) {
  assert(['GET', 'PUT', 'HEAD'].includes(method), `Unsupported R2 method: ${method}`);
  if (key) assertSafeR2Key(key);
  const pathPart = key
    ? `/${encodePath(target.bucket)}/${encodePath(key)}`
    : `/${encodePath(target.bucket)}`;
  const canonicalQuery = canonicalizeQuery(query);
  const url = new URL(`${target.endpoint}${pathPart}${canonicalQuery ? `?${canonicalQuery}` : ''}`);
  const stamp = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = stamp.slice(0, 8);
  const payloadHash = createHash('sha256').update(body).digest('hex');

  const signedHeadersMap = {
    ...headers,
    host: url.host,
    'x-amz-date': stamp,
    'x-amz-content-sha256': payloadHash,
  };
  const sortedNames = Object.keys(signedHeadersMap).sort();
  const canonicalHeaders = sortedNames
    .map((name) => `${name}:${String(signedHeadersMap[name]).trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  const signedHeaders = sortedNames.join(';');
  const canonicalRequest = [
    method,
    url.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${date}/${target.region}/s3/aws4_request`;
  const signingKey = hmacSha256(
    hmacSha256(
      hmacSha256(hmacSha256(`AWS4${target.credentials.secretAccessKey}`, date), target.region),
      's3',
    ),
    'aws4_request',
  );
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    stamp,
    scope,
    createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');

  signedHeadersMap.authorization =
    `AWS4-HMAC-SHA256 Credential=${target.credentials.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${hmacSha256(signingKey, stringToSign).toString('hex')}`;

  return { url, method, headers: signedHeadersMap, body };
}

function sendR2Request(request, maxBytes = 64 * 1024 * 1024, requestFactory = https.request) {
  return new Promise((resolve, reject) => {
    let timer;
    const req = requestFactory(
      request.url,
      { method: request.method, headers: request.headers },
      (response) => {
        const chunks = [];
        let bytes = 0;
        response.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            response.destroy(new Error('R2 response exceeds maxBytes'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        response.on('end', () => {
          clearTimeout(timer);
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks, bytes),
          });
        });
      },
    );
    timer = setTimeout(() => req.destroy(new Error('R2 request timed out')), 60_000);
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end(request.body);
  });
}

async function downloadR2Object(target, key) {
  const req = signedR2Request({ target, method: 'GET', key });
  const res = await sendR2Request(req);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`R2 GET ${key} failed with status ${res.status}`);
  }
  return res.body;
}

async function uploadIntakeObject(target, key, body, contentType = 'application/octet-stream') {
  assert(key.startsWith('intake/'), 'Intake uploads must stay under intake/ prefix');
  const req = signedR2Request({
    target,
    method: 'PUT',
    key,
    body,
    headers: { 'content-type': contentType },
  });
  const res = await sendR2Request(req);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`R2 PUT ${key} failed with status ${res.status}`);
  }
}

async function uploadImmutableBundleObject(
  target,
  key,
  body,
  contentType = 'application/octet-stream',
) {
  assert(key.startsWith('bundles/'), 'Bundle uploads must stay under bundles/ prefix');
  const headReq = signedR2Request({ target, method: 'HEAD', key });
  const headRes = await sendR2Request(headReq);
  if (headRes.status === 200) {
    throw new Error(
      `SOP Law 12 violation: immutable bundle object already exists at ${key}; create a new version instead of overwriting`,
    );
  }
  const putReq = signedR2Request({
    target,
    method: 'PUT',
    key,
    body,
    headers: {
      'content-type': contentType,
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
  const putRes = await sendR2Request(putReq);
  if (putRes.status < 200 || putRes.status >= 300) {
    throw new Error(`R2 immutable PUT ${key} failed with status ${putRes.status}`);
  }
}

async function listR2Keys(target, prefix, requestFactory = https.request) {
  const keys = [];
  let continuationToken = '';
  for (;;) {
    const params = new URLSearchParams({ 'list-type': '2', prefix });
    if (continuationToken) params.set('continuation-token', continuationToken);
    const req = signedR2Request({ target, method: 'GET', query: params.toString() });
    const res = await sendR2Request(req, undefined, requestFactory);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`R2 ListObjectsV2 failed with status ${res.status}`);
    }
    const xml = res.body.toString('utf8');
    for (const match of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) {
      keys.push(decodeXmlEntities(match[1]));
    }
    const tokenMatch = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml);
    if (!tokenMatch) break;
    continuationToken = decodeXmlEntities(tokenMatch[1]);
  }
  return keys;
}

module.exports = { r2TargetFromEnv, assertSafeR2Key, signedR2Request, sendR2Request, downloadR2Object, uploadIntakeObject, uploadImmutableBundleObject, listR2Keys };
