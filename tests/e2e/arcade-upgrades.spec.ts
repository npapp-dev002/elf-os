import AxeBuilder from '@axe-core/playwright';
import axeCore from 'axe-core';
import { expect, test as base, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInitialState } from '../../src/data';
import { STORAGE_KEY } from '../../src/lib/workspace';
import { ARCADE_STORAGE_KEY, createArcadeProfile, type ArcadeProfile } from '../../src/game/profile';

const CANVAS_NAME = 'Snowline Chase 3D driving game';
const FOREIGN_KEY = 'another-product-arcade-upgrades';
const FOREIGN_VALUE = '{"keep":"every byte of my other work"}';

interface PhysicsFact {
  runId: number;
  phase: string;
  x: number;
  z: number;
  hp: number;
  shots: number;
  gifts: number;
  tags: number;
  score: number;
  clock: string | null;
}

async function attachJSON(info: TestInfo, label: string, value: unknown): Promise<void> {
  await mkdir(info.outputDir, { recursive: true });
  const path = info.outputPath(`${label}.json`);
  await writeFile(path, JSON.stringify(value, null, 2), 'utf8');
  await info.attach(label, { path, contentType: 'application/json' });
}

const test = base.extend<{ upgradeRuntime: string[] }>({
  upgradeRuntime: [async ({ page, context, baseURL }, use, info) => {
    const errors: string[] = [];
    const external: string[] = [];
    const requests: { url: string; type: string }[] = [];
    const origin = new URL(baseURL!).origin;
    const collect = (error: Error) => errors.push(error.stack ?? error.message);
    page.on('pageerror', collect);
    context.on('request', (request) => {
      requests.push({ url: request.url(), type: request.resourceType() });
      if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== origin) external.push(request.url());
    });
    page.on('websocket', (socket) => {
      const url = new URL(socket.url());
      url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
      if (url.origin !== origin) external.push(socket.url());
    });
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (/^https?:/.test(url) && new URL(url).origin !== origin) await route.abort('blockedbyclient');
      else await route.continue();
    });
    await use(errors);
    await attachJSON(info, 'upgrade-runtime-audit', { errors, external, requests });
    page.off('pageerror', collect);
    expect(errors, 'The real arcade and workspace must not produce uncaught browser errors').toEqual([]);
    expect(external, 'No remote maps, audio, assets, accounts, or APIs may be contacted').toEqual([]);
  }, { auto: true }],
});

test.use({ reducedMotion: 'reduce' });
test.setTimeout(120_000);

function game(page: Page): Locator { return page.getByRole('region', { name: 'Snowline Chase game', exact: true }); }
function canvas(page: Page): Locator { return page.getByRole('application', { name: CANVAS_NAME, exact: true }); }
function actions(page: Page): Locator { return game(page).getByRole('group', { name: 'Game actions', exact: true }); }
function action(page: Page, name: string): Locator { return actions(page).getByRole('button', { name, exact: true }); }
function settings(page: Page): Locator { return page.getByRole('region', { name: 'Arcade settings', exact: true }); }
function field(page: Page, name: string): Locator { return settings(page).getByRole('combobox', { name, exact: true }); }
function radar(page: Page): Locator { return game(page).getByRole('complementary', { name: 'City radar', exact: true }); }
async function radarColors(page: Page): Promise<Array<string | null>> {
  // Native per-node attribute reads avoid Firefox's crashing SVG evaluateAll path.
  const cells = await radar(page).locator('svg > rect[width="20"]').all();
  expect(cells).toHaveLength(64);
  const colors: Array<string | null> = [];
  for (const cell of cells) colors.push(await cell.getAttribute('fill'));
  return colors;
}
function gifts(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true }); }
function tags(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true }); }
function health(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Car health', exact: true }); }
function sound(page: Page): Locator { return settings(page).getByRole('checkbox', { name: /^Festive sound\b/ }); }
function firstGift(page: Page): Locator {
  return page.locator('.arcade-achievements article').filter({ has: page.getByRole('heading', { name: 'First gift', level: 3, exact: true }) });
}

async function physics(page: Page): Promise<PhysicsFact> {
  return canvas(page).evaluate((element) => {
    const node = element as HTMLCanvasElement;
    const root = node.closest('[data-arcade-game]')!;
    return {
      runId: Number(node.dataset.runId), phase: node.dataset.gamePhase ?? '',
      x: Number(node.dataset.playerX), z: Number(node.dataset.playerZ), hp: Number(node.dataset.carHp), shots: Number(node.dataset.shotsFired),
      gifts: Number(root.querySelector('progress[aria-label="Gold-watch gifts delivered"]')?.getAttribute('value')),
      tags: Number(root.querySelector('progress[aria-label="Goblins harmlessly tagged"]')?.getAttribute('value')),
      score: Number(root.querySelector('.arcade-stat--score dd')?.textContent?.replace(/,/g, '').trim()),
      clock: root.querySelector('time')?.textContent ?? null,
    };
  });
}

async function displayFrames(page: Page, count = 12): Promise<void> {
  await page.evaluate((count) => new Promise<void>((resolve) => {
    let frames = 0;
    function observe() { if (++frames >= count) resolve(); else requestAnimationFrame(observe); }
    requestAnimationFrame(observe);
  }), count);
}

async function assertFrozen(page: Page): Promise<void> {
  const before = await physics(page);
  const frames = await canvas(page).getAttribute('data-frames');
  await displayFrames(page);
  expect(await physics(page)).toEqual(before);
  expect(await canvas(page).getAttribute('data-frames')).toBe(frames);
}

async function nativeGraphics(page: Page, info: TestInfo, name: string): Promise<void> {
  const result = await canvas(page).evaluate((element) => {
    const node = element as HTMLCanvasElement;
    const gl = node.getContext('webgl2');
    return { live: gl !== null && !gl.isContextLost(), version: gl?.getParameter(gl.VERSION) as string | undefined, canvas2d: node.getContext('2d') !== null, width: node.width, height: node.height, triangles: Number(node.dataset.triangles), frames: Number(node.dataset.frames), quality: node.dataset.graphicsQuality, cosmetic: node.dataset.carCosmetic };
  });
  await attachJSON(info, name, result);
  expect(result.live, 'A real WebGL2 context is required in every project, never a skipped or fake 2D renderer').toBe(true);
  expect(result.version).toMatch(/WebGL\s*2/i);
  expect(result.canvas2d).toBe(false);
  expect(result.width).toBeGreaterThan(0);
  expect(result.height).toBeGreaterThan(0);
  expect(result.triangles).toBeGreaterThan(1_000);
  expect(result.frames).toBeGreaterThan(0);
}

async function ready(page: Page): Promise<void> {
  await expect(canvas(page)).toBeVisible({ timeout: 45_000 });
  await expect.poll(async () => Number(await canvas(page).getAttribute('data-loading-progress')), { message: 'Wait for actual shader compilation, not an invented loading delay', timeout: 45_000 }).toBe(1);
  await expect(canvas(page)).toHaveAttribute('data-loading-stage', 'ready');
}

async function load(page: Page, info: TestInfo): Promise<void> {
  await page.goto('/#minigame');
  await expect(page.getByRole('heading', { name: 'Snowline Chase', level: 1, exact: true })).toBeVisible();
  const capability = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { supported: false, userAgent: navigator.userAgent };
    const result = { supported: true, version: gl.getParameter(gl.VERSION) as string, renderer: gl.getParameter(gl.RENDERER) as string, userAgent: navigator.userAgent };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return result;
  });
  await attachJSON(info, 'real-webgl2-capability', capability);
  expect(capability.supported, 'Unsupported WebGL2 is a reported failure, not a positive-test waiver').toBe(true);
  await ready(page);
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled();
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro');
  await nativeGraphics(page, info, 'actual-ready-renderer');
}

async function start(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start run', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
  await expect(canvas(page)).toBeFocused();
}

async function openSettings(page: Page): Promise<void> {
  await action(page, 'Game settings').click();
  await expect(settings(page)).toBeVisible();
  await expect(action(page, 'Game settings')).toHaveAttribute('aria-expanded', 'true');
}

async function closeSettings(page: Page): Promise<void> {
  await settings(page).getByRole('button', { name: 'Close settings', exact: true }).click();
  await expect(settings(page)).toBeHidden();
  await expect(action(page, 'Game settings')).toHaveAttribute('aria-expanded', 'false');
}

async function profile(page: Page): Promise<ArcadeProfile> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (raw === null) throw new Error('The dedicated arcade profile must be persisted');
    return JSON.parse(raw) as ArcadeProfile;
  }, ARCADE_STORAGE_KEY);
}

async function seedWorkspace(context: BrowserContext): Promise<string> {
  const workspace = createInitialState();
  workspace.tasks[0].done = true;
  workspace.batches[0].name = 'Preserve the workshop through arcade upgrades';
  const raw = JSON.stringify(workspace);
  await context.addInitScript(({ raw, key, foreignKey, foreignValue }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
    if (localStorage.getItem(foreignKey) === null) localStorage.setItem(foreignKey, foreignValue);
    if (sessionStorage.getItem(foreignKey) === null) sessionStorage.setItem(foreignKey, foreignValue);
  }, { raw, key: STORAGE_KEY, foreignKey: FOREIGN_KEY, foreignValue: FOREIGN_VALUE });
  return raw;
}

async function otherStorage(page: Page) {
  return page.evaluate((arcadeKey) => {
    const entries = (storage: Storage, excluded?: string) => Object.fromEntries(Object.keys(storage).filter((key) => key !== excluded).sort().map((key) => [key, storage.getItem(key)]));
    return { local: entries(localStorage, arcadeKey), session: entries(sessionStorage) };
  }, ARCADE_STORAGE_KEY);
}

async function screenshot(page: Page, info: TestInfo, name: string): Promise<void> {
  const path = info.outputPath(`${name}.png`);
  await game(page).screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function centerIsClickable(button: Locator): Promise<void> {
  await button.scrollIntoViewIfNeeded();
  expect(await button.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }), 'Radar/HUD must not occlude the native Start/Resume button center').toBe(true);
}

async function axe(page: Page, info: TestInfo, label: string): Promise<void> {
  await page.evaluate(async () => { await document.fonts.ready; });
  const browser = page.context().browser();
  const needsReflectionFallback = process.platform === 'darwin' && browser?.browserType().name() === 'firefox' && /^159\./.test(browser.version());
  const axeSource = needsReflectionFallback ? `${axeCore.source}\naxe.configure({standards:{ariaAttrs:{'aria-labelledby':{prop:''}}}});` : undefined;
  const result = await new AxeBuilder({ page, axeSource }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  await attachJSON(info, `axe-${label}`, result);
  expect(result.violations, 'Full-document WCAG checks include the shell, radar, settings, and touch UI; no rules are disabled').toEqual([]);
}

async function installShaderAudit(context: BrowserContext): Promise<void> {
  await context.addInitScript((name) => {
    const report = { compiles: 0, links: 0, startSamples: [] as boolean[], pendingStartEnabled: 0 };
    Object.defineProperty(window, '__arcadeShaderAudit', { configurable: true, value: report });
    if (typeof WebGL2RenderingContext === 'undefined') return;
    const prototype = WebGL2RenderingContext.prototype;
    const compile = prototype.compileShader;
    const link = prototype.linkProgram;
    const parameter = prototype.getProgramParameter;
    function tracked(gl: WebGL2RenderingContext): boolean {
      const node = gl.canvas;
      return node instanceof HTMLCanvasElement && node.isConnected && node.getAttribute('aria-label') === name && !gl.isContextLost();
    }
    function startButton(): HTMLButtonElement | undefined {
      return Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Start run');
    }
    prototype.compileShader = function (shader) {
      if (tracked(this)) {
        report.compiles += 1;
        const button = startButton();
        if (button) report.startSamples.push(button.disabled);
      }
      return compile.call(this, shader);
    };
    prototype.linkProgram = function (program) {
      if (tracked(this)) report.links += 1;
      return link.call(this, program);
    };
    prototype.getProgramParameter = function (program, pname) {
      const result = parameter.call(this, program, pname);
      if (tracked(this) && result === false) {
        const completion = this.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
        if ((pname === this.LINK_STATUS || pname === completion) && startButton()?.disabled === false) report.pendingStartEnabled += 1;
      }
      return result;
    };
  }, CANVAS_NAME);
}

async function installProfileWriteAudit(context: BrowserContext): Promise<void> {
  await context.addInitScript((arcadeKey) => {
    const local = window.localStorage;
    const native = Storage.prototype.setItem;
    const report = { writes: 0 };
    Object.defineProperty(window, '__arcadeProfileWriteAudit', { value: report });
    Object.defineProperty(Storage.prototype, 'setItem', { configurable: true, value: function (this: Storage, key: string, value: string) {
      if (this === local && key === arcadeKey) report.writes += 1;
      return native.call(this, key, value);
    } });
  }, ARCADE_STORAGE_KEY);
}

test('real native shader compilation keeps Start disabled and finishes a non-autoplaying WebGL2 intro', async ({ page, context }, info) => {
  await installShaderAudit(context);
  await load(page, info);
  const audit = await page.evaluate(() => (window as unknown as { __arcadeShaderAudit: { compiles: number; links: number; startSamples: boolean[]; pendingStartEnabled: number } }).__arcadeShaderAudit);
  await attachJSON(info, 'native-shader-compilation-audit', audit);
  expect(audit.compiles).toBeGreaterThan(0);
  expect(audit.links).toBeGreaterThan(0);
  expect(audit.startSamples.length).toBeGreaterThan(0);
  expect(audit.startSamples.every(Boolean), 'Native shader work must not happen behind an already-enabled initial Start button').toBe(true);
  expect(audit.pendingStartEnabled).toBe(0);
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro');
  await assertFrozen(page);
});

test('explicit Restart after an injected graphics-init failure waits for native shaders then starts playing', async ({ page, context }, info) => {
  await context.addInitScript(() => {
    const native = HTMLCanvasElement.prototype.getContext;
    let blocked = true;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      if (blocked && /^(?:experimental-)?webgl(?:2)?$/i.test(kind)) return null;
      return Reflect.apply(native, this, [kind, ...args]);
    } });
    window.addEventListener('arcade-test-restore-webgl', () => { blocked = false; });
  });
  await page.goto('/#minigame');
  await expect(page.getByRole('alert', { name: 'The 3D city couldn’t open.', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('arcade-test-restore-webgl')));
  await action(page, 'Restart run').click();
  await ready(page);
  await expect(canvas(page), 'The explicit retry intent must survive asynchronous shader preparation; intro is not a successful restart').toHaveAttribute('data-game-phase', 'playing');
  await nativeGraphics(page, info, 'real-graphics-error-retry');
  const before = Number(await canvas(page).getAttribute('data-frames'));
  await displayFrames(page);
  expect(Number(await canvas(page).getAttribute('data-frames'))).toBeGreaterThan(before);
});

test('radar follows real waiting children, live targets and a freed spawn district after E and Q', async ({ page }, info) => {
  await load(page, info);
  await expect(radar(page).getByRole('img')).toHaveAccessibleName('City minimap: 8 goblins, 10 waiting children, 0 snowballs');
  await expect(radar(page).locator('[data-radar-marker="goblin"]')).toHaveCount(8);
  await expect(radar(page).locator('[data-radar-marker="child"]')).toHaveCount(10);
  await expect(radar(page).locator('[data-radar-marker="player"]')).toHaveCount(1);
  await expect(canvas(page)).toHaveAttribute('data-districts-freed', '0');
  const firstActor = await radar(page).locator('[data-radar-marker="goblin"]').first().getAttribute('data-actor-id');
  const firstChild = await radar(page).locator('[data-radar-marker="child"]').first().getAttribute('data-actor-id');
  const colorsBefore = await radarColors(page);
  const skyBefore = await canvas(page).evaluate((element) => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2')!;
    return Array.from(gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array);
  });
  await start(page);
  await expect(game(page).locator('.arcade-target-status')).toContainText(/Goblin.*1\s*\/\s*1 HP/);
  const reticle = game(page).locator('.arcade-aim-reticle');
  await expect(reticle).toBeVisible();
  const projected = await reticle.evaluate((element) => ({ x: Number.parseFloat((element as HTMLElement).style.left), y: Number.parseFloat((element as HTMLElement).style.top) }));
  expect(projected.x).toBeGreaterThanOrEqual(0); expect(projected.x).toBeLessThanOrEqual(100);
  expect(projected.y).toBeGreaterThanOrEqual(0); expect(projected.y).toBeLessThanOrEqual(100);
  await expect(radar(page).locator(`[data-actor-id="${firstActor}"] circle[r="6"]`)).toHaveCount(1);
  await page.keyboard.press('e');
  await expect(gifts(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await expect(radar(page).locator('[data-radar-marker="child"]')).toHaveCount(9);
  await expect(radar(page).locator(`[data-actor-id="${firstChild}"]`)).toHaveCount(0);
  await expect(radar(page).getByRole('img')).toHaveAccessibleName('City minimap: 8 goblins, 9 waiting children, 0 snowballs');
  await expect(canvas(page)).toHaveAttribute('data-districts-freed', '0');
  await page.keyboard.press('q');
  await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await expect(radar(page).locator('[data-radar-marker="goblin"]')).toHaveCount(7);
  await expect(radar(page).locator(`[data-actor-id="${firstActor}"]`)).toHaveCount(0);
  await expect(radar(page).getByRole('img')).toHaveAccessibleName('City minimap: 7 goblins, 9 waiting children, 0 snowballs');
  await expect(canvas(page)).toHaveAttribute('data-districts-freed', '1');
  await expect(game(page).locator('.arcade-city-status')).toContainText(/1\s*\/\s*8 neighborhoods freed/);
  await expect(game(page)).toContainText('Snowline Gate');
  await expect(game(page)).toContainText('Neighborhood freed');
  const colorsAfter = await radarColors(page);
  expect(colorsAfter).not.toEqual(colorsBefore);
  expect(colorsAfter.some((color, index) => color !== colorsBefore[index])).toBe(true);
  const skyAfter = await canvas(page).evaluate((element) => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2')!;
    return Array.from(gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array);
  });
  expect(skyAfter, 'Actual 3D sky, not only radar metadata, must react to the real defeat').not.toEqual(skyBefore);
  await expect(game(page).locator('.arcade-target-status')).toContainText(/Giant guard.*[45]\s*\/\s*5 HP/);
  await attachJSON(info, 'real-radar-district-restoration', { firstActor, firstChild, projected, colorsBefore, colorsAfter, skyBefore, skyAfter });
  await screenshot(page, info, 'real-radar-and-aim');
});

test('first gift unlocks real Emerald paint; quality and cosmetic persist without resetting the paused run or workshop', async ({ page, context }, info) => {
  const raw = await seedWorkspace(context);
  await installProfileWriteAudit(context);
  await load(page, info);
  const storageBefore = await otherStorage(page);
  await openSettings(page);
  await expect(field(page, 'Car cosmetic').locator('option[value="emerald"]')).toBeDisabled();
  for (const cosmetic of ['glacier', 'gold', 'aurora']) await expect(field(page, 'Car cosmetic').locator(`option[value="${cosmetic}"]`)).toBeDisabled();
  await closeSettings(page);
  await start(page);
  await page.keyboard.press('e');
  await expect(gifts(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await expect(firstGift(page)).toContainText('Earned');
  await expect.poll(async () => (await profile(page)).achievements.includes('first-gift')).toBe(true);
  expect((await profile(page)).completedRuns).toBe(0);
  await openSettings(page);
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'paused');
  for (const difficulty of ['Easy', 'Medium', 'Hard']) await expect(page.getByRole('radio', { name: new RegExp(`^${difficulty}\\b`) })).toBeDisabled();
  const paused = await physics(page);
  await expect(field(page, 'Car cosmetic').locator('option[value="emerald"]')).toBeEnabled();
  await field(page, 'Graphics quality').selectOption('low');
  await ready(page);
  await expect(canvas(page)).toHaveAttribute('data-graphics-quality', 'low');
  expect(await physics(page)).toEqual(paused);
  const low = await canvas(page).screenshot();
  await field(page, 'Graphics quality').selectOption('high');
  await ready(page);
  await expect(canvas(page)).toHaveAttribute('data-graphics-quality', 'high');
  expect(await physics(page)).toEqual(paused);
  const scarletHigh = await canvas(page).screenshot();
  expect(low.equals(scarletHigh), 'Real rendered pixels must change with graphics quality; DPR=1 need not increase canvas width').toBe(false);
  await field(page, 'Car cosmetic').selectOption('emerald');
  await expect(canvas(page)).toHaveAttribute('data-car-cosmetic', 'emerald');
  expect(await physics(page)).toEqual(paused);
  const emeraldHigh = await canvas(page).screenshot();
  expect(emeraldHigh.equals(scarletHigh), 'Paint must change actual rendered car pixels, not just a select or metadata').toBe(false);
  const saved = await profile(page);
  expect(saved.cosmetic).toBe('emerald');
  expect(saved.preferences.graphics).toBe('high');
  expect(saved.completedRuns).toBe(0);
  const writesBeforeNoops = await page.evaluate(() => (window as unknown as { __arcadeProfileWriteAudit: { writes: number } }).__arcadeProfileWriteAudit.writes);
  await field(page, 'Graphics quality').selectOption('high');
  await field(page, 'Car cosmetic').selectOption('emerald');
  await displayFrames(page);
  expect(await page.evaluate(() => (window as unknown as { __arcadeProfileWriteAudit: { writes: number } }).__arcadeProfileWriteAudit.writes), 'Unchanged preferences/paint and no-op milestones must not write per frame').toBe(writesBeforeNoops);
  expect(await otherStorage(page)).toEqual(storageBefore);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(raw);
  await closeSettings(page);
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'paused');
  await assertFrozen(page);
  await action(page, 'Resume game').click();
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
  await page.reload();
  await ready(page);
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'intro');
  await expect(canvas(page)).toHaveAttribute('data-graphics-quality', 'high');
  await expect(canvas(page)).toHaveAttribute('data-car-cosmetic', 'emerald');
  expect((await profile(page)).achievements).toContain('first-gift');
  expect(await otherStorage(page)).toEqual(storageBefore);
});

test('320px large HUD/touch settings and radar never occlude Start/Resume, and pass full-document axe', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await load(page, info);
  await openSettings(page);
  await field(page, 'HUD size').selectOption('large');
  await field(page, 'Touch layout').selectOption('left-handed');
  await field(page, 'Touch button size').selectOption('large');
  await expect(game(page)).toHaveAttribute('data-hud-size', 'large');
  await expect(game(page)).toHaveAttribute('data-touch-layout', 'left-handed');
  await expect(game(page)).toHaveAttribute('data-touch-size', 'large');
  await expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1);
  await axe(page, info, '320px-settings');
  await closeSettings(page);
  const startButton = page.getByRole('button', { name: 'Start run', exact: true });
  await centerIsClickable(startButton);
  await axe(page, info, '320px-large-intro');
  await start(page);
  for (const name of ['Accelerate', 'Fire candy guns', 'Throw Rolex gift', 'Horn']) {
    const control = game(page).getByRole('button', { name, exact: true });
    const rect = await control.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.width).toBeGreaterThanOrEqual(44);
    expect(rect!.height).toBeGreaterThanOrEqual(64);
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(321);
  }
  const fire = (await game(page).getByRole('button', { name: 'Fire candy guns', exact: true }).boundingBox())!;
  const accelerate = (await game(page).getByRole('button', { name: 'Accelerate', exact: true }).boundingBox())!;
  expect(fire.x, 'Left-handed layout must really move actions to the left of steering').toBeLessThan(accelerate.x);
  await action(page, 'Pause game').click();
  const resume = game(page).locator('.arcade-overlay').getByRole('button', { name: 'Resume game', exact: true });
  await centerIsClickable(resume);
  await axe(page, info, '320px-large-paused');
  await resume.click();
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
  await screenshot(page, info, '320px-large-hud-touch-radar');
});

for (const failure of ['getter', 'quota'] as const) {
  test(`arcade ${failure} storage failure keeps rewards usable in memory and never changes workspace or foreign keys`, async ({ page, context }, info) => {
    const workspace = createInitialState();
    workspace.tasks[0].done = true;
    const raw = JSON.stringify(workspace);
    const arcadeRaw = JSON.stringify(createArcadeProfile());
    await context.addInitScript(({ failure, raw, arcadeRaw, workspaceKey, arcadeKey, foreignKey, foreignValue }) => {
      const local = window.localStorage;
      const get = Storage.prototype.getItem;
      const set = Storage.prototype.setItem;
      if (get.call(local, workspaceKey) === null) set.call(local, workspaceKey, raw);
      if (get.call(local, arcadeKey) === null) set.call(local, arcadeKey, arcadeRaw);
      if (get.call(local, foreignKey) === null) set.call(local, foreignKey, foreignValue);
      Object.defineProperty(window, '__arcadeReadNativeStorage', { value: (key: string) => get.call(local, key) });
      if (failure === 'getter') {
        Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Device storage unavailable', 'SecurityError'); } });
      } else {
        Object.defineProperty(Storage.prototype, 'setItem', { configurable: true, value: function (this: Storage, key: string, value: string) {
          if (this === local && key === arcadeKey) throw new DOMException('Arcade quota full', 'QuotaExceededError');
          return set.call(this, key, value);
        } });
      }
    }, { failure, raw, arcadeRaw, workspaceKey: STORAGE_KEY, arcadeKey: ARCADE_STORAGE_KEY, foreignKey: FOREIGN_KEY, foreignValue: FOREIGN_VALUE });
    await load(page, info);
    await start(page);
    await page.keyboard.press('e');
    await expect(gifts(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
    await expect(firstGift(page)).toContainText('Earned');
    await openSettings(page);
    await expect(settings(page).getByRole('status')).toContainText(/storage is unavailable.*stay in memory.*arcade is open/i);
    await field(page, 'Car cosmetic').selectOption('emerald');
    await expect(canvas(page)).toHaveAttribute('data-car-cosmetic', 'emerald');
    const retained = await page.evaluate(({ workspaceKey, arcadeKey, foreignKey }) => {
      const read = (window as unknown as { __arcadeReadNativeStorage(key: string): string | null }).__arcadeReadNativeStorage;
      return { workspace: read(workspaceKey), arcade: read(arcadeKey), foreign: read(foreignKey) };
    }, { workspaceKey: STORAGE_KEY, arcadeKey: ARCADE_STORAGE_KEY, foreignKey: FOREIGN_KEY });
    expect(retained).toEqual({ workspace: raw, arcade: arcadeRaw, foreign: FOREIGN_VALUE });
    await closeSettings(page);
    await expect(canvas(page)).toHaveAttribute('data-game-phase', 'paused');
    await action(page, 'Resume game').click();
    await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
    await page.reload();
    await ready(page);
    await expect(canvas(page)).toHaveAttribute('data-car-cosmetic', 'scarlet');
    await openSettings(page);
    await expect(field(page, 'Car cosmetic').locator('option[value="emerald"]')).toBeDisabled();
  });
}

test('actual incoming radar snowballs end one run; best score and completedRuns persist once through settings and replay', async ({ page, context }, info) => {
  test.setTimeout(180_000);
  const raw = await seedWorkspace(context);
  await load(page, info);
  const originalStorage = await otherStorage(page);
  const historyHandle = await health(page).evaluateHandle((progress) => {
    const root = progress.closest('[data-arcade-game]')!;
    const record = { history: [Number(progress.getAttribute('value'))], maxThreats: 0, warned: false, radarLabels: [] as string[], stop() {} };
    const observer = new MutationObserver(() => {
      const next = Number(progress.getAttribute('value'));
      if (record.history.at(-1) !== next) record.history.push(next);
      const threats = root.querySelectorAll('[data-radar-marker="threat"]').length;
      record.maxThreats = Math.max(record.maxThreats, threats);
      if (root.querySelector('.arcade-threat-warning')?.textContent?.includes('Incoming snowball')) record.warned = true;
      const label = root.querySelector('.arcade-minimap [role="img"]')?.getAttribute('aria-label');
      if (threats > 0 && label && !record.radarLabels.includes(label)) record.radarLabels.push(label);
    });
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['value', 'aria-label'] });
    record.stop = () => observer.disconnect();
    return record;
  });
  try {
    await start(page);
    await page.keyboard.press('e');
    await expect(gifts(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
    await page.keyboard.press('q');
    await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
    await page.keyboard.down('w');
    try { await expect.poll(async () => (await physics(page)).z, { intervals: [25, 50], timeout: 20_000 }).toBeGreaterThan(-71); }
    finally { await page.keyboard.up('w'); }
    await page.keyboard.down('Space');
    try { await expect.poll(async () => Number.parseInt(await game(page).getByText('Speed', { exact: true }).locator('..').locator('dd').innerText(), 10), { intervals: [25, 50], timeout: 20_000 }).toBeLessThanOrEqual(2); }
    finally { await page.keyboard.up('Space'); }
    // Native braking/automation may finish after the final hit clears projectiles.
    // Observe real DOM feedback from before driving; never manufacture a threat.
    await expect.poll(() => historyHandle.evaluate((record) => record.maxThreats), { message: 'Radar must have shown a real fired snowball, not an injected threat', timeout: 20_000 }).toBeGreaterThan(0);
    await expect.poll(() => historyHandle.evaluate((record) => record.warned), { message: 'An actual incoming snowball warning must have appeared', timeout: 20_000 }).toBe(true);
    expect(await historyHandle.evaluate((record) => record.radarLabels.some((label) => /City minimap: 7 goblins, 9 waiting children, [1-9]\d* snowballs/.test(label)))).toBe(true);
    await expect(canvas(page)).toHaveAttribute('data-game-phase', 'gameover', { timeout: 80_000 });
    expect(await historyHandle.evaluate((record) => record.history)).toEqual([100, 85, 70, 55, 40, 25, 10, 0]);
    await expect(page.getByRole('heading', { name: 'Game over', level: 2, exact: true })).toBeVisible();
    const terminal = await physics(page);
    const observed = await historyHandle.evaluate((record) => ({ hp: record.history, maxThreats: record.maxThreats, incomingWarning: record.warned, radarLabels: record.radarLabels }));
    expect(terminal.score).toBe(250);
    await expect.poll(async () => (await profile(page)).completedRuns).toBe(1);
    const recorded = await profile(page);
    expect(recorded.bestScores).toEqual({ easy: terminal.score, medium: 0, hard: 0 });
    expect(recorded.achievements).toContain('first-gift');
    await openSettings(page);
    await field(page, 'Graphics quality').selectOption('low');
    await ready(page);
    await field(page, 'Car cosmetic').selectOption('emerald');
    await expect(canvas(page)).toHaveAttribute('data-car-cosmetic', 'emerald');
    expect(await physics(page)).toEqual(terminal);
    await closeSettings(page);
    await assertFrozen(page);
    expect((await profile(page)).completedRuns).toBe(1);
    expect((await profile(page)).bestScores.easy).toBe(terminal.score);
    await action(page, 'Restart run').click();
    await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
    await expect(health(page)).toHaveAttribute('value', '100');
    await expect(gifts(page)).toHaveAttribute('value', '0');
    expect((await physics(page)).runId).toBeGreaterThan(terminal.runId);
    expect((await profile(page)).completedRuns).toBe(1);
    await expect(canvas(page)).toHaveAttribute('data-graphics-quality', 'low');
    await expect(canvas(page)).toHaveAttribute('data-car-cosmetic', 'emerald');
    expect(await otherStorage(page)).toEqual(originalStorage);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(raw);
    await page.reload();
    await ready(page);
    expect((await profile(page)).completedRuns).toBe(1);
    expect((await profile(page)).bestScores.easy).toBe(250);
    await attachJSON(info, 'actual-one-time-run-record', { terminal, recorded, observed, afterReload: await profile(page) });
  } finally {
    await historyHandle.evaluate((record) => record.stop()).catch(() => {});
    await historyHandle.dispose();
  }
});

test('explicit standard-gamepad API fault injection drives the real engine, and settings block held controller buttons', async ({ page, context }, info) => {
  await context.addInitScript(() => {
    const state = { connected: false, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })) };
    const pad = { id: 'Explicit API-injected standard gamepad (not physical hardware)', index: 0, mapping: 'standard', get connected() { return state.connected; }, get axes() { return state.axes; }, get buttons() { return state.buttons; }, get timestamp() { return performance.now(); } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => state.connected ? [pad, null, null, null] : [null, null, null, null] });
    Object.defineProperty(window, '__arcadeSetGamepad', { value: (next: { connected?: boolean; axes?: number[]; buttons?: Record<string, number> }) => {
      const previous = state.connected;
      if (next.connected !== undefined) state.connected = next.connected;
      if (next.axes) state.axes = next.axes;
      if (next.buttons) for (const [index, value] of Object.entries(next.buttons)) state.buttons[Number(index)] = { pressed: value > 0.5, touched: value > 0, value };
      if (previous !== state.connected) {
        const event = new Event(state.connected ? 'gamepadconnected' : 'gamepaddisconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    } });
  });
  const setPad = (next: { connected?: boolean; axes?: number[]; buttons?: Record<string, number> }) => page.evaluate((next) => (window as unknown as { __arcadeSetGamepad(value: typeof next): void }).__arcadeSetGamepad(next), next);
  await load(page, info);
  await setPad({ connected: true });
  await expect(canvas(page)).toHaveAttribute('data-gamepad-connected', 'true');
  await displayFrames(page, 4);
  await setPad({ buttons: { 9: 1 } });
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
  await setPad({ buttons: { 9: 0, 1: 1 } });
  await expect(gifts(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await setPad({ buttons: { 1: 0 } });
  await openSettings(page);
  const blocked = await physics(page);
  await setPad({ axes: [0, -1, 0, 0], buttons: { 0: 1, 3: 1, 9: 1, 7: 1 } });
  await displayFrames(page, 20);
  expect(await physics(page), 'Controller Start/Y/fire/drive must not bypass settings or reset the run').toEqual(blocked);
  await closeSettings(page);
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'paused');
  await assertFrozen(page);
  await setPad({ axes: [0, 0, 0, 0], buttons: { 0: 0, 3: 0, 9: 0, 7: 0 } });
  await displayFrames(page, 4);
  await action(page, 'Resume game').click();
  await displayFrames(page, 4);
  await setPad({ buttons: { 7: 1 } });
  try { await expect.poll(async () => (await physics(page)).z, { message: 'Injected API axes/triggers must move the actual simulated car', timeout: 15_000 }).toBeGreaterThan(-86); }
  finally { await setPad({ buttons: { 7: 0 } }); }
  await setPad({ buttons: { 0: 1 } });
  try { await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 }); }
  finally { await setPad({ buttons: { 0: 0 } }); }
  expect((await physics(page)).shots).toBeGreaterThan(0);
  await setPad({ buttons: { 9: 1 } });
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'paused');
  await setPad({ buttons: { 9: 0 } });
  await displayFrames(page, 4);
  await setPad({ buttons: { 3: 1 } });
  await expect(canvas(page)).toHaveAttribute('data-game-phase', 'playing');
  await expect(gifts(page)).toHaveAttribute('value', '0');
  await setPad({ buttons: { 3: 0 }, connected: false });
  await expect(canvas(page)).toHaveAttribute('data-gamepad-connected', 'false');
  await attachJSON(info, 'controller-mock-boundary', { browserGamepadApiInjected: true, physicalHardwareClaimed: false, simulationMocked: false, rendererMocked: false });
});

test('sound stays off without AudioContext creation, then explicit opt-in and Resume enable real procedural chimes', async ({ page, context }, info) => {
  await context.addInitScript(() => {
    const report = { contexts: 0, oscillatorStarts: 0 };
    Object.defineProperty(window, '__arcadeAudioAudit', { value: report });
    for (const key of ['AudioContext', 'webkitAudioContext']) {
      const host = window as unknown as Record<string, unknown>;
      const native = host[key];
      if (typeof native === 'function') Object.defineProperty(window, key, { configurable: true, value: new Proxy(native, { construct(target, args, newTarget) {
        report.contexts += 1;
        return Reflect.construct(target, args, newTarget);
      } }) });
    }
    if (typeof OscillatorNode !== 'undefined') {
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) { report.oscillatorStarts += 1; return Reflect.apply(start, this, args); };
    }
  });
  const audit = () => page.evaluate(() => (window as unknown as { __arcadeAudioAudit: { contexts: number; oscillatorStarts: number } }).__arcadeAudioAudit);
  await load(page, info);
  await start(page);
  await page.keyboard.press('q');
  await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  expect(await audit()).toEqual({ contexts: 0, oscillatorStarts: 0 });
  await openSettings(page);
  await expect(sound(page)).not.toBeChecked();
  await sound(page).check();
  expect(await audit(), 'Enabling sound alone must not create or autoplay audio').toEqual({ contexts: 0, oscillatorStarts: 0 });
  await closeSettings(page);
  await action(page, 'Resume game').click();
  await expect.poll(async () => (await audit()).contexts, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.keyboard.down('q');
  try { await expect(tags(page)).toHaveAttribute('value', '2', { timeout: 20_000 }); }
  finally { await page.keyboard.up('q'); }
  await expect.poll(async () => (await audit()).oscillatorStarts, { message: 'A real freed district must produce native procedural audio after opt-in', timeout: 10_000 }).toBeGreaterThan(0);
  await attachJSON(info, 'native-opt-in-audio', await audit());
});

test('unavailable browser audio reports a quiet fallback without breaking real gameplay', async ({ page, context }, info) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined });
  });
  await load(page, info);
  await openSettings(page);
  await sound(page).check();
  await closeSettings(page);
  await start(page);
  await page.keyboard.press('q');
  await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await openSettings(page);
  await expect(settings(page)).toContainText('Sound is unavailable in this browser. The whole game still works quietly.');
  await nativeGraphics(page, info, 'quiet-audio-fallback-real-renderer');
});
