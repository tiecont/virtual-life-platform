import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function hashRegularFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function unityDataDigest(directory) {
  const rows = [];
  async function visit(path, prefix) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      const key = prefix + entry.name;
      if (entry.isDirectory()) await visit(child, key + '/');
      else if (entry.isFile()) rows.push(key + '\t' + await hashRegularFile(child) + '\n');
      else throw Error('Expected regular Unity player data at ' + key);
    }
  }
  await visit(directory, '');
  if (rows.length === 0) throw Error('Empty Unity player data.');
  return createHash('sha256').update(rows.sort().join('')).digest('hex');
}
