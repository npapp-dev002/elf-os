import { describe, expect, it } from 'vitest'
import { createSimulation, startSimulation, stepSimulation } from './simulation'
import { BIG_GOBLIN_HP, DIFFICULTY_SETTINGS, GAME_DIFFICULTIES, GIFT_GOAL, INITIAL_WATCHES, MAX_CAR_HP, RUN_SECONDS } from './types'
import type { ControlInput, GameDifficulty } from './types'
import { createCityLayout } from './world'

const idle: ControlInput = { throttle: 0, steer: 0, handbrake: false, gift: false, horn: false, shoot: false }

describe('arcade difficulty levels', () => {
  it('keeps Easy identical to the current default eight-goblin city', () => {
    const layout = createCityLayout('easy')
    expect(createCityLayout()).toEqual(layout)
    expect(layout.goblins).toEqual([
      { x: 0, z: -73 }, { x: 0, z: -44, kind: 'big' }, { x: 36, z: -20 }, { x: 0, z: 17, kind: 'protester' },
      { x: -15, z: 36, kind: 'protester' }, { x: 72, z: 12, kind: 'big' }, { x: -72, z: -22 }, { x: 36, z: 68, kind: 'big' },
    ])
  })

  it.each(GAME_DIFFICULTIES)('%s has its advertised real actor count and goals, with otherwise unchanged rules', (difficulty) => {
    const layout = createCityLayout(difficulty)
    const easy = createCityLayout()
    const state = createSimulation(layout)
    const goal = DIFFICULTY_SETTINGS[difficulty].goblinGoal
    const multiplier = goal / 8
    expect(layout.difficulty).toBe(difficulty)
    expect(layout.goblinGoal).toBe(goal)
    expect(layout.goblins).toHaveLength(goal)
    expect(new Set(layout.goblins.map((goblin) => `${goblin.x}:${goblin.z}`)).size).toBe(goal)
    expect(state.goblins).toHaveLength(goal)
    expect(state.goblinGoal).toBe(goal)
    expect(state.protesterGoal).toBe(2 * multiplier)
    expect(state.goblins.filter((goblin) => goblin.kind === 'big')).toHaveLength(3 * multiplier)
    expect(state.goblins.filter((goblin) => goblin.kind === 'protester')).toHaveLength(2 * multiplier)
    expect(state.goblins.filter((goblin) => goblin.kind === 'regular')).toHaveLength(3 * multiplier)
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
    expect([GIFT_GOAL, RUN_SECONDS]).toEqual([8, 120])
    expect(layout.children).toEqual(easy.children)
    expect(layout.buildings).toEqual(easy.buildings)
    expect(layout.roadLines).toEqual(easy.roadLines)
    expect(layout.playerStart).toEqual(easy.playerStart)
    state.goblins.forEach((goblin) => expect(goblin.hp).toBe(goblin.kind === 'big' ? BIG_GOBLIN_HP : 1))
  })

  it.each(GAME_DIFFICULTIES)('%s spawns actors on clear roads, away from protected children, without immediate giant fire', (difficulty) => {
    const layout = createCityLayout(difficulty)
    for (const goblin of layout.goblins) {
      expect(Math.abs(goblin.x)).toBeLessThan(layout.size / 2)
      expect(Math.abs(goblin.z)).toBeLessThan(layout.size / 2)
      expect(layout.roadLines.some((road) => goblin.x === road || goblin.z === road)).toBe(true)
      expect(layout.buildings.some((building) => Math.abs(goblin.x - building.x) < building.width / 2 && Math.abs(goblin.z - building.z) < building.depth / 2)).toBe(false)
      expect(layout.children.every((child) => Math.hypot(child.x - goblin.x, child.z - goblin.z) > 3.8)).toBe(true)
      if (goblin.kind === 'big') expect(Math.hypot(goblin.x - layout.playerStart.x, goblin.z - layout.playerStart.z)).toBeGreaterThan(30)
    }
  })

  it.each(['medium', 'hard'] as const)('%s cannot complete after the old eight-goblin goal, but wins after all selected goals', (difficulty) => {
    const layout = createCityLayout(difficulty)
    const state = createSimulation(layout)
    startSimulation(state)
    state.delivered = GIFT_GOAL
    state.goblinsTagged = 8
    state.protestersTagged = state.protesterGoal
    stepSimulation(state, idle, 1 / 60, layout)
    expect(state.phase).toBe('playing')
    state.goblinsTagged = state.goblinGoal
    const events = stepSimulation(state, idle, 1 / 60, layout)
    expect(state.phase).toBe('won')
    expect(events.filter((event) => event.type === 'won')).toHaveLength(1)
  })

  it.each(['medium', 'hard'] as const)('%s still requires every protester and zero HP still overrides victory', (difficulty) => {
    const layout = createCityLayout(difficulty)
    const state = createSimulation(layout)
    startSimulation(state)
    state.delivered = GIFT_GOAL
    state.goblinsTagged = state.goblinGoal
    state.protestersTagged = state.protesterGoal - 1
    stepSimulation(state, idle, 1 / 60, layout)
    expect(state.phase).toBe('playing')
    state.protestersTagged = state.protesterGoal
    state.carHp = 0
    const events = stepSimulation(state, idle, 1 / 60, layout)
    expect(state.phase).toBe('gameover')
    expect(events.some((event) => event.type === 'won')).toBe(false)
  })

  it('returns independent higher-level spawns and safely falls back for invalid difficulty values', () => {
    const first = createCityLayout('hard')
    first.goblins[8].x = 999
    const fresh = createCityLayout('hard')
    expect(fresh.goblins[8].x).toBe(-36)
    expect(createCityLayout('unexpected' as GameDifficulty)).toEqual(createCityLayout('easy'))
  })
})
