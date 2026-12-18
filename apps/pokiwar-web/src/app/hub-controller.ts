import type { AssetManifestResolver } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  CATALOG_PETS_BY_ID,
  CATALOG_PROGRESSION,
  getCardPresentation,
  getDefaultStarterPetId,
  getPet,
} from '../combat/catalog'
import { computePetFullSpecs } from '../combat/pet-specs'
import {
  formatOrbOutcome,
  type AccountMeritSummary,
  type BannerInfo,
  type ItemSourceReport,
  type OrbOpenOutcome,
  type PlayerProfile,
  type ProfileStore,
  type PullHistoryEntry,
  type ShopItemView,
  type SynthesizeRecipe,
  type TowerFloorView,
  type TowerOverviewPayload,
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
import { CoopFriendsPanel } from '../ui/coop-friends-panel'
import { GachaBannersPanel } from '../ui/gacha-banners-panel'
import { HubShell, type HubTab } from '../ui/hub-shell'
import { renderInlineAcquireModal } from '../ui/inline-acquire-modal'
import { LeaderboardPanel } from '../ui/leaderboard-panel'
import { OrbsPanel } from '../ui/orbs-panel'
import { PetsSquadPanel, type PetInspectorSubTab } from '../ui/pets-squad-panel'
import { PvePanel } from '../ui/pve-panel'
import { PvpPanel } from '../ui/pvp-panel'
import { QuestsPanel } from '../ui/quests-panel'
import { ShopPanel } from '../ui/shop-panel'
import { TowerPanel } from '../ui/tower-panel'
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
    void refreshAccountMerit()
    deps.onShowScreen('hub')
  }

  let cachedSeason: SeasonInfo | null = null
  let cachedMerit: AccountMeritSummary | null = null

  async function refreshAccountMerit(): Promise<void> {
    if (!state.pveProfile) return
    const playerId = currentPlayerId()
    try {
      cachedMerit =
        state.backendMode === 'server' && playerId
          ? await serverClient.getAccountMerit(playerId)
          : await progression.commercialQuery<AccountMeritSummary>(state.pveProfile, {
              kind: 'account_merit',
            })
      if (state.screenMode === 'hub') renderHub()
    } catch {
      // Optional merit badge refresh
    }
  }

  async function refreshBanners(): Promise<void> {
    if (!state.pveProfile) return
    const playerId = currentPlayerId()
    try {
      if (state.backendMode === 'server' && playerId) {
        const res = await serverClient.getBanners(playerId)
        gachaBannersPanel.setData(res.banners, res.pull_history)
      } else {
        const banners = await progression.commercialQuery<BannerInfo[]>(state.pveProfile, {
          kind: 'banners',
        })
        gachaBannersPanel.setData(banners, (state.pveProfile.pull_history ?? []) as PullHistoryEntry[])
      }
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'banners') renderHub()
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function refreshShop(): Promise<void> {
    if (!state.pveProfile) return
    const playerId = currentPlayerId()
    try {
      if (state.backendMode === 'server' && playerId) {
        const res = await serverClient.getShop(playerId)
        shopPanel.setData(res.items, res.synthesis_recipes)
      } else {
        const [items, recipes] = await Promise.all([
          progression.commercialQuery<ShopItemView[]>(state.pveProfile, { kind: 'shop_items' }),
          progression.commercialQuery<SynthesizeRecipe[]>(state.pveProfile, {
            kind: 'synthesis_recipes',
          }),
        ])
        shopPanel.setData(items, recipes)
      }
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'shop') renderHub()
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function refreshTower(towerId = towerPanel.getSelectedTowerId()): Promise<void> {
    if (!state.pveProfile) return
    const playerId = currentPlayerId()
    try {
      if (state.backendMode === 'server' && playerId) {
        const overview = await serverClient.getTowerFloors(playerId, towerId)
        towerPanel.setOverview(overview)
      } else {
        const floors = await progression.commercialQuery<TowerFloorView[]>(state.pveProfile, {
          kind: 'tower_floors',
          tower_id: towerId,
        })
        const overview: TowerOverviewPayload = {
          tower_id: towerId,
          highest_spire_floor: state.pveProfile.tower_progress?.highest_spire_floor ?? 0,
          swept_today: false,
          floors,
        }
        towerPanel.setOverview(overview)
      }
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'tower') renderHub()
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function refreshCoop(): Promise<void> {
    const playerId = currentPlayerId()
    if (state.backendMode !== 'server' || !playerId) return
    try {
      const [friends, bosses, rooms] = await Promise.all([
        serverClient.getFriends(playerId),
        serverClient.getCoopBosses(),
        serverClient.getCoopRooms(),
      ])
      coopFriendsPanel.setData(friends, bosses, rooms)
      if (state.screenMode === 'hub' && hubShell.getActiveTab() === 'coop') renderHub()
    } catch (err) {
      deps.onShowError(err)
    }
  }

  async function openInlineAcquire(
    resourceKey: string,
    deficit: number,
    petCtx?: { petId: string; petName: string; subTab: PetInspectorSubTab },
  ): Promise<void> {
    if (!state.pveProfile) return
    const playerId = currentPlayerId()
    try {
      const report: ItemSourceReport =
        state.backendMode === 'server' && playerId
          ? await serverClient.getItemSources(playerId, resourceKey, deficit)
          : await progression.commercialQuery<ItemSourceReport>(state.pveProfile, {
              kind: 'item_sources',
              resource_key: resourceKey,
              deficit,
            })
      renderInlineAcquireModal(refs.modalHost, report, petCtx?.petName ?? null, {
        async onQuickBuy(itemId, quantity) {
          await mutateProfile(
            () =>
              state.backendMode === 'server' && playerId
                ? serverClient.buyShopItem(playerId, itemId, quantity)
                : progression.commercialMutate(state.pveProfile!, {
                    kind: 'buy_shop_item',
                    item_id: itemId,
                    quantity,
                  }),
            () => `Mua nhanh tại chỗ thành công (×${quantity})! Tiếp tục nâng cấp ngay.`,
          )
          refs.modalHost.hidden = true
          refs.modalHost.innerHTML = ''
          void refreshShop()
        },
        async onSynthesize(recipeId, quantity) {
          await mutateProfile(
            () =>
              state.backendMode === 'server' && playerId
                ? serverClient.synthesizeMaterial(playerId, recipeId, quantity)
                : progression.commercialMutate(state.pveProfile!, {
                    kind: 'synthesize_material',
                    recipe_id: recipeId,
                    quantity,
                  }),
            () => `Luyện kim hợp thành ×${quantity} thành công!`,
          )
          refs.modalHost.hidden = true
          refs.modalHost.innerHTML = ''
        },
        async onSweepStage(stageId, count) {
          const petId =
            state.pveProfile?.active_pet_id ??
            Object.keys(state.pveProfile?.owned_pets ?? {})[0] ??
            getDefaultStarterPetId()
          await mutateProfile(
            () =>
              state.backendMode === 'server' && playerId
                ? serverClient.sweepPveStage(playerId, stageId, petId, count)
                : progression.commercialMutate(state.pveProfile!, {
                    kind: 'sweep_pve_stage',
                    stage_id: stageId,
                    pet_id: petId,
                    count,
                  }),
            () => `Càn quét ×${count} thành công! Nguyên liệu đã về kho.`,
          )
          refs.modalHost.hidden = true
          refs.modalHost.innerHTML = ''
        },
        onJumpToSource(tab, label) {
          if (petCtx) {
            state.materialReturnContext = {
              petId: petCtx.petId,
              petName: petCtx.petName,
              resourceLabel: label,
              petSubTab: petCtx.subTab,
            }
          }
          hubShell.setActiveTab(tab)
          if (tab === 'shop') void refreshShop()
          if (tab === 'tower') void refreshTower()
          if (tab === 'banners') void refreshBanners()
          renderHub()
        },
        onClose() {
          renderHub()
        },
      })
    } catch (err) {
      deps.onShowError(err)
    }
  }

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

  const safeResolveBoardIcons = () => {
    try {
      return assetResolver.resolveBoardIcons()
    } catch {
      return undefined
    }
  }

  const authScreen = new AuthScreen(refs.authMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    resolveArenaAssets: (regionId) => assetResolver.resolveArena(regionId),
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

  const hubShell = new HubShell(
    refs.hubHeaderMount,
    {
      resolvePetAssets: (id) => assetResolver.resolvePet(id),
      resolveArenaAssets: (regionId) => assetResolver.resolveArena(regionId),
    onOpenSettings: () => deps.onOpenSettings?.(),
    onOpenResourceSource(resourceKey, deficit) {
      void openInlineAcquire(resourceKey, deficit)
    },
    onReturnToPetUpgrade() {
      const ctx = state.materialReturnContext
      if (ctx) {
        petsSquadPanel.focusPet(ctx.petId, ctx.petSubTab)
        state.materialReturnContext = null
      }
      hubShell.setActiveTab('pets')
      renderHub()
    },
    onDismissReturnContext() {
      state.materialReturnContext = null
      renderHub()
    },
    onClaimCheckin() {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.claimCheckin(playerId)
            : progression.commercialMutate(state.pveProfile!, { kind: 'claim_checkin' }),
        () => 'Điểm danh 7 Ngày thành công! Quà đã cộng vào kho.',
      )
    },
    onClaimAllMail() {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.claimAllMail(playerId)
            : progression.commercialMutate(state.pveProfile!, { kind: 'claim_all_mail' }),
        () => 'Đã nhận toàn bộ quà trong Hộp Thư Thánh Địa!',
      )
    },
    onStartExpedition() {
      const playerId = currentPlayerId()
      const ownedIds = Object.keys(state.pveProfile?.owned_pets ?? {}).slice(0, 3)
      if (ownedIds.length === 0) return
      const el = getPet(ownedIds[0]).element
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.startExpedition(playerId, 'exp_sanctuary_1', ownedIds, el)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'start_expedition',
                slot_id: 'exp_sanctuary_1',
                pet_ids: ownedIds,
                element: el,
              }),
        () => `Đã cử ${ownedIds.length} Pet đi Thám Hiểm Nhàn Rỗi! Thu hoạch sau vài giây.`,
      )
    },
    onClaimExpedition(slotId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.claimExpedition(playerId, slotId)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'claim_expedition',
                slot_id: slotId,
              }),
        () => 'Đã thu hoạch chiến lợi phẩm Thám Hiểm Nhàn Rỗi!',
      )
    },
    onQuickStudioDuel(playerPetId, opponentPetId) {
      void deps
        .ensureBattleRuntime()
        .then((runtime) => runtime.startSandbox(playerPetId, opponentPetId))
        .catch(deps.onShowError)
    },
    onSelectTab(tab: HubTab) {
      deps.onSetHubNotice('')
      if (tab === 'quests') void refreshQuests()
      if (tab === 'banners') void refreshBanners()
      if (tab === 'shop') void refreshShop()
      if (tab === 'tower') void refreshTower()
      if (tab === 'coop') void refreshCoop()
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
    },
    refs.hubFooterMount,
  )

  const submodeHost = document.createElement('div')
  submodeHost.style.display = 'flex'
  submodeHost.style.justifyContent = 'center'
  submodeHost.style.flex = 'none'
  const panelMount = document.createElement('div')
  panelMount.className = 'hub-panel-body'
  refs.hubPanelMount.innerHTML = ''
  refs.hubPanelMount.append(submodeHost, panelMount)

  const pvePanel = new PvePanel(panelMount, {
    assetResolver,
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    resolveArenaAssets: (regionId) => assetResolver.resolveArena(regionId),
    resolveCardAssets: (cardId, petId) => assetResolver.resolveCard(cardId, petId),
    onOpenPetsTab() {
      hubShell.setActiveTab('pets')
      renderHub()
    },
    onOpenCardsTab() {
      hubShell.setActiveTab('cards')
      renderHub()
    },
    onOpenCoopTab() {
      hubShell.setActiveTab('coop')
      void refreshCoop()
      renderHub()
    },
    onStartStage(stageId) {
      void deps
        .ensureBattleRuntime()
        .then((runtime) => runtime.startPve(stageId))
        .catch(deps.onShowError)
    },
    onSweepStage(stageId, count) {
      const playerId = currentPlayerId()
      const petId =
        state.pveProfile?.active_pet_id ??
        Object.keys(state.pveProfile?.owned_pets ?? {})[0] ??
        getDefaultStarterPetId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.sweepPveStage(playerId, stageId, petId, count)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'sweep_pve_stage',
                stage_id: stageId,
                pet_id: petId,
                count,
              }),
        ({ outcome }) => {
          const o = outcome as { total_beri?: number; total_element_stones?: number }
          return `Càn quét ×${count} thành công! +${o.total_beri ?? 0} Beri · +${o.total_element_stones ?? 0} Đá Ngũ Hành · +${count} Sách EXP`
        },
      )
    },
    onSelectActivePet(petId) {
      void selectActivePet(petId).catch(deps.onShowError)
    },
  })

  const petsSquadPanel = new PetsSquadPanel(panelMount, {
    assetResolver,
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    resolveBoardIcons: safeResolveBoardIcons,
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
    onUseExpBooks(petId, targetLevels) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.useExpBooks(playerId, petId, targetLevels)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'use_exp_books',
                pet_id: petId,
                target_levels: targetLevels,
              }),
        ({ outcome }) => {
          void refreshAccountMerit()
          const o = outcome as { levels_gained?: number; new_level?: number }
          return `${getPet(petId).name} tăng +${o.levels_gained ?? 1} cấp → Lv ${o.new_level ?? ''}!`
        },
      )
    },
    onAwakenPetStar(petId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.awakenPetStar(playerId, petId)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'awaken_pet_star',
                pet_id: petId,
              }),
        ({ outcome }) => {
          void refreshAccountMerit()
          const o = outcome as { new_star?: number }
          return `Đột Phá Sao thành công! ${getPet(petId).name} đạt ${o.new_star ?? 2}★!`
        },
      )
    },
    onEquipCard(petId, cardId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.equipCard(playerId, petId, cardId)
            : progression.equipCard(state.pveProfile!, petId, cardId),
        () => `Đã lắp Thẻ Ultimate cho ${getPet(petId).name}.`,
      )
    },
    onUnequipCard(petId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.unequipCard(playerId, petId)
            : progression.unequipCard(state.pveProfile!, petId),
        () => `Đã tháo Thẻ khỏi ${getPet(petId).name}.`,
      )
    },
    onForgeRune(set, slot) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.forgeRune(playerId, set, slot)
            : progression.commercialMutate(state.pveProfile!, { kind: 'forge_rune', set, slot }),
        () => `Rèn Cổ Ngữ Ô ${slot} thành công!`,
      )
    },
    onUpgradeRune(runeUid) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.upgradeRune(playerId, runeUid)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'upgrade_rune',
                rune_uid: runeUid,
              }),
        () => {
          void refreshAccountMerit()
          return 'Cường hóa Cổ Ngữ thành công!'
        },
      )
    },
    onEquipRune(petId, runeUid) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.equipRune(playerId, petId, runeUid)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'equip_rune',
                pet_id: petId,
                rune_uid: runeUid,
              }),
        () => {
          void refreshAccountMerit()
          return `Đã lắp Cổ Ngữ cho ${getPet(petId).name}!`
        },
      )
    },
    onUnequipRune(petId, slot) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.unequipRune(playerId, petId, slot)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'unequip_rune',
                pet_id: petId,
                slot,
              }),
        () => `Đã tháo Cổ Ngữ Ô ${slot}.`,
      )
    },
    onAutoEquipRunes(petId) {
      const playerId = currentPlayerId()
      void mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.autoEquipRunes(playerId, petId)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'auto_equip_runes',
                pet_id: petId,
              }),
        () => {
          void refreshAccountMerit()
          return `Đã tự lắp bộ Cổ Ngữ tối ưu cho ${getPet(petId).name}!`
        },
      )
    },
    onOpenMaterialAcquire(petId, petName, resourceKey, deficit, subTab) {
      void openInlineAcquire(resourceKey, deficit, { petId, petName, subTab })
    },
  })

  const gachaBannersPanel = new GachaBannersPanel(panelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    assetResolver,
    async onPull(bannerId, count) {
      const playerId = currentPlayerId()
      await mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.pullBanner(playerId, bannerId, count)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'pull_banner',
                banner_id: bannerId,
                count,
              }),
        ({ outcome }) => {
          gachaBannersPanel.setLastPull(outcome as never)
          void refreshBanners()
          void refreshAccountMerit()
          return `Triệu hồi Banner ×${count} thành công!`
        },
      )
    },
    async onSaveWishlist(bannerId, petIds) {
      const playerId = currentPlayerId()
      await mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.setBannerWishlist(playerId, bannerId, petIds)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'set_wishlist',
                banner_id: bannerId,
                pet_ids: petIds,
              }),
        () => {
          void refreshBanners()
          return `Đã lưu ${petIds.length}/3 Pet Tâm Nguyện!`
        },
      )
    },
    async onRedeemSpark(bannerId) {
      const playerId = currentPlayerId()
      await mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.redeemBannerSpark(playerId, bannerId)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'redeem_spark',
                banner_id: bannerId,
                pet_id: null,
              }),
        () => {
          void refreshBanners()
          return 'Đã đổi Spark nhận thẳng Pet Chủ Lực!'
        },
      )
    },
    onOpenAcquire(resourceKey, deficit) {
      void openInlineAcquire(resourceKey, deficit)
    },
  })

  const shopPanel = new ShopPanel(panelMount, {
    async onBuy(itemId, quantity) {
      const playerId = currentPlayerId()
      await mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.buyShopItem(playerId, itemId, quantity)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'buy_shop_item',
                item_id: itemId,
                quantity,
              }),
        () => {
          void refreshShop()
          return `Mua vật phẩm ×${quantity} thành công!`
        },
      )
    },
    async onSynthesize(recipeId, quantity) {
      const playerId = currentPlayerId()
      await mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.synthesizeMaterial(playerId, recipeId, quantity)
            : progression.commercialMutate(state.pveProfile!, {
                kind: 'synthesize_material',
                recipe_id: recipeId,
                quantity,
              }),
        () => `Luyện kim hợp thành ×${quantity} thành công!`,
      )
    },
  })

  const towerPanel = new TowerPanel(panelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    assetResolver,
    async onSelectTower(towerId) {
      await refreshTower(towerId)
    },
    async onChallengeFloor(towerId, floor) {
      try {
        const runtime = await deps.ensureBattleRuntime()
        await runtime.startTowerBattle(towerId, floor)
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onDailySweep() {
      const playerId = currentPlayerId()
      await mutateProfile(
        () =>
          state.backendMode === 'server' && playerId
            ? serverClient.sweepTowerDaily(playerId)
            : progression.commercialMutate(state.pveProfile!, { kind: 'sweep_tower_daily' }),
        () => {
          void refreshTower()
          return 'Càn quét Tháp Chiến Thuật hằng ngày thành công!'
        },
      )
    },
  })

  const coopFriendsPanel = new CoopFriendsPanel(panelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    resolveArenaAssets: (regionId) => assetResolver.resolveArena(regionId),
    async onAddFriend(username) {
      const playerId = currentPlayerId()
      if (!playerId) return
      try {
        const added = await serverClient.addFriend(playerId, username)
        deps.onSetHubNotice(`Đã kết bạn với ${added.display_name}!`)
        await refreshCoop()
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onGiftFriend(friendId) {
      const playerId = currentPlayerId()
      if (!playerId) return
      await mutateProfile(
        () => serverClient.giftFriend(playerId, friendId),
        () => {
          void refreshCoop()
          return 'Đã tặng quà bạn bè (+100 Điểm Tình Bạn)!'
        },
      )
    },
    async onCreateRoom(bossId) {
      const playerId = currentPlayerId()
      if (!playerId || !state.pveProfile) return
      const petId =
        state.pveProfile.active_pet_id ??
        Object.keys(state.pveProfile.owned_pets)[0] ??
        getDefaultStarterPetId()
      try {
        const room = await serverClient.createCoopRoom(playerId, bossId, petId)
        coopFriendsPanel.setActiveRoom(room)
        deps.onSetHubNotice(`Đã tạo phòng Co-op [${room.invite_code}] — Hãy chiêu mộ đồng đội hoặc gửi mã cho bạn bè!`)
        renderHub()
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onJoinRoom(code) {
      const playerId = currentPlayerId()
      if (!playerId || !state.pveProfile) return
      const petId =
        state.pveProfile.active_pet_id ??
        Object.keys(state.pveProfile.owned_pets)[0] ??
        getDefaultStarterPetId()
      try {
        const room = await serverClient.joinCoopRoom(code, playerId, petId)
        coopFriendsPanel.setActiveRoom(room)
        deps.onSetHubNotice(`Đã gia nhập phòng Co-op [${room.invite_code}]!`)
        renderHub()
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onRecruitAlly(roomId, allyId) {
      const playerId = currentPlayerId()
      if (!playerId) return
      try {
        const room = await serverClient.recruitCoopAlly(roomId, playerId, allyId)
        coopFriendsPanel.setActiveRoom(room)
        deps.onSetHubNotice('Đã chiêu mộ Đồng Hành Hỗ Trợ! Hào Quang Liên Kích đã kích hoạt!')
        renderHub()
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onPing(roomId, message, cell) {
      const playerId = currentPlayerId()
      if (!playerId) return
      try {
        const room = await serverClient.postCoopPing(roomId, playerId, message, cell)
        coopFriendsPanel.setActiveRoom(room)
        renderHub()
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onStartCoopBattle(roomId) {
      try {
        const runtime = await deps.ensureBattleRuntime()
        await runtime.startCoopBattle(roomId)
      } catch (err) {
        deps.onShowError(err)
      }
    },
    async onRefresh() {
      await refreshCoop()
    },
  })

  const cardsPanel = new CardsPanel(panelMount, {
    resolveCardAssets: (cardId, petId) => assetResolver.resolveCard(cardId, petId),
    resolvePetAssets: (petId) => assetResolver.resolvePet(petId),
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

  const orbsPanel = new OrbsPanel(panelMount, {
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

  const pvpPanel = new PvpPanel(panelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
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

  const leaderboardPanel = new LeaderboardPanel(panelMount, {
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

  const questsPanel = new QuestsPanel(panelMount, {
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

  const codexPanel = new CodexPanel(panelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    onSelectOwnedPet(petId) {
      void selectActivePet(petId).catch(deps.onShowError)
    },
  })

  const worldBossPanel = new WorldBossPanel(panelMount, {
    resolvePetAssets: (id) => assetResolver.resolvePet(id),
    resolveArenaAssets: (regionId) => assetResolver.resolveArena(regionId),
    assetResolver,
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
    const activePetId =
      state.pveProfile.active_pet_id ??
      Object.keys(state.pveProfile.owned_pets)[0] ??
      getDefaultStarterPetId()
    const ownedActive = state.pveProfile.owned_pets[activePetId]
    const activeMerit = ownedActive
      ? computePetFullSpecs(getPet(activePetId), ownedActive.level, ownedActive.star_rank ?? 1).meritEstimate
      : 2_000

    hubShell.render({
      account: state.account,
      profile: state.pveProfile,
      rating: state.pvpRating,
      backendMode: state.backendMode,
      devToolsOpen: state.devToolsOpen,
      busy,
      accountMerit: cachedMerit?.account_merit,
      accountRankTitle: cachedMerit?.rank_title,
      returnContext: state.materialReturnContext,
    })
    const tab = hubShell.getActiveTab()

    // Bind open painted fantasy backdrop directly onto hubMount
    const backdropKey =
      tab === 'campaign'
        ? pvePanel.getActiveRegionId()
        : tab === 'tower' || tab === 'world_boss' || tab === 'coop'
          ? 'region_4'
          : tab === 'pvp' || tab === 'leaderboard'
            ? 'region_5'
            : tab === 'orbs' || tab === 'banners' || tab === 'shop'
              ? 'region_3'
              : 'region_2'
    const bgUrl = assetResolver.resolveArena(backdropKey)?.backdropUrl
    if (bgUrl) {
      refs.hubMount.style.backgroundImage = `url("${bgUrl}")`
    }

    // Render clean sub-mode pill switcher ONLY for merged room groups
    const SUBMODE_GROUPS: { tabs: HubTab[]; items: { id: HubTab; label: string }[] }[] = [
      {
        tabs: ['campaign', 'tower'],
        items: [
          { id: 'campaign', label: 'Bản Đồ Phiêu Lưu' },
          { id: 'tower', label: 'Tháp Cổ' },
        ],
      },
      {
        tabs: ['pets', 'cards'],
        items: [
          { id: 'pets', label: 'Linh Thú' },
          { id: 'cards', label: 'Kho Thẻ' },
        ],
      },
      {
        tabs: ['orbs', 'banners', 'shop'],
        items: [
          { id: 'orbs', label: 'Tinh Cầu' },
          { id: 'banners', label: 'Triệu Hồi Tinh Tú' },
          { id: 'shop', label: 'Cửa Hàng' },
        ],
      },
      {
        tabs: ['world_boss', 'coop'],
        items: [
          { id: 'world_boss', label: 'Boss Thế Giới' },
          { id: 'coop', label: 'Tổ Đội Co-op' },
        ],
      },
    ]
    submodeHost.innerHTML = ''
    const group = SUBMODE_GROUPS.find((g) => g.tabs.includes(tab))
    if (group) {
      const bar = document.createElement('div')
      bar.className = 'pk-submode-bar'
      for (const item of group.items) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = tab === item.id ? 'is-active' : ''
        btn.dataset.submodeTab = item.id
        btn.disabled = busy
        btn.textContent = item.label
        btn.onclick = () => {
          hubShell.setActiveTab(item.id)
          if (item.id === 'banners') void refreshBanners()
          if (item.id === 'shop') void refreshShop()
          if (item.id === 'tower') void refreshTower()
          if (item.id === 'coop') void refreshCoop()
          if (item.id === 'world_boss' && state.backendMode === 'server') void refreshWorldBoss()
          renderHub()
        }
        bar.append(btn)
      }
      submodeHost.append(bar)
    }

    if (tab === 'campaign') {
      pvePanel.render(state.pveProfile, busy, state.activePveMatch?.stageId ?? null)
    } else if (tab === 'tower') {
      towerPanel.render(state.pveProfile, activeMerit, busy)
    } else if (tab === 'world_boss') {
      worldBossPanel.render(state.pveProfile, state.backendMode === 'server', busy)
    } else if (tab === 'coop') {
      coopFriendsPanel.render(state.pveProfile, state.backendMode, busy)
    } else if (tab === 'codex') {
      codexPanel.render(state.pveProfile, busy)
    } else if (tab === 'pets') {
      petsSquadPanel.render(state.pveProfile, busy)
    } else if (tab === 'banners') {
      gachaBannersPanel.render(state.pveProfile, busy)
    } else if (tab === 'shop') {
      shopPanel.render(state.pveProfile, busy)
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
