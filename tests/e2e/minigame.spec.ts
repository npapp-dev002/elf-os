import { expect, test as base, type Locator, type Page, type TestInfo } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInitialState } from '../../src/data';
import { STORAGE_KEY } from '../../src/lib/workspace';
import { ARCADE_STORAGE_KEY } from '../../src/game/profile';
import { GIFT_GOAL, GOBLIN_GOAL } from '../../src/game/types';

const GAME_NAME = 'Snowline Chase';
const CANVAS_NAME = 'Snowline Chase 3D driving game';
const INITIAL_Z = -88;

interface RequestRecord { url: string; type: string }
interface RuntimeAudit { requests: RequestRecord[]; external: string[]; errors: string[] }
interface CanvasSample { phase: string; frames: number; triangles: number; x: number; z: number }

async function attachJSON(testInfo: TestInfo, label: string, value: unknown): Promise<void> {
  await mkdir(testInfo.outputDir, { recursive: true });
  const path = testInfo.outputPath(`${label}.json`);
  await writeFile(path, JSON.stringify(value, null, 2), 'utf8');
  await testInfo.attach(label, { path, contentType: 'application/json' });
}

const test = base.extend<{ runtimeAudit: RuntimeAudit }>({
  runtimeAudit: [async ({ page, context, baseURL }, use, testInfo) => {
    const audit: RuntimeAudit = { requests: [], external: [], errors: [] };
    const origin = new URL(baseURL!).origin;
    const request = (request: { url(): string; resourceType(): string }) => {
      const url = request.url();
      audit.requests.push({ url, type: request.resourceType() });
      if (/^https?:/.test(url) && new URL(url).origin !== origin) audit.external.push(url);
    };
    const pageError = (error: Error) => audit.errors.push(error.stack ?? error.message);
    context.on('request', request);
    page.on('pageerror', pageError);
    page.on('websocket', (socket) => {
      const url = new URL(socket.url());
      url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
      if (url.origin !== origin) audit.external.push(socket.url());
    });
    // Record and block an attempted external download; blocking is not a waiver.
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (/^https?:/.test(url) && new URL(url).origin !== origin) await route.abort('blockedbyclient');
      else await route.continue();
    });
    await use(audit);
    await attachJSON(testInfo, 'snowline-runtime-audit', audit);
    context.off('request', request);
    page.off('pageerror', pageError);
    expect(audit.errors, 'The minigame and the base workspace must not produce uncaught browser errors').toEqual([]);
    expect(audit.external, 'No accounts, remote assets, APIs, fonts, or runtime model downloads are allowed').toEqual([]);
  }, { auto: true }],
});

test.use({ reducedMotion: 'reduce' });

function gameCanvas(page: Page): Locator {
  return page.getByRole('application', { name: CANVAS_NAME, exact: true });
}

function gameRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'Snowline Chase game', exact: true });
}

function gameAction(page: Page, name: 'Pause game' | 'Resume game' | 'Restart run'): Locator {
  return gameRegion(page).getByRole('group', { name: 'Game actions', exact: true }).getByRole('button', { name, exact: true });
}

function deliveredProgress(page: Page): Locator {
  return gameRegion(page).getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true });
}

function taggedProgress(page: Page): Locator {
  return gameRegion(page).getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true });
}

function deliveredCounter(page: Page): Locator {
  return deliveredProgress(page).locator('..');
}

function taggedCounter(page: Page): Locator {
  return taggedProgress(page).locator('..');
}

function goalCount(count: number, goal: number): RegExp {
  return new RegExp(`${count}\\s*\\/\\s*${goal}`);
}

function ammunitionCounter(page: Page): Locator {
  return gameRegion(page).locator('.arcade-hud .arcade-inventory');
}

function timerCounter(page: Page): Locator {
  return gameRegion(page).getByText('Time left', { exact: true }).locator('..');
}

async function speedKph(page: Page): Promise<number> {
  const text = await gameRegion(page).getByText('Speed', { exact: true }).locator('..').locator('dd').innerText();
  const value = Number.parseInt(text, 10);
  expect(Number.isFinite(value), 'The real HUD must expose a finite driving speed').toBe(true);
  return value;
}

function isGameScript(request: RequestRecord): boolean {
  return request.type === 'script' && /\/src\/game\/|\/(?:Minigame|SnowlineChase)\.(?:tsx?|jsx?)|\/three(?:[._/-]|$)/i.test(new URL(request.url).pathname);
}

async function navigate(page: Page, name: 'Minigame' | 'Overview' | 'Toy workshop' | 'Settings'): Promise<void> {
  const link = page.getByRole('link', { name, exact: true });
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  if (await menu.isVisible()) {
    // A closing drawer can remain CSS-visible briefly. Use the actual expanded
    // state, rather than mistaking that transition for an already-open menu.
    if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(link).toBeVisible();
  await link.click();
}

async function requireWebGL2(page: Page, testInfo: TestInfo): Promise<void> {
  // Probe the real browser, including software WebGL if supplied by the browser.
  // Never skip a positive rendering test when the environment lacks WebGL2.
  const capability = await page.evaluate(() => {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return { supported: false, userAgent: navigator.userAgent };
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const details = {
      supported: true,
      version: gl.getParameter(gl.VERSION) as string,
      shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION) as string,
      renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as string,
      vendor: gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR) as string,
      userAgent: navigator.userAgent,
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return details;
  });
  await attachJSON(testInfo, 'real-webgl2-capability', capability);
  expect(capability.supported, `${testInfo.project.name}: real WebGL2 is required; unavailable capability is a reported failure, not a 2D substitute`).toBe(true);
}

async function loadGame(page: Page, testInfo: TestInfo, visit = true): Promise<Locator> {
  if (visit) await page.goto('/#minigame');
  await expect(page.getByRole('main').getByRole('heading', { name: GAME_NAME, exact: true, level: 1 })).toBeVisible();
  await requireWebGL2(page, testInfo);
  const canvas = gameCanvas(page);
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('tabindex', '0');
  await expect(canvas).toHaveAttribute('data-game-phase', 'intro');
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled({ timeout: 45_000 });
  return canvas;
}

async function startRun(page: Page, testInfo: TestInfo, loaded = false): Promise<Locator> {
  const canvas = loaded ? gameCanvas(page) : await loadGame(page, testInfo);
  const frames = Number(await canvas.getAttribute('data-frames'));
  await page.getByRole('button', { name: 'Start run', exact: true }).click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  await expect(canvas).toBeFocused();
  await expect.poll(() => canvas.evaluate((node) => Number((node as HTMLCanvasElement).dataset.frames)), { message: 'A real playing run must render additional 3D frames' }).toBeGreaterThan(frames);
  return canvas;
}

async function playerZ(canvas: Locator): Promise<number> {
  return canvas.evaluate((node) => Number((node as HTMLCanvasElement).dataset.playerZ));
}

async function holdKeyUntilMoved(page: Page, canvas: Locator, targetZ: number): Promise<void> {
  await canvas.focus();
  await page.keyboard.down('w');
  try {
    await expect.poll(() => playerZ(canvas), { message: `Holding W must move the real car past z=${targetZ}`, intervals: [25, 50], timeout: 15_000 }).toBeGreaterThan(targetZ);
  } finally {
    await page.keyboard.up('w');
  }
}

async function pursueGoblin(page: Page, canvas: Locator): Promise<void> {
  const before = Number(await taggedProgress(page).getAttribute('value'));
  await canvas.focus();
  await page.keyboard.down('w');
  await page.keyboard.down('f');
  try {
    // The first goblin actually flees at 4.2 m/s. Continue real driving/honking
    // until the live objective records a tag, not an invented fixed position.
    await expect.poll(async () => Number(await taggedProgress(page).getAttribute('value')), { message: 'Driving and honking must catch a real fleeing goblin', intervals: [25, 50], timeout: 15_000 }).toBeGreaterThan(before);
  } finally {
    await page.keyboard.up('f');
    await page.keyboard.up('w');
  }
}

// Observe actual display frames instead of waiting an arbitrary number of ms.
// This neither advances the simulation nor mocks requestAnimationFrame.
async function observeCanvas(canvas: Locator, count = 12): Promise<CanvasSample[]> {
  return canvas.evaluate((element, count) => new Promise<CanvasSample[]>((resolve) => {
    const node = element as HTMLCanvasElement;
    const samples: CanvasSample[] = [];
    function sample() {
      samples.push({ phase: node.dataset.gamePhase ?? '', frames: Number(node.dataset.frames), triangles: Number(node.dataset.triangles), x: Number(node.dataset.playerX), z: Number(node.dataset.playerZ) });
      if (samples.length === count) resolve(samples);
      else requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }), count);
}

function expectFrozen(samples: CanvasSample[]): void {
  expect(samples.length).toBeGreaterThan(1);
  for (const sample of samples) {
    expect(Number.isFinite(sample.frames)).toBe(true);
    expect(Number.isFinite(sample.x)).toBe(true);
    expect(Number.isFinite(sample.z)).toBe(true);
    expect(sample).toEqual(samples[0]);
  }
}

async function expectFreshCounters(page: Page): Promise<void> {
  await expect(deliveredProgress(page)).toHaveAttribute('max', String(GIFT_GOAL));
  await expect(deliveredProgress(page)).toHaveAttribute('value', '0');
  await expect(deliveredCounter(page)).toContainText(goalCount(0, GIFT_GOAL));
  await expect(taggedProgress(page)).toHaveAttribute('max', String(GOBLIN_GOAL));
  await expect(taggedProgress(page)).toHaveAttribute('value', '0');
  await expect(taggedCounter(page)).toContainText(goalCount(0, GOBLIN_GOAL));
  await expect(ammunitionCounter(page)).toContainText(/\b24\b/);
}

async function captureGame(page: Page, testInfo: TestInfo, label: string): Promise<void> {
  const path = testInfo.outputPath(`${label}.png`);
  await gameRegion(page).screenshot({ path });
  await testInfo.attach(label, { path, contentType: 'image/png' });
}

async function expectFreshHud(page: Page): Promise<void> {
  await expectFreshCounters(page);
  await expect(timerCounter(page)).toContainText('2:00');
}

async function remainingSeconds(page: Page): Promise<number> {
  const match = (await timerCounter(page).innerText()).match(/(\d+):(\d{2})/);
  expect(match, 'The live timer must expose minutes and seconds').not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
}

test('loads the game/Three.js only after exact Minigame navigation and supports the deep link', async ({ page, runtimeAudit }, testInfo) => {
  await page.goto('/#overview');
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true, level: 1 })).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  await navigate(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Make yourself at ho-ho-home.', exact: true, level: 1 })).toBeVisible();
  await navigate(page, 'Overview');
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true, level: 1 })).toBeVisible();

  expect(runtimeAudit.requests.filter(isGameScript), 'Existing workspace pages must not eagerly import the minigame or Three.js').toEqual([]);
  await expect(gameCanvas(page)).toHaveCount(0);
  const beforeGame = runtimeAudit.requests.length;
  await navigate(page, 'Minigame');
  await expect(page).toHaveURL(/#minigame$/);
  await expect(page).toHaveTitle('Minigame · ElfOS');
  await expect(page.getByRole('link', { name: 'Minigame', exact: true, includeHidden: true })).toHaveAttribute('href', '#minigame');
  await expect(page.getByRole('link', { name: 'Minigame', exact: true, includeHidden: true })).toHaveAttribute('aria-current', 'page');
  await loadGame(page, testInfo, false);

  const gameRequests = runtimeAudit.requests.slice(beforeGame);
  expect(gameRequests.some(isGameScript), 'Positive control: visiting the game really imports its lazy modules').toBe(true);
  expect(gameRequests.some((request) => request.type === 'script' && /three/i.test(request.url)), 'The real Three.js renderer must be loaded').toBe(true);
  expect(gameRequests.filter((request) => /\.(?:glb|gltf|obj|fbx|hdr|ktx2|mp3|ogg)(?:\?|$)/i.test(request.url)), 'The city must be procedural, not downloaded models or audio').toEqual([]);
  await page.goto('/#minigame');
  await loadGame(page, testInfo, false);
  await expectFreshHud(page);
});

test('renders real WebGL2 geometry above 1,000 triangles, and renders frames only during a run', async ({ page }, testInfo) => {
  const canvas = await loadGame(page, testInfo);
  const renderer = await canvas.evaluate((element) => {
    const node = element as HTMLCanvasElement;
    const gl = node.getContext('webgl2');
    return {
      tag: node.tagName,
      webgl2: gl !== null,
      version: gl?.getParameter(gl.VERSION) as string | undefined,
      contextLost: gl?.isContextLost(),
      canvas2d: node.getContext('2d') !== null,
      width: node.width,
      height: node.height,
      triangles: Number(node.dataset.triangles),
      frames: Number(node.dataset.frames),
    };
  });
  await attachJSON(testInfo, 'actual-game-renderer', renderer);
  expect(renderer.tag).toBe('CANVAS');
  expect(renderer.webgl2, 'The application canvas itself must own a real WebGL2 context').toBe(true);
  expect(renderer.version).toMatch(/WebGL\s*2/i);
  expect(renderer.contextLost).toBe(false);
  expect(renderer.canvas2d, 'A fake 2D game canvas is not a 3D renderer').toBe(false);
  expect(renderer.width).toBeGreaterThan(0);
  expect(renderer.height).toBeGreaterThan(0);
  expect(renderer.triangles).toBeGreaterThan(1_000);
  expect(renderer.frames).toBeGreaterThan(0);
  await expectFreshHud(page);
  expectFrozen(await observeCanvas(canvas));

  await startRun(page, testInfo, true);
  const playing = await observeCanvas(canvas);
  expect(playing.at(-1)!.frames).toBeGreaterThan(playing[0].frames);
  expect(playing.every((sample) => sample.triangles > 1_000)).toBe(true);
  await captureGame(page, testInfo, 'real-webgl2-city');
  await gameAction(page, 'Pause game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  const timer = await timerCounter(page).innerText();
  expectFrozen(await observeCanvas(canvas));
  expect(await timerCounter(page).innerText()).toBe(timer);
  await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  const resumed = await observeCanvas(canvas);
  expect(resumed.at(-1)!.frames).toBeGreaterThan(resumed[0].frames);
});

test('drives with W, pauses without changes, leaves Tab free, and pauses for Ctrl+K overlays', async ({ page }, testInfo) => {
  const canvas = await startRun(page, testInfo);
  expect(await playerZ(canvas)).toBeCloseTo(INITIAL_Z);
  await holdKeyUntilMoved(page, canvas, INITIAL_Z + 3);
  await canvas.focus();
  await page.keyboard.press('p');
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  const timer = await timerCounter(page).innerText();
  const ammunition = await ammunitionCounter(page).innerText();
  await canvas.focus();
  await page.keyboard.down('w');
  await page.keyboard.press('e');
  await page.keyboard.press('f');
  await page.keyboard.press('q');
  try { expectFrozen(await observeCanvas(canvas)); }
  finally { await page.keyboard.up('w'); }
  expect(await timerCounter(page).innerText()).toBe(timer);
  expect(await ammunitionCounter(page).innerText()).toBe(ammunition);

  await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  await canvas.focus();
  await page.keyboard.press('Tab');
  await expect(canvas, 'The driving application must never trap native Tab').not.toBeFocused();
  await canvas.focus();
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Find a little magic', exact: true });
  await expect(palette).toBeVisible();
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  const overlayTimer = await timerCounter(page).innerText();
  const overlayAmmunition = await ammunitionCounter(page).innerText();
  const search = palette.getByRole('searchbox', { name: 'Search everything', exact: true });
  await expect(search).toBeFocused();
  await search.fill('wef snowline');
  expectFrozen(await observeCanvas(canvas));
  expect(await timerCounter(page).innerText()).toBe(overlayTimer);
  expect(await ammunitionCounter(page).innerText()).toBe(overlayAmmunition);
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(gameAction(page, 'Resume game')).toBeVisible();
  await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  await expect(canvas).toBeFocused();
});

test('does not capture driving keys outside the focused game canvas', async ({ page }, testInfo) => {
  const canvas = await startRun(page, testInfo);
  const pause = gameAction(page, 'Pause game');
  await pause.focus();
  await expect(pause).toBeFocused();
  const timeBefore = await remainingSeconds(page);
  await page.keyboard.down('w');
  await page.keyboard.press('e');
  await page.keyboard.press('f');
  await page.keyboard.press('q');
  try {
    const samples = await observeCanvas(canvas);
    expect(samples.every((sample) => sample.x === 0 && sample.z === INITIAL_Z)).toBe(true);
    expect(samples.at(-1)!.frames).toBeGreaterThan(samples[0].frames);
    await expectFreshCounters(page);
    await expect.poll(() => remainingSeconds(page), { message: 'A playing run keeps its normal timer while a HUD control has focus' }).toBeLessThan(timeBefore);
    expect(await playerZ(canvas)).toBe(INITIAL_Z);
  } finally { await page.keyboard.up('w'); }
  await holdKeyUntilMoved(page, canvas, INITIAL_Z + 2);
});

test('steers in chase-camera directions, reverses, handbrakes, and supports P/R keyboard actions', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const canvas = await startRun(page, testInfo);
  const playerX = () => canvas.evaluate((node) => Number((node as HTMLCanvasElement).dataset.playerX));
  async function restartWithKeyboard() {
    await canvas.focus();
    await page.keyboard.press('r');
    await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
    await expect.poll(() => playerZ(canvas)).toBe(INITIAL_Z);
    expect(await playerX()).toBe(0);
    await expectFreshCounters(page);
  }

  for (const direction of [{ key: 'd', sign: -1 }, { key: 'a', sign: 1 }]) {
    await restartWithKeyboard();
    await page.keyboard.down('w');
    await page.keyboard.down(direction.key);
    try {
      await expect.poll(async () => (await playerX()) * direction.sign, { message: `${direction.key.toUpperCase()} must steer in its real chase-camera direction`, intervals: [25, 50], timeout: 10_000 }).toBeGreaterThan(1.5);
      expect(await playerZ(canvas)).toBeGreaterThan(INITIAL_Z);
    } finally {
      await page.keyboard.up(direction.key);
      await page.keyboard.up('w');
    }
  }

  await restartWithKeyboard();
  await page.keyboard.down('ArrowDown');
  try {
    await expect.poll(() => playerZ(canvas), { message: 'The real brake/reverse key must drive backwards from rest', intervals: [25, 50], timeout: 10_000 }).toBeLessThan(INITIAL_Z - 2);
  } finally { await page.keyboard.up('ArrowDown'); }
  const movingSpeed = await speedKph(page);
  expect(movingSpeed).toBeGreaterThan(5);
  await page.keyboard.down('Space');
  try {
    await expect.poll(() => speedKph(page), { message: 'Holding the real handbrake must slow the moving car', intervals: [25, 50], timeout: 5_000 }).toBeLessThanOrEqual(movingSpeed / 2);
  } finally { await page.keyboard.up('Space'); }
  await page.keyboard.press('p');
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  expectFrozen(await observeCanvas(canvas));
  await page.keyboard.press('p');
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  const resumed = await observeCanvas(canvas);
  expect(resumed.at(-1)!.frames).toBeGreaterThan(resumed[0].frames);
  await restartWithKeyboard();
});

test('finds Minigame through command search and can navigate back out through the same palette', async ({ page }, testInfo) => {
  await page.goto('/#overview');
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true, level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Find a little magic', exact: true });
  await expect(palette).toBeVisible();
  const search = palette.getByRole('searchbox', { name: 'Search everything', exact: true });
  await search.fill('Snowline');
  const result = palette.getByRole('button', { name: /^Minigame\b/ });
  await expect(result).toHaveCount(1);
  await search.press('ArrowDown');
  await expect(result).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  await expect(page).toHaveURL(/#minigame$/);
  const canvas = await loadGame(page, testInfo, false);
  await startRun(page, testInfo, true);
  await page.keyboard.press('Control+k');
  await expect(palette).toBeVisible();
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  await search.fill('Overview');
  await expect(palette.getByRole('button', { name: /^Overview\b/ })).toBeVisible();
  await search.press('Enter');
  await expect(palette).toBeHidden();
  await expect(page).toHaveURL(/#overview$/);
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true, level: 1 })).toBeVisible();
  await expect(canvas).toHaveCount(0);
});

test('E delivers a real Rolex arc to the first child, and F/car contact tags a goblin after driving', async ({ page }, testInfo) => {
  const canvas = await startRun(page, testInfo);
  await expectFreshCounters(page);
  await page.keyboard.press('e');
  await expect(ammunitionCounter(page)).toContainText(/\b23\b/);
  await expect(deliveredCounter(page), 'The HUD must count a gift only after the real thrown arc reaches its recipient').toContainText(goalCount(1, GIFT_GOAL));
  await expect(taggedCounter(page)).toContainText(goalCount(0, GOBLIN_GOAL));
  await pursueGoblin(page, canvas);
  await expect(taggedCounter(page)).toContainText(goalCount(1, GOBLIN_GOAL));
  await gameAction(page, 'Pause game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  await expect(deliveredCounter(page)).toContainText(goalCount(1, GIFT_GOAL));
  await expect(ammunitionCounter(page)).toContainText(/\b23\b/);
});

for (const width of [320, 390]) {
  test(`fits ${width}px and supports real pointer acceleration, gifts, horns, and pause`, async ({ page, isMobile }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const canvas = await startRun(page, testInfo);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    await expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(1);
    const accelerate = page.getByRole('button', { name: 'Accelerate', exact: true });
    const gift = page.getByRole('button', { name: 'Throw Rolex gift', exact: true });
    const horn = page.getByRole('button', { name: 'Horn', exact: true });
    for (const control of [accelerate, gift, horn]) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    }
    if (isMobile) await gift.tap();
    else await gift.click();
    await expect(deliveredCounter(page)).toContainText(goalCount(1, GIFT_GOAL));
    await expect(ammunitionCounter(page)).toContainText(/\b23\b/);

    await accelerate.scrollIntoViewIfNeeded();
    const box = (await accelerate.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    try {
      await expect.poll(() => playerZ(canvas), { message: 'A native held pointer on Accelerate must approach the real fleeing goblin', intervals: [25, 50], timeout: 15_000 }).toBeGreaterThan(-68.5);
      await page.mouse.move(1, 1);
    } finally { await page.mouse.up(); }
    if (isMobile) await horn.tap();
    else await horn.click();
    await expect(taggedCounter(page)).toContainText(goalCount(1, GOBLIN_GOAL));
    await captureGame(page, testInfo, `pointer-game-${width}px`);
    await gameAction(page, 'Pause game').click();
    await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
    expectFrozen(await observeCanvas(canvas));
    await expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(1);
  });
}

test('restart and reload create fresh game state while the existing v1 workshop stays byte-for-byte intact', async ({ page, context }, testInfo) => {
  test.setTimeout(60_000);
  const workspace = createInitialState();
  workspace.batches[0].name = 'Preserved v1 workshop batch';
  workspace.batches[0].stage = 'quality';
  workspace.batches[0].completed = workspace.batches[0].quantity;
  workspace.tasks[0].done = true;
  workspace.preferences.snow = false;
  const raw = JSON.stringify(workspace);
  await context.addInitScript(({ key, raw }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
    if (localStorage.getItem('another-product-workspace') === null) localStorage.setItem('another-product-workspace', 'keep my data');
  }, { key: STORAGE_KEY, raw });
  const canvas = await startRun(page, testInfo);
  await page.keyboard.press('e');
  await expect(deliveredCounter(page)).toContainText(goalCount(1, GIFT_GOAL));
  await holdKeyUntilMoved(page, canvas, INITIAL_Z + 3);
  await gameAction(page, 'Pause game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  const storageBefore = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])));
  expect(storageBefore[STORAGE_KEY]).toBe(raw);
  const restart = gameAction(page, 'Restart run');
  // Observe the first real display frame after the native click. The new run's
  // timer legitimately advances while slower browsers perform later assertions.
  const restartFrame = await restart.evaluateHandle((button) => {
    const root = button.closest('[data-arcade-game]')!;
    return { snapshot: new Promise<{ clock: string | null; delivered: string | null; tagged: string | null; watches: string | null; x: number; z: number }>((resolve) => {
      button.addEventListener('click', () => requestAnimationFrame(() => {
        const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
        resolve({
          clock: root.querySelector('time')?.textContent ?? null,
          delivered: root.querySelector('progress[aria-label="Gold-watch gifts delivered"]')?.getAttribute('value') ?? null,
          tagged: root.querySelector('progress[aria-label="Goblins harmlessly tagged"]')?.getAttribute('value') ?? null,
          watches: root.querySelector('.arcade-inventory strong')?.textContent ?? null,
          x: Number(canvas.dataset.playerX),
          z: Number(canvas.dataset.playerZ),
        });
      }), { once: true });
    }) };
  });
  await restart.click();
  const freshFrame = await restartFrame.evaluate((record) => record.snapshot);
  expect(freshFrame).toEqual({ clock: '2:00', delivered: '0', tagged: '0', watches: '24', x: 0, z: INITIAL_Z });
  await restartFrame.dispose();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  await expectFreshCounters(page);
  expect(await playerZ(canvas)).toBe(INITIAL_Z);
  await page.keyboard.press('e');
  await expect(deliveredCounter(page)).toContainText(goalCount(1, GIFT_GOAL));
  await page.reload();
  await loadGame(page, testInfo, false);
  await expectFreshHud(page);
  expect(await playerZ(gameCanvas(page))).toBe(INITIAL_Z);
  const afterStorage = await page.evaluate((arcadeKey) => Object.fromEntries(Object.keys(localStorage).filter((key) => key !== arcadeKey).sort().map((key) => [key, localStorage.getItem(key)])), ARCADE_STORAGE_KEY);
  const unchangedStorage = Object.fromEntries(Object.entries(storageBefore).filter(([key]) => key !== ARCADE_STORAGE_KEY));
  expect(afterStorage, 'Arcade records may use only their own key; all original workspace and foreign storage must remain byte-for-byte intact').toEqual(unchangedStorage);
  await navigate(page, 'Toy workshop');
  await expect(page.getByRole('article', { name: 'Preserved v1 workshop batch, Quality check', exact: true })).toBeVisible();
  await navigate(page, 'Overview');
  await expect(page.getByRole('main').getByRole('checkbox', { name: workspace.tasks[0].title, exact: true })).toBeChecked();
});

test('leaving the game removes its canvas, pending animation frame, and native keyboard listeners', async ({ page, context }, testInfo) => {
  // Passive instrumentation around native APIs; no game callbacks, inputs,
  // simulation state, delivery events, or WebGL calls are manufactured.
  await context.addInitScript(() => {
    const requestFrame = window.requestAnimationFrame.bind(window);
    const cancelFrame = window.cancelAnimationFrame.bind(window);
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    const pending = new Set<number>();
    const keys: { target: EventTarget; type: string; listener: EventListenerOrEventListenerObject | null; capture: boolean }[] = [];
    let scheduled = 0;
    let executed = 0;
    const fromGame = () => /\/src\/game\//.test(new Error().stack ?? '');
    function publish() {
      const node = document.documentElement;
      if (!node) return;
      node.dataset.snowlinePendingFrames = String(pending.size);
      node.dataset.snowlineScheduledFrames = String(scheduled);
      node.dataset.snowlineExecutedFrames = String(executed);
      node.dataset.snowlineKeyListeners = String(keys.length);
    }
    window.requestAnimationFrame = (callback) => {
      const game = fromGame();
      const id = requestFrame((time) => {
        if (game) { pending.delete(id); executed += 1; publish(); }
        callback(time);
      });
      if (game) { pending.add(id); scheduled += 1; publish(); }
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      pending.delete(id);
      publish();
      cancelFrame(id);
    };
    Object.defineProperty(EventTarget.prototype, 'addEventListener', {
      configurable: true,
      value: function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
        const capture = typeof options === 'boolean' ? options : options?.capture ?? false;
        if (/^key(?:down|up)$/.test(type) && fromGame() && !keys.some((record) => record.target === this && record.type === type && record.listener === listener && record.capture === capture)) {
          keys.push({ target: this, type, listener, capture });
          publish();
        }
        return add.call(this, type, listener, options);
      },
    });
    Object.defineProperty(EventTarget.prototype, 'removeEventListener', {
      configurable: true,
      value: function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
        const capture = typeof options === 'boolean' ? options : options?.capture ?? false;
        const index = keys.findIndex((record) => record.target === this && record.type === type && record.listener === listener && record.capture === capture);
        if (index >= 0) { keys.splice(index, 1); publish(); }
        return remove.call(this, type, listener, options);
      },
    });
  });
  const canvas = await startRun(page, testInfo);
  const oldCanvas = await canvas.elementHandle();
  expect(oldCanvas).not.toBeNull();
  const probe = () => page.evaluate(() => ({ pending: Number(document.documentElement.dataset.snowlinePendingFrames), scheduled: Number(document.documentElement.dataset.snowlineScheduledFrames), executed: Number(document.documentElement.dataset.snowlineExecutedFrames), keys: Number(document.documentElement.dataset.snowlineKeyListeners) }));
  await expect.poll(async () => (await probe()).scheduled, { message: 'Positive control: the probe must observe real game RAF scheduling' }).toBeGreaterThan(0);
  expect((await probe()).keys, 'Positive control: the probe must observe actual game keyboard handlers').toBeGreaterThan(0);
  await holdKeyUntilMoved(page, canvas, INITIAL_Z + 2);
  await navigate(page, 'Overview');
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true, level: 1 })).toBeVisible();
  await expect(canvas).toHaveCount(0);
  expect(await oldCanvas!.evaluate((node) => node.isConnected)).toBe(false);
  await expect.poll(async () => (await probe()).pending).toBe(0);
  await expect.poll(async () => (await probe()).keys).toBe(0);
  const stopped = await probe();
  await oldCanvas!.evaluate(() => new Promise<void>((resolve) => {
    let frames = 0;
    function observe() { if (++frames === 12) resolve(); else requestAnimationFrame(observe); }
    requestAnimationFrame(observe);
  }));
  expect(await probe()).toEqual(stopped);
  await page.keyboard.press('w');
  await page.keyboard.press('e');
  await page.keyboard.press('f');
  await page.keyboard.press('q');
  await expect(canvas).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Find a little magic', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await navigate(page, 'Minigame');
  await loadGame(page, testInfo, false);
  await expectFreshHud(page);
  await oldCanvas!.dispose();
});

test('recovers from real WebGL context loss with progress preserved and explicit manual resume', async ({ page }, testInfo) => {
  const canvas = await startRun(page, testInfo);
  await page.keyboard.press('e');
  await expect(deliveredProgress(page)).toHaveAttribute('value', '1');
  await holdKeyUntilMoved(page, canvas, INITIAL_Z + 2);
  const extension = await canvas.evaluateHandle((node) => (node as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context') ?? null);
  expect(await extension.evaluate((value) => value !== null), 'The actual renderer must expose native context loss/restoration for this capability test').toBe(true);
  try {
    await extension.evaluate((value) => value!.loseContext());
    const fallback = page.getByRole('alert', { name: 'The 3D city couldn’t open.', exact: true });
    await expect(fallback).toBeVisible();
    await expect(fallback).toContainText(/WebGL/);
    // Error presentation intentionally removes the canvas from the accessibility
    // tree, while keeping its native context available for real restoration.
    const retainedCanvas = page.locator(`canvas[role="application"][aria-label="${CANVAS_NAME}"]`);
    await expect(retainedCanvas).toHaveAttribute('data-game-phase', 'paused');
    expect(await retainedCanvas.evaluate((node) => (node as HTMLCanvasElement).getContext('webgl2')!.isContextLost())).toBe(true);
    const interrupted = await observeCanvas(retainedCanvas);
    expectFrozen(interrupted);
    await captureGame(page, testInfo, 'real-context-loss-fallback');

    await extension.evaluate((value) => value!.restoreContext());
    await expect(fallback).toBeHidden({ timeout: 15_000 });
    await expect(gameAction(page, 'Resume game')).toBeEnabled();
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
    await expect(deliveredProgress(page)).toHaveAttribute('value', '1');
    await expect(ammunitionCounter(page)).toContainText(/\b23\b/);
    const restoredClock = await timerCounter(page).innerText();
    const restored = await observeCanvas(canvas);
    expectFrozen(restored);
    expect(restored[0].x).toBe(interrupted[0].x);
    expect(restored[0].z).toBe(interrupted[0].z);
    expect(restored[0].triangles).toBeGreaterThan(1_000);
    expect(await timerCounter(page).innerText()).toBe(restoredClock);
    expect(await canvas.evaluate((node) => (node as HTMLCanvasElement).getContext('webgl2')!.isContextLost())).toBe(false);
    await gameAction(page, 'Resume game').click();
    await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
    await expect(canvas).toBeFocused();
    const resumed = await observeCanvas(canvas);
    expect(resumed.at(-1)!.frames).toBeGreaterThan(resumed[0].frames);
    expect(resumed.every((sample) => sample.triangles > 1_000)).toBe(true);
  } finally { await extension.dispose(); }
});

test('pauses for the navigation menu and browser blur/visibility lifecycle, without automatic resume', async ({ page, context }, testInfo) => {
  test.setTimeout(60_000);
  await context.addInitScript(() => {
    let blurEvents = 0;
    let visibilityEvents = 0;
    window.addEventListener('blur', (event) => { if (event.isTrusted) document.documentElement.dataset.snowlineNativeBlurEvents = String(++blurEvents); });
    document.addEventListener('visibilitychange', (event) => { if (event.isTrusted) document.documentElement.dataset.snowlineNativeVisibilityEvents = String(++visibilityEvents); });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const canvas = await startRun(page, testInfo);
  const retainedCanvas = page.locator(`canvas[role="application"][aria-label="${CANVAS_NAME}"]`);
  await holdKeyUntilMoved(page, canvas, INITIAL_Z + 2);
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(retainedCanvas).toHaveAttribute('data-game-phase', 'paused');
  expectFrozen(await observeCanvas(retainedCanvas));
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');

  const other = await context.newPage();
  try {
    await other.goto('about:blank');
    await other.bringToFront();
    const lifecycle = await page.evaluate(() => ({ hidden: document.hidden, focused: document.hasFocus(), visibility: document.visibilityState, blurEvents: Number(document.documentElement.dataset.snowlineNativeBlurEvents ?? '0'), visibilityEvents: Number(document.documentElement.dataset.snowlineNativeVisibilityEvents ?? '0') }));
    await attachJSON(testInfo, 'native-background-lifecycle', lifecycle);
    if (lifecycle.hidden || !lifecycle.focused || lifecycle.blurEvents + lifecycle.visibilityEvents > 0) {
      await expect(retainedCanvas).toHaveAttribute('data-game-phase', 'paused');
      const stoppedClock = await timerCounter(page).innerText();
      await page.bringToFront();
      await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
      expectFrozen(await observeCanvas(canvas));
      expect(await timerCounter(page).innerText()).toBe(stoppedClock);
    } else {
      // Headless tab activation in the installed engines leaves every document
      // visible/focused and sends no native events. Report that capability, never
      // claim this exercised a real hidden document or weakened WebGL assertion.
      expect(lifecycle).toEqual({ hidden: false, focused: true, visibility: 'visible', blurEvents: 0, visibilityEvents: 0 });
      await expect(retainedCanvas).toHaveAttribute('data-game-phase', 'playing');
    }
  } finally {
    await page.bringToFront();
    await other.close();
  }
  if (await canvas.getAttribute('data-game-phase') === 'paused') await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');

  // Explicit browser-lifecycle fault injection only. The actual engine,
  // simulation, WebGL renderer, RAF, and game controls are never replaced.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  const blurredClock = await timerCounter(page).innerText();
  expectFrozen(await observeCanvas(canvas));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  expect(await timerCounter(page).innerText()).toBe(blurredClock);
  await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');

  const hiddenPolicy = await page.evaluateHandle(() => {
    const original = Object.getOwnPropertyDescriptor(document, 'hidden');
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    return { restore() {
      if (original) Object.defineProperty(document, 'hidden', original);
      else Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    } };
  });
  try {
    expect(await page.evaluate(() => document.hidden), 'The injected browser policy really reports a hidden document').toBe(true);
    await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
    const hiddenClock = await timerCounter(page).innerText();
    await gameAction(page, 'Resume game').click();
    await expect(canvas, 'A hidden document must reject a resume action').toHaveAttribute('data-game-phase', 'paused');
    expectFrozen(await observeCanvas(canvas));
    expect(await timerCounter(page).innerText()).toBe(hiddenClock);
  } finally {
    await hiddenPolicy.evaluate((policy) => policy.restore());
    await hiddenPolicy.dispose();
  }
  await expect(canvas).toHaveAttribute('data-game-phase', 'paused');
  await attachJSON(testInfo, 'controlled-browser-lifecycle', { blurEventInjected: true, hiddenPolicyInjected: true, simulationMocked: false, rendererMocked: false });
  await gameAction(page, 'Resume game').click();
  await expect(canvas).toHaveAttribute('data-game-phase', 'playing');
  await expect(canvas).toBeFocused();
});

test('shows an honest WebGL-unavailable fallback without breaking the base workspace', async ({ page, context }, testInfo) => {
  await context.addInitScript(() => {
    const native = HTMLCanvasElement.prototype.getContext;
    let attempts = 0;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (/^(?:experimental-)?webgl(?:2)?$/i.test(type)) {
          attempts += 1;
          if (document.documentElement) document.documentElement.dataset.snowlineBlockedWebglAttempts = String(attempts);
          return null;
        }
        return Reflect.apply(native, this, [type, ...args]);
      },
    });
  });
  await page.goto('/#minigame');
  await expect(page.getByRole('heading', { name: GAME_NAME, exact: true, level: 1 })).toBeVisible();
  const fallback = page.getByRole('alert').filter({ hasText: /WebGL|3D|graphics/i });
  await expect(fallback).toBeVisible();
  await expect(fallback).toContainText(/unavailable|not available|not supported|could not|couldn.t|unable|support/i);
  await expect.poll(() => page.evaluate(() => Number(document.documentElement.dataset.snowlineBlockedWebglAttempts)), { message: 'Positive control: engine initialization actually attempted WebGL' }).toBeGreaterThan(0);
  await expect(gameCanvas(page)).toHaveCount(0);
  await testInfo.attach('webgl-unavailable-fallback', { body: await fallback.innerText(), contentType: 'text/plain' });
  await navigate(page, 'Overview');
  await expect(page.getByRole('heading', { name: 'Good morning, Juniper', exact: true, level: 1 })).toBeVisible();
  const task = page.getByRole('main').getByRole('checkbox').first();
  const initial = await task.isChecked();
  await task.setChecked(!initial);
  await expect(task).toBeChecked({ checked: !initial });
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Find a little magic', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await navigate(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Make yourself at ho-ho-home.', exact: true, level: 1 })).toBeVisible();
});
