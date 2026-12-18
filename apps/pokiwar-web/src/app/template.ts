import {
  CATALOG_PETS,
  CATALOG_PETS_BY_ID,
  ELEMENT_LABELS,
  PET_RANKS,
  RANK_PROFILES,
  getDefaultRivalPetId,
  getDefaultStarterPetId,
} from '../combat/catalog'
import { gems } from '../scene/constants'
import { icon, type IconName } from '../ui/icons'
import { escapeHtml } from '../ui/dom'
import type { AppState } from './state'

export interface AppDomRefs {
  root: HTMLElement
  appShell: HTMLElement
  authMount: HTMLElement
  hubMount: HTMLElement
  hubHeaderMount: HTMLElement
  hubFooterMount: HTMLElement
  hubNoticeEl: HTMLElement
  hubPanelMount: HTMLElement
  fullscreenToggleBtn: HTMLButtonElement
  battleMount: HTMLElement
  battleBadge: HTMLElement
  battleBanner: HTMLElement
  teamStrip: HTMLElement
  pvpTimerEl: HTMLElement
  pvpForfeitBtn: HTMLButtonElement
  worldBossCashoutBtn: HTMLButtonElement
  backHubBtn: HTMLButtonElement
  resultHubBtn: HTMLButtonElement
  resultWatchReplayBtn: HTMLButtonElement
  resultCopyReplayBtn: HTMLButtonElement
  resultRetryBtn: HTMLButtonElement
  resultNextStageBtn: HTMLButtonElement
  elementMatchupEl: HTMLElement
  battleSpeedCycleBtn: HTMLButtonElement
  battleAutoBtn: HTMLButtonElement
  battleLogToggleBtn: HTMLButtonElement
  battleFormulaBtn: HTMLButtonElement
  battleLogDrawer: HTMLElement
  battleFormulaModal: HTMLElement
  battleSettingsBtn: HTMLButtonElement
  settingsHost: HTMLElement
  modalHost: HTMLElement
  sandboxBar: HTMLElement
  replayBar: HTMLElement
  replayProgressEl: HTMLElement
  replayToggleBtn: HTMLButtonElement
  replayStepBtn: HTMLButtonElement
  replaySpeedBtn: HTMLButtonElement
  replayCopyBtn: HTMLButtonElement
  replayExitBtn: HTMLButtonElement
  sandboxPlayerSelect: HTMLSelectElement
  sandboxOpponentSelect: HTMLSelectElement
  swapSidesBtn: HTMLButtonElement
  refillResourcesBtn: HTMLButtonElement
  devDrawer: HTMLElement
  tunerRoot: HTMLElement
  openSandboxBtn: HTMLButtonElement
  board: HTMLElement
  cells: HTMLButtonElement[]
  cards: HTMLElement
  result: HTMLElement
  error: HTMLElement
  seed: HTMLInputElement
  seedToolsForm: HTMLFormElement
  start: HTMLButtonElement
  replay: HTMLButtonElement
  canvasMount: HTMLElement
  turnEl: HTMLElement
  eventLogEl: HTMLElement
  cutInRoot: HTMLElement
  shaderToggle: HTMLInputElement
}

export function renderPetOptions(selectedId: string): string {
  return PET_RANKS.map((rank) => {
    const matching = CATALOG_PETS.filter((pet) => pet.rank === rank)
    if (matching.length === 0) return ''
    const options = matching
      .map((pet) => {
        const selected = pet.id === selectedId ? ' selected' : ''
        return `<option value="${escapeHtml(pet.id)}"${selected}>${escapeHtml(pet.name)} (${escapeHtml(ELEMENT_LABELS[pet.element])} · Dạng ${pet.form})</option>`
      })
      .join('')
    return `<optgroup label="${escapeHtml(RANK_PROFILES[rank].labelVi)}">${options}</optgroup>`
  })
    .filter(Boolean)
    .join('')
}

export function populateSandboxSelectors(refs: AppDomRefs, state: AppState): void {
  if (!CATALOG_PETS_BY_ID.has(state.sandboxPlayerPetId)) {
    state.sandboxPlayerPetId = getDefaultStarterPetId()
  }
  if (!CATALOG_PETS_BY_ID.has(state.sandboxOpponentPetId)) {
    state.sandboxOpponentPetId = getDefaultRivalPetId(state.sandboxPlayerPetId)
  }
  refs.sandboxPlayerSelect.innerHTML = renderPetOptions(state.sandboxPlayerPetId)
  refs.sandboxOpponentSelect.innerHTML = renderPetOptions(state.sandboxOpponentPetId)
  refs.openSandboxBtn.textContent = `Mở Sandbox Đấu Tự Do (${CATALOG_PETS.length} Pet)`
}

export function mountAppTemplate(root: HTMLElement, state: AppState): AppDomRefs {
  root.innerHTML = `
  <div class="app-shell">
    <section class="auth-mount" data-screen="auth"></section>

    <section class="hub-mount" data-screen="hub" hidden>
      <div class="hub-shell-header"></div>
      <p class="pve-notice" data-hub-notice hidden></p>
      <div class="hub-content-grid">
        <div class="hub-panel-body"></div>
      </div>
      <div class="hub-shell-footer"></div>
    </section>

    <section class="battle-mount" data-screen="battle" hidden>
      <header class="battle-topbar">
        <div class="battle-topbar-left">
          <button type="button" data-back-hub="true">← Về Sảnh</button>
          <span class="pve-badge" data-battle-badge>PvE</span>
          <span class="matchup-pill" data-element-matchup hidden></span>
          <button type="button" class="btn-ghost" data-battle-formula-btn="true">18 Hệ Số</button>
          <button type="button" class="btn-ghost" data-battle-log-toggle="true">Nhật Ký</button>
        </div>
        <div class="battle-topbar-right">
          <span class="pvp-timer" data-pvp-timer hidden>30s</span>
          <button type="button" class="btn-primary" data-world-boss-cashout="true" data-testid="world-boss-cashout-btn" hidden>Chốt Sát Thương Raid</button>
          <button type="button" class="btn-danger" data-pvp-forfeit hidden>Đầu hàng</button>
          <button type="button" class="btn-ghost" data-battle-auto="true" aria-pressed="false">Tự Đánh: Tắt</button>
          <button type="button" class="btn-ghost battle-speed-pill" data-battle-speed-cycle="true">Tốc độ: 1.0x</button>
          <button type="button" class="btn-ghost" data-open-settings="true" data-battle-settings="true">Cài Đặt</button>
        </div>
      </header>
      <p class="pve-notice" data-battle-banner hidden></p>
      <div class="team-roster-strip" data-team-strip hidden></div>
      <section class="sandbox-roster-bar" data-sandbox-bar hidden>
        <label>Pet trái <select data-select-pet="player">${renderPetOptions(state.sandboxPlayerPetId)}</select></label>
        <label>Pet phải <select data-select-pet="opponent">${renderPetOptions(state.sandboxOpponentPetId)}</select></label>
        <button type="button" data-swap-sides="true">Đổi bên (Trái ↔ Phải)</button>
        <button type="button" class="sandbox-btn-accent" data-refill-resources="true" hidden>Nạp đầy Nộ/Mana</button>
      </section>
      <section class="replay-bar" data-replay-bar hidden>
        <span class="replay-meta" data-replay-progress>Hiệp 1/1 · Bước 0/0</span>
        <div class="replay-controls">
          <button type="button" data-replay-toggle="true">Tạm dừng</button>
          <button type="button" data-replay-step="true">Bước tiếp</button>
          <button type="button" data-replay-speed="true">Tốc độ: 1x</button>
          <button type="button" data-replay-copy="true">Sao chép link</button>
          <button type="button" data-replay-exit="true">Về Sảnh</button>
        </div>
      </section>
      <div class="battle-stage-wrap">
        <div class="stage">
          <h1>Đấu trường Ngũ Hành</h1>
          <div class="canvas" aria-hidden="true"></div>
          <div class="pet player" data-pet="player"></div>
          <div class="pet opponent" data-pet="opponent"></div>
          <div class="battle-round-crest"><small>HIỆP</small><strong data-round>1</strong></div>
          <p class="battle-turn-ribbon" data-turn aria-live="polite">Đang chuẩn bị trận đấu...</p>
          <div class="gem-guide" aria-label="Loại ngọc">${Object.entries(gems)
            .map(
              ([kind, gem]) =>
                `<span style="color:#${gem.tone.toString(16)}">${icon(kind as IconName)} ${gem.label}</span>`,
            )
            .join('')}</div>
          <aside class="wave-tally" aria-label="Ngọc chờ xử lý" hidden>
            <strong>Ngọc chờ xử lý</strong><div data-tally-rows></div>
          </aside>
          <div class="board-hit" role="group" aria-label="Bàn cờ 8 x 8"></div>
          <div class="cards" aria-label="Kỹ năng Nộ và Thẻ bài Ultimate"></div>
          <div class="pk-battle-footplate is-player" data-footplate="player"></div>
          <div class="pk-battle-footplate is-opponent" data-footplate="opponent"></div>
          <div class="pk-qte-combo" data-qte-combo hidden></div>
          <div class="result" hidden>
            <strong></strong>
            <small></small>
            <div class="result-actions">
              <button type="button" data-result-retry="true" hidden>Đấu Lại</button>
              <button type="button" class="btn-primary" data-result-next-stage="true" hidden>Ải Tiếp Theo →</button>
              <button type="button" data-result-watch-replay="true" hidden>Xem Replay</button>
              <button type="button" data-result-copy-replay="true" hidden>Sao chép link</button>
              <button type="button" class="btn-primary" data-result-hub="true">Quay về Sảnh</button>
            </div>
          </div>
          <div class="card-cutin" hidden>
            <div class="cutin-backdrop"></div>
            <div class="cutin-panel" role="status"></div>
          </div>
        </div>
      </div>
      <aside class="battle-log-drawer" data-battle-log-drawer hidden></aside>
      <div class="battle-formula-modal" data-battle-formula-modal hidden></div>
      <p class="error" role="alert" hidden></p>
    </section>

    <aside class="dev-drawer" ${state.devToolsOpen ? '' : 'hidden'}>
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
    <div class="settings-modal-host" data-settings-host hidden></div>
    <div class="commercial-modal-host" data-commercial-modal-host hidden></div>
    <button type="button" class="pk-fullscreen-btn" data-toggle-fullscreen="true">Toàn màn hình</button>
  </div>
`

  const board = root.querySelector<HTMLElement>('.board-hit')!
  const cells = Array.from({ length: 64 }, (_, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.cell = String(index)
    button.disabled = true
    button.setAttribute('aria-pressed', 'false')
    return button
  })
  board.append(...cells)

  return {
    root,
    appShell: root.querySelector<HTMLElement>('.app-shell')!,
    authMount: root.querySelector<HTMLElement>('.auth-mount')!,
    hubMount: root.querySelector<HTMLElement>('.hub-mount')!,
    hubHeaderMount: root.querySelector<HTMLElement>('.hub-shell-header')!,
    hubFooterMount: root.querySelector<HTMLElement>('.hub-shell-footer')!,
    hubNoticeEl: root.querySelector<HTMLElement>('[data-hub-notice]')!,
    hubPanelMount: root.querySelector<HTMLElement>('.hub-panel-body')!,
    fullscreenToggleBtn: root.querySelector<HTMLButtonElement>('[data-toggle-fullscreen="true"]')!,
    battleMount: root.querySelector<HTMLElement>('.battle-mount')!,
    battleBadge: root.querySelector<HTMLElement>('[data-battle-badge]')!,
    battleBanner: root.querySelector<HTMLElement>('[data-battle-banner]')!,
    teamStrip: root.querySelector<HTMLElement>('[data-team-strip]')!,
    pvpTimerEl: root.querySelector<HTMLElement>('[data-pvp-timer]')!,
    pvpForfeitBtn: root.querySelector<HTMLButtonElement>('[data-pvp-forfeit]')!,
    worldBossCashoutBtn: root.querySelector<HTMLButtonElement>('[data-world-boss-cashout]')!,
    backHubBtn: root.querySelector<HTMLButtonElement>('[data-back-hub]')!,
    resultHubBtn: root.querySelector<HTMLButtonElement>('[data-result-hub]')!,
    resultWatchReplayBtn: root.querySelector<HTMLButtonElement>('[data-result-watch-replay]')!,
    resultCopyReplayBtn: root.querySelector<HTMLButtonElement>('[data-result-copy-replay]')!,
    resultRetryBtn: root.querySelector<HTMLButtonElement>('[data-result-retry]')!,
    resultNextStageBtn: root.querySelector<HTMLButtonElement>('[data-result-next-stage]')!,
    elementMatchupEl: root.querySelector<HTMLElement>('[data-element-matchup]')!,
    battleSpeedCycleBtn: root.querySelector<HTMLButtonElement>('[data-battle-speed-cycle]')!,
    battleAutoBtn: root.querySelector<HTMLButtonElement>('[data-battle-auto]')!,
    battleLogToggleBtn: root.querySelector<HTMLButtonElement>('[data-battle-log-toggle]')!,
    battleFormulaBtn: root.querySelector<HTMLButtonElement>('[data-battle-formula-btn]')!,
    battleLogDrawer: root.querySelector<HTMLElement>('[data-battle-log-drawer]')!,
    battleFormulaModal: root.querySelector<HTMLElement>('[data-battle-formula-modal]')!,
    battleSettingsBtn: root.querySelector<HTMLButtonElement>('[data-battle-settings]')!,
    settingsHost: root.querySelector<HTMLElement>('[data-settings-host]')!,
    modalHost: root.querySelector<HTMLElement>('[data-commercial-modal-host]')!,
    sandboxBar: root.querySelector<HTMLElement>('[data-sandbox-bar]')!,
    replayBar: root.querySelector<HTMLElement>('[data-replay-bar]')!,
    replayProgressEl: root.querySelector<HTMLElement>('[data-replay-progress]')!,
    replayToggleBtn: root.querySelector<HTMLButtonElement>('[data-replay-toggle]')!,
    replayStepBtn: root.querySelector<HTMLButtonElement>('[data-replay-step]')!,
    replaySpeedBtn: root.querySelector<HTMLButtonElement>('[data-replay-speed]')!,
    replayCopyBtn: root.querySelector<HTMLButtonElement>('[data-replay-copy]')!,
    replayExitBtn: root.querySelector<HTMLButtonElement>('[data-replay-exit]')!,
    sandboxPlayerSelect: root.querySelector<HTMLSelectElement>('[data-select-pet="player"]')!,
    sandboxOpponentSelect: root.querySelector<HTMLSelectElement>('[data-select-pet="opponent"]')!,
    swapSidesBtn: root.querySelector<HTMLButtonElement>('[data-swap-sides]')!,
    refillResourcesBtn: root.querySelector<HTMLButtonElement>('[data-refill-resources]')!,
    devDrawer: root.querySelector<HTMLElement>('.dev-drawer')!,
    tunerRoot: root.querySelector<HTMLElement>('.tuner')!,
    openSandboxBtn: root.querySelector<HTMLButtonElement>('[data-open-sandbox]')!,
    board,
    cells,
    cards: root.querySelector<HTMLElement>('.cards')!,
    result: root.querySelector<HTMLElement>('.result')!,
    error: root.querySelector<HTMLElement>('.error')!,
    seed: root.querySelector<HTMLInputElement>('#seed')!,
    seedToolsForm: root.querySelector<HTMLFormElement>('.seed-tools')!,
    start: root.querySelector<HTMLButtonElement>('[data-start]')!,
    replay: root.querySelector<HTMLButtonElement>('[data-replay]')!,
    canvasMount: root.querySelector<HTMLElement>('.canvas')!,
    turnEl: root.querySelector<HTMLElement>('[data-turn]')!,
    eventLogEl: root.querySelector<HTMLElement>('[data-event-log]')!,
    cutInRoot: root.querySelector<HTMLElement>('.card-cutin')!,
    shaderToggle: root.querySelector<HTMLInputElement>('[data-shader-vfx]')!,
  }
}
