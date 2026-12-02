import { expect, test as base, type Locator, type Page, type TestInfo } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInitialState } from '../../src/data';
import { STORAGE_KEY } from '../../src/lib/workspace';
import { ARCADE_STORAGE_KEY } from '../../src/game/profile';
import { GIFT_GOAL, GOBLIN_GOAL, INITIAL_WATCHES, MAX_CAR_HP, PROTESTER_GOAL, SNOWBALL_DAMAGE } from '../../src/game/types';

const CANVAS_NAME = 'Snowline Chase 3D driving game';
const INITIAL_Z = -88;

interface FrameFact { phase: string; frames: number; triangles: number; x: number; z: number; hp: number; shots: number; cheer: number }

async function attachJSON(testInfo: TestInfo, name: string, value: unknown): Promise<void> {
  await mkdir(testInfo.outputDir, { recursive: true });
  const path = testInfo.outputPath(`${name}.json`);
  await writeFile(path, JSON.stringify(value, null, 2), 'utf8');
  await testInfo.attach(name, { path, contentType: 'application/json' });
}

const test = base.extend<{ combatRuntime: string[] }>({
  combatRuntime: [async ({ page, context, baseURL }, use, testInfo) => {
    const errors: string[] = [];
    const external: string[] = [];
    const requests: { url: string; type: string }[] = [];
    const origin = new URL(baseURL!).origin;
    const collectError = (error: Error) => errors.push(error.stack ?? error.message);
    page.on('pageerror', collectError);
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
    await attachJSON(testInfo, 'combat-runtime-audit', { errors, external, requests });
    page.off('pageerror', collectError);
    expect(errors, 'Real combat and the base workspace must not throw uncaught browser errors').toEqual([]);
    expect(external, 'Combat must not download assets or contact accounts/APIs/third parties').toEqual([]);
  }, { auto: true }],
});

test.use({ reducedMotion: 'reduce' });

function game(page: Page): Locator { return page.getByRole('region', { name: 'Snowline Chase game', exact: true }); }
function canvas(page: Page): Locator { return page.getByRole('application', { name: CANVAS_NAME, exact: true }); }
function action(page: Page, name: 'Pause game' | 'Resume game' | 'Restart run'): Locator {
  return game(page).getByRole('group', { name: 'Game actions', exact: true }).getByRole('button', { name, exact: true });
}
function health(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Car health', exact: true }); }
function protesters(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Protesters cleared', exact: true }); }
function city(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Christmas city restored', exact: true }); }
function tags(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Goblins harmlessly tagged', exact: true }); }
function gifts(page: Page): Locator { return game(page).getByRole('progressbar', { name: 'Gold-watch gifts delivered', exact: true }); }
function inventory(page: Page): Locator { return game(page).locator('.arcade-inventory'); }

async function value(progress: Locator): Promise<number> {
  const result = Number(await progress.getAttribute('value'));
  expect(Number.isFinite(result), 'A real accessible HUD objective must expose a finite value').toBe(true);
  return result;
}

async function facts(node: Locator): Promise<FrameFact> {
  return node.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    return { phase: canvas.dataset.gamePhase ?? '', frames: Number(canvas.dataset.frames), triangles: Number(canvas.dataset.triangles), x: Number(canvas.dataset.playerX), z: Number(canvas.dataset.playerZ), hp: Number(canvas.dataset.carHp), shots: Number(canvas.dataset.shotsFired), cheer: Number(canvas.dataset.cityCheer) };
  });
}

async function observe(node: Locator, count = 12): Promise<FrameFact[]> {
  return node.evaluate((element, count) => new Promise<FrameFact[]>((resolve) => {
    const canvas = element as HTMLCanvasElement;
    const samples: FrameFact[] = [];
    function read() {
      samples.push({ phase: canvas.dataset.gamePhase ?? '', frames: Number(canvas.dataset.frames), triangles: Number(canvas.dataset.triangles), x: Number(canvas.dataset.playerX), z: Number(canvas.dataset.playerZ), hp: Number(canvas.dataset.carHp), shots: Number(canvas.dataset.shotsFired), cheer: Number(canvas.dataset.cityCheer) });
      if (samples.length === count) resolve(samples);
      else requestAnimationFrame(read);
    }
    requestAnimationFrame(read);
  }), count);
}

function expectFrozen(samples: FrameFact[]): void {
  expect(samples.length).toBeGreaterThan(1);
  for (const sample of samples) {
    expect(Object.entries(sample).filter(([key]) => key !== 'phase').every(([, value]) => typeof value === 'number' && Number.isFinite(value))).toBe(true);
    expect(sample).toEqual(samples[0]);
  }
}

async function clearColor(node: Locator): Promise<number[]> {
  return node.evaluate((element) => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2');
    if (!gl || gl.isContextLost()) throw new Error('The actual combat canvas must have a live WebGL2 context');
    // This is native renderer state, not a fabricated cheer/decor counter.
    return Array.from(gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array);
  });
}

async function load(page: Page, testInfo: TestInfo): Promise<Locator> {
  await page.goto('/#minigame');
  await expect(page.getByRole('heading', { name: 'Snowline Chase', level: 1, exact: true })).toBeVisible();
  const capability = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { supported: false, userAgent: navigator.userAgent };
    const result = { supported: true, version: gl.getParameter(gl.VERSION) as string, renderer: gl.getParameter(gl.RENDERER) as string, userAgent: navigator.userAgent };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return result;
  });
  await attachJSON(testInfo, 'actual-combat-webgl2-capability', capability);
  expect(capability.supported, 'Combat requires real WebGL2 in every project; no unsupported-browser skips or 2D substitutes').toBe(true);
  const node = canvas(page);
  await expect(node).toBeVisible();
  await expect(node).toHaveAttribute('data-game-phase', 'intro');
  await expect(page.getByRole('button', { name: 'Start run', exact: true })).toBeEnabled({ timeout: 45_000 });
  const renderer = await node.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const gl = canvas.getContext('webgl2');
    return { version: gl?.getParameter(gl.VERSION) as string | undefined, live: gl !== null && !gl.isContextLost(), canvas2d: canvas.getContext('2d') !== null, triangles: Number(canvas.dataset.triangles), frames: Number(canvas.dataset.frames) };
  });
  await attachJSON(testInfo, 'actual-combat-renderer', renderer);
  expect(renderer.live).toBe(true);
  expect(renderer.version).toMatch(/WebGL\s*2/i);
  expect(renderer.canvas2d).toBe(false);
  expect(renderer.triangles).toBeGreaterThan(1_000);
  expect(renderer.frames).toBeGreaterThan(0);
  return node;
}

async function start(page: Page, testInfo: TestInfo, loaded?: Locator): Promise<Locator> {
  const node = loaded ?? await load(page, testInfo);
  const before = (await facts(node)).frames;
  await page.getByRole('button', { name: 'Start run', exact: true }).click();
  await expect(node).toHaveAttribute('data-game-phase', 'playing');
  await expect(node).toBeFocused();
  await expect.poll(async () => (await facts(node)).frames).toBeGreaterThan(before);
  return node;
}

async function fresh(page: Page, node: Locator): Promise<void> {
  await expect(health(page)).toHaveAttribute('max', String(MAX_CAR_HP));
  await expect(health(page)).toHaveAttribute('value', String(MAX_CAR_HP));
  await expect(protesters(page)).toHaveAttribute('max', String(PROTESTER_GOAL));
  await expect(protesters(page)).toHaveAttribute('value', '0');
  await expect(tags(page)).toHaveAttribute('max', String(GOBLIN_GOAL));
  await expect(tags(page)).toHaveAttribute('value', '0');
  await expect(gifts(page)).toHaveAttribute('max', String(GIFT_GOAL));
  await expect(gifts(page)).toHaveAttribute('value', '0');
  await expect(city(page)).toHaveAttribute('max', '100');
  await expect(city(page)).toHaveAttribute('value', '0');
  await expect(inventory(page)).toContainText(new RegExp(`\\b${INITIAL_WATCHES}\\b`));
  const state = await facts(node);
  expect(state.hp).toBe(MAX_CAR_HP);
  expect(state.cheer).toBe(0);
  expect(state.shots).toBe(0);
  expect(state.x).toBe(0);
  expect(state.z).toBe(INITIAL_Z);
  await expect(node).toHaveAttribute('data-max-car-hp', String(MAX_CAR_HP));
}

async function speed(page: Page): Promise<number> {
  return Number.parseInt(await game(page).getByText('Speed', { exact: true }).locator('..').locator('dd').innerText(), 10);
}

async function score(page: Page): Promise<number> {
  const text = await game(page).getByText('Run score', { exact: true }).locator('..').locator('dd').innerText();
  const result = Number(text.replace(/,/g, '').trim());
  expect(Number.isFinite(result), 'The real HUD must expose a finite run score').toBe(true);
  return result;
}

async function clearStreetFromSpawn(page: Page, node: Locator): Promise<void> {
  await node.focus();
  expect((await facts(node)).z).toBe(INITIAL_Z);
  await page.keyboard.down('q');
  try {
    // Candy travels only 60 units from the muzzle. From the stationary spawn it
    // clears the normal and giant, but cannot reach the protester at z=17.
    await expect(tags(page)).toHaveAttribute('value', '2', { timeout: 30_000 });
  } finally { await page.keyboard.up('q'); }
  expect((await facts(node)).z).toBe(INITIAL_Z);
  await expect(protesters(page)).toHaveAttribute('value', '0');
  expect(await score(page)).toBe(300);
  await expect(health(page)).toHaveAttribute('value', String(MAX_CAR_HP));
}

async function remaining(page: Page): Promise<number> {
  const text = await game(page).getByText('Time left', { exact: true }).locator('..').innerText();
  const match = text.match(/(\d+):(\d{2})/);
  expect(match).not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
}

async function handbrakeToRest(page: Page, node: Locator): Promise<void> {
  await node.focus();
  await page.keyboard.down('Space');
  try {
    await observeRest(node);
    await expect.poll(() => speed(page), { message: 'Real handbraking must monotonically park the moving car without reversing', intervals: [25, 50], timeout: 15_000 }).toBeLessThanOrEqual(2);
  }
  finally { await page.keyboard.up('Space'); }
}

async function observeRest(node: Locator): Promise<void> {
  await node.evaluate((element) => new Promise<void>((resolve, reject) => {
    const canvas = element as HTMLCanvasElement;
    let previous: { frame: number; x: number; z: number; time: number } | null = null;
    let slowFrames = 0;
    function sample(time: number) {
      if (canvas.dataset.gamePhase !== 'playing') { reject(new Error('The real run ended before the driving approach could park')); return; }
      const current = { frame: Number(canvas.dataset.frames), x: Number(canvas.dataset.playerX), z: Number(canvas.dataset.playerZ), time };
      if (!previous || current.frame !== previous.frame) {
        if (previous) {
          // Native RAF timestamps and rendered positions, with the engine's real
          // 0.05-second dt ceiling, avoid treating stale 10 Hz HUD text as rest.
          const dt = Math.min(0.05, (time - previous.time) / 1000);
          const observedSpeed = dt > 0 ? Math.hypot(current.x - previous.x, current.z - previous.z) / dt : Infinity;
          slowFrames = observedSpeed <= 0.5 ? slowFrames + 1 : 0;
          if (slowFrames >= 2) { resolve(); return; }
        }
        previous = current;
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }));
}

async function inputFrames(node: Locator, count: number): Promise<void> {
  await node.evaluate((element, count) => new Promise<void>((resolve, reject) => {
    const canvas = element as HTMLCanvasElement;
    const initial = Number(canvas.dataset.frames);
    function observe() {
      if (canvas.dataset.gamePhase !== 'playing') { reject(new Error('The run ended while holding a genuine driving input')); return; }
      if (Number(canvas.dataset.frames) >= initial + count) resolve();
      else requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  }), count);
}

async function parkAt(page: Page, node: Locator, targetZ: number, shooting = false, precise = false): Promise<void> {
  await node.focus();
  if (shooting) await page.keyboard.down('q');
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => (await facts(node)).z, { message: `Drive genuinely towards z=${targetZ} before handbraking`, intervals: [25, 50], timeout: 30_000 }).toBeGreaterThan(targetZ - (precise ? 25 : 14));
  } finally {
    await page.keyboard.up('w');
    if (shooting) await page.keyboard.up('q');
  }
  // S deliberately supports reverse, so a 10 Hz HUD can miss its brief low-speed
  // crossing. Space decelerates monotonically and cannot reverse the approach.
  await handbrakeToRest(page, node);
  if (precise) {
    // Brake early, then use small real W holds while Space remains down. Two
    // actual rendered frames per hold limit coasting distance on every engine;
    // no invented sleeps, position assignments, or simulator hooks are used.
    await page.keyboard.down('Space');
    try {
      for (let pulse = 0; pulse < 40 && (await facts(node)).z < targetZ - 0.8; pulse += 1) {
        await page.keyboard.down('w');
        try { await inputFrames(node, 2); }
        finally { await page.keyboard.up('w'); }
        await observeRest(node);
        await expect.poll(() => speed(page), { intervals: [25, 50], timeout: 15_000 }).toBeLessThanOrEqual(2);
      }
      expect((await facts(node)).z, 'The gentle genuine-input approach must reach the requested parking zone').toBeGreaterThanOrEqual(targetZ - 0.8);
    } finally {
      await page.keyboard.up('w');
      await page.keyboard.up('Space');
    }
  } else if ((await facts(node)).z < targetZ - 2) {
    await page.keyboard.down('Space');
    try {
      await page.keyboard.down('w');
      try { await expect.poll(async () => (await facts(node)).z, { intervals: [25, 50], timeout: 15_000 }).toBeGreaterThanOrEqual(targetZ - 1); }
      finally { await page.keyboard.up('w'); }
      await observeRest(node);
      await expect.poll(() => speed(page), { intervals: [25, 50], timeout: 15_000 }).toBeLessThanOrEqual(2);
    } finally { await page.keyboard.up('Space'); }
  }
  expect((await facts(node)).x).toBeCloseTo(0);
}

async function screenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await game(page).screenshot({ path });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}

test('starts grinchy, keeps gift-only cheer unchanged, then Q defeats a real goblin and changes the actual WebGL palette', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const node = await load(page, testInfo);
  await fresh(page, node);
  const grinchy = await clearColor(node);
  await start(page, testInfo, node);
  await page.keyboard.press('e');
  await expect(gifts(page)).toHaveAttribute('value', '1');
  await expect(inventory(page)).toContainText(/\b23\b/);
  await expect(tags(page)).toHaveAttribute('value', '0');
  await expect(city(page)).toHaveAttribute('value', '0');
  expect((await facts(node)).cheer).toBe(0);
  expect(await clearColor(node), 'Watch gifts/time alone must not recolor the city').toEqual(grinchy);

  await node.focus();
  await page.keyboard.press('q');
  await expect.poll(async () => (await facts(node)).shots, { message: 'One real Q tap must latch a complete twin-gun volley', timeout: 15_000 }).toBe(2);
  await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await expect(city(page)).toHaveAttribute('value', String(100 / GOBLIN_GOAL));
  expect((await facts(node)).cheer).toBe(1 / GOBLIN_GOAL);
  const restored = await clearColor(node);
  expect(restored, 'A metadata-only cheer counter is insufficient: native renderer clear color must really change').not.toEqual(grinchy);
  expect(restored.slice(0, 3).some((channel, index) => Math.abs(channel - grinchy[index]) > 0.0001)).toBe(true);
  await expect(health(page)).toHaveAttribute('value', String(MAX_CAR_HP));
  await expect(gifts(page)).toHaveAttribute('value', '1');
  await expect(inventory(page)).toContainText(/\b23\b/);
  expect((await facts(node)).z).toBe(INITIAL_Z);
  await attachJSON(testInfo, 'native-city-palette-restoration', { before: grinchy, after: restored, tagged: 1, goal: GOBLIN_GOAL, actualCanvas: await facts(node) });
  await screenshot(page, testInfo, 'real-candy-city-restoration');
});

test('does not fire Q in intro/paused or outside canvas focus, and a genuine canvas mouse click fires candy', async ({ page }, testInfo) => {
  const node = await load(page, testInfo);
  await node.focus();
  await page.keyboard.press('q');
  expectFrozen(await observe(node));
  expect((await facts(node)).shots).toBe(0);
  await start(page, testInfo, node);
  await action(page, 'Pause game').focus();
  await page.keyboard.press('q');
  const unfocused = await observe(node);
  expect(unfocused.every((sample) => sample.shots === 0 && sample.z === INITIAL_Z)).toBe(true);
  await action(page, 'Pause game').click();
  await node.focus();
  await page.keyboard.press('q');
  expectFrozen(await observe(node));
  expect((await facts(node)).shots).toBe(0);
  await action(page, 'Resume game').click();
  await node.click();
  await expect.poll(async () => (await facts(node)).shots, { message: 'Native mouse input must fire the actual twin candy guns', timeout: 15_000 }).toBe(2);
  await expect(tags(page)).toHaveAttribute('value', '1', { timeout: 15_000 });
  await expect(gifts(page)).toHaveAttribute('value', '0');
  await expect(inventory(page)).toContainText(/\b24\b/);
});

test('a guarded giant survives the horn and car approach, then real twin-gun candy defeats it after at least five hits', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const node = await start(page, testInfo);
  await parkAt(page, node, -51);
  // The first regular is cleared by actual car contact on this approach.
  await expect(tags(page)).toHaveAttribute('value', '1');
  const parked = await facts(node);
  expect(parked.z, 'The car must genuinely be inside the nine-meter front horn range of the giant at -44').toBeGreaterThanOrEqual(-53);
  expect(parked.z, 'The real 3.5-unit giant/car guard must still block the car').toBeLessThanOrEqual(-47.5);
  const time = await remaining(page);
  await node.focus();
  await page.keyboard.down('f');
  try { await expect.poll(() => remaining(page), { intervals: [50, 100], timeout: 15_000 }).toBeLessThanOrEqual(time - 2); }
  finally { await page.keyboard.up('f'); }
  await expect(tags(page), 'The giant must never be horn-tagged or disappear on car approach').toHaveAttribute('value', '1');
  expect((await facts(node)).shots).toBe(0);
  await page.keyboard.down('q');
  try { await expect(tags(page)).toHaveAttribute('value', '2', { timeout: 20_000 }); }
  finally { await page.keyboard.up('q'); }
  expect((await facts(node)).shots).toBeGreaterThanOrEqual(6);
  expect((await facts(node)).cheer).toBe(2 / GOBLIN_GOAL);
  await expect(protesters(page)).toHaveAttribute('value', '0');
  expect(await value(health(page))).toBeGreaterThan(0);
  await screenshot(page, testInfo, 'real-giant-candy-defeat');
});

test('a real protester ignores an in-range horn, then one candy volley clears it once and restores more Christmas', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const node = await start(page, testInfo);
  await clearStreetFromSpawn(page, node);
  await parkAt(page, node, 9, false, true);
  await expect(tags(page)).toHaveAttribute('value', '2');
  await expect(protesters(page)).toHaveAttribute('value', '0');
  const parked = await facts(node);
  expect(parked.z, 'Park in genuine horn range, but not bumper contact, of the protester at z=17').toBeGreaterThanOrEqual(8);
  // Test the actual combat ranges, not an arbitrary parking tolerance. Native
  // input can coast a few centimeters while remaining safely outside contact.
  const protesterDistance = Math.hypot(parked.x, 17 - parked.z);
  expect(parked.z).toBeLessThan(17);
  expect(protesterDistance).toBeGreaterThan(2.7);
  expect(protesterDistance).toBeLessThanOrEqual(9);
  const palette = await clearColor(node);
  const beforeShots = parked.shots;
  const time = await remaining(page);
  await node.focus();
  await page.keyboard.down('f');
  try { await expect.poll(() => remaining(page), { intervals: [50, 100], timeout: 15_000 }).toBeLessThanOrEqual(time - 2); }
  finally { await page.keyboard.up('f'); }
  await expect(protesters(page), 'A genuine front-facing horn must still not clear a protester').toHaveAttribute('value', '0');
  await expect(tags(page)).toHaveAttribute('value', '2');
  expect(await score(page)).toBe(300);
  expect((await facts(node)).cheer).toBe(2 / GOBLIN_GOAL);
  expect(await clearColor(node)).toEqual(palette);

  await page.keyboard.press('q');
  await expect(protesters(page), 'One actual candy volley must defeat the one-HP protester without bumper contact').toHaveAttribute('value', '1', { timeout: 15_000 });
  await expect(tags(page)).toHaveAttribute('value', '3');
  await expect(protesters(page)).toHaveAttribute('max', String(PROTESTER_GOAL));
  const cleared = await facts(node);
  expect(cleared.shots).toBe(beforeShots + 2);
  expect(cleared.z, 'Candy clearing must occur outside the 2.7-unit bumper tag radius').toBeLessThan(17 - 2.7);
  expect(cleared.cheer).toBe(3 / GOBLIN_GOAL);
  expect(cleared.cheer - parked.cheer).toBe(1 / GOBLIN_GOAL);
  expect(await score(page)).toBe(450);
  expect(await clearColor(node)).not.toEqual(palette);
  await expect(city(page)).toHaveAttribute('value', String(3 * 100 / GOBLIN_GOAL));
  await expect(gifts(page)).toHaveAttribute('value', '0');
  await expect(inventory(page)).toContainText(/\b24\b/);
  await observe(node);
  await expect(protesters(page)).toHaveAttribute('value', '1');
  await expect(tags(page)).toHaveAttribute('value', '3');
  expect(await score(page)).toBe(450);
  await screenshot(page, testInfo, 'real-candy-protester');
});

test('a real protester still clears with the moving car, without firing candy during the approach or bumper tag', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const node = await start(page, testInfo);
  await clearStreetFromSpawn(page, node);
  await parkAt(page, node, 9, false, true);
  await expect(protesters(page)).toHaveAttribute('value', '0');
  await expect(tags(page)).toHaveAttribute('value', '2');
  const parked = await facts(node);
  expect(parked.z).toBeGreaterThanOrEqual(8);
  expect(parked.z).toBeLessThanOrEqual(12);
  const palette = await clearColor(node);
  await node.focus();
  await page.keyboard.down('w');
  try { await expect(protesters(page)).toHaveAttribute('value', '1', { timeout: 15_000 }); }
  finally { await page.keyboard.up('w'); }
  await handbrakeToRest(page, node);
  await expect(tags(page)).toHaveAttribute('value', '3');
  expect((await facts(node)).shots).toBe(parked.shots);
  expect((await facts(node)).cheer).toBe(3 / GOBLIN_GOAL);
  expect(await score(page)).toBe(450);
  expect(await clearColor(node)).not.toEqual(palette);
  await expect(gifts(page)).toHaveAttribute('value', '0');
  await expect(inventory(page)).toContainText(/\b24\b/);
  await screenshot(page, testInfo, 'real-bumper-protester');
});

test('genuine aimed giant snowballs take 100 HP to zero, freeze game over, and restart restores full health without changing v1 data', async ({ page, context }, testInfo) => {
  test.setTimeout(90_000);
  const workspace = createInitialState();
  workspace.batches[0].name = 'Preserve this workshop through snowball combat';
  workspace.tasks[0].done = true;
  const raw = JSON.stringify(workspace);
  await context.addInitScript(({ key, raw }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
    if (localStorage.getItem('unrelated-combat-workspace') === null) localStorage.setItem('unrelated-combat-workspace', 'keep this too');
  }, { key: STORAGE_KEY, raw });
  const node = await load(page, testInfo);
  await fresh(page, node);
  const initialPalette = await clearColor(node);
  const storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])));
  // Observe the actual HP progress element before entering attack range. Some
  // genuine hits arrive while the car is braking; none may be manufactured or
  // lost by beginning the history only after the approach has finished.
  const damageHistory = await health(page).evaluateHandle((progress) => {
    const history = [Number(progress.getAttribute('value'))];
    const observer = new MutationObserver(() => {
      const hp = Number(progress.getAttribute('value'));
      if (history.at(-1) !== hp) history.push(hp);
    });
    observer.observe(progress, { attributes: true, attributeFilter: ['value'] });
    return { history, stop() { observer.disconnect(); } };
  });
  try {
    await start(page, testInfo, node);
    await parkAt(page, node, -58);
    const parked = await facts(node);
    expect(parked.z).toBeGreaterThan(-74);
    expect(parked.z).toBeLessThan(-48);
    expect(parked.shots).toBe(0);
    await expect.poll(() => damageHistory.evaluate((record) => record.history[1]), { message: 'A real aimed snowball must cause the first 15-HP loss', intervals: [50, 100], timeout: 15_000 }).toBe(MAX_CAR_HP - SNOWBALL_DAMAGE);
    await expect.poll(async () => {
      expect(await value(health(page))).toBeGreaterThanOrEqual(0);
      return (await facts(node)).phase;
    }, { message: 'Seven genuine 15-HP snowball impacts must end the parked run', intervals: [50, 100], timeout: 60_000 }).toBe('gameover');
    const history = await damageHistory.evaluate((record) => record.history);
    expect(history).toEqual([100, 85, 70, 55, 40, 25, 10, 0]);
    await expect(health(page)).toHaveAttribute('value', '0');
    await expect(game(page).getByRole('heading', { name: 'Game over', level: 2, exact: true })).toBeVisible();
    expect(await speed(page), 'A stopped game-over car must show zero km/h').toBe(0);
    const clock = await remaining(page);
    await node.focus();
    await page.keyboard.press('q');
    await page.keyboard.press('e');
    await page.keyboard.press('f');
    expectFrozen(await observe(node));
    expect(await remaining(page)).toBe(clock);
    expect((await facts(node)).shots).toBe(0);
    await attachJSON(testInfo, 'genuine-snowball-damage-history', { history, final: await facts(node), noDamageInjection: true });
    await screenshot(page, testInfo, 'real-snowball-game-over');
  } finally {
    await damageHistory.evaluate((record) => record.stop());
    await damageHistory.dispose();
  }
  await action(page, 'Restart run').click();
  await expect(node).toHaveAttribute('data-game-phase', 'playing');
  await fresh(page, node);
  expect(await clearColor(node), 'Restart must really restore the grinchy scene, not only reset metadata').toEqual(initialPalette);
  const afterStorage = await page.evaluate((arcadeKey) => Object.fromEntries(Object.keys(localStorage).filter((key) => key !== arcadeKey).sort().map((key) => [key, localStorage.getItem(key)])), ARCADE_STORAGE_KEY);
  const unchangedStorage = Object.fromEntries(Object.entries(storage).filter(([key]) => key !== ARCADE_STORAGE_KEY));
  expect(afterStorage, 'Only the dedicated arcade profile may change; every workspace/foreign storage byte must remain intact').toEqual(unchangedStorage);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(raw);
});

for (const width of [320, 390]) {
  test(`real candy-gun pointer control works at ${width}px without horizontal overflow or consumed watches`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 844 });
    const node = await start(page, testInfo);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    const shoot = game(page).getByRole('button', { name: 'Fire candy guns', exact: true });
    await expect(shoot).toBeVisible();
    await expect(shoot).toBeEnabled();
    await shoot.scrollIntoViewIfNeeded();
    const box = await shoot.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    try { await expect.poll(async () => Number(await tags(page).getAttribute('value')), { timeout: 15_000 }).toBeGreaterThanOrEqual(1); }
    finally { await page.mouse.up(); }
    expect((await facts(node)).shots).toBeGreaterThanOrEqual(2);
    await expect(gifts(page)).toHaveAttribute('value', '0');
    await expect(inventory(page)).toContainText(/\b24\b/);
    // Holding fire can clear another enemy before the native release arrives.
    // Sample both bars atomically: cheer must match the actual selected-level count.
    await expect.poll(() => game(page).evaluate((root) => {
      const tagged = root.querySelector<HTMLProgressElement>('progress[aria-label="Goblins harmlessly tagged"]');
      const restored = root.querySelector<HTMLProgressElement>('progress[aria-label="Christmas city restored"]');
      if (!tagged || !restored || tagged.max <= 0) return NaN;
      return restored.value - tagged.value / tagged.max * 100;
    })).toBeCloseTo(0, 5);
    await expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)).toBeLessThanOrEqual(1);
    await screenshot(page, testInfo, `real-candy-pointer-${width}px`);
    await action(page, 'Pause game').click();
    await expect(node).toHaveAttribute('data-game-phase', 'paused');
    expectFrozen(await observe(node));
  });
}
