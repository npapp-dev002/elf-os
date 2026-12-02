/* global document */
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { verifyMinigame } from './lib/verify-minigame.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const port = Number(process.env.PRODUCTION_TEST_PORT || 4174)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PRODUCTION_TEST_PORT must be an integer between 1024 and 65535.')
const origin = `http://127.0.0.1:${port}`
const basePath = process.argv[2] || process.env.PRODUCTION_TEST_BASE_PATH || '/'
if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(basePath)) throw new Error('The production base must be a slash-delimited path such as / or /elf-os/.')
const url = `${origin}${basePath}`
const routes = [
  ['overview', 'Good morning, Juniper'],
  ['workshop', 'Small hands. Big magic.'],
  ['wishes', 'Every wish has a destination.'],
  ['team', 'Good things happen together.'],
  ['settings', 'Make yourself at ho-ho-home.'],
  ['minigame', 'Snowline Chase'],
]
const report = { timestamp: new Date().toISOString(), source: 'Built dist/ served by Vite preview', basePath, pages: [], checks: [], browserErrors: [], externalRequests: [], succeeded: false }
let server
let browser

async function startPreview() {
  server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--base', basePath, '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`Production preview did not start.\n${output}`)), 15_000)
    server.once('error', (error) => { clearTimeout(timer); reject(error) })
    server.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Production preview exited with ${code}. A busy port is not a reason to kill another server.\n${output}`)) })
    const consume = (data) => {
      output = (output + data).slice(-8000)
      if (output.includes(url)) { clearTimeout(timer); resolve() }
    }
    server.stdout.on('data', consume)
    server.stderr.on('data', consume)
  })
}

async function stopPreview() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  await new Promise((resolve) => {
    const timer = setTimeout(() => server.kill('SIGKILL'), 5000)
    server.once('close', () => { clearTimeout(timer); resolve() })
    server.kill('SIGTERM')
  })
}

try {
  await startPreview()
  browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const fontRequests = []
  const gameScripts = []
  context.on('request', (request) => {
    const requestUrl = request.url()
    if (/^https?:/.test(requestUrl) && new URL(requestUrl).origin !== origin) report.externalRequests.push(requestUrl)
    if (request.resourceType() === 'font') fontRequests.push(requestUrl)
    if (request.resourceType() === 'script' && /\/Minigame[-.].*\.js(?:\?|$)/.test(requestUrl)) gameScripts.push(requestUrl)
  })
  page.on('pageerror', (error) => report.browserErrors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) report.browserErrors.push(`HTTP ${response.status()}: ${response.url()}`)
  })

  for (const [route, heading] of routes) {
    if (route === 'minigame') expect(gameScripts, 'The ordinary built workspace must not eagerly load the 3D game').toEqual([])
    await page.goto(`${url}#${route}`)
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible()
    if (route === 'minigame') await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled()
    await page.evaluate(async () => { await document.fonts.ready })
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(audit.violations, `Production #${route} accessibility violations`).toEqual([])
    report.pages.push({ route, axeViolations: 0 })
  }
  expect(gameScripts.length, 'Positive control: visiting the minigame loads its built lazy module').toBeGreaterThan(0)
  report.checks.push('All six built pages load with zero axe WCAG 2.1 A/AA violations; the 3D module loads only on Minigame')

  await page.goto(`${url}#workshop`)
  await page.getByRole('button', { name: 'Create batch', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'A new little wonder', exact: true })
  const name = 'Production smoke sleigh bear'
  await expect(form).toBeVisible()
  await form.getByRole('textbox', { name: 'Toy name', exact: true }).fill(name)
  await form.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('27')
  await form.getByRole('textbox', { name: 'Destination', exact: true }).fill('Bergen, Norway')
  await form.getByRole('button', { name: 'Create batch', exact: true }).click()
  await expect(form).toBeHidden()
  for (const [stage, action, nextStage] of [
    ['Queued', 'Start crafting', 'In production'],
    ['In production', 'Send to quality', 'Quality check'],
    ['Quality check', 'Mark ready', 'Ready to go'],
  ]) {
    await page.getByRole('article', { name: `${name}, ${stage}`, exact: true }).getByRole('button', { name: `${action}: ${name}`, exact: true }).click()
    await expect(page.getByRole('article', { name: `${name}, ${nextStage}`, exact: true })).toBeVisible()
  }
  await page.reload()
  await expect(page.getByRole('article', { name: `${name}, Ready to go`, exact: true })).toBeVisible()
  report.checks.push('Create, all three production transitions, and reload persistence work in the built app')

  await page.goto(`${url}#overview`)
  const task = page.getByRole('checkbox').first()
  await task.check()
  await page.reload()
  await expect(task).toBeChecked()
  report.checks.push('Task completion persists in the built app')

  await page.getByRole('button', { name: 'Search ElfOS', exact: true }).click()
  const search = page.getByRole('dialog', { name: 'Find a little magic', exact: true })
  await search.getByLabel('Search everything', { exact: true }).fill(name)
  await expect(search.getByText(name, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toBeHidden()
  report.checks.push('Global search finds the saved batch and closes with one Escape')

  report.minigame = await verifyMinigame(page, url, join(root, basePath === '/' ? 'artifacts/production-minigame.png' : 'artifacts/production-pages-minigame.png'))
  report.checks.push('Real built WebGL2 game: radar, neighborhood restoration, local rewards/unlocked paint, adjustable HUD/touch, graphics quality, default-off sound, candy combat, HP/gameover, levels, manual resume, cleanup, and unchanged workspace')

  expect(fontRequests.some((request) => request.includes('dm-sans'))).toBe(true)
  expect(fontRequests.some((request) => request.includes('manrope'))).toBe(true)
  expect(report.externalRequests, 'The built app must not request a third-party resource').toEqual([])
  expect(report.browserErrors, 'The built app must not have runtime or missing-asset errors').toEqual([])
  report.checks.push('Bundled fonts load locally; no third-party requests, missing assets, or browser exceptions')
  report.succeeded = true
  console.log('Production verification passed: six accessible pages, real 3D gameplay, workflow, persistence, search, local fonts, and zero browser errors.')
} catch (error) {
  report.failure = error.stack || error.message
  console.error(error.message)
  process.exitCode = 1
} finally {
  if (browser) await browser.close()
  await stopPreview()
  await mkdir(join(root, 'artifacts'), { recursive: true })
  await writeFile(join(root, basePath === '/' ? 'artifacts/production-check.json' : 'artifacts/production-pages-check.json'), `${JSON.stringify(report, null, 2)}\n`)
}
