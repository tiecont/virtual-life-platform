import type { BattleEvent, Envelope, EventOf } from './wire'
import type { ChainBeat, Playback } from './timing'

type Clear = EventOf<'match_cleared'>
type Group = Envelope[]
type Cue = (event: BattleEvent, group: readonly BattleEvent[], timing: Playback, wave?: Clear, link?: boolean) => Promise<void>

interface CascadeDisplay {
  connectAttacks?(actor: Clear['actor']): boolean
  settled(waves: readonly Clear[], attacking: boolean, timing: Playback): void | Promise<void>
  paid(wave: Clear): void
}

function playbackGroups(events: readonly Envelope[]): Group[] {
  const groups: Group[] = []
  let pending: Group = []
  for (const [index, entry] of events.entries()) {
    if (entry.seq !== index || entry.group !== groups.length + 1) {
      throw new Error('Luồng diễn hoạt sai thứ tự seq/group')
    }
    pending.push(entry)
    if (entry.blocking) {
      groups.push(pending)
      pending = []
    }
  }
  if (pending.length) throw new Error('Nhóm diễn hoạt thiếu barrier')
  return groups
}

function cascadePlayback(groups: readonly Group[]) {
  const intro: Group[] = [], board: Group[] = [], outro: Group[] = []
  const waves: { clear: Clear; rewards: Group[] }[] = []
  // An automatic cast is already ordered by the reducer, including the
  // resource debit. Never pull its impact into an earlier jewel wave.
  let automaticCast = false
  for (const group of groups) {
    const event = group[0].event
    if (
      event.type === 'rage_skill_triggered' ||
      event.type === 'card_cut_in_triggered' ||
      event.type === 'domain_finisher_unleashed'
    ) {
      automaticCast = true
    }
    if (automaticCast) {
      outro.push(group)
      continue
    }
    const wave = waves.at(-1)
    if (event.type === 'match_cleared') {
      waves.push({ clear: event, rewards: [] })
      board.push(group)
    } else if (!wave) {
      intro.push(group)
    } else if (event.type === 'gems_fell' || event.type === 'gems_spawned' || event.type === 'board_shuffled') {
      board.push(group)
    } else if (event.type === 'energy_orbs_launched' || event.type === 'pet_action_started' || event.type === 'damage_impact') {
      wave.rewards.push(group)
    } else {
      outro.push(group)
    }
  }
  return { intro, board, waves, outro }
}

// On articulated rigs the settled board pays its meter credits in wave
// order, then the Pet performs one continuous phrase. Never cross a handoff,
// a card, a knockout or a change of target. The reducer owns every hit.
function chainBeats({ waves, outro }: ReturnType<typeof cascadePlayback>) {
  const attacks = waves.flatMap(w => w.rewards).filter(g => g[0].event.type !== 'energy_orbs_launched')
  if (!attacks.length) return
  const first = attacks[0][0].event
  if (first.type !== 'pet_action_started') return
  const pairs: { action: EventOf<'pet_action_started'>; groups: Group[] }[] = []
  for (let i = 0; i < attacks.length; i += 2) {
    const action = attacks[i][0].event, impact = attacks[i+1]?.[0].event
    if (action.type !== 'pet_action_started' || impact?.type !== 'damage_impact' ||
        action.actor !== first.actor || action.target !== first.target ||
        impact.actor !== first.actor || impact.target !== first.target ||
        (i + 2 < attacks.length && !impact.target_hp_after)) return
    pairs.push({ action, groups: attacks.slice(i, i+2) })
  }
  const last = attacks.at(-1)![0].event
  const trigger = outro[0]?.[0].event
  if (last.type === 'damage_impact' && last.target_hp_after && trigger?.type === 'rage_skill_triggered'
      && trigger.actor === first.actor) {
    const start = outro.findIndex(g => !['rage_skill_triggered', 'resource_updated', 'status_applied'].includes(g[0].event.type))
    const action = outro[start]?.[0].event, impact = outro[start+1]?.[0].event
    if (action?.type === 'pet_action_started' && action.action_kind === 'rage_skill' &&
        action.actor === first.actor && action.target === first.target && impact?.type === 'damage_impact' &&
        impact.actor === first.actor && impact.target === first.target)
      pairs.push({ action, groups: outro.slice(0, start+2) })
  }
  if (pairs.length < 2) return
  const beats = new Map<Group, ChainBeat>()
  pairs.forEach(({ groups }, index) => {
    const beat = { index, previous: pairs[index-1]?.action.action_kind, next: pairs[index+1]?.action.action_kind }
    for (const group of groups) beats.set(group, beat)
  })
  return beats
}

export class BattleDirector {
  running = false
  played: Envelope[] = []

  constructor(
    private readonly cue: Cue,
    private readonly onRunning: (running: boolean) => void,
    private readonly cascade?: CascadeDisplay,
  ) {}

  async play(events: readonly Envelope[], timing: Playback): Promise<void> {
    if (this.running) throw new Error('Hàng đợi đang phát')
    const sequence = cascadePlayback(playbackGroups(events))
    const { intro, board, waves, outro } = sequence
    const beats = waves.length && this.cascade?.connectAttacks?.(waves[0].clear.actor)
      ? chainBeats(sequence) : undefined
    const timingFor = (g: Group) => beats?.has(g) ? { ...timing, chain: beats.get(g) } : timing
    this.played = []
    this.running = true
    this.onRunning(true)
    try {
      for (const group of intro) await this.playGroup(group, timing)
      for (const group of board) await this.playGroup(group, timing)
      if (waves.length && this.cascade) {
        // One count-in for the whole cascade. Never insert a tally between strikes.
        const attacking = waves.some(({ rewards }) => rewards.some(g => g[0].event.type === 'pet_action_started'))
          || outro.some(g => g[0].event.type === 'rage_skill_triggered')
        await this.cascade.settled(waves.map(({ clear }) => clear), attacking, timing)
      }
      if (beats) {
        for (const { clear, rewards } of waves) {
          for (const group of rewards) {
            if (!beats.has(group)) await this.playGroup(group, timing, clear)
          }
        }
      }
      for (const [i, { clear, rewards }] of waves.entries()) {
        // Consecutive contact actions may share a stance. Do not link across
        // a non-combat wave or another skill, or skip any resource barriers.
        const next = waves[i + 1]?.rewards.flat().find(e => e.event.type === 'pet_action_started')?.event
        for (const group of rewards) {
          if (beats) {
            if (beats.has(group)) await this.playGroup(group, timingFor(group), clear)
            continue
          }
          const impact = group[0].event
          const link = group === rewards.at(-1) && impact.type === 'damage_impact' &&
            impact.target_hp_after > 0 && next?.type === 'pet_action_started' &&
            next.action_kind === 'sword_strike' && next.actor === impact.actor && next.target === impact.target
          await this.playGroup(group, timing, clear, link)
        }
        this.cascade?.paid(clear)
      }
      for (const group of outro) await this.playGroup(group, timingFor(group))
    } finally {
      this.running = false
      this.onRunning(false)
    }
  }

  private async playGroup(group: Group, timing: Playback, wave?: Clear, link = false) {
    this.played.push(...group)
    const cues = group.map(({ event }) => event)
    // Let even a failing group's remaining animations settle before unlocking input.
    const completed = await Promise.allSettled(cues.map(async (event) => this.cue(event, cues, timing, wave, link)))
    const failed = completed.find((result) => result.status === 'rejected')
    if (failed?.status === 'rejected') throw failed.reason
  }
}
