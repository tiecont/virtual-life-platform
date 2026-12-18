import type { PlayerAccount, PvpRatingRecord } from '../progression/server-client'
import type { PlayerProfile } from '../progression/adapter'
import type { Side } from '../combat/wire'
import { getDefaultRivalPetId, getDefaultStarterPetId } from '../combat/catalog'
import type { PvpMode, TeamBattleView } from '../pvp/perspective'

export type ScreenMode = 'auth' | 'hub' | 'battle'
export type BackendMode = 'server' | 'local'
export type BattleKind = 'pve' | 'pvp' | 'world_boss' | 'tower' | 'coop' | 'sandbox' | 'replay'

export interface ActiveTowerMatch {
  matchId: string | null
  towerId: string
  floor: number
  playerPetId: string
  seed: bigint
  backend: BackendMode
  recorded: boolean
}

export interface ActiveCoopMatch {
  matchId: string
  roomId: string
  bossName: string
  playerPetId: string
  seed: bigint
  recorded: boolean
}

export interface MaterialReturnContext {
  petId: string
  petName: string
  resourceLabel: string
  petSubTab: 'overview' | 'level' | 'evolve' | 'cards' | 'runes' | 'squad'
}

export interface ActiveWorldBossMatch {
  matchId: string
  bossPetId: string
  playerPetId: string
  seed: bigint
  recorded: boolean
}

export interface ActivePveMatch {
  stageId: string
  playerPetId: string
  matchId: string | null
  seed: bigint
  backend: BackendMode
  recorded: boolean
}

export interface ActivePvpMatch {
  matchId: string
  mode: PvpMode
  yourSide: Side
  opponentName: string
  opponentRating: number
  turnDeadlineMs: number
  localBattle: TeamBattleView
  pendingAction: boolean
  ended: boolean
}

export interface AppState {
  devToolsOpen: boolean
  screenMode: ScreenMode
  backendMode: BackendMode
  account: PlayerAccount | null
  pveProfile: PlayerProfile | null
  pvpRating: PvpRatingRecord | null
  hubNotice: string
  battleKind: BattleKind
  activePveMatch: ActivePveMatch | null
  activePvpMatch: ActivePvpMatch | null
  activeWorldBossMatch: ActiveWorldBossMatch | null
  activeTowerMatch: ActiveTowerMatch | null
  activeCoopMatch: ActiveCoopMatch | null
  materialReturnContext: MaterialReturnContext | null
  activeReplayMatchId: string | null
  lastCompletedMatchId: string | null
  pvpAnimChain: Promise<void>
  sandboxPlayerPetId: string
  sandboxOpponentPetId: string
}

export function createInitialAppState(): AppState {
  const urlParams = new URLSearchParams(
    typeof window !== 'undefined' ? window.location.search : '',
  )
  const starter = getDefaultStarterPetId()
  return {
    devToolsOpen: urlParams.get('dev') === '1',
    screenMode: 'auth',
    backendMode: 'local',
    account: null,
    pveProfile: null,
    pvpRating: null,
    hubNotice: '',
    battleKind: 'pve',
    activePveMatch: null,
    activePvpMatch: null,
    activeWorldBossMatch: null,
    activeTowerMatch: null,
    activeCoopMatch: null,
    materialReturnContext: null,
    activeReplayMatchId: null,
    lastCompletedMatchId: null,
    pvpAnimChain: Promise.resolve(),
    sandboxPlayerPetId: starter,
    sandboxOpponentPetId: getDefaultRivalPetId(starter),
  }
}

export function readSeedInput(seedInput: HTMLInputElement): bigint {
  return /^\d+$/.test(seedInput.value.trim()) ? BigInt(seedInput.value.trim()) : 42n
}
