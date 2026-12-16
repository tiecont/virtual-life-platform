import type { ActiveAssetRecord, PokiwarAudioSlot } from '@aetheria/asset-manifest-core'
import type { EventOf, Element } from './combat/wire'
import type {
  CatalogPet,
  CatalogCard,
  CatalogLoadout,
  CatalogRegion,
  CatalogStage,
  CatalogPassive,
  CatalogRageSkill,
} from './combat/catalog'

type Strike = EventOf<'pet_action_started'>['action_kind']
export type ActionProfile = Record<
  'load' | 'focus' | 'release' | 'recover' | 'settle' | 'shake' | 'opacity' | 'linger',
  number
> & {
  effect: string | null
  tint: string
  soundSlot?: PokiwarAudioSlot
  sound?: number
  soundAt?: number
  flash?: number
  joints?: Record<string, JointKey>
}
export type JointKey = { at: number; angle: number; x: number; y: number }
export interface StudioConfig {
  timing: typeof import('../../../specs/pokiwar/animation-timing.json')
  defaults: { player: string; opponent: string; starter: string }
  profiles: Record<string, { idle: number } & Record<Strike, ActionProfile>>
  board: string
  frames: Record<Element, string | null>
  catalog: {
    pets_file: { pets: CatalogPet[] }
    cards_file: { cards: CatalogCard[] }
    loadouts_file: { loadouts: CatalogLoadout[] }
    skills_file: { passives: CatalogPassive[]; rage_skills: CatalogRageSkill[] }
    campaigns_file: { regions: CatalogRegion[]; stages: CatalogStage[] }
    progression_file: typeof import('../../../packages/pokiwar-catalog/data/progression.json')
  }
}

export let studio: StudioConfig
export let records: ActiveAssetRecord[] | undefined
let version: number
export async function currentSnapshot() {
  const response = await fetch('/api/catalog/pokiwar/version', { cache: 'no-store' })
  if (!response.ok) throw Error('Không đọc được phiên bản trận đấu.')
  if ((await response.json()).version === version) return true
  location.reload()
  return false
}
export function install(config: StudioConfig, assets?: ActiveAssetRecord[], catalogVersion = 0) {
  version = catalogVersion
  studio = config
  records = assets
}
export function bindFrame(node: HTMLElement, element: Element) {
  const key = studio.frames[element]
  if (!key) return
  const frame = records?.find((a) => a.asset_type === 'ui' && a.asset_key === key)?.active_manifest
  const file = frame?.files.find((f) => f.path === 'frame.png')
  const slice = (frame?.payload?.asset as { metadata?: { slice: number } })?.metadata?.slice
  if (file && slice) {
    node.style.border = '6px solid transparent'
    node.style.borderImage = 'url("/api/catalog/media/' + file.r2_key + '") ' + slice + ' stretch'
  }
}
