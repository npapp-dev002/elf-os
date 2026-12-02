import { describe, expect, it } from 'vitest'
import { createCityLayout } from './world'
import { GIFT_GOAL, GOBLIN_GOAL } from './types'

describe('original winter-city layout', () => {
  it('has enough distinct recipients and goblins to finish the run', () => {
    const layout = createCityLayout()
    expect(layout.children.length).toBeGreaterThanOrEqual(GIFT_GOAL)
    expect(layout.goblins.length).toBeGreaterThanOrEqual(GOBLIN_GOAL)
    expect(new Set(layout.children.map((p) => `${p.x}:${p.z}`)).size).toBe(layout.children.length)
  })

  it('mixes normal goblins, three snowball-firing giants, and two bumper-only protesters', () => {
    const { goblins, playerStart } = createCityLayout()
    expect(goblins.filter((goblin) => goblin.kind === 'big')).toHaveLength(3)
    expect(goblins.filter((goblin) => goblin.kind === 'protester')).toHaveLength(2)
    expect(goblins.filter((goblin) => !goblin.kind || goblin.kind === 'regular')).toHaveLength(3)
    const firstBig = goblins.find((goblin) => goblin.kind === 'big')!
    expect(Math.hypot(firstBig.x - playerStart.x, firstBig.z - playerStart.z)).toBeGreaterThan(30)
    expect(firstBig.x).toBe(playerStart.x)
  })

  it('keeps all buildings and actors inside the city', () => {
    const layout = createCityLayout()
    for (const point of [...layout.children, ...layout.goblins, layout.playerStart]) {
      expect(Math.abs(point.x)).toBeLessThan(layout.size / 2)
      expect(Math.abs(point.z)).toBeLessThan(layout.size / 2)
    }
    for (const building of layout.buildings) {
      expect(Math.abs(building.x) + building.width / 2).toBeLessThan(layout.size / 2)
      expect(Math.abs(building.z) + building.depth / 2).toBeLessThan(layout.size / 2)
      expect(building.height).toBeGreaterThan(0)
      expect(Number.isFinite(building.color)).toBe(true)
    }
  })

  it('does not spawn children or the driver inside buildings', () => {
    const layout = createCityLayout()
    for (const point of [...layout.children, layout.playerStart]) {
      for (const building of layout.buildings) {
        const inside = Math.abs(point.x - building.x) < building.width / 2 && Math.abs(point.z - building.z) < building.depth / 2
        expect(inside).toBe(false)
      }
    }
  })

  it('places gift recipients on the sidewalks, not on the driving lanes', () => {
    const layout = createCityLayout()
    for (const child of layout.children) {
      expect(layout.roadLines.every((line) => Math.abs(child.x - line) > layout.roadWidth / 2 && Math.abs(child.z - line) > layout.roadWidth / 2)).toBe(true)
    }
  })

  it('offers a reachable first gift without forcing a risky drive', () => {
    const { playerStart, children } = createCityLayout()
    const nearest = Math.min(...children.map((child) => Math.hypot(child.x - playerStart.x, child.z - playerStart.z)))
    expect(nearest).toBeGreaterThan(4)
    expect(nearest).toBeLessThan(16)
  })

  it('returns independent data for resets without mutating workshop state', () => {
    const first = createCityLayout()
    first.roadLines[0] = 999
    first.children[0].x = 999
    first.buildings[0].height = 999
    const next = createCityLayout()
    expect(next.roadLines[0]).toBe(-72)
    expect(next.children[0].x).toBe(8)
    expect(next.buildings[0].height).not.toBe(999)
  })
})
