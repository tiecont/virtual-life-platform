import type { Action } from '../combat/wire'
import type { ProfileStore } from '../progression/adapter'
import type { ServerProgressionClient } from '../progression/server-client'
import {
  toLocalResolution,
  toLocalSwitches,
  toServerAction,
  type TeamEndReason,
} from '../pvp/perspective'
import { PvpWebSocketClient, type ServerWsMessage } from '../pvp/pvp-client'
import type { PvpPanel } from '../ui/pvp-panel'
import type { BattleRuntime } from './battle-runtime'
import type { AppState, ScreenMode } from './state'
import type { AppDomRefs } from './template'

export interface PvpControllerDeps {
  refs: AppDomRefs
  state: AppState
  serverClient: ServerProgressionClient
  profileStore: ProfileStore
  getPvpPanel: () => PvpPanel
  ensureBattleRuntime: () => Promise<BattleRuntime>
  getBattleRuntimeIfLoaded: () => BattleRuntime | null
  onShowScreen: (mode: ScreenMode) => void
  onShowError: (reason: unknown) => void
  onRenderHub: () => void
  onRenderHubIfPvpTab: () => void
}

function formatEndReasonLabel(reason: TeamEndReason): string {
  switch (reason) {
    case 'team_knockout':
      return 'Hạ gục toàn bộ đội hình'
    case 'turn_limit':
      return 'Hết lượt tối đa'
    case 'forfeit':
      return 'Đầu hàng'
    case 'disconnect_timeout':
      return 'Mất kết nối quá thời gian chờ'
    case 'afk_timeout':
      return 'Quá thời gian lượt liên tiếp'
  }
}

export function createPvpController(deps: PvpControllerDeps) {
  const { refs, state, serverClient, profileStore } = deps
  let pvpCountdownTimer: ReturnType<typeof setInterval> | null = null

  function startCountdown() {
    if (pvpCountdownTimer) clearInterval(pvpCountdownTimer)
    pvpCountdownTimer = setInterval(() => {
      if (!state.activePvpMatch || state.activePvpMatch.ended || state.battleKind !== 'pvp') {
        refs.pvpTimerEl.hidden = true
        return
      }
      const remSec = Math.max(0, Math.ceil((state.activePvpMatch.turnDeadlineMs - Date.now()) / 1000))
      refs.pvpTimerEl.hidden = false
      refs.pvpTimerEl.textContent = `Còn ${remSec}s`
      refs.pvpTimerEl.classList.toggle('is-urgent', remSec <= 7)
    }, 250)
  }

  function stopCountdown() {
    if (pvpCountdownTimer) {
      clearInterval(pvpCountdownTimer)
      pvpCountdownTimer = null
    }
    refs.pvpTimerEl.hidden = true
  }

  const wsClient = new PvpWebSocketClient({
    onStatusChange(connected) {
      deps.getPvpPanel().setWsConnected(connected)
      deps.onRenderHubIfPvpTab()
    },
    onTransportError(msg) {
      if (state.screenMode === 'battle' && state.battleKind === 'pvp') {
        refs.battleBanner.textContent = msg
        refs.battleBanner.hidden = false
      }
    },
    onMessage(msg) {
      handleServerMessage(msg)
    },
  })

  function handleServerMessage(msg: ServerWsMessage): void {
    const pvpPanel = deps.getPvpPanel()
    switch (msg.type) {
      case 'connected':
        if (msg.active_match_id && !state.activePvpMatch) {
          wsClient.reconnectMatch(msg.active_match_id)
        }
        break
      case 'queued':
        pvpPanel.setQueued({ mode: msg.mode, roomCode: msg.room_code, position: msg.position })
        if (state.screenMode === 'hub') deps.onRenderHub()
        break
      case 'queue_left':
        pvpPanel.setQueued(null)
        if (state.screenMode === 'hub') deps.onRenderHub()
        break
      case 'match_found':
      case 'match_resumed': {
        pvpPanel.setQueued(null)
        const { view, resolution, localBattle } = toLocalResolution(msg.battle, [], msg.your_side)
        state.battleKind = 'pvp'
        state.activePveMatch = null
        state.activePvpMatch = {
          matchId: msg.match_id,
          mode: msg.mode,
          yourSide: msg.your_side,
          opponentName: msg.opponent.display_name,
          opponentRating: msg.opponent.rating,
          turnDeadlineMs: msg.turn_deadline_ms,
          localBattle,
          pendingAction: false,
          ended: Boolean(localBattle.finished),
        }
        state.pvpAnimChain = Promise.resolve()
        void deps
          .ensureBattleRuntime()
          .then((runtime) => {
            runtime.unlockAudio()
            return runtime.enterPvp(view, resolution, localBattle, msg.type === 'match_resumed')
          })
          .then(() => {
            startCountdown()
          })
          .catch(deps.onShowError)
        break
      }
      case 'turn_resolved': {
        if (!state.activePvpMatch || state.activePvpMatch.matchId !== msg.match_id) return
        const match = state.activePvpMatch
        match.pendingAction = false
        match.turnDeadlineMs = msg.turn_deadline_ms
        const { view, resolution, localBattle } = toLocalResolution(
          msg.battle,
          msg.events,
          match.yourSide,
        )
        const localSwitches = toLocalSwitches(msg.switches, match.yourSide)
        match.localBattle = localBattle

        state.pvpAnimChain = state.pvpAnimChain.then(async () => {
          const runtime = await deps.ensureBattleRuntime()
          await runtime.playPvpTurn(view, resolution, localSwitches, localBattle)
        })
        break
      }
      case 'action_rejected':
        if (state.activePvpMatch && state.activePvpMatch.matchId === msg.match_id) {
          state.activePvpMatch.pendingAction = false
          deps.getBattleRuntimeIfLoaded()?.syncControls()
          deps.onShowError(`Nước đi bị từ chối: ${msg.reason}`)
        }
        break
      case 'opponent_disconnected':
        if (state.activePvpMatch && state.activePvpMatch.matchId === msg.match_id) {
          refs.battleBanner.textContent = `Đối thủ mất kết nối. Tự xử thắng sau ${msg.grace_secs}s nếu không quay lại.`
          refs.battleBanner.hidden = false
        }
        break
      case 'opponent_reconnected':
        if (state.activePvpMatch && state.activePvpMatch.matchId === msg.match_id) {
          refs.battleBanner.textContent = 'Đối thủ đã kết nối lại trận đấu!'
          refs.battleBanner.hidden = false
        }
        break
      case 'match_ended': {
        state.pveProfile = msg.profile
        profileStore.save(msg.profile)
        if (state.backendMode === 'server') {
          void serverClient
            .getMe()
            .then((me) => {
              state.pvpRating = me.rating
            })
            .catch(() => {})
        }
        if (!state.activePvpMatch || state.activePvpMatch.matchId !== msg.match_id) return
        const match = state.activePvpMatch
        match.ended = true
        match.pendingAction = false
        stopCountdown()
        refs.pvpForfeitBtn.hidden = true

        const { view, resolution, localBattle } = toLocalResolution(msg.battle, [], match.yourSide)
        match.localBattle = localBattle
        const wonLocal = msg.winner_side === null ? null : msg.winner_side === match.yourSide
        const deltaStr = msg.rating_delta >= 0 ? `+${msg.rating_delta}` : String(msg.rating_delta)
        const reasonText = formatEndReasonLabel(msg.reason)
        const title =
          wonLocal === true ? 'Chiến Thắng PvP!' : wonLocal === false ? 'Thất Bại PvP' : 'Hòa PvP'
        const detail = `${reasonText} · ELO ${msg.rating_before} → ${msg.rating_after} (${deltaStr}) · +${msg.beri_reward} Beri`

        state.pvpAnimChain = state.pvpAnimChain.then(async () => {
          const runtime = await deps.ensureBattleRuntime()
          runtime.presentPvpEnd(view, resolution, localBattle, title, detail)
        })
        break
      }
      case 'error':
        pvpPanel.setQueued(null)
        deps.onShowError(msg.message)
        if (state.screenMode === 'hub') deps.onRenderHub()
        break
      case 'pong':
        break
    }
  }

  return {
    wsClient,
    stopCountdown,
    sendAction(matchId: string, action: Action) {
      if (!state.activePvpMatch) return
      wsClient.sendAction(matchId, toServerAction(action, state.activePvpMatch.yourSide))
    },
    forfeitIfActive(): boolean {
      if (state.battleKind === 'pvp' && state.activePvpMatch && !state.activePvpMatch.ended) {
        wsClient.forfeit(state.activePvpMatch.matchId)
        return true
      }
      return false
    },
    returnToHub(): void {
      stopCountdown()
      if (state.battleKind === 'pvp' && state.activePvpMatch && !state.activePvpMatch.ended) {
        return
      }
      state.activePvpMatch = null
      deps.onShowScreen('hub')
    },
  }
}

export type PvpController = ReturnType<typeof createPvpController>
