export interface Point2 { x: number; z: number }
export interface Point3 extends Point2 { y: number }
export interface Obstacle extends Point2 { width: number; depth: number }
export interface Building extends Obstacle { height: number; color: number; label: string }
export type GoblinKind = 'regular' | 'big' | 'protester'
export type GameDifficulty = 'easy' | 'medium' | 'hard'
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
export interface GameSnapshot {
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
