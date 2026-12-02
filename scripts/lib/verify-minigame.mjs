/* global requestAnimationFrame */
import { expect } from '@playwright/test'

/** Exercise the real built/hosted renderer and simulation, not a test substitute. */
export async function verifyMinigame(page, base, screenshotPath) {
  await page.goto(`${base}#minigame`)
  await expect(page.getByRole('heading', { level: 1, name: 'Snowline Chase', exact: true })).toBeVisible()
  const canvas = page.getByRole('application', { name: 'Snowline Chase 3D driving game', exact: true })
  const gifts = page.getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true })
  const goblins = page.getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true })
  const health = page.getByRole('progressbar', { name: 'Car health', exact: true })
  const cheer = page.getByRole('progressbar', { name: 'Christmas city restored', exact: true })
  const protesters = page.getByRole('progressbar', { name: 'Protesters cleared', exact: true })
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled()
  await expect(canvas).toHaveAttribute('data-game-phase', 'intro')
  await expect(health).toHaveAttribute('value', '100')
  await expect(cheer).toHaveAttribute('value', '0')
  await expect(protesters).toHaveAttribute('max', '2')
  await expect(goblins).toHaveAttribute('max', '8')
  const renderer = await canvas.evaluate((node) => {
    const gl = node.getContext('webgl2')
    return {
      webgl2: Boolean(gl), version: gl?.getParameter(gl.VERSION), contextLost: gl?.isContextLost(),
      is2d: Boolean(node.getContext('2d')), triangles: Number(node.dataset.triangles),
      frames: Number(node.dataset.frames), width: node.width, height: node.height,
    }
  })
  expect(renderer.webgl2).toBe(true)
  expect(renderer.is2d).toBe(false)
  expect(renderer.contextLost).toBe(false)
  expect(renderer.triangles).toBeGreaterThan(1000)
  expect(renderer.frames).toBeGreaterThan(0)
  expect(renderer.width).toBeGreaterThan(0)
  expect(renderer.height).toBeGreaterThan(0)
  const saved = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])))
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing')
  await expect(canvas).toBeFocused()
  await page.keyboard.press('e')
  await expect(gifts).toHaveAttribute('value', '1', { timeout: 10_000 })
  await expect(page.locator('.arcade-inventory')).toContainText('23 watches left')
  await expect(cheer, 'Gift deliveries must not fake city liberation').toHaveAttribute('value', '0')
  const skyBefore = await canvas.evaluate((node) => Array.from(node.getContext('webgl2').getParameter(node.getContext('webgl2').COLOR_CLEAR_VALUE)))
  await page.keyboard.press('q')
  await expect(goblins).toHaveAttribute('value', '1', { timeout: 12_000 })
  await expect(cheer).toHaveAttribute('value', '12.5')
  expect(Number(await canvas.getAttribute('data-shots-fired'))).toBeGreaterThanOrEqual(2)
  const skyAfter = await canvas.evaluate((node) => Array.from(node.getContext('webgl2').getParameter(node.getContext('webgl2').COLOR_CLEAR_VALUE)))
  expect(skyAfter, 'Defeating a goblin must really change the WebGL sky, not only an HTML counter').not.toEqual(skyBefore)
  expect(Number(await canvas.getAttribute('data-frames'))).toBeGreaterThan(renderer.frames)
  await page.getByRole('button', { name: 'Pause game', exact: true }).click()
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused')
  await expectFrozen(canvas)
  if (screenshotPath) await page.screenshot({ path: screenshotPath, fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: 'Resume game', exact: true }).first().click()
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing')
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Find a little magic', exact: true })
  await expect(palette).toBeVisible()
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused')
  await expectFrozen(canvas)
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused')
  await expectFrozen(canvas)
  await page.getByRole('button', { name: 'Restart run', exact: true }).click()
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing')
  await expect(gifts).toHaveAttribute('value', '0')
  await expect(goblins).toHaveAttribute('value', '0')
  await expect(page.locator('.arcade-inventory')).toContainText('24 watches left')
  await expect(health).toHaveAttribute('value', '100')
  await expect(cheer).toHaveAttribute('value', '0')
  expect(Number(await canvas.getAttribute('data-player-z'))).toBe(-88)
  await page.keyboard.down('w')
  try {
    await expect.poll(async () => Number(await canvas.getAttribute('data-player-z')), { intervals: [25, 50], timeout: 12_000 }).toBeGreaterThan(-71)
  } finally { await page.keyboard.up('w') }
  // S also reverses: a sampled HUD can miss its brief zero-speed crossing.
  // The handbrake decays velocity monotonically and gives a reliable parked shot test.
  await page.keyboard.down('Space')
  try {
    await expect.poll(async () => Number.parseInt(await page.locator('.arcade-stat--speed dd').innerText(), 10), { intervals: [25, 50], timeout: 12_000 }).toBeLessThanOrEqual(2)
  } finally { await page.keyboard.up('Space') }
  await expect.poll(async () => Number(await health.getAttribute('value')), { timeout: 10_000 }).toBeLessThan(100)
  await expect(health).toHaveAttribute('value', '0', { timeout: 45_000 })
  await expect(canvas).toHaveAttribute('data-game-phase', 'gameover')
  await expect(page.getByRole('heading', { name: 'Game over', exact: true })).toBeVisible()
  await expectFrozen(canvas)
  await page.getByRole('button', { name: 'Play again', exact: true }).click()
  await expect(health).toHaveAttribute('value', '100')
  await expect(cheer).toHaveAttribute('value', '0')
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing')
  await page.getByRole('button', { name: 'Pause game', exact: true }).click()
  for (const [name, difficulty, count, protesterGoal] of [['Medium', 'medium', 16, 4], ['Hard', 'hard', 24, 6]]) {
    await page.getByRole('radio', { name: new RegExp(`^${name}\\b`) }).check()
    await expect(canvas).toHaveAttribute('data-game-phase', 'intro')
    await expect(canvas).toHaveAttribute('data-difficulty', difficulty)
    await expect(canvas).toHaveAttribute('data-goblin-count', String(count))
    await expect(goblins).toHaveAttribute('max', String(count))
    await expect(protesters).toHaveAttribute('max', String(protesterGoal))
    await expect(health).toHaveAttribute('value', '100')
  }
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await page.keyboard.press('q')
  await expect(goblins).toHaveAttribute('value', '1')
  expect(Number(await cheer.getAttribute('value'))).toBeCloseTo(100 / 24, 5)
  await page.getByRole('button', { name: 'Restart run', exact: true }).click()
  await expect(canvas).toHaveAttribute('data-difficulty', 'hard')
  await expect(canvas).toHaveAttribute('data-goblin-count', '24')
  await expect(goblins).toHaveAttribute('value', '0')
  await page.getByRole('button', { name: 'Pause game', exact: true }).click()
  await page.getByRole('radio', { name: /^Easy\b/ }).check()
  await expect(canvas).toHaveAttribute('data-goblin-count', '8')
  expect(await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])))).toEqual(saved)
  await page.goto(`${base}#overview`)
  await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Juniper', exact: true })).toBeVisible()
  await expect(canvas).toHaveCount(0)
  return { ...renderer, giftDelivered: true, goblinTagged: true, candyGuns: true, realCityRestoration: true, driving: true, snowballDamage: true, zeroHpGameOver: true, fullHpRestart: true, difficultyLevels: { easy: 8, medium: 16, hard: 24 }, selectedLevelRestart: true, pausedFramesFrozen: true, overlaysRequireManualResume: true, restart: true, workspaceUnchanged: true, canvasRemoved: true }
}

async function expectFrozen(canvas) {
  const samples = await canvas.evaluate((node) => new Promise((resolve) => {
    const samples = []
    function observe() {
      samples.push({ ...node.dataset })
      if (samples.length === 8) resolve(samples)
      else requestAnimationFrame(observe)
    }
    requestAnimationFrame(observe)
  }))
  samples.forEach((sample) => expect(sample).toEqual(samples[0]))
}
