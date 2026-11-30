import AxeBuilder from '@axe-core/playwright'
import axeCore from 'axe-core'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { createInitialState, INITIAL_BATCHES, NEXT_STAGE_ACTION, STAGE_LABELS } from '../../../src/data'
import { advanceBatch, batchProgress, STAGES, STORAGE_KEY } from '../../../src/lib/workspace'
import type { BatchStage, ToyBatch } from '../../../src/types'

const STUDY_ORIGIN = 'http://127.0.0.1:5180'
const STUDY_PATH = '/prototypes/workshop-flow/index.html'
const EMPTY_HEADING = 'No batches in this station'
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const STATION_NICKNAMES: Record<BatchStage, string> = {
  queued: 'Wish intake',
  crafting: 'Maker’s bench',
  quality: 'Care corner',
  ready: 'Sleigh dock',
}

// A valid, visibly different live workspace catches accidental useWorkspace
// reads as well as writes. Playwright seeds each fresh context before navigation;
// no root-app window, storage-clearing visit, or reload-time reseeding is needed.
const STORAGE_SENTINELS = {
  [STORAGE_KEY]: JSON.stringify({
    ...createInitialState(),
    batches: INITIAL_BATCHES.map((batch) => ({
      ...advanceBatch(batch),
      name: `Live workspace sentinel: ${batch.name}`,
    })),
    preferences: { sound: true, snow: false, compact: true },
  }),
  'unrelated-workshop-preferences': JSON.stringify({ theme: 'aurora', lastVisit: 'keep-me' }),
  'unrelated-storage-sentinel': 'Existing data must survive the preview unchanged.',
}

test.use({
  storageState: {
    cookies: [],
    origins: [{
      origin: STUDY_ORIGIN,
      localStorage: Object.entries(STORAGE_SENTINELS).map(([name, value]) => ({ name, value })),
    }],
  },
})

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function main(page: Page): Locator {
  return page.getByRole('main')
}

function stationGroup(page: Page): Locator {
  return main(page).getByRole('group', { name: 'Production stations', exact: true })
}

function stationButton(page: Page, stage: BatchStage): Locator {
  return stationGroup(page).getByRole('button', { name: new RegExp(escapeRegExp(STAGE_LABELS[stage])) })
}

function batchCard(page: Page, batch: ToyBatch): Locator {
  return main(page).getByRole('article')
    .filter({ has: page.getByRole('button', { name: `Inspect ${batch.name}`, exact: true }) })
    .filter({ hasText: batch.id })
}

function inspectButton(page: Page, batch: ToyBatch): Locator {
  return batchCard(page, batch).getByRole('button', { name: `Inspect ${batch.name}`, exact: true })
}

function batchAction(page: Page, batch: ToyBatch): Locator {
  return batchCard(page, batch).getByRole('button', {
    name: `${NEXT_STAGE_ACTION[batch.stage]}: ${batch.name}`,
    exact: true,
  })
}

function seedBatch(stage: BatchStage): ToyBatch {
  const batch = INITIAL_BATCHES.find((item) => item.stage === stage)
  expect(batch, `The shared seed data must contain a ${stage} batch`).toBeDefined()
  return batch!
}

async function expectStorageUnchanged(page: Page): Promise<void> {
  const storage = await page.evaluate(() => Object.fromEntries(
    Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)]),
  ))
  expect(storage, 'The isolated preview must not change or add any localStorage keys').toEqual(STORAGE_SENTINELS)
}

async function expectSelectedStation(page: Page, selected: BatchStage): Promise<void> {
  await expect(stationGroup(page).getByRole('button')).toHaveCount(STAGES.length)
  for (const stage of STAGES) {
    const button = stationButton(page, stage)
    await expect(button).toBeVisible()
    expect(await button.evaluate((element) => element.tagName), 'Stations must be native buttons').toBe('BUTTON')
    await expect(button).toHaveAttribute('aria-pressed', String(stage === selected))
  }
  await expect(main(page).getByRole('heading', { level: 2, name: STAGE_LABELS[selected], exact: true })).toBeVisible()
}

async function expectStationCounts(page: Page, batches: readonly ToyBatch[] = INITIAL_BATCHES): Promise<void> {
  for (const stage of STAGES) {
    const count = batches.filter((batch) => batch.stage === stage).length
    const button = stationButton(page, stage)
    await expect(button).toHaveAccessibleName(new RegExp(
      `^(?=.*${escapeRegExp(STAGE_LABELS[stage])})(?=.*${escapeRegExp(STATION_NICKNAMES[stage])})(?=.*\\b${count}\\s+batch(?:es)?\\b).+$`,
    ))
    await expect(button.getByText(`${count} ${count === 1 ? 'batch' : 'batches'}`, { exact: true })).toBeVisible()
  }
}

async function expectVisibleBatches(
  page: Page,
  expected: readonly ToyBatch[],
  allBatches: readonly ToyBatch[] = INITIAL_BATCHES,
): Promise<void> {
  await expect(main(page).getByRole('article')).toHaveCount(expected.length)
  for (const batch of allBatches) {
    const card = batchCard(page, batch)
    if (!expected.some((item) => item.id === batch.id)) {
      await expect(card).toHaveCount(0)
      continue
    }
    await expect(card).toBeVisible()
    await expect(card).toContainText(batch.id)
    await expect(inspectButton(page, batch)).toBeVisible()
    await expect(batchAction(page, batch)).toBeVisible()
  }
}

async function expectStationBatches(
  page: Page,
  stage: BatchStage,
  batches: readonly ToyBatch[] = INITIAL_BATCHES,
): Promise<void> {
  await expectSelectedStation(page, stage)
  await expectVisibleBatches(page, batches.filter((batch) => batch.stage === stage), batches)
}

async function selectStation(page: Page, stage: BatchStage): Promise<void> {
  await stationButton(page, stage).click()
  await expectSelectedStation(page, stage)
}

async function visit(page: Page): Promise<void> {
  await page.goto(STUDY_PATH)
  await expect(main(page)).toHaveCount(1)
  await expect(main(page).getByRole('heading', {
    level: 1,
    name: 'A little magic, station by station.',
    exact: true,
  })).toBeVisible()
  await expect(main(page).getByLabel('Search workshop batches', { exact: true })).toBeVisible()
  await expect(main(page).getByLabel('Toy category', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset preview', exact: true })).toBeVisible()
  await expectStationBatches(page, 'crafting')
  await expectStationCounts(page)
  await expectStorageUnchanged(page)
}

function tabKey(page: Page): string {
  // Safari on macOS uses Option+Tab for all controls. Do not send Alt+Tab on
  // other operating systems, where it switches applications instead.
  return process.platform === 'darwin' && page.context().browser()?.browserType().name() === 'webkit'
    ? 'Alt+Tab'
    : 'Tab'
}

async function focusByTab(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible()
  for (let step = 0; step < 60; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press(tabKey(page))
  }
  await expect(target, 'The native button must be reachable by keyboard traversal').toBeFocused()
}

async function viewNextOrSelectStation(page: Page, stage: BatchStage): Promise<void> {
  const shortcut = main(page).getByRole('button', { name: /view next station/i })
  if (await shortcut.isVisible()) await shortcut.click()
  else await stationButton(page, stage).click()
  await expectSelectedStation(page, stage)
}

async function expectDetail(page: Page, batch: ToyBatch): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name: batch.name, exact: true })
  await expect(dialog).toBeVisible()
  // Reading the native boolean attribute avoids Firefox's JS-property assertion
  // crash without changing the modal behavior being verified.
  await expect(dialog).toHaveAttribute('open', '')
  await expect(dialog.getByRole('heading', { level: 2, name: batch.name, exact: true })).toBeVisible()
  for (const text of [batch.id, batch.note, batch.destination, batch.elf, batch.due]) {
    await expect(dialog).toContainText(text)
  }
  await expect(dialog.getByText(
    `${batch.completed.toLocaleString('en-US')} / ${batch.quantity.toLocaleString('en-US')} toys · ${batchProgress(batch)}%`,
    { exact: true },
  )).toBeVisible()
  const progress = dialog.getByRole('progressbar', { name: 'Batch crafting progress', exact: true })
  await expect(progress).toHaveAttribute('value', String(batchProgress(batch)))
  await expect(progress).toHaveAttribute('max', '100')
  await expect(dialog.locator('[aria-current="step"]')).toHaveCount(1)
  await expect(dialog.locator('[aria-current="step"]')).toContainText(STAGE_LABELS[batch.stage])
  await expect(dialog.getByRole('button', { name: 'Close dialog', exact: true })).toBeVisible()
  return dialog
}

async function waitForVisualAssets(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images)
      .filter((image) => image.loading !== 'lazy')
      .map((image) => image.decode().catch(() => undefined)))
  })
}

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  await waitForVisualAssets(page)
  const widths = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }))
  expect(Math.max(widths.document, widths.body) - widths.viewport,
    `${label}: content must fit without horizontal scrolling (${JSON.stringify(widths)})`).toBeLessThanOrEqual(1)

  // Hiding overflow is not a fix: every station and batch must still fit on-screen.
  for (const control of await stationGroup(page).getByRole('button').all()) {
    const rect = await control.boundingBox()
    expect(rect, `${label}: each station must have a visible box`).not.toBeNull()
    expect(rect!.x, `${label}: station left edge`).toBeGreaterThanOrEqual(-1)
    expect(rect!.x + rect!.width, `${label}: station right edge`).toBeLessThanOrEqual(widths.viewport + 1)
  }
  for (const card of await main(page).getByRole('article').all()) {
    const rect = await card.boundingBox()
    expect(rect, `${label}: each batch must have a visible box`).not.toBeNull()
    expect(rect!.x, `${label}: batch left edge`).toBeGreaterThanOrEqual(-1)
    expect(rect!.x + rect!.width, `${label}: batch right edge`).toBeLessThanOrEqual(widths.viewport + 1)
  }
}

async function auditStudy(page: Page, testInfo: TestInfo, label: string): Promise<void> {
  await waitForVisualAssets(page)
  // These are full-document study audits with no exclusions or disabled rules.
  // Modal behavior is tested separately: an axe native-dialog contrast incomplete
  // is not passing evidence and is not silently waived here.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const browser = page.context().browser()
  // Match the existing suite's narrowly scoped workaround for the macOS Firefox
  // 159 ariaLabelledByElements crash. DOM ID-reference checks still run normally.
  const needsAriaReflectionFallback = process.platform === 'darwin'
    && browser?.browserType().name() === 'firefox'
    && /^159\./.test(browser.version())
  const axeSource = needsAriaReflectionFallback
    ? `${axeCore.source}\naxe.configure({standards:{ariaAttrs:{'aria-labelledby':{prop:''}}}});`
    : undefined
  const results = await new AxeBuilder({ page, axeSource }).withTags(WCAG_TAGS).analyze()
  await testInfo.attach(`axe-workshop-flow-${label}`, {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  })
  const violations = results.violations.map((rule) => ({
    id: rule.id,
    help: rule.help,
    nodes: rule.nodes.map((node) => ({ target: node.target, failure: node.failureSummary })),
  }))
  expect.soft(violations, `${label}: full-study WCAG 2.1 A/AA violations`).toEqual([])
  const unresolvedContrast = results.incomplete
    .filter((rule) => rule.id === 'color-contrast')
    .flatMap((rule) => rule.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })))
  expect(unresolvedContrast, `${label}: incomplete contrast requires measurement, not an automatic pass`).toEqual([])
  expect(results.passes.some((rule) => rule.id === 'color-contrast'),
    `${label}: the color-contrast rule must actually execute`).toBe(true)
}

test.beforeEach(async ({ page }) => {
  await visit(page)
})

test.afterEach(async ({ page }) => {
  await expectStorageUnchanged(page)
})

test('shows the shared eight-batch seed at the correct production stations', async ({ page }) => {
  expect(INITIAL_BATCHES).toHaveLength(8)
  for (const stage of STAGES) {
    expect(INITIAL_BATCHES.filter((batch) => batch.stage === stage)).toHaveLength(2)
    await selectStation(page, stage)
    await expectStationBatches(page, stage)
    await expectStationCounts(page)
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('advances a queued batch, updates counts, and keeps the selected station until explicitly changed', async ({ page }) => {
  let batches = INITIAL_BATCHES.map((batch) => ({ ...batch }))
  let movingBatch = seedBatch('queued')
  await selectStation(page, movingBatch.stage)

  for (const previousStage of ['queued', 'crafting', 'quality'] as const) {
    expect(movingBatch.stage).toBe(previousStage)
    await batchAction(page, movingBatch).click()
    movingBatch = advanceBatch(movingBatch)
    batches = batches.map((batch) => batch.id === movingBatch.id ? movingBatch : batch)
    await expectStationBatches(page, previousStage, batches)
    await expect(batchCard(page, movingBatch)).toHaveCount(0)
    await expectStationCounts(page, batches)
    await expectStorageUnchanged(page)

    await viewNextOrSelectStation(page, movingBatch.stage)
    await expectStationBatches(page, movingBatch.stage, batches)
    await expect(batchAction(page, movingBatch)).toBeVisible()
  }

  // The terminal action opens details; it cannot advance or mutate a ready batch.
  await batchAction(page, movingBatch).click()
  const dialog = await expectDetail(page, movingBatch)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expectStationBatches(page, 'ready', batches)
  await expectStationCounts(page, batches)
})

test('search and category filters respect the selected station and recover from empty results', async ({ page }) => {
  const search = main(page).getByLabel('Search workshop batches', { exact: true })
  const category = main(page).getByLabel('Toy category', { exact: true })
  const empty = main(page).getByRole('heading', { name: EMPTY_HEADING, exact: true })
  const craftingBatch = seedBatch('crafting')
  const queuedBatch = seedBatch('queued')
  const otherCategory = INITIAL_BATCHES.find((batch) => batch.category !== craftingBatch.category)!.category

  await search.fill(craftingBatch.name.toUpperCase())
  await expectVisibleBatches(page, [craftingBatch])
  await search.fill(craftingBatch.id)
  await expectVisibleBatches(page, [craftingBatch])
  await search.fill('')
  await category.selectOption(craftingBatch.category)
  await expectVisibleBatches(page, INITIAL_BATCHES.filter((batch) => (
    batch.stage === 'crafting' && batch.category === craftingBatch.category
  )))
  await expectStationCounts(page, INITIAL_BATCHES.filter((batch) => batch.category === craftingBatch.category))

  await search.fill(craftingBatch.name)
  await category.selectOption(otherCategory)
  await expectVisibleBatches(page, [])
  await expect(empty).toBeVisible()
  await expectSelectedStation(page, 'crafting')
  await main(page).getByRole('button', { name: 'Clear filters', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(category).toHaveValue('all')
  await expect(empty).toBeHidden()
  await expectStationBatches(page, 'crafting')

  await search.fill(queuedBatch.name)
  await expectVisibleBatches(page, [])
  await expect(empty).toBeVisible()
  await expectSelectedStation(page, 'crafting')
  await selectStation(page, 'queued')
  await expect(search).toHaveValue(queuedBatch.name)
  await expectVisibleBatches(page, [queuedBatch])
  await main(page).getByRole('button', { name: 'Clear filters', exact: true }).click()
  await expectStationBatches(page, 'queued')
  await expectStationCounts(page)
})

test('reset and reload restore only the in-memory preview, preserving all persisted data', async ({ page }) => {
  const queuedBatch = seedBatch('queued')
  await selectStation(page, 'queued')
  await batchAction(page, queuedBatch).click()
  const advancedBatches = INITIAL_BATCHES.map((batch) => batch.id === queuedBatch.id ? advanceBatch(batch) : batch)
  await expectStationCounts(page, advancedBatches)
  await expectStorageUnchanged(page)

  await selectStation(page, 'ready')
  const search = main(page).getByLabel('Search workshop batches', { exact: true })
  const category = main(page).getByLabel('Toy category', { exact: true })
  await search.fill('no-such-preview-batch')
  await category.selectOption('tech')
  await expect(main(page).getByRole('heading', { name: EMPTY_HEADING, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reset preview', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(category).toHaveValue('all')
  await expectStationBatches(page, 'crafting')
  await expectStationCounts(page)
  await expectStorageUnchanged(page)
  await selectStation(page, 'queued')
  await expectStationBatches(page, 'queued')

  await batchAction(page, queuedBatch).click()
  await expectStationCounts(page, advancedBatches)
  await expectStorageUnchanged(page)
  await page.reload()
  await expectStationBatches(page, 'crafting')
  await expectStationCounts(page)
  await expectStorageUnchanged(page)
  await selectStation(page, 'queued')
  await expectStationBatches(page, 'queued')
})

// These verify reuse of the existing native BatchDetail data and Escape/focus
// behavior, not automated certification of native top-layer modal contrast.
for (const stage of STAGES) {
  test(`${STAGE_LABELS[stage]} details show the actual batch and Escape restores the title button`, async ({ page }) => {
    const batch = seedBatch(stage)
    await selectStation(page, stage)
    const trigger = inspectButton(page, batch)
    expect(await trigger.evaluate((element) => element.tagName)).toBe('BUTTON')
    await trigger.focus()
    await page.keyboard.press('Enter')
    const dialog = await expectDetail(page, batch)
    const footerAction = stage === 'ready' ? 'All wrapped up' : NEXT_STAGE_ACTION[stage]
    await expect(dialog.getByRole('button', { name: footerAction, exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
    await expectStationBatches(page, stage)
    await expectStationCounts(page)
  })
}

test('native station and batch buttons support Tab, Space, and Enter', async ({ page }) => {
  for (const [stage, key] of [
    ['queued', 'Space'],
    ['quality', 'Enter'],
    ['crafting', 'Space'],
    ['ready', 'Enter'],
    ['queued', 'Enter'],
  ] as const) {
    const station = stationButton(page, stage)
    await focusByTab(page, station)
    await page.keyboard.press(key)
    await expectStationBatches(page, stage)
    await expect(station).toBeFocused()
  }

  const batch = seedBatch('queued')
  const action = batchAction(page, batch)
  expect(await action.evaluate((element) => element.tagName)).toBe('BUTTON')
  await focusByTab(page, action)
  await page.keyboard.press('Space')
  const advanced = advanceBatch(batch)
  const batches = INITIAL_BATCHES.map((item) => item.id === batch.id ? advanced : item)
  await expectStationBatches(page, 'queued', batches)
  await expectStationCounts(page, batches)

  const crafting = stationButton(page, 'crafting')
  await focusByTab(page, crafting)
  await page.keyboard.press('Enter')
  await expectStationBatches(page, 'crafting', batches)
  const title = inspectButton(page, advanced)
  await focusByTab(page, title)
  await page.keyboard.press('Space')
  const dialog = await expectDetail(page, advanced)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(title).toBeFocused()
})

for (const width of [320, 390, 1440]) {
  test(`every station and empty results fit a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    for (const stage of STAGES) {
      await selectStation(page, stage)
      await expectStationBatches(page, stage)
      await expectNoHorizontalOverflow(page, `${width}px ${stage}`)
    }
    await main(page).getByLabel('Search workshop batches', { exact: true }).fill('no-such-narrow-preview-batch')
    await expect(main(page).getByRole('heading', { name: EMPTY_HEADING, exact: true })).toBeVisible()
    await expectNoHorizontalOverflow(page, `${width}px empty results`)
  })
}

test.describe('Full-study WCAG 2.1 A/AA, including contrast', () => {
  for (const stage of STAGES) {
    test(`${STAGE_LABELS[stage]} station`, async ({ page }, testInfo) => {
      await selectStation(page, stage)
      await expectStationBatches(page, stage)
      await auditStudy(page, testInfo, stage)
    })
  }

  test('filtered empty station', async ({ page }, testInfo) => {
    await main(page).getByLabel('Search workshop batches', { exact: true }).fill('no-such-accessibility-preview-batch')
    await main(page).getByLabel('Toy category', { exact: true }).selectOption('tech')
    await expect(main(page).getByRole('article')).toHaveCount(0)
    await expect(main(page).getByRole('heading', { name: EMPTY_HEADING, exact: true })).toBeVisible()
    await auditStudy(page, testInfo, 'filtered-empty')
  })
})
