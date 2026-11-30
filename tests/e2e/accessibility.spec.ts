import AxeBuilder from '@axe-core/playwright';
import axeCore from 'axe-core';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const ROUTES = [
  { hash: 'overview', name: 'Overview', heading: 'Good morning, Juniper' },
  { hash: 'workshop', name: 'Toy workshop', heading: 'Small hands. Big magic.' },
  { hash: 'wishes', name: 'Wish map', heading: 'Every wish has a destination.' },
  { hash: 'team', name: 'Elf team', heading: 'Good things happen together.' },
  { hash: 'settings', name: 'Settings', heading: 'Make yourself at ho-ho-home.' },
] as const;

type RouteHash = (typeof ROUTES)[number]['hash'];
type PrimaryModal = 'create' | 'detail' | 'notifications' | 'command';

// Freeze decorative motion for reproducible scans, not accessibility rules.
// The motion test below explicitly enables animation before requesting reduction.
test.use({ reducedMotion: 'reduce' });

async function visit(page: Page, hash: RouteHash): Promise<void> {
  const route = ROUTES.find((item) => item.hash === hash)!;
  await page.goto(`/#${hash}`);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: route.heading, level: 1, exact: true })).toBeVisible();
  await expect(page).toHaveTitle(`${route.name} · ElfOS`);
}

async function reviewNativeModalContrast(page: Page, testInfo: TestInfo, label: string, selectors: string[]): Promise<void> {
  // axe currently reports bgOverlap for native top-layer dialogs. Do not turn
  // that into a silent pass: independently measure their solid CSS backgrounds.
  // Unsupported images, blending, or group opacity remain explicit failures
  // requiring manual review rather than guessed passing contrast values.
  const review = await page.evaluate((targets) => {
    type Color = [number, number, number, number];
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const measurements: { selector: string; kind: string; foreground: string; background: string; ratio: number; minimum: number }[] = [];
    const unresolved: { selector: string; reason: string }[] = [];
    const skipped: { selector: string; reason: string }[] = [];

    function color(css: string): Color {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const channels = context.getImageData(0, 0, 1, 1).data;
      return [channels[0], channels[1], channels[2], channels[3] / 255];
    }

    function composite(front: Color, back: Color): Color {
      const alpha = front[3] + back[3] * (1 - front[3]);
      if (alpha === 0) return [0, 0, 0, 0];
      return [
        (front[0] * front[3] + back[0] * back[3] * (1 - front[3])) / alpha,
        (front[1] * front[3] + back[1] * back[3] * (1 - front[3])) / alpha,
        (front[2] * front[3] + back[2] * back[3] * (1 - front[3])) / alpha,
        alpha,
      ];
    }

    function luminance(value: Color): number {
      const channels = value.slice(0, 3).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }

    for (const selector of [...new Set(targets)]) {
      const element = document.querySelector(selector);
      if (!element?.closest('dialog:modal')) {
        unresolved.push({ selector, reason: 'The target does not resolve inside the active native dialog.' });
        continue;
      }
      const baseStyle = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      if (baseStyle.display === 'none' || baseStyle.visibility !== 'visible' || !rect.width || !rect.height) {
        skipped.push({ selector, reason: 'No visible rendered content.' });
        continue;
      }
      let textStyle = baseStyle;
      let kind = 'text';
      if ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && !element.value) {
        if (!element.placeholder) {
          skipped.push({ selector, reason: 'Empty field without visible placeholder text.' });
          continue;
        }
        textStyle = getComputedStyle(element, '::placeholder');
        kind = 'placeholder';
      }

      const layers: Color[] = [];
      let parent: Element | null = element;
      let unsupported = '';
      while (parent) {
        const style = getComputedStyle(parent);
        if (style.backgroundImage !== 'none' || style.mixBlendMode !== 'normal' || Number(style.opacity) !== 1) {
          unsupported = 'Background image, blending, or group opacity requires manual contrast review.';
          break;
        }
        const background = color(style.backgroundColor);
        layers.push(background);
        if (background[3] === 1) break;
        parent = parent.parentElement;
      }
      if (unsupported || layers.at(-1)?.[3] !== 1) {
        unresolved.push({ selector, reason: unsupported || 'No opaque CSS background was found.' });
        continue;
      }
      const background = layers.reverse().reduce((back, front) => composite(front, back), [0, 0, 0, 0] as Color);
      const foregroundColor = color(textStyle.color);
      if (kind === 'placeholder') foregroundColor[3] *= Number(textStyle.opacity);
      const foreground = composite(foregroundColor, background);
      const light = Math.max(luminance(foreground), luminance(background));
      const dark = Math.min(luminance(foreground), luminance(background));
      const size = Number.parseFloat(textStyle.fontSize);
      const weight = textStyle.fontWeight === 'bold' ? 700 : Number.parseFloat(textStyle.fontWeight);
      const large = size >= 24 || (size >= 18.6667 && weight >= 700);
      measurements.push({
        selector,
        kind,
        foreground: `rgb(${foreground.slice(0, 3).join(', ')})`,
        background: `rgb(${background.slice(0, 3).join(', ')})`,
        ratio: (light + 0.05) / (dark + 0.05),
        minimum: large ? 3 : 4.5,
      });
    }
    return { measurements, unresolved, skipped };
  }, selectors);

  await testInfo.attach(`native-modal-contrast-${label.replace(/[^a-z0-9-]/gi, '-')}`, {
    body: JSON.stringify(review, null, 2),
    contentType: 'application/json',
  });
  expect.soft(review.unresolved, `${label}: native modal contrast must be measurable, not silently skipped`).toEqual([]);
  const failures = review.measurements.filter((measurement) => measurement.ratio < measurement.minimum);
  const diagnostics = failures.map((measurement) => (
    `${measurement.selector} (${measurement.kind}): ${measurement.ratio.toFixed(3)}:1; needs ${measurement.minimum}:1; ${measurement.foreground} on ${measurement.background}`
  )).join('\n');
  expect(failures, `${label}: supplemental native-modal WCAG contrast failures\n${diagnostics}`).toEqual([]);
}

async function audit(page: Page, testInfo: TestInfo, label: string): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter((image) => image.loading !== 'lazy')
        .map((image) => image.decode().catch(() => undefined)),
    );
  });

  // Audit the entire document: limiting scans to main would miss the shell.
  // No exclusions, disabled rules, or contrast waivers are used.
  const browser = page.context().browser();
  // Firefox 159 on macOS segfaults in the native ariaLabelledByElements getter.
  // Keep axe's normal DOM ID-reference resolution for authored aria-labelledby
  // attributes; change only its optional reflection getter, never audit rules.
  const needsAriaReflectionFallback = process.platform === 'darwin'
    && browser?.browserType().name() === 'firefox'
    && /^159\./.test(browser.version());
  const axeSource = needsAriaReflectionFallback
    ? `${axeCore.source}\naxe.configure({standards:{ariaAttrs:{'aria-labelledby':{prop:''}}}});`
    : undefined;
  const results = await new AxeBuilder({ page, axeSource }).withTags(WCAG_TAGS).analyze();
  await testInfo.attach(`axe-${label.replace(/[^a-z0-9-]/gi, '-')}`, {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });

  const diagnostics = results.violations.map((violation) => [
    `${violation.id} (${violation.impact}): ${violation.help}`,
    ...violation.nodes.map((node) => `${node.target.join(' → ')}\n${node.failureSummary ?? node.html}`),
  ].join('\n')).join('\n\n');

  expect.soft(results.violations.map((violation) => ({ id: violation.id, targets: violation.nodes.map((node) => node.target) })), `${label}: WCAG 2.1 A/AA violations\n${diagnostics}`).toEqual([]);
  if (await page.locator('dialog:modal').count()) {
    const selectors = results.incomplete
      .filter((rule) => rule.id === 'color-contrast')
      .flatMap((rule) => rule.nodes)
      .flatMap((node) => node.target.length === 1 && typeof node.target[0] === 'string' ? [node.target[0]] : []);
    await reviewNativeModalContrast(page, testInfo, label, selectors);
  }
}

function tabKey(page: Page, backwards = false): string {
  // Safari's default macOS setting skips links/buttons on plain Tab. Option+Tab
  // is its standard all-controls keyboard traversal, including mobile emulation.
  const option = process.platform === 'darwin' && page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+' : '';
  return `${option}${backwards ? 'Shift+' : ''}Tab`;
}

async function focusByTab(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let count = 0; count < 80; count += 1) {
    await expect(target, 'The keyboard target must remain visible during traversal').toBeVisible();
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(tabKey(page));
  }
  await expect(target, 'The control must be reachable using Tab, without programmatic focus').toBeFocused();
}

async function openPrimaryModal(page: Page, kind: PrimaryModal, keyboard = false) {
  await visit(page, kind === 'create' || kind === 'detail' ? 'workshop' : 'overview');
  let trigger: Locator;
  let title: string;

  switch (kind) {
    case 'create':
      trigger = page.getByRole('main').getByRole('button', { name: 'Create batch', exact: true });
      title = 'A new little wonder';
      break;
    case 'detail': {
      trigger = page.getByRole('main').getByRole('button', { name: /^View .+, batch TB-\d+$/ }).first();
      title = (await trigger.getAttribute('aria-label'))!.replace(/^View /, '').replace(/, batch TB-\d+$/, '');
      break;
    }
    case 'notifications':
      trigger = page.getByRole('button', { name: 'Notifications', exact: true });
      title = 'Notifications';
      break;
    case 'command':
      trigger = page.getByRole('button', { name: 'Search ElfOS', exact: true });
      title = 'Find a little magic';
      break;
  }

  if (keyboard) {
    await focusByTab(page, trigger);
    await page.keyboard.press('Enter');
  } else {
    await trigger.click();
  }

  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(title);
  return { trigger, dialog };
}

async function openNavigation(page: Page, keyboard = false): Promise<void> {
  const opener = page.getByRole('button', { name: 'Open navigation', exact: true });
  if (await opener.isVisible()) {
    if (keyboard) {
      await focusByTab(page, opener);
      await page.keyboard.press('Enter');
    } else {
      await opener.click();
    }
    await expect(page.getByRole('navigation', { name: 'Main navigation', exact: true })).toBeVisible();
  }
}

async function expectModalFocus(page: Page, dialog: Locator): Promise<void> {
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await expect.poll(() => page.locator('dialog:modal').count()).toBe(1);
  expect(await dialog.evaluate((element) => element instanceof HTMLDialogElement && element.open)).toBe(true);
}

async function checkNativeDialogTabCycle(page: Page, dialog: Locator, from: Locator, key: 'Tab' | 'Shift+Tab'): Promise<void> {
  await from.focus();
  await expect(from).toBeFocused();
  // Browsers differ at native modal boundaries: browser chrome, scrollable
  // containers, and autofocus re-entry are valid. Check containment throughout
  // a complete traversal, not an assumed immediate first/last-control wrap.
  const steps = await dialog.locator('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]').count() + 3;
  const visited = new Set<string>();
  for (let count = 0; count < steps; count += 1) {
    await page.keyboard.press(tabKey(page, key === 'Shift+Tab'));
    const focus = await dialog.evaluate((element) => {
      const active = document.activeElement;
      return {
        inside: element.contains(active),
        browserChrome: active === document.body,
        control: active && active !== element
          ? `${active.tagName}:${active.id || active.getAttribute('aria-label') || active.textContent?.trim()}`
          : null,
      };
    });
    expect(focus.inside || focus.browserChrome, `Native modal traversal must not focus the background app: ${JSON.stringify(focus)}`).toBe(true);
    if (focus.inside && focus.control) visited.add(focus.control);
  }
  expect(visited.size, 'Tab traversal must actually visit multiple dialog controls').toBeGreaterThan(1);
  for (let count = 0; count < 3; count += 1) {
    if (await dialog.evaluate((element) => element.contains(document.activeElement))) break;
    await page.keyboard.press(tabKey(page, key === 'Shift+Tab'));
  }
  await expectModalFocus(page, dialog);
}

test.describe('WCAG 2.1 A/AA automated audits', () => {
  for (const route of ROUTES) {
    test(`full page #${route.hash}, including workspace shell`, async ({ page }, testInfo) => {
      await visit(page, route.hash);
      await audit(page, testInfo, route.hash);
    });
  }

  for (const kind of ['create', 'detail', 'notifications', 'command'] as const) {
    test(`${kind} dialog`, async ({ page }, testInfo) => {
      await openPrimaryModal(page, kind);
      await audit(page, testInfo, `${kind}-dialog`);
    });
  }

  test('creation errors have names, descriptions, and an alert', async ({ page }, testInfo) => {
    const { dialog } = await openPrimaryModal(page, 'create');
    await dialog.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('0');
    await dialog.getByRole('button', { name: 'Create batch', exact: true }).click();

    const name = dialog.getByRole('textbox', { name: 'Toy name', exact: true });
    const quantity = dialog.getByRole('spinbutton', { name: 'Quantity', exact: true });
    const destination = dialog.getByRole('textbox', { name: 'Destination', exact: true });
    await expect(name).toBeFocused();
    await expect(dialog.getByRole('alert')).toContainText('Please check the highlighted fields.');
    for (const field of [name, quantity, destination]) {
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAccessibleDescription(/.+/);
      await expect(field).toHaveAttribute('aria-describedby', /.+-error$/);
    }
    await audit(page, testInfo, 'creation-validation');
  });

  // Every stage renders different status text, timeline states, and quality notes.
  for (const stage of ['Queued', 'In production', 'Quality check', 'Ready to go'] as const) {
    test(`batch detail in ${stage.toLowerCase()}`, async ({ page }, testInfo) => {
      await visit(page, 'workshop');
      const card = page.getByRole('article', { name: new RegExp(`, ${stage}$`) }).first();
      const opener = card.getByRole('button', { name: /^View .+, batch TB-\d+$/ });
      await opener.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('progressbar', { name: 'Batch crafting progress', exact: true })).toBeVisible();
      await expect(dialog.locator('[aria-current="step"]')).toHaveCount(1);
      await expect(dialog.locator('[aria-current="step"]')).toContainText(stage);
      await audit(page, testInfo, `detail-${stage}`);
    });
  }

  test('workshop list retains table semantics and named progress bars', async ({ page }, testInfo) => {
    await visit(page, 'workshop');
    await page.getByRole('button', { name: 'List view', exact: true }).click();
    const table = page.getByRole('table', { name: 'Toy batches in the current workshop view', exact: true });
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader')).toHaveCount(6);
    expect(await table.getByRole('progressbar').count()).toBeGreaterThan(0);
    await audit(page, testInfo, 'workshop-list');
  });

  test('workshop empty search results', async ({ page }, testInfo) => {
    await visit(page, 'workshop');
    await page.getByRole('searchbox', { name: 'Search toy batches', exact: true }).fill('no-such-accessibility-batch');
    await expect(page.getByRole('heading', { name: 'No batches found.', exact: true })).toBeVisible();
    await audit(page, testInfo, 'workshop-empty');
  });

  test('elf directory empty search results', async ({ page }, testInfo) => {
    await visit(page, 'team');
    await page.getByRole('searchbox', { name: 'Search elves', exact: true }).fill('no-such-accessibility-elf');
    await expect(page.getByRole('heading', { name: 'No elves found. No magic lost.', exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '0 elves' })).toBeVisible();
    await audit(page, testInfo, 'team-empty');
  });

  test('optimized wish route and live feedback', async ({ page }, testInfo) => {
    await visit(page, 'wishes');
    await page.getByRole('button', { name: 'Optimize sleigh route', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Simulated route optimized' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Route optimized', exact: true })).toBeDisabled();
    await audit(page, testInfo, 'wishes-optimized-with-toast');
  });

  test('compact navigation keeps accessible names', async ({ page, isMobile }, testInfo) => {
    await visit(page, 'settings');
    await page.getByRole('switch', { name: 'Compact sidebar', exact: true }).click();
    await expect(page.getByRole('switch', { name: 'Compact sidebar', exact: true })).toHaveAttribute('aria-checked', 'true');
    if (!isMobile) await expect(page.locator('.sidebar')).toHaveCSS('width', '88px');
    await openNavigation(page);
    for (const route of ROUTES) {
      await expect(page.getByRole('link', { name: route.name, exact: true })).toHaveAccessibleName(route.name);
    }
    await audit(page, testInfo, 'compact-navigation');
  });

  const extraDialogs = [
    { route: 'overview', trigger: 'Daily briefing', title: 'A very merry morning briefing', sidebar: true },
    { route: 'overview', trigger: 'Cocoa corner. A moment for yourself.', title: 'You can’t pour from an empty mug.', sidebar: true },
    { route: 'overview', trigger: 'JE · Juniper’s profile', title: 'Juniper Evergreen', sidebar: false },
    { route: 'settings', trigger: 'Reset demo data', title: 'A fresh sprinkle of magic?', sidebar: false },
  ] as const;

  for (const surface of extraDialogs) {
    test(`${surface.trigger.toLowerCase()} dialog`, async ({ page }, testInfo) => {
      await visit(page, surface.route);
      if (surface.sidebar) await openNavigation(page);
      await page.getByRole('button', { name: surface.trigger, exact: true }).click();
      await expect(page.getByRole('dialog', { name: surface.title, exact: true })).toBeVisible();
      await audit(page, testInfo, surface.trigger);
    });
  }

  test('mobile navigation while open', async ({ page, isMobile }, testInfo) => {
    test.skip(!isMobile, 'The desktop sidebar is covered by the full-page audits.');
    await visit(page, 'overview');
    await openNavigation(page);
    await audit(page, testInfo, 'mobile-navigation-open');
  });
});

test.describe('Keyboard, focus, and native dialog behavior', () => {
  for (const kind of ['create', 'detail', 'notifications', 'command'] as const) {
    test(`${kind}: Tab-reachable, modal focus containment, Escape restores launcher`, async ({ page }) => {
      const { trigger, dialog } = await openPrimaryModal(page, kind, true);
      await expectModalFocus(page, dialog);

      const initialFocus = kind === 'create'
        ? dialog.getByRole('textbox', { name: 'Toy name', exact: true })
        : kind === 'command'
          ? dialog.getByRole('searchbox', { name: 'Search everything', exact: true })
          : dialog.getByRole('button', { name: 'Close dialog', exact: true });
      await expect.soft(initialFocus, 'The first useful control receives initial dialog focus').toBeFocused();

      // Native showModal() must reject attempts to focus an inert background control.
      await trigger.evaluate((element) => (element as HTMLElement).focus());
      await expectModalFocus(page, dialog);

      const controls = dialog.locator('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]');
      const first = controls.first();
      const last = controls.last();
      await checkNativeDialogTabCycle(page, dialog, first, 'Shift+Tab');
      await checkNativeDialogTabCycle(page, dialog, last, 'Tab');

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(page.locator('dialog:modal')).toHaveCount(0);
    });
  }

  for (const route of ROUTES) {
    test(`skip link focuses main without changing #${route.hash}`, async ({ page }) => {
      await visit(page, route.hash);
      const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
      await page.keyboard.press(tabKey(page));
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
      await expect(page.getByRole('heading', { name: route.heading, level: 1, exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`#${route.hash}$`));
    });
  }

  test('all workspace destinations are keyboard navigable', async ({ page }) => {
    await visit(page, 'overview');
    for (const route of [...ROUTES.slice(1), ROUTES[0]]) {
      await openNavigation(page, true);
      const link = page.getByRole('link', { name: route.name, exact: true });
      await focusByTab(page, link);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: route.heading, level: 1, exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`#${route.hash}$`));
    }
  });

  for (const shortcut of ['Control+k', 'Meta+k']) {
    test(`${shortcut} opens search, Escape restores the focused control`, async ({ page }) => {
      await visit(page, 'overview');
      const launcher = page.getByRole('button', { name: 'Search ElfOS', exact: true });
      await focusByTab(page, launcher);
      await page.keyboard.press(shortcut);
      const dialog = page.getByRole('dialog', { name: 'Find a little magic', exact: true });
      await expect.soft(dialog.getByRole('searchbox', { name: 'Search everything', exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(launcher).toBeFocused();
    });
  }

  test('command results support arrow navigation, wrapping, and Enter', async ({ page }) => {
    const { dialog } = await openPrimaryModal(page, 'command', true);
    const search = dialog.getByRole('searchbox', { name: 'Search everything', exact: true });
    await search.fill('');
    await page.keyboard.press('ArrowDown');
    const results = dialog.locator('.command-results').getByRole('button');
    await expect(results.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(results.last()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(results.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(dialog.getByRole('button', { name: /^Toy workshop / })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#workshop$/);
    await expect(page.getByRole('heading', { name: ROUTES[1].heading, level: 1, exact: true })).toBeVisible();
  });

  test('native task checkboxes support Space and expose descriptions', async ({ page }) => {
    await visit(page, 'overview');
    const checkbox = page.getByRole('main').getByRole('checkbox').first();
    await expect(checkbox).toHaveAccessibleName(/.+/);
    await expect(checkbox).toHaveAccessibleDescription(/.+/);
    const checked = await checkbox.isChecked();
    await focusByTab(page, checkbox);
    await page.keyboard.press('Space');
    await expect(checkbox).toBeChecked({ checked: !checked });
    await page.keyboard.press('Space');
    await expect(checkbox).toBeChecked({ checked });
    await expect(checkbox).toBeFocused();
  });

  test('preference switches support Space and Enter without losing focus', async ({ page }) => {
    await visit(page, 'settings');
    for (const name of ['Gentle snowfall', 'Sound effects', 'Compact sidebar']) {
      const preference = page.getByRole('switch', { name, exact: true });
      await expect(preference).toHaveAccessibleDescription(/.+/);
      const checked = await preference.getAttribute('aria-checked');
      expect(checked).toMatch(/^(true|false)$/);
      await focusByTab(page, preference);
      await page.keyboard.press('Space');
      await expect(preference).toHaveAttribute('aria-checked', checked === 'true' ? 'false' : 'true');
      await expect(preference).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(preference).toHaveAttribute('aria-checked', checked!);
      await expect(preference).toBeFocused();
    }
  });

  test('mobile menu traps focus, makes the page inert, and restores focus on Escape', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Requires the mobile navigation drawer.');
    await visit(page, 'overview');
    const opener = page.getByRole('button', { name: 'Open navigation', exact: true });
    await openNavigation(page, true);
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar', exact: true });
    await expect.poll(() => sidebar.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await expect(page.locator('.app-body')).toHaveAttribute('inert', '');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const first = sidebar.getByRole('link', { name: 'ElfOS home', exact: true });
    const last = sidebar.getByRole('button', { name: 'Cocoa corner. A moment for yourself.', exact: true });
    await first.focus();
    await page.keyboard.press(tabKey(page, true));
    await expect(last).toBeFocused();
    await last.focus();
    await page.keyboard.press(tabKey(page));
    await expect(first).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(sidebar).toBeHidden();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expect(opener).toBeFocused();
    await expect(page.locator('.app-body')).not.toHaveAttribute('inert');
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  });
});

test('prefers-reduced-motion removes active snowfall even when the setting is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, 'settings');
  const snowSwitch = page.getByRole('switch', { name: 'Gentle snowfall', exact: true });
  await expect(snowSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.snowfall')).toBeVisible();
  expect(await page.locator('.snowfall span').count()).toBeGreaterThan(0);

  const activeSnowfall = () => page.evaluate(() => document.getAnimations().filter(
    (animation) => animation instanceof CSSAnimation && animation.animationName === 'snowfall' && animation.playState === 'running',
  ).length);
  await expect.poll(activeSnowfall, { message: 'Positive control: snowfall really animates without reduced motion' }).toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const route of ROUTES) {
    await visit(page, route.hash);
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await expect(page.locator('.snowfall')).toBeHidden();
    await expect.poll(activeSnowfall, { message: `No running snowfall on #${route.hash}` }).toBe(0);
  }
  await visit(page, 'settings');
  await expect(snowSwitch).toHaveAttribute('aria-checked', 'true');
});
