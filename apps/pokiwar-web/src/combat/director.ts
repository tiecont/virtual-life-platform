import type { BattleEvent, Envelope } from './wire'
import type { Playback } from './timing'

type Cue = (event: BattleEvent, group: readonly BattleEvent[], timing: Playback) => Promise<void>

function playbackGroups(events: readonly Envelope[]): BattleEvent[][] {
  const groups: BattleEvent[][] = []
  let pending: BattleEvent[] = []
  for (const [index, entry] of events.entries()) {
    if (entry.seq !== index || entry.group !== groups.length + 1) {
      throw new Error('Luồng diễn hoạt sai thứ tự seq/group')
    }
    pending.push(entry.event)
    if (entry.blocking) {
      groups.push(pending)
      pending = []
    }
  }
  if (pending.length) throw new Error('Nhóm diễn hoạt thiếu barrier')
  return groups
}

export class BattleDirector {
  running = false
  constructor(private readonly cue: Cue, private readonly onRunning: (running: boolean) => void) {}

  async play(events: readonly Envelope[], timing: Playback): Promise<void> {
    if (this.running) throw new Error('Hàng đợi đang phát')
    const groups = playbackGroups(events)
    this.running = true
    this.onRunning(true)
    try {
      for (const group of groups) {
        // Await all group members even if one fails so input does not reopen
        // while the remaining effects are still active.
        const completed = await Promise.allSettled(group.map(async (event) => this.cue(event, group, timing)))
        const failed = completed.find((result) => result.status === 'rejected')
        if (failed?.status === 'rejected') throw failed.reason
      }
    } finally {
      this.running = false
      this.onRunning(false)
    }
  }
}
