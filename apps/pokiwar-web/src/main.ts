import './style.css'
import { WasmCombatAdapter } from './combat/adapter'
import { BattleDirector } from './combat/director'
import { Duel } from './combat/duel'
import type { Card, ViewState } from './combat/wire'
import { Arena } from './scene/arena'
import { CombatAudio } from './scene/audio'
import { Cues } from './scene/cues'
import { BOARD_X, BOARD_Y, gems, H, TILE, W } from './scene/paint'
import { Hud, resources } from './ui/hud'
import { Tuner } from './ui/tuner'

const descriptions: Record<string, [string, string, string]> = {
  crimson_nova: ['Bộc Phá Nguyên Tố', 'Tấn công · Thiêu đốt', '✹'],
  aegis_ward: ['Hộ Thuẫn Linh Giáp', 'Khiên · Giảm sát thương', '⬟'],
  siphon_fang: ['Hấp Tinh Đoạt Nộ', 'Hút Mana và Nộ', 'ϟ'],
  prism_shift: ['Chuyển Hóa Ngũ Hành', 'Đổi Khiên thành ngọc Hệ', '❖'],
}

const root = document.querySelector<HTMLElement>('#app')!
root.innerHTML = `
  <header class="top"><div class="brand"><span aria-hidden="true">✦</span> Pokiwar</div>
    <p data-turn aria-live="polite">Đang tải trận đấu…</p>
    <button type="button" data-mute aria-pressed="false">♪ Âm thanh</button>
  </header>
  <main class="layout">
    <section class="duel" aria-label="Đấu trường Ngũ Hành">
      <div class="stage">
        <h1>Đấu trường Ngũ Hành</h1>
        <div class="canvas" aria-hidden="true"></div>
        <div class="pet player" data-pet="player"></div>
        <div class="pet opponent" data-pet="opponent"></div>
        <div class="gem-guide" aria-label="Loại ngọc">${Object.values(gems).map((gem) =>
          `<span style="color:#${gem.tone.toString(16)}"><b aria-hidden="true">${gem.glyph}</b> ${gem.label}</span>`).join('')}</div>
        <aside class="wave-tally" aria-label="Ngọc chờ xử lý" hidden>
          <strong>Ngọc chờ xử lý</strong><div data-tally-rows></div>
        </aside>
        <div class="board-hit" role="group" aria-label="Bàn cờ 8 × 8"></div>
        <div class="result" hidden><strong></strong><small></small></div>
      </div>
      <div class="cards" aria-label="Thẻ kỹ năng"></div>
      <p class="error" role="alert" hidden></p>
    </section>
    <details class="tuner" open>
      <summary>Timing Tuner</summary>
      <div class="tuner-body">
        <div class="seed-tools"><label for="seed">Seed</label><input id="seed" inputmode="numeric" value="42" maxlength="20">
          <div class="controls"><button type="button" data-start>Trận mới</button><button type="button" data-replay>Đấu lại đúng Seed</button></div>
        </div>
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
const cues = new Cues(arena, hud, audio)
const board = root.querySelector<HTMLElement>('.board-hit')!
const cards = root.querySelector<HTMLElement>('.cards')!
const result = root.querySelector<HTMLElement>('.result')!
const error = root.querySelector<HTMLElement>('.error')!
const seed = root.querySelector<HTMLInputElement>('#seed')!
const start = root.querySelector<HTMLButtonElement>('[data-start]')!
const replay = root.querySelector<HTMLButtonElement>('[data-replay]')!
const mute = root.querySelector<HTMLButtonElement>('[data-mute]')!
const hitZone = { left: BOARD_X / W, top: BOARD_Y / H, width: TILE * 8 / W, height: TILE * 8 / H }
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

const director = new BattleDirector((event, group, timing, wave) => {
  root.dataset.cue = event.type
  return cues.play(event, group, timing, wave)
}, () => changed(), {
  settled: (waves) => hud.showTally(waves),
  paid: (wave) => hud.payTally(wave),
})
const duel = new Duel(new WasmCombatAdapter(), director, {
  timing: tuner.current,
  changed,
  started(view) {
    result.hidden = true
    error.hidden = true
    for (const pet of Object.values(arena.pets)) { pet.angle = 0; pet.alpha = 1; pet.scale.set(1) }
    hud.sync(view)
  },
  present(view, resolution) {
    hud.sync(view)
    arena.pieces.alpha = 1
    arena.replace(view.board.flat())
    updateLabels(view)
    updateCards(resolution.cards)
    root.querySelector('[data-event-log]')!.textContent = director.played.map(({ seq, group, blocking, event }) =>
      `${String(seq).padStart(2, '0')}  ${String(group).padStart(2, '0')}  ${blocking ? '◆' : '·'}  ${event.type}`).join('\n')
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
  if (!canInput) { selection(); pressed = undefined }
  for (const button of cells) button.disabled = !canInput
  for (const [index, button] of buttons.entries()) {
    button.disabled = !canInput || !duel.resolution?.cards[index]?.available
  }
  start.disabled = duel.busy
  replay.disabled = duel.busy || duel.seed === undefined
}

function updateLabels(view: ViewState) {
  for (const [i, gem] of view.board.flat().entries()) {
    cells[i].setAttribute('aria-label', `Hàng ${Math.floor(i / 8) + 1}, cột ${i % 8 + 1}: ${gem ? gems[gem].label : 'trống'}`)
  }
}

function updateCards(current: Card[]) {
  current.forEach((card, index) => {
    const [name, summary, icon] = descriptions[card.id] ?? [card.id, '', '✦']
    const button = buttons[index]
    button.dataset.card = card.id
    const cost = Object.entries(card.cost).filter(([, amount]) => amount > 0)
      .map(([kind, amount]) => `${amount} ${resources[kind as keyof Card['cost']][1]}`).join(' · ')
    // All interpolated labels are from the local presentation dictionary or numeric Rust fields.
    button.innerHTML = '<span class="card-icon" aria-hidden="true"></span><span class="card-info"><strong></strong><small></small><span class="cost"></span></span>'
    button.querySelector('.card-icon')!.textContent = icon
    button.querySelector('strong')!.textContent = name
    button.querySelector('small')!.textContent = summary
    button.querySelector('.cost')!.textContent = [cost, card.cooldown_remaining ? `Hồi ${card.cooldown_remaining} lượt` : ''].filter(Boolean).join(' · ')
  })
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
  if (selected === undefined) selection(cell)
  else if (selected === cell) selection()
  else swap(selected, cell)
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
  else swap(from, to)
})
window.addEventListener('pointercancel', () => { pressed = undefined })
board.addEventListener('click', (event) => {
  const cell = cellAt(event.target)
  if (duel.canInput && event.detail === 0 && cell !== undefined) clickCell(cell)
})

function showError(reason: unknown) {
  error.textContent = reason instanceof Error ? reason.message : String(reason)
  error.hidden = false
}

start.onclick = () => {
  const value = seed.value.trim()
  if (!/^\d{1,20}$/.test(value) || BigInt(value) > 0xffff_ffff_ffff_ffffn) {
    showError(new Error('Seed phải là số nguyên từ 0 đến 18446744073709551615.'))
    return
  }
  void audio.unlock()
  void duel.start(BigInt(value))
}
replay.onclick = () => {
  if (duel.seed === undefined) return
  seed.value = String(duel.seed)
  void audio.unlock()
  void duel.start(duel.seed)
}
mute.onclick = () => {
  audio.setMuted(!audio.muted)
  if (!audio.muted) void audio.unlock()
  mute.setAttribute('aria-pressed', String(audio.muted))
  mute.textContent = audio.muted ? '♪ Đã tắt âm' : '♪ Âm thanh'
}

start.disabled = true
replay.disabled = true
void arena.open(root.querySelector('.canvas')!, () => tuner.settings.pet_idle).then(() => duel.start(42n)).catch(showError)
