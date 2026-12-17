import type { AssetManifestResolver } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  CATALOG_PETS_BY_ID,
  CATALOG_PROGRESSION,
  getCardPresentation,
  getDefaultStarterPetId,
  getPet,
} from '../combat/catalog'
import {
  formatOrbOutcome,
  type OrbOpenOutcome,
  type PlayerProfile,
  type ProfileStore,
  type WasmProgressionAdapter,
} from '../progression/adapter'
import type {
  PlayerAccount,
  PvpRatingRecord,
  QuestStatus,
  SeasonInfo,
  ServerProgressionClient,
  WorldBossStatusResponse,
} from '../progression/server-client'
import type { PvpWebSocketClient } from '../pvp/pvp-client'
import { AuthScreen } from '../ui/auth-screen'
import { CardsPanel } from '../ui/cards-panel'
import { CodexPanel } from '../ui/codex-panel'
import { HubShell, type HubTab } from '../ui/hub-shell'
import { LeaderboardPanel } from '../ui/leaderboard-panel'
import { OrbsPanel } from '../ui/orbs-panel'
import { PetsSquadPanel } from '../ui/pets-squad-panel'
import { PvePanel } from '../ui/pve-panel'
import { PvpPanel } from '../ui/pvp-panel'
import { QuestsPanel } from '../ui/quests-panel'
import { WorldBossPanel } from '../ui/world-boss-panel'
import { copyReplayShareUrl } from './replay-player'
import type { BattleRuntime } from './battle-runtime'
import { readSeedInput, type AppState, type ScreenMode } from './state'
import type { AppDomRefs } from './template'

export interface HubControllerDeps {
  refs: AppDomRefs
  state: AppState
  assetResolver: AssetManifestResolver
  progression: WasmProgressionAdapter
  profileStore: ProfileStore
  serverClient: ServerProgressionClient
  getPvpWsClient: () => PvpWebSocketClient
  ensureBattleRuntime: () => Promise<BattleRuntime>
  getBattleRuntimeIfLoaded: () => BattleRuntime | null
  syncLiveCatalog: () => Promise<boolean>
  onShowScreen: (mode: ScreenMode) => void
  onShowError: (reason: unknown) => void
  onSetHubNotice: (message: string) => void
  onOpenSettings?: () => void
}

export function createHubController(deps: HubControllerDeps) {
  const { refs, state, assetResolver, progression, profileStore, serverClient } = deps

  function currentPlayerId(): string | null {
    return state.account?.player_id ?? serverClient.getSavedPlayerId()
  }

  async function ensureLocalProfile(): Promise<PlayerProfile> {
    if (state.pveProfile) return state.pveProfile
    const saved = profileStore.load()
    const ownedIds = saved ? Object.keys(saved.owned_pets) : []
    if (saved && ownedIds.length > 0 && ownedIds.every((id) => CATALOG_PETS_BY_ID.has(id))) {
      return saved
    }
    const starter = await progression.newStarter(getDefaultStarterPetId())
    profileStore.save(starter)
    return starter
  }

  async function mutateProfile<T>(
    fn: () => Promise<{ profile: PlayerProfile; outcome: T }>,
    formatNotice: (res: { profile: PlayerProfile; outcome: T }) => string,
  ): Promise<void> {
    try {
      const res = await fn()
      state.pveProfile = res.profile
      profileStore.save(res.profile)
      deps.onSetHubNotice(formatNotice(res))
      renderHub()
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function selectActivePet(petId: string): Promise<void> {
    if (!state.pveProfile || !state.pveProfile.owned_pets[petId]) return
    const playerId = currentPlayerId()
    if (state.backendMode === 'server' && playerId) {
      const res = await serverClient.setActivePet(playerId, petId)
      state.pveProfile = res.profile
    } else {
      state.pveProfile = { ...state.pveProfile, active_pet_id: petId }
    }
    profileStore.save(state.pveProfile)
    deps.onSetHubNotice(`Đã chọn ${getPet(petId).name} làm Pet xuất trận PvE.`)
    renderHub()
  }

  async function handleAuthenticated(
    nextAccount: PlayerAccount,
    nextProfile: PlayerProfile,
    nextRating: PvpRatingRecord,
  ): Promise<void> {
    state.backendMode = 'server'
    state.account = nextAccount
    state.pveProfile = nextProfile
    state.pvpRating = nextRating
    profileStore.save(nextProfile)
    if (serverClient.getAuthToken()) {
      deps.getPvpWsClient().connectWithUrlProvider(() => serverClient.resolveWebSocketUrl())
    }
    void refreshSeason()
    void refreshQuests(true)
    deps.onShowScreen('hub')
  }

  let cachedSeason: SeasonInfo | null = null

  async function refreshSeason(): Promise<void> {
    if (state.backendMode !== 'server') return
    try {
      const season = await serverClient.getPvpSeason()
      cachedSeason = season
      pvpPanel.setSeason(season)
      leaderboardPanel.setSeason(season)
      if (
        state.screenMode === 'hub' &&
        (hubShell.getActiveTab() === 'pvp' || hubShell.getActiveTab() === 'leaderboard')
      ) {
        renderHub()
      }
    } catch {
      // Season endpoint optional during partial rollout.
    }
  }

  async function refreshQuests(silent = false): Promise<void> {
    const playerId = currentPlayerId()
    if (state.backendMode === 'server' && playerId) {
      if (!silent) {
        questsPanel.setLoading(true)
        questsPanel.setNotice('')
        if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'quests') renderHub()
      }
      try {
        const res = await serverClient.getQuests(playerId)
        questsPanel.setQuests(res.quests)
        hubShell.setClaimableQuestsCount(questsPanel.getClaimableIds().length)
      } catch (err) {
        questsPanel.setLoading(false)
        if (!silent) deps.onShowError(err)
      }
    } else if (state.pveProfile) {
      const wasmQuests = await progression.listQuests(state.pveProfile)
      if (wasmQuests) {
        questsPanel.setQuests(wasmQuests as QuestStatus[])
        hubShell.setClaimableQuestsCount(questsPanel.getClaimableIds().length)
        questsPanel.setNotice('')
      } else {
        questsPanel.setQuests([])
        hubShell.setClaimableQuestsCount(0)
        questsPanel.setNotice('Cần kết nối Server hoặc cập nhật WASM để xem Nhiệm Vụ.')
      }
    }
    if (state.screenMode === 'hub') renderHub()
  }

  async function launchReplayById(matchId: string): Promise<void> {
    try {
      const [replay, runtime] = await Promise.all([
        serverClient.getReplay(matchId),
        deps.ensureBattleRuntime(),
      ])
      await runtime.startReplay(replay)
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function refresh5v5Targets(): Promise<void> {
    if (state.backendMode !== 'server') return
    try {
      const res = await serverClient.get5v5Targets()
      pvpPanel.set5v5Targets(res.targets)
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'pvp') {
        renderHub()
      }
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function refreshLeaderboard(): Promise<void> {
    if (state.backendMode !== 'server') return
    leaderboardPanel.setLoading(true)
    if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'leaderboard') {
      renderHub()
    }
    try {
      const mode = leaderboardPanel.getMode()
      const playerId = currentPlayerId()
      const [lb, hist] = await Promise.all([
        serverClient.getLeaderboard(mode),
        playerId ? serverClient.getPvpHistory(playerId) : Promise.resolve({ player_id: '', matches: [] }),
      ])
      leaderboardPanel.setData(lb.entries, hist.matches, cachedSeason)
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'leaderboard') {
        renderHub()
      }
    } catch (err) {
      leaderboardPanel.setLoading(false)
      deps.onShowError(err)
    }
  }

  async function refreshWorldBoss(): Promise<void> {
    if (state.backendMode !== 'server') return
    worldBossPanel.setLoading(true)
    worldBossPanel.setNotice('')
    if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'world_boss') renderHub()
    try {
      const playerId = currentPlayerId() ?? undefined
      const status = await serverClient.getWorldBossStatus(playerId)
      worldBossPanel.setStatus(status)
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'world_boss') renderHub()
    } catch (err) {
      worldBossPanel.setLoading(false)
      deps.onShowError(err)
    }
  }

  function setWorldBossStatus(status: WorldBossStatusResponse): void {
    worldBossPanel.setStatus(status)
    if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'world_boss') renderHub()
  }

  const authScreen = new AuthScreen(refs.authMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    async onLogin(username, password) {
      authScreen.setBusy(true)
      try {
        const res = await serverClient.login(username, password)
        await handleAuthenticated(res.account, res.profile, res.rating)
      } catch (err) {
        authScreen.setError(err instanceof Error ? err.message : String(err))
      }
    },
    async onRegister(username, password, displayName, starterPetId) {
      authScreen.setBusy(true)
      try {
        const res = await serverClient.register(username, password, starterPetId, displayName)
        await handleAuthenticated(res.account, res.profile, res.rating)
      } catch (err) {
        authScreen.setError(err instanceof Error ? err.message : String(err))
      }
    },
    async onGuest(starterPetId, displayName) {
      authScreen.setBusy(true)
      try {
        const res = await serverClient.guestLogin(starterPetId, displayName || undefined)
        await handleAuthenticated(res.account, res.profile, res.rating)
      } catch (err) {
        authScreen.setError(err instanceof Error ? err.message : String(err))
      }
    },
    onPlayOffline() {
      state.backendMode = 'local'
      state.account = null
      state.pvpRating = null
      void ensureLocalProfile()
        .then((prof) => {
          state.pveProfile = prof
          deps.onShowScreen('hub')
        })
        .catch(deps.onShowError)
    },
  })

  const hubShell = new HubShell(refs.hubHeaderMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onOpenSettings: () => deps.onOpenSettings?.(),
    onQuickStudioDuel(playerPetId, opponentPetId) {
      void deps
        .ensureBattleRuntime()
        .then((runtime) => runtime.startSandbox(playerPetId, opponentPetId))
        .catch(deps.onShowError)
    },
    onSelectTab(tab: HubTab) {
      deps.onSetHubNotice('')
      if (tab === 'quests') {
        void refreshQuests()
      }
      if (tab === 'world_boss' && state.backendMode === 'server') {
        void refreshWorldBoss()
      }
      if (tab === 'pvp' && state.backendMode === 'server') {
        void refresh5v5Targets()
        if (!cachedSeason) void refreshSeason()
      }
      if (tab === 'leaderboard' && state.backendMode === 'server') {
        void refreshLeaderboard()
        if (!cachedSeason) void refreshSeason()
      }
      renderHub()
    },
    async onUpgradeGuest(username, password, displayName) {
      const res = await serverClient.upgradeGuest(username, password, displayName)
      state.account = res.account
      state.pveProfile = res.profile
      state.pvpRating = res.rating
      profileStore.save(res.profile)
      deps.onSetHubNotice(`Đã liên kết tài khoản @${res.account.username}!`)
      renderHub()
    },
    onLogout() {
      deps.getPvpWsClient().disconnect()
      serverClient.logout()
      state.account = null
      state.pveProfile = null
      state.pvpRating = null
      state.activePvpMatch = null
      state.activePveMatch = null
      deps.onSetHubNotice('')
      deps.onShowScreen('auth')
      void serverClient.checkHealth().then((h) => authScreen.setServerReachable(Boolean(h)))
    },
    onReloadAssets() {
      void assetResolver
        .reload()
        .then(async (summary) => {
          await deps.syncLiveCatalog()
          const runtime = deps.getBattleRuntimeIfLoaded()
          if (runtime) {
            await runtime.reloadAssets()
          }
          deps.onSetHubNotice(
            `Đã tải lại Asset (${summary.sourceLabel}, ${summary.realPetCount} Pet thật, Catalog ${CATALOG_PETS.length} Pet).`,
          )
          renderHub()
        })
        .catch(deps.onShowError)
    },
    onToggleDevTools() {
      state.devToolsOpen = !state.devToolsOpen
      if (state.devToolsOpen) {
        void deps.ensureBattleRuntime().catch(deps.onShowError)
      }
      deps.onShowScreen(state.screenMode)
    },
  })

  const pvePanel = new PvePanel(refs.hubPanelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onStartStage(stageId) {
      void deps
        .ensureBattleRuntime()
        .then((runtime) => runtime.startPve(stageId))
        .catch(deps.onShowError)
    },
    onSelectActivePet(petId) {
      void selectActivePet(petId).catch(deps.onShowError)
    },
  })

  const petsSquadPanel = new PetsSquadPanel(refs.hubPanelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onSelectActivePet(petId) {
      void selectActivePet(petId).catch(deps.onShowError)
    },
    onLevelUpPet(petId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.levelUpPet(playerId, petId)
            : progression.levelUpPet(state.pveProfile!, petId),
        ({ outcome }) => `${getPet(petId).name} đã lên Lv ${outcome.new_level}!`,
      )
    },
    onLevelUpPetMax(petId) {
      const playerId = currentPlayerId()
      void (async () => {
        if (!state.pveProfile) return
        let current = state.pveProfile
        let gained = 0
        let finalLevel = current.owned_pets[petId]?.level ?? 1
        try {
          for (let step = 0; step < 10; step++) {
            const owned = current.owned_pets[petId]
            if (!owned || owned.level >= CATALOG_PROGRESSION.max_level) break
            const lvEntry = CATALOG_PROGRESSION.levels.find((l) => l.level === owned.level)
            if (!lvEntry || owned.exp < lvEntry.exp_to_next || current.beri < lvEntry.beri_to_next) {
              break
            }
            const res =
              state.backendMode === 'server' && playerId
                ? await serverClient.levelUpPet(playerId, petId)
                : await progression.levelUpPet(current, petId)
            current = res.profile
            finalLevel = res.outcome.new_level
            gained += 1
          }
          if (gained > 0) {
            state.pveProfile = current
            profileStore.save(current)
            deps.onSetHubNotice(
              `${getPet(petId).name} đã tăng +${gained} cấp lên Lv ${finalLevel}!`,
            )
            renderHub()
          }
        } catch (err) {
          deps.onShowError(err)
        }
      })()
    },
    onEvolvePet(petId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.evolvePet(playerId, petId)
            : progression.evolvePet(state.pveProfile!, petId),
        ({ outcome }) => {
          deps.getBattleRuntimeIfLoaded()?.playEvolutionCue()
          return `Tiến hóa thành công: ${getPet(outcome.from_pet_id).name} → ${getPet(outcome.to_pet_id).name} (giữ Lv ${outcome.level_preserved})!`
        },
      )
    },
    onSaveSquads(squads) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.updateSquads(playerId, squads)
            : progression.updateSquads(state.pveProfile!, squads),
        () => 'Đã lưu đội hình PvE / PvP!',
      )
    },
  })

  const cardsPanel = new CardsPanel(refs.hubPanelMount, {
    resolveCardAssets: (cardId, petId) => assetResolver.resolveCard(cardId, petId),
    onEquipCard(petId, cardId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.equipCard(playerId, petId, cardId)
            : progression.equipCard(state.pveProfile!, petId, cardId),
        () => `Đã lắp thẻ cho ${getPet(petId).name}.`,
      )
    },
    onUnequipCard(petId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.unequipCard(playerId, petId)
            : progression.unequipCard(state.pveProfile!, petId),
        () => `Đã tháo thẻ khỏi ${getPet(petId).name}.`,
      )
    },
    onUpgradeCard(cardId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.upgradeCard(playerId, cardId)
            : progression.upgradeCard(state.pveProfile!, cardId),
        ({ outcome }) => `Đã nâng cấp thẻ lên Lv ${outcome.new_level}!`,
      )
    },
    onCraftCard(cardId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.craftCard(playerId, cardId)
            : progression.craftCard(state.pveProfile!, cardId),
        () => `Đã chế tạo thẻ ${getCardPresentation(cardId).name}!`,
      )
    },
  })

  const orbsPanel = new OrbsPanel(refs.hubPanelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onOpenOrb(tier, count) {
      if (!state.pveProfile) return
      const playerId = currentPlayerId()
      if (count > 1) {
        if (state.backendMode === 'server' && playerId) {
          void mutateProfile(
            () => serverClient.openOrbsBatch(playerId, tier, count),
            ({ outcome }) => {
              orbsPanel.setLatestPulls(tier, outcome.results)
              for (const item of outcome.results) {
                orbsPanel.pushLog(`Tinh cầu C${tier}: ${formatOrbOutcome(item)}`)
              }
              return `Đã mở ${outcome.count} Tinh cầu C${tier}!`
            },
          )
          return
        }
        void mutateProfile(
          async () => {
            let current = state.pveProfile!
            const baseSeed = readSeedInput(refs.seed)
            const results: OrbOpenOutcome[] = []
            for (let i = 0; i < count; i++) {
              const step = await progression.openOrb(current, tier, baseSeed + BigInt(i))
              current = step.profile
              results.push(step.outcome)
            }
            return { profile: current, outcome: { count: results.length, results } }
          },
          ({ outcome }) => {
            orbsPanel.setLatestPulls(tier, outcome.results)
            for (const item of outcome.results) {
              orbsPanel.pushLog(`Tinh cầu C${tier}: ${formatOrbOutcome(item)}`)
            }
            return `Đã mở ${outcome.count} Tinh cầu C${tier}!`
          },
        )
        return
      }
      void mutateProfile(
        async () => {
          if (state.backendMode === 'server' && playerId) {
            return serverClient.openOrb(playerId, tier)
          }
          return progression.openOrb(state.pveProfile!, tier, readSeedInput(refs.seed))
        },
        ({ outcome }) => {
          const text = formatOrbOutcome(outcome)
          orbsPanel.setLatestPulls(tier, [outcome])
          orbsPanel.pushLog(`Tinh cầu C${tier}: ${text}`)
          return `Mở Tinh cầu C${tier}: ${text}`
        },
      )
    },
  })

  const pvpPanel = new PvpPanel(refs.hubPanelMount, {
    onJoinQueue(opts) {
      deps.onSetHubNotice('')
      deps.getPvpWsClient().joinQueue(opts)
    },
    onLeaveQueue() {
      deps.getPvpWsClient().leaveQueue()
    },
    onRefreshTargets() {
      void refresh5v5Targets()
    },
    onOpenSquadTab() {
      hubShell.setActiveTab('pets')
      renderHub()
    },
  })

  const leaderboardPanel = new LeaderboardPanel(refs.hubPanelMount, {
    onSelectMode() {
      void refreshLeaderboard()
    },
    onRefresh() {
      void refreshLeaderboard()
    },
    onWatchReplay(matchId) {
      void launchReplayById(matchId)
    },
    onCopyReplayLink(matchId) {
      void copyReplayShareUrl(matchId).then((copied) => {
        deps.onSetHubNotice(
          copied ? 'Đã sao chép liên kết Replay trận đấu!' : `Link Replay: ?replay=${encodeURIComponent(matchId)}`,
        )
      })
    },
  })

  const questsPanel = new QuestsPanel(refs.hubPanelMount, {
    onRefresh() {
      void refreshQuests()
    },
    onClaimAll(questIds) {
      const playerId = currentPlayerId()
      if (!state.pveProfile || questIds.length === 0) return
      questsPanel.setClaiming(questIds[0])
      renderHub()
      void (async () => {
        let totalBeri = 0
        let claimedCount = 0
        try {
          for (const qId of questIds) {
            if (state.backendMode === 'server' && playerId) {
              const res = await serverClient.claimQuest(playerId, qId)
              state.pveProfile = res.profile
              profileStore.save(res.profile)
              totalBeri += res.outcome.reward_beri
              claimedCount += 1
              if (res.quests) questsPanel.setQuests(res.quests)
            } else if (state.pveProfile) {
              const res = await progression.claimQuest(state.pveProfile, qId)
              if (res) {
                state.pveProfile = res.profile
                profileStore.save(res.profile)
                claimedCount += 1
              }
            }
          }
          hubShell.setClaimableQuestsCount(questsPanel.getClaimableIds().length)
          deps.onSetHubNotice(
            totalBeri > 0
              ? `Đã nhận ${claimedCount} nhiệm vụ (+${totalBeri.toLocaleString('vi-VN')} Beri)!`
              : `Đã nhận thưởng ${claimedCount} nhiệm vụ!`,
          )
          await refreshQuests(true)
        } catch (err) {
          questsPanel.setClaiming(null)
          deps.onShowError(err)
          renderHub()
        }
      })()
    },
    onClaim(questId) {
      const playerId = currentPlayerId()
      if (!state.pveProfile) return
      questsPanel.setClaiming(questId)
      renderHub()
      if (state.backendMode === 'server' && playerId) {
        void serverClient
          .claimQuest(playerId, questId)
          .then((res) => {
            state.pveProfile = res.profile
            profileStore.save(res.profile)
            deps.onSetHubNotice(`Đã nhận thưởng nhiệm vụ (+${res.outcome.reward_beri} Beri)!`)
            if (res.quests) {
              questsPanel.setQuests(res.quests)
              hubShell.setClaimableQuestsCount(questsPanel.getClaimableIds().length)
              renderHub()
            } else {
              void refreshQuests()
            }
          })
          .catch((err) => {
            questsPanel.setClaiming(null)
            deps.onShowError(err)
            renderHub()
          })
      } else {
        void progression
          .claimQuest(state.pveProfile, questId)
          .then((res) => {
            if (!res) {
              questsPanel.setClaiming(null)
              deps.onSetHubNotice('Nhận thưởng nhiệm vụ ngoại tuyến chưa khả dụng.')
              renderHub()
              return
            }
            state.pveProfile = res.profile
            profileStore.save(res.profile)
            deps.onSetHubNotice('Đã nhận thưởng nhiệm vụ!')
            void refreshQuests()
          })
          .catch((err) => {
            questsPanel.setClaiming(null)
            deps.onShowError(err)
            renderHub()
          })
      }
    },
  })

  const codexPanel = new CodexPanel(refs.hubPanelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onSelectOwnedPet(petId) {
      void selectActivePet(petId).catch(deps.onShowError)
    },
  })

  const worldBossPanel = new WorldBossPanel(refs.hubPanelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onRefresh() {
      void refreshWorldBoss()
    },
    onStartRaid(petId) {
      const playerId = currentPlayerId()
      if (state.backendMode !== 'server' || !playerId) {
        deps.onShowError('Cần đăng nhập chế độ trực tuyến để vào Raid Boss Thế Giới.')
        return
      }
      deps.onSetHubNotice('')
      void serverClient
        .startWorldBossSession(playerId, petId)
        .then(async (started) => {
          const runtime = await deps.ensureBattleRuntime()
          await runtime.startWorldBoss(started)
        })
        .catch(deps.onShowError)
    },
    onClaimMilestone(threshold) {
      const playerId = currentPlayerId()
      if (state.backendMode !== 'server' || !playerId) return
      worldBossPanel.setClaiming(threshold)
      renderHub()
      void serverClient
        .claimWorldBossMilestone(playerId, threshold)
        .then((res) => {
          state.pveProfile = res.profile
          profileStore.save(res.profile)
          worldBossPanel.setStatus(res.status)
          deps.onSetHubNotice(
            `Đã nhận quà mốc ${threshold.toLocaleString('vi-VN')} sát thương (+${res.outcome.beri_gained} Beri)!`,
          )
          renderHub()
        })
        .catch((err) => {
          worldBossPanel.setClaiming(null)
          deps.onShowError(err)
          renderHub()
        })
    },
    onWatchReplay(matchId) {
      void launchReplayById(matchId)
    },
  })

  function renderHub(): void {
    if (!state.pveProfile) return
    const busy = deps.getBattleRuntimeIfLoaded()?.isBusy() ?? false
    hubShell.render({
      account: state.account,
      profile: state.pveProfile,
      rating: state.pvpRating,
      backendMode: state.backendMode,
      devToolsOpen: state.devToolsOpen,
      busy,
    })
    const tab = hubShell.getActiveTab()
    if (tab === 'campaign') {
      pvePanel.render(state.pveProfile, busy, state.activePveMatch?.stageId ?? null)
    } else if (tab === 'world_boss') {
      worldBossPanel.render(state.pveProfile, state.backendMode === 'server', busy)
    } else if (tab === 'codex') {
      codexPanel.render(state.pveProfile, busy)
    } else if (tab === 'pets') {
      petsSquadPanel.render(state.pveProfile, busy)
    } else if (tab === 'cards') {
      cardsPanel.render(state.pveProfile, busy)
    } else if (tab === 'orbs') {
      orbsPanel.render(state.pveProfile, busy)
    } else if (tab === 'quests') {
      questsPanel.render(state.backendMode === 'server', busy)
    } else if (tab === 'pvp') {
      pvpPanel.render(state.pveProfile, state.pvpRating, busy, state.backendMode === 'server')
    } else {
      leaderboardPanel.render(currentPlayerId(), state.backendMode === 'server', state.pvpRating)
    }
  }

  function refreshCatalogBoundViews(): void {
    if (state.screenMode === 'auth') authScreen.render()
    if (state.screenMode === 'hub') renderHub()
  }

  return {
    authScreen,
    hubShell,
    pvpPanel,
    renderHub,
    setWorldBossStatus,
    handleAuthenticated,
    refreshCatalogBoundViews,
  }
}
