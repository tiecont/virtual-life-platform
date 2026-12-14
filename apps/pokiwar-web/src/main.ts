import './style.css'
import { AssetManifestResolver } from './assets/manifest-resolver'
import { WasmCombatAdapter } from './combat/adapter'
import {
  CATALOG_PETS,
  CATALOG_PETS_BY_ID,
  ELEMENT_LABELS,
  TIER_LABELS,
  applyLiveCatalogBundle,
  buildCatalogMatchConfig,
  getCardPresentation,
  getCatalogVersion,
  getDefaultRivalPetId,
  getDefaultStarterPetId,
  getPet,
  getStage,
  mergeBlueprintsIntoLiveCatalog,
  toPetVisualSpec,
  type PetTier,
} from './combat/catalog'
import { BattleDirector } from './combat/director'
import { Duel } from './combat/duel'
import type { Action, Card, PassiveView, RageSkillView, Resolution, Side, ViewState } from './combat/wire'
import {
  ProfileStore,
  WasmProgressionAdapter,
  formatOrbOutcome,
  formatStageWinSummary,
  type PlayerProfile,
} from './progression/adapter'
import {
  ServerProgressionClient,
  type PlayerAccount,
  type PvpRatingRecord,
} from './progression/server-client'
import {
  toLocalResolution,
  toLocalSwitches,
  toServerAction,
  type PvpMode,
  type TeamBattleView,
  type TeamEndReason,
} from './pvp/perspective'
import { PvpWebSocketClient, type ServerWsMessage } from './pvp/pvp-client'
import { Arena } from './scene/arena'
import { CombatAudio, type AudioChannel } from './scene/audio'
import { Cues } from './scene/cues'
import { BOARD_X, BOARD_Y, H, TILE, W, gems } from './scene/paint'
import { AuthScreen } from './ui/auth-screen'
import { selectBoardCell } from './ui/board-selection'
import { CardCutIn } from './ui/card-cutin'
import { CardsPanel } from './ui/cards-panel'
import { Hud, resources } from './ui/hud'
import { HubShell, type HubTab } from './ui/hub-shell'
import { icon, type IconName } from './ui/icons'
import { LeaderboardPanel } from './ui/leaderboard-panel'
import { OrbsPanel } from './ui/orbs-panel'
import { PetsSquadPanel } from './ui/pets-squad-panel'
import { PvePanel } from './ui/pve-panel'
import { PvpPanel } from './ui/pvp-panel'
import { bindSeedControls } from './ui/seed-controls'
import { Tuner } from './ui/tuner'

type ScreenMode = 'auth' | 'hub' | 'battle'
type BackendMode = 'server' | 'local'
type BattleKind = 'pve' | 'pvp' | 'sandbox'

const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '')
let devToolsOpen = urlParams.get('dev') === '1'
let screenMode: ScreenMode = 'auth'
let backendMode: BackendMode = 'local'
let account: PlayerAccount | null = null
let pveProfile: PlayerProfile | null = null
let pvpRating: PvpRatingRecord | null = null
let hubNotice = ''

let battleKind: BattleKind = 'pve'
let activePveMatch: {
  stageId: string
  playerPetId: string
  matchId: string | null
  seed: bigint
  backend: BackendMode
  recorded: boolean
} | null = null

let activePvpMatch: {
  matchId: string
  mode: PvpMode
  yourSide: Side
  opponentName: string
  opponentRating: number
  turnDeadlineMs: number
  localBattle: TeamBattleView
  pendingAction: boolean
  ended: boolean
} | null = null

let pvpAnimChain: Promise<void> = Promise.resolve()
let pvpCountdownTimer: ReturnType<typeof setInterval> | null = null
let sandboxPlayerPetId = getDefaultStarterPetId()
let sandboxOpponentPetId = getDefaultRivalPetId(sandboxPlayerPetId)

function populateSandboxSelectors(): void {
  if (!sandboxPlayerSelect || !sandboxOpponentSelect) return
  if (!CATALOG_PETS_BY_ID.has(sandboxPlayerPetId)) {
    sandboxPlayerPetId = getDefaultStarterPetId()
  }
  if (!CATALOG_PETS_BY_ID.has(sandboxOpponentPetId)) {
    sandboxOpponentPetId = getDefaultRivalPetId(sandboxPlayerPetId)
  }
  sandboxPlayerSelect.innerHTML = renderPetOptions(sandboxPlayerPetId)
  sandboxOpponentSelect.innerHTML = renderPetOptions(sandboxOpponentPetId)
  if (openSandboxBtn) {
    openSandboxBtn.textContent = `Mở Sandbox Đấu Tự Do (${CATALOG_PETS.length} Pet)`
  }
}

function renderPetOptions(selectedId: string): string {
  const tiers: PetTier[] = ['basic', 's', 'mega']
  return tiers
    .map((tier) => {
      const options = CATALOG_PETS.filter((pet) => pet.tier === tier)
        .map((pet) => {
          const selected = pet.id === selectedId ? ' selected' : ''
          return `<option value="${pet.id}"${selected}>${pet.name} (${ELEMENT_LABELS[pet.element]})</option>`
        })
        .join('')
      return `<optgroup label="${TIER_LABELS[tier]}">${options}</optgroup>`
    })
    .join('')
}

const root = document.querySelector<HTMLElement>('#app')!
root.innerHTML = `
  <div class="app-shell">
    <section class="auth-mount" data-screen="auth"></section>

    <section class="hub-mount" data-screen="hub" hidden>
      <div class="hub-shell-header"></div>
      <p class="pve-notice" data-hub-notice hidden></p>
      <div class="hub-content-grid">
        <div class="hub-panel-body"></div>
      </div>
    </section>

    <section class="battle-mount" data-screen="battle" hidden>
      <header class="battle-topbar">
        <div class="battle-topbar-left">
          <button type="button" data-back-hub="true">← Về Sảnh</button>
          <span class="pve-badge" data-battle-badge>PvE</span>
        </div>
        <p data-turn aria-live="polite">Đang chuẩn bị trận đấu...</p>
        <div class="battle-topbar-right">
          <span class="pvp-timer" data-pvp-timer hidden>30s</span>
          <button type="button" class="btn-danger" data-pvp-forfeit hidden>Đầu hàng</button>
        </div>
      </header>
      <p class="pve-notice" data-battle-banner hidden></p>
      <div class="team-roster-strip" data-team-strip hidden></div>
      <section class="sandbox-roster-bar" data-sandbox-bar hidden>
        <label>Pet trái <select data-select-pet="player">${renderPetOptions(sandboxPlayerPetId)}</select></label>
        <label>Pet phải <select data-select-pet="opponent">${renderPetOptions(sandboxOpponentPetId)}</select></label>
        <button type="button" data-swap-sides="true">Đổi bên (Trái ↔ Phải)</button>
        <button type="button" class="sandbox-btn-accent" data-refill-resources="true" hidden>Nạp đầy Nộ/Mana</button>
      </section>
      <div class="stage">
        <h1>Đấu trường Ngũ Hành</h1>
        <div class="canvas" aria-hidden="true"></div>
        <div class="pet player" data-pet="player"></div>
        <div class="pet opponent" data-pet="opponent"></div>
        <div class="gem-guide" aria-label="Loại ngọc">${Object.entries(gems)
          .map(([kind, gem]) => `<span style="color:#${gem.tone.toString(16)}">${icon(kind as IconName)} ${gem.label}</span>`)
          .join('')}</div>
        <aside class="wave-tally" aria-label="Ngọc chờ xử lý" hidden>
          <strong>Ngọc chờ xử lý</strong><div data-tally-rows></div>
        </aside>
        <div class="board-hit" role="group" aria-label="Bàn cờ 8 x 8"></div>
        <div class="result" hidden>
          <strong></strong>
          <small></small>
          <div class="result-actions">
            <button type="button" class="btn-primary" data-result-hub="true">Quay về Sảnh</button>
          </div>
        </div>
        <div class="card-cutin" hidden>
          <div class="cutin-backdrop"></div>
          <div class="cutin-panel" role="status"></div>
        </div>
      </div>
      <div class="cards" aria-label="Kỹ năng Nộ và Thẻ bài Ultimate"></div>
      <p class="error" role="alert" hidden></p>
    </section>

    <aside class="dev-drawer" ${devToolsOpen ? '' : 'hidden'}>
      <details class="tuner" open>
        <summary>Dev Tools &amp; Timing Tuner</summary>
        <div class="tuner-body">
          <button type="button" data-open-sandbox="true">Mở Sandbox Đấu Tự Do (${CATALOG_PETS.length} Pet)</button>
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
    </aside>
  </div>
`

const appShell = root.querySelector<HTMLElement>('.app-shell')!
const authMount = root.querySelector<HTMLElement>('.auth-mount')!
const hubMount = root.querySelector<HTMLElement>('.hub-mount')!
const hubHeaderMount = root.querySelector<HTMLElement>('.hub-shell-header')!
const hubNoticeEl = root.querySelector<HTMLElement>('[data-hub-notice]')!
const hubPanelMount = root.querySelector<HTMLElement>('.hub-panel-body')!
const battleMount = root.querySelector<HTMLElement>('.battle-mount')!
const battleBadge = root.querySelector<HTMLElement>('[data-battle-badge]')!
const battleBanner = root.querySelector<HTMLElement>('[data-battle-banner]')!
const teamStrip = root.querySelector<HTMLElement>('[data-team-strip]')!
const pvpTimerEl = root.querySelector<HTMLElement>('[data-pvp-timer]')!
const pvpForfeitBtn = root.querySelector<HTMLButtonElement>('[data-pvp-forfeit]')!
const backHubBtn = root.querySelector<HTMLButtonElement>('[data-back-hub]')!
const resultHubBtn = root.querySelector<HTMLButtonElement>('[data-result-hub]')!
const sandboxBar = root.querySelector<HTMLElement>('[data-sandbox-bar]')!
const sandboxPlayerSelect = root.querySelector<HTMLSelectElement>('[data-select-pet="player"]')!
const sandboxOpponentSelect = root.querySelector<HTMLSelectElement>('[data-select-pet="opponent"]')!
const swapSidesBtn = root.querySelector<HTMLButtonElement>('[data-swap-sides]')!
const refillResourcesBtn = root.querySelector<HTMLButtonElement>('[data-refill-resources]')!
const devDrawer = root.querySelector<HTMLElement>('.dev-drawer')!
const openSandboxBtn = root.querySelector<HTMLButtonElement>('[data-open-sandbox]')!

const assetResolver = new AssetManifestResolver()
const arena = new Arena()
arena.setAssetResolver(assetResolver)
const hud = new Hud(root, arena)
const audio = new CombatAudio()
const tuner = new Tuner(root.querySelector('.tuner')!)
const cutIn = new CardCutIn(root.querySelector('.card-cutin')!, (id, petId) =>
  assetResolver.resolveCard(id, petId),
)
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

const progression = new WasmProgressionAdapter()
const profileStore = new ProfileStore()
const serverClient = new ServerProgressionClient()

const hitZone = { left: BOARD_X / W, top: BOARD_Y / H, width: (TILE * 8) / W, height: (TILE * 8) / H }
for (const [key, fraction] of Object.entries(hitZone)) board.style.setProperty(key, `${fraction * 100}%`)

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

function showError(reason: unknown) {
  const msg = reason instanceof Error ? reason.message : String(reason)
  error.textContent = msg
  error.hidden = false
  if (screenMode === 'hub') {
    setHubNotice(`Lỗi: ${msg}`)
  }
}

function setHubNotice(message: string) {
  hubNotice = message
  if (hubNotice) {
    hubNoticeEl.textContent = hubNotice
    hubNoticeEl.hidden = false
  } else {
    hubNoticeEl.hidden = true
  }
}

function showScreen(mode: ScreenMode) {
  screenMode = mode
  authMount.hidden = mode !== 'auth'
  hubMount.hidden = mode !== 'hub'
  battleMount.hidden = mode !== 'battle'
  appShell.dataset.devOpen = String(devToolsOpen)
  devDrawer.hidden = !devToolsOpen
  if (mode === 'hub') {
    renderHub()
  }
}

function currentPlayerId(): string | null {
  return account?.player_id ?? serverClient.getSavedPlayerId()
}

function updateMusic() {
  const region =
    battleKind === 'pve' && activePveMatch ? getStage(activePveMatch.stageId).region_id : undefined
  audio.setMusic(assetResolver.resolveMusic(region))
}

const adapter = new WasmCombatAdapter(buildCatalogMatchConfig(sandboxPlayerPetId, sandboxOpponentPetId))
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
    if (battleKind === 'pve' && activePveMatch) {
      activePveMatch.recorded = false
    }
    resetPetContainers()
    hud.sync(view)
  },
  present(view, resolution) {
    applyPresentedResolution(view, resolution)
    if (view.phase.type === 'ended') {
      result.hidden = false
      result.querySelector('strong')!.textContent =
        view.phase.winner === 'player' ? 'Chiến thắng' : view.phase.winner === 'opponent' ? 'Thất bại' : 'Hòa'
      const resultDetail = result.querySelector('small')!
      resultDetail.textContent = view.phase.reason === 'turn_limit' ? 'Đã hết lượt' : 'Pet đã gục'

      if (battleKind === 'pve' && activePveMatch && !activePveMatch.recorded) {
        const finishedMatch = activePveMatch
        finishedMatch.recorded = true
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
                setHubNotice(`Vượt ải thành công: ${summary}`)
              } else {
                resultDetail.textContent = `Server đã xác thực (${completed.reason === 'turn_limit' ? 'Hết lượt' : 'Thất bại'})`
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
              setHubNotice(`Vượt ải thành công: ${summary}`)
            })
            .catch(showError)
        }
      }
    }
  },
  error: showError,
})

function resetPetContainers() {
  for (const pet of Object.values(arena.pets)) {
    pet.angle = 0
    pet.alpha = 1
    pet.scale.set(1)
  }
}

function applyPresentedResolution(view: ViewState, resolution: Resolution) {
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
}

function canAcceptInput(): boolean {
  if (battleKind === 'pvp') {
    return Boolean(
      activePvpMatch &&
        !activePvpMatch.ended &&
        !activePvpMatch.pendingAction &&
        !director.running &&
        activePvpMatch.localBattle.state.phase.type === 'playing' &&
        activePvpMatch.localBattle.state.active_side === 'player',
    )
  }
  return duel.canInput
}

let selected: number | undefined
let pressed: number | undefined
function selection(cell?: number) {
  if (selected !== undefined) cells[selected].setAttribute('aria-pressed', 'false')
  selected = cell
  if (cell !== undefined) cells[cell].setAttribute('aria-pressed', 'true')
  arena.select(cell)
}

function currentResolutionLike(): { cards: Card[]; rage_skill: RageSkillView | null } | null {
  if (battleKind === 'pvp' && activePvpMatch) {
    return activePvpMatch.localBattle.action_views
  }
  if (duel.resolution) {
    return {
      cards: duel.resolution.cards,
      rage_skill: duel.resolution.rage_skill ?? null,
    }
  }
  return null
}

function changed() {
  const canInput = canAcceptInput()
  const busy = battleKind === 'pvp' ? Boolean(activePvpMatch?.pendingAction || director.running) : duel.busy
  board.dataset.locked = String(!canInput)
  board.setAttribute('aria-busy', String(!canInput && busy))
  if (!canInput) {
    selection()
    pressed = undefined
  }
  for (const button of cells) button.disabled = !canInput
  const res = currentResolutionLike()
  if (rageButton) {
    rageButton.disabled = !canInput || !res?.rage_skill?.available
  }
  for (const [index, button] of cardButtons.entries()) {
    button.disabled = !canInput || !res?.cards[index]?.available
  }
  refillResourcesBtn.hidden = battleKind !== 'sandbox'
  refillResourcesBtn.disabled = battleKind !== 'sandbox' || !canInput
  swapSidesBtn.disabled = battleKind !== 'sandbox' || duel.busy
  start.disabled = duel.busy || battleKind === 'pvp'
  replay.disabled = duel.busy || duel.seed === undefined || battleKind === 'pvp'
  if (screenMode === 'hub') {
    renderHub()
  }
}

function updateLabels(view: ViewState) {
  for (const [i, gem] of view.board.flat().entries()) {
    cells[i].setAttribute('aria-label', `Hàng ${Math.floor(i / 8) + 1}, cột ${(i % 8) + 1}: ${gem ? gems[gem].label : 'trống'}`)
  }
}

function updateCards(resolution: { cards: Card[]; rage_skill?: RageSkillView | null; passives?: [PassiveView | null, PassiveView | null] }) {
  const current = resolution.cards
  const rageSkill = resolution.rage_skill ?? null
  cards.dataset.layout = rageSkill || current.length <= 1 ? 'four-layer' : 'legacy'

  const nodes: HTMLElement[] = []
  cardButtons = []
  rageButton = null
  const inputAllowed = canAcceptInput()

  if (rageSkill) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'card rage-skill-btn'
    button.dataset.rageSkill = rageSkill.id
    button.disabled = !inputAllowed || !rageSkill.available
    button.onclick = () => {
      void audio.unlock()
      void submitBattleAction({ type: 'use_rage_skill', actor: 'player' })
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
    const actorPetId =
      battleKind === 'pvp' && activePvpMatch
        ? activePvpMatch.localBattle.rosters[0][activePvpMatch.localBattle.active_indices[0]]?.pet_id
        : duel.view?.pets[0]?.stats.id
    current.forEach((card, index) => {
      const entry = getCardPresentation(card)
      const baseName = entry.name
      const name = current.length === 1 && rageSkill ? `Thẻ Ultimate · ${baseName}` : baseName
      const summary = entry.summary
      const iconName: IconName = entry.icon
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'card ultimate-card-btn'
      button.dataset.card = card.id
      if (entry.element) {
        button.dataset.element = entry.element
      }
      button.dataset.slot = String(index)
      button.disabled = !inputAllowed || !card.available
      button.onclick = () => {
        void audio.unlock()
        void submitBattleAction({ type: 'use_card', actor: 'player', slot_index: index })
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
      '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong>Thẻ Bài Ultimate</strong><small>Mở khóa khi Pet tiến hóa lên bậc S trở lên hoặc lắp thẻ</small><span class="cost">Chưa có thẻ Ultimate</span></span>'
    locked.querySelector('.card-icon')!.innerHTML = icon('shield')
    nodes.push(locked)
  }

  cards.replaceChildren(...nodes)
}

async function submitBattleAction(action: Action) {
  if (!canAcceptInput()) return
  if (battleKind === 'pvp' && activePvpMatch) {
    activePvpMatch.pendingAction = true
    changed()
    pvpWsClient.sendAction(activePvpMatch.matchId, toServerAction(action, activePvpMatch.yourSide))
    return
  }
  await duel.play(action)
}

function renderTeamRosterStrip(battle: TeamBattleView | null) {
  if (!battle || (battle.rosters[0].length <= 1 && battle.rosters[1].length <= 1)) {
    teamStrip.hidden = true
    teamStrip.innerHTML = ''
    return
  }
  teamStrip.hidden = false
  teamStrip.innerHTML = ''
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
    teamStrip.append(group)
  }
}

function startPvpCountdown() {
  if (pvpCountdownTimer) clearInterval(pvpCountdownTimer)
  pvpCountdownTimer = setInterval(() => {
    if (!activePvpMatch || activePvpMatch.ended || battleKind !== 'pvp') {
      pvpTimerEl.hidden = true
      return
    }
    const remSec = Math.max(0, Math.ceil((activePvpMatch.turnDeadlineMs - Date.now()) / 1000))
    pvpTimerEl.hidden = false
    pvpTimerEl.textContent = `Còn ${remSec}s`
    pvpTimerEl.classList.toggle('is-urgent', remSec <= 7)
  }, 250)
}

function stopPvpCountdown() {
  if (pvpCountdownTimer) {
    clearInterval(pvpCountdownTimer)
    pvpCountdownTimer = null
  }
  pvpTimerEl.hidden = true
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

// UI Panels
const authScreen = new AuthScreen(authMount, {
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
    backendMode = 'local'
    account = null
    pvpRating = null
    void ensureLocalProfile()
      .then((prof) => {
        pveProfile = prof
        showScreen('hub')
      })
      .catch(showError)
  },
})

const hubShell = new HubShell(hubHeaderMount, {
  resolvePetAssets: (id) => assetResolver.resolvePet(id),
  onQuickStudioDuel(playerPetId, opponentPetId) {
    void startSandboxDuel(playerPetId, opponentPetId).catch(showError)
  },
  onSelectTab(tab: HubTab) {
    setHubNotice('')
    if (tab === 'pvp' && backendMode === 'server') {
      void refresh5v5Targets()
    }
    if (tab === 'leaderboard' && backendMode === 'server') {
      void refreshLeaderboard()
    }
    renderHub()
  },
  async onUpgradeGuest(username, password, displayName) {
    const res = await serverClient.upgradeGuest(username, password, displayName)
    account = res.account
    pveProfile = res.profile
    pvpRating = res.rating
    profileStore.save(res.profile)
    setHubNotice(`Đã liên kết tài khoản @${res.account.username}!`)
    renderHub()
  },
  onLogout() {
    pvpWsClient.disconnect()
    serverClient.logout()
    account = null
    pveProfile = null
    pvpRating = null
    activePvpMatch = null
    activePveMatch = null
    setHubNotice('')
    showScreen('auth')
    void serverClient.checkHealth().then((h) => authScreen.setServerReachable(Boolean(h)))
  },
  onReloadAssets() {
    void assetResolver
      .reload()
      .then(async (summary) => {
        await syncLiveCatalog()
        audio.clearCache()
        await arena.reloadAssets()
        updateMusic()
        setHubNotice(`Đã tải lại Asset (${summary.sourceLabel}, ${summary.realPetCount} Pet thật, Catalog ${CATALOG_PETS.length} Pet).`)
        renderHub()
      })
      .catch(showError)
  },
  onToggleDevTools() {
    devToolsOpen = !devToolsOpen
    showScreen(screenMode)
  },
})

const pvePanel = new PvePanel(hubPanelMount, {
  resolvePetAssets: (id) => assetResolver.resolvePet(id),
  onStartStage(stageId) {
    void startPveBattle(stageId).catch(showError)
  },
  onSelectActivePet(petId) {
    void selectActivePet(petId).catch(showError)
  },
})

const petsSquadPanel = new PetsSquadPanel(hubPanelMount, {
  resolvePetAssets: (id) => assetResolver.resolvePet(id),
  onSelectActivePet(petId) {
    void selectActivePet(petId).catch(showError)
  },
  onLevelUpPet(petId) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.levelUpPet(currentPlayerId()!, petId)
          : progression.levelUpPet(pveProfile!, petId),
      ({ outcome }) => `${getPet(petId).name} đã lên Lv ${outcome.new_level}!`,
    )
  },
  onEvolvePet(petId) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.evolvePet(currentPlayerId()!, petId)
          : progression.evolvePet(pveProfile!, petId),
      ({ outcome }) =>
        `Tiến hóa thành công: ${getPet(outcome.from_pet_id).name} → ${getPet(outcome.to_pet_id).name} (giữ Lv ${outcome.level_preserved})!`,
    )
  },
  onSaveSquads(squads) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.updateSquads(currentPlayerId()!, squads)
          : progression.updateSquads(pveProfile!, squads),
      () => 'Đã lưu đội hình PvE / PvP!',
    )
  },
})

const cardsPanel = new CardsPanel(hubPanelMount, {
  onEquipCard(petId, cardId) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.equipCard(currentPlayerId()!, petId, cardId)
          : progression.equipCard(pveProfile!, petId, cardId),
      () => `Đã lắp thẻ cho ${getPet(petId).name}.`,
    )
  },
  onUnequipCard(petId) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.unequipCard(currentPlayerId()!, petId)
          : progression.unequipCard(pveProfile!, petId),
      () => `Đã tháo thẻ khỏi ${getPet(petId).name}.`,
    )
  },
  onUpgradeCard(cardId) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.upgradeCard(currentPlayerId()!, cardId)
          : progression.upgradeCard(pveProfile!, cardId),
      ({ outcome }) => `Đã nâng cấp thẻ lên Lv ${outcome.new_level}!`,
    )
  },
  onCraftCard(cardId) {
    void mutateProfile(
      () =>
        backendMode === 'server' && currentPlayerId()
          ? serverClient.craftCard(currentPlayerId()!, cardId)
          : progression.craftCard(pveProfile!, cardId),
      () => `Đã chế tạo thẻ ${getCardPresentation(cardId).name}!`,
    )
  },
})

const orbsPanel = new OrbsPanel(hubPanelMount, {
  onOpenOrb(tier, count) {
    if (!pveProfile) return
    if (count > 1 && backendMode === 'server' && currentPlayerId()) {
      void mutateProfile(
        () => serverClient.openOrbsBatch(currentPlayerId()!, tier, count),
        ({ outcome }) => {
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
        if (backendMode === 'server' && currentPlayerId()) {
          return serverClient.openOrb(currentPlayerId()!, tier)
        }
        return progression.openOrb(pveProfile!, tier, readSeedInput())
      },
      ({ outcome }) => {
        const text = formatOrbOutcome(outcome)
        orbsPanel.pushLog(`Tinh cầu C${tier}: ${text}`)
        return `Mở Tinh cầu C${tier}: ${text}`
      },
    )
  },
})

const pvpPanel = new PvpPanel(hubPanelMount, {
  onJoinQueue(opts) {
    setHubNotice('')
    pvpWsClient.joinQueue(opts)
  },
  onLeaveQueue() {
    pvpWsClient.leaveQueue()
  },
  onRefreshTargets() {
    void refresh5v5Targets()
  },
  onOpenSquadTab() {
    hubShell.setActiveTab('pets')
    renderHub()
  },
})

const leaderboardPanel = new LeaderboardPanel(hubPanelMount, {
  onSelectMode() {
    void refreshLeaderboard()
  },
  onRefresh() {
    void refreshLeaderboard()
  },
})

const pvpWsClient = new PvpWebSocketClient({
  onStatusChange(connected) {
    pvpPanel.setWsConnected(connected)
    if (screenMode === 'hub' && hubShell.getActiveTab() === 'pvp') {
      renderHub()
    }
  },
  onTransportError(msg) {
    if (screenMode === 'battle' && battleKind === 'pvp') {
      battleBanner.textContent = msg
      battleBanner.hidden = false
    }
  },
  onMessage(msg: ServerWsMessage) {
    handlePvpServerMessage(msg)
  },
})

function handlePvpServerMessage(msg: ServerWsMessage) {
  switch (msg.type) {
    case 'connected':
      if (msg.active_match_id && !activePvpMatch) {
        pvpWsClient.reconnectMatch(msg.active_match_id)
      }
      break
    case 'queued':
      pvpPanel.setQueued({ mode: msg.mode, roomCode: msg.room_code, position: msg.position })
      if (screenMode === 'hub') renderHub()
      break
    case 'queue_left':
      pvpPanel.setQueued(null)
      if (screenMode === 'hub') renderHub()
      break
    case 'match_found':
    case 'match_resumed': {
      pvpPanel.setQueued(null)
      const { view, resolution, localBattle } = toLocalResolution(msg.battle, [], msg.your_side)
      battleKind = 'pvp'
      activePveMatch = null
      activePvpMatch = {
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
      pvpAnimChain = Promise.resolve()
      void audio.unlock()
      void enterPvpBattle(view, resolution, localBattle, msg.type === 'match_resumed').catch(showError)
      break
    }
    case 'turn_resolved': {
      if (!activePvpMatch || activePvpMatch.matchId !== msg.match_id) return
      const match = activePvpMatch
      match.pendingAction = false
      match.turnDeadlineMs = msg.turn_deadline_ms
      const { view, resolution, localBattle } = toLocalResolution(msg.battle, msg.events, match.yourSide)
      const localSwitches = toLocalSwitches(msg.switches, match.yourSide)
      match.localBattle = localBattle

      pvpAnimChain = pvpAnimChain.then(async () => {
        await director.play(resolution.events, tuner.current())
        if (localSwitches.length > 0) {
          const leftId = localBattle.rosters[0][localBattle.active_indices[0]].pet_id
          const rightId = localBattle.rosters[1][localBattle.active_indices[1]].pet_id
          await arena.setPets(toPetVisualSpec(getPet(leftId)), toPetVisualSpec(getPet(rightId)), 'default')
          resetPetContainers()
          battleBanner.textContent = `Vòng ${localBattle.round_number}: Pet kế tiếp ra sân!`
          battleBanner.hidden = false
        }
        renderTeamRosterStrip(localBattle)
        applyPresentedResolution(view, resolution)
        changed()
      })
      break
    }
    case 'action_rejected':
      if (activePvpMatch && activePvpMatch.matchId === msg.match_id) {
        activePvpMatch.pendingAction = false
        changed()
        showError(`Nước đi bị từ chối: ${msg.reason}`)
      }
      break
    case 'opponent_disconnected':
      if (activePvpMatch && activePvpMatch.matchId === msg.match_id) {
        battleBanner.textContent = `Đối thủ mất kết nối. Tự xử thắng sau ${msg.grace_secs}s nếu không quay lại.`
        battleBanner.hidden = false
      }
      break
    case 'opponent_reconnected':
      if (activePvpMatch && activePvpMatch.matchId === msg.match_id) {
        battleBanner.textContent = 'Đối thủ đã kết nối lại trận đấu!'
        battleBanner.hidden = false
      }
      break
    case 'match_ended': {
      pveProfile = msg.profile
      profileStore.save(msg.profile)
      if (backendMode === 'server') {
        void serverClient.getMe().then((me) => {
          pvpRating = me.rating
        }).catch(() => {})
      }
      if (!activePvpMatch || activePvpMatch.matchId !== msg.match_id) return
      const match = activePvpMatch
      match.ended = true
      match.pendingAction = false
      stopPvpCountdown()
      pvpForfeitBtn.hidden = true

      const { view, resolution, localBattle } = toLocalResolution(msg.battle, [], match.yourSide)
      match.localBattle = localBattle
      const wonLocal = msg.winner_side === null ? null : msg.winner_side === match.yourSide
      const deltaStr = msg.rating_delta >= 0 ? `+${msg.rating_delta}` : String(msg.rating_delta)
      const reasonText = formatEndReasonLabel(msg.reason)

      pvpAnimChain = pvpAnimChain.then(() => {
        renderTeamRosterStrip(localBattle)
        applyPresentedResolution(view, resolution)
        result.hidden = false
        result.querySelector('strong')!.textContent =
          wonLocal === true ? 'Chiến Thắng PvP!' : wonLocal === false ? 'Thất Bại PvP' : 'Hòa PvP'
        result.querySelector('small')!.textContent =
          `${reasonText} · ELO ${msg.rating_before} → ${msg.rating_after} (${deltaStr}) · +${msg.beri_reward} Beri`
        changed()
      })
      break
    }
    case 'error':
      pvpPanel.setQueued(null)
      showError(msg.message)
      if (screenMode === 'hub') renderHub()
      break
    case 'pong':
      break
  }
}

async function enterPvpBattle(
  view: ViewState,
  resolution: Resolution,
  localBattle: TeamBattleView,
  isResumed: boolean,
) {
  await arenaReady
  showScreen('battle')
  sandboxBar.hidden = true
  result.hidden = true
  error.hidden = true
  pvpForfeitBtn.hidden = false
  battleBanner.hidden = !isResumed
  if (isResumed) battleBanner.textContent = 'Đã khôi phục trận PvP đang diễn ra!'

  const oppName = activePvpMatch?.opponentName ?? 'Đối thủ'
  battleBadge.textContent = `PvP ${localBattle.mode.toUpperCase()} vs ${oppName} (${activePvpMatch?.opponentRating ?? 1000})`

  const leftId = localBattle.rosters[0][localBattle.active_indices[0]].pet_id
  const rightId = localBattle.rosters[1][localBattle.active_indices[1]].pet_id
  await arena.setPets(toPetVisualSpec(getPet(leftId)), toPetVisualSpec(getPet(rightId)), 'default')
  resetPetContainers()
  updateMusic()
  renderTeamRosterStrip(localBattle)
  applyPresentedResolution(view, resolution)
  startPvpCountdown()
  changed()
}

async function handleAuthenticated(
  nextAccount: PlayerAccount,
  nextProfile: PlayerProfile,
  nextRating: PvpRatingRecord,
) {
  backendMode = 'server'
  account = nextAccount
  pveProfile = nextProfile
  pvpRating = nextRating
  profileStore.save(nextProfile)
  const wsUrl = serverClient.getWebSocketUrl()
  if (wsUrl) pvpWsClient.connect(wsUrl)
  showScreen('hub')
}

async function ensureLocalProfile(): Promise<PlayerProfile> {
  if (pveProfile) return pveProfile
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
) {
  try {
    const res = await fn()
    pveProfile = res.profile
    profileStore.save(res.profile)
    setHubNotice(formatNotice(res))
    renderHub()
  } catch (err) {
    showError(err)
  }
}

async function selectActivePet(petId: string) {
  if (!pveProfile || !pveProfile.owned_pets[petId]) return
  if (backendMode === 'server' && currentPlayerId()) {
    const res = await serverClient.setActivePet(currentPlayerId()!, petId)
    pveProfile = res.profile
  } else {
    pveProfile = { ...pveProfile, active_pet_id: petId }
  }
  profileStore.save(pveProfile)
  setHubNotice(`Đã chọn ${getPet(petId).name} làm Pet xuất trận PvE.`)
  renderHub()
}

async function startPveBattle(stageId: string) {
  if (!pveProfile) return
  await arenaReady
  void audio.unlock()
  const playerPetId =
    pveProfile.active_pet_id ?? Object.keys(pveProfile.owned_pets)[0] ?? getDefaultStarterPetId()
  const stage = getStage(stageId)

  battleKind = 'pve'
  activePvpMatch = null
  stopPvpCountdown()
  pvpForfeitBtn.hidden = true
  sandboxBar.hidden = true
  teamStrip.hidden = true
  battleBanner.hidden = true
  battleBadge.textContent = `PvE · ${stage.name}`

  if (backendMode === 'server' && currentPlayerId()) {
    const started = await serverClient.startPveSession(currentPlayerId()!, stageId, playerPetId)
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
    showScreen('battle')
    await arena.setPets(toPetVisualSpec(getPet(started.player_pet_id)), toPetVisualSpec(getPet(stage.enemy_pet_id)), stage.region_id)
    updateMusic()
    seed.value = started.seed
    await duel.start(serverSeed)
    return
  }

  const configJson = await progression.buildPveMatchConfig(pveProfile, stageId, playerPetId)
  const nextSeed = readSeedInput()
  activePveMatch = {
    stageId,
    playerPetId,
    matchId: null,
    seed: nextSeed,
    backend: 'local',
    recorded: false,
  }
  adapter.setConfig(configJson)
  showScreen('battle')
  await arena.setPets(toPetVisualSpec(getPet(playerPetId)), toPetVisualSpec(getPet(stage.enemy_pet_id)), stage.region_id)
  updateMusic()
  seed.value = String(nextSeed + 1n)
  await duel.start(nextSeed)
}

async function refresh5v5Targets() {
  if (backendMode !== 'server') return
  try {
    const res = await serverClient.get5v5Targets()
    pvpPanel.set5v5Targets(res.targets)
    if (screenMode === 'hub' && hubShell.getActiveTab() === 'pvp') {
      renderHub()
    }
  } catch (err) {
    showError(err)
  }
}

async function refreshLeaderboard() {
  if (backendMode !== 'server') return
  leaderboardPanel.setLoading(true)
  if (screenMode === 'hub' && hubShell.getActiveTab() === 'leaderboard') {
    renderHub()
  }
  try {
    const mode = leaderboardPanel.getMode()
    const [lb, hist] = await Promise.all([
      serverClient.getLeaderboard(mode),
      currentPlayerId()
        ? serverClient.getPvpHistory(currentPlayerId()!)
        : Promise.resolve({ player_id: '', matches: [] }),
    ])
    leaderboardPanel.setData(lb.entries, hist.matches)
    if (screenMode === 'hub' && hubShell.getActiveTab() === 'leaderboard') {
      renderHub()
    }
  } catch (err) {
    leaderboardPanel.setLoading(false)
    showError(err)
  }
}

function renderHub() {
  if (!pveProfile) return
  hubShell.render({
    account,
    profile: pveProfile,
    rating: pvpRating,
    backendMode,
    devToolsOpen,
    busy: duel.busy,
  })
  const tab = hubShell.getActiveTab()
  if (tab === 'campaign') {
    pvePanel.render(pveProfile, duel.busy, activePveMatch?.stageId ?? null)
  } else if (tab === 'pets') {
    petsSquadPanel.render(pveProfile, duel.busy)
  } else if (tab === 'cards') {
    cardsPanel.render(pveProfile, duel.busy)
  } else if (tab === 'orbs') {
    orbsPanel.render(pveProfile, duel.busy)
  } else if (tab === 'pvp') {
    pvpPanel.render(pveProfile, pvpRating, duel.busy, backendMode === 'server')
  } else {
    leaderboardPanel.render(currentPlayerId(), backendMode === 'server')
  }
}

function returnToHub() {
  stopPvpCountdown()
  if (battleKind === 'pvp' && activePvpMatch && !activePvpMatch.ended) {
    // Allow staying in active PvP match if user cancels; forfeit button handles leaving mid-match.
    return
  }
  activePvpMatch = null
  showScreen('hub')
}

backHubBtn.onclick = () => {
  if (battleKind === 'pvp' && activePvpMatch && !activePvpMatch.ended) {
    pvpWsClient.forfeit(activePvpMatch.matchId)
    return
  }
  returnToHub()
}
resultHubBtn.onclick = () => returnToHub()

pvpForfeitBtn.onclick = () => {
  if (battleKind === 'pvp' && activePvpMatch && !activePvpMatch.ended) {
    pvpWsClient.forfeit(activePvpMatch.matchId)
  }
}

async function startSandboxDuel(
  playerPetId = sandboxPlayerSelect.value,
  opponentPetId = sandboxOpponentSelect.value,
) {
  await arenaReady
  void audio.unlock()
  sandboxPlayerPetId = playerPetId
  sandboxOpponentPetId = opponentPetId
  sandboxPlayerSelect.value = playerPetId
  sandboxOpponentSelect.value = opponentPetId
  battleKind = 'sandbox'
  activePveMatch = null
  activePvpMatch = null
  stopPvpCountdown()
  pvpForfeitBtn.hidden = true
  teamStrip.hidden = true
  battleBanner.hidden = true
  sandboxBar.hidden = false
  battleBadge.textContent = `Sandbox (${CATALOG_PETS.length} Pet)`
  showScreen('battle')
  await applySandboxPets()
}

openSandboxBtn.onclick = () => {
  void startSandboxDuel().catch(showError)
}

async function applySandboxPets() {
  if (duel.busy) return
  sandboxPlayerPetId = sandboxPlayerSelect.value
  sandboxOpponentPetId = sandboxOpponentSelect.value
  adapter.setConfig(buildCatalogMatchConfig(sandboxPlayerPetId, sandboxOpponentPetId))
  await arena.setPets(
    toPetVisualSpec(getPet(sandboxPlayerPetId)),
    toPetVisualSpec(getPet(sandboxOpponentPetId)),
    'default',
  )
  updateMusic()
  await duel.start(readSeedInput())
}

swapSidesBtn.onclick = () => {
  if (duel.busy) return
  const prevLeft = sandboxPlayerSelect.value
  sandboxPlayerSelect.value = sandboxOpponentSelect.value
  sandboxOpponentSelect.value = prevLeft
  void audio.unlock()
  void applySandboxPets().catch(showError)
}

refillResourcesBtn.onclick = () => {
  void audio.unlock()
  duel.refillSandboxResources()
}

sandboxPlayerSelect.onchange = () => {
  void audio.unlock()
  void applySandboxPets().catch(showError)
}
sandboxOpponentSelect.onchange = () => {
  void audio.unlock()
  void applySandboxPets().catch(showError)
}

function readSeedInput(): bigint {
  return /^\d+$/.test(seed.value.trim()) ? BigInt(seed.value.trim()) : 42n
}

function cellAt(target: EventTarget | null) {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>('button[data-cell]') : null
  return button && board.contains(button) ? Number(button.dataset.cell) : undefined
}

function swap(from: number, to: number) {
  selection()
  void audio.unlock()
  void submitBattleAction({ type: 'swap', actor: 'player', from, to })
}

function clickCell(cell: number) {
  selectBoardCell(selected, cell, selection, swap)
}

board.addEventListener('pointerdown', (event) => {
  if (canAcceptInput() && event.button === 0 && event.isPrimary) pressed = cellAt(event.target)
})
window.addEventListener('pointerup', (event) => {
  const from = pressed
  pressed = undefined
  if (!canAcceptInput() || from === undefined) return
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
  if (canAcceptInput() && event.detail === 0 && cell !== undefined) clickCell(cell)
})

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

async function syncLiveCatalog(): Promise<void> {
  let changed = false
  const remote = await serverClient.fetchLiveCatalog(getCatalogVersion())
  if (remote && !remote.unchanged && remote.bundle) {
    changed = applyLiveCatalogBundle(remote.bundle, remote.catalog_version) || changed
  }
  const { released, disabledPetIds } = assetResolver.listActivePetBlueprints()
  if (released.length > 0 || disabledPetIds.length > 0) {
    changed = mergeBlueprintsIntoLiveCatalog(released, disabledPetIds) || changed
  }
  if (changed) {
    populateSandboxSelectors()
    if (screenMode === 'auth') authScreen.render()
    if (screenMode === 'hub') renderHub()
  }
}

const arenaReady = assetResolver
  .load()
  .then(() => syncLiveCatalog())
  .then(() => {
    updateMusic()
  })
  .then(() =>
    arena.open(root.querySelector('.canvas')!, () => tuner.settings.pet_idle, {
      player: toPetVisualSpec(getPet(sandboxPlayerPetId)),
      opponent: toPetVisualSpec(getPet(sandboxOpponentPetId)),
    }),
  )

async function bootstrap() {
  authScreen.render()
  const [health] = await Promise.all([serverClient.checkHealth(), syncLiveCatalog()])
  backendMode = health ? 'server' : 'local'
  authScreen.setServerReachable(Boolean(health))

  if (backendMode === 'server' && serverClient.getAuthToken()) {
    try {
      const me = await serverClient.getMe()
      await handleAuthenticated(me.account, me.profile, me.rating)
      return
    } catch {
      serverClient.logout()
    }
  }
  showScreen('auth')
}

void bootstrap().catch(showError)
