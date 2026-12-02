import * as THREE from 'three'
import {
  createCandyProjectile, createCar, createChild, createCity, createGoblin,
  createSnowballProjectile, createWatch, setCityCheer,
} from './models'
import {
  createSimulation,
  nearestRecipient,
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stepSimulation,
} from './simulation'
import type {
  CityLayout, ControlAction, ControlInput, GameDifficulty, GameEvent, GameSnapshot, ProjectileKind, Simulation,
} from './types'
import { GAME_DIFFICULTIES, MAX_CAR_HP, PROJECTILE_LIMIT, RUN_SECONDS } from './types'
import { createCityLayout } from './world'

type CarModel = ReturnType<typeof createCar>
type CharacterModel = ReturnType<typeof createChild>
type WatchModel = ReturnType<typeof createWatch>

interface CharacterView {
  model: CharacterModel
  baseY: number
  leftRest: THREE.Euler
  rightRest: THREE.Euler
  beacon: THREE.Object3D | null
  receivedGift: THREE.Object3D | null
  hpFill: THREE.Object3D | null
  hpFillScale: number
}

interface TagEffect { group: THREE.Group; material: THREE.MeshBasicMaterial; elapsed: number }
interface ProjectileView { group: THREE.Group; kind: ProjectileKind }
interface DisposableResource { dispose(): void }

interface CheerPalette {
  coldSky: THREE.Color
  festiveSky: THREE.Color
  coldSun: THREE.Color
  festiveSun: THREE.Color
  coldHemisphere: THREE.Color
  festiveHemisphere: THREE.Color
  coldGround: THREE.Color
  festiveGround: THREE.Color
}

interface GraphicsMount {
  container: HTMLElement
  canvas: HTMLCanvasElement
  document: Document
  window: Window
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  hemisphere: THREE.HemisphereLight
  city: THREE.Group
  sky: THREE.Color
  fog: THREE.Fog
  cheerPalette: CheerPalette
  cheer: number
  car: CarModel
  carBaseY: number
  wheelRest: Map<THREE.Object3D, THREE.Euler>
  goblins: CharacterView[]
  children: CharacterView[]
  tagEffects: TagEffect[]
  watches: Map<string, WatchModel>
  watchPool: WatchModel[]
  projectiles: Map<string, ProjectileView>
  projectilePools: Record<ProjectileKind, THREE.Group[]>
  releasedResources: Set<DisposableResource>
  desiredPosition: THREE.Vector3
  desiredTarget: THREE.Vector3
  cameraTarget: THREE.Vector3
  observer: ResizeObserver | null
  cleanups: Array<() => void>
  width: number
  height: number
  pixelRatio: number
  frameInterval: number
  disposed: boolean
}

const KEY_CONTROLS: Readonly<Record<string, ControlAction>> = {
  KeyW: 'accelerate', ArrowUp: 'accelerate',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'handbrake', KeyE: 'gift', KeyF: 'horn', KeyQ: 'shoot',
}

const GRAPHICS_UNAVAILABLE = 'Snowline Chase needs WebGL 2. Try a browser with hardware-accelerated 3D enabled. The rest of ELF OS is still available.'
const GRAPHICS_INTERRUPTED = 'The WebGL connection was interrupted. Your run is paused. Resume after 3D reconnects, or restart to try again.'
const COLD_SKY = 0x596357
const FESTIVE_SKY = 0x91a4ba

function isTapAction(action: ControlAction): boolean {
  return action === 'gift' || action === 'horn' || action === 'shoot'
}

function characterView(model: CharacterModel): CharacterView {
  const hpFill = model.group.getObjectByName('goblin-health-fill') ?? null
  return {
    model,
    baseY: model.group.position.y,
    leftRest: model.leftArm.rotation.clone(),
    rightRest: model.rightArm.rotation.clone(),
    beacon: model.group.getObjectByName('gift-beacon') ?? null,
    receivedGift: model.group.getObjectByName('received-gift') ?? null,
    hpFill,
    hpFillScale: hpFill?.scale.x ?? 1,
  }
}

function createTagEffect(): TagEffect {
  const group = new THREE.Group()
  group.name = 'harmless-magic-tag'
  group.visible = false
  const material = new THREE.MeshBasicMaterial({ color: 0xf3d58d, transparent: true, depthWrite: false })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.035, 5, 20), material)
  ring.rotation.x = Math.PI / 2
  group.add(ring)
  const geometry = new THREE.OctahedronGeometry(0.12)
  for (let index = 0; index < 6; index += 1) {
    const sparkle = new THREE.Mesh(geometry, material)
    const angle = index * Math.PI / 3
    sparkle.position.set(Math.sin(angle) * 0.6, 0.3, Math.cos(angle) * 0.6)
    group.add(sparkle)
  }
  return { group, material, elapsed: Infinity }
}

function safelyDispose(resource: { dispose(): void }): void {
  try {
    resource.dispose()
  } catch {
    // A lost context must not prevent the rest of the resources being released.
  }
}

function collectTextures(value: unknown, textures: Set<DisposableResource>): void {
  if (value instanceof THREE.Texture) textures.add(value)
  else if (Array.isArray(value)) value.forEach((entry) => collectTextures(entry, textures))
}

/** City sign variants can be cached before/after they occupy a material slot. */
function collectCachedResources(value: unknown, resources: Set<DisposableResource>, visited: Set<object>): void {
  if (!value || typeof value !== 'object' || visited.has(value)) return
  visited.add(value)
  if (value instanceof THREE.Texture || value instanceof THREE.BufferGeometry) resources.add(value)
  else if (value instanceof THREE.Material) {
    resources.add(value)
    Object.values(value).forEach((entry) => collectCachedResources(entry, resources, visited))
  } else if (Array.isArray(value)) value.forEach((entry) => collectCachedResources(entry, resources, visited))
  else if (value instanceof Map || value instanceof Set) {
    value.forEach((entry) => collectCachedResources(entry, resources, visited))
  } else if (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) {
    Object.values(value).forEach((entry) => collectCachedResources(entry, resources, visited))
  }
}

function objectResources(roots: THREE.Object3D[]): Set<DisposableResource> {
  const resources = new Set<DisposableResource>()
  const materials = new Set<THREE.Material>()
  const visited = new Set<object>()
  for (const root of roots) {
    root.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.geometry) resources.add(mesh.geometry)
      const entries = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of entries) {
        if (!material || materials.has(material)) continue
        materials.add(material)
        resources.add(material)
        Object.values(material).forEach((value) => collectTextures(value, resources))
        if (material instanceof THREE.ShaderMaterial) {
          Object.values(material.uniforms).forEach((uniform) => collectTextures(uniform.value, resources))
        }
      }
      if (object instanceof THREE.InstancedMesh) resources.add(object)
      collectCachedResources(object.userData, resources, visited)
    })
    if (root instanceof THREE.Scene) {
      collectTextures(root.background, resources)
      collectTextures(root.environment, resources)
    }
  }
  return resources
}

/** Also used for pool eviction; shared resources still in use must stay alive. */
function releaseObjects(
  roots: THREE.Object3D[], released: Set<DisposableResource>, retained: THREE.Object3D[] = [],
): void {
  const keep = retained.length > 0 ? objectResources(retained) : new Set<DisposableResource>()
  objectResources(roots).forEach((resource) => {
    if (released.has(resource) || keep.has(resource)) return
    released.add(resource)
    safelyDispose(resource)
  })
}

/** Factories can share resources between meshes; dispose every resource only once. */
function releaseScene(
  scene: THREE.Scene, detached: THREE.Object3D[], released = new Set<DisposableResource>(),
): void {
  releaseObjects([scene, ...detached], released)
  scene.clear()
}

function releaseRenderer(renderer: THREE.WebGLRenderer): void {
  safelyDispose(renderer)
  try {
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
  } catch {
    // Some browsers have already released the context when the canvas is removed.
  }
}

/**
 * The constructor is deliberately DOM/WebGL-free. React can construct this store
 * during rendering, and StrictMode can attach → dispose → attach the same store.
 */
export class SnowlineGame {
  private layout: CityLayout
  private simulation: Simulation
  private snapshot: GameSnapshot
  private readonly listeners = new Set<() => void>()
  private readonly keyboardControls = new Set<ControlAction>()
  private readonly touchControls = new Set<ControlAction>()
  private readonly pendingActions = new Set<ControlAction>()
  private handledPointerClick = false
  private mounted: GraphicsMount | null = null
  private container: HTMLElement | null = null
  private ready = false
  private error: string | null = null
  private pendingGraphicsError: string | null = null
  private reducedMotion = false
  private frameId: number | null = null
  private frameGeneration = 0
  private lastFrameAt: number | null = null
  private lastPublishedAt = 0
  private frames = 0
  private triangles = 0
  private wheelSpin = 0

  constructor(difficulty: GameDifficulty = 'easy') {
    this.layout = createCityLayout(difficulty)
    this.simulation = createSimulation(this.layout)
    this.snapshot = Object.freeze(this.buildSnapshot())
  }

  getSnapshot = (): GameSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  attach(container: HTMLElement): void {
    if (this.mounted?.container === container && this.ready && !this.error) return
    if (this.mounted) this.dispose()
    this.container = container
    this.error = null
    this.pendingGraphicsError = null
    this.ready = false
    const document = container.ownerDocument
    const window = document.defaultView
    if (!window) {
      this.error = GRAPHICS_UNAVAILABLE
      this.publishSnapshot()
      return
    }

    const canvas = document.createElement('canvas')
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', 'Snowline Chase 3D driving game')
    canvas.setAttribute('aria-describedby', 'arcade-instructions')
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.maxWidth = '100%'
    canvas.style.maxHeight = '100%'
    canvas.style.touchAction = 'pan-y'
    canvas.style.userSelect = 'none'

    const cleanups: Array<() => void> = []
    const creationError = () => { this.pendingGraphicsError = GRAPHICS_UNAVAILABLE }
    canvas.addEventListener('webglcontextcreationerror', creationError)
    cleanups.push(() => canvas.removeEventListener('webglcontextcreationerror', creationError))
    let renderer: THREE.WebGLRenderer | null = null
    let scene: THREE.Scene | null = null
    let sun: THREE.DirectionalLight | null = null

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !this.isMobile(window, container.clientWidth),
        alpha: false,
        powerPreference: 'high-performance',
      })
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.18
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.debug.onShaderError = () => {
        this.pendingGraphicsError = 'Your browser could not render the 3D scene. Restart the game or try a browser with WebGL 2 enabled.'
      }

      scene = new THREE.Scene()
      const sky = new THREE.Color(COLD_SKY)
      const fog = new THREE.Fog(COLD_SKY, 28, 110)
      const cheerPalette: CheerPalette = {
        coldSky: new THREE.Color(COLD_SKY), festiveSky: new THREE.Color(FESTIVE_SKY),
        coldSun: new THREE.Color(0xc1d4c9), festiveSun: new THREE.Color(0xffdfa9),
        coldHemisphere: new THREE.Color(0xabb9ab), festiveHemisphere: new THREE.Color(0xe5f5ff),
        coldGround: new THREE.Color(0x252e25), festiveGround: new THREE.Color(0x566e65),
      }
      scene.background = sky
      scene.fog = fog
      const hemisphere = new THREE.HemisphereLight(0xabb9ab, 0x252e25, 1.5)
      scene.add(hemisphere)
      sun = new THREE.DirectionalLight(0xc1d4c9, 1.6)
      sun.castShadow = true
      sun.shadow.mapSize.set(1024, 1024)
      sun.shadow.camera.left = -32
      sun.shadow.camera.right = 32
      sun.shadow.camera.top = 32
      sun.shadow.camera.bottom = -32
      sun.shadow.camera.near = 1
      sun.shadow.camera.far = 140
      sun.shadow.bias = -0.0003
      sun.shadow.normalBias = 0.035
      scene.add(sun, sun.target)
      const city = createCity(this.layout)
      scene.add(city)

      const car = createCar()
      scene.add(car.group)
      const wheelRest = new Map<THREE.Object3D, THREE.Euler>()
      for (const wheel of [...car.wheels, ...car.frontWheels]) wheelRest.set(wheel, wheel.rotation.clone())
      const goblins = this.simulation.goblins.map((goblin, index) => {
        const view = characterView(createGoblin(index, goblin.kind))
        scene!.add(view.model.group)
        return view
      })
      const children = this.simulation.children.map((_, index) => {
        const view = characterView(createChild(index))
        scene!.add(view.model.group)
        return view
      })
      const tagEffects = this.simulation.goblins.map(() => {
        const effect = createTagEffect()
        scene!.add(effect.group)
        return effect
      })
      const mounted: GraphicsMount = {
        container, canvas, document, window, renderer, scene, sun, car,
        hemisphere, city, sky, fog, cheerPalette, cheer: -1,
        camera: new THREE.PerspectiveCamera(58, 1, 0.1, 300),
        carBaseY: car.group.position.y,
        wheelRest, goblins, children, tagEffects,
        watches: new Map(), watchPool: [],
        projectiles: new Map(), projectilePools: { candy: [], snowball: [] },
        releasedResources: new Set(),
        desiredPosition: new THREE.Vector3(),
        desiredTarget: new THREE.Vector3(),
        cameraTarget: new THREE.Vector3(),
        observer: null, cleanups,
        width: 0, height: 0, pixelRatio: 0,
        frameInterval: 1000 / 60,
        disposed: false,
      }
      this.mounted = mounted
      this.frames = 0
      this.triangles = 0
      container.appendChild(canvas)
      this.installListeners(mounted)
      this.resizeRenderer(mounted)
      this.syncScene(mounted, 0, true)
      if (this.renderScene(mounted)) {
        this.ready = true
        this.publishSnapshot()
        if (this.simulation.phase === 'playing') this.startLoop()
      }
    } catch {
      const message = this.pendingGraphicsError ?? GRAPHICS_UNAVAILABLE
      this.stopLoop()
      if (this.mounted) {
        this.releaseMount(this.mounted)
        this.mounted = null
      } else {
        cleanups.forEach((cleanup) => cleanup())
        if (scene) releaseScene(scene, [])
        if (sun) safelyDispose(sun.shadow)
        if (renderer) releaseRenderer(renderer)
        canvas.remove()
      }
      this.clearControls()
      if (this.simulation.phase === 'playing') pauseSimulation(this.simulation)
      this.ready = false
      this.error = message
      this.publishSnapshot()
    }
  }

  start(): void {
    if (!this.ready || this.error || !this.mounted || this.mounted.document.hidden) return
    if (this.simulation.phase === 'paused') {
      this.resume()
      return
    }
    if (this.simulation.phase !== 'intro') return
    this.clearControls()
    startSimulation(this.simulation)
    this.focusCanvas()
    this.renderStillFrame()
    this.publishSnapshot()
    this.startLoop()
  }

  pause(): void {
    this.clearControls()
    this.stopLoop()
    if (this.simulation.phase !== 'playing') return
    pauseSimulation(this.simulation)
    this.renderStillFrame()
    this.publishSnapshot()
  }

  resume(): void {
    if (!this.ready || this.error || !this.mounted || this.mounted.document.hidden || this.simulation.phase !== 'paused') return
    this.clearControls()
    resumeSimulation(this.simulation)
    this.focusCanvas()
    this.renderStillFrame()
    this.publishSnapshot()
    this.startLoop()
  }

  restart(): void {
    this.stopLoop()
    this.clearControls()
    this.simulation = createSimulation(this.layout)
    this.wheelSpin = 0
    this.mounted?.tagEffects.forEach((effect) => { effect.elapsed = Infinity })
    if (this.error && this.container) {
      const container = this.container
      this.dispose()
      this.attach(container)
    }
    if (this.ready && !this.mounted?.document.hidden) startSimulation(this.simulation)
    this.focusCanvas()
    this.renderStillFrame(true)
    this.publishSnapshot()
    if (this.simulation.phase === 'playing') this.startLoop()
  }

  /** A deliberate level change resets only the arcade and waits for Start run. */
  setDifficulty(difficulty: GameDifficulty): void {
    if (!GAME_DIFFICULTIES.includes(difficulty) || difficulty === this.layout.difficulty) return
    const container = this.container
    this.dispose()
    this.layout = createCityLayout(difficulty)
    this.simulation = createSimulation(this.layout)
    this.error = null
    this.pendingGraphicsError = null
    this.wheelSpin = 0
    this.frames = 0
    this.triangles = 0
    this.publishSnapshot()
    if (container) this.attach(container)
  }

  setControl(action: ControlAction, pressed: boolean): void {
    if (pressed && this.ready && this.simulation.phase === 'playing') {
      if (isTapAction(action) && !this.touchControls.has(action)) this.pendingActions.add(action)
      this.touchControls.add(action)
    }
    else this.touchControls.delete(action)
  }

  setReducedMotion(value: boolean): void {
    if (this.reducedMotion === value) return
    this.reducedMotion = value
    this.renderStillFrame()
    this.publishSnapshot()
  }

  dispose(): void {
    this.stopLoop()
    this.clearControls()
    const mounted = this.mounted
    this.mounted = null
    this.container = null
    this.ready = false
    if (mounted) this.releaseMount(mounted)
    // React's external-store subscriptions survive StrictMode's effect cleanup.
    this.publishSnapshot()
  }

  private isMobile(window: Window, width: number): boolean {
    return (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) || (width > 0 && width < 768)
  }

  private installListeners(mounted: GraphicsMount): void {
    const { canvas, document, window, cleanups } = mounted
    canvas.addEventListener('keydown', this.onKeyDown)
    canvas.addEventListener('keyup', this.onKeyUp)
    canvas.addEventListener('blur', this.onCanvasBlur)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('click', this.onClick)
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    canvas.addEventListener('webglcontextrestored', this.onContextRestored)
    window.addEventListener('blur', this.onBlur)
    window.addEventListener('resize', this.onResize)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    cleanups.push(
      () => canvas.removeEventListener('keydown', this.onKeyDown),
      () => canvas.removeEventListener('keyup', this.onKeyUp),
      () => canvas.removeEventListener('blur', this.onCanvasBlur),
      () => canvas.removeEventListener('pointerdown', this.onPointerDown),
      () => canvas.removeEventListener('click', this.onClick),
      () => canvas.removeEventListener('webglcontextlost', this.onContextLost),
      () => canvas.removeEventListener('webglcontextrestored', this.onContextRestored),
      () => window.removeEventListener('blur', this.onBlur),
      () => window.removeEventListener('resize', this.onResize),
      () => document.removeEventListener('visibilitychange', this.onVisibilityChange),
    )
    if (typeof ResizeObserver !== 'undefined') {
      mounted.observer = new ResizeObserver(this.onResize)
      mounted.observer.observe(mounted.container)
    }
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.mounted?.document.activeElement !== this.mounted?.canvas || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.code === 'Escape') {
      this.pause()
      return // Escape still reaches the application's menus.
    }
    if (event.code === 'KeyP' && !event.repeat && (this.simulation.phase === 'playing' || this.simulation.phase === 'paused')) {
      event.preventDefault()
      if (this.simulation.phase === 'playing') this.pause()
      else this.resume()
      return
    }
    if (event.code === 'KeyR' && !event.repeat && this.ready) {
      event.preventDefault()
      this.restart()
      return
    }
    const action = KEY_CONTROLS[event.code]
    if (action && this.simulation.phase === 'playing' && this.ready) {
      event.preventDefault()
      if (isTapAction(action) && !event.repeat) this.pendingActions.add(action)
      this.keyboardControls.add(action)
    }
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    const action = KEY_CONTROLS[event.code]
    if (!action) return
    this.keyboardControls.delete(action)
    if (this.simulation.phase === 'playing' && !event.ctrlKey && !event.metaKey && !event.altKey) event.preventDefault()
  }

  private onBlur = (): void => { this.pause() }

  private onCanvasBlur = (): void => { this.keyboardControls.clear() }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    // The following compatibility click is handled here (or intentionally ignored
    // for touch). Do not fire twice if a RAF occurs between pointerdown and click.
    this.handledPointerClick = true
    if (event.pointerType !== 'mouse' || event.ctrlKey || event.metaKey || event.altKey) return
    if (!this.ready || this.simulation.phase !== 'playing') return
    this.focusCanvas()
    this.pendingActions.add('shoot')
    event.preventDefault()
  }

  private onClick = (event: MouseEvent): void => {
    const handled = this.handledPointerClick
    this.handledPointerClick = false
    if (handled || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey) return
    if ('pointerType' in event && event.pointerType && event.pointerType !== 'mouse') return
    if ('sourceCapabilities' in event && (event.sourceCapabilities as { firesTouchEvents?: boolean } | null)?.firesTouchEvents) return
    if (!this.ready || this.simulation.phase !== 'playing') return
    this.focusCanvas()
    this.pendingActions.add('shoot')
    event.preventDefault()
  }

  private onVisibilityChange = (): void => {
    if (this.mounted?.document.hidden) this.pause()
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault()
    this.failGraphics(GRAPHICS_INTERRUPTED)
  }

  private onContextRestored = (): void => {
    const mounted = this.mounted
    if (!mounted || mounted.disposed) return
    this.pendingGraphicsError = null
    this.error = null
    try {
      this.resizeRenderer(mounted)
      this.syncScene(mounted, 0)
      if (this.renderScene(mounted)) this.ready = true
      this.publishSnapshot()
    } catch {
      this.failGraphics(GRAPHICS_UNAVAILABLE)
    }
  }

  private onResize = (): void => {
    const mounted = this.mounted
    if (!mounted || mounted.disposed) return
    try {
      if (this.resizeRenderer(mounted) && this.ready && this.simulation.phase !== 'playing') {
        this.renderStillFrame()
        this.publishSnapshot()
      }
    } catch {
      this.failGraphics(GRAPHICS_UNAVAILABLE)
    }
  }

  private resizeRenderer(mounted: GraphicsMount): boolean {
    const bounds = mounted.container.getBoundingClientRect()
    const width = Math.max(1, Math.floor(mounted.container.clientWidth || bounds.width))
    const height = Math.max(1, Math.floor(mounted.container.clientHeight || bounds.height))
    const mobile = this.isMobile(mounted.window, width)
    const pixelRatio = Math.min(mounted.window.devicePixelRatio || 1, mobile ? 1.5 : 2)
    mounted.frameInterval = 1000 / (mobile ? 30 : 60)
    if (mounted.width === width && mounted.height === height && mounted.pixelRatio === pixelRatio) return false
    mounted.width = width
    mounted.height = height
    mounted.pixelRatio = pixelRatio
    mounted.renderer.setPixelRatio(pixelRatio)
    mounted.renderer.setSize(width, height, false)
    mounted.camera.aspect = width / height
    mounted.camera.updateProjectionMatrix()
    return true
  }

  private focusCanvas(): void {
    if (this.ready) this.mounted?.canvas.focus({ preventScroll: true })
  }

  private clearControls(): void {
    this.keyboardControls.clear()
    this.touchControls.clear()
    this.pendingActions.clear()
    this.handledPointerClick = false
  }

  private resolveInput(): ControlInput {
    const down = (action: ControlAction) => this.keyboardControls.has(action) || this.touchControls.has(action) || this.pendingActions.has(action)
    return {
      throttle: Number(down('accelerate')) - Number(down('brake')),
      // With forward +Z, screen-right in the chase view is world -X.
      steer: Number(down('left')) - Number(down('right')),
      handbrake: down('handbrake'),
      gift: down('gift'),
      horn: down('horn'),
      shoot: down('shoot'),
    }
  }

  private startLoop(): void {
    if (this.frameId !== null) return
    this.lastFrameAt = null
    this.queueFrame()
  }

  private queueFrame(): void {
    const mounted = this.mounted
    if (mounted && this.ready && this.simulation.phase === 'playing' && this.frameId === null) {
      const generation = this.frameGeneration
      this.frameId = mounted.window.requestAnimationFrame((timestamp) => {
        if (this.mounted !== mounted || mounted.disposed || this.frameGeneration !== generation) return
        this.onFrame(timestamp)
      })
    }
  }

  private stopLoop(): void {
    if (this.frameId !== null) this.mounted?.window.cancelAnimationFrame(this.frameId)
    this.frameId = null
    this.lastFrameAt = null
    this.frameGeneration += 1
  }

  private onFrame = (now: number): void => {
    this.frameId = null
    const mounted = this.mounted
    if (!mounted || !this.ready || this.simulation.phase !== 'playing') return
    if (mounted.document.hidden) {
      this.pause()
      return
    }
    if (this.lastFrameAt !== null && now - this.lastFrameAt < mounted.frameInterval - 0.5) {
      this.queueFrame()
      return
    }
    const dt = this.lastFrameAt === null ? 0 : Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000))
    this.lastFrameAt = now
    try {
      const events: GameEvent[] = stepSimulation(this.simulation, this.resolveInput(), dt, this.layout)
      if (dt > 0) this.pendingActions.clear()
      if (this.simulation.phase !== 'playing') this.clearControls()
      events.forEach((event) => {
        if (event.type !== 'goblin-tagged') return
        const index = this.simulation.goblins.findIndex((goblin) => goblin.id === event.id)
        const effect = mounted.tagEffects[index]
        if (effect) {
          effect.elapsed = 0
          effect.group.position.set(event.x, event.y, event.z)
        }
      })
      this.syncScene(mounted, dt)
      if (!this.renderScene(mounted)) return
      const important = events.some((event) => event.type !== 'collision') || this.hasImportantChange()
      if (important || now - this.lastPublishedAt >= 100) this.publishSnapshot(now)
      if (this.simulation.phase !== 'playing') {
        this.clearControls()
        this.stopLoop()
      } else this.queueFrame()
    } catch {
      this.failGraphics('Snowline Chase was interrupted. Restart the game to try again; the rest of ELF OS is still available.')
    }
  }

  private syncScene(mounted: GraphicsMount, dt: number, snapCamera = false): void {
    const state = this.simulation
    const { player } = state
    this.syncCityCheer(mounted, dt, snapCamera)
    const forwardX = Math.sin(player.yaw)
    const forwardZ = Math.cos(player.yaw)
    mounted.car.group.position.set(player.x, mounted.carBaseY, player.z)
    mounted.car.group.rotation.y = player.yaw
    this.wheelSpin = (this.wheelSpin - (player.vx * forwardX + player.vz * forwardZ) * dt / 0.42) % (Math.PI * 2)
    for (const wheel of mounted.car.wheels) wheel.rotation.x = mounted.wheelRest.get(wheel)!.x + this.wheelSpin
    const steer = this.resolveInput().steer * 0.36
    for (const wheel of mounted.car.frontWheels) wheel.rotation.y = mounted.wheelRest.get(wheel)!.y + steer

    state.goblins.forEach((goblin, index) => {
      const view = mounted.goblins[index]
      if (!view) return
      const stride = !this.reducedMotion && goblin.kind !== 'big' && state.elapsed > 0 ? Math.sin(state.elapsed * 7 + index) : 0
      view.model.group.visible = !goblin.tagged
      view.model.group.position.set(goblin.x, view.baseY + Math.abs(stride) * 0.055, goblin.z)
      view.model.group.rotation.y = goblin.heading
      if (view.hpFill) {
        const health = goblin.maxHp > 0 ? Math.max(0, Math.min(1, goblin.hp / goblin.maxHp)) : 0
        view.hpFill.scale.x = view.hpFillScale * health
        view.hpFill.visible = !goblin.tagged && health > 0
      }
      view.model.leftArm.rotation.copy(view.leftRest)
      view.model.rightArm.rotation.copy(view.rightRest)
      view.model.leftArm.rotation.x += stride * 0.28
      view.model.rightArm.rotation.x -= stride * 0.28
    })
    state.children.forEach((child, index) => {
      const view = mounted.children[index]
      if (!view) return
      view.model.group.position.set(child.x, view.baseY, child.z)
      view.model.group.rotation.y = Math.atan2(player.x - child.x, player.z - child.z)
      view.model.leftArm.rotation.copy(view.leftRest)
      view.model.rightArm.rotation.copy(view.rightRest)
      if (view.beacon) view.beacon.visible = !child.received
      if (view.receivedGift) view.receivedGift.visible = child.received
      if ((!child.received && state.elapsed > 0) || child.wave > 0) {
        view.model.rightArm.rotation.z += 2.1
        if (!this.reducedMotion) view.model.rightArm.rotation.z += Math.sin(state.elapsed * 9) * 0.2
      }
    })

    mounted.tagEffects.forEach((effect) => {
      effect.elapsed += dt
      effect.group.visible = !this.reducedMotion && effect.elapsed < 0.7
      if (!effect.group.visible) return
      effect.group.scale.setScalar(0.65 + effect.elapsed * 2)
      effect.material.opacity = Math.max(0, 1 - effect.elapsed / 0.7)
      effect.group.rotation.y = effect.elapsed * 2
    })

    const activeGifts = new Set(state.gifts.map((gift) => gift.id))
    for (const [id, watch] of mounted.watches) {
      if (!activeGifts.has(id)) {
        watch.removeFromParent()
        mounted.watches.delete(id)
        mounted.watchPool.push(watch)
      }
    }
    for (const gift of state.gifts) {
      let watch = mounted.watches.get(gift.id)
      if (!watch) {
        watch = mounted.watchPool.pop() ?? createWatch()
        mounted.watches.set(gift.id, watch)
        mounted.scene.add(watch)
      }
      watch.position.set(gift.x, gift.y, gift.z)
      watch.rotation.set(this.reducedMotion ? 0.2 : gift.elapsed * 7, this.reducedMotion ? 0.4 : gift.elapsed * 5, 0)
    }
    this.syncProjectiles(mounted)

    // Forward is +Z: a calm GTA-style chase view, with a fixed FOV and no shake.
    mounted.desiredPosition.set(player.x - forwardX * 12, 7.2, player.z - forwardZ * 12)
    mounted.desiredTarget.set(player.x + forwardX * 5, 1.3, player.z + forwardZ * 5)
    if (snapCamera) {
      mounted.camera.position.copy(mounted.desiredPosition)
      mounted.cameraTarget.copy(mounted.desiredTarget)
    } else {
      mounted.camera.position.lerp(mounted.desiredPosition, 1 - Math.exp(-7 * dt))
      mounted.cameraTarget.lerp(mounted.desiredTarget, 1 - Math.exp(-9 * dt))
    }
    mounted.camera.lookAt(mounted.cameraTarget)
    mounted.sun.position.set(player.x - 38, 62, player.z - 30)
    mounted.sun.target.position.set(player.x, 0, player.z)
  }

  private actualCityCheer(): number {
    return this.layout.goblins.length > 0
      ? Math.max(0, Math.min(1, this.simulation.goblinsTagged / this.layout.goblins.length))
      : 0
  }

  private syncCityCheer(mounted: GraphicsMount, dt: number, snap = false): void {
    const target = this.simulation.phase === 'won' ? 1 : this.actualCityCheer()
    let cheer = mounted.cheer
    if (snap || this.reducedMotion || this.simulation.phase === 'won') cheer = target
    else if (this.simulation.phase === 'playing' && dt > 0) {
      cheer += (target - cheer) * (1 - Math.exp(-4 * dt))
      if (Math.abs(target - cheer) < 0.0005) cheer = target
    }
    if (cheer === mounted.cheer) return
    mounted.cheer = cheer
    setCityCheer(mounted.city, cheer)
    const colors = mounted.cheerPalette
    // These are the actual scene background/fog colours used by WebGLRenderer,
    // not a metadata-only indication of the city being restored.
    mounted.sky.copy(colors.coldSky).lerp(colors.festiveSky, cheer)
    mounted.fog.color.copy(mounted.sky)
    mounted.fog.near = 28 + 14 * cheer
    mounted.fog.far = 110 + 45 * cheer
    mounted.sun.color.copy(colors.coldSun).lerp(colors.festiveSun, cheer)
    mounted.sun.intensity = 1.6 + 1.4 * cheer
    mounted.hemisphere.color.copy(colors.coldHemisphere).lerp(colors.festiveHemisphere, cheer)
    mounted.hemisphere.groundColor.copy(colors.coldGround).lerp(colors.festiveGround, cheer)
    mounted.hemisphere.intensity = 1.5 + 0.6 * cheer
  }

  private syncProjectiles(mounted: GraphicsMount): void {
    const states = this.simulation.projectiles.slice(0, PROJECTILE_LIMIT)
    const active = new Map(states.map((projectile) => [projectile.id, projectile.kind]))
    for (const [id, view] of mounted.projectiles) {
      if (active.get(id) === view.kind) continue
      view.group.removeFromParent()
      view.group.visible = false
      mounted.projectiles.delete(id)
      mounted.projectilePools[view.kind].push(view.group)
    }
    for (const projectile of states) {
      let view = mounted.projectiles.get(projectile.id)
      if (!view) {
        let group = mounted.projectilePools[projectile.kind].pop()
        if (!group) {
          const allocated = mounted.projectiles.size + mounted.projectilePools.candy.length + mounted.projectilePools.snowball.length
          if (allocated >= PROJECTILE_LIMIT) {
            const otherKind = projectile.kind === 'candy' ? 'snowball' : 'candy'
            const retired = mounted.projectilePools[otherKind].pop()
            if (!retired) continue
            releaseObjects([retired], mounted.releasedResources, [
              mounted.scene, ...mounted.watchPool,
              ...mounted.projectilePools.candy, ...mounted.projectilePools.snowball,
            ])
          }
          group = projectile.kind === 'candy' ? createCandyProjectile() : createSnowballProjectile()
        }
        view = { group, kind: projectile.kind }
        mounted.projectiles.set(projectile.id, view)
        mounted.scene.add(group)
      }
      view.group.visible = true
      view.group.userData.projectileId = projectile.id
      view.group.userData.projectileKind = projectile.kind
      view.group.position.set(projectile.x, projectile.y, projectile.z)
      view.group.rotation.set(
        -Math.atan2(projectile.vy, Math.hypot(projectile.vx, projectile.vz)),
        Math.atan2(projectile.vx, projectile.vz),
        this.reducedMotion ? 0 : projectile.elapsed * 5,
      )
    }
  }

  private renderScene(mounted: GraphicsMount): boolean {
    if (mounted.disposed) return false
    try {
      if (mounted.renderer.getContext().isContextLost()) {
        this.failGraphics(GRAPHICS_INTERRUPTED)
        return false
      }
      mounted.renderer.render(mounted.scene, mounted.camera)
      if (mounted.renderer.getContext().isContextLost()) {
        this.failGraphics(GRAPHICS_INTERRUPTED)
        return false
      }
      if (this.pendingGraphicsError) {
        this.failGraphics(this.pendingGraphicsError)
        return false
      }
      this.frames = mounted.renderer.info.render.frame
      this.triangles = mounted.renderer.info.render.triangles
      this.updateDataset(mounted.canvas)
      return true
    } catch {
      this.failGraphics('The WebGL renderer was interrupted. Restart Snowline Chase to try again.')
      return false
    }
  }

  private renderStillFrame(snapCamera = false): void {
    if (!this.mounted || !this.ready) return
    try {
      this.syncScene(this.mounted, 0, snapCamera)
      this.renderScene(this.mounted)
    } catch {
      this.failGraphics('The 3D scene was interrupted. Restart Snowline Chase to try again.')
    }
  }

  private updateDataset(canvas: HTMLCanvasElement): void {
    canvas.dataset.gamePhase = this.simulation.phase
    canvas.dataset.difficulty = this.layout.difficulty ?? 'easy'
    canvas.dataset.goblinGoal = String(this.simulation.goblinGoal)
    canvas.dataset.goblinCount = String(this.mounted?.goblins.length ?? 0)
    canvas.dataset.playerX = String(this.simulation.player.x)
    canvas.dataset.playerZ = String(this.simulation.player.z)
    canvas.dataset.frames = String(this.frames)
    canvas.dataset.triangles = String(this.triangles)
    canvas.dataset.carHp = String(this.simulation.carHp)
    canvas.dataset.maxCarHp = String(MAX_CAR_HP)
    canvas.dataset.shotsFired = String(this.simulation.shotsFired)
    canvas.dataset.cityCheer = String(this.actualCityCheer())
    const visualCheer: unknown = this.mounted?.city.userData.cityCheer
    if (typeof visualCheer === 'number') canvas.dataset.cityVisualCheer = String(visualCheer)
  }

  private failGraphics(message: string): void {
    this.stopLoop()
    this.clearControls()
    if (this.simulation.phase === 'playing') pauseSimulation(this.simulation)
    this.ready = false
    this.error = message
    if (this.mounted) this.updateDataset(this.mounted.canvas)
    this.publishSnapshot()
  }

  private releaseMount(mounted: GraphicsMount): void {
    if (mounted.disposed) return
    mounted.disposed = true
    mounted.cleanups.splice(0).forEach((cleanup) => cleanup())
    mounted.observer?.disconnect()
    mounted.observer = null
    mounted.canvas.remove()
    releaseScene(mounted.scene, [
      ...mounted.watchPool, ...mounted.projectilePools.candy, ...mounted.projectilePools.snowball,
    ], mounted.releasedResources)
    mounted.watches.clear()
    mounted.watchPool.length = 0
    mounted.projectiles.clear()
    mounted.projectilePools.candy.length = 0
    mounted.projectilePools.snowball.length = 0
    mounted.releasedResources.clear()
    safelyDispose(mounted.sun.shadow)
    releaseRenderer(mounted.renderer)
  }

  private hasImportantChange(): boolean {
    const state = this.simulation
    return this.snapshot.phase !== state.phase || this.snapshot.delivered !== state.delivered ||
      this.snapshot.goblinsTagged !== state.goblinsTagged || this.snapshot.giftsRemaining !== state.watchesLeft ||
      this.snapshot.carHp !== state.carHp || this.snapshot.protestersTagged !== state.protestersTagged ||
      this.snapshot.protesterGoal !== state.protesterGoal || this.snapshot.shotsFired !== state.shotsFired ||
      this.snapshot.score !== state.score || this.snapshot.message !== state.lastMessage
  }

  private giftTargetDistance(): number | null {
    // Recipient selection remains the simulation's responsibility, not the renderer's.
    return nearestRecipient(this.simulation, Infinity)?.distance ?? null
  }

  private buildSnapshot(): GameSnapshot {
    const state = this.simulation
    const distance = this.giftTargetDistance()
    return {
      difficulty: this.layout.difficulty ?? 'easy',
      goblinGoal: state.goblinGoal,
      phase: state.phase,
      ready: this.ready,
      error: this.error,
      remainingSeconds: Math.max(0, Math.ceil(RUN_SECONDS - state.elapsed)),
      speedKph: Math.round(Math.hypot(state.player.vx, state.player.vz) * 3.6),
      delivered: state.delivered,
      goblinsTagged: state.goblinsTagged,
      giftsRemaining: state.watchesLeft,
      carHp: state.carHp,
      maxCarHp: MAX_CAR_HP,
      protestersTagged: state.protestersTagged,
      protesterGoal: state.protesterGoal,
      shotsFired: state.shotsFired,
      score: state.score,
      cityCheer: this.actualCityCheer(),
      giftTargetDistance: distance === null ? null : Math.round(distance * 10) / 10,
      playerX: state.player.x,
      playerZ: state.player.z,
      playerYaw: state.player.yaw,
      message: state.lastMessage,
      frames: this.frames,
      triangles: this.triangles,
    }
  }

  private publishSnapshot(timestamp = 0): void {
    this.lastPublishedAt = timestamp
    const next = this.buildSnapshot()
    const changed = (Object.keys(next) as Array<keyof GameSnapshot>).some((key) => !Object.is(next[key], this.snapshot[key]))
    if (!changed) return
    this.snapshot = Object.freeze(next)
    for (const listener of [...this.listeners]) listener()
  }
}
