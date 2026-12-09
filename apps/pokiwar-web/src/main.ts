import './style.css'
import { WasmCombatAdapter } from './combat/adapter'
import {
  CARD_PRESENTATION,
  CATALOG_PETS,
  ELEMENT_LABELS,
  RIG_LABELS,
  TIER_LABELS,
  buildCatalogMatchConfig,
  getLoadoutCards,
  getPet,
  type PetTier,
} from './combat/catalog'
import { BattleDirector } from './combat/director'
import { Duel } from './combat/duel'
import type { Card, Side, ViewState } from './combat/wire'
import { Arena } from './scene/arena'
import { CombatAudio } from './scene/audio'
import { Cues } from './scene/cues'
import { BOARD_X, BOARD_Y, gems, H, TILE, W } from './scene/paint'
import { Hud, resources } from './ui/hud'
import { selectBoardCell } from './ui/board-selection'
import { CardCutIn } from './ui/card-cutin'
import { icon, type IconName } from './ui/icons'
import { bindSeedControls } from './ui/seed-controls'
import { Tuner } from './ui/tuner'

let playerPetId = 'pyreclaw'
let opponentPetId = 'tidelume'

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
    <button type="button" data-mute aria-pressed="false">${icon('sound_on')}<span>Âm thanh</span></button>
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
      <div class="cards" aria-label="Thẻ kỹ năng"></div>
      <p class="error" role="alert" hidden></p>
    </section>
    <details class="tuner" open>
      <summary>Timing Tuner</summary>
      <div class="tuner-body">
        <form class="seed-tools"><label for="seed">Seed</label><input id="seed" inputmode="numeric" value="42">
          <div class="controls"><button type="button" data-start>Trận mới</button><button type="submit" data-replay>Đấu lại đúng Seed</button></div>
        </form>
        <div class="speed-line"><span>Tốc độ</span><div data-speeds class="segmented"></div></div>
        <div class="knobs" data-knobs></div>
        <div class="controls io"><button type="button" data-reset>Reset mặc định</button><button type="button" data-copy>Copy JSON</button><button type="button" data-export>Xuất JSON</button></div>
        <output data-io aria-live="polite"></output>
        <details class="event-inspector"><summary>Sự kiện lượt vừa chạy</summary>
          <pre data-event-log>Chưa có sự kiện</pre>
        </details>
      </div>
    </details>
  </main>`

const arena = new Arena()
const hud = new Hud(root, arena)
const audio = new CombatAudio()
const tuner = new Tuner(root.querySelector('.tuner')!)
const cutIn = new CardCutIn(root.querySelector('.card-cutin')!)
const cues = new Cues(arena, hud, audio, cutIn)
const board = root.querySelector<HTMLElement>('.board-hit')!
const cards = root.querySelector<HTMLElement>('.cards')!
const result = root.querySelector<HTMLElement>('.result')!
const error = root.querySelector<HTMLElement>('.error')!
const seed = root.querySelector<HTMLInputElement>('#seed')!
const start = root.querySelector<HTMLButtonElement>('[data-start]')!
const replay = root.querySelector<HTMLButtonElement>('[data-replay]')!
const mute = root.querySelector<HTMLButtonElement>('[data-mute]')!
const playerSelect = root.querySelector<HTMLSelectElement>('[data-select-pet="player"]')!
const opponentSelect = root.querySelector<HTMLSelectElement>('[data-select-pet="opponent"]')!
const hitZone = { left: BOARD_X / W, top: BOARD_Y / H, width: (TILE * 8) / W, height: (TILE * 8) / H }
for (const [key, fraction] of Object.entries(hitZone)) board.style.setProperty(key, `${fraction * 100}%`)

function updateRosterMeta(side: Side, petId: string) {
  const pet = getPet(petId)
  const cardNames = getLoadoutCards(pet)
    .map((card) => CARD_PRESENTATION[card.id]?.name ?? card.name)
    .join(' · ')
  const meta = root.querySelector<HTMLElement>(`[data-roster-meta="${side}"]`)!
  meta.textContent = `${ELEMENT_LABELS[pet.element]} · ${TIER_LABELS[pet.tier]} · ${RIG_LABELS[pet.rig_archetype]} — ${cardNames}`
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

const buttons = Array.from({ length: 4 }, (_, index) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'card'
  button.disabled = true
  button.dataset.slot = String(index)
  button.onclick = () => {
    void audio.unlock()
    void duel.play({ type: 'use_card', actor: 'player', slot_index: index })
  }
  return button
})
cards.append(...buttons)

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
    for (const pet of Object.values(arena.pets)) {
      pet.angle = 0
      pet.alpha = 1
      pet.scale.set(1)
    }
    hud.sync(view)
  },
  present(view, resolution) {
    hud.sync(view)
    arena.pieces.alpha = 1
    arena.replace(view.board.flat())
    updateLabels(view)
    updateCards(resolution.cards)
    root.querySelector('[data-event-log]')!.textContent = director.played
      .map(({ seq, group, blocking, event }) => `${String(seq).padStart(2, '0')}  ${String(group).padStart(2, '0')}  ${blocking ? 'B' : '-'}  ${event.type}`)
      .join('\n')
    root.dataset.hash = resolution.state_hash
    if (view.phase.type === 'ended') {
      result.hidden = false
      result.querySelector('strong')!.textContent =
        view.phase.winner === 'player' ? 'Chiến thắng' : view.phase.winner === 'opponent' ? 'Thất bại' : 'Hòa'
      result.querySelector('small')!.textContent = view.phase.reason === 'turn_limit' ? 'Đã hết lượt' : 'Pet đã gục'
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
  for (const [index, button] of buttons.entries()) {
    button.disabled = !canInput || !duel.resolution?.cards[index]?.available
  }
  start.disabled = duel.busy
  replay.disabled = duel.busy || duel.seed === undefined
  playerSelect.disabled = duel.busy
  opponentSelect.disabled = duel.busy
}

function updateLabels(view: ViewState) {
  for (const [i, gem] of view.board.flat().entries()) {
    cells[i].setAttribute('aria-label', `Hàng ${Math.floor(i / 8) + 1}, cột ${(i % 8) + 1}: ${gem ? gems[gem].label : 'trống'}`)
  }
}

function updateCards(current: Card[]) {
  current.forEach((card, index) => {
    const entry = CARD_PRESENTATION[card.id]
    const name = entry?.name ?? card.name ?? card.id
    const summary = entry?.summary ?? ''
    const iconName: IconName = entry?.icon ?? 'brand'
    const button = buttons[index]
    button.dataset.card = card.id
    const cost = Object.entries(card.cost)
      .filter(([, amount]) => amount > 0)
      .map(([kind, amount]) => `${amount} ${resources[kind as keyof Card['cost']]}`)
      .join(' - ')
    // All interpolated labels are from the local presentation dictionary or numeric Rust fields.
    button.innerHTML =
      '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
    button.querySelector('.card-icon')!.innerHTML = icon(iconName)
    button.querySelector('strong')!.textContent = name
    button.querySelector('small')!.textContent = summary
    button.querySelector('.cost')!.textContent = [cost, card.cooldown_remaining ? `Hồi ${card.cooldown_remaining} lượt` : '']
      .filter(Boolean)
      .join(' - ')
  })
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
  await arena.setPets(playerPet, opponentPet)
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
mute.onclick = () => {
  audio.setMuted(!audio.muted)
  if (!audio.muted) void audio.unlock()
  mute.setAttribute('aria-pressed', String(audio.muted))
  mute.innerHTML = audio.muted ? `${icon('sound_off')}<span>Đã tắt âm</span>` : `${icon('sound_on')}<span>Âm thanh</span>`
}

start.disabled = true
replay.disabled = true
void arena
  .open(root.querySelector('.canvas')!, () => tuner.settings.pet_idle, {
    player: getPet(playerPetId),
    opponent: getPet(opponentPetId),
  })
  .then(() => duel.start(42n))
  .catch(showError)
