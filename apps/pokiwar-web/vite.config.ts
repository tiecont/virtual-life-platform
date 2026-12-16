import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { localAssetVersion } from './src/assets/local-version.ts'

const pokiwarServerTarget = process.env.POKIWAR_SERVER_URL ?? 'http://127.0.0.1:4400'
const platformApiTarget = process.env.PLATFORM_API_URL ?? 'http://127.0.0.1:4300'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const runtimeRoot = path.join(repoRoot, 'assets', 'runtime')
const creativeRoot = path.join(repoRoot, 'assets', 'creative')
const intakeRoot = path.join(repoRoot, 'assets', 'intake')

const MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
}

async function readJsonIfExists(filePath: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

async function isRealRuntimeFile(filePath: string): Promise<boolean> {
  try {
    const handle = await fs.open(filePath, 'r')
    try {
      const buf = Buffer.alloc(32)
      const { bytesRead } = await handle.read(buf, 0, 32, 0)
      if (bytesRead === 0) return false
      return !buf.subarray(0, bytesRead).toString('utf8').startsWith('POKIWAR_RUNTIME_PLACEHOLDER:')
    } finally {
      await handle.close()
    }
  } catch {
    return false
  }
}

async function walkFiles(dir: string, prefix = ''): Promise<string[]> {
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const out: string[] = []
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full, rel)))
    } else if (entry.isFile()) {
      out.push(rel)
    }
  }
  return out
}

async function scanLocalRuntimeAssets() {
  const records: unknown[] = []
  let typeDirs
  try {
    typeDirs = await fs.readdir(runtimeRoot, { withFileTypes: true })
  } catch {
    return records
  }

  for (const typeDir of typeDirs) {
    if (!typeDir.isDirectory()) continue
    const assetType = typeDir.name
    if (!['pet', 'vfx', 'audio', 'arena', 'board', 'ui', 'item'].includes(assetType)) continue

    let keyDirs
    try {
      keyDirs = await fs.readdir(path.join(runtimeRoot, assetType), { withFileTypes: true })
    } catch {
      continue
    }

    for (const keyDir of keyDirs) {
      if (!keyDir.isDirectory()) continue
      const assetKey = keyDir.name
      const bundleDir = path.join(runtimeRoot, assetType, assetKey)

      const existingManifest = await readJsonIfExists(path.join(bundleDir, 'manifest.json'))
      const runtimeMeta = await readJsonIfExists(path.join(bundleDir, 'runtime_meta.json'))
      const blueprint =
        assetType === 'pet'
          ? await readJsonIfExists(path.join(intakeRoot, 'pet', assetKey, 'blueprint.json'))
          : null

      const allRelFiles = await walkFiles(bundleDir)
      const mediaFiles: Array<{
        path: string
        sha256: string
        size_bytes: number
        mime_type: string
      }> = []
      const localUrls: Record<string, string> = {}

      for (const rel of allRelFiles) {
        if (rel === 'manifest.json' || rel === 'qa_report.json') continue
        const full = path.join(bundleDir, rel)
        if (!(await isRealRuntimeFile(full))) continue
        const bytes = await fs.readFile(full)
        const ext = path.extname(rel).toLowerCase()
        mediaFiles.push({
          path: rel,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          size_bytes: bytes.byteLength,
          mime_type: MIME_BY_EXT[ext] ?? 'application/octet-stream',
        })
        localUrls[rel] = `/__pokiwar_assets/runtime/${assetType}/${assetKey}/${rel}`
      }

      if (mediaFiles.length === 0) continue

      const { digest, version } = localAssetVersion(mediaFiles, existingManifest)
      const contentSha256 = digest
      const manifestVersion =
        existingManifest?.manifest_version === '3.2.0' || existingManifest?.manifest_version === '3.3.0'
          ? existingManifest.manifest_version
          : '3.3.0'
      const r2Prefix = `bundles/${assetType}/${assetKey}/${version}/`
      const nowIso = new Date().toISOString()

      const manifest = {
        manifest_version: manifestVersion,
        asset_type: assetType,
        asset_key: assetKey,
        display_name:
          (typeof runtimeMeta?.name === 'string' && runtimeMeta.name) ||
          (typeof existingManifest?.display_name === 'string' && existingManifest.display_name) ||
          assetKey,
        version,
        content_sha256: contentSha256,
        r2_prefix: r2Prefix,
        files: mediaFiles.map((f) => ({
          ...f,
          r2_key: `${r2Prefix}${f.path}`,
        })),
        required_capabilities: (existingManifest?.required_capabilities as Record<string, unknown>) ?? {
          min_engine_schema: '3.2.0',
          board_ops: [],
          motion_presets: ['grounded_agile'],
          statuses: [],
        },
        asset_dependencies: Array.isArray(existingManifest?.asset_dependencies)
          ? existingManifest.asset_dependencies
          : [],
        qa_report: (existingManifest?.qa_report as Record<string, unknown>) ?? {
          validated: true,
          ...(assetType === 'pet' ? { sim_matches: 20, sim_crashes: 0 } : {}),
          checked_at: nowIso,
        },
        payload: {
          ...(typeof existingManifest?.payload === 'object' && existingManifest.payload
            ? (existingManifest.payload as Record<string, unknown>)
            : {}),
          ...(runtimeMeta ? { runtime_meta: runtimeMeta } : {}),
          ...(blueprint ? { blueprint } : {}),
          local_urls: localUrls,
        },
        published_at:
          typeof existingManifest?.published_at === 'string' ? existingManifest.published_at : nowIso,
        published_by: 'pet-studio-local',
      }

      records.push({
        asset_type: assetType,
        asset_key: assetKey,
        status: 'released',
        active_version: version,
        active_r2_prefix: r2Prefix,
        active_manifest: manifest,
      })
    }
  }
  return records
}

async function scanCreativeAssets() {
  const pets: Record<string, { spriteUrl?: string; portraitUrl?: string }> = {}
  const arenas: Record<string, string> = {}
  const cards: Record<string, string> = {}

  const checkImage = async (rel: string): Promise<string | undefined> => {
    const full = path.join(creativeRoot, rel)
    try {
      const st = await fs.stat(full)
      return st.isFile() && st.size > 0 ? `/__pokiwar_assets/creative/${rel}` : undefined
    } catch {
      return undefined
    }
  }

  // Known map backdrops under assets/creative/maps/<slug>/image.(png|webp)
  try {
    const mapDirs = await fs.readdir(path.join(creativeRoot, 'maps'), { withFileTypes: true })
    for (const dir of mapDirs) {
      if (!dir.isDirectory()) continue
      const url =
        (await checkImage(`maps/${dir.name}/image.webp`)) ??
        (await checkImage(`maps/${dir.name}/image.png`))
      if (!url) continue
      const normalized = dir.name.replace(/-battle-backdrop$/, '').toLowerCase()
      arenas[normalized] = url
      if (normalized === 'cinder-terraces' || !arenas.default) {
        arenas.default = url
      }
    }
  } catch {
    // No local creative maps on disk.
  }

  return { pets, arenas, cards }
}

async function fetchCatalogFromOrigin(baseUrl: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 700)
  try {
    const res = await fetch(`${baseUrl}/api/catalog/manifest`, {
      signal: controller.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { catalog_version?: number; assets?: unknown[] }
    if (!Array.isArray(data.assets)) return null
    return {
      catalog_version: typeof data.catalog_version === 'number' ? data.catalog_version : 0,
      assets: data.assets,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchLiveCatalogSafely() {
  const primary = await fetchCatalogFromOrigin(platformApiTarget)
  if (primary && (primary.assets.length > 0 || primary.catalog_version > 0)) {
    return primary
  }
  const fallback = await fetchCatalogFromOrigin(pokiwarServerTarget)
  if (fallback) {
    return fallback
  }
  return primary ?? { catalog_version: 0, assets: [] }
}

function pokiwarLocalAssetsPlugin(): Plugin {
  return {
    name: 'pokiwar-local-assets',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url ?? '').split('?')[0]
        if (!urlPath.startsWith('/__pokiwar_assets/')) {
          return next()
        }

        if (urlPath === '/__pokiwar_assets/manifest.json') {
          const [live, localRuntime, creative] = await Promise.all([
            fetchLiveCatalogSafely(),
            scanLocalRuntimeAssets(),
            scanCreativeAssets(),
          ])
          res.statusCode = 200
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(
            JSON.stringify({
              catalog_version: live.catalog_version,
              live_assets: live.assets,
              local_runtime_assets: localRuntime,
              creative_assets: creative,
            }),
          )
          return
        }

        let baseDir: string | null = null
        let relPath = ''
        if (urlPath.startsWith('/__pokiwar_assets/runtime/')) {
          baseDir = runtimeRoot
          relPath = urlPath.slice('/__pokiwar_assets/runtime/'.length)
        } else if (urlPath.startsWith('/__pokiwar_assets/creative/')) {
          baseDir = creativeRoot
          relPath = urlPath.slice('/__pokiwar_assets/creative/'.length)
        }
        if (!baseDir || !relPath) {
          res.statusCode = 404
          res.end('Not found')
          return
        }

        const resolved = path.resolve(baseDir, decodeURIComponent(relPath))
        if (!resolved.startsWith(baseDir + path.sep)) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }

        try {
          const bytes = await fs.readFile(resolved)
          const ext = path.extname(resolved).toLowerCase()
          res.statusCode = 200
          res.setHeader('content-type', MIME_BY_EXT[ext] ?? 'application/octet-stream')
          res.setHeader('cache-control', 'no-store')
          res.end(bytes)
        } catch {
          res.statusCode = 404
          res.end('Not found')
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [pokiwarLocalAssetsPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'pixi-core', test: /node_modules[\\/]pixi\.js/, priority: 40, maxSize: 320_000 },
            { name: 'pixi-sound', test: /node_modules[\\/]@pixi[\\/]sound/, priority: 30, maxSize: 320_000 },
            { name: 'pixi-filters', test: /node_modules[\\/]pixi-filters/, priority: 25, maxSize: 320_000 },
            { name: 'vendor', test: /node_modules/, priority: 10, maxSize: 320_000 },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@aetheria/pet-layer-rig': path.resolve(repoRoot, 'packages', 'pet-layer-rig', 'src', 'index.ts'),
      '@aetheria/asset-manifest-core': path.resolve(
        repoRoot,
        'packages',
        'asset-manifest-core',
        'src',
        'index.ts',
      ),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5179,
    allowedHosts: ['.ngrok-free.app'],
    fs: {
      allow: [repoRoot],
    },
    proxy: {
      '/api/pokiwar/health': {
        target: pokiwarServerTarget,
        changeOrigin: true,
        rewrite: () => '/health',
      },
      '/api/catalog': {
        target: pokiwarServerTarget,
        changeOrigin: true,
      },
      '/api/pokiwar': {
        target: pokiwarServerTarget,
        changeOrigin: true,
      },
      '/ws/pokiwar': {
        target: pokiwarServerTarget,
        ws: true,
        changeOrigin: true,
      },
    },
  },
  test: { include: ['src/**/*.unit.test.ts'] },
})
