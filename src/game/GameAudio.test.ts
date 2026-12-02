import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FestiveAudio } from './GameAudio'

class ParamDouble {
  value = 0
  setValueAtTime = vi.fn<(value: number, time: number) => void>()
  linearRampToValueAtTime = vi.fn<(value: number, time: number) => void>()
  exponentialRampToValueAtTime = vi.fn<(value: number, time: number) => void>()
}

class OscillatorDouble {
  type = 'sine'
  frequency = new ParamDouble()
  disconnected = false
  onended: (() => void) | null = null
  connect = vi.fn<(target: unknown) => void>()
  start = vi.fn<(when?: number) => void>()
  stop = vi.fn<(when?: number) => void>()
  disconnect = vi.fn(() => { this.disconnected = true })
  finish() { this.onended?.() }
}

class GainDouble {
  gain = new ParamDouble()
  disconnected = false
  connect = vi.fn<(target: unknown) => void>()
  disconnect = vi.fn(() => { this.disconnected = true })
}

let initialState: AudioContextState
let failConstructor: boolean
let failSuspend: boolean
let failClose: boolean
let failGain: boolean
let failOscillatorAt: number | null
let resumeImplementation: ((context: ContextDouble) => Promise<void>) | null

class ContextDouble {
  static instances: ContextDouble[] = []
  state: AudioContextState = initialState
  currentTime = 0
  destination = {}
  oscillators: OscillatorDouble[] = []
  gains: GainDouble[] = []

  constructor() {
    if (failConstructor) throw new Error('Audio device denied')
    ContextDouble.instances.push(this)
  }

  resume = vi.fn(() => {
    if (resumeImplementation) return resumeImplementation(this)
    this.state = 'running'
    return Promise.resolve()
  })
  suspend = vi.fn(() => {
    if (failSuspend) return Promise.reject(new Error('Suspend failed'))
    this.state = 'suspended'
    return Promise.resolve()
  })
  close = vi.fn(() => {
    if (failClose) return Promise.reject(new Error('Close failed'))
    this.state = 'closed'
    return Promise.resolve()
  })
  createOscillator = vi.fn(() => {
    if (failOscillatorAt === this.oscillators.length) throw new Error('Oscillator creation failed')
    const oscillator = new OscillatorDouble()
    this.oscillators.push(oscillator)
    return oscillator as unknown as OscillatorNode
  })
  createGain = vi.fn(() => {
    if (failGain) throw new Error('Gain creation failed')
    const gain = new GainDouble()
    this.gains.push(gain)
    return gain as unknown as GainNode
  })
}

let hidden: boolean
let audios: FestiveAudio[]

function host(): Window {
  return { document, AudioContext: ContextDouble } as unknown as Window
}

function newAudio(): FestiveAudio {
  const audio = new FestiveAudio()
  audios.push(audio)
  return audio
}

async function flushAudio(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve()
}

async function unlocked(): Promise<{ audio: FestiveAudio; context: ContextDouble }> {
  const audio = newAudio()
  audio.setEnabled(true)
  audio.unlock(host())
  await flushAudio()
  return { audio, context: ContextDouble.instances.at(-1)! }
}

function liveVoices(context: ContextDouble): number {
  return context.oscillators.filter((oscillator) => !oscillator.disconnected).length
}

beforeEach(() => {
  vi.useFakeTimers()
  hidden = false
  audios = []
  initialState = 'suspended'
  failConstructor = false
  failSuspend = false
  failClose = false
  failGain = false
  failOscillatorAt = null
  resumeImplementation = null
  ContextDouble.instances = []
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
})

afterEach(async () => {
  audios.forEach((audio) => audio.dispose())
  await flushAudio()
  for (const context of ContextDouble.instances) {
    expect(liveVoices(context)).toBe(0)
    expect(context.gains.every((gain) => gain.disconnected)).toBe(true)
  }
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('opt-in festive audio', () => {
  it('is DOM-free on construction and does not probe or create audio when enabled from stored preferences', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'AudioContext')
    const readConstructor = vi.fn(() => { throw new Error('Audio must not be probed on mount') })
    Object.defineProperty(window, 'AudioContext', { configurable: true, get: readConstructor })
    try {
      const audio = newAudio()
      expect(audio.getAvailable()).toBeNull()
      audio.setEnabled(true)
      audio.playDistrict()
      audio.playWin()
      expect(readConstructor).not.toHaveBeenCalled()
      expect(ContextDouble.instances).toHaveLength(0)
      expect(audio.getAvailable()).toBeNull()
    } finally {
      if (original) Object.defineProperty(window, 'AudioContext', original)
      else Reflect.deleteProperty(window, 'AudioContext')
    }
  })

  it('never constructs a context or binds visibility listeners while sound is off', () => {
    const addListener = vi.spyOn(document, 'addEventListener')
    const audio = newAudio()
    audio.unlock(host())
    audio.playDistrict()
    audio.playWin()
    audio.setEnabled(false)
    audio.unlock(host())
    expect(ContextDouble.instances).toHaveLength(0)
    expect(addListener.mock.calls.filter(([type]) => type === 'visibilitychange')).toHaveLength(0)
    expect(audio.getAvailable()).toBeNull()
  })

  it('creates/resumes only after an enabled explicit unlock, and does not queue sound while resume is pending', async () => {
    let resolveResume = () => {}
    const pending = new Promise<void>((resolve) => { resolveResume = resolve })
    resumeImplementation = (context) => pending.then(() => { context.state = 'running' })
    const audio = newAudio()
    audio.setEnabled(true)
    expect(ContextDouble.instances).toHaveLength(0)
    audio.unlock(host())
    const context = ContextDouble.instances[0]
    expect(context.resume).toHaveBeenCalledOnce()
    audio.unlock(host())
    expect(context.resume).toHaveBeenCalledOnce()
    audio.playDistrict()
    audio.playWin()
    expect(context.oscillators).toHaveLength(0)
    resolveResume()
    await flushAudio()
    expect(audio.getAvailable()).toBe(true)
    expect(context.oscillators).toHaveLength(0)
    audio.playDistrict()
    expect(context.oscillators).toHaveLength(3)
  })

  it('can play immediately when an explicit gesture creates an already-running context', () => {
    initialState = 'running'
    const audio = newAudio()
    audio.setEnabled(true)
    audio.unlock(host())
    audio.playDistrict()
    expect(ContextDouble.instances[0].resume).not.toHaveBeenCalled()
    expect(ContextDouble.instances[0].oscillators).toHaveLength(3)
  })

  it('generates a brief soft major triad with bounded gain envelopes, no assets and no JavaScript timers', async () => {
    const { audio, context } = await unlocked()
    audio.playDistrict()
    expect(context.oscillators.map((oscillator) => oscillator.frequency.setValueAtTime.mock.calls[0][0])).toEqual([261.63, 329.63, 392])
    expect(context.oscillators.every((oscillator) => oscillator.type === 'sine')).toBe(true)
    expect(context.oscillators.every((oscillator) => oscillator.start.mock.calls[0][0]! >= context.currentTime)).toBe(true)
    expect(context.oscillators.every((oscillator) => oscillator.stop.mock.calls[0][0]! < context.currentTime + 0.5)).toBe(true)
    expect(context.gains.every((gain) => gain.gain.linearRampToValueAtTime.mock.calls[0][0] <= 0.03)).toBe(true)
    expect(context.gains.every((gain) => gain.gain.linearRampToValueAtTime.mock.lastCall?.[0] === 0)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('throttles district bursts and lets one short victory jingle replace the final district chord', async () => {
    const { audio, context } = await unlocked()
    for (let index = 0; index < 100; index += 1) audio.playDistrict()
    expect(context.oscillators).toHaveLength(3)
    context.currentTime = 0.7
    audio.playDistrict()
    expect(context.oscillators).toHaveLength(3)
    context.currentTime = 1.3
    audio.playDistrict()
    expect(context.oscillators).toHaveLength(6)
    expect(liveVoices(context)).toBe(3)
    audio.playWin()
    expect(context.oscillators).toHaveLength(13)
    expect(liveVoices(context)).toBe(7)
    for (let index = 0; index < 100; index += 1) { audio.playWin(); audio.playDistrict() }
    expect(context.oscillators).toHaveLength(13)
    expect(context.oscillators.slice(-7).every((oscillator) => oscillator.stop.mock.calls[0][0]! <= context.currentTime + 1)).toBe(true)
  })

  it('cleans ended voices and remains bounded even if a browser fails to deliver ended callbacks', async () => {
    const { audio, context } = await unlocked()
    audio.playDistrict()
    context.oscillators.forEach((oscillator) => oscillator.finish())
    expect(liveVoices(context)).toBe(0)
    expect(context.gains.every((gain) => gain.disconnected)).toBe(true)
    for (let index = 0; index < 30; index += 1) {
      context.currentTime += 2.1
      audio.playDistrict()
      expect(liveVoices(context)).toBeLessThanOrEqual(8)
      audio.playWin()
      expect(liveVoices(context)).toBeLessThanOrEqual(8)
    }
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops/disconnects scheduled future notes on pause and never plays again without explicit resume', async () => {
    const { audio, context } = await unlocked()
    audio.playWin()
    expect(liveVoices(context)).toBe(7)
    audio.pause()
    expect(context.state).toBe('suspended')
    expect(liveVoices(context)).toBe(0)
    expect(context.oscillators.every((oscillator) => oscillator.onended === null)).toBe(true)
    const count = context.oscillators.length
    vi.runAllTimers()
    context.currentTime = 10
    audio.playDistrict()
    audio.playWin()
    expect(context.oscillators).toHaveLength(count)
    audio.unlock(host())
    await flushAudio()
    audio.playDistrict()
    expect(context.oscillators).toHaveLength(count + 3)
    expect(context.resume).toHaveBeenCalledTimes(2)
  })

  it('pauses on hide, does not auto-resume on visibility, and removes its one listener on disposal', async () => {
    const addListener = vi.spyOn(document, 'addEventListener')
    const removeListener = vi.spyOn(document, 'removeEventListener')
    const { audio, context } = await unlocked()
    audio.unlock(host())
    expect(addListener.mock.calls.filter(([type]) => type === 'visibilitychange')).toHaveLength(1)
    audio.playWin()
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    expect(context.state).toBe('suspended')
    expect(liveVoices(context)).toBe(0)
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    audio.playDistrict()
    expect(context.oscillators).toHaveLength(7)
    audio.dispose()
    expect(removeListener.mock.calls.filter(([type]) => type === 'visibilitychange')).toHaveLength(1)
    expect(context.close).toHaveBeenCalledOnce()
  })

  it('does not create a hidden context even when explicitly enabled/unlocked', () => {
    hidden = true
    const audio = newAudio()
    audio.setEnabled(true)
    audio.unlock(host())
    expect(ContextDouble.instances).toHaveLength(0)
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    audio.playWin()
    expect(ContextDouble.instances).toHaveLength(0)
  })

  it('disables immediately and requires another explicit gesture after re-enabling', async () => {
    const { audio, context } = await unlocked()
    audio.playDistrict()
    audio.setEnabled(false)
    expect(liveVoices(context)).toBe(0)
    audio.unlock(host())
    audio.setEnabled(true)
    audio.playDistrict()
    expect(context.resume).toHaveBeenCalledOnce()
    expect(context.oscillators).toHaveLength(3)
    audio.unlock(host())
    await flushAudio()
    audio.playDistrict()
    expect(context.resume).toHaveBeenCalledTimes(2)
    expect(context.oscillators).toHaveLength(6)
  })

  it('is idempotently disposable and reusable after StrictMode-style dispose -> unlock', async () => {
    const { audio, context } = await unlocked()
    audio.playWin()
    audio.dispose()
    audio.dispose()
    audio.playWin()
    expect(context.close).toHaveBeenCalledOnce()
    expect(liveVoices(context)).toBe(0)
    expect(audio.getAvailable()).toBeNull()
    expect(ContextDouble.instances).toHaveLength(1)
    audio.unlock(host())
    await flushAudio()
    audio.playWin()
    expect(ContextDouble.instances).toHaveLength(2)
    expect(liveVoices(ContextDouble.instances[1])).toBe(7)
  })

  it('handles missing or denied constructors without throwing and supports the Safari fallback', async () => {
    const audio = newAudio()
    audio.setEnabled(true)
    expect(() => audio.unlock({ document } as Window)).not.toThrow()
    expect(audio.getAvailable()).toBe(false)
    const denied = Object.defineProperty({ document }, 'AudioContext', { get: () => { throw new Error('Denied constructor getter') } }) as Window
    expect(() => audio.unlock(denied)).not.toThrow()
    expect(audio.getAvailable()).toBe(false)
    failConstructor = true
    expect(() => audio.unlock(host())).not.toThrow()
    expect(audio.getAvailable()).toBe(false)
    failConstructor = false
    audio.unlock({ document, webkitAudioContext: ContextDouble } as unknown as Window)
    await flushAudio()
    expect(audio.getAvailable()).toBe(true)
    audio.playDistrict()
    expect(ContextDouble.instances[0].oscillators).toHaveLength(3)
  })

  it('swallows resume rejection without unhandled promises, deferred playback or lost game control', async () => {
    resumeImplementation = () => Promise.reject(new Error('Autoplay policy denied resume'))
    const audio = newAudio()
    audio.setEnabled(true)
    expect(() => audio.unlock(host())).not.toThrow()
    await flushAudio()
    audio.playDistrict()
    audio.playWin()
    expect(audio.getAvailable()).toBe(false)
    expect(ContextDouble.instances[0].oscillators).toHaveLength(0)
    resumeImplementation = null
    audio.unlock(host())
    await flushAudio()
    audio.playDistrict()
    expect(audio.getAvailable()).toBe(true)
    expect(ContextDouble.instances[0].oscillators).toHaveLength(3)
  })

  it('re-suspends a late resume after pause and never replays a queued celebration', async () => {
    let resolveResume = () => {}
    const pending = new Promise<void>((resolve) => { resolveResume = resolve })
    resumeImplementation = (context) => pending.then(() => { context.state = 'running' })
    const audio = newAudio()
    audio.setEnabled(true)
    audio.unlock(host())
    audio.playWin()
    audio.pause()
    resolveResume()
    await flushAudio()
    const context = ContextDouble.instances[0]
    expect(context.state).toBe('suspended')
    audio.playDistrict()
    expect(context.oscillators).toHaveLength(0)
  })

  it('does not let an older pending resume suspend a newer explicit gesture on the same context', async () => {
    let resolveOld = () => {}
    const pending = new Promise<void>((resolve) => { resolveOld = resolve })
    resumeImplementation = (context) => pending.then(() => { context.state = 'running' })
    const audio = newAudio()
    audio.setEnabled(true)
    audio.unlock(host())
    audio.pause()
    resumeImplementation = null
    audio.unlock(host())
    await flushAudio()
    resolveOld()
    await flushAudio()
    const context = ContextDouble.instances[0]
    expect(context.state).toBe('running')
    expect(audio.getAvailable()).toBe(true)
    audio.playDistrict()
    expect(liveVoices(context)).toBe(3)
  })

  it('cancels pending resume on disposal and never affects the fresh replacement context', async () => {
    let resolveOld = () => {}
    const pending = new Promise<void>((resolve) => { resolveOld = resolve })
    resumeImplementation = (context) => pending.then(() => { if (context.state !== 'closed') context.state = 'running' })
    const audio = newAudio()
    audio.setEnabled(true)
    audio.unlock(host())
    audio.dispose()
    resumeImplementation = null
    audio.unlock(host())
    await flushAudio()
    resolveOld()
    await flushAudio()
    expect(ContextDouble.instances[0].state).toBe('closed')
    expect(ContextDouble.instances[1].state).toBe('running')
    audio.playWin()
    expect(liveVoices(ContextDouble.instances[1])).toBe(7)
  })

  it('disconnects partially created nodes and existing voices when oscillator/gain creation fails', async () => {
    const { audio, context } = await unlocked()
    failGain = true
    expect(() => audio.playDistrict()).not.toThrow()
    expect(liveVoices(context)).toBe(0)
    expect(context.oscillators).toHaveLength(1)
    expect(audio.getAvailable()).toBe(false)
    failGain = false
    audio.unlock(host())
    await flushAudio()
    failOscillatorAt = context.oscillators.length + 1
    expect(() => audio.playWin()).not.toThrow()
    expect(liveVoices(context)).toBe(0)
    expect(context.gains.every((gain) => gain.disconnected)).toBe(true)
  })

  it('stays silent and nonthrowing even if suspend/close fail', async () => {
    const { audio, context } = await unlocked()
    audio.playWin()
    failSuspend = true
    failClose = true
    expect(() => audio.pause()).not.toThrow()
    expect(liveVoices(context)).toBe(0)
    expect(() => audio.dispose()).not.toThrow()
    await flushAudio()
    audio.playDistrict()
    expect(liveVoices(context)).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})
