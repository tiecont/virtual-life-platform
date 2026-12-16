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
