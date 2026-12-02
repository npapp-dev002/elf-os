import * as THREE from 'three'
import {
  createCandyProjectile, createCar, createChild, createCity, createGoblin,
  createSnowballProjectile, createWatch, setCarCosmetic, setCityRestoration,
} from './models'
import { FestiveAudio } from './GameAudio'
import {
  createSimulation,
  nearestRecipient,
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stepSimulation,
} from './simulation'
import type {
  AimTarget, CarCosmetic, CityLayout, ControlAction, ControlInput, DistrictProgress,
  GameDifficulty, GameEvent, GameSnapshot, GraphicsQuality, IncomingThreat,
  ProjectileKind, RadarSnapshot, Simulation,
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
  districtCheer: Array<{ id: string; cheer: number }>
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
  aimPoint: THREE.Vector3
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
const LOAD_CANCELLED = Symbol('cancelled-game-load')
const QUALITIES: readonly GraphicsQuality[] = ['low', 'medium', 'high']
const COSMETICS: readonly CarCosmetic[] = ['scarlet', 'emerald', 'glacier', 'gold', 'aurora']
const IDLE_INPUT: ControlInput = Object.freeze({ throttle: 0, steer: 0, handbrake: false, gift: false, horn: false, shoot: false })

function clampAxis(value: number): number { return Math.max(-1, Math.min(1, value)) }

function deadzone(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) <= 0.15) return 0
  return clampAxis((value - Math.sign(value) * 0.15) / 0.85)
}

function sameRecord<T extends object>(left: T, right: T): boolean {
  return (Object.keys(right) as Array<keyof T>).every((key) => Object.is(left[key], right[key]))
}

function immutableRecord<T extends object>(previous: T | null, next: T): T {
  return previous && sameRecord(previous, next) ? previous : Object.freeze(next)
}

function immutableRows<T extends { id: string }>(previous: readonly T[] | undefined, next: T[]): readonly T[] {
  const old = new Map<string, T>(previous?.map((entry) => [entry.id, entry]))
  const rows = next.map((entry) => immutableRecord(old.get(entry.id) ?? null, entry))
  return previous && previous.length === rows.length && rows.every((entry, index) => entry === previous[index])
    ? previous : Object.freeze(rows)
}

function releaseShadowTargets(sun: THREE.DirectionalLight): void {
  new Set([sun.shadow.map, sun.shadow.mapPass]).forEach((target) => { if (target) safelyDispose(target) })
  sun.shadow.map = null
  sun.shadow.mapPass = null
}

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
  private runId = 0
  private quality: GraphicsQuality = 'medium'
  private cosmetic: CarCosmetic = 'scarlet'
  private soundEnabled = false
  private soundAvailable: boolean | null = null
  private audio: FestiveAudio | null = null
  private audioGeneration = 0
  private readonly celebratedDistricts = new Set<string>()
  private winCelebrated = false
  private lastDistrictCueAt = -Infinity
  private loadingStage = 'idle'
  private loadingProgress = 0
  private loadGeneration = 0
  private startAfterLoadRunId: number | null = null
  private overlayBlocked = false
  private windowActive = true
  private gamepadConnected = false
  private padIndex: number | null = null
  private padInput: ControlInput = IDLE_INPUT
  private padButtons: boolean[] = []
  private padNeedsNeutral = false
  private inputFrameId: number | null = null
  private inputGeneration = 0
  private radarCache: RadarSnapshot | null = null
  private aimCache: AimTarget | null = null
  private incomingCache: IncomingThreat | null = null
  private districtCache: readonly DistrictProgress[] | null = null
  private districtVersion = -1
  private roads: readonly number[]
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
    this.roads = Object.freeze([...this.layout.roadLines])
    this.snapshot = Object.freeze(this.buildSnapshot())
  }

  getSnapshot = (): GameSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  attach(container: HTMLElement): void {
    if (this.mounted?.container === container && !this.error) return
    if (this.mounted) this.dispose()
    const generation = ++this.loadGeneration
    this.container = container
    this.error = null
    this.pendingGraphicsError = null
    this.ready = false
    this.setLoading('creating-renderer', 0)
    const document = container.ownerDocument
    const window = document.defaultView
    if (!window) {
      this.error = GRAPHICS_UNAVAILABLE
      this.loadingStage = 'error'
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
    const creationError = () => {
      if (this.loadGeneration === generation) this.pendingGraphicsError = GRAPHICS_UNAVAILABLE
    }
    canvas.addEventListener('webglcontextcreationerror', creationError)
    cleanups.push(() => canvas.removeEventListener('webglcontextcreationerror', creationError))
    let renderer: THREE.WebGLRenderer | null = null
    let scene: THREE.Scene | null = null
    let sun: THREE.DirectionalLight | null = null
    let loadMount: GraphicsMount | null = null

    try {
      this.requireCurrentLoad(generation, container)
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
        if (this.mounted?.renderer === renderer || (!loadMount && this.loadGeneration === generation)) {
          this.pendingGraphicsError = 'Your browser could not render the 3D scene. Restart the game or try a browser with WebGL 2 enabled.'
        }
      }
      this.setLoading('renderer-created', 0.2)
      this.requireCurrentLoad(generation, container)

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
      this.setLoading('city-built', 0.45)
      this.requireCurrentLoad(generation, container)

      const car = createCar()
      setCarCosmetic(car.group, this.cosmetic)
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
        districtCheer: this.getDistrictProgress().map((district) => ({ id: district.id, cheer: -1 })),
        camera: new THREE.PerspectiveCamera(58, 1, 0.1, 300),
        carBaseY: car.group.position.y,
        wheelRest, goblins, children, tagEffects,
        watches: new Map(), watchPool: [],
        projectiles: new Map(), projectilePools: { candy: [], snowball: [] },
        releasedResources: new Set(),
        desiredPosition: new THREE.Vector3(),
        desiredTarget: new THREE.Vector3(),
        cameraTarget: new THREE.Vector3(),
        aimPoint: new THREE.Vector3(),
        observer: null, cleanups,
        width: 0, height: 0, pixelRatio: 0,
        frameInterval: 1000 / 60,
        disposed: false,
      }
      loadMount = mounted
      this.mounted = mounted
      this.frames = 0
      this.triangles = 0
      container.appendChild(canvas)
      this.installListeners(mounted)
      this.applyQuality(mounted)
      this.resizeRenderer(mounted)
      this.syncScene(mounted, 0, true)
      this.rememberCompletedDistricts()
      this.setLoading('actors-built', 0.65)
      this.requireCurrentLoad(generation, container)
      this.refreshGamepad()
      this.beginCompilation(mounted, generation)
    } catch (failure) {
      const cancelled = failure === LOAD_CANCELLED || this.loadGeneration !== generation
      const message = this.pendingGraphicsError ?? GRAPHICS_UNAVAILABLE
      if (!cancelled) { this.stopLoop(); this.stopInputLoop() }
      if (loadMount) {
        this.releaseMount(loadMount)
        if (this.mounted === loadMount) this.mounted = null
      } else {
        cleanups.forEach((cleanup) => cleanup())
        if (scene) releaseScene(scene, [])
        if (sun) safelyDispose(sun.shadow)
        if (renderer) releaseRenderer(renderer)
        canvas.remove()
      }
      if (cancelled) return
      this.startAfterLoadRunId = null
      this.clearControls()
      if (this.simulation.phase === 'playing') pauseSimulation(this.simulation)
      this.ready = false
      this.error = message
      this.loadingStage = 'error'
      this.publishSnapshot()
    }
  }

  private setLoading(stage: string, progress: number): void {
    this.loadingStage = stage
    this.loadingProgress = progress
    this.publishSnapshot()
  }

  private requireCurrentLoad(generation: number, container: HTMLElement): void {
    if (generation !== this.loadGeneration || this.container !== container) throw LOAD_CANCELLED
  }

  private beginCompilation(mounted: GraphicsMount, generation: number): void {
    this.setLoading('compiling-shaders', 0.8)
    if (generation !== this.loadGeneration || this.mounted !== mounted || mounted.disposed) return
    mounted.scene.updateMatrixWorld(true)
    mounted.camera.updateMatrixWorld(true)
    const finish = () => {
      if (generation !== this.loadGeneration || this.mounted !== mounted || mounted.disposed) return
      try {
        this.syncScene(mounted, 0, this.simulation.phase === 'intro')
        if (!this.renderScene(mounted)) return
        this.ready = true
        this.setLoading('ready', 1)
        const requestedRestart = this.startAfterLoadRunId === this.runId
        this.startAfterLoadRunId = null
        if (requestedRestart) this.start()
        else if (this.simulation.phase === 'playing' && !this.overlayBlocked && this.windowActive && !mounted.document.hidden) this.startLoop()
      } catch {
        if (generation === this.loadGeneration && this.mounted === mounted && !mounted.disposed) {
          this.failGraphics('The 3D scene could not finish loading. Restart Snowline Chase to try again.')
        }
      }
    }
    if (typeof mounted.renderer.compileAsync !== 'function') {
      finish() // Unit renderer doubles / older renderers can complete synchronously.
      return
    }
    try {
      void mounted.renderer.compileAsync(mounted.scene, mounted.camera).then(finish, () => {
        if (generation === this.loadGeneration && this.mounted === mounted && !mounted.disposed) {
          this.failGraphics('The 3D shaders could not finish loading. Restart Snowline Chase to try again.')
        }
      })
    } catch {
      if (generation === this.loadGeneration && this.mounted === mounted) this.failGraphics(GRAPHICS_UNAVAILABLE)
    }
  }

  start(): void {
    if (!this.canPlay()) return
    this.startAfterLoadRunId = null
    if (this.simulation.phase === 'paused') {
      this.resume()
      return
    }
    if (this.simulation.phase !== 'intro') return
    this.clearControls()
    startSimulation(this.simulation)
    this.unlockAudio()
    this.focusCanvas()
    this.renderStillFrame()
    this.publishSnapshot()
    this.startLoop()
  }

  pause(): void {
    this.startAfterLoadRunId = null
    this.clearControls()
    this.stopLoop()
    this.pauseAudio()
    if (this.simulation.phase !== 'playing') return
    pauseSimulation(this.simulation)
    this.renderStillFrame()
    this.publishSnapshot()
  }

  resume(): void {
    if (!this.canPlay() || this.simulation.phase !== 'paused') return
    this.clearControls()
    resumeSimulation(this.simulation)
    this.unlockAudio()
    this.focusCanvas()
    this.renderStillFrame()
    this.publishSnapshot()
    this.startLoop()
  }

  restart(): void {
    if (this.overlayBlocked) return
    this.stopLoop()
    this.clearControls()
    this.pauseAudio()
    this.runId += 1
    this.simulation = createSimulation(this.layout)
    this.resetCelebrations()
    this.districtCache = null
    this.districtVersion = -1
    this.wheelSpin = 0
    this.mounted?.tagEffects.forEach((effect) => { effect.elapsed = Infinity })
    if (this.error && this.container) {
      const container = this.container
      this.dispose()
      // Retry is an explicit player request, but the clock waits for real shaders.
      this.startAfterLoadRunId = this.runId
      this.attach(container)
    }
    this.renderStillFrame(true)
    this.publishSnapshot()
    this.start()
  }

  /** A deliberate level change resets only the arcade and waits for Start run. */
  setDifficulty(difficulty: GameDifficulty): void {
    if (!GAME_DIFFICULTIES.includes(difficulty) || difficulty === this.layout.difficulty) return
    const container = this.container
    this.dispose()
    this.layout = createCityLayout(difficulty)
    this.simulation = createSimulation(this.layout)
    this.runId += 1
    this.districtCache = null
    this.districtVersion = -1
    this.resetCelebrations()
    if (this.roads.length !== this.layout.roadLines.length || this.roads.some((road, index) => road !== this.layout.roadLines[index])) {
      this.roads = Object.freeze([...this.layout.roadLines])
    }
    this.error = null
    this.pendingGraphicsError = null
    this.wheelSpin = 0
    this.frames = 0
    this.triangles = 0
    this.publishSnapshot()
    if (container) this.attach(container)
  }

  setControl(action: ControlAction, pressed: boolean): void {
    if (pressed && this.canPlay() && this.simulation.phase === 'playing') {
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

  setQuality(quality: GraphicsQuality): void {
    if (!QUALITIES.includes(quality) || quality === this.quality) return
    this.quality = quality
    const mounted = this.mounted
    if (mounted && !mounted.disposed) {
      try {
        this.applyQuality(mounted)
        this.resizeRenderer(mounted)
        if (!this.ready && !this.error) this.beginCompilation(mounted, ++this.loadGeneration)
        else this.renderStillFrame()
      } catch {
        this.failGraphics('The graphics setting could not be applied. Restart Snowline Chase to try again.')
      }
    }
    this.publishSnapshot()
  }

  setCosmetic(cosmetic: CarCosmetic): void {
    if (!COSMETICS.includes(cosmetic) || cosmetic === this.cosmetic) return
    this.cosmetic = cosmetic
    if (this.mounted && !this.mounted.disposed) {
      setCarCosmetic(this.mounted.car.group, cosmetic)
      this.renderStillFrame()
    }
    this.publishSnapshot()
  }

  setSoundEnabled(enabled: boolean): void {
    if (enabled === this.soundEnabled) return
    this.soundEnabled = enabled
    try {
      this.audio?.setEnabled(enabled)
      if (!enabled) this.audio?.pause()
    } catch {
      this.soundAvailable = false
    }
    this.publishSnapshot() // Preference alone never creates or unlocks audio.
  }

  setOverlayBlocked(blocked: boolean): void {
    if (blocked === this.overlayBlocked) return
    this.overlayBlocked = blocked
    this.padNeedsNeutral = true
    this.clearControls()
    if (blocked) this.pause()
    else this.queueInputFrame() // Closing a menu must never resume the simulation.
  }

  dispose(): void {
    this.loadGeneration += 1
    this.startAfterLoadRunId = null
    this.stopLoop()
    this.stopInputLoop()
    this.clearControls()
    this.padNeedsNeutral = true
    this.padButtons = []
    this.padIndex = null
    this.gamepadConnected = false
    this.audioGeneration += 1
    if (this.audio) safelyDispose(this.audio)
    this.audio = null
    const mounted = this.mounted
    this.mounted = null
    this.container = null
    this.ready = false
    this.loadingStage = 'idle'
    this.loadingProgress = 0
    if (mounted) this.releaseMount(mounted)
    // React's external-store subscriptions survive StrictMode's effect cleanup.
    this.publishSnapshot()
  }

  private canPlay(): boolean {
    return this.ready && !this.error && !this.overlayBlocked && this.windowActive && !!this.mounted && !this.mounted.document.hidden
  }

  private applyQuality(mounted: GraphicsMount): void {
    const shadows = this.quality !== 'low'
    const mapSize = this.quality === 'high' ? 2048 : 1024
    if (mounted.renderer.shadowMap.enabled !== shadows || mounted.sun.shadow.mapSize.x !== mapSize) releaseShadowTargets(mounted.sun)
    mounted.renderer.shadowMap.enabled = shadows
    mounted.renderer.shadowMap.needsUpdate = true
    mounted.sun.castShadow = shadows
    mounted.sun.shadow.mapSize.set(mapSize, mapSize)
    mounted.camera.far = this.quality === 'low' ? 150 : 300
    mounted.camera.updateProjectionMatrix()
  }

  private unlockAudio(): void {
    const mounted = this.mounted
    if (!this.soundEnabled || !mounted || !this.canPlay()) return
    try {
      const audio = this.audio ?? new FestiveAudio()
      this.audio = audio
      audio.setEnabled(true)
      const generation = this.audioGeneration
      const unlocked = audio.unlock(mounted.window)
      this.soundAvailable = audio.getAvailable()
      void Promise.resolve(unlocked).then(() => {
        if (this.audio !== audio || this.audioGeneration !== generation || this.mounted !== mounted || mounted.disposed) return
        try { this.soundAvailable = audio.getAvailable() }
        catch { this.soundAvailable = false }
        this.publishSnapshot()
      }, () => {
        if (this.audio !== audio || this.audioGeneration !== generation || this.mounted !== mounted || mounted.disposed) return
        try { this.soundAvailable = audio.getAvailable() ?? false }
        catch { this.soundAvailable = false }
        this.publishSnapshot()
      })
    } catch {
      this.soundAvailable = false
    }
  }

  private pauseAudio(): void {
    try { this.audio?.pause() }
    catch { this.soundAvailable = false; this.publishSnapshot() }
  }

  private currentSoundAvailability(): boolean | null {
    if (!this.audio) return this.soundAvailable
    try { return this.audio.getAvailable() }
    catch { return false }
  }

  private resetCelebrations(): void {
    this.celebratedDistricts.clear()
    this.winCelebrated = false
    this.lastDistrictCueAt = -Infinity
  }

  private rememberCompletedDistricts(): void {
    this.getDistrictProgress().forEach((district) => {
      if (district.total > 0 && district.cleared === district.total) this.celebratedDistricts.add(district.id)
    })
  }

  private handleCelebrations(events: GameEvent[]): void {
    let districtCompleted = false
    if (events.some((event) => event.type === 'goblin-tagged')) {
      this.getDistrictProgress().forEach((district) => {
        if (district.total === 0 || district.cleared !== district.total || this.celebratedDistricts.has(district.id)) return
        this.celebratedDistricts.add(district.id)
        districtCompleted = true
      })
    }
    const won = !this.winCelebrated && events.some((event) => event.type === 'won')
    if (won) this.winCelebrated = true
    if (!this.soundEnabled || !this.audio) return
    try {
      if (won) this.audio.playWin()
      else if (districtCompleted && this.simulation.phase === 'playing' && this.simulation.elapsed - this.lastDistrictCueAt >= 0.35) {
        this.lastDistrictCueAt = this.simulation.elapsed
        this.audio.playDistrict()
      }
    } catch {
      this.soundAvailable = false
    }
  }

  private getDistrictProgress(): readonly DistrictProgress[] {
    if (this.districtCache && this.districtVersion === this.simulation.goblinsTagged) return this.districtCache
    const districts = this.layout.districts?.length ? this.layout.districts : [{ id: 'winter-city', name: 'Winter City', x: 0, z: 0 }]
    const counts = new Map(districts.map((district) => [district.id, { cleared: 0, total: 0 }]))
    this.simulation.goblins.forEach((goblin) => {
      const count = counts.get(goblin.districtId)
      if (!count) return
      count.total += 1
      if (goblin.tagged) count.cleared += 1
    })
    this.districtCache = Object.freeze(districts.map((district) => {
      const count = counts.get(district.id)!
      return Object.freeze({ ...district, ...count, cheer: count.total > 0 ? count.cleared / count.total : 0 })
    }))
    this.districtVersion = this.simulation.goblinsTagged
    return this.districtCache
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
    window.addEventListener('focus', this.onWindowFocus)
    window.addEventListener('resize', this.onResize)
    window.addEventListener('gamepadconnected', this.onGamepadConnected)
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected)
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
      () => window.removeEventListener('focus', this.onWindowFocus),
      () => window.removeEventListener('resize', this.onResize),
      () => window.removeEventListener('gamepadconnected', this.onGamepadConnected),
      () => window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected),
      () => document.removeEventListener('visibilitychange', this.onVisibilityChange),
    )
    if (typeof ResizeObserver !== 'undefined') {
      mounted.observer = new ResizeObserver(this.onResize)
      mounted.observer.observe(mounted.container)
    }
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.overlayBlocked || !this.windowActive || this.mounted?.document.activeElement !== this.mounted?.canvas || event.ctrlKey || event.metaKey || event.altKey) return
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

  private onBlur = (): void => {
    this.windowActive = false
    this.padNeedsNeutral = true
    this.stopInputLoop()
    this.pause()
  }

  private onWindowFocus = (): void => {
    this.windowActive = true
    this.padNeedsNeutral = true
    this.refreshGamepad()
  }

  private onCanvasBlur = (): void => { this.keyboardControls.clear() }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    // The following compatibility click is handled here (or intentionally ignored
    // for touch). Do not fire twice if a RAF occurs between pointerdown and click.
    this.handledPointerClick = true
    if (event.pointerType !== 'mouse' || event.ctrlKey || event.metaKey || event.altKey) return
    if (!this.canPlay() || this.simulation.phase !== 'playing') return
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
    if (!this.canPlay() || this.simulation.phase !== 'playing') return
    this.focusCanvas()
    this.pendingActions.add('shoot')
    event.preventDefault()
  }

  private onVisibilityChange = (): void => {
    this.padNeedsNeutral = true
    if (this.mounted?.document.hidden) {
      this.stopInputLoop()
      this.pause()
    } else if (this.windowActive) this.refreshGamepad()
  }

  private onGamepadConnected = (event: GamepadEvent): void => { this.refreshGamepad(event.gamepad) }

  private onGamepadDisconnected = (event: GamepadEvent): void => {
    if (event.gamepad.index === this.padIndex) {
      this.stopInputLoop()
      this.padNeedsNeutral = true
      this.padButtons = []
      this.padIndex = null
      this.gamepadConnected = false
      this.pause()
      this.publishSnapshot()
    }
    this.refreshGamepad()
  }

  private connectedPad(hint?: Gamepad): Gamepad | null {
    const mounted = this.mounted
    if (!mounted || mounted.disposed) return null
    try {
      const pads = typeof mounted.window.navigator.getGamepads === 'function' ? Array.from(mounted.window.navigator.getGamepads()) : []
      const valid = (pad: Gamepad | null): pad is Gamepad => !!pad && pad.connected && pad.mapping === 'standard'
      return pads.find((pad) => valid(pad) && pad.index === this.padIndex) ?? pads.find(valid) ?? (hint && valid(hint) ? hint : null)
    } catch {
      return null
    }
  }

  private refreshGamepad(hint?: Gamepad): void {
    const pad = this.connectedPad(hint)
    const changed = this.gamepadConnected !== !!pad || this.padIndex !== (pad?.index ?? null)
    if (!pad) {
      const wasConnected = this.gamepadConnected
      this.stopInputLoop()
      this.padInput = IDLE_INPUT
      this.padIndex = null
      this.gamepadConnected = false
      if (wasConnected) { this.padNeedsNeutral = true; this.pause() }
    } else {
      if (this.padIndex !== pad.index) {
        if (this.gamepadConnected) { this.padNeedsNeutral = true; this.pause() }
        this.padButtons = []
      }
      this.padIndex = pad.index
      this.gamepadConnected = true
      this.queueInputFrame()
    }
    if (changed) this.publishSnapshot()
  }

  private queueInputFrame(): void {
    const mounted = this.mounted
    if (!mounted || mounted.disposed || !this.gamepadConnected || this.inputFrameId !== null || !this.windowActive || mounted.document.hidden) return
    const generation = this.inputGeneration
    this.inputFrameId = mounted.window.requestAnimationFrame(() => {
      if (this.mounted !== mounted || mounted.disposed || generation !== this.inputGeneration) return
      this.inputFrameId = null
      if (!this.windowActive || mounted.document.hidden) {
        this.padNeedsNeutral = true
        this.pause()
        this.stopInputLoop()
        return
      }
      const pad = this.connectedPad()
      if (!pad || pad.index !== this.padIndex) { this.refreshGamepad(); return }
      this.pollGamepad(pad)
      this.queueInputFrame()
    })
  }

  private stopInputLoop(): void {
    if (this.inputFrameId !== null) this.mounted?.window.cancelAnimationFrame(this.inputFrameId)
    this.inputFrameId = null
    this.inputGeneration += 1
    this.padInput = IDLE_INPUT
  }

  private pollGamepad(pad: Gamepad): void {
    const buttons = pad.buttons.map((button) => button.pressed || button.value > 0.5)
    const previous = this.padButtons
    this.padButtons = buttons
    const down = (index: number) => !!buttons[index]
    const trigger = (index: number) => {
      const button = pad.buttons[index]
      return button ? Math.max(0, Math.min(1, Number.isFinite(button.value) ? button.value : Number(button.pressed))) : 0
    }
    const triggers = trigger(7) - trigger(6)
    const input: ControlInput = {
      throttle: clampAxis((Math.abs(triggers) > 0.01 ? triggers : -deadzone(pad.axes[1] ?? 0)) + Number(down(12)) - Number(down(13))),
      steer: clampAxis(-deadzone(pad.axes[0] ?? 0) + Number(down(14)) - Number(down(15))),
      handbrake: down(4), shoot: down(0), gift: down(1), horn: down(2),
    }
    this.padInput = IDLE_INPUT
    if (this.overlayBlocked || !this.canPlay()) return
    if (this.padNeedsNeutral) {
      if (input.throttle === 0 && input.steer === 0 && ![0, 1, 2, 3, 4, 6, 7, 9, 12, 13, 14, 15].some(down)) this.padNeedsNeutral = false
      return
    }
    if (down(3) && !previous[3]) this.restart()
    else if (down(9) && !previous[9]) {
      if (this.simulation.phase === 'intro') this.start()
      else if (this.simulation.phase === 'playing') this.pause()
      else if (this.simulation.phase === 'paused') this.resume()
    }
    if (this.simulation.phase !== 'playing' || !this.canPlay()) return
    this.padInput = input
    for (const [index, action] of [[0, 'shoot'], [1, 'gift'], [2, 'horn']] as const) {
      if (down(index) && !previous[index]) this.pendingActions.add(action)
    }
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
    this.ready = false
    try {
      this.resizeRenderer(mounted)
      this.syncScene(mounted, 0)
      this.beginCompilation(mounted, ++this.loadGeneration)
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
    const limit = this.quality === 'low' ? 1 : this.quality === 'high' ? 2 : mobile ? 1.5 : 2
    const pixelRatio = Math.min(mounted.window.devicePixelRatio || 1, limit)
    mounted.frameInterval = 1000 / (this.quality === 'low' || mobile ? 30 : 60)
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
    this.padInput = IDLE_INPUT
  }

  private resolveInput(): ControlInput {
    if (this.overlayBlocked || !this.windowActive || this.simulation.phase !== 'playing') return IDLE_INPUT
    const down = (action: ControlAction) => this.keyboardControls.has(action) || this.touchControls.has(action) || this.pendingActions.has(action)
    return {
      throttle: clampAxis(Number(down('accelerate')) - Number(down('brake')) + this.padInput.throttle),
      // With forward +Z, screen-right in the chase view is world -X.
      steer: clampAxis(Number(down('left')) - Number(down('right')) + this.padInput.steer),
      handbrake: down('handbrake') || this.padInput.handbrake,
      gift: down('gift') || this.padInput.gift,
      horn: down('horn') || this.padInput.horn,
      shoot: down('shoot') || this.padInput.shoot,
    }
  }

  private startLoop(): void {
    if (this.frameId !== null) return
    this.lastFrameAt = null
    this.queueFrame()
  }

  private queueFrame(): void {
    const mounted = this.mounted
    if (mounted && this.canPlay() && this.simulation.phase === 'playing' && this.frameId === null) {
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
    if (mounted.document.hidden || !this.windowActive || this.overlayBlocked) {
      if (mounted.document.hidden) { this.padNeedsNeutral = true; this.stopInputLoop() }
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
      this.handleCelebrations(events)
      if (events.some((event) => event.type === 'gameover' || event.type === 'timeout')) this.pauseAudio()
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
    let changed = cheer !== mounted.cheer
    const districts = this.getDistrictProgress()
    mounted.districtCheer.forEach((visual, index) => {
      const target = this.simulation.phase === 'won' ? 1 : districts[index]?.cheer ?? 0
      let next = visual.cheer
      if (snap || this.reducedMotion || this.simulation.phase === 'won') next = target
      else if (this.simulation.phase === 'playing' && dt > 0) {
        next += (target - next) * (1 - Math.exp(-4 * dt))
        if (Math.abs(target - next) < 0.0005) next = target
      }
      if (next !== visual.cheer) changed = true
      visual.cheer = next
    })
    if (!changed) return
    mounted.cheer = cheer
    setCityRestoration(mounted.city, cheer, mounted.districtCheer)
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
    canvas.dataset.runId = String(this.runId)
    canvas.dataset.quality = this.quality
    canvas.dataset.cosmetic = this.cosmetic
    canvas.dataset.graphicsQuality = this.quality
    canvas.dataset.carCosmetic = this.cosmetic
    canvas.dataset.loadingStage = this.loadingStage
    canvas.dataset.loadingProgress = String(this.loadingProgress)
    canvas.dataset.gamepadConnected = String(this.gamepadConnected)
    canvas.dataset.districtsFreed = String(this.getDistrictProgress().filter((district) => district.total > 0 && district.cleared === district.total).length)
    const visualCheer: unknown = this.mounted?.city.userData.cityCheer
    if (typeof visualCheer === 'number') canvas.dataset.cityVisualCheer = String(visualCheer)
  }

  private failGraphics(message: string): void {
    this.loadGeneration += 1
    this.startAfterLoadRunId = null
    this.stopLoop()
    this.stopInputLoop()
    this.clearControls()
    this.pauseAudio()
    if (this.simulation.phase === 'playing') pauseSimulation(this.simulation)
    this.ready = false
    this.error = message
    this.loadingStage = 'error'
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
      this.snapshot.soundAvailable !== this.currentSoundAvailability() ||
      this.snapshot.score !== state.score || this.snapshot.message !== state.lastMessage
  }

  private buildRadar(): RadarSnapshot {
    const state = this.simulation
    const previous = this.radarCache
    const next: RadarSnapshot = {
      size: this.layout.size,
      roads: this.roads,
      goblins: immutableRows(previous?.goblins, state.goblins.filter((goblin) => !goblin.tagged && goblin.hp > 0).map((goblin) => ({
        id: goblin.id, x: goblin.x, z: goblin.z, kind: goblin.kind, hp: goblin.hp, maxHp: goblin.maxHp,
      }))),
      children: immutableRows(previous?.children, state.children.filter((child) => !child.received).map((child) => ({ id: child.id, x: child.x, z: child.z }))),
      threats: immutableRows(previous?.threats, state.projectiles.filter((projectile) => projectile.kind === 'snowball').map((projectile) => ({
        id: projectile.id, x: projectile.x, z: projectile.z, vx: projectile.vx, vz: projectile.vz,
      }))),
      districts: immutableRows(previous?.districts, this.getDistrictProgress().map((district) => ({ ...district }))),
    }
    this.radarCache = immutableRecord(previous, next)
    return this.radarCache
  }

  private buildAim(): AimTarget | null {
    const mounted = this.mounted
    if (!mounted || mounted.disposed || !this.ready) { this.aimCache = null; return null }
    const player = this.simulation.player
    const fx = Math.sin(player.yaw)
    const fz = Math.cos(player.yaw)
    mounted.camera.updateMatrixWorld(true)
    let nearest: AimTarget | null = null
    for (const goblin of this.simulation.goblins) {
      if (goblin.tagged || goblin.hp <= 0) continue
      const dx = goblin.x - player.x
      const dz = goblin.z - player.z
      const distance = Math.hypot(dx, dz)
      if (distance > 55 || dx * fx + dz * fz <= 0 || (nearest && distance >= nearest.distance)) continue
      const point = mounted.aimPoint.set(goblin.x, goblin.kind === 'big' ? 2.5 : 1.3, goblin.z).project(mounted.camera)
      if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue
      const bodyRadius = goblin.kind === 'big' ? 2.1 : goblin.kind === 'protester' ? 1.2 : 1.05
      nearest = {
        id: goblin.id, kind: goblin.kind, hp: goblin.hp, maxHp: goblin.maxHp,
        distance, screenX: (point.x + 1) * 50, screenY: (1 - point.y) * 50,
        aligned: Math.abs(dx * fz - dz * fx) <= bodyRadius + 0.65,
      }
    }
    if (!nearest) { this.aimCache = null; return null }
    this.aimCache = immutableRecord(this.aimCache, nearest)
    return this.aimCache
  }

  private buildIncoming(): IncomingThreat | null {
    const player = this.simulation.player
    let incoming: IncomingThreat | null = null
    for (const projectile of this.simulation.projectiles) {
      if (projectile.kind !== 'snowball') continue
      const dx = projectile.x - player.x
      const dz = projectile.z - player.z
      const distance = Math.hypot(dx, dz)
      if (distance > 20 || dx * projectile.vx + dz * projectile.vz >= 0 || (incoming && distance >= incoming.distance)) continue
      const relative = -(Math.atan2(dx, dz) - player.yaw)
      incoming = { distance, angle: Math.atan2(Math.sin(relative), Math.cos(relative)) }
    }
    if (!incoming) { this.incomingCache = null; return null }
    this.incomingCache = immutableRecord(this.incomingCache, incoming)
    return this.incomingCache
  }

  private buildSnapshot(): GameSnapshot {
    const state = this.simulation
    this.soundAvailable = this.currentSoundAvailability()
    const recipient = nearestRecipient(state, Infinity)
    const distance = recipient?.distance ?? null
    return {
      runId: this.runId,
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
      quality: this.quality,
      cosmetic: this.cosmetic,
      soundEnabled: this.soundEnabled,
      soundAvailable: this.soundAvailable,
      loadingStage: this.loadingStage,
      loadingProgress: this.loadingProgress,
      gamepadConnected: this.gamepadConnected,
      radar: this.buildRadar(),
      aim: this.buildAim(),
      incoming: this.buildIncoming(),
      giftTargetId: recipient?.child.id ?? null,
      giftInRange: distance !== null && distance <= 16,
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
    if (this.mounted && !this.mounted.disposed) this.updateDataset(this.mounted.canvas)
    const next = this.buildSnapshot()
    const changed = (Object.keys(next) as Array<keyof GameSnapshot>).some((key) => !Object.is(next[key], this.snapshot[key]))
    if (!changed) return
    this.snapshot = Object.freeze(next)
    for (const listener of [...this.listeners]) listener()
  }
}
