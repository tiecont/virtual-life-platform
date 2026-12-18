import {records,studio} from '../studio-config'
import {
  validateAssetManifest,
  type ActiveAssetRecord,
  type AssetManifestV32,
  type AssetType,
  type PokiwarAudioSlot,
} from '@aetheria/asset-manifest-core'

import { checkMotionSources, performanceError, type Performance, RIG_JSON_PATH, validatePetLayerRig, type PetLayerRig, type RigRole } from '@aetheria/pet-layer-rig'
import { CATALOG_PETS } from '../combat/catalog'
import type { Element, Gem } from '../combat/wire'
import type { DeliveryRuneMode, DeliverySignatureOverrides } from '../scene/delivery-fx/types'

export interface ResolvedLayerRig {
  bodySha256?: string
  rig: PetLayerRig
  urls: Partial<Record<RigRole, string>>
}

export type AssetSourceTier = 'manifest' | 'creative' | 'procedural'
export type AudioSlot = 'attack_normal' | 'hit_voice' | 'faint' | 'victory'

const AUDIO_EXTENSIONS = ['ogg', 'wav', 'mp3']
const SHARED_EFFECT_SLOTS = new Map<string, PokiwarAudioSlot>([
  ['swap', 'sfx_swap'], ['match', 'sfx_combo'], ['card', 'sfx_card'],
])

export interface VfxMetadata {
  delivery?: string
  board_style?: string
  primary_color?: string
  secondary_color?: string
  backdrop_tint?: string
  rune_mode?: DeliveryRuneMode
  projectile_count?: number
  ribbon_count?: number
  mote_count?: number
  primary_scale?: number
  impact_spin?: number
  dramatic_dim?: number
}

export interface ResolvedVfxAssets {
  source: 'manifest' | 'procedural'
  version?: string
  vfxKey: string
  primaryUrl?: string
  impactUrl?: string
  boardRuneUrl?: string
  metadata: VfxMetadata
}

export interface ResolvedPetAssets {
  atlasMotion?: Performance
  displayName?: string
  facing?: 'left' | 'right'
  skillArt?: string
  impactUrl?: string
  primaryUrl?: string
  runeUrl?: string
  delivery?: string
  vfxOverrides?: DeliverySignatureOverrides
  boardStyle?: string
  backdropTint?: number
  accent?: number
  secondaryAccent?: number
  source: AssetSourceTier
  version?: string
  spriteUrl?: string
  portraitUrl?: string
  backAuraUrl?: string
  backAuraBlendMode: 'add' | 'normal'
  nativeFacing: 'left' | 'right'
  motionRig?: string
  vfxProfile?: string
  skillVfx?: Record<string, string>
  audio: Partial<Record<AudioSlot, string>>
}

export interface ResolvedArenaAssets {
  source: AssetSourceTier
  version?: string
  backdropUrl?: string
}

export interface ResolvedCardAssets {
  source: AssetSourceTier
  version?: string
  iconUrl?: string
}

export interface CreativeAssetMap {
  reviewAudio?: Record<string, string>
  boardUrl?: string
  boardIcons?: Record<Gem, string>
  pets?: Record<string, { spriteUrl?: string; portraitUrl?: string; facing?: string; atlasHash?: string; atlasMotion?: Performance }>
  arenas?: Record<string, string>
  cards?: Record<string, string>
}

export interface DevBridgeManifestResponse {
  catalog_version?: number
  live_assets?: ActiveAssetRecord[]
  local_runtime_assets?: ActiveAssetRecord[]
  creative_assets?: CreativeAssetMap
}

export interface LiveCatalogManifestResponse {
  catalog_version?: number
  unchanged?: boolean
  assets?: ActiveAssetRecord[]
}

export interface AssetManifestResolverOptions {
  catalogManifestUrl?: string | null
  devManifestUrl?: string | null
  r2PublicBaseUrl?: string
  fetchImpl?: typeof fetch
  initialCreative?: CreativeAssetMap
}

export interface AssetSummary {
  catalogVersion: number
  realPetCount: number
  realArenaCount: number
  realCardCount: number
  sourceLabel: string
}

const DEFAULT_AUDIO_SLOTS: readonly AudioSlot[] = ['attack_normal', 'hit_voice', 'faint', 'victory']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function defaultCatalogManifestUrl(): string | null {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
  if (env?.VITE_CATALOG_MANIFEST_URL && env.VITE_CATALOG_MANIFEST_URL.trim().length > 0) {
    return env.VITE_CATALOG_MANIFEST_URL.trim()
  }
  return null
}

function defaultR2PublicBaseUrl(): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
  return (env?.VITE_R2_PUBLIC_URL ?? '').trim().replace(/\/+$/, '')
}

function withRevision(url: string, revision: number): string {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}v=${revision}`
}

function resolveFileUrl(
  manifest: AssetManifestV32,
  filePath: string,
  r2PublicBaseUrl: string,
  revision: number,
): string | undefined {
  const entry = manifest.files.find((f) => f.path === filePath)
  if (!entry) return undefined

  const localUrls = isRecord(manifest.payload?.local_urls) ? manifest.payload.local_urls : null
  const localUrl = localUrls?.[filePath]
  if (typeof localUrl === 'string' && localUrl.length > 0) {
    return withRevision(localUrl, revision)
  }

  if (r2PublicBaseUrl) {
    return withRevision(`${r2PublicBaseUrl}/${entry.r2_key}`, revision)
  }
  if (entry.r2_key.startsWith('bundles/')) {
    return withRevision(`/api/catalog/media/${entry.r2_key}`, revision)
  }
  return withRevision(`/${entry.r2_key}`, revision)
}

function pickManifestFile(manifest: AssetManifestV32, candidates: readonly string[]): string | undefined {
  for (const candidate of candidates) {
    if (manifest.files.some((f) => f.path === candidate)) {
      return candidate
    }
  }
  return undefined
}

function audioPath(manifest: AssetManifestV32, names: readonly string[]): string | undefined {
  return pickManifestFile(manifest, names.flatMap((name) => AUDIO_EXTENSIONS.map((ext) => name + '.' + ext)))
}

function usableManifestMediaUrl(url: string | undefined): url is string {
  if (!url) return false
  if (url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\')) return true
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

function resolveConfiguredMediaUrl(manifest: AssetManifestV32, file: string, base: string, revision: number) {
  const localUrls = isRecord(manifest.payload?.local_urls) ? manifest.payload.local_urls : {}
  const local = localUrls[file]
  if (!base && !(typeof local === 'string' && local.trim())) return
  const url = resolveFileUrl(manifest, file, base, revision)
  return usableManifestMediaUrl(url) ? url : undefined
}

function pickFirstImagePath(manifest: AssetManifestV32): string | undefined {
  return manifest.files.find((f) =>
    f.mime_type.startsWith('image/') || /\.(webp|png|jpe?g|svg)$/i.test(f.path),
  )?.path
}

function extractAliases(record: ActiveAssetRecord): string[] {
  const aliases = new Set<string>([record.asset_key.toLowerCase()])
  const payload = record.active_manifest.payload
  if (isRecord(payload)) {
    if (typeof payload.pet_id === 'string' && payload.pet_id.trim()) {
      aliases.add(payload.pet_id.trim().toLowerCase())
    }
    if (typeof payload.card_id === 'string' && payload.card_id.trim()) {
      aliases.add(payload.card_id.trim().toLowerCase())
    }
    if (typeof payload.arena_id === 'string' && payload.arena_id.trim()) {
      aliases.add(payload.arena_id.trim().toLowerCase())
    }
    if (isRecord(payload.runtime_meta) && typeof payload.runtime_meta.pet_id === 'string') {
      aliases.add(payload.runtime_meta.pet_id.trim().toLowerCase())
    }
    if (
      isRecord(payload.blueprint) &&
      isRecord(payload.blueprint.pet) &&
      typeof payload.blueprint.pet.id === 'string'
    ) {
      aliases.add(payload.blueprint.pet.id.trim().toLowerCase())
    }
  }
  return [...aliases]
}

function extractBlendMode(manifest: AssetManifestV32): 'add' | 'normal' {
  const payload = manifest.payload
  if (isRecord(payload)) {
    const bpBlend =
      isRecord(payload.blueprint) &&
      isRecord(payload.blueprint.rendering) &&
      isRecord(payload.blueprint.rendering.back_aura)
        ? payload.blueprint.rendering.back_aura.blend_mode
        : undefined
    const metaBlend =
      isRecord(payload.runtime_meta) && isRecord(payload.runtime_meta.back_aura)
        ? payload.runtime_meta.back_aura.blend_mode
        : undefined
    const mode = bpBlend ?? metaBlend
    if (mode === 'additive' || mode === 'add') return 'add'
  }
  return 'add'
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function extractPetMetadata(manifest?: AssetManifestV32): {
  nativeFacing: 'left' | 'right'
  motionRig?: string
  vfxProfile?: string
  skillVfx?: Record<string, string>
} {
  const payload = manifest?.payload
  if (!isRecord(payload)) {
    return { nativeFacing: 'right' }
  }
  const runtimeMeta = isRecord(payload.runtime_meta) ? payload.runtime_meta : undefined
  const blueprint = isRecord(payload.blueprint) ? payload.blueprint : undefined
  const bpRendering = isRecord(blueprint?.rendering) ? blueprint.rendering : undefined
  const bpChoreo = isRecord(blueprint?.choreography) ? blueprint.choreography : undefined
  const bpDesignAxes =
    isRecord(blueprint?.pet) && isRecord(blueprint.pet.design_axes)
      ? blueprint.pet.design_axes
      : undefined

  const facingRaw = runtimeMeta?.native_facing ?? bpRendering?.native_facing
  const nativeFacing: 'left' | 'right' = facingRaw === 'left' ? 'left' : 'right'

  const motionRig =
    nonEmptyString(runtimeMeta?.motion_rig) ??
    nonEmptyString(bpChoreo?.motion_rig) ??
    nonEmptyString(bpDesignAxes?.motion_rig) ??
    nonEmptyString(runtimeMeta?.motion_preset) ??
    nonEmptyString(bpChoreo?.motion_preset)

  const normalAttack = isRecord(bpChoreo?.normal_attack) ? bpChoreo.normal_attack : undefined
  const vfxProfile =
    nonEmptyString(runtimeMeta?.vfx_profile) ??
    nonEmptyString(normalAttack?.impact_vfx) ??
    nonEmptyString(normalAttack?.vfx_key)

  const skillVfxMap: Record<string, string> = {}
  if (isRecord(runtimeMeta?.skill_vfx)) {
    for (const [key, val] of Object.entries(runtimeMeta.skill_vfx)) {
      const cleaned = nonEmptyString(val)
      if (cleaned) skillVfxMap[key] = cleaned
    }
  }
  if (Array.isArray(blueprint?.skill_cards)) {
    for (const card of blueprint.skill_cards) {
      if (!isRecord(card)) continue
      const cardId = nonEmptyString(card.id)
      if (!cardId) continue
      const cardChoreo = isRecord(card.choreography) ? card.choreography : undefined
      const vfxKey =
        nonEmptyString(card.vfx_key) ??
        nonEmptyString(card.impact_vfx) ??
        nonEmptyString(card.vfx) ??
        nonEmptyString(cardChoreo?.vfx_key) ??
        nonEmptyString(cardChoreo?.impact_vfx)
      if (vfxKey && !skillVfxMap[cardId]) {
        skillVfxMap[cardId] = vfxKey
      }
    }
  }

  return {
    nativeFacing,
    motionRig,
    vfxProfile,
    skillVfx: Object.keys(skillVfxMap).length > 0 ? skillVfxMap : undefined,
  }
}

const VALID_RUNE_MODES: ReadonlySet<DeliveryRuneMode> = new Set([
  'floor',
  'caster_target',
  'vertical_shield',
  'sky_mandala',
  'eclipse',
])

function finiteNumberInRange(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : undefined
}

function parseVfxOverrides(meta: Record<string, unknown>): DeliverySignatureOverrides | undefined {
  const rawRune = nonEmptyString(meta.rune_mode)
  const runeMode =
    rawRune && VALID_RUNE_MODES.has(rawRune as DeliveryRuneMode)
      ? (rawRune as DeliveryRuneMode)
      : undefined
  const projectileCount = finiteNumberInRange(meta.projectile_count, 1, 16)
  const ribbonCount = finiteNumberInRange(meta.ribbon_count, 1, 12)
  const moteCount = finiteNumberInRange(meta.mote_count, 4, 64)
  const primaryScale = finiteNumberInRange(meta.primary_scale, 120, 480)
  const impactSpin = finiteNumberInRange(meta.impact_spin, 0, 3)
  const dramaticDim = finiteNumberInRange(meta.dramatic_dim, 0, 0.85)
  if (
    runeMode === undefined &&
    projectileCount === undefined &&
    ribbonCount === undefined &&
    moteCount === undefined &&
    primaryScale === undefined &&
    impactSpin === undefined &&
    dramaticDim === undefined
  ) {
    return undefined
  }
  return {
    runeMode,
    projectileCount,
    ribbonCount,
    moteCount,
    primaryScale,
    impactSpin,
    dramaticDim,
  }
}

function extractVfxMetadata(manifest: AssetManifestV32): VfxMetadata {
  const payload = manifest.payload
  if (!isRecord(payload)) return {}
  const runtimeMeta = isRecord(payload.runtime_meta) ? payload.runtime_meta : undefined
  const assetObj = isRecord(payload.asset) ? payload.asset : undefined
  const sources = [
    isRecord(runtimeMeta?.metadata) ? runtimeMeta.metadata : undefined,
    isRecord(payload.metadata) ? payload.metadata : undefined,
    isRecord(assetObj?.metadata) ? assetObj.metadata : undefined,
    runtimeMeta,
    payload,
  ].filter((src): src is Record<string, unknown> => Boolean(src))

  const pick = (field: 'delivery' | 'board_style' | 'primary_color' | 'secondary_color' | 'backdrop_tint'): string | undefined => {
    for (const src of sources) {
      const val = nonEmptyString(src[field])
      if (val) return val
    }
    return undefined
  }
  let overrides: DeliverySignatureOverrides | undefined
  for (const src of sources) {
    overrides = parseVfxOverrides(src)
    if (overrides) break
  }

  return {
    delivery: pick('delivery'),
    board_style: pick('board_style'),
    primary_color: pick('primary_color'),
    secondary_color: pick('secondary_color'),
    backdrop_tint: pick('backdrop_tint'),
    ...(overrides?.runeMode ? { rune_mode: overrides.runeMode } : {}),
    ...(overrides?.projectileCount !== undefined ? { projectile_count: overrides.projectileCount } : {}),
    ...(overrides?.ribbonCount !== undefined ? { ribbon_count: overrides.ribbonCount } : {}),
    ...(overrides?.moteCount !== undefined ? { mote_count: overrides.moteCount } : {}),
    ...(overrides?.primaryScale !== undefined ? { primary_scale: overrides.primaryScale } : {}),
    ...(overrides?.impactSpin !== undefined ? { impact_spin: overrides.impactSpin } : {}),
    ...(overrides?.dramaticDim !== undefined ? { dramatic_dim: overrides.dramaticDim } : {}),
  }
}

export class AssetManifestResolver {
  private readonly catalogManifestUrl: string | null
  private readonly devManifestUrl: string | null
  private readonly r2PublicBaseUrl: string
  private readonly fetchImpl: typeof fetch

  private revision = 1
  private catalogVersion = 0
  private liveSnapshot: { version: number; assets: ActiveAssetRecord[] } | undefined
  private readonly records = new Map<string, ActiveAssetRecord>()
  private readonly layerRigs = new Map<string, Promise<ResolvedLayerRig | undefined>>()
  private readonly aliases = new Map<string, string>()
  private creative: CreativeAssetMap = {}

  constructor(options: AssetManifestResolverOptions = {}) {
    this.catalogManifestUrl =
      options.catalogManifestUrl !== undefined
        ? options.catalogManifestUrl
        : defaultCatalogManifestUrl()
    this.devManifestUrl =
      options.devManifestUrl !== undefined
        ? options.devManifestUrl
        : '/__pokiwar_assets/manifest.json'
    this.r2PublicBaseUrl =
      options.r2PublicBaseUrl !== undefined
        ? options.r2PublicBaseUrl.replace(/\/+$/, '')
        : defaultR2PublicBaseUrl()
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
    if (options.initialCreative) {
      this.creative = options.initialCreative
    }
  }

  async load(): Promise<AssetSummary> {
    this.records.clear()
    this.layerRigs.clear()
    this.aliases.clear()

    if(records){
      for(const record of records)this.registerManifestRecord(record)
      return this.getSummary()
    }
    // Tier 1B + 2 (Dev Bridge): Pet Studio runtime exports + server-side /api/catalog/manifest + assets/creative
    if (this.devManifestUrl) {
      try {
        const res = await this.fetchImpl(withRevision(this.devManifestUrl, this.revision), {
          method: 'GET',
          cache: 'no-store',
        })
        if (res.ok) {
          const payload = (await res.json()) as DevBridgeManifestResponse
          if (typeof payload.catalog_version === 'number') {
            this.catalogVersion = Math.max(this.catalogVersion, payload.catalog_version)
          }
          if (payload.creative_assets) {
            this.creative = payload.creative_assets
          }
          for (const rec of payload.local_runtime_assets ?? []) {
            this.registerManifestRecord(rec)
          }
          for (const rec of payload.live_assets ?? []) {
            this.registerManifestRecord(rec)
          }
        }
      } catch {
        // Offline or preview build without dev bridge: gracefully fall back.
      }
    }

    // Tier 1A: Explicit live catalog manifest (GET /api/catalog/manifest) overrides local drafts
    if (this.catalogManifestUrl) {
      try {
        const url = withRevision(this.catalogManifestUrl, this.revision)
        const res = await this.fetchImpl(this.liveSnapshot ? `${url}&since=${this.liveSnapshot.version}` : url, {
          method: 'GET',
          cache: 'no-store',
        })
        if (res.ok) {
          const snapshot = (await res.json()) as LiveCatalogManifestResponse
          if (typeof snapshot.catalog_version === 'number') {
            this.catalogVersion = Math.max(this.catalogVersion, snapshot.catalog_version)
          }
          const assets = snapshot.unchanged && this.liveSnapshot?.version === snapshot.catalog_version
            ? this.liveSnapshot?.assets ?? []
            : snapshot.assets ?? []
          if (!snapshot.unchanged && typeof snapshot.catalog_version === 'number') {
            this.liveSnapshot = { version: snapshot.catalog_version, assets }
          }
          for (const rec of assets) {
            this.registerManifestRecord(rec)
          }
        }
      } catch {
        // Fallback to Tier 2 (creative) or Tier 3 (procedural) with zero uncaught errors.
      }
    }

    return this.getSummary()
  }

  async reload(): Promise<AssetSummary> {
    this.revision += 1
    return this.load()
  }

  private registerManifestRecord(record: unknown): void {
    if (!isRecord(record)) return
    if (record.status !== 'released') return
    if (typeof record.asset_type !== 'string' || typeof record.asset_key !== 'string') return

    const manifestCheck = validateAssetManifest(record.active_manifest)
    if (!manifestCheck.valid) return

    const active = record as unknown as ActiveAssetRecord
    const canonical = `${active.asset_type}:${active.asset_key.toLowerCase()}`
    const previous = this.records.get(canonical)
    let stored = active
    if (previous) {
      const prevLocalUrls = isRecord(previous.active_manifest.payload?.local_urls)
        ? previous.active_manifest.payload.local_urls
        : null
      const nextLocalUrls = isRecord(active.active_manifest.payload?.local_urls)
        ? active.active_manifest.payload.local_urls
        : null
      if (
        prevLocalUrls &&
        !nextLocalUrls &&
        (!this.r2PublicBaseUrl || previous.active_version === active.active_version)
      ) {
        const mergedLocalUrls: Record<string, string> = {}
        for (const file of active.active_manifest.files) {
          const url = prevLocalUrls[file.path]
          if (typeof url === 'string' && url.length > 0) {
            mergedLocalUrls[file.path] = url
          }
        }
        if (Object.keys(mergedLocalUrls).length > 0) {
          stored = {
            ...active,
            active_manifest: {
              ...active.active_manifest,
              payload: {
                ...(isRecord(active.active_manifest.payload) ? active.active_manifest.payload : {}),
                local_urls: mergedLocalUrls,
              },
            },
          }
        }
      }
    }
    this.records.set(canonical, stored)
    for (const alias of extractAliases(stored)) {
      this.aliases.set(`${stored.asset_type}:${alias}`, canonical)
    }
  }

  private lookupRecord(type: AssetType, key: string): ActiveAssetRecord | undefined {
    const normalized = key.trim().toLowerCase()
    const direct = this.records.get(`${type}:${normalized}`)
    if (direct) return direct
    const mapped = this.aliases.get(`${type}:${normalized}`)
    return mapped ? this.records.get(mapped) : undefined
  }

  private resolveAudioFile(record: ActiveAssetRecord | undefined, names: readonly string[]) {
    if (!record) return
    const manifest = record.active_manifest
    const file = audioPath(manifest, names)
    if (!file) return
    return resolveConfiguredMediaUrl(manifest, file, this.r2PublicBaseUrl, this.revision)
  }

  resolveMusic(arenaKey = 'default', mood: 'map' | 'battle' = 'battle'): string | undefined {
    if (mood === 'map') {
      const mapMusic = this.resolveSharedAudio('bgm_map')
      if (mapMusic) return mapMusic
    }
    return this.resolveAudioFile(this.lookupRecord('arena', arenaKey), ['audio/bgm', 'bgm']) ??
      this.resolveAudioFile(this.lookupRecord('audio', arenaKey + '_bgm'), ['bgm', 'audio/bgm']) ??
      (mood === 'battle' ? this.resolveSharedAudio('bgm_battle') : undefined) ??
      this.resolveAudioFile(this.lookupRecord('arena', 'default'), ['audio/bgm', 'bgm']) ??
      this.resolveAudioFile(this.lookupRecord('audio', 'bgm'), ['bgm', 'audio/bgm']) ?? this.creative.reviewAudio?.music
  }

  resolveSharedAudio(slot: PokiwarAudioSlot): string | undefined {
    const names = [slot, 'audio/' + slot]
    return this.resolveAudioFile(this.lookupRecord('audio', slot), names) ??
      this.resolveAudioFile(this.lookupRecord('audio', 'pokiwar_audio'), names)
  }

  resolveEffect(key: string, element?: Element): string | undefined {
    if (key === 'attack_normal' && element) {
      const elementalClip = this.resolveSharedAudio(`sfx_${element}`)
      if (elementalClip) return elementalClip
    }
    const sharedSlot = SHARED_EFFECT_SLOTS.get(key)
    if (sharedSlot) {
      const clip = this.resolveSharedAudio(sharedSlot)
      if (clip) return clip
    }
    return this.resolveAudioFile(this.lookupRecord('audio', key), [key, 'audio/' + key]) ??
      (element ? this.creative.reviewAudio?.[key + '_' + element] : undefined) ??
      this.creative.reviewAudio?.[key]
  }

  resolveSkillAudio(petId: string, cardId: string): string | undefined {
    return this.resolveAudioFile(this.lookupRecord('pet', petId), ['audio/skill_' + cardId])
  }

  resolveLayerRig(petId: string): Promise<ResolvedLayerRig | undefined> {
    const record = this.lookupRecord('pet', petId)
    if (!record) return Promise.resolve(undefined)
    const key = record.asset_key
    const existing = this.layerRigs.get(key)
    if (existing) return existing
    const pending = this.readLayerRig(record.active_manifest, this.revision)
    this.layerRigs.set(key, pending)
    return pending
  }

  private async readLayerRig(manifest: AssetManifestV32, revision: number): Promise<ResolvedLayerRig | undefined> {
    const declaredUrl = (file: string) => resolveConfiguredMediaUrl(manifest, file, this.r2PublicBaseUrl, revision)
    const configUrl = declaredUrl(RIG_JSON_PATH)
    if (!configUrl) return
    try {
      const response = await this.fetchImpl(configUrl, { signal: AbortSignal.timeout(5000) })
      if (!response.ok) return
      const bytes = await response.text()
      const config = manifest.files.find(item => item.path === RIG_JSON_PATH)
      if (bytes.length > 4 * 1024 * 1024) return
      const data = JSON.parse(bytes)
      if (data?.performance !== undefined) {
        const raw = new TextEncoder().encode(bytes)
        if (!config || config.size_bytes !== raw.length) return
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
        if (Array.from(hash, x => x.toString(16).padStart(2, '0')).join('') !== config.sha256) return
      } else if (bytes.length > 16 * 1024) return
      const checked = validatePetLayerRig(data)
      if (!checked.valid) return
      const urls: ResolvedLayerRig['urls'] = {}
      for (const { file, role } of checked.rig.layers) {
        const url = declaredUrl(file)
        if (!url) return
        urls[role] = url
      }
      checkMotionSources(checked.rig.performance, Object.fromEntries(checked.rig.layers.map(({ role, file }) =>
        [role, manifest.files.find(item => item.path === file)?.sha256])))
      const body = checked.rig.layers.find(layer => layer.role === 'body')
      const bodySha256 = manifest.files.find(file => file.path === body?.file)?.sha256
      return { rig: checked.rig, urls, bodySha256 }
    } catch {
      // The standalone sprite and procedural rig can still start the match.
      return undefined
    }
  }

  resolvePet(petId: string, effect?:string|null): ResolvedPetAssets {
    const record = this.lookupRecord('pet', petId)
    const meta = extractPetMetadata(record?.active_manifest)
    const audio: ResolvedPetAssets['audio'] = {}
    for (const slot of DEFAULT_AUDIO_SLOTS) {
      const url = this.resolveAudioFile(record, ['audio/' + slot])
      if (url) audio[slot] = url
    }
    if (record) {
      const m = record.active_manifest
      const spritePath =
        pickManifestFile(m, [
          'sprite.webp',
          'sprite.png',
          'standby.webp',
          'standby.png',
          'core_body.webp',
          'core_body.png',
        ]) ??
        m.files.find(
          (f) =>
            (f.mime_type.startsWith('image/') || /\.(webp|png|jpe?g)$/i.test(f.path)) &&
            !f.path.startsWith('parts/') &&
            !f.path.startsWith('cards/') &&
            f.path !== RIG_JSON_PATH &&
            !f.path.includes('silhouette') &&
            !f.path.includes('back_aura') &&
            !f.path.includes('portrait'),
        )?.path
      const portraitPath = pickManifestFile(m, [
        'portrait_128.webp',
        'portrait_128.png',
        'portrait.webp',
        'portrait.png',
      ])
      const backAuraPath = pickManifestFile(m, ['back_aura.webp', 'back_aura.png'])

      const spriteUrl = spritePath
        ? resolveFileUrl(m, spritePath, this.r2PublicBaseUrl, this.revision)
        : undefined
      const portraitUrl = portraitPath
        ? resolveFileUrl(m, portraitPath, this.r2PublicBaseUrl, this.revision)
        : spriteUrl
      const backAuraUrl = backAuraPath
        ? resolveFileUrl(m, backAuraPath, this.r2PublicBaseUrl, this.revision)
        : undefined

      const runtimeMeta = m.payload?.runtime_meta
      const profile =
        typeof effect === 'string' && effect.trim().length > 0
          ? effect.trim()
          : isRecord(runtimeMeta) && typeof runtimeMeta.vfx_profile === 'string'
            ? runtimeMeta.vfx_profile
            : undefined
      const fx = profile ? this.lookupRecord('vfx', profile)?.active_manifest : undefined
      const style = fx?.payload?.runtime_meta
      const colors = isRecord(style) && isRecord(style.metadata) ? style.metadata : {}
      const rgb = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
        ? Number.parseInt(value.slice(1), 16) : undefined
      const card = m.files.find(f => /^cards\/[^/]+_art\.webp$/.test(f.path))
      if (spriteUrl || portraitUrl) {
        return {
          source: 'manifest',
          version: record.active_version,
          displayName: records ? CATALOG_PETS.find(p => p.id === petId)?.name : isRecord(runtimeMeta) && typeof runtimeMeta.name === 'string' ? runtimeMeta.name : undefined,
          facing: isRecord(runtimeMeta) && runtimeMeta.native_facing === 'left' ? 'left' : 'right',
          skillArt: card && resolveConfiguredMediaUrl(m, card.path, this.r2PublicBaseUrl, this.revision),
          runeUrl: fx && resolveConfiguredMediaUrl(fx, 'board_rune.webp', this.r2PublicBaseUrl, this.revision),
          delivery: nonEmptyString(colors.delivery),
          vfxOverrides: parseVfxOverrides(colors),
          boardStyle: nonEmptyString(colors.board_style),
          backdropTint: rgb(colors.backdrop_tint),
          accent: rgb(colors.primary_color),
          secondaryAccent: rgb(colors.secondary_color),
          impactUrl: fx && resolveConfiguredMediaUrl(fx, 'impact.webp', this.r2PublicBaseUrl, this.revision),
          primaryUrl: fx && resolveConfiguredMediaUrl(fx, 'primary.webp', this.r2PublicBaseUrl, this.revision),
          spriteUrl,
          portraitUrl,
          backAuraUrl,
          backAuraBlendMode: extractBlendMode(m),
          ...meta,
          audio,
        }
      }
    }

    const creative = this.creative.pets?.[petId.toLowerCase()]
    if (creative && (creative.spriteUrl || creative.portraitUrl)) {
      const spriteUrl = creative.spriteUrl
        ? withRevision(creative.spriteUrl, this.revision)
        : undefined
      const portraitUrl = creative.portraitUrl
        ? withRevision(creative.portraitUrl, this.revision)
        : spriteUrl
      const { atlasMotion, atlasHash } = creative
      if (atlasMotion !== undefined) {
        const error = performanceError(atlasMotion, ['body', 'head'])
        if (error) throw Error(error)
        checkMotionSources(atlasMotion, { body: atlasHash, head: atlasHash })
      }
      return {
        source: 'creative',
        atlasMotion,
        facing: creative.facing === 'left' ? 'left' : 'right',
        spriteUrl,
        portraitUrl,
        backAuraBlendMode: 'add',
        ...meta,
        audio,
      }
    }

    return {
      source: 'procedural',
      backAuraBlendMode: 'add',
      ...meta,
      audio,
    }
  }

  resolveBoardIcons() {
    if (!records || !studio?.board) return this.creative.boardIcons
    const board = this.lookupRecord('board', studio.board)?.active_manifest
    if (!board) throw Error('Missing board ' + studio.board)
    return Object.fromEntries((['sword', 'shield', 'mana', 'rage', 'elemental'] as const).map(role => {
      const url = resolveFileUrl(board, role + '.png', this.r2PublicBaseUrl, this.revision)
      if (!url) throw Error('Missing board icon ' + role)
      return [role, url]
    })) as Record<Gem, string>
  }

  resolveBoard() {
    return this.creative.boardUrl
  }

  resolveVfx(vfxKey: string): ResolvedVfxAssets {
    const trimmed = vfxKey.trim()
    const record = trimmed ? this.lookupRecord('vfx', trimmed) : undefined
    if (record) {
      const m = record.active_manifest
      const primaryPath = pickManifestFile(m, ['primary.webp', 'primary.png'])
      const impactPath = pickManifestFile(m, ['impact.webp', 'impact.png'])
      const boardRunePath = pickManifestFile(m, ['board_rune.webp', 'board_rune.png'])
      return {
        source: 'manifest',
        version: record.active_version,
        vfxKey: record.asset_key,
        primaryUrl: primaryPath
          ? resolveFileUrl(m, primaryPath, this.r2PublicBaseUrl, this.revision)
          : undefined,
        impactUrl: impactPath
          ? resolveFileUrl(m, impactPath, this.r2PublicBaseUrl, this.revision)
          : undefined,
        boardRuneUrl: boardRunePath
          ? resolveFileUrl(m, boardRunePath, this.r2PublicBaseUrl, this.revision)
          : undefined,
        metadata: extractVfxMetadata(m),
      }
    }
    return {
      source: 'procedural',
      vfxKey: trimmed,
      metadata: {},
    }
  }

  resolveArena(arenaKey = 'default'): ResolvedArenaAssets {
    const normalized = arenaKey.trim().toLowerCase()
    const record =
      this.lookupRecord('arena', normalized) ??
      (normalized !== 'default' ? this.lookupRecord('arena', 'default') : undefined)
    if (record) {
      const m = record.active_manifest
      const imgPath =
        pickManifestFile(m, ['backdrop.webp', 'backdrop.png', 'image.webp', 'image.png']) ??
        pickFirstImagePath(m)
      if (imgPath) {
        const backdropUrl = resolveFileUrl(m, imgPath, this.r2PublicBaseUrl, this.revision)
        if (backdropUrl) {
          return {
            source: 'manifest',
            version: record.active_version,
            backdropUrl,
          }
        }
      }
    }

    const creativeUrl =
      this.creative.arenas?.[normalized] ?? this.creative.arenas?.default
    if (creativeUrl) {
      return {
        source: 'creative',
        backdropUrl: withRevision(creativeUrl, this.revision),
      }
    }

    return { source: 'procedural' }
  }

  resolveCard(cardId: string, petId?: string): ResolvedCardAssets {
    const rawId = cardId.trim()
    const normalized = rawId.toLowerCase()
    const record =
      this.lookupRecord('ui', normalized) ?? this.lookupRecord('item', normalized)
    if (record) {
      const m = record.active_manifest
      const imgPath =
        pickManifestFile(m, ['card.webp', 'card.png', 'icon.webp', 'icon.png', 'image.png']) ??
        pickFirstImagePath(m)
      if (imgPath) {
        const iconUrl = resolveFileUrl(m, imgPath, this.r2PublicBaseUrl, this.revision)
        if (iconUrl) {
          return {
            source: 'manifest',
            version: record.active_version,
            iconUrl,
          }
        }
      }
    }

    if (petId) {
      const petRecord = this.lookupRecord('pet', petId)
      if (petRecord) {
        const m = petRecord.active_manifest
        const petCardPath = pickManifestFile(m, [
          `cards/${normalized}_art.webp`,
          `cards/${normalized}_art.png`,
          `cards/${rawId}_art.webp`,
          `cards/${rawId}_art.png`,
          `cards/${normalized}.webp`,
          `cards/${normalized}.png`,
        ])
        if (petCardPath) {
          const iconUrl = resolveFileUrl(m, petCardPath, this.r2PublicBaseUrl, this.revision)
          if (iconUrl) {
            return {
              source: 'manifest',
              version: petRecord.active_version,
              iconUrl,
            }
          }
        }
      }
    }

    const creativeUrl = this.creative.cards?.[normalized]
    if (creativeUrl) {
      return {
        source: 'creative',
        iconUrl: withRevision(creativeUrl, this.revision),
      }
    }

    return { source: 'procedural' }
  }

  listActivePetBlueprints(): { released: Record<string, unknown>[]; disabledPetIds: string[] } {
    const released: Record<string, unknown>[] = []
    const disabledPetIds: string[] = []
    for (const record of this.records.values()) {
      if (record.asset_type !== 'pet') continue
      if (record.status === 'disabled') {
        disabledPetIds.push(record.asset_key)
        continue
      }
      if (record.status === 'released') {
        const bp = record.active_manifest.payload?.blueprint
        if (isRecord(bp)) {
          released.push(bp)
        }
      }
    }
    return { released, disabledPetIds }
  }

  getSummary(): AssetSummary {
    let manifestPets = 0
    let manifestArenas = 0
    let manifestCards = 0
    for (const key of this.records.keys()) {
      if (key.startsWith('pet:')) manifestPets += 1
      else if (key.startsWith('arena:')) manifestArenas += 1
      else if (key.startsWith('ui:') || key.startsWith('item:')) manifestCards += 1
    }

    const creativeArenas = Object.keys(this.creative.arenas ?? {}).length
    const creativeCards = Object.keys(this.creative.cards ?? {}).length

    const realPetCount = CATALOG_PETS.filter(pet => this.resolvePet(pet.id).spriteUrl).length
    const realArenaCount = Math.max(manifestArenas, creativeArenas)
    const realCardCount = Math.max(manifestCards, creativeCards)

    const sourceLabel =
      manifestPets + manifestArenas + manifestCards > 0
        ? `Manifest · ${realPetCount}/${CATALOG_PETS.length} Pet có hình`
        : realPetCount + realArenaCount + realCardCount > 0
          ? `Creative Local (${realPetCount} Pet)`
          : 'Procedural'

    return {
      catalogVersion: this.catalogVersion,
      realPetCount,
      realArenaCount,
      realCardCount,
      sourceLabel,
    }
  }
}
