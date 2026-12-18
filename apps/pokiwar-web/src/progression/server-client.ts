import { getDefaultStarterPetId } from '../combat/catalog'
import type { LiveCatalogBundleWire } from '../combat/catalog'
import type { Action, EndReason } from '../combat/wire'
import type { PvpMode, TeamEndReason } from '../pvp/perspective'
import type {
  AccountMeritSummary,
  BannerInfo,
  BannerPullOutcome,
  CheckInDayDef,
  CoopBossDef,
  CoopRaidRoom,
  FriendEntry,
  ItemSourceReport,
  PullHistoryEntry,
  RuneSetKind,
  ShopItemView,
  StartCoopBattleResponse,
  StartTowerResponse,
  SynthesizeRecipe,
  TowerOverviewPayload,
} from './commercial-types'
import type {
  BatchOrbOpenOutcome,
  CardCraftOutcome,
  CardEquipOutcome,
  CardUpgradeOutcome,
  EvolutionOutcome,
  LevelUpOutcome,
  OrbOpenOutcome,
  PlayerProfile,
  PlayerSquads,
  SquadUpdateOutcome,
  StageWinOutcome,
  StorageLike,
} from './adapter'

export const SERVER_PROFILE_ID_KEY = 'pokiwar.pve.player_id.v1'
export const AUTH_TOKEN_STORAGE_KEY = 'pokiwar.auth.token.v1'

export interface ServerHealth {
  status: string
  service: string
  pets: number
  cards?: number
  stages: number
}

export interface WorldBossMilestoneView {
  threshold: number
  reward_beri: number
  reward_spirit_essence: number
  reward_guardian_soul: number
  reward_tier2_orbs: number
  reward_tier3_orbs: number
  claimed: boolean
  claimable: boolean
}

export interface WorldBossPlayerCycle {
  day_bucket: number
  player_id: string
  attempts_used: number
  best_single_damage: number
  total_damage: number
  claimed_milestones: number[]
}

export interface WorldBossLeaderboardEntry {
  rank: number
  player_id: string
  display_name: string
  total_damage: number
  best_single_damage: number
  attempts_used: number
  latest_match_id: string | null
}

export interface WorldBossStatusResponse {
  day_bucket: number
  boss_pet_id: string
  boss_name: string
  boss_element: string
  boss_max_hp: number
  max_turns: number
  max_daily_attempts: number
  golden_hour_active: boolean
  server_time_epoch: number
  next_reset_epoch_secs: number
  milestones: WorldBossMilestoneView[]
  player_cycle: WorldBossPlayerCycle | null
  leaderboard: WorldBossLeaderboardEntry[]
}

export interface StartWorldBossResponse {
  match_id: string
  day_bucket: number
  boss_pet_id: string
  player_pet_id: string
  seed: string
  config: Record<string, unknown>
}

export interface WorldBossRewardOutcome {
  damage_dealt: number
  defeated_boss: boolean
  golden_hour: boolean
  beri_gained: number
  spirit_essence_gained: number
  guardian_soul_gained: number
}

export interface CompleteWorldBossResponse {
  match_id: string
  verified: boolean
  damage_dealt: number
  boss_remaining_hp: number
  defeated_boss: boolean
  turns_played: number
  final_state_hash: string
  rewards: WorldBossRewardOutcome
  cycle: WorldBossPlayerCycle
  profile: PlayerProfile
  status: WorldBossStatusResponse
}

export interface WorldBossMilestoneOutcome {
  threshold: number
  beri_gained: number
  spirit_essence_gained: number
  guardian_soul_gained: number
  tier2_orbs_gained: number
  tier3_orbs_gained: number
}

export interface ClaimWorldBossMilestoneResponse {
  player_id: string
  outcome: WorldBossMilestoneOutcome
  cycle: WorldBossPlayerCycle
  profile: PlayerProfile
  status: WorldBossStatusResponse
}

export interface PlayerAccount {
  player_id: string
  username: string | null
  display_name: string
  is_guest: boolean
}

export interface PvpRatingRecord {
  player_id: string
  display_name: string
  rating_1v1: number
  wins_1v1: number
  losses_1v1: number
  rating_3v3: number
  wins_3v3: number
  losses_3v3: number
  rating_5v5: number
  wins_5v5: number
  losses_5v5: number
}

export interface AuthResponse {
  token: string
  account: PlayerAccount
  profile: PlayerProfile
  rating: PvpRatingRecord
}

export interface MeResponse {
  account: PlayerAccount
  profile: PlayerProfile
  rating: PvpRatingRecord
}

export interface LeaderboardEntry {
  rank: number
  player_id: string
  display_name: string
  rating: number
  wins: number
  losses: number
}

export interface PvpMatchRecord {
  match_id: string
  mode: PvpMode
  player_a_id: string
  player_b_id: string
  winner_id: string | null
  end_reason: TeamEndReason | string
  rating_delta_a: number
  rating_delta_b: number
  turns_played: number
  final_state_hash: number
}

export interface DefenseTargetSummary {
  player_id: string
  display_name: string
  rating_5v5: number
  squad_pet_ids: string[]
  squad_levels: number[]
}

export interface ReplayRound {
  seed: string | number
  config: Record<string, unknown>
  actions: Action[]
}

export interface ReplaySummary {
  match_id: string
  match_kind: string
  player_a_id: string
  player_b_id: string
  player_a_name: string
  player_b_name: string
  winner_side: string | null
  end_reason: string
  turns_played: number
  final_state_hash?: string
  created_at: string
}

export interface ReplayRecord extends ReplaySummary {
  final_state_hash: string
  rounds: ReplayRound[]
}

export type QuestScope = 'daily' | 'weekly' | 'achievement'

export interface QuestStatus {
  id: string
  scope: QuestScope
  title: string
  description: string
  progress: number
  target: number
  completed: boolean
  claimed: boolean
  reward_beri: number
  reward_spirit_essence: number
  reward_guardian_soul: number
  reward_tier1_orbs: number
  reward_tier2_orbs: number
}

export interface QuestClaimOutcome {
  quest_id: string
  reward_beri: number
  reward_spirit_essence: number
  reward_guardian_soul: number
  reward_tier1_orbs: number
  reward_tier2_orbs: number
}

export interface SeasonTier {
  id: string
  name: string
  min_rating: number
  reward_beri: number
  reward_tier2_orbs: number
  reward_tier3_orbs: number
}

export interface SeasonInfo {
  season_id: string
  name: string
  ends_at_iso: string
  tiers: SeasonTier[]
}

export function resolveSeasonTier(
  rating: number,
  season: SeasonInfo | null | undefined,
): SeasonTier | null {
  if (!season || season.tiers.length === 0) return null
  const sorted = [...season.tiers].sort((a, b) => a.min_rating - b.min_rating)
  let best = sorted[0]
  for (const tier of sorted) {
    if (rating >= tier.min_rating) best = tier
  }
  return best
}

export interface ServerProfileResponse {
  player_id: string
  profile: PlayerProfile
}

export interface ServerMutationResponse<T> {
  player_id: string
  profile: PlayerProfile
  outcome: T
}

export interface StartPveSessionResponse {
  match_id: string
  stage_id: string
  player_pet_id: string
  seed: string
  config: Record<string, unknown>
}

export interface CompletePveSessionResponse {
  match_id: string
  verified: boolean
  won: boolean
  reason: EndReason
  final_state_hash: string
  profile: PlayerProfile
  outcome: StageWinOutcome | null
}

export class ServerClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ServerClientError'
  }
}

export interface ServerProgressionClientOptions {
  baseUrl?: string
  storage?: StorageLike | null
  storageKey?: string
  tokenStorageKey?: string
  fetchImpl?: typeof fetch
}

function defaultBaseUrl(): string {
  const envUrl = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_POKIWAR_SERVER_URL
  return envUrl && envUrl.trim().length > 0 ? envUrl.trim() : '/api/pokiwar'
}

export function generatePlayerId(): string {
  const token =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  return `pkw_${token}`
}

function isValidPlayerId(id: string | null): id is string {
  return Boolean(id && /^[A-Za-z0-9_-]{1,64}$/.test(id))
}

export class ServerProgressionClient {
  private readonly baseUrl: string
  private readonly storage: StorageLike | null
  private readonly storageKey: string
  private readonly tokenStorageKey: string
  private readonly fetchImpl: typeof fetch
  private authToken: string | null = null

  constructor(options: ServerProgressionClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? defaultBaseUrl()).replace(/\/+$/, '')
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null
    this.storageKey = options.storageKey ?? SERVER_PROFILE_ID_KEY
    this.tokenStorageKey = options.tokenStorageKey ?? AUTH_TOKEN_STORAGE_KEY
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
    this.authToken = this.loadToken()
  }

  private healthUrl(): string {
    return `${this.baseUrl}/health`
  }

  private v1Url(path: string): string {
    const prefix = this.baseUrl.endsWith('/api/pokiwar')
      ? `${this.baseUrl}/v1`
      : `${this.baseUrl}/api/pokiwar/v1`
    return `${prefix}${path}`
  }

  private loadToken(): string | null {
    if (!this.storage) return null
    try {
      const tok = this.storage.getItem(this.tokenStorageKey)
      return tok && tok.trim().length > 0 ? tok : null
    } catch {
      return null
    }
  }

  getAuthToken(): string | null {
    return this.authToken
  }

  setAuthToken(token: string | null): void {
    this.authToken = token && token.trim().length > 0 ? token.trim() : null
    if (!this.storage) return
    try {
      if (this.authToken) {
        this.storage.setItem(this.tokenStorageKey, this.authToken)
      } else {
        this.storage.removeItem(this.tokenStorageKey)
      }
    } catch {
      // Ignore private browsing storage failures safely.
    }
  }

  private buildWebSocketUrlWithParam(param: 'ticket' | 'token', value: string): string {
    const encoded = encodeURIComponent(value)
    if (this.baseUrl.startsWith('http://') || this.baseUrl.startsWith('https://')) {
      const u = new URL(this.baseUrl)
      u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
      u.pathname = '/ws/pokiwar/v1/pvp'
      u.search = `${param}=${encoded}`
      return u.toString()
    }
    if (typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      return `${proto}//${window.location.host}/ws/pokiwar/v1/pvp?${param}=${encoded}`
    }
    return `ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?${param}=${encoded}`
  }

  getWebSocketUrl(): string | null {
    if (!this.authToken) return null
    return this.buildWebSocketUrlWithParam('token', this.authToken)
  }

  async issueWsTicket(): Promise<{ ticket: string; expires_in_secs: number }> {
    return this.requestJson<{ ticket: string; expires_in_secs: number }>('/auth/ws-ticket', {
      method: 'POST',
    })
  }

  async resolveWebSocketUrl(): Promise<string | null> {
    if (!this.authToken) return null
    const issued = await this.issueWsTicket()
    return this.buildWebSocketUrlWithParam('ticket', issued.ticket)
  }

  getSavedPlayerId(): string | null {
    if (!this.storage) return null
    try {
      const value = this.storage.getItem(this.storageKey)
      return isValidPlayerId(value) ? value : null
    } catch {
      return null
    }
  }

  savePlayerId(playerId: string): void {
    if (!this.storage || !isValidPlayerId(playerId)) return
    try {
      this.storage.setItem(this.storageKey, playerId)
    } catch {
      // Ignore private browsing storage failures safely.
    }
  }

  clearSavedPlayerId(): void {
    if (!this.storage) return
    try {
      this.storage.removeItem(this.storageKey)
    } catch {
      // Ignore storage failures safely.
    }
  }

  logout(): void {
    this.setAuthToken(null)
    this.clearSavedPlayerId()
  }

  async checkHealth(timeoutMs = 1500): Promise<ServerHealth | null> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
    try {
      const res = await this.fetchImpl(this.healthUrl(), {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      })
      if (!res.ok) return null
      const payload = (await res.json()) as Partial<ServerHealth>
      if (payload?.status !== 'ok') return null
      return payload as ServerHealth
    } catch {
      return null
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  async fetchLiveCatalog(sinceVersion?: number): Promise<{
    catalog_version: number
    unchanged: boolean
    bundle?: LiveCatalogBundleWire
  } | null> {
    try {
      const qs = sinceVersion && sinceVersion > 0 ? `?since=${sinceVersion}` : ''
      return await this.requestJson<{
        catalog_version: number
        unchanged: boolean
        bundle?: LiveCatalogBundleWire
      }>(`/catalog${qs}`, { method: 'GET' })
    } catch {
      return null
    }
  }

  async register(
    username: string,
    password: string,
    starterPetId = getDefaultStarterPetId(),
    displayName?: string,
  ): Promise<AuthResponse> {
    const res = await this.requestJson<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        display_name: displayName,
        starter_pet_id: starterPetId,
      }),
    })
    this.setAuthToken(res.token)
    this.savePlayerId(res.account.player_id)
    return res
  }

  async login(username: string, password: string): Promise<AuthResponse> {
    const res = await this.requestJson<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
    this.setAuthToken(res.token)
    this.savePlayerId(res.account.player_id)
    return res
  }

  async guestLogin(starterPetId = getDefaultStarterPetId(), displayName?: string): Promise<AuthResponse> {
    const res = await this.requestJson<AuthResponse>('/auth/guest', {
      method: 'POST',
      body: JSON.stringify({
        starter_pet_id: starterPetId,
        display_name: displayName,
      }),
    })
    this.setAuthToken(res.token)
    this.savePlayerId(res.account.player_id)
    return res
  }

  async upgradeGuest(
    username: string,
    password: string,
    displayName?: string,
  ): Promise<AuthResponse> {
    const res = await this.requestJson<AuthResponse>('/auth/upgrade-guest', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        display_name: displayName,
      }),
    })
    this.setAuthToken(res.token)
    this.savePlayerId(res.account.player_id)
    return res
  }

  async getMe(): Promise<MeResponse> {
    const res = await this.requestJson<MeResponse>('/auth/me', { method: 'GET' })
    this.savePlayerId(res.account.player_id)
    return res
  }

  async createProfile(starterPetId: string, playerId = generatePlayerId()): Promise<ServerProfileResponse> {
    const created = await this.requestJson<ServerProfileResponse>('/profiles', {
      method: 'POST',
      body: JSON.stringify({
        player_id: playerId,
        starter_pet_id: starterPetId,
      }),
    })
    this.savePlayerId(created.player_id)
    return created
  }

  async getProfile(playerId: string): Promise<ServerProfileResponse> {
    const fetched = await this.requestJson<ServerProfileResponse>(
      `/profiles/${encodeURIComponent(playerId)}`,
      { method: 'GET' },
    )
    this.savePlayerId(fetched.player_id)
    return fetched
  }

  async ensureProfile(starterPetId = getDefaultStarterPetId()): Promise<ServerProfileResponse> {
    const existingId = this.getSavedPlayerId()
    if (existingId) {
      try {
        return await this.getProfile(existingId)
      } catch (err) {
        if (!(err instanceof ServerClientError && err.status === 404)) {
          throw err
        }
      }
    }
    return this.createProfile(starterPetId)
  }

  async setActivePet(playerId: string, petId: string): Promise<ServerProfileResponse> {
    return this.requestJson<ServerProfileResponse>(
      `/profiles/${encodeURIComponent(playerId)}/active-pet`,
      {
        method: 'POST',
        body: JSON.stringify({ pet_id: petId }),
      },
    )
  }

  async updateSquads(
    playerId: string,
    squads: PlayerSquads,
  ): Promise<ServerMutationResponse<SquadUpdateOutcome>> {
    return this.requestJson<ServerMutationResponse<SquadUpdateOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/squads`,
      {
        method: 'POST',
        body: JSON.stringify({ squads }),
      },
    )
  }

  async levelUpPet(
    playerId: string,
    petId: string,
  ): Promise<ServerMutationResponse<LevelUpOutcome>> {
    return this.requestJson<ServerMutationResponse<LevelUpOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/level-up`,
      {
        method: 'POST',
        body: JSON.stringify({ pet_id: petId }),
      },
    )
  }

  async evolvePet(
    playerId: string,
    petId: string,
  ): Promise<ServerMutationResponse<EvolutionOutcome>> {
    return this.requestJson<ServerMutationResponse<EvolutionOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/evolve`,
      {
        method: 'POST',
        body: JSON.stringify({ pet_id: petId }),
      },
    )
  }

  async openOrb(
    playerId: string,
    orbTier: 1 | 2 | 3,
  ): Promise<ServerMutationResponse<OrbOpenOutcome>> {
    return this.requestJson<ServerMutationResponse<OrbOpenOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/open-orb`,
      {
        method: 'POST',
        body: JSON.stringify({ orb_tier: orbTier }),
      },
    )
  }

  async openOrbsBatch(
    playerId: string,
    orbTier: 1 | 2 | 3,
    count: number,
  ): Promise<ServerMutationResponse<BatchOrbOpenOutcome>> {
    return this.requestJson<ServerMutationResponse<BatchOrbOpenOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/open-orbs`,
      {
        method: 'POST',
        body: JSON.stringify({ orb_tier: orbTier, count }),
      },
    )
  }

  async equipCard(
    playerId: string,
    petId: string,
    cardId: string,
  ): Promise<ServerMutationResponse<CardEquipOutcome>> {
    return this.requestJson<ServerMutationResponse<CardEquipOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/cards/equip`,
      {
        method: 'POST',
        body: JSON.stringify({ pet_id: petId, card_id: cardId }),
      },
    )
  }

  async unequipCard(
    playerId: string,
    petId: string,
  ): Promise<ServerMutationResponse<CardEquipOutcome>> {
    return this.requestJson<ServerMutationResponse<CardEquipOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/cards/unequip`,
      {
        method: 'POST',
        body: JSON.stringify({ pet_id: petId }),
      },
    )
  }

  async upgradeCard(
    playerId: string,
    cardId: string,
  ): Promise<ServerMutationResponse<CardUpgradeOutcome>> {
    return this.requestJson<ServerMutationResponse<CardUpgradeOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/cards/upgrade`,
      {
        method: 'POST',
        body: JSON.stringify({ card_id: cardId }),
      },
    )
  }

  async craftCard(
    playerId: string,
    cardId: string,
  ): Promise<ServerMutationResponse<CardCraftOutcome>> {
    return this.requestJson<ServerMutationResponse<CardCraftOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/cards/craft`,
      {
        method: 'POST',
        body: JSON.stringify({ card_id: cardId }),
      },
    )
  }

  async startPveSession(
    playerId: string,
    stageId: string,
    petId: string,
  ): Promise<StartPveSessionResponse> {
    return this.requestJson<StartPveSessionResponse>('/pve/start', {
      method: 'POST',
      body: JSON.stringify({
        player_id: playerId,
        stage_id: stageId,
        pet_id: petId,
      }),
    })
  }

  async completePveSession(
    matchId: string,
    actions: readonly Action[],
  ): Promise<CompletePveSessionResponse> {
    return this.requestJson<CompletePveSessionResponse>('/pve/complete', {
      method: 'POST',
      body: JSON.stringify({
        match_id: matchId,
        actions,
      }),
    })
  }

  async getLeaderboard(mode: PvpMode, limit = 50): Promise<{ mode: PvpMode; entries: LeaderboardEntry[] }> {
    return this.requestJson<{ mode: PvpMode; entries: LeaderboardEntry[] }>(
      `/pvp/leaderboard?mode=${encodeURIComponent(mode)}&limit=${limit}`,
      { method: 'GET' },
    )
  }

  async getPvpHistory(playerId: string): Promise<{ player_id: string; matches: PvpMatchRecord[] }> {
    return this.requestJson<{ player_id: string; matches: PvpMatchRecord[] }>(
      `/pvp/history/${encodeURIComponent(playerId)}`,
      { method: 'GET' },
    )
  }

  async get5v5Targets(): Promise<{ targets: DefenseTargetSummary[] }> {
    return this.requestJson<{ targets: DefenseTargetSummary[] }>('/pvp/5v5/targets', {
      method: 'GET',
    })
  }

  async getReplay(matchId: string): Promise<ReplayRecord> {
    return this.requestJson<ReplayRecord>(`/replays/${encodeURIComponent(matchId)}`, {
      method: 'GET',
    })
  }

  async getPlayerReplays(playerId: string): Promise<{ player_id: string; replays: ReplaySummary[] }> {
    return this.requestJson<{ player_id: string; replays: ReplaySummary[] }>(
      `/replays/player/${encodeURIComponent(playerId)}`,
      { method: 'GET' },
    )
  }

  async getQuests(playerId: string): Promise<{ player_id: string; quests: QuestStatus[] }> {
    return this.requestJson<{ player_id: string; quests: QuestStatus[] }>(
      `/profiles/${encodeURIComponent(playerId)}/quests`,
      { method: 'GET' },
    )
  }

  async claimQuest(
    playerId: string,
    questId: string,
  ): Promise<ServerMutationResponse<QuestClaimOutcome> & { quests?: QuestStatus[] }> {
    return this.requestJson<ServerMutationResponse<QuestClaimOutcome> & { quests?: QuestStatus[] }>(
      `/profiles/${encodeURIComponent(playerId)}/quests/claim`,
      {
        method: 'POST',
        body: JSON.stringify({ quest_id: questId }),
      },
    )
  }

  async getPvpSeason(): Promise<SeasonInfo> {
    const raw = await this.requestJson<SeasonInfo | { season: SeasonInfo }>('/pvp/season', {
      method: 'GET',
    })
    return 'season' in raw ? raw.season : raw
  }

  async getWorldBossStatus(playerId?: string): Promise<WorldBossStatusResponse> {
    const query = playerId ? `?player_id=${encodeURIComponent(playerId)}` : ''
    return this.requestJson<WorldBossStatusResponse>(`/world-boss${query}`, { method: 'GET' })
  }

  async startWorldBossSession(playerId: string, petId: string): Promise<StartWorldBossResponse> {
    return this.requestJson<StartWorldBossResponse>('/world-boss/start', {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, pet_id: petId }),
    })
  }

  async completeWorldBossSession(
    matchId: string,
    actions: Action[],
  ): Promise<CompleteWorldBossResponse> {
    return this.requestJson<CompleteWorldBossResponse>('/world-boss/complete', {
      method: 'POST',
      body: JSON.stringify({ match_id: matchId, actions }),
    })
  }

  async claimWorldBossMilestone(
    playerId: string,
    threshold: number,
  ): Promise<ClaimWorldBossMilestoneResponse> {
    return this.requestJson<ClaimWorldBossMilestoneResponse>('/world-boss/claim-milestone', {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, threshold }),
    })
  }

  // --- Commercial Systems: Merit, Multi-Banner Pity, 5-Tab Shop, Inline Sources, Runes, Tower, Sanctuary, Friends & Co-op ---

  async getAccountMerit(playerId: string): Promise<AccountMeritSummary> {
    return this.requestJson<AccountMeritSummary>(
      `/profiles/${encodeURIComponent(playerId)}/merit`,
      { method: 'GET' },
    )
  }

  async getBanners(
    playerId: string,
  ): Promise<{ banners: BannerInfo[]; pull_history: PullHistoryEntry[] }> {
    return this.requestJson<{ banners: BannerInfo[]; pull_history: PullHistoryEntry[] }>(
      `/profiles/${encodeURIComponent(playerId)}/banners`,
      { method: 'GET' },
    )
  }

  async pullBanner(
    playerId: string,
    bannerId: string,
    count: 1 | 10,
  ): Promise<ServerMutationResponse<BannerPullOutcome>> {
    return this.requestJson<ServerMutationResponse<BannerPullOutcome>>(
      `/profiles/${encodeURIComponent(playerId)}/banners/pull`,
      { method: 'POST', body: JSON.stringify({ banner_id: bannerId, count }) },
    )
  }

  async setBannerWishlist(
    playerId: string,
    bannerId: string,
    petIds: string[],
  ): Promise<ServerMutationResponse<string[]>> {
    return this.requestJson<ServerMutationResponse<string[]>>(
      `/profiles/${encodeURIComponent(playerId)}/banners/wishlist`,
      { method: 'POST', body: JSON.stringify({ banner_id: bannerId, pet_ids: petIds }) },
    )
  }

  async redeemBannerSpark(
    playerId: string,
    bannerId: string,
    petId?: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/banners/spark`,
      { method: 'POST', body: JSON.stringify({ banner_id: bannerId, pet_id: petId ?? null }) },
    )
  }

  async getShop(
    playerId: string,
  ): Promise<{ items: ShopItemView[]; synthesis_recipes: SynthesizeRecipe[] }> {
    return this.requestJson<{ items: ShopItemView[]; synthesis_recipes: SynthesizeRecipe[] }>(
      `/profiles/${encodeURIComponent(playerId)}/shop`,
      { method: 'GET' },
    )
  }

  async buyShopItem(
    playerId: string,
    itemId: string,
    quantity: number,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/shop/buy`,
      { method: 'POST', body: JSON.stringify({ item_id: itemId, quantity }) },
    )
  }

  async synthesizeMaterial(
    playerId: string,
    recipeId: string,
    quantity: number,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/materials/synthesize`,
      { method: 'POST', body: JSON.stringify({ recipe_id: recipeId, quantity }) },
    )
  }

  async getItemSources(
    playerId: string,
    resourceKey: string,
    deficit = 1,
  ): Promise<ItemSourceReport> {
    return this.requestJson<ItemSourceReport>(
      `/profiles/${encodeURIComponent(playerId)}/items/sources?resource=${encodeURIComponent(resourceKey)}&deficit=${deficit}`,
      { method: 'GET' },
    )
  }

  async useExpBooks(
    playerId: string,
    petId: string,
    targetLevels: number,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/pets/exp-books`,
      { method: 'POST', body: JSON.stringify({ pet_id: petId, target_levels: targetLevels }) },
    )
  }

  async awakenPetStar(
    playerId: string,
    petId: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/pets/awaken-star`,
      { method: 'POST', body: JSON.stringify({ pet_id: petId }) },
    )
  }

  async forgeRune(
    playerId: string,
    set: RuneSetKind,
    slot: number,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/runes/forge`,
      { method: 'POST', body: JSON.stringify({ set, slot }) },
    )
  }

  async upgradeRune(
    playerId: string,
    runeUid: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/runes/upgrade`,
      { method: 'POST', body: JSON.stringify({ rune_uid: runeUid }) },
    )
  }

  async equipRune(
    playerId: string,
    petId: string,
    runeUid: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/runes/equip`,
      { method: 'POST', body: JSON.stringify({ pet_id: petId, rune_uid: runeUid }) },
    )
  }

  async unequipRune(
    playerId: string,
    petId: string,
    slot: number,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/runes/unequip`,
      { method: 'POST', body: JSON.stringify({ pet_id: petId, slot }) },
    )
  }

  async autoEquipRunes(
    playerId: string,
    petId: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/runes/auto-equip`,
      { method: 'POST', body: JSON.stringify({ pet_id: petId }) },
    )
  }

  async sweepPveStage(
    playerId: string,
    stageId: string,
    petId: string,
    count: 1 | 3 | 5,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/pve/sweep`,
      { method: 'POST', body: JSON.stringify({ stage_id: stageId, pet_id: petId, count }) },
    )
  }

  async getTowerFloors(playerId: string, towerId: string): Promise<TowerOverviewPayload> {
    return this.requestJson<TowerOverviewPayload>(
      `/profiles/${encodeURIComponent(playerId)}/tower/${encodeURIComponent(towerId)}`,
      { method: 'GET' },
    )
  }

  async startTowerSession(
    playerId: string,
    towerId: string,
    floor: number,
    petId: string,
  ): Promise<StartTowerResponse> {
    return this.requestJson<StartTowerResponse>('/tower/start', {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, tower_id: towerId, floor, pet_id: petId }),
    })
  }

  async completeTowerSession(
    matchId: string,
    actions: Action[],
  ): Promise<{
    match_id: string
    winner: string | null
    reason: EndReason
    reward: Record<string, unknown> | null
    profile: PlayerProfile
  }> {
    return this.requestJson('/tower/complete', {
      method: 'POST',
      body: JSON.stringify({ match_id: matchId, actions }),
    })
  }

  async sweepTowerDaily(playerId: string): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson<ServerMutationResponse<Record<string, unknown>>>(
      `/profiles/${encodeURIComponent(playerId)}/tower/sweep`,
      { method: 'POST', body: JSON.stringify({}) },
    )
  }

  async getCheckinStatus(
    playerId: string,
  ): Promise<{ days: CheckInDayDef[]; current_day: number; claimed_today: boolean }> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/sanctuary/checkin`,
      { method: 'GET' },
    )
  }

  async claimCheckin(playerId: string): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/sanctuary/checkin`,
      { method: 'POST', body: JSON.stringify({}) },
    )
  }

  async startExpedition(
    playerId: string,
    slotId: string,
    petIds: string[],
    element: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/sanctuary/expeditions/start`,
      { method: 'POST', body: JSON.stringify({ slot_id: slotId, pet_ids: petIds, element }) },
    )
  }

  async claimExpedition(
    playerId: string,
    slotId: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/sanctuary/expeditions/claim`,
      { method: 'POST', body: JSON.stringify({ slot_id: slotId }) },
    )
  }

  async claimMail(
    playerId: string,
    mailId: string,
  ): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/mail/claim`,
      { method: 'POST', body: JSON.stringify({ mail_id: mailId }) },
    )
  }

  async claimAllMail(playerId: string): Promise<ServerMutationResponse<Record<string, unknown>>> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/mail/claim-all`,
      { method: 'POST', body: JSON.stringify({}) },
    )
  }

  async getFriends(playerId: string): Promise<FriendEntry[]> {
    return this.requestJson<FriendEntry[]>(
      `/profiles/${encodeURIComponent(playerId)}/friends`,
      { method: 'GET' },
    )
  }

  async addFriend(playerId: string, username: string): Promise<FriendEntry> {
    return this.requestJson<FriendEntry>(
      `/profiles/${encodeURIComponent(playerId)}/friends/add`,
      { method: 'POST', body: JSON.stringify({ username }) },
    )
  }

  async giftFriend(
    playerId: string,
    friendPlayerId: string,
  ): Promise<ServerMutationResponse<{ friend_player_id: string; friendship_points_gained: number }>> {
    return this.requestJson(
      `/profiles/${encodeURIComponent(playerId)}/friends/gift`,
      { method: 'POST', body: JSON.stringify({ friend_player_id: friendPlayerId }) },
    )
  }

  async getCoopBosses(): Promise<CoopBossDef[]> {
    return this.requestJson<CoopBossDef[]>('/coop/bosses', { method: 'GET' })
  }

  async getCoopRooms(): Promise<CoopRaidRoom[]> {
    return this.requestJson<CoopRaidRoom[]>('/coop/rooms', { method: 'GET' })
  }

  async createCoopRoom(playerId: string, bossId: string, petId: string): Promise<CoopRaidRoom> {
    return this.requestJson<CoopRaidRoom>('/coop/rooms', {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, boss_id: bossId, pet_id: petId }),
    })
  }

  async joinCoopRoom(roomId: string, playerId: string, petId: string): Promise<CoopRaidRoom> {
    return this.requestJson<CoopRaidRoom>(`/coop/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, pet_id: petId }),
    })
  }

  async recruitCoopAlly(
    roomId: string,
    playerId: string,
    allyId?: string,
  ): Promise<CoopRaidRoom> {
    return this.requestJson<CoopRaidRoom>(`/coop/rooms/${encodeURIComponent(roomId)}/ally`, {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, ally_id: allyId ?? null }),
    })
  }

  async postCoopPing(
    roomId: string,
    playerId: string,
    message: string,
    cell?: number,
  ): Promise<CoopRaidRoom> {
    return this.requestJson<CoopRaidRoom>(`/coop/rooms/${encodeURIComponent(roomId)}/ping`, {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, message, cell: cell ?? null }),
    })
  }

  async startCoopBattle(
    roomId: string,
    playerId: string,
    petId: string,
  ): Promise<StartCoopBattleResponse> {
    return this.requestJson<StartCoopBattleResponse>(
      `/coop/rooms/${encodeURIComponent(roomId)}/start`,
      { method: 'POST', body: JSON.stringify({ player_id: playerId, pet_id: petId }) },
    )
  }

  async completeCoopBattle(
    matchId: string,
    actions: Action[],
  ): Promise<{
    match_id: string
    damage_dealt: number
    chain_burst_bonus: number
    boss_defeated: boolean
    beri_gained: number
    tower_emblems_gained: number
    friendship_points_gained: number
    guardian_soul_gained: number
    room: CoopRaidRoom
    profile: PlayerProfile
  }> {
    return this.requestJson('/coop/complete', {
      method: 'POST',
      body: JSON.stringify({ match_id: matchId, actions }),
    })
  }

  private async requestJson<T>(path: string, init: RequestInit): Promise<T> {
    const authHeader: Record<string, string> = this.authToken
      ? { authorization: `Bearer ${this.authToken}` }
      : {}
    const res = await this.fetchImpl(this.v1Url(path), {
      ...init,
      cache: 'no-store',
      headers: {
        'content-type': 'application/json',
        ...authHeader,
        ...(init.headers ?? {}),
      },
    })
    const text = await res.text()
    let parsed: unknown = null
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = null
      }
    }
    if (!res.ok) {
      const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
      const serverMsg =
        typeof obj?.message === 'string'
          ? obj.message
          : typeof obj?.error === 'string'
            ? obj.error
            : `Yêu cầu máy chủ thất bại (HTTP ${res.status})`
      throw new ServerClientError(res.status, serverMsg)
    }
    return parsed as T
  }
}
