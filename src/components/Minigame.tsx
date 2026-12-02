import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CirclePause,
  Crosshair,
  Gamepad2,
  Gauge,
  Keyboard,
  MapPin,
  Maximize2,
  Minimize2,
  MonitorX,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Snowflake,
  Timer,
  Trophy,
  Volume2,
  Watch,
  type LucideIcon,
} from 'lucide-react'
import { SnowlineGame } from '../game/GameEngine'
import { DIFFICULTY_SETTINGS, GAME_DIFFICULTIES, GIFT_GOAL, RUN_SECONDS, type ControlAction } from '../game/types'
import './Minigame.css'

interface MinigameProps {
  overlayOpen?: boolean
}

const motionQuery = '(prefers-reduced-motion: reduce)'
const numberFormat = new Intl.NumberFormat('en-US')

function subscribeToMotion(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const preference = window.matchMedia(motionQuery)
  preference.addEventListener('change', onChange)
  return () => preference.removeEventListener('change', onChange)
}

function getMotionSnapshot() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(motionQuery).matches
    : true
}

function subscribeToFullscreen(onChange: () => void) {
  if (typeof document === 'undefined') return () => {}
  document.addEventListener('fullscreenchange', onChange)
  return () => document.removeEventListener('fullscreenchange', onChange)
}

function getFullscreenSnapshot() {
  return typeof document !== 'undefined' && Boolean(document.fullscreenElement)
}

function serverReducedMotion() { return true }
function serverFullscreen() { return false }

function formatClock(seconds: number) {
  const remaining = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
}

interface TouchControlProps {
  game: SnowlineGame
  action: ControlAction
  label: string
  shortLabel: string
  icon: LucideIcon
  disabled: boolean
}

function TouchControl({ game, action, label, shortLabel, icon: Icon, disabled }: TouchControlProps) {
  const pointers = useRef(new Set<number>())
  const keyboardHeld = useRef(false)
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const oneShot = action === 'gift' || action === 'horn'

  const release = useCallback(() => {
    pointers.current.clear()
    keyboardHeld.current = false
    if (pulseTimer.current !== null) {
      clearTimeout(pulseTimer.current)
      pulseTimer.current = null
    }
    game.setControl(action, false)
  }, [game, action])

  useEffect(() => {
    if (disabled) release()
    return release
  }, [disabled, release])

  function pulse() {
    if (disabled) return
    if (pulseTimer.current !== null) clearTimeout(pulseTimer.current)
    game.setControl(action, true)
    pulseTimer.current = setTimeout(() => {
      game.setControl(action, false)
      pulseTimer.current = null
    }, 140)
  }

  function endPointer(pointerId: number, button: HTMLButtonElement) {
    pointers.current.delete(pointerId)
    if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId)
    if (pointers.current.size === 0 && !keyboardHeld.current) {
      if (pulseTimer.current !== null) {
        clearTimeout(pulseTimer.current)
        pulseTimer.current = null
      }
      game.setControl(action, false)
    }
  }

  return (
    <button
      type="button"
      className={`arcade-control arcade-control--${action}`}
      data-arcade-control={action}
      aria-label={label}
      title={label}
      disabled={disabled}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return
        // Keep page scrolling available everywhere except these explicit controls.
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        pointers.current.add(event.pointerId)
        if (oneShot) pulse()
        else game.setControl(action, true)
      }}
      onPointerUp={(event) => endPointer(event.pointerId, event.currentTarget)}
      onPointerCancel={(event) => endPointer(event.pointerId, event.currentTarget)}
      onLostPointerCapture={(event) => endPointer(event.pointerId, event.currentTarget)}
      onBlur={release}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || (event.key !== ' ' && event.key !== 'Enter')) return
        event.stopPropagation()
        // Gift and horn retain native button activation for keyboard and AT users.
        if (oneShot) return
        event.preventDefault()
        if (!disabled && !keyboardHeld.current) {
          keyboardHeld.current = true
          game.setControl(action, true)
        }
      }}
      onKeyUp={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.stopPropagation()
        if (oneShot) return
        event.preventDefault()
        keyboardHeld.current = false
        if (pointers.current.size === 0) game.setControl(action, false)
      }}
      onClick={(event) => {
        // Pointer presses already send input; a native or AT click needs a pulse.
        if (event.detail === 0) pulse()
      }}
    >
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
      <span>{shortLabel}</span>
    </button>
  )
}

export default function Minigame({ overlayOpen = false }: MinigameProps) {
  const [game] = useState(() => new SnowlineGame())
  const [fullscreenNotice, setFullscreenNotice] = useState('')
  const gameCard = useRef<HTMLElement>(null)
  const worldHost = useRef<HTMLDivElement>(null)
  const resultAction = useRef<HTMLButtonElement>(null)
  const subscribe = useCallback((onChange: () => void) => game.subscribe(onChange), [game])
  const readSnapshot = useCallback(() => game.getSnapshot(), [game])
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, readSnapshot)
  const reducedMotion = useSyncExternalStore(subscribeToMotion, getMotionSnapshot, serverReducedMotion)
  const fullscreen = useSyncExternalStore(subscribeToFullscreen, getFullscreenSnapshot, serverFullscreen)

  useEffect(() => {
    game.setReducedMotion(reducedMotion)
  }, [game, reducedMotion])

  useEffect(() => {
    const container = worldHost.current
    if (!container) return
    game.attach(container)
    return () => game.dispose()
  }, [game])

  useEffect(() => {
    const canvas = worldHost.current?.querySelector('canvas')
    canvas?.setAttribute('aria-describedby', 'arcade-instructions')
    // The chase camera uses keys; touch scrolling is reserved only by the buttons.
    if (canvas) canvas.style.touchAction = 'pan-y'
  }, [snapshot.ready])

  useEffect(() => {
    if (overlayOpen) game.pause()
    // Closing an ElfOS overlay must never resume a run without the player.
  }, [game, overlayOpen])

  useEffect(() => {
    if (overlayOpen || (snapshot.phase !== 'won' && snapshot.phase !== 'timeout' && snapshot.phase !== 'gameover')) return
    const canvas = worldHost.current?.querySelector('canvas')
    // An inline result can receive focus, but never steals it from the workspace.
    if (canvas && canvas.ownerDocument.activeElement === canvas) {
      resultAction.current?.focus({ preventScroll: true })
    }
  }, [snapshot.phase, overlayOpen])

  function focusWorld() {
    worldHost.current?.querySelector('canvas')?.focus({ preventScroll: true })
  }

  function startRun() {
    if (!snapshot.ready || snapshot.error || overlayOpen) return
    game.start()
    focusWorld()
  }

  function restartRun() {
    if (overlayOpen || (!snapshot.ready && !snapshot.error)) return
    game.restart()
    game.start()
    focusWorld()
  }

  function resumeRun() {
    if (overlayOpen) return
    game.resume()
    focusWorld()
  }

  async function toggleFullscreen() {
    const element = gameCard.current
    if (!element) return
    setFullscreenNotice('')
    try {
      if (element.ownerDocument.fullscreenElement) {
        await element.ownerDocument.exitFullscreen()
      } else if (typeof element.requestFullscreen === 'function') {
        await element.requestFullscreen()
      } else {
        setFullscreenNotice('Fullscreen isn’t supported here. You can keep playing in this view.')
      }
    } catch {
      setFullscreenNotice('Fullscreen couldn’t open. Your game is still available in this view.')
    }
  }

  const playing = snapshot.phase === 'playing'
  const paused = snapshot.phase === 'paused'
  const won = snapshot.phase === 'won'
  const gameOver = snapshot.phase === 'gameover'
  const finished = won || snapshot.phase === 'timeout' || gameOver
  const canPlay = snapshot.ready && !snapshot.error && !overlayOpen
  const canRestart = !overlayOpen && (snapshot.ready || snapshot.error !== null)
  const controlsDisabled = !canPlay || !playing
  const clock = formatClock(snapshot.remainingSeconds)
  const phaseLabel = snapshot.error ? 'WebGL unavailable'
    : !snapshot.ready ? 'Preparing the city'
      : playing ? 'Run in progress'
        : paused ? 'Run paused'
          : won ? 'Mission complete'
            : gameOver ? 'Game over · Car HP 0' : finished ? 'Time’s up' : 'Ready to roam'
  const cityPercent = Math.round(snapshot.cityCheer * 100)
  const recipientDistance = snapshot.giftTargetDistance === null
    ? (snapshot.delivered >= GIFT_GOAL ? 'Deliveries complete' : 'Find a waving child')
    : `${Math.max(0, Math.round(snapshot.giftTargetDistance))} m away`

  return (
    <div className="arcade-root">
      <header className="arcade-header">
        <div className="arcade-heading">
          <p className="arcade-eyebrow"><Gamepad2 size={14} strokeWidth={1.8} aria-hidden="true" /> THE NORTH POLE ARCADE</p>
          <h1>Snowline Chase</h1>
          <p className="arcade-description">Twin candy blasters. An elf-driven red Lamborghini-inspired supercar. Take back a grinchy city for Christmas.</p>
        </div>
        <div className="arcade-run-ticket"><Snowflake size={17} strokeWidth={1.5} aria-hidden="true" /><span><strong>{RUN_SECONDS} seconds.</strong> Make them merry.</span></div>
      </header>

      <fieldset className="arcade-levels" disabled={playing || overlayOpen}>
        <legend>Choose your level</legend>
        <div className="arcade-level-options">
          {GAME_DIFFICULTIES.map((difficulty) => <label key={difficulty} className={`arcade-level-choice${snapshot.difficulty === difficulty ? ' arcade-level-choice--selected' : ''}`}>
            <input type="radio" name="arcade-difficulty" value={difficulty} checked={snapshot.difficulty === difficulty} onChange={() => game.setDifficulty(difficulty)} />
            <span><strong>{DIFFICULTY_SETTINGS[difficulty].label}</strong><small>{DIFFICULTY_SETTINGS[difficulty].goblinGoal} goblins{difficulty === 'easy' ? ' · Current game' : ''}</small></span>
          </label>)}
        </div>
        <p className="arcade-level-note">{playing ? 'Pause the game to change level.' : 'Changing level resets this run. HP, gifts, time, and controls stay the same.'}</p>
      </fieldset>

      <section ref={gameCard} className="arcade-game" data-arcade-game="" aria-label="Snowline Chase game">
        <div className="arcade-game-toolbar">
          <div className="arcade-scene-heading">
            <span className="arcade-scene-icon"><Gamepad2 size={19} strokeWidth={1.6} aria-hidden="true" /></span>
            <div><h2>Snowline City</h2><span className={`arcade-phase arcade-phase--${snapshot.phase}`}><span aria-hidden="true" />{phaseLabel}</span></div>
          </div>
          <div className="arcade-game-actions" role="group" aria-label="Game actions">
            <button type="button" className="arcade-action" disabled={!canPlay || (!playing && !paused)} onClick={() => paused ? resumeRun() : game.pause()}>
              {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}<span>{paused ? 'Resume game' : 'Pause game'}</span>
            </button>
            <button type="button" className="arcade-action" disabled={!canRestart} onClick={restartRun}><RotateCcw size={15} aria-hidden="true" /><span>Restart run</span></button>
            <button type="button" className="arcade-action" disabled={overlayOpen} onClick={() => { void toggleFullscreen() }}>
              {fullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}<span>{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
            </button>
          </div>
        </div>

        <div className="arcade-city-status">
          <Sparkles size={17} aria-hidden="true" />
          <div><strong>{cityPercent === 100 ? 'Christmas restored' : cityPercent === 0 ? 'The goblins control this city' : 'Christmas is coming back'}</strong><span>Defeat goblins to restore color, warm lights, festive signs, and decorations.</span></div>
          <div className="arcade-city-meter"><span><strong>{cityPercent}%</strong> restored</span><progress aria-label="Christmas city restored" max={100} value={snapshot.cityCheer * 100} /></div>
        </div>

        <div className={`arcade-world arcade-world--${snapshot.phase}${snapshot.error ? ' arcade-world--error' : ''}`}>
          <div ref={worldHost} className="arcade-canvas-host" aria-hidden={snapshot.error ? true : undefined} inert={snapshot.error ? true : undefined} />

          {!snapshot.error && (
            <div className="arcade-hud">
              <dl className="arcade-hud-top">
                <div className={`arcade-stat arcade-stat--health${snapshot.carHp <= 25 ? ' arcade-stat--urgent' : ''}`}>
                  <dt><ShieldCheck size={20} strokeWidth={1.6} aria-hidden="true" />Car HP</dt><dd>{snapshot.carHp}<span> / {snapshot.maxCarHp} HP</span><progress aria-label="Car health" aria-valuetext={`${snapshot.carHp} of ${snapshot.maxCarHp} car HP`} max={snapshot.maxCarHp} value={snapshot.carHp} /></dd>
                </div>
                <div className={`arcade-stat arcade-stat--clock${snapshot.remainingSeconds <= 20 ? ' arcade-stat--urgent' : ''}`}>
                  <dt><Timer size={20} strokeWidth={1.6} aria-hidden="true" />Time left</dt><dd><time dateTime={`PT${Math.max(0, Math.ceil(snapshot.remainingSeconds))}S`}>{clock}</time></dd>
                </div>
                <div className="arcade-stat arcade-stat--speed">
                  <dt><Gauge size={20} strokeWidth={1.6} aria-hidden="true" />Speed</dt><dd>{Math.round(Math.abs(snapshot.speedKph))}<span> km/h</span></dd>
                </div>
                <div className="arcade-stat arcade-stat--score">
                  <dt><Trophy size={20} strokeWidth={1.6} aria-hidden="true" />Run score</dt><dd>{numberFormat.format(snapshot.score)}</dd>
                </div>
              </dl>

              <div className="arcade-hud-bottom">
                <div className="arcade-mission-progress">
                  <div className="arcade-objective">
                    <div className="arcade-objective-heading"><Watch size={15} aria-hidden="true" /><span>Watch gifts</span><span className="arcade-objective-count"><strong>{snapshot.delivered}</strong> / {GIFT_GOAL}</span></div>
                    <progress max={GIFT_GOAL} value={Math.min(GIFT_GOAL, snapshot.delivered)} aria-label="Gold-watch gifts delivered" />
                  </div>
                  <div className="arcade-objective arcade-objective--goblins">
                    <div className="arcade-objective-heading"><Crosshair size={15} aria-hidden="true" /><span>Goblin tags</span><span className="arcade-objective-count"><strong>{snapshot.goblinsTagged}</strong> / {snapshot.goblinGoal}</span></div>
                    <progress max={snapshot.goblinGoal} value={Math.min(snapshot.goblinGoal, snapshot.goblinsTagged)} aria-label="Goblins harmlessly tagged" />
                  </div>
                  <div className="arcade-objective arcade-objective--protesters">
                    <div className="arcade-objective-heading"><Gauge size={15} aria-hidden="true" /><span>Protesters</span><span className="arcade-objective-count"><strong>{snapshot.protestersTagged}</strong> / {snapshot.protesterGoal}</span></div>
                    <progress max={Math.max(1, snapshot.protesterGoal)} value={snapshot.protestersTagged} aria-label="Protesters cleared" />
                  </div>
                </div>
                <div className="arcade-delivery-hud">
                  <div className="arcade-recipient"><MapPin size={16} aria-hidden="true" /><div><span>Nearest waiting child</span><strong>{recipientDistance}</strong></div></div>
                  <div className="arcade-inventory"><Watch size={12} aria-hidden="true" /><span><strong>{snapshot.giftsRemaining}</strong> watches left</span></div>
                </div>
              </div>

              {playing && snapshot.message && <p className="arcade-run-message" aria-hidden="true"><span aria-hidden="true" />{snapshot.message}</p>}
            </div>
          )}

          {snapshot.error ? (
            <div className="arcade-overlay arcade-overlay--error">
              <section className="arcade-overlay-panel arcade-error-panel" role="alert" aria-labelledby="arcade-error-title">
                <span className="arcade-error-icon"><MonitorX size={30} strokeWidth={1.5} aria-hidden="true" /></span>
                <p className="arcade-overlay-kicker">THE CITY NEEDS WEBGL</p>
                <h2 id="arcade-error-title">The 3D city couldn’t open.</h2>
                <p>This game needs WebGL 2. Enable hardware acceleration or try another browser, then choose Restart run. The rest of ElfOS still works.</p>
                <details className="arcade-error-details"><summary>Technical details</summary><p>{snapshot.error}</p></details>
              </section>
            </div>
          ) : !playing && (
            <div className={`arcade-overlay arcade-overlay--${snapshot.phase}`}>
              <section className="arcade-overlay-panel" role={finished ? 'dialog' : undefined} aria-modal={finished ? false : undefined} aria-labelledby="arcade-overlay-title">
                <p className="arcade-overlay-kicker">
                  {finished ? <Trophy size={16} aria-hidden="true" /> : paused ? <Pause size={16} aria-hidden="true" /> : <Gamepad2 size={18} aria-hidden="true" />}
                  {won ? 'NORTH POLE, NICE WORK' : gameOver ? 'THE CANDY CAR NEEDS A PIT STOP' : finished ? 'THE CLOCK HAS CALLED IT' : paused ? 'TAKE YOUR TIME' : 'TAKE BACK CHRISTMAS'}
                </p>
                <h2 id="arcade-overlay-title">{won ? 'Christmas is back.' : gameOver ? 'Game over' : finished ? 'One more lap?' : paused ? 'A little pit stop.' : <>Fast wheels.<br className="arcade-intro-break" /> Candy courage.</>}</h2>
                <p className="arcade-overlay-description">
                  {won ? 'Every goblin cleared. All watch gifts delivered. The city is fully Christmas again.'
                    : gameOver ? 'Car HP reached zero. Dodge the giants’ snowballs, use your candy guns, and try a fresh run.'
                      : finished ? 'A fresh route. A full clock. More cheer to deliver.'
                      : paused ? 'Your clock is frozen. Head back into the city whenever you’re ready.'
                        : <>Deliver {GIFT_GOAL} watches. Clear {snapshot.goblinGoal} goblins, including {snapshot.protesterGoal} protesters. Keep the car alive for {RUN_SECONDS}s.</>}
                </p>
                {finished ? (
                  <div className="arcade-result-score"><Trophy size={22} strokeWidth={1.5} aria-hidden="true" /><div><span>Your run score</span><strong>{numberFormat.format(snapshot.score)}</strong></div></div>
                ) : !paused && (
                  <div className="arcade-intro-goals" aria-hidden="true"><span><Watch size={17} /><strong>{GIFT_GOAL}</strong> special deliveries</span><span><Crosshair size={17} /><strong>{snapshot.goblinGoal}</strong> harmless tags</span></div>
                )}
                <button ref={resultAction} type="button" className="arcade-primary" disabled={!canPlay} onClick={finished ? restartRun : paused ? resumeRun : startRun}>
                  {finished ? <RotateCcw size={17} aria-hidden="true" /> : <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
                  {finished ? 'Play again' : paused ? 'Resume game' : 'Start run'}<ArrowRight size={16} aria-hidden="true" />
                </button>
                <p className="arcade-overlay-note">{!snapshot.ready ? 'Preparing your original 3D winter city…' : paused ? 'No hurry. Your progress stays right here.' : finished ? 'New run. Full clock. Plenty of Christmas magic.' : 'No accounts. No downloads. Just one merry mission.'}</p>
              </section>
            </div>
          )}
        </div>

        <div className="arcade-touch-controls" role="group" aria-label="Touch and keyboard driving buttons">
          <div className="arcade-touch-steering">
            <TouchControl game={game} action="left" label="Turn left" shortLabel="Left" icon={ArrowLeft} disabled={controlsDisabled} />
            <TouchControl game={game} action="accelerate" label="Accelerate" shortLabel="Accelerate" icon={ArrowUp} disabled={controlsDisabled} />
            <TouchControl game={game} action="right" label="Turn right" shortLabel="Right" icon={ArrowRight} disabled={controlsDisabled} />
            <TouchControl game={game} action="brake" label="Brake" shortLabel="Brake" icon={ArrowDown} disabled={controlsDisabled} />
          </div>
          <div className="arcade-touch-actions">
            <TouchControl game={game} action="gift" label="Throw Rolex gift" shortLabel="Gift" icon={Watch} disabled={controlsDisabled} />
            <TouchControl game={game} action="shoot" label="Fire candy guns" shortLabel="Fire" icon={Crosshair} disabled={controlsDisabled} />
            <TouchControl game={game} action="handbrake" label="Handbrake" shortLabel="Handbrake" icon={CirclePause} disabled={controlsDisabled} />
            <TouchControl game={game} action="horn" label="Horn" shortLabel="Horn" icon={Volume2} disabled={controlsDisabled} />
          </div>
        </div>

        <div className="arcade-game-caption"><span><ShieldCheck size={14} strokeWidth={1.7} aria-hidden="true" /> Cartoon goblins only. Children and watch gifts are protected.</span><span>{reducedMotion ? 'Reduced-motion mode' : 'Original 3D world · WebGL'}</span></div>
        {fullscreenNotice && <p className="arcade-fullscreen-note">{fullscreenNotice}</p>}
      </section>

      <p className="arcade-sr-only" role="status" aria-live="polite" aria-atomic="true">{snapshot.message}</p>

      <div className="arcade-help-grid">
        <section className="arcade-help-card arcade-keyboard-card" aria-labelledby="arcade-controls-title">
          <div className="arcade-card-heading"><Keyboard size={18} strokeWidth={1.7} aria-hidden="true" /><h2 id="arcade-controls-title">Your keys to the city</h2><span>HOW TO PLAY</span></div>
          <p id="arcade-instructions" className="arcade-sr-only">Drive &amp; steer with WASD or the arrow keys. Space: handbrake. Q or mouse click: fire candy guns. E: Throw Rolex gift to a nearby child. F: horn to tag regular goblins. P: Pause / resume. R: restart the selected level. Big goblins need five candy hits and fire snowballs; car HP starts at 100 and game over occurs at zero. Protesters with placards can be cleared with candy guns or a car bumper hit. Defeat all {snapshot.goblinGoal} goblins to restore Christmas. Easy has 8 goblins, Medium 16, and Hard 24. Tab leaves the game. Command K or Control K opens ElfOS search. Touch driving buttons are also available on smaller screens.</p>
          <dl className="arcade-key-list">
            <div className="arcade-key-row arcade-key-row--drive"><dt>Drive &amp; steer</dt><dd><span className="arcade-key-combo"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>or</span><kbd><span className="arcade-sr-only">Arrow keys</span><ArrowUp size={12} aria-hidden="true" /><ArrowLeft size={12} aria-hidden="true" /><ArrowDown size={12} aria-hidden="true" /><ArrowRight size={12} aria-hidden="true" /></kbd></span></dd></div>
            <div className="arcade-key-row"><dt>Handbrake</dt><dd><kbd>Space</kbd></dd></div>
            <div className="arcade-key-row"><dt>Fire candy guns</dt><dd><kbd>Q</kbd><span className="arcade-mouse-key"> / click</span></dd></div>
            <div className="arcade-key-row"><dt>Throw Rolex gift</dt><dd><kbd>E</kbd></dd></div>
            <div className="arcade-key-row"><dt>Horn</dt><dd><kbd>F</kbd></dd></div>
            <div className="arcade-key-row"><dt>Pause / resume</dt><dd><kbd>P</kbd></dd></div>
            <div className="arcade-key-row"><dt>Restart run</dt><dd><kbd>R</kbd></dd></div>
          </dl>
          <p className="arcade-keyboard-note">Click the city to use the keys. <strong>Tab</strong> leaves the game. <strong>⌘K / Ctrl+K</strong> still opens ElfOS search.</p>
        </section>

        <section className="arcade-help-card arcade-mission-card" aria-labelledby="arcade-mission-title">
          <p className="arcade-card-kicker"><Crosshair size={13} aria-hidden="true" /> YOUR MERRY LITTLE MISSION</p>
          <h2 id="arcade-mission-title">Spread cheer.<br /> Clear the streets.</h2>
          <p>Regular goblins: candy, horn, or bumper. Giants: five candy hits; dodge their snowballs. Placard protesters: candy guns or car bumper. Each defeat makes the city more Christmas-like.</p>
          <div className="arcade-mission-facts"><span><Timer size={14} aria-hidden="true" /><strong>{RUN_SECONDS}s</strong> to shine</span><span><Watch size={14} aria-hidden="true" /><strong>{GIFT_GOAL}</strong> gifts</span><span><Crosshair size={14} aria-hidden="true" /><strong>{snapshot.goblinGoal}</strong> tags</span></div>
          <p className="arcade-mission-tip"><MapPin size={15} aria-hidden="true" /><span>Snowballs remove 15 car HP. Zero HP means game over. Clear all goblins and protesters in the selected level, and press <kbd>E</kbd> near children to deliver safe Rolex-style watch gifts. The children are never combat targets.</span></p>
        </section>
      </div>

      <p className="arcade-disclaimer">Original fictional demo. Unaffiliated with Lamborghini, Rolex, or Rockstar Games. No copied game assets or brand logos.</p>
    </div>
  )
}
