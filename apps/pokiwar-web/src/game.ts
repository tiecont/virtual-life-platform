import {studio,currentSnapshot} from './studio-config'
import './style.css'
import './ui/duel.css'
import { openCollection } from './ui/collection'
import { AssetManifestResolver } from './assets/manifest-resolver'
import { WasmCombatAdapter } from './combat/adapter'
import {
  CARD_PRESENTATION,
  buildCatalogMatchConfig,
  getPet,
  getStage,
} from './combat/catalog'
import { BattleDirector } from './combat/director'
import { Duel } from './combat/duel'
import type { Card, Resolution, Side, ViewState } from './combat/wire'
import {
  ProfileStore,
  WasmProgressionAdapter,
  formatOrbOutcome,
  formatStageWinSummary,
  type PlayerProfile,
} from './progression/adapter'
import { ServerProgressionClient } from './progression/server-client'
import { Arena } from './scene/arena'
import { CombatAudio, type AudioChannel } from './scene/audio'
import { Cues } from './scene/cues'
import { BOARD_X, BOARD_Y, H, TILE, W, gems } from './scene/paint'
import { selectBoardCell } from './ui/board-selection'
import { CardCutIn, skillFace } from './ui/card-cutin'
import { Hud, resources } from './ui/hud'
import type { Gem } from './combat/wire'
import { icon, type IconName } from './ui/icons'
import { PvePanel } from './ui/pve-panel'
import { bindSeedControls } from './ui/seed-controls'
import { Tuner } from './ui/tuner'

type AppMode = 'sandbox' | 'pve'
type BackendMode = 'server' | 'local'

let appMode: AppMode = 'sandbox'
let backendMode: BackendMode = 'local'
let serverPlayerId: string | null = null
let playerPetId = studio.defaults.player
let opponentPetId = studio.defaults.opponent
let pveProfile: PlayerProfile | null = null
let activePveMatch: {
  stageId: string
  playerPetId: string
  matchId: string | null
  seed: bigint
  backend: BackendMode
  recorded: boolean
} | null = null

const root = document.querySelector<HTMLElement>('#app')!
root.innerHTML = `
  <main class="layout">
    <section class="duel" aria-label="Đấu trường Ngũ Hành">
      <div class="opening" role="status"><strong>Đấu trường Ngũ Hành</strong>Đang chuẩn bị trận đấu…</div>
      <dialog class="campaign">
        <header class="window-head"><h2>Chiến dịch</h2><button data-mode="sandbox">Đấu tự do</button><button data-return>Về trận đấu</button></header>
        <section class="pve-hub" aria-label="Chiến dịch PvE và Kho Pet"></section>
      </dialog>
      <dialog class="collection"></dialog>
      <div class="stage">
        <div class="round"><small>LƯỢT</small><strong data-round>1</strong></div>
        <p data-turn aria-live="polite">Đang tải…</p>
        <div class="canvas" aria-hidden="true"></div>
        <div class="pet player" data-pet="player"></div>
        <div class="pet opponent" data-pet="opponent"></div>
        <aside class="wave-tally" aria-label="Ngọc chờ xử lý" hidden>
          <strong>Ngọc chờ xử lý</strong><div data-tally-rows></div>
        </aside>
        <button data-hint disabled>${icon('brand')} Gợi ý</button>
        <div class="board-key" aria-label="Ý nghĩa ngọc">
          ${Object.entries(gems).map(([kind, gem]) =>
            `<span><img alt="" data-gem-key="${kind}">${gem.label}</span>`).join('')}
        </div>
        <div class="board-hit" role="group" aria-label="Bàn cờ 8 x 8"></div>
        <div class="result" role="status" hidden><div class="winner"></div><strong></strong><small></small><button data-again></button></div>
        <div class="card-cutin" hidden>
          <div class="cutin-backdrop"></div>
          <div class="cutin-panel" role="status"></div>
        </div>
      </div>
      <footer class="deck">
        <div class="dock">
          <button data-collection>${icon('collection')}Bộ sưu tập</button>
          <button data-mode="pve">${icon('campaign')}Chiến dịch</button>
        </div>
        <div class="cards" aria-label="Thẻ Ultimate"></div>
        <div class="dock">
          <button data-new>${icon('replay')}Trận mới</button>
          <button data-settings>${icon('settings')}Cài đặt</button>
        </div>
      </footer>
      <p class="error" role="alert" hidden></p>
    </section>
    <dialog class="tuner">
      <header class="window-head"><h2>Cài đặt</h2><form method="dialog"><button aria-label="Đóng">×</button></form></header>
      <div class="tuner-body">
        <div class="speed-line"><span>Tốc độ</span><div data-speeds class="segmented"></div></div>
        <label><input type="checkbox" data-battle-fx checked> Hiệu ứng chiến đấu</label>
        <label><input type="checkbox" data-shader-vfx checked> Shader VFX</label>
        <fieldset class="tuner-audio">
          <legend>Âm thanh</legend>
          <label>BGM <input type="range" min="0" max="100" value="100" data-volume="music" aria-label="Âm lượng BGM"></label>
          <button type="button" data-mute="music" aria-label="Tắt tiếng BGM" aria-pressed="false">Tắt tiếng</button>
          <label>SFX <input type="range" min="0" max="100" value="100" data-volume="effects" aria-label="Âm lượng SFX"></label>
          <button type="button" data-mute="effects" aria-label="Tắt tiếng SFX" aria-pressed="false">Tắt tiếng</button>
        </fieldset>
        <div class="gem-guide">${Object.entries(gems).map(([kind, gem]) =>
          `<span style="color:#${gem.tone.toString(16)}">${icon(kind as IconName)} ${gem.label}</span>`).join('')}</div>
        <details class="technical"><summary>Thông số nâng cao</summary>
        <div class="controls"><span class="backend-badge" data-backend-status="local">Local</span><button type="button" data-reload-assets>Tải lại Asset</button></div>
        <form class="seed-tools"><label for="seed">Seed</label><input id="seed" inputmode="numeric" value="42">
          <div class="controls"><button type="button" data-start>Trận mới</button><button type="submit" data-replay>Đấu lại đúng Seed</button></div>
        </form>
        <div class="knobs" data-knobs hidden></div>
        <div class="controls io" hidden><button type="button" data-reset>Reset mặc định</button><button type="button" data-copy>Copy JSON</button><button type="button" data-export>Xuất JSON</button></div>
        <output data-io aria-live="polite"></output>
        <details class="event-inspector"><summary>Sự kiện lượt vừa chạy</summary>
          <pre data-event-log>Chưa có sự kiện</pre>
        </details></details>
      </div>
    </dialog>
  </main>`

const assetResolver = new AssetManifestResolver({devManifestUrl:null,catalogManifestUrl:null,r2PublicBaseUrl:"/api/catalog/media"})
const arena = new Arena()
arena.setAssetResolver(assetResolver)
const hud = new Hud(root, arena)
const audio = new CombatAudio()
const tuner = new Tuner(root.querySelector('.tuner')!)
const cutIn = new CardCutIn(root.querySelector('.card-cutin')!)
const cues = new Cues(arena, hud, audio, cutIn, assetResolver)
const battleFx = root.querySelector<HTMLInputElement>('[data-battle-fx]')!
battleFx.onchange = () => {
  arena.setBattleEffects(battleFx.checked)
  root.toggleAttribute('data-no-fx', !battleFx.checked)
}
const shaderToggle = root.querySelector<HTMLInputElement>('[data-shader-vfx]')!
shaderToggle.onchange = () => cues.shaders.setEnabled(shaderToggle.checked)
const board = root.querySelector<HTMLElement>('.board-hit')!
const cards = root.querySelector<HTMLElement>('.cards')!
const again = root.querySelector<HTMLButtonElement>('[data-again]')!
const result = root.querySelector<HTMLElement>('.result')!
const error = root.querySelector<HTMLElement>('.error')!
const seed = root.querySelector<HTMLInputElement>('#seed')!
const start = root.querySelector<HTMLButtonElement>('[data-start]')!
const replay = root.querySelector<HTMLButtonElement>('[data-replay]')!
const reloadAssetsBtn = root.querySelector<HTMLButtonElement>('[data-reload-assets]')!
const campaign = root.querySelector<HTMLDialogElement>('.campaign')!
const collection = root.querySelector<HTMLDialogElement>('.collection')!
const settings = root.querySelector<HTMLDialogElement>('.tuner')!
const galleryButton = root.querySelector<HTMLButtonElement>('[data-collection]')!
const hintButton = root.querySelector<HTMLButtonElement>('[data-hint]')!
const nextButton = root.querySelector<HTMLButtonElement>('[data-new]')!
const returnButton = root.querySelector<HTMLButtonElement>('[data-return]')!
const pveHub = root.querySelector<HTMLElement>('.pve-hub')!
const modeButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mode]'))
const progression = new WasmProgressionAdapter()
const profileStore = new ProfileStore()
const serverClient = new ServerProgressionClient()
const backendBadge = root.querySelector<HTMLElement>('[data-backend-status]')!
const hitZone = { left: BOARD_X / W, top: BOARD_Y / H, width: (TILE * 8) / W, height: (TILE * 8) / H }
for (const [key, fraction] of Object.entries(hitZone)) board.style.setProperty(key, `${fraction * 100}%`)

function petName(id: string) {
  return assetResolver.resolvePet(id).displayName ?? getPet(id).name
}

const cells = Array.from({ length: 64 }, (_, index) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.cell = String(index)
  button.disabled = true
  button.setAttribute('aria-pressed', 'false')
  return button
})
board.append(...cells)

let cardButtons: HTMLButtonElement[] = []

const adapter = new WasmCombatAdapter(buildCatalogMatchConfig(playerPetId, opponentPetId))
const director = new BattleDirector(
  (event, group, timing, wave) => {
    root.dataset.cue = event.type
    if (event.type === 'turn_started') delete root.dataset.strike
    if (event.type === 'match_cleared' && event.wave > 1) root.dataset.chain = String(event.wave)
    if (event.type === 'turn_ended' || event.type === 'match_ended') delete root.dataset.chain
    if (event.type === 'pet_action_started' || event.type === 'card_cut_in_triggered' || event.type === 'rage_skill_triggered') root.dataset.strike = 'true'
    return cues.play(event, group, timing, wave)
  },
  () => changed(),
  {
    connectAttacks: side => {
      const data = arena.rigs[side].performance?.data
      return !!(data?.offhand || (data?.claw && data.emitter && data.wingL && data.wingR))
    },
    settled: (waves, attacking, timing) => hud.showTally(waves, attacking, timing),
    paid: (wave) => hud.payTally(wave),
  },
)

const duel = new Duel(adapter, director, {
  timing: tuner.current,
  changed,
  started(view) {
    result.hidden = true
    error.hidden = true
    if (appMode === 'pve' && activePveMatch) {
      activePveMatch.recorded = false
    }
    for (const pet of Object.values(arena.pets)) {
      pet.angle = 0
      pet.alpha = 1
      pet.scale.set(1)
    }
    hud.sync(view)
    paintPortraits()
  },
  async present(view, resolution) {
    cutIn.hide()
    delete root.dataset.strike
    delete root.dataset.chain
    // Non-damaging skills have no impact cue to restore the caster.
    for (const side of ['player', 'opponent'] as const) arena.resetPose(side)
    hud.sync(view)
    if (resolution.passives) hud.setPassives(resolution.passives)
    arena.pieces.alpha = 1
    arena.replace(view.board.flat())
    updateLabels(view)
    updateCards(resolution)
    root.querySelector('[data-event-log]')!.textContent = director.played
      .map(({ seq, group, blocking, event }) => `${String(seq).padStart(2, '0')}  ${String(group).padStart(2, '0')}  ${blocking ? 'B' : '-'}  ${event.type}`)
      .join('\n')
    root.dataset.hash = resolution.state_hash
    if (view.phase.type === 'ended') {
      arena.showBoard(false)
      const winner = view.phase.winner
      const victor = winner && view.pets[winner === 'player' ? 0 : 1]
      result.querySelector('.winner')!.textContent = winner && victor
        ? arena.name(winner, victor.stats.name) + '  ·  ' + victor.hp + ' HP'
        : 'Đấu trường Ngũ Hành'
      result.hidden = false
      again.textContent = appMode === 'pve' ? 'Về chiến dịch' : 'Trận mới'
      result.querySelector('strong')!.textContent =
        view.phase.winner === 'player' ? 'Chiến thắng' : view.phase.winner === 'opponent' ? 'Thất bại' : 'Hòa'
      const resultDetail = result.querySelector('small')!
      const loser = view.phase.winner === 'player' ? 'opponent' : 'player'
      resultDetail.textContent = view.phase.reason === 'turn_limit' ? 'Đã hết lượt' : arena.name(loser, view.pets[loser === 'player' ? 0 : 1].stats.name) + ' đã gục'

      if (appMode === 'pve' && activePveMatch && !activePveMatch.recorded) {
        const finishedMatch = activePveMatch
        finishedMatch.recorded = true
        updateMusic()
        if (finishedMatch.backend === 'server' && finishedMatch.matchId) {
          resultDetail.textContent = 'Đang xác thực kết quả…'
          const completed = await serverClient.completePveSession(finishedMatch.matchId, [...duel.playerActions])
          pveProfile = completed.profile
          profileStore.save(completed.profile)
          if (completed.won && completed.outcome) {
            const summary = formatStageWinSummary(completed.outcome, petName)
            resultDetail.textContent = `Đã xác thực · ${summary}`
            refreshPvePanel(`Vượt ải thành công · ${summary}`)
          } else {
            resultDetail.textContent = completed.reason === 'turn_limit' ? 'Đã hết lượt' : 'Đã xác thực kết quả'
            refreshPvePanel('Trận đấu đã kết thúc. Bạn có thể thử lại.')
          }
        } else if (view.phase.winner === 'player' && pveProfile) {
          const { profile, outcome } = await progression.recordVictory(pveProfile, finishedMatch.stageId, finishedMatch.playerPetId)
          pveProfile = profile
          profileStore.save(profile)
          const summary = formatStageWinSummary(outcome, petName)
          resultDetail.textContent = summary
          refreshPvePanel(`Vượt ải thành công · ${summary}`)
        } else refreshPvePanel('Trận đấu đã kết thúc. Bạn có thể thử lại.')
      }
    }
  },
  error: showError,
})

let selected: number | undefined
let pressed: number | undefined
function selection(cell?: number) {
  if (selected !== undefined) cells[selected].setAttribute('aria-pressed', 'false')
  selected = cell
  if (cell !== undefined) clearHint()
  if (cell !== undefined) cells[cell].setAttribute('aria-pressed', 'true')
  arena.select(cell)
}

function changed() {
  const canInput = duel.canInput
  hintButton.disabled = !canInput
  if (!canInput) clearHint()
  board.dataset.locked = String(!canInput)
  board.setAttribute('aria-busy', String(!canInput && duel.busy))
  if (!duel.busy) delete root.dataset.strike
  if (!canInput) {
    selection()
    pressed = undefined
  }
  for (const button of cells) button.disabled = !canInput
  for (const [index, button] of cardButtons.entries()) {
    button.disabled = !canInput || !duel.resolution?.cards[index]?.available
  }
  start.disabled = duel.busy || appMode === 'pve'
  replay.disabled = start.disabled || duel.seed === undefined
  nextButton.disabled = again.disabled = duel.busy
  galleryButton.disabled = duel.busy
  galleryButton.innerHTML = appMode === 'pve' ? icon('sword') + 'Đấu tự do' : icon('collection') + 'Bộ sưu tập'
  nextButton.innerHTML = appMode === 'pve' ? icon('collection') + 'Kho Pet' : icon('replay') + 'Trận mới'
  reloadAssetsBtn.disabled = duel.busy
  for (const btn of modeButtons) btn.disabled = duel.busy
  if (appMode === 'pve' && pveProfile) {
    refreshPvePanel()
  }
}

function readSeedInput(): bigint {
  return /^\d+$/.test(seed.value.trim()) ? BigInt(seed.value.trim()) : 42n
}

function setBackendStatus(next: BackendMode) {
  backendMode = next
  backendBadge.dataset.backendStatus = next
  backendBadge.textContent = next === 'server' ? 'Server' : 'Local'
  backendBadge.title =
    next === 'server'
      ? 'Đang kết nối máy chủ Pokiwar Server (xác thực replay & lưu tiến trình)'
      : 'Chế độ cục bộ ngoại tuyến (WASM + localStorage)'
}

async function detectServerBackend(): Promise<BackendMode> {
  const health = await serverClient.checkHealth()
  const next: BackendMode = health ? 'server' : 'local'
  setBackendStatus(next)
  return next
}

async function ensureProfile(forceServerCheck = false): Promise<PlayerProfile> {
  const activeBackend = forceServerCheck || backendMode === 'local' ? await detectServerBackend() : backendMode
  if (activeBackend === 'server') {
    if (pveProfile && serverPlayerId && !forceServerCheck) return pveProfile
    const res = await serverClient.ensureProfile(studio.defaults.starter)
    serverPlayerId = res.player_id
    pveProfile = res.profile
    profileStore.save(res.profile)
    return res.profile
  }

  serverPlayerId = null
  if (pveProfile) return pveProfile
  const saved = profileStore.load()
  if (saved) {
    pveProfile = saved
    return saved
  }
  const starter = await progression.newStarter(studio.defaults.starter)
  pveProfile = starter
  profileStore.save(starter)
  return starter
}

function refreshPvePanel(message?: string) {
  if (!pveProfile) return
  const stage = activePveMatch && !activePveMatch.recorded ? activePveMatch.stageId : null
  pvePanel.render(pveProfile, duel.busy, stage, message)
}

const pvePanel = new PvePanel(pveHub, {
  onStartStage(stageId) {
    if (duel.busy) return
    campaign.inert = true
    void audio.unlock()
    void ensureProfile()
      .then(async (profile) => {
        if(!await currentSnapshot())return
        const playerId = profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? studio.defaults.starter
        const stage = getStage(stageId)
        if (backendMode === 'server' && serverPlayerId) {
          const started = await serverClient.startPveSession(serverPlayerId, stageId, playerId)
          const serverSeed = BigInt(started.seed)
          activePveMatch = {
            stageId,
            playerPetId: started.player_pet_id,
            matchId: started.match_id,
            seed: serverSeed,
            backend: 'server',
            recorded: false,
          }
          adapter.setConfig(JSON.stringify(started.config))
          await arena.setPets(getPet(started.player_pet_id), getPet(stage.enemy_pet_id), stage.region_id)
          updateMusic()
          seed.value = started.seed
          campaign.close()
          await duel.start(serverSeed)
          if (!activePveMatch.recorded) refreshPvePanel(`Đang khiêu chiến ${stage.name} · ${petName(stage.enemy_pet_id)} Lv ${stage.enemy_level}`)
          return
        }

        const configJson = await progression.buildPveMatchConfig(profile, stageId, playerId)
        const nextSeed = readSeedInput()
        activePveMatch = {
          stageId,
          playerPetId: playerId,
          matchId: null,
          seed: nextSeed,
          backend: 'local',
          recorded: false,
        }
        adapter.setConfig(configJson)
        await arena.setPets(getPet(playerId), getPet(stage.enemy_pet_id), stage.region_id)
        updateMusic()
        seed.value = String(nextSeed + 1n)
        campaign.close()
        await duel.start(nextSeed)
        if (!activePveMatch.recorded) refreshPvePanel(`Đang khiêu chiến ${stage.name} (${petName(stage.enemy_pet_id)} Lv ${stage.enemy_level})`)
      })
      .catch(showError)
      .finally(() => { campaign.inert = false })
  },
  onSelectActivePet(petId) {
    if (duel.busy || !pveProfile || !pveProfile.owned_pets[petId]) return
    if (backendMode === 'server' && serverPlayerId) {
      void serverClient
        .setActivePet(serverPlayerId, petId)
        .then(({ profile }) => {
          pveProfile = profile
          profileStore.save(profile)
          refreshPvePanel(`Đã chọn ${petName(petId)} làm Pet xuất trận.`)
        })
        .catch(showError)
      return
    }
    pveProfile = { ...pveProfile, active_pet_id: petId }
    profileStore.save(pveProfile)
    refreshPvePanel(`Đã chọn ${petName(petId)} làm Pet xuất trận.`)
  },
  onLevelUpPet(petId) {
    if (duel.busy || !pveProfile) return
    if (backendMode === 'server' && serverPlayerId) {
      void serverClient
        .levelUpPet(serverPlayerId, petId)
        .then(({ profile, outcome }) => {
          pveProfile = profile
          profileStore.save(profile)
          refreshPvePanel(`${petName(petId)} đã lên Lv ${outcome.new_level}!`)
        })
        .catch(showError)
      return
    }
    void progression
      .levelUpPet(pveProfile, petId)
      .then(({ profile, outcome }) => {
        pveProfile = profile
        profileStore.save(profile)
        refreshPvePanel(`${petName(petId)} đã lên Lv ${outcome.new_level}!`)
      })
      .catch(showError)
  },
  onEvolvePet(petId) {
    if (duel.busy || !pveProfile) return
    void audio.unlock()
    const playEvolution = () => {
      const clip = assetResolver.resolveSharedAudio('sfx_evolve_win')
      if (clip) void audio.playClipOrCue(clip, 'card', tuner.settings)
    }
    if (backendMode === 'server' && serverPlayerId) {
      void serverClient
        .evolvePet(serverPlayerId, petId)
        .then(({ profile, outcome }) => {
          pveProfile = profile
          profileStore.save(profile)
          playEvolution()
          refreshPvePanel(
            `Tiến hóa thành công: ${petName(outcome.from_pet_id)} → ${petName(outcome.to_pet_id)} (giữ Lv ${outcome.level_preserved})!`,
          )
        })
        .catch(showError)
      return
    }
    void progression
      .evolvePet(pveProfile, petId)
      .then(({ profile, outcome }) => {
        pveProfile = profile
        profileStore.save(profile)
        playEvolution()
        refreshPvePanel(
          `Tiến hóa thành công: ${petName(outcome.from_pet_id)} → ${petName(outcome.to_pet_id)} (giữ Lv ${outcome.level_preserved})!`,
        )
      })
      .catch(showError)
  },
  onOpenOrb(tier) {
    if (duel.busy || !pveProfile) return
    if (backendMode === 'server' && serverPlayerId) {
      void serverClient
        .openOrb(serverPlayerId, tier)
        .then(({ profile, outcome }) => {
          pveProfile = profile
          profileStore.save(profile)
          const text = formatOrbOutcome(outcome, petName)
          pvePanel.pushOrbLog(`Tinh cầu C${tier}: ${text}`)
          refreshPvePanel(`Mở Tinh cầu C${tier}: ${text}`)
        })
        .catch(showError)
      return
    }
    void progression
      .openOrb(pveProfile, tier, readSeedInput())
      .then(({ profile, outcome }) => {
        pveProfile = profile
        profileStore.save(profile)
        const text = formatOrbOutcome(outcome, petName)
        pvePanel.pushOrbLog(`Tinh cầu C${tier}: ${text}`)
        refreshPvePanel(`Mở Tinh cầu C${tier}: ${text}`)
      })
      .catch(showError)
  },
  onResetStarter(starterPetId) {
    if (duel.busy) return
    if (backendMode === 'server') {
      void serverClient
        .createProfile(starterPetId)
        .then(({ player_id, profile }) => {
          serverPlayerId = player_id
          pveProfile = profile
          activePveMatch = null
          profileStore.save(profile)
          refreshPvePanel(`Đã tạo hồ sơ Server mới với ${petName(starterPetId)}.`)
        })
        .catch(showError)
      return
    }
    void progression
      .newStarter(starterPetId)
      .then((profile) => {
        pveProfile = profile
        activePveMatch = null
        profileStore.save(profile)
        refreshPvePanel(`Đã tạo hồ sơ mới với ${petName(starterPetId)}.`)
      })
      .catch(showError)
  },
  resolvePetAssets: (petId) => assetResolver.resolvePet(petId),
})

const APP_MODE_STORAGE_KEY = 'pokiwar.app_mode.v1'

async function setMode(mode: AppMode) {
  if (duel.busy || appMode === mode) return
  appMode = mode
  root.dataset.mode = mode
  try {
    window.localStorage.setItem(APP_MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore storage quota errors in private browsing.
  }
  for (const btn of modeButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode))
  }
  if (mode === 'pve') {
    campaign.showModal()
    returnButton.hidden = !activePveMatch
    changed()
    const profile = await ensureProfile(true)
    pveProfile = profile
    refreshPvePanel()
  } else {
    activePveMatch = null
    campaign.close()
    await applySelectedPets()
  }
  updateMusic()
}

for (const btn of modeButtons) {
  btn.onclick = () => {
    const mode = btn.dataset.mode === 'pve' ? 'pve' : 'sandbox'
    void audio.unlock()
    if (appMode === 'pve' && mode === 'pve') {
      campaign.querySelector<HTMLButtonElement>('[data-pve-tab="campaign"]')?.click()
      returnButton.hidden = !activePveMatch
      campaign.showModal()
    } else void setMode(mode).catch(showError)
  }
}

function paintPortraits() {
  for (const side of ['player', 'opponent'] as const) {
    const pet = arena.rigs[side].spec
    const art = assetResolver.resolvePet(pet.id)
    const image = root.querySelector<HTMLImageElement>(`[data-pet="${side}"] img`)!
    image.hidden = !art.portraitUrl
    if (art.portraitUrl) image.src = art.portraitUrl
    image.style.transform = (art.facing === 'left') === (side === 'player') ? 'scaleX(-1)' : ''
  }
}
root.querySelector<HTMLButtonElement>('[data-settings]')!.onclick = () => settings.showModal()
returnButton.onclick = () => campaign.close()
campaign.oncancel = e => {
  if (campaign.inert) { e.preventDefault(); return }
  if (!activePveMatch) {
    e.preventDefault()
    void setMode('sandbox').catch(showError)
  }
}
again.onclick = () => {
  if (appMode === 'pve') root.querySelector<HTMLButtonElement>('button[data-mode=pve]')!.click()
  else start.click()
}
nextButton.onclick = () => {
  if (appMode === 'pve') {
    returnButton.hidden = !activePveMatch
    campaign.showModal()
    campaign.querySelector<HTMLButtonElement>('[data-pve-tab="pets"]')?.click()
  } else start.click()
}
function clearHint() {
  for (const el of root.querySelectorAll('.suggested')) el.classList.remove('suggested')
}

hintButton.onclick = async () => {
  const resolution = duel.resolution
  if (!resolution || !duel.canInput) return
  try {
    const action = await adapter.chooseAi(resolution.state_json)
    if (!duel.canInput || resolution !== duel.resolution) return
    clearHint()
    if (action.type === 'swap') {
      cells[action.from].classList.add('suggested')
      cells[action.to].classList.add('suggested')
    } else {
      const skill = action.type === 'use_card' ? cardButtons[action.slot_index] : null
      skill?.classList.add('suggested')
    }
  } catch (reason) { showError(reason) }
}

galleryButton.onclick = () => {
  if (appMode === 'pve') {
    void setMode('sandbox').catch(showError)
    return
  }
  void audio.unlock()
  openCollection(collection, assetResolver, { player: playerPetId, opponent: opponentPetId }, choices => {
    playerPetId = choices.player
    opponentPetId = choices.opponent
    void audio.unlock()
    void applySelectedPets().catch(showError)
  })
}

function updateLabels(view: ViewState) {
  for (const [i, gem] of view.board.flat().entries()) {
    cells[i].setAttribute('aria-label', `Hàng ${Math.floor(i / 8) + 1}, cột ${(i % 8) + 1}: ${gem ? gems[gem].label : 'trống'}`)
  }
}

function updateCards(resolution: Resolution) {
  const current = resolution.cards
  const art = assetResolver.resolvePet(arena.rigs.player.spec.id)
  cards.dataset.layout = current.length <= 1 ? 'four-layer' : 'legacy'

  const nodes: HTMLElement[] = []
  cardButtons = []
  if (current.length > 0) {
    current.forEach((card, index) => {
      const entry = CARD_PRESENTATION[card.id]
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'card ultimate-card-btn'
      button.dataset.card = card.id
      button.dataset.slot = String(index)
      button.disabled = !duel.canInput || !card.available
      button.onclick = () => {
        void audio.unlock()
        void duel.play({ type: 'use_card', actor: 'player', slot_index: index })
      }
      const cost = Object.entries(card.cost)
        .filter(([, amount]) => amount > 0)
        .map(([kind, amount]) => `${amount} ${resources[kind as keyof Card['cost']]}`)
        .join(' - ')
      const cooldown = card.cooldown_remaining ? 'Hồi ' + card.cooldown_remaining + ' lượt' : ''
      button.setAttribute('aria-label', ['Tuyệt kỹ', entry?.summary, cost, cooldown].filter(Boolean).join(' · '))
      button.append(skillFace(card.id, assetResolver.resolveCard(card.id).iconUrl ?? art.skillArt ?? art.portraitUrl ?? art.spriteUrl))
      cardButtons.push(button)
      nodes.push(button)
    })
  }
  cards.replaceChildren(...nodes)
}

async function applySelectedPets() {
  if(!await currentSnapshot())return
  if (duel.busy) return
  const playerPet = getPet(playerPetId)
  const opponentPet = getPet(opponentPetId)
  adapter.setConfig(buildCatalogMatchConfig(playerPetId, opponentPetId))
  root.inert = true
  try {
    await arena.setPets(playerPet, opponentPet, 'default')
  } finally {
    root.inert = false
  }
  updateMusic()
  const nextSeed = /^\d+$/.test(seed.value.trim()) ? BigInt(seed.value.trim()) : 42n
  await duel.start(nextSeed)
}

function cellAt(target: EventTarget | null) {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>('button[data-cell]') : null
  return button && board.contains(button) ? Number(button.dataset.cell) : undefined
}

function swap(from: number, to: number) {
  selection()
  void audio.unlock()
  void duel.play({ type: 'swap', actor: 'player', from, to })
}

function clickCell(cell: number) {
  selectBoardCell(selected, cell, selection, swap)
}

board.addEventListener('pointerdown', (event) => {
  if (duel.canInput && event.button === 0 && event.isPrimary) pressed = cellAt(event.target)
})
window.addEventListener('pointerup', (event) => {
  const from = pressed
  pressed = undefined
  if (!duel.canInput || from === undefined) return
  const to = cellAt(document.elementFromPoint(event.clientX, event.clientY))
  if (to === undefined) return
  if (to === from) clickCell(to)
  else selectBoardCell(from, to, selection, swap)
})
window.addEventListener('pointercancel', () => {
  pressed = undefined
})
board.addEventListener('click', (event) => {
  const cell = cellAt(event.target)
  if (duel.canInput && event.detail === 0 && cell !== undefined) clickCell(cell)
})

function showError(reason: unknown) {
  error.textContent = reason instanceof Error ? reason.message : String(reason)
  if (campaign.open) pvePanel.setNotice(error.textContent)
  if (!result.hidden) result.querySelector('small')!.textContent = 'Chưa xác thực được kết quả.'
  error.hidden = false
}

bindSeedControls(
  root.querySelector<HTMLFormElement>('.seed-tools')!,
  seed,
  start,
  (value) => {
    void audio.unlock()
    if (appMode !== 'sandbox') return
    settings.close()
    for (const rig of Object.values(arena.rigs)) {
      rig.state = 'idle'
      rig.resetAfterTurn()
    }
    void currentSnapshot().then(ok=>ok?duel.start(value):undefined).catch(showError)
  },
  showError,
)
for (const channel of ['music', 'effects'] satisfies AudioChannel[]) {
  const mute = root.querySelector<HTMLButtonElement>('[data-mute="' + channel + '"]')!
  const volume = root.querySelector<HTMLInputElement>('[data-volume="' + channel + '"]')!
  mute.onclick = () => {
    const muted = !audio.channels[channel].muted
    audio.setMuted(channel, muted)
    mute.setAttribute('aria-pressed', String(muted))
    if (!muted) void audio.unlock()
  }
  volume.oninput = () => {
    audio.setVolume(channel, volume.valueAsNumber / 100)
    void audio.unlock()
  }
}

function updateMusic() {
  const battle = appMode === 'sandbox' || (activePveMatch && !activePveMatch.recorded)
  const region = battle && activePveMatch ? getStage(activePveMatch.stageId).region_id : undefined
  audio.setMusic(assetResolver.resolveMusic(region, battle ? 'battle' : 'map'))
}

function paintBoardKey() {
  for (const image of root.querySelectorAll<HTMLImageElement>('[data-gem-key]')) {
    image.src = arena.gemImage(image.dataset.gemKey as Gem)
  }
}

reloadAssetsBtn.onclick = () => {
  reloadAssetsBtn.disabled = true
  void currentSnapshot().then(ok=>ok?assetResolver.reload():Promise.reject(Error('Đang nạp phiên bản mới…')))
    .then(async (summary) => {
      audio.clearCache()
      await arena.reloadAssets()
      paintBoardKey()
      paintPortraits()
      updateMusic()
      if (duel.resolution) updateCards(duel.resolution)
      if (appMode === 'pve' && pveProfile) {
        pvePanel.setNotice(`Đã tải lại hình ảnh. ${summary.sourceLabel}.`)
      }
      reloadAssetsBtn.title = `Nguồn Asset: ${summary.sourceLabel}`
    })
    .catch(showError)
    .finally(() => {
      reloadAssetsBtn.disabled = false
    })
}

start.disabled = replay.disabled = nextButton.disabled = galleryButton.disabled = true
for (const btn of modeButtons) btn.disabled = true
void detectServerBackend()
void assetResolver
  .load()
  .then((summary) => {
    reloadAssetsBtn.title = `Nguồn Asset: ${summary.sourceLabel}`
    updateMusic()
  })
  .then(() =>
    arena.open(root.querySelector('.canvas')!, () => tuner.settings.pet_idle, {
      player: getPet(playerPetId),
      opponent: getPet(opponentPetId),
    }),
  )
  .then(async () => {
    paintBoardKey()
    // The arena is fully covered by these dialogs. Keep settings live during playback.
    const visibility = new MutationObserver(() => {
      if (collection.open || campaign.open) arena.app.stop()
      else arena.app.start()
    })
    for (const dialog of [collection, campaign]) visibility.observe(dialog, { attributes: true, attributeFilter: ['open'] })
    await duel.start(42n)
    // Keep the first frame covered while Pixi uploads both fighters and the board.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    root.querySelector('.opening')?.remove()
    let savedMode: string | null = null
    try {
      savedMode = window.localStorage.getItem(APP_MODE_STORAGE_KEY)
    } catch {
      savedMode = null
    }
    if (savedMode === 'pve') {
      await setMode('pve')
    }
  })
  .catch(reason => {
    root.querySelector('.opening')?.remove()
    showError(reason)
  })
