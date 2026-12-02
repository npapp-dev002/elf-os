import * as THREE from 'three'
import type { CarCosmetic, CityLayout, GoblinKind, Point2 } from './types'
import { districtForPoint } from './world'

export interface CarModel { group: THREE.Group; wheels: THREE.Object3D[]; frontWheels: THREE.Object3D[] }
export interface CharacterModel { group: THREE.Group; leftArm: THREE.Object3D; rightArm: THREE.Object3D }

function material(color: number, metalness = 0, roughness = 0.8): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness })
}

function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, surface: THREE.Material, x: number, y: number, z: number, cast = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, surface)
  mesh.position.set(x, y, z)
  mesh.castShadow = cast
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function box(parent: THREE.Object3D, surface: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  return part(parent, new THREE.BoxGeometry(w, h, d), surface, x, y, z)
}

function face(parent: THREE.Object3D, skin: THREE.Material, radius: number, y: number): void {
  part(parent, new THREE.SphereGeometry(radius, 14, 10), skin, 0, y, 0)
  const eye = material(0x17252d)
  const white = material(0xfffae7)
  for (const x of [-radius * 0.35, radius * 0.35]) {
    part(parent, new THREE.SphereGeometry(radius * 0.15, 8, 6), white, x, y + 0.015, radius * 0.88, false)
    part(parent, new THREE.SphereGeometry(radius * 0.075, 8, 6), eye, x, y + 0.015, radius * 1.01, false)
  }
  part(parent, new THREE.SphereGeometry(radius * 0.15, 8, 6), skin, 0, y - 0.025, radius * 0.99, false)
}

function pointedEar(parent: THREE.Object3D, surface: THREE.Material, side: number, y: number, scale = 1): void {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    side * 0.2 * scale, y - 0.07 * scale, 0,
    side * 0.56 * scale, y + 0.13 * scale, -0.04,
    side * 0.24 * scale, y + 0.12 * scale, 0.07,
    side * 0.2 * scale, y - 0.07 * scale, 0,
    side * 0.24 * scale, y + 0.12 * scale, 0.07,
    side * 0.56 * scale, y + 0.13 * scale, -0.04,
  ], 3))
  geometry.computeVertexNormals()
  part(parent, geometry, surface, 0, 0, 0)
}

const CAR_PAINTS: Readonly<Record<CarCosmetic, { color: number; accent: number; metalness: number; roughness: number }>> = {
  scarlet: { color: 0xe23730, accent: 0xe23730, metalness: 0.28, roughness: 0.3 },
  emerald: { color: 0x258565, accent: 0x258565, metalness: 0.4, roughness: 0.25 },
  glacier: { color: 0xa2deee, accent: 0xa2deee, metalness: 0.38, roughness: 0.23 },
  gold: { color: 0xe1ba61, accent: 0xe1ba61, metalness: 0.72, roughness: 0.24 },
  aurora: { color: 0x9872de, accent: 0x52cab9, metalness: 0.48, roughness: 0.25 },
}

/** Paint uniforms only: all materials stay attached and the elf/equipment are untouched. */
export function setCarCosmetic(car: THREE.Group, cosmetic: CarCosmetic): void {
  const paints = car.userData.paintMaterials as THREE.MeshStandardMaterial[] | undefined
  if (!paints) return
  const selected = Object.hasOwn(CAR_PAINTS, cosmetic) ? cosmetic : 'scarlet'
  const finish = CAR_PAINTS[selected]
  for (let index = 0; index < paints.length; index += 1) {
    const paint = paints[index]
    paint.color.setHex(index === 0 ? finish.color : finish.accent)
    paint.metalness = finish.metalness
    paint.roughness = finish.roughness
  }
  car.userData.cosmetic = selected
}

/** An original angular roadster; no downloaded vehicle or brand logo. Forward is +Z. */
export function createCar(): CarModel {
  const group = new THREE.Group()
  group.name = 'elf-red-supercar'
  const red = material(0xe23730, 0.28, 0.3)
  red.name = 'car-body-paint'
  const accent = material(0xe23730, 0.28, 0.3)
  accent.name = 'car-accent-paint'
  group.userData.paintMaterials = [red, accent]
  const black = material(0x16232a, 0.15, 0.5)
  const rubber = material(0x172026, 0, 1)
  const gold = material(0xd9b56b, 0.7, 0.27)
  const light = new THREE.MeshStandardMaterial({ color: 0xfff1d2, emissive: 0xffe1a0, emissiveIntensity: 1.2 })
  const body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.Float32BufferAttribute([
    -1.08, 0.43, -2.35, 1.08, 0.43, -2.35, -1.1, 0.43, 2.48, 1.1, 0.43, 2.48,
    -1.08, 1.12, -1.95, 1.08, 1.12, -1.95, -0.98, 0.83, 2.42, 0.98, 0.83, 2.42,
  ], 3))
  body.setIndex([0,1,2,1,3,2,4,6,5,5,6,7,0,4,1,1,4,5,2,3,6,3,7,6,0,2,4,2,6,4,1,5,3,3,5,7])
  body.computeVertexNormals()
  part(group, body, red, 0, 0, 0).name = 'car-body'
  box(group, black, 2.1, 0.12, 4.65, 0, 0.38, 0)
  box(group, black, 1.85, 0.1, 1.85, 0, 1.04, -0.3)
  for (const x of [-0.46, 0.46]) {
    box(group, black, 0.62, 0.3, 0.74, x, 1.15, -0.7)
    const seat = box(group, black, 0.61, 0.64, 0.16, x, 1.49, -1.05)
    seat.rotation.x = -0.14
  }
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x92c8d0, transparent: true, opacity: 0.32, roughness: 0.18, metalness: 0.08, side: THREE.DoubleSide, depthWrite: false })
  const windscreen = new THREE.BufferGeometry()
  windscreen.setAttribute('position', new THREE.Float32BufferAttribute([-0.91,1.08,0.86,0.91,1.08,0.86,-0.8,1.68,0.24,0.8,1.68,0.24],3))
  windscreen.setIndex([0,1,2,1,3,2])
  windscreen.computeVertexNormals()
  part(group, windscreen, glass, 0, 0, 0, false)
  for (const x of [-0.99, 0.99]) {
    box(group, accent, 0.15, 0.3, 1.65, x, 1.04, -0.15).name = x < 0 ? 'car-panel-left' : 'car-panel-right'
    box(group, black, 0.045, 0.28, 0.73, x * 1.1, 0.85, -0.9)
    box(group, light, 0.7, 0.065, 0.065, x * 0.7, 0.8, 2.48)
    box(group, black, 0.07, 0.2, 0.16, x * 0.75, 1.31, -2.06)
  }
  box(group, black, 2.05, 0.09, 0.43, 0, 1.46, -2.08)
  const tailLight = new THREE.MeshStandardMaterial({ color: 0xff6550, emissive: 0xdb2d24, emissiveIntensity: 0.8 })
  box(group, tailLight, 0.55, 0.04, 0.055, -0.7, 0.99, -2.36)
  box(group, tailLight, 0.55, 0.04, 0.055, 0.7, 0.99, -2.36)
  const hoodLine = box(group, black, 0.022, 0.01, 1.4, 0, 0.97, 1.3)
  hoodLine.rotation.x = 0.13

  const wheels: THREE.Object3D[] = []
  const frontWheels: THREE.Object3D[] = []
  const tireGeometry = new THREE.CylinderGeometry(0.54, 0.54, 0.31, 18)
  const rimGeometry = new THREE.CylinderGeometry(0.38, 0.38, 0.33, 16)
  for (const x of [-1.19, 1.19]) for (const z of [-1.56, 1.57]) {
    const pivot = new THREE.Group()
    pivot.position.set(x, 0.55, z)
    group.add(pivot)
    const wheel = new THREE.Group()
    pivot.add(wheel)
    const tire = part(wheel, tireGeometry, rubber, 0, 0, 0)
    tire.rotation.z = Math.PI / 2
    const rim = part(wheel, rimGeometry, gold, 0, 0, 0)
    rim.rotation.z = Math.PI / 2
    for (let i = 0; i < 5; i += 1) {
      const spoke = box(wheel, black, 0.02, 0.64, 0.055, Math.sign(x) * 0.17, 0, 0)
      spoke.rotation.x = i * Math.PI / 5
    }
    wheels.push(wheel)
    if (z > 0) frontWheels.push(pivot)
  }

  const elf = new THREE.Group()
  elf.name = 'elf-driver'
  elf.position.set(-0.44, 1.13, -0.55)
  group.add(elf)
  const green = material(0x246b48)
  const skin = material(0xe6b58d)
  box(elf, green, 0.43, 0.55, 0.35, 0, 0.28, 0)
  face(elf, skin, 0.23, 0.73)
  pointedEar(elf, skin, -1, 0.74)
  pointedEar(elf, skin, 1, 0.74)
  const hat = part(elf, new THREE.ConeGeometry(0.25, 0.6, 10), green, 0.025, 1.15, 0)
  hat.rotation.z = -0.16
  const brim = part(elf, new THREE.TorusGeometry(0.21, 0.045, 6, 14), material(0xf5ead1), 0, 0.92, 0)
  brim.rotation.x = Math.PI / 2
  part(elf, new THREE.SphereGeometry(0.065, 8, 6), gold, 0.07, 1.45, 0)
  box(elf, material(0xb74542), 0.48, 0.09, 0.39, 0, 0.49, 0)
  for (const x of [-0.24, 0.24]) {
    const arm = part(elf, new THREE.CylinderGeometry(0.055, 0.065, 0.4, 8), green, x, 0.28, 0.23)
    arm.rotation.x = -0.85
    part(elf, new THREE.SphereGeometry(0.075, 8, 6), skin, x, 0.22, 0.38)
  }
  const wheel = part(group, new THREE.TorusGeometry(0.2, 0.035, 6, 14), black, -0.44, 1.36, 0.01)
  wheel.rotation.x = 0.65
  const blasters = new THREE.Group()
  blasters.name = 'twin-candy-blasters'
  group.add(blasters)
  const candyWhite = material(0xfff4de, 0.1, 0.45)
  const candyRed = material(0xe23730, 0.1, 0.45)
  for (const [index, x] of [-0.65, 0.65].entries()) {
    const gun = new THREE.Group()
    gun.name = `candy-gun-${index}`
    gun.position.set(x, 1.2, 2.05)
    blasters.add(gun)
    box(gun, gold, 0.42, 0.12, 0.7, 0, -0.15, -0.12)
    const barrel = part(gun, new THREE.CylinderGeometry(0.15, 0.17, 1, 12), candyWhite, 0, 0, 0)
    barrel.rotation.x = Math.PI / 2
    for (let stripe = 0; stripe < 5; stripe += 1) {
      const band = part(gun, new THREE.CylinderGeometry(0.172, 0.172, 0.055, 12), candyRed, 0, 0, -0.4 + stripe * 0.19)
      band.rotation.x = Math.PI / 2
    }
    part(gun, new THREE.TorusGeometry(0.15, 0.035, 5, 14), gold, 0, 0, 0.5)
  }
  setCarCosmetic(group, 'scarlet')
  return { group, wheels, frontWheels }
}

interface Instance { x: number; y: number; z: number; ry?: number; sx?: number; sy?: number; sz?: number }

function instances(parent: THREE.Group, geometry: THREE.BufferGeometry, surface: THREE.Material, positions: Instance[], cast = false): THREE.InstancedMesh | undefined {
  if (!positions.length) return undefined
  const mesh = new THREE.InstancedMesh(geometry, surface, positions.length)
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const euler = new THREE.Euler()
  positions.forEach((p, index) => {
    quaternion.setFromEuler(euler.set(0, p.ry ?? 0, 0))
    matrix.compose(position.set(p.x, p.y, p.z), quaternion, scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1))
    mesh.setMatrixAt(index, matrix)
  })
  mesh.castShadow = cast
  mesh.receiveShadow = true
  mesh.instanceMatrix.needsUpdate = true
  parent.add(mesh)
  return mesh
}

function signTexture(text: string, grinchy = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = grinchy ? '#29372d' : '#163f35'
  ctx.fillRect(0,0,512,128)
  ctx.strokeStyle = grinchy ? '#aab498' : '#d9b56b'
  ctx.lineWidth = 8
  ctx.strokeRect(5,5,502,118)
  ctx.fillStyle = '#f7f8f4'
  ctx.font = '600 38px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text,256,66)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

interface MoodSurface {
  surface: THREE.MeshStandardMaterial
  cold: THREE.Color
  festive: THREE.Color
  glow: number
  emissive: THREE.Color
}

interface SurfacePalette {
  id: string
  palette: MoodSurface[]
  materials: Map<string, THREE.MeshStandardMaterial>
}

interface DistrictMood extends SurfacePalette {
  group: THREE.Group
  decorations: Array<{ object: THREE.Object3D; unlockAt: number; anti?: THREE.Object3D }>
}

interface CityMood extends SurfacePalette {
  districts: Map<string, DistrictMood>
  restoration: Record<string, number>
}

function clampCheer(progress: number): number {
  return Number.isFinite(progress) ? THREE.MathUtils.clamp(progress, 0, 1) : 0
}

function restorePalette(palette: MoodSurface[], cheer: number): void {
  for (const entry of palette) {
    entry.surface.color.lerpColors(entry.cold, entry.festive, cheer)
    entry.surface.emissive.copy(entry.emissive)
    entry.surface.emissiveIntensity = entry.glow * cheer
  }
}

function restoreDistrict(district: DistrictMood, cheer: number, facts: Record<string, number>): void {
  restorePalette(district.palette, cheer)
  for (const entry of district.decorations) {
    const restored = cheer + 1e-8 >= entry.unlockAt
    entry.object.visible = restored
    if (entry.anti) entry.anti.visible = !restored
  }
  district.group.userData.cheer = cheer
  facts[district.id] = cheer
}

/** Compatibility API: restore every neighborhood uniformly, including eight decoration stages. */
export function setCityCheer(city: THREE.Group, progress: number): void {
  const mood = city.userData.mood as CityMood | undefined
  if (!mood) return
  const cheer = clampCheer(progress)
  city.userData.cityCheer = cheer
  restorePalette(mood.palette, cheer)
  for (const district of mood.districts.values()) restoreDistrict(district, cheer, mood.restoration)
}

/** Independent neighborhood uniforms/visibility; no new GPU resources or sign textures. */
export function setCityRestoration(city: THREE.Group, overall: number, districts: readonly { id: string; cheer: number }[]): void {
  const mood = city.userData.mood as CityMood | undefined
  if (!mood) return
  const cheer = clampCheer(overall)
  city.userData.cityCheer = cheer
  restorePalette(mood.palette, cheer)
  for (const district of mood.districts.values()) {
    // An omitted real district stays occupied; legacy layouts have one uniform territory.
    let localCheer = district.id === 'winter-city' ? cheer : 0
    for (const progress of districts) {
      if (progress.id === district.id) { localCheer = clampCheer(progress.cheer); break }
    }
    restoreDistrict(district, localCheer, mood.restoration)
  }
}

function moodMaterial(scope: SurfacePalette, key: string, color: number, metalness = 0, roughness = 0.8, emissive = 0, glow = 0, coldColor?: number): THREE.MeshStandardMaterial {
  const cached = scope.materials.get(key)
  if (cached) return cached
  const surface = new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity: glow })
  surface.name = `${scope.id}-${key}`
  if (scope.id !== 'city') surface.userData.districtId = scope.id
  scope.materials.set(key, surface)
  scope.palette.push({
    surface, festive: surface.color.clone(),
    cold: coldColor === undefined ? surface.color.clone().lerp(new THREE.Color(0x52634f), 0.78) : new THREE.Color(coldColor),
    glow, emissive: surface.emissive.clone(),
  })
  return surface
}

interface DistrictBuild {
  mood: DistrictMood
  bases: Instance[]
  roofs: Instance[]
  doors: Instance[]
  windows: Instance[]
  lamps: Instance[]
  trees: Point2[]
  wires: Instance[]
  bulbs: [Instance[], Instance[], Instance[]]
  presents: [Instance[], Instance[]]
  ribbons: Instance[]
}

/** District-local windows/paint, shared geometry, and instanced roof details for phones. */
export function createCity(layout: CityLayout): THREE.Group {
  const root = new THREE.Group()
  root.name = 'original-winter-city'
  const mood: CityMood = {
    id: 'city', palette: [], materials: new Map(), districts: new Map(),
    restoration: Object.create(null) as Record<string, number>,
  }
  root.userData.mood = mood
  root.userData.districtRestoration = mood.restoration
  const builds = new Map<string, DistrictBuild>()
  const makeDistrict = (id: string): DistrictBuild => {
    const cached = builds.get(id)
    if (cached) return cached
    const group = new THREE.Group()
    group.name = `city-${id}`
    group.userData.districtId = id
    root.add(group)
    const district: DistrictMood = { id, group, palette: [], materials: new Map(), decorations: [] }
    const build: DistrictBuild = {
      mood: district, bases: [], roofs: [], doors: [], windows: [], lamps: [], trees: [],
      wires: [], bulbs: [[], [], []], presents: [[], []], ribbons: [],
    }
    mood.districts.set(id, district)
    builds.set(id, build)
    return build
  }
  for (const district of layout.districts ?? []) makeDistrict(district.id)
  if (!builds.size) makeDistrict('winter-city')
  const districtAt = (point: Point2) => makeDistrict(districtForPoint(layout.districts, point))
  const decorate = (district: DistrictMood, object: THREE.Object3D, index: number, anti?: THREE.Object3D) => {
    const unlockAt = (index % 8 + 1) / 8
    object.userData.cityUnlockAt = unlockAt
    district.decorations.push({ object, unlockAt, anti })
  }
  // Lazy creation ensures cached geometries are always used by reachable meshes.
  const geometries = new Map<string, THREE.BufferGeometry>()
  const shape = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
    const cached = geometries.get(key)
    if (cached) return cached
    const geometry = make()
    geometries.set(key, geometry)
    return geometry
  }
  const unitBox = () => shape('box', () => new THREE.BoxGeometry(1, 1, 1))
  const snow = moodMaterial(mood, 'snow', 0xe5efec, 0, 0.8, 0, 0, 0xc5d6d5)
  const floor = part(root, new THREE.PlaneGeometry(layout.size + 30, layout.size + 30), snow, 0, -0.1, 0, false)
  floor.name = 'winter-ground'
  floor.rotation.x = -Math.PI / 2
  const laneMarks: Instance[] = []
  const curbs: Instance[] = []
  for (const line of layout.roadLines) {
    const road = moodMaterial(mood, 'road', 0x465761, 0, 0.8, 0, 0, 0x3f4b4d)
    const vertical = part(root, unitBox(), road, line, -0.065, 0, false)
    vertical.scale.set(layout.roadWidth, 0.05, layout.size)
    const horizontal = part(root, unitBox(), road, 0, -0.035, line, false)
    horizontal.scale.set(layout.size, 0.05, layout.roadWidth)
    for (const offset of [-1, 1]) {
      curbs.push({ x: line + offset * (layout.roadWidth / 2 + 0.22), y: 0.03, z: 0, sx: 0.3, sy: 0.2, sz: layout.size })
      curbs.push({ x: 0, y: 0.03, z: line + offset * (layout.roadWidth / 2 + 0.22), sx: layout.size, sy: 0.2, sz: 0.3 })
    }
    for (let coordinate = -96; coordinate <= 96; coordinate += 8) {
      if (layout.roadLines.some((cross) => Math.abs(coordinate - cross) < 7)) continue
      laneMarks.push({ x: line, y: 0, z: coordinate, sx: 0.12, sy: 0.014, sz: 2 })
      laneMarks.push({ x: coordinate, y: 0.015, z: line, sx: 2, sy: 0.014, sz: 0.12 })
    }
    for (let z = -94; z <= 94; z += 24) {
      if (!layout.roadLines.some((cross) => Math.abs(z - cross) < layout.roadWidth / 2 + 1)) {
        const lamp = { x: line + 7, y: 0, z }
        districtAt(lamp).lamps.push(lamp)
      }
    }
  }
  if (curbs.length) instances(root, unitBox(), moodMaterial(mood, 'curb', 0xb9cfcb), curbs)
  if (laneMarks.length) instances(root, unitBox(), moodMaterial(mood, 'lane-marking', 0xf3e9ce), laneMarks)

  const signs = new Map<string, THREE.CanvasTexture>()
  const antiSigns = new Map<string, THREE.CanvasTexture>()
  const signMaterials = new Map<string, THREE.MeshBasicMaterial>()
  const shopMaterial = (districtId: string, label: string, grinchy: boolean) => {
    const key = `${districtId}:${grinchy ? 'cold' : 'festive'}:${label}`
    const cached = signMaterials.get(key)
    if (cached) return cached
    const textures = grinchy ? antiSigns : signs
    if (!textures.has(label)) textures.set(label, signTexture(label, grinchy))
    const surface = new THREE.MeshBasicMaterial({ map: textures.get(label) })
    surface.name = key
    surface.userData.districtId = districtId
    signMaterials.set(key, surface)
    return surface
  }
  // Keep the original storefronts, and give any otherwise unsigned district one of its own.
  const signedDistricts = new Set<string>()
  layout.buildings.forEach((building, index) => {
    if (index % 3 === 0) signedDistricts.add(districtForPoint(layout.districts, building))
  })
  layout.buildings.forEach((b, index) => {
    const build = districtAt(b)
    const district = build.mood
    const wall = part(district.group, unitBox(), moodMaterial(district, `wall-${b.color}`, b.color), b.x, b.height / 2, b.z)
    wall.name = 'district-building'
    wall.userData.buildingIndex = index
    wall.scale.set(b.width, b.height, b.depth)
    build.bases.push({ x: b.x, y: 0.1, z: b.z, sx: b.width + 0.45, sy: 0.2, sz: b.depth + 0.45 })
    build.roofs.push({ x: b.x, y: b.height + 0.15, z: b.z, sx: b.width + 0.8, sy: 0.3, sz: b.depth + 0.8 })
    if (index % 4 === 0) {
      const gable = part(district.group, shape(`gable-${b.width}`, () => new THREE.ConeGeometry(b.width * 0.69, 2.5, 4)), moodMaterial(district, 'snow', 0xe5efec, 0, 0.8, 0, 0, 0xc5d6d5), b.x, b.height + 1.3, b.z)
      gable.name = 'snow-gable'
      gable.rotation.y = Math.PI / 4
    }
    build.doors.push({ x: b.x, y: 1.3, z: b.z + b.depth / 2 + 0.07, sx: 2, sy: 2.6, sz: 0.13 })
    for (let y = 2.2; y < b.height - 0.7; y += 2.6) {
      for (let x = -b.width / 2 + 2; x < b.width / 2 - 1; x += 2.8) {
        if (y < 3 && Math.abs(x) < 1.6) continue
        build.windows.push({ x: b.x + x, y, z: b.z + b.depth / 2 + 0.05 })
        build.windows.push({ x: b.x - x, y, z: b.z - b.depth / 2 - 0.05, ry: Math.PI })
      }
      for (let z = -b.depth / 2 + 2; z < b.depth / 2 - 1; z += 2.8) {
        build.windows.push({ x: b.x + b.width / 2 + 0.05, y, z: b.z + z, ry: Math.PI / 2 })
        build.windows.push({ x: b.x - b.width / 2 - 0.05, y, z: b.z - z, ry: -Math.PI / 2 })
      }
    }
    const wreath = part(district.group, shape('wreath', () => new THREE.TorusGeometry(0.47, 0.11, 6, 16)), moodMaterial(district, 'pine', 0x2b6047), b.x, 3.1, b.z + b.depth / 2 + 0.15, false)
    wreath.name = 'christmas-wreath'
    decorate(district, wreath, index)
    const ornament = part(district.group, shape('ornament', () => new THREE.SphereGeometry(0.15, 8, 6)), moodMaterial(district, 'gold', 0xd9b56b, 0.35, 0.5), b.x, 2.7, b.z + b.depth / 2 + 0.2, false)
    ornament.name = 'christmas-ornament'
    decorate(district, ornament, index)
    if (index % 3 === 0 || !signedDistricts.has(district.id)) {
      signedDistricts.add(district.id)
      const festiveSurface = shopMaterial(district.id, b.label, false)
      const sign = part(district.group, shape(`sign-${b.width}`, () => new THREE.PlaneGeometry(Math.min(b.width - 2, 9), 1.1)), festiveSurface, b.x, Math.min(b.height - 0.8, 4.7), b.z + b.depth / 2 + 0.12, false)
      sign.name = 'original-shop-sign'
      sign.userData.message = b.label
      const antiLabel = ['NO CHRISTMAS', 'GOBLIN HQ', 'BAH HUMBUG', 'NO GIFTS', 'GRAY GOODS', 'SULK CAFE'][index % 6]
      const grinchSurface = shopMaterial(district.id, antiLabel, true)
      const anti = part(district.group, sign.geometry, grinchSurface, b.x, sign.position.y, sign.position.z, false)
      anti.name = 'grinch-shop-sign'
      anti.userData.message = antiLabel
      decorate(district, sign, index, anti)
      for (const side of [-1, 1]) {
        const warmSide = part(district.group, sign.geometry, festiveSurface, b.x + side * (b.width / 2 + 0.12), sign.position.y, b.z, false)
        warmSide.rotation.y = side * Math.PI / 2
        warmSide.name = 'festive-side-sign'
        const coldSide = part(district.group, sign.geometry, grinchSurface, warmSide.position.x, sign.position.y, b.z, false)
        coldSide.rotation.y = warmSide.rotation.y
        coldSide.name = 'grinch-side-sign'
        decorate(district, warmSide, index, coldSide)
      }
    }
    // Four cheap strings follow the roof perimeter. Bulbs alternate red/green/gold.
    const roofY = b.height + 0.28
    for (const side of [-1, 1]) {
      build.wires.push({ x: b.x, y: roofY, z: b.z + side * (b.depth / 2 + 0.47), sx: b.width + 0.8, sy: 0.035, sz: 0.035 })
      build.wires.push({ x: b.x + side * (b.width / 2 + 0.47), y: roofY, z: b.z, sx: 0.035, sy: 0.035, sz: b.depth + 0.8 })
      for (let bulb = 0, offset = -b.width / 2; offset <= b.width / 2; offset += 1.25, bulb += 1) {
        build.bulbs[(bulb + index) % 3].push({ x: b.x + offset, y: roofY - 0.08 - 0.12 * Math.cos(offset / b.width * Math.PI), z: b.z + side * (b.depth / 2 + 0.47) })
      }
      for (let bulb = 0, offset = -b.depth / 2; offset <= b.depth / 2; offset += 1.25, bulb += 1) {
        build.bulbs[(bulb + index + 1) % 3].push({ x: b.x + side * (b.width / 2 + 0.47), y: roofY - 0.08 - 0.12 * Math.cos(offset / b.depth * Math.PI), z: b.z + offset })
      }
    }
    // Presents sit on the flat roof edge, outside the gable's footprint.
    for (const side of [-1, 1]) {
      const present = { x: b.x + side * (b.width / 2 - 0.65), y: b.height + 0.62, z: b.z + b.depth / 2 - 0.65 }
      build.presents[(index + (side > 0 ? 1 : 0)) % 2].push({ ...present, sx: 0.64, sy: 0.62, sz: 0.6 })
      build.ribbons.push({ ...present, sx: 0.1, sy: 0.65, sz: 0.63 }, { ...present, sx: 0.67, sy: 0.65, sz: 0.1 })
    }
  })
  const treePoints: Point2[] = [...layout.trees]
  for (const x of layout.roadLines) for (const z of layout.roadLines) {
    const point = { x: x + 8.8, z: z + 8.8 }
    if (!layout.children.some(child => Math.hypot(child.x - point.x, child.z - point.z) < 5)) treePoints.push(point)
  }
  for (const tree of treePoints) districtAt(tree).trees.push(tree)

  for (const build of builds.values()) {
    const district = build.mood
    const group = district.group
    if (build.bases.length) instances(group, unitBox(), moodMaterial(district, 'curb', 0xb9cfcb), build.bases)!.name = 'building-bases'
    if (build.roofs.length) instances(group, unitBox(), moodMaterial(district, 'snow', 0xe5efec, 0, 0.8, 0, 0, 0xc5d6d5), build.roofs)!.name = 'snow-roofs'
    if (build.doors.length) instances(group, unitBox(), moodMaterial(district, 'doors', 0x244939), build.doors)!.name = 'shop-doors'
    if (build.windows.length) instances(group, shape('windows', () => new THREE.BoxGeometry(1.2, 1.4, 0.055)), moodMaterial(district, 'window-glow', 0xffe3a7, 0, 0.8, 0xffbd64, 0.65, 0x3e5159), build.windows)!.name = 'district-windows'
    if (build.lamps.length) {
      const steel = moodMaterial(district, 'street-metal', 0x394d58, 0.35, 0.6)
      instances(group, shape('lamp-post', () => new THREE.CylinderGeometry(0.085, 0.12, 5.2, 8)), steel, build.lamps.map(p => ({ ...p, y: 2.6 })))
      instances(group, unitBox(), moodMaterial(district, 'street-glow', 0xffe3a7, 0, 0.8, 0xffbd64, 0.65, 0x71848a), build.lamps.map(p => ({ ...p, y: 5.1, sx: 0.65, sy: 0.22, sz: 0.45 })))
      instances(group, unitBox(), steel, build.lamps.map(p => ({ ...p, y: 4.95, sx: 0.9, sy: 0.08, sz: 0.08 })))
    }
    if (build.trees.length) {
      const pine = moodMaterial(district, 'pine', 0x2b6047)
      const treeSnow = moodMaterial(district, 'snow', 0xe5efec, 0, 0.8, 0, 0, 0xc5d6d5)
      instances(group, shape('trunk', () => new THREE.CylinderGeometry(0.2, 0.26, 1.5, 7)), moodMaterial(district, 'trunk', 0x79533b), build.trees.map(p => ({ ...p, y: 0.75 })))
      instances(group, shape('pine-bottom', () => new THREE.ConeGeometry(1.65, 3.2, 9)), pine, build.trees.map(p => ({ ...p, y: 2.55 })), true)
      instances(group, shape('pine-middle', () => new THREE.ConeGeometry(1.18, 2.5, 9)), pine, build.trees.map(p => ({ ...p, y: 4.05 })), true)
      instances(group, shape('pine-top', () => new THREE.ConeGeometry(0.72, 1.9, 9)), pine, build.trees.map(p => ({ ...p, y: 5.35 })), true)
      instances(group, shape('tree-snow-middle', () => new THREE.ConeGeometry(1.15, 0.55, 9)), treeSnow, build.trees.map(p => ({ ...p, y: 3.8 })))
      instances(group, shape('tree-snow-top', () => new THREE.ConeGeometry(0.69, 0.45, 9)), treeSnow, build.trees.map(p => ({ ...p, y: 5.5 })))
      for (let stage = 0; stage < 8; stage += 1) {
        const points = build.trees.filter((_, index) => index % 8 === stage)
        if (!points.length) continue
        const stars = instances(group, shape('star', () => new THREE.OctahedronGeometry(0.2)), moodMaterial(district, 'star-glow', 0xffe3a7, 0, 0.8, 0xffbd64, 0.65), points.map(p => ({ ...p, y: 6.35 })))!
        stars.name = `christmas-stars-${stage}`
        decorate(district, stars, stage)
      }
    }
    if (build.wires.length) {
      const rooftop = new THREE.Group()
      rooftop.name = 'district-rooftop-decorations'
      group.add(rooftop)
      instances(rooftop, unitBox(), moodMaterial(district, 'light-wire', 0x244939), build.wires)!.name = 'christmas-light-strings'
      const lightColors = [0xf36a58, 0x69d494, 0xffd47a]
      const lightNames = ['red', 'green', 'gold']
      for (let color = 0; color < 3; color += 1) {
        if (!build.bulbs[color].length) continue
        const lights = instances(rooftop, shape('bulb', () => new THREE.IcosahedronGeometry(0.15, 0)), moodMaterial(district, `bulbs-${lightNames[color]}`, lightColors[color], 0.1, 0.35, lightColors[color], 1.2), build.bulbs[color])!
        lights.name = `christmas-rooftop-bulbs-${lightNames[color]}`
      }
      const presentColors = [0xcc5c57, 0x378568]
      for (let color = 0; color < 2; color += 1) {
        if (build.presents[color].length) instances(rooftop, unitBox(), moodMaterial(district, `present-${color}`, presentColors[color], 0.1, 0.5), build.presents[color])!.name = 'christmas-rooftop-presents'
      }
      if (build.ribbons.length) instances(rooftop, unitBox(), moodMaterial(district, 'gift-ribbon', 0xffd47a, 0.25, 0.45), build.ribbons)!.name = 'christmas-present-ribbons'
      // Strings and presents are the neighborhood's final liberation reward, not a timer.
      decorate(district, rooftop, 7)
      for (const object of rooftop.children) decorate(district, object, 7)
    }
    group.traverse(object => { object.userData.districtId = district.id })
  }
  setCityCheer(root, 0)
  return root
}

function arms(group: THREE.Group, coat: THREE.Material, glove: THREE.Material): {leftArm:THREE.Group;rightArm:THREE.Group} {
  const result = {leftArm:new THREE.Group(),rightArm:new THREE.Group()}
  for (const [arm,side] of [[result.leftArm,-1],[result.rightArm,1]] as const) {
    arm.position.set(side*.33,1.03,0)
    group.add(arm)
    part(arm,new THREE.CylinderGeometry(.085,.095,.48,8),coat,0,-.23,0)
    part(arm,new THREE.SphereGeometry(.105,8,6),glove,0,-.5,0)
  }
  return result
}

/** Fictional, protected gift recipients with a removable gold waiting beacon. */
export function createChild(index: number): CharacterModel {
  const group = new THREE.Group()
  group.name=`gift-recipient-model-${index}`
  const coats=[0xc15455,0x4777a0,0x667854,0xd5b55f,0x82699c]
  const skins=[0xe6b68c,0x965f45,0xc88760,0xf0ceb0,0x714b3a]
  const coat=material(coats[index%coats.length])
  const skin=material(skins[index%skins.length])
  const boots=material(0x354b52)
  for (const x of [-.13,.13]) {
    part(group,new THREE.CylinderGeometry(.095,.1,.36,8),boots,x,.24,0)
    box(group,boots,.21,.13,.3,x,.07,.045)
  }
  part(group,new THREE.CapsuleGeometry(.22,.36,4,10),coat,0,.74,0)
  face(group,skin,.23,1.32)
  const hat=part(group,new THREE.SphereGeometry(.26,12,8,0,Math.PI*2,0,Math.PI/2),coat,0,1.41,0)
  hat.name='winter-hat'
  part(group,new THREE.SphereGeometry(.075,8,6),material(0xffead3),0,1.67,0)
  const scarf=part(group,new THREE.TorusGeometry(.16,.065,6,12),material(0xffe0a1),0,1.08,0)
  scarf.rotation.x=Math.PI/2
  box(group,material(0xffe0a1),.12,.32,.08,.08,.91,.22)
  const limbs=arms(group,coat,material(0xf1e6d3))
  const beacon=new THREE.Group()
  beacon.name='gift-beacon'
  group.add(beacon)
  const ring=part(beacon,new THREE.TorusGeometry(1.45,.045,6,28),new THREE.MeshBasicMaterial({color:0xf2cc76}),0,.06,0,false)
  ring.rotation.x=Math.PI/2
  const present=box(beacon,material(0xe6bd65,.25),.32,.33,.32,0,2.15,0)
  present.castShadow=false
  box(beacon,material(0xfff1c1),.075,.35,.34,0,2.15,0)
  box(beacon,material(0xfff1c1),.34,.35,.075,0,2.15,0)
  const received = new THREE.Group()
  received.name='received-gift'
  received.visible=false
  received.position.set(.4,.55,.22)
  received.add(createWatch())
  group.add(received)
  return {group,...limbs}
}

/** Comic fantasy goblins, tagged away without injury or graphic effects. */
export function createGoblin(index: number, kind: GoblinKind = 'regular'): CharacterModel {
  const group=new THREE.Group()
  group.name=`mischievous-goblin-${index}`
  group.userData.kind = kind
  const skin=material(index%2===0?0x6ca953:0x85b557)
  const coat=material(index%2===0?0x805442:0x596a57)
  const boots=material(0x473b36)
  for (const x of [-.15,.15]) {
    part(group,new THREE.CylinderGeometry(.12,.13,.33,8),coat,x,.27,0)
    box(group,boots,.28,.19,.38,x,.09,.05)
  }
  part(group,new THREE.CapsuleGeometry(.3,.35,4,10),coat,0,.76,0)
  face(group,skin,.32,1.38)
  pointedEar(group,skin,-1,1.41,1.28)
  pointedEar(group,skin,1,1.41,1.28)
  const cap=part(group,new THREE.ConeGeometry(.32,.42,10),material(0xa34e4b),.02,1.84,0)
  cap.rotation.z=.18
  box(group,boots,.62,.1,.5,0,.64,0)
  box(group,material(0xd4b266,.5),.16,.13,.05,0,.64,.26)
  const limbs=arms(group,coat,skin)
  for (const x of [-.12,.12]) {
    const brow=box(group,boots,.16,.025,.035,x,1.48,.3)
    brow.rotation.z=Math.sign(x)*-.18
  }
  if (kind === 'big') {
    group.scale.setScalar(1.8)
    const cannon = new THREE.Group()
    cannon.name = 'snowball-cannon'
    cannon.position.set(0, 1.08, 0.42)
    group.add(cannon)
    const steel = material(0x48585c, 0.4)
    const tube = part(cannon, new THREE.CylinderGeometry(0.23, 0.27, 0.85, 12), steel, 0, 0, 0.25)
    tube.rotation.x = Math.PI / 2
    part(cannon, new THREE.TorusGeometry(0.235, 0.045, 5, 14), material(0xa3c7cc), 0, 0, 0.69)
    part(cannon, new THREE.SphereGeometry(0.17, 10, 8), material(0xf1f6f4), 0, 0, 0.68)
    box(group, material(0x233b30), 1.45, 0.15, 0.08, 0, 2.28, 0)
    const hp = box(group, new THREE.MeshBasicMaterial({ color: 0xc2dd8b }), 1.32, 0.075, 0.095, 0, 2.28, 0.01)
    hp.name = 'goblin-health-fill'
    limbs.leftArm.rotation.x = -1
    limbs.rightArm.rotation.x = -1
  } else if (kind === 'protester') {
    const pole = part(group, new THREE.CylinderGeometry(0.045, 0.045, 1.6, 8), material(0x8a6541), 0.38, 1.45, 0.35)
    pole.name = 'protest-placard-pole'
    const text = index % 2 === 0 ? 'BAH HUMBUG' : 'NO CHRISTMAS'
    const sign = part(group, new THREE.PlaneGeometry(2.15, 0.65), new THREE.MeshBasicMaterial({ map: signTexture(text, true), side: THREE.DoubleSide }), 0.38, 2.2, 0.35, false)
    sign.name = 'anti-christmas-placard'
    sign.userData.message = text
    limbs.rightArm.rotation.x = -0.85
  }
  return {group,...limbs}
}

export function createCandyProjectile(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'peppermint-round'
  part(group, new THREE.SphereGeometry(0.17, 10, 8), material(0xf8efe0, 0.05, 0.4), 0, 0, 0, false)
  const red = new THREE.MeshBasicMaterial({ color: 0xf2534e })
  const stripe = new THREE.TorusGeometry(0.15, 0.03, 5, 12)
  part(group, stripe, red, 0, 0, 0, false)
  part(group, stripe, red, 0, 0, 0, false).rotation.y = Math.PI / 2
  return group
}

export function createSnowballProjectile(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'goblin-snowball'
  part(group, new THREE.SphereGeometry(0.28, 12, 8), new THREE.MeshStandardMaterial({ color: 0xe9f4f7, emissive: 0x92bec9, emissiveIntensity: 0.12, roughness: 0.8 }), 0, 0, 0, false)
  return group
}

/** Gold bracelet, green enamel dial, bezel and hands; an original watch-shaped gift. */
export function createWatch(): THREE.Group {
  const group=new THREE.Group()
  group.name='gold-watch-gift'
  const gold=material(0xe6bd65,.65,.24)
  const dial=new THREE.MeshStandardMaterial({color:0x174e3b,emissive:0x174e3b,emissiveIntensity:.12,roughness:.3})
  const band=part(group,new THREE.TorusGeometry(.25,.05,8,24),gold,0,-.06,0)
  band.rotation.x=Math.PI/2
  part(group,new THREE.CylinderGeometry(.215,.215,.09,22),gold,0,.08,0)
  part(group,new THREE.CylinderGeometry(.177,.177,.012,22),dial,0,.132,0,false)
  box(group,material(0xfff6d7),.018,.008,.145,0,.143,.022)
  box(group,material(0xfff6d7),.11,.008,.018,.038,.147,0)
  part(group,new THREE.SphereGeometry(.018,6,4),gold,0,.15,0,false)
  part(group,new THREE.CylinderGeometry(.033,.033,.075,8),gold,.236,.08,0).rotation.z=Math.PI/2
  return group
}
