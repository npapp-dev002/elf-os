import {
  BIG_GOBLIN_FIRE_INTERVAL, BIG_GOBLIN_HP, BIG_GOBLIN_RANGE, CANDY_FIRE_INTERVAL,
  GIFT_GOAL, GOBLIN_GOAL, INITIAL_WATCHES, MAX_CAR_HP, PROJECTILE_LIMIT,
  PROTESTER_GOAL, RUN_SECONDS, SNOWBALL_DAMAGE,
} from './types'
import type {
  ChildState, CityLayout, ControlInput, GameEvent, GameEventType, GoblinState,
  PlayerState, Point2, Point3, ProjectileKind, ProjectileState, Simulation,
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
const BIG_BODY_RADIUS = 2.1
const BIG_CAR_RADIUS = CAR_RADIUS + BIG_BODY_RADIUS
const CANDY_SPEED = 40
const SNOWBALL_SPEED = 14
const CANDY_DURATION = 1.5
const SNOWBALL_DURATION = 3
const DAMAGE_INVULNERABILITY = 0.35
const CONTACT_FEEDBACK_INTERVAL = 0.8
const SKIN = 0.001
const EPSILON = 1e-9

interface Contact {
  time: number
  nx: number
  nz: number
  protectedChild: boolean
  goblinId?: string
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
  let bigIndex = 0
  const protesterGoal = Math.min(PROTESTER_GOAL, layout.goblins.filter((goblin) => goblin.kind === 'protester').length)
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
    goblins: layout.goblins.map((goblin, index) => {
      const kind = goblin.kind ?? 'regular'
      const maxHp = kind === 'big' ? BIG_GOBLIN_HP : 1
      return {
        id: `goblin-${index + 1}`,
        x: goblin.x,
        z: goblin.z,
        heading: initialGoblinHeading(layout, goblin.x, goblin.z, index),
        tagged: false,
        kind,
        hp: maxHp,
        maxHp,
        attackCooldown: kind === 'big' ? 0.65 + bigIndex++ * 0.45 : 0,
        contactCooldown: 0,
      }
    }),
    children: layout.children.map((child, index) => ({
      id: `child-${index + 1}`,
      x: child.x,
      z: child.z,
      received: false,
      wave: 0,
    })),
    gifts: [],
    projectiles: [],
    carHp: MAX_CAR_HP,
    damageCooldown: 0,
    cooldownShoot: 0,
    protestersTagged: 0,
    protesterGoal,
    shotsFired: 0,
    cooldownGift: 0,
    cooldownHorn: 0,
    watchesLeft: INITIAL_WATCHES,
    score: 0,
    delivered: 0,
    goblinsTagged: 0,
    lastMessage: `Restore Christmas: ${GIFT_GOAL} watch gifts and ${GOBLIN_GOAL} goblins. Candy clears giant guards; placards need the bumper. Neighbors are protected!`,
    nextGiftId: 1,
    nextProjectileId: 1,
  }
  separatePlayer(state, layout)
  return state
}

export function startSimulation(state: Simulation): void {
  if (state.phase !== 'intro') return
  state.phase = 'playing'
  state.lastMessage = 'Holiday run started! E gives watches; F tags regular goblins. Use candy on giants and the bumper on placards.'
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

function separateDisk(player: PlayerState, center: Point2, radius: number, protectedChild: boolean): boolean {
  const dx = player.x - center.x
  const dz = player.z - center.z
  const distance = Math.hypot(dx, dz)
  if (distance >= radius) return false
  const nx = distance > EPSILON ? dx / distance : -Math.sin(player.yaw)
  const nz = distance > EPSILON ? dz / distance : -Math.cos(player.yaw)
  player.x = center.x + nx * (radius + SKIN)
  player.z = center.z + nz * (radius + SKIN)
  respondToContact(player, nx, nz, protectedChild)
  return true
}

/** Resolve pre-existing overlaps without ever changing an NPC. */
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
    for (const goblin of state.goblins) {
      if (goblin.kind === 'big' && !goblin.tagged && goblin.hp > 0) {
        if (separateDisk(player, goblin, BIG_CAR_RADIUS, false)) changed = true
      }
    }
    for (const child of state.children) {
      if (separateDisk(player, child, CHILD_SAFETY_RADIUS, true)) changed = true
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

function sweepDisk(
  player: Point2, dx: number, dz: number, center: Point2, radius: number,
  protectedChild: boolean, goblinId?: string,
): Contact | null {
  const ox = player.x - center.x
  const oz = player.z - center.z
  const a = dx * dx + dz * dz
  if (a < EPSILON) return null
  const b = 2 * (ox * dx + oz * dz)
  const c = ox * ox + oz * oz - radius * radius
  if (b >= 0 && c >= 0) return null
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return null
  const time = (-b - Math.sqrt(discriminant)) / (2 * a)
  if (time < -EPSILON || time > 1) return null
  const nx = (ox + dx * Math.max(0, time)) / radius
  const nz = (oz + dz * Math.max(0, time)) / radius
  if (dx * nx + dz * nz >= -EPSILON) return null
  return { time: Math.max(0, time), nx, nz, protectedChild, goblinId }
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
    for (const child of state.children) consider(sweepDisk(player, dx, dz, child, CHILD_SAFETY_RADIUS, true))
    for (const goblin of state.goblins) {
      if (goblin.kind === 'big' && !goblin.tagged && goblin.hp > 0) {
        consider(sweepDisk(player, dx, dz, goblin, BIG_CAR_RADIUS, false, goblin.id))
      }
    }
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
    const guard = contact.goblinId === undefined ? undefined : state.goblins.find((goblin) => goblin.id === contact.goblinId)
    if (guard !== undefined && impactSpeed > 1 && guard.contactCooldown <= EPSILON) {
      guard.contactCooldown = CONTACT_FEEDBACK_INTERVAL
      emit(state, events, 'collision', player.x, 0.7, player.z, 'Giant guard blocks the road! Five candy hits clear the way.', guard.id)
    } else if (guard === undefined && !contact.protectedChild && impactSpeed > 4 && !events.some((event) => event.type === 'collision')) {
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
    if (goblin.tagged || goblin.kind !== 'regular') return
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

function tagGoblin(state: Simulation, events: GameEvent[], goblin: GoblinState): void {
  if (goblin.tagged) return
  goblin.tagged = true
  goblin.hp = 0
  goblin.attackCooldown = 0
  state.goblinsTagged += 1
  if (goblin.kind === 'protester') state.protestersTagged += 1
  state.score += 150
  const message = goblin.kind === 'big' ? 'Giant guard cleared with candy!'
    : goblin.kind === 'protester' ? 'Placard goblin bumper-tagged!' : 'Goblin playfully tagged!'
  emit(state, events, 'goblin-tagged', goblin.x, goblin.kind === 'big' ? 2 : 1, goblin.z,
    `${message} +150 (${state.goblinsTagged}/${GOBLIN_GOAL}) Christmas cheer returns!`, goblin.id)
}

function tagGoblins(state: Simulation, events: GameEvent[], horn: boolean): void {
  const fx = Math.sin(state.player.yaw)
  const fz = Math.cos(state.player.yaw)
  for (const goblin of state.goblins) {
    if (goblin.tagged || goblin.kind === 'big' || (horn && goblin.kind === 'protester')) continue
    const dx = goblin.x - state.player.x
    const dz = goblin.z - state.player.z
    const distance = Math.hypot(dx, dz)
    const inRange = horn
      ? distance <= HORN_RANGE && dx * fx + dz * fz >= distance * 0.55
      : distance <= TAG_RADIUS
    if (!inRange) continue
    tagGoblin(state, events, goblin)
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

function projectileRadius(kind: ProjectileKind): number {
  return kind === 'candy' ? 0.16 : 0.32
}

function addProjectile(
  state: Simulation, kind: ProjectileKind, start: Point3, velocity: Point3, ownerId: string,
): ProjectileState | null {
  if (state.projectiles.length >= PROJECTILE_LIMIT) return null
  const projectile: ProjectileState = {
    id: `projectile-${state.nextProjectileId}`,
    kind,
    ...start,
    vx: velocity.x,
    vy: velocity.y,
    vz: velocity.z,
    elapsed: 0,
    duration: kind === 'candy' ? CANDY_DURATION : SNOWBALL_DURATION,
    ownerId,
  }
  state.nextProjectileId += 1
  state.projectiles.push(projectile)
  return projectile
}

function fireCandy(state: Simulation, layout: CityLayout, events: GameEvent[]): void {
  if (state.cooldownShoot > EPSILON || state.projectiles.length + 2 > PROJECTILE_LIMIT) return
  const fx = Math.sin(state.player.yaw)
  const fz = Math.cos(state.player.yaw)
  const muzzle = { x: state.player.x + fx * 2.55, y: 1.2, z: state.player.z + fz * 2.55 }
  const velocity = { x: fx * CANDY_SPEED, y: 0, z: fz * CANDY_SPEED }
  const shotStart = (side: number): Point3 => {
    const start = { x: muzzle.x + fz * side, y: muzzle.y, z: muzzle.z - fx * side }
    const base = { x: state.player.x, y: muzzle.y, z: state.player.z }
    const delta = { x: start.x - base.x, y: 0, z: start.z - base.z }
    const wall = buildingShotTime(layout, base, delta, projectileRadius('candy'))
    if (wall === null) return start
    // A long barrel cannot place a shot beyond a thin wall. Start inside the blocking
    // surface instead, so the ordinary projectile sweep fizzles it before actor damage.
    const fraction = Math.min(1, wall + SKIN / Math.hypot(delta.x, delta.z))
    return { x: base.x + delta.x * fraction, y: base.y, z: base.z + delta.z * fraction }
  }
  const left = addProjectile(state, 'candy', shotStart(-0.65), velocity, 'player')
  addProjectile(state, 'candy', shotStart(0.65), velocity, 'player')
  state.cooldownShoot = CANDY_FIRE_INTERVAL
  state.shotsFired += 2
  emit(state, events, 'candy-fired', muzzle.x, muzzle.y, muzzle.z, 'Twin candy volley!', left?.id)
}

/** Slab intersections include a projectile born inside a solid: it fizzles at time zero. */
function segmentBoxTime(start: Point3, delta: Point3, minimum: Point3, maximum: Point3): number | null {
  let enter = 0
  let exit = 1
  for (const coordinate of ['x', 'y', 'z'] as const) {
    const movement = delta[coordinate]
    if (Math.abs(movement) < EPSILON) {
      if (start[coordinate] < minimum[coordinate] || start[coordinate] > maximum[coordinate]) return null
      continue
    }
    const first = (minimum[coordinate] - start[coordinate]) / movement
    const second = (maximum[coordinate] - start[coordinate]) / movement
    enter = Math.max(enter, Math.min(first, second))
    exit = Math.min(exit, Math.max(first, second))
    if (enter > exit) return null
  }
  return enter
}

/** Relative swept cylinders account for the car and regular goblins moving during the shot's step. */
function segmentCylinderTime(
  start: Point3, delta: Point3, center: Point2, radius: number, minY: number, maxY: number,
  motionX = 0, motionZ = 0,
): number | null {
  const ox = start.x - center.x
  const oz = start.z - center.z
  const dx = delta.x - motionX
  const dz = delta.z - motionZ
  const a = dx * dx + dz * dz
  const b = ox * dx + oz * dz
  const c = ox * ox + oz * oz - radius * radius
  let enter = 0
  let exit = 1
  if (a < EPSILON) {
    if (c > 0) return null
  } else {
    const discriminant = b * b - a * c
    if (discriminant < 0) return null
    const root = Math.sqrt(discriminant)
    enter = Math.max(enter, (-b - root) / a)
    exit = Math.min(exit, (-b + root) / a)
  }
  if (Math.abs(delta.y) < EPSILON) {
    if (start.y < minY || start.y > maxY) return null
  } else {
    const first = (minY - start.y) / delta.y
    const second = (maxY - start.y) / delta.y
    enter = Math.max(enter, Math.min(first, second))
    exit = Math.min(exit, Math.max(first, second))
  }
  return enter <= exit ? enter : null
}

function buildingShotTime(layout: CityLayout, start: Point3, delta: Point3, radius: number): number | null {
  let nearest: number | null = null
  for (const building of layout.buildings) {
    const time = segmentBoxTime(start, delta,
      { x: building.x - building.width / 2 - radius, y: -radius, z: building.z - building.depth / 2 - radius },
      { x: building.x + building.width / 2 + radius, y: building.height + radius, z: building.z + building.depth / 2 + radius })
    if (time !== null && (nearest === null || time < nearest)) nearest = time
  }
  return nearest
}

function environmentShotTime(layout: CityLayout, projectile: ProjectileState, delta: Point3): number | null {
  const radius = projectileRadius(projectile.kind)
  const limit = worldLimit(layout, radius)
  let time = buildingShotTime(layout, projectile, delta, radius)
  const consider = (candidate: number): void => {
    if (candidate >= 0 && candidate <= 1 && (time === null || candidate < time)) time = candidate
  }
  if (Math.abs(projectile.x) > limit || Math.abs(projectile.z) > limit || projectile.y < radius) return 0
  if (delta.x > 0 && projectile.x + delta.x > limit) consider((limit - projectile.x) / delta.x)
  if (delta.x < 0 && projectile.x + delta.x < -limit) consider((-limit - projectile.x) / delta.x)
  if (delta.z > 0 && projectile.z + delta.z > limit) consider((limit - projectile.z) / delta.z)
  if (delta.z < 0 && projectile.z + delta.z < -limit) consider((-limit - projectile.z) / delta.z)
  if (delta.y < 0 && projectile.y + delta.y < radius) consider((radius - projectile.y) / delta.y)
  return time
}

function hitGoblinWithCandy(state: Simulation, events: GameEvent[], goblin: GoblinState, impact: Point3): void {
  if (goblin.tagged) return
  if (goblin.kind === 'protester') {
    if (goblin.contactCooldown <= EPSILON) {
      goblin.contactCooldown = CONTACT_FEEDBACK_INTERVAL
      emit(state, events, 'goblin-hit', impact.x, impact.y, impact.z, 'Candy fizzles on the placard! This goblin requires a bumper tag.', goblin.id)
    }
    return
  }
  goblin.hp = clamp(goblin.hp - 1, 0, goblin.maxHp)
  emit(state, events, 'goblin-hit', impact.x, impact.y, impact.z,
    goblin.kind === 'big' ? `Giant guard candy hit! ${goblin.hp}/${goblin.maxHp} guard HP.` : 'Candy tagged a regular goblin!', goblin.id)
  if (goblin.hp === 0) tagGoblin(state, events, goblin)
}

function damageCar(state: Simulation, events: GameEvent[], impact: Point3): void {
  if (state.damageCooldown > EPSILON || state.carHp <= 0) return
  state.carHp = clamp(state.carHp - SNOWBALL_DAMAGE, 0, MAX_CAR_HP)
  state.damageCooldown = DAMAGE_INVULNERABILITY
  emit(state, events, 'car-damaged', impact.x, impact.y, impact.z,
    `Snowball hit! ${state.carHp}/${MAX_CAR_HP} car HP remaining.`, 'player')
}

function advanceProjectiles(
  state: Simulation, layout: CityLayout, dt: number, events: GameEvent[],
  previousPlayer: Point2, previousGoblins: Point2[],
): void {
  for (let index = 0; index < state.projectiles.length;) {
    const projectile = state.projectiles[index]
    const flightTime = Math.min(dt, projectile.duration - projectile.elapsed)
    if (flightTime <= EPSILON) { state.projectiles.splice(index, 1); continue }
    const portion = flightTime / dt
    const delta = { x: projectile.vx * flightTime, y: projectile.vy * flightTime, z: projectile.vz * flightTime }
    const radius = projectileRadius(projectile.kind)
    let hitTime = environmentShotTime(layout, projectile, delta)
    let hitGoblin: GoblinState | null = null
    let hitCar = false
    // Child protection wins tied intersections. Shots fizzle, and children have no combat state.
    for (const child of state.children) {
      const time = segmentCylinderTime(projectile, delta, child, CHILD_SAFETY_RADIUS + radius, -Infinity, Infinity)
      if (time !== null && (hitTime === null || time < hitTime)) hitTime = time
    }
    if (projectile.kind === 'candy') {
      state.goblins.forEach((goblin, goblinIndex) => {
        if (goblin.tagged || goblin.hp <= 0) return
        const previous = previousGoblins[goblinIndex]
        const bodyRadius = goblin.kind === 'big' ? BIG_BODY_RADIUS : (goblin.kind === 'protester' ? 1.2 : 1.05)
        const height = goblin.kind === 'big' ? 3.8 : 2.2
        const time = segmentCylinderTime(projectile, delta, previous, bodyRadius + radius, -radius, height + radius,
          (goblin.x - previous.x) * portion, (goblin.z - previous.z) * portion)
        if (time !== null && (hitTime === null || time < hitTime - EPSILON)) {
          hitTime = time
          hitGoblin = goblin
        }
      })
    } else {
      const time = segmentCylinderTime(projectile, delta, previousPlayer, CAR_RADIUS + radius, -radius, 1.7 + radius,
        (state.player.x - previousPlayer.x) * portion, (state.player.z - previousPlayer.z) * portion)
      if (time !== null && (hitTime === null || time < hitTime - EPSILON)) {
        hitTime = time
        hitCar = true
      }
    }
    // TypeScript does not narrow assignments from the actor iteration callback.
    const goblin = hitGoblin as GoblinState | null
    const fraction = hitTime === null ? 1 : hitTime
    projectile.x += delta.x * fraction
    projectile.y += delta.y * fraction
    projectile.z += delta.z * fraction
    projectile.elapsed += flightTime * fraction
    if (hitTime !== null) {
      state.projectiles.splice(index, 1)
      if (goblin !== null) hitGoblinWithCandy(state, events, goblin, projectile)
      if (hitCar) damageCar(state, events, projectile)
      if (state.carHp <= 0) return
    } else if (projectile.elapsed >= projectile.duration - EPSILON) {
      state.projectiles.splice(index, 1)
    } else index += 1
  }
}

function attackWithSnowballs(state: Simulation, layout: CityLayout): void {
  for (const goblin of state.goblins) {
    if (goblin.kind !== 'big' || goblin.tagged || goblin.hp <= 0) continue
    const dx = state.player.x - goblin.x
    const dz = state.player.z - goblin.z
    const distance = Math.hypot(dx, dz)
    if (distance > BIG_GOBLIN_RANGE) continue
    goblin.heading = Math.atan2(dx, dz)
    if (goblin.attackCooldown > EPSILON || state.projectiles.length >= PROJECTILE_LIMIT) continue
    const start = { x: goblin.x, y: 2, z: goblin.z }
    const delta = { x: dx, y: 0.8 - start.y, z: dz }
    if (buildingShotTime(layout, start, delta, projectileRadius('snowball')) !== null) continue
    const scale = SNOWBALL_SPEED / Math.hypot(delta.x, delta.y, delta.z)
    addProjectile(state, 'snowball', start, { x: delta.x * scale, y: delta.y * scale, z: delta.z * scale }, goblin.id)
    goblin.attackCooldown = BIG_GOBLIN_FIRE_INTERVAL
  }
}

function finishIfNeeded(state: Simulation, events: GameEvent[]): boolean {
  // Defeat always outranks objectives and the clock, including simultaneous final-step hits.
  if (state.carHp <= 0) {
    state.carHp = 0
    state.player.vx = 0
    state.player.vz = 0
    state.phase = 'gameover'
    emit(state, events, 'gameover', state.player.x, 0.8, state.player.z,
      'Car stopped at 0 HP. Restart for a fresh Christmas rescue!', 'player')
    return true
  }
  if (state.delivered >= GIFT_GOAL && state.goblinsTagged >= GOBLIN_GOAL && state.protestersTagged >= state.protesterGoal) {
    state.phase = 'won'
    emit(state, events, 'won', state.player.x, 1.3, state.player.z,
      'Christmas restored! Watch gifts delivered, giant guards cleared, and placards bumper-tagged.')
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
  state.carHp = Number.isFinite(state.carHp) ? clamp(state.carHp, 0, MAX_CAR_HP) : MAX_CAR_HP
  if ((state.carHp <= 0 || state.elapsed >= RUN_SECONDS - EPSILON) && finishIfNeeded(state, events)) return events
  const controls: ControlInput = {
    throttle: axis(input?.throttle),
    steer: axis(input?.steer),
    handbrake: input?.handbrake === true,
    gift: input?.gift === true,
    horn: input?.horn === true,
    shoot: input?.shoot === true,
  }
  const frameTime = Math.min(dt, MAX_DT, RUN_SECONDS - state.elapsed)
  const steps = Math.ceil(frameTime / PHYSICS_DT)
  const substep = frameTime / steps
  for (let step = 0; step < steps; step += 1) {
    state.elapsed = Math.min(RUN_SECONDS, state.elapsed + substep)
    state.cooldownGift = Math.max(0, state.cooldownGift - substep)
    state.cooldownHorn = Math.max(0, state.cooldownHorn - substep)
    state.cooldownShoot = Math.max(0, state.cooldownShoot - substep)
    state.damageCooldown = Math.max(0, state.damageCooldown - substep)
    for (const goblin of state.goblins) {
      goblin.attackCooldown = Math.max(0, goblin.attackCooldown - substep)
      goblin.contactCooldown = Math.max(0, goblin.contactCooldown - substep)
    }
    for (const child of state.children) child.wave = Math.max(0, child.wave - substep)
    // Existing gifts fly independently of driving; new gifts start at exactly y=1.3, elapsed=0.
    advanceGifts(state, substep, events)
    tagGoblins(state, events, false)
    if (controls.horn && state.cooldownHorn <= EPSILON) {
      state.cooldownHorn = HORN_COOLDOWN
      tagGoblins(state, events, true)
    }
    if (controls.gift) throwGift(state, events)
    if (controls.shoot) fireCandy(state, layout, events)
    const previousPlayer = { x: state.player.x, z: state.player.z }
    const previousGoblins = state.goblins.map((goblin) => ({ x: goblin.x, z: goblin.z }))
    drive(state, controls, substep, layout, events)
    moveGoblins(state, layout, substep)
    tagGoblins(state, events, false)
    advanceProjectiles(state, layout, substep, events, previousPlayer, previousGoblins)
    if (finishIfNeeded(state, events)) break
    attackWithSnowballs(state, layout)
  }
  return events
}
