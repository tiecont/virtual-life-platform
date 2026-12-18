import '../style.css'
import { createHubController } from './hub-controller'
import { createPvpController, type PvpController } from './pvp-controller'
import { createInitialAppState, type ScreenMode } from './state'
import { mountAppTemplate, populateSandboxSelectors } from './template'
import type { BattleRuntime } from './battle-runtime'
import { AssetManifestResolver } from '../assets/manifest-resolver'
import { applyLiveCatalogBundle, getCatalogVersion, subscribeCatalog } from '../combat/catalog'
import { ProfileStore, WasmProgressionAdapter } from '../progression/adapter'
import { ServerProgressionClient } from '../progression/server-client'
import { SettingsModal, type PlayerSettingsState } from '../ui/settings-modal'
import { Tuner } from '../ui/tuner'

const root = document.querySelector<HTMLElement>('#app')!
const state = createInitialAppState()
const refs = mountAppTemplate(root, state)

const assetResolver = new AssetManifestResolver()
const tuner = new Tuner(refs.tunerRoot)
const progression = new WasmProgressionAdapter()
const profileStore = new ProfileStore()
const serverClient = new ServerProgressionClient()

let battleRuntime: BattleRuntime | null = null
let battleRuntimePromise: Promise<BattleRuntime> | null = null
const pvpRef: { current: PvpController | null } = { current: null }

function applyPlayerSettingsToShell(settings: PlayerSettingsState): void {
  tuner.setSpeed(settings.speed)
  refs.appShell.dataset.reducedMotion = String(settings.reducedMotion)
  refs.battleSpeedCycleBtn.textContent = `Tốc độ: ${settings.speed.toFixed(1)}x`
  refs.shaderToggle.checked = settings.shaderVfx
  battleRuntime?.applyPlayerSettings(settings)
}

const settingsModal = new SettingsModal(refs.settingsHost, {
  onChange: applyPlayerSettingsToShell,
})
applyPlayerSettingsToShell(settingsModal.getSettings())
refs.battleSettingsBtn.onclick = () => settingsModal.open()
refs.battleSpeedCycleBtn.onclick = () => {
  settingsModal.cycleSpeed()
}

function setHubNotice(message: string): void {
  state.hubNotice = message
  if (state.hubNotice) {
    refs.hubNoticeEl.textContent = state.hubNotice
    refs.hubNoticeEl.hidden = false
  } else {
    refs.hubNoticeEl.hidden = true
  }
}

function showError(reason: unknown): void {
  const msg = reason instanceof Error ? reason.message : String(reason)
  refs.error.textContent = msg
  refs.error.hidden = false
  if (state.screenMode === 'hub') {
    setHubNotice(`Lỗi: ${msg}`)
  }
}

function showScreen(mode: ScreenMode): void {
  if (mode !== 'battle') {
    battleRuntime?.stopReplay()
  }
  state.screenMode = mode
  refs.authMount.hidden = mode !== 'auth'
  refs.hubMount.hidden = mode !== 'hub'
  refs.battleMount.hidden = mode !== 'battle'
  refs.appShell.dataset.devOpen = String(state.devToolsOpen)
  refs.devDrawer.hidden = !state.devToolsOpen
  battleRuntime?.arena.setActive(mode === 'battle' && !document.hidden)
  if (mode === 'hub') {
    hub.renderHub()
  }
  battleRuntime?.updateMusic()
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    battleRuntime?.arena.setActive(state.screenMode === 'battle' && !document.hidden)
  })
  const syncFullscreenLabel = () => {
    const active =
      Boolean(document.fullscreenElement) || refs.appShell.classList.contains('is-pseudo-fullscreen')
    refs.fullscreenToggleBtn.textContent = active ? 'Thoát toàn màn hình' : 'Toàn màn hình'
  }
  document.addEventListener('fullscreenchange', syncFullscreenLabel)
  refs.fullscreenToggleBtn.onclick = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {
        refs.appShell.classList.remove('is-pseudo-fullscreen')
        syncFullscreenLabel()
      })
      return
    }
    if (typeof document.documentElement.requestFullscreen === 'function') {
      void document.documentElement
        .requestFullscreen()
        .then(syncFullscreenLabel)
        .catch(() => {
          refs.appShell.classList.toggle('is-pseudo-fullscreen')
          syncFullscreenLabel()
        })
    } else {
      refs.appShell.classList.toggle('is-pseudo-fullscreen')
      syncFullscreenLabel()
    }
  }
}

async function syncLiveCatalog(): Promise<boolean> {
  let changed = false
  const remote = await serverClient.fetchLiveCatalog(getCatalogVersion())
  if (remote && !remote.unchanged && remote.bundle) {
    changed = applyLiveCatalogBundle(remote.bundle, remote.catalog_version) || changed
  }
  const { released, disabledPetIds } = assetResolver.listActivePetBlueprints()
  if (released.length > 0 || disabledPetIds.length > 0) {
    changed =
      (await progression.mergeBlueprintsIntoCatalog(released, disabledPetIds)) || changed
  }
  return changed
}

const initialAssetsAndCatalog = assetResolver.load().then(() => syncLiveCatalog())

async function ensureBattleRuntime(): Promise<BattleRuntime> {
  if (battleRuntime) return battleRuntime
  if (!battleRuntimePromise) {
    battleRuntimePromise = Promise.all([
      initialAssetsAndCatalog,
      import('./battle-runtime'),
    ]).then(([, { BattleRuntime }]) => {
      const runtime = new BattleRuntime({
        refs,
        state,
        tuner,
        assetResolver,
        progression,
        profileStore,
        serverClient,
        onShowScreen: showScreen,
        onShowError: showError,
        onSetHubNotice: setHubNotice,
        onRenderHubIfVisible: () => {
          if (state.screenMode === 'hub') hub.renderHub()
        },
        onSendPvpAction: (matchId, action) => pvpRef.current?.sendAction(matchId, action),
        onStopPvpCountdown: () => pvpRef.current?.stopCountdown(),
        onWorldBossCompleted: (status) => hub.setWorldBossStatus(status),
      })
      battleRuntime = runtime
      runtime.applyPlayerSettings(settingsModal.getSettings())
      runtime.arena.setActive(state.screenMode === 'battle' && !document.hidden)
      return runtime
    })
  }
  return battleRuntimePromise
}

const hub = createHubController({
  refs,
  state,
  assetResolver,
  progression,
  profileStore,
  serverClient,
  getPvpWsClient: () => pvpRef.current!.wsClient,
  ensureBattleRuntime,
  getBattleRuntimeIfLoaded: () => battleRuntime,
  syncLiveCatalog,
  onShowScreen: showScreen,
  onShowError: showError,
  onSetHubNotice: setHubNotice,
  onOpenSettings: () => settingsModal.open(),
})

pvpRef.current = createPvpController({
  refs,
  state,
  serverClient,
  profileStore,
  getPvpPanel: () => hub.pvpPanel,
  ensureBattleRuntime,
  getBattleRuntimeIfLoaded: () => battleRuntime,
  onShowScreen: showScreen,
  onShowError: showError,
  onRenderHub: () => hub.renderHub(),
  onRenderHubIfPvpTab: () => {
    if (state.screenMode === 'hub' && hub.hubShell.getActiveTab() === 'pvp') {
      hub.renderHub()
    }
  },
})

subscribeCatalog(() => {
  populateSandboxSelectors(refs, state)
  hub.refreshCatalogBoundViews()
})

refs.backHubBtn.onclick = () => {
  if (!pvpRef.current?.forfeitIfActive()) {
    pvpRef.current?.returnToHub()
  }
}
refs.resultHubBtn.onclick = () => pvpRef.current?.returnToHub()
refs.pvpForfeitBtn.onclick = () => {
  pvpRef.current?.forfeitIfActive()
}
refs.openSandboxBtn.onclick = () => {
  state.devToolsOpen = false
  refs.devDrawer.hidden = true
  refs.appShell.dataset.devOpen = 'false'
  void ensureBattleRuntime()
    .then((runtime) => runtime.startSandbox())
    .catch(showError)
}

async function bootstrap(): Promise<void> {
  hub.authScreen.render()
  if (state.devToolsOpen) {
    void ensureBattleRuntime().catch(showError)
  }
  const [health] = await Promise.all([serverClient.checkHealth(), initialAssetsAndCatalog])
  state.backendMode = health ? 'server' : 'local'
  hub.authScreen.setServerReachable(Boolean(health))

  const replayMatchId =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('replay')?.trim() || null
      : null

  let authenticated = false
  if (state.backendMode === 'server' && serverClient.getAuthToken()) {
    try {
      const me = await serverClient.getMe()
      if (replayMatchId) {
        state.backendMode = 'server'
        state.account = me.account
        state.pveProfile = me.profile
        state.pvpRating = me.rating
        profileStore.save(me.profile)
        authenticated = true
      } else {
        await hub.handleAuthenticated(me.account, me.profile, me.rating)
        authenticated = true
      }
    } catch {
      serverClient.logout()
    }
  }

  if (replayMatchId && state.backendMode === 'server') {
    try {
      const [replay, runtime] = await Promise.all([
        serverClient.getReplay(replayMatchId),
        ensureBattleRuntime(),
      ])
      await runtime.startReplay(replay)
      return
    } catch (err) {
      showError(err)
      if (authenticated && state.account && state.pveProfile && state.pvpRating) {
        await hub.handleAuthenticated(state.account, state.pveProfile, state.pvpRating)
      }
    }
  }

  if (!authenticated) {
    showScreen('auth')
  }
}

void bootstrap().catch(showError)
