import { MAX_CAR_HP } from './types'
import type { ArcadePreferences, CarCosmetic, GameDifficulty, GameSnapshot } from './types'

export const ARCADE_STORAGE_KEY = 'elfos-arcade-profile-v1'

export type AchievementId = 'first-gift' | 'goblin-hunter' | 'city-savior' | 'medium-master' | 'hard-master' | 'pristine-finish'

export interface AchievementDefinition {
  readonly id: AchievementId
  readonly label: string
  readonly description: string
}

export interface CosmeticDefinition {
  readonly id: CarCosmetic
  readonly label: string
  readonly color: string
  readonly requires: AchievementId | null
}

export interface ArcadeProfile {
  version: 1
  bestScores: Record<GameDifficulty, number>
  completedRuns: number
  achievements: AchievementId[]
  cosmetic: CarCosmetic
  preferences: ArcadePreferences
}

export const ACHIEVEMENTS: readonly AchievementDefinition[] = Object.freeze([
  Object.freeze({ id: 'first-gift', label: 'First gift', description: 'Deliver your first golden watch gift.' }),
  Object.freeze({ id: 'goblin-hunter', label: 'Goblin hunter', description: 'Clear at least eight goblins in one run.' }),
  Object.freeze({ id: 'city-savior', label: 'City savior', description: 'Restore Christmas by winning any difficulty.' }),
  Object.freeze({ id: 'medium-master', label: 'Medium master', description: 'Win the sixteen-goblin Medium challenge.' }),
  Object.freeze({ id: 'hard-master', label: 'Hard master', description: 'Win the twenty-four-goblin Hard challenge.' }),
  Object.freeze({ id: 'pristine-finish', label: 'Pristine finish', description: 'Win with all 100 car HP intact.' }),
])

export const COSMETICS: readonly CosmeticDefinition[] = Object.freeze([
  Object.freeze({ id: 'scarlet', label: 'Scarlet', color: '#e23730', requires: null }),
  Object.freeze({ id: 'emerald', label: 'Emerald', color: '#258565', requires: 'first-gift' }),
  Object.freeze({ id: 'glacier', label: 'Glacier', color: '#a2deee', requires: 'goblin-hunter' }),
  Object.freeze({ id: 'gold', label: 'Gold', color: '#e1ba61', requires: 'city-savior' }),
  Object.freeze({ id: 'aurora', label: 'Aurora', color: '#9872de', requires: 'hard-master' }),
])

const MAX_SCORE = 100_000
const MAX_COMPLETED_RUNS = 100_000
const MAX_PROFILE_LENGTH = 16_384
const MAX_ACHIEVEMENT_INPUT = 64

export function createArcadeProfile(): ArcadeProfile {
  return {
    version: 1,
    bestScores: { easy: 0, medium: 0, hard: 0 },
    completedRuns: 0,
    achievements: [],
    cosmetic: 'scarlet',
    preferences: {
      graphics: 'medium',
      hudSize: 'standard',
      touchLayout: 'right-handed',
      touchSize: 'standard',
      sound: false,
    },
  }
}

/** Only own data properties are accepted; inherited keys and accessors cannot enter the schema. */
function ownValue(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object') return undefined
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    return descriptor && 'value' in descriptor ? descriptor.value : undefined
  } catch {
    return undefined
  }
}

function boundedInteger(value: unknown, maximum: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(maximum, Math.floor(value))) : 0
}

function isDifficulty(value: unknown): value is GameDifficulty {
  return value === 'easy' || value === 'medium' || value === 'hard'
}

function isAchievement(value: unknown): value is AchievementId {
  return typeof value === 'string' && ACHIEVEMENTS.some((achievement) => achievement.id === value)
}

function validatedPreferences(value: unknown, previous: ArcadePreferences): ArcadePreferences {
  const graphics = ownValue(value, 'graphics')
  const hudSize = ownValue(value, 'hudSize')
  const touchLayout = ownValue(value, 'touchLayout')
  const touchSize = ownValue(value, 'touchSize')
  const sound = ownValue(value, 'sound')
  return {
    graphics: graphics === 'low' || graphics === 'medium' || graphics === 'high' ? graphics : previous.graphics,
    hudSize: hudSize === 'compact' || hudSize === 'standard' || hudSize === 'large' ? hudSize : previous.hudSize,
    touchLayout: touchLayout === 'right-handed' || touchLayout === 'left-handed' ? touchLayout : previous.touchLayout,
    touchSize: touchSize === 'standard' || touchSize === 'large' ? touchSize : previous.touchSize,
    sound: typeof sound === 'boolean' ? sound : previous.sound,
  }
}

function validatedProfile(value: unknown): ArcadeProfile {
  const profile = createArcadeProfile()
  if (Array.isArray(value) || ownValue(value, 'version') !== 1) return profile
  const scores = ownValue(value, 'bestScores')
  profile.bestScores = {
    easy: boundedInteger(ownValue(scores, 'easy'), MAX_SCORE),
    medium: boundedInteger(ownValue(scores, 'medium'), MAX_SCORE),
    hard: boundedInteger(ownValue(scores, 'hard'), MAX_SCORE),
  }
  profile.completedRuns = boundedInteger(ownValue(value, 'completedRuns'), MAX_COMPLETED_RUNS)
  const rawAchievements = ownValue(value, 'achievements')
  if (Array.isArray(rawAchievements)) {
    const accepted = new Set<AchievementId>()
    const length = Math.min(boundedInteger(ownValue(rawAchievements, 'length'), MAX_ACHIEVEMENT_INPUT), MAX_ACHIEVEMENT_INPUT)
    for (let index = 0; index < length; index += 1) {
      const id = ownValue(rawAchievements, String(index))
      if (isAchievement(id)) accepted.add(id)
    }
    profile.achievements = ACHIEVEMENTS.filter((achievement) => accepted.has(achievement.id)).map((achievement) => achievement.id)
  }
  const cosmetic = ownValue(value, 'cosmetic')
  const definition = COSMETICS.find((entry) => entry.id === cosmetic)
  if (definition && isCosmeticUnlocked(profile, definition.id)) profile.cosmetic = definition.id
  profile.preferences = validatedPreferences(ownValue(value, 'preferences'), profile.preferences)
  return profile
}

/** Reading is side-effect-free; the hook repairs only this profile's key after mount. */
export function readArcadeProfile(storage?: Pick<Storage, 'getItem'>): ArcadeProfile {
  try {
    const raw = storage?.getItem(ARCADE_STORAGE_KEY)
    if (typeof raw === 'string' && raw.length > 0 && raw.length <= MAX_PROFILE_LENGTH) {
      return validatedProfile(JSON.parse(raw) as unknown)
    }
  } catch {
    // Corrupt data or denied device storage must not block an in-memory arcade run.
  }
  return createArcadeProfile()
}

export function saveArcadeProfile(storage: Pick<Storage, 'setItem'> | undefined, profile: ArcadeProfile): boolean {
  try {
    if (!storage) return false
    storage.setItem(ARCADE_STORAGE_KEY, JSON.stringify(validatedProfile(profile)))
    return true
  } catch {
    return false
  }
}

function reached(value: unknown, minimum: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= minimum
}

function milestones(snapshot: GameSnapshot): AchievementId[] {
  const result: AchievementId[] = []
  if (reached(ownValue(snapshot, 'delivered'), 1)) result.push('first-gift')
  if (reached(ownValue(snapshot, 'goblinsTagged'), 8)) result.push('goblin-hunter')
  return result
}

function addAchievements(profile: ArcadeProfile, earned: AchievementId[]): ArcadeProfile {
  if (earned.every((id) => profile.achievements.includes(id))) return profile
  const achievements = ACHIEVEMENTS
    .filter((achievement) => profile.achievements.includes(achievement.id) || earned.includes(achievement.id))
    .map((achievement) => achievement.id)
  return { ...profile, achievements }
}

export function recordArcadeProgress(profile: ArcadeProfile, snapshot: GameSnapshot): ArcadeProfile {
  if (ownValue(snapshot, 'phase') !== 'playing') return profile
  return addAchievements(profile, milestones(snapshot))
}

/** Call once per terminal runId. Duplicate-run accounting belongs to the consuming UI. */
export function recordArcadeRun(profile: ArcadeProfile, snapshot: GameSnapshot): ArcadeProfile {
  const phase = ownValue(snapshot, 'phase')
  const difficulty = ownValue(snapshot, 'difficulty')
  if ((phase !== 'won' && phase !== 'timeout' && phase !== 'gameover') || !isDifficulty(difficulty)) return profile
  const earned = milestones(snapshot)
  if (phase === 'won') {
    earned.push('city-savior')
    if (difficulty === 'medium') earned.push('medium-master')
    if (difficulty === 'hard') earned.push('hard-master')
    if (ownValue(snapshot, 'carHp') === MAX_CAR_HP) earned.push('pristine-finish')
  }
  const progress = addAchievements(profile, earned)
  const best = Math.max(profile.bestScores[difficulty], boundedInteger(ownValue(snapshot, 'score'), MAX_SCORE))
  const completedRuns = Math.min(MAX_COMPLETED_RUNS, profile.completedRuns + 1)
  if (progress === profile && best === profile.bestScores[difficulty] && completedRuns === profile.completedRuns) return profile
  return {
    ...progress,
    bestScores: best === profile.bestScores[difficulty] ? profile.bestScores : { ...profile.bestScores, [difficulty]: best },
    completedRuns,
  }
}

export function isCosmeticUnlocked(profile: ArcadeProfile, id: unknown): boolean {
  const definition = COSMETICS.find((entry) => entry.id === id)
  return definition !== undefined && (definition.requires === null || profile.achievements.includes(definition.requires))
}

export function selectArcadeCosmetic(profile: ArcadeProfile, id: unknown): ArcadeProfile {
  const definition = COSMETICS.find((entry) => entry.id === id)
  if (!definition || definition.id === profile.cosmetic || !isCosmeticUnlocked(profile, definition.id)) return profile
  return { ...profile, cosmetic: definition.id }
}

export function updateArcadePreferences(profile: ArcadeProfile, partial: Partial<ArcadePreferences>): ArcadeProfile {
  const preferences = validatedPreferences(partial, profile.preferences)
  if (preferences.graphics === profile.preferences.graphics && preferences.hudSize === profile.preferences.hudSize
    && preferences.touchLayout === profile.preferences.touchLayout && preferences.touchSize === profile.preferences.touchSize
    && preferences.sound === profile.preferences.sound) return profile
  return { ...profile, preferences }
}
