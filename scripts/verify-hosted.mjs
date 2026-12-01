/* global document, window */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { verifyMinigame } from './lib/verify-minigame.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const target = new URL(process.argv[2] || 'https://npapp-dev002.github.io/elf-os/')
if (target.protocol !== 'https:') throw new Error('Hosted verification expects a public HTTPS URL.')
target.hash = ''
target.search = ''
if (!target.pathname.endsWith('/')) target.pathname += '/'
const base = target.href
const routes = [
  ['overview', 'Good morning, Juniper'],
  ['workshop', 'Small hands. Big magic.'],
  ['wishes', 'Every wish has a destination.'],
  ['team', 'Good things happen together.'],
  ['settings', 'Make yourself at ho-ho-home.'],
  ['minigame', 'Snowline Chase'],
]
const report = { timestamp: new Date().toISOString(), url: base, unauthenticated: true, pages: [], checks: [], browserErrors: [], externalRequests: [], succeeded: false }
const browser = await chromium.launch()

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  expect(await context.cookies()).toEqual([])
  const page = await context.newPage()
  const gameScripts = []
  context.on('request', (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== target.origin) report.externalRequests.push(request.url())
    if (request.resourceType() === 'script' && /\/Minigame[-.].*\.js(?:\?|$)/.test(request.url())) gameScripts.push(request.url())
  })
  page.on('pageerror', (error) => report.browserErrors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) report.browserErrors.push(`HTTP ${response.status()}: ${response.url()}`)
  })

  for (const [route, heading] of routes) {
    if (route === 'minigame') expect(gameScripts, 'The ordinary hosted workspace must not eagerly load the 3D game').toEqual([])
    await page.goto(`${base}#${route}`)
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible()
    if (route === 'minigame') await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled()
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode())) })
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(result.violations, `Hosted #${route} accessibility violations`).toEqual([])
    report.pages.push({ route, imagesDecoded: true, axeViolations: 0 })
  }
  expect(gameScripts.length, 'Positive control: visiting the hosted minigame loads its lazy module').toBeGreaterThan(0)
  report.checks.push('All six public pages are accessible; the 3D game is lazy-loaded')

  await page.goto(`${base}#overview`)
  const initialToyCount = Number((await page.locator('.dash-metric--toys .dash-metric-value').innerText()).replaceAll(',', ''))
  const task = page.getByRole('checkbox').first()
  await task.check()
  await page.reload()
  await expect(task).toBeChecked()
  report.checks.push('Task completion survives a hosted reload')

  await page.getByRole('link', { name: 'Toy workshop', exact: true }).click()
  await page.getByRole('button', { name: 'Create batch', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'A new little wonder', exact: true })
  const name = 'Public Pages verification bear'
  await form.getByRole('textbox', { name: 'Toy name', exact: true }).fill(name)
  await form.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('9')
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
  report.checks.push('Batch creation, all production stages, and persistence work on the public site')

  await page.getByRole('button', { name: 'View Polar cuddle bear, batch TB-2401', exact: true }).click()
  const detail = page.getByRole('dialog', { name: 'Polar cuddle bear', exact: true })
  await detail.locator('img').evaluate((image) => image.decode())
  await page.keyboard.press('Escape')
  await expect(detail).toBeHidden()
  await page.getByRole('button', { name: 'Search ElfOS', exact: true }).click()
  const palette = page.getByRole('dialog', { name: 'Find a little magic', exact: true })
  await palette.getByLabel('Search everything', { exact: true }).fill(name)
  await expect(palette.getByText(name, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.locator('.dash-metric--toys .dash-metric-value')).toHaveText((initialToyCount + 9).toLocaleString('en-US'))
  await page.screenshot({ path: join(root, 'artifacts/public-pages-overview.png'), fullPage: true, animations: 'disabled' })
  report.checks.push('Detail artwork, global search, Escape dismissal, and dashboard totals work')

  report.minigame = await verifyMinigame(page, base, join(root, 'artifacts/public-pages-minigame.png'))
  report.checks.push('Public WebGL2 driving, gift delivery, goblin tagging, pause, overlays, restart, cleanup, and workspace isolation work')

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const mobile = await mobileContext.newPage()
  mobile.on('pageerror', (error) => report.browserErrors.push(error.message))
  await mobile.goto(`${base}#overview`)
  await mobile.getByRole('button', { name: 'Open navigation', exact: true }).click()
  await mobile.getByRole('link', { name: 'Toy workshop', exact: true }).click()
  await expect(mobile.getByRole('heading', { name: 'Small hands. Big magic.', exact: true })).toBeVisible()
  expect(await mobile.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(1)
  report.checks.push('A fresh 390px browser can navigate without horizontal overflow')
  report.mobileMinigame = await verifyMinigame(mobile, base, join(root, 'artifacts/public-pages-minigame-mobile.png'))
  expect(await mobile.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(1)

  const deploymentResponse = await fetch(`${base}deployment.json`)
  expect(deploymentResponse.status).toBe(200)
  report.deployment = await deploymentResponse.json()
  expect(report.externalRequests).toEqual([])
  expect(report.browserErrors).toEqual([])
  report.succeeded = true
  console.log(`Public Pages verification passed without authentication: ${base}`)
} catch (error) {
  report.failure = error.stack || error.message
  console.error(error.message)
  process.exitCode = 1
} finally {
  await browser.close()
  await mkdir(join(root, 'artifacts'), { recursive: true })
  await writeFile(join(root, 'artifacts/hosted-check.json'), `${JSON.stringify(report, null, 2)}\n`)
}
