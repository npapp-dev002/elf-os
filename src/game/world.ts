import { DIFFICULTY_SETTINGS } from './types'
import type { CityLayout, DistrictLayout, GameDifficulty, GoblinSpawn, Point2 } from './types'

const DISTRICTS: readonly DistrictLayout[] = [
  { id: 'district-0', name: 'Snowline Gate', x: 0, z: -73 },
  { id: 'district-1', name: 'Cocoa Lane', x: 0, z: -44 },
  { id: 'district-2', name: 'Toy Quarter', x: 36, z: -20 },
  { id: 'district-3', name: 'Jingle Square', x: 0, z: 17 },
  { id: 'district-4', name: 'Pine Plaza', x: -15, z: 36 },
  { id: 'district-5', name: 'Lantern Row', x: 72, z: 12 },
  { id: 'district-6', name: 'Glacier Gate', x: -72, z: -22 },
  { id: 'district-7', name: 'Gift Harbor', x: 36, z: 68 },
]

/** Spawn territories remain fixed even while a regular goblin roams away. */
export function districtForPoint(districts: readonly DistrictLayout[] | undefined, point: Point2): string {
  let nearest = 'winter-city'
  let distance = Infinity
  for (const district of districts ?? []) {
    const next = Math.hypot(point.x - district.x, point.z - district.z)
    if (next < distance) { nearest = district.id; distance = next }
  }
  return nearest
}

const EXTRA_GOBLINS: readonly GoblinSpawn[] = [
  { x: -36, z: -52, kind: 'big' }, { x: 36, z: 12, kind: 'big' }, { x: -72, z: 44, kind: 'big' },
  { x: -36, z: 0, kind: 'protester' }, { x: 36, z: -72, kind: 'protester' },
  { x: -72, z: -88 }, { x: 72, z: -84 }, { x: 0, z: 81 },
  { x: 36, z: -52, kind: 'big' }, { x: -36, z: 52, kind: 'big' }, { x: 72, z: 68, kind: 'big' },
  { x: -72, z: 0, kind: 'protester' }, { x: 72, z: 36, kind: 'protester' },
  { x: -36, z: -84 }, { x: 36, z: 81 }, { x: -72, z: 84 },
]

/** Original, deterministic snow-city layout; no maps, models, or personal data are fetched. */
export function createCityLayout(difficulty: GameDifficulty = 'easy'): CityLayout {
  const level = Object.hasOwn(DIFFICULTY_SETTINGS, difficulty) ? difficulty : 'easy'
  const goblinGoal = DIFFICULTY_SETTINGS[level].goblinGoal
  const centers = [-90, -54, -18, 18, 54, 90]
  const colors = [0xb85c55, 0x355f54, 0xd2b67a, 0x54778c, 0x7c6987, 0xc6a48a]
  const buildings = centers.flatMap((x, xi) => centers.map((z, zi) => ({
    x, z, width: 15 + (xi + zi) % 3, depth: 15 + (xi * 2 + zi) % 3,
    height: 4 + (xi * 3 + zi * 5) % 11,
    color: colors[(xi + zi) % colors.length],
    label: ['TOY SHOP', 'COCOA', 'NORTH POLE', 'ELF GARAGE', 'WINTER GOODS', 'GIFT SHOP'][(xi + zi) % 6],
  })))
  return {
    difficulty: level,
    goblinGoal,
    districts: DISTRICTS.map((district) => ({ ...district })),
    size: 210,
    roadWidth: 11,
    roadLines: [-72, -36, 0, 36, 72],
    buildings,
    trees: centers.flatMap((x) => [-101, 101].map((z) => ({ x, z }))).concat(centers.flatMap((z) => [-101, 101].map((x) => ({ x, z })))),
    playerStart: { x: 0, z: -88, yaw: 0 },
    children: [
      { x: 8, z: -82 }, { x: -8, z: -45 }, { x: 8, z: -9 }, { x: -8, z: 27 },
      { x: 8, z: 63 }, { x: 44, z: 8 }, { x: -44, z: -8 }, { x: 80, z: -44 },
      { x: -80, z: 44 }, { x: 44, z: 80 },
    ],
    goblins: ([
      { x: 0, z: -73 }, { x: 0, z: -44, kind: 'big' }, { x: 36, z: -20 }, { x: 0, z: 17, kind: 'protester' },
      { x: -15, z: 36, kind: 'protester' }, { x: 72, z: 12, kind: 'big' }, { x: -72, z: -22 }, { x: 36, z: 68, kind: 'big' },
    ] as GoblinSpawn[]).concat(EXTRA_GOBLINS.slice(0, goblinGoal - 8).map((goblin) => ({ ...goblin }))),
  }
}
