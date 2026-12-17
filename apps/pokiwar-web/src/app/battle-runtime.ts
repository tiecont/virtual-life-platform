import type { AssetManifestResolver } from '../assets/manifest-resolver'
import { WasmCombatAdapter } from '../combat/adapter'
import {
  CATALOG_STAGES,
  buildCatalogMatchConfig,
  getCardPresentation,
  getDefaultRivalPetId,
  getDefaultStarterPetId,
  getPet,
  getStage,
  toPetVisualSpec,
} from '../combat/catalog'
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
  private reducedMotion = false
  private nextUnlockedStageId: string | null = null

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
    this.updateCards(resolution)
    refs.eventLogEl.textContent = this.director.played
      .map(
        ({ seq, group, blocking, event }) =>
          `${String(seq).padStart(2, '0')}  ${String(group).padStart(2, '0')}  ${blocking ? 'B' : '-'}  ${event.type}`,
      )
      .join('\n')
    refs.root.dataset.hash = resolution.state_hash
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

    if (rageSkill) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'card rage-skill-btn'
      button.dataset.rageSkill = rageSkill.id
      button.disabled = !inputAllowed || !rageSkill.available
      button.onclick = () => {
        this.unlockAudio()
        void this.submitBattleAction({ type: 'use_rage_skill', actor: 'player' })
      }
      button.innerHTML =
        '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
      button.querySelector('.card-icon')!.innerHTML = icon('rage')
      button.querySelector('strong')!.textContent = `Đánh Nộ · ${rageSkill.name}`
      button.querySelector('small')!.textContent = rageSkill.description
      button.querySelector('.cost')!.textContent = `${rageSkill.rage_cost} Nộ`
      this.rageButton = button
      nodes.push(button)
    }

    if (current.length > 0) {
      const actorPetId =
        state.battleKind === 'pvp' && state.activePvpMatch
          ? state.activePvpMatch.localBattle.rosters[0][
              state.activePvpMatch.localBattle.active_indices[0]
            ]?.pet_id
          : this.duel.view?.pets[0]?.stats.id
      current.forEach((card, index) => {
        const entry = getCardPresentation(card)
        const baseName = entry.name
        const name = current.length === 1 && rageSkill ? `Thẻ Ultimate · ${baseName}` : baseName
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'card ultimate-card-btn'
        button.dataset.card = card.id
        if (entry.element) button.dataset.element = entry.element
        button.dataset.slot = String(index)
        button.disabled = !inputAllowed || !card.available
        button.onclick = () => {
          this.unlockAudio()
          void this.submitBattleAction({ type: 'use_card', actor: 'player', slot_index: index })
        }
        const cost = Object.entries(card.cost)
          .filter(([, amount]) => amount > 0)
          .map(([kind, amount]) => `${amount} ${resources[kind as keyof Card['cost']]}`)
          .join(' - ')
        button.innerHTML =
          '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
        const iconBox = button.querySelector('.card-icon')!
        const cardAsset = assetResolver.resolveCard(card.id, actorPetId)
        if (cardAsset.iconUrl) {
          const img = document.createElement('img')
          img.className = 'card-art'
          img.src = cardAsset.iconUrl
          img.alt = ''
          img.onerror = () => {
            iconBox.innerHTML = icon(entry.icon)
          }
          iconBox.append(img)
        } else {
          iconBox.innerHTML = icon(entry.icon)
        }
        button.querySelector('strong')!.textContent = name
        button.querySelector('small')!.textContent = entry.summary
        button.querySelector('.cost')!.textContent = [
          cost,
          card.cooldown_remaining ? `Hồi ${card.cooldown_remaining} lượt` : '',
        ]
          .filter(Boolean)
          .join(' - ')
        this.cardButtons.push(button)
        nodes.push(button)
      })
    } else {
      const locked = document.createElement('div')
      locked.className = 'card ultimate-locked'
      locked.dataset.ultimateLocked = 'true'
      locked.setAttribute('aria-disabled', 'true')
      locked.innerHTML =
        '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong>Thẻ Bài Ultimate</strong><small>Mở khóa khi Pet tiến hóa lên bậc S trở lên hoặc lắp thẻ</small><span class="cost">Chưa có thẻ Ultimate</span></span>'
      locked.querySelector('.card-icon')!.innerHTML = icon('shield')
      nodes.push(locked)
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

  private clickCell(cell: number): void {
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
      void this.finalizeWorldBossMatch(false)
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
      if (to === from) this.clickCell(to)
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
