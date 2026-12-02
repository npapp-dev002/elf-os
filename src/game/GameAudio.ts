interface Voice {
  oscillator: OscillatorNode
  gain: GainNode
  endsAt: number
}

interface Note {
  frequency: number
  delay: number
  duration: number
}

type AudioWindow = Window & {
  AudioContext?: typeof AudioContext
  webkitAudioContext?: typeof AudioContext
}

const MAX_VOICES = 8
const DISTRICT_INTERVAL = 1.2
const WIN_INTERVAL = 2
const DISTRICT_NOTES: readonly Note[] = [
  { frequency: 261.63, delay: 0, duration: 0.25 },
  { frequency: 329.63, delay: 0.045, duration: 0.28 },
  { frequency: 392, delay: 0.09, duration: 0.32 },
]
const WIN_NOTES: readonly Note[] = [
  { frequency: 523.25, delay: 0, duration: 0.13 },
  { frequency: 659.25, delay: 0.14, duration: 0.13 },
  { frequency: 783.99, delay: 0.28, duration: 0.13 },
  { frequency: 1046.5, delay: 0.42, duration: 0.18 },
  { frequency: 523.25, delay: 0.6, duration: 0.3 },
  { frequency: 659.25, delay: 0.6, duration: 0.3 },
  { frequency: 783.99, delay: 0.6, duration: 0.3 },
]

/** Opt-in procedural sound. Construction and enabling never touch the DOM or create audio. */
export class FestiveAudio {
  private enabled = false
  private available: boolean | null = null
  private context: AudioContext | null = null
  private visibilityDocument: Document | null = null
  private readonly voices = new Set<Voice>()
  private paused = true
  private unlocked = false
  private resumePending = false
  private generation = 0
  private lastDistrictTime = -Infinity
  private lastWinTime = -Infinity
  private readonly onVisibilityChange = () => {
    if (this.isHidden(this.visibilityDocument)) this.pause()
  }

  setEnabled(enabled: boolean): void {
    const next = enabled === true
    if (next === this.enabled) return
    this.enabled = next
    if (!next) this.pause()
  }

  /** The engine must call this explicitly from game Start/Resume or another user gesture. */
  unlock(window?: Window): void {
    if (!this.enabled) return
    try {
      const host = window ?? (typeof globalThis.window === 'undefined' ? undefined : globalThis.window)
      const document = host?.document ?? this.visibilityDocument
      if (this.isHidden(document)) { this.pause(); return }
      let context = this.context
      if (context?.state === 'closed') {
        this.stopVoices()
        this.context = null
        this.resumePending = false
        this.generation += 1
        context = null
      }
      if (context === null) {
        const constructor = (host as AudioWindow | undefined)?.AudioContext ?? (host as AudioWindow | undefined)?.webkitAudioContext
        if (typeof constructor !== 'function') { this.available = false; return }
        context = new constructor()
        this.context = context
        this.generation += 1
      }
      this.bindDocument(document)
      this.available = true
      this.paused = false
      if (context.state === 'running') {
        this.unlocked = true
        return
      }
      this.unlocked = false
      if (this.resumePending) return
      this.resumePending = true
      const generation = this.generation
      const resumedContext = context
      void Promise.resolve(context.resume())
        .then(() => {
          if (generation !== this.generation || resumedContext !== this.context) {
            // A late resume cannot restart hidden/paused/disposed sound. A newer explicit
            // unlock may legitimately have rearmed the same context, so do not suspend it.
            if (resumedContext !== this.context || this.paused || !this.enabled || this.isHidden(this.visibilityDocument)) {
              this.suspendContext(resumedContext)
            }
            return
          }
          this.resumePending = false
          if (this.paused || !this.enabled || this.isHidden(this.visibilityDocument)) {
            this.suspendContext(resumedContext)
            return
          }
          if (resumedContext.state !== 'running') { this.available = false; this.pause(); return }
          this.unlocked = true
          this.available = true
        })
        .catch(() => {
          if (generation === this.generation && resumedContext === this.context) {
            this.available = false
            this.pause()
          }
        })
    } catch {
      this.available = false
      this.pause()
    }
  }

  playDistrict(): void {
    const context = this.runningContext()
    if (context === null) return
    try {
      const now = context.currentTime
      if (!Number.isFinite(now) || now < 0) return
      if (now - this.lastDistrictTime < DISTRICT_INTERVAL || now - this.lastWinTime < DISTRICT_INTERVAL) return
      this.lastDistrictTime = now
      this.removeExpiredVoices(now)
      this.playNotes(context, now, DISTRICT_NOTES)
    } catch {
      this.available = false
      this.pause()
    }
  }

  playWin(): void {
    const context = this.runningContext()
    if (context === null) return
    try {
      const now = context.currentTime
      if (!Number.isFinite(now) || now < 0 || now - this.lastWinTime < WIN_INTERVAL) return
      this.lastWinTime = now
      this.lastDistrictTime = now
      // Victory replaces a final district chord rather than stacking two celebrations.
      this.stopVoices()
      this.playNotes(context, now, WIN_NOTES)
    } catch {
      this.available = false
      this.pause()
    }
  }

  pause(): void {
    this.paused = true
    this.unlocked = false
    this.resumePending = false
    this.generation += 1
    this.lastDistrictTime = -Infinity
    this.lastWinTime = -Infinity
    this.stopVoices()
    if (this.context !== null) this.suspendContext(this.context)
  }

  /** Disposal is idempotent; a subsequent explicit unlock can safely create a fresh context. */
  dispose(): void {
    this.pause()
    this.bindDocument(null)
    const context = this.context
    this.context = null
    this.available = null
    if (context !== null) {
      try { void Promise.resolve(context.close()).catch(() => {}) } catch { /* Unsupported or already closed. */ }
    }
  }

  getAvailable(): boolean | null {
    return this.available
  }

  private isHidden(document: Document | null): boolean {
    try { return document?.hidden === true } catch { return true }
  }

  private bindDocument(document: Document | null): void {
    if (document === this.visibilityDocument) return
    try { this.visibilityDocument?.removeEventListener('visibilitychange', this.onVisibilityChange) } catch { /* Optional DOM host. */ }
    this.visibilityDocument = document
    try { document?.addEventListener('visibilitychange', this.onVisibilityChange) } catch { /* The engine also pauses on hide. */ }
  }

  private suspendContext(context: AudioContext): void {
    try {
      if (context.state !== 'closed') void Promise.resolve(context.suspend()).catch(() => {})
    } catch { /* Audio interruption must not interrupt the game. */ }
  }

  private runningContext(): AudioContext | null {
    if (!this.enabled || this.paused || !this.unlocked || this.context === null) return null
    try {
      if (this.isHidden(this.visibilityDocument)) { this.pause(); return null }
      if (this.context.state !== 'running') return null
      return this.context
    } catch {
      this.available = false
      this.pause()
      return null
    }
  }

  private disconnectNodes(oscillator: OscillatorNode | null, gain: GainNode | null): void {
    try { if (oscillator) oscillator.onended = null } catch { /* Best-effort teardown. */ }
    try { oscillator?.stop() } catch { /* It may have already ended. */ }
    try { oscillator?.disconnect() } catch { /* It may have already disconnected. */ }
    try { gain?.disconnect() } catch { /* It may have already disconnected. */ }
  }

  private releaseVoice(voice: Voice): void {
    this.voices.delete(voice)
    this.disconnectNodes(voice.oscillator, voice.gain)
  }

  private stopVoices(): void {
    for (const voice of this.voices) this.releaseVoice(voice)
  }

  private removeExpiredVoices(now: number): void {
    for (const voice of this.voices) if (voice.endsAt <= now) this.releaseVoice(voice)
  }

  private playNotes(context: AudioContext, now: number, notes: readonly Note[]): void {
    for (const note of notes) {
      if (this.voices.size >= MAX_VOICES) break
      let oscillator: OscillatorNode | null = null
      let gain: GainNode | null = null
      let voice: Voice | null = null
      try {
        oscillator = context.createOscillator()
        gain = context.createGain()
        const startsAt = now + 0.015 + note.delay
        const endsAt = startsAt + note.duration + 0.025
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(note.frequency, startsAt)
        gain.gain.value = 0
        gain.gain.setValueAtTime(0, startsAt)
        gain.gain.linearRampToValueAtTime(0.028, startsAt + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, endsAt - 0.015)
        gain.gain.linearRampToValueAtTime(0, endsAt)
        oscillator.connect(gain)
        gain.connect(context.destination)
        voice = { oscillator, gain, endsAt }
        const activeVoice = voice
        oscillator.onended = () => this.releaseVoice(activeVoice)
        this.voices.add(voice)
        oscillator.start(startsAt)
        oscillator.stop(endsAt)
      } catch {
        if (voice !== null) this.voices.delete(voice)
        this.disconnectNodes(oscillator, gain)
        this.available = false
        this.pause()
        break
      }
    }
  }
}
