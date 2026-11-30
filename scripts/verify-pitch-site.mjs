/* global document */
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const hosted = process.argv[2]?.startsWith('https://') ? process.argv[2] : null
const origin = 'http://127.0.0.1:5190'
const url = hosted || `${origin}/pitch/`
const report = { url, authenticated: false, results: [], errors: [], succeeded: false }
let server

async function startServer() {
  if (hosted) return
  const prepared = JSON.parse(await readFile(join(root, 'artifacts/pitch-watch-preparation.json'), 'utf8'))
  server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), prepared.output, '--host', '127.0.0.1', '--port', '5190', '--strictPort', '--clearScreen', 'false'], { cwd: root, env: { ...process.env, ELFOS_VITE_CACHE_DIR: 'node_modules/.vite-watch-page' }, stdio: ['ignore', 'pipe', 'pipe'] })
  await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`Watch preview did not start.\n${output}`)), 20_000)
    server.once('error', (error) => { clearTimeout(timer); reject(error) })
    server.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Watch preview exited ${code}.\n${output}`)) })
    const consume = (data) => { output = (output + data).slice(-8000); if (output.includes(`${origin}/`)) { clearTimeout(timer); resolve() } }
    server.stdout.on('data', consume)
    server.stderr.on('data', consume)
  })
}

async function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  await new Promise((resolve) => {
    const timer = setTimeout(() => server.kill('SIGKILL'), 5000)
    server.once('close', () => { clearTimeout(timer); resolve() })
    server.kill('SIGTERM')
  })
}

try {
  await startServer()
  for (const [name, engine, width, height] of [
    ['chromium', chromium, 1440, 1000], ['firefox', firefox, 1440, 1000], ['webkit', webkit, 1440, 1000],
    ['mobile-chromium', chromium, 390, 844], ['mobile-webkit', webkit, 390, 844],
  ]) {
    const browser = await engine.launch()
    try {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'en-US' })
      expect(await context.cookies()).toEqual([])
      const page = await context.newPage()
      page.on('pageerror', (error) => report.errors.push(`${name}: ${error.message}`))
      const response = await page.goto(url)
      expect(response?.status()).toBe(200)
      await expect(page.getByRole('heading', { level: 1, name: /^Less admin/ })).toBeVisible()
      await expect.poll(() => page.locator('video').evaluate((video) => video.duration), { timeout: 20_000 }).toBe(160)
      expect(await page.locator('video').evaluate((video) => video.paused)).toBe(true)
      expect(await page.locator('video').evaluate((video) => video.currentTime)).toBe(0)
      await page.getByRole('button', { name: 'Play the pitch', exact: true }).click()
      await expect.poll(() => page.locator('video').evaluate((video) => video.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.8)
      await expect.poll(() => page.locator('track').evaluate((track) => track.readyState), { timeout: 10_000 }).toBe(2)
      expect(await page.locator('#english-captions').evaluate((track) => track.track.mode)).toBe('showing')
      expect(await page.locator('#english-captions').evaluate((track) => track.track.cues.length)).toBe(39)
      await page.getByRole('button', { name: 'Pause the pitch', exact: true }).click()
      expect(await page.locator('video').evaluate((video) => video.paused)).toBe(true)
      await expect(page.getByRole('link', { name: 'Download MP4', exact: true })).toHaveAttribute('download', 'elfos-pitch-andrew-animated.mp4')
      await page.getByText('Read the pitch transcript', { exact: true }).click()
      await expect(page.locator('.transcript-copy')).toContainText('OpenCode')
      await expect(page.locator('.transcript-copy')).toContainText('static sleigh')
      await expect(page.locator('#playback-error')).toBeHidden()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
      await page.evaluate(async () => { await document.fonts.ready })
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(audit.violations, `${name} watch-page accessibility`).toEqual([])
      const screenshots = hosted ? 'pitch-watch-public' : 'pitch-watch-local'
      if (name === 'chromium') await page.screenshot({ path: join(root, `artifacts/${screenshots}.png`), fullPage: true })
      report.results.push({ name, durationSeconds: 160, playbackVerified: true, captions: 39, noAutoplay: true, transcript: true, noHorizontalOverflow: true, axeViolations: 0 })
    } finally { await browser.close() }
  }
  expect(report.errors).toEqual([])
  report.succeeded = true
  console.log(`Watch page verified in five unauthenticated browser contexts: ${url}`)
} catch (error) {
  report.failure = error.stack || error.message
  console.error(error.message)
  process.exitCode = 1
} finally {
  await stopServer()
  await mkdir(join(root, 'artifacts'), { recursive: true })
  await writeFile(join(root, hosted ? 'artifacts/pitch-watch-hosted-check.json' : 'artifacts/pitch-watch-local-check.json'), `${JSON.stringify(report, null, 2)}\n`)
}
