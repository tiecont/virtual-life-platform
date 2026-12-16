import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { findRepoRoot } from './local-studio';

const assetId = z.string().regex(/^(?:\d{4}-form-[123]|web-[a-z0-9-]+)$/);
const originalImage = z.object({
  asset: assetId,
  audit_id: z.string(),
  action: z.enum(['keep', 'remake']),
  remake_note: z.string(),
  caption: z.string().optional(),
});
const originalForm = z.object({
  stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  images: z.array(originalImage).min(1),
});
const originalLibrary = z.object({
  type: z.literal('pet-studio-original-catalog'),
  schema_version: z.literal(1),
  stats: z.object({
    pet_count: z.number(),
    image_count: z.number(),
    duplicate_images: z.number(),
    stages: z.record(z.string(), z.number()),
  }),
  rank_labels: z.record(z.string(), z.string()),
  pets: z.array(z.object({
    pet_id: z.string(),
    name: z.string(),
    element: z.string(),
    rank: z.string(),
    forms: z.tuple([originalForm.nullable(), originalForm.nullable(), originalForm.nullable()]),
    aliases: z.array(z.string()),
    series: z.string().optional(),
    unassigned: z.array(originalImage).default([]),
  })),
});

export type OriginalPetLibrary = z.infer<typeof originalLibrary>;
export type OriginalPetImage = z.infer<typeof originalImage>;

let cache: { file: string; modified: number; catalog: OriginalPetLibrary; assets: Set<string> } | undefined;

function studioDirectory() {
  return path.join(findRepoRoot(), 'artifacts', 'pokiwar-production', 'library', 'original');
}

async function loadOriginals() {
  const file = path.join(studioDirectory(), 'catalog.json');
  const { mtimeMs } = await stat(file);
  if (cache?.file === file && cache.modified === mtimeMs) return cache;
  const catalog = originalLibrary.parse(JSON.parse(await readFile(file, 'utf8')));
  const assets = new Set<string>();
  function register(asset: string, stage?: number) {
    if ((!asset.startsWith('web-') && (!stage || !asset.endsWith(`-form-${stage}`))) || assets.has(asset)) {
      throw new Error(`Invalid or duplicate Original asset ${asset}`);
    }
    assets.add(asset);
  }
  for (const pet of catalog.pets) {
    pet.forms.forEach((form, slot) => {
      if (!form) return;
      if (form.stage !== slot + 1) throw new Error(`Invalid Original form for ${pet.pet_id}`);
      for (const image of form.images) register(image.asset, form.stage);
    });
    for (const image of pet.unassigned) register(image.asset);
  }
  cache = { file, modified: mtimeMs, catalog, assets };
  return cache;
}

export async function readOriginalLibrary() {
  return (await loadOriginals()).catalog;
}

export async function readOriginalImage(file: string) {
  const match = /^(\d{4}-form-[123]|web-[a-z0-9-]+)\.(webp|png)$/.exec(file);
  if (!match || !(await loadOriginals()).assets.has(match[1])) return null;
  const preview = match[2] === 'webp';
  if (match[1].startsWith('web-') && !preview) return null;
  return {
    bytes: await readFile(path.join(studioDirectory(), 'assets', file)),
    mime: preview ? 'image/webp' : 'image/png',
  };
}
