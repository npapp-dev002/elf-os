import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialState } from '../data'
import { advanceBatch, createBatch, isWorkspaceState, STORAGE_KEY } from '../lib/workspace'
import type { NewBatchInput, WorkspaceState } from '../types'
import { useWorkspace } from './useWorkspace'

function persistedState(): WorkspaceState | null {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as WorkspaceState | null
}

function savedFixture(): WorkspaceState {
  const state = createInitialState()
  state.batches = [{ ...state.batches[2], id: 'TB-7777', name: 'Saved moonbeam rocket' }]
  state.tasks = [{ ...state.tasks[0], done: true }]
  state.preferences = { sound: true, snow: false, compact: true }
  return state
}

const newBatch: NewBatchInput = {
  name: 'Snowdrop bear',
  category: 'plush',
  quantity: 100,
  destination: 'Oslo, Norway',
  elf: 'Juniper Evergreen',
  priority: 'normal',
  note: 'Hand-stitched little scarves.',
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe('useWorkspace', () => {
  it('initializes a fresh workspace and persists it on mount', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    const { result } = renderHook(() => useWorkspace())

    expect(result.current.state).toEqual(createInitialState())
    expect(result.current.saved).toBe(true)
    expect(getItem).toHaveBeenCalledOnce()
    expect(getItem).toHaveBeenCalledWith(STORAGE_KEY)
    expect(setItem).toHaveBeenCalledOnce()
    expect(setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(result.current.state))
    expect(persistedState()).toEqual(result.current.state)
  })

  it('restores all saved batches, tasks, and preferences instead of overwriting them with seed data', () => {
    const state = savedFixture()
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    const { result } = renderHook(() => useWorkspace())

    expect(result.current.state).toEqual(state)
    expect(result.current.saved).toBe(true)
    expect(setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(state))
    expect(persistedState()).toEqual(state)
  })

  it.each([
    { label: 'corrupted JSON', raw: '{broken' },
    { label: 'a null payload', raw: 'null' },
    { label: 'an old array-only schema', raw: JSON.stringify(createInitialState().batches) },
    { label: 'an unsupported schema version', raw: JSON.stringify({ ...createInitialState(), version: 2 }) },
    { label: 'an incomplete workspace', raw: JSON.stringify({ version: 1, batches: [] }) },
  ])('recovers from $label and replaces it with a valid persisted workspace', ({ raw }) => {
    window.localStorage.setItem(STORAGE_KEY, raw)

    const { result } = renderHook(() => useWorkspace())

    expect(result.current.state).toEqual(createInitialState())
    expect(result.current.saved).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
    expect(isWorkspaceState(persistedState())).toBe(true)
  })

  it('initializes lazily without reading or saving again on an unrelated rerender', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { result, rerender } = renderHook(() => useWorkspace())
    const originalState = result.current.state
    const originalSetter = result.current.setState

    rerender()
    act(() => result.current.setState((state) => state))

    expect(result.current.state).toBe(originalState)
    expect(result.current.setState).toBe(originalSetter)
    expect(getItem).toHaveBeenCalledOnce()
    expect(setItem).toHaveBeenCalledOnce()

    act(() => {
      result.current.setState((state) => ({ ...state, preferences: { ...state.preferences, sound: true } }))
    })

    expect(result.current.state.preferences.sound).toBe(true)
    expect(result.current.setState).toBe(originalSetter)
    expect(getItem).toHaveBeenCalledOnce()
    expect(setItem).toHaveBeenCalledTimes(2)
  })

  it('accepts a complete state replacement through the stable setter', () => {
    const { result, rerender } = renderHook(() => useWorkspace())
    const setState = result.current.setState
    const replacement = savedFixture()
    rerender()

    act(() => setState(replacement))

    expect(result.current.state).toBe(replacement)
    expect(result.current.setState).toBe(setState)
    expect(result.current.saved).toBe(true)
    expect(persistedState()).toEqual(replacement)
  })

  it('persists preference updates without changing the previous workspace', () => {
    const { result } = renderHook(() => useWorkspace())
    const previous = result.current.state

    act(() => {
      result.current.setState((state) => ({
        ...state,
        preferences: { sound: true, snow: false, compact: true },
      }))
    })

    expect(result.current.state.preferences).toEqual({ sound: true, snow: false, compact: true })
    expect(result.current.state.batches).toBe(previous.batches)
    expect(result.current.state.tasks).toBe(previous.tasks)
    expect(previous.preferences).toEqual({ sound: false, snow: true, compact: false })
    expect(result.current.saved).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
  })

  it('persists task completion changes and preserves the other tasks', () => {
    const { result } = renderHook(() => useWorkspace())
    const previous = result.current.state
    const taskId = previous.tasks[0].id

    act(() => {
      result.current.setState((state) => ({
        ...state,
        tasks: state.tasks.map((task) => task.id === taskId ? { ...task, done: !task.done } : task),
      }))
    })

    expect(result.current.state.tasks[0].done).toBe(true)
    expect(previous.tasks[0].done).toBe(false)
    expect(result.current.state.tasks.slice(1)).toEqual(previous.tasks.slice(1))
    expect(result.current.saved).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
  })

  it('persists newly created batches and their subsequent production progress', () => {
    const { result } = renderHook(() => useWorkspace())
    const originalBatches = result.current.state.batches

    act(() => {
      result.current.setState((state) => ({ ...state, batches: [createBatch(newBatch, state.batches), ...state.batches] }))
    })

    const queued = result.current.state.batches[0]
    expect(queued).toMatchObject({ id: 'TB-2409', stage: 'queued', completed: 0, name: 'Snowdrop bear' })
    expect(originalBatches).toHaveLength(8)
    expect(persistedState()).toEqual(result.current.state)

    act(() => {
      result.current.setState((state) => ({
        ...state,
        batches: state.batches.map((batch) => batch.id === queued.id ? advanceBatch(batch) : batch),
      }))
    })

    expect(result.current.state.batches[0]).toMatchObject({ id: queued.id, stage: 'crafting', completed: 15 })
    expect(queued.stage).toBe('queued')
    expect(queued.completed).toBe(0)
    expect(result.current.saved).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
    expect(isWorkspaceState(persistedState())).toBe(true)
  })

  it('composes multiple functional updates in one render without losing changes', () => {
    const { result } = renderHook(() => useWorkspace())

    act(() => {
      result.current.setState((state) => ({ ...state, preferences: { ...state.preferences, sound: true } }))
      result.current.setState((state) => ({
        ...state,
        tasks: state.tasks.map((task, index) => index === 0 ? { ...task, done: true } : task),
      }))
      result.current.setState((state) => ({ ...state, preferences: { ...state.preferences, compact: true } }))
    })

    expect(result.current.state.preferences).toEqual({ sound: true, snow: true, compact: true })
    expect(result.current.state.tasks[0].done).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
    expect(result.current.saved).toBe(true)
  })

  it('restores the latest changes after the hook is unmounted and mounted again', () => {
    const first = renderHook(() => useWorkspace())

    act(() => {
      first.result.current.setState((state) => ({
        ...state,
        batches: [createBatch(newBatch, state.batches), ...state.batches],
        tasks: state.tasks.map((task) => ({ ...task, done: true })),
        preferences: { sound: true, snow: false, compact: true },
      }))
    })

    const latest = first.result.current.state
    first.unmount()
    const second = renderHook(() => useWorkspace())

    expect(second.result.current.state).toEqual(latest)
    expect(second.result.current.state).not.toBe(latest)
    expect(second.result.current.saved).toBe(true)
    expect(persistedState()).toEqual(latest)
  })

  it('keeps separate in-memory workspaces from sharing the initial seed objects', () => {
    const first = renderHook(() => useWorkspace())
    window.localStorage.clear()
    const second = renderHook(() => useWorkspace())

    expect(first.result.current.state).not.toBe(second.result.current.state)
    expect(first.result.current.state.batches[0]).not.toBe(second.result.current.state.batches[0])
    expect(first.result.current.state.tasks[0]).not.toBe(second.result.current.state.tasks[0])
    expect(first.result.current.state.preferences).not.toBe(second.result.current.state.preferences)

    act(() => {
      first.result.current.setState((state) => ({ ...state, preferences: { ...state.preferences, sound: true } }))
    })

    expect(second.result.current.state).toEqual(createInitialState())
  })

  it('continues working in memory when accessing localStorage is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage access was denied', 'SecurityError')
    })

    const { result } = renderHook(() => useWorkspace())

    expect(result.current.state).toEqual(createInitialState())
    expect(result.current.saved).toBe(false)

    act(() => {
      result.current.setState((state) => ({
        ...state,
        batches: [createBatch(newBatch, state.batches), ...state.batches],
        preferences: { ...state.preferences, compact: true },
      }))
    })

    expect(result.current.state.batches[0].id).toBe('TB-2409')
    expect(result.current.state.preferences.compact).toBe(true)
    expect(result.current.saved).toBe(false)
  })

  it('marks later changes unsaved when storage access becomes blocked after mounting', () => {
    const storage = window.localStorage
    const { result } = renderHook(() => useWorkspace())
    const previous = result.current.state
    expect(result.current.saved).toBe(true)
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage access was denied', 'SecurityError')
    })

    act(() => {
      result.current.setState((state) => ({ ...state, preferences: { ...state.preferences, sound: true } }))
    })

    expect(result.current.state.preferences.sound).toBe(true)
    expect(result.current.saved).toBe(false)
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null')).toEqual(previous)
  })

  it('recovers from a read failure when saving is still permitted', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Reading storage was denied', 'SecurityError')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    const { result } = renderHook(() => useWorkspace())

    expect(result.current.state).toEqual(createInitialState())
    expect(result.current.saved).toBe(true)
    expect(setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(result.current.state))
    getItem.mockRestore()
    expect(persistedState()).toEqual(result.current.state)
  })

  it.each(['QuotaExceededError', 'SecurityError'])('retains saved data and remains usable when writes throw %s', (errorName) => {
    const state = savedFixture()
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Writing storage failed', errorName)
    })

    const { result } = renderHook(() => useWorkspace())

    expect(result.current.state).toEqual(state)
    expect(result.current.saved).toBe(false)

    act(() => {
      result.current.setState((current) => ({
        ...current,
        preferences: { ...current.preferences, snow: true },
        tasks: current.tasks.map((task) => ({ ...task, done: false })),
      }))
    })

    expect(result.current.state.preferences.snow).toBe(true)
    expect(result.current.state.tasks[0].done).toBe(false)
    expect(result.current.saved).toBe(false)
    expect(setItem).toHaveBeenCalledTimes(2)
    expect(persistedState()).toEqual(state)
  })

  it('reports saved again and persists all in-memory changes once writes recover', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage quota is full', 'QuotaExceededError')
    })
    const { result } = renderHook(() => useWorkspace())

    act(() => {
      result.current.setState((state) => ({ ...state, batches: [createBatch(newBatch, state.batches), ...state.batches] }))
    })

    expect(result.current.saved).toBe(false)
    expect(persistedState()).toBeNull()
    setItem.mockRestore()

    act(() => {
      result.current.setState((state) => ({ ...state, preferences: { ...state.preferences, sound: true } }))
    })

    expect(result.current.saved).toBe(true)
    expect(result.current.state.batches[0].id).toBe('TB-2409')
    expect(result.current.state.preferences.sound).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
  })

  it('restores and persists correctly under React StrictMode', () => {
    const state = savedFixture()
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))

    const { result } = renderHook(() => useWorkspace(), { wrapper: StrictMode })

    expect(result.current.state).toEqual(state)
    expect(result.current.saved).toBe(true)

    act(() => {
      result.current.setState((current) => ({ ...current, preferences: { ...current.preferences, snow: true } }))
    })

    expect(result.current.state.preferences.snow).toBe(true)
    expect(result.current.saved).toBe(true)
    expect(persistedState()).toEqual(result.current.state)
    expect(isWorkspaceState(persistedState())).toBe(true)
  })
})
