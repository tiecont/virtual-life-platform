import './style.css'
import './ui/duel.css'
import { usePreviewClock } from './combat/preview-clock'
import { rehearse_json } from '../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar.js'
import { records, studio, type StudioConfig } from './studio-config'
import { Arena } from './scene/arena'
import { W, H } from './scene/paint'
import { CombatAudio } from './scene/audio'
import { CardCutIn } from './ui/card-cutin'
import { AssetManifestResolver } from './assets/manifest-resolver'
import { Cues } from './scene/cues'
import {
  buildCatalogMatchConfig,
  getPet,
  isPetRank,
  isSPlusRank,
  CATALOG_CARDS_BY_ID,
  CATALOG_RAGE_SKILLS_BY_ID,
  type PetRank,
} from './combat/catalog'
import { WasmCombatAdapter } from './combat/adapter'
import { BattleDirector } from './combat/director'
import { playback } from './combat/timing'
import type { EventOf, ViewState, Resolution } from './combat/wire'

const origin = import.meta.env.VITE_ADMIN_ORIGIN || (import.meta.env.DEV ? 'http://127.0.0.1:3400' : '')
if (!origin || new URL(origin).origin !== origin) throw Error('VITE_ADMIN_ORIGIN')
const notify = (state: string, detail = '', data: object = {}) =>
  parent.postMessage({ type: 'pokiwar-preview', state, detail, ...data }, origin)
const clock = usePreviewClock()
const audio = new CombatAudio()
audio.setMuted('effects', true)
const arena = new Arena()
const target = getPet(studio.defaults.opponent)
arena.rigs.opponent.fixedIdleRate = studio.profiles[target.id].idle
const assets = new AssetManifestResolver({
  devManifestUrl: null,
  catalogManifestUrl: null,
  r2PublicBaseUrl: '/api/catalog/media',
})
arena.setAssetResolver(assets)
const root = document.getElementById('app')!
root.innerHTML = '<div class="card-cutin" hidden><div class="cutin-panel"></div></div>'
root.style.cssText =
  'display:block;position:relative;width:100vw;height:100vh;container-type:inline-size;overflow:hidden;background:radial-gradient(ellipse at center,#372538,#151526)'
const cutIn = new CardCutIn(root.querySelector('.card-cutin')!)
const cues = new Cues(
  arena,
  {
    update() {},
    tallyPoint() {
      return undefined
    },
    point() {
      return { x: 544, y: 360 }
    },
    showResource() {
      return true
    },
    async flash() {},
  },
  audio,
  cutIn,
  assets,
)
const director = new BattleDirector(
  (event, group, p, wave) => {
    if (
      [
        'pet_action_started',
        'damage_impact',
        'card_cut_in_triggered',
        'rage_skill_triggered',
        'match_cleared',
      ].includes(event.type)
    )
      notify('event', event.type)
    return cues.play(event, group, p, wave)
  },
  () => {},
)
const adapter = new WasmCombatAdapter()
let shown = '',
  busy = false
interface Preview {
  type: 'pokiwar-preview'
  id: string
  opponent?: string
  action: 'idle' | 'board' | EventOf<'pet_action_started'>['action_kind']
  rankFeelPreview?: PetRank | null
  profile: StudioConfig['profiles'][string]
  timing: StudioConfig['timing']
  board: string
  catalog: StudioConfig['catalog']
  frames: StudioConfig['frames']
  seed: number
}
type Action = Exclude<Preview['action'], 'idle' | 'board'>
let primed = false
let queued: Preview | undefined
function warmOtherPets() {
  if (primed) return
  primed = true
  // Keep prefetch bounded to the nearest released Pet entries.
  const remaining = (records ?? [])
    .filter(
      (r) =>
        r.asset_type === 'pet' &&
        r.asset_key !== target.id &&
        r.asset_key !== root.dataset.pet &&
        studio.profiles[r.asset_key],
    )
    .slice(0, 6)
  const next = async () => {
    if (busy || document.hidden) {
      window.setTimeout(next, 500)
      return
    }
    const record = remaining.shift()
    if (!record) return
    try {
      await arena.warmPet(record.asset_key)
    } catch {
      /* foreground load reports failures */
    }
    window.setTimeout(next, 150)
  }
  window.setTimeout(next, 200)
}
function rigInfo() {
  const data = arena.rigs.player.performance?.data
  return data
    ? {
        joints: data.pieces.map((part) => part.name),
        fps: data.fps,
        clips: Object.fromEntries(
          Object.entries(data.clips).map(([name, clip]) => [
            name,
            {
              frames: clip.frames.length,
              wind: clip.wind,
              release: clip.release,
              contact: clip.contact,
              kind: clip.kind,
            },
          ]),
        ),
      }
    : null
}
function reset() {
  arena.rigs.player.performance?.select('idle')
  arena.resetPose('player')
  arena.resetPose('opponent')
  arena.showBoard(true)
}
function simulate(config: string, action: Action, seed: number) {
  // No legal match of the requested color on this board? Search the next
  // deterministic opening and report the actual seed to the operator.
  for (let i = 0; i < 16; i++) {
    try {
      return {
        ...(JSON.parse(rehearse_json(BigInt(seed + i), config, action)) as {
          before: ViewState
          result: Resolution
        }),
        seed: seed + i,
      }
    } catch (error) {
      if (!String(error).includes('No matching move')) throw error
    }
  }
  throw Error('Không có nước đi phù hợp. Hãy đổi seed.')
}
async function play({ id, opponent, profile, timing, action, rankFeelPreview, board, catalog, frames, seed }: Preview) {
  const pet = getPet(id)
  const activeTarget = opponent ? getPet(opponent) : target
  const previewRank: PetRank | null = rankFeelPreview && isPetRank(rankFeelPreview) ? rankFeelPreview : null
  cues.setRankFeelPreview(previewRank)
  studio.profiles[id] = profile
  studio.timing = timing
  studio.frames = frames
  const resetBoard = !shown || studio.board !== board
  studio.board = board
  const opponentChanged = shown !== '' && arena.rigs.opponent.spec.id !== activeTarget.id
  if (!shown) {
    // Match the backing buffer to the displayed (object-fit: contain) area,
    // including when the operator expands the preview after opening it.
    const scale = () => Math.min(2, Math.max(0.55, devicePixelRatio * Math.min(root.clientWidth / W, root.clientHeight / H)))
    await arena.open(root, () => studio.timing.pet_idle, { player: pet, opponent: activeTarget }, 'default', scale())
    const fit = () => {
      const next = scale()
      if (arena.app.renderer.resolution !== next) arena.app.renderer.resize(W, H, next)
      arena.app.canvas.style.cssText = 'width:100%;height:100%;object-fit:contain'
    }
    fit()
    new ResizeObserver(fit).observe(root)
  } else if (opponentChanged || arena.rigs.opponent.state === 'faint' || arena.rigs.player.state === 'faint') {
    await arena.setPets(pet, activeTarget)
    arena.rigs.opponent.fixedIdleRate = studio.profiles[activeTarget.id]?.idle ?? 1
  } else if (shown !== id + ':' + activeTarget.id + ':' + board) {
    await arena.setPreviewPet(pet, resetBoard)
  } else await arena.preloadEffects(id)
  arena.rigs.player.spec.effectiveRank = previewRank ?? pet.rank
  shown = id + ':' + activeTarget.id + ':' + board
  root.dataset.pet = id
  root.dataset.target = arena.rigs.opponent.spec.id
  reset()
  if (action === 'idle' && !resetBoard && !opponentChanged) return
  let config = buildCatalogMatchConfig(id, activeTarget.id, catalog)
  // Non-destructive Rank Feel preview: allow previewing S..Ancient Ultimate VFX on Sub-S Pets in Studio only!
  if (action === 'card_cast' && previewRank && isSPlusRank(previewRank)) {
    const parsed = JSON.parse(config) as { side_ultimate_cards?: [Record<string, unknown> | null, Record<string, unknown> | null] }
    if (!parsed.side_ultimate_cards?.[0]) {
      const previewCard = {
        id: 'studio_rank_preview_ult',
        owner_pet_id: id,
        name: `${pet.name} · Preview ${previewRank.toUpperCase()}`,
        cost: { mana: 40, rage: 0, elemental_charge: 0 },
        cooldown: 3,
        ends_turn: true,
        effect: {
          type: 'power_strike',
          base: 185,
          self_status: null,
          target_status: null,
        },
        atk_scale_pm: 1650,
      }
      parsed.side_ultimate_cards = [previewCard, parsed.side_ultimate_cards?.[1] ?? null]
      config = JSON.stringify(parsed)
    }
  }
  let before: ViewState
  let result: Resolution
  if (action === 'idle' || action === 'board') {
    adapter.setConfig(config)
    const opening = await adapter.start(BigInt(seed))
    before = JSON.parse(opening.state_json)
    if (action === 'idle') {
      arena.replace(before.board.flat())
      return
    }
    result = await adapter.apply(opening.state_json, await adapter.chooseAi(opening.state_json))
  } else {
    // Rehearsal already returns the opening state for the actual seed.
    await adapter.ready()
    const run = simulate(config, action, seed)
    before = run.before
    result = run.result
    seed = run.seed
  }
  for (const card of catalog.cards_file.cards) CATALOG_CARDS_BY_ID.set(card.id, card)
  for (const skill of catalog.skills_file.rage_skills) CATALOG_RAGE_SKILLS_BY_ID.set(skill.id, skill)
  arena.replace(before.board.flat())
  const after: ViewState = JSON.parse(result.state_json)
  const events = result.events.map((e) => e.event)
  const stats = {
    seed,
    hash: result.state_hash,
    changes: before.board.flat().filter((cell, i) => cell !== after.board.flat()[i]).length,
    transforms: events.reduce((n, e) => n + (e.type === 'board_gems_transformed' ? e.changes.length : 0), 0),
    sides: before.pets.map((pet, i) =>
      Object.fromEntries(
        (['hp', 'mana', 'rage', 'shield', 'elemental_charge'] as const).map((k) => [k, after.pets[i][k] - pet[k]]),
      ),
    ),
    statuses: events.flatMap((e) => (e.type === 'status_applied' ? [e.kind] : [])),
  }
  let count = 0
  const start = performance.now()
  const motion = arena.rigs.player.performance
  let lastReport = -Infinity
  let lastFrame = -1
  const tick = () => {
    count++
    if (!motion || (motion.activeCue !== action && motion.activeCue !== 'guard_buff')) return
    const now = performance.now()
    if (motion.activeFrame !== lastFrame && (clock.paused || now - lastReport >= 80)) {
      lastReport = now
      lastFrame = motion.activeFrame
      notify('frame', '', { id, frame: lastFrame })
    }
  }
  arena.app.ticker.add(tick)
  try {
    await director.play(result.events, playback(timing, 1))
  } finally {
    arena.app.ticker.remove(tick)
  }
  arena.replace(after.board.flat())
  return { ...stats, fps: Math.round((count * 1000) / Math.max(1, performance.now() - start)) }
}
async function run(data: Preview) {
  if (busy) {
    queued = data
    return
  }
  busy = true
  try {
    const result = await play(data)
    notify(
      'done',
      arena.rigs.player.performance
        ? 'Chuyển động gốc'
        : assets.resolvePet(data.id).spriteUrl
          ? 'Rig cơ bản'
          : 'Chưa có gói hình ảnh',
      { id: data.id, action: data.action, rig: rigInfo(), result },
    )
    warmOtherPets()
  } catch (e) {
    notify('error', String(e), { id: data.id })
  } finally {
    cutIn.hide()
    if (arena.app.canvas) arena.showBoard(true)
    busy = false
    if (queued) {
      const next = queued
      queued = undefined
      void run(next)
    }
  }
}
async function setup() {
  await assets.load()
  document.addEventListener('visibilitychange', () => {
    if (!shown) return
    if (document.hidden) arena.app.stop()
    else arena.app.start()
  })
  window.addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== origin) return
    const data = e.data
    if (data?.type === 'pokiwar-preview') void run(data)
    if (data?.type !== 'pokiwar-transport') return
    clock.now()
    if (typeof data.rate === 'number') clock.rate = Math.max(0.25, Math.min(2, data.rate))
    if (typeof data.pause === 'boolean') clock.paused = data.pause
    if (data.step) clock.step(1000 / (arena.rigs.player.performance?.data.fps ?? 60))
    if (typeof data.muted === 'boolean') {
      audio.setMuted('effects', data.muted)
      if (!data.muted) void audio.unlock()
    }
    if (data.warm && studio.profiles[data.warm]) void arena.warmPet(data.warm).catch(() => {})
    if (shown && data.id === root.dataset.pet && Number.isFinite(data.idle) && data.idle > 0)
      studio.profiles[data.id].idle = data.idle
    if (!busy && shown && data.id === root.dataset.pet) {
      const rig = arena.rigs.player.performance
      if (data.rest) reset()
      if (rig && data.cue && rig.data.clips[data.cue as Action] && Number.isFinite(data.frame)) {
        rig.adjustments = data.joints
        rig.select(data.cue)
        rig.scrub(data.frame)
        arena.rigs.player.trackFlightShadow()
      }
    }
  })
  notify('ready')
}
void setup().catch((e) => notify('error', String(e)))
