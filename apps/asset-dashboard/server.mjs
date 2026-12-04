/* global Request */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLibrary, InputError, MAX_MEDIA } from './library.mjs';

import { createCatalog, parseInputVersions } from './catalog.mjs';
import { servePetGallery } from './pet-gallery.mjs';

const publicRoot = fileURLToPath(new URL('./public/', import.meta.url));
const sourceRoot = fileURLToPath(new URL('../../', import.meta.url));
const pages = new Map([['/', 'index.html'], ['/dashboard.js', 'dashboard.js'], ['/dashboard.css', 'dashboard.css']]);
const documents = new Map([
  ['/docs/creative-catalog', { file: 'specs/pet-arena/mvp-creative-catalog.md' }],
  ['/docs/development-plan', { file: 'config/development-plan.json' }],
  ['/docs/execution', { file: 'specs/engineering/execution.md' }],
  ['/docs/art-bible', { file: '00_ART_BIBLE/art-bible.md', archived: true }],
]);
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webm': 'video/webm',
};

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': mime['.json'] }).end(JSON.stringify(body));
}

async function form(request, url, limit) {
  const contentType = request.headers['content-type'];
  if (!contentType?.startsWith('multipart/form-data;')) throw new InputError('Form upload không hợp lệ.');
  const chunks = [];
  let total = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    total += chunk.length;
    if (total > limit) throw new InputError('Upload vượt kích thước cho phép.', 413);
    chunks.push(chunk);
  }
  try {
    return await new Request(url, {
      method: 'POST', headers: { 'content-type': contentType }, body: Buffer.concat(chunks, total),
    }).formData();
  } catch {
    throw new InputError('Không đọc được form upload.');
  }
}

async function streamFile(response, root, relative, { head = false, exact = false } = {}) {
  const directory = await realpath(root);
  const requested = path.join(directory, relative);
  const resolved = await realpath(requested);
  const type = mime[path.extname(relative)];
  if (!type || !resolved.startsWith(directory + path.sep) || (exact && resolved !== requested)) {
    throw new InputError('Không tìm thấy tệp.', 404);
  }
  const info = await stat(resolved);
  if (!info.isFile()) throw new InputError('Không tìm thấy tệp.', 404);
  response.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
  if (head) return response.end();
  const stream = createReadStream(resolved);
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

function sendMedia(request, response, contentType, bytes) {
  if (!contentType) throw new InputError('Định dạng tệp không được hỗ trợ.', 404);
  const headers = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes' };
  const range = request.headers.range;
  if (!range) return response.writeHead(200, { ...headers, 'Content-Length': bytes.length }).end(bytes);
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = !match ? -1 : match[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match[2]));
  const end = !match || !match[1] || !match[2] ? bytes.length - 1 : Math.min(bytes.length - 1, Number(match[2]));
  if (start < 0 || start > end) return response.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + bytes.length }).end();
  return response.writeHead(206, { ...headers, 'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes.length,
    'Content-Length': end - start + 1 }).end(bytes.subarray(start, end + 1));
}

export function createDashboard({ root, archiveRoot, galleryRoot, coveragePath, referenceRoots = {}, origin, env = process.env, transport }) {
  const library = createLibrary({ root, env, transport });
  const catalog = createCatalog({ root, coveragePath, referenceRoots, readGenerated: relative => library.image(relative) });
  const currentManifest = async () => catalog.list(await library.list());
  const canonical = new URL(origin);
  const host = canonical.host;
  const localhost = canonical.hostname === '127.0.0.1' ? new URL(origin.replace('127.0.0.1', 'localhost')).host : null;
  let writing = false;
  return createServer(async (request, response) => {
    response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    if (request.headers.host === localhost && ['GET', 'HEAD'].includes(request.method)) {
      const requested = new URL(request.url, origin);
      if (requested.origin === canonical.origin && requested.pathname === '/') {
        return response.writeHead(302, { Location: origin + requested.pathname + requested.search }).end();
      }
    }
    if (request.headers.host !== host) return json(response, 403, { error: 'Mở bằng địa chỉ 127.0.0.1 của dashboard.' });
    try {
      const url = new URL(request.url, origin);
      if (await servePetGallery(request, response, url, galleryRoot)) return;
      const relative = url.searchParams.get('path');
      const document = documents.get(url.pathname);
      if (document) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.setHeader('Allow', 'GET, HEAD');
          return json(response, 405, { error: 'Tài liệu chỉ có thể đọc.' });
        }
        const directory = document.archived ? archiveRoot : sourceRoot;
        if (!directory) return json(response, 404, { error: 'Không tìm thấy tài liệu.' });
        return await streamFile(response, directory, document.file, { head: request.method === 'HEAD', exact: true });
      }
      if (request.method === 'GET') {
        if (url.pathname === '/health') return json(response, 200, { ok: true });
        if (url.pathname === '/api/library') return json(response, 200, await currentManifest());
        if (url.pathname === '/api/export') {
          response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="aetheria-asset-manifest.json"' });
          return response.end(JSON.stringify(await currentManifest(), null, 2));
        }
        if (url.pathname === '/api/revision') {
          const bytes = await library.revision(relative, url.searchParams.get('revision'));
          return response.writeHead(200, { 'Content-Type': mime['.json'], 'Content-Disposition': 'attachment; filename="asset-revision.json"' }).end(bytes);
        }
        if (url.pathname === '/api/image') {
          const image = await library.image(relative);
          if (url.searchParams.has('sha') && url.searchParams.get('sha') !== image.sha256) throw new InputError('Phiên bản asset đã thay đổi.', 409);
          return sendMedia(request, response, image.contentType, image.bytes);
        }
        if (url.pathname === '/api/reference') {
          const { absolute, expectedHashes } = await catalog.reference(relative);
          const bytes = await readFile(absolute);
          const requestedHash = url.searchParams.get('sha');
          if (requestedHash !== null) expectedHashes.push(requestedHash);
          const actualHash = expectedHashes.length ? createHash('sha256').update(bytes).digest('hex') : null;
          if (expectedHashes.some(hash => hash !== actualHash)) {
            throw new InputError('Phiên bản tham chiếu đã thay đổi.', 409);
          }
          const ext = path.extname(absolute);
          if (ext === '.kra' || ext === '.blend') {
            const name = path.basename(absolute).replace(/[^a-zA-Z0-9._-]/g, '_');
            response.setHeader('Content-Disposition', 'attachment; filename="' + name + '"');
            return sendMedia(request, response, 'application/octet-stream', bytes);
          }
          return sendMedia(request, response, mime[ext], bytes);
        }
        if (pages.has(url.pathname)) return await streamFile(response, publicRoot, pages.get(url.pathname));
        if (url.pathname === '/archive/14_REVIEW/production.html') {
          return response.writeHead(302, { Location: '/' }).end();
        }
        if (archiveRoot && url.pathname.startsWith('/archive/')) {
          const reference = 'artifacts/asset-factory/' + decodeURIComponent(url.pathname.slice('/archive/'.length));
          await catalog.reference(reference);
          return response.writeHead(302, { Location: '/api/reference?path=' + encodeURIComponent(reference) }).end();
        }
        return json(response, 404, { error: 'Không tìm thấy tệp hoặc thư viện cũ.' });
      }
      if (request.method !== 'POST') return json(response, 405, { error: 'Thao tác không được hỗ trợ.' });
      if (request.headers.origin !== origin) return json(response, 403, { error: 'Gửi form từ dashboard cục bộ.' });
      if (writing) return json(response, 409, { error: 'Đang xử lý một lượt lưu. Hãy thử lại sau.' });
      writing = true;
      try {
        if (url.pathname === '/api/folder') {
          const data = await form(request, url, 4096);
          return json(response, 201, await library.folder(data.get('parent'), data.get('name')));
        }
        if (url.pathname === '/api/sync') return json(response, 200, await library.retry(relative));
        if (['/api/comment', '/api/review', '/api/reuse-review'].includes(url.pathname)) {
          const data = await form(request, url, 8192);
          const revision = data.get('revision');
          const comment = data.get('comment') || '';
          const details = { revision, comment, status: data.get('status'), note: data.get('note') };
          if (url.pathname === '/api/reuse-review') return json(response, 200, await catalog.reviewReuse(relative, details));
          if (url.pathname === '/api/comment') return json(response, 200, await library.comment(relative, comment, revision));
          if (details.status === 'approved') {
            const asset = (await currentManifest()).assets.find(entry => entry.path === relative);
            details.inputVersions = catalog.approvalInputs(asset);
          }
          return json(response, 200, await library.review(relative, details));
        }
        if (url.pathname === '/api/asset') {
          const data = await form(request, url, MAX_MEDIA + 128 * 1024);
          const file = data.get('image');
          const details = {
            name: data.get('name'),
            prompt: data.get('prompt'),
            actualProvider: data.get('actualProvider'),
            provenance: data.get('provenance'),
            inputVersions: parseInputVersions(data.get('inputVersions')),
            file: file?.size === 0 ? null : file,
          };
          if (relative !== null) {
            if (file?.size && await catalog.identityOnHold(relative)) {
              throw new InputError('Chưa có ảnh định danh của Pet trong gallery MVP.', 409);
            }
            return json(response, 200, await library.update(relative, { ...details, revision: data.get('revision') }));
          }
          return json(response, 201, await library.create({ ...details, folder: data.get('folder'), id: data.get('id') }));
        }
        return json(response, 404, { error: 'Thao tác không tồn tại.' });
      } finally {
        writing = false;
      }
    } catch (error) {
      if (response.headersSent) return response.destroy();
      if (error instanceof InputError) return json(response, error.status, { error: error.message });
      if (error.code === 'EEXIST') return json(response, 409, { error: 'Tên hoặc đường dẫn đã tồn tại.' });
      if (error.code === 'ENOENT') return json(response, 404, { error: 'Không tìm thấy tệp hoặc thư mục.' });
      if (error.code === 'ELOOP') return json(response, 400, { error: 'Không hỗ trợ đường dẫn liên kết.' });
      console.error('Dashboard operation failed', error.code ?? error.name);
      return json(response, 500, { error: 'Lỗi lưu trữ cục bộ. Kiểm tra quyền ghi thư mục assets/creative.' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const archiveRoot = process.env.ARCHIVE_ROOT ?? path.resolve('artifacts/asset-factory');
  createDashboard({
    galleryRoot: process.env.PET_GALLERY_ROOT ?? path.resolve('artifacts/private-workspace/mvp-wave1'),
    coveragePath: process.env.COVERAGE_PATH ?? path.resolve('config/mvp-asset-coverage.json'),
    referenceRoots: {
      'artifacts/asset-factory/': archiveRoot,
      'artifacts/character-production/icarus/references/': process.env.ICARUS_REFERENCE_ROOT ?? path.resolve('artifacts/character-production/icarus/references'),
      'artifacts/private-workspace/mvp-wave1/concepts-v2/': path.join(process.env.PET_GALLERY_ROOT ?? path.resolve('artifacts/private-workspace/mvp-wave1'), 'concepts-v2'),
      'artifacts/private-workspace/r04-jewels/': process.env.R04_REFERENCE_ROOT ?? path.resolve('artifacts/private-workspace/r04-jewels'),
      'apps/unity-client/Assets/Aetheria/': process.env.UNITY_ASSET_ROOT ?? path.resolve('apps/unity-client/Assets/Aetheria'),
    },
    root: process.env.CREATIVE_ROOT ?? path.resolve('assets/creative'),
    archiveRoot,
    origin: process.env.DASHBOARD_ORIGIN ?? 'http://127.0.0.1:8769',
  }).listen(8769, '0.0.0.0', () => console.log('Asset Dashboard listening on port 8769'));
}
