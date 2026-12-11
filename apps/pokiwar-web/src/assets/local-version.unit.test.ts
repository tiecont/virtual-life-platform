import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { localAssetVersion } from './local-version'

it('keeps the immutable Publish version for the same files and versions filtered or edited local bundles', () => {
  const head = { path: 'parts/head.png', sha256: 'a'.repeat(64) }
  const body = { path: 'parts/body.png', sha256: 'b'.repeat(64) }
  const digest = createHash('sha256').update(`${body.path}:${body.sha256}\n${head.path}:${head.sha256}`).digest('hex')
  const version = 'v1.2.3-' + digest.slice(0, 8)
  const published = { version, content_sha256: digest }
  expect(localAssetVersion([head, body], published)).toEqual({ digest, version })
  const filtered = localAssetVersion([body], published)
  expect(filtered.version).toBe('v0.1.0-' + filtered.digest.slice(0, 8))
  expect(filtered.digest).not.toBe(digest)
})
