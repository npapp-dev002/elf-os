import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCandyProjectile, createCar, createChild, createCity, createGoblin, createSnowballProjectile, createWatch, setCityCheer } from './models'
import { createCityLayout } from './world'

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
    expect(instanced.some((mesh) => mesh.count > 400)).toBe(true)
    expect(all.filter((mesh) => mesh.name === 'christmas-wreath')).toHaveLength(layout.buildings.length)
    expect(all.filter((mesh) => mesh.name === 'original-shop-sign')).toHaveLength(12)
    expect(all.filter((mesh) => mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.color.getHex() === 0xe5efec).length).toBeGreaterThan(layout.buildings.length)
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
    expect(meshes(city).filter((mesh) => mesh.name === 'original-shop-sign')).toHaveLength(12)
    expect(meshes(city).filter((mesh) => mesh.name === 'grinch-shop-sign')).toHaveLength(12)
    setCityCheer(city, -100)
    expect(city.userData.cityCheer).toBe(0)
    setCityCheer(city, 100)
    expect(city.userData.cityCheer).toBe(1)
    setCityCheer(city, Number.NaN)
    expect(city.userData.cityCheer).toBe(0)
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
