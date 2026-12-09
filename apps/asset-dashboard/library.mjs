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
  png: { extension: 'png', contentType: 'image/png' },
  jpg: { extension: 'jpg', contentType: 'image/jpeg' },
  jpeg: { extension: 'jpeg', contentType: 'image/jpeg' },
  webp: { extension: 'webp', contentType: 'image/webp' },
  wav: { extension: 'wav', contentType: 'audio/wav' },
  mp3: { extension: 'mp3', contentType: 'audio/mpeg' },
  ogg: { extension: 'ogg', contentType: 'audio/ogg' },
  mp4: { extension: 'mp4', contentType: 'video/mp4' },
  webm: { extension: 'webm', contentType: 'video/webm' },
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const MAX_MEDIA = 64 * 1024 * 1024;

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

export async function writeAtomic(destination, bytes) {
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

async function inspectMedia(file) {
  if (typeof file?.arrayBuffer !== 'function' || !file.size || file.size > MAX_MEDIA) {
    throw new InputError('Chọn tệp PNG, JPEG, WebP, WAV, MP3, OGG, MP4 hoặc WebM dưới 64 MiB.');
  }
  const extension = String(file.name ?? '').split('.').pop().toLowerCase();
  const format = formats[extension];
  if (!format) throw new InputError('Định dạng tệp không được hỗ trợ.');
  const bytes = Buffer.from(await file.arrayBuffer());
  const directory = await mkdtemp(path.join(tmpdir(), 'aetheria-media-'));
  const source = path.join(directory, 'input.' + extension);
  try {
    await writeAtomic(source, bytes);
    const { stdout } = await exec('ffprobe', [
      '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height:format=format_name', '-of', 'json', source,
    ], { timeout: 15000 });
    const probe = JSON.parse(stdout);
    const streams = probe.streams ?? [];
    const isImage = ['png', 'jpg', 'jpeg', 'webp'].includes(extension);
    const formatNames = probe.format?.format_name?.split(',') ?? [];
    const container = { wav: 'wav', mp3: 'mp3', ogg: 'ogg', mp4: 'mp4', webm: 'webm' }[extension];
    const imageCodec = { png: 'png', jpg: 'mjpeg', jpeg: 'mjpeg', webp: 'webp' }[extension];
    const video = ['mp4', 'webm'].includes(extension);
    if (isImage ? streams.length !== 1 || streams[0].codec_name !== imageCodec :
      !formatNames.includes(container) || !streams.some(stream => stream.codec_type === (video ? 'video' : 'audio')) ||
      (!video && streams.some(stream => stream.codec_type === 'video'))) {
      throw new InputError('Nội dung tệp không khớp định dạng.');
    }
    if (isImage) {
      const [{ width, height } = {}] = streams;
      if (!width || !height || width * height > 32_000_000) throw new InputError('Ảnh phải hợp lệ, tối đa 32 megapixel.');
    }
    await exec('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', source, '-f', 'null', '-'], { timeout: 30000 });
    return { ...format, bytes };
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('Không đọc được tệp media. Kiểm tra định dạng và nội dung.');
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}


export async function withAssetWrite(directory, action) {
  const lock = path.join(directory, '.asset-write-lock');
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new InputError('Asset đang được cập nhật. Hãy thử lại.', 409);
    throw error;
  }
  try {
    return await action();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

export async function archiveRevision(directory, record) {
  if (!record || typeof record.revision !== 'string' || !/^[a-f0-9-]{36}$/.test(record.revision)) return;
  const base = path.join(directory, 'revisions');
  await mkdir(base, { recursive: true });
  await safeDirectory(directory, ['revisions']);
  const snapshot = { ...record };
  delete snapshot.revisionHistory;
  await writeAtomic(path.join(base, record.revision + '.json'), JSON.stringify(snapshot, null, 2) + '\n');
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
    const original = record.image.sha256 && /^[a-f0-9]{64}$/.test(record.image.sha256)
      ? path.join(await safeDirectory(directory, ['originals']), record.image.sha256 + '.' + format.extension) : path.join(directory, name);
    const bytes = await readRegular(original, MAX_MEDIA);
    return { bytes, name, contentType: format.contentType, sha256: hash(bytes) };
  }

  async function describe(directory, relative, record, verify = false) {
    if (!record.image) return { ...record, path: relative, image: null };
    let image;
    try {
      if (verify || !record.image.sha256) image = await imageAt(directory, record);
      else {
        const original = path.join(await safeDirectory(directory, ['originals']), record.image.sha256 + '.' + record.image.extension);
        const info = await lstat(original);
        if (info.isFile()) image = { sha256: record.image.sha256 };
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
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

  function nextRevision(record, change) {
    return {
      ...record,
      ...change,
      revision: randomUUID(),
      updatedAt: new Date().toISOString(),
      revisionHistory: [...(record.revisionHistory ?? []), {
        revision: record.revision, updatedAt: record.updatedAt, name: record.name,
        promptSha256: hash(record.prompt), mediaSha256: record.image?.sha256 ?? null, review: record.review ?? null,
      }],
    };
  }

  function assertRevision(record, revision) {
    if (revision !== record.revision) throw new InputError('Asset đã được cập nhật. Hãy tải lại danh sách.', 409);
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

    async create({ folder, id, ...details }) {
      const segments = parts(folder, true);
      if (!slug.test(id ?? '')) throw new InputError('ID asset không hợp lệ.');
      const relative = [...segments, id].join('/');
      parts(relative);
      const parent = await safeDirectory(root, segments);
      if (await loadRecord(parent)) throw new InputError('Chọn thư mục bên ngoài asset.');
      return this.save(relative, null, path.join(parent, id), details);
    },

    async update(relative, { revision, ...details }) {
      const directory = await safeDirectory(root, parts(relative));
      return withAssetWrite(directory, async () => {
        const { record } = await locate(relative);
        assertRevision(record, revision);
        return this.save(relative, record, directory, details);
      });
    },

    async save(relative, previous, directory, { name, prompt: submittedPrompt, file, actualProvider, provenance, inputVersions }) {
      editableText(name, 'Tên asset', 200);
      // Multipart forms use CRLF while textarea values use LF. Keep the saved
      // bytes for an unchanged prompt so an upload keeps its copied input hash.
      const normalizedPrompt = typeof submittedPrompt === 'string' ? submittedPrompt.replace(/\r\n?/g, '\n') : submittedPrompt;
      const prompt = typeof previous?.prompt === 'string' && previous.prompt.replace(/\r\n?/g, '\n') === normalizedPrompt
        ? previous.prompt : normalizedPrompt;
      editableText(prompt, 'Prompt', 25000);
      if (provenance) editableText(provenance, 'Nguồn và mã tác vụ', 2000);
      const provider = actualProvider == null || actualProvider === '' ? null :
        editableText(actualProvider, 'Nhà cung cấp thực tế', 120).trim();
      const media = file ? await inspectMedia(file) : null;
      if (media && previous?.meta?.mediaType === 'image' && media.contentType !== 'image/png') {
        throw new InputError('Dùng PNG cho asset hình ảnh trong catalog.');
      }
      if (media && ['audio', 'music'].includes(previous?.meta?.mediaType) && !media.contentType.startsWith('audio/')) {
        throw new InputError('Asset này cần tệp âm thanh.');
      }
      if (media && previous?.meta?.mediaType === 'video' && !media.contentType.startsWith('video/')) {
        throw new InputError('Asset này cần tệp video.');
      }
      if (!previous) await mkdir(directory);
      let image = previous?.image ?? null;
      const uploads = [...(previous?.uploads ?? [])];
      if (media) {
        const digest = hash(media.bytes);
        const originals = path.join(directory, 'originals');
        await mkdir(originals, { recursive: true });
        await safeDirectory(directory, ['originals']);
        if (image && !image.sha256) {
          try {
            const old = await imageAt(directory, previous);
            await writeAtomic(path.join(originals, old.sha256 + '.' + image.extension), old.bytes);
            uploads.push({ sha256: old.sha256, file: 'originals/' + old.sha256 + '.' + image.extension, at: previous.updatedAt });
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
        }
        const original = digest + '.' + media.extension;
        await writeAtomic(path.join(originals, original), media.bytes);
        await writeAtomic(path.join(directory, 'image.' + media.extension), media.bytes);
        image = { extension: media.extension, sha256: digest };
        uploads.push({ sha256: digest, file: 'originals/' + original, originalName: path.basename(file.name).slice(0, 255),
          provider: provider ?? previous?.meta?.provider ?? null, provenance: provenance || null,
          promptSha256: hash(prompt), catalogPromptSha256: previous?.meta?.requirementIds ? hash(previous.baselinePrompt ?? previous.prompt) : null,
          inputVersions: inputVersions ?? null, references: previous?.meta?.references?.map(ref => ref.path) ?? [],
          at: new Date().toISOString() });
      }
      const changes = { name, prompt, image, uploads };
      if (previous?.meta?.requirementIds && (previous.baselinePrompt || previous.prompt !== prompt)) {
        changes.baselinePrompt = previous.baselinePrompt ?? previous.prompt;
      }
      if (media || previous?.prompt !== prompt) changes.review = { status: 'pending' };
      const record = previous ? nextRevision(previous, changes) :
        { ...changes, revision: randomUUID(), updatedAt: new Date().toISOString(), sync: null, ownerComments: [], revisionHistory: [] };
      await archiveRevision(directory, previous);
      await saveRecord(directory, record);
      return { asset: await describe(directory, relative, record) };
    },

    async review(relative, { status, note, revision, inputVersions }) {
      if (!['pending', 'approved', 'rejected'].includes(status)) throw new InputError('Trạng thái duyệt không hợp lệ.');
      if (note) editableText(note, 'Ghi chú duyệt', 2000);
      const directory = await safeDirectory(root, parts(relative));
      return withAssetWrite(directory, async () => {
        const { record } = await locate(relative);
        assertRevision(record, revision);
        const media = await imageAt(directory, record);
        if (status === 'approved' && !media) throw new InputError('Tải tệp lên trước khi phê duyệt.');
        const updated = nextRevision(record, { review: { status, note: note || null, at: new Date().toISOString(),
          sha256: media?.sha256 ?? null, promptSha256: hash(record.prompt),
          catalogPromptSha256: record.meta?.requirementIds ? hash(record.baselinePrompt ?? record.prompt) : null,
          inputVersions: inputVersions ?? null } });
        await archiveRevision(directory, record);
        await saveRecord(directory, updated);
        return { asset: await describe(directory, relative, updated, true) };
      });
    },

    async retry(relative) {
      const directory = await safeDirectory(root, parts(relative));
      return withAssetWrite(directory, async () => sync(directory, relative, (await locate(relative)).record));
    },

    async comment(relative, text, revision) {
      editableText(text, 'Nhận xét', 2000);
      const directory = await safeDirectory(root, parts(relative));
      return withAssetWrite(directory, async () => {
        const { record } = await locate(relative);
        assertRevision(record, revision);
        const updated = nextRevision(record, { ownerComments: [...(record.ownerComments ?? []), {
          id: randomUUID(), text, at: new Date().toISOString(),
        }] });
        await archiveRevision(directory, record);
        await saveRecord(directory, updated);
        return { asset: await describe(directory, relative, updated) };
      });
    },

    async revision(relative, revision) {
      if (!/^[a-f0-9-]{36}$/.test(revision ?? '')) throw new InputError('Phiên bản không hợp lệ.', 404);
      const { directory, record } = await locate(relative);
      if (!record.revisionHistory?.some(entry => entry.revision === revision)) throw new InputError('Không tìm thấy phiên bản.', 404);
      return readRegular(path.join(await safeDirectory(directory, ['revisions']), revision + '.json'), 256 * 1024);
    },

    async image(relative) {
      const { directory, record } = await locate(relative);
      const image = await imageAt(directory, record);
      if (!image) throw new InputError('Asset chưa có ảnh.', 404);
      return image;
    },
  };
}
