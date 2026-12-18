import type { AssetManifestResolver } from '../assets/manifest-resolver'
import { WasmCombatAdapter } from '../combat/adapter'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_PETS_BY_ID,
  CATALOG_RAGE_SKILLS_BY_ID,
  CATALOG_STAGES,
  buildCatalogMatchConfig,
  getCardPresentation,
  getDefaultRivalPetId,
  getDefaultStarterPetId,
  getPet,
  getStage,
  petHasUltimate,
  toPetVisualSpec,
  type BoardImpact,
} from '../combat/catalog'
import {
  SHAPE_LABELS_VI,
  ULTIMATE_RULE_LABELS_VI,
  buildMiniBoardGrid,
  computePetFullSpecs,
  previewBoardImpactCells,
  previewBoardImpactCellsAtAnchor,
} from '../combat/pet-specs'
import { BattleDirector } from '../combat/director'
import { Duel } from '../combat/duel'
import type { Action, Card, PassiveView, RageSkillView, Resolution, ViewState } from '../combat/wire'
import {
  formatStageWinSummary,
  isStageUnlocked,
  type ProfileStore,
  type WasmProgressionAdapter,
} from '../progression/adapter'
import type {
  ReplayRecord,
  ServerProgressionClient,
  StartWorldBossResponse,
  WorldBossStatusResponse,
} from '../progression/server-client'
import type { PetSwitchNotice, TeamBattleView } from '../pvp/perspective'
import { Arena } from '../scene/arena'
import { CombatAudio, type AudioChannel } from '../scene/audio'
import { BOARD_X, BOARD_Y, H, TILE, W, gems } from '../scene/constants'
import { Cues } from '../scene/cues'
import { selectBoardCell } from '../ui/board-selection'
import { CardCutIn } from '../ui/card-cutin'
import { formatMatchupBadge } from '../ui/element-matchup'
import { Hud, resources } from '../ui/hud'
import { icon } from '../ui/icons'
import { bindSeedControls } from '../ui/seed-controls'
import type { PlayerSettingsState } from '../ui/settings-modal'
import type { Tuner } from '../ui/tuner'
import { copyReplayShareUrl, ReplayPlayer, type ReplayPlayerState } from './replay-player'
import { readSeedInput, type AppState, type ScreenMode } from './state'
import type { AppDomRefs } from './template'

export interface BattleRuntimeDeps {
  refs: AppDomRefs
  state: AppState
  tuner: Tuner
  assetResolver: AssetManifestResolver
  progression: WasmProgressionAdapter
  profileStore: ProfileStore
  serverClient: ServerProgressionClient
  onShowScreen: (mode: ScreenMode) => void
  onShowError: (reason: unknown) => void
  onSetHubNotice: (message: string) => void
  onRenderHubIfVisible: () => void
  onSendPvpAction: (matchId: string, action: Action) => void
  onStopPvpCountdown: () => void
  onWorldBossCompleted?: (status: WorldBossStatusResponse) => void
}

export class BattleRuntime {
  readonly arena: Arena
  readonly hud: Hud
  readonly audio: CombatAudio
  readonly cutIn: CardCutIn
  readonly cues: Cues
  readonly adapter: WasmCombatAdapter
  readonly director: BattleDirector
  readonly duel: Duel
  readonly replayPlayer: ReplayPlayer
  readonly ready: Promise<void>

  private rageButton: HTMLButtonElement | null = null
  private cardButtons: HTMLButtonElement[] = []
  private selected: number | undefined
  private pressed: number | undefined
  private pendingCardTarget: {
    slotIndex: number
    cardId: string
    cardName: string
    kind: 'select_row' | 'select_col' | 'select_zone'
    impact: BoardImpact
  } | null = null
  private reducedMotion = false
  private nextUnlockedStageId: string | null = null
  private autoBattle = false
  private hintTimer: number | null = null
  private autoTimer: number | null = null
  private battleLogEntries: string[] = []

  constructor(private readonly deps: BattleRuntimeDeps) {
    const { refs, state, tuner, assetResolver, progression, profileStore, serverClient } = deps

    this.arena = new Arena()
    this.arena.setAssetResolver(assetResolver)
    this.hud = new Hud(refs.root, this.arena)
    this.audio = new CombatAudio()
    this.cutIn = new CardCutIn(refs.cutInRoot, (id, petId) =>
      assetResolver.resolveCard(id, petId),
    )
    this.cues = new Cues(this.arena, this.hud, this.audio, this.cutIn, assetResolver)

    if (this.arena.isSoftwareRenderer) {
      refs.shaderToggle.checked = false
      this.cues.shaders.setEnabled(false)
    }
    refs.shaderToggle.onchange = () => {
      this.cues.shaders.setEnabled(refs.shaderToggle.checked)
    }

    const hitZone = {
      left: BOARD_X / W,
      top: BOARD_Y / H,
      width: (TILE * 8) / W,
      height: (TILE * 8) / H,
    }
    for (const [key, fraction] of Object.entries(hitZone)) {
      refs.board.style.setProperty(key, `${fraction * 100}%`)
    }

    this.adapter = new WasmCombatAdapter(
      buildCatalogMatchConfig(state.sandboxPlayerPetId, state.sandboxOpponentPetId),
    )
    this.director = new BattleDirector(
      (event, group, timing, wave) => {
        refs.root.dataset.cue = event.type
        if (event.type === 'swap_rejected' && !this.reducedMotion) {
          refs.board.classList.remove('is-swap-rejected')
          void refs.board.offsetWidth
          refs.board.classList.add('is-swap-rejected')
          window.setTimeout(() => refs.board.classList.remove('is-swap-rejected'), 220)
        }
        return this.cues.play(event, group, timing, wave)
      },
      () => this.syncControls(),
      {
        connectAttacks: (actor) => Boolean(this.arena.rigs[actor].performance),
        settled: (waves, attacking, timing) => this.hud.showTally(waves, attacking, timing),
        paid: (wave) => this.hud.payTally(wave),
      },
    )

    this.duel = new Duel(this.adapter, this.director, {
      timing: tuner.current,
      changed: () => this.syncControls(),
      started: (view) => {
        this.cancelCardTargeting()
        refs.result.hidden = true
        refs.error.hidden = true
        if (state.battleKind === 'pve' && state.activePveMatch) {
          state.activePveMatch.recorded = false
        }
        if (state.battleKind === 'world_boss' && state.activeWorldBossMatch) {
          state.activeWorldBossMatch.recorded = false
        }
        state.lastCompletedMatchId = null
        this.syncResultReplayButtons()
        this.resetPetContainers()
        this.hud.sync(view)
      },
      present: (view, resolution) => {
        this.applyPresentedResolution(view, resolution)
        if (view.phase.type !== 'ended') return

        refs.result.hidden = false
        refs.result.querySelector('strong')!.textContent =
          view.phase.winner === 'player'
            ? 'Chiến thắng'
            : view.phase.winner === 'opponent'
              ? 'Thất bại'
              : 'Hòa'
        const resultDetail = refs.result.querySelector('small')!
        resultDetail.textContent =
          view.phase.reason === 'turn_limit' ? 'Đã hết lượt' : 'Pet đã gục'

        if (state.battleKind === 'pve' && state.activePveMatch && !state.activePveMatch.recorded) {
          const finishedMatch = state.activePveMatch
          finishedMatch.recorded = true
          state.lastCompletedMatchId = finishedMatch.backend === 'server' ? finishedMatch.matchId : null
          this.syncResultReplayButtons()
          this.updateMusic()
          if (finishedMatch.backend === 'server' && finishedMatch.matchId) {
            const actions = [...this.duel.playerActions]
            void serverClient
              .completePveSession(finishedMatch.matchId, actions)
              .then((completed) => {
                state.pveProfile = completed.profile
                profileStore.save(completed.profile)
                if (completed.won && completed.outcome) {
                  const summary = formatStageWinSummary(completed.outcome)
                  resultDetail.textContent = `Server đã xác thực · ${summary}`
                  deps.onSetHubNotice(`Vượt ải thành công: ${summary}`)
                } else {
                  resultDetail.textContent = `Server đã xác thực (${completed.reason === 'turn_limit' ? 'Hết lượt' : 'Thất bại'})`
                }
                this.syncResultReplayButtons()
              })
              .catch(deps.onShowError)
          } else if (view.phase.winner === 'player' && state.pveProfile) {
            void progression
              .recordVictory(state.pveProfile, finishedMatch.stageId, finishedMatch.playerPetId)
              .then(({ profile, outcome }) => {
                state.pveProfile = profile
                profileStore.save(profile)
                const summary = formatStageWinSummary(outcome)
                resultDetail.textContent = summary
                deps.onSetHubNotice(`Vượt ải thành công: ${summary}`)
                this.syncResultReplayButtons()
              })
              .catch(deps.onShowError)
          }
        } else if (state.battleKind === 'world_boss') {
          void this.finalizeWorldBossMatch(true)
        } else if (state.battleKind === 'tower' && state.activeTowerMatch && !state.activeTowerMatch.recorded) {
          const tMatch = state.activeTowerMatch
          tMatch.recorded = true
          this.updateMusic()
          if (tMatch.backend === 'server' && tMatch.matchId) {
            const actions = [...this.duel.playerActions]
            void serverClient
              .completeTowerSession(tMatch.matchId, actions)
              .then((res) => {
                state.pveProfile = res.profile
                profileStore.save(res.profile)
                if (res.winner === 'player' && res.reward) {
                  const r = res.reward as { beri_gained?: number; tower_emblems_gained?: number; exp_books_gained?: number; bonus_rune_uid?: string | null }
                  const msg = `Vượt Tháp Tầng ${tMatch.floor}! +${r.beri_gained ?? 0} Beri · +${r.tower_emblems_gained ?? 0} Ấn Ký · +${r.exp_books_gained ?? 0} Sách EXP${r.bonus_rune_uid ? ' · +1 Cổ Ngữ Hiếm!' : ''}`
                  resultDetail.textContent = `Server đã xác thực · ${msg}`
                  deps.onSetHubNotice(msg)
                } else {
                  resultDetail.textContent = 'Server đã xác thực · Chưa vượt được tầng Tháp — kiểm tra mẹo khắc chế Boss!'
                }
                this.syncResultReplayButtons()
              })
              .catch(deps.onShowError)
          } else if (view.phase.winner === 'player' && state.pveProfile) {
            void progression
              .commercialMutate<Record<string, unknown>>(state.pveProfile, {
                kind: 'record_tower_victory',
                tower_id: tMatch.towerId,
                floor: tMatch.floor,
              })
              .then(({ profile, outcome }) => {
                state.pveProfile = profile
                profileStore.save(profile)
                const msg = `Vượt Tháp Tầng ${tMatch.floor}! +${String(outcome.beri_gained ?? 0)} Beri · +${String(outcome.tower_emblems_gained ?? 0)} Ấn Ký`
                resultDetail.textContent = msg
                deps.onSetHubNotice(msg)
              })
              .catch(deps.onShowError)
          }
        } else if (state.battleKind === 'coop' && state.activeCoopMatch && !state.activeCoopMatch.recorded) {
          void this.finalizeCoopBattleMatch()
        } else {
          this.syncResultReplayButtons()
        }
      },
      error: deps.onShowError,
    })

    this.replayPlayer = new ReplayPlayer(this.adapter, this.director, {
      timing: () => tuner.settings,
      onRoundStart: async (config, roundIndex, totalRounds) => {
        const petsArr = Array.isArray(config.pets) ? (config.pets as Array<{ id?: string; stats?: { id?: string } }>) : []
        const fallbackLeft = getDefaultStarterPetId()
        const leftId = petsArr[0]?.id ?? petsArr[0]?.stats?.id ?? fallbackLeft
        const rightId = petsArr[1]?.id ?? petsArr[1]?.stats?.id ?? getDefaultRivalPetId(leftId)
        await this.arena.setPets(toPetVisualSpec(getPet(leftId)), toPetVisualSpec(getPet(rightId)), 'default')
        this.resetPetContainers()
        if (totalRounds > 1) {
          refs.battleBanner.textContent = `Replay · Hiệp ${roundIndex + 1}/${totalRounds}`
          refs.battleBanner.hidden = false
        }
      },
      onPresent: (view, resolution) => {
        this.applyPresentedResolution(view, resolution)
        if (view.phase.type === 'ended' && this.replayPlayer.getState().finished) {
          refs.result.hidden = false
          refs.result.querySelector('strong')!.textContent =
            view.phase.winner === 'player'
              ? 'Kết thúc Replay: Bên Trái Thắng'
              : view.phase.winner === 'opponent'
                ? 'Kết thúc Replay: Bên Phải Thắng'
                : 'Kết thúc Replay: Hòa'
          refs.result.querySelector('small')!.textContent =
            view.phase.reason === 'turn_limit' ? 'Đã hết lượt' : 'Pet đã gục'
          this.syncResultReplayButtons()
        }
      },
      onStateChange: (rpState) => {
        this.syncReplayBar(rpState)
        this.syncControls()
      },
      onError: deps.onShowError,
    })

    this.bindControls()
    this.updateMusic()
    this.ready = this.arena.open(refs.canvasMount, () => tuner.settings.pet_idle, {
      player: toPetVisualSpec(getPet(state.sandboxPlayerPetId)),
      opponent: toPetVisualSpec(getPet(state.sandboxOpponentPetId)),
    })
  }

  isBusy(): boolean {
    return this.duel.busy
  }

  unlockAudio(): void {
    void this.audio.unlock()
  }

  applyPlayerSettings(settings: PlayerSettingsState): void {
    const { refs } = this.deps
    this.reducedMotion = settings.reducedMotion
    this.audio.setVolume('music', settings.musicVolume / 100)
    this.audio.setMuted('music', settings.musicMuted)
    this.audio.setVolume('effects', settings.sfxVolume / 100)
    this.audio.setMuted('effects', settings.sfxMuted)
    const shadersOn = settings.shaderVfx && !this.arena.isSoftwareRenderer
    this.cues.shaders.setEnabled(shadersOn)
    this.arena.setBattleEffects(!settings.reducedMotion)
    refs.shaderToggle.checked = shadersOn
    refs.battleSpeedCycleBtn.textContent = `Tốc độ: ${settings.speed.toFixed(1)}x`
    const musicVol = refs.root.querySelector<HTMLInputElement>('[data-volume="music"]')
    const effectsVol = refs.root.querySelector<HTMLInputElement>('[data-volume="effects"]')
    const musicMute = refs.root.querySelector<HTMLButtonElement>('[data-mute="music"]')
    const effectsMute = refs.root.querySelector<HTMLButtonElement>('[data-mute="effects"]')
    if (musicVol) musicVol.value = String(settings.musicVolume)
    if (effectsVol) effectsVol.value = String(settings.sfxVolume)
    musicMute?.setAttribute('aria-pressed', String(settings.musicMuted))
    effectsMute?.setAttribute('aria-pressed', String(settings.sfxMuted))
  }

  private syncElementMatchup(leftPetId: string, rightPetId: string): void {
    const { refs } = this.deps
    const left = getPet(leftPetId)
    const right = getPet(rightPetId)
    const badge = formatMatchupBadge(left.element, right.element)
    refs.elementMatchupEl.className = `matchup-pill is-${badge.kind}`
    refs.elementMatchupEl.textContent = badge.label
    refs.elementMatchupEl.hidden = false
  }

  updateMusic(): void {
    const { state, assetResolver } = this.deps
    const inBattle =
      state.screenMode === 'battle' &&
      (state.battleKind !== 'pve' || Boolean(state.activePveMatch && !state.activePveMatch.recorded))
    const region =
      inBattle && state.battleKind === 'pve' && state.activePveMatch
        ? getStage(state.activePveMatch.stageId).region_id
        : undefined
    this.audio.setMusic(assetResolver.resolveMusic(region, inBattle ? 'battle' : 'map'))
  }

  playEvolutionCue(): void {
    const clip = this.deps.assetResolver.resolveSharedAudio('sfx_evolve_win')
    if (clip) void this.audio.playClipOrCue(clip, 'card', this.deps.tuner.settings)
  }

  async reloadAssets(): Promise<void> {
    this.audio.clearCache()
    await this.arena.reloadAssets()
    this.updateMusic()
  }

  async startPve(stageId: string): Promise<void> {
    const { refs, state, progression, serverClient } = this.deps
    if (!state.pveProfile) return
    await this.ready
    this.unlockAudio()

    const playerPetId =
      state.pveProfile.active_pet_id ??
      Object.keys(state.pveProfile.owned_pets)[0] ??
      state.sandboxPlayerPetId
    const stage = getStage(stageId)

    this.replayPlayer.stop()
    state.activeReplayMatchId = null
    state.battleKind = 'pve'
    state.activePvpMatch = null
    state.activeWorldBossMatch = null
    this.deps.onStopPvpCountdown()
    refs.pvpForfeitBtn.hidden = true
    refs.worldBossCashoutBtn.hidden = true
    refs.sandboxBar.hidden = true
    refs.replayBar.hidden = true
    refs.teamStrip.hidden = true
    refs.battleBanner.hidden = true
    refs.battleBadge.textContent = `PvE · ${stage.name}`

    const playerId = state.account?.player_id ?? serverClient.getSavedPlayerId()
    if (state.backendMode === 'server' && playerId) {
      const started = await serverClient.startPveSession(playerId, stageId, playerPetId)
      const serverSeed = BigInt(started.seed)
      state.activePveMatch = {
        stageId,
        playerPetId: started.player_pet_id,
        matchId: started.match_id,
        seed: serverSeed,
        backend: 'server',
        recorded: false,
      }
      this.adapter.setConfig(JSON.stringify(started.config))
      this.deps.onShowScreen('battle')
      await this.arena.setPets(
        toPetVisualSpec(getPet(started.player_pet_id)),
        toPetVisualSpec(getPet(stage.enemy_pet_id)),
        stage.region_id,
      )
      this.syncElementMatchup(started.player_pet_id, stage.enemy_pet_id)
      this.updateMusic()
      refs.seed.value = started.seed
      await this.duel.start(serverSeed)
      return
    }

    const configJson = await progression.buildPveMatchConfig(
      state.pveProfile,
      stageId,
      playerPetId,
    )
    const nextSeed = readSeedInput(refs.seed)
    state.activePveMatch = {
      stageId,
      playerPetId,
      matchId: null,
      seed: nextSeed,
      backend: 'local',
      recorded: false,
    }
    this.adapter.setConfig(configJson)
    this.deps.onShowScreen('battle')
    await this.arena.setPets(
      toPetVisualSpec(getPet(playerPetId)),
      toPetVisualSpec(getPet(stage.enemy_pet_id)),
      stage.region_id,
    )
    this.syncElementMatchup(playerPetId, stage.enemy_pet_id)
    this.updateMusic()
    refs.seed.value = String(nextSeed + 1n)
    await this.duel.start(nextSeed)
  }

  async startSandbox(
    playerPetId = this.deps.refs.sandboxPlayerSelect.value,
    opponentPetId = this.deps.refs.sandboxOpponentSelect.value,
  ): Promise<void> {
    const { refs, state } = this.deps
    await this.ready
    this.unlockAudio()
    state.sandboxPlayerPetId = playerPetId
    state.sandboxOpponentPetId = opponentPetId
    refs.sandboxPlayerSelect.value = playerPetId
    refs.sandboxOpponentSelect.value = opponentPetId
    this.replayPlayer.stop()
    state.activeReplayMatchId = null
    state.battleKind = 'sandbox'
    state.activePveMatch = null
    state.activePvpMatch = null
    state.activeWorldBossMatch = null
    this.deps.onStopPvpCountdown()
    refs.pvpForfeitBtn.hidden = true
    refs.worldBossCashoutBtn.hidden = true
    refs.teamStrip.hidden = true
    refs.battleBanner.hidden = true
    refs.replayBar.hidden = true
    refs.sandboxBar.hidden = false
    const totalCount = refs.sandboxPlayerSelect.querySelectorAll('option').length
    refs.battleBadge.textContent = `Sandbox (${totalCount} Pet)`
    this.deps.onShowScreen('battle')
    await this.applySandboxPets()
  }

  async applySandboxPets(): Promise<void> {
    const { refs, state } = this.deps
    if (this.duel.busy) return
    state.sandboxPlayerPetId = refs.sandboxPlayerSelect.value
    state.sandboxOpponentPetId = refs.sandboxOpponentSelect.value
    this.adapter.setConfig(
      buildCatalogMatchConfig(state.sandboxPlayerPetId, state.sandboxOpponentPetId),
    )
    await this.arena.setPets(
      toPetVisualSpec(getPet(state.sandboxPlayerPetId)),
      toPetVisualSpec(getPet(state.sandboxOpponentPetId)),
      'default',
    )
    this.syncElementMatchup(state.sandboxPlayerPetId, state.sandboxOpponentPetId)
    this.updateMusic()
    await this.duel.start(readSeedInput(refs.seed))
  }

  async enterPvp(
    view: ViewState,
    resolution: Resolution,
    localBattle: TeamBattleView,
    isResumed: boolean,
  ): Promise<void> {
    const { refs, state } = this.deps
    await this.ready
    this.replayPlayer.stop()
    state.activeReplayMatchId = null
    state.activeWorldBossMatch = null
    this.deps.onShowScreen('battle')
    this.cancelCardTargeting()
    refs.sandboxBar.hidden = true
    refs.replayBar.hidden = true
    refs.result.hidden = true
    refs.error.hidden = true
    refs.worldBossCashoutBtn.hidden = true
    refs.pvpForfeitBtn.hidden = false
    refs.battleBanner.hidden = !isResumed
    if (isResumed) refs.battleBanner.textContent = 'Đã khôi phục trận PvP đang diễn ra!'

    const oppName = state.activePvpMatch?.opponentName ?? 'Đối thủ'
    refs.battleBadge.textContent = `PvP ${localBattle.mode.toUpperCase()} vs ${oppName} (${state.activePvpMatch?.opponentRating ?? 1000})`

    const leftId = localBattle.rosters[0][localBattle.active_indices[0]].pet_id
    const rightId = localBattle.rosters[1][localBattle.active_indices[1]].pet_id
    await this.arena.setPets(
      toPetVisualSpec(getPet(leftId)),
      toPetVisualSpec(getPet(rightId)),
      'default',
    )
    this.syncElementMatchup(leftId, rightId)
    this.resetPetContainers()
    this.updateMusic()
    this.renderTeamRosterStrip(localBattle)
    this.applyPresentedResolution(view, resolution)
    this.syncControls()
  }

  async playPvpTurn(
    view: ViewState,
    resolution: Resolution,
    localSwitches: PetSwitchNotice[],
    localBattle: TeamBattleView,
  ): Promise<void> {
    const { refs, tuner } = this.deps
    await this.director.play(resolution.events, tuner.current())
    if (localSwitches.length > 0) {
      const leftId = localBattle.rosters[0][localBattle.active_indices[0]].pet_id
      const rightId = localBattle.rosters[1][localBattle.active_indices[1]].pet_id
      await this.arena.setPets(
        toPetVisualSpec(getPet(leftId)),
        toPetVisualSpec(getPet(rightId)),
        'default',
      )
      this.syncElementMatchup(leftId, rightId)
      this.resetPetContainers()
      refs.battleBanner.textContent = `Vòng ${localBattle.round_number}: Pet kế tiếp ra sân!`
      refs.battleBanner.hidden = false
    }
    this.renderTeamRosterStrip(localBattle)
    this.applyPresentedResolution(view, resolution)
    this.syncControls()
  }

  presentPvpEnd(
    view: ViewState,
    resolution: Resolution,
    localBattle: TeamBattleView,
    title: string,
    detail: string,
  ): void {
    const { refs, state } = this.deps
    state.lastCompletedMatchId = state.activePvpMatch?.matchId ?? null
    this.renderTeamRosterStrip(localBattle)
    this.applyPresentedResolution(view, resolution)
    refs.result.hidden = false
    refs.result.querySelector('strong')!.textContent = title
    refs.result.querySelector('small')!.textContent = detail
    this.syncResultReplayButtons()
    this.syncControls()
  }

  async startReplay(replay: ReplayRecord): Promise<void> {
    const { refs, state } = this.deps
    await this.ready
    this.replayPlayer.stop()
    state.battleKind = 'replay'
    state.activePveMatch = null
    state.activePvpMatch = null
    state.activeWorldBossMatch = null
    state.activeReplayMatchId = replay.match_id
    state.lastCompletedMatchId = replay.match_id
    this.deps.onStopPvpCountdown()
    refs.pvpForfeitBtn.hidden = true
    refs.worldBossCashoutBtn.hidden = true
    refs.sandboxBar.hidden = true
    refs.teamStrip.hidden = true
    refs.battleBanner.hidden = true
    refs.result.hidden = true
    refs.error.hidden = true
    refs.replayBar.hidden = false
    refs.battleBadge.textContent = `Replay · ${replay.player_a_name} vs ${replay.player_b_name}`
    this.deps.onShowScreen('battle')
    this.updateMusic()
    await this.replayPlayer.start(replay)
  }

  async startWorldBoss(started: StartWorldBossResponse): Promise<void> {
    const { refs, state } = this.deps
    await this.ready
    this.unlockAudio()

    const boss = getPet(started.boss_pet_id)
    const bossStage = CATALOG_STAGES.find((s) => s.enemy_pet_id === started.boss_pet_id)
    const serverSeed = BigInt(started.seed)

    this.replayPlayer.stop()
    state.activeReplayMatchId = null
    state.battleKind = 'world_boss'
    state.activePveMatch = null
    state.activePvpMatch = null
    state.activeWorldBossMatch = {
      matchId: started.match_id,
      bossPetId: started.boss_pet_id,
      playerPetId: started.player_pet_id,
      seed: serverSeed,
      recorded: false,
    }
    this.deps.onStopPvpCountdown()
    refs.pvpForfeitBtn.hidden = true
    refs.sandboxBar.hidden = true
    refs.replayBar.hidden = true
    refs.teamStrip.hidden = true
    refs.worldBossCashoutBtn.hidden = false
    refs.worldBossCashoutBtn.disabled = true
    refs.battleBadge.textContent = `Boss Thế Giới · ${boss.name}`
    refs.battleBanner.textContent = `Raid Boss Thế Giới: ${boss.name} (12.000 HP · Tối đa 20 lượt). Sau ít nhất 1 nước đi hợp lệ bạn có thể nhấn "Chốt Sát Thương Raid".`
    refs.battleBanner.hidden = false

    this.adapter.setConfig(JSON.stringify(started.config))
    this.deps.onShowScreen('battle')
    await this.arena.setPets(
      toPetVisualSpec(getPet(started.player_pet_id)),
      toPetVisualSpec(boss),
      bossStage?.region_id ?? 'region_5',
    )
    this.syncElementMatchup(started.player_pet_id, boss.id)
    this.updateMusic()
    refs.seed.value = started.seed
    await this.duel.start(serverSeed)
  }

  private async finalizeWorldBossMatch(naturalEnd: boolean): Promise<void> {
    const { refs, state, serverClient, profileStore } = this.deps
    const active = state.activeWorldBossMatch
    if (!active || active.recorded || this.duel.playerActions.length < 1) return

    active.recorded = true
    refs.worldBossCashoutBtn.hidden = true
    refs.worldBossCashoutBtn.disabled = true
    state.lastCompletedMatchId = active.matchId
    this.syncControls()

    try {
      const completed = await serverClient.completeWorldBossSession(active.matchId, [
        ...this.duel.playerActions,
      ])
      state.pveProfile = completed.profile
      profileStore.save(completed.profile)

      refs.result.hidden = false
      refs.result.querySelector('strong')!.textContent = completed.defeated_boss
        ? 'Hạ Gục Boss Thế Giới!'
        : naturalEnd
          ? 'Kết Thúc Lượt Raid Boss'
          : 'Đã Chốt Sát Thương Raid'

      const rewardParts = [
        `Server đã xác thực · ${completed.damage_dealt.toLocaleString('vi-VN')} sát thương`,
        `+${completed.rewards.beri_gained} Beri`,
      ]
      if (completed.rewards.spirit_essence_gained > 0) {
        rewardParts.push(`+${completed.rewards.spirit_essence_gained} Linh Thể`)
      }
      if (completed.rewards.guardian_soul_gained > 0) {
        rewardParts.push(`+${completed.rewards.guardian_soul_gained} Hồn Hộ Vệ`)
      }
      if (completed.rewards.golden_hour) {
        rewardParts.push('Giờ Vàng x1.5')
      }
      refs.result.querySelector('small')!.textContent = rewardParts.join(' · ')
      this.syncResultReplayButtons()
      this.updateMusic()
      this.deps.onSetHubNotice(
        `Raid Boss Thế Giới: gây ${completed.damage_dealt.toLocaleString('vi-VN')} sát thương (+${completed.rewards.beri_gained} Beri)`,
      )
      this.deps.onWorldBossCompleted?.(completed.status)
    } catch (err) {
      active.recorded = false
      this.syncControls()
      this.deps.onShowError(err)
    }
  }

  stopReplay(): void {
    this.replayPlayer.stop()
    this.deps.state.activeReplayMatchId = null
    this.deps.refs.replayBar.hidden = true
  }

  private syncReplayBar(rp: ReplayPlayerState): void {
    const { refs, state } = this.deps
    refs.replayBar.hidden = !rp.active || state.battleKind !== 'replay'
    if (!rp.active) return
    refs.replayProgressEl.textContent = rp.finished
      ? `Hoàn tất · Hiệp ${rp.roundIndex + 1}/${rp.totalRounds} · Bước ${rp.actionIndex}/${rp.totalActions}`
      : `Hiệp ${rp.roundIndex + 1}/${rp.totalRounds} · Bước ${rp.actionIndex}/${rp.totalActions}`
    refs.replayToggleBtn.textContent = rp.playing ? 'Tạm dừng' : 'Phát tiếp'
    refs.replayToggleBtn.disabled = rp.finished
    refs.replayStepBtn.disabled = rp.finished || rp.busy
    refs.replaySpeedBtn.textContent = `Tốc độ: ${rp.speed}x`
  }

  private syncResultReplayButtons(): void {
    const { refs, state } = this.deps
    const matchId = state.lastCompletedMatchId
    const show = Boolean(matchId) && state.backendMode === 'server'
    refs.resultWatchReplayBtn.hidden = !show || state.battleKind === 'replay'
    refs.resultCopyReplayBtn.hidden = !show

    const canRetry =
      (state.battleKind === 'pve' && Boolean(state.activePveMatch)) ||
      state.battleKind === 'sandbox'
    refs.resultRetryBtn.hidden = !canRetry

    this.nextUnlockedStageId = null
    if (state.battleKind === 'pve' && state.activePveMatch && state.pveProfile) {
      const idx = CATALOG_STAGES.findIndex((s) => s.id === state.activePveMatch!.stageId)
      const nextStage = idx >= 0 ? CATALOG_STAGES[idx + 1] : undefined
      if (nextStage && isStageUnlocked(state.pveProfile, nextStage)) {
        this.nextUnlockedStageId = nextStage.id
        refs.resultNextStageBtn.textContent = `Ải Tiếp: ${nextStage.name} →`
      }
    }
    refs.resultNextStageBtn.hidden = !this.nextUnlockedStageId
  }

  syncControls(): void {
    const { refs, state } = this.deps
    const canInput = this.canAcceptInput()
    const busy =
      state.battleKind === 'pvp'
        ? Boolean(state.activePvpMatch?.pendingAction || this.director.running)
        : this.duel.busy

    refs.board.dataset.locked = String(!canInput)
    refs.board.setAttribute('aria-busy', String(!canInput && busy))
    if (!canInput) {
      this.selection()
      this.pressed = undefined
    }
    for (const button of refs.cells) button.disabled = !canInput

    const res = this.currentResolutionLike()
    if (this.rageButton) {
      this.rageButton.disabled = !canInput || !res?.rage_skill?.available
    }
    for (const [index, button] of this.cardButtons.entries()) {
      button.disabled = !canInput || !res?.cards[index]?.available
    }

    refs.refillResourcesBtn.hidden = state.battleKind !== 'sandbox'
    refs.refillResourcesBtn.disabled = state.battleKind !== 'sandbox' || !canInput
    refs.swapSidesBtn.disabled = state.battleKind !== 'sandbox' || this.duel.busy
    const showWorldBossCashout =
      state.battleKind === 'world_boss' &&
      Boolean(state.activeWorldBossMatch) &&
      !state.activeWorldBossMatch?.recorded
    refs.worldBossCashoutBtn.hidden = !showWorldBossCashout
    refs.worldBossCashoutBtn.disabled =
      !showWorldBossCashout || !canInput || this.duel.playerActions.length < 1
    refs.start.disabled = this.duel.busy || state.battleKind === 'pvp'
    refs.replay.disabled =
      this.duel.busy || this.duel.seed === undefined || state.battleKind === 'pvp'

    this.deps.onRenderHubIfVisible()
  }

  private canAcceptInput(): boolean {
    const { state } = this.deps
    if (state.battleKind === 'replay') return false
    if (state.battleKind === 'world_boss' && state.activeWorldBossMatch?.recorded) return false
    if (state.battleKind === 'pvp') {
      return Boolean(
        state.activePvpMatch &&
          !state.activePvpMatch.ended &&
          !state.activePvpMatch.pendingAction &&
          !this.director.running &&
          state.activePvpMatch.localBattle.state.phase.type === 'playing' &&
          state.activePvpMatch.localBattle.state.active_side === 'player',
      )
    }
    return this.duel.canInput
  }

  private currentResolutionLike(): { cards: Card[]; rage_skill: RageSkillView | null } | null {
    const { state } = this.deps
    if (state.battleKind === 'pvp' && state.activePvpMatch) {
      return state.activePvpMatch.localBattle.action_views
    }
    if (this.duel.resolution) {
      return {
        cards: this.duel.resolution.cards,
        rage_skill: this.duel.resolution.rage_skill ?? null,
      }
    }
    return null
  }

  private resetPetContainers(): void {
    for (const pet of Object.values(this.arena.pets)) {
      pet.angle = 0
      pet.alpha = 1
      pet.scale.set(1)
    }
  }

  private applyPresentedResolution(view: ViewState, resolution: Resolution): void {
    const { refs } = this.deps
    this.hud.sync(view)
    if (resolution.passives) this.hud.setPassives(resolution.passives)
    this.arena.pieces.alpha = 1
    this.arena.replace(view.board.flat())
    this.updateLabels(view)
    this.updateHazards(view)
    this.updateCards(resolution)
    this.appendBattleLog(resolution)
    this.scheduleQoLTimers(view)
    refs.eventLogEl.textContent = this.director.played
      .map(
        ({ seq, group, blocking, event }) =>
          `${String(seq).padStart(2, '0')}  ${String(group).padStart(2, '0')}  ${blocking ? 'B' : '-'}  ${event.type}`,
      )
      .join('\n')
    refs.root.dataset.hash = resolution.state_hash
  }

  private clearBoardHighlights(): void {
    for (const cell of this.deps.refs.cells) {
      cell.classList.remove('is-hint', 'is-pattern-preview', 'is-pattern-anchor')
    }
  }

  private updateHazards(view: ViewState): void {
    const { refs } = this.deps
    const map = new Map<number, string>()
    for (const [cell, hazard] of view.hazards ?? []) {
      if (hazard.type === 'frozen') map.set(cell, '❄')
      else if (hazard.type === 'bomb') map.set(cell, '💣')
      else if (hazard.type === 'countdown_bomb') map.set(cell, `💣${hazard.turns}`)
    }
    for (let i = 0; i < refs.cells.length; i++) {
      const badge = map.get(i)
      refs.cells[i].dataset.hazard = badge ?? ''
      refs.cells[i].textContent = badge ?? ''
    }
  }

  private findSimpleHintSwap(view: ViewState): [number, number] | null {
    const frozen = new Set((view.hazards ?? []).filter(([, h]) => h.type === 'frozen').map(([c]) => c))
    const flat = view.board.flat()
    const makesMatch = (grid: (string | null)[]) => {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 6; c++) {
          const v = grid[r * 8 + c]
          if (v && v === grid[r * 8 + c + 1] && v === grid[r * 8 + c + 2]) return true
        }
      }
      for (let c = 0; c < 8; c++) {
        for (let r = 0; r < 6; r++) {
          const v = grid[r * 8 + c]
          if (v && v === grid[(r + 1) * 8 + c] && v === grid[(r + 2) * 8 + c]) return true
        }
      }
      return false
    }
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const a = r * 8 + c
        if (frozen.has(a)) continue
        for (const [dr, dc] of [[0, 1], [1, 0]]) {
          const nr = r + dr
          const nc = c + dc
          if (nr >= 8 || nc >= 8) continue
          const b = nr * 8 + nc
          if (frozen.has(b) || flat[a] === flat[b]) continue
          const copy = [...flat]
          ;[copy[a], copy[b]] = [copy[b], copy[a]]
          if (makesMatch(copy)) return [a, b]
        }
      }
    }
    return null
  }

  private scheduleQoLTimers(view: ViewState): void {
    if (this.hintTimer !== null) {
      window.clearTimeout(this.hintTimer)
      this.hintTimer = null
    }
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer)
      this.autoTimer = null
    }
    this.clearBoardHighlights()
    if (view.phase.type !== 'playing' || !this.canAcceptInput()) return

    // 5-second Auto-Hint when player idles
    this.hintTimer = window.setTimeout(() => {
      if (!this.canAcceptInput()) return
      const pair = this.findSimpleHintSwap(view)
      if (pair) {
        this.deps.refs.cells[pair[0]]?.classList.add('is-hint')
        this.deps.refs.cells[pair[1]]?.classList.add('is-hint')
      }
    }, 5000)

    // Optional Auto-Battle in PvE / Tower / Co-op / Sandbox
    if (this.autoBattle && this.deps.state.battleKind !== 'pvp' && this.deps.state.battleKind !== 'replay') {
      this.autoTimer = window.setTimeout(() => {
        if (!this.autoBattle || !this.canAcceptInput() || !this.duel.resolution) return
        void this.adapter
          .chooseAi(this.duel.resolution.state_json)
          .then((action) => {
            if (this.autoBattle && this.canAcceptInput()) {
              return this.submitBattleAction(action)
            }
          })
          .catch(() => {})
      }, 420)
    }
  }

  private appendBattleLog(resolution: Resolution): void {
    const { refs } = this.deps
    for (const { event } of resolution.events) {
      if (event.type === 'board_pattern_resolved') {
        const shape = SHAPE_LABELS_VI[event.shape] ?? event.shape
        this.battleLogEntries.unshift(
          `✦ [${event.actor === 'player' ? 'Bạn' : 'Địch'}] Quét ${shape} (${event.cells.length} ô · +${event.bonus_value} hiệu lực)`,
        )
      } else if (event.type === 'domain_rule_activated') {
        this.battleLogEntries.unshift(
          `✨ [${event.actor === 'player' ? 'Bạn' : 'Địch'}] Kích hoạt ${event.rule_name} (${event.max_stacks} tầng · ${event.remaining_turns} lượt)`,
        )
      } else if (event.type === 'domain_rule_progressed') {
        this.battleLogEntries.unshift(
          `⚡ [${event.actor === 'player' ? 'Bạn' : 'Địch'}] +${event.gained_stacks} Nội Năng (${event.stacks}/${event.max_stacks})`,
        )
      } else if (event.type === 'domain_finisher_unleashed') {
        this.battleLogEntries.unshift(
          `💥 [${event.actor === 'player' ? 'Bạn' : 'Địch'}] NỘI NĂNG VIÊN MÃN · ${event.rule_name} (${Math.round(event.total_scale_pm / 10)}% ATK)!`,
        )
      } else if (event.type === 'damage_impact' && event.mitigated_damage > 0) {
        const crit = event.is_crit ? ' [BẠO KÍCH!]' : ''
        const ls = event.lifesteal_heal ? ` · Hút +${event.lifesteal_heal} HP` : ''
        const th = event.thorns_damage ? ` · Phản −${event.thorns_damage}` : ''
        this.battleLogEntries.unshift(
          `⚔ [${event.actor === 'player' ? 'Bạn' : 'Địch'}] Gây ${event.mitigated_damage} ST${crit}${ls}${th}`,
        )
      } else if (event.type === 'status_applied') {
        this.battleLogEntries.unshift(
          `✧ Áp đặt hiệu ứng ${event.kind} lên ${event.target === 'player' ? 'Bạn' : 'Địch'} (${event.remaining_turns} lượt)`,
        )
      }
    }
    this.battleLogEntries = this.battleLogEntries.slice(0, 40)
    refs.battleLogDrawer.innerHTML = `<strong>Nhật Ký Chiến Đấu</strong><ul>${this.battleLogEntries
      .map((line) => `<li>${line}</li>`)
      .join('')}</ul>`
  }

  private renderFormulaModal(): void {
    const { refs } = this.deps
    const view = this.duel.view
    if (!view) return
    refs.battleFormulaModal.innerHTML = ''
    const card = document.createElement('div')
    card.className = 'formula-modal-card'
    const head = document.createElement('div')
    head.className = 'formula-modal-head'
    const h3 = document.createElement('h3')
    h3.textContent = 'Chỉ Số & Hệ Số Kỹ Năng Trong Trận (18 Chỉ Số)'
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.textContent = 'Đóng'
    closeBtn.onclick = () => {
      refs.battleFormulaModal.hidden = true
    }
    head.append(h3, closeBtn)
    card.append(head)

    const cols = document.createElement('div')
    cols.className = 'formula-modal-cols'
    for (const [idx, labelSide] of [
      [0, 'PET CỦA BẠN'],
      [1, 'ĐỐI THỦ'],
    ] as const) {
      const petId = view.pets[idx].stats.id
      const catalogPet = getPet(petId)
      const specs = computePetFullSpecs(catalogPet)
      const col = document.createElement('div')
      col.className = 'formula-col'
      col.innerHTML = `<span class="formula-side">${labelSide}</span><h4>${catalogPet.name} · <em>${specs.role.badge}</em></h4>`
      const ul = document.createElement('ul')
      for (const row of specs.rows) {
        const li = document.createElement('li')
        li.innerHTML = `<span>${row.label}</span><strong>${row.value}</strong>`
        li.title = row.formula
        ul.append(li)
      }
      col.append(ul)
      if (specs.ultimate && (specs.ultimate.board_impact || specs.ultimate.ultimate_rule)) {
        col.append(buildMiniBoardGrid(specs.ultimate.board_impact, true, specs.ultimate))
      }
      cols.append(col)
    }
    card.append(cols)
    refs.battleFormulaModal.append(card)
  }

  async startTowerBattle(towerId: string, floor: number): Promise<void> {
    const { refs, state, progression, serverClient } = this.deps
    if (!state.pveProfile) return
    await this.ready
    this.unlockAudio()
    const playerPetId =
      state.pveProfile.active_pet_id ??
      Object.keys(state.pveProfile.owned_pets)[0] ??
      state.sandboxPlayerPetId

    this.replayPlayer.stop()
    state.battleKind = 'tower'
    state.activePveMatch = null
    state.activePvpMatch = null
    state.activeWorldBossMatch = null
    state.activeCoopMatch = null
    this.deps.onStopPvpCountdown()
    refs.pvpForfeitBtn.hidden = true
    refs.worldBossCashoutBtn.hidden = true
    refs.sandboxBar.hidden = true
    refs.replayBar.hidden = true
    refs.teamStrip.hidden = true
    this.battleLogEntries = []

    const playerId = state.account?.player_id ?? serverClient.getSavedPlayerId()
    let seed = BigInt(Date.now())
    let matchId: string | null = null
    let combatConfig: Record<string, unknown>
    let enemyPetId: string
    let title: string
    let tip: string
    let backend: 'server' | 'local' = 'local'

    if (state.backendMode === 'server' && playerId) {
      const started = await serverClient.startTowerSession(playerId, towerId, floor, playerPetId)
      matchId = started.match_id
      seed = BigInt(started.seed)
      combatConfig = started.combat_config
      enemyPetId = started.floor.enemy_pet_id
      title = `Tháp ${towerId.toUpperCase()} · Tầng ${floor} (${started.floor.mechanic_badge})`
      tip = started.floor.counter_tip
      backend = 'server'
    } else {
      const built = await progression.commercialMutate<{
        combat_config: Record<string, unknown>
        floor: { enemy_pet_id: string; mechanic_badge: string; counter_tip: string }
      }>(state.pveProfile, {
        kind: 'build_tower_match',
        tower_id: towerId,
        floor,
        player_pet_id: playerPetId,
      })
      combatConfig = built.outcome.combat_config
      enemyPetId = built.outcome.floor.enemy_pet_id
      title = `Tháp ${towerId.toUpperCase()} · Tầng ${floor} (${built.outcome.floor.mechanic_badge})`
      tip = built.outcome.floor.counter_tip
    }

    state.activeTowerMatch = { matchId, towerId, floor, playerPetId, seed, backend, recorded: false }
    refs.battleBadge.textContent = title
    refs.battleBanner.textContent = `Mẹo khắc chế: ${tip}`
    refs.battleBanner.hidden = false
    this.syncElementMatchup(playerPetId, enemyPetId)
    await this.arena.setPets(toPetVisualSpec(getPet(playerPetId)), toPetVisualSpec(getPet(enemyPetId)), 'default')
    this.adapter.setConfig(JSON.stringify(combatConfig))
    this.deps.onShowScreen('battle')
    this.updateMusic()
    await this.duel.start(seed)
  }

  async startCoopBattle(roomId: string): Promise<void> {
    const { refs, state, serverClient } = this.deps
    const playerId = state.account?.player_id ?? serverClient.getSavedPlayerId()
    if (!state.pveProfile || !playerId || state.backendMode !== 'server') {
      throw new Error('Cần kết nối Server Online để tham chiến Co-op Boss Raid.')
    }
    await this.ready
    this.unlockAudio()
    const playerPetId =
      state.pveProfile.active_pet_id ??
      Object.keys(state.pveProfile.owned_pets)[0] ??
      state.sandboxPlayerPetId

    const started = await serverClient.startCoopBattle(roomId, playerId, playerPetId)
    this.replayPlayer.stop()
    state.battleKind = 'coop'
    state.activePveMatch = null
    state.activePvpMatch = null
    state.activeWorldBossMatch = null
    state.activeTowerMatch = null
    state.activeCoopMatch = {
      matchId: started.match_id,
      roomId,
      bossName: started.room.boss.title,
      playerPetId,
      seed: BigInt(started.seed),
      recorded: false,
    }
    this.deps.onStopPvpCountdown()
    refs.pvpForfeitBtn.hidden = true
    refs.worldBossCashoutBtn.hidden = false
    refs.worldBossCashoutBtn.textContent = 'Chốt Sát Thương Co-op'
    refs.sandboxBar.hidden = true
    refs.replayBar.hidden = true
    refs.teamStrip.hidden = true
    this.battleLogEntries = []

    refs.battleBadge.textContent = `Co-op Raid · ${started.room.boss.name}`
    refs.battleBanner.textContent = `${started.room.synergy_label} · Boss HP: ${started.room.current_hp.toLocaleString('vi-VN')}/${started.room.max_hp.toLocaleString('vi-VN')}`
    refs.battleBanner.hidden = false
    this.syncElementMatchup(playerPetId, started.room.boss.boss_pet_id)
    await this.arena.setPets(
      toPetVisualSpec(getPet(playerPetId)),
      toPetVisualSpec(getPet(started.room.boss.boss_pet_id)),
      'default',
    )
    this.adapter.setConfig(JSON.stringify(started.combat_config))
    this.deps.onShowScreen('battle')
    this.updateMusic()
    await this.duel.start(BigInt(started.seed))
  }

  private async finalizeCoopBattleMatch(): Promise<void> {
    const { refs, state, serverClient, profileStore } = this.deps
    const match = state.activeCoopMatch
    if (!match || match.recorded) return
    match.recorded = true
    refs.worldBossCashoutBtn.hidden = true
    try {
      const res = await serverClient.completeCoopBattle(match.matchId, [...this.duel.playerActions])
      state.pveProfile = res.profile
      profileStore.save(res.profile)
      refs.result.hidden = false
      refs.result.querySelector('strong')!.textContent = res.boss_defeated
        ? 'Hạ Gục Boss Co-op!'
        : 'Chốt Sát Thương Co-op Thành Công'
      const msg = `Server đã xác thực · ST: ${res.damage_dealt.toLocaleString('vi-VN')} (+${res.chain_burst_bonus.toLocaleString('vi-VN')} Liên Kích) · +${res.beri_gained} Beri · +${res.tower_emblems_gained} Ấn Ký · +${res.friendship_points_gained} Điểm Tình Bạn`
      refs.result.querySelector('small')!.textContent = msg
      this.deps.onSetHubNotice(msg)
    } catch (err) {
      match.recorded = false
      this.deps.onShowError(err)
    }
  }

  private updateLabels(view: ViewState): void {
    const { refs } = this.deps
    for (const [i, gem] of view.board.flat().entries()) {
      refs.cells[i].setAttribute(
        'aria-label',
        `Hàng ${Math.floor(i / 8) + 1}, cột ${(i % 8) + 1}: ${gem ? gems[gem].label : 'trống'}`,
      )
    }
  }

  private updateCards(resolution: {
    cards: Card[]
    rage_skill?: RageSkillView | null
    passives?: [PassiveView | null, PassiveView | null]
  }): void {
    const { refs, state, assetResolver } = this.deps
    const current = resolution.cards
    const rageSkill = resolution.rage_skill ?? null
    refs.cards.dataset.layout = rageSkill || current.length <= 1 ? 'four-layer' : 'legacy'

    const nodes: HTMLElement[] = []
    this.cardButtons = []
    this.rageButton = null
    const inputAllowed = this.canAcceptInput()
    const playerPassive = resolution.passives?.[0] ?? null

    const actorPetId =
      state.battleKind === 'pvp' && state.activePvpMatch
        ? state.activePvpMatch.localBattle.rosters[0][
            state.activePvpMatch.localBattle.active_indices[0]
          ]?.pet_id
        : this.duel.view?.pets[0]?.stats.id
    const actorPet = actorPetId ? CATALOG_PETS_BY_ID.get(actorPetId) : undefined
    const actorArt = actorPetId ? assetResolver.resolvePet(actorPetId) : undefined

    const makeTooltip = (title: string, costLine: string, desc: string): HTMLElement => {
      const tip = document.createElement('div')
      tip.className = 'pk-card-tooltip'
      const b = document.createElement('b')
      b.textContent = title
      const em = document.createElement('em')
      em.textContent = costLine
      const sp = document.createElement('span')
      sp.textContent = desc
      tip.append(b, em, sp)
      return tip
    }

    if (playerPassive) {
      const chip = document.createElement('div')
      chip.className = 'card passive-crest-chip'
      chip.dataset.passiveCrest = playerPassive.id
      chip.title = `${playerPassive.name}: ${playerPassive.description}`
      chip.innerHTML =
        '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><span class="cost">NỘI TẠI</span></span>'
      const iconBox = chip.querySelector('.card-icon')!
      const pImgUrl = actorArt?.portraitUrl ?? actorArt?.spriteUrl
      if (pImgUrl) {
        const img = document.createElement('img')
        img.className = 'card-art'
        img.src = pImgUrl
        img.alt = ''
        img.onerror = () => {
          iconBox.innerHTML = icon('shield')
        }
        iconBox.append(img)
      } else {
        iconBox.innerHTML = icon('shield')
      }
      chip.querySelector('strong')!.textContent = `Nội Tại · ${playerPassive.name}`
      chip.append(makeTooltip(`Nội Tại · ${playerPassive.name}`, 'Luôn kích hoạt', playerPassive.description))
      nodes.push(chip)
    }

    if (rageSkill) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'card rage-skill-btn'
      button.dataset.rageSkill = rageSkill.id
      button.disabled = !inputAllowed || !rageSkill.available
      button.title = `${rageSkill.name} (${rageSkill.rage_cost} Nộ · Đòn Cường Hóa, 0 Phá Cờ): ${rageSkill.description}`
      button.onclick = () => {
        this.unlockAudio()
        this.clearBoardHighlights()
        void this.submitBattleAction({ type: 'use_rage_skill', actor: 'player' })
      }
      const rageImpact = CATALOG_RAGE_SKILLS_BY_ID.get(rageSkill.id)?.board_impact
      button.onmouseenter = () => {
        this.clearBoardHighlights()
        if (!rageImpact) return
        const { anchor, cells } = previewBoardImpactCells(rageImpact, 'player')
        for (const c of cells) refs.cells[c]?.classList.add('is-pattern-preview')
        refs.cells[anchor]?.classList.add('is-pattern-anchor')
      }
      button.onmouseleave = () => this.clearBoardHighlights()
      button.innerHTML =
        '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
      const iconBox = button.querySelector('.card-icon')!
      const rImgUrl = actorArt?.skillArt ?? actorArt?.portraitUrl
      if (rImgUrl) {
        const img = document.createElement('img')
        img.className = 'card-art'
        img.src = rImgUrl
        img.alt = ''
        img.onerror = () => {
          iconBox.innerHTML = icon('rage')
        }
        iconBox.append(img)
      } else {
        iconBox.innerHTML = icon('rage')
      }
      button.querySelector('strong')!.textContent = `Đánh Nộ · ${rageSkill.name}`
      button.querySelector('small')!.textContent = rageSkill.description
      button.querySelector('.cost')!.textContent = `${rageSkill.rage_cost} NỘ`
      button.append(
        makeTooltip(
          `Đánh Nộ · ${rageSkill.name}`,
          `Hao tổn: ${rageSkill.rage_cost} Nộ · Đòn Cường Hóa (0 Phá Cờ)`,
          rageSkill.description,
        ),
      )
      this.rageButton = button
      nodes.push(button)
    }

    if (current.length > 0) {
      current.forEach((card, index) => {
        const entry = getCardPresentation(card)
        const baseName = entry.name
        const name = current.length === 1 && rageSkill ? `Thẻ Ultimate · ${baseName}` : baseName
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'card ultimate-card-btn'
        button.dataset.card = card.id
        if (entry.element) button.dataset.element = entry.element
        const catalogCard = CATALOG_CARDS_BY_ID.get(card.id)
        const cardRank = catalogCard?.pet_rank ?? actorPet?.rank
        if (cardRank) button.dataset.rank = cardRank
        button.dataset.slot = String(index)
        button.disabled = !inputAllowed || !card.available
        button.title = `${baseName}: ${entry.summary}`
        const ultImpact = catalogCard?.board_impact
        const ultRule = catalogCard?.ultimate_rule
        const interactiveKind =
          ultRule && (ultRule.kind === 'select_row' || ultRule.kind === 'select_col' || ultRule.kind === 'select_zone') && ultImpact
            ? ultRule.kind
            : null
        const ruleMeta = ultRule ? ULTIMATE_RULE_LABELS_VI[ultRule.kind] : undefined
        button.onclick = () => {
          this.unlockAudio()
          if (interactiveKind && ultImpact) {
            if (this.pendingCardTarget?.slotIndex === index) {
              this.cancelCardTargeting()
              return
            }
            this.enterCardTargeting({
              slotIndex: index,
              cardId: card.id,
              cardName: baseName,
              kind: interactiveKind,
              impact: ultImpact,
            })
            return
          }
          this.cancelCardTargeting()
          this.clearBoardHighlights()
          void this.submitBattleAction({ type: 'use_card', actor: 'player', slot_index: index })
        }
        button.onmouseenter = () => {
          if (this.pendingCardTarget) return
          this.clearBoardHighlights()
          if (!ultImpact) return
          const { anchor, cells } = previewBoardImpactCells(ultImpact, 'player')
          for (const c of cells) refs.cells[c]?.classList.add('is-pattern-preview')
          refs.cells[anchor]?.classList.add('is-pattern-anchor')
        }
        button.onmouseleave = () => {
          if (!this.pendingCardTarget) this.clearBoardHighlights()
        }
        const cost = Object.entries(card.cost)
          .filter(([, amount]) => amount > 0)
          .map(([kind, amount]) => `${amount} ${resources[kind as keyof Card['cost']]}`)
          .join(' · ')
        const shortCost = card.cooldown_remaining
          ? `Hồi ${card.cooldown_remaining}L`
          : card.cost.mana > 0
            ? `${card.cost.mana} MN`
            : `${card.cost.rage || card.cost.elemental_charge || 0}`
        button.innerHTML =
          '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
        const iconBox = button.querySelector('.card-icon')!
        const cardAsset = assetResolver.resolveCard(card.id, actorPetId)
        const artSrc = cardAsset.iconUrl || actorArt?.skillArt || actorArt?.portraitUrl
        if (artSrc) {
          const img = document.createElement('img')
          img.className = 'card-art'
          img.src = artSrc
          img.alt = ''
          img.onerror = () => {
            iconBox.innerHTML = icon(entry.icon)
          }
          iconBox.append(img)
        } else {
          iconBox.innerHTML = icon(entry.icon)
        }
        const strongEl = button.querySelector('strong')!
        strongEl.textContent = name
        if (ruleMeta) {
          const pill = document.createElement('span')
          pill.className = `card-rule-pill is-${ruleMeta.tone}`
          pill.textContent = ruleMeta.badge
          strongEl.append(' ', pill)
        }
        button.querySelector('small')!.textContent = entry.summary
        button.querySelector('.cost')!.textContent = shortCost
        button.append(
          makeTooltip(
            `${baseName}${ruleMeta ? ` [${ruleMeta.badge}]` : ''}`,
            `Hao tổn: ${cost || 'Miễn phí'}${card.cooldown_remaining ? ` · Hồi ${card.cooldown_remaining} lượt` : ''}`,
            entry.summary,
          ),
        )
        if (this.pendingCardTarget?.slotIndex === index) {
          button.classList.add('is-targeting')
        }
        this.cardButtons.push(button)
        nodes.push(button)
      })
    } else if (!actorPet || petHasUltimate(actorPet.rank)) {
      // SOP v3.4 Ultimate Unlock Gate: Sub-S (D..A) Pets hide the Ultimate card slot completely in Arena.
      const locked = document.createElement('div')
      locked.className = 'card ultimate-locked'
      locked.dataset.ultimateLocked = 'true'
      locked.setAttribute('aria-disabled', 'true')
      locked.innerHTML =
        '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong>Thẻ Bài Ultimate</strong><small>Lắp Thẻ Ultimate trong Kho Thẻ để kích hoạt</small><span class="cost">Chưa lắp</span></span>'
      locked.querySelector('.card-icon')!.innerHTML = icon('shield')
      locked.append(makeTooltip('Thẻ Bài Ultimate', 'Chưa lắp thẻ', 'Lắp Thẻ Ultimate trong Kho Thẻ để kích hoạt.'))
      nodes.push(locked)
    }

    // Pad vertical trading-card tray to 6 Pokiwar deck slots (matching full_00_04_36.jpg & full_00_17_38.jpg)
    while (nodes.length < 6) {
      const filler = document.createElement('div')
      filler.className = 'pk-deck-filler'
      filler.setAttribute('aria-hidden', 'true')
      filler.textContent = '✦'
      nodes.push(filler)
    }

    refs.cards.replaceChildren(...nodes)
  }

  private async submitBattleAction(action: Action): Promise<void> {
    const { state } = this.deps
    if (!this.canAcceptInput()) return
    if (state.battleKind === 'pvp' && state.activePvpMatch) {
      state.activePvpMatch.pendingAction = true
      this.syncControls()
      this.deps.onSendPvpAction(state.activePvpMatch.matchId, action)
      return
    }
    await this.duel.play(action)
  }

  private renderTeamRosterStrip(battle: TeamBattleView | null): void {
    const { refs } = this.deps
    if (!battle || (battle.rosters[0].length <= 1 && battle.rosters[1].length <= 1)) {
      refs.teamStrip.hidden = true
      refs.teamStrip.innerHTML = ''
      return
    }
    refs.teamStrip.hidden = false
    refs.teamStrip.innerHTML = ''
    for (const sideIdx of [0, 1] as const) {
      const group = document.createElement('div')
      group.className = `team-strip-side side-${sideIdx === 0 ? 'player' : 'opponent'}`
      const title = document.createElement('span')
      title.className = 'team-strip-label'
      title.textContent = sideIdx === 0 ? 'Đội bạn' : 'Đối thủ'
      group.append(title)
      battle.rosters[sideIdx].forEach((member, idx) => {
        const chip = document.createElement('span')
        chip.className = 'team-slot-chip'
        if (idx === battle.active_indices[sideIdx]) chip.classList.add('is-active')
        if (!member.alive) chip.classList.add('is-fainted')
        chip.textContent = `${member.name} (Lv${member.level})`
        group.append(chip)
      })
      refs.teamStrip.append(group)
    }
  }

  private selection = (cell?: number): void => {
    const { refs } = this.deps
    if (this.selected !== undefined) refs.cells[this.selected].setAttribute('aria-pressed', 'false')
    this.selected = cell
    if (cell !== undefined) refs.cells[cell].setAttribute('aria-pressed', 'true')
    this.arena.select(cell)
  }

  private cellAt(target: EventTarget | null): number | undefined {
    const { refs } = this.deps
    const button = target instanceof Element ? target.closest<HTMLButtonElement>('button[data-cell]') : null
    return button && refs.board.contains(button) ? Number(button.dataset.cell) : undefined
  }

  private swap = (from: number, to: number): void => {
    this.selection()
    this.unlockAudio()
    void this.submitBattleAction({ type: 'swap', actor: 'player', from, to })
  }

  private enterCardTargeting(target: NonNullable<BattleRuntime['pendingCardTarget']>): void {
    const { refs } = this.deps
    this.selection()
    this.pendingCardTarget = target
    refs.board.classList.add('is-card-targeting')
    this.cardButtons.forEach((btn, i) => btn.classList.toggle('is-targeting', i === target.slotIndex))
    const kindLabel =
      target.kind === 'select_row'
        ? 'HÀNG NGANG'
        : target.kind === 'select_col'
          ? 'CỘT DỌC'
          : 'VÙNG NỔ'
    refs.battleBanner.textContent = `🎯 CHỌN ${kindLabel} trên bàn cờ 8×8 để giáng "${target.cardName}" · Bấm lại thẻ hoặc ESC để Huỷ`
    refs.battleBanner.hidden = false
    this.previewTargetingAtCell(27)
  }

  private cancelCardTargeting(): void {
    const { refs, state } = this.deps
    if (!this.pendingCardTarget) return
    this.pendingCardTarget = null
    refs.board.classList.remove('is-card-targeting')
    this.cardButtons.forEach((btn) => btn.classList.remove('is-targeting'))
    this.clearBoardHighlights()
    if (state.battleKind === 'sandbox' || state.battleKind === 'pve') {
      refs.battleBanner.hidden = true
    }
  }

  private previewTargetingAtCell(cell: number): void {
    const { refs } = this.deps
    if (!this.pendingCardTarget) return
    this.clearBoardHighlights()
    const { anchor, cells } = previewBoardImpactCellsAtAnchor(this.pendingCardTarget.impact, cell)
    for (const c of cells) refs.cells[c]?.classList.add('is-pattern-preview')
    refs.cells[anchor]?.classList.add('is-pattern-anchor')
  }

  private clickCell(cell: number): void {
    if (this.pendingCardTarget) {
      const target = this.pendingCardTarget
      this.cancelCardTargeting()
      this.unlockAudio()
      void this.submitBattleAction({
        type: 'use_card',
        actor: 'player',
        slot_index: target.slotIndex,
        target_cell: cell,
      })
      return
    }
    selectBoardCell(this.selected, cell, this.selection, this.swap)
  }

  private bindControls(): void {
    const { refs } = this.deps

    refs.swapSidesBtn.onclick = () => {
      if (this.duel.busy) return
      const prevLeft = refs.sandboxPlayerSelect.value
      refs.sandboxPlayerSelect.value = refs.sandboxOpponentSelect.value
      refs.sandboxOpponentSelect.value = prevLeft
      this.unlockAudio()
      void this.applySandboxPets().catch(this.deps.onShowError)
    }

    refs.replayToggleBtn.onclick = () => this.replayPlayer.togglePlay()
    refs.replayStepBtn.onclick = () => {
      void this.replayPlayer.stepNext().catch(this.deps.onShowError)
    }
    refs.replaySpeedBtn.onclick = () => {
      this.replayPlayer.toggleSpeed()
    }
    refs.replayCopyBtn.onclick = () => {
      const id = this.deps.state.activeReplayMatchId ?? this.deps.state.lastCompletedMatchId
      if (!id) return
      void copyReplayShareUrl(id).then((copied) => {
        refs.battleBanner.textContent = copied
          ? 'Đã sao chép liên kết Replay!'
          : `Link Replay: ?replay=${encodeURIComponent(id)}`
        refs.battleBanner.hidden = false
      })
    }
    refs.replayExitBtn.onclick = () => {
      this.stopReplay()
      this.deps.onShowScreen('hub')
    }
    refs.resultRetryBtn.onclick = () => {
      const { state } = this.deps
      if (state.battleKind === 'pve' && state.activePveMatch) {
        void this.startPve(state.activePveMatch.stageId).catch(this.deps.onShowError)
      } else if (state.battleKind === 'sandbox') {
        void this.applySandboxPets().catch(this.deps.onShowError)
      }
    }
    refs.resultNextStageBtn.onclick = () => {
      if (this.nextUnlockedStageId) {
        void this.startPve(this.nextUnlockedStageId).catch(this.deps.onShowError)
      }
    }
    refs.resultWatchReplayBtn.onclick = () => {
      const id = this.deps.state.lastCompletedMatchId
      if (!id) return
      void this.deps.serverClient
        .getReplay(id)
        .then((replay) => this.startReplay(replay))
        .catch(this.deps.onShowError)
    }
    refs.resultCopyReplayBtn.onclick = () => {
      const id = this.deps.state.lastCompletedMatchId
      if (!id) return
      void copyReplayShareUrl(id).then((copied) => {
        const detail = refs.result.querySelector('small')
        if (detail && copied) {
          detail.textContent = `${detail.textContent ?? ''} · Đã sao chép link Replay!`
        }
      })
    }

    refs.worldBossCashoutBtn.onclick = () => {
      if (this.deps.state.battleKind === 'coop') {
        void this.finalizeCoopBattleMatch()
      } else {
        void this.finalizeWorldBossMatch(false)
      }
    }

    refs.battleAutoBtn.onclick = () => {
      this.autoBattle = !this.autoBattle
      refs.battleAutoBtn.setAttribute('aria-pressed', String(this.autoBattle))
      refs.battleAutoBtn.textContent = this.autoBattle ? 'Tự Đánh: Bật' : 'Tự Đánh: Tắt'
      if (this.autoBattle && this.duel.view) {
        this.scheduleQoLTimers(this.duel.view)
      }
    }
    refs.battleLogToggleBtn.onclick = () => {
      refs.battleLogDrawer.hidden = !refs.battleLogDrawer.hidden
    }
    refs.battleFormulaBtn.onclick = () => {
      if (refs.battleFormulaModal.hidden) {
        this.renderFormulaModal()
        refs.battleFormulaModal.hidden = false
      } else {
        refs.battleFormulaModal.hidden = true
      }
    }

    refs.refillResourcesBtn.onclick = () => {
      this.unlockAudio()
      this.duel.refillSandboxResources()
    }

    refs.sandboxPlayerSelect.onchange = () => {
      this.unlockAudio()
      void this.applySandboxPets().catch(this.deps.onShowError)
    }
    refs.sandboxOpponentSelect.onchange = () => {
      this.unlockAudio()
      void this.applySandboxPets().catch(this.deps.onShowError)
    }

    refs.board.addEventListener('pointermove', (event) => {
      if (!this.pendingCardTarget || !this.canAcceptInput()) return
      const cell = this.cellAt(event.target)
      if (cell !== undefined) this.previewTargetingAtCell(cell)
    })
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.pendingCardTarget) {
        this.cancelCardTargeting()
      }
    })
    refs.board.addEventListener('pointerdown', (event) => {
      if (this.canAcceptInput() && event.button === 0 && event.isPrimary) {
        this.pressed = this.cellAt(event.target)
      }
    })
    window.addEventListener('pointerup', (event) => {
      const from = this.pressed
      this.pressed = undefined
      if (!this.canAcceptInput() || from === undefined) return
      const to = this.cellAt(document.elementFromPoint(event.clientX, event.clientY))
      if (to === undefined) return
      if (this.pendingCardTarget || to === from) this.clickCell(to)
      else selectBoardCell(from, to, this.selection, this.swap)
    })
    window.addEventListener('pointercancel', () => {
      this.pressed = undefined
    })
    refs.board.addEventListener('click', (event) => {
      const cell = this.cellAt(event.target)
      if (this.canAcceptInput() && event.detail === 0 && cell !== undefined) this.clickCell(cell)
    })

    bindSeedControls(
      refs.seedToolsForm,
      refs.seed,
      refs.start,
      (value) => {
        this.unlockAudio()
        void this.duel.start(value)
      },
      this.deps.onShowError,
    )

    for (const channel of ['music', 'effects'] satisfies AudioChannel[]) {
      const mute = refs.root.querySelector<HTMLButtonElement>(`[data-mute="${channel}"]`)!
      const volume = refs.root.querySelector<HTMLInputElement>(`[data-volume="${channel}"]`)!
      mute.onclick = () => {
        const muted = !this.audio.channels[channel].muted
        this.audio.setMuted(channel, muted)
        mute.setAttribute('aria-pressed', String(muted))
        if (!muted) this.unlockAudio()
      }
      volume.oninput = () => {
        this.audio.setVolume(channel, volume.valueAsNumber / 100)
        this.unlockAudio()
      }
    }
  }
}
