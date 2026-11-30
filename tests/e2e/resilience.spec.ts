import {
  expect,
  test as base,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInitialState } from '../../src/data';
import { STORAGE_KEY } from '../../src/lib/workspace';

const ROUTES = [
  { hash: 'overview', name: 'Overview', heading: 'Good morning, Juniper' },
  { hash: 'workshop', name: 'Toy workshop', heading: 'Small hands. Big magic.' },
  { hash: 'wishes', name: 'Wish map', heading: 'Every wish has a destination.' },
  { hash: 'team', name: 'Elf team', heading: 'Good things happen together.' },
  { hash: 'settings', name: 'Settings', heading: 'Make yourself at ho-ho-home.' },
] as const;

type RouteHash = (typeof ROUTES)[number]['hash'];
type StorageFailure = 'getter' | 'methods' | 'quota';

const INITIAL = createInitialState();
const INITIAL_RAW = JSON.stringify(INITIAL);
const RESET_BATCH = 'Resilience reset bear';
const SESSION_BATCH = 'Session-only snowdrop bear';
const SAVED_TEXT = 'Demo workspace · Saved on this device';
const SESSION_TEXT = 'Demo workspace · Changes kept for this session';

async function attachJSON(testInfo: TestInfo, name: string, value: unknown): Promise<void> {
  // File-backed attachments remain inspectable with the required list reporter,
  // including successful request/width audits that have no failure trace.
  await mkdir(testInfo.outputDir, { recursive: true });
  const path = testInfo.outputPath(`${name.replace(/[^a-z0-9-]/gi, '-')}.json`);
  await writeFile(path, JSON.stringify(value, null, 2) ?? 'null', 'utf8');
  await testInfo.attach(name, { path, contentType: 'application/json' });
}

// Each test uses Playwright's fresh page/context. The automatic fixture also
// covers late errors from every navigation, native dialog, and failed save.
const test = base.extend<{ runtimeErrors: string[] }>({
  runtimeErrors: [async ({ page }, use, testInfo) => {
    const errors: string[] = [];
    const collect = (error: Error) => errors.push(error.stack ?? error.message);
    page.on('pageerror', collect);
    await use(errors);
    page.off('pageerror', collect);
    if (errors.length) {
      await attachJSON(testInfo, 'browser-pageerrors', errors);
    }
    expect(errors, 'No uncaught browser error is allowed, including when storage or audio fails').toEqual([]);
  }, { auto: true }],
});

// Reduced motion itself is covered by accessibility.spec.ts. Freezing decorative
// motion here makes width measurements independent of snowfall/breathing frames.
test.use({ reducedMotion: 'reduce' });

async function expectRoute(page: Page, hash: RouteHash): Promise<void> {
  const route = ROUTES.find((item) => item.hash === hash)!;
  await expect(page).toHaveURL(new RegExp(`#${hash}$`));
  await expect(page).toHaveTitle(`${route.name} · ElfOS`);
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: route.heading, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: route.name, exact: true, includeHidden: true })).toHaveAttribute('aria-current', 'page');
}

async function visit(page: Page, hash: RouteHash): Promise<void> {
  await page.goto(`/#${hash}`);
  await expectRoute(page, hash);
}

// Storage tests navigate by direct hash changes, not by opening the mobile menu
// or clicking sidebar controls that could mask storage-related failures.
async function changeHash(page: Page, hash: RouteHash): Promise<void> {
  await page.evaluate((next) => { window.location.hash = next; }, hash);
  await expectRoute(page, hash);
}

async function expectSaved(page: Page, saved: boolean): Promise<void> {
  // WishMap also has a map footer; select the workspace save footer by copy.
  const footer = page.getByRole('main').locator('footer').filter({ hasText: 'Demo workspace' });
  await expect(footer).toContainText(saved ? SAVED_TEXT : SESSION_TEXT);
  await expect(footer).not.toContainText(saved ? SESSION_TEXT : SAVED_TEXT);
}

async function openNavigation(page: Page): Promise<void> {
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.getByRole('navigation', { name: 'Main navigation', exact: true })).toBeVisible();
  }
}

async function closeDialog(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function createBatch(page: Page, name: string, destination = 'Reykjavík, Iceland', note?: string): Promise<Locator> {
  await changeHash(page, 'workshop');
  await page.getByRole('main').getByRole('button', { name: 'Create batch', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'A new little wonder', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Toy name', exact: true }).fill(name);
  await dialog.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('57');
  await dialog.getByRole('textbox', { name: 'Destination', exact: true }).fill(destination);
  if (note !== undefined) await dialog.getByRole('textbox', { name: /A note for the makers/ }).fill(note);
  await dialog.getByRole('button', { name: 'Create batch', exact: true }).click();
  await expect(dialog).toBeHidden();
  const card = page.getByRole('article', { name: `${name}, Queued`, exact: true });
  await expect(card).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: `${name} batch created.` })).toBeVisible();
  return card;
}

async function installStorageFailure(context: BrowserContext, mode: StorageFailure, seed: string | null = null): Promise<void> {
  await context.addInitScript(({ mode, key, seed }) => {
    if (seed !== null && window.localStorage.getItem(key) === null) window.localStorage.setItem(key, seed);

    if (mode === 'getter') {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('Storage disabled by browser policy', 'SecurityError'); },
      });
      return;
    }

    const local = window.localStorage;
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    Object.defineProperty(Storage.prototype, 'getItem', {
      configurable: true,
      value: function (this: Storage, key: string) {
        if (this === local && mode === 'methods') throw new DOMException('Storage reads denied', 'SecurityError');
        return getItem.call(this, key);
      },
    });
    Object.defineProperty(Storage.prototype, 'setItem', {
      configurable: true,
      value: function (this: Storage, key: string, value: string) {
        if (this === local) {
          throw new DOMException('Storage writes denied', mode === 'quota' ? 'QuotaExceededError' : 'SecurityError');
        }
        return setItem.call(this, key, value);
      },
    });
  }, { mode, key: STORAGE_KEY, seed });
}

const CORRUPT_VALUES = [
  { label: 'truncated JSON', raw: '{"version":1,' },
  { label: 'JSON null', raw: 'null' },
  { label: 'legacy array-only data', raw: JSON.stringify(INITIAL.batches) },
  { label: 'unsupported schema version', raw: JSON.stringify({ ...INITIAL, version: 99 }) },
  { label: 'duplicate batch identifiers', raw: JSON.stringify({ ...INITIAL, batches: [INITIAL.batches[0], INITIAL.batches[0]] }) },
  { label: 'out-of-range batch progress', raw: JSON.stringify({ ...INITIAL, batches: [{ ...INITIAL.batches[0], completed: 10_001 }] }) },
  { label: 'nonboolean checklist data', raw: JSON.stringify({ ...INITIAL, tasks: [{ ...INITIAL.tasks[0], done: 'true' }] }) },
  { label: 'nonboolean preferences', raw: JSON.stringify({ ...INITIAL, preferences: { ...INITIAL.preferences, sound: 'false' } }) },
];

test.describe('Unavailable and corrupted device storage', () => {
  for (const mode of ['getter', 'methods', 'quota'] as const) {
    test(`${mode}: stays usable in memory and reports session-only changes`, async ({ page, context }) => {
      await installStorageFailure(context, mode);
      await visit(page, 'overview');
      await expectSaved(page, false);
      const task = page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true });
      await task.check();
      await expect(task).toBeChecked();

      const batch = await createBatch(page, SESSION_BATCH);
      await batch.getByRole('button', { name: `Start crafting: ${SESSION_BATCH}`, exact: true }).click();
      await expect(page.getByRole('article', { name: `${SESSION_BATCH}, In production`, exact: true })).toBeVisible();

      for (const route of ROUTES) {
        await changeHash(page, route.hash);
        await expectSaved(page, false);
      }
      await page.getByRole('switch', { name: 'Gentle snowfall', exact: true }).click();
      await expect(page.getByRole('switch', { name: 'Gentle snowfall', exact: true })).toHaveAttribute('aria-checked', 'false');
      await changeHash(page, 'overview');
      await expect(task).toBeChecked();
      await changeHash(page, 'workshop');
      await expect(page.getByRole('article', { name: `${SESSION_BATCH}, In production`, exact: true })).toBeVisible();

      // In-memory updates must not be misrepresented as durable after a reload.
      await page.reload();
      await expectRoute(page, 'workshop');
      await expect(page.getByRole('article', { name: new RegExp(`^${SESSION_BATCH}, `) })).toHaveCount(0);
      await expectSaved(page, false);
      await changeHash(page, 'overview');
      await expect(task).not.toBeChecked();
    });
  }

  test('a full quota preserves previously saved data while newer changes remain session-only', async ({ page, context }) => {
    const previous = createInitialState();
    previous.tasks[0].done = true;
    previous.preferences.snow = false;
    previous.batches[2].stage = 'crafting';
    previous.batches[2].completed = 27;
    const previousRaw = JSON.stringify(previous);
    await installStorageFailure(context, 'quota', previousRaw);
    await visit(page, 'overview');
    await expectSaved(page, false);
    const task = page.getByRole('main').getByRole('checkbox', { name: previous.tasks[0].title, exact: true });
    await expect(task).toBeChecked();
    await task.uncheck();
    await createBatch(page, SESSION_BATCH);
    await changeHash(page, 'settings');
    const snow = page.getByRole('switch', { name: 'Gentle snowfall', exact: true });
    await expect(snow).toHaveAttribute('aria-checked', 'false');
    await snow.click();
    await expect(snow).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(previousRaw);

    await page.reload();
    await expectRoute(page, 'settings');
    await expect(snow).toHaveAttribute('aria-checked', 'false');
    await expectSaved(page, false);
    await changeHash(page, 'overview');
    await expect(task).toBeChecked();
    await changeHash(page, 'workshop');
    await expect(page.getByRole('article', { name: `${previous.batches[2].name}, In production`, exact: true })).toBeVisible();
    await expect(page.getByRole('article', { name: new RegExp(`^${SESSION_BATCH}, `) })).toHaveCount(0);
  });

  test('save status recovers after a transient quota failure and saves all in-memory work', async ({ page, context }) => {
    await context.addInitScript(() => {
      const nativeSetItem = Storage.prototype.setItem;
      window.addEventListener('resilience-block-writes', () => {
        Storage.prototype.setItem = function () { throw new DOMException('Full device quota', 'QuotaExceededError'); };
      });
      window.addEventListener('resilience-allow-writes', () => { Storage.prototype.setItem = nativeSetItem; });
    });
    await visit(page, 'overview');
    await expectSaved(page, true);
    await page.evaluate(() => window.dispatchEvent(new Event('resilience-block-writes')));
    const task = page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true });
    await task.check();
    await expectSaved(page, false);
    await createBatch(page, SESSION_BATCH);
    await expectSaved(page, false);

    await page.evaluate(() => window.dispatchEvent(new Event('resilience-allow-writes')));
    await changeHash(page, 'settings');
    await page.getByRole('switch', { name: 'Gentle snowfall', exact: true }).click();
    await expectSaved(page, true);
    await page.reload();
    await expectRoute(page, 'settings');
    await expect(page.getByRole('switch', { name: 'Gentle snowfall', exact: true })).toHaveAttribute('aria-checked', 'false');
    await changeHash(page, 'overview');
    await expect(task).toBeChecked();
    await changeHash(page, 'workshop');
    await expect(page.getByRole('article', { name: `${SESSION_BATCH}, Queued`, exact: true })).toBeVisible();
  });

  for (const { label, raw } of CORRUPT_VALUES) {
    test(`recovers from ${label}, repairs only the workspace, and can persist again`, async ({ page, context }) => {
      await context.addInitScript(({ key, raw }) => {
        // Only seed an absent key. A later reload must load the repaired state,
        // rather than injecting corruption again and hiding persistence failures.
        if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
        if (localStorage.getItem('another-product-corruption-control') === null) {
          localStorage.setItem('another-product-corruption-control', 'not-elfos');
        }
      }, { key: STORAGE_KEY, raw });
      await visit(page, 'overview');
      await expectSaved(page, true);
      await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(INITIAL_RAW);
      expect(await page.evaluate(() => localStorage.getItem('another-product-corruption-control'))).toBe('not-elfos');
      await expect(page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true })).not.toBeChecked();
      await changeHash(page, 'workshop');
      await expect(page.getByRole('article')).toHaveCount(INITIAL.batches.length);
      await expect(page.getByRole('article', { name: `${INITIAL.batches[0].name}, In production`, exact: true })).toBeVisible();
      await changeHash(page, 'settings');
      await expect(page.getByRole('switch', { name: 'Sound effects', exact: true })).toHaveAttribute('aria-checked', 'false');
      const snow = page.getByRole('switch', { name: 'Gentle snowfall', exact: true });
      await snow.click();
      await expectSaved(page, true);
      await page.reload();
      await expectRoute(page, 'settings');
      await expect(snow).toHaveAttribute('aria-checked', 'false');
    });
  }
});

async function prepareReset(page: Page): Promise<void> {
  await visit(page, 'overview');
  await page.evaluate(() => {
    localStorage.setItem('another-product-workspace', '{"keep":"all my other work"}');
    localStorage.setItem('elfos-unrelated-preference', 'must-not-be-cleared');
    sessionStorage.setItem('another-product-session', 'keep-this-session-too');
  });
  await page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true }).check();
  const batch = await createBatch(page, RESET_BATCH);
  await batch.getByRole('button', { name: `Start crafting: ${RESET_BATCH}`, exact: true }).click();
  await changeHash(page, 'settings');
  for (const name of ['Gentle snowfall', 'Sound effects', 'Compact sidebar']) {
    await page.getByRole('switch', { name, exact: true }).click();
  }
  await expectSaved(page, true);
}

async function storageSnapshot(page: Page) {
  return page.evaluate(() => {
    const entries = (storage: Storage) => Object.fromEntries(Object.keys(storage).sort().map((key) => [key, storage.getItem(key)]));
    return { local: entries(localStorage), session: entries(sessionStorage) };
  });
}

async function openReset(page: Page): Promise<Locator> {
  await changeHash(page, 'settings');
  await page.getByRole('main').getByRole('button', { name: 'Reset demo data', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'A fresh sprinkle of magic?', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('Destructive action isolation', () => {
  test('all reset cancellation paths preserve batches, progress, tasks, preferences, and unrelated storage', async ({ page }) => {
    await prepareReset(page);
    const before = await storageSnapshot(page);
    for (const cancel of ['keep', 'escape', 'close'] as const) {
      const dialog = await openReset(page);
      expect(await storageSnapshot(page), 'Opening confirmation must not reset anything').toEqual(before);
      if (cancel === 'keep') await dialog.getByRole('button', { name: 'Keep my magic', exact: true }).click();
      else if (cancel === 'escape') await page.keyboard.press('Escape');
      else await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(await storageSnapshot(page), `Cancel via ${cancel} must leave every stored byte unchanged`).toEqual(before);
      await changeHash(page, 'overview');
      await expect(page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true })).toBeChecked();
      await changeHash(page, 'workshop');
      await expect(page.getByRole('article', { name: `${RESET_BATCH}, In production`, exact: true })).toBeVisible();
      await changeHash(page, 'settings');
      await expect(page.getByRole('switch', { name: 'Sound effects', exact: true })).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('switch', { name: 'Gentle snowfall', exact: true })).toHaveAttribute('aria-checked', 'false');
      await expect(page.getByRole('switch', { name: 'Compact sidebar', exact: true })).toHaveAttribute('aria-checked', 'true');
    }
    await page.reload();
    await expectRoute(page, 'settings');
    expect(await storageSnapshot(page)).toEqual(before);
  });

  test('confirmed reset changes only the ElfOS key and restores the original workspace after reload', async ({ page }) => {
    await prepareReset(page);
    const before = await storageSnapshot(page);
    const dialog = await openReset(page);
    await dialog.getByRole('button', { name: 'Reset demo data', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectRoute(page, 'overview');
    await expect(page.getByRole('status').filter({ hasText: 'Your demo workshop is reset!' })).toBeVisible();
    await expectSaved(page, true);
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(INITIAL_RAW);
    const after = await storageSnapshot(page);
    expect(after).toEqual({ local: { ...before.local, [STORAGE_KEY]: INITIAL_RAW }, session: before.session });
    await expect(page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true })).not.toBeChecked();
    await changeHash(page, 'workshop');
    await expect(page.getByRole('article')).toHaveCount(INITIAL.batches.length);
    await expect(page.getByRole('article', { name: new RegExp(`^${RESET_BATCH}, `) })).toHaveCount(0);
    await changeHash(page, 'settings');
    await expect(page.getByRole('switch', { name: 'Sound effects', exact: true })).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('switch', { name: 'Gentle snowfall', exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('switch', { name: 'Compact sidebar', exact: true })).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expectRoute(page, 'settings');
    expect(await storageSnapshot(page)).toEqual(after);
  });

  test('reset still works in memory when accessing localStorage throws', async ({ page, context }) => {
    await installStorageFailure(context, 'getter');
    await visit(page, 'overview');
    await page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true }).check();
    await createBatch(page, RESET_BATCH);
    const canceled = await openReset(page);
    await canceled.getByRole('button', { name: 'Keep my magic', exact: true }).click();
    await changeHash(page, 'workshop');
    await expect(page.getByRole('article', { name: `${RESET_BATCH}, Queued`, exact: true })).toBeVisible();
    const confirmed = await openReset(page);
    await confirmed.getByRole('button', { name: 'Reset demo data', exact: true }).click();
    await expect(confirmed).toBeHidden();
    await expectRoute(page, 'overview');
    await expectSaved(page, false);
    await expect(page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true })).not.toBeChecked();
    await changeHash(page, 'workshop');
    await expect(page.getByRole('article')).toHaveCount(INITIAL.batches.length);
    await expect(page.getByRole('article', { name: new RegExp(`^${RESET_BATCH}, `) })).toHaveCount(0);
  });
});

test.describe('Hash routes and browser history', () => {
  test('supports every direct deep link, reload, and safe fallback for unknown hashes', async ({ page }) => {
    for (const route of ROUTES) {
      await visit(page, route.hash);
      await page.reload();
      await expectRoute(page, route.hash);
    }
    for (const hash of ['not-a-page', 'toString', '__proto__', 'settings/extra']) {
      await page.evaluate((next) => { window.location.hash = next; }, hash);
      await expect(page).toHaveTitle('Overview · ElfOS');
      await expect(page.getByRole('heading', { name: ROUTES[0].heading, level: 1, exact: true })).toBeVisible();
    }
    await changeHash(page, 'wishes');
  });

  test('sidebar navigation creates usable back/forward history without reloading or losing the workspace', async ({ page }) => {
    const documentRequests: string[] = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentRequests.push(request.url());
    });
    await visit(page, 'overview');
    const task = page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true });
    await task.check();
    for (const route of ROUTES.slice(1)) {
      await openNavigation(page);
      await page.getByRole('link', { name: route.name, exact: true }).click();
      await expectRoute(page, route.hash);
    }
    for (const route of ROUTES.slice(0, -1).reverse()) {
      await page.goBack();
      await expectRoute(page, route.hash);
    }
    await expect(task).toBeChecked();
    for (const route of ROUTES.slice(1)) {
      await page.goForward();
      await expectRoute(page, route.hash);
    }
    expect(documentRequests, 'Hash history must be same-document navigation, not full page reloads').toHaveLength(1);
  });

  for (const surface of [
    { label: 'creation dialog', trigger: 'Create batch', title: 'A new little wonder' },
    { label: 'batch detail', trigger: `View ${INITIAL.batches[0].name}, batch ${INITIAL.batches[0].id}`, title: INITIAL.batches[0].name },
    { label: 'command palette', trigger: 'Search ElfOS', title: 'Find a little magic' },
  ]) {
    test(`browser Back dismisses the ${surface.label} when it leaves the workshop`, async ({ page }) => {
      await visit(page, 'overview');
      await changeHash(page, 'workshop');
      await page.getByRole('button', { name: surface.trigger, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: surface.title, exact: true });
      await expect(dialog).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/#overview$/);
      await expect(page).toHaveTitle('Overview · ElfOS');
      await expect(dialog, 'History navigation must not leave a stale modal making the newly selected page inert').toBeHidden();
      await expectRoute(page, 'overview');
      await page.goForward();
      await expectRoute(page, 'workshop');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
});

const SURFACES = [
  { hash: 'overview', trigger: 'Notifications', title: 'Notifications', sidebar: false },
  { hash: 'overview', trigger: 'JE · Juniper’s profile', title: 'Juniper Evergreen', sidebar: false },
  { hash: 'overview', trigger: 'Search ElfOS', title: 'Find a little magic', sidebar: false },
  { hash: 'overview', trigger: 'Daily briefing', title: 'A very merry morning briefing', sidebar: true },
  { hash: 'overview', trigger: 'Cocoa corner. A moment for yourself.', title: 'You can’t pour from an empty mug.', sidebar: true },
  { hash: 'workshop', trigger: 'Create batch', title: 'A new little wonder', sidebar: false },
  { hash: 'workshop', trigger: `View ${INITIAL.batches[0].name}, batch ${INITIAL.batches[0].id}`, title: INITIAL.batches[0].name, sidebar: false },
  { hash: 'settings', trigger: 'Reset demo data', title: 'A fresh sprinkle of magic?', sidebar: false },
] as const;

async function openSurface(page: Page, surface: (typeof SURFACES)[number]): Promise<Locator> {
  await changeHash(page, surface.hash);
  if (surface.sidebar) await openNavigation(page);
  await page.getByRole('button', { name: surface.trigger, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: surface.title, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('every page and dialog uses only local requests, including the bundled DM Sans and Manrope fonts', async ({ page, context, baseURL }, testInfo) => {
  const origin = new URL(baseURL!).origin;
  const requests: { url: string; type: string }[] = [];
  const sockets: string[] = [];
  const external: string[] = [];
  context.on('request', (request) => {
    const url = request.url();
    requests.push({ url, type: request.resourceType() });
    if (/^https?:/.test(url) && new URL(url).origin !== origin) external.push(url);
  });
  // Unexpected external resources are recorded and blocked before any data is
  // sent to them. Blocking is not a waiver: even one attempted request fails.
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (/^https?:/.test(url) && new URL(url).origin !== origin) await route.abort('blockedbyclient');
    else await route.continue();
  });
  page.on('websocket', (socket) => {
    sockets.push(socket.url());
    const url = new URL(socket.url());
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    if (url.origin !== origin) external.push(socket.url());
  });
  await visit(page, 'overview');
  for (const route of ROUTES) {
    await changeHash(page, route.hash);
    await page.evaluate(async () => { await document.fonts.ready; });
  }
  for (const surface of SURFACES) {
    const dialog = await openSurface(page, surface);
    await page.evaluate(async () => { await document.fonts.ready; });
    await closeDialog(dialog);
  }
  await attachJSON(testInfo, 'request-audit', { requests, sockets, external });
  expect(external, 'No font, image, script, stylesheet, API, or websocket may call a third-party origin').toEqual([]);
  const fonts = requests.filter((request) => request.type === 'font');
  expect(fonts.length, 'Positive control: the page really requested bundled webfonts').toBeGreaterThan(0);
  expect(fonts.some((request) => request.url.includes('dm-sans'))).toBe(true);
  expect(fonts.some((request) => request.url.includes('manrope'))).toBe(true);
  expect(fonts.every((request) => new URL(request.url).origin === origin)).toBe(true);
  const loadedFamilies = await page.evaluate(() => Array.from(document.fonts).filter((font) => font.status === 'loaded').map((font) => font.family));
  expect(loadedFamilies.join(' ')).toMatch(/DM Sans/);
  expect(loadedFamilies.join(' ')).toMatch(/Manrope/);
});

async function checkWidth(page: Page, testInfo: TestInfo, label: string, dialog?: Locator): Promise<void> {
  await page.evaluate(async () => { await document.fonts.ready; });
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    mainWidth: document.querySelector('main')!.getBoundingClientRect().width,
    offenders: Array.from(document.querySelectorAll('main *')).flatMap((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.right > window.innerWidth + 1
        ? [{ tag: element.tagName, className: element.getAttribute('class'), right: box.right, text: element.textContent?.slice(0, 100) }]
        : [];
    }).slice(0, 15),
  }));
  const modal = dialog ? await dialog.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { clientWidth: element.clientWidth, scrollWidth: element.scrollWidth, left: box.left, right: box.right };
  }) : null;
  await attachJSON(testInfo, `width-${label}`, { ...metrics, modal });
  expect.soft(metrics.viewport, `${label}: the actual layout viewport must be 320px, not a scaled desktop canvas`).toBe(320);
  expect.soft(metrics.documentWidth, `${label}: no horizontal page scrolling at 320px`).toBeLessThanOrEqual(321);
  if (modal) {
    expect.soft(modal.left, `${label}: dialog left edge stays in the viewport`).toBeGreaterThanOrEqual(0);
    expect.soft(modal.right, `${label}: dialog right edge stays in the viewport`).toBeLessThanOrEqual(321);
    expect.soft(modal.scrollWidth - modal.clientWidth, `${label}: no hidden horizontal scrolling inside the dialog`).toBeLessThanOrEqual(1);
  }
}

test.describe('Smallest supported viewport', () => {
  test.use({ viewport: { width: 320, height: 740 } });

  test('all five pages, workshop board/list, and the open menu fit at 320px', async ({ page }, testInfo) => {
    await visit(page, 'overview');
    for (const route of ROUTES) {
      await changeHash(page, route.hash);
      await checkWidth(page, testInfo, route.hash);
      if (route.hash === 'workshop') {
        await page.getByRole('button', { name: 'List view', exact: true }).click();
        await expect(page.getByRole('table', { name: 'Toy batches in the current workshop view', exact: true })).toBeVisible();
        await checkWidth(page, testInfo, 'workshop-list');
      }
    }
    await openNavigation(page);
    await checkWidth(page, testInfo, 'navigation-open');
  });

  test('all native dialogs fit at 320px without internal horizontal scrolling', async ({ page }, testInfo) => {
    await visit(page, 'overview');
    for (const surface of SURFACES) {
      const dialog = await openSurface(page, surface);
      await checkWidth(page, testInfo, surface.trigger, dialog);
      await closeDialog(dialog);
    }
  });

  test('maximum-length submitted text still fits the workshop and batch details', async ({ page }, testInfo) => {
    await visit(page, 'workshop');
    const name = 'Snowdrop'.repeat(10);
    const destination = 'N'.repeat(100);
    const note = 'M'.repeat(500);
    const card = await createBatch(page, name, destination, note);
    await checkWidth(page, testInfo, 'maximum-length-workshop');
    await card.getByRole('button', { name: /^View .+, batch TB-\d+$/ }).click();
    const dialog = page.getByRole('dialog', { name, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(destination);
    await expect(dialog).toContainText(note);
    await checkWidth(page, testInfo, 'maximum-length-batch-details', dialog);
  });
});

test('compact sidebar stays 88px across desktop breakpoints and persists into closed mobile navigation', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await visit(page, 'settings');
  const compact = page.getByRole('switch', { name: 'Compact sidebar', exact: true });
  const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar', exact: true, includeHidden: true });
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  const measurements: Record<string, unknown>[] = [];

  async function recordLayout(width: number, phase: string): Promise<void> {
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect.poll(() => page.evaluate(() => window.innerWidth), {
      message: `${phase}: the layout viewport must really be ${width}px`,
    }).toBe(width);
    await expect.poll(() => page.evaluate(() => (
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    )), { message: `${phase}: no horizontal overflow at ${width}px` }).toBeLessThanOrEqual(1);
    const viewport = await page.evaluate(() => ({
      viewport: window.innerWidth,
      documentWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    }));
    const aside = await sidebar.evaluate((element) => ({
      sidebarWidth: element.getBoundingClientRect().width,
      sidebarVisibility: getComputedStyle(element).visibility,
    }));
    measurements.push({ phase, requestedWidth: width, ...viewport, ...aside, compact: await compact.getAttribute('aria-checked') });
  }

  await expect(compact).toHaveAttribute('aria-checked', 'false');
  await compact.click();
  await expect(compact).toHaveAttribute('aria-checked', 'true');
  await expectSaved(page, true);
  await page.reload();
  await expectRoute(page, 'settings');
  await expect(compact).toHaveAttribute('aria-checked', 'true');

  for (const width of [1024, 1100, 1200, 1440, 1800]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(compact).toHaveAttribute('aria-checked', 'true');
    await expect(sidebar).toBeVisible();
    await expect.poll(() => sidebar.evaluate((element) => element.getBoundingClientRect().width), {
      message: `Compact sidebar must stay 88px wide at the ${width}px desktop breakpoint`,
    }).toBe(88);
    await recordLayout(width, 'desktop');
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const phase of ['mobile-resize', 'mobile-reload']) {
    if (phase === 'mobile-reload') {
      await page.reload();
      await expectRoute(page, 'settings');
    }
    await expect(compact).toHaveAttribute('aria-checked', 'true');
    await expect(sidebar).toBeHidden();
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expectSaved(page, true);
    await recordLayout(390, phase);
  }
  await attachJSON(testInfo, 'compact-widths', measurements);
});

test('sound is off by default, and opting in does not crash when AudioContext is unavailable', async ({ page, context }) => {
  await context.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class UnavailableAudioContext {
        constructor() {
          attempts += 1;
          document.documentElement.dataset.resilienceAudioAttempts = String(attempts);
          throw new DOMException('This browser does not support sound', 'NotSupportedError');
        }
      },
    });
  });
  const audioAttempts = () => page.evaluate(() => Number(document.documentElement.dataset.resilienceAudioAttempts ?? '0'));
  await visit(page, 'settings');
  const sound = page.getByRole('switch', { name: 'Sound effects', exact: true });
  await expect(sound).toHaveAttribute('aria-checked', 'false');
  await changeHash(page, 'overview');
  await page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[0].title, exact: true }).check();
  await expect(page.getByRole('status').filter({ hasText: 'One less thing on your nice list.' })).toBeVisible();
  await changeHash(page, 'wishes');
  await page.getByRole('button', { name: 'Optimize sleigh route', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Simulated route optimized' })).toBeVisible();
  await createBatch(page, 'Quiet winter bear');
  expect(await audioAttempts(), 'Default interactions must never try to create an audio context').toBe(0);

  // Positive control proves that the probe detects an attempted chime. The
  // constructor deliberately throws, exercising the app's quiet fallback too.
  await changeHash(page, 'settings');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await changeHash(page, 'overview');
  await page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[1].title, exact: true }).check();
  await expect(page.getByRole('status').filter({ hasText: 'One less thing on your nice list.' })).toBeVisible();
  expect(await audioAttempts()).toBe(1);
  await changeHash(page, 'settings');
  await sound.click();
  await changeHash(page, 'overview');
  await page.getByRole('main').getByRole('checkbox', { name: INITIAL.tasks[2].title, exact: true }).check();
  expect(await audioAttempts(), 'Turning sound off must stop new audio attempts').toBe(1);
});
