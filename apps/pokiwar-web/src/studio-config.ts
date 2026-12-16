import type { ActiveAssetRecord, PokiwarAudioSlot } from '@aetheria/asset-manifest-core'
import petsFile from '../../../packages/pokiwar-catalog/data/pets.json'
import cardsFile from '../../../packages/pokiwar-catalog/data/cards.json'
import skillsFile from '../../../packages/pokiwar-catalog/data/skills.json'
import loadoutsFile from '../../../packages/pokiwar-catalog/data/loadouts.json'
import campaignsFile from '../../../packages/pokiwar-catalog/data/campaigns.json'
import progressionFile from '../../../packages/pokiwar-catalog/data/progression.json'
import defaultTiming from '../../../specs/pokiwar/animation-timing.json'
import defaultRecipe from '../../../config/gameplay/pokiwar-r18.json'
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

const ELEMENT_WEIGHT: Record<Element, number> = {
  wood: 0.96,
  metal: 1.04,
  fire: 0.92,
  water: 1.06,
  earth: 1.27,
}

const STRIKE_KINDS: readonly Strike[] = [
  'sword_strike',
  'elemental_cast',
  'rage_skill',
  'card_cast',
  'guard_buff',
]

function buildDefaultProfile(pet: {
  element: Element
  rig_archetype: string
  speed?: number
}): { idle: number } & Record<Strike, ActionProfile> {
  const colors = defaultRecipe.colors as Record<Element, string>
  const weight = ELEMENT_WEIGHT[pet.element] ?? 1
  const pace = Math.max(0.85, Math.min(1.18, 106 / (pet.speed ?? 106)))
  const heavy = pet.rig_archetype === 'walker' && pet.element === 'earth'
  const profile = { idle: 1 } as { idle: number } & Record<Strike, ActionProfile>
  for (const kind of STRIKE_KINDS) {
    const charged = kind === 'rage_skill' || kind === 'card_cast'
    const load = weight * pace * (heavy ? 1.26 : 1)
    const release = Math.sqrt(pace) * (heavy ? 1.08 : weight)
    const recover = weight * Math.sqrt(pace) * (heavy ? 1.2 : 1)
    const focus = Math.sqrt(load)
    const settle = Math.sqrt(recover) * (charged ? 1.12 : 1)
    profile[kind] = {
      load,
      release,
      recover,
      focus,
      settle,
      effect: null,
      tint: colors[pet.element] ?? '#e8b873',
      shake: 1,
      opacity: 1,
      linger: 1,
    }
  }
  return profile
}

function createDefaultStudioConfig(): StudioConfig {
  const pets = petsFile.pets as unknown as CatalogPet[]
  const profiles: StudioConfig['profiles'] = {}
  for (const pet of pets) {
    profiles[pet.id] = buildDefaultProfile(pet)
  }
  return {
    timing: defaultTiming,
    defaults: { ...defaultRecipe.defaults },
    board: defaultRecipe.board,
    frames: { ...defaultRecipe.frames } as Record<Element, string | null>,
    profiles,
    catalog: {
      pets_file: petsFile as unknown as { pets: CatalogPet[] },
      cards_file: cardsFile as unknown as { cards: CatalogCard[] },
      loadouts_file: loadoutsFile as unknown as { loadouts: CatalogLoadout[] },
      skills_file: skillsFile as unknown as { passives: CatalogPassive[]; rage_skills: CatalogRageSkill[] },
      campaigns_file: campaignsFile as unknown as { regions: CatalogRegion[]; stages: CatalogStage[] },
      progression_file: progressionFile,
    },
  }
}

export let studio: StudioConfig = createDefaultStudioConfig()
export let records: ActiveAssetRecord[] | undefined
let version = 0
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
