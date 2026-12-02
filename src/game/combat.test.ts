import { describe, expect, it, vi } from 'vitest'
import { createInitialState, INITIAL_BATCHES, INITIAL_TASKS } from '../data'
import { STORAGE_KEY } from '../lib/workspace'
import { createSimulation, pauseSimulation, resumeSimulation, startSimulation, stepSimulation } from './simulation'
import {
  BIG_GOBLIN_FIRE_INTERVAL,
  BIG_GOBLIN_HP,
  BIG_GOBLIN_RANGE,
  CANDY_FIRE_INTERVAL,
  GIFT_GOAL,
  GOBLIN_GOAL,
  INITIAL_WATCHES,
  MAX_CAR_HP,
  PROJECTILE_LIMIT,
  PROTESTER_GOAL,
  RUN_SECONDS,
  SNOWBALL_DAMAGE,
} from './types'
import type { ChildState, CityLayout, ControlInput, GameEvent, GamePhase, ProjectileKind, ProjectileState, Simulation } from './types'
import { createCityLayout } from './world'

const FRAME = 1 / 120
const IDLE: ControlInput = Object.freeze({ throttle: 0, steer: 0, handbrake: false, gift: false, horn: false, shoot: false })

function input(overrides: Partial<ControlInput> = {}): ControlInput { return { ...IDLE, ...overrides } }

function arena(overrides: Partial<CityLayout> = {}): CityLayout {
  return { ...createCityLayout(), size: 1_000, roadLines: [], buildings: [], trees: [], children: [], goblins: [], playerStart: { x: 0, z: 0, yaw: 0 }, ...overrides }
}

function playing(layout: CityLayout): Simulation {
  const state = createSimulation(layout)
  startSimulation(state)
  return state
}

function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T }

function finite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (value !== null && typeof value === 'object') return Object.values(value).every(finite)
  return true
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

function advance(state: Simulation, layout: CityLayout, seconds: number, controls: ControlInput = IDLE): GameEvent[] {
  const events: GameEvent[] = []
  for (let frame = 0; frame < Math.ceil(seconds / FRAME); frame += 1) {
    events.push(...stepSimulation(state, controls, Math.min(FRAME, seconds - frame * FRAME), layout))
  }
  return events
}

// Typed projectile fixtures exercise collision/priority boundaries only in units.
// Browser combat tests never manufacture bullets, damage, actor HP, or events.
function projectile(kind: ProjectileKind, overrides: Partial<ProjectileState> = {}): ProjectileState {
  return { id: 'projectile-fixture', kind, x: 0, y: 1.2, z: 0, vx: 0, vy: 0, vz: kind === 'candy' ? 1_000 : -1_000, elapsed: 0, duration: 1.5, ownerId: kind === 'candy' ? 'player' : 'goblin-1', ...overrides }
}

function expectProtected(child: ChildState): void {
  expect(Object.keys(child).sort()).toEqual(['id', 'received', 'wave', 'x', 'z'])
  for (const key of ['health', 'hp', 'damage', 'dead', 'hurt', 'tagged']) expect(child).not.toHaveProperty(key)
}

function deliver(state: Simulation, layout: CityLayout, child: ChildState): GameEvent[] {
  if (state.cooldownGift > 0) advance(state, layout, state.cooldownGift + FRAME)
  Object.assign(state.player, { x: child.x - 8, z: child.z - 6, vx: 0, vz: 0, yaw: 0 })
  const events = stepSimulation(state, input({ gift: true }), FRAME, layout)
  const gift = state.gifts.find((item) => item.targetId === child.id)
  expect(gift, 'Victory fixtures must deliver real flying watch gifts').toBeDefined()
  events.push(...advance(state, layout, gift!.duration + FRAME))
  expect(child.received).toBe(true)
  return events
}

describe('Combat contracts and state ownership', () => {
  it('defines eight goblins, two protesters, five giant HP, 100 car HP, and bounded combat timing', () => {
    expect([GOBLIN_GOAL, GIFT_GOAL, PROTESTER_GOAL, MAX_CAR_HP, BIG_GOBLIN_HP, SNOWBALL_DAMAGE, PROJECTILE_LIMIT]).toEqual([8, 8, 2, 100, 5, 15, 64])
    expect([CANDY_FIRE_INTERVAL, BIG_GOBLIN_FIRE_INTERVAL, BIG_GOBLIN_RANGE]).toEqual([0.28, 2.2, 30])
  })

  it('creates the actual mixed city with guarded giants and independent full-health combat state', () => {
    const layout = createCityLayout()
    const state = createSimulation(layout)
    expect(layout.goblins[0]).toEqual({ x: 0, z: -73 })
    expect(layout.goblins[1]).toEqual({ x: 0, z: -44, kind: 'big' })
    expect(layout.goblins[3]).toEqual({ x: 0, z: 17, kind: 'protester' })
    expect(layout.goblins[4]).toEqual({ x: -15, z: 36, kind: 'protester' })
    expect(state).toMatchObject({ phase: 'intro', carHp: MAX_CAR_HP, damageCooldown: 0, cooldownShoot: 0, projectiles: [], shotsFired: 0, protestersTagged: 0, protesterGoal: PROTESTER_GOAL })
    expect(state.goblins.filter((goblin) => goblin.kind === 'big')).toHaveLength(3)
    expect(state.goblins.filter((goblin) => goblin.kind === 'protester')).toHaveLength(PROTESTER_GOAL)
    for (const goblin of state.goblins) {
      expect(goblin.hp).toBe(goblin.kind === 'big' ? BIG_GOBLIN_HP : 1)
      expect(goblin.maxHp).toBe(goblin.hp)
      expect(goblin.tagged).toBe(false)
      expect(goblin.attackCooldown).toBeGreaterThanOrEqual(0)
      expect(goblin.contactCooldown).toBeGreaterThanOrEqual(0)
    }
    expect(createSimulation(layout).projectiles).not.toBe(state.projectiles)
    expect(finite(state)).toBe(true)
  })

  it('preserves legacy regular-only layouts without imposing a nonexistent protester goal', () => {
    const layout = arena({ goblins: Array.from({ length: GOBLIN_GOAL }, (_, index) => ({ x: 40, z: index * 10 })) })
    const state = playing(layout)
    expect(state.protesterGoal).toBe(0)
    expect(state.goblins.every((goblin) => goblin.kind === 'regular' && goblin.hp === 1)).toBe(true)
  })

  it('is deterministic, does not mutate frozen layouts/input, and does not share combat state between runs', () => {
    const layout = freeze(arena({ goblins: [{ x: 0, z: 18, kind: 'big' }, { x: 12, z: 15, kind: 'protester' }] }))
    const before = copy(layout)
    const first = playing(layout)
    const second = playing(layout)
    const untouched = createSimulation(layout)
    const initial = copy(untouched)
    const firstEvents: GameEvent[] = []
    const secondEvents: GameEvent[] = []
    for (let frame = 0; frame < 600; frame += 1) {
      const controls = Object.freeze(input({ shoot: frame % 100 < 40, throttle: frame < 100 ? 0.1 : 0, steer: frame % 80 < 40 ? 0.1 : -0.1, gift: frame % 90 === 0, horn: frame % 120 === 0 }))
      firstEvents.push(...stepSimulation(first, controls, FRAME, layout))
      secondEvents.push(...stepSimulation(second, controls, FRAME, layout))
    }
    expect(first).toEqual(second)
    expect(firstEvents).toEqual(secondEvents)
    expect(layout).toEqual(before)
    expect(untouched).toEqual(initial)
    expect(finite(first)).toBe(true)
    expect(finite(firstEvents)).toBe(true)
  })
})

describe('Twin candy guns, cooldown, and storage bounds', () => {
  it.each([0, Math.PI / 2])('fires two real forward projectiles from separate muzzles at yaw %s', (yaw) => {
    const layout = arena({ playerStart: { x: 0, z: 0, yaw } })
    const state = playing(layout)
    const events = stepSimulation(state, input({ shoot: true }), 0.001, layout)
    const candies = state.projectiles.filter((item) => item.kind === 'candy')
    expect(candies).toHaveLength(2)
    expect(new Set(candies.map((item) => item.id)).size).toBe(2)
    expect(new Set(candies.map((item) => item.ownerId)).size).toBe(1)
    expect(candies[0].ownerId).not.toBe('')
    expect(state.shotsFired).toBe(2)
    expect(state.cooldownShoot).toBeGreaterThan(CANDY_FIRE_INTERVAL - 0.002)
    expect(state.cooldownShoot).toBeLessThanOrEqual(CANDY_FIRE_INTERVAL)
    expect(events.filter((event) => event.type === 'candy-fired').length).toBeGreaterThan(0)
    for (const candy of candies) {
      const forward = candy.x * Math.sin(yaw) + candy.z * Math.cos(yaw)
      const sideways = candy.x * Math.cos(yaw) - candy.z * Math.sin(yaw)
      expect(forward).toBeGreaterThanOrEqual(2.55 - 0.01)
      expect(forward).toBeLessThan(2.7)
      expect(Math.abs(sideways)).toBeCloseTo(0.65, 2)
      expect(candy.y).toBeCloseTo(1.2, 2)
      expect(Math.hypot(candy.vx, candy.vy, candy.vz)).toBeCloseTo(40, 0)
      expect(candy.vx * Math.sin(yaw) + candy.vz * Math.cos(yaw)).toBeGreaterThan(39)
      expect(candy.duration).toBeCloseTo(1.5, 1)
    }
    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
    expect(state.delivered).toBe(0)
    expect(finite(candies)).toBe(true)
  })

  it('enforces cooldown for held input, then fires another complete twin volley with unique IDs', () => {
    const layout = arena()
    const state = playing(layout)
    stepSimulation(state, input({ shoot: true }), FRAME, layout)
    const firstIds = state.projectiles.map((item) => item.id)
    const early = advance(state, layout, CANDY_FIRE_INTERVAL / 2, input({ shoot: true }))
    expect(early.filter((event) => event.type === 'candy-fired')).toEqual([])
    expect(state.shotsFired).toBe(2)
    advance(state, layout, state.cooldownShoot + FRAME)
    stepSimulation(state, input({ shoot: true }), FRAME, layout)
    expect(state.shotsFired).toBe(4)
    expect(state.projectiles).toHaveLength(4)
    expect(new Set(state.projectiles.map((item) => item.id)).size).toBe(4)
    expect(state.projectiles.filter((item) => !firstIds.includes(item.id))).toHaveLength(2)
  })

  it('supports continuous fire at the documented interval and expires missed projectiles', () => {
    const layout = arena()
    const state = playing(layout)
    // Cooldown is sampled on real 1/120-second physics ticks. 0.28 seconds
    // therefore needs 34 ticks; retain eleven complete volleys as the assertion.
    const volleyTicks = Math.ceil(CANDY_FIRE_INTERVAL / FRAME)
    advance(state, layout, (1 + 10 * volleyTicks) * FRAME, input({ shoot: true }))
    expect(state.shotsFired).toBe(22)
    expect(state.projectiles.length).toBeLessThanOrEqual(PROJECTILE_LIMIT)
    expect(state.projectiles.every((item) => item.elapsed <= item.duration)).toBe(true)
    const shots = state.shotsFired
    advance(state, layout, 2)
    expect(state.projectiles).toEqual([])
    expect(state.shotsFired).toBe(shots)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
  })

  it.each([PROJECTILE_LIMIT - 1, PROJECTILE_LIMIT])('never overfills a pool of %s projectiles or emits a partial twin volley', (count) => {
    const layout = arena()
    const state = playing(layout)
    state.nextProjectileId = PROJECTILE_LIMIT + 1
    state.projectiles = Array.from({ length: count }, (_, index) => projectile('candy', { id: `existing-${index}`, x: 200, z: 200, vz: 0 }))
    const nextId = state.nextProjectileId
    const events = stepSimulation(state, input({ shoot: true }), FRAME, layout)
    expect(state.projectiles).toHaveLength(count)
    expect(state.projectiles.length).toBeLessThanOrEqual(PROJECTILE_LIMIT)
    expect(state.shotsFired).toBe(0)
    expect(state.nextProjectileId).toBe(nextId)
    expect(events.filter((event) => event.type === 'candy-fired')).toEqual([])
  })

  it.each([0, -1, Number.NaN, Infinity, -Infinity])('does not shoot, damage, expire projectiles, or run combat cooldowns for invalid dt %s', (dt) => {
    const layout = arena()
    const state = playing(layout)
    stepSimulation(state, input({ shoot: true }), FRAME, layout)
    state.damageCooldown = 1
    const before = copy(state)
    expect(stepSimulation(state, input({ shoot: true }), dt, layout)).toEqual([])
    expect(state).toEqual(before)
  })

  it.each([undefined, false, 1, 'true', null])('only accepts boolean true as shoot input, not %j', (shoot) => {
    const layout = arena()
    const state = playing(layout)
    const controls = { ...IDLE, shoot } as unknown as ControlInput
    const events = stepSimulation(state, controls, FRAME, layout)
    expect(state.projectiles).toEqual([])
    expect(state.shotsFired).toBe(0)
    expect(events.filter((event) => event.type === 'candy-fired')).toEqual([])
  })
})

describe('Swept projectiles, occlusion, and protected children', () => {
  it('does not tunnel through a regular goblin during a high-speed projectile step or award duplicate tag points', () => {
    const layout = arena({ goblins: [{ x: 0, z: 6 }] })
    const state = playing(layout)
    state.projectiles = [projectile('candy'), projectile('candy', { id: 'second-candy' })]
    const events = stepSimulation(state, IDLE, 0.02, layout)
    expect(state.goblins[0].tagged).toBe(true)
    expect(state.goblins[0].hp).toBe(0)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
    expect(events.filter((event) => event.type === 'goblin-tagged').map((event) => event.id)).toEqual([state.goblins[0].id])
    advance(state, layout, 2)
    expect(state.score).toBe(150)
  })

  it.each(['candy', 'snowball'] satisfies ProjectileKind[])('stops a swept %s at the nearest thin building', (kind) => {
    const layout = arena({ buildings: [{ x: 0, z: 4, width: 6, depth: 0.01, height: 6, color: 0x355f54, label: 'TOY SHOP' }], goblins: [{ x: 0, z: 8 }] })
    const state = playing(layout)
    state.projectiles = [projectile(kind, { z: kind === 'candy' ? 0 : 8 })]
    const events = stepSimulation(state, IDLE, 0.02, layout)
    expect(state.projectiles).toEqual([])
    expect(state.goblins[0].tagged).toBe(false)
    expect(state.goblins[0].hp).toBe(1)
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.score).toBe(0)
    expect(events.filter((event) => event.type === 'goblin-tagged' || event.type === 'car-damaged')).toEqual([])
  })

  it('hits a goblin before a later wall instead of testing occluders in array order', () => {
    const layout = arena({ buildings: [{ x: 0, z: 10, width: 6, depth: 0.01, height: 6, color: 0x355f54, label: 'TOY SHOP' }], goblins: [{ x: 0, z: 6 }] })
    const state = playing(layout)
    state.projectiles = [projectile('candy')]
    const events = stepSimulation(state, IDLE, 0.02, layout)
    expect(state.goblins[0].tagged).toBe(true)
    expect(state.goblinsTagged).toBe(1)
    expect(events.filter((event) => event.type === 'goblin-tagged')).toHaveLength(1)
  })

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('cannot place a real candy muzzle past a thin blocking wall at yaw %s', (yaw) => {
    const x = Math.sin(yaw)
    const z = Math.cos(yaw)
    const layout = arena({
      playerStart: { x: 0, z: 0, yaw },
      goblins: [{ x: x * 5, z: z * 5 }],
      buildings: [{ x: x * 2, z: z * 2, width: Math.abs(x) > 0.5 ? 0.01 : 6, depth: Math.abs(z) > 0.5 ? 0.01 : 6, height: 6, color: 0x355f54, label: 'TOY SHOP' }],
    })
    const state = playing(layout)
    const events = stepSimulation(state, input({ shoot: true }), 0.1, layout)
    expect(state.shotsFired).toBe(2)
    expect(state.projectiles).toEqual([])
    expect(state.goblins[0].hp).toBe(1)
    expect(state.goblins[0].tagged).toBe(false)
    expect(state.goblinsTagged).toBe(0)
    expect(state.score).toBe(0)
    expect(events.filter((event) => event.type === 'goblin-hit' || event.type === 'goblin-tagged')).toEqual([])
  })

  it.each([
    { kind: 'candy' as const, y: 1.2 }, { kind: 'snowball' as const, y: 1.2 },
    { kind: 'candy' as const, y: 50 }, { kind: 'snowball' as const, y: 50 },
  ])('fizzles a swept $kind at height $y in a protected child zone without damaging anyone', ({ kind, y }) => {
    const layout = arena({ children: [{ x: 0, z: 6 }], goblins: [{ x: 0, z: 10 }] })
    const state = playing(layout)
    const child = copy(state.children[0])
    state.projectiles = [projectile(kind, { y, z: kind === 'candy' ? 0 : 10 })]
    const events = stepSimulation(state, IDLE, 0.02, layout)
    expect(state.children[0]).toEqual(child)
    expectProtected(state.children[0])
    expect(state.projectiles).toEqual([])
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.goblins[0].hp).toBe(1)
    expect(state.goblins[0].tagged).toBe(false)
    expect(state.delivered).toBe(0)
    expect(state.score).toBe(0)
    expect(events.filter((event) => event.type === 'car-damaged' || event.type === 'goblin-hit' || event.type === 'goblin-tagged')).toEqual([])
  })

  it('keeps watch delivery independent of candy firing, including a safe received-child wave', () => {
    const layout = arena({ children: [{ x: 8, z: 6 }] })
    const state = playing(layout)
    const events = advance(state, layout, 1.2, input({ shoot: true, gift: true }))
    expect(events.filter((event) => event.type === 'gift-thrown')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'gift-delivered')).toHaveLength(1)
    expect(state.delivered).toBe(1)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 1)
    expect(state.shotsFired).toBeGreaterThan(2)
    expect(state.children[0].received).toBe(true)
    expect(state.children[0].wave).toBeGreaterThan(0)
    expectProtected(state.children[0])
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.goblinsTagged).toBe(0)
  })
})

describe('Five-hit guarded giants and aimed snowball retaliation', () => {
  it('requires five distinct candy hits, with one damage per projectile and one final tag reward', () => {
    const layout = arena({ goblins: [{ x: 0, z: 6, kind: 'big' }] })
    const state = playing(layout)
    state.goblins[0].attackCooldown = RUN_SECONDS + 1
    const events: GameEvent[] = []
    for (let hit = 1; hit <= BIG_GOBLIN_HP; hit += 1) {
      state.projectiles = [projectile('candy', { id: `candy-hit-${hit}` })]
      events.push(...stepSimulation(state, IDLE, 0.02, layout))
      expect(state.goblins[0].hp).toBe(BIG_GOBLIN_HP - hit)
      expect(state.goblins[0].tagged).toBe(hit === BIG_GOBLIN_HP)
      expect(state.goblinsTagged).toBe(hit === BIG_GOBLIN_HP ? 1 : 0)
      expect(state.score).toBe(hit === BIG_GOBLIN_HP ? 150 : 0)
    }
    expect(events.filter((event) => event.type === 'goblin-hit')).toHaveLength(BIG_GOBLIN_HP)
    expect(events.filter((event) => event.type === 'goblin-tagged')).toHaveLength(1)
  })

  it('makes both natural twin-gun projectiles count as separate giant hits, never a six-hit double reward', () => {
    const layout = arena({ goblins: [{ x: 0, z: 12, kind: 'big' }] })
    const state = playing(layout)
    state.goblins[0].attackCooldown = RUN_SECONDS + 1
    const events: GameEvent[] = []
    for (const expectedHp of [3, 1, 0]) {
      events.push(...stepSimulation(state, input({ shoot: true }), FRAME, layout))
      events.push(...advance(state, layout, 0.6))
      expect(state.goblins[0].hp).toBe(expectedHp)
    }
    expect(state.shotsFired).toBe(6)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
    expect(events.filter((event) => event.type === 'goblin-hit')).toHaveLength(5)
    expect(events.filter((event) => event.type === 'goblin-tagged')).toHaveLength(1)
  })

  it('cannot horn-tag or bumper-tag a giant, and the giant soft-blocks the car instead of disappearing', () => {
    const layout = arena({ goblins: [{ x: 0, z: 6, kind: 'big' }] })
    const state = playing(layout)
    state.goblins[0].attackCooldown = RUN_SECONDS + 1
    const events = stepSimulation(state, input({ horn: true }), FRAME, layout)
    state.player.vz = 25
    events.push(...advance(state, layout, 2, input({ throttle: 1, horn: true })))
    expect(state.goblins[0]).toMatchObject({ hp: BIG_GOBLIN_HP, tagged: false, x: 0, z: 6 })
    expect(state.player.z).toBeLessThan(6)
    expect(state.goblinsTagged).toBe(0)
    expect(state.score).toBe(0)
    expect(events.filter((event) => event.type === 'goblin-tagged' || event.type === 'goblin-hit')).toEqual([])
    expect(finite(state)).toBe(true)
  })

  it('keeps the main-street giant parked and cannot hit the initial spawn outside its 30-unit attack range', () => {
    const layout = createCityLayout()
    const state = playing(layout)
    const giants = state.goblins.filter((goblin) => goblin.kind === 'big').map((goblin) => ({ id: goblin.id, x: goblin.x, z: goblin.z }))
    const events = advance(state, layout, 8)
    for (const giant of giants) expect(state.goblins.find((goblin) => goblin.id === giant.id)).toMatchObject(giant)
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.projectiles).toEqual([])
    expect(state.goblinsTagged).toBe(0)
    expect(events.filter((event) => event.type === 'car-damaged')).toEqual([])
  })

  it('aims a real snowball towards the car at about 14 units/sec from giant height', () => {
    const layout = arena({ goblins: [{ x: 6, z: 18, kind: 'big' }] })
    const state = playing(layout)
    let ball: ProjectileState | undefined
    for (let frame = 0; frame < (BIG_GOBLIN_FIRE_INTERVAL + 0.2) / FRAME && !ball; frame += 1) {
      stepSimulation(state, IDLE, FRAME, layout)
      ball = state.projectiles.find((item) => item.kind === 'snowball')
    }
    expect(ball, 'A guard in range must emit a real aimed projectile').toBeDefined()
    expect(ball!.ownerId).toBe(state.goblins[0].id)
    expect(ball!.y).toBeGreaterThan(1.6)
    expect(ball!.y).toBeLessThan(2.3)
    expect(ball!.vx).toBeLessThan(0)
    expect(ball!.vz).toBeLessThan(0)
    expect(ball!.vy).toBeLessThan(0)
    expect(Math.hypot(ball!.vx, ball!.vy, ball!.vz)).toBeGreaterThan(13)
    expect(Math.hypot(ball!.vx, ball!.vy, ball!.vz)).toBeLessThan(15)
    expect(Math.abs(ball!.vx * 18 - ball!.vz * 6)).toBeLessThan(1)
    expect(finite(ball)).toBe(true)
  })

  it.each([{ distance: BIG_GOBLIN_RANGE, attacks: true }, { distance: BIG_GOBLIN_RANGE + 0.01, attacks: false }])('respects the exact giant range at $distance units', ({ distance, attacks }) => {
    const layout = arena({ goblins: [{ x: 0, z: distance, kind: 'big' }] })
    const state = playing(layout)
    let emitted = false
    for (let frame = 0; frame < (BIG_GOBLIN_FIRE_INTERVAL + 0.2) / FRAME; frame += 1) {
      stepSimulation(state, IDLE, FRAME, layout)
      emitted ||= state.projectiles.some((item) => item.kind === 'snowball')
    }
    expect(emitted).toBe(attacks)
    if (!attacks) expect(state.carHp).toBe(MAX_CAR_HP)
  })

  it('fires no faster than every 2.2 seconds and never reuses live snowball IDs', () => {
    const layout = arena({ goblins: [{ x: 0, z: 20, kind: 'big' }] })
    const state = playing(layout)
    const created = new Map<string, number>()
    for (let frame = 0; frame < BIG_GOBLIN_FIRE_INTERVAL * 3 / FRAME; frame += 1) {
      stepSimulation(state, IDLE, FRAME, layout)
      for (const ball of state.projectiles.filter((item) => item.kind === 'snowball')) if (!created.has(ball.id)) created.set(ball.id, state.elapsed)
      expect(state.projectiles.length).toBeLessThanOrEqual(PROJECTILE_LIMIT)
    }
    const times = [...created.values()]
    expect(times.length).toBeGreaterThanOrEqual(2)
    expect(times.length).toBeLessThanOrEqual(4)
    for (let index = 1; index < times.length; index += 1) expect(times[index] - times[index - 1]).toBeGreaterThanOrEqual(BIG_GOBLIN_FIRE_INTERVAL - FRAME * 2)
  })

  it('does not retaliate through a building that blocks line of sight', () => {
    const layout = arena({ goblins: [{ x: 0, z: 20, kind: 'big' }], buildings: [{ x: 0, z: 10, width: 8, depth: 2, height: 6, color: 0x355f54, label: 'TOY SHOP' }] })
    const state = playing(layout)
    const events = advance(state, layout, BIG_GOBLIN_FIRE_INTERVAL * 3)
    expect(state.projectiles).toEqual([])
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.goblins[0].hp).toBe(BIG_GOBLIN_HP)
    expect(events.filter((event) => event.type === 'car-damaged')).toEqual([])
  })
})

describe('Candy or bumper protesters and required mission goals', () => {
  it('remains immune to a front-facing horn without phantom tag counts or damage', () => {
    const layout = arena({ goblins: [{ x: 0, z: 8, kind: 'protester' }, { x: 60, z: 60, kind: 'protester' }] })
    const state = playing(layout)
    expect(state.protesterGoal).toBe(PROTESTER_GOAL)
    const hp = state.goblins[0].hp
    const events = advance(state, layout, 2, input({ horn: true }))
    expect(state.goblins[0].hp).toBe(hp)
    expect(state.goblins[0].tagged).toBe(false)
    expect(state.protestersTagged).toBe(0)
    expect(state.goblinsTagged).toBe(0)
    expect(state.score).toBe(0)
    expect(events.filter((event) => event.type === 'goblin-hit' || event.type === 'goblin-tagged')).toEqual([])
  })

  it('clears a one-HP protester with a natural candy volley, counts both goals once, and never repeats the 150-point reward', () => {
    const layout = arena({ goblins: [{ x: 0, z: 8, kind: 'protester' }, { x: 60, z: 60, kind: 'protester' }] })
    const state = playing(layout)
    expect(state.goblins[0].hp).toBe(1)
    expect(state.protesterGoal).toBe(PROTESTER_GOAL)
    const events = stepSimulation(state, input({ shoot: true }), FRAME, layout)
    events.push(...advance(state, layout, 0.6))
    expect(state.goblins[0]).toMatchObject({ hp: 0, tagged: true })
    expect(state.goblins[1]).toMatchObject({ hp: 1, tagged: false })
    expect(state.protestersTagged).toBe(1)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
    expect(state.shotsFired).toBe(2)
    expect(state.player).toMatchObject({ x: 0, z: 0 })
    expect(state.watchesLeft).toBe(INITIAL_WATCHES)
    expect(events.filter((event) => event.type === 'goblin-hit')).toHaveLength(1)
    const tagged = events.filter((event) => event.type === 'goblin-tagged')
    expect(tagged).toHaveLength(1)
    expect(tagged[0].id).toBe(state.goblins[0].id)
    expect(tagged[0].message).toMatch(/placard.*candy-tagged/i)
    const later = advance(state, layout, 3, input({ shoot: true, horn: true }))
    expect(later.filter((event) => event.type === 'goblin-tagged')).toEqual([])
    expect(state.protestersTagged).toBe(1)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
  })

  it('still fizzles protester-bound candy at a protected child while independently delivering the child a watch', () => {
    const layout = arena({ children: [{ x: 0, z: 6 }], goblins: [{ x: 0, z: 10, kind: 'protester' }, { x: 60, z: 60, kind: 'protester' }] })
    const state = playing(layout)
    const events = stepSimulation(state, input({ shoot: true, gift: true }), FRAME, layout)
    events.push(...advance(state, layout, 1.2))
    expect(state.goblins[0]).toMatchObject({ hp: 1, tagged: false })
    expect(state.protestersTagged).toBe(0)
    expect(state.goblinsTagged).toBe(0)
    expect(state.shotsFired).toBe(2)
    expect(state.projectiles).toEqual([])
    expect(state.delivered).toBe(1)
    expect(state.watchesLeft).toBe(INITIAL_WATCHES - 1)
    expect(state.score).toBe(100)
    expect(state.carHp).toBe(MAX_CAR_HP)
    expect(state.children[0].received).toBe(true)
    expect(state.children[0].wave).toBeGreaterThan(0)
    expectProtected(state.children[0])
    expect(events.filter((event) => event.type === 'gift-delivered')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'goblin-hit' || event.type === 'goblin-tagged' || event.type === 'car-damaged')).toEqual([])
  })

  it('counts a real bumper contact once in both the protester and total-goblin objectives', () => {
    const layout = arena({ goblins: [{ x: 0, z: 8, kind: 'protester' }, { x: 60, z: 60, kind: 'protester' }] })
    const state = playing(layout)
    const events = advance(state, layout, 2, input({ throttle: 1 }))
    expect(state.goblins[0]).toMatchObject({ tagged: true, hp: 0 })
    expect(state.protestersTagged).toBe(1)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
    const tagged = events.filter((event) => event.type === 'goblin-tagged')
    expect(tagged).toHaveLength(1)
    expect(tagged[0].message).toMatch(/placard.*bumper-tagged/i)
    Object.assign(state.player, { x: state.goblins[0].x, z: state.goblins[0].z, vx: 0, vz: 0 })
    advance(state, layout, 3, input({ horn: true, shoot: true }))
    expect(state.protestersTagged).toBe(1)
    expect(state.goblinsTagged).toBe(1)
    expect(state.score).toBe(150)
  })

  it.each([0, 1])('cannot win with eight gifts/eight tags while only %s of two protesters is cleared', (cleared) => {
    const layout = arena({ goblins: [{ x: 60, z: 30, kind: 'protester' }, { x: 60, z: 60, kind: 'protester' }] })
    const state = playing(layout)
    state.delivered = GIFT_GOAL
    state.goblinsTagged = GOBLIN_GOAL
    state.protestersTagged = cleared
    const events = stepSimulation(state, IDLE, FRAME, layout)
    expect(state.phase).toBe('playing')
    expect(events.filter((event) => event.type === 'won')).toEqual([])
  })

  it.each(['bumper', 'candy'] as const)('wins the actual eight-actor city after real gifts, five-hit giants, and protesters cleared by %s, at exactly 2,000 points', (method) => {
    const layout = createCityLayout()
    const state = playing(layout)
    // Isolate mission completion from retaliation. Separate tests above exercise
    // actual snowballs; all defeats and gifts here still use simulation actions.
    state.goblins.forEach((goblin) => { goblin.attackCooldown = RUN_SECONDS + 1 })
    const events: GameEvent[] = []
    for (const child of state.children.slice(0, GIFT_GOAL)) events.push(...deliver(state, layout, child))
    expect(state.phase).toBe('playing')
    for (const goblin of state.goblins.filter((item) => item.kind !== 'protester')) {
      if (goblin.kind === 'big') {
        Object.assign(state.player, { x: goblin.x, z: goblin.z - 10, yaw: 0, vx: 0, vz: 0 })
        for (let volley = 0; volley < 3; volley += 1) {
          events.push(...stepSimulation(state, input({ shoot: true }), FRAME, layout))
          events.push(...advance(state, layout, 0.6))
        }
      } else {
        Object.assign(state.player, { x: goblin.x, z: goblin.z, vx: 0, vz: 0 })
        events.push(...stepSimulation(state, IDLE, FRAME, layout))
      }
      expect(goblin.tagged).toBe(true)
    }
    expect(state.goblinsTagged).toBe(GOBLIN_GOAL - PROTESTER_GOAL)
    expect(state.protestersTagged).toBe(0)
    expect(state.phase).toBe('playing')
    for (const goblin of state.goblins.filter((item) => item.kind === 'protester')) {
      if (method === 'candy') {
        Object.assign(state.player, { x: goblin.x, z: goblin.z - 8, yaw: 0, vx: 0, vz: 0 })
        events.push(...stepSimulation(state, input({ shoot: true }), FRAME, layout))
        events.push(...advance(state, layout, 0.6))
      } else {
        Object.assign(state.player, { x: goblin.x, z: goblin.z, vx: 0, vz: 0 })
        events.push(...stepSimulation(state, IDLE, FRAME, layout))
      }
      expect(goblin.tagged).toBe(true)
    }
    expect(state).toMatchObject({ phase: 'won', delivered: GIFT_GOAL, goblinsTagged: GOBLIN_GOAL, protestersTagged: PROTESTER_GOAL, carHp: MAX_CAR_HP })
    expect(state.score).toBe(GIFT_GOAL * 100 + GOBLIN_GOAL * 150)
    expect(state.score).toBe(2_000)
    expect(events.filter((event) => event.type === 'won')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'gift-delivered')).toHaveLength(GIFT_GOAL)
    expect(events.filter((event) => event.type === 'goblin-tagged')).toHaveLength(GOBLIN_GOAL)
    const protesterIds = state.goblins.filter((goblin) => goblin.kind === 'protester').map((goblin) => goblin.id)
    const protesterEvents = events.filter((event) => event.type === 'goblin-tagged' && protesterIds.includes(event.id ?? ''))
    expect(protesterEvents).toHaveLength(PROTESTER_GOAL)
    expect(protesterEvents.every((event) => event.message.includes(`${method}-tagged`))).toBe(true)
    expect(state.children.every((child) => !('hp' in child) && !('health' in child))).toBe(true)
  })
})

describe('Car HP, damage immunity, game over, and reset', () => {
  it('applies 15 HP from a swept incoming snowball, not once per overlap/substep', () => {
    const layout = arena()
    const state = playing(layout)
    state.projectiles = [projectile('snowball', { z: 6 })]
    const events = stepSimulation(state, IDLE, 0.1, layout)
    expect(state.carHp).toBe(MAX_CAR_HP - SNOWBALL_DAMAGE)
    expect(state.damageCooldown).toBeGreaterThan(0)
    expect(events.filter((event) => event.type === 'car-damaged')).toHaveLength(1)
    expect(state.projectiles).toEqual([])
    advance(state, layout, 1)
    expect(state.carHp).toBe(85)
  })

  it('absorbs simultaneous impacts during damage cooldown and allows a later genuine impact', () => {
    const layout = arena()
    const state = playing(layout)
    state.projectiles = [projectile('snowball', { id: 'snowball-one', z: 6 }), projectile('snowball', { id: 'snowball-two', z: 6 })]
    const events = stepSimulation(state, IDLE, 0.1, layout)
    expect(state.carHp).toBe(85)
    expect(events.filter((event) => event.type === 'car-damaged')).toHaveLength(1)
    expect(state.projectiles).toEqual([])
    advance(state, layout, state.damageCooldown + FRAME)
    state.projectiles = [projectile('snowball', { id: 'snowball-later', z: 6 })]
    const later = stepSimulation(state, IDLE, 0.1, layout)
    expect(state.carHp).toBe(70)
    expect(later.filter((event) => event.type === 'car-damaged')).toHaveLength(1)
  })

  it('lets actual giant snowballs end a parked run after seven 15-HP hits, without negative HP or duplicate endings', () => {
    const layout = arena({ goblins: [{ x: 0, z: 16, kind: 'big' }] })
    const state = playing(layout)
    const events = advance(state, layout, 22)
    expect(state.carHp).toBe(0)
    expect(state.phase).toBe('gameover')
    expect(state.player.vx).toBe(0)
    expect(state.player.vz).toBe(0)
    expect(events.filter((event) => event.type === 'car-damaged')).toHaveLength(Math.ceil(MAX_CAR_HP / SNOWBALL_DAMAGE))
    expect(events.filter((event) => event.type === 'gameover')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'won' || event.type === 'timeout')).toEqual([])
    expect(state.player).toMatchObject({ x: 0, z: 0 })
    expect(state.goblins[0]).toMatchObject({ hp: BIG_GOBLIN_HP, tagged: false })
    const ended = copy(state)
    expect(advance(state, layout, 3, input({ shoot: true, gift: true, horn: true, throttle: 1 }))).toEqual([])
    expect(state).toEqual(ended)
  })

  it('clamps a lethal impact to zero HP instead of negative HP', () => {
    const layout = arena()
    const state = playing(layout)
    state.carHp = 10
    Object.assign(state.player, { vx: 3, vz: 4 })
    state.projectiles = [projectile('snowball', { z: 6 })]
    const events = stepSimulation(state, IDLE, 0.1, layout)
    expect(state.carHp).toBe(0)
    expect(state.phase).toBe('gameover')
    expect(state.player.vx).toBe(0)
    expect(state.player.vz).toBe(0)
    expect(events.filter((event) => event.type === 'gameover')).toHaveLength(1)
  })

  it.each([{ hp: 150, expected: MAX_CAR_HP }, { hp: -15, expected: 0 }, { hp: Number.NaN, expected: MAX_CAR_HP }, { hp: Infinity, expected: MAX_CAR_HP }])('sanitizes active car HP $hp to $expected without producing non-finite state', ({ hp, expected }) => {
    const layout = arena()
    const state = playing(layout)
    state.carHp = hp
    stepSimulation(state, IDLE, FRAME, layout)
    expect(state.carHp).toBe(expected)
    expect(finite(state)).toBe(true)
    if (expected === 0) expect(state.phase).toBe('gameover')
  })

  it.each([0, RUN_SECONDS])('gives zero HP priority over completed mission goals and timeout at elapsed %s', (elapsed) => {
    const layout = arena()
    const state = playing(layout)
    Object.assign(state, { elapsed, carHp: 0, delivered: GIFT_GOAL, goblinsTagged: GOBLIN_GOAL, protestersTagged: PROTESTER_GOAL, protesterGoal: PROTESTER_GOAL })
    const events = stepSimulation(state, input({ shoot: true, gift: true }), FRAME, layout)
    expect(state.phase).toBe('gameover')
    expect(state.carHp).toBe(0)
    expect(events.filter((event) => event.type === 'gameover')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'won' || event.type === 'timeout' || event.type === 'candy-fired')).toEqual([])
  })

  it.each(['candy first', 'snowball first'] as const)('prioritizes a same-frame lethal snowball over the final candy defeat and mission completion: %s', (order) => {
    const layout = arena({ goblins: [{ x: 0, z: 6, kind: 'big' }] })
    const state = playing(layout)
    Object.assign(state, { carHp: 10, delivered: GIFT_GOAL, goblinsTagged: GOBLIN_GOAL - 1, elapsed: RUN_SECONDS - 0.02 })
    state.goblins[0].hp = 1
    state.goblins[0].attackCooldown = RUN_SECONDS + 1
    const candy = projectile('candy', { id: 'last-candy' })
    const snowball = projectile('snowball', { id: 'lethal-snowball', z: 6 })
    state.projectiles = order === 'candy first' ? [candy, snowball] : [snowball, candy]
    const events = stepSimulation(state, IDLE, 0.02, layout)
    expect(state.carHp).toBe(0)
    expect(state.phase).toBe('gameover')
    expect(events.filter((event) => event.type === 'gameover')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'won' || event.type === 'timeout')).toEqual([])
  })

  it.each(['intro', 'paused', 'won', 'timeout', 'gameover'] satisfies GamePhase[])('freezes projectiles, HP, all combat cooldowns, and enemy attacks in %s', (phase) => {
    const layout = arena({ goblins: [{ x: 0, z: 20, kind: 'big' }] })
    const state = playing(layout)
    stepSimulation(state, input({ shoot: true }), FRAME, layout)
    Object.assign(state, { phase, carHp: 55, damageCooldown: 1 })
    const before = copy(state)
    expect(advance(state, layout, 3, input({ shoot: true, gift: true, horn: true, throttle: 1 }))).toEqual([])
    expect(state).toEqual(before)
  })

  it('creates a fresh full-health run with no old bullets, fire cooldown, protester counts, or damaged enemy state', () => {
    const layout = createCityLayout()
    const old = playing(layout)
    stepSimulation(old, input({ shoot: true }), FRAME, layout)
    Object.assign(old, { carHp: 0, phase: 'gameover', damageCooldown: 1, protestersTagged: 1 })
    old.goblins[1].hp = 1
    const ended = copy(old)
    pauseSimulation(old)
    resumeSimulation(old)
    startSimulation(old)
    expect(old).toEqual(ended)
    const fresh = createSimulation(layout)
    expect(fresh).toMatchObject({ phase: 'intro', elapsed: 0, carHp: MAX_CAR_HP, damageCooldown: 0, cooldownShoot: 0, projectiles: [], shotsFired: 0, protestersTagged: 0, protesterGoal: PROTESTER_GOAL })
    expect(fresh.goblins[1].hp).toBe(BIG_GOBLIN_HP)
    expect(fresh.projectiles).not.toBe(old.projectiles)
    expect(fresh.goblins[1]).not.toBe(old.goblins[1])
  })

  it('never reads, persists, resets, or overwrites the v1 workspace during combat, game over, or a new run', () => {
    const previous = localStorage.getItem(STORAGE_KEY)
    const workspace = createInitialState()
    workspace.batches[0].name = 'Keep the existing workshop intact during combat'
    workspace.tasks[0].done = true
    const raw = JSON.stringify(workspace)
    const batches = copy(INITIAL_BATCHES)
    const tasks = copy(INITIAL_TASKS)
    localStorage.setItem(STORAGE_KEY, raw)
    const read = vi.spyOn(Storage.prototype, 'getItem')
    const write = vi.spyOn(Storage.prototype, 'setItem')
    const remove = vi.spyOn(Storage.prototype, 'removeItem')
    const clear = vi.spyOn(Storage.prototype, 'clear')
    try {
      const layout = arena({ goblins: [{ x: 0, z: 16, kind: 'big' }] })
      const state = playing(layout)
      advance(state, layout, 22)
      expect(state.phase).toBe('gameover')
      const fresh = playing(layout)
      advance(fresh, layout, 2, input({ shoot: true }))
      expect(read).not.toHaveBeenCalled()
      expect(write).not.toHaveBeenCalled()
      expect(remove).not.toHaveBeenCalled()
      expect(clear).not.toHaveBeenCalled()
      expect(localStorage.getItem(STORAGE_KEY)).toBe(raw)
      expect(INITIAL_BATCHES).toEqual(batches)
      expect(INITIAL_TASKS).toEqual(tasks)
    } finally {
      read.mockRestore()
      write.mockRestore()
      remove.mockRestore()
      clear.mockRestore()
      if (previous === null) localStorage.removeItem(STORAGE_KEY)
      else localStorage.setItem(STORAGE_KEY, previous)
    }
  })
})
