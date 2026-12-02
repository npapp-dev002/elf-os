export interface Point2 { x: number; z: number }
export interface Point3 extends Point2 { y: number }
export interface Obstacle extends Point2 { width: number; depth: number }
export interface Building extends Obstacle { height: number; color: number; label: string }
export type GoblinKind = 'regular' | 'big' | 'protester'
export type GameDifficulty = 'easy' | 'medium' | 'hard'
export type GraphicsQuality = 'low' | 'medium' | 'high'
export type HudSize = 'compact' | 'standard' | 'large'
export type TouchLayout = 'right-handed' | 'left-handed'
export type TouchSize = 'standard' | 'large'
export type CarCosmetic = 'scarlet' | 'emerald' | 'glacier' | 'gold' | 'aurora'
export interface ArcadePreferences {
  graphics: GraphicsQuality
  hudSize: HudSize
  touchLayout: TouchLayout
  touchSize: TouchSize
  sound: boolean
}
export interface DistrictLayout extends Point2 { id: string; name: string }
export interface DistrictProgress extends DistrictLayout { cleared: number; total: number; cheer: number }
export const GAME_DIFFICULTIES: readonly GameDifficulty[] = ['easy', 'medium', 'hard']
export const DIFFICULTY_SETTINGS: Readonly<Record<GameDifficulty, { label: string; goblinGoal: number }>> = {
  easy: { label: 'Easy', goblinGoal: 8 },
  medium: { label: 'Medium', goblinGoal: 16 },
  hard: { label: 'Hard', goblinGoal: 24 },
}
export interface GoblinSpawn extends Point2 { kind?: GoblinKind }
export interface CityLayout {
  difficulty?: GameDifficulty
  goblinGoal?: number
  districts?: DistrictLayout[]
  size: number
  roadWidth: number
  roadLines: number[]
  buildings: Building[]
  trees: Point2[]
  children: Point2[]
  goblins: GoblinSpawn[]
  playerStart: Point2 & { yaw: number }
}
export type GamePhase = 'intro' | 'playing' | 'paused' | 'won' | 'timeout' | 'gameover'
export type ControlAction = 'accelerate' | 'brake' | 'left' | 'right' | 'handbrake' | 'gift' | 'horn' | 'shoot'
export interface ControlInput {
  throttle: number
  steer: number
  handbrake: boolean
  gift: boolean
  horn: boolean
  shoot?: boolean
}
export interface PlayerState extends Point2 { yaw: number; vx: number; vz: number }
export interface GoblinState extends Point2 {
  id: string
  heading: number
  tagged: boolean
  kind: GoblinKind
  districtId: string
  hp: number
  maxHp: number
  attackCooldown: number
  contactCooldown: number
}
export interface ChildState extends Point2 { id: string; received: boolean; wave: number }
export interface GiftState extends Point3 {
  id: string
  start: Point3
  targetId: string
  elapsed: number
  duration: number
}
export type ProjectileKind = 'candy' | 'snowball'
export interface ProjectileState extends Point3 {
  id: string
  kind: ProjectileKind
  vx: number
  vy: number
  vz: number
  elapsed: number
  duration: number
  ownerId: string
}
export interface Simulation {
  phase: GamePhase
  elapsed: number
  player: PlayerState
  goblins: GoblinState[]
  children: ChildState[]
  gifts: GiftState[]
  projectiles: ProjectileState[]
  carHp: number
  damageCooldown: number
  cooldownShoot: number
  protestersTagged: number
  protesterGoal: number
  shotsFired: number
  cooldownGift: number
  cooldownHorn: number
  watchesLeft: number
  score: number
  delivered: number
  goblinsTagged: number
  goblinGoal: number
  lastMessage: string
  nextGiftId: number
  nextProjectileId: number
}
export type GameEventType = 'gift-thrown' | 'gift-delivered' | 'goblin-tagged' | 'goblin-hit' | 'candy-fired' | 'car-damaged' | 'collision' | 'won' | 'timeout' | 'gameover'
export interface GameEvent extends Point3 { type: GameEventType; message: string; id?: string }
export interface RadarGoblin extends Point2 { id: string; kind: GoblinKind; hp: number; maxHp: number }
export interface RadarChild extends Point2 { id: string }
export interface RadarThreat extends Point2 { id: string; vx: number; vz: number }
export interface RadarSnapshot {
  size: number
  roads: readonly number[]
  goblins: readonly RadarGoblin[]
  children: readonly RadarChild[]
  threats: readonly RadarThreat[]
  districts: readonly DistrictProgress[]
}
export interface AimTarget {
  id: string
  kind: GoblinKind
  hp: number
  maxHp: number
  distance: number
  screenX: number
  screenY: number
  aligned: boolean
}
export interface IncomingThreat { distance: number; angle: number }
export interface GameSnapshot {
  runId: number
  difficulty: GameDifficulty
  goblinGoal: number
  phase: GamePhase
  ready: boolean
  error: string | null
  remainingSeconds: number
  speedKph: number
  delivered: number
  goblinsTagged: number
  giftsRemaining: number
  carHp: number
  maxCarHp: number
  protestersTagged: number
  protesterGoal: number
  shotsFired: number
  score: number
  cityCheer: number
  quality: GraphicsQuality
  cosmetic: CarCosmetic
  soundEnabled: boolean
  soundAvailable: boolean | null
  loadingStage: string
  loadingProgress: number
  gamepadConnected: boolean
  radar: RadarSnapshot
  aim: AimTarget | null
  incoming: IncomingThreat | null
  giftTargetId: string | null
  giftInRange: boolean
  giftTargetDistance: number | null
  playerX: number
  playerZ: number
  playerYaw: number
  message: string
  frames: number
  triangles: number
}
export const RUN_SECONDS = 120
export const GIFT_GOAL = 8
export const GOBLIN_GOAL = 8
export const INITIAL_WATCHES = 24
export const MAX_CAR_HP = 100
export const BIG_GOBLIN_HP = 5
export const PROTESTER_GOAL = 2
export const SNOWBALL_DAMAGE = 15
export const CANDY_FIRE_INTERVAL = 0.28
export const BIG_GOBLIN_FIRE_INTERVAL = 2.2
export const BIG_GOBLIN_RANGE = 30
export const PROJECTILE_LIMIT = 64
