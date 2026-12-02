import { describe, expect, it } from 'vitest'
import { createSimulation, startSimulation, stepSimulation } from './simulation'
import { GAME_DIFFICULTIES } from './types'
import { createCityLayout, districtForPoint } from './world'

describe('fixed neighborhood territories', () => {
  it.each(GAME_DIFFICULTIES)('%s has eight named districts, all controlled by real initial goblins', (difficulty) => {
    const layout = createCityLayout(difficulty)
    expect(layout.districts).toHaveLength(8)
    expect(new Set(layout.districts!.map((district) => district.id)).size).toBe(8)
    expect(new Set(layout.districts!.map((district) => district.name)).size).toBe(8)
    const state = createSimulation(layout)
    for (const district of layout.districts!) {
      expect(state.goblins.some((goblin) => goblin.districtId === district.id)).toBe(true)
    }
    state.goblins.forEach((goblin, index) => expect(goblin.districtId).toBe(districtForPoint(layout.districts, layout.goblins[index])))
  })

  it('keeps a roaming goblin’s original territory instead of moving the liberation goal with it', () => {
    const layout = createCityLayout()
    const state = createSimulation(layout)
    const original = state.goblins[0].districtId
    startSimulation(state)
    for (let frame = 0; frame < 50; frame += 1) stepSimulation(state, { throttle: 0, steer: 0, gift: false, horn: false, handbrake: false }, 0.1, layout)
    expect(state.goblins[0].districtId).toBe(original)
    expect(state.goblins[0].z).not.toBe(layout.goblins[0].z)
  })

  it('returns independent territory data and safely handles a legacy layout without territories', () => {
    const first = createCityLayout()
    first.districts![0].name = 'do not leak this change'
    first.districts![0].x = 999
    expect(createCityLayout().districts![0]).toMatchObject({ id: 'district-0', name: 'Snowline Gate', x: 0 })
    const legacy = { ...createCityLayout(), districts: undefined }
    expect(createSimulation(legacy).goblins.every((goblin) => goblin.districtId === 'winter-city')).toBe(true)
  })
})
