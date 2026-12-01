import { execFile } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, rename, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { assetTargetFromEnvironment, sendAssetRequest, signedAssetRequest } from '../../scripts/media/assets-s3.mjs';

const exec = promisify(execFile);
const slug = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const formats = {
  png_pipe: { extension: 'png', contentType: 'image/png' },
  jpeg_pipe: { extension: 'jpg', contentType: 'image/jpeg' },
  webp_pipe: { extension: 'webp', contentType: 'image/webp' },
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const MAX_IMAGE = 20 * 1024 * 1024;

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function parts(value, allowRoot = false) {
  if (value === '' && allowRoot) return [];
  const segments = typeof value === 'string' ? value.split('/') : [];
  if (!segments.length || segments.length > 8 || !segments.every(segment => slug.test(segment))) {
    throw new InputError('Dùng chữ thường, số, dấu gạch ngang hoặc gạch dưới cho tên thư mục và ID.');
  }
  return segments;
}

async function safeDirectory(root, segments) {
  let directory = root;
  for (const segment of [null, ...segments]) {
    if (segment) directory = path.join(directory, segment);
    const info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new InputError('Thư mục không hợp lệ.');
  }
  return directory;
}

async function readRegular(file, limit) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > limit) throw new InputError('Tệp không hợp lệ hoặc vượt giới hạn.');
    const bytes = await handle.readFile();
    if (bytes.length > limit) throw new InputError('Tệp vượt giới hạn.');
    return bytes;
  } finally {
    await handle.close();
  }
}

async function writeAtomic(destination, bytes) {
  const temporary = path.join(path.dirname(destination), '.' + randomUUID() + '.tmp');
  try {
    const file = await open(temporary, 'wx', 0o644);
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function loadRecord(directory) {
  try {
    return JSON.parse(await readRegular(path.join(directory, 'asset.json'), 256 * 1024));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function editableText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) {
    throw new InputError(label + ' phải có từ 1 đến ' + max + ' ký tự.');
  }
  return value;
}

async function inspectImage(file) {
  if (typeof file?.arrayBuffer !== 'function' || !file.size || file.size > MAX_IMAGE) {
    throw new InputError('Chọn ảnh PNG, JPEG hoặc WebP dưới 20 MiB.');
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const png = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
  const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  const demuxer = png ? 'png_pipe' : jpeg ? 'jpeg_pipe' : webp ? 'webp_pipe' : null;
  if (!demuxer) throw new InputError('Tệp phải là ảnh PNG, JPEG hoặc WebP.');
  const input = ['-protocol_whitelist', 'file', '-f', demuxer];
  const directory = await mkdtemp(path.join(tmpdir(), 'aetheria-image-'));
  const source = path.join(directory, 'input');
  try {
    await writeAtomic(source, bytes);
    const { stdout } = await exec('ffprobe', [
      '-v', 'error', ...input, '-show_entries', 'format=format_name:stream=width,height', '-of', 'json', source,
    ], { timeout: 10000 });
    const probe = JSON.parse(stdout);
    const format = formats[probe.format?.format_name];
    const [{ width, height } = {}] = probe.streams ?? [];
    if (!format || probe.streams.length !== 1 || !width || !height || width * height > 32_000_000) {
      throw new InputError('Ảnh phải là PNG, JPEG hoặc WebP hợp lệ, tối đa 32 megapixel.');
    }
    await exec('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', ...input, '-i', source, '-f', 'null', '-'], { timeout: 15000 });
    return { ...format, bytes };
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('Không đọc được ảnh. Kiểm tra định dạng và nội dung tệp.');
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

export function createLibrary({ root, env, transport = sendAssetRequest }) {
  const prefix = 'assets/creative/';
  const saveRecord = (directory, record) => writeAtomic(
    path.join(directory, 'asset.json'), JSON.stringify(record, null, 2) + '\n',
  );

  async function imageAt(directory, record) {
    if (!record.image) return null;
    const format = Object.values(formats).find(entry => entry.extension === record.image.extension);
    if (!format) throw new InputError('Định dạng ảnh trong hồ sơ không hợp lệ.');
    const name = 'image.' + format.extension;
    const bytes = await readRegular(path.join(directory, name), MAX_IMAGE);
    return { bytes, name, contentType: format.contentType, sha256: hash(bytes) };
  }

  async function describe(directory, relative, record) {
    if (!record.image) return { ...record, path: relative, image: null };
    const image = await imageAt(directory, record).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const synced = image && record.sync?.sha256 === image.sha256;
    return {
      ...record,
      path: relative,
      image: {
        ...record.image,
        path: prefix + relative + '/image.' + record.image.extension,
        sha256: image?.sha256 ?? null,
        status: !image ? 'missing' : synced ? 'synced' : 'pending',
        s3Key: synced ? record.sync.key : null,
      },
    };
  }

  async function sync(directory, relative, record) {
    const image = await imageAt(directory, record);
    if (!image) throw new InputError('Asset chưa có ảnh để đồng bộ.');
    const key = prefix + relative + '/' + image.sha256 + '/' + image.name;
    try {
      const target = assetTargetFromEnvironment(env);
      const put = signedAssetRequest({
        target, key, method: 'PUT', body: image.bytes,
        headers: {
          'cache-control': 'private, no-store',
          'content-type': image.contentType,
          'content-length': String(image.bytes.length),
          'if-none-match': '*',
          'x-amz-meta-sha256': image.sha256,
        },
      });
      const result = await transport(put, 64 * 1024);
      if (![200, 201, 204, 412].includes(result.status)) throw Error('PUT ' + result.status);
      const readback = await transport(signedAssetRequest({ target, key, method: 'GET' }), image.bytes.length + 1);
      if (readback.status !== 200 || readback.headers['content-type'] !== image.contentType ||
          !image.bytes.equals(readback.body)) throw Error('S3 readback verification failed');
      record.sync = { sha256: image.sha256, key, at: new Date().toISOString() };
      await saveRecord(directory, record);
      return { asset: await describe(directory, relative, record) };
    } catch (error) {
      return { asset: await describe(directory, relative, record), syncError: 'Đã lưu vào repo. S3 chưa xác nhận đồng bộ. ' + (error.message.startsWith('S3_') ? error.message : 'Kiểm tra cấu hình, quyền bucket hoặc thử lại.') };
    }
  }

  async function locate(relative) {
    const directory = await safeDirectory(root, parts(relative));
    const record = await loadRecord(directory);
    if (!record) throw new InputError('Không tìm thấy asset.', 404);
    return { directory, record };
  }

  return {
    async list() {
      const folders = [''];
      const assets = [];
      async function walk(directory, relative) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          if (!entry.isDirectory() || !slug.test(entry.name)) continue;
          const next = relative ? relative + '/' + entry.name : entry.name;
          if (next.split('/').length > 8) continue;
          const child = await safeDirectory(root, parts(next));
          const record = await loadRecord(child);
          if (record) assets.push(await describe(child, next, record));
          else {
            folders.push(next);
            await walk(child, next);
          }
        }
      }
      await walk(await safeDirectory(root, []), '');
      return { folders: folders.sort(), assets: assets.sort((a, b) => a.path.localeCompare(b.path)) };
    },

    async folder(parent, name) {
      const segments = parts(parent, true);
      if (!slug.test(name ?? '')) throw new InputError('Tên thư mục không hợp lệ.');
      parts([...segments, name].join('/'));
      const directory = await safeDirectory(root, segments);
      if (await loadRecord(directory)) throw new InputError('Chọn thư mục bên ngoài asset.');
      await mkdir(path.join(directory, name));
      return { folder: [...segments, name].join('/') };
    },

    async create({ folder, id, name, prompt, file }) {
      const segments = parts(folder, true);
      if (!slug.test(id ?? '')) throw new InputError('ID asset không hợp lệ.');
      const relative = [...segments, id].join('/');
      parts(relative);
      const parent = await safeDirectory(root, segments);
      if (await loadRecord(parent)) throw new InputError('Chọn thư mục bên ngoài asset.');
      return this.save(relative, null, path.join(parent, id), { name, prompt, file });
    },

    async update(relative, { name, prompt, file, revision }) {
      const { directory, record } = await locate(relative);
      if (revision !== record.revision) throw new InputError('Asset đã được cập nhật. Hãy tải lại danh sách.', 409);
      return this.save(relative, record, directory, { name, prompt, file });
    },

    async save(relative, previous, directory, { name, prompt, file }) {
      editableText(name, 'Tên asset', 200);
      editableText(prompt, 'Prompt', 25000);
      const image = file ? await inspectImage(file) : null;
      if (image && previous?.image && image.extension !== previous.image.extension) {
        throw new InputError('Ảnh thay thế phải cùng định dạng ' + previous.image.extension.toUpperCase() + ' để giữ đường dẫn.');
      }
      if (!previous) await mkdir(directory);
      const record = {
        name, prompt,
        revision: randomUUID(),
        updatedAt: new Date().toISOString(),
        image: image ? { extension: image.extension } : previous?.image ?? null,
        sync: previous?.sync ?? null,
        ...(previous?.meta ? { meta: previous.meta } : {}),
      };
      await saveRecord(directory, record);
      if (image) await writeAtomic(path.join(directory, 'image.' + image.extension), image.bytes);
      if (record.image) return sync(directory, relative, record);
      return { asset: await describe(directory, relative, record) };
    },

    async retry(relative) {
      const { directory, record } = await locate(relative);
      return sync(directory, relative, record);
    },

    async image(relative) {
      const { directory, record } = await locate(relative);
      const image = await imageAt(directory, record);
      if (!image) throw new InputError('Asset chưa có ảnh.', 404);
      return image;
    },
  };
}
