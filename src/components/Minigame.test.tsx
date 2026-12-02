import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARCADE_STORAGE_KEY, createArcadeProfile } from '../game/profile'
import type { GameSnapshot } from '../game/types'
import Minigame from './Minigame'

// UI/store integration only. Actual GPU rendering and driving are covered by browser tests.
const engine = vi.hoisted(() => ({
  snapshot: {} as GameSnapshot,
  listeners: new Set<() => void>(),
  attach: vi.fn(), dispose: vi.fn(), start: vi.fn(), pause: vi.fn(), resume: vi.fn(), restart: vi.fn(),
  setQuality: vi.fn(), setCosmetic: vi.fn(), setSoundEnabled: vi.fn(), setOverlayBlocked: vi.fn(),
  setReducedMotion: vi.fn(), setControl: vi.fn(), setDifficulty: vi.fn(),
}))

vi.mock('../game/GameEngine', () => ({
  SnowlineGame: class {
    getSnapshot = () => engine.snapshot
    subscribe = (listener: () => void) => { engine.listeners.add(listener); return () => { engine.listeners.delete(listener) } }
    attach = engine.attach
    dispose = engine.dispose
    start = engine.start
    pause = engine.pause
    resume = engine.resume
    restart = engine.restart
    setQuality = engine.setQuality
    setCosmetic = engine.setCosmetic
    setSoundEnabled = engine.setSoundEnabled
    setOverlayBlocked = engine.setOverlayBlocked
    setReducedMotion = engine.setReducedMotion
    setControl = engine.setControl
    setDifficulty = engine.setDifficulty
  },
}))

function snapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    runId: 0, difficulty: 'easy', goblinGoal: 8, phase: 'intro', ready: true, error: null,
    remainingSeconds: 120, speedKph: 0, delivered: 0, goblinsTagged: 0, giftsRemaining: 24,
    carHp: 100, maxCarHp: 100, protestersTagged: 0, protesterGoal: 2, shotsFired: 0, score: 0,
    cityCheer: 0, quality: 'medium', cosmetic: 'scarlet', soundEnabled: false, soundAvailable: null,
    loadingStage: 'Ready', loadingProgress: 1, gamepadConnected: false,
    radar: { size: 210, roads: [], goblins: [], children: [], threats: [], districts: [] },
    aim: null, incoming: null, giftTargetId: null, giftInRange: false, giftTargetDistance: 10,
    playerX: 0, playerZ: -88, playerYaw: 0, message: 'Ready', frames: 1, triangles: 10000,
    ...overrides,
  }
}

function publish(overrides: Partial<GameSnapshot>) {
  act(() => {
    engine.snapshot = { ...engine.snapshot, ...overrides }
    engine.listeners.forEach((listener) => listener())
  })
}

function stored() {
  return JSON.parse(localStorage.getItem(ARCADE_STORAGE_KEY)!) as ReturnType<typeof createArcadeProfile>
}

beforeEach(() => {
  vi.clearAllMocks()
  engine.listeners.clear()
  engine.snapshot = snapshot()
  localStorage.removeItem(ARCADE_STORAGE_KEY)
  localStorage.setItem('elfos-workspace-v1', 'preserve workshop bytes')
  localStorage.setItem('another-app', 'preserve unrelated bytes')
})

afterEach(() => {
  expect(localStorage.getItem('elfos-workspace-v1')).toBe('preserve workshop bytes')
  expect(localStorage.getItem('another-app')).toBe('preserve unrelated bytes')
})

describe('arcade UI and local profile integration', () => {
  it('shows genuine loading progress and keeps Start disabled until the supplied renderer is ready', () => {
    engine.snapshot = snapshot({ ready: false, loadingStage: 'compiling-shaders', loadingProgress: 0.8 })
    render(<Minigame />)
    expect(screen.getByRole('button', { name: 'Start run' })).toBeDisabled()
    expect(screen.getByRole('progressbar', { name: '3D city loading' })).toHaveAttribute('value', '80')
    expect(screen.getByText('Preparing the 3D graphics…')).toBeVisible()
    publish({ ready: true, loadingStage: 'Ready', loadingProgress: 1 })
    expect(screen.getByRole('button', { name: 'Start run' })).toBeEnabled()
    expect(screen.queryByRole('progressbar', { name: '3D city loading' })).not.toBeInTheDocument()
  })

  it('applies saved quality, paint, and preferences without starting a run or touching workshop data', () => {
    localStorage.setItem(ARCADE_STORAGE_KEY, JSON.stringify({
      ...createArcadeProfile(), cosmetic: 'emerald', achievements: ['first-gift'],
      preferences: { graphics: 'high', hudSize: 'large', touchLayout: 'left-handed', touchSize: 'large', sound: true },
    }))
    const { container } = render(<Minigame />)
    expect(engine.setQuality).toHaveBeenCalledWith('high')
    expect(engine.setCosmetic).toHaveBeenCalledWith('emerald')
    expect(engine.setSoundEnabled).toHaveBeenCalledWith(true)
    expect(engine.start).not.toHaveBeenCalled()
    expect(container.querySelector('[data-arcade-game]')).toHaveAttribute('data-hud-size', 'large')
    expect(container.querySelector('[data-arcade-game]')).toHaveAttribute('data-touch-layout', 'left-handed')
    expect(container.querySelector('[data-arcade-game]')).toHaveAttribute('data-touch-size', 'large')
  })

  it('blocks play and level changes while settings are open, and never auto-resumes after closing', () => {
    engine.snapshot = snapshot({ phase: 'playing' })
    render(<Minigame />)
    fireEvent.click(screen.getByRole('button', { name: 'Game settings' }))
    expect(engine.setOverlayBlocked).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('button', { name: 'Restart run' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Accelerate' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: /^Hard/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }))
    expect(engine.setOverlayBlocked).toHaveBeenLastCalledWith(false)
    expect(engine.resume).not.toHaveBeenCalled()
    expect(engine.start).not.toHaveBeenCalled()
  })

  it('saves settings, exposes locked cosmetics, and selects paint only after a real supplied milestone', () => {
    const { container } = render(<Minigame />)
    fireEvent.click(screen.getByRole('button', { name: 'Game settings' }))
    const settings = within(screen.getByRole('region', { name: 'Arcade settings' }))
    expect(settings.getByRole('option', { name: 'Emerald · Locked' })).toBeDisabled()
    expect(settings.getByRole('option', { name: 'Gold · Locked' })).toBeDisabled()
    fireEvent.change(settings.getByLabelText('Graphics quality'), { target: { value: 'low' } })
    fireEvent.change(settings.getByLabelText('HUD size'), { target: { value: 'large' } })
    fireEvent.change(settings.getByLabelText('Touch layout'), { target: { value: 'left-handed' } })
    fireEvent.change(settings.getByLabelText('Touch button size'), { target: { value: 'large' } })
    fireEvent.click(settings.getByRole('checkbox', { name: /^Festive sound/ }))
    expect(stored().preferences).toEqual({ graphics: 'low', hudSize: 'large', touchLayout: 'left-handed', touchSize: 'large', sound: true })
    expect(container.querySelector('[data-arcade-game]')).toHaveAttribute('data-hud-size', 'large')
    expect(engine.restart).not.toHaveBeenCalled()
    publish({ phase: 'playing', delivered: 1, score: 100 })
    expect(settings.getByRole('option', { name: 'Emerald' })).toBeEnabled()
    fireEvent.change(settings.getByLabelText('Car cosmetic'), { target: { value: 'emerald' } })
    expect(stored().cosmetic).toBe('emerald')
    expect(engine.setCosmetic).toHaveBeenLastCalledWith('emerald')
    expect(stored().completedRuns).toBe(0)
  })

  it('counts each terminal runId once despite snapshot updates and StrictMode effect replay', () => {
    engine.snapshot = snapshot({ phase: 'gameover', runId: 4, score: 350, delivered: 2, carHp: 0 })
    render(<StrictMode><Minigame /></StrictMode>)
    expect(stored()).toMatchObject({ completedRuns: 1, bestScores: { easy: 350 }, achievements: ['first-gift'] })
    publish({ frames: 2, message: 'Still game over' })
    publish({ frames: 3, soundAvailable: false })
    expect(stored().completedRuns).toBe(1)
    publish({ phase: 'playing', runId: 5, score: 0, carHp: 100 })
    publish({ phase: 'timeout', score: 250 })
    expect(stored()).toMatchObject({ completedRuns: 2, bestScores: { easy: 350 } })
  })

  it('does not write local storage on every radar/frame snapshot', () => {
    engine.snapshot = snapshot({ phase: 'playing' })
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    render(<StrictMode><Minigame /></StrictMode>)
    expect(writes).toHaveBeenCalledOnce()
    for (let frame = 1; frame <= 12; frame += 1) publish({ frames: frame, playerZ: -88 + frame, score: frame })
    expect(writes).toHaveBeenCalledOnce()
    publish({ delivered: 1, score: 100 })
    expect(writes).toHaveBeenCalledTimes(2)
    expect(writes.mock.calls.every(([key]) => key === ARCADE_STORAGE_KEY)).toBe(true)
  })

  it('honestly labels unsaved memory when writes are blocked, without preventing settings or play', () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    render(<Minigame />)
    fireEvent.click(screen.getByRole('button', { name: 'Game settings' }))
    expect(screen.getByText(/Arcade storage is unavailable/)).toBeVisible()
    fireEvent.change(screen.getByLabelText('HUD size'), { target: { value: 'large' } })
    expect(screen.getByLabelText('HUD size')).toHaveValue('large')
    expect(writes.mock.calls.every(([key]) => key === ARCADE_STORAGE_KEY)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start run' }))
    expect(engine.start).toHaveBeenCalledOnce()
  })
})
