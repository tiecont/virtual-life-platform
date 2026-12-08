import type { EventOf, Resource } from './wire'

export interface ResourceFlight {
  cell: number
  resource: Resource
  launch: number
  land: number
  value: number
}

// Partition the Rust-supplied amounts for presentation. The committed totals
// bound every intermediate value, including shape bonuses and capped meters.
export function resourceFlights(
  events: readonly EventOf<'energy_orbs_launched'>[],
  commit: EventOf<'resource_updated'>,
  flightMs: number,
  staggerMs: number,
): ResourceFlight[] {
  const beats = new Map<number, number>()
  const chips = events.flatMap(({ source_cells, orb_count, target_resource, amount }) => {
    const cells = source_cells.slice(0, orb_count)
    return cells.map((cell, i) => {
      if (!beats.has(cell)) beats.set(cell, beats.size)
      const part = Math.floor((i + 1) * amount / cells.length) - Math.floor(i * amount / cells.length)
      return { cell, resource: target_resource, beat: beats.get(cell)!, part }
    })
  })

  // Large waves keep moving within one flight's worth of stagger. Resources
  // emitted by the same jewel leave together, even when the jewel has bonuses.
  const interval = Math.min(staggerMs, Math.max(flightMs, staggerMs) / Math.max(1, beats.size - 1))
  const shown = {
    shield: commit.shield - commit.delta_shield,
    mana: commit.mana - commit.delta_mana,
    rage: commit.rage - commit.delta_rage,
    elemental_charge: commit.elemental_charge - commit.delta_elemental,
  }
  return chips.sort((a, b) => a.beat - b.beat).map(({ cell, resource, beat, part }) => {
    const launch = beat * interval
    const value = Math.min(commit[resource], shown[resource] + part)
    shown[resource] = value
    return { cell, resource, launch, land: launch + flightMs, value }
  })
}
