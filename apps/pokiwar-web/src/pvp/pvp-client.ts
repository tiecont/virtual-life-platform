import type { Action, Envelope, Side } from '../combat/wire'
import type { PlayerProfile } from '../progression/adapter'
import type { PetSwitchNotice, PvpMode, TeamBattleView, TeamEndReason } from './perspective'

export interface OpponentMeta {
  player_id: string
  display_name: string
  rating: number
  is_bot: boolean
}

export type ServerWsMessage =
  | {
      type: 'connected'
      player_id: string
      display_name: string
      active_match_id: string | null
    }
  | {
      type: 'queued'
      mode: PvpMode
      room_code: string | null
      position: number
    }
  | { type: 'queue_left' }
  | {
      type: 'match_found'
      match_id: string
      mode: PvpMode
      your_side: Side
      opponent: OpponentMeta
      turn_timeout_secs: number
      turn_deadline_ms: number
      battle: TeamBattleView
    }
  | {
      type: 'match_resumed'
      match_id: string
      mode: PvpMode
      your_side: Side
      opponent: OpponentMeta
      turn_timeout_secs: number
      turn_deadline_ms: number
      battle: TeamBattleView
    }
  | {
      type: 'turn_resolved'
      match_id: string
      events: Envelope[]
      switches: PetSwitchNotice[]
      turn_deadline_ms: number
      battle: TeamBattleView
    }
  | {
      type: 'action_rejected'
      match_id: string
      reason: string
    }
  | {
      type: 'opponent_disconnected'
      match_id: string
      grace_secs: number
    }
  | {
      type: 'opponent_reconnected'
      match_id: string
    }
  | {
      type: 'match_ended'
      match_id: string
      mode: PvpMode
      winner_side: Side | null
      winner_id: string | null
      reason: TeamEndReason
      rating_before: number
      rating_after: number
      rating_delta: number
      beri_reward: number
      profile: PlayerProfile
      battle: TeamBattleView
    }
  | {
      type: 'error'
      code: string
      message: string
    }
  | {
      type: 'pong'
      ts: number | null
    }

export interface PvpSocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: { data: string }) => void) | null
  onerror: ((ev: unknown) => void) | null
  onclose: ((ev: unknown) => void) | null
}

export type PvpWsFactory = (url: string) => PvpSocketLike

export interface PvpClientHandlers {
  onStatusChange?(connected: boolean): void
  onMessage(message: ServerWsMessage): void
  onTransportError?(message: string): void
}

const MAX_PENDING_WS_COMMANDS = 32

export class PvpWebSocketClient {
  private ws: PvpSocketLike | null = null
  private currentUrl: string | null = null
  private urlProvider: (() => Promise<string | null>) | null = null
  private dialGeneration = 0
  private manualClose = false
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private reconnectAttempts = 0
  private pendingCommands: string[] = []

  constructor(
    private readonly handlers: PvpClientHandlers,
    private readonly wsFactory: PvpWsFactory = (url) =>
      new WebSocket(url) as unknown as PvpSocketLike,
  ) {}

  get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === 1
  }

  connect(wsUrl: string): void {
    if (
      this.ws &&
      !this.urlProvider &&
      this.currentUrl === wsUrl &&
      (this.ws.readyState === 0 || this.ws.readyState === 1)
    ) {
      return
    }
    this.disconnect()
    this.manualClose = false
    this.currentUrl = wsUrl
    this.urlProvider = null
    this.openSocket(wsUrl, this.dialGeneration)
  }

  connectWithUrlProvider(provider: () => Promise<string | null>): void {
    this.disconnect()
    this.manualClose = false
    this.currentUrl = null
    this.urlProvider = provider
    const gen = this.dialGeneration
    void this.openFromProvider(provider, gen)
  }

  disconnect(): void {
    this.dialGeneration += 1
    this.manualClose = true
    this.currentUrl = null
    this.urlProvider = null
    this.reconnectAttempts = 0
    this.pendingCommands = []
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.ws) {
      const sock = this.ws
      this.ws = null
      sock.onopen = null
      sock.onmessage = null
      sock.onerror = null
      sock.onclose = null
      try {
        sock.close(1000, 'client_disconnect')
      } catch {
        // Ignore socket close failures.
      }
    }
    this.handlers.onStatusChange?.(false)
  }

  joinQueue(options: {
    mode: PvpMode
    roomCode?: string
    vsBot?: boolean
    targetDefenderId?: string
  }): void {
    this.sendPayload({
      type: 'join_queue',
      mode: options.mode,
      room_code: options.roomCode || null,
      vs_bot: options.vsBot ?? false,
      target_defender_id: options.targetDefenderId || null,
    })
  }

  leaveQueue(): void {
    this.sendPayload({ type: 'leave_queue' })
  }

  sendAction(matchId: string, action: Action): void {
    this.sendPayload({ type: 'action', match_id: matchId, action })
  }

  forfeit(matchId: string): void {
    this.sendPayload({ type: 'forfeit', match_id: matchId })
  }

  reconnectMatch(matchId?: string): void {
    this.sendPayload({ type: 'reconnect', match_id: matchId ?? null })
  }

  private async openFromProvider(
    provider: () => Promise<string | null>,
    gen: number,
  ): Promise<void> {
    let wsUrl: string | null = null
    try {
      wsUrl = await provider()
    } catch {
      wsUrl = null
    }
    if (this.manualClose || this.dialGeneration !== gen || this.urlProvider !== provider) {
      return
    }
    if (!wsUrl) {
      this.scheduleReconnect(gen)
      return
    }
    this.openSocket(wsUrl, gen)
  }

  private scheduleReconnect(gen: number): void {
    if (this.manualClose || this.dialGeneration !== gen) return
    const provider = this.urlProvider
    const target = this.currentUrl
    if (!provider && !target) return
    const delayMs = Math.min(8000, 600 * 2 ** Math.min(this.reconnectAttempts, 4))
    this.reconnectAttempts += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.manualClose || this.dialGeneration !== gen) return
      if (provider && this.urlProvider === provider) {
        void this.openFromProvider(provider, gen)
      } else if (target && this.currentUrl === target) {
        this.openSocket(target, gen)
      }
    }, delayMs)
  }

  private openSocket(wsUrl: string, gen: number): void {
    const sock = this.wsFactory(wsUrl)
    this.ws = sock

    sock.onopen = () => {
      this.reconnectAttempts = 0
      this.handlers.onStatusChange?.(true)
      while (this.pendingCommands.length > 0 && sock.readyState === 1) {
        const next = this.pendingCommands.shift()
        if (next) sock.send(next)
      }
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = setInterval(() => {
        if (this.ws?.readyState === 1) {
          this.ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }))
        }
      }, 15_000)
    }

    sock.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as ServerWsMessage
        this.handlers.onMessage(parsed)
      } catch {
        this.handlers.onTransportError?.('Không đọc được gói tin PvP từ máy chủ')
      }
    }

    sock.onerror = () => {
      this.handlers.onTransportError?.('Lỗi kết nối WebSocket PvP')
    }

    sock.onclose = () => {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer)
        this.heartbeatTimer = null
      }
      if (this.ws === sock) {
        this.ws = null
      }
      this.handlers.onStatusChange?.(false)
      this.scheduleReconnect(gen)
    }
  }

  private sendPayload(payload: unknown): void {
    const encoded = JSON.stringify(payload)
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(encoded)
    } else {
      if (this.pendingCommands.length >= MAX_PENDING_WS_COMMANDS) {
        this.pendingCommands.shift()
      }
      this.pendingCommands.push(encoded)
    }
  }
}
