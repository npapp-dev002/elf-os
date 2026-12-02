import * as THREE from 'three'
import type { CityLayout, GoblinKind, Point2 } from './types'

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

/** An original angular roadster; no downloaded vehicle or brand logo. Forward is +Z. */
export function createCar(): CarModel {
  const group = new THREE.Group()
  group.name = 'elf-red-supercar'
  const red = material(0xe23730, 0.28, 0.3)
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
  part(group, body, red, 0, 0, 0)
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
    box(group, red, 0.15, 0.3, 1.65, x, 1.04, -0.15)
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
  for (const [index, x] of [-0.65, 0.65].entries()) {
    const gun = new THREE.Group()
    gun.name = `candy-gun-${index}`
    gun.position.set(x, 1.2, 2.05)
    blasters.add(gun)
    box(gun, gold, 0.42, 0.12, 0.7, 0, -0.15, -0.12)
    const barrel = part(gun, new THREE.CylinderGeometry(0.15, 0.17, 1, 12), candyWhite, 0, 0, 0)
    barrel.rotation.x = Math.PI / 2
    for (let stripe = 0; stripe < 5; stripe += 1) {
      const band = part(gun, new THREE.CylinderGeometry(0.172, 0.172, 0.055, 12), red, 0, 0, -0.4 + stripe * 0.19)
      band.rotation.x = Math.PI / 2
    }
    part(gun, new THREE.TorusGeometry(0.15, 0.035, 5, 14), gold, 0, 0, 0.5)
  }
  return { group, wheels, frontWheels }
}

interface Instance { x: number; y: number; z: number; ry?: number; sx?: number; sy?: number; sz?: number }

function instances(parent: THREE.Group, geometry: THREE.BufferGeometry, surface: THREE.Material, positions: Instance[], cast = false): void {
  if (!positions.length) return
  const mesh = new THREE.InstancedMesh(geometry, surface, positions.length)
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  positions.forEach((p, index) => {
    quaternion.setFromEuler(new THREE.Euler(0, p.ry ?? 0, 0))
    matrix.compose(new THREE.Vector3(p.x,p.y,p.z), quaternion, new THREE.Vector3(p.sx ?? 1,p.sy ?? 1,p.sz ?? 1))
    mesh.setMatrixAt(index, matrix)
  })
  mesh.castShadow = cast
  mesh.receiveShadow = true
  mesh.instanceMatrix.needsUpdate = true
  parent.add(mesh)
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

interface CityMood {
  palette: Array<{ surface: THREE.MeshStandardMaterial; cold: THREE.Color; festive: THREE.Color; glow: number; emissive: THREE.Color }>
  decorations: Array<{ object: THREE.Object3D; unlockAt: number; anti?: THREE.Object3D }>
}

/** Changes existing 3D resources only; defeats, not a timer, drive this value. */
export function setCityCheer(city: THREE.Group, progress: number): void {
  const mood = city.userData.mood as CityMood | undefined
  if (!mood) return
  const cheer = Number.isFinite(progress) ? THREE.MathUtils.clamp(progress, 0, 1) : 0
  city.userData.cityCheer = cheer
  for (const entry of mood.palette) {
    entry.surface.color.lerpColors(entry.cold, entry.festive, cheer)
    if (entry.glow > 0) {
      entry.surface.emissive.copy(entry.emissive).multiplyScalar(0.1 + cheer * 0.9)
      entry.surface.emissiveIntensity = entry.glow * (0.06 + cheer * 0.94)
    }
  }
  for (const entry of mood.decorations) {
    const restored = cheer + 1e-8 >= entry.unlockAt
    entry.object.visible = restored
    if (entry.anti) entry.anti.visible = !restored
  }
}

/** Instanced street details and windows keep the original city manageable on phones. */
export function createCity(layout: CityLayout): THREE.Group {
  const root = new THREE.Group()
  root.name = 'original-winter-city'
  const mood: CityMood = { palette: [], decorations: [] }
  root.userData.mood = mood
  const decorate = (object: THREE.Object3D, index: number, anti?: THREE.Object3D) => {
    const unlockAt = (index % 8 + 1) / 8
    object.userData.cityUnlockAt = unlockAt
    mood.decorations.push({ object, unlockAt, anti })
  }
  const snow = material(0xe5efec)
  const road = material(0x465761)
  const curb = material(0xb9cfcb)
  const metal = material(0x394d58, 0.35, 0.6)
  const pine = material(0x2b6047)
  const gold = material(0xd9b56b, 0.35, 0.5)
  const glow = new THREE.MeshStandardMaterial({ color: 0xffe3a7, emissive: 0xffbd64, emissiveIntensity: 0.65 })
  const unitBox = new THREE.BoxGeometry(1,1,1)
  const floor = part(root, new THREE.PlaneGeometry(layout.size + 30, layout.size + 30), snow, 0, -0.1, 0, false)
  floor.rotation.x = -Math.PI / 2
  const laneMarks: Instance[] = []
  const curbs: Instance[] = []
  const lamps: Instance[] = []
  for (const line of layout.roadLines) {
    const vertical = part(root, unitBox, road, line, -0.065, 0, false)
    vertical.scale.set(layout.roadWidth,0.05,layout.size)
    const horizontal = part(root, unitBox, road, 0, -0.035, line, false)
    horizontal.scale.set(layout.size,0.05,layout.roadWidth)
    for (const offset of [-1,1]) {
      curbs.push({ x:line+offset*(layout.roadWidth/2+.22),y:.03,z:0,sx:.3,sy:.2,sz:layout.size })
      curbs.push({ x:0,y:.03,z:line+offset*(layout.roadWidth/2+.22),sx:layout.size,sy:.2,sz:.3 })
    }
    for (let coordinate = -96; coordinate <= 96; coordinate += 8) {
      if (layout.roadLines.some((cross) => Math.abs(coordinate-cross)<7)) continue
      laneMarks.push({x:line,y:0,z:coordinate,sx:.12,sy:.014,sz:2})
      laneMarks.push({x:coordinate,y:.015,z:line,sx:2,sy:.014,sz:.12})
    }
    for (let z = -94; z <= 94; z += 24) lamps.push({x:line+7,y:0,z})
  }
  instances(root,unitBox,curb,curbs)
  instances(root,unitBox,material(0xf3e9ce),laneMarks)
  instances(root,new THREE.CylinderGeometry(.085,.12,5.2,8),metal,lamps.map(p=>({...p,y:2.6})))
  instances(root,unitBox,glow,lamps.map(p=>({...p,y:5.1,sx:.65,sy:.22,sz:.45})))
  instances(root,unitBox,metal,lamps.map(p=>({...p,y:4.95,sx:.9,sy:.08,sz:.08})))

  const windows: Instance[] = []
  const signs = new Map<string,THREE.CanvasTexture>()
  const antiSigns = new Map<string,THREE.CanvasTexture>()
  const walls = new Map<number,THREE.MeshStandardMaterial>()
  const dark = material(0x244939)
  layout.buildings.forEach((b,index) => {
    if (!walls.has(b.color)) walls.set(b.color,material(b.color))
    const wall = part(root,unitBox,walls.get(b.color)!,b.x,b.height/2,b.z)
    wall.scale.set(b.width,b.height,b.depth)
    const base = part(root,unitBox,curb,b.x,.1,b.z)
    base.scale.set(b.width+.45,.2,b.depth+.45)
    const roof = part(root,unitBox,snow,b.x,b.height+.15,b.z)
    roof.scale.set(b.width+.8,.3,b.depth+.8)
    if (index%4===0) {
      const gable = part(root,new THREE.ConeGeometry(b.width*.69,2.5,4),snow,b.x,b.height+1.3,b.z)
      gable.rotation.y = Math.PI/4
    }
    const door = part(root,unitBox,dark,b.x,1.3,b.z+b.depth/2+.07)
    door.scale.set(2,2.6,.13)
    for (let y = 2.2; y < b.height-.7; y += 2.6) {
      for (let x = -b.width/2+2; x < b.width/2-1; x += 2.8) {
        if (y<3 && Math.abs(x)<1.6) continue
        windows.push({x:b.x+x,y,z:b.z+b.depth/2+.05})
        windows.push({x:b.x-x,y,z:b.z-b.depth/2-.05,ry:Math.PI})
      }
      for (let z = -b.depth/2+2; z < b.depth/2-1; z += 2.8) {
        windows.push({x:b.x+b.width/2+.05,y,z:b.z+z,ry:Math.PI/2})
        windows.push({x:b.x-b.width/2-.05,y,z:b.z-z,ry:-Math.PI/2})
      }
    }
    const wreath = part(root,new THREE.TorusGeometry(.47,.11,6,16),pine,b.x,3.1,b.z+b.depth/2+.15,false)
    wreath.name='christmas-wreath'
    decorate(wreath, index)
    decorate(part(root,new THREE.SphereGeometry(.15,8,6),gold,b.x,2.7,b.z+b.depth/2+.2,false), index)
    if (index%3===0) {
      if (!signs.has(b.label)) signs.set(b.label,signTexture(b.label))
      const festiveSurface = new THREE.MeshBasicMaterial({map:signs.get(b.label)})
      const sign = part(root,new THREE.PlaneGeometry(Math.min(b.width-2,9),1.1),festiveSurface,b.x,Math.min(b.height-.8,4.7),b.z+b.depth/2+.12,false)
      sign.name='original-shop-sign'
      const antiLabel = ['NO CHRISTMAS', 'GOBLIN HQ', 'BAH HUMBUG', 'NO GIFTS', 'GRAY GOODS', 'SULK CAFE'][index % 6]
      if (!antiSigns.has(antiLabel)) antiSigns.set(antiLabel, signTexture(antiLabel, true))
      const grinchSurface = new THREE.MeshBasicMaterial({ map: antiSigns.get(antiLabel) })
      const anti = part(root, sign.geometry, grinchSurface, b.x, sign.position.y, sign.position.z, false)
      anti.name = 'grinch-shop-sign'
      decorate(sign, index, anti)
      for (const side of [-1, 1]) {
        const warmSide = part(root, sign.geometry, festiveSurface, b.x + side * (b.width / 2 + 0.12), sign.position.y, b.z, false)
        warmSide.rotation.y = side * Math.PI / 2
        warmSide.name = 'festive-side-sign'
        const coldSide = part(root, sign.geometry, grinchSurface, warmSide.position.x, sign.position.y, b.z, false)
        coldSide.rotation.y = warmSide.rotation.y
        coldSide.name = 'grinch-side-sign'
        decorate(warmSide, index, coldSide)
      }
    }
  })
  instances(root,new THREE.BoxGeometry(1.2,1.4,.055),glow,windows)

  const treePoints: Point2[] = [...layout.trees]
  for (const x of layout.roadLines) for (const z of layout.roadLines) {
    const point={x:x+8.8,z:z+8.8}
    if (!layout.children.some(child=>Math.hypot(child.x-point.x,child.z-point.z)<5)) treePoints.push(point)
  }
  instances(root,new THREE.CylinderGeometry(.2,.26,1.5,7),material(0x79533b),treePoints.map(p=>({...p,y:.75})))
  instances(root,new THREE.ConeGeometry(1.65,3.2,9),pine,treePoints.map(p=>({...p,y:2.55})),true)
  instances(root,new THREE.ConeGeometry(1.18,2.5,9),pine,treePoints.map(p=>({...p,y:4.05})),true)
  instances(root,new THREE.ConeGeometry(.72,1.9,9),pine,treePoints.map(p=>({...p,y:5.35})),true)
  instances(root,new THREE.ConeGeometry(1.15,.55,9),snow,treePoints.map(p=>({...p,y:3.8})))
  instances(root,new THREE.ConeGeometry(.69,.45,9),snow,treePoints.map(p=>({...p,y:5.5})))
  for (let stage = 0; stage < 8; stage += 1) {
    const stars = new THREE.Group()
    stars.name = `christmas-stars-${stage}`
    root.add(stars)
    instances(stars,new THREE.OctahedronGeometry(.2),glow,treePoints.filter((_, index) => index % 8 === stage).map(p=>({...p,y:6.35})))
    decorate(stars, stage)
  }
  const surfaces = new Set<THREE.MeshStandardMaterial>()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const entries = Array.isArray(object.material) ? object.material : [object.material]
    entries.forEach((surface) => { if (surface instanceof THREE.MeshStandardMaterial) surfaces.add(surface) })
  })
  const cold = new THREE.Color(0x52634f)
  surfaces.forEach((surface) => mood.palette.push({
    surface, festive: surface.color.clone(), cold: surface.color.clone().lerp(cold, 0.78),
    glow: surface.emissiveIntensity, emissive: surface.emissive.clone(),
  }))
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
