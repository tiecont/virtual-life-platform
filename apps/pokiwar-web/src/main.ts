import './style.css'
import { AssetManifestResolver } from './assets/manifest-resolver'
import { WasmCombatAdapter } from './combat/adapter'
import {
  CARD_PRESENTATION,
  CATALOG_PETS,
  ELEMENT_LABELS,
  RIG_LABELS,
  TIER_LABELS,
  buildCatalogMatchConfig,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
  getStage,
  type PetTier,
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
import { CardCutIn } from './ui/card-cutin'
import { Hud, resources } from './ui/hud'
import { icon, type IconName } from './ui/icons'
import { PvePanel } from './ui/pve-panel'
import { bindSeedControls } from './ui/seed-controls'
import { Tuner } from './ui/tuner'

type AppMode = 'sandbox' | 'pve'
type BackendMode = 'server' | 'local'

let appMode: AppMode = 'sandbox'
let backendMode: BackendMode = 'local'
let serverPlayerId: string | null = null
let playerPetId = 'pyreclaw'
let opponentPetId = 'tidelume'
let pveProfile: PlayerProfile | null = null
let activePveMatch: {
  stageId: string
  playerPetId: string
  matchId: string | null
  seed: bigint
  backend: BackendMode
  recorded: boolean
} | null = null

function renderPetOptions(selectedId: string): string {
  const tiers: PetTier[] = ['basic', 's', 'mega']
  return tiers
    .map((tier) => {
      const options = CATALOG_PETS.filter((pet) => pet.tier === tier)
        .map((pet) => {
          const selected = pet.id === selectedId ? ' selected' : ''
          const meta = `${ELEMENT_LABELS[pet.element]} · ${RIG_LABELS[pet.rig_archetype]}`
          return `<option value="${pet.id}"${selected}>${pet.name} (${meta})</option>`
        })
        .join('')
      return `<optgroup label="${TIER_LABELS[tier]}">${options}</optgroup>`
    })
    .join('')
}

const root = document.querySelector<HTMLElement>('#app')!
root.innerHTML = `
  <header class="top"><div class="brand">${icon('brand')} Pokiwar</div>
    <p data-turn aria-live="polite">Đang tải trận đấu...</p>
    <div class="top-right">
      <span class="backend-badge" data-backend-status="local" title="Chế độ lưu tiến trình PvE">Local</span>
      <div class="mode-switch" role="group" aria-label="Chế độ chơi">
        <button type="button" data-mode="sandbox" aria-pressed="true">Đấu tự do (15 Pet)</button>
        <button type="button" data-mode="pve" aria-pressed="false">Chiến dịch PvE</button>
      </div>
      <button type="button" data-reload-assets title="Nạp lại Asset mới từ Pet Studio / Catalog">Tải lại Asset</button>
    </div>
  </header>
  <main class="layout">
    <section class="duel" aria-label="Đấu trường Ngũ Hành">
      <section class="roster-bar" aria-label="Chọn 15 Pet và đội hình">
        <div class="roster-pick" data-side-pick="player">
          <label for="select-player-pet">Pet của bạn</label>
          <select id="select-player-pet" data-select-pet="player">${renderPetOptions(playerPetId)}</select>
          <small class="roster-meta" data-roster-meta="player"></small>
        </div>
        <div class="roster-pick" data-side-pick="opponent">
          <label for="select-opponent-pet">Pet đối thủ (AI)</label>
          <select id="select-opponent-pet" data-select-pet="opponent">${renderPetOptions(opponentPetId)}</select>
          <small class="roster-meta" data-roster-meta="opponent"></small>
        </div>
      </section>
      <section class="pve-hub" aria-label="Chiến dịch PvE và Kho Pet" hidden></section>
      <div class="stage">
        <h1>Đấu trường Ngũ Hành</h1>
        <div class="canvas" aria-hidden="true"></div>
        <div class="pet player" data-pet="player"></div>
        <div class="pet opponent" data-pet="opponent"></div>
        <div class="gem-guide" aria-label="Loại ngọc">${Object.entries(gems).map(([kind, gem]) =>
          `<span style="color:#${gem.tone.toString(16)}">${icon(kind as IconName)} ${gem.label}</span>`).join('')}</div>
        <aside class="wave-tally" aria-label="Ngọc chờ xử lý" hidden>
          <strong>Ngọc chờ xử lý</strong><div data-tally-rows></div>
        </aside>
        <div class="board-hit" role="group" aria-label="Bàn cờ 8 x 8"></div>
        <div class="result" hidden><strong></strong><small></small></div>
        <div class="card-cutin" hidden>
          <div class="cutin-backdrop"></div>
          <div class="cutin-panel" role="status"></div>
        </div>
      </div>
      <div class="cards" aria-label="Kỹ năng Nộ và Thẻ bài Ultimate"></div>
      <p class="error" role="alert" hidden></p>
    </section>
    <details class="tuner" open>
      <summary>Timing Tuner</summary>
      <div class="tuner-body">
        <form class="seed-tools"><label for="seed">Seed</label><input id="seed" inputmode="numeric" value="42">
          <div class="controls"><button type="button" data-start>Trận mới</button><button type="submit" data-replay>Đấu lại đúng Seed</button></div>
        </form>
        <div class="speed-line"><span>Tốc độ</span><div data-speeds class="segmented"></div></div>
        <label><input type="checkbox" data-shader-vfx checked> Shader VFX</label>
        <fieldset class="tuner-audio">
          <legend>Âm thanh</legend>
          <label>BGM <input type="range" min="0" max="100" value="100" data-volume="music" aria-label="Âm lượng BGM"></label>
          <button type="button" data-mute="music" aria-label="Tắt tiếng BGM" aria-pressed="false">Tắt tiếng</button>
          <label>SFX <input type="range" min="0" max="100" value="100" data-volume="effects" aria-label="Âm lượng SFX"></label>
          <button type="button" data-mute="effects" aria-label="Tắt tiếng SFX" aria-pressed="false">Tắt tiếng</button>
        </fieldset>
        <div class="knobs" data-knobs></div>
        <div class="controls io"><button type="button" data-reset>Reset mặc định</button><button type="button" data-copy>Copy JSON</button><button type="button" data-export>Xuất JSON</button></div>
        <output data-io aria-live="polite"></output>
        <details class="event-inspector"><summary>Sự kiện lượt vừa chạy</summary>
          <pre data-event-log>Chưa có sự kiện</pre>
        </details>
      </div>
    </details>
  </main>`

const assetResolver = new AssetManifestResolver()
const arena = new Arena()
arena.setAssetResolver(assetResolver)
const hud = new Hud(root, arena)
const audio = new CombatAudio()
const tuner = new Tuner(root.querySelector('.tuner')!)
const cutIn = new CardCutIn(root.querySelector('.card-cutin')!)
const cues = new Cues(arena, hud, audio, cutIn, assetResolver)
const shaderToggle = root.querySelector<HTMLInputElement>('[data-shader-vfx]')!
shaderToggle.onchange = () => cues.shaders.setEnabled(shaderToggle.checked)
const board = root.querySelector<HTMLElement>('.board-hit')!
const cards = root.querySelector<HTMLElement>('.cards')!
const result = root.querySelector<HTMLElement>('.result')!
const error = root.querySelector<HTMLElement>('.error')!
const seed = root.querySelector<HTMLInputElement>('#seed')!
const start = root.querySelector<HTMLButtonElement>('[data-start]')!
const replay = root.querySelector<HTMLButtonElement>('[data-replay]')!
const reloadAssetsBtn = root.querySelector<HTMLButtonElement>('[data-reload-assets]')!
const rosterBar = root.querySelector<HTMLElement>('.roster-bar')!
const pveHub = root.querySelector<HTMLElement>('.pve-hub')!
const modeButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mode]'))
const playerSelect = root.querySelector<HTMLSelectElement>('[data-select-pet="player"]')!
const opponentSelect = root.querySelector<HTMLSelectElement>('[data-select-pet="opponent"]')!
const progression = new WasmProgressionAdapter()
const profileStore = new ProfileStore()
const serverClient = new ServerProgressionClient()
const backendBadge = root.querySelector<HTMLElement>('[data-backend-status]')!
const hitZone = { left: BOARD_X / W, top: BOARD_Y / H, width: (TILE * 8) / W, height: (TILE * 8) / H }
for (const [key, fraction] of Object.entries(hitZone)) board.style.setProperty(key, `${fraction * 100}%`)

function updateRosterMeta(side: Side, petId: string) {
  const pet = getPet(petId)
  const passive = getPetPassive(petId)
  const rage = getPetRageSkill(petId)
  const ultimate = getPetUltimateCard(petId)
  const ultText = ultimate
    ? `Thẻ Ultimate: ${CARD_PRESENTATION[ultimate.id]?.name ?? ultimate.name}`
    : 'Chưa mở Thẻ Ultimate (Cần bậc S+)'
  const meta = root.querySelector<HTMLElement>(`[data-roster-meta="${side}"]`)!
  meta.textContent = `${ELEMENT_LABELS[pet.element]} · ${TIER_LABELS[pet.tier]} · ${RIG_LABELS[pet.rig_archetype]} — Bị động: ${passive.name} · Nộ: ${rage.name} · ${ultText}`
}

updateRosterMeta('player', playerPetId)
updateRosterMeta('opponent', opponentPetId)

const cells = Array.from({ length: 64 }, (_, index) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.cell = String(index)
  button.disabled = true
  button.setAttribute('aria-pressed', 'false')
  return button
})
board.append(...cells)

let rageButton: HTMLButtonElement | null = null
let cardButtons: HTMLButtonElement[] = []

const adapter = new WasmCombatAdapter(buildCatalogMatchConfig(playerPetId, opponentPetId))
const director = new BattleDirector(
  (event, group, timing, wave) => {
    root.dataset.cue = event.type
    return cues.play(event, group, timing, wave)
  },
  () => changed(),
  {
    settled: (waves) => hud.showTally(waves),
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
  },
  present(view, resolution) {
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
      result.hidden = false
      result.querySelector('strong')!.textContent =
        view.phase.winner === 'player' ? 'Chiến thắng' : view.phase.winner === 'opponent' ? 'Thất bại' : 'Hòa'
      const resultDetail = result.querySelector('small')!
      resultDetail.textContent = view.phase.reason === 'turn_limit' ? 'Đã hết lượt' : 'Pet đã gục'

      if (appMode === 'pve' && activePveMatch && !activePveMatch.recorded) {
        const finishedMatch = activePveMatch
        finishedMatch.recorded = true
        updateMusic()
        if (finishedMatch.backend === 'server' && finishedMatch.matchId) {
          const actions = [...duel.playerActions]
          void serverClient
            .completePveSession(finishedMatch.matchId, actions)
            .then((completed) => {
              pveProfile = completed.profile
              profileStore.save(completed.profile)
              if (completed.won && completed.outcome) {
                const summary = formatStageWinSummary(completed.outcome)
                resultDetail.textContent = `Server đã xác thực · ${summary}`
                pvePanel.setNotice(`Vượt ải thành công (Server xác thực Replay): ${summary}`)
              } else {
                resultDetail.textContent = `Server đã xác thực (${completed.reason === 'turn_limit' ? 'Hết lượt' : 'Thất bại'})`
                pvePanel.render(completed.profile, duel.busy, null)
              }
            })
            .catch(showError)
        } else if (view.phase.winner === 'player' && pveProfile) {
          void progression
            .recordVictory(pveProfile, finishedMatch.stageId, finishedMatch.playerPetId)
            .then(({ profile, outcome }) => {
              pveProfile = profile
              profileStore.save(profile)
              const summary = formatStageWinSummary(outcome)
              resultDetail.textContent = summary
              pvePanel.setNotice(`Vượt ải thành công: ${summary}`)
            })
            .catch(showError)
        }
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
  if (cell !== undefined) cells[cell].setAttribute('aria-pressed', 'true')
  arena.select(cell)
}

function changed() {
  const canInput = duel.canInput
  board.dataset.locked = String(!canInput)
  board.setAttribute('aria-busy', String(!canInput && duel.busy))
  if (!canInput) {
    selection()
    pressed = undefined
  }
  for (const button of cells) button.disabled = !canInput
  if (rageButton) {
    rageButton.disabled = !canInput || !duel.resolution?.rage_skill?.available
  }
  for (const [index, button] of cardButtons.entries()) {
    button.disabled = !canInput || !duel.resolution?.cards[index]?.available
  }
  start.disabled = duel.busy
  replay.disabled = duel.busy || duel.seed === undefined
  playerSelect.disabled = duel.busy
  opponentSelect.disabled = duel.busy
  for (const btn of modeButtons) btn.disabled = duel.busy
  if (appMode === 'pve' && pveProfile) {
    pvePanel.render(pveProfile, duel.busy, activePveMatch?.stageId ?? null)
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
    const res = await serverClient.ensureProfile('pyreclaw')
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
  const starter = await progression.newStarter('pyreclaw')
  pveProfile = starter
  profileStore.save(starter)
  return starter
}

function refreshPvePanel(message?: string) {
  if (!pveProfile) return
  if (message !== undefined) {
    pvePanel.setNotice(message)
  } else {
    pvePanel.render(pveProfile, duel.busy, activePveMatch?.stageId ?? null)
  }
}

const pvePanel = new PvePanel(pveHub, {
  onStartStage(stageId) {
    if (duel.busy) return
    void audio.unlock()
    void ensureProfile()
      .then(async (profile) => {
        const playerId = profile.active_pet_id ?? Object.keys(profile.owned_pets)[0] ?? 'pyreclaw'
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
          await duel.start(serverSeed)
          refreshPvePanel(
            `Đang khiêu chiến ${stage.name} (${getPet(stage.enemy_pet_id).name} Lv ${stage.enemy_level}) · Server Seed #${started.seed}`,
          )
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
        await duel.start(nextSeed)
        refreshPvePanel(`Đang khiêu chiến ${stage.name} (${getPet(stage.enemy_pet_id).name} Lv ${stage.enemy_level})`)
      })
      .catch(showError)
  },
  onSelectActivePet(petId) {
    if (duel.busy || !pveProfile || !pveProfile.owned_pets[petId]) return
    if (backendMode === 'server' && serverPlayerId) {
      void serverClient
        .setActivePet(serverPlayerId, petId)
        .then(({ profile }) => {
          pveProfile = profile
          profileStore.save(profile)
          refreshPvePanel(`Đã chọn ${getPet(petId).name} làm Pet xuất trận.`)
        })
        .catch(showError)
      return
    }
    pveProfile = { ...pveProfile, active_pet_id: petId }
    profileStore.save(pveProfile)
    refreshPvePanel(`Đã chọn ${getPet(petId).name} làm Pet xuất trận.`)
  },
  onLevelUpPet(petId) {
    if (duel.busy || !pveProfile) return
    if (backendMode === 'server' && serverPlayerId) {
      void serverClient
        .levelUpPet(serverPlayerId, petId)
        .then(({ profile, outcome }) => {
          pveProfile = profile
          profileStore.save(profile)
          refreshPvePanel(`${getPet(petId).name} đã lên Lv ${outcome.new_level}!`)
        })
        .catch(showError)
      return
    }
    void progression
      .levelUpPet(pveProfile, petId)
      .then(({ profile, outcome }) => {
        pveProfile = profile
        profileStore.save(profile)
        refreshPvePanel(`${getPet(petId).name} đã lên Lv ${outcome.new_level}!`)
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
            `Tiến hóa thành công: ${getPet(outcome.from_pet_id).name} → ${getPet(outcome.to_pet_id).name} (giữ Lv ${outcome.level_preserved})!`,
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
          `Tiến hóa thành công: ${getPet(outcome.from_pet_id).name} → ${getPet(outcome.to_pet_id).name} (giữ Lv ${outcome.level_preserved})!`,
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
          const text = formatOrbOutcome(outcome)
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
        const text = formatOrbOutcome(outcome)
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
          refreshPvePanel(`Đã tạo hồ sơ Server mới với ${getPet(starterPetId).name}.`)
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
        refreshPvePanel(`Đã tạo hồ sơ mới với ${getPet(starterPetId).name}.`)
      })
      .catch(showError)
  },
  resolvePetAssets: (petId) => assetResolver.resolvePet(petId),
})

const APP_MODE_STORAGE_KEY = 'pokiwar.app_mode.v1'

async function setMode(mode: AppMode) {
  if (duel.busy || appMode === mode) return
  appMode = mode
  try {
    window.localStorage.setItem(APP_MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore storage quota errors in private browsing.
  }
  for (const btn of modeButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode))
  }
  if (mode === 'pve') {
    rosterBar.hidden = true
    pveHub.hidden = false
    const profile = await ensureProfile(true)
    pveProfile = profile
    pvePanel.render(profile, duel.busy, activePveMatch?.stageId ?? null)
  } else {
    activePveMatch = null
    pveHub.hidden = true
    rosterBar.hidden = false
    await applySelectedPets()
  }
  updateMusic()
}

for (const btn of modeButtons) {
  btn.onclick = () => {
    const mode = btn.dataset.mode === 'pve' ? 'pve' : 'sandbox'
    void audio.unlock()
    void setMode(mode).catch(showError)
  }
}

function updateLabels(view: ViewState) {
  for (const [i, gem] of view.board.flat().entries()) {
    cells[i].setAttribute('aria-label', `Hàng ${Math.floor(i / 8) + 1}, cột ${(i % 8) + 1}: ${gem ? gems[gem].label : 'trống'}`)
  }
}

function updateCards(resolution: Resolution) {
  const current = resolution.cards
  const rageSkill = resolution.rage_skill ?? null
  cards.dataset.layout = rageSkill || current.length <= 1 ? 'four-layer' : 'legacy'

  const nodes: HTMLElement[] = []
  cardButtons = []
  rageButton = null

  if (rageSkill) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'card rage-skill-btn'
    button.dataset.rageSkill = rageSkill.id
    button.disabled = !duel.canInput || !rageSkill.available
    button.onclick = () => {
      void audio.unlock()
      void duel.play({ type: 'use_rage_skill', actor: 'player' })
    }
    button.innerHTML =
      '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
    button.querySelector('.card-icon')!.innerHTML = icon('rage')
    button.querySelector('strong')!.textContent = `Đánh Nộ · ${rageSkill.name}`
    button.querySelector('small')!.textContent = rageSkill.description
    button.querySelector('.cost')!.textContent = `${rageSkill.rage_cost} Nộ`
    rageButton = button
    nodes.push(button)
  }

  if (current.length > 0) {
    current.forEach((card, index) => {
      const entry = CARD_PRESENTATION[card.id]
      const baseName = entry?.name ?? card.name ?? card.id
      const name = current.length === 1 && rageSkill ? `Thẻ Ultimate · ${baseName}` : baseName
      const summary = entry?.summary ?? ''
      const iconName: IconName = entry?.icon ?? 'brand'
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
      // All interpolated labels are from the local presentation dictionary or numeric Rust fields.
      button.innerHTML =
        '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
      const iconBox = button.querySelector('.card-icon')!
      const cardAsset = assetResolver.resolveCard(card.id)
      if (cardAsset.iconUrl) {
        const img = document.createElement('img')
        img.className = 'card-art'
        img.src = cardAsset.iconUrl
        img.alt = ''
        img.onerror = () => {
          iconBox.innerHTML = icon(iconName)
        }
        iconBox.append(img)
      } else {
        iconBox.innerHTML = icon(iconName)
      }
      button.querySelector('strong')!.textContent = name
      button.querySelector('small')!.textContent = summary
      button.querySelector('.cost')!.textContent = [cost, card.cooldown_remaining ? `Hồi ${card.cooldown_remaining} lượt` : '']
        .filter(Boolean)
        .join(' - ')
      cardButtons.push(button)
      nodes.push(button)
    })
  } else {
    const locked = document.createElement('div')
    locked.className = 'card ultimate-locked'
    locked.dataset.ultimateLocked = 'true'
    locked.setAttribute('aria-disabled', 'true')
    locked.innerHTML =
      '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong>Thẻ Bài Ultimate</strong><small>Mở khóa khi Pet tiến hóa lên bậc S trở lên</small><span class="cost">Chỉ có từ bậc S / Mega</span></span>'
    locked.querySelector('.card-icon')!.innerHTML = icon('shield')
    nodes.push(locked)
  }

  cards.replaceChildren(...nodes)
}

async function applySelectedPets() {
  if (duel.busy) return
  playerPetId = playerSelect.value
  opponentPetId = opponentSelect.value
  updateRosterMeta('player', playerPetId)
  updateRosterMeta('opponent', opponentPetId)
  const playerPet = getPet(playerPetId)
  const opponentPet = getPet(opponentPetId)
  adapter.setConfig(buildCatalogMatchConfig(playerPetId, opponentPetId))
  await arena.setPets(playerPet, opponentPet, 'default')
  updateMusic()
  const nextSeed = /^\d+$/.test(seed.value.trim()) ? BigInt(seed.value.trim()) : 42n
  await duel.start(nextSeed)
}

playerSelect.onchange = () => {
  void audio.unlock()
  void applySelectedPets().catch(showError)
}
opponentSelect.onchange = () => {
  void audio.unlock()
  void applySelectedPets().catch(showError)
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
  error.hidden = false
}

bindSeedControls(
  root.querySelector<HTMLFormElement>('.seed-tools')!,
  seed,
  start,
  (value) => {
    void audio.unlock()
    void duel.start(value)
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

reloadAssetsBtn.onclick = () => {
  reloadAssetsBtn.disabled = true
  void assetResolver
    .reload()
    .then(async (summary) => {
      audio.clearCache()
      await arena.reloadAssets()
      updateMusic()
      if (duel.resolution) updateCards(duel.resolution)
      if (appMode === 'pve' && pveProfile) {
        pvePanel.setNotice(`Đã tải lại Asset (${summary.sourceLabel}, ${summary.realPetCount} Pet thật).`)
      }
      reloadAssetsBtn.title = `Nguồn Asset: ${summary.sourceLabel}`
    })
    .catch(showError)
    .finally(() => {
      reloadAssetsBtn.disabled = false
    })
}

start.disabled = true
replay.disabled = true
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
    await duel.start(42n)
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
  .catch(showError)
