import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { SnowlineGame } from './GameEngine'
import * as simulationModule from './simulation'
import type { GameDifficulty, GameSnapshot, ProjectileKind, ProjectileState, Simulation } from './types'
import {
  BIG_GOBLIN_HP, GIFT_GOAL, GOBLIN_GOAL, INITIAL_WATCHES, MAX_CAR_HP,
  PROJECTILE_LIMIT, PROTESTER_GOAL, RUN_SECONDS, SNOWBALL_DAMAGE,
} from './types'
import { createCityLayout } from './world'

interface RendererDouble {
  domElement: HTMLCanvasElement
  info: { render: { frame: number; triangles: number } }
  shadowMap: { enabled: boolean; type: number }
  debug: { onShaderError: THREE.WebGLRenderer['debug']['onShaderError'] }
  scene: THREE.Scene | null
  camera: THREE.PerspectiveCamera | null
  contextLost: boolean
  pixelRatio: number
  render: Mock<(scene: THREE.Scene, camera: THREE.Camera) => void>
  setPixelRatio: Mock<(value: number) => void>
  setSize: Mock<(width: number, height: number, updateStyle?: boolean) => void>
  dispose: Mock<() => void>
  forceContextLoss: Mock<() => void>
}

const graphics = vi.hoisted(() => ({
  instances: [] as RendererDouble[],
  failCreation: false,
  createShadowTargets: false,
  triangles: 731,
}))

// Only the GPU-facing renderer is replaced. Scene graphs, procedural models,
// textures, transforms and driving/gift simulation are the actual production code.
// These tests prove lifecycle behavior, not successful rendering on a real GPU.
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class WebGLRendererDouble {
    domElement: HTMLCanvasElement
    info = { render: { frame: 0, triangles: 0 } }
    shadowMap = { enabled: false, type: 0 }
    debug = { onShaderError: null as THREE.WebGLRenderer['debug']['onShaderError'] }
    scene: THREE.Scene | null = null
    camera: THREE.PerspectiveCamera | null = null
    contextLost = false
    pixelRatio = 1

    constructor(parameters: THREE.WebGLRendererParameters) {
      if (graphics.failCreation) throw new Error('WebGL 2 context creation failed')
      this.domElement = parameters.canvas as HTMLCanvasElement
      graphics.instances.push(this)
    }

    render = vi.fn((scene: THREE.Scene, camera: THREE.Camera) => {
      this.scene = scene
      this.camera = camera as THREE.PerspectiveCamera
      scene.updateMatrixWorld(true)
      camera.updateMatrixWorld(true)
      if (graphics.createShadowTargets) {
        scene.traverse((object) => {
          if (!(object instanceof actual.DirectionalLight) || !object.castShadow) return
          // Real render-target objects let disposal tests observe the shadow
          // cleanup path without pretending that GPU allocations happened.
          object.shadow.map ??= new actual.WebGLRenderTarget(8, 8)
          object.shadow.mapPass ??= new actual.WebGLRenderTarget(8, 8)
        })
      }
      this.info.render.frame += 1
      this.info.render.triangles = graphics.triangles
    })

    getContext = vi.fn(() => ({ isContextLost: () => this.contextLost }))
    setPixelRatio = vi.fn((value: number) => { this.pixelRatio = value })
    setSize = vi.fn((width: number, height: number, updateStyle?: boolean) => {
      this.domElement.width = Math.floor(width * this.pixelRatio)
      this.domElement.height = Math.floor(height * this.pixelRatio)
      if (updateStyle) {
        this.domElement.style.width = `${width}px`
        this.domElement.style.height = `${height}px`
      }
    })
    dispose = vi.fn(() => {})
    forceContextLoss = vi.fn(() => { this.contextLost = true })
  }
  return { ...actual, WebGLRenderer: WebGLRendererDouble }
})

const games: SnowlineGame[] = []
const elements: HTMLElement[] = []
const extraCleanups: Array<() => void> = []
const frames = new Map<number, FrameRequestCallback>()
let now = 1000
let nextFrameId = 0
let hidden = false
let coarsePointer = false

const requestFrame = vi.fn((callback: FrameRequestCallback) => {
  const id = ++nextFrameId
  frames.set(id, callback)
  return id
})
const cancelFrame = vi.fn((id: number) => { frames.delete(id) })

class ResizeObserverDouble implements ResizeObserver {
  static instances: ResizeObserverDouble[] = []
  readonly targets = new Set<Element>()
  private readonly callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    ResizeObserverDouble.instances.push(this)
  }

  observe = vi.fn((target: Element) => { this.targets.add(target) })
  unobserve = vi.fn((target: Element) => { this.targets.delete(target) })
  disconnect = vi.fn(() => { this.targets.clear() })
  trigger(): void {
    if (this.targets.size > 0) this.callback([], this)
  }
}

function advanceFrame(milliseconds = 20): void {
  now += milliseconds
  const pending = [...frames.values()]
  frames.clear()
  pending.forEach((callback) => callback(now))
}

function advanceFrames(count: number, milliseconds = 20): void {
  for (let index = 0; index < count; index += 1) advanceFrame(milliseconds)
}

function createContainer(width = 1100, height = 600) {
  const container = document.createElement('div')
  const size = { width, height }
  Object.defineProperties(container, {
    clientWidth: { configurable: true, get: () => size.width },
    clientHeight: { configurable: true, get: () => size.height },
  })
  vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
    x: 0, y: 0, top: 0, left: 0,
    width: size.width, height: size.height,
    right: size.width, bottom: size.height,
    toJSON: () => ({ width: size.width, height: size.height }),
  }))
  document.body.appendChild(container)
  elements.push(container)
  return { container, size }
}

function newGame(): SnowlineGame {
  const game = new SnowlineGame()
  games.push(game)
  return game
}

function mountedGame(width = 1100, height = 600) {
  const game = newGame()
  const fixture = createContainer(width, height)
  game.attach(fixture.container)
  expect(game.getSnapshot().error).toBeNull()
  expect(game.getSnapshot().ready).toBe(true)
  const canvas = fixture.container.querySelector('canvas')!
  const renderer = graphics.instances.at(-1)!
  return { game, canvas, renderer, ...fixture }
}

function key(target: EventTarget, code: string, type = 'keydown', options: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent(type, {
    code,
    key: code.startsWith('Key') ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : code,
    bubbles: true,
    cancelable: true,
    ...options,
  })
  target.dispatchEvent(event)
  return event
}

function tap(game: SnowlineGame, canvas: HTMLCanvasElement, action: 'gift' | 'horn' | 'shoot', source: 'keyboard' | 'touch'): void {
  if (source === 'keyboard') {
    const code = action === 'gift' ? 'KeyE' : action === 'horn' ? 'KeyF' : 'KeyQ'
    expect(key(canvas, code).defaultPrevented).toBe(true)
    key(canvas, code, 'keyup')
  } else {
    game.setControl(action, true)
    game.setControl(action, false)
  }
}

function object(scene: THREE.Scene, name: string): THREE.Object3D {
  const result = scene.getObjectByName(name)
  expect(result, `Expected the actual scene to contain ${name}`).toBeDefined()
  return result!
}

function pointer(target: EventTarget, kind = 'mouse', button = 0, options: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent('pointerdown', { button, bubbles: true, cancelable: true, ...options })
  Object.defineProperty(event, 'pointerType', { value: kind })
  target.dispatchEvent(event)
  return event
}

function projectileModels(scene: THREE.Scene, kind?: ProjectileKind): THREE.Group[] {
  return scene.children.filter((entry): entry is THREE.Group => entry instanceof THREE.Group &&
    typeof entry.userData.projectileId === 'string' && (!kind || entry.userData.projectileKind === kind))
}

/**
 * Observe the real factory's return value, then restore the observer immediately.
 * Fixtures may place actors/balls or seed earned progress, but no simulation or
 * model implementation is replaced; hits and phase transitions still run normally.
 * Assertions use the public store, canvas data and actual renderer scene arguments.
 */
function combatFixture(arrange: (state: Simulation) => void = () => {}) {
  const factory = vi.spyOn(simulationModule, 'createSimulation')
  let game: SnowlineGame
  let state: Simulation
  try {
    game = newGame()
    state = factory.mock.results.at(-1)!.value as Simulation
  } finally {
    factory.mockRestore()
  }
  arrange(state)
  const fixture = createContainer()
  game.attach(fixture.container)
  expect(game.getSnapshot()).toMatchObject({ ready: true, error: null })
  const canvas = fixture.container.querySelector('canvas')!
  const renderer = graphics.instances.at(-1)!
  return { game, state, canvas, renderer, ...fixture }
}

function placeCombatActors(state: Simulation): void {
  // Keep the original eight-actor layout/goals, clearing only the test's firing
  // lane. The nearby giant remains a real standing guard with real cooldowns.
  Object.assign(state.goblins[0], { x: -72, z: -72 })
  Object.assign(state.goblins[1], { x: 0, z: -70, attackCooldown: 100 })
}

function projectile(id: string, kind: ProjectileKind, x: number, z: number, ownerId: string): ProjectileState {
  return { id, kind, x, y: 1.2, z, vx: 0, vy: 0, vz: 25, elapsed: 0, duration: 5, ownerId }
}

function renderedSky(renderer: RendererDouble): THREE.Color {
  expect(renderer.scene!.background).toBeInstanceOf(THREE.Color)
  return renderer.scene!.background as THREE.Color
}

interface DisposableResource {
  dispose(): void
  addEventListener(type: 'dispose', listener: () => void): void
}

/** Observe real Three.js dispose events; do not replace resource implementations. */
function resourceObserver() {
  const disposals = new Map<DisposableResource, Mock<() => void>>()
  const track = (resource: DisposableResource) => {
    if (disposals.has(resource)) return
    const listener = vi.fn<() => void>()
    resource.addEventListener('dispose', listener)
    disposals.set(resource, listener)
  }
  const trackTexture = (value: unknown) => {
    if (value instanceof THREE.Texture) track(value)
    else if (Array.isArray(value)) value.forEach(trackTexture)
  }
  const trackRoot = (root: THREE.Object3D) => {
    root.traverse((entry) => {
      if (entry instanceof THREE.Mesh) {
        track(entry.geometry)
        if (entry instanceof THREE.InstancedMesh) track(entry)
        const materials = Array.isArray(entry.material) ? entry.material : [entry.material]
        materials.forEach((material) => {
          track(material)
          Object.values(material).forEach(trackTexture)
          if (material instanceof THREE.ShaderMaterial) {
            Object.values(material.uniforms).forEach((uniform) => trackTexture(uniform.value))
          }
        })
      }
      if (entry instanceof THREE.DirectionalLight) {
        if (entry.shadow.map) track(entry.shadow.map)
        if (entry.shadow.mapPass) track(entry.shadow.mapPass)
      }
    })
  }
  return { disposals, trackRoot, track }
}

beforeEach(() => {
  vi.clearAllMocks()
  graphics.instances.length = 0
  graphics.failCreation = false
  graphics.createShadowTargets = false
  graphics.triangles = 731
  ResizeObserverDouble.instances.length = 0
  frames.clear()
  now = 1000
  nextFrameId = 0
  hidden = false
  coarsePointer = false
  vi.stubGlobal('ResizeObserver', ResizeObserverDouble)
  vi.stubGlobal('requestAnimationFrame', requestFrame)
  vi.stubGlobal('cancelAnimationFrame', cancelFrame)
  vi.stubGlobal('devicePixelRatio', 3)
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query === '(pointer: coarse)' && coarsePointer,
    media: query,
    onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(() => true),
  } as MediaQueryList)))
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  const drawing = {
    fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '',
    fillRect: vi.fn(), strokeRect: vi.fn(), fillText: vi.fn(),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    ((kind: string) => kind === '2d' ? drawing : null) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  )
})

afterEach(() => {
  games.splice(0).forEach((game) => game.dispose())
  extraCleanups.splice(0).forEach((cleanup) => cleanup())
  elements.splice(0).forEach((element) => element.remove())
  frames.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('SnowlineGame external store and mount lifecycle', () => {
  it.each([['easy', 8], ['medium', 16], ['hard', 24]] as const)('constructs %s without GPU work with the correct %i-actor goal', (difficulty, goal) => {
    const game = new SnowlineGame(difficulty)
    games.push(game)
    expect(game.getSnapshot()).toMatchObject({ difficulty, goblinGoal: goal, carHp: MAX_CAR_HP, phase: 'intro', ready: false })
    expect(graphics.instances).toHaveLength(0)
    expect(frames.size).toBe(0)
  })

  it('changes level by cleaning the old renderer, retaining subscribers, and waiting for explicit Start', () => {
    const { game, canvas, renderer, container } = mountedGame()
    const listener = vi.fn()
    game.subscribe(listener)
    game.start()
    game.setControl('accelerate', true)
    game.setControl('shoot', true)
    advanceFrames(20)
    game.setDifficulty('medium')
    const next = container.querySelector('canvas')!
    expect(canvas.isConnected).toBe(false)
    expect(next).not.toBe(canvas)
    expect(renderer.dispose).toHaveBeenCalledOnce()
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalled()
    expect(game.getSnapshot()).toMatchObject({ difficulty: 'medium', goblinGoal: 16, protestersTagged: 0, protesterGoal: 4, phase: 'intro', ready: true, carHp: MAX_CAR_HP, shotsFired: 0, cityCheer: 0, playerZ: -88 })
    expect(next.dataset.goblinCount).toBe('16')
    expect(next.dataset.goblinGoal).toBe('16')
    expect(next.dataset.difficulty).toBe('medium')
    expect(frames.size).toBe(0)
    const scene = graphics.instances.at(-1)!.scene!
    expect(scene.children.filter((object) => object.name.startsWith('mischievous-goblin-'))).toHaveLength(16)
    game.start()
    game.setControl('shoot', true)
    advanceFrames(20)
    game.restart()
    expect(game.getSnapshot()).toMatchObject({ difficulty: 'medium', goblinGoal: 16, phase: 'playing', carHp: MAX_CAR_HP, shotsFired: 0, cityCheer: 0, goblinsTagged: 0 })
    expect(container.querySelector('canvas')).toBe(next)
  })

  it('keeps invalid or unchanged level selections as no-ops and can select Hard before mounting', () => {
    const game = newGame()
    const initial = game.getSnapshot()
    game.setDifficulty('easy')
    game.setDifficulty('unexpected' as GameDifficulty)
    expect(game.getSnapshot()).toBe(initial)
    game.setDifficulty('hard')
    expect(game.getSnapshot()).toMatchObject({ difficulty: 'hard', goblinGoal: 24, protesterGoal: 6, phase: 'intro', ready: false })
    expect(graphics.instances).toHaveLength(0)
    const { container } = createContainer()
    game.attach(container)
    expect(container.querySelector('canvas')!.dataset.goblinCount).toBe('24')
    expect(game.getSnapshot().ready).toBe(true)
  })

  it('constructs without window/document/WebGL and returns a stable immutable initial snapshot', () => {
    vi.stubGlobal('document', undefined)
    vi.stubGlobal('window', undefined)
    try {
      const game = newGame()
      const read = game.getSnapshot
      const initial = read()
      expect(read()).toBe(initial)
      expect(Object.isFrozen(initial)).toBe(true)
      expect(initial).toMatchObject({
        phase: 'intro', ready: false, error: null,
        remainingSeconds: RUN_SECONDS, speedKph: 0,
        delivered: 0, goblinsTagged: 0, giftsRemaining: INITIAL_WATCHES, score: 0,
        carHp: MAX_CAR_HP, maxCarHp: MAX_CAR_HP,
        protestersTagged: 0, protesterGoal: PROTESTER_GOAL, shotsFired: 0, cityCheer: 0,
        giftTargetDistance: 10, playerX: 0, playerZ: -88, playerYaw: 0,
        frames: 0, triangles: 0,
      })
      game.start()
      game.pause()
      game.resume()
      expect(read()).toBe(initial)
      expect(graphics.instances).toHaveLength(0)
      expect(requestFrame).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('notifies subscribers after caching changes, keeps no-ops stable, and supports unsubscribe', () => {
    const game = newGame()
    const initial = game.getSnapshot()
    const seen: GameSnapshot[] = []
    const subscribe = game.subscribe
    const unsubscribe = subscribe(() => seen.push(game.getSnapshot()))
    const other = vi.fn()
    const unsubscribeOther = subscribe(other)
    game.pause()
    game.resume()
    game.dispose()
    expect(game.getSnapshot()).toBe(initial)
    expect(seen).toEqual([])
    const { container } = createContainer()
    game.attach(container)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toBe(game.getSnapshot())
    expect(other).toHaveBeenCalledOnce()
    unsubscribeOther()
    game.start()
    expect(seen).toHaveLength(2)
    expect(other).toHaveBeenCalledOnce()
    game.pause()
    const paused = game.getSnapshot()
    const notices = seen.length
    game.pause()
    expect(game.getSnapshot()).toBe(paused)
    expect(seen).toHaveLength(notices)
    unsubscribe()
    game.resume()
    expect(seen).toHaveLength(notices)
  })

  it('renders a static accessible intro once, without RAF, vehicle motion or a camera orbit', () => {
    const { game, canvas, renderer } = mountedGame()
    const initial = game.getSnapshot()
    const cameraPosition = renderer.camera!.position.clone()
    expect(renderer.scene).toBeInstanceOf(THREE.Scene)
    expect(renderer.camera).toBeInstanceOf(THREE.PerspectiveCamera)
    expect(renderer.scene!.fog).toBeInstanceOf(THREE.Fog)
    expect(renderer.shadowMap).toEqual({ enabled: true, type: THREE.PCFShadowMap })
    expect(canvas).toHaveAttribute('role', 'application')
    expect(canvas).toHaveAttribute('aria-label', 'Snowline Chase 3D driving game')
    expect(canvas).toHaveAttribute('aria-describedby', 'arcade-instructions')
    expect(canvas.tabIndex).toBe(0)
    expect(canvas.dataset.gamePhase).toBe('intro')
    expect(canvas.dataset.playerX).toBe('0')
    expect(canvas.dataset.playerZ).toBe('-88')
    expect(canvas).toHaveAttribute('data-car-hp', String(MAX_CAR_HP))
    expect(canvas).toHaveAttribute('data-max-car-hp', String(MAX_CAR_HP))
    expect(canvas).toHaveAttribute('data-shots-fired', '0')
    expect(canvas).toHaveAttribute('data-city-cheer', '0')
    expect(renderedSky(renderer).getHex()).toBe(0x596357)
    advanceFrames(50, 100)
    ResizeObserverDouble.instances[0].trigger()
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(frames.size).toBe(0)
    expect(requestFrame).not.toHaveBeenCalled()
    expect(game.getSnapshot()).toBe(initial)
    expect(renderer.camera!.position.equals(cameraPosition)).toBe(true)
  })

  it('supports attach → dispose → attach on the same store without losing UI listeners', () => {
    const game = newGame()
    const listener = vi.fn()
    game.subscribe(listener)
    const getSnapshot = game.getSnapshot
    const { container } = createContainer()
    game.attach(container)
    const firstCanvas = container.querySelector('canvas')!
    const firstRenderer = graphics.instances[0]
    const firstObserver = ResizeObserverDouble.instances[0]
    game.attach(container)
    expect(graphics.instances).toHaveLength(1)
    expect(firstRenderer.render).toHaveBeenCalledOnce()
    game.dispose()
    expect(container.querySelector('canvas')).toBeNull()
    expect(game.getSnapshot().ready).toBe(false)
    expect(firstRenderer.dispose).toHaveBeenCalledOnce()
    expect(firstRenderer.forceContextLoss).toHaveBeenCalledOnce()
    expect(firstObserver.disconnect).toHaveBeenCalledOnce()
    const noticesAfterDispose = listener.mock.calls.length
    game.attach(container)
    expect(game.getSnapshot).toBe(getSnapshot)
    expect(game.getSnapshot()).toMatchObject({ phase: 'intro', ready: true, error: null, playerZ: -88 })
    expect(listener.mock.calls.length).toBeGreaterThan(noticesAfterDispose)
    expect(graphics.instances).toHaveLength(2)
    const secondCanvas = container.querySelector('canvas')!
    expect(secondCanvas).not.toBe(firstCanvas)
    game.start()
    const detachedEvent = new Event('webglcontextlost', { cancelable: true })
    firstCanvas.dispatchEvent(detachedEvent)
    key(firstCanvas, 'KeyP')
    expect(detachedEvent.defaultPrevented).toBe(false)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', ready: true, error: null })
    window.dispatchEvent(new Event('blur'))
    expect(game.getSnapshot().phase).toBe('paused')
    game.dispose()
    game.dispose()
    expect(graphics.instances[1].dispose).toHaveBeenCalledOnce()
    expect(graphics.instances[1].forceContextLoss).toHaveBeenCalledOnce()
    expect(firstRenderer.dispose).toHaveBeenCalledOnce()
  })

  it('publishes ordinary movement at 10 Hz and mirrors renderer.info in snapshots and canvas data', () => {
    const { game, canvas, renderer } = mountedGame()
    const listener = vi.fn()
    game.subscribe(listener)
    game.start()
    game.setControl('accelerate', true)
    advanceFrame()
    const cached = game.getSnapshot()
    listener.mockClear()
    advanceFrames(4)
    expect(game.getSnapshot()).toBe(cached)
    expect(listener).not.toHaveBeenCalled()
    expect(Number(canvas.dataset.playerZ)).toBeGreaterThan(cached.playerZ)
    expect(Number(canvas.dataset.frames)).toBe(renderer.info.render.frame)
    expect(Number(canvas.dataset.frames)).toBeGreaterThan(cached.frames)
    graphics.triangles = 947
    advanceFrame()
    expect(listener).toHaveBeenCalledOnce()
    expect(game.getSnapshot()).not.toBe(cached)
    expect(game.getSnapshot().frames).toBe(renderer.info.render.frame)
    expect(game.getSnapshot().triangles).toBe(947)
    expect(canvas.dataset.triangles).toBe('947')
  })
})

describe('SnowlineGame run and controls', () => {
  it('starts, pauses without advancing, resumes with cleared controls, and restarts state and visuals', () => {
    const { game, canvas, renderer } = mountedGame()
    game.start()
    expect(document.activeElement).toBe(canvas)
    expect(game.getSnapshot().phase).toBe('playing')
    expect(frames.size).toBe(1)
    tap(game, canvas, 'gift', 'touch')
    game.setControl('accelerate', true)
    advanceFrames(65)
    const running = game.getSnapshot()
    expect(running.playerZ).toBeGreaterThan(-88)
    expect(running.speedKph).toBeGreaterThan(0)
    expect(running.remainingSeconds).toBeLessThan(RUN_SECONDS)
    expect(running.delivered).toBe(1)
    const child = object(renderer.scene!, 'gift-recipient-model-0')
    expect(child.getObjectByName('gift-beacon')!.visible).toBe(false)
    expect(child.getObjectByName('received-gift')!.visible).toBe(true)
    game.pause()
    expect(frames.size).toBe(0)
    const paused = game.getSnapshot()
    const draws = renderer.render.mock.calls.length
    advanceFrames(100, 100)
    game.pause()
    expect(game.getSnapshot()).toBe(paused)
    expect(renderer.render).toHaveBeenCalledTimes(draws)
    game.resume()
    expect(document.activeElement).toBe(canvas)
    advanceFrames(20)
    expect(game.getSnapshot().phase).toBe('playing')
    expect(game.getSnapshot().speedKph).toBeLessThan(paused.speedKph)
    game.restart()
    expect(game.getSnapshot()).toMatchObject({
      phase: 'playing', ready: true, error: null, remainingSeconds: RUN_SECONDS,
      playerX: 0, playerZ: -88, playerYaw: 0, speedKph: 0,
      delivered: 0, goblinsTagged: 0, giftsRemaining: INITIAL_WATCHES, score: 0,
      carHp: MAX_CAR_HP, protestersTagged: 0, protesterGoal: PROTESTER_GOAL, shotsFired: 0, cityCheer: 0,
    })
    expect(graphics.instances).toHaveLength(1)
    expect(child.getObjectByName('gift-beacon')!.visible).toBe(true)
    expect(child.getObjectByName('received-gift')!.visible).toBe(false)
    expect(frames.size).toBe(1)
  })

  it('ignores keyboard input outside the focused canvas while keeping touch controls usable', () => {
    const { game, canvas } = mountedGame()
    const button = document.createElement('button')
    document.body.appendChild(button)
    elements.push(button)
    game.start()
    button.focus()
    expect(game.getSnapshot().phase).toBe('playing')
    expect(key(button, 'KeyW').defaultPrevented).toBe(false)
    expect(key(canvas, 'KeyW').defaultPrevented).toBe(false)
    expect(key(canvas, 'KeyP').defaultPrevented).toBe(false)
    advanceFrames(20)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', playerX: 0, playerZ: -88, speedKph: 0 })
    game.setControl('accelerate', true)
    advanceFrames(20)
    expect(document.activeElement).toBe(button)
    expect(game.getSnapshot().playerZ).toBeGreaterThan(-88)
    expect(game.getSnapshot().speedKph).toBeGreaterThan(0)
  })

  it('clears held keyboard input on canvas blur without pausing the game', () => {
    const { game, canvas } = mountedGame()
    const button = document.createElement('button')
    document.body.appendChild(button)
    elements.push(button)
    game.start()
    expect(key(canvas, 'KeyW').defaultPrevented).toBe(true)
    advanceFrames(30)
    const speed = game.getSnapshot().speedKph
    expect(speed).toBeGreaterThan(0)
    button.focus()
    expect(game.getSnapshot().phase).toBe('playing')
    advanceFrames(30)
    expect(game.getSnapshot().speedKph).toBeLessThan(speed)
    expect(frames.size).toBe(1)
  })

  it('lets Tab, Escape and modified app shortcuts bubble without blocking them', () => {
    const { game, canvas } = mountedGame()
    const appListener = vi.fn()
    window.addEventListener('keydown', appListener)
    extraCleanups.push(() => window.removeEventListener('keydown', appListener))
    game.start()
    for (const [code, options] of [
      ['Tab', {}], ['KeyK', { ctrlKey: true }], ['KeyK', { metaKey: true }],
      ['KeyW', { ctrlKey: true }], ['KeyD', { altKey: true }],
      ['KeyQ', { ctrlKey: true }],
    ] as const) {
      const event = key(canvas, code, 'keydown', options)
      expect(event.defaultPrevented).toBe(false)
      expect(appListener).toHaveBeenLastCalledWith(event)
    }
    advanceFrames(10)
    expect(game.getSnapshot()).toMatchObject({ playerX: 0, playerZ: -88, speedKph: 0 })
    const escape = key(canvas, 'Escape')
    expect(escape.defaultPrevented).toBe(false)
    expect(appListener).toHaveBeenLastCalledWith(escape)
    expect(game.getSnapshot().phase).toBe('paused')
  })

  it('handles focused P/R keys once per press, not on key repeats', () => {
    const { game, canvas } = mountedGame()
    game.start()
    expect(key(canvas, 'KeyP').defaultPrevented).toBe(true)
    expect(game.getSnapshot().phase).toBe('paused')
    key(canvas, 'KeyP', 'keydown', { repeat: true })
    expect(game.getSnapshot().phase).toBe('paused')
    key(canvas, 'KeyP')
    expect(game.getSnapshot().phase).toBe('playing')
    key(canvas, 'KeyW')
    advanceFrames(20)
    expect(game.getSnapshot().playerZ).toBeGreaterThan(-88)
    expect(key(canvas, 'KeyR').defaultPrevented).toBe(true)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', playerZ: -88, speedKph: 0 })
    expect(frames.size).toBe(1)
  })

  it.each([
    ['right', 'KeyD', 1], ['right', 'ArrowRight', 1], ['right', 'touch', 1],
    ['left', 'KeyA', -1], ['left', 'ArrowLeft', -1], ['left', 'touch', -1],
  ] as const)('steers visibly %s with %s in the forward +Z chase view', (action, code, screenDirection) => {
    const { game, canvas, renderer } = mountedGame()
    const cameraRight = new THREE.Vector3().crossVectors(
      renderer.camera!.getWorldDirection(new THREE.Vector3()), renderer.camera!.up,
    ).normalize()
    game.start()
    game.setControl('accelerate', true)
    if (code === 'touch') game.setControl(action, true)
    else key(canvas, code)
    advanceFrames(15)
    const snapshot = game.getSnapshot()
    const car = object(renderer.scene!, 'elf-red-supercar')
    const displacement = car.position.clone().sub(new THREE.Vector3(0, car.position.y, -88))
    expect(displacement.dot(cameraRight) * screenDirection).toBeGreaterThan(0)
    expect(car.getWorldDirection(new THREE.Vector3()).dot(cameraRight) * screenDirection).toBeGreaterThan(0)
    expect(snapshot.playerYaw * screenDirection).toBeLessThan(0)
    expect(renderer.camera!.fov).toBe(58)
  })

  it.each([
    ['keyboard', 'before first RAF'], ['touch', 'before first RAF'],
    ['keyboard', 'between RAFs'], ['touch', 'between RAFs'],
  ] as const)('latches a short %s gift tap %s through the next positive simulation step', (source, timing) => {
    const { game, canvas, renderer } = mountedGame()
    game.start()
    if (timing === 'between RAFs') advanceFrame()
    tap(game, canvas, 'gift', source)
    expect(game.getSnapshot().giftsRemaining).toBe(INITIAL_WATCHES)
    advanceFrame()
    if (timing === 'before first RAF') {
      expect(game.getSnapshot().giftsRemaining).toBe(INITIAL_WATCHES)
      advanceFrame()
    }
    expect(game.getSnapshot().giftsRemaining).toBe(INITIAL_WATCHES - 1)
    expect(game.getSnapshot().delivered).toBe(0)
    const watch = renderer.scene!.children.find((entry) => entry.name === 'gold-watch-gift')!
    expect(watch).toBeInstanceOf(THREE.Group)
    advanceFrames(20)
    expect(watch.position.y).toBeGreaterThan(4)
    expect(watch.position.x).toBeGreaterThan(0)
    expect(watch.position.x).toBeLessThan(createCityLayout().children[0].x)
    advanceFrames(30)
    expect(game.getSnapshot().delivered).toBe(1)
    expect(game.getSnapshot().giftsRemaining).toBe(INITIAL_WATCHES - 1)
    expect(watch.parent).toBeNull()
    const child = object(renderer.scene!, 'gift-recipient-model-0')
    expect(child.getObjectByName('gift-beacon')!.visible).toBe(false)
    expect(child.getObjectByName('received-gift')!.visible).toBe(true)
    expect(game.getSnapshot().cityCheer).toBe(0)
    expect(canvas.dataset.cityCheer).toBe('0')
    expect(renderedSky(renderer).getHex()).toBe(0x596357)
  })

  it.each(['keyboard', 'touch'] as const)('latches a short %s horn tap and tags a nearby goblin without contact', (source) => {
    const { game, canvas, renderer } = mountedGame()
    game.start()
    game.setControl('accelerate', true)
    const car = object(renderer.scene!, 'elf-red-supercar')
    const goblin = object(renderer.scene!, 'mischievous-goblin-0')
    for (let index = 0; index < 100 && car.position.distanceTo(goblin.position) > 8; index += 1) advanceFrame()
    game.setControl('accelerate', false)
    expect(car.position.distanceTo(goblin.position)).toBeGreaterThan(2.7)
    expect(car.position.distanceTo(goblin.position)).toBeLessThanOrEqual(8)
    expect(game.getSnapshot().goblinsTagged).toBe(0)
    tap(game, canvas, 'horn', source)
    advanceFrame()
    expect(game.getSnapshot()).toMatchObject({ goblinsTagged: 1, score: 150, giftsRemaining: INITIAL_WATCHES })
    expect(goblin.visible).toBe(false)
    const effects = renderer.scene!.children.filter((entry) => entry.name === 'harmless-magic-tag')
    expect(effects.filter((effect) => effect.visible)).toHaveLength(1)
    advanceFrames(40)
    expect(effects.every((effect) => !effect.visible)).toBe(true)
  })

  it.each(['window blur', 'document hidden'] as const)('pauses and clears held/tapped controls on %s without auto-resuming', (cause) => {
    const { game, canvas } = mountedGame()
    game.start()
    key(canvas, 'KeyW')
    game.setControl('accelerate', true)
    tap(game, canvas, 'gift', 'keyboard')
    if (cause === 'window blur') window.dispatchEvent(new Event('blur'))
    else {
      hidden = true
      document.dispatchEvent(new Event('visibilitychange'))
    }
    expect(game.getSnapshot().phase).toBe('paused')
    expect(frames.size).toBe(0)
    const paused = game.getSnapshot()
    advanceFrames(50, 100)
    expect(game.getSnapshot()).toBe(paused)
    if (hidden) {
      game.resume()
      expect(game.getSnapshot().phase).toBe('paused')
    }
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    expect(game.getSnapshot()).toBe(paused)
    game.resume()
    advanceFrames(20)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', speedKph: 0, playerZ: -88, giftsRemaining: INITIAL_WATCHES })
  })

  it('also pauses if the next RAF discovers a hidden document before a visibility event', () => {
    const { game } = mountedGame()
    game.start()
    hidden = true
    advanceFrame()
    expect(game.getSnapshot()).toMatchObject({ phase: 'paused', remainingSeconds: RUN_SECONDS })
    expect(frames.size).toBe(0)
  })

  it('stops RAF and the clock at timeout until an explicit restart', () => {
    const { game, renderer } = mountedGame()
    game.start()
    advanceFrames(2410, 50)
    expect(game.getSnapshot()).toMatchObject({ phase: 'timeout', remainingSeconds: 0 })
    expect(frames.size).toBe(0)
    const ended = game.getSnapshot()
    const draws = renderer.render.mock.calls.length
    game.resume()
    game.pause()
    game.setControl('accelerate', true)
    advanceFrames(50, 1000)
    expect(game.getSnapshot()).toBe(ended)
    expect(renderer.render).toHaveBeenCalledTimes(draws)
    game.restart()
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', remainingSeconds: RUN_SECONDS })
    expect(frames.size).toBe(1)
  }, 10_000)
})

describe('SnowlineGame candy combat and Christmas restoration', () => {
  it('preserves real combat state and subscriptions across a same-store StrictMode reattachment', () => {
    const { game, state, canvas, renderer, container } = combatFixture((state) => {
      placeCombatActors(state)
      state.carHp = MAX_CAR_HP - SNOWBALL_DAMAGE
    })
    const listener = vi.fn()
    game.subscribe(listener)
    game.start()
    game.setControl('shoot', true)
    advanceFrames(2)
    const shots = state.shotsFired
    const flight = JSON.stringify(state.projectiles)
    const lateCallback = [...frames.values()][0]
    expect(shots).toBeGreaterThan(0)
    const resources = resourceObserver()
    resources.trackRoot(renderer.scene!)
    game.dispose()
    const notices = listener.mock.calls.length
    advanceFrames(30, 100)
    expect(JSON.stringify(state.projectiles)).toBe(flight)
    expect(frames.size).toBe(0)
    resources.disposals.forEach((disposed) => expect(disposed).toHaveBeenCalledOnce())
    game.attach(container)
    const newCanvas = container.querySelector('canvas')!
    const nextRenderer = graphics.instances.at(-1)!
    expect(newCanvas).not.toBe(canvas)
    expect(listener.mock.calls.length).toBeGreaterThan(notices)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', ready: true, carHp: MAX_CAR_HP - SNOWBALL_DAMAGE, shotsFired: shots })
    expect(newCanvas.dataset.carHp).toBe(String(state.carHp))
    expect(newCanvas.dataset.shotsFired).toBe(String(state.shotsFired))
    lateCallback(now + 100)
    expect(nextRenderer.render).toHaveBeenCalledOnce()
    expect(frames.size).toBe(1)
    expect(JSON.stringify(state.projectiles)).toBe(flight)
    state.projectiles.forEach((shot) => {
      const model = projectileModels(nextRenderer.scene!).find((entry) => entry.userData.projectileId === shot.id)!
      expect(model.position.toArray()).toEqual([shot.x, shot.y, shot.z])
    })
    advanceFrames(20)
    expect(state.shotsFired).toBe(shots) // Disposal clears the held shoot flag.
    expect(renderer.dispose).toHaveBeenCalledOnce()
  })

  it.each([
    ['keyboard', 'before first RAF'], ['touch', 'before first RAF'],
    ['keyboard', 'between RAFs'], ['touch', 'between RAFs'],
  ] as const)('latches a short %s candy tap %s and renders the real twin projectiles', (source, timing) => {
    const { game, canvas, renderer } = mountedGame()
    game.start()
    if (timing === 'between RAFs') advanceFrame()
    tap(game, canvas, 'shoot', source)
    expect(game.getSnapshot().shotsFired).toBe(0)
    advanceFrame()
    if (timing === 'before first RAF') {
      expect(game.getSnapshot().shotsFired).toBe(0)
      advanceFrame()
    }
    const shots = game.getSnapshot().shotsFired
    expect(shots).toBeGreaterThan(0)
    expect(canvas.dataset.shotsFired).toBe(String(shots))
    expect(canvas.dataset.carHp).toBe(String(MAX_CAR_HP))
    const candy = projectileModels(renderer.scene!, 'candy')
    expect(candy).toHaveLength(2)
    candy.forEach((model) => {
      let meshes = 0
      model.traverse((entry) => { if (entry instanceof THREE.Mesh && entry.geometry instanceof THREE.BufferGeometry) meshes += 1 })
      expect(meshes).toBeGreaterThan(0)
      expect(model.position.z).toBeGreaterThan(-88)
    })
    expect(candy[0].position.x * candy[1].position.x).toBeLessThan(0)
    advanceFrames(20)
    expect(game.getSnapshot().shotsFired).toBe(shots)
    expect(candy.every((model) => model.parent === null || model.position.z > -88)).toBe(true)
  })

  it.each(['keyboard', 'touch'] as const)('fires continuously while %s shoot is held, then stops after release', (source) => {
    const { game, canvas } = mountedGame()
    game.start()
    if (source === 'keyboard') key(canvas, 'KeyQ')
    else game.setControl('shoot', true)
    advanceFrames(2)
    const firstBurst = game.getSnapshot().shotsFired
    expect(firstBurst).toBeGreaterThan(0)
    advanceFrames(25)
    const heldShots = game.getSnapshot().shotsFired
    expect(heldShots).toBeGreaterThan(firstBurst)
    if (source === 'keyboard') key(canvas, 'KeyQ', 'keyup')
    else game.setControl('shoot', false)
    advanceFrames(25)
    expect(game.getSnapshot().shotsFired).toBe(heldShots)
    expect(canvas.dataset.shotsFired).toBe(String(heldShots))
  })

  it('fires once for a mouse pointerdown/click pair even when RAF consumes the press before click', () => {
    const { game, canvas } = mountedGame()
    game.start()
    expect(pointer(canvas).defaultPrevented).toBe(true)
    advanceFrames(20)
    const shots = game.getSnapshot().shotsFired
    expect(shots).toBeGreaterThan(0)
    canvas.dispatchEvent(new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }))
    advanceFrames(20)
    expect(game.getSnapshot().shotsFired).toBe(shots)
  })

  it('supports a canvas-only left click, without turning app clicks or touch scrolling into shots', () => {
    const { game, canvas } = mountedGame()
    const button = document.createElement('button')
    document.body.appendChild(button)
    elements.push(button)
    game.start()
    expect(canvas.style.touchAction).toBe('pan-y')
    expect(pointer(button).defaultPrevented).toBe(false)
    button.click()
    expect(pointer(canvas, 'touch').defaultPrevented).toBe(false)
    canvas.dispatchEvent(new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }))
    expect(pointer(canvas, 'pen').defaultPrevented).toBe(false)
    canvas.dispatchEvent(new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }))
    expect(pointer(canvas, 'mouse', 2).defaultPrevented).toBe(false)
    expect(pointer(canvas, 'mouse', 0, { ctrlKey: true }).defaultPrevented).toBe(false)
    canvas.dispatchEvent(new MouseEvent('click', { button: 0, ctrlKey: true, bubbles: true }))
    advanceFrames(20)
    expect(game.getSnapshot().shotsFired).toBe(0)
    const click = new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true })
    canvas.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    advanceFrame()
    expect(game.getSnapshot().shotsFired).toBeGreaterThan(0)
    expect(document.activeElement).toBe(canvas)
  })

  it('updates the cached five-HP giant fill from real candy hits and restores cheer only on defeat', () => {
    const { game, state, canvas, renderer } = combatFixture(placeCombatActors)
    const giant = state.goblins[1]
    expect(giant).toMatchObject({ kind: 'big', hp: BIG_GOBLIN_HP, maxHp: BIG_GOBLIN_HP })
    const giantModel = renderer.scene!.children.find((entry) => entry.getObjectByName('goblin-health-fill') &&
      entry.position.x === giant.x && entry.position.z === giant.z)!
    expect(giantModel).toBeInstanceOf(THREE.Group)
    const fill = giantModel.getObjectByName('goblin-health-fill')!
    const fullScale = fill.scale.x
    game.start()
    tap(game, canvas, 'shoot', 'touch')
    for (let index = 0; index < 80 && giant.hp === BIG_GOBLIN_HP; index += 1) advanceFrame()
    expect(giant.hp).toBeGreaterThan(0)
    expect(giant.hp).toBeLessThan(BIG_GOBLIN_HP)
    expect(fill.scale.x).toBeCloseTo(fullScale * giant.hp / giant.maxHp)
    expect(game.getSnapshot()).toMatchObject({ goblinsTagged: 0, cityCheer: 0 })
    expect(renderedSky(renderer).getHex()).toBe(0x596357)
    game.setControl('shoot', true)
    for (let index = 0; index < 150 && !giant.tagged; index += 1) advanceFrame()
    game.setControl('shoot', false)
    expect(giant).toMatchObject({ hp: 0, tagged: true })
    expect(giantModel.visible).toBe(false)
    expect(fill.visible).toBe(false)
    expect(game.getSnapshot()).toMatchObject({ goblinsTagged: 1, cityCheer: 1 / GOBLIN_GOAL })
  })

  it('renders real guard-fired snowballs at simulation coordinates and reports the first 15-HP hit', () => {
    const { game, state, canvas, renderer } = combatFixture((state) => {
      placeCombatActors(state)
      state.goblins[1].attackCooldown = 0
    })
    const giant = state.goblins[1]
    const guardPosition = { x: giant.x, z: giant.z }
    game.start()
    for (let index = 0; index < 100 && !state.projectiles.some((entry) => entry.kind === 'snowball'); index += 1) advanceFrame()
    const ball = state.projectiles.find((entry) => entry.kind === 'snowball')!
    expect(ball).toBeDefined()
    const model = projectileModels(renderer.scene!, 'snowball').find((entry) => entry.userData.projectileId === ball.id)!
    expect(model).toBeInstanceOf(THREE.Group)
    expect(model.position.toArray()).toEqual([ball.x, ball.y, ball.z])
    expect(ball.ownerId).toBe(giant.id)
    expect({ x: giant.x, z: giant.z }).toEqual(guardPosition)
    expect(game.getSnapshot().shotsFired).toBe(0)
    for (let index = 0; index < 200 && game.getSnapshot().carHp === MAX_CAR_HP; index += 1) advanceFrame()
    expect(game.getSnapshot().carHp).toBe(MAX_CAR_HP - SNOWBALL_DAMAGE)
    expect(canvas.dataset.carHp).toBe(String(MAX_CAR_HP - SNOWBALL_DAMAGE))
    expect(canvas.dataset.maxCarHp).toBe(String(MAX_CAR_HP))
    expect(canvas.dataset.shotsFired).toBe('0')
    game.pause()
    const paused = game.getSnapshot()
    const projectilesBefore = JSON.stringify(state.projectiles)
    advanceFrames(40, 100)
    expect(game.getSnapshot()).toBe(paused)
    expect(JSON.stringify(state.projectiles)).toBe(projectilesBefore)
  })
  it('freezes gameover at zero HP, rejects every control except restart, and restarts at 100 HP', () => {
    const { game, state, canvas, renderer } = combatFixture((state) => {
      placeCombatActors(state)
      state.projectiles.push(projectile('unit-hit-0', 'snowball', state.player.x, state.player.z - 1, state.goblins[1].id))
    })
    game.start()
    expect(projectileModels(renderer.scene!, 'snowball')).toHaveLength(1)
    advanceFrame()
    for (let index = 0; index < Math.ceil(MAX_CAR_HP / SNOWBALL_DAMAGE); index += 1) {
      if (index > 0) state.projectiles.push(projectile(`unit-hit-${index}`, 'snowball', state.player.x, state.player.z - 1, state.goblins[1].id))
      state.damageCooldown = 0 // Independent collision fixtures; real damage/phase logic still executes.
      if (index === 6) {
        game.setControl('shoot', true)
        game.setControl('accelerate', true)
      }
      advanceFrame()
      expect(game.getSnapshot().carHp).toBe(Math.max(0, MAX_CAR_HP - (index + 1) * SNOWBALL_DAMAGE))
    }
    expect(game.getSnapshot()).toMatchObject({ phase: 'gameover', ready: true, error: null, carHp: 0 })
    expect(canvas.dataset.gamePhase).toBe('gameover')
    expect(canvas.dataset.carHp).toBe('0')
    expect(frames.size).toBe(0)
    const ended = game.getSnapshot()
    const frozenSimulation = JSON.stringify(state)
    const draws = renderer.render.mock.calls.length
    game.setControl('shoot', true)
    game.setControl('gift', true)
    game.setControl('accelerate', true)
    expect(key(canvas, 'KeyQ').defaultPrevented).toBe(false)
    key(canvas, 'KeyP')
    pointer(canvas)
    canvas.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true }))
    game.start()
    game.resume()
    game.pause()
    advanceFrames(100, 100)
    expect(game.getSnapshot()).toBe(ended)
    expect(JSON.stringify(state)).toBe(frozenSimulation)
    expect(renderer.render).toHaveBeenCalledTimes(draws)
    expect(key(canvas, 'KeyR').defaultPrevented).toBe(true)
    expect(game.getSnapshot()).toMatchObject({
      phase: 'playing', carHp: MAX_CAR_HP, maxCarHp: MAX_CAR_HP,
      shotsFired: 0, protestersTagged: 0, cityCheer: 0, playerZ: -88,
    })
    advanceFrames(20)
    expect(game.getSnapshot()).toMatchObject({ speedKph: 0, shotsFired: 0 })
  })

  it.each(['shoot', 'accelerate'] as const)('clears protesters with %s, leaves horns ineffective, and updates the goal and city', (control) => {
    const { game, state, canvas, renderer } = combatFixture((state) => {
      placeCombatActors(state)
      Object.assign(state.goblins[1], { x: 72, z: 12 })
      Object.assign(state.goblins[3], { x: 0, z: -80 })
    })
    const protester = state.goblins[3]
    expect(protester.kind).toBe('protester')
    const initialHp = protester.hp
    const model = renderer.scene!.children.find((entry) => entry.position.x === protester.x && entry.position.z === protester.z)!
    game.start()
    tap(game, canvas, 'horn', 'touch')
    advanceFrames(20)
    expect(protester).toMatchObject({ tagged: false, hp: initialHp })
    expect(game.getSnapshot()).toMatchObject({ protestersTagged: 0, protesterGoal: PROTESTER_GOAL, goblinsTagged: 0, cityCheer: 0 })
    if (control === 'shoot') tap(game, canvas, 'shoot', 'keyboard')
    else game.setControl('accelerate', true)
    for (let index = 0; index < 150 && !protester.tagged; index += 1) advanceFrame()
    game.setControl('accelerate', false)
    expect(protester.tagged).toBe(true)
    expect(model.visible).toBe(false)
    expect(game.getSnapshot()).toMatchObject({ protestersTagged: 1, protesterGoal: PROTESTER_GOAL, goblinsTagged: 1, cityCheer: 1 / GOBLIN_GOAL, score: 150, carHp: MAX_CAR_HP, shotsFired: control === 'shoot' ? 2 : 0 })
    expect(canvas.dataset.cityCheer).toBe(String(1 / GOBLIN_GOAL))
  })

  it('changes actual sky/fog/lights on defeat, smoothly normally and immediately with reduced motion', () => {
    const { game, canvas, renderer } = mountedGame()
    const coldSky = renderedSky(renderer).clone()
    const city = object(renderer.scene!, 'original-winter-city')
    const sun = renderer.scene!.children.find((entry): entry is THREE.DirectionalLight => entry instanceof THREE.DirectionalLight)!
    const coldSun = sun.color.clone()
    game.start()
    tap(game, canvas, 'shoot', 'touch')
    for (let index = 0; index < 100 && game.getSnapshot().goblinsTagged === 0; index += 1) advanceFrame()
    expect(game.getSnapshot().goblinsTagged).toBe(1)
    expect(game.getSnapshot().cityCheer).toBe(1 / createCityLayout().goblins.length)
    expect(city.userData.cityCheer).toBeGreaterThan(0)
    expect(city.userData.cityCheer).toBeLessThan(game.getSnapshot().cityCheer)
    expect(renderedSky(renderer).equals(coldSky)).toBe(false)
    expect(sun.color.equals(coldSun)).toBe(false)
    expect((renderer.scene!.fog as THREE.Fog).color.equals(renderedSky(renderer))).toBe(true)
    const before = game.getSnapshot()
    game.setReducedMotion(true)
    expect(city.userData.cityCheer).toBe(game.getSnapshot().cityCheer)
    expect(canvas.dataset.cityVisualCheer).toBe(String(city.userData.cityCheer))
    const expectedSky = new THREE.Color(0x596357).lerp(new THREE.Color(0x91a4ba), 1 / GOBLIN_GOAL)
    expect(renderedSky(renderer).equals(expectedSky)).toBe(true)
    expect(game.getSnapshot().remainingSeconds).toBe(before.remainingSeconds)
    expect(game.getSnapshot().playerZ).toBe(before.playerZ)
    expect(renderer.camera!.fov).toBe(58)
  })

  it('renders a fully festive victory frame before stopping RAF and resets the city on restart', () => {
    const { game, state, canvas, renderer } = combatFixture((state) => {
      state.delivered = GIFT_GOAL
      state.children.slice(0, GIFT_GOAL).forEach((child) => { child.received = true })
      state.goblins.slice(0, -1).forEach((goblin) => { goblin.tagged = true; goblin.hp = 0 })
      state.goblinsTagged = GOBLIN_GOAL - 1
      state.protestersTagged = PROTESTER_GOAL
      state.score = 2000
      Object.assign(state.goblins.at(-1)!, { x: 0, z: -73, hp: 1, attackCooldown: 100 })
    })
    const city = object(renderer.scene!, 'original-winter-city')
    expect(game.getSnapshot().cityCheer).toBe((GOBLIN_GOAL - 1) / GOBLIN_GOAL)
    game.start()
    tap(game, canvas, 'shoot', 'touch')
    for (let index = 0; index < 100 && game.getSnapshot().phase === 'playing'; index += 1) advanceFrame()
    expect(game.getSnapshot()).toMatchObject({ phase: 'won', cityCheer: 1, delivered: GIFT_GOAL, goblinsTagged: GOBLIN_GOAL, protestersTagged: PROTESTER_GOAL })
    expect(game.getSnapshot().score).toBeGreaterThanOrEqual(2000)
    expect(state.goblins.every((goblin) => goblin.tagged)).toBe(true)
    expect(city.userData.cityCheer).toBe(1)
    expect(renderedSky(renderer).getHex()).toBe(0x91a4ba)
    expect((renderer.scene!.fog as THREE.Fog).color.equals(renderedSky(renderer))).toBe(true)
    expect(canvas.dataset.cityCheer).toBe('1')
    expect(canvas.dataset.cityVisualCheer).toBe('1')
    expect(frames.size).toBe(0)
    const won = game.getSnapshot()
    const draws = renderer.render.mock.calls.length
    game.resume()
    advanceFrames(30)
    expect(game.getSnapshot()).toBe(won)
    expect(renderer.render).toHaveBeenCalledTimes(draws)
    game.restart()
    expect(city.userData.cityCheer).toBe(0)
    expect(renderedSky(renderer).getHex()).toBe(0x596357)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', cityCheer: 0, carHp: MAX_CAR_HP, protestersTagged: 0, shotsFired: 0 })
  })

  it('bounds the combined kind pools at 64, reuses inactive models and releases evictions and pools once', () => {
    const { game, state, renderer } = combatFixture((state) => {
      state.projectiles = Array.from({ length: PROJECTILE_LIMIT }, (_, index) =>
        projectile(`pool-candy-${index}`, 'candy', -100 + index % 8, -100 + Math.floor(index / 8), 'player'))
    })
    const candy = projectileModels(renderer.scene!, 'candy')
    expect(candy).toHaveLength(PROJECTILE_LIMIT)
    const candyResources = resourceObserver()
    candy.forEach(candyResources.trackRoot)
    state.projectiles = []
    game.setReducedMotion(true)
    expect(projectileModels(renderer.scene!)).toHaveLength(0)
    expect([...candyResources.disposals.values()].every((listener) => listener.mock.calls.length === 0)).toBe(true)
    state.projectiles = Array.from({ length: PROJECTILE_LIMIT }, (_, index) =>
      projectile(`pool-snow-${index}`, 'snowball', -100 + index % 8, -100 + Math.floor(index / 8), state.goblins[1].id))
    game.setReducedMotion(false)
    const snowballs = projectileModels(renderer.scene!, 'snowball')
    expect(snowballs).toHaveLength(PROJECTILE_LIMIT)
    expect(candy.every((model) => model.parent === null)).toBe(true)
    candyResources.disposals.forEach((listener) => expect(listener).toHaveBeenCalledOnce())
    const snowballResources = resourceObserver()
    snowballs.forEach(snowballResources.trackRoot)
    state.projectiles = []
    game.setReducedMotion(true)
    expect([...snowballResources.disposals.values()].every((listener) => listener.mock.calls.length === 0)).toBe(true)
    state.projectiles = [
      projectile('reused-snow-1', 'snowball', 0, -100, state.goblins[1].id),
      projectile('reused-snow-2', 'snowball', 1, -100, state.goblins[1].id),
    ]
    game.setReducedMotion(false)
    expect(projectileModels(renderer.scene!, 'snowball')).toHaveLength(2)
    expect(projectileModels(renderer.scene!, 'snowball').every((model) => snowballs.includes(model))).toBe(true)
    state.projectiles = []
    game.setReducedMotion(true)
    game.dispose()
    game.dispose()
    candyResources.disposals.forEach((listener) => expect(listener).toHaveBeenCalledOnce())
    snowballResources.disposals.forEach((listener) => expect(listener).toHaveBeenCalledOnce())
    expect(renderer.dispose).toHaveBeenCalledOnce()
  })

  it('releases cached sign textures/material variants even when they are not in an active material slot', () => {
    const { game, renderer } = mountedGame()
    const city = object(renderer.scene!, 'original-winter-city')
    const unusedTexture = new THREE.CanvasTexture(document.createElement('canvas'))
    const unusedMaterial = new THREE.MeshBasicMaterial({ map: unusedTexture })
    city.userData.unitCachedVariants = { signs: new Map([['unused', { material: unusedMaterial }]]) }
    const observed = resourceObserver()
    observed.track(unusedTexture)
    observed.track(unusedMaterial)
    game.dispose()
    game.dispose()
    observed.disposals.forEach((listener) => expect(listener).toHaveBeenCalledOnce())
  })
})

describe('SnowlineGame graphics errors, resizing and resource ownership', () => {
  it('reports WebGL creation failure without throwing, and can retry through restart', () => {
    const game = newGame()
    const { container } = createContainer()
    graphics.failCreation = true
    expect(() => game.attach(container)).not.toThrow()
    expect(game.getSnapshot()).toMatchObject({ phase: 'intro', ready: false, frames: 0, triangles: 0 })
    expect(game.getSnapshot().error).toMatch(/WebGL 2/)
    expect(container.querySelector('canvas')).toBeNull()
    expect(frames.size).toBe(0)
    game.start()
    expect(game.getSnapshot().phase).toBe('intro')
    graphics.failCreation = false
    game.restart()
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', ready: true, error: null })
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('catches renderer failures, cancels RAF, and releases the failed renderer when restarted', () => {
    const { game, renderer } = mountedGame()
    game.start()
    renderer.render.mockImplementationOnce(() => { throw new Error('GPU render interrupted') })
    expect(() => advanceFrame()).not.toThrow()
    expect(game.getSnapshot()).toMatchObject({ phase: 'paused', ready: false })
    expect(game.getSnapshot().error).toMatch(/WebGL/)
    expect(frames.size).toBe(0)
    game.restart()
    expect(renderer.dispose).toHaveBeenCalledOnce()
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce()
    expect(graphics.instances).toHaveLength(2)
    expect(game.getSnapshot()).toMatchObject({ phase: 'playing', ready: true, error: null })
  })

  it('handles context loss/restoration without advancing the run or silently resuming', () => {
    const { game, canvas, renderer } = mountedGame()
    game.start()
    game.setControl('accelerate', true)
    advanceFrames(25)
    const before = game.getSnapshot()
    renderer.contextLost = true
    const lost = new Event('webglcontextlost', { cancelable: true })
    canvas.dispatchEvent(lost)
    expect(lost.defaultPrevented).toBe(true)
    expect(game.getSnapshot()).toMatchObject({ phase: 'paused', ready: false })
    expect(game.getSnapshot().error).toMatch(/WebGL/)
    expect(frames.size).toBe(0)
    expect(renderer.dispose).not.toHaveBeenCalled()
    const paused = game.getSnapshot()
    advanceFrames(50, 100)
    expect(game.getSnapshot()).toBe(paused)
    renderer.contextLost = false
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(game.getSnapshot()).toMatchObject({
      phase: 'paused', ready: true, error: null,
      playerX: paused.playerX, playerZ: paused.playerZ,
      remainingSeconds: before.remainingSeconds,
    })
    expect(frames.size).toBe(0)
    game.resume()
    expect(game.getSnapshot().phase).toBe('playing')
    expect(frames.size).toBe(1)
  })

  it('detects a lost WebGL context even before the browser emits its context-loss event', () => {
    const { game, renderer } = mountedGame()
    game.start()
    renderer.contextLost = true
    advanceFrame()
    expect(game.getSnapshot()).toMatchObject({ phase: 'paused', ready: false, remainingSeconds: RUN_SECONDS })
    expect(game.getSnapshot().error).toMatch(/WebGL/)
    expect(frames.size).toBe(0)
  })

  it.each([
    ['desktop', 1100, false, 3, 2],
    ['narrow viewport', 600, false, 3, 1.5],
    ['coarse-pointer device', 1100, true, 3, 1.5],
    ['ordinary DPR', 1100, false, 1, 1],
  ] as const)('caps pixel ratio correctly for %s', (_, width, coarse, ratio, expected) => {
    coarsePointer = coarse
    vi.stubGlobal('devicePixelRatio', ratio)
    const { renderer, container } = mountedGame(width, 400)
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(expected)
    expect(renderer.setSize).toHaveBeenLastCalledWith(width, 400, false)
    expect(renderer.camera!.aspect).toBeCloseTo(width / 400)
    expect(ResizeObserverDouble.instances[0].observe).toHaveBeenCalledWith(container)
  })

  it('resizes the real perspective camera and buffer without canvas overflow or extra intro animation', () => {
    const { game, canvas, renderer, size } = mountedGame()
    const projection = renderer.camera!.projectionMatrix.clone()
    const observer = ResizeObserverDouble.instances[0]
    observer.trigger()
    expect(renderer.render).toHaveBeenCalledOnce()
    size.width = 640
    size.height = 420
    observer.trigger()
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5)
    expect(renderer.setSize).toHaveBeenLastCalledWith(640, 420, false)
    expect(renderer.camera!.aspect).toBeCloseTo(640 / 420)
    expect(renderer.camera!.projectionMatrix.equals(projection)).toBe(false)
    expect(canvas.width).toBe(960)
    expect(canvas.height).toBe(630)
    expect(canvas.style.width).toBe('100%')
    expect(canvas.style.height).toBe('100%')
    expect(canvas.style.maxWidth).toBe('100%')
    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(game.getSnapshot()).toMatchObject({ phase: 'intro', remainingSeconds: RUN_SECONDS, playerZ: -88 })
    expect(frames.size).toBe(0)
    vi.stubGlobal('devicePixelRatio', 1)
    window.dispatchEvent(new Event('resize'))
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1)
  })

  it('cancels RAF on dispose, ignores stale callbacks/events, and disconnects observers exactly once', () => {
    const { game, canvas, renderer, size } = mountedGame()
    const observer = ResizeObserverDouble.instances[0]
    game.start()
    const [id, lateCallback] = [...frames][0]
    const draws = renderer.render.mock.calls.length
    game.dispose()
    const disposed = game.getSnapshot()
    expect(cancelFrame).toHaveBeenCalledWith(id)
    expect(frames.size).toBe(0)
    expect(canvas.isConnected).toBe(false)
    expect(observer.disconnect).toHaveBeenCalledOnce()
    lateCallback(now + 100)
    size.width = 300
    observer.trigger()
    window.dispatchEvent(new Event('resize'))
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    key(canvas, 'KeyR')
    expect(renderer.render).toHaveBeenCalledTimes(draws)
    expect(frames.size).toBe(0)
    expect(game.getSnapshot()).toBe(disposed)
    game.dispose()
    expect(renderer.dispose).toHaveBeenCalledOnce()
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce()
    expect(observer.disconnect).toHaveBeenCalledOnce()
  })

  it('disposes actual shared geometry/material/textures, instances, shadow targets and pooled gifts once', () => {
    graphics.createShadowTargets = true
    const { game, canvas, renderer } = mountedGame()
    const scene = renderer.scene!
    const observed = resourceObserver()
    observed.trackRoot(scene)
    const resources = [...observed.disposals.keys()]
    expect(resources.filter((resource) => resource instanceof THREE.BufferGeometry).length).toBeGreaterThan(20)
    expect(resources.filter((resource) => resource instanceof THREE.Material).length).toBeGreaterThan(20)
    expect(resources.filter((resource) => resource instanceof THREE.CanvasTexture).length).toBeGreaterThan(0)
    expect(resources.filter((resource) => resource instanceof THREE.InstancedMesh).length).toBeGreaterThan(10)
    expect(resources.filter((resource) => resource instanceof THREE.WebGLRenderTarget)).toHaveLength(2)
    const geometryReferences: THREE.BufferGeometry[] = []
    scene.traverse((entry) => { if (entry instanceof THREE.Mesh) geometryReferences.push(entry.geometry) })
    expect(new Set(geometryReferences).size).toBeLessThan(geometryReferences.length)
    game.start()
    tap(game, canvas, 'gift', 'touch')
    advanceFrames(2)
    const watch = scene.children.find((entry) => entry.name === 'gold-watch-gift')!
    expect(watch).toBeInstanceOf(THREE.Group)
    observed.trackRoot(watch)
    advanceFrames(50)
    expect(game.getSnapshot().delivered).toBe(1)
    expect(watch.parent).toBeNull()
    expect([...observed.disposals.values()].every((listener) => listener.mock.calls.length === 0)).toBe(true)
    game.setControl('accelerate', true)
    for (let index = 0; index < 120 && (game.getSnapshot().giftTargetDistance ?? Infinity) > 15; index += 1) advanceFrame()
    game.setControl('accelerate', false)
    expect(game.getSnapshot().giftTargetDistance).not.toBeNull()
    expect(game.getSnapshot().giftTargetDistance!).toBeLessThanOrEqual(15)
    // The released first tap must not fire again when another child becomes reachable.
    expect(game.getSnapshot().giftsRemaining).toBe(INITIAL_WATCHES - 1)
    tap(game, canvas, 'gift', 'touch')
    advanceFrame()
    expect(scene.children.find((entry) => entry.name === 'gold-watch-gift')).toBe(watch)
    advanceFrames(50)
    expect(game.getSnapshot().delivered).toBe(2)
    expect(watch.parent).toBeNull()
    game.dispose()
    game.dispose()
    expect(scene.children).toHaveLength(0)
    observed.disposals.forEach((listener) => expect(listener).toHaveBeenCalledOnce())
    expect(renderer.dispose).toHaveBeenCalledOnce()
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce()
  })
})
