import * as THREE from 'three'
import { createCar, createChild, createCity, createGoblin, createWatch } from './models'
import {
  createSimulation,
  nearestRecipient,
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stepSimulation,
} from './simulation'
import type { CityLayout, ControlAction, ControlInput, GameEvent, GameSnapshot, Simulation } from './types'
import { RUN_SECONDS } from './types'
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
}

interface TagEffect { group: THREE.Group; material: THREE.MeshBasicMaterial; elapsed: number }

interface GraphicsMount {
  container: HTMLElement
  canvas: HTMLCanvasElement
  document: Document
  window: Window
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  car: CarModel
  carBaseY: number
  wheelRest: Map<THREE.Object3D, THREE.Euler>
  goblins: CharacterView[]
  children: CharacterView[]
  tagEffects: TagEffect[]
  watches: Map<string, WatchModel>
  watchPool: WatchModel[]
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
  Space: 'handbrake', KeyE: 'gift', KeyF: 'horn',
}

const GRAPHICS_UNAVAILABLE = 'Snowline Chase needs WebGL 2. Try a browser with hardware-accelerated 3D enabled. The rest of ELF OS is still available.'
const GRAPHICS_INTERRUPTED = 'The WebGL connection was interrupted. Your run is paused. Resume after 3D reconnects, or restart to try again.'

function characterView(model: CharacterModel): CharacterView {
  return {
    model,
    baseY: model.group.position.y,
    leftRest: model.leftArm.rotation.clone(),
    rightRest: model.rightArm.rotation.clone(),
    beacon: model.group.getObjectByName('gift-beacon') ?? null,
    receivedGift: model.group.getObjectByName('received-gift') ?? null,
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

function collectTextures(value: unknown, textures: Set<THREE.Texture>): void {
  if (value instanceof THREE.Texture) textures.add(value)
  else if (Array.isArray(value)) value.forEach((entry) => collectTextures(entry, textures))
}

/** Factories can share resources between meshes; dispose every resource only once. */
function releaseScene(scene: THREE.Scene, detached: THREE.Object3D[]): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  const instances = new Set<THREE.InstancedMesh>()
  for (const root of [scene, ...detached]) {
    root.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (object instanceof THREE.InstancedMesh) instances.add(object)
      if (mesh.geometry) geometries.add(mesh.geometry)
      const entries = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of entries) {
        if (!material || materials.has(material)) continue
        materials.add(material)
        Object.values(material).forEach((value) => collectTextures(value, textures))
        if (material instanceof THREE.ShaderMaterial) {
          Object.values(material.uniforms).forEach((uniform) => collectTextures(uniform.value, textures))
        }
      }
    })
  }
  collectTextures(scene.background, textures)
  collectTextures(scene.environment, textures)
  geometries.forEach(safelyDispose)
  materials.forEach(safelyDispose)
  textures.forEach(safelyDispose)
  instances.forEach(safelyDispose)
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
  private readonly layout: CityLayout
  private simulation: Simulation
  private snapshot: GameSnapshot
  private readonly listeners = new Set<() => void>()
  private readonly keyboardControls = new Set<ControlAction>()
  private readonly touchControls = new Set<ControlAction>()
  private readonly pendingActions = new Set<ControlAction>()
  private mounted: GraphicsMount | null = null
  private container: HTMLElement | null = null
  private ready = false
  private error: string | null = null
  private pendingGraphicsError: string | null = null
  private reducedMotion = false
  private frameId: number | null = null
  private lastFrameAt: number | null = null
  private lastPublishedAt = 0
  private frames = 0
  private triangles = 0
  private wheelSpin = 0

  constructor() {
    this.layout = createCityLayout()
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
    canvas.style.touchAction = 'none'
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
      scene.background = new THREE.Color(0x91a4ba)
      scene.fog = new THREE.Fog(0x91a4ba, 42, 155)
      scene.add(new THREE.HemisphereLight(0xe5f5ff, 0x566e65, 2.1))
      sun = new THREE.DirectionalLight(0xffdfa9, 3)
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
      scene.add(createCity(this.layout))

      const car = createCar()
      scene.add(car.group)
      const wheelRest = new Map<THREE.Object3D, THREE.Euler>()
      for (const wheel of [...car.wheels, ...car.frontWheels]) wheelRest.set(wheel, wheel.rotation.clone())
      const goblins = this.simulation.goblins.map((_, index) => {
        const view = characterView(createGoblin(index))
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
        camera: new THREE.PerspectiveCamera(58, 1, 0.1, 300),
        carBaseY: car.group.position.y,
        wheelRest, goblins, children, tagEffects,
        watches: new Map(), watchPool: [],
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

  setControl(action: ControlAction, pressed: boolean): void {
    if (pressed && this.ready && this.simulation.phase === 'playing') {
      if ((action === 'gift' || action === 'horn') && !this.touchControls.has(action)) this.pendingActions.add(action)
      this.touchControls.add(action)
    }
    else this.touchControls.delete(action)
  }

  setReducedMotion(value: boolean): void {
    if (this.reducedMotion === value) return
    this.reducedMotion = value
    if (this.simulation.phase !== 'playing') {
      this.renderStillFrame()
      this.publishSnapshot()
    }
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
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    canvas.addEventListener('webglcontextrestored', this.onContextRestored)
    window.addEventListener('blur', this.onBlur)
    window.addEventListener('resize', this.onResize)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    cleanups.push(
      () => canvas.removeEventListener('keydown', this.onKeyDown),
      () => canvas.removeEventListener('keyup', this.onKeyUp),
      () => canvas.removeEventListener('blur', this.onCanvasBlur),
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
      if ((action === 'gift' || action === 'horn') && !event.repeat) this.pendingActions.add(action)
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
    }
  }

  private startLoop(): void {
    if (this.frameId !== null) return
    this.lastFrameAt = null
    this.queueFrame()
  }

  private queueFrame(): void {
    if (this.mounted && this.ready && this.simulation.phase === 'playing' && this.frameId === null) {
      this.frameId = this.mounted.window.requestAnimationFrame(this.onFrame)
    }
  }

  private stopLoop(): void {
    if (this.frameId !== null) this.mounted?.window.cancelAnimationFrame(this.frameId)
    this.frameId = null
    this.lastFrameAt = null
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
      const stride = !this.reducedMotion && state.elapsed > 0 ? Math.sin(state.elapsed * 7 + index) : 0
      view.model.group.visible = !goblin.tagged
      view.model.group.position.set(goblin.x, view.baseY + Math.abs(stride) * 0.055, goblin.z)
      view.model.group.rotation.y = goblin.heading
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
    canvas.dataset.playerX = String(this.simulation.player.x)
    canvas.dataset.playerZ = String(this.simulation.player.z)
    canvas.dataset.frames = String(this.frames)
    canvas.dataset.triangles = String(this.triangles)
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
    releaseScene(mounted.scene, mounted.watchPool)
    mounted.watches.clear()
    mounted.watchPool.length = 0
    safelyDispose(mounted.sun.shadow)
    releaseRenderer(mounted.renderer)
  }

  private hasImportantChange(): boolean {
    const state = this.simulation
    return this.snapshot.phase !== state.phase || this.snapshot.delivered !== state.delivered ||
      this.snapshot.goblinsTagged !== state.goblinsTagged || this.snapshot.giftsRemaining !== state.watchesLeft ||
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
      phase: state.phase,
      ready: this.ready,
      error: this.error,
      remainingSeconds: Math.max(0, Math.ceil(RUN_SECONDS - state.elapsed)),
      speedKph: Math.round(Math.hypot(state.player.vx, state.player.vz) * 3.6),
      delivered: state.delivered,
      goblinsTagged: state.goblinsTagged,
      giftsRemaining: state.watchesLeft,
      score: state.score,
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
