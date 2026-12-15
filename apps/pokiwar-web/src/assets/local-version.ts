import { createHash } from 'node:crypto'

/** Version the files actually advertised by the local bridge. A dry-run manifest
 * may include placeholders or describe a previous local build. */
export function localAssetVersion(
  files: readonly { path: string; sha256: string }[],
  published: { version?: unknown; content_sha256?: unknown } | null,
) {
  const content = [...files].sort((a, b) => a.path.localeCompare(b.path))
    .map((file) => file.path + ':' + file.sha256).join('\n')
  const digest = createHash('sha256').update(content).digest('hex')
  const suffix = digest.slice(0, 8)
  const version = published?.version
  if (published?.content_sha256 === digest && typeof version === 'string' &&
    /^v\d+\.\d+\.\d+-[a-f0-9]{8}$/.test(version) && version.endsWith('-' + suffix)) {
    return { digest, version }
  }
  return { digest, version: `v0.1.0-${suffix}` }
}
