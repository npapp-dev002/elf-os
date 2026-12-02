import { describe, expect, it, vi } from 'vitest'
import { createInitialState, INITIAL_BATCHES, INITIAL_TASKS } from '../data'
import { STORAGE_KEY } from '../lib/workspace'
import {
  createSimulation,
  nearestRecipient,
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stepSimulation,
} from './simulation'
import { GIFT_GOAL, GOBLIN_GOAL, INITIAL_WATCHES, MAX_CAR_HP, PROTESTER_GOAL, RUN_SECONDS } from './types'
import type { ChildState, CityLayout, ControlInput, GameEvent, GamePhase, Simulation } from './types'
import { createCityLayout } from './world'

const FRAME = 1 / 60
const IDLE: ControlInput = Object.freeze({ throttle: 0, steer: 0, handbrake: false, gift: false, horn: false, shoot: false })

function controls(overrides: Partial<ControlInput> = {}): ControlInput {
  return { ...IDLE, ...overrides }
}

function clearLayout(overrides: Partial<CityLayout> = {}): CityLayout {
  return { ...createCityLayout(), buildings: [], trees: [], children: [], goblins: [], playerStart: { x: 0, z: 0, yaw: 0 }, ...overrides }
}

function regularCityLayout(): CityLayout {
  const layout = createCityLayout()
  return { ...layout, goblins: layout.goblins.map(({ x, z }) => ({ x, z, kind: 'regular' })) }
}

function playing(layout: CityLayout): Simulation {
  const state = createSimulation(layout)
  startSimulation(state)
  return state
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) deepFreeze(item)
    Object.freeze(value)
  }
  return value
}

function advance(state: Simulation, layout: CityLayout, seconds: number, input: ControlInput = IDLE): GameEvent[] {
  const events: GameEvent[] = []
  const frames = Math.ceil(seconds / FRAME)
  for (let frame = 0; frame < frames; frame += 1) {
    events.push(...stepSimulation(state, input, Math.min(FRAME, seconds - frame * FRAME), layout))
  }
  return events
}

function speed(state: Simulation): number {
  return Math.hypot(state.player.vx, state.player.vz)
}

function finiteNumbers(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (value !== null && typeof value === 'object') return Object.values(value).every(finiteNumbers)
  return true
}

function expectFinite(value: unknown): void {
  expect(finiteNumbers(value), 'Simulation numbers and event coordinates must all be finite').toBe(true)
}

function expectProtectedChild(child: ChildState): void {
  expect(Object.keys(child).sort()).toEqual(['id', 'received', 'wave', 'x', 'z'])
  for (const forbidden of ['health', 'hp', 'damage', 'hurt', 'dead', 'tagged']) expect(child).not.toHaveProperty(forbidden)
}

// Positioning deterministic unit fixtures is not an end-to-end delivery shortcut:
// every gift still has to be thrown, fly its real arc, and arrive through stepSimulation.
function deliver(state: Simulation, layout: CityLayout, child: ChildState): GameEvent[] {
  if (state.cooldownGift > 0) advance(state, layout, state.cooldownGift + FRAME)
  Object.assign(state.player, { x: child.x - 8, z: child.z - 6, vx: 0, vz: 0, yaw: 0 })
  const events = stepSimulation(state, controls({ gift: true }), FRAME, layout)
  const gift = state.gifts.find((item) => item.targetId === child.id)
  expect(gift, 'A nearby unserved child must receive a real in-flight gift').toBeDefined()
  events.push(...advance(state, layout, gift!.duration + FRAME))
  expect(child.received).toBe(true)
  return events
}

describe('Snowline Chase layout and deterministic state', () => {
  it('uses the actual city spawn, a nearby first recipient, and distinct actor IDs', () => {
    const layout = createCityLayout()
    const state = createSimulation(layout)

    expect(layout.children[0]).toEqual({ x: 8, z: -82 })
    expect(layout.goblins[0]).toEqual({ x: 0, z: -73 })
    expect(state.player).toEqual({ x: 0, z: -88, yaw: 0, vx: 0, vz: 0 })
    expect(state).toMatchObject({ phase: 'intro', elapsed: 0, delivered: 0, goblinsTagged: 0, protestersTagged: 0, protesterGoal: PROTESTER_GOAL, carHp: MAX_CAR_HP, score: 0, watchesLeft: INITIAL_WATCHES, gifts: [], projectiles: [], shotsFired: 0, cooldownShoot: 0 })
    expect(state.children).toHaveLength(layout.children.length)
    expect(state.goblins).toHaveLength(layout.goblins.length)
    expect(new Set([...state.children, ...state.goblins].map((actor) => actor.id)).size).toBe(state.children.length + state.goblins.length)
    state.children.forEach((child) => {
      expect(child).toMatchObject({ received: false, wave: 0 })
      expectProtectedChild(child)
    })
    expect(nearestRecipient(state)).toMatchObject({ child: { id: state.children[0].id }, distance: 10 })
  })

  it('copies every actor and never mutates the layout or caller input', () => {
    const layout = deepFreeze(createCityLayout())
    const before = copy(layout)
    const input = Object.freeze(controls({ throttle: 1, steer: 0.2, gift: true, horn: true }))
    const inputBefore = { ...input }
    const state = playing(layout)
    const untouched = createSimulation(layout)
    const untouchedBefore = copy(untouched)

    expect(state.player).not.toBe(layout.playerStart)
    state.children.forEach((child, index) => expect(child).not.toBe(layout.children[index]))
    state.goblins.forEach((goblin, index) => expect(goblin).not.toBe(layout.goblins[index]))
    advance(state, layout, 3, input)

    expect(layout).toEqual(before)
    expect(input).toEqual(inputBefore)
    expect(untouched).toEqual(untouchedBefore)
    expect(createCityLayout()).toEqual(before)
  })

  it('produces exactly the same state and events for the same frame inputs', () => {
    const layout = deepFreeze(createCityLayout())
    const first = playing(layout)
    const second = playing(layout)
    const firstEvents: GameEvent[] = []
    const secondEvents: GameEvent[] = []

    for (let frame = 0; frame < 900; frame += 1) {
      const input = controls({
        throttle: frame < 500 ? 1 : -0.5,
        steer: frame % 180 < 90 ? 0.25 : -0.25,
        handbrake: frame % 120 > 110,
        gift: frame % 90 === 0,
        horn: frame % 120 === 0,
        shoot: frame % 30 < 10,
      })
      firstEvents.push(...stepSimulation(first, input, FRAME, layout))
      secondEvents.push(...stepSimulation(second, input, FRAME, layout))
    }

    expect(first).toEqual(second)
    expect(firstEvents).toEqual(secondEvents)
    expectFinite(first)
    expectFinite(firstEvents)
  })

  it('leaves the v1 workspace, seed batches, tasks, and unrelated storage untouched', () => {
    const previous = localStorage.getItem(STORAGE_KEY)
    const workspace = createInitialState()
    workspace.batches[0].name = 'Keep this existing workshop batch'
    workspace.tasks[0].done = true
    workspace.preferences.snow = false
    const raw = JSON.stringify(workspace)
    const batchesBefore = copy(INITIAL_BATCHES)
    const tasksBefore = copy(INITIAL_TASKS)
    localStorage.setItem(STORAGE_KEY, raw)
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem')
    const clear = vi.spyOn(Storage.prototype, 'clear')

    try {
      const layout = createCityLayout()
      const state = playing(layout)
      advance(state, layout, 2, controls({ throttle: 1, gift: true, horn: true }))
      pauseSimulation(state)
      resumeSimulation(state)
      createSimulation(layout)

      expect(getItem).not.toHaveBeenCalled()
      expect(setItem).not.toHaveBeenCalled()
      expect(removeItem).not.toHaveBeenCalled()
      expect(clear).not.toHaveBeenCalled()
      expect(localStorage.getItem(STORAGE_KEY)).toBe(raw)
      expect(INITIAL_BATCHES).toEqual(batchesBefore)
      expect(INITIAL_TASKS).toEqual(tasksBefore)
    } finally {
      getItem.mockRestore()
      setItem.mockRestore()
      removeItem.mockRestore()
      clear.mockRestore()
      if (previous === null) localStorage.removeItem(STORAGE_KEY)
      else localStorage.setItem(STORAGE_KEY, previous)
    }
  })
})

describe('Finite controls and frame-time bounds', () => {
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('ignores invalid dt %s without even advancing pending gifts or cooldowns', (dt) => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }] })
    const state = playing(layout)
    stepSimulation(state, controls({ gift: true }), FRAME, layout)
    state.cooldownHorn = 1
    const before = copy(state)

    expect(stepSimulation(state, controls({ throttle: 1, steer: 1, gift: true, horn: true }), dt, layout)).toEqual([])
    expect(state).toEqual(before)
  })

  it('caps a stalled frame instead of skipping the full run or teleporting the car', () => {
    const layout = clearLayout()
    const state = playing(layout)
    state.player.vz = 20
    const bounded = copy(state)

    stepSimulation(state, controls({ throttle: 1 }), 10_000, layout)
    stepSimulation(bounded, controls({ throttle: 1 }), 0.1, layout)

    expect(state.phase).toBe('playing')
    expect(state).toEqual(bounded)
    expect(state.elapsed).toBeCloseTo(0.1)
    expect(Math.hypot(state.player.x, state.player.z)).toBeLessThan(2.5)
    expectFinite(state)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('treats non-finite throttle/steering %s as neutral input', (invalid) => {
    const layout = clearLayout()
    const actual = playing(layout)
    const neutral = playing(layout)
    actual.player.vz = neutral.player.vz = 8

    advance(actual, layout, 1, controls({ throttle: invalid, steer: invalid }))
    advance(neutral, layout, 1)

    expect(actual).toEqual(neutral)
    expectFinite(actual)
  })

  it.each([-1, 1])('clamps oversized analog controls to the %s boundary', (direction) => {
    const layout = clearLayout()
    const actual = playing(layout)
    const bounded = playing(layout)

    advance(actual, layout, 1, controls({ throttle: direction * 1e9, steer: direction * 1e9 }))
    advance(bounded, layout, 1, controls({ throttle: direction, steer: direction }))

    expect(actual).toEqual(bounded)
    expectFinite(actual)
  })

  it('stays finite and inside the city through a complete, mixed-input run', () => {
    // Keep the original driving/timeout regression in an explicitly regular-only
    // city. Giant retaliation and lethal endings have separate combat coverage.
    const layout = regularCityLayout()
    const state = playing(layout)
    for (let frame = 0; frame < RUN_SECONDS * 60 + 2; frame += 1) {
      const events = stepSimulation(state, controls({ throttle: frame % 300 < 250 ? 1 : -1, steer: Math.sin(frame / 100), handbrake: frame % 200 > 180, gift: frame % 75 === 0, horn: frame % 90 === 0 }), FRAME, layout)
      expectFinite(state)
      expectFinite(events)
      expect(Math.abs(state.player.x)).toBeLessThanOrEqual(layout.size / 2)
      expect(Math.abs(state.player.z)).toBeLessThanOrEqual(layout.size / 2)
    }
    expect(state.phase).toBe('timeout')
  })
})

describe('Driving physics, buildings, and city edges', () => {
  it('accelerates forward from rest and coasts more slowly after releasing the throttle', () => {
    const layout = clearLayout()
    const state = playing(layout)
    advance(state, layout, 1.5, controls({ throttle: 1 }))
    const movingSpeed = speed(state)
    const movingZ = state.player.z

    expect(movingSpeed).toBeGreaterThan(2)
    expect(movingZ).toBeGreaterThan(2)
    expect(state.player.x).toBeCloseTo(0)
    advance(state, layout, 0.5)

    expect(speed(state)).toBeLessThan(movingSpeed)
    expect(state.player.z).toBeGreaterThan(movingZ)
  })

  it('brakes a moving car more strongly than passive coasting', () => {
    const layout = clearLayout()
    const braked = playing(layout)
    advance(braked, layout, 1.5, controls({ throttle: 1 }))
    const coasting = copy(braked)

    advance(braked, layout, 0.35, controls({ throttle: -1 }))
    advance(coasting, layout, 0.35)

    expect(speed(braked)).toBeLessThan(speed(coasting))
    expect(braked.player.z).toBeLessThan(coasting.player.z)
  })

  it('supports controlled reverse without non-finite velocity', () => {
    const layout = clearLayout()
    const state = playing(layout)
    advance(state, layout, 1, controls({ throttle: -1 }))

    expect(state.player.z).toBeLessThan(0)
    expect(state.player.vz).toBeLessThan(0)
    expectFinite(state.player)
  })

  it.each([{ throttle: 1, maximum: 25 }, { throttle: -1, maximum: 9 }])('caps speed at $maximum units/sec for throttle $throttle', ({ throttle, maximum }) => {
    const layout = clearLayout({ size: 10_000 })
    const state = playing(layout)
    for (let frame = 0; frame < 360; frame += 1) {
      stepSimulation(state, controls({ throttle }), FRAME, layout)
      expect(speed(state)).toBeLessThanOrEqual(maximum + 1e-9)
    }

    expect(speed(state)).toBeCloseTo(maximum)
    expect(Math.sign(state.player.vz)).toBe(throttle)
  })

  it('steers left and right symmetrically while moving', () => {
    const layout = clearLayout()
    const left = playing(layout)
    const right = playing(layout)
    advance(left, layout, 1.2, controls({ throttle: 1, steer: -1 }))
    advance(right, layout, 1.2, controls({ throttle: 1, steer: 1 }))

    expect(left.player.yaw * right.player.yaw).toBeLessThan(0)
    expect(left.player.x * right.player.x).toBeLessThan(0)
    expect(left.player.x).toBeCloseTo(-right.player.x)
    expect(left.player.z).toBeCloseTo(right.player.z)
    expect(speed(left)).toBeCloseTo(speed(right))
  })

  it('uses the handbrake to slow the car rather than letting it accelerate indefinitely', () => {
    const layout = clearLayout()
    const braked = playing(layout)
    advance(braked, layout, 1.5, controls({ throttle: 1 }))
    const coasting = copy(braked)
    advance(braked, layout, 0.5, controls({ handbrake: true }))
    advance(coasting, layout, 0.5)

    expect(speed(braked)).toBeLessThan(speed(coasting))
    expectFinite(braked)
  })

  it('cannot drive through a solid building, and reports the real collision', () => {
    const building = { x: 0, z: 6, width: 8, depth: 4, height: 8, color: 0x355f54, label: 'TOY SHOP' }
    const layout = clearLayout({ buildings: [building] })
    const state = playing(layout)
    const events: GameEvent[] = []

    for (let frame = 0; frame < 240; frame += 1) {
      events.push(...stepSimulation(state, controls({ throttle: 1 }), FRAME, layout))
      expect(state.player.z).toBeLessThanOrEqual(building.z - building.depth / 2)
      expectFinite(state.player)
    }

    expect(events.filter((event) => event.type === 'collision').length).toBeGreaterThan(0)
    expect(state.player.z).toBeGreaterThan(0)
    expect(state.delivered).toBe(0)
    expect(state.goblinsTagged).toBe(0)
  })

  it('sweeps against a thin building during a maximum-speed, maximum-dt frame', () => {
    const building = { x: 0, z: 1.5, width: 8, depth: 0.02, height: 8, color: 0x355f54, label: 'TOY SHOP' }
    const layout = clearLayout({ buildings: [building] })
    const state = playing(layout)
    state.player.vz = 25
    const events = stepSimulation(state, controls({ throttle: 1 }), 0.1, layout)

    expect(state.player.z).toBeLessThanOrEqual(building.z - building.depth / 2 - 1.4)
    expect(events.filter((event) => event.type === 'collision')).toHaveLength(1)
    expectFinite(state.player)
  })

  it.each([
    { edge: 'north', x: 0, z: 104.9, yaw: 0 },
    { edge: 'south', x: 0, z: -104.9, yaw: Math.PI },
    { edge: 'east', x: 104.9, z: 0, yaw: Math.PI / 2 },
    { edge: 'west', x: -104.9, z: 0, yaw: -Math.PI / 2 },
  ])('keeps the complete car inside the $edge city edge', ({ x, z, yaw }) => {
    const layout = clearLayout({ playerStart: { x, z, yaw } })
    const state = playing(layout)
    advance(state, layout, 3, controls({ throttle: 1 }))

    expect(Math.abs(state.player.x)).toBeLessThan(layout.size / 2)
    expect(Math.abs(state.player.z)).toBeLessThan(layout.size / 2)
    expectFinite(state)
  })
})

describe('Goblin tags and protected children', () => {
  it('tags an overlapping goblin exactly once, even with repeated car contact and horns', () => {
    const layout = clearLayout({ goblins: [{ x: 0, z: 0 }] })
    const state = playing(layout)
    const first = stepSimulation(state, IDLE, FRAME, layout)

    expect(first.filter((event) => event.type === 'goblin-tagged')).toHaveLength(1)
    expect(first.find((event) => event.type === 'goblin-tagged')?.id).toBe(state.goblins[0].id)
    expect(state.goblins[0].tagged).toBe(true)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
    const score = state.score
    const later = advance(state, layout, 5, controls({ horn: true }))

    expect(later.filter((event) => event.type === 'goblin-tagged')).toEqual([])
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(score)
  })

  it('lets the horn tag a nearby goblin without car overlap, with a real cooldown', () => {
    const layout = clearLayout({ goblins: [{ x: 0, z: 6 }] })
    const state = playing(layout)
    const events = stepSimulation(state, controls({ horn: true }), FRAME, layout)

    expect(events.filter((event) => event.type === 'goblin-tagged')).toHaveLength(1)
    expect(state.goblinsTagged).toBe(1)
    expect(state.cooldownHorn).toBeGreaterThan(1.5 - FRAME)
    expect(state.cooldownHorn).toBeLessThanOrEqual(1.5)
    const score = state.score
    expect(stepSimulation(state, controls({ horn: true }), FRAME, layout).filter((event) => event.type === 'goblin-tagged')).toEqual([])
    expect(state.score).toBe(score)
  })

  it('does not let a horn tag distant goblins', () => {
    const layout = clearLayout({ goblins: [{ x: 80, z: 80 }] })
    const state = playing(layout)
    const events = stepSimulation(state, controls({ horn: true }), FRAME, layout)

    expect(events.filter((event) => event.type === 'goblin-tagged')).toEqual([])
    expect(state.goblins[0].tagged).toBe(false)
    expect(state.goblinsTagged).toBe(0)
    expect(state.score).toBe(0)
  })

  it.each([{ direction: 'behind', x: 0, z: -6 }, { direction: 'beside', x: 6, z: 0 }, { direction: 'beyond nine units', x: 0, z: 9.01 }])('does not horn-tag a goblin $direction the car', ({ x, z }) => {
    const layout = clearLayout({ goblins: [{ x, z }] })
    const state = playing(layout)
    const events = stepSimulation(state, controls({ horn: true }), FRAME, layout)

    expect(events.filter((event) => event.type === 'goblin-tagged')).toEqual([])
    expect(state.goblins[0].tagged).toBe(false)
    expect(state.goblinsTagged).toBe(0)
    expect(state.score).toBe(0)
  })

  it('cannot horn-tag another goblin until the real 1.5-second cooldown expires', () => {
    const layout = clearLayout({ goblins: [{ x: 0, z: 6 }, { x: 0, z: -6 }] })
    const state = playing(layout)
    stepSimulation(state, controls({ horn: true }), FRAME, layout)
    expect(state.goblinsTagged).toBe(1)
    Object.assign(state.goblins[1], { x: 0, z: 6 })
    const early = stepSimulation(state, controls({ horn: true }), FRAME, layout)

    expect(early.filter((event) => event.type === 'goblin-tagged')).toEqual([])
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
    advance(state, layout, state.cooldownHorn + FRAME)
    Object.assign(state.goblins[1], { x: 0, z: 6 })
    const ready = stepSimulation(state, controls({ horn: true }), FRAME, layout)

    expect(ready.filter((event) => event.type === 'goblin-tagged').map((event) => event.id)).toEqual([state.goblins[1].id])
    expect(state.goblinsTagged).toBe(2)
    expect(state.score).toBe(300)
  })

  it('never harms, tags, or charges gifts for a child overlapped by the car', () => {
    const layout = clearLayout({ children: [{ x: 0, z: 0 }] })
    const state = playing(layout)
    const child = copy(state.children[0])
    // Force a real overlap after spawn recovery, not just a nearby starting car.
    Object.assign(state.player, { x: child.x, z: child.z, vx: 0, vz: 25 })
    const events = advance(state, layout, 1, controls({ throttle: 1, horn: true }))

    expect(state.children[0]).toEqual(child)
    expectProtectedChild(state.children[0])
    expect(state.delivered).toBe(0)
    expect(state.goblinsTagged).toBe(0)
    expect(state.score).toBe(0)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
    expect(Math.hypot(state.player.x - child.x, state.player.z - child.z)).toBeGreaterThanOrEqual(3.8)
    expect(events.filter((event) => event.type === 'goblin-tagged' || event.type === 'gift-delivered')).toEqual([])
  })

  it('sweeps the car around a 3.8-unit child safety zone without changing or damaging the child', () => {
    const layout = clearLayout({ children: [{ x: 0, z: 5 }] })
    const state = playing(layout)
    const child = copy(state.children[0])
    state.player.vz = 25
    const events: GameEvent[] = []
    for (let frame = 0; frame < 30; frame += 1) {
      events.push(...stepSimulation(state, controls({ throttle: 1 }), 0.1, layout))
      expect(Math.hypot(state.player.x - child.x, state.player.z - child.z)).toBeGreaterThanOrEqual(3.8)
      expect(state.player.z).toBeLessThan(child.z)
    }

    expect(state.children[0]).toEqual(child)
    expectProtectedChild(state.children[0])
    expect(state.score).toBe(0)
    expect(state.delivered).toBe(0)
    expect(state.goblinsTagged).toBe(0)
    expect(events).toEqual([])
  })

  it('tags only the goblin when a child and goblin share the car position', () => {
    const layout = clearLayout({ children: [{ x: 0, z: 0 }], goblins: [{ x: 0, z: 0 }] })
    const state = playing(layout)
    const child = copy(state.children[0])
    Object.assign(state.player, { x: child.x, z: child.z, vx: 0, vz: 0 })
    const events = stepSimulation(state, controls({ horn: true }), FRAME, layout)

    expect(events.filter((event) => event.type === 'goblin-tagged').map((event) => event.id)).toEqual([state.goblins[0].id])
    expect(state.children[0]).toEqual(child)
    expectProtectedChild(state.children[0])
    expect(state.delivered).toBe(0)
    expect(state.goblinsTagged).toBe(1)
  })

  it('does not mistake a nearby goblin for a Rolex gift recipient', () => {
    const layout = clearLayout({ goblins: [{ x: 0, z: 7 }] })
    const state = playing(layout)
    const events = stepSimulation(state, controls({ gift: true }), FRAME, layout)

    expect(state.gifts).toEqual([])
    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
    expect(state.cooldownGift).toBe(0)
    expect(state.goblinsTagged).toBe(0)
    expect(events.filter((event) => event.type === 'gift-thrown')).toEqual([])
  })
})

describe('Rolex gift arcs, recipients, cooldowns, and ammunition', () => {
  it('flies a visible arc before delivering once and starting the child wave', () => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }] })
    const state = playing(layout)
    const child = state.children[0]
    const thrown = stepSimulation(state, controls({ gift: true }), FRAME, layout)
    const gift = state.gifts[0]

    expect(thrown.filter((event) => event.type === 'gift-thrown')).toHaveLength(1)
    expect(thrown.filter((event) => event.type === 'gift-delivered')).toEqual([])
    expect(gift.targetId).toBe(child.id)
    expect(gift.duration).toBe(0.9)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 1)
    expect(state.cooldownGift).toBeGreaterThan(0.8 - FRAME)
    expect(state.cooldownGift).toBeLessThanOrEqual(0.8)
    expect(state.delivered).toBe(0)
    expect(child.received).toBe(false)
    expect(child.wave).toBe(0)
    const origin = { ...gift.start }
    advance(state, layout, gift.duration / 2 - gift.elapsed)

    expect(state.gifts).toHaveLength(1)
    expect(gift.x).toBeGreaterThan(origin.x)
    expect(gift.x).toBeLessThan(child.x)
    expect(gift.z).toBeGreaterThan(origin.z)
    expect(gift.z).toBeLessThan(child.z)
    expect(gift.y).toBeGreaterThan(origin.y + 0.5)
    expectFinite(gift)
    const delivered = advance(state, layout, gift.duration / 2 + FRAME)

    expect(delivered.filter((event) => event.type === 'gift-delivered').map((event) => event.id)).toEqual([child.id])
    expect(state.gifts).toEqual([])
    expect(child.received).toBe(true)
    expect(child.wave).toBeGreaterThan(0)
    expectProtectedChild(child)
    expect(state.delivered).toBe(1)
    const score = state.score
    expect(score).toBe(100)
    const later = advance(state, layout, 5, controls({ gift: true, horn: true }))

    expect(later.filter((event) => event.type === 'gift-delivered' || event.type === 'gift-thrown')).toEqual([])
    expect(state.delivered).toBe(1)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 1)
    expect(state.score).toBe(score)
    expect(child.received).toBe(true)
    expect(child.wave).toBe(0)
  })

  it.each([{ distance: 16, accepted: true }, { distance: 16.001, accepted: false }])('enforces the actual gift range at $distance units', ({ distance, accepted }) => {
    const layout = clearLayout({ children: [{ x: distance, z: 0 }] })
    const state = playing(layout)
    const events = stepSimulation(state, controls({ gift: true }), FRAME, layout)

    expect(events.filter((event) => event.type === 'gift-thrown')).toHaveLength(accepted ? 1 : 0)
    expect(state.gifts).toHaveLength(accepted ? 1 : 0)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - (accepted ? 1 : 0))
    if (!accepted) expect(state.cooldownGift).toBe(0)
  })

  it('enforces cooldown even when another unserved child is in range', () => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }, { x: 11, z: 0 }] })
    const state = playing(layout)
    stepSimulation(state, controls({ gift: true }), FRAME, layout)
    const firstId = state.gifts[0].id
    const immediate = stepSimulation(state, controls({ gift: true }), FRAME, layout)

    expect(immediate.filter((event) => event.type === 'gift-thrown')).toEqual([])
    expect(state.gifts.map((gift) => gift.id)).toEqual([firstId])
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 1)
    advance(state, layout, state.cooldownGift + FRAME)
    const next = stepSimulation(state, controls({ gift: true }), FRAME, layout)

    expect(next.filter((event) => event.type === 'gift-thrown')).toHaveLength(1)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 2)
    expect(state.gifts.some((gift) => gift.id !== firstId && gift.targetId === state.children[1].id)).toBe(true)
    expect(new Set(state.gifts.map((gift) => gift.id)).size).toBe(state.gifts.length)
  })

  it('cannot spend a second watch on the same in-flight recipient, even with cooldown cleared', () => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }] })
    const state = playing(layout)
    stepSimulation(state, controls({ gift: true }), FRAME, layout)
    state.cooldownGift = 0
    const nextId = state.nextGiftId
    const events = stepSimulation(state, controls({ gift: true }), FRAME, layout)

    expect(state.gifts).toHaveLength(1)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 1)
    expect(state.nextGiftId).toBe(nextId)
    expect(state.cooldownGift).toBe(0)
    expect(events.filter((event) => event.type === 'gift-thrown')).toEqual([])
  })

  it.each(['none', 'distant', 'already served'] as const)('does not consume ammunition or gift cooldown for %s recipients', (kind) => {
    const layout = clearLayout({ children: kind === 'none' ? [] : [{ x: kind === 'distant' ? 90 : 8, z: kind === 'distant' ? 90 : 6 }] })
    const state = playing(layout)
    if (kind === 'already served') state.children[0].received = true
    const nextId = state.nextGiftId
    const events = stepSimulation(state, controls({ gift: true }), FRAME, layout)

    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
    expect(state.cooldownGift).toBe(0)
    expect(state.nextGiftId).toBe(nextId)
    expect(state.gifts).toEqual([])
    expect(state.delivered).toBe(0)
    expect(events.filter((event) => event.type === 'gift-thrown' || event.type === 'gift-delivered')).toEqual([])
  })

  it('does not create a gift or make ammunition negative when the boot is empty', () => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }] })
    const state = playing(layout)
    state.watchesLeft = 0
    const events = advance(state, layout, 1, controls({ gift: true }))

    expect(state.watchesLeft).toBe(0)
    expect(state.gifts).toEqual([])
    expect(state.children[0].received).toBe(false)
    expect(state.delivered).toBe(0)
    expect(events.filter((event) => event.type === 'gift-thrown')).toEqual([])
  })

  it('chooses the nearest eligible child rather than array order or a served recipient', () => {
    const layout = clearLayout({ children: [{ x: 12, z: 0 }, { x: 3, z: 4 }, { x: 6, z: 0 }] })
    const state = playing(layout)

    expect(nearestRecipient(state)).toMatchObject({ child: { id: state.children[1].id }, distance: 5 })
    state.children[1].received = true
    expect(nearestRecipient(state)).toMatchObject({ child: { id: state.children[2].id }, distance: 6 })
    stepSimulation(state, controls({ gift: true }), FRAME, layout)
    expect(state.gifts[0].targetId).toBe(state.children[2].id)
    expect(nearestRecipient(state)).toMatchObject({ child: { id: state.children[0].id }, distance: 12 })
  })
})

describe('Run lifecycle, goals, and the two-minute limit', () => {
  it('defines eight gifts, all eight goblin tags, two protesters, 24 watches, and exactly 120 seconds', () => {
    expect([GIFT_GOAL, GOBLIN_GOAL, PROTESTER_GOAL, INITIAL_WATCHES, RUN_SECONDS]).toEqual([8, 8, 2, 24, 120])
  })

  it('starts, pauses, and resumes only the appropriate active phase', () => {
    const layout = createCityLayout()
    const state = createSimulation(layout)
    pauseSimulation(state)
    resumeSimulation(state)
    expect(state.phase).toBe('intro')
    startSimulation(state)
    expect(state.phase).toBe('playing')
    advance(state, layout, 1, controls({ throttle: 1 }))
    pauseSimulation(state)
    expect(state.phase).toBe('paused')
    const before = copy(state)
    pauseSimulation(state)
    expect(state).toEqual(before)
    resumeSimulation(state)
    expect(state.phase).toBe('playing')
    expect(state.elapsed).toBe(before.elapsed)
    expect(state.player).toEqual(before.player)
  })

  it.each(['intro', 'paused', 'won', 'timeout', 'gameover'] satisfies GamePhase[])('does not change anything or advance the clock in %s', (phase) => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }], goblins: [{ x: 30, z: 30 }] })
    const state = playing(layout)
    stepSimulation(state, controls({ gift: true, throttle: 1, shoot: true }), FRAME, layout)
    state.children[0].wave = 1
    state.cooldownHorn = 1
    state.phase = phase
    const before = copy(state)

    expect(advance(state, layout, 2, controls({ throttle: 1, steer: 1, handbrake: true, gift: true, horn: true, shoot: true }))).toEqual([])
    expect(state).toEqual(before)
  })

  it.each(['won', 'timeout', 'gameover'] as const)('cannot resume or pause an ended %s run', (phase) => {
    const state = createSimulation(createCityLayout())
    state.phase = phase
    const before = copy(state)
    pauseSimulation(state)
    resumeSimulation(state)
    startSimulation(state)

    expect(state).toEqual(before)
  })

  it.each(['gifts first', 'goblins first'] as const)('requires both real goals and emits victory once: %s', (order) => {
    const layout = clearLayout({
      children: Array.from({ length: GIFT_GOAL }, (_, index) => ({ x: 8, z: 6 + index * 3 })),
      goblins: Array.from({ length: GOBLIN_GOAL }, (_, index) => ({ x: 60, z: -30 + index * 10 })),
    })
    const state = playing(layout)
    expect(state.protesterGoal).toBe(0)
    const events: GameEvent[] = []
    const giveGifts = () => state.children.forEach((child) => events.push(...deliver(state, layout, child)))
    const tagGoblins = () => state.goblins.forEach((goblin) => {
      Object.assign(state.player, { x: goblin.x, z: goblin.z, vx: 0, vz: 0 })
      events.push(...stepSimulation(state, IDLE, FRAME, layout))
      expect(goblin.tagged).toBe(true)
    })

    if (order === 'gifts first') giveGifts()
    else tagGoblins()
    expect(state.phase, 'One goal alone must never win the run').toBe('playing')
    expect(events.filter((event) => event.type === 'won')).toEqual([])
    if (order === 'gifts first') tagGoblins()
    else giveGifts()

    expect(state.delivered).toBe(GIFT_GOAL)
    expect(state.goblinsTagged).toBe(GOBLIN_GOAL)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - GIFT_GOAL)
    expect(state.score).toBe(GIFT_GOAL * 100 + GOBLIN_GOAL * 150)
    expect(state.score).toBe(2_000)
    expect(state.protestersTagged).toBe(0)
    expect(state.elapsed).toBeLessThan(RUN_SECONDS)
    expect(state.phase).toBe('won')
    expect(events.filter((event) => event.type === 'gift-delivered')).toHaveLength(GIFT_GOAL)
    expect(events.filter((event) => event.type === 'goblin-tagged')).toHaveLength(GOBLIN_GOAL)
    expect(events.filter((event) => event.type === 'won')).toHaveLength(1)
    const ended = copy(state)
    expect(advance(state, layout, 2, controls({ throttle: 1, gift: true, horn: true }))).toEqual([])
    expect(state).toEqual(ended)
  })

  it('times out at 120 seconds, not before, and cannot emit timeout twice', () => {
    const layout = clearLayout()
    const state = playing(layout)
    const beforeDeadline = advance(state, layout, RUN_SECONDS - 0.1)

    expect(state.phase).toBe('playing')
    expect(state.elapsed).toBeCloseTo(RUN_SECONDS - 0.1)
    expect(beforeDeadline.filter((event) => event.type === 'timeout')).toEqual([])
    const deadline = advance(state, layout, 0.2)

    expect(state.phase).toBe('timeout')
    expect(state.elapsed).toBeCloseTo(RUN_SECONDS)
    expect(deadline.filter((event) => event.type === 'timeout')).toHaveLength(1)
    expect(deadline.filter((event) => event.type === 'won')).toEqual([])
    const ended = copy(state)
    expect(advance(state, layout, 2, controls({ throttle: 1, gift: true, horn: true }))).toEqual([])
    expect(state).toEqual(ended)
  })

  it('does not deliver an unfinished gift after time runs out', () => {
    const layout = clearLayout({ children: [{ x: 8, z: 6 }] })
    const state = playing(layout)
    state.elapsed = RUN_SECONDS - FRAME * 2
    const events = stepSimulation(state, controls({ gift: true }), FRAME, layout)
    expect(state.gifts).toHaveLength(1)
    events.push(...advance(state, layout, 1))

    expect(state.phase).toBe('timeout')
    expect(state.delivered).toBe(0)
    expect(state.children[0].received).toBe(false)
    expect(events.filter((event) => event.type === 'gift-delivered')).toEqual([])
    const ended = copy(state)
    expect(advance(state, layout, 2)).toEqual([])
    expect(state).toEqual(ended)
  })

  it('creates a genuinely fresh run instead of reusing paused state, actors, gifts, or elapsed time', () => {
    const layout = createCityLayout()
    const old = playing(layout)
    advance(old, layout, 2, controls({ gift: true, throttle: 1 }))
    pauseSimulation(old)
    const fresh = createSimulation(layout)

    expect(fresh).toEqual(createSimulation(createCityLayout()))
    expect(fresh).not.toBe(old)
    expect(fresh.player).not.toBe(old.player)
    expect(fresh.children).not.toBe(old.children)
    expect(fresh.goblins).not.toBe(old.goblins)
    expect(fresh.gifts).not.toBe(old.gifts)
    expect(fresh.projectiles).not.toBe(old.projectiles)
    expect(fresh.phase).toBe('intro')
    expect(fresh.elapsed).toBe(0)
    expect(fresh.watchesLeft).toBe(INITIAL_WATCHES)
    expect(fresh.delivered).toBe(0)
    expect(fresh.carHp).toBe(MAX_CAR_HP)
    expect(fresh.projectiles).toEqual([])
    expect(fresh.shotsFired).toBe(0)
  })
})
