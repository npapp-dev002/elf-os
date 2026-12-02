import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCandyProjectile, createCar, createChild, createCity, createGoblin, createSnowballProjectile, createWatch, setCarCosmetic, setCityCheer, setCityRestoration } from './models'
import type { CarCosmetic, CityLayout } from './types'
import { createCityLayout, districtForPoint } from './world'

const roots: THREE.Object3D[] = []
const drawing = {
  fillRect: vi.fn(), strokeRect: vi.fn(), fillText: vi.fn(),
  fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '',
}

function track<T extends THREE.Object3D>(root: T): T {
  roots.push(root)
  return root
}

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const result: THREE.Mesh[] = []
  root.traverse((object) => { if (object instanceof THREE.Mesh) result.push(object) })
  return result
}

function standard(mesh: THREE.Mesh): THREE.MeshStandardMaterial {
  expect(mesh.material).toBeInstanceOf(THREE.MeshStandardMaterial)
  return mesh.material as THREE.MeshStandardMaterial
}

function neighborhood(city: THREE.Group, id: string): THREE.Group {
  const group = city.children.find(object => object.userData.districtId === id)
  expect(group).toBeInstanceOf(THREE.Group)
  return group as THREE.Group
}

function pairedNeighborhoods(): CityLayout {
  return {
    ...createCityLayout(), size: 80, roadLines: [0], children: [], goblins: [],
    districts: [
      { id: 'west', name: 'West Workshop', x: -24, z: 18 },
      { id: 'east', name: 'East Workshop', x: 24, z: 18 },
    ],
    buildings: [-24, 24].map(x => ({ x, z: 18, width: 15, depth: 15, height: 8, color: 0xb85c55, label: 'TOY SHOP' })),
    trees: [{ x: -24, z: 30 }, { x: 24, z: 30 }],
  }
}

function resourceIds(root: THREE.Object3D): string[] {
  return meshes(root).map(mesh => {
    const surfaces = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const materials = surfaces.map(surface => {
      const textures = Object.values(surface).filter((value): value is THREE.Texture => value instanceof THREE.Texture)
      return `${surface.uuid}:${textures.map(texture => texture.uuid).join(',')}`
    })
    return `${mesh.uuid}:${mesh.geometry.uuid}:${materials.join('|')}`
  })
}

function surfaceUniforms(surface: THREE.Material): (number | string)[] {
  if (surface instanceof THREE.MeshStandardMaterial) return [surface.uuid, surface.color.getHex(), surface.emissive.getHex(), surface.emissiveIntensity, surface.metalness, surface.roughness, surface.opacity]
  if (surface instanceof THREE.MeshBasicMaterial) return [surface.uuid, surface.color.getHex(), surface.opacity]
  return [surface.uuid, surface.opacity]
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => drawing) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  )
})

afterEach(() => {
  const resources = new Set<{ dispose(): void }>()
  roots.splice(0).forEach((root) => meshes(root).forEach((mesh) => {
    resources.add(mesh.geometry)
    if (mesh instanceof THREE.InstancedMesh) resources.add(mesh)
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    materials.forEach((material) => {
      resources.add(material)
      Object.values(material).forEach((value) => { if (value instanceof THREE.Texture) resources.add(value) })
    })
  }))
  resources.forEach((resource) => resource.dispose())
})

describe('original procedural arcade models', () => {
  it('builds a red angular car with a visible elf, four rotating wheels, and two steering pivots', () => {
    const car = createCar()
    track(car.group)
    expect(car.group.name).toBe('elf-red-supercar')
    expect(car.wheels).toHaveLength(4)
    expect(car.frontWheels).toHaveLength(2)
    car.wheels.forEach((wheel) => expect(wheel.parent?.parent).toBe(car.group))
    car.frontWheels.forEach((pivot) => {
      expect(pivot.parent).toBe(car.group)
      expect(pivot.position.z).toBeGreaterThan(0)
      expect(car.wheels.some((wheel) => wheel.parent === pivot)).toBe(true)
    })
    const red = meshes(car.group).filter((mesh) => mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.color.getHex() === 0xe23730)
    expect(red.length).toBeGreaterThan(2)
    expect(car.group.children.some((child) => child instanceof THREE.Group && child.children.length > 10 && child.position.y > 1)).toBe(true)
    const bounds = new THREE.Box3().setFromObject(car.group)
    expect(bounds.max.y).toBeGreaterThan(2.4)
    expect(bounds.max.z).toBeGreaterThan(2.4)
    expect(bounds.min.z).toBeLessThan(-2.3)
  })

  it('uses outward-facing body triangles so the red body is visible, not an inside-out shell', () => {
    const car = createCar()
    track(car.group)
    const body = car.group.children[0] as THREE.Mesh
    const geometry = body.geometry
    geometry.computeBoundingBox()
    const center = geometry.boundingBox!.getCenter(new THREE.Vector3())
    const vertices = geometry.getAttribute('position')
    const indices = geometry.getIndex()!
    expect(indices.count).toBe(36)
    for (let index = 0; index < indices.count; index += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(vertices, indices.getX(index))
      const b = new THREE.Vector3().fromBufferAttribute(vertices, indices.getX(index + 1))
      const c = new THREE.Vector3().fromBufferAttribute(vertices, indices.getX(index + 2))
      const normal = b.clone().sub(a).cross(c.clone().sub(a))
      const faceCenter = a.clone().add(b).add(c).divideScalar(3).sub(center)
      expect(normal.dot(faceCenter), `Body triangle ${index / 3} must point outwards`).toBeGreaterThan(0)
    }
  })

  it('builds a city with instanced streets, illuminated windows, snowy roofs, trees, and original shop signs', () => {
    const layout = createCityLayout()
    const before = structuredClone(layout)
    const city = track(createCity(layout))
    setCityCheer(city, 1)
    expect(layout).toEqual(before)
    expect(city.name).toBe('original-winter-city')
    const all = meshes(city)
    const instanced = all.filter((mesh): mesh is THREE.InstancedMesh => mesh instanceof THREE.InstancedMesh)
    expect(instanced.length).toBeGreaterThanOrEqual(10)
    const windows = instanced.filter(mesh => mesh.name === 'district-windows')
    expect(windows.reduce((total, mesh) => total + mesh.count, 0)).toBeGreaterThan(400)
    expect(all.filter((mesh) => mesh.name === 'christmas-wreath')).toHaveLength(layout.buildings.length)
    expect(all.filter((mesh) => mesh.name === 'original-shop-sign').length).toBeGreaterThanOrEqual(12)
    const roofs = instanced.filter(mesh => mesh.name === 'snow-roofs')
    expect(roofs.reduce((total, mesh) => total + mesh.count, 0)).toBe(layout.buildings.length)
    roofs.forEach(mesh => expect(standard(mesh).color.getHex()).toBe(0xe5efec))
    expect(new Set(all.filter(mesh => mesh.name === 'original-shop-sign').map(mesh => mesh.userData.districtId))).toEqual(new Set(layout.districts!.map(district => district.id)))
    const textures = all.flatMap((mesh) => {
      const material = mesh.material as THREE.MeshBasicMaterial
      return material.map ? [material.map] : []
    })
    expect(textures.length).toBeGreaterThan(0)
    textures.forEach((texture) => {
      expect(texture).toBeInstanceOf(THREE.CanvasTexture)
      expect(texture.image).toBeInstanceOf(HTMLCanvasElement)
      expect((texture.image as HTMLCanvasElement).width).toBe(512)
      expect(texture.colorSpace).toBe(THREE.SRGBColorSpace)
    })
    expect(new Set(textures).size).toBeLessThan(textures.length)
  })

  it.each([0, 1, 4, 9])('creates protected recipient %i with articulated arms, a waiting beacon, and a received watch', (index) => {
    const child = createChild(index)
    track(child.group)
    expect(child.leftArm.parent).toBe(child.group)
    expect(child.rightArm.parent).toBe(child.group)
    expect(child.leftArm).not.toBe(child.rightArm)
    expect(child.group.getObjectByName('gift-beacon')?.visible).toBe(true)
    const gift = child.group.getObjectByName('received-gift')!
    expect(gift.visible).toBe(false)
    expect(gift.getObjectByName('gold-watch-gift')).toBeDefined()
    expect(meshes(child.group).length).toBeGreaterThan(20)
  })

  it.each([0, 1, 7])('creates cartoon goblin %i with independent arm pivots and no recipient marker', (index) => {
    const goblin = createGoblin(index)
    track(goblin.group)
    expect(goblin.group.name).toBe(`mischievous-goblin-${index}`)
    expect(goblin.leftArm.parent).toBe(goblin.group)
    expect(goblin.rightArm.parent).toBe(goblin.group)
    expect(goblin.group.getObjectByName('gift-beacon')).toBeUndefined()
    expect(meshes(goblin.group).length).toBeGreaterThan(20)
  })

  it('builds an actual 3D gold bracelet, green dial, crown, and watch hands without brand artwork', () => {
    const watch = track(createWatch())
    expect(watch.name).toBe('gold-watch-gift')
    expect(meshes(watch)).toHaveLength(7)
    expect(meshes(watch).some((mesh) => mesh.geometry instanceof THREE.TorusGeometry)).toBe(true)
    expect(meshes(watch).some((mesh) => mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.color.getHex() === 0x174e3b)).toBe(true)
    meshes(watch).forEach((mesh) => expect((mesh.material as THREE.MeshStandardMaterial).map).toBeNull())
  })

  it('produces only finite geometry and instance transforms in all factories', () => {
    const models = [track(createCar().group), track(createCity(createCityLayout())), track(createChild(0).group), track(createGoblin(0).group), track(createGoblin(1, 'big').group), track(createGoblin(3, 'protester').group), track(createCandyProjectile()), track(createSnowballProjectile()), track(createWatch())]
    models.forEach((model) => meshes(model).forEach((mesh) => {
      expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(2)
      expect(Array.from(mesh.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true)
      if (mesh instanceof THREE.InstancedMesh) expect(Array.from(mesh.instanceMatrix.array).every(Number.isFinite)).toBe(true)
    }))
  })

  it('mounts two original peppermint barrels in the car’s forward +Z firing direction', () => {
    const car = createCar()
    track(car.group)
    const guns = car.group.getObjectByName('twin-candy-blasters')!
    expect(guns.children).toHaveLength(2)
    expect(guns.children.map((gun) => gun.position.x)).toEqual([-0.65, 0.65])
    guns.children.forEach((gun) => {
      expect(gun.position.y).toBe(1.2)
      expect(gun.position.z).toBe(2.05)
      expect(meshes(gun).length).toBeGreaterThan(5)
    })
  })

  it('makes giants genuinely larger, with a snowball cannon and a visible 3D HP bar', () => {
    const normal = track(createGoblin(0).group)
    const big = track(createGoblin(1, 'big').group)
    expect(big.scale.x).toBe(1.8)
    expect(big.getObjectByName('snowball-cannon')).toBeInstanceOf(THREE.Group)
    expect(big.getObjectByName('goblin-health-fill')).toBeInstanceOf(THREE.Mesh)
    expect(new THREE.Box3().setFromObject(big).max.y).toBeGreaterThan(new THREE.Box3().setFromObject(normal).max.y * 1.5)
    expect(normal.getObjectByName('snowball-cannon')).toBeUndefined()
  })

  it.each([3, 4])('gives protester %i a legible anti-Christmas placard, not a cannon', (index) => {
    const protester = track(createGoblin(index, 'protester').group)
    const placard = protester.getObjectByName('anti-christmas-placard') as THREE.Mesh
    expect(placard).toBeInstanceOf(THREE.Mesh)
    expect(placard.userData.message).toMatch(/NO CHRISTMAS|BAH HUMBUG/)
    expect((placard.material as THREE.MeshBasicMaterial).map).toBeInstanceOf(THREE.CanvasTexture)
    expect(protester.getObjectByName('snowball-cannon')).toBeUndefined()
  })

  it('renders candy and snowballs as distinct original 3D projectile meshes', () => {
    const candy = track(createCandyProjectile())
    const snowball = track(createSnowballProjectile())
    expect(candy.name).toBe('peppermint-round')
    expect(snowball.name).toBe('goblin-snowball')
    expect(meshes(candy)).toHaveLength(3)
    expect(meshes(snowball)).toHaveLength(1)
    expect(new THREE.Box3().setFromObject(snowball).getSize(new THREE.Vector3()).x).toBeGreaterThan(new THREE.Box3().setFromObject(candy).getSize(new THREE.Vector3()).x)
  })

  it('starts anti-Christmas and progressively restores real colors, signs, wreaths, and warm windows', () => {
    const city = track(createCity(createCityLayout()))
    const all = meshes(city)
    const wreaths = all.filter((mesh) => mesh.name === 'christmas-wreath')
    const festiveSigns = all.filter((mesh) => mesh.name === 'original-shop-sign')
    const antiSigns = all.filter((mesh) => mesh.name === 'grinch-shop-sign')
    const surfaces = [...new Set(all.map((mesh) => mesh.material).filter((surface): surface is THREE.MeshStandardMaterial => surface instanceof THREE.MeshStandardMaterial))]
    const coldColors = surfaces.map((surface) => surface.color.getHex())
    const windows = surfaces.find((surface) => surface.emissive.getHex() !== 0)!
    const coldLight = windows.emissiveIntensity
    expect(city.userData.cityCheer).toBe(0)
    expect(wreaths.every((mesh) => !mesh.visible)).toBe(true)
    expect(festiveSigns.every((mesh) => !mesh.visible)).toBe(true)
    expect(antiSigns.every((mesh) => mesh.visible)).toBe(true)
    setCityCheer(city, 1 / 8)
    const firstWreaths = wreaths.filter((mesh) => mesh.visible).length
    expect(firstWreaths).toBeGreaterThan(0)
    expect(firstWreaths).toBeLessThan(wreaths.length)
    expect(surfaces.map((surface) => surface.color.getHex())).not.toEqual(coldColors)
    expect(windows.emissiveIntensity).toBeGreaterThan(coldLight)
    setCityCheer(city, 0.5)
    expect(wreaths.filter((mesh) => mesh.visible).length).toBeGreaterThan(firstWreaths)
    expect(wreaths.filter((mesh) => mesh.visible).length).toBeLessThan(wreaths.length)
    setCityCheer(city, 1)
    expect(wreaths.every((mesh) => mesh.visible)).toBe(true)
    expect(festiveSigns.every((mesh) => mesh.visible)).toBe(true)
    expect(antiSigns.every((mesh) => !mesh.visible)).toBe(true)
    expect(windows.emissiveIntensity).toBe(0.65)
    expect(city.userData.cityCheer).toBe(1)
  })

  it('reuses every geometry, material, and both sets of reachable sign textures during restoration', () => {
    const city = track(createCity(createCityLayout()))
    const ids = () => meshes(city).map((mesh) => `${mesh.uuid}:${mesh.geometry.uuid}:${(mesh.material as THREE.Material).uuid}`)
    const before = ids()
    for (let progress = 0; progress <= 1; progress += 0.05) setCityCheer(city, progress)
    expect(ids()).toEqual(before)
    const festive = meshes(city).filter((mesh) => mesh.name === 'original-shop-sign')
    const anti = meshes(city).filter((mesh) => mesh.name === 'grinch-shop-sign')
    expect(festive.length).toBeGreaterThanOrEqual(12)
    expect(anti).toHaveLength(festive.length)
    setCityCheer(city, -100)
    expect(city.userData.cityCheer).toBe(0)
    setCityCheer(city, 100)
    expect(city.userData.cityCheer).toBe(1)
    setCityCheer(city, Number.NaN)
    expect(city.userData.cityCheer).toBe(0)
  })

  it('assigns buildings, roofs, windows and tree details to the same fixed nearest districts as the world', () => {
    const layout = createCityLayout()
    const city = track(createCity(layout))
    const groups = city.children.filter(object => object.userData.districtId !== undefined)
    expect(groups).toHaveLength(layout.districts!.length)
    groups.forEach(group => group.traverse(object => expect(object.userData.districtId).toBe(group.userData.districtId)))
    const walls = meshes(city).filter(mesh => mesh.name === 'district-building')
    expect(walls).toHaveLength(layout.buildings.length)
    walls.forEach(wall => {
      const building = layout.buildings[wall.userData.buildingIndex as number]
      expect(wall.userData.districtId).toBe(districtForPoint(layout.districts, building))
      expect(wall.parent).toBe(neighborhood(city, wall.userData.districtId as string))
    })
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    meshes(city).filter(mesh => mesh.name === 'snow-roofs').forEach(mesh => {
      const roofs = mesh as THREE.InstancedMesh
      for (let index = 0; index < roofs.count; index += 1) {
        roofs.getMatrixAt(index, matrix)
        position.setFromMatrixPosition(matrix)
        expect(mesh.userData.districtId).toBe(districtForPoint(layout.districts, { x: position.x, z: position.z }))
      }
    })
    expect(meshes(city).filter(mesh => mesh.name === 'district-windows')).toHaveLength(layout.districts!.length)
  })

  it('restores only the liberated neighborhood, with independent colors, snow roofs, warm windows and signs', () => {
    const city = track(createCity(pairedNeighborhoods()))
    const west = neighborhood(city, 'west')
    const east = neighborhood(city, 'east')
    const westWall = meshes(west).find(mesh => mesh.name === 'district-building')!
    const eastWall = meshes(east).find(mesh => mesh.name === 'district-building')!
    const westWindow = meshes(west).find(mesh => mesh.name === 'district-windows')!
    const eastWindow = meshes(east).find(mesh => mesh.name === 'district-windows')!
    const eastCold = standard(eastWall).color.clone()
    const westMaterials = new Set(meshes(west).map(mesh => mesh.material))
    expect(meshes(east).every(mesh => !westMaterials.has(mesh.material))).toBe(true)
    expect(standard(westWall).color.equals(eastCold)).toBe(true)
    expect(standard(westWindow).emissiveIntensity).toBe(0)
    expect(standard(eastWindow).emissiveIntensity).toBe(0)

    const facts = city.userData.districtRestoration as Record<string, number>
    setCityRestoration(city, 0.5, [{ id: 'west', cheer: 1 }, { id: 'east', cheer: 0 }])
    expect(city.userData.cityCheer).toBe(0.5)
    expect(city.userData.districtRestoration).toBe(facts)
    expect({ ...facts }).toEqual({ west: 1, east: 0 })
    expect(west.userData.cheer).toBe(1)
    expect(east.userData.cheer).toBe(0)
    expect(standard(westWall).color.getHex()).toBe(0xb85c55)
    expect(standard(eastWall).color.equals(eastCold)).toBe(true)
    expect(standard(westWindow).emissiveIntensity).toBe(0.65)
    expect(standard(eastWindow).emissiveIntensity).toBe(0)
    expect(standard(meshes(west).find(mesh => mesh.name === 'snow-roofs')!).color.getHex()).toBe(0xe5efec)
    expect(standard(meshes(east).find(mesh => mesh.name === 'snow-roofs')!).color.getHex()).not.toBe(0xe5efec)
    expect(west.getObjectByName('christmas-wreath')!.visible).toBe(true)
    expect(east.getObjectByName('christmas-wreath')!.visible).toBe(false)
    expect(west.getObjectByName('original-shop-sign')!.visible).toBe(true)
    expect(west.getObjectByName('grinch-shop-sign')!.visible).toBe(false)
    expect(east.getObjectByName('original-shop-sign')!.visible).toBe(false)
    expect(east.getObjectByName('grinch-shop-sign')!.visible).toBe(true)

    // Overall cheer must never bleach a still-occupied district, or dim a freed one.
    setCityRestoration(city, 0.05, [{ id: 'west', cheer: 1 }, { id: 'east', cheer: 0.5 }])
    expect(standard(westWall).color.getHex()).toBe(0xb85c55)
    expect(standard(eastWall).color.equals(eastCold.clone().lerp(new THREE.Color(0xb85c55), 0.5))).toBe(true)
    expect(standard(eastWindow).emissiveIntensity).toBe(0.325)
    expect(city.userData.cityCheer).toBe(0.05)
    expect(facts.east).toBe(0.5)
  })

  it('unlocks instanced red/green/gold roof lights and actual ribboned presents only at full district liberation', () => {
    const city = track(createCity(pairedNeighborhoods()))
    const west = neighborhood(city, 'west').getObjectByName('district-rooftop-decorations')!
    const east = neighborhood(city, 'east').getObjectByName('district-rooftop-decorations')!
    expect(west.visible).toBe(false)
    expect(east.visible).toBe(false)
    expect(meshes(west).every(mesh => !mesh.visible)).toBe(true)
    setCityRestoration(city, 0.8, [{ id: 'west', cheer: 1 }, { id: 'east', cheer: 0.999 }])
    expect(west.visible).toBe(true)
    expect(east.visible).toBe(false)
    expect(meshes(east).every(mesh => !mesh.visible)).toBe(true)
    for (const color of ['red', 'green', 'gold']) {
      const bulbs = west.getObjectByName(`christmas-rooftop-bulbs-${color}`) as THREE.InstancedMesh
      expect(bulbs).toBeInstanceOf(THREE.InstancedMesh)
      expect(bulbs.visible).toBe(true)
      expect(bulbs.count).toBeGreaterThan(0)
      expect(standard(bulbs).emissiveIntensity).toBe(1.2)
      expect(bulbs.geometry).toBe((east.getObjectByName(bulbs.name) as THREE.Mesh).geometry)
    }
    const presents = meshes(west).filter(mesh => mesh.name === 'christmas-rooftop-presents') as THREE.InstancedMesh[]
    expect(presents.reduce((total, mesh) => total + mesh.count, 0)).toBe(2)
    expect(west.getObjectByName('christmas-present-ribbons')).toBeInstanceOf(THREE.InstancedMesh)
    const lights: THREE.Object3D[] = []
    city.traverse(object => { if (object instanceof THREE.Light) lights.push(object) })
    expect(lights).toHaveLength(0)
    setCityRestoration(city, 1, [{ id: 'west', cheer: 1 }, { id: 'east', cheer: 1 }])
    expect(east.visible).toBe(true)
  })

  it('retains uniform compatibility and clamps district facts without inventing unknown neighborhoods', () => {
    const city = track(createCity(pairedNeighborhoods()))
    const facts = city.userData.districtRestoration as Record<string, number>
    setCityRestoration(city, 1, [{ id: 'west', cheer: 1 }, { id: 'east', cheer: 1 }])
    for (const progress of [0, 0.125, 0.5, 1]) {
      setCityCheer(city, progress)
      expect(city.userData.cityCheer).toBe(progress)
      expect({ ...facts }).toEqual({ west: progress, east: progress })
      expect(standard(meshes(neighborhood(city, 'west')).find(mesh => mesh.name === 'district-building')!).color.equals(standard(meshes(neighborhood(city, 'east')).find(mesh => mesh.name === 'district-building')!).color)).toBe(true)
    }
    setCityRestoration(city, 50, [{ id: 'west', cheer: -5 }, { id: 'east', cheer: 20 }, { id: 'unknown', cheer: 1 }])
    expect(city.userData.cityCheer).toBe(1)
    expect({ ...facts }).toEqual({ west: 0, east: 1 })
    setCityRestoration(city, Number.NaN, [{ id: 'west', cheer: Number.POSITIVE_INFINITY }])
    expect(city.userData.cityCheer).toBe(0)
    expect({ ...facts }).toEqual({ west: 0, east: 0 })

    const legacyLayout = pairedNeighborhoods()
    delete legacyLayout.districts
    const legacy = track(createCity(legacyLayout))
    setCityRestoration(legacy, 0.5, [])
    expect({ ...legacy.userData.districtRestoration }).toEqual({ 'winter-city': 0.5 })
  })

  it('keeps both district sign variants, cached matrices and every GPU resource reachable across repeated changes', () => {
    const city = track(createCity(pairedNeighborhoods()))
    const before = resourceIds(city)
    const matrices = meshes(city).filter((mesh): mesh is THREE.InstancedMesh => mesh instanceof THREE.InstancedMesh).map(mesh => mesh.instanceMatrix)
    const canvasCalls = drawing.fillText.mock.calls.length
    const facts = city.userData.districtRestoration
    for (let frame = 0; frame < 90; frame += 1) {
      setCityRestoration(city, frame / 89, [{ id: 'west', cheer: frame % 2 }, { id: 'east', cheer: frame / 89 }])
      setCityCheer(city, frame / 89)
    }
    expect(resourceIds(city)).toEqual(before)
    expect(meshes(city).filter((mesh): mesh is THREE.InstancedMesh => mesh instanceof THREE.InstancedMesh).map(mesh => mesh.instanceMatrix)).toEqual(matrices)
    expect(drawing.fillText.mock.calls.length).toBe(canvasCalls)
    expect(city.userData.districtRestoration).toBe(facts)
    for (const id of ['west', 'east']) {
      const group = neighborhood(city, id)
      const festive = group.getObjectByName('original-shop-sign') as THREE.Mesh
      const anti = group.getObjectByName('grinch-shop-sign') as THREE.Mesh
      expect(festive).toBeInstanceOf(THREE.Mesh)
      expect(anti).toBeInstanceOf(THREE.Mesh)
      expect(festive.geometry).toBe(anti.geometry)
      expect((festive.material as THREE.MeshBasicMaterial).map).toBeInstanceOf(THREE.CanvasTexture)
      expect((anti.material as THREE.MeshBasicMaterial).map).toBeInstanceOf(THREE.CanvasTexture)
      expect((festive.material as THREE.MeshBasicMaterial).map).not.toBe((anti.material as THREE.MeshBasicMaterial).map)
    }
    const westFestive = neighborhood(city, 'west').getObjectByName('original-shop-sign') as THREE.Mesh
    const eastFestive = neighborhood(city, 'east').getObjectByName('original-shop-sign') as THREE.Mesh
    expect(westFestive.material).not.toBe(eastFestive.material)
    expect((westFestive.material as THREE.MeshBasicMaterial).map).toBe((eastFestive.material as THREE.MeshBasicMaterial).map)
  })

  it('applies five cached body-only cosmetic finishes, with original scarlet as the default', () => {
    const car = createCar()
    track(car.group)
    const paints = car.group.userData.paintMaterials as THREE.MeshStandardMaterial[]
    expect(paints.map(paint => paint.name)).toEqual(['car-body-paint', 'car-accent-paint'])
    expect(car.group.userData.cosmetic).toBe('scarlet')
    expect(paints.every(paint => paint.color.getHex() === 0xe23730)).toBe(true)
    const allMaterials = new Set(meshes(car.group).flatMap(mesh => Array.isArray(mesh.material) ? mesh.material : [mesh.material]))
    paints.forEach(paint => expect(allMaterials.has(paint)).toBe(true))
    const nonPaints = [...allMaterials].filter(surface => !paints.includes(surface as THREE.MeshStandardMaterial))
    const otherUniforms = () => nonPaints.map(surfaceUniforms)
    const originalOtherUniforms = otherUniforms()
    const before = resourceIds(car.group)
    const elf = car.group.getObjectByName('elf-driver')!
    const elfColors = meshes(elf).map(mesh => standard(mesh).color.getHex())
    const protectedModels = [track(createChild(2).group), track(createWatch()), track(createGoblin(1, 'big').group)]
    const originalProtected = protectedModels.map(resourceIds)
    const protectedUniforms = () => protectedModels.map(model => meshes(model).flatMap(mesh => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(surfaceUniforms)))
    const originalProtectedUniforms = protectedUniforms()
    const finishes: readonly CarCosmetic[] = ['scarlet', 'emerald', 'glacier', 'gold', 'aurora']
    const colors = new Set<number>()
    for (const finish of finishes) {
      setCarCosmetic(car.group, finish)
      expect(car.group.userData.cosmetic).toBe(finish)
      colors.add(paints[0].color.getHex())
      expect(resourceIds(car.group)).toEqual(before)
      expect(otherUniforms()).toEqual(originalOtherUniforms)
      expect(meshes(elf).map(mesh => standard(mesh).color.getHex())).toEqual(elfColors)
      expect(protectedModels.map(resourceIds)).toEqual(originalProtected)
      expect(protectedUniforms()).toEqual(originalProtectedUniforms)
    }
    expect(colors.size).toBe(finishes.length)
    expect(paints[0].color.getHex()).not.toBe(paints[1].color.getHex())
    setCarCosmetic(car.group, 'scarlet')
    expect(paints.every(paint => paint.color.getHex() === 0xe23730 && paint.metalness === 0.28 && paint.roughness === 0.3)).toBe(true)
    expect(car.wheels).toHaveLength(4)
    expect(car.frontWheels).toHaveLength(2)
    expect(car.group.getObjectByName('twin-candy-blasters')!.children).toHaveLength(2)
  })

  it('does not fetch remote assets or access workshop persistence', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const read = vi.spyOn(Storage.prototype, 'getItem')
    const write = vi.spyOn(Storage.prototype, 'setItem')
    track(createCar().group)
    track(createCity(createCityLayout()))
    track(createChild(0).group)
    track(createGoblin(0).group)
    track(createWatch())
    expect(fetch).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
