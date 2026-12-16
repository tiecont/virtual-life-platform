import type { WasmCombatAdapter } from '../combat/adapter'
import type { BattleDirector } from '../combat/director'
import { playback, wait, type Timing } from '../combat/timing'
import type { Action, Resolution, ViewState } from '../combat/wire'
import type { ReplayRecord } from '../progression/server-client'

export function buildReplayShareUrl(
  matchId: string,
  origin = typeof window !== 'undefined' ? window.location.origin : '',
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
): string {
  const encoded = encodeURIComponent(matchId)
  return `${origin}${pathname}?replay=${encoded}`
}

export async function copyReplayShareUrl(matchId: string): Promise<boolean> {
  const url = buildReplayShareUrl(matchId)
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url)
      return true
    } catch {
      return false
    }
  }
  return false
}

export interface ReplayPlayerState {
  active: boolean
  playing: boolean
  speed: 1 | 2
  roundIndex: number
  totalRounds: number
  actionIndex: number
  totalActions: number
  finished: boolean
  busy: boolean
  matchId: string | null
}

export interface ReplayPlayerCallbacks {
  timing: () => Timing
  onRoundStart: (config: Record<string, unknown>, roundIndex: number, totalRounds: number) => Promise<void>
  onPresent: (view: ViewState, resolution: Resolution) => void
  onStateChange: (state: ReplayPlayerState) => void
  onError: (err: unknown) => void
}

export class ReplayPlayer {
  private replay: ReplayRecord | null = null
  private roundIndex = 0
  private actionIndex = 0
  private playing = false
  private speed: 1 | 2 = 1
  private finished = false
  private busy = false
  private runToken = 0
  private view: ViewState | null = null
  private resolution: Resolution | null = null

  constructor(
    private readonly adapter: Pick<WasmCombatAdapter, 'setConfig' | 'start' | 'apply' | 'chooseAi'>,
    private readonly director: Pick<BattleDirector, 'play'>,
    private readonly callbacks: ReplayPlayerCallbacks,
  ) {}

  getState(): ReplayPlayerState {
    const round = this.replay?.rounds[this.roundIndex]
    return {
      active: Boolean(this.replay),
      playing: this.playing,
      speed: this.speed,
      roundIndex: this.roundIndex,
      totalRounds: this.replay?.rounds.length ?? 0,
      actionIndex: this.actionIndex,
      totalActions: round?.actions.length ?? 0,
      finished: this.finished,
      busy: this.busy,
      matchId: this.replay?.match_id ?? null,
    }
  }

  stop(): void {
    this.runToken += 1
    this.replay = null
    this.playing = false
    this.finished = false
    this.busy = false
    this.view = null
    this.resolution = null
    this.callbacks.onStateChange(this.getState())
  }

  togglePlay(): void {
    if (!this.replay || this.finished) return
    this.playing = !this.playing
    this.callbacks.onStateChange(this.getState())
    if (this.playing && !this.busy) {
      void this.autoLoop(this.runToken)
    }
  }

  toggleSpeed(): 1 | 2 {
    this.speed = this.speed === 1 ? 2 : 1
    this.callbacks.onStateChange(this.getState())
    return this.speed
  }

  async start(replay: ReplayRecord): Promise<void> {
    this.runToken += 1
    const token = this.runToken
    this.replay = replay
    this.roundIndex = 0
    this.actionIndex = 0
    this.finished = replay.rounds.length === 0
    this.playing = !this.finished
    this.callbacks.onStateChange(this.getState())
    if (this.finished) return

    await this.loadRound(0, token)
    if (token === this.runToken && this.playing && !this.finished) {
      void this.autoLoop(token)
    }
  }

  async stepNext(): Promise<void> {
    if (!this.replay || this.finished || this.busy) return
    const token = this.runToken
    this.playing = false
    this.callbacks.onStateChange(this.getState())
    await this.executeStep(token)
  }

  private async loadRound(index: number, token: number): Promise<void> {
    if (!this.replay) return
    const round = this.replay.rounds[index]
    if (!round) {
      this.finished = true
      this.playing = false
      this.callbacks.onStateChange(this.getState())
      return
    }
    this.busy = true
    this.roundIndex = index
    this.actionIndex = 0
    this.callbacks.onStateChange(this.getState())
    try {
      const configJson = JSON.stringify(round.config ?? {})
      this.adapter.setConfig(configJson)
      await this.callbacks.onRoundStart(round.config ?? {}, index, this.replay.rounds.length)
      if (token !== this.runToken) return
      const res = await this.adapter.start(BigInt(String(round.seed)))
      if (token !== this.runToken) return
      await this.presentResolution(res, token)
    } catch (err) {
      if (token === this.runToken) this.callbacks.onError(err)
      this.playing = false
    } finally {
      if (token === this.runToken) {
        this.busy = false
        this.callbacks.onStateChange(this.getState())
      }
    }
  }

  private async autoLoop(token: number): Promise<void> {
    while (token === this.runToken && this.replay && this.playing && !this.finished) {
      await wait(this.speed === 2 ? 120 : 280)
      if (token !== this.runToken || !this.playing || this.finished) break
      if (!this.busy) {
        await this.executeStep(token)
      }
    }
  }

  private async executeStep(token: number): Promise<void> {
    if (!this.replay || !this.resolution || !this.view || this.busy || this.finished) return
    const round = this.replay.rounds[this.roundIndex]
    if (!round) {
      this.finished = true
      this.playing = false
      this.callbacks.onStateChange(this.getState())
      return
    }

    if (this.view.phase.type !== 'playing') {
      if (this.roundIndex + 1 < this.replay.rounds.length) {
        await this.loadRound(this.roundIndex + 1, token)
      } else {
        this.finished = true
        this.playing = false
        this.callbacks.onStateChange(this.getState())
      }
      return
    }

    this.busy = true
    this.callbacks.onStateChange(this.getState())
    try {
      const nextRecorded: Action | undefined = round.actions[this.actionIndex]
      let actionToApply: Action | null = null
      if (nextRecorded && nextRecorded.actor === this.view.active_side) {
        actionToApply = nextRecorded
        this.actionIndex += 1
      } else if (this.view.active_side === 'opponent') {
        actionToApply = await this.adapter.chooseAi(this.resolution.state_json)
      } else if (nextRecorded) {
        actionToApply = nextRecorded
        this.actionIndex += 1
      }

      if (!actionToApply) {
        if (this.roundIndex + 1 < this.replay.rounds.length) {
          this.busy = false
          await this.loadRound(this.roundIndex + 1, token)
          return
        }
        this.finished = true
        this.playing = false
        return
      }

      const res = await this.adapter.apply(this.resolution.state_json, actionToApply)
      if (token !== this.runToken) return
      await this.presentResolution(res, token)

      if (this.view.phase.type !== 'playing' && this.roundIndex + 1 >= this.replay.rounds.length) {
        this.finished = true
        this.playing = false
      }
    } catch (err) {
      if (token === this.runToken) this.callbacks.onError(err)
      this.playing = false
    } finally {
      if (token === this.runToken) {
        this.busy = false
        this.callbacks.onStateChange(this.getState())
      }
    }
  }

  private async presentResolution(res: Resolution, token: number): Promise<void> {
    this.resolution = res
    this.view = JSON.parse(res.state_json) as ViewState
    try {
      await this.director.play(res.events, playback(this.callbacks.timing(), this.speed))
    } finally {
      if (token === this.runToken) {
        this.callbacks.onPresent(this.view, res)
      }
    }
  }
}
