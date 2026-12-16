import './style.css'
import './ui/duel.css'
import { studio, type StudioConfig } from './studio-config'
import { Arena } from './scene/arena'
import { CombatAudio } from './scene/audio'
import { CardCutIn } from './ui/card-cutin'
import { AssetManifestResolver } from './assets/manifest-resolver'
import { Cues } from './scene/cues'
import { buildCatalogMatchConfig, getPet, getPetUltimateCard, getPetRageSkill } from './combat/catalog'
import { WasmCombatAdapter } from './combat/adapter'
import { BattleDirector } from './combat/director'
import { playback } from './combat/timing'
import type { EventOf } from './combat/wire'

const origin = import.meta.env.VITE_ADMIN_ORIGIN || (import.meta.env.DEV ? 'http://127.0.0.1:3400' : '')
if (!origin || new URL(origin).origin !== origin) throw Error('VITE_ADMIN_ORIGIN')
const notify = (state: string, detail = '') =>
  parent.postMessage({ type: 'pokiwar-preview', state, detail }, origin)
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
  new CombatAudio(),
  cutIn,
  assets,
)
const director = new BattleDirector(
  (event, group, p, wave) => cues.play(event, group, p, wave),
  () => {},
)
const adapter = new WasmCombatAdapter()
let shown = '',
  busy = false
interface Preview {
  type: 'pokiwar-preview'
  id: string
  action: 'idle' | 'board' | EventOf<'pet_action_started'>['action_kind']
  profile: StudioConfig['profiles'][string]
  timing: StudioConfig['timing']
  board: string
}
async function play({ id, profile, timing, action, board }: Preview) {
  const pet = getPet(id)
  studio.profiles[id] = profile
  studio.timing = timing
  const resetBoard = !shown || studio.board !== board
  studio.board = board
  if (!shown) {
    const resolution = Math.min(2, Math.max(0.6, (root.clientWidth * devicePixelRatio) / 1088))
    await arena.open(root, () => studio.timing.pet_idle, { player: pet, opponent: target }, 'default', resolution)
    arena.app.canvas.style.cssText = 'width:100%;height:100%;object-fit:contain'
  } else if (shown !== id + ':' + board) {
    await arena.setPreviewPet(pet)
  } else await arena.preloadEffects(id)
  shown = id + ':' + board
  root.dataset.pet = id
  root.dataset.target = arena.rigs.opponent.spec.id
  const p = playback(timing, 1)
  if (resetBoard || action === 'board') {
    adapter.setConfig(buildCatalogMatchConfig(id, target.id))
    const start = await adapter.start(42n)
    const opening = start.events.find((item) => item.event.type === 'match_started')?.event
    if (opening?.type !== 'match_started') throw Error('Missing initial board')
    arena.replace(opening.cells)
    if (action !== 'board') return
    const result = await adapter.apply(start.state_json, await adapter.chooseAi(start.state_json))
    await director.play(result.events, p)
    return
  }
  if (action === 'idle') return
  // Isolated presentation rehearsal, without simulating a reward or changing profile state.
  const actor = 'player',
    element = pet.element
  if (action === 'card_cast') {
    const card = getPetUltimateCard(id)
    if (!card) throw Error('Pet không có Ultimate')
    await cues.play(
      { type: 'card_cut_in_triggered', actor, element, slot: 0, card_id: card.id, card_name: card.name },
      [],
      p,
    )
    if (card.effect.type === 'guard_buff') return
  } else if (action === 'rage_skill') {
    const skill = getPetRageSkill(id)
    await cues.play(
      {
        type: 'rage_skill_triggered',
        actor,
        element,
        skill_id: skill.id,
        skill_name: skill.name,
        rage_spent: skill.rage_cost,
      },
      [],
      p,
    )
    if (skill.effect.type === 'guard_buff') return
  }
  await cues.play(
    {
      type: 'pet_action_started',
      actor,
      target: 'opponent',
      element,
      action_kind: action,
      vfx_key: pet.vfx_profile,
    },
    [],
    p,
  )
  await cues.play(
    {
      type: 'damage_impact',
      actor,
      target: 'opponent',
      raw_damage: 0,
      mitigated_damage: 0,
      shield_absorbed: 0,
      hp_damage: 0,
      target_hp_after: target.max_hp,
      target_shield_after: 0,
      element_relation: 'neutral',
      vfx_key: pet.vfx_profile,
      hit_stop_tier: action === 'card_cast' ? 'heavy' : action === 'sword_strike' ? 'light' : 'medium',
      combo_index: 1,
    },
    [],
    p,
  )
}
async function setup() {
  await assets.load()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) arena.app.stop()
    else arena.app.start()
  })
  window.addEventListener('message', async (e) => {
    if (e.source !== parent || e.origin !== origin || e.data?.type !== 'pokiwar-preview' || busy) return
    busy = true
    try {
      await play(e.data)
      notify(
        'done',
        arena.rigs.player.performance
          ? 'Chuyển động gốc'
          : assets.resolvePet(e.data.id).spriteUrl
            ? 'Rig cơ bản'
            : 'Chưa có gói hình ảnh',
      )
    } catch (error) {
      notify('error', String(error))
    } finally {
      cutIn.hide()
      arena.showBoard(true)
      busy = false
    }
  })
  notify('ready')
}
void setup().catch((error) => notify('error', String(error)))
