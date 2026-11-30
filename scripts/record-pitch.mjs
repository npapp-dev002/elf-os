/* global window, document, MutationObserver */
import { spawn } from 'node:child_process'
import { access, copyFile, mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const BASE_URL = 'http://127.0.0.1:4173'
const VIEWPORT = { width: 1440, height: 1000 }
const DURATION = 160
const BATCH_NAME = 'Aurora music box'
const VOICE = 'en-US-AndrewMultilingualNeural'
const VOICE_CREDIT = 'Microsoft Andrew (Neural)'
const REVISION = 'andrew-animated-arrival-v2'
const OUTPUT_FILE = 'elfos-pitch-andrew-animated.mp4'
const RETAINED_PYTHON = '/private/var/folders/wp/46c3gkdx4v128ccxlb9d53280000gn/T/opencode/elfos-neural-voice-pxayu0q3/bin/python'
const require = createRequire(import.meta.url)
const ownedChildren = new Set()

const CHAPTERS = [
  { start: 0, end: 22, title: 'ElfOS · Less admin. More Christmas.', subtitle: `Built with OpenCode + GPT-6.1 Sol · React / TypeScript / Vite · Vitest / Playwright · AI voice: ${VOICE_CREDIT}` },
  { start: 22, end: 43, title: 'A calmer start to the day', subtitle: 'One sleigh arrival · A golden trail · Static reduced-motion fallback · Everyday workshop priorities' },
  { start: 43, end: 60, title: 'Overview → action', subtitle: 'Complete a real priority task. Keep everyday coordination visible.' },
  { start: 60, end: 83, title: 'One workshop. Every stage.', subtitle: 'Board + list · Search + category filters · Queued → Ready' },
  { start: 83, end: 107, title: 'A new little wonder', subtitle: 'Create Aurora music box · Assign a maker · Choose a destination' },
  { start: 107, end: 130, title: 'Made. Checked. Ready.', subtitle: 'Advance through the real workflow · Reload to verify local persistence' },
  { start: 130, end: 149, title: 'Small screen. Same Christmas magic.', subtitle: 'A real 390 px app viewport · Readable navigation · Demonstration data, not live routing' },
  { start: 149, end: 160, title: 'Less admin. More Christmas.', subtitle: 'ElfOS · An interactive, account-free North Pole prototype' },
]

const args = process.argv.slice(2)
const checkOnly = args.length === 1 && ['--check', '--fast'].includes(args[0])
const exportDirectory = args.length === 2 && args[0] === '--export' ? resolve(ROOT, args[1]) : null
if (args.includes('--help')) {
  console.log('Usage: npm run pitch:record [-- --check | -- --fast | -- --export <printed-run-directory>]\nSee docs/video-production.md. No upload is performed.')
  process.exit(0)
}
if (args.length && !checkOnly && !exportDirectory) throw new Error('Unknown arguments. Use --check/--fast, --export <run-directory>, or --help.')

let browser
let context
let server
let video
let interrupted = false
let captureTimer
let captureExceeded = false

function interrupt() {
  interrupted = true
  for (const child of ownedChildren) child.kill('SIGTERM')
  void context?.close().catch(() => {})
}
process.once('SIGINT', interrupt)
process.once('SIGTERM', interrupt)

function run(command, commandArgs, { timeout = 60_000, allowFailure = false } = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, commandArgs, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    ownedChildren.add(child)
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, timeout)
    child.stdout.on('data', (data) => { stdout = (stdout + data).slice(-32_768) })
    child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-32_768) })
    child.once('error', (error) => { clearTimeout(timer); ownedChildren.delete(child); rejectRun(error) })
    child.once('close', (code) => {
      clearTimeout(timer)
      ownedChildren.delete(child)
      if (interrupted || timedOut || (code !== 0 && !allowFailure)) rejectRun(new Error(`${command} ${timedOut ? 'timed out' : `exited with ${code}`}\n${stderr.trim()}`))
      else resolveRun({ stdout, stderr, code })
    })
  })
}

async function findFfmpeg() {
  const candidates = []
  if (process.env.FFMPEG_BIN) candidates.push(process.env.FFMPEG_BIN.replace(/^~(?=\/)/, homedir()))
  else {
    try { const binary = require('ffmpeg-static'); if (binary) candidates.push(binary) } catch { /* Optional dependency. */ }
    candidates.push('ffmpeg')
  }
  for (const candidate of candidates) {
    try { await run(candidate, ['-version'], { timeout: 10_000 }); return candidate } catch { /* Try the next installed binary. */ }
  }
  return null
}

async function probeServer() {
  let response
  try { response = await fetch(BASE_URL, { signal: AbortSignal.timeout(2_000) }) } catch { return false }
  const html = await response.text()
  if (!response.ok || !/elfos/i.test(html)) throw new Error(`${BASE_URL} is occupied by a non-ElfOS server. Stop it yourself; the recorder will not kill it.`)
  return true
}

async function ensureServer() {
  if (await probeServer()) {
    console.log(`Reusing ElfOS at ${BASE_URL}; that server will be left running.`)
    return
  }
  server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '4173', '--strictPort', '--clearScreen', 'false'], {
    cwd: ROOT, env: { ...process.env, ELFOS_VITE_CACHE_DIR: 'node_modules/.vite-recording' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  ownedChildren.add(server)
  await new Promise((resolveReady, rejectReady) => {
    let output = ''
    const timer = setTimeout(() => rejectReady(new Error(`Vite did not start within 30 seconds.\n${output}`)), 30_000)
    server.once('error', (error) => { clearTimeout(timer); rejectReady(error) })
    server.once('exit', (code) => { clearTimeout(timer); rejectReady(new Error(`Vite exited with ${code}.\n${output}`)) })
    function consume(data) {
      output = (output + data).slice(-8_192)
      if (output.includes(`${BASE_URL}/`)) { clearTimeout(timer); resolveReady() }
    }
    server.stdout.on('data', consume)
    server.stderr.on('data', consume)
  })
  if (!(await probeServer())) throw new Error('Vite announced readiness but ElfOS could not be reached.')
  console.log(`Started a recorder-owned Vite server at ${BASE_URL}.`)
}

async function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  await new Promise((resolveStopped) => {
    const timer = setTimeout(() => server.kill('SIGKILL'), 5_000)
    server.once('close', () => { clearTimeout(timer); ownedChildren.delete(server); resolveStopped() })
    server.kill('SIGTERM')
  })
}

async function createNarration(directory, ffmpeg) {
  if (!ffmpeg) throw new Error('Full FFmpeg is required for Andrew WAV generation. No other voice will be used.')
  const helper = join(ROOT, 'scripts/generate-andrew-narration.py')
  const candidates = process.env.PITCH_PYTHON ? [process.env.PITCH_PYTHON] : [RETAINED_PYTHON, 'python3']
  let python
  let lastError
  for (const candidate of candidates) {
    try {
      const executable = candidate.replace(/^~(?=\/)/, homedir())
      await run(executable, [helper, '--check', '--ffmpeg', ffmpeg], { timeout: 30_000 })
      python = executable
      break
    } catch (error) { lastError = error; if (interrupted) throw error }
  }
  if (!python) throw new Error(`Andrew's edge-tts 7.4.1 environment is unavailable. Set PITCH_PYTHON.\n${lastError?.message || ''}`)
  await run(python, [helper, '--output-dir', directory, '--narration-file', join(directory, 'pitch-narration.txt'), '--ffmpeg', ffmpeg], { timeout: 300_000 })
  const generated = JSON.parse(await readFile(join(directory, 'generation-report.json'), 'utf8'))
  if (generated.revision !== REVISION || generated.narration.voice !== VOICE || !generated.narration.timed || generated.narration.durationSeconds !== DURATION || !generated.captions.canonicalTextPreserved) {
    throw new Error('Andrew generation did not provide the required timed voice and real word-boundary captions.')
  }
  if (generated.narration.segments.length !== CHAPTERS.length || generated.narration.segments.some((segment, index) => segment.start !== CHAPTERS[index].start || segment.end !== CHAPTERS[index].end)) {
    throw new Error('Neural narration chapter timings do not match the recording.')
  }
  generated.narration.python = python
  return generated
}

function useGeneratedNarration(report, generated, directory, narrationDirectory = directory) {
  const prefix = relative(directory, narrationDirectory)
  report.narration = {
    ...generated.narration, provider: generated.provider, clientVersion: generated.clientVersion,
    file: join(prefix, generated.narration.file),
    segments: generated.narration.segments.map((segment) => ({
      ...segment, file: join(prefix, segment.file), rawAudio: join(prefix, segment.rawAudio), wordMetadata: join(prefix, segment.wordMetadata),
    })),
  }
  report.captions = { ...generated.captions, file: join(prefix, generated.captions.file) }
  report.generationReport = join(prefix, 'generation-report.json')
}

// Observe native CSS events without delaying, restarting, or changing the app animation.
function installFlightProbe() {
  if (window.top !== window.self) return
  window.__elfosPitchFlight = { starts: [], ends: [], iterations: [] }
  for (const [name, field] of [['animationstart', 'starts'], ['animationend', 'ends'], ['animationiteration', 'iterations']]) {
    document.addEventListener(name, (event) => {
      if (event.animationName === 'elfos-sleigh-arrival' && event.target?.getAttribute?.('data-testid') === 'hero-sleigh-flight') {
        window.__elfosPitchFlight[field].push({ atMilliseconds: performance.now(), elapsedSeconds: event.elapsedTime })
      }
    }, true)
  }
}

async function waitForArrival(page) {
  const events = await page.evaluate(async () => {
    const state = window.__elfosPitchFlight
    if (!state.ends.length) {
      await new Promise((resolveEnded, rejectEnded) => {
        const timer = window.setTimeout(() => { document.removeEventListener('animationend', onEnd, true); rejectEnded(new Error('The one-shot sleigh did not finish within 7.5 seconds.')) }, 7_500)
        function onEnd(event) {
          if (event.animationName === 'elfos-sleigh-arrival' && event.target?.getAttribute?.('data-testid') === 'hero-sleigh-flight') {
            window.clearTimeout(timer)
            document.removeEventListener('animationend', onEnd, true)
            resolveEnded()
          }
        }
        document.addEventListener('animationend', onEnd, true)
      })
    }
    return state
  })
  await expect(page.getByTestId('hero-sleigh-flight')).toHaveCount(0)
  if (events.starts.length !== 1 || events.ends.length !== 1 || events.iterations.length !== 0) throw new Error('The hero greeting must complete exactly one flight, without looping.')
  return events
}

async function assertNoReplay(page) {
  // Let the actual matchMedia change and its next paint commit, not a guessed sleep.
  await page.evaluate(() => new Promise((resolvePaint) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolvePaint))))
  await expect(page.getByTestId('hero-sleigh-flight')).toHaveCount(0)
  await expect(page.getByTestId('hero-sleigh-static')).toHaveCount(0)
  await expect(page.getByTestId('hero-stardust')).toHaveCount(0)
  const events = await page.evaluate(() => window.__elfosPitchFlight)
  if (events.starts.length !== 1 || events.ends.length !== 1 || events.iterations.length !== 0) throw new Error('Re-enabling motion replayed the sleigh greeting.')
}

// Recording-only DOM: no React state, app source, or demo fixtures are modified.
function installOverlay(initialChapter) {
  if (window.top !== window.self) return
  function install() {
    if (document.getElementById('elfos-pitch-overlay')) return
    const style = document.createElement('style')
    style.textContent = `
      #elfos-pitch-overlay { position:fixed; inset:0; width:100vw; height:100vh; margin:0; border:0; padding:0; background:transparent; overflow:visible; pointer-events:none; color:#f8f7ed; font-family:'DM Sans',sans-serif; }
      #elfos-pitch-overlay::backdrop { background:transparent; pointer-events:none; }
      #elfos-pitch-caption { position:absolute; left:268px; right:28px; bottom:24px; padding:17px 22px; border:1px solid #e2d09c55; border-radius:17px; background:#163f35f5; box-shadow:0 8px 35px #153e3320; }
      #elfos-pitch-caption strong { display:block; font-family:'Manrope',sans-serif; font-size:24px; line-height:1.25; font-weight:650; letter-spacing:-.6px; }
      #elfos-pitch-caption span { display:block; margin-top:7px; color:#d7e7d6; font-size:14px; line-height:1.4; }
      #elfos-pitch-pointer { position:absolute; left:-50px; top:-50px; width:21px; height:26px; filter:drop-shadow(0 2px 2px #0b2b2640); }
      .toast-region { bottom:135px !important; }
    `
    document.head.append(style)
    const overlay = document.createElement('div')
    overlay.id = 'elfos-pitch-overlay'
    overlay.setAttribute('popover', 'manual')
    overlay.setAttribute('aria-hidden', 'true')
    overlay.innerHTML = '<div id="elfos-pitch-caption"><strong></strong><span></span></div><svg id="elfos-pitch-pointer" viewBox="0 0 21 26"><path d="M2 1v21l5-6 4 8 4-2-4-8 8-1Z" fill="#fdfefb" stroke="#163f35" stroke-width="1.5" stroke-linejoin="round"/></svg>'
    document.body.append(overlay)
    const title = overlay.querySelector('strong')
    const subtitle = overlay.querySelector('span')
    const pointer = document.getElementById('elfos-pitch-pointer')
    window.__elfosPitchUpdate = (chapter) => {
      title.textContent = chapter.title
      subtitle.textContent = chapter.subtitle
      try { window.sessionStorage.setItem('__elfosPitchCaption', JSON.stringify(chapter)) } catch { /* The initial about:blank page has an opaque origin. */ }
    }
    window.__elfosPitchPointer = (x, y, click = false) => {
      pointer.style.left = `${x - 2}px`
      pointer.style.top = `${y - 2}px`
      if (click) pointer.animate([{ transform: 'scale(1)' }, { transform: 'scale(.83)' }, { transform: 'scale(1)' }], { duration: 230 })
    }
    document.addEventListener('mousemove', (event) => window.__elfosPitchPointer(event.clientX, event.clientY), { passive: true })
    document.addEventListener('mousedown', (event) => window.__elfosPitchPointer(event.clientX, event.clientY, true), { passive: true })
    let chapter = initialChapter
    try { chapter = JSON.parse(window.sessionStorage.getItem('__elfosPitchCaption')) || initialChapter } catch { /* Fresh session. */ }
    window.__elfosPitchUpdate(chapter)
    overlay.showPopover()
    let dialogCount = 0
    new MutationObserver(() => {
      const nextCount = document.querySelectorAll('dialog[open]').length
      if (nextCount !== dialogCount) {
        dialogCount = nextCount
        // Put the non-interactive caption above a newly opened native modal's backdrop.
        overlay.hidePopover()
        overlay.showPopover()
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true })
  else install()
}

async function launchBrowser() {
  const options = { headless: process.env.PITCH_HEADLESS !== '0' }
  if (process.env.CHROME_BIN) return chromium.launch({ ...options, executablePath: process.env.CHROME_BIN })
  try { return await chromium.launch({ ...options, channel: 'chrome' }) } catch (chromeError) {
    try { return await chromium.launch(options) } catch {
      throw new Error(`Chrome/Chromium could not launch. Install Chrome, set CHROME_BIN, or run npx playwright install chromium.\n${chromeError.message}`)
    }
  }
}

async function record(directory, report) {
  await ensureServer()
  browser = await launchBrowser()
  context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'no-preference', recordVideo: { dir: join(directory, 'raw'), size: VIEWPORT } })
  const openingChapter = checkOnly
    ? { ...CHAPTERS[0], subtitle: 'Built with OpenCode + GPT-6.1 Sol · Silent UI preflight, not a submission pitch' }
    : report.narration ? CHAPTERS[0] : { ...CHAPTERS[0], subtitle: 'Built with OpenCode + GPT-6.1 Sol · Silent capture: narration unavailable' }
  await context.addInitScript(installOverlay, openingChapter)
  await context.addInitScript(installFlightProbe)
  const pageCreatedAt = performance.now()
  const page = await context.newPage()
  video = page.video()
  page.setDefaultTimeout(6_000)
  page.setDefaultNavigationTimeout(15_000)
  page.on('pageerror', (error) => report.runtimeErrors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') report.runtimeErrors.push(`Console: ${message.text()}`) })
  page.on('response', (response) => { if (response.url().startsWith(BASE_URL) && response.status() >= 400) report.runtimeErrors.push(`HTTP ${response.status()}: ${response.url()}`) })
  captureTimer = setTimeout(() => { captureExceeded = true; void context.close().catch(() => {}) }, (checkOnly ? 60 : 171) * 1000)
  await page.goto(`${BASE_URL}/#overview`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.dash-hero img').evaluate((image) => image.decode())
  // Start at the first clean hero paint; do not wait out or restart the 4.8s flight.
  await page.evaluate(() => new Promise((resolvePaint) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolvePaint))))
  const start = performance.now()
  report.recordingOffsetSeconds = (start - pageCreatedAt) / 1000
  const hasFlight = await page.getByTestId('hero-sleigh-flight').count() === 1
  report.heroAnimation = { integrationAvailable: hasFlight, firstFrameActive: false, goldTrailVerified: false, arrivalVerified: false, reducedMotionStaticVerified: false, noReplayVerified: false }
  if (!hasFlight) {
    const priorEvents = await page.evaluate(() => window.__elfosPitchFlight)
    if (priorEvents.starts.length || priorEvents.ends.length) throw new Error('Startup hid the whole sleigh flight. Warm the server/assets and use a new capture; do not replay the app animation.')
    if (!checkOnly) throw new Error('ArrivalSleigh is not integrated in the production dashboard. A narrated animation pitch cannot be exported yet.')
    report.warnings.push('Hero test IDs are not integrated: only prior workflow checks ran. The refreshed hero smoke is incomplete.')
  } else {
    const initialFlight = await page.getByTestId('hero-sleigh-flight').evaluate((element) => {
      const animation = element.getAnimations({ subtree: true }).find((item) => item.animationName === 'elfos-sleigh-arrival')
      const timing = animation?.effect?.getComputedTiming()
      return { active: Boolean(animation && (animation.playState === 'running' || animation.pending) && Number(animation.currentTime || 0) < timing.endTime), iterations: timing?.iterations, endMilliseconds: timing?.endTime, reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches }
    })
    if (!initialFlight.active || initialFlight.iterations !== 1 || initialFlight.reducedMotion || initialFlight.endMilliseconds > 6_000) throw new Error('The opening must capture one active, finite hero flight with normal motion.')
    await expect(page.getByTestId('hero-stardust')).toBeVisible()
    const trailColor = await page.getByTestId('hero-stardust').evaluate((element) => window.getComputedStyle(element).color)
    const rgb = trailColor.match(/[\d.]+/g)?.map(Number)
    if (!rgb || !(rgb[0] > rgb[1] && rgb[1] > rgb[2] && rgb[0] > 160 && rgb[1] > 100)) throw new Error(`The visible sleigh trail is not the expected warm gold: ${trailColor}`)
    Object.assign(report.heroAnimation, { firstFrameActive: true, goldTrailVerified: true, trailColor, expectedDurationSeconds: initialFlight.endMilliseconds / 1000 })
  }

  async function at(second) {
    if (interrupted) throw new Error('Recording interrupted.')
    if (captureExceeded) throw new Error('The recording exceeded its hard capture cap.')
    if (checkOnly) return
    const remaining = start + second * 1000 - performance.now()
    if (remaining < -3_000) throw new Error(`The UI fell more than three seconds behind the narration at ${second}s. Fix the failing/slow action and record again.`)
    if (remaining > 0) await page.waitForTimeout(remaining) // Intentional on-screen reading time.
  }
  async function caption(chapter) { await page.evaluate((value) => window.__elfosPitchUpdate(value), chapter) }
  async function focus(selector, offset = 150) {
    await page.locator(selector).first().evaluate((element, settings) => {
      window.scrollTo({ top: Math.max(0, element.getBoundingClientRect().top + window.scrollY - settings.offset), behavior: settings.instant ? 'instant' : 'smooth' })
    }, { offset, instant: checkOnly })
  }
  function checkpoint(name) { report.checkpoints.push({ name, atSeconds: Number(((performance.now() - start) / 1000).toFixed(2)) }) }
  async function closeDialog(scope = page) {
    await page.keyboard.press('Escape')
    await expect(scope.getByRole('dialog')).toHaveCount(0)
  }

  await caption(openingChapter)
  checkpoint('Actual dashboard and illustration loaded')
  await at(6)
  if (hasFlight) {
    report.heroAnimation.events = await waitForArrival(page)
    report.heroAnimation.arrivalVerified = true
    checkpoint('One-shot hero sleigh flight and gold trail completed without looping')
  }
  await at(12)
  await page.locator('.dash-hero').hover()
  await at(22)
  await caption(CHAPTERS[1])
  await at(23)
  if (hasFlight) {
    await caption({ title: 'A little less motion. The same magic.', subtitle: 'Reduced-motion preference · A static sleigh · No moving golden trail' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const staticSleigh = page.getByTestId('hero-sleigh-static')
    await expect(staticSleigh).toBeVisible()
    await expect(page.getByTestId('hero-stardust')).toHaveCount(0)
    const staticState = await staticSleigh.evaluate((element) => ({ reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches, activeAnimations: element.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running' || animation.pending).length }))
    if (!staticState.reducedMotion || staticState.activeAnimations) throw new Error('Reduced motion must display an actually static sleigh.')
    report.heroAnimation.reducedMotionStaticVerified = true
    checkpoint('Reduced motion displayed the static hero sleigh')
  }
  await at(27)
  if (hasFlight) {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await assertNoReplay(page)
    await caption({ ...CHAPTERS[1], subtitle: 'Motion re-enabled without replay · Production pulse · Sleigh readiness · Daily priorities' })
  }
  await at(29)
  if (hasFlight) {
    await assertNoReplay(page)
    report.heroAnimation.noReplayVerified = true
    checkpoint('Re-enabling motion did not replay that document’s greeting')
  }
  await focus('.dash-metrics')
  await at(32)
  await focus('.dash-lower-grid', 125)
  await at(36)
  await page.getByRole('button', { name: 'Read the daily briefing', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'A very merry morning briefing', exact: true })).toBeVisible()
  checkpoint('Daily briefing opened')
  await at(40)
  await closeDialog()

  await at(43)
  await caption(CHAPTERS[2])
  await focus('.dash-nice-list', 220)
  await at(48)
  const task = page.getByRole('checkbox').first()
  await expect(task).not.toBeChecked()
  await task.check()
  await expect(task).toBeChecked()
  await expect(page.locator('.dash-task-counter')).toHaveText('2/4 done')
  checkpoint('Priority task completed with visible state change')
  await at(54)
  await task.hover()

  await at(60)
  await caption(CHAPTERS[3])
  await page.getByRole('link', { name: 'Toy workshop', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Toy batch board', exact: true })).toBeVisible()
  await at(67)
  await page.getByRole('button', { name: 'List view', exact: true }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await at(71)
  await page.getByLabel('Search toy batches', { exact: true }).pressSequentially('music', { delay: checkOnly ? 0 : 65 })
  await expect(page.getByRole('button', { name: /^View Melody music box, batch TB-/ })).toBeVisible()
  await at(74)
  await page.getByLabel('Toy category', { exact: true }).selectOption('wooden')
  await expect(page.locator('.workshop-result-count')).toHaveText('1 batch in this view')
  checkpoint('List view, matching search, and category filter verified')
  await at(77)
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click()
  await page.getByRole('button', { name: 'Board view', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Toy batch board', exact: true })).toBeVisible()

  await at(83)
  await caption(CHAPTERS[4])
  await page.getByRole('button', { name: 'Create batch', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'A new little wonder', exact: true })
  await expect(form).toBeVisible()
  await at(84.5)
  await form.getByLabel(/^Toy name/).pressSequentially(BATCH_NAME, { delay: checkOnly ? 0 : 55 })
  await at(86)
  await form.getByLabel('Toy category', { exact: true }).selectOption('wooden')
  await form.getByLabel(/^Quantity/).fill('120')
  await at(87)
  await form.getByLabel(/^Destination/).pressSequentially('Oslo, Norway', { delay: checkOnly ? 0 : 40 })
  await at(88)
  await form.getByLabel('Assigned elf', { exact: true }).selectOption('Holly Hearth')
  await form.getByLabel('Priority', { exact: true }).selectOption('high')
  await at(89.5)
  await form.getByRole('button', { name: 'Create batch', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(page.getByRole('article', { name: `${BATCH_NAME}, Queued`, exact: true })).toBeVisible()
  checkpoint('A new valid batch appeared in the queue')
  await at(94)
  await page.getByLabel('Search toy batches', { exact: true }).fill('Aurora')
  await at(100)
  await page.getByRole('button', { name: new RegExp(`^View ${BATCH_NAME}, batch TB-`) }).hover()

  await at(107)
  await caption(CHAPTERS[5])
  await page.getByRole('button', { name: new RegExp(`^View ${BATCH_NAME}, batch TB-`) }).click()
  const detail = page.getByRole('dialog', { name: BATCH_NAME, exact: true })
  await expect(detail).toBeVisible()
  await at(110)
  await detail.getByRole('button', { name: 'Start crafting', exact: true }).click()
  await expect(detail.locator('.status-pill')).toHaveText('In production')
  await at(113)
  await detail.getByRole('button', { name: 'Send to quality', exact: true }).click()
  await expect(detail.locator('.status-pill')).toHaveText('Quality check')
  await at(116)
  await detail.getByRole('button', { name: 'Mark ready', exact: true }).click()
  await expect(detail.locator('.status-pill')).toHaveText('Ready to go')
  checkpoint('Batch advanced through crafting and quality to ready')
  await at(119)
  await closeDialog()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Small hands. Big magic.', exact: true })).toBeVisible()
  await page.getByLabel('Search toy batches', { exact: true }).fill('Aurora')
  await expect(page.getByRole('article', { name: `${BATCH_NAME}, Ready to go`, exact: true })).toBeVisible()
  checkpoint('Reload preserved the newly created ready batch')
  await at(125)
  await caption({ title: 'A playful plan for Christmas Eve', subtitle: 'Demonstration data · Simulated route optimization · Not a live tracker' })
  await page.getByRole('link', { name: 'Wish map', exact: true }).click()
  await page.getByRole('button', { name: 'Optimize sleigh route', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Route optimized', exact: true })).toBeDisabled()
  checkpoint('Illustrative route optimization responded; no live-routing claim')

  await at(130)
  await caption(CHAPTERS[6])
  // New iframe/document and closing frames use the real static preference so the
  // pitch shows one opening flight, not another greeting in every new document.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate((url) => {
    const scene = document.createElement('div')
    scene.id = 'elfos-pitch-mobile-scene'
    scene.style.cssText = 'position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;justify-content:center;gap:95px;padding:0 70px 112px;background:radial-gradient(ellipse at 80% 15%,#e4efdf,transparent 70%),#f5f6ee;'
    const copy = document.createElement('div')
    copy.style.cssText = 'width:415px;color:#163f35;'
    copy.innerHTML = '<p style="font-size:12px;letter-spacing:2px;font-weight:700;color:#6c8568;">THE SAME LIVE PROTOTYPE</p><h2 style="font-family:Manrope,sans-serif;font-size:45px;line-height:1.15;letter-spacing:-1.6px;margin:20px 0;">Christmas magic,<br>in your pocket.</h2><p style="font-size:19px;line-height:1.75;color:#5d735e;">A real 390-pixel browser viewport.<br>Readable navigation.<br>The same locally saved demo batch.</p><p style="font-size:13px;color:#77866f;margin-top:32px;">Production framing — the interface itself is running ElfOS.</p>'
    const phone = document.createElement('div')
    phone.style.cssText = 'width:390px;height:844px;flex-shrink:0;border:8px solid #163f35;border-radius:28px;overflow:hidden;background:#fdfefb;box-sizing:content-box;box-shadow:0 25px 70px #163f3528;'
    const iframe = document.createElement('iframe')
    iframe.id = 'elfos-pitch-mobile'
    iframe.title = 'ElfOS live responsive viewport'
    iframe.style.cssText = 'display:block;width:390px;height:844px;border:0;'
    iframe.src = `${url}/#overview`
    phone.append(iframe)
    scene.append(copy, phone)
    document.body.append(scene)
  }, BASE_URL)
  const mobile = page.frameLocator('#elfos-pitch-mobile')
  await expect(mobile.getByRole('heading', { name: 'Good morning, Juniper', exact: true })).toBeVisible()
  const mobileFrame = await page.locator('#elfos-pitch-mobile').elementHandle().then((element) => element.contentFrame())
  await mobileFrame.evaluate(() => {
    document.addEventListener('mousemove', (event) => { const rect = window.frameElement.getBoundingClientRect(); window.parent.__elfosPitchPointer(rect.left + event.clientX, rect.top + event.clientY) }, { passive: true })
    document.addEventListener('mousedown', (event) => { const rect = window.frameElement.getBoundingClientRect(); window.parent.__elfosPitchPointer(rect.left + event.clientX, rect.top + event.clientY, true) }, { passive: true })
  })
  await at(133)
  await mobile.getByRole('button', { name: 'Open navigation', exact: true }).click()
  await expect(mobile.getByRole('link', { name: 'Toy workshop', exact: true })).toBeVisible()
  await at(136)
  await mobile.getByRole('link', { name: 'Toy workshop', exact: true }).click()
  await mobile.getByLabel('Search toy batches', { exact: true }).fill('Aurora')
  await at(140)
  await mobile.getByRole('button', { name: new RegExp(`^View ${BATCH_NAME}, batch TB-`) }).click()
  await expect(mobile.getByRole('dialog', { name: BATCH_NAME, exact: true }).locator('.status-pill')).toHaveText('Ready to go')
  checkpoint('Real narrow viewport navigation and saved batch detail verified')
  await at(145)
  await closeDialog(mobile)

  await at(149)
  await page.evaluate(() => document.getElementById('elfos-pitch-mobile-scene').remove())
  await caption(CHAPTERS[7])
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  checkpoint('Closing dashboard and persisted task state verified')
  await page.locator('.dash-hero').hover()
  await at(DURATION)
  report.timelineElapsedSeconds = (performance.now() - start) / 1000
  clearTimeout(captureTimer)
  await context.close()
  context = null
  report.video = checkOnly ? 'check-capture.webm' : 'pitch-silent.webm'
  await rename(await video.path(), join(directory, report.video))
  if (report.runtimeErrors.length) throw new Error(`Browser runtime/asset errors were captured:\n${report.runtimeErrors.join('\n')}`)
  report.captureSucceeded = true
}

async function exportPitch(ffmpeg, directory, report) {
  if (report.revision !== REVISION || report.sourceFootageReused !== false) throw new Error('Prior-version artifacts are read-only. This exporter accepts only a fresh Andrew animated recording from this recorder.')
  if (report.mode !== 'pitch' || !report.captureSucceeded || report.runtimeErrors.length) throw new Error('Only a successfully checked full recording can be exported. --check/--fast is not a submission video.')
  if (!report.heroAnimation?.firstFrameActive || !report.heroAnimation.goldTrailVerified || !report.heroAnimation.arrivalVerified || !report.heroAnimation.reducedMotionStaticVerified || !report.heroAnimation.noReplayVerified) throw new Error('The fresh flight, static fallback, and no-replay checks must pass before exporting this pitch.')
  const output = join(directory, OUTPUT_FILE)
  const sidecar = join(directory, 'elfos-pitch-andrew-animated.srt')
  for (const path of [output, sidecar]) {
    try { await access(path) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
    throw new Error(`An output already exists and will not be overwritten: ${path}`)
  }
  if (!report.narration?.timed || !report.captions?.canonicalTextPreserved) {
    // A retry gets a fresh subdirectory; preserve any earlier failed narration parts.
    const retryDirectory = await mkdtemp(join(directory, 'andrew-narration-retry-'))
    await copyFile(join(directory, 'pitch-narration.txt'), join(retryDirectory, 'pitch-narration.txt'), constants.COPYFILE_EXCL)
    useGeneratedNarration(report, await createNarration(retryDirectory, ffmpeg), directory, retryDirectory)
  }
  if (report.narration.voice !== VOICE || report.narration.segments?.length !== CHAPTERS.length || report.narration.durationSeconds !== DURATION || report.narration.postGenerationSpeedUp !== false) throw new Error('Exactly eight timed Microsoft Andrew neural chapters are required; no different-voice fallback is allowed.')
  await run(ffmpeg, [
    '-hide_banner', '-nostats', '-n', '-ss', String(report.recordingOffsetSeconds.toFixed(3)), '-i', join(directory, report.video),
    '-i', join(directory, report.narration.file), '-i', join(directory, report.captions.file),
    '-map', '0:v:0', '-map', '1:a:0', '-map', '2:s:0',
    '-vf', 'tpad=stop_mode=clone:stop_duration=2,setsar=1', '-t', String(DURATION), '-r', '30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '2',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-c:s', 'mov_text', '-disposition:s:0', '0',
    '-metadata:s:a:0', 'language=eng', '-metadata:s:s:0', 'language=eng', '-map_metadata', '-1', '-metadata', 'title=ElfOS — Less admin. More Christmas. (Andrew, animated greeting)',
    '-metadata', `comment=Fresh local ElfOS UI capture, including the one-shot sleigh and static fallback. AI voice: ${VOICE_CREDIT}, ${VOICE}, via Microsoft Edge online Read Aloud / unofficial edge-tts 7.4.1. Development: OpenCode + GPT-6.1 Sol; React, TypeScript, Vite, Vitest, Playwright.`,
    '-movflags', '+faststart', output,
  ], { timeout: 120_000 })
  await run(ffmpeg, ['-hide_banner', '-v', 'error', '-xerror', '-i', output, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], { timeout: 60_000 })
  const inspection = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', output, '-vn', '-sn', '-af', 'volumedetect', '-f', 'null', '-'], { timeout: 60_000 })
  const duration = inspection.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!duration || !/Video: h264/.test(inspection.stderr) || !/1440x1000/.test(inspection.stderr) || !/Audio: aac/.test(inspection.stderr) || !/Subtitle: mov_text/.test(inspection.stderr)) throw new Error('The exported MP4 did not report the expected 1440×1000 H.264, AAC, and caption streams.')
  const seconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
  if (seconds > DURATION + 0.1 || seconds >= 180 || seconds < DURATION - 0.5) throw new Error(`Unexpected exported runtime: ${seconds}s; expected 160s and strictly under 3:00.`)
  const meanVolumeDb = Number(inspection.stderr.match(/mean_volume:\s*([\d.-]+) dB/)?.[1])
  const peakVolumeDb = Number(inspection.stderr.match(/max_volume:\s*([\d.-]+) dB/)?.[1])
  if (!Number.isFinite(meanVolumeDb) || !Number.isFinite(peakVolumeDb) || meanVolumeDb <= -35 || peakVolumeDb >= 0) throw new Error('Andrew narration must be non-silent and must not clip.')
  await copyFile(join(directory, report.captions.file), sidecar, constants.COPYFILE_EXCL)
  delete report.failure
  report.export = { file: OUTPUT_FILE, sidecar: 'elfos-pitch-andrew-animated.srt', durationSeconds: seconds, videoCodec: 'H.264', audioCodec: 'AAC', voice: VOICE, voiceCredit: VOICE_CREDIT, meanVolumeDb, peakVolumeDb, fullDecodePassed: true, captions: 'Actual word-boundary English captions, selectable plus sidecar', humanReviewCompleted: false }
  console.log(`Fresh MP4 with ${VOICE_CREDIT} narration created: ${output}\nRuntime: ${seconds}s. Watch the whole file before submitting. Stable copies/deployment are the parent's responsibility; no upload or public URL was created.`)
}

let directory
let report
let writeReportAllowed = false
try {
  const ffmpeg = checkOnly ? null : await findFfmpeg()
  if (interrupted) throw new Error('Recording interrupted.')
  if (exportDirectory) {
    directory = exportDirectory
    report = JSON.parse(await readFile(join(directory, 'recording-report.json'), 'utf8'))
    if (report.revision !== REVISION || report.sourceFootageReused !== false) throw new Error('This is a prior-version or unrelated directory. It is read-only; make a new animated Andrew capture instead.')
    writeReportAllowed = true
    if (!ffmpeg) throw new Error('FFmpeg is unavailable. Set FFMPEG_BIN to a full executable or provide ffmpeg-static, then retry --export.')
    await exportPitch(ffmpeg, directory, report)
  } else {
    const artifactRoot = resolve(ROOT, process.env.PITCH_OUTPUT_DIR || 'artifacts')
    await mkdir(artifactRoot, { recursive: true })
    // Atomic unique creation also handles simultaneous runs or a frozen system clock.
    directory = await mkdtemp(join(artifactRoot, `${checkOnly ? 'pitch-check' : 'pitch-andrew-animated'}-${new Date().toISOString().replace(/[:.]/g, '-')}-`))
    writeReportAllowed = true
    await copyFile(join(ROOT, 'scripts/pitch-narration.txt'), join(directory, 'pitch-narration.txt'), constants.COPYFILE_EXCL)
    await copyFile(join(ROOT, 'scripts/pitch-captions.srt'), join(directory, 'pitch-captions-draft.srt'), constants.COPYFILE_EXCL)
    report = { schema: 2, revision: REVISION, mode: checkOnly ? 'check' : 'pitch', source: BASE_URL, sourceFootageReused: false, viewport: VIEWPORT, targetSeconds: DURATION, captureSucceeded: false, checkpoints: [], runtimeErrors: [], warnings: [] }
    if (!checkOnly) {
      const paragraphs = (await readFile(join(directory, 'pitch-narration.txt'), 'utf8')).trim().split(/\n\s*\n/).map((paragraph) => paragraph.trim())
      if (paragraphs.length !== CHAPTERS.length) throw new Error('pitch-narration.txt must contain exactly eight paragraphs, one per timed chapter.')
      if (!ffmpeg) report.warnings.push('FFmpeg unavailable: Andrew WAV generation/export cannot run. Silent capture and draft captions only; no final MP4 will be claimed.')
      try { useGeneratedNarration(report, await createNarration(directory, ffmpeg), directory) } catch (error) {
        report.warnings.push(`Andrew generation failed: ${error.message}. No different voice will be used. Capture remains silent; text, draft captions, and any partial neural outputs are retained.`)
      }
    }
    console.log(`${checkOnly ? 'UI preflight (no timed holds or narration)' : 'Recording a 2:40 pitch'} → ${relative(ROOT, directory)}`)
    await record(directory, report)
    if (checkOnly) {
      if (!report.heroAnimation.arrivalVerified) {
        console.log(`Prior workflow smoke passed, but refreshed hero checks are PENDING integration: ${join(directory, report.video)}. Not a complete animated-pitch preflight.`)
        process.exitCode = 2
      } else console.log(`UI preflight passed, including flight/static/no-replay: ${join(directory, report.video)}. This is a short silent diagnostic capture, not the pitch.`)
    }
    else if (ffmpeg && report.narration) await exportPitch(ffmpeg, directory, report)
    else console.log(`SILENT CAPTURE ONLY: ${join(directory, report.video)}\nNarration assets/draft captions: ${directory}\nNo final narrated video was created. Fix Andrew's Python/network/FFmpeg prerequisites, then use npm run pitch:record -- --export "${relative(ROOT, directory)}". A retry preserves earlier partial assets.`)
  }
} catch (error) {
  if (report && writeReportAllowed) report.failure = error.stack || error.message
  console.error(error.message)
  process.exitCode = interrupted ? 130 : 1
} finally {
  clearTimeout(captureTimer)
  if (context) await context.close().catch(() => {})
  if (video && directory && report && !report.video) {
    try { report.video = 'failed-capture.webm'; await rename(await video.path(), join(directory, report.video)) } catch { /* A browser launch may fail before a video exists. */ }
  }
  if (browser) await browser.close().catch(() => {})
  await stopServer()
  if (report && directory && writeReportAllowed) {
    if (captureExceeded) report.failure = 'Hard capture-duration cap reached.'
    await writeFile(join(directory, 'recording-report.json'), `${JSON.stringify(report, null, 2)}\n`).catch((error) => console.error(`Could not save recording report: ${error.message}`))
    for (const warning of report.warnings || []) console.warn(warning)
  }
  process.removeListener('SIGINT', interrupt)
  process.removeListener('SIGTERM', interrupt)
}
