import { describe, expect, it } from 'vitest'
import { resourceFlights } from './resource-flight'
import type { EventOf, Resource } from './wire'

const orbs = (target_resource: Resource, amount: number, source_cells: number[]): EventOf<'energy_orbs_launched'> =>
  ({ type: 'energy_orbs_launched', actor: 'player', target_resource, amount, source_cells, orb_count: source_cells.length })

const update: EventOf<'resource_updated'> = {
  type: 'resource_updated', side: 'player', mana: 30, delta_mana: 30,
  shield: 25, delta_shield: 25, rage: 8, delta_rage: 8,
  elemental_charge: 0, delta_elemental: 0,
}

describe('Resource flight presentation', () => {
  it('raises Mana at each jewel arrival instead of committing the full value at the first arrival', () => {
    const flights = resourceFlights([orbs('mana', 30, [14, 22, 30])], update, 260, 35)
    expect(flights.map(({ launch, land, value }) => [launch, land, value])).toEqual([
      [0, 260, 10], [35, 295, 20], [70, 330, 30],
    ])
  })

  it('keeps bonuses on the same beat and caps the visual award at the Rust total', () => {
    const flights = resourceFlights([
      orbs('shield', 45, [3, 4, 5]),
      orbs('mana', 30, [10, 11, 12]),
      orbs('rage', 8, [10, 11, 12]),
    ], { ...update, shield: 95, delta_shield: 25 }, 260, 35)
    expect(flights.filter(({ resource }) => resource === 'shield').map(({ value }) => value)).toEqual([85, 95, 95])
    expect(flights.filter(({ resource }) => resource === 'rage').map(({ value }) => value)).toEqual([2, 5, 8])
    expect(flights.filter(({ resource }) => resource === 'rage').map(({ land }) => land))
      .toEqual(flights.filter(({ resource }) => resource === 'mana').map(({ land }) => land))
  })

  it('fits a long run into a continuous flight and supports instant playback', () => {
    const many = orbs('mana', 30, Array.from({ length: 25 }, (_, i) => i))
    const flights = resourceFlights([many], update, 260, 35)
    expect(flights[0].land).toBe(260)
    expect(flights.at(-1)?.land).toBe(520)
    expect(flights.at(-1)?.value).toBe(30)
    expect(resourceFlights([many], update, 0, 0).every(({ land }) => land === 0)).toBe(true)
  })
})
