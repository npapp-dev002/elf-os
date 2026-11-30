import { expect, test, type Locator, type Page } from '@playwright/test';
import { createInitialState } from '../../src/data';
import { STORAGE_KEY } from '../../src/lib/workspace';

const ARRIVAL_NAME = 'elfos-sleigh-arrival';
const ARRIVAL_DURATION = 4_800;
const FINISH_TIMEOUT = 10_000;
const INITIAL_STORAGE = { local: { [STORAGE_KEY]: JSON.stringify(createInitialState()) }, session: {} };
const ROUTES = {
  overview: { name: 'Overview', heading: 'Good morning, Juniper' },
  workshop: { name: 'Toy workshop', heading: 'Small hands. Big magic.' },
} as const;

type MotionTiming = {
  name: string;
  duration: number | null;
  iterations: number;
  endTime: number | null;
  finite: boolean;
};

type HeroAnimation = MotionTiming & {
  playState: AnimationPlayState;
  currentTime: number | null;
  startTime: number | null;
  sameOriginal: boolean;
};

type LayoutObservation = {
  frames: number;
  done: boolean;
  detached: boolean;
  maxHeightChange: number;
  maxTopChange: number;
  maxCtaTopChange: number;
  maxOverflow: number;
  minHeroLeft: number;
  maxHeroRight: number;
};

type HeroMotionProbe = {
  documentId: string;
  starts: number;
  ends: number;
  startedAt: number | null;
  endedAt: number | null;
  firstAnimation: CSSAnimation | null;
  heroStarts: MotionTiming[];
  layout: LayoutObservation | null;
};

declare global {
  interface Window {
    __elfosHeroMotionE2E: HeroMotionProbe;
  }
}

// Exercise real motion in every root-config browser/mobile project. No clock,
// animation disabling, extra server, or project-specific skips are needed.
test.use({ reducedMotion: 'no-preference' });

test.beforeEach(async ({ page }) => {
  // Observe from before React mounts, including starts that precede our first
  // locator assertion. Capture-phase end events survive React removing the SVG.
  await page.addInitScript(({ arrivalName }) => {
    const probe: HeroMotionProbe = {
      documentId: String(performance.timeOrigin),
      starts: 0,
      ends: 0,
      startedAt: null,
      endedAt: null,
      firstAnimation: null,
      heroStarts: [],
      layout: null,
    };
    window.__elfosHeroMotionE2E = probe;

    document.addEventListener('animationstart', (event) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('.dash-hero')) return;
      const animation = document.getAnimations().find((candidate) => (
        candidate instanceof CSSAnimation
        && candidate.animationName === event.animationName
        && (candidate.effect as KeyframeEffect | null)?.target === target
      ));
      const timing = animation?.effect?.getTiming();
      const computed = animation?.effect?.getComputedTiming();
      probe.heroStarts.push({
        name: event.animationName,
        duration: typeof timing?.duration === 'number' ? timing.duration : null,
        iterations: timing?.iterations ?? 0,
        endTime: typeof computed?.endTime === 'number' ? computed.endTime : null,
        finite: !!timing && !!computed
          && typeof timing.duration === 'number' && Number.isFinite(timing.duration)
          && Number.isFinite(timing.iterations) && Number.isFinite(computed.endTime),
      });
      if (event.animationName === arrivalName) {
        probe.starts += 1;
        probe.startedAt ??= performance.now();
        if (animation instanceof CSSAnimation) probe.firstAnimation ??= animation;
      }
    }, true);

    document.addEventListener('animationend', (event) => {
      if (event.animationName !== arrivalName) return;
      if (!(event.target instanceof Element) || !event.target.closest('.dash-hero')) return;
      probe.ends += 1;
      probe.endedAt = performance.now();
    }, true);
  }, { arrivalName: ARRIVAL_NAME });
});

async function expectRoute(page: Page, route: keyof typeof ROUTES): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`#${route}$`));
  await expect(page).toHaveTitle(`${ROUTES[route].name} · ElfOS`);
  await expect(page.getByRole('main').getByRole('heading', {
    name: ROUTES[route].heading, level: 1, exact: true,
  })).toBeVisible();
}

async function visitOverview(page: Page): Promise<void> {
  await page.goto('/#overview', { waitUntil: 'domcontentloaded' });
  await expectRoute(page, 'overview');
}

async function openMenu(page: Page): Promise<void> {
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.getByRole('navigation', { name: 'Main navigation', exact: true })).toBeVisible();
  }
}

async function navigate(page: Page, route: keyof typeof ROUTES): Promise<void> {
  await openMenu(page);
  await page.getByRole('link', { name: ROUTES[route].name, exact: true }).click();
  await expectRoute(page, route);
}

async function renderedFrames(page: Page): Promise<void> {
  // Observe two actual rendering opportunities, not an arbitrary time delay.
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
}

async function heroAnimations(page: Page): Promise<HeroAnimation[]> {
  // Use page.evaluate with plain returned data, never locator.evaluateAll on
  // native node arrays (the bundled macOS Firefox has crashed on that path).
  return page.evaluate(() => {
    const hero = document.querySelector('.dash-hero');
    const probe = window.__elfosHeroMotionE2E;
    return document.getAnimations().filter((animation) => {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return target instanceof Element && !!hero?.contains(target);
    }).map((animation) => {
      const timing = animation.effect!.getTiming();
      const computed = animation.effect!.getComputedTiming();
      return {
        name: animation instanceof CSSAnimation ? animation.animationName : 'other hero motion',
        duration: typeof timing.duration === 'number' ? timing.duration : null,
        iterations: timing.iterations,
        endTime: typeof computed.endTime === 'number' ? computed.endTime : null,
        finite: typeof timing.duration === 'number' && Number.isFinite(timing.duration)
          && Number.isFinite(timing.iterations) && Number.isFinite(computed.endTime),
        playState: animation.playState,
        currentTime: typeof animation.currentTime === 'number' ? animation.currentTime : null,
        startTime: typeof animation.startTime === 'number' ? animation.startTime : null,
        sameOriginal: animation === probe.firstAnimation,
      };
    });
  });
}

async function probeSnapshot(page: Page) {
  return page.evaluate(() => {
    const { documentId, starts, ends, startedAt, endedAt, heroStarts, layout } = window.__elfosHeroMotionE2E;
    return { documentId, starts, ends, startedAt, endedAt, heroStarts, layout };
  });
}

async function runningArrival(page: Page, minimumProgress = 0): Promise<HeroAnimation> {
  await expect(page.getByTestId('hero-sleigh-flight')).toBeAttached();
  await expect.poll(async () => (await probeSnapshot(page)).starts).toBe(1);
  let arrival: HeroAnimation | undefined;
  await expect.poll(async () => {
    arrival = (await heroAnimations(page)).find((animation) => (
      animation.name === ARRIVAL_NAME && animation.playState === 'running'
      && animation.startTime !== null
      && animation.currentTime !== null && animation.currentTime >= minimumProgress
      && animation.currentTime < ARRIVAL_DURATION
    ));
    return !!arrival;
  }, {
    message: 'Positive control: the production sleigh really advances through its arrival',
    timeout: 3_000,
    intervals: [50, 100, 200],
  }).toBe(true);
  expect(arrival!).toMatchObject({ iterations: 1, finite: true, sameOriginal: true });
  expect(arrival!.duration).toBeCloseTo(ARRIVAL_DURATION, 0);
  expect(arrival!.startTime).not.toBeNull();
  return arrival!;
}

async function expectFiniteMotion(page: Page): Promise<void> {
  const timings = [...(await probeSnapshot(page)).heroStarts, ...(await heroAnimations(page))];
  expect(timings.length, 'Positive control: at least one real hero animation was inspected').toBeGreaterThan(0);
  for (const timing of timings) {
    expect(timing.finite, `${timing.name} must never loop indefinitely`).toBe(true);
    expect(timing.iterations).toBeGreaterThan(0);
    expect(timing.duration).toBeGreaterThan(0);
    expect(timing.endTime, `${timing.name} must finish within the arrival budget`).toBeLessThanOrEqual(FINISH_TIMEOUT);
  }
}

async function expectSettledHero(page: Page): Promise<void> {
  await expect(page.getByTestId('hero-sleigh-flight')).toHaveCount(0);
  await expect(page.getByTestId('hero-stardust')).toHaveCount(0);
  await renderedFrames(page);
  expect(await heroAnimations(page), 'A settled/reduced hero has no remaining animation, even a delayed one').toEqual([]);
}

async function expectStaticHero(page: Page): Promise<void> {
  await expect(page.getByTestId('hero-sleigh-static')).toBeVisible();
  await expectSettledHero(page);
}

async function finishArrival(page: Page): Promise<void> {
  await expect.poll(async () => (await probeSnapshot(page)).ends, {
    message: 'The single sleigh arrival must naturally end within ten seconds',
    timeout: FINISH_TIMEOUT,
    intervals: [100, 200, 400],
  }).toBe(1);
  await expectSettledHero(page);
  const probe = await probeSnapshot(page);
  expect(probe.starts).toBe(1);
  expect(probe.startedAt).not.toBeNull();
  expect(probe.endedAt).not.toBeNull();
  expect(probe.endedAt! - probe.startedAt!).toBeLessThanOrEqual(FINISH_TIMEOUT);
  await expectFiniteMotion(page);
}

async function storageSnapshot(page: Page) {
  return page.evaluate(() => {
    const entries = (storage: Storage) => Object.fromEntries(
      Object.keys(storage).sort().map((key) => [key, storage.getItem(key)]),
    );
    return { local: entries(localStorage), session: entries(sessionStorage) };
  });
}

async function observeLayout(page: Page): Promise<void> {
  await page.evaluate(async () => { await document.fonts.ready; });
  await runningArrival(page);
  await page.evaluate(() => {
    const hero = document.querySelector<HTMLElement>('.dash-hero')!;
    const cta = hero.querySelector<HTMLButtonElement>('.dash-hero-button')!;
    const baseline = hero.getBoundingClientRect();
    const baselineTop = baseline.top + window.scrollY;
    const baselineCtaTop = cta.getBoundingClientRect().top + window.scrollY;
    const observation: LayoutObservation = {
      frames: 0, done: false, detached: false,
      maxHeightChange: 0, maxTopChange: 0, maxCtaTopChange: 0, maxOverflow: 0,
      minHeroLeft: baseline.left, maxHeroRight: baseline.right,
    };
    window.__elfosHeroMotionE2E.layout = observation;
    function frame() {
      if (!hero.isConnected) {
        observation.detached = true;
        observation.done = true;
        return;
      }
      const box = hero.getBoundingClientRect();
      observation.frames += 1;
      observation.maxHeightChange = Math.max(observation.maxHeightChange, Math.abs(box.height - baseline.height));
      observation.maxTopChange = Math.max(observation.maxTopChange, Math.abs(box.top + window.scrollY - baselineTop));
      observation.maxCtaTopChange = Math.max(observation.maxCtaTopChange, Math.abs(cta.getBoundingClientRect().top + window.scrollY - baselineCtaTop));
      observation.maxOverflow = Math.max(observation.maxOverflow, Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
      observation.minHeroLeft = Math.min(observation.minHeroLeft, box.left);
      observation.maxHeroRight = Math.max(observation.maxHeroRight, box.right);
      if (hero.querySelector('[data-testid="hero-sleigh-flight"]')) requestAnimationFrame(frame);
      else observation.done = true;
    }
    frame();
  });
}

async function settledLayout(page: Page): Promise<LayoutObservation> {
  await expect.poll(async () => (await probeSnapshot(page)).layout?.done).toBe(true);
  const layout = (await probeSnapshot(page)).layout!;
  expect(layout.detached, 'The hero must not be replaced during its arrival').toBe(false);
  expect(layout.frames, 'Geometry must be observed across actual animation frames').toBeGreaterThan(1);
  expect(layout.maxHeightChange, 'Arrival must not change the reserved hero height').toBeLessThanOrEqual(1);
  expect(layout.maxTopChange, 'Arrival must not move the hero in document flow').toBeLessThanOrEqual(1);
  expect(layout.maxCtaTopChange, 'Arrival must not move the hero CTA (apart from its 1px hover lift)').toBeLessThanOrEqual(1);
  expect(layout.maxOverflow, 'No animation frame may cause horizontal page scrolling').toBeLessThanOrEqual(1);
  return layout;
}

async function expectDecorative(decoration: Locator): Promise<void> {
  await expect(decoration).toBeAttached();
  expect(await decoration.evaluate((element) => !!element.closest('[aria-hidden="true"]')),
    'Sleigh and trail must be excluded from the accessibility tree').toBe(true);
  await expect(decoration).toHaveCSS('pointer-events', 'none');
  const controls = 'button, a[href], input, select, textarea, [role="button"], [aria-pressed], [tabindex]:not([tabindex="-1"])';
  expect(await decoration.evaluate((element, selector) => (
    element.matches(selector) || !!element.closest('button, a[href], [role="button"], [aria-pressed]')
  ), controls), 'Decorative motion must not become an interactive or pressed control').toBe(false);
  await expect(decoration.locator(controls)).toHaveCount(0);
}

test('flies the existing hero sleigh once for 4.8s with finite gold stardust, then settles without changing storage', async ({ page }) => {
  await visitOverview(page);
  await runningArrival(page);
  await expectFiniteMotion(page);
  const trail = page.getByTestId('hero-stardust');
  await expect(trail).toBeAttached();
  expect(await page.getByTestId('hero-sleigh-flight').evaluate((element) => {
    const trail = element.querySelector('[data-testid="hero-stardust"]')!;
    const sleigh = element.querySelector('image')!.closest('svg')!;
    return trail.getBoundingClientRect().width < sleigh.getBoundingClientRect().width;
  }), 'The gold trail stays shorter than the sleigh artwork').toBe(true);
  expect(await trail.evaluate((element) => [element, ...element.querySelectorAll('*')].some((node) => {
    const style = getComputedStyle(node);
    return ['fill', 'stroke', 'stop-color'].some((property) => {
      const rgb = style.getPropertyValue(property).match(/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/);
      if (!rgb) return false;
      const [red, green, blue] = rgb.slice(1).map(Number);
      return red >= 150 && green >= 100 && red >= green && green >= blue && red - blue >= 30;
    });
  })), 'The short-lived SVG trail uses warm gold paint').toBe(true);
  await expect.poll(() => storageSnapshot(page), { message: 'Arrival must not introduce any persisted flight flag' }).toEqual(INITIAL_STORAGE);
  await finishArrival(page);
  expect(await storageSnapshot(page), 'Finishing the decoration must not mutate workspace or session storage').toEqual(INITIAL_STORAGE);
});

test('does not replay after completion, workshop navigation, browser Back, or returning via Overview', async ({ page }) => {
  await visitOverview(page);
  await runningArrival(page);
  await finishArrival(page);
  const originalDocument = (await probeSnapshot(page)).documentId;
  await navigate(page, 'workshop');
  await page.goBack();
  await expectRoute(page, 'overview');
  await expectSettledHero(page);
  await navigate(page, 'workshop');
  await navigate(page, 'overview');
  await expectSettledHero(page);
  expect(await probeSnapshot(page)).toMatchObject({ documentId: originalDocument, starts: 1, ends: 1 });
});

test('a real task toggle during flight preserves the original animation and does not restart its playhead', async ({ page }) => {
  await visitOverview(page);
  const task = page.getByRole('main').getByRole('checkbox').first();
  await expect(task).toBeVisible();
  const checked = await task.isChecked();
  // Observe progression before the rerender; never assume a newly read playhead
  // is exactly zero, which is especially unreliable in mobile/WebKit projects.
  const before = await runningArrival(page, 300);
  await task.setChecked(!checked, { timeout: 2_000 });
  await expect(task).toBeChecked({ checked: !checked });
  await renderedFrames(page);
  const after = (await heroAnimations(page)).find((animation) => animation.name === ARRIVAL_NAME);
  if (after) {
    expect(after.sameOriginal, 'A task rerender must retain the same browser Animation object').toBe(true);
    expect(after.startTime).toBe(before.startTime);
    expect(after.currentTime!).toBeGreaterThanOrEqual(before.currentTime!);
  } else {
    // Finishing naturally during the pointer action is valid; cancellation or
    // replacing the flight with a static image before animationend is not.
    expect((await probeSnapshot(page)).ends).toBe(1);
  }
  expect((await probeSnapshot(page)).starts).toBe(1);
  await finishArrival(page);
  await expect(task).toBeChecked({ checked: !checked });
});

test('a full reload creates a new document with a fresh single arrival', async ({ page }) => {
  await visitOverview(page);
  await runningArrival(page);
  await finishArrival(page);
  const previousDocument = (await probeSnapshot(page)).documentId;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectRoute(page, 'overview');
  await runningArrival(page);
  expect((await probeSnapshot(page)).documentId).not.toBe(previousDocument);
  await finishArrival(page);
  expect(await storageSnapshot(page)).toEqual(INITIAL_STORAGE);
});

test.describe('Initially reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('shows only static decorative artwork and does not replay when normal motion is enabled later', async ({ page }) => {
    await visitOverview(page);
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await expectStaticHero(page);
    await expectDecorative(page.getByTestId('hero-sleigh-static'));
    expect(await probeSnapshot(page)).toMatchObject({ starts: 0, ends: 0, heroStarts: [] });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expectSettledHero(page);
    await navigate(page, 'workshop');
    await navigate(page, 'overview');
    await expectSettledHero(page);
    expect((await probeSnapshot(page)).starts).toBe(0);
  });
});

test('enabling reduced motion midflight immediately settles, removes the trail, and never replays when switched back', async ({ page }) => {
  await visitOverview(page);
  await runningArrival(page, 300);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await expectStaticHero(page);
  await expectDecorative(page.getByTestId('hero-sleigh-static'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectSettledHero(page);
  expect((await probeSnapshot(page)).starts).toBe(1);
  await expectFiniteMotion(page);
});

test('reserves the hero geometry throughout arrival and leaves its real pointer CTA unobscured during flight', async ({ page }) => {
  await visitOverview(page);
  await observeLayout(page);
  const cta = page.getByRole('button', { name: 'Let’s make some magic', exact: true });
  await cta.click({ trial: true, timeout: 2_000 });
  await finishArrival(page);
  await settledLayout(page);

  // A new document lets us exercise the actual navigating pointer click while
  // still flying, without prematurely stopping the preceding layout observation.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectRoute(page, 'overview');
  await runningArrival(page, 300);
  expect(await cta.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  }), 'The CTA, not a sleigh/trail overlay, receives pointer hits').toBe(true);
  await cta.click({ timeout: 2_000 });
  await expectRoute(page, 'workshop');
  await navigate(page, 'overview');
  await expectSettledHero(page);
  expect((await probeSnapshot(page)).starts, 'Leaving during flight consumes the arrival too').toBe(1);
});

test('the cropped hero stays within real 320px and 390px viewports during every observed flight frame', async ({ page }) => {
  let previousDocument: string | undefined;
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: width === 320 ? 740 : 844 });
    if (previousDocument === undefined) {
      await visitOverview(page);
    } else {
      // Navigating to the identical fragment URL can be same-document in
      // Chromium/Firefox. A resize must not replay a consumed arrival, so only
      // an explicit full reload starts the next width's independent flight.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expectRoute(page, 'overview');
      expect((await probeSnapshot(page)).documentId).not.toBe(previousDocument);
    }
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    await expect(page.locator('.dash-hero')).toHaveCSS('overflow-x', /^(?:hidden|clip)$/);
    await observeLayout(page);
    await finishArrival(page);
    const layout = await settledLayout(page);
    expect(layout.minHeroLeft, `${width}px: the hero's left edge remains in the viewport`).toBeGreaterThanOrEqual(0);
    expect(layout.maxHeroRight, `${width}px: the hero's right edge remains in the viewport`).toBeLessThanOrEqual(width + 1);
    await expect.poll(() => page.evaluate(() => (
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    ))).toBeLessThanOrEqual(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expectStaticHero(page);
    await expectDecorative(page.getByTestId('hero-sleigh-static'));
    await expect.poll(() => page.evaluate(() => (
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    )), { message: `${width}px: static reduced-motion artwork must fit too` }).toBeLessThanOrEqual(1);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expectSettledHero(page);
    expect((await probeSnapshot(page)).starts).toBe(1);
    previousDocument = (await probeSnapshot(page)).documentId;
  }
});

test('SVG image nodes reuse the base-aware existing sleigh asset and all arrival artwork stays decorative, not a pressed control', async ({ page, request }) => {
  await visitOverview(page);
  await runningArrival(page);
  const hero = page.locator('.dash-hero');
  await expectDecorative(page.getByTestId('hero-sleigh-flight'));
  await expectDecorative(page.getByTestId('hero-stardust'));
  await expect(hero.locator('[aria-pressed]')).toHaveCount(0);
  await expect(hero.getByRole('button')).toHaveCount(1);

  async function expectExistingSvgImage(testId: 'hero-sleigh-flight' | 'hero-sleigh-static'): Promise<void> {
    const image = hero.locator(`[data-testid="${testId}"] image, image[data-testid="${testId}"]`);
    await expect(image).toHaveCount(1);
    const href = await image.evaluate((element) => (
      element.getAttribute('href') || element.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    ));
    expect(href, 'The crop must reference the existing SVG, not duplicate or replace its artwork').toBeTruthy();
    const resolved = new URL(href!, page.url());
    expect(resolved.href).toBe(new URL('illustrations/sleigh.svg', page.url()).href);
    const crop = await image.evaluate((element) => {
      const svg = element.closest('svg');
      if (!(svg instanceof SVGSVGElement)) return null;
      const box = svg.viewBox.baseVal;
      return {
        x: box.x, y: box.y, width: box.width, height: box.height,
        imageWidth: Number(element.getAttribute('width')),
        imageHeight: Number(element.getAttribute('height')),
        renderedWidth: svg.clientWidth, renderedHeight: svg.clientHeight,
        overflow: getComputedStyle(svg).overflowX,
      };
    });
    expect(crop, 'The external artwork is displayed through a real SVG crop').not.toBeNull();
    expect(crop!).toMatchObject({ imageWidth: 340, imageHeight: 140 });
    expect(crop!.x, 'Crop out the existing asset’s surrounding scene, not just scale its entire canvas').toBeGreaterThan(0);
    expect(crop!.y).toBeGreaterThanOrEqual(0);
    expect(crop!.width).toBeGreaterThan(0);
    expect(crop!.height).toBeGreaterThan(0);
    expect(crop!.width).toBeLessThan(crop!.imageWidth);
    expect(crop!.height).toBeLessThan(crop!.imageHeight);
    expect(crop!.x + crop!.width).toBeLessThanOrEqual(crop!.imageWidth);
    expect(crop!.y + crop!.height).toBeLessThanOrEqual(crop!.imageHeight);
    expect(crop!.renderedWidth).toBeGreaterThan(0);
    expect(crop!.renderedHeight).toBeGreaterThan(0);
    expect(crop!.overflow, 'The SVG viewport must clip the discarded scenery').toMatch(/^(?:hidden|clip)$/);
    const response = await request.get(resolved.href);
    expect(response.ok(), 'The referenced bundled sleigh artwork must exist').toBe(true);
    expect(response.headers()['content-type']).toContain('image/svg+xml');
  }

  await expectExistingSvgImage('hero-sleigh-flight');
  await finishArrival(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expectStaticHero(page);
  await expectDecorative(page.getByTestId('hero-sleigh-static'));
  await expectExistingSvgImage('hero-sleigh-static');
  await expect(hero.locator('[aria-pressed]')).toHaveCount(0);
});
