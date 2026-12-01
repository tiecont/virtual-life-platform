import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { InputError, MAX_MEDIA, writeAtomic } from './library.mjs';

const readJson = async file => JSON.parse(await readFile(file, 'utf8'));

export function createCatalog({ root, coveragePath, referenceRoots }) {
  const statePath = path.join(root, '.reuse-review.json');
  const decisions = async () => readJson(statePath).catch(error => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const coverage = () => coveragePath ? readJson(coveragePath) : null;

  async function resolve(reference) {
    const entry = Object.entries(referenceRoots).find(([prefix]) => reference.startsWith(prefix));
    if (!entry) throw new InputError('Tệp tham chiếu không có trong thư mục được cấp quyền.', 404);
    const [prefix, directory] = entry;
    const base = await realpath(directory);
    const absolute = await realpath(path.join(base, reference.slice(prefix.length)));
    if (!absolute.startsWith(base + path.sep)) throw new InputError('Tệp tham chiếu nằm ngoài thư mục được cấp quyền.', 404);
    const info = await stat(absolute);
    if (!info.isFile() || info.size > MAX_MEDIA) throw new InputError('Tệp tham chiếu không hợp lệ.', 404);
    return { absolute, info };
  }

  async function reuseState(asset, state) {
    let source;
    try {
      source = await resolve(asset.path);
    } catch (error) {
      if (error.status !== 404 && error.code !== 'ENOENT') throw error;
    }
    const sameSource = source && state?.path === asset.path && source.info.size === state?.size && source.info.mtimeMs === state?.mtimeMs;
    const review = sameSource ? state.review : null;
    const available = Boolean(source);
    return {
      ...asset, referencePath: asset.path, path: asset.id, available, name: asset.name,
      review: review ?? { status: asset.status === 'approved-reuse' && available ? 'approved' : 'pending' },
      ownerComments: state?.ownerComments ?? [], revisionHistory: state?.revisionHistory ?? [],
      revision: state?.revision ?? '',
    };
  }

  return {
    async list(local) {
      const catalog = await coverage();
      if (!catalog) return local;
      const state = await decisions();
      const reuse = await Promise.all(catalog.reuse.map(asset => reuseState(asset, state[asset.id])));
      const reuseById = new Map(reuse.map(asset => [asset.id, asset]));
      const entries = new Map(local.assets.map(asset => [asset.path, asset]));
      const queue = new Map();
      for (const job of [...catalog.assets].sort((a, b) => a.order - b.order)) {
        const asset = entries.get(job.id);
        if (!asset) continue;
        const candidate = reuseById.get(job.reuseCandidate);
        const approvedCandidate = candidate?.available && candidate.review.status === 'approved';
        const approved = asset.image?.sha256 && asset.review?.status === 'approved' && asset.image.sha256 === asset.review.sha256;
        const prerequisites = job.dependsOn.filter(id => {
          const reused = reuseById.get(id);
          return reused ? !reused.available || reused.review.status !== 'approved' :
            !['approved', 'reused'].includes(queue.get(id)?.productionState);
        });
        let productionState = 'ready';
        if (approvedCandidate) productionState = 'reused';
        else if (/^(paused|blocked)-/.test(job.status)) productionState = job.status;
        else if (prerequisites.length) productionState = 'blocked-dependency';
        else if (approved) productionState = 'approved';
        else if (asset.image?.sha256) productionState = asset.review?.status === 'rejected' ? 'revision-requested' : 'awaiting-review';
        else if (candidate?.available && candidate.review.status === 'pending') productionState = 'reuse-review';
        else if (job.status === 'optional-enhancement') productionState = job.status;
        queue.set(job.id, { ...asset, kind: job.kind, order: job.order, prerequisites, productionState, reuseCandidate: job.reuseCandidate ?? null });
        entries.delete(job.id);
      }
      return { ...local, assets: [...queue.values(), ...entries.values()], reuse,
        counts: catalog.counts, requirements: catalog.requirements, kitBindings: catalog.kitBindings, productionOrder: catalog.productionOrder,
        exclusions: catalog.exclusions, sources: catalog.sources };
    },

    async reference(reference) {
      const catalog = await coverage();
      if (!catalog || !(catalog.reuse.some(asset => asset.path === reference) ||
        catalog.assets.some(asset => asset.references.some(input => input.path === reference && !input.path.startsWith('assets/creative/'))))) {
        throw new InputError('Tệp tham chiếu không có trong catalog.', 404);
      }
      return (await resolve(reference)).absolute;
    },

    async reviewReuse(id, { revision, status, note, comment }) {
      const catalog = await coverage();
      const asset = catalog?.reuse.find(entry => entry.id === id);
      if (!asset) throw new InputError('Không tìm thấy asset.', 404);
      const records = await decisions();
      const previous = records[id];
      if (revision !== (previous?.revision ?? '')) throw new InputError('Asset đã được cập nhật.', 409);
      if ((comment && comment.length > 2000) || (note && note.length > 2000) ||
          (!comment && !['pending', 'approved', 'rejected'].includes(status))) {
        throw new InputError('Trạng thái hoặc nhận xét không hợp lệ.');
      }
      const at = new Date().toISOString();
      const update = {
        ...previous, revision: randomUUID(), at,
        ownerComments: [...(previous?.ownerComments ?? []), ...(comment ? [{ text: comment, at }] : [])],
        revisionHistory: [...(previous?.revisionHistory ?? []), ...(previous ? [{ revision: previous.revision, updatedAt: previous.at, review: previous.review }] : [])],
      };
      if (!comment) {
        const { absolute, info } = await resolve(asset.path);
        const sha256 = createHash('sha256').update(await readFile(absolute)).digest('hex');
        if (asset.sha256 && asset.sha256 !== sha256) throw new InputError('SHA-256 của nguồn khác catalog.', 409);
        Object.assign(update, { path: asset.path, size: info.size, mtimeMs: info.mtimeMs, review: { status, note, at, sha256 } });
      }
      records[id] = update;
      await writeAtomic(statePath, JSON.stringify(records, null, 2) + '\n');
      return { asset: await reuseState(asset, update) };
    },
  };
}
