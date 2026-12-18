/* tslint:disable */
/* eslint-disable */

export function apply_action_json(state_json: string, config_json: string | null | undefined, action_json: string): string;

export function choose_ai_action_json(state_json: string, config_json?: string | null): string;

export function preview_board_impact_json(state_json: string, impact_json: string, actor_side: string): string;

export function progression_build_pve_match_json(catalog_json: string, profile_json: string, stage_id: string, player_pet_id: string): string;

export function progression_claim_quest_json(catalog_json: string, profile_json: string, quest_id: string, now_epoch_secs: number): string;

export function progression_commercial_mutate_json(catalog_json: string, profile_json: string, action_json: string, seed: bigint, now_epoch_secs: number): string;

export function progression_commercial_query_json(catalog_json: string, profile_json: string, query_json: string, now_epoch_secs: number): string;

export function progression_craft_card_json(catalog_json: string, profile_json: string, card_id: string): string;

export function progression_equip_card_json(catalog_json: string, profile_json: string, pet_id: string, card_id: string): string;

export function progression_evolve_pet_json(catalog_json: string, profile_json: string, pet_id: string): string;

export function progression_level_up_json(catalog_json: string, profile_json: string, pet_id: string): string;

export function progression_list_quests_json(catalog_json: string, profile_json: string, now_epoch_secs: number): string;

export function progression_merge_blueprints_json(catalog_json: string, blueprints_json: string, disabled_ids_json: string): string;

export function progression_new_starter_json(catalog_json: string, starter_pet_id: string): string;

export function progression_open_orb_json(catalog_json: string, profile_json: string, orb_tier: number, seed: bigint): string;

export function progression_record_victory_json(catalog_json: string, profile_json: string, stage_id: string, victor_pet_id: string): string;

export function progression_unequip_card_json(profile_json: string, pet_id: string): string;

export function progression_update_squads_json(profile_json: string, squads_json: string): string;

export function progression_upgrade_card_json(catalog_json: string, profile_json: string, card_id: string): string;

/**
 * Rehearse a legal move on a fresh, disposable match. No progression or
 * network action is exposed, and automatic rage remains enabled.
 */
export function rehearse_json(seed: bigint, config_json: string, cue: string): string;

export function start_match_json(seed: bigint, config_json?: string | null): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly apply_action_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly choose_ai_action_json: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly preview_board_impact_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly progression_build_pve_match_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly progression_claim_quest_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly progression_commercial_mutate_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: bigint, i: number) => void;
    readonly progression_commercial_query_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly progression_craft_card_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly progression_equip_card_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly progression_evolve_pet_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly progression_level_up_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly progression_list_quests_json: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly progression_merge_blueprints_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly progression_new_starter_json: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly progression_open_orb_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: bigint) => void;
    readonly progression_record_victory_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly progression_unequip_card_json: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly progression_update_squads_json: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly progression_upgrade_card_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly rehearse_json: (a: number, b: bigint, c: number, d: number, e: number, f: number) => void;
    readonly start_match_json: (a: number, b: bigint, c: number, d: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export4: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
