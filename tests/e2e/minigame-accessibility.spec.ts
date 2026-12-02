import AxeBuilder from '@axe-core/playwright'
import axeCore from 'axe-core'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })
test.setTimeout(60_000)

function canvas(page: Page) {
  return page.getByRole('application', { name: 'Snowline Chase 3D driving game', exact: true })
}

async function openGame(page: Page) {
  await page.goto('/#minigame')
  await expect(page.getByRole('heading', { name: 'Snowline Chase', level: 1, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled()
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro')
  expect(await canvas(page).evaluate((node) => Boolean((node as HTMLCanvasElement).getContext('webgl2')))).toBe(true)
}

async function audit(page: Page, testInfo: TestInfo, phase: string) {
  await page.evaluate(async () => { await document.fonts.ready })
  const browser = page.context().browser()
  // Preserve the existing narrowly gated native-reflection workaround; no
  // production attributes, document scope, WCAG rules, or contrast are excluded.
  const needsFallback = process.platform === 'darwin' && browser?.browserType().name() === 'firefox' && /^159\./.test(browser.version())
  const axeSource = needsFallback ? `${axeCore.source}\naxe.configure({standards:{ariaAttrs:{'aria-labelledby':{prop:''}}}});` : undefined
  const results = await new AxeBuilder({ page, axeSource }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  await testInfo.attach(`snowline-axe-${phase}`, { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
  expect(results.violations, `${phase}: full-document WCAG 2.1 A/AA violations`).toEqual([])
}

function tabKey(page: Page, backwards: boolean) {
  const option = process.platform === 'darwin' && page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+' : ''
  return `${option}${backwards ? 'Shift+' : ''}Tab`
}

async function reachByTab(page: Page, target: Locator, backwards = false) {
  await expect(target).toBeVisible()
  for (let index = 0; index < 80; index += 1) {
    if (await target.evaluate((node) => node === document.activeElement)) return
    await page.keyboard.press(tabKey(page, backwards))
  }
  await expect(target, 'The game action must be reachable through native keyboard traversal').toBeFocused()
}

test('intro has full-document WCAG coverage, named goals, and instructions associated with the real 3D canvas', async ({ page }, testInfo) => {
  await openGame(page)
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1)
  await expect(canvas(page)).toHaveAttribute('aria-describedby', 'arcade-instructions')
  await expect(canvas(page)).toHaveAccessibleDescription(/Drive & steer.+Throw Rolex gift.+Pause \/ resume/s)
  await expect(canvas(page)).toHaveAccessibleDescription(/fire candy guns.+car HP starts at 100.+bumper hit/s)
  await expect(page.getByRole('progressbar', { name: 'Car health', exact: true })).toHaveAttribute('value', '100')
  await expect(page.getByRole('progressbar', { name: 'Christmas city restored', exact: true })).toHaveAttribute('value', '0')
  await expect(page.getByRole('progressbar', { name: 'Protesters cleared by car', exact: true })).toHaveAttribute('max', '2')
  for (const name of ['Gold-watch gifts delivered', 'Goblins harmlessly tagged']) {
    await expect(page.getByRole('progressbar', { name, exact: true })).toHaveAttribute('value', '0')
  }
  await audit(page, testInfo, 'intro')
})

test('playing and paused HUD remain accessible, and delivery feedback is live without announcing every clock frame', async ({ page }, testInfo) => {
  await openGame(page)
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await expect(canvas(page)).toBeFocused()
  await page.keyboard.press('e')
  await expect(page.getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true })).toHaveAttribute('value', '1')
  await expect(page.getByRole('status').filter({ hasText: 'Golden watch delivered!' })).toHaveAttribute('aria-live', 'polite')
  await expect(page.getByRole('progressbar', { name: 'Christmas city restored', exact: true }), 'Gifts alone must not manufacture city liberation').toHaveAttribute('value', '0')
  await page.keyboard.press('q')
  await expect(page.getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true })).toHaveAttribute('value', '1')
  await expect(page.getByRole('progressbar', { name: 'Christmas city restored', exact: true })).toHaveAttribute('value', '12.5')
  expect(await page.locator('.arcade-stat--clock [aria-live]').count()).toBe(0)
  await audit(page, testInfo, 'playing-delivery')
  await page.getByRole('button', { name: 'Pause game', exact: true }).click()
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'paused')
  await expect(page.getByRole('heading', { name: 'A little pit stop.', exact: true })).toBeVisible()
  await audit(page, testInfo, 'paused')
})

test('320px touch controls are named, at least 44px, and operable with native keyboard activation', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await openGame(page)
  const start = page.getByRole('button', { name: 'Start run', exact: true })
  await reachByTab(page, start)
  await page.keyboard.press('Enter')
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing')
  const controls = page.getByRole('group', { name: 'Touch and keyboard driving buttons', exact: true })
  for (const name of ['Turn left', 'Accelerate', 'Turn right', 'Brake', 'Throw Rolex gift', 'Fire candy guns', 'Handbrake', 'Horn']) {
    const button = controls.getByRole('button', { name, exact: true })
    await expect(button).toBeVisible()
    await expect(button).toBeEnabled()
    const bounds = (await button.boundingBox())!
    expect(bounds.width).toBeGreaterThanOrEqual(44)
    expect(bounds.height).toBeGreaterThanOrEqual(44)
  }
  // Deliver while parked in range; driving first can legitimately coast beyond
  // the 16m recipient range during native keyboard traversal on a busy browser.
  await reachByTab(page, controls.getByRole('button', { name: 'Throw Rolex gift', exact: true }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true })).toHaveAttribute('value', '1')
  const accelerate = controls.getByRole('button', { name: 'Accelerate', exact: true })
  // This earlier control is three Shift+Tabs away. Do not cycle through browser
  // chrome, which intentionally causes window-blur pause in every browser.
  await reachByTab(page, accelerate, true)
  await page.keyboard.down('Enter')
  try {
    await expect.poll(async () => Number(await canvas(page).getAttribute('data-player-z')), { intervals: [25, 50] }).toBeGreaterThan(-86)
  } finally { await page.keyboard.up('Enter') }
  expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1)
  await audit(page, testInfo, 'keyboard-touch-320')
})

test('WebGL failure is an accessible alert, not a fake 2D game or a broken workspace', async ({ page, context }, testInfo) => {
  await context.addInitScript(() => {
    const native = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      if (/^(?:experimental-)?webgl2?$/.test(type)) return null
      return Reflect.apply(native, this, [type, ...args])
    } as typeof native
  })
  await page.goto('/#minigame')
  const failure = page.getByRole('alert', { name: 'The 3D city couldn’t open.', exact: true })
  await expect(failure).toBeVisible()
  await expect(failure).toContainText('The rest of ElfOS still works.')
  await expect(canvas(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Restart run', exact: true })).toBeEnabled()
  await audit(page, testInfo, 'webgl-unavailable')
})

test('motion preference is applied live; the intro stays still and player-controlled 3D remains playable', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openGame(page)
  const intro = await canvas(page).getAttribute('data-frames')
  await canvas(page).evaluate(() => new Promise<void>((resolve) => {
    let frames = 0
    function observe() { if (++frames === 10) resolve(); else requestAnimationFrame(observe) }
    requestAnimationFrame(observe)
  }))
  expect(await canvas(page).getAttribute('data-frames')).toBe(intro)
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByText('Reduced-motion mode', { exact: true })).toBeVisible()
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing')
  await expect(page.locator('.arcade-action').first()).toHaveCSS('transition-duration', '0s')
  const frames = Number(await canvas(page).getAttribute('data-frames'))
  await expect.poll(async () => Number(await canvas(page).getAttribute('data-frames'))).toBeGreaterThan(frames)
  await page.keyboard.down('w')
  try { await expect.poll(async () => Number(await canvas(page).getAttribute('data-player-z'))).toBeGreaterThan(-86) }
  finally { await page.keyboard.up('w') }
  await page.getByRole('button', { name: 'Pause game', exact: true }).click()
  await audit(page, testInfo, 'reduced-motion-paused')
})

test('real snowball defeat exposes an accessible game-over result and an explicit full-HP restart', async ({ page }, testInfo) => {
  await openGame(page)
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await page.keyboard.down('w')
  try {
    await expect.poll(async () => Number(await canvas(page).getAttribute('data-player-z')), { intervals: [25, 50], timeout: 12_000 }).toBeGreaterThan(-71)
  } finally { await page.keyboard.up('w') }
  await page.keyboard.down('Space')
  try {
    await expect.poll(async () => Number.parseInt(await page.locator('.arcade-stat--speed dd').innerText(), 10), { intervals: [25, 50], timeout: 12_000 }).toBeLessThanOrEqual(2)
  } finally { await page.keyboard.up('Space') }
  const health = page.getByRole('progressbar', { name: 'Car health', exact: true })
  await expect.poll(async () => Number(await health.getAttribute('value')), { timeout: 30_000, intervals: [100, 200] }).toBe(0)
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'gameover')
  await expect(page.getByRole('heading', { name: 'Game over', exact: true })).toBeVisible()
  const replay = page.getByRole('button', { name: 'Play again', exact: true })
  await expect(replay).toBeEnabled()
  await expect(replay).toBeFocused()
  await audit(page, testInfo, 'real-game-over')
  await replay.click()
  await expect(health).toHaveAttribute('value', '100')
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing')
  await expect(page.getByRole('progressbar', { name: 'Christmas city restored', exact: true })).toHaveAttribute('value', '0')
  await expect(canvas(page)).toBeFocused()
})
