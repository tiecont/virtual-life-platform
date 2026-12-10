#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import packer from 'free-tex-packer-core';
import { encodeWebp } from './images.mjs';

const compareNames = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export async function packPixiAtlas({ sources, outputStem }) {
  const textureName = path.basename(outputStem);
  const names = sources.map((source) => path.basename(source));
  // The Pixi exporter interpolates file names into JSON strings verbatim.
  if (![textureName, ...names].every((name) => /^[\w.-]+$/.test(name))) {
    throw new Error('Atlas and frame names may contain letters, numbers, underscores, hyphens and dots');
  }
  if (!sources.length || new Set(names).size !== sources.length) {
    throw new Error('Provide one or more images with unique file names');
  }
  const inputs = await Promise.all(sources.map(async (source, i) => ({ path: names[i], contents: await readFile(source) })));
  const packed = await packer.packAsync(inputs, {
    textureName, exporter: 'Pixi', textureFormat: 'png', padding: 2, extrude: 1,
    allowRotation: false, allowTrim: false, detectIdentical: false,
  });
  const textures = new Map(packed.map(({ name, buffer }) => [name, buffer]));
  const pages = packed.filter(({ name }) => name.endsWith('.json')).map(({ buffer }) => JSON.parse(buffer));
  pages.sort((a, b) => compareNames(Object.keys(a.frames).sort()[0], Object.keys(b.frames).sort()[0]));
  const pageNames = pages.map((_, i) => i === 0 ? textureName : textureName + '-' + i);
  const outputDir = path.dirname(outputStem);
  const output = await Promise.all(pages.map(async (page, i) => {
    const png = textures.get(page.meta.image);
    const webp = await encodeWebp(png);
    const name = pageNames[i];
    const related = pageNames.filter((_, j) => j !== i);
    const metadata = (format, suffix) => JSON.stringify({
      ...page,
      meta: {
        ...page.meta,
        image: name + '.' + format,
        ...(related.length ? { related_multi_packs: related.map((item) => item + suffix) } : {}),
      },
    }, null, 2) + '\n';
    return [
      [name + '.png', png], [name + '.webp', webp],
      [name + '.json', metadata('png', '.json')],
      [name + '.webp.json', metadata('webp', '.webp.json')],
    ];
  }));
  await mkdir(outputDir, { recursive: true });
  const files = output.flat();
  await Promise.all(files.map(([name, content]) => writeFile(path.join(outputDir, name), content)));
  return files.map(([name]) => path.join(outputDir, name));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    options: { out: { type: 'string' } },
    allowPositionals: true,
  });
  if (!values.out || !positionals.length) {
    console.error('Usage: node tools/asset-pipeline/pack-atlas.mjs --out <atlas-stem> <image> [<image> ...]');
    process.exit(2);
  }
  const files = await packPixiAtlas({ sources: positionals, outputStem: values.out });
  console.log(JSON.stringify(files, null, 2));
}
