import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { InputError, MAX_MEDIA, writeAtomic } from './library.mjs';

const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function fileDigest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
const sha256Pattern = /^[a-f0-9]{64}$/;

export function parseInputVersions(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new InputError('Phiên bản tham chiếu không hợp lệ.'); }
  if (!parsed || !sha256Pattern.test(parsed.promptSha256) || !sha256Pattern.test(parsed.catalogPromptSha256) ||
      !Array.isArray(parsed.references) || parsed.references.length > 32 ||
      parsed.references.some(ref => !ref || typeof ref.path !== 'string' || ref.path.length > 500 ||
        (ref.assetId !== null && typeof ref.assetId !== 'string') || !sha256Pattern.test(ref.sha256))) {
    throw new InputError('Phiên bản tham chiếu không hợp lệ.');
  }
  return { promptSha256: parsed.promptSha256, catalogPromptSha256: parsed.catalogPromptSha256,
    references: parsed.references.map(({ assetId, path: referencePath, sha256 }) => ({ assetId, path: referencePath, sha256 })) };
}

function sameInputs(expected, received) {
  return Boolean(expected && received && expected.promptSha256 === received.promptSha256 &&
    expected.catalogPromptSha256 === received.catalogPromptSha256 && expected.references.length === received.references?.length &&
    expected.references.every((ref, i) => {
      const candidate = received.references[i];
      return ref.assetId === candidate.assetId && ref.path === candidate.path && ref.sha256 === candidate.sha256;
    }));
}

function galleryHolds(orderedJobs) {
  const held = new Set();
  for (const job of orderedJobs) {
    if (job.status === 'blocked-missing-gallery-identity' || job.dependsOn.some(id => held.has(id))) held.add(job.id);
  }
  return held;
}

export function createCatalog({ root, coveragePath, referenceRoots, readGenerated }) {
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

  async function inspect(reference) {
    try {
      const { absolute } = await resolve(reference);
      return await fileDigest(absolute);
    } catch (error) {
      if (error.status !== 404 && error.code !== 'ENOENT') throw error;
      return null;
    }
  }

  async function reuseState(asset, state, readHash = inspect) {
    const sha256 = await readHash(asset.path);
    const exactSource = sha256 && (!asset.sha256 || asset.sha256 === sha256);
    const previous = state?.review;
    const sameSource = exactSource && state?.path === asset.path && previous?.sha256 === sha256;
    const review = sameSource ? previous : {
      status: !previous && asset.status === 'approved-reuse' && exactSource && asset.sha256 ? 'approved' : 'pending',
      ...(exactSource && asset.sha256 ? { sha256: asset.sha256 } : {}),
    };
    return {
      ...asset, referencePath: asset.path, path: asset.id, available: Boolean(sha256), review,
      sourceSha256: sha256,
      sourceChanged: Boolean(sha256 && (asset.sha256 && !exactSource || previous?.sha256 && !sameSource)),
      ownerComments: state?.ownerComments ?? [], revisionHistory: state?.revisionHistory ?? [],
      revision: state?.revision ?? '',
    };
  }

  return {
    async list(local) {
      const catalog = await coverage();
      if (!catalog) return local;
      const state = await decisions();
      const hashes = new Map();
      const readHash = reference => {
        if (!hashes.has(reference)) hashes.set(reference, inspect(reference));
        return hashes.get(reference);
      };
      const reuse = await Promise.all(catalog.reuse.map(asset => reuseState(asset, state[asset.id], readHash)));
      const reuseById = new Map(reuse.map(asset => [asset.id, asset]));
      const entries = new Map(local.assets.map(asset => [asset.path, asset]));
      const queue = new Map();
      const approvedSources = new Map(reuse.filter(asset => asset.status !== 'historical-reference' && asset.available && asset.review.status === 'approved')
        .map(asset => [asset.id, { path: asset.referencePath, sha256: asset.review.sha256 }]));
      const orderedJobs = [...catalog.assets].sort((a, b) => a.order - b.order);
      const missingIdentities = galleryHolds(orderedJobs);
      for (const job of orderedJobs) {
        const asset = entries.get(job.id);
        if (!asset) continue;
        const candidate = reuseById.get(job.reuseCandidate);
        const approvedCandidate = approvedSources.has(job.reuseCandidate);
        const prerequisites = job.dependsOn.filter(id => !approvedSources.has(id));
        const isHeld = /^(paused|blocked)-/.test(job.status);
        const inputs = [];
        const missingReferences = [];
        const references = job.references ?? [];
        const hasInputs = references.length > 0 || job.dependsOn.length > 0;
        const hasMedia = Boolean(asset.image?.sha256);
        // Held jobs can still display stale provenance when an earlier upload exists.
        if (!prerequisites.length && (!isHeld || hasMedia)) {
          for (const ref of references) {
            const approved = approvedSources.get(ref.assetId);
            const referencePath = approved?.path ?? ref.path;
            const sha256 = approved?.sha256 ?? await readHash(referencePath);
            if (sha256 && (!ref.sha256 || ref.sha256 === sha256)) inputs.push({ assetId: ref.assetId ?? null, path: referencePath, sha256 });
            else missingReferences.push(referencePath);
          }
          for (const id of job.dependsOn) {
            if (!inputs.some(ref => ref.assetId === id)) inputs.push({ assetId: id, ...approvedSources.get(id) });
          }
        }
        const previewReferences = asset.meta?.saberManual ? await Promise.all(references.map(async ref => {
          if (ref.assetId) {
            const dependency = entries.get(ref.assetId) ?? queue.get(ref.assetId);
            return dependency?.image?.sha256 ? {...ref, sha256: dependency.image.sha256, candidate: !approvedSources.has(ref.assetId)} : ref;
          }
          const actual = await readHash(ref.path);
          return {...ref, unavailable: !actual || Boolean(ref.sha256 && ref.sha256 !== actual)};
        })) : undefined;
        const inputVersions = !prerequisites.length && !missingReferences.length && (!isHeld || hasMedia) ? {
          promptSha256: digest(asset.prompt), catalogPromptSha256: digest(asset.baselinePrompt ?? asset.prompt), references: inputs,
        } : null;
        const upload = asset.uploads?.findLast(entry => entry.sha256 === asset.image?.sha256);
        const outdated = hasMedia && (hasInputs || upload?.inputVersions) &&
          (!sameInputs(inputVersions, upload?.inputVersions) ||
            asset.review?.status === 'approved' && !sameInputs(inputVersions, asset.review.inputVersions));
        const approved = hasMedia && asset.review?.status === 'approved' && asset.image.sha256 === asset.review.sha256 &&
          (!asset.review.catalogPromptSha256 || asset.review.catalogPromptSha256 === digest(asset.baselinePrompt ?? asset.prompt));
        let productionState = 'ready';
        if (isHeld) productionState = job.status;
        else if (approvedCandidate) {
          productionState = 'reused';
          approvedSources.set(job.id, approvedSources.get(candidate.id));
        } else if (outdated) productionState = 'stale-dependency';
        else if (prerequisites.length || missingReferences.length) productionState = 'blocked-dependency';
        else if (job.status === 'reuse-only') productionState = candidate?.available && candidate.review.status === 'pending' ? 'reuse-review' : 'blocked-owner-decision';
        else if (approved) {
          const source = await readGenerated?.(job.id).catch(error => {
            if (error.status !== 404 && error.code !== 'ENOENT') throw error;
            return null;
          });
          if (readGenerated && source?.sha256 !== asset.review.sha256) productionState = 'stale-dependency';
          else {
            productionState = 'approved';
            approvedSources.set(job.id, { path: asset.image.path, sha256: asset.review.sha256 });
          }
        } else if (hasMedia) productionState = asset.review?.status === 'rejected' ? 'revision-requested' : 'awaiting-review';
        else if (candidate?.available && candidate.review.status === 'pending') productionState = 'reuse-review';
        else if (job.status === 'optional-enhancement') productionState = job.status;
        queue.set(job.id, { ...asset, kind: job.kind, order: job.order, prerequisites, missingReferences, productionState,
          missingGalleryIdentity: missingIdentities.has(job.id),
          inputVersions, previewReferences, hasInputs, staleInputs: Boolean(outdated), reuseCandidate: job.reuseCandidate ?? null });
        entries.delete(job.id);
      }
      const extras = [...entries.values()].map(asset => asset.meta?.requirementIds ? { ...asset, productionState: 'retired' } : asset);
      return { ...local, assets: [...queue.values(), ...extras], reuse,
        counts: catalog.counts, requirements: catalog.requirements, kitBindings: catalog.kitBindings, productionOrder: catalog.productionOrder,
        combatPresentation: catalog.combatPresentation, saberManual: catalog.saberManual, exclusions: catalog.exclusions, sources: catalog.sources };
    },

    approvalInputs(asset) {
      if (asset?.kind === 'reuse-task' || /^(blocked|paused)-/.test(asset?.productionState ?? '')) {
        throw new InputError('Asset đang chờ điều kiện sản xuất.', 409);
      }
      const current = asset?.inputVersions;
      const upload = asset?.uploads?.findLast(entry => entry.sha256 === asset.image?.sha256);
      if ((asset?.hasInputs || upload?.inputVersions) && !sameInputs(current, upload?.inputVersions)) {
        throw new InputError('Nguồn tham chiếu đã đổi hoặc chưa được ghi nhận khi sao chép prompt.', 409);
      }
      return current ?? null;
    },

    async identityOnHold(id) {
      const catalog = await coverage();
      return Boolean(catalog && galleryHolds([...catalog.assets].sort((a, b) => a.order - b.order)).has(id));
    },

    async reference(reference) {
      const catalog = await coverage();
      const entries = catalog && [
        ...catalog.reuse.filter(asset => asset.path === reference),
        ...catalog.assets.flatMap(asset => asset.references.filter(input => input.path === reference && !input.path.startsWith('assets/creative/'))),
      ];
      if (!entries?.length) {
        throw new InputError('Tệp tham chiếu không có trong catalog.', 404);
      }
      const { absolute } = await resolve(reference);
      return { absolute, expectedHashes: entries.map(entry => entry.sha256).filter(Boolean) };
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
        if (asset.status === 'historical-reference') throw new InputError('Tệp lịch sử chỉ dùng để tham chiếu.', 409);
        const { absolute, info } = await resolve(asset.path);
        const sha256 = await fileDigest(absolute);
        if (asset.sha256 && asset.sha256 !== sha256) throw new InputError('SHA-256 của nguồn khác catalog.', 409);
        Object.assign(update, { path: asset.path, size: info.size, mtimeMs: info.mtimeMs, review: { status, note, at, sha256 } });
      }
      records[id] = update;
      await writeAtomic(statePath, JSON.stringify(records, null, 2) + '\n');
      return { asset: await reuseState(asset, update) };
    },
  };
}
