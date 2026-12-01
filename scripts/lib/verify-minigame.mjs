/* global requestAnimationFrame */
import { expect } from '@playwright/test'

/** Exercise the real built/hosted renderer and simulation, not a test substitute. */
export async function verifyMinigame(page, base, screenshotPath) {
  await page.goto(`${base}#minigame`)
  await expect(page.getByRole('heading', { level: 1, name: 'Snowline Chase', exact: true })).toBeVisible()
  const canvas = page.getByRole('application', { name: 'Snowline Chase 3D driving game', exact: true })
  const gifts = page.getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true })
  const goblins = page.getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true })
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled()
  await expect(canvas).toHaveAttribute('data-game-phase', 'intro')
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
  await page.keyboard.down('w')
  await page.keyboard.down('f')
  try {
    await expect.poll(async () => Number(await goblins.getAttribute('value')), { timeout: 12_000 }).toBeGreaterThanOrEqual(1)
    expect(Number(await canvas.getAttribute('data-player-z'))).toBeGreaterThan(-88)
    expect(Number(await canvas.getAttribute('data-frames'))).toBeGreaterThan(renderer.frames)
  } finally {
    await page.keyboard.up('w')
    await page.keyboard.up('f')
  }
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
  expect(Number(await canvas.getAttribute('data-player-z'))).toBe(-88)
  expect(await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])))).toEqual(saved)
  await page.goto(`${base}#overview`)
  await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Juniper', exact: true })).toBeVisible()
  await expect(canvas).toHaveCount(0)
  return { ...renderer, giftDelivered: true, goblinTagged: true, driving: true, pausedFramesFrozen: true, overlaysRequireManualResume: true, restart: true, workspaceUnchanged: true, canvasRemoved: true }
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
