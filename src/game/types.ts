export interface Point2 { x: number; z: number }
export interface Point3 extends Point2 { y: number }
export interface Obstacle extends Point2 { width: number; depth: number }
export interface Building extends Obstacle { height: number; color: number; label: string }
export interface CityLayout {
  size: number
  roadWidth: number
  roadLines: number[]
  buildings: Building[]
  trees: Point2[]
  children: Point2[]
  goblins: Point2[]
  playerStart: Point2 & { yaw: number }
}
export type GamePhase = 'intro' | 'playing' | 'paused' | 'won' | 'timeout'
export type ControlAction = 'accelerate' | 'brake' | 'left' | 'right' | 'handbrake' | 'gift' | 'horn'
export interface ControlInput {
  throttle: number
  steer: number
  handbrake: boolean
  gift: boolean
  horn: boolean
}
export interface PlayerState extends Point2 { yaw: number; vx: number; vz: number }
export interface GoblinState extends Point2 { id: string; heading: number; tagged: boolean }
export interface ChildState extends Point2 { id: string; received: boolean; wave: number }
export interface GiftState extends Point3 {
  id: string
  start: Point3
  targetId: string
  elapsed: number
  duration: number
}
export interface Simulation {
  phase: GamePhase
  elapsed: number
  player: PlayerState
  goblins: GoblinState[]
  children: ChildState[]
  gifts: GiftState[]
  cooldownGift: number
  cooldownHorn: number
  watchesLeft: number
  score: number
  delivered: number
  goblinsTagged: number
  lastMessage: string
  nextGiftId: number
}
export type GameEventType = 'gift-thrown' | 'gift-delivered' | 'goblin-tagged' | 'collision' | 'won' | 'timeout'
export interface GameEvent extends Point3 { type: GameEventType; message: string; id?: string }
export interface GameSnapshot {
  phase: GamePhase
  ready: boolean
  error: string | null
  remainingSeconds: number
  speedKph: number
  delivered: number
  goblinsTagged: number
  giftsRemaining: number
  score: number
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
export const GOBLIN_GOAL = 6
export const INITIAL_WATCHES = 24
