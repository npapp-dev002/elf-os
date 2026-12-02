import AxeBuilder from '@axe-core/playwright'
import axeCore from 'axe-core'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { createInitialState } from '../../src/data'
import { STORAGE_KEY } from '../../src/lib/workspace'

test.use({ reducedMotion: 'reduce' })
test.setTimeout(60_000)

const canvas = (page: Page) => page.getByRole('application', { name: 'Snowline Chase 3D driving game', exact: true })
const tags = (page: Page) => page.getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true })
const radio = (page: Page, name: string) => page.getByRole('radio', { name: new RegExp(`^${name}\\b`) })
const actions = (page: Page) => page.getByRole('group', { name: 'Game actions', exact: true })

async function open(page: Page) {
  await page.goto('/#minigame')
  await expect(page.getByRole('heading', { name: 'Snowline Chase', exact: true, level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled({ timeout: 45_000 })
  await expect(radio(page, 'Easy')).toBeChecked()
}

async function expectLevel(page: Page, difficulty: string, goal: number, protesters: number) {
  const node = canvas(page)
  await expect(node).toBeVisible()
  await expect.poll(async () => Number(await node.getAttribute('data-loading-progress')), { message: 'Real shader preparation must finish before measuring a rebuilt level', timeout: 45_000 }).toBe(1)
  await expect(node).toHaveAttribute('data-difficulty', difficulty)
  await expect(node).toHaveAttribute('data-goblin-goal', String(goal))
  await expect(node, 'Actual mounted 3D goblins, not only a new HUD goal, must increase').toHaveAttribute('data-goblin-count', String(goal))
  await expect(tags(page)).toHaveAttribute('max', String(goal))
  await expect(tags(page)).toHaveAttribute('value', '0')
  await expect(page.getByRole('progressbar', { name: 'Protesters cleared', exact: true })).toHaveAttribute('max', String(protesters))
  await expect(page.getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true })).toHaveAttribute('max', '8')
  await expect(page.getByRole('progressbar', { name: 'Car health', exact: true })).toHaveAttribute('value', '100')
  const graphics = await node.evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const gl = canvas.getContext('webgl2')
    return { webgl2: Boolean(gl && !gl.isContextLost()), triangles: Number(canvas.dataset.triangles) }
  })
  expect(graphics.webgl2).toBe(true)
  expect(graphics.triangles).toBeGreaterThan(1_000)
  return graphics.triangles
}

async function expectStill(node: Locator) {
  const samples = await node.evaluate((element) => new Promise<Record<string, string | undefined>[]>((resolve) => {
    const canvas = element as HTMLCanvasElement
    const samples: Record<string, string | undefined>[] = []
    function sample() {
      samples.push({ ...canvas.dataset })
      if (samples.length === 8) resolve(samples)
      else requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  }))
  samples.forEach((sample) => expect(sample).toEqual(samples[0]))
}

async function audit(page: Page, testInfo: TestInfo) {
  await page.evaluate(async () => { await document.fonts.ready })
  const browser = page.context().browser()
  const fallback = process.platform === 'darwin' && browser?.browserType().name() === 'firefox' && /^159\./.test(browser.version())
  const axeSource = fallback ? `${axeCore.source}\naxe.configure({standards:{ariaAttrs:{'aria-labelledby':{prop:''}}}});` : undefined
  const result = await new AxeBuilder({ page, axeSource }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  await testInfo.attach('difficulty-full-document-axe', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
  expect(result.violations).toEqual([])
}

test('Easy is the current game; Medium and Hard mount more real goblins and wait for Start', async ({ page }) => {
  await open(page)
  const easyTriangles = await expectLevel(page, 'easy', 8, 2)
  const oldCanvas = await canvas(page).elementHandle()
  await radio(page, 'Medium').check()
  await expect(radio(page, 'Medium')).toBeChecked()
  const mediumTriangles = await expectLevel(page, 'medium', 16, 4)
  expect(await oldCanvas!.evaluate((element) => element.isConnected)).toBe(false)
  expect(mediumTriangles).toBeGreaterThan(easyTriangles)
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro')
  await expectStill(canvas(page))
  await radio(page, 'Hard').check()
  await expect(radio(page, 'Hard')).toBeChecked()
  const hardTriangles = await expectLevel(page, 'hard', 24, 6)
  expect(hardTriangles).toBeGreaterThan(mediumTriangles)
  await expectStill(canvas(page))
  await radio(page, 'Easy').check()
  await expectLevel(page, 'easy', 8, 2)
  await oldCanvas!.dispose()
})

test('selected level controls goals and real restoration; restart retains it, while a deliberate change resets the run', async ({ page }) => {
  await open(page)
  await radio(page, 'Hard').check()
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing')
  for (const level of ['Easy', 'Medium', 'Hard']) await expect(radio(page, level)).toBeDisabled()
  await page.keyboard.press('q')
  await expect(tags(page)).toHaveAttribute('value', '1')
  expect(Number(await page.getByRole('progressbar', { name: 'Christmas city restored', exact: true }).getAttribute('value'))).toBeCloseTo(100 / 24, 5)
  await actions(page).getByRole('button', { name: 'Restart run', exact: true }).click()
  await expectLevel(page, 'hard', 24, 6)
  await expect(radio(page, 'Hard')).toBeChecked()
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing')
  await actions(page).getByRole('button', { name: 'Pause game', exact: true }).click()
  await expect(radio(page, 'Medium')).toBeEnabled()
  await radio(page, 'Medium').check()
  await expectLevel(page, 'medium', 16, 4)
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro')
  await expectStill(canvas(page))
})

test('level changes and repeated renderer rebuilds leave the saved workshop byte-for-byte intact', async ({ page, context }) => {
  const workspace = createInitialState()
  workspace.tasks[0].done = true
  workspace.batches[0].name = 'Preserved while changing arcade levels'
  const raw = JSON.stringify(workspace)
  await context.addInitScript(({ raw, key }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw)
    if (localStorage.getItem('another-app') === null) localStorage.setItem('another-app', 'keep')
  }, { raw, key: STORAGE_KEY })
  await open(page)
  for (const level of ['Medium', 'Hard', 'Easy', 'Hard', 'Medium']) {
    await radio(page, level).check()
    await expect(canvas(page)).toHaveAttribute('data-difficulty', level.toLowerCase())
    await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled({ timeout: 45_000 })
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(raw)
    expect(await page.evaluate(() => localStorage.getItem('another-app'))).toBe('keep')
  }
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Find a little magic', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro')
})

test('level settings fit 320px, support native radio arrow keys, and retain full-document WCAG checks', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await open(page)
  for (const level of ['Easy', 'Medium', 'Hard']) {
    const target = radio(page, level).locator('..')
    const bounds = (await target.boundingBox())!
    expect(bounds.width).toBeGreaterThanOrEqual(44)
    expect(bounds.height).toBeGreaterThanOrEqual(44)
  }
  await radio(page, 'Easy').focus()
  await page.keyboard.press('ArrowRight')
  await expect(radio(page, 'Medium')).toBeChecked()
  await expect(radio(page, 'Medium')).toBeFocused()
  await expectLevel(page, 'medium', 16, 4)
  await page.keyboard.press('ArrowRight')
  await expect(radio(page, 'Hard')).toBeChecked()
  await expectLevel(page, 'hard', 24, 6)
  expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1)
  await audit(page, testInfo)
})
