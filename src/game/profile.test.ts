import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useArcadeProfile } from '../hooks/useArcadeProfile'
import {
  ACHIEVEMENTS, ARCADE_STORAGE_KEY, COSMETICS, createArcadeProfile, isCosmeticUnlocked,
  readArcadeProfile, recordArcadeProgress, recordArcadeRun, saveArcadeProfile,
  selectArcadeCosmetic, updateArcadePreferences,
} from './profile'
import type { ArcadeProfile } from './profile'
import type { ArcadePreferences, GameSnapshot } from './types'

const FOREIGN_KEY = 'elfos-workspace-v1'
const FOREIGN_DATA = '{"version":1,"batches":[{"name":"Keep my workshop"}]}'

class ProfileStorage implements Storage {
  readonly values = new Map<string, string>([[FOREIGN_KEY, FOREIGN_DATA], ['unrelated-data', 'keep-me']])
  get length() { return this.values.size }
  getItem = vi.fn((key: string) => this.values.get(key) ?? null)
  setItem = vi.fn((key: string, value: string) => { this.values.set(key, value) })
  key = (index: number) => [...this.values.keys()][index] ?? null
  removeItem = vi.fn(() => { throw new Error('Profile code must not remove storage keys') })
  clear = vi.fn(() => { throw new Error('Profile code must never clear device storage') })
}

function snapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    runId: 1, difficulty: 'easy', goblinGoal: 8, phase: 'playing', ready: true, error: null,
    remainingSeconds: 120, speedKph: 0, delivered: 0, goblinsTagged: 0, giftsRemaining: 24,
    carHp: 100, maxCarHp: 100, protestersTagged: 0, protesterGoal: 2, shotsFired: 0, score: 0,
    cityCheer: 0, quality: 'medium', cosmetic: 'scarlet', soundEnabled: false, soundAvailable: null,
    loadingStage: 'Ready', loadingProgress: 1, gamepadConnected: false,
    radar: { size: 210, roads: [], goblins: [], children: [], threats: [], districts: [] },
    aim: null, incoming: null, giftTargetId: null, giftInRange: false, giftTargetDistance: null,
    playerX: 0, playerZ: -88, playerYaw: 0, message: 'Ready', frames: 0, triangles: 0,
    ...overrides,
  }
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

let storage: ProfileStorage

beforeEach(() => {
  storage = new ProfileStorage()
  vi.spyOn(window, 'localStorage', 'get').mockReturnValue(storage)
})

afterEach(() => {
  expect(storage.values.get(FOREIGN_KEY)).toBe(FOREIGN_DATA)
  expect(storage.values.get('unrelated-data')).toBe('keep-me')
  expect(storage.removeItem).not.toHaveBeenCalled()
  expect(storage.clear).not.toHaveBeenCalled()
  expect(storage.getItem.mock.calls.every(([key]) => key === ARCADE_STORAGE_KEY)).toBe(true)
  expect(storage.setItem.mock.calls.every(([key]) => key === ARCADE_STORAGE_KEY)).toBe(true)
  vi.restoreAllMocks()
})

describe('local arcade profile and unlock catalogues', () => {
  it('creates independent, conservative defaults with no earned cosmetics or sound', () => {
    const profile = createArcadeProfile()
    expect(profile).toEqual({
      version: 1, bestScores: { easy: 0, medium: 0, hard: 0 }, completedRuns: 0,
      achievements: [], cosmetic: 'scarlet',
      preferences: { graphics: 'medium', hudSize: 'standard', touchLayout: 'right-handed', touchSize: 'standard', sound: false },
    })
    const other = createArcadeProfile()
    expect(other.bestScores).not.toBe(profile.bestScores)
    expect(other.preferences).not.toBe(profile.preferences)
    expect(other.achievements).not.toBe(profile.achievements)
    expect(isCosmeticUnlocked(profile, 'scarlet')).toBe(true)
    expect(COSMETICS.filter((cosmetic) => isCosmeticUnlocked(profile, cosmetic.id)).map((cosmetic) => cosmetic.id)).toEqual(['scarlet'])
  })

  it('exports the agreed read-only catalogue shapes with CSS hex colors and known achievement requirements', () => {
    expect(ACHIEVEMENTS.map((entry) => entry.id)).toEqual(['first-gift', 'goblin-hunter', 'city-savior', 'medium-master', 'hard-master', 'pristine-finish'])
    expect(COSMETICS.map((entry) => [entry.id, entry.requires])).toEqual([
      ['scarlet', null], ['emerald', 'first-gift'], ['glacier', 'goblin-hunter'], ['gold', 'city-savior'], ['aurora', 'hard-master'],
    ])
    expect(COSMETICS[0].color).toBe('#e23730')
    expect(ACHIEVEMENTS.every((entry) => Object.keys(entry).sort().join(',') === 'description,id,label')).toBe(true)
    expect(COSMETICS.every((entry) => /^#[0-9a-f]{6}$/i.test(entry.color))).toBe(true)
    expect(Object.isFrozen(ACHIEVEMENTS) && Object.isFrozen(COSMETICS)).toBe(true)
  })

  it('earns playing milestones once, without mutating the profile or recording per-frame scores', () => {
    const initial = freeze(createArcadeProfile())
    const gifted = recordArcadeProgress(initial, freeze(snapshot({ delivered: 1, score: 100 })))
    expect(gifted.achievements).toEqual(['first-gift'])
    expect(initial.achievements).toEqual([])
    expect(gifted.bestScores).toBe(initial.bestScores)
    expect(gifted.completedRuns).toBe(0)
    expect(recordArcadeProgress(gifted, snapshot({ delivered: 4, score: 950, goblinsTagged: 7 }))).toBe(gifted)
    const hunted = recordArcadeProgress(gifted, snapshot({ delivered: 4, goblinsTagged: 8 }))
    expect(hunted.achievements).toEqual(['first-gift', 'goblin-hunter'])
    expect(recordArcadeProgress(hunted, snapshot({ delivered: 8, goblinsTagged: 24, score: 9999 }))).toBe(hunted)
  })

  it.each(['intro', 'paused', 'won', 'timeout', 'gameover'] as const)('does not award playing progress in %s', (phase) => {
    const profile = createArcadeProfile()
    expect(recordArcadeProgress(profile, snapshot({ phase, delivered: 8, goblinsTagged: 24 }))).toBe(profile)
  })

  it.each([NaN, Infinity, -Infinity, -1, 1.5])('ignores invalid milestone count %s', (count) => {
    const profile = createArcadeProfile()
    expect(recordArcadeProgress(profile, snapshot({ delivered: count, goblinsTagged: count }))).toBe(profile)
  })

  it('unlocks but does not automatically select earned cosmetics; invalid and locked selections are stable no-ops', () => {
    const initial = createArcadeProfile()
    for (const id of ['emerald', 'glacier', 'gold', 'aurora', '__proto__', 'constructor', undefined, {}]) {
      expect(selectArcadeCosmetic(initial, id)).toBe(initial)
    }
    const gifted = recordArcadeProgress(initial, snapshot({ delivered: 1 }))
    expect(gifted.cosmetic).toBe('scarlet')
    const emerald = selectArcadeCosmetic(gifted, 'emerald')
    expect(emerald.cosmetic).toBe('emerald')
    expect(selectArcadeCosmetic(emerald, 'emerald')).toBe(emerald)
    expect(isCosmeticUnlocked(emerald, '__proto__')).toBe(false)
    expect(selectArcadeCosmetic(emerald, 'gold')).toBe(emerald)
  })

  it.each(['intro', 'playing', 'paused'] as const)('never counts a nonterminal %s snapshot as a completed run', (phase) => {
    const profile = createArcadeProfile()
    expect(recordArcadeRun(profile, snapshot({ phase, score: 10000, delivered: 8, goblinsTagged: 24 }))).toBe(profile)
  })

  it('records separate best scores and every terminal run without lowering an existing best', () => {
    let profile = createArcadeProfile()
    profile = recordArcadeRun(profile, snapshot({ phase: 'timeout', difficulty: 'easy', score: 900, delivered: 1 }))
    profile = recordArcadeRun(profile, snapshot({ runId: 2, phase: 'won', difficulty: 'hard', score: 4300, delivered: 8, goblinsTagged: 24, carHp: 85 }))
    profile = recordArcadeRun(profile, snapshot({ runId: 3, phase: 'gameover', difficulty: 'easy', score: 800, carHp: 0 }))
    profile = recordArcadeRun(profile, snapshot({ runId: 4, phase: 'timeout', difficulty: 'medium', score: 1200 }))
    expect(profile.bestScores).toEqual({ easy: 900, medium: 1200, hard: 4300 })
    expect(profile.completedRuns).toBe(4)
    expect(profile.achievements).toEqual(['first-gift', 'goblin-hunter', 'city-savior', 'hard-master'])
    expect(isCosmeticUnlocked(profile, 'aurora')).toBe(true)
    expect(profile.cosmetic).toBe('scarlet')
  })

  it('awards difficulty-specific victories and pristine finish only for a 100-HP win', () => {
    const medium = recordArcadeRun(createArcadeProfile(), snapshot({ phase: 'won', difficulty: 'medium', delivered: 8, goblinsTagged: 16, score: 3200 }))
    expect(medium.achievements).toEqual(['first-gift', 'goblin-hunter', 'city-savior', 'medium-master', 'pristine-finish'])
    expect(medium.achievements).not.toContain('hard-master')
    for (const carHp of [0, 99, 101, NaN]) {
      expect(recordArcadeRun(createArcadeProfile(), snapshot({ phase: 'won', carHp })).achievements).not.toContain('pristine-finish')
    }
    expect(recordArcadeRun(createArcadeProfile(), snapshot({ phase: 'timeout', carHp: 100 })).achievements).not.toContain('pristine-finish')
  })

  it('bounds scores/counters, does not coerce strings, and rejects unknown difficulty/prototype keys', () => {
    const profile = createArcadeProfile()
    expect(recordArcadeRun(profile, snapshot({ phase: 'won', difficulty: '__proto__' as GameSnapshot['difficulty'] }))).toBe(profile)
    const capped = recordArcadeRun(profile, snapshot({ phase: 'gameover', score: 999999 }))
    expect(capped.bestScores.easy).toBe(100000)
    const rounded = recordArcadeRun(profile, snapshot({ phase: 'timeout', score: 12.75 }))
    expect(rounded.bestScores.easy).toBe(12)
    for (const score of [NaN, Infinity, -1, '500' as unknown as number]) {
      expect(recordArcadeRun(profile, snapshot({ phase: 'timeout', score })).bestScores.easy).toBe(0)
    }
    const full = { ...profile, completedRuns: 100000, bestScores: { ...profile.bestScores, easy: 100000 } }
    expect(recordArcadeRun(full, snapshot({ phase: 'timeout', score: 10 }))).toBe(full)
  })

  it('validates each preference enum and boolean without copying arbitrary keys or executing getters', () => {
    const profile = freeze(createArcadeProfile())
    expect(updateArcadePreferences(profile, {})).toBe(profile)
    expect(updateArcadePreferences(profile, { sound: false, graphics: 'medium' })).toBe(profile)
    expect(updateArcadePreferences(profile, { sound: 'true', graphics: '__proto__', hudSize: 'giant' } as unknown as Partial<ArcadePreferences>)).toBe(profile)
    expect(updateArcadePreferences(profile, Object.create({ graphics: 'high', sound: true }) as Partial<ArcadePreferences>)).toBe(profile)
    const getter = vi.fn(() => { throw new Error('Do not execute preference accessors') })
    const partial = Object.defineProperty({ touchLayout: 'left-handed' }, 'sound', { get: getter }) as Partial<ArcadePreferences>
    const updated = updateArcadePreferences(profile, partial)
    expect(updated.preferences.touchLayout).toBe('left-handed')
    expect(updated.preferences.sound).toBe(false)
    expect(getter).not.toHaveBeenCalled()
    const all = updateArcadePreferences(profile, { graphics: 'high', hudSize: 'large', touchLayout: 'left-handed', touchSize: 'large', sound: true })
    expect(all.preferences).toEqual({ graphics: 'high', hudSize: 'large', touchLayout: 'left-handed', touchSize: 'large', sound: true })
    expect(profile.preferences.sound).toBe(false)
  })
})

describe('validated arcade-only persistence', () => {
  it('reads and saves only the new key and round-trips a legitimately unlocked profile', () => {
    let profile = recordArcadeRun(createArcadeProfile(), snapshot({ phase: 'won', difficulty: 'hard', delivered: 8, goblinsTagged: 24, score: 4400 }))
    profile = selectArcadeCosmetic(profile, 'aurora')
    profile = updateArcadePreferences(profile, { sound: true, touchLayout: 'left-handed' })
    expect(saveArcadeProfile(storage, profile)).toBe(true)
    expect(readArcadeProfile(storage)).toEqual(profile)
    expect(storage.values.size).toBe(3)
  })

  it.each(['{broken', 'null', '[]', '{"version":2}', '{"bestScores":{"easy":9000}}', ' '.repeat(16385)])('resets invalid or oversized data without writing during read', (raw) => {
    storage.values.set(ARCADE_STORAGE_KEY, raw)
    expect(readArcadeProfile(storage)).toEqual(createArcadeProfile())
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(storage.values.get(ARCADE_STORAGE_KEY)).toBe(raw)
  })

  it('salvages known version-1 fields, limits achievements, and repairs a locked cosmetic', () => {
    storage.values.set(ARCADE_STORAGE_KEY, JSON.stringify({
      version: 1, bestScores: { easy: 999999, medium: 12.75, hard: '500' }, completedRuns: 999999,
      achievements: ['goblin-hunter', 'first-gift', 'first-gift', '__proto__', 'unknown', {}], cosmetic: 'aurora',
      preferences: { graphics: 'low', hudSize: 'huge', touchLayout: 'left-handed', touchSize: 'large', sound: 'yes', injected: true },
      arbitrary: { account: 'not-part-of-this-local-profile' },
    }))
    expect(readArcadeProfile(storage)).toEqual({
      ...createArcadeProfile(), bestScores: { easy: 100000, medium: 12, hard: 0 }, completedRuns: 100000,
      achievements: ['first-gift', 'goblin-hunter'],
      preferences: { graphics: 'low', hudSize: 'standard', touchLayout: 'left-handed', touchSize: 'large', sound: false },
    })
  })

  it('strips prototype/constructor data and ignores inherited fields and accessors when saving', () => {
    storage.values.set(ARCADE_STORAGE_KEY, '{"version":1,"__proto__":{"polluted":true},"bestScores":{"easy":20,"constructor":123},"preferences":{"graphics":"low","__proto__":{"sound":true}},"cosmetic":"__proto__"}')
    const profile = readArcadeProfile(storage)
    expect(profile.bestScores).toEqual({ easy: 20, medium: 0, hard: 0 })
    expect(profile.preferences.graphics).toBe('low')
    expect(profile.preferences.sound).toBe(false)
    expect(profile).not.toHaveProperty('polluted')
    expect({}).not.toHaveProperty('polluted')
    const getter = vi.fn(() => { throw new Error('Do not execute score accessors') })
    const scores = Object.defineProperty(Object.create({ hard: 5000 }) as ArcadeProfile['bestScores'], 'easy', { get: getter })
    expect(saveArcadeProfile(storage, { ...profile, bestScores: scores })).toBe(true)
    expect(getter).not.toHaveBeenCalled()
    expect(readArcadeProfile(storage).bestScores).toEqual({ easy: 0, medium: 0, hard: 0 })
  })

  it('handles missing devices, denied reads/getters, and quota failures without deleting existing data', () => {
    expect(readArcadeProfile()).toEqual(createArcadeProfile())
    expect(saveArcadeProfile(undefined, createArcadeProfile())).toBe(false)
    const denied = Object.defineProperty({}, 'getItem', { get: () => { throw new DOMException('Denied', 'SecurityError') } }) as Pick<Storage, 'getItem'>
    expect(readArcadeProfile(denied)).toEqual(createArcadeProfile())
    const previous = JSON.stringify({ ...createArcadeProfile(), bestScores: { easy: 500, medium: 0, hard: 0 } })
    storage.values.set(ARCADE_STORAGE_KEY, previous)
    storage.setItem.mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    expect(saveArcadeProfile(storage, createArcadeProfile())).toBe(false)
    expect(storage.values.get(ARCADE_STORAGE_KEY)).toBe(previous)
  })
})

describe('useArcadeProfile external store', () => {
  it('persists after render with exactly the agreed stable methods and no-op setters', () => {
    let rendering = false
    storage.setItem.mockImplementation((key, value) => { expect(rendering).toBe(false); storage.values.set(key, value) })
    const { result, rerender } = renderHook(() => {
      rendering = true
      const profile = useArcadeProfile()
      rendering = false
      return profile
    })
    expect(result.current.saved).toBe(true)
    expect(Object.keys(result.current).sort()).toEqual(['profile', 'recordProgress', 'recordRun', 'saved', 'setCosmetic', 'setPreferences'])
    const before = result.current
    expect(storage.setItem).toHaveBeenCalledOnce()
    rerender()
    act(() => {
      result.current.setPreferences({ sound: false })
      result.current.setCosmetic('gold')
      result.current.recordProgress(snapshot())
      result.current.recordRun(snapshot())
    })
    expect(result.current.profile).toBe(before.profile)
    for (const key of ['recordProgress', 'recordRun', 'setCosmetic', 'setPreferences'] as const) expect(result.current[key]).toBe(before[key])
    expect(storage.setItem).toHaveBeenCalledOnce()
  })

  it('does not write per-frame progress or duplicate milestones', () => {
    const { result } = renderHook(() => useArcadeProfile())
    act(() => { for (let frame = 0; frame < 300; frame += 1) result.current.recordProgress(snapshot({ frames: frame })) })
    expect(storage.setItem).toHaveBeenCalledOnce()
    act(() => result.current.recordProgress(snapshot({ delivered: 1 })))
    expect(storage.setItem).toHaveBeenCalledTimes(2)
    const gifted = result.current.profile
    act(() => { for (let frame = 0; frame < 300; frame += 1) result.current.recordProgress(snapshot({ delivered: 3, goblinsTagged: 7, frames: frame, score: frame })) })
    expect(result.current.profile).toBe(gifted)
    expect(storage.setItem).toHaveBeenCalledTimes(2)
    act(() => result.current.recordProgress(snapshot({ delivered: 3, goblinsTagged: 8 })))
    expect(storage.setItem).toHaveBeenCalledTimes(3)
    expect(result.current.profile.achievements).toEqual(['first-gift', 'goblin-hunter'])
  })

  it('composes milestone, selection, preferences and run updates without stale state', () => {
    const { result } = renderHook(() => useArcadeProfile())
    act(() => {
      result.current.recordProgress(snapshot({ delivered: 1 }))
      result.current.setCosmetic('emerald')
      result.current.setPreferences({ graphics: 'high', sound: true })
      result.current.recordRun(snapshot({ phase: 'won', difficulty: 'medium', delivered: 8, goblinsTagged: 16, score: 3200 }))
    })
    expect(result.current.profile).toMatchObject({ cosmetic: 'emerald', completedRuns: 1, bestScores: { medium: 3200 }, preferences: { graphics: 'high', sound: true } })
    expect(readArcadeProfile(storage)).toEqual(result.current.profile)
  })

  it('repairs corrupt data only in its own key after mount and avoids StrictMode duplicate writes', () => {
    storage.values.set(ARCADE_STORAGE_KEY, '{broken')
    const { result } = renderHook(() => useArcadeProfile(), { wrapper: StrictMode })
    expect(result.current.profile).toEqual(createArcadeProfile())
    expect(result.current.saved).toBe(true)
    expect(storage.setItem).toHaveBeenCalledOnce()
    expect(readArcadeProfile(storage)).toEqual(result.current.profile)
  })

  it('uses honest unsaved memory when the storage getter is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError') })
    const { result } = renderHook(() => useArcadeProfile())
    expect(result.current.saved).toBe(false)
    act(() => {
      result.current.recordProgress(snapshot({ delivered: 1 }))
      result.current.setCosmetic('emerald')
      result.current.setPreferences({ hudSize: 'large' })
    })
    expect(result.current.profile).toMatchObject({ cosmetic: 'emerald', preferences: { hudSize: 'large' } })
    expect(result.current.saved).toBe(false)
    expect(storage.getItem).not.toHaveBeenCalled()
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('retains an older saved profile on quota failure and saves accumulated memory when writes recover', () => {
    const original = updateArcadePreferences(createArcadeProfile(), { graphics: 'low' })
    storage.values.set(ARCADE_STORAGE_KEY, JSON.stringify(original))
    storage.setItem.mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    const { result } = renderHook(() => useArcadeProfile())
    expect(result.current.profile).toEqual(original)
    expect(result.current.saved).toBe(false)
    act(() => result.current.setPreferences({ hudSize: 'large' }))
    expect(result.current.profile.preferences.hudSize).toBe('large')
    expect(readArcadeProfile(storage)).toEqual(original)
    storage.setItem.mockImplementation((key, value) => { storage.values.set(key, value) })
    act(() => result.current.setPreferences({ sound: true }))
    expect(result.current.saved).toBe(true)
    expect(readArcadeProfile(storage)).toEqual(result.current.profile)
    expect(result.current.profile.preferences).toMatchObject({ graphics: 'low', hudSize: 'large', sound: true })
  })

  it('restores preferences and cosmetics on remount without auto-enabling any audio context', () => {
    const first = renderHook(() => useArcadeProfile())
    act(() => {
      first.result.current.recordProgress(snapshot({ delivered: 1 }))
      first.result.current.setCosmetic('emerald')
      first.result.current.setPreferences({ sound: true, touchLayout: 'left-handed', touchSize: 'large' })
    })
    const previous = first.result.current.profile
    first.unmount()
    const second = renderHook(() => useArcadeProfile())
    expect(second.result.current.profile).toEqual(previous)
    expect(second.result.current.profile).not.toBe(previous)
    expect(second.result.current.saved).toBe(true)
  })
})
