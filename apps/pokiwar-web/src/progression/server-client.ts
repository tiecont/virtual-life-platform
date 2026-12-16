import {studio} from '../studio-config'
import type { Action, EndReason } from '../combat/wire'
import type {
  EvolutionOutcome,
  LevelUpOutcome,
  OrbOpenOutcome,
  PlayerProfile,
  StageWinOutcome,
  StorageLike,
} from './adapter'

export const SERVER_PROFILE_ID_KEY = 'pokiwar.pve.player_id.v1'

export interface ServerHealth {
  status: string
  service: string
  pets: number
  stages: number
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
  private readonly fetchImpl: typeof fetch

  constructor(options: ServerProgressionClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? defaultBaseUrl()).replace(/\/+$/, '')
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null
    this.storageKey = options.storageKey ?? SERVER_PROFILE_ID_KEY
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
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

  async ensureProfile(starterPetId = studio.defaults.starter): Promise<ServerProfileResponse> {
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

  private async requestJson<T>(path: string, init: RequestInit): Promise<T> {
    const res = await this.fetchImpl(this.v1Url(path), {
      ...init,
      cache: 'no-store',
      headers: {
        'content-type': 'application/json',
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
      const serverMsg =
        parsed &&
        typeof parsed === 'object' &&
        'error' in parsed &&
        typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : `Yêu cầu máy chủ thất bại (HTTP ${res.status})`
      throw new ServerClientError(res.status, serverMsg)
    }
    return parsed as T
  }
}
