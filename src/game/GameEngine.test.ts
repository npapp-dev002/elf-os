import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { SnowlineGame } from './GameEngine'
import type { GameSnapshot } from './types'
import { INITIAL_WATCHES, RUN_SECONDS } from './types'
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

function tap(game: SnowlineGame, canvas: HTMLCanvasElement, action: 'gift' | 'horn', source: 'keyboard' | 'touch'): void {
  if (source === 'keyboard') {
    const code = action === 'gift' ? 'KeyE' : 'KeyF'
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
  return { disposals, trackRoot }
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
