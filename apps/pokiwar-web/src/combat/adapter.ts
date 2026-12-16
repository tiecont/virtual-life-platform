import init, { start_match_json, apply_action_json, choose_ai_action_json } from '../../../../crates/pokiwar-combat-wasm/browser/dist/pokiwar.js'
import type { Action, Resolution } from './wire'

export interface CombatEngineAdapter {
  start(seed: bigint): Promise<Resolution>
  apply(state: string, action: Action): Promise<Resolution>
  chooseAi(state: string): Promise<Action>
}

export class WasmCombatAdapter implements CombatEngineAdapter {
  #ready = init()
  constructor(private configJson?: string) {}

  async ready(): Promise<void> {
    await this.#ready
  }

  setConfig(configJson?: string) {
    this.configJson = configJson
  }

  async start(seed: bigint): Promise<Resolution> {
    await this.#ready
    return JSON.parse(start_match_json(seed, this.configJson)) as Resolution
  }

  async apply(state: string, action: Action): Promise<Resolution> {
    await this.#ready
    return JSON.parse(apply_action_json(state, this.configJson, JSON.stringify(action))) as Resolution
  }

  async chooseAi(state: string): Promise<Action> {
    await this.#ready
    return JSON.parse(choose_ai_action_json(state, this.configJson)) as Action
  }
}
