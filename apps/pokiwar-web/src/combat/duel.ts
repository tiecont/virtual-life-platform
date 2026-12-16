import type { CombatEngineAdapter } from './adapter'
import type { BattleDirector } from './director'
import { wait, type Playback } from './timing'
import type { Action, Resolution, ViewState } from './wire'

interface DuelView {
  timing(): Playback
  changed(): void
  present(view: ViewState, resolution: Resolution): void | Promise<void>
  started(view: ViewState): void
  error(error: unknown): void
}

export class Duel {
  view?: ViewState
  resolution?: Resolution
  seed?: bigint
  busy = false
  readonly playerActions: Action[] = []
  constructor(
    private readonly engine: CombatEngineAdapter,
    private readonly director: BattleDirector,
    private readonly ui: DuelView,
  ) {}

  get canInput(): boolean {
    return !this.busy && !this.director.running && this.view?.phase.type === 'playing' && this.view.active_side === 'player'
  }

  async start(seed: bigint) {
    if (this.busy) return
    await this.#run(async () => {
      const first = await this.engine.start(seed)
      this.seed = seed
      this.playerActions.length = 0
      this.ui.started(JSON.parse(first.state_json) as ViewState)
      await this.#present(first)
    })
  }

  async play(action: Action) {
    if (!this.canInput || !this.resolution) return
    const committedState = this.resolution.state_json
    await this.#run(async () => {
      const resolution = await this.engine.apply(committedState, action)
      const rejected = resolution.events.some((envelope) => envelope.event.type === 'swap_rejected')
      if (action.actor === 'player' && !rejected) {
        this.playerActions.push(action)
      }
      await this.#present(resolution)
    })
  }

  refillSandboxResources(): boolean {
    if (!this.canInput || !this.resolution || !this.view) return false
    const rawState = JSON.parse(this.resolution.state_json) as {
      pets?: Array<{
        mana: number
        rage: number
        elemental_charge: number
        cards?: Array<{ cooldown_remaining: number }>
        stats: { max_mana: number; max_rage: number; max_elemental_charge: number }
      }>
    }
    const playerState = rawState.pets?.[0]
    if (!playerState) return false
    playerState.mana = playerState.stats.max_mana
    playerState.rage = playerState.stats.max_rage
    playerState.elemental_charge = playerState.stats.max_elemental_charge
    for (const slot of playerState.cards ?? []) {
      slot.cooldown_remaining = 0
    }
    const nextStateJson = JSON.stringify(rawState)
    const nextView = JSON.parse(nextStateJson) as ViewState
    const nextResolution: Resolution = {
      ...this.resolution,
      state_json: nextStateJson,
      cards: this.resolution.cards.map((c) => ({ ...c, cooldown_remaining: 0, available: true })),
      rage_skill: this.resolution.rage_skill
        ? { ...this.resolution.rage_skill, available: true }
        : this.resolution.rage_skill,
    }
    this.view = nextView
    this.resolution = nextResolution
    this.ui.present(nextView, nextResolution)
    this.ui.changed()
    return true
  }

  async #run(action: () => Promise<void>) {
    this.busy = true
    this.ui.changed()
    try {
      await action()
      while (this.view?.active_side === 'opponent' && this.view.phase.type === 'playing' && this.resolution) {
        const timing = this.ui.timing()
        await wait(timing.ms(timing.settings.turn.ai_think_delay_ms))
        const state = this.resolution.state_json
        const action = await this.engine.chooseAi(state)
        await this.#present(await this.engine.apply(state, action))
      }
    } catch (error) {
      this.ui.error(error)
    } finally {
      this.busy = false
      this.ui.changed()
    }
  }

  async #present(resolution: Resolution) {
    this.resolution = resolution
    this.view = JSON.parse(resolution.state_json) as ViewState
    try {
      await this.director.play(resolution.events, this.ui.timing())
    } finally {
      // Resolve visual drift even if an individual cue failed.
      await this.ui.present(this.view, resolution)
    }
  }
}
