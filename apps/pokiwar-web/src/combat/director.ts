import type { BattleEvent, Envelope, EventOf } from './wire'
import type { Playback } from './timing'

type Clear = EventOf<'match_cleared'>
type Group = Envelope[]
type Cue = (event: BattleEvent, group: readonly BattleEvent[], timing: Playback, wave?: Clear) => Promise<void>

interface CascadeDisplay {
  settled(waves: readonly Clear[]): void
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
  for (const group of groups) {
    const event = group[0].event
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
    const { intro, board, waves, outro } = cascadePlayback(playbackGroups(events))
    this.played = []
    this.running = true
    this.onRunning(true)
    try {
      for (const group of intro) await this.playGroup(group, timing)
      for (const group of board) await this.playGroup(group, timing)
      if (waves.length) this.cascade?.settled(waves.map(({ clear }) => clear))
      for (const { clear, rewards } of waves) {
        for (const group of rewards) await this.playGroup(group, timing, clear)
        this.cascade?.paid(clear)
      }
      for (const group of outro) await this.playGroup(group, timing)
    } finally {
      this.running = false
      this.onRunning(false)
    }
  }

  private async playGroup(group: Group, timing: Playback, wave?: Clear) {
    this.played.push(...group)
    const cues = group.map(({ event }) => event)
    // Let even a failing group's remaining animations settle before unlocking input.
    const completed = await Promise.allSettled(cues.map(async (event) => this.cue(event, cues, timing, wave)))
    const failed = completed.find((result) => result.status === 'rejected')
    if (failed?.status === 'rejected') throw failed.reason
  }
}
