/* global Request */
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLibrary, InputError, MAX_IMAGE } from './library.mjs';

const publicRoot = fileURLToPath(new URL('./public/', import.meta.url));
const pages = new Map([['/', 'index.html'], ['/dashboard.js', 'dashboard.js'], ['/dashboard.css', 'dashboard.css']]);
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webm': 'video/webm',
};
const archivePaths = /^(?:14_REVIEW\/production\.(?:html|css|js)|03_PROMPTS\/manual\/[a-zA-Z0-9_./-]+\.(?:json|md)|(?:01_REFERENCES|0[4-9]_[A-Z]+|1[0-3]_[A-Z]+|15_APPROVED|16_REVISIONS)\/[a-zA-Z0-9_./-]+)$/;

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

async function streamFile(response, root, relative) {
  const directory = await realpath(root);
  const resolved = await realpath(path.join(directory, relative));
  const type = mime[path.extname(relative)];
  if (!type || !resolved.startsWith(directory + path.sep)) throw new InputError('Không tìm thấy tệp.', 404);
  const info = await stat(resolved);
  if (!info.isFile()) throw new InputError('Không tìm thấy tệp.', 404);
  response.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
  const stream = createReadStream(resolved);
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

export function createDashboard({ root, archiveRoot, origin, env = process.env, transport }) {
  const library = createLibrary({ root, env, transport });
  const host = new URL(origin).host;
  let writing = false;
  return createServer(async (request, response) => {
    response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    if (request.headers.host !== host) return json(response, 403, { error: 'Mở bằng địa chỉ 127.0.0.1 của dashboard.' });
    try {
      const url = new URL(request.url, origin);
      const relative = url.searchParams.get('path');
      if (request.method === 'GET') {
        if (url.pathname === '/health') return json(response, 200, { ok: true });
        if (url.pathname === '/api/library') return json(response, 200, await library.list());
        if (url.pathname === '/api/image') {
          const image = await library.image(relative);
          return response.writeHead(200, { 'Content-Type': image.contentType }).end(image.bytes);
        }
        if (pages.has(url.pathname)) return await streamFile(response, publicRoot, pages.get(url.pathname));
        if (archiveRoot && url.pathname.startsWith('/archive/')) {
          const archiveFile = decodeURIComponent(url.pathname.slice('/archive/'.length));
          if (archivePaths.test(archiveFile) && archiveFile.split('/').every(segment => segment && segment !== '.' && segment !== '..')) {
            return await streamFile(response, archiveRoot, archiveFile);
          }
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
        if (url.pathname === '/api/asset') {
          const data = await form(request, url, MAX_IMAGE + 128 * 1024);
          const file = data.get('image');
          const details = {
            name: data.get('name'),
            prompt: data.get('prompt'),
            file: file?.size === 0 ? null : file,
          };
          if (relative !== null) {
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
  createDashboard({
    root: process.env.CREATIVE_ROOT ?? path.resolve('assets/creative'),
    archiveRoot: process.env.ARCHIVE_ROOT ?? path.resolve('artifacts/asset-factory'),
    origin: process.env.DASHBOARD_ORIGIN ?? 'http://127.0.0.1:8769',
  }).listen(8769, '0.0.0.0', () => console.log('Asset Dashboard listening on port 8769'));
}
