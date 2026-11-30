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
const VOICE = process.env.PITCH_VOICE || 'Samantha'
const require = createRequire(import.meta.url)
const ownedChildren = new Set()

const CHAPTERS = [
  { start: 0, end: 22, title: 'ElfOS · Less admin. More Christmas.', subtitle: `Built with OpenCode + GPT-6.1 Sol · React / TypeScript / Vite · Vitest / Playwright · AI voice: ${VOICE}` },
  { start: 22, end: 43, title: 'A calmer start to the day', subtitle: 'Personal greeting · Production pulse · Sleigh readiness · A warm daily briefing' },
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
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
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

// `say` writes AIFF/AIFC. Reading COMM avoids needing a separate ffprobe package.
async function aiffDuration(path) {
  const bytes = await readFile(path)
  if (bytes.toString('ascii', 0, 4) !== 'FORM' || !['AIFF', 'AIFC'].includes(bytes.toString('ascii', 8, 12))) throw new Error(`Expected an AIFF narration file: ${path}`)
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset + 4)
    if (bytes.toString('ascii', offset, offset + 4) === 'COMM' && size >= 18 && offset + 26 <= bytes.length) {
      const data = offset + 8
      const frames = bytes.readUInt32BE(data + 2)
      const exponent = (bytes.readUInt16BE(data + 8) & 0x7fff) - 16383
      const significand = bytes.readUInt32BE(data + 10) / 2 ** 31 + bytes.readUInt32BE(data + 14) / 2 ** 63
      const rate = significand * 2 ** exponent
      if (!Number.isFinite(rate) || rate <= 0 || frames <= 0) break
      return frames / rate
    }
    offset += 8 + size + (size % 2)
  }
  throw new Error(`Could not read narration duration: ${path}`)
}

async function composeNarration(ffmpeg, directory, narration) {
  const inputs = narration.segments.flatMap((segment) => ['-i', join(directory, segment.file)])
  const filters = narration.segments.map((segment, index) => {
    const length = segment.end - segment.start
    // Speed up only as much as needed. Never truncate spoken words to fit a chapter.
    const tempo = Math.max(1, segment.durationSeconds / (length - 0.65))
    if (tempo > 1.6) throw new Error(`Narration chapter ${index + 1} needs an unintelligible speed-up. Use a faster PITCH_SPEECH_RATE.`)
    segment.tempo = Number(tempo.toFixed(6))
    return `[${index}:a]atempo=${segment.tempo},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=mono,adelay=180:all=1,apad,atrim=duration=${length},asetpts=PTS-STARTPTS[a${index}]`
  })
  filters.push(`${narration.segments.map((_, index) => `[a${index}]`).join('')}concat=n=8:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[narration]`)
  await run(ffmpeg, ['-hide_banner', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[narration]', '-t', String(DURATION), '-c:a', 'pcm_s16be', '-ar', '48000', join(directory, 'pitch-narration.aiff')])
  narration.timed = true
  narration.file = 'pitch-narration.aiff'
  narration.durationSeconds = await aiffDuration(join(directory, narration.file))
  delete narration.alignmentError
}

async function createNarration(directory, paragraphs, ffmpeg) {
  const rate = Number(process.env.PITCH_SPEECH_RATE || 120)
  if (!Number.isInteger(rate) || rate < 100 || rate > 200) throw new Error('PITCH_SPEECH_RATE must be an integer from 100 to 200.')
  await access('/usr/bin/say', constants.X_OK)
  const narration = { kind: 'AI-generated local macOS TTS', voice: VOICE, rate, timed: false, segments: [] }
  await mkdir(join(directory, 'narration-parts'))
  for (const [index, paragraph] of paragraphs.entries()) {
    const stem = `narration-parts/${String(index + 1).padStart(2, '0')}`
    await writeFile(join(directory, `${stem}.txt`), `${paragraph}\n`)
    await run('/usr/bin/say', ['-v', VOICE, '-r', String(rate), '-o', join(directory, `${stem}.aiff`), '-f', join(directory, `${stem}.txt`)], { timeout: 30_000 })
    narration.segments.push({ start: CHAPTERS[index].start, end: CHAPTERS[index].end, file: `${stem}.aiff`, durationSeconds: await aiffDuration(join(directory, `${stem}.aiff`)) })
  }
  if (ffmpeg) {
    try { await composeNarration(ffmpeg, directory, narration) } catch (error) { narration.alignmentError = error.message }
  }
  if (!narration.timed) {
    // Useful standalone audio without an encoder. --export later aligns the retained parts.
    await run('/usr/bin/say', ['-v', VOICE, '-r', String(rate), '-o', join(directory, 'pitch-narration.aiff'), '-f', join(directory, 'pitch-narration.txt')], { timeout: 30_000 })
    narration.file = 'pitch-narration.aiff'
    narration.durationSeconds = await aiffDuration(join(directory, narration.file))
  }
  return narration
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
  context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: 'light', recordVideo: { dir: join(directory, 'raw'), size: VIEWPORT } })
  const openingChapter = checkOnly
    ? { ...CHAPTERS[0], subtitle: 'Built with OpenCode + GPT-6.1 Sol · Silent UI preflight, not a submission pitch' }
    : report.narration ? CHAPTERS[0] : { ...CHAPTERS[0], subtitle: 'Built with OpenCode + GPT-6.1 Sol · Silent capture: narration unavailable' }
  await context.addInitScript(installOverlay, openingChapter)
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
  if (!checkOnly) await page.waitForTimeout(600) // A deliberate clean opening frame, not a readiness poll.
  const start = performance.now()
  report.recordingOffsetSeconds = (start - pageCreatedAt) / 1000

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
  await at(12)
  await page.locator('.dash-hero').hover()
  await at(22)
  await caption(CHAPTERS[1])
  await at(27)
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
  if (report.mode !== 'pitch' || !report.captureSucceeded || report.runtimeErrors.length) throw new Error('Only a successfully checked full recording can be exported. --check/--fast is not a submission video.')
  if (report.narration?.segments?.length !== CHAPTERS.length) throw new Error('The eight narration parts are missing. The silent recording and narration text remain available.')
  if (!report.narration.timed) await composeNarration(ffmpeg, directory, report.narration)
  const output = join(directory, 'elfos-pitch.mp4')
  await run(ffmpeg, [
    '-hide_banner', '-y', '-ss', String(report.recordingOffsetSeconds.toFixed(3)), '-i', join(directory, report.video),
    '-i', join(directory, report.narration.file), '-i', join(directory, 'pitch-captions.srt'),
    '-map', '0:v:0', '-map', '1:a:0', '-map', '2:s:0',
    '-vf', 'tpad=stop_mode=clone:stop_duration=2,setsar=1', '-t', String(DURATION), '-r', '30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '2',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-c:s', 'mov_text', '-disposition:s:0', '0',
    '-metadata:s:s:0', 'language=eng', '-map_metadata', '-1', '-metadata', 'title=ElfOS — Less admin. More Christmas.',
    '-metadata', `comment=Actual local UI recording. AI voice: macOS ${report.narration.voice}. Development: OpenCode + GPT-6.1 Sol.`,
    '-movflags', '+faststart', output,
  ], { timeout: 120_000 })
  const inspection = await run(ffmpeg, ['-hide_banner', '-i', output], { allowFailure: true, timeout: 15_000 })
  const duration = inspection.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!duration || !/Video: h264/.test(inspection.stderr) || !/Audio: aac/.test(inspection.stderr)) throw new Error('The exported MP4 did not report the expected H.264 video and AAC audio streams.')
  const seconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
  if (seconds > DURATION + 0.1 || seconds >= 180 || seconds < DURATION - 0.5) throw new Error(`Unexpected exported runtime: ${seconds}s; expected 160s and strictly under 3:00.`)
  delete report.failure
  report.export = { file: 'elfos-pitch.mp4', durationSeconds: seconds, videoCodec: 'H.264', audioCodec: 'AAC', captions: 'Selectable English subtitle track plus SRT sidecar', humanReviewCompleted: false }
  console.log(`MP4 with AI narration created: ${output}\nRuntime: ${seconds}s. Watch the whole file before submitting. No upload or public URL was created.`)
}

let directory
let report
try {
  const ffmpeg = checkOnly ? null : await findFfmpeg()
  if (interrupted) throw new Error('Recording interrupted.')
  if (exportDirectory) {
    directory = exportDirectory
    report = JSON.parse(await readFile(join(directory, 'recording-report.json'), 'utf8'))
    if (!ffmpeg) throw new Error('FFmpeg is unavailable. Set FFMPEG_BIN to a full executable or provide ffmpeg-static, then retry --export.')
    await exportPitch(ffmpeg, directory, report)
  } else {
    const artifactRoot = resolve(ROOT, process.env.PITCH_OUTPUT_DIR || 'artifacts')
    await mkdir(artifactRoot, { recursive: true })
    // Atomic unique creation also handles simultaneous runs or a frozen system clock.
    directory = await mkdtemp(join(artifactRoot, `${checkOnly ? 'pitch-check' : 'pitch'}-${new Date().toISOString().replace(/[:.]/g, '-')}-`))
    await copyFile(join(ROOT, 'scripts/pitch-narration.txt'), join(directory, 'pitch-narration.txt'))
    await copyFile(join(ROOT, 'scripts/pitch-captions.srt'), join(directory, 'pitch-captions.srt'))
    report = { schema: 1, mode: checkOnly ? 'check' : 'pitch', source: BASE_URL, viewport: VIEWPORT, targetSeconds: DURATION, captureSucceeded: false, checkpoints: [], runtimeErrors: [], warnings: [] }
    if (!checkOnly) {
      const paragraphs = (await readFile(join(directory, 'pitch-narration.txt'), 'utf8')).trim().split(/\n\s*\n/).map((paragraph) => paragraph.trim())
      if (paragraphs.length !== CHAPTERS.length) throw new Error('pitch-narration.txt must contain exactly eight paragraphs, one per timed chapter.')
      if (!ffmpeg) report.warnings.push('FFmpeg unavailable: a silent WebM and untimed standalone AI narration will be saved. No final MP4 will be claimed.')
      try { report.narration = await createNarration(directory, paragraphs, ffmpeg) } catch (error) {
        report.warnings.push(`AI narration could not be generated: ${error.message}. Capture will remain silent; the narration text and captions are available.`)
      }
    }
    console.log(`${checkOnly ? 'UI preflight (no timed holds or narration)' : 'Recording a 2:40 pitch'} → ${relative(ROOT, directory)}`)
    await record(directory, report)
    if (checkOnly) console.log(`UI preflight passed: ${join(directory, report.video)}. This is a short diagnostic capture, not the pitch.`)
    else if (ffmpeg && report.narration) await exportPitch(ffmpeg, directory, report)
    else console.log(`SILENT CAPTURE ONLY: ${join(directory, report.video)}\nNarration/captions: ${directory}\nNo final narrated video was created. See docs/video-production.md; after providing FFmpeg, use npm run pitch:record -- --export "${relative(ROOT, directory)}".`)
  }
} catch (error) {
  if (report) report.failure = error.stack || error.message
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
  if (report && directory) {
    if (captureExceeded) report.failure = 'Hard capture-duration cap reached.'
    await writeFile(join(directory, 'recording-report.json'), `${JSON.stringify(report, null, 2)}\n`).catch((error) => console.error(`Could not save recording report: ${error.message}`))
    for (const warning of report.warnings || []) console.warn(warning)
  }
  process.removeListener('SIGINT', interrupt)
  process.removeListener('SIGTERM', interrupt)
}
