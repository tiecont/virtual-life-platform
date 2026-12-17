import type {
  Action,
  BattleEvent,
  Card,
  Element,
  Envelope,
  PassiveView,
  RageSkillView,
  Resolution,
  Side,
  ViewState,
} from '../combat/wire'

export type PvpMode = '1v1' | '3v3' | '5v5'

export type TeamEndReason =
  | 'team_knockout'
  | 'turn_limit'
  | 'forfeit'
  | 'disconnect_timeout'
  | 'afk_timeout'

export interface TeamPetSummary {
  pet_id: string
  name: string
  element: Element
  level: number
  hp: number
  max_hp: number
  alive: boolean
}

export interface PetSwitchNotice {
  side: Side
  defeated_pet_id: string
  next_pet_id: string
  next_index: number
  round_number: number
}

export interface ClientActionViews {
  cards: Card[]
  rage_skill: RageSkillView | null
  passives: [PassiveView | null, PassiveView | null]
}

export interface TeamBattleView {
  mode: PvpMode
  round_number: number
  total_turns: number
  active_indices: [number, number]
  rosters: [TeamPetSummary[], TeamPetSummary[]]
  state: ViewState
  state_hash: string
  action_views: ClientActionViews
  finished: { winner: Side | null; reason: TeamEndReason } | null
}

export function flipSide(side: Side): Side {
  return side === 'player' ? 'opponent' : 'player'
}

export function mapSide(side: Side, yourSide: Side): Side {
  return yourSide === 'player' ? side : flipSide(side)
}

export function mapNullableSide(side: Side | null, yourSide: Side): Side | null {
  return side === null ? null : mapSide(side, yourSide)
}

export function toServerAction(localAction: Action, yourSide: Side): Action {
  return { ...localAction, actor: yourSide }
}

export function toLocalEvent(event: BattleEvent, yourSide: Side): BattleEvent {
  if (yourSide === 'player') return event
  switch (event.type) {
    case 'match_started':
      return { ...event, first_actor: flipSide(event.first_actor) }
    case 'turn_started':
      return { ...event, side: flipSide(event.side) }
    case 'gems_swapped':
    case 'swap_rejected':
    case 'match_cleared':
    case 'energy_orbs_launched':
    case 'card_cut_in_triggered':
    case 'rage_skill_triggered':
    case 'board_gems_transformed':
    case 'board_pattern_resolved':
    case 'domain_rule_activated':
    case 'domain_rule_progressed':
      return { ...event, actor: flipSide(event.actor) }
    case 'resource_updated':
    case 'extra_turn_granted':
    case 'pet_fainted':
      return { ...event, side: flipSide(event.side) }
    case 'passive_triggered':
      return { ...event, owner: flipSide(event.owner) }
    case 'resource_drained':
    case 'pet_action_started':
    case 'damage_impact':
    case 'domain_finisher_unleashed':
      return { ...event, actor: flipSide(event.actor), target: flipSide(event.target) }
    case 'status_applied':
    case 'status_ticked':
    case 'status_expired':
      return { ...event, target: flipSide(event.target) }
    case 'turn_ended':
      return { ...event, side: flipSide(event.side), next_side: flipSide(event.next_side) }
    case 'match_ended':
      return { ...event, winner: mapNullableSide(event.winner, yourSide) }
    case 'gems_fell':
    case 'gems_spawned':
    case 'board_shuffled':
      return event
  }
}

export function toLocalEvents(events: readonly Envelope[], yourSide: Side): Envelope[] {
  if (yourSide === 'player') return [...events]
  return events.map((env) => ({
    ...env,
    event: toLocalEvent(env.event, yourSide),
  }))
}

export function toLocalViewState(state: ViewState, yourSide: Side): ViewState {
  if (yourSide === 'player') return state
  return {
    ...state,
    pets: [state.pets[1], state.pets[0]],
    active_side: flipSide(state.active_side),
    phase:
      state.phase.type === 'ended'
        ? {
            ...state.phase,
            winner: mapNullableSide(state.phase.winner, yourSide),
          }
        : state.phase,
  }
}

export function toLocalTeamBattle(battle: TeamBattleView, yourSide: Side): TeamBattleView {
  if (yourSide === 'player') return battle
  return {
    ...battle,
    active_indices: [battle.active_indices[1], battle.active_indices[0]],
    rosters: [battle.rosters[1], battle.rosters[0]],
    state: toLocalViewState(battle.state, yourSide),
    action_views: {
      ...battle.action_views,
      passives: [battle.action_views.passives[1], battle.action_views.passives[0]],
    },
    finished: battle.finished
      ? {
          ...battle.finished,
          winner: mapNullableSide(battle.finished.winner, yourSide),
        }
      : null,
  }
}

export function toLocalSwitches(
  switches: readonly PetSwitchNotice[],
  yourSide: Side,
): PetSwitchNotice[] {
  if (yourSide === 'player') return [...switches]
  return switches.map((sw) => ({ ...sw, side: flipSide(sw.side) }))
}

export function toLocalResolution(
  battle: TeamBattleView,
  events: readonly Envelope[],
  yourSide: Side,
): { view: ViewState; resolution: Resolution; localBattle: TeamBattleView } {
  const localBattle = toLocalTeamBattle(battle, yourSide)
  const localEvents = toLocalEvents(events, yourSide)
  const resolution: Resolution = {
    state_json: JSON.stringify(localBattle.state),
    state_hash: localBattle.state_hash,
    events: localEvents,
    cards: localBattle.action_views.cards,
    rage_skill: localBattle.action_views.rage_skill,
    passives: localBattle.action_views.passives,
  }
  return {
    view: localBattle.state,
    resolution,
    localBattle,
  }
}
