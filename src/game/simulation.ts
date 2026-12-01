import { GIFT_GOAL, GOBLIN_GOAL, INITIAL_WATCHES, RUN_SECONDS } from './types'
import type {
  ChildState, CityLayout, ControlInput, GameEvent, GameEventType, GoblinState,
  PlayerState, Simulation,
} from './types'

const MAX_DT = 0.1
const PHYSICS_DT = 1 / 120
const CAR_RADIUS = 1.4
const CHILD_SAFETY_RADIUS = 3.8
const TAG_RADIUS = 2.7
const HORN_RANGE = 9
const GIFT_RANGE = 16
const GIFT_COOLDOWN = 0.8
const HORN_COOLDOWN = 1.5
const GIFT_DURATION = 0.9
const SKIN = 0.001
const EPSILON = 1e-9

interface Contact {
  time: number
  nx: number
  nz: number
  protectedChild: boolean
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value))
}

function axis(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, -1, 1) : 0
}

function wrapYaw(yaw: number): number {
  return ((yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
}

function worldLimit(layout: CityLayout, radius = CAR_RADIUS): number {
  const size = Number.isFinite(layout.size) && layout.size > 0 ? layout.size : 210
  return Math.max(0, size / 2 - radius)
}

function nearestRoad(lines: number[], coordinate: number): number | null {
  let result: number | null = null
  let distance = Infinity
  for (const line of lines) {
    const nextDistance = Math.abs(line - coordinate)
    if (Number.isFinite(line) && nextDistance < distance) {
      result = line
      distance = nextDistance
    }
  }
  return result
}

function initialGoblinHeading(layout: CityLayout, x: number, z: number, index: number): number {
  const vertical = nearestRoad(layout.roadLines, x)
  const horizontal = nearestRoad(layout.roadLines, z)
  const verticalDistance = vertical === null ? Infinity : Math.abs(x - vertical)
  const horizontalDistance = horizontal === null ? Infinity : Math.abs(z - horizontal)
  return verticalDistance <= horizontalDistance
    ? (index % 2 === 0 ? 0 : Math.PI)
    : (index % 2 === 0 ? Math.PI / 2 : -Math.PI / 2)
}

export function createSimulation(layout: CityLayout): Simulation {
  const state: Simulation = {
    phase: 'intro',
    elapsed: 0,
    player: {
      x: Number.isFinite(layout.playerStart.x) ? layout.playerStart.x : 0,
      z: Number.isFinite(layout.playerStart.z) ? layout.playerStart.z : 0,
      yaw: Number.isFinite(layout.playerStart.yaw) ? wrapYaw(layout.playerStart.yaw) : 0,
      vx: 0,
      vz: 0,
    },
    goblins: layout.goblins.map((goblin, index) => ({
      id: `goblin-${index + 1}`,
      x: goblin.x,
      z: goblin.z,
      heading: initialGoblinHeading(layout, goblin.x, goblin.z, index),
      tagged: false,
    })),
    children: layout.children.map((child, index) => ({
      id: `child-${index + 1}`,
      x: child.x,
      z: child.z,
      received: false,
      wave: 0,
    })),
    gifts: [],
    cooldownGift: 0,
    cooldownHorn: 0,
    watchesLeft: INITIAL_WATCHES,
    score: 0,
    delivered: 0,
    goblinsTagged: 0,
    lastMessage: `Deliver ${GIFT_GOAL} golden watch gifts and tag ${GOBLIN_GOAL} mischievous goblins. Neighbors are protected!`,
    nextGiftId: 1,
  }
  separatePlayer(state, layout)
  return state
}

export function startSimulation(state: Simulation): void {
  if (state.phase !== 'intro') return
  state.phase = 'playing'
  state.lastMessage = 'Holiday run started! E gives watches; F honks to tag goblins.'
}

export function pauseSimulation(state: Simulation): void {
  if (state.phase === 'playing') state.phase = 'paused'
}

export function resumeSimulation(state: Simulation): void {
  if (state.phase === 'paused') state.phase = 'playing'
}

export function nearestRecipient(
  state: Simulation, maxDistance = Infinity,
): { child: ChildState; distance: number } | null {
  if (Number.isNaN(maxDistance) || maxDistance < 0) return null
  let nearest: { child: ChildState; distance: number } | null = null
  for (const child of state.children) {
    if (child.received || state.gifts.some((gift) => gift.targetId === child.id)) continue
    const distance = Math.hypot(child.x - state.player.x, child.z - state.player.z)
    if (!Number.isFinite(distance) || distance > maxDistance) continue
    if (nearest === null || distance < nearest.distance) nearest = { child, distance }
  }
  return nearest
}

function emit(
  state: Simulation, events: GameEvent[], type: GameEventType,
  x: number, y: number, z: number, message: string, id?: string,
): void {
  events.push(id === undefined ? { type, x, y, z, message } : { type, x, y, z, message, id })
  state.lastMessage = message
}

function respondToContact(player: PlayerState, nx: number, nz: number, protectedChild: boolean): number {
  const incoming = player.vx * nx + player.vz * nz
  if (incoming >= 0) return 0
  const tangentGrip = protectedChild ? 0.9 : 0.75
  const bounce = protectedChild ? 0 : 0.15
  player.vx = (player.vx - nx * incoming) * tangentGrip - nx * incoming * bounce
  player.vz = (player.vz - nz * incoming) * tangentGrip - nz * incoming * bounce
  return -incoming
}

/** Recover an overlapping spawn/test position without ever changing an NPC. */
function separatePlayer(state: Simulation, layout: CityLayout): void {
  const player = state.player
  const limit = worldLimit(layout)
  for (let pass = 0; pass < 12; pass += 1) {
    let changed = false
    const x = clamp(player.x, -limit, limit)
    const z = clamp(player.z, -limit, limit)
    if (x !== player.x) {
      respondToContact(player, x < player.x ? -1 : 1, 0, false)
      player.x = x
      changed = true
    }
    if (z !== player.z) {
      respondToContact(player, 0, z < player.z ? -1 : 1, false)
      player.z = z
      changed = true
    }
    for (const building of layout.buildings) {
      const minX = building.x - building.width / 2 - CAR_RADIUS
      const maxX = building.x + building.width / 2 + CAR_RADIUS
      const minZ = building.z - building.depth / 2 - CAR_RADIUS
      const maxZ = building.z + building.depth / 2 + CAR_RADIUS
      if (player.x <= minX || player.x >= maxX || player.z <= minZ || player.z >= maxZ) continue
      const distances = [player.x - minX, maxX - player.x, player.z - minZ, maxZ - player.z]
      const face = distances.indexOf(Math.min(...distances))
      if (face === 0) { player.x = minX - SKIN; respondToContact(player, -1, 0, false) }
      else if (face === 1) { player.x = maxX + SKIN; respondToContact(player, 1, 0, false) }
      else if (face === 2) { player.z = minZ - SKIN; respondToContact(player, 0, -1, false) }
      else { player.z = maxZ + SKIN; respondToContact(player, 0, 1, false) }
      changed = true
    }
    for (const child of state.children) {
      const dx = player.x - child.x
      const dz = player.z - child.z
      const distance = Math.hypot(dx, dz)
      if (distance >= CHILD_SAFETY_RADIUS) continue
      const nx = distance > EPSILON ? dx / distance : -Math.sin(player.yaw)
      const nz = distance > EPSILON ? dz / distance : -Math.cos(player.yaw)
      player.x = child.x + nx * (CHILD_SAFETY_RADIUS + SKIN)
      player.z = child.z + nz * (CHILD_SAFETY_RADIUS + SKIN)
      respondToContact(player, nx, nz, true)
      changed = true
    }
    if (!changed) break
  }
}

function sweepBox(
  player: PlayerState, dx: number, dz: number,
  minX: number, maxX: number, minZ: number, maxZ: number,
): Contact | null {
  if (Math.abs(dx) < EPSILON && (player.x <= minX || player.x >= maxX)) return null
  if (Math.abs(dz) < EPSILON && (player.z <= minZ || player.z >= maxZ)) return null
  const xEnter = Math.abs(dx) < EPSILON ? -Infinity : ((dx > 0 ? minX : maxX) - player.x) / dx
  const xExit = Math.abs(dx) < EPSILON ? Infinity : ((dx > 0 ? maxX : minX) - player.x) / dx
  const zEnter = Math.abs(dz) < EPSILON ? -Infinity : ((dz > 0 ? minZ : maxZ) - player.z) / dz
  const zExit = Math.abs(dz) < EPSILON ? Infinity : ((dz > 0 ? maxZ : minZ) - player.z) / dz
  const time = Math.max(xEnter, zEnter)
  if (time < -EPSILON || time > 1 || time > Math.min(xExit, zExit)) return null
  return {
    time: Math.max(0, time),
    nx: xEnter >= zEnter ? (dx > 0 ? -1 : 1) : 0,
    nz: xEnter >= zEnter ? 0 : (dz > 0 ? -1 : 1),
    protectedChild: false,
  }
}

function sweepChild(player: PlayerState, dx: number, dz: number, child: ChildState): Contact | null {
  const ox = player.x - child.x
  const oz = player.z - child.z
  const a = dx * dx + dz * dz
  if (a < EPSILON) return null
  const b = 2 * (ox * dx + oz * dz)
  const c = ox * ox + oz * oz - CHILD_SAFETY_RADIUS * CHILD_SAFETY_RADIUS
  if (b >= 0 && c >= 0) return null
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return null
  const time = (-b - Math.sqrt(discriminant)) / (2 * a)
  if (time < -EPSILON || time > 1) return null
  const nx = (ox + dx * Math.max(0, time)) / CHILD_SAFETY_RADIUS
  const nz = (oz + dz * Math.max(0, time)) / CHILD_SAFETY_RADIUS
  if (dx * nx + dz * nz >= -EPSILON) return null
  return { time: Math.max(0, time), nx, nz, protectedChild: true }
}

function movePlayer(state: Simulation, layout: CityLayout, dt: number, events: GameEvent[]): void {
  const player = state.player
  separatePlayer(state, layout)
  let remaining = dt
  const limit = worldLimit(layout)
  for (let slide = 0; slide < 5 && remaining > EPSILON; slide += 1) {
    const dx = player.vx * remaining
    const dz = player.vz * remaining
    let hit: Contact | null = null
    const consider = (contact: Contact | null): void => {
      if (contact !== null && (hit === null || contact.time < hit.time)) hit = contact
    }
    if (dx > 0 && player.x + dx > limit) consider({ time: (limit - player.x) / dx, nx: -1, nz: 0, protectedChild: false })
    if (dx < 0 && player.x + dx < -limit) consider({ time: (-limit - player.x) / dx, nx: 1, nz: 0, protectedChild: false })
    if (dz > 0 && player.z + dz > limit) consider({ time: (limit - player.z) / dz, nx: 0, nz: -1, protectedChild: false })
    if (dz < 0 && player.z + dz < -limit) consider({ time: (-limit - player.z) / dz, nx: 0, nz: 1, protectedChild: false })
    for (const building of layout.buildings) {
      consider(sweepBox(player, dx, dz,
        building.x - building.width / 2 - CAR_RADIUS, building.x + building.width / 2 + CAR_RADIUS,
        building.z - building.depth / 2 - CAR_RADIUS, building.z + building.depth / 2 + CAR_RADIUS))
    }
    for (const child of state.children) consider(sweepChild(player, dx, dz, child))
    // TypeScript cannot narrow assignments made inside the local consider callback.
    const contact = hit as Contact | null
    if (contact === null) {
      player.x += dx
      player.z += dz
      break
    }
    player.x += dx * contact.time + contact.nx * SKIN
    player.z += dz * contact.time + contact.nz * SKIN
    const impactSpeed = respondToContact(player, contact.nx, contact.nz, contact.protectedChild)
    if (!contact.protectedChild && impactSpeed > 4 && !events.some((event) => event.type === 'collision')) {
      emit(state, events, 'collision', player.x, 0.7, player.z, 'Soft bumper! Slow down and steer clear of buildings and snowbanks.')
    }
    remaining *= 1 - contact.time
  }
  separatePlayer(state, layout)
}

function drive(state: Simulation, input: ControlInput, dt: number, layout: CityLayout, events: GameEvent[]): void {
  const player = state.player
  const fx = Math.sin(player.yaw)
  const fz = Math.cos(player.yaw)
  let forward = player.vx * fx + player.vz * fz
  let sideways = player.vx * fz - player.vz * fx
  const acceleration = input.throttle * (input.throttle * forward < 0 ? 38 : 25)
  const drag = input.handbrake ? 1.9 : (input.throttle === 0 ? 1.2 : 0.22)
  const damping = Math.exp(-drag * dt)
  forward = clamp((forward + acceleration * dt) * damping, -9, 25)
  sideways *= damping
  player.vx = fx * forward + fz * sideways
  player.vz = fz * forward - fx * sideways
  const steering = input.steer * 2.05 * clamp(Math.abs(forward) / 7, 0, 1)
    * (forward < 0 ? -1 : 1) * (input.handbrake ? 1.6 : 1)
  player.yaw = wrapYaw(player.yaw + steering * dt)
  const nextFx = Math.sin(player.yaw)
  const nextFz = Math.cos(player.yaw)
  const nextForward = player.vx * nextFx + player.vz * nextFz
  const nextSideways = (player.vx * nextFz - player.vz * nextFx) * Math.exp(-(input.handbrake ? 1.2 : 9) * dt)
  player.vx = nextFx * nextForward + nextFz * nextSideways
  player.vz = nextFz * nextForward - nextFx * nextSideways
  const speed = Math.hypot(player.vx, player.vz)
  const maximum = nextForward < 0 ? 9 : 25
  if (speed > maximum) {
    player.vx *= maximum / speed
    player.vz *= maximum / speed
  }
  movePlayer(state, layout, dt, events)
}

function direction(heading: number): { x: number; z: number } {
  return Math.abs(Math.sin(heading)) > 0.5
    ? { x: Math.sin(heading) > 0 ? 1 : -1, z: 0 }
    : { x: 0, z: Math.cos(heading) > 0 ? 1 : -1 }
}

function fleeingHeading(goblin: GoblinState, player: PlayerState): number {
  let heading = goblin.heading
  let best = -Infinity
  for (const candidate of [heading, heading + Math.PI / 2, heading - Math.PI / 2, heading + Math.PI]) {
    const vector = direction(candidate)
    const distanceGain = vector.x * (goblin.x - player.x) + vector.z * (goblin.z - player.z)
    if (distanceGain > best + EPSILON) { best = distanceGain; heading = wrapYaw(candidate) }
  }
  return heading
}

/** Cardinal street routes turn only when crossing a junction; no random or hidden route state. */
function moveGoblins(state: Simulation, layout: CityLayout, dt: number): void {
  const limit = worldLimit(layout, 3)
  state.goblins.forEach((goblin, index) => {
    if (goblin.tagged) return
    let vector = direction(goblin.heading)
    const horizontal = vector.x !== 0
    const fleeing = Math.hypot(goblin.x - state.player.x, goblin.z - state.player.z) < 16
    if (fleeing) {
      const away = horizontal ? goblin.x - state.player.x : goblin.z - state.player.z
      if (Math.abs(away) > 0.8) {
        goblin.heading = horizontal ? (away > 0 ? Math.PI / 2 : -Math.PI / 2) : (away > 0 ? 0 : -Math.PI)
        vector = direction(goblin.heading)
      }
    }
    const distance = (fleeing ? 4.2 : 2.2) * dt
    const street = nearestRoad(layout.roadLines, horizontal ? goblin.z : goblin.x)
    if (street !== null) {
      if (horizontal) goblin.z += clamp(street - goblin.z, -distance, distance)
      else goblin.x += clamp(street - goblin.x, -distance, distance)
    }
    const from = horizontal ? goblin.x : goblin.z
    const to = from + (horizontal ? vector.x : vector.z) * distance
    let crossing: { line: number; index: number; fraction: number } | null = null
    layout.roadLines.forEach((line, roadIndex) => {
      if ((from < line && to >= line) || (from > line && to <= line)) {
        const fraction = (line - from) / (to - from)
        if (crossing === null || fraction < crossing.fraction) crossing = { line, index: roadIndex, fraction }
      }
    })
    const junction = crossing as { line: number; index: number; fraction: number } | null
    if (junction !== null) {
      if (horizontal) goblin.x = junction.line
      else goblin.z = junction.line
      goblin.heading = fleeing ? fleeingHeading(goblin, state.player)
        : wrapYaw(goblin.heading + ((index + junction.index + Math.floor(state.elapsed / 8)) % 3 - 1) * Math.PI / 2)
      vector = direction(goblin.heading)
      goblin.x += vector.x * distance * (1 - junction.fraction)
      goblin.z += vector.z * distance * (1 - junction.fraction)
    } else {
      goblin.x += vector.x * distance
      goblin.z += vector.z * distance
    }
    if (Math.abs(goblin.x) > limit || Math.abs(goblin.z) > limit) {
      goblin.x = clamp(goblin.x, -limit, limit)
      goblin.z = clamp(goblin.z, -limit, limit)
      goblin.heading = wrapYaw(goblin.heading + Math.PI)
    }
  })
}

function tagGoblins(state: Simulation, events: GameEvent[], horn: boolean): void {
  const fx = Math.sin(state.player.yaw)
  const fz = Math.cos(state.player.yaw)
  for (const goblin of state.goblins) {
    if (goblin.tagged) continue
    const dx = goblin.x - state.player.x
    const dz = goblin.z - state.player.z
    const distance = Math.hypot(dx, dz)
    const inRange = horn
      ? distance <= HORN_RANGE && dx * fx + dz * fz >= distance * 0.55
      : distance <= TAG_RADIUS
    if (!inRange) continue
    goblin.tagged = true
    state.goblinsTagged += 1
    state.score += 150
    emit(state, events, 'goblin-tagged', goblin.x, 1, goblin.z,
      `Goblin playfully tagged! +150 (${state.goblinsTagged}/${GOBLIN_GOAL})`, goblin.id)
  }
}

function throwGift(state: Simulation, events: GameEvent[]): void {
  if (state.watchesLeft <= 0 || state.cooldownGift > EPSILON) return
  const recipient = nearestRecipient(state, GIFT_RANGE)
  if (recipient === null) return
  const start = { x: state.player.x, y: 1.3, z: state.player.z }
  const gift = {
    id: `gift-${state.nextGiftId}`,
    ...start,
    start,
    targetId: recipient.child.id,
    elapsed: 0,
    duration: GIFT_DURATION,
  }
  state.nextGiftId += 1
  state.watchesLeft -= 1
  state.cooldownGift = GIFT_COOLDOWN
  state.gifts.push(gift)
  emit(state, events, 'gift-thrown', gift.x, gift.y, gift.z, 'A golden watch gift is on its way!', gift.id)
}

function advanceGifts(state: Simulation, dt: number, events: GameEvent[]): void {
  for (let index = 0; index < state.gifts.length;) {
    const gift = state.gifts[index]
    const child = state.children.find((candidate) => candidate.id === gift.targetId)
    if (child === undefined) { state.gifts.splice(index, 1); continue }
    gift.elapsed = Math.min(gift.duration, gift.elapsed + dt)
    const progress = clamp(gift.elapsed / gift.duration, 0, 1)
    gift.x = gift.start.x + (child.x - gift.start.x) * progress
    gift.z = gift.start.z + (child.z - gift.start.z) * progress
    gift.y = gift.start.y + (1.3 - gift.start.y) * progress + Math.sin(progress * Math.PI) * 3.5
    if (gift.elapsed + EPSILON < gift.duration) { index += 1; continue }
    state.gifts.splice(index, 1)
    if (child.received) continue
    child.received = true
    child.wave = 2
    state.delivered += 1
    state.score += 100
    emit(state, events, 'gift-delivered', child.x, 1.3, child.z,
      `Golden watch delivered! +100 (${state.delivered}/${GIFT_GOAL})`, child.id)
  }
}

function finishIfNeeded(state: Simulation, events: GameEvent[]): boolean {
  if (state.delivered >= GIFT_GOAL && state.goblinsTagged >= GOBLIN_GOAL) {
    state.phase = 'won'
    emit(state, events, 'won', state.player.x, 1.3, state.player.z,
      'Holiday mission complete! Watch gifts delivered and goblins tagged.')
    return true
  }
  if (state.elapsed >= RUN_SECONDS - EPSILON) {
    state.elapsed = RUN_SECONDS
    state.phase = 'timeout'
    emit(state, events, 'timeout', state.player.x, 1.3, state.player.z,
      `Time's up! ${state.delivered}/${GIFT_GOAL} watch gifts and ${state.goblinsTagged}/${GOBLIN_GOAL} goblin tags.`)
    return true
  }
  return false
}

/** Mutates only the supplied simulation. Inactive phases and invalid time steps are strict no-ops. */
export function stepSimulation(
  state: Simulation, input: ControlInput, dt: number, layout: CityLayout,
): GameEvent[] {
  if (state.phase !== 'playing' || !Number.isFinite(dt) || dt <= 0) return []
  const events: GameEvent[] = []
  if (finishIfNeeded(state, events)) return events
  const controls: ControlInput = {
    throttle: axis(input?.throttle),
    steer: axis(input?.steer),
    handbrake: input?.handbrake === true,
    gift: input?.gift === true,
    horn: input?.horn === true,
  }
  const frameTime = Math.min(dt, MAX_DT, RUN_SECONDS - state.elapsed)
  const steps = Math.ceil(frameTime / PHYSICS_DT)
  const substep = frameTime / steps
  for (let step = 0; step < steps; step += 1) {
    state.elapsed = Math.min(RUN_SECONDS, state.elapsed + substep)
    state.cooldownGift = Math.max(0, state.cooldownGift - substep)
    state.cooldownHorn = Math.max(0, state.cooldownHorn - substep)
    for (const child of state.children) child.wave = Math.max(0, child.wave - substep)
    // Existing gifts fly independently of driving; new gifts start at exactly y=1.3, elapsed=0.
    advanceGifts(state, substep, events)
    tagGoblins(state, events, false)
    if (controls.horn && state.cooldownHorn <= EPSILON) {
      state.cooldownHorn = HORN_COOLDOWN
      tagGoblins(state, events, true)
    }
    if (controls.gift) throwGift(state, events)
    drive(state, controls, substep, layout, events)
    moveGoblins(state, layout, substep)
    tagGoblins(state, events, false)
    if (finishIfNeeded(state, events)) break
  }
  return events
}
