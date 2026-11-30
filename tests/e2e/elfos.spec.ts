import { expect, test, type Locator, type Page } from '@playwright/test';

const BATCH_NAME = 'Aurora Music Box';
const DESTINATION = 'Oslo, Norway';
const GREETING = 'Good morning, Juniper';
const MENU_NAME = /^(?:(?:open|toggle) (?:navigation(?: menu)?|menu|sidebar)|menu|navigation)$/i;
const EMPTY_BATCHES = 'No batches found.';

type Section = 'Overview' | 'Toy workshop' | 'Wish map' | 'Elf team' | 'Settings';
type BatchAction = 'Start crafting' | 'Send to quality' | 'Mark ready' | 'View batch';

const SECTION_HEADINGS: Record<Section, string> = {
  Overview: GREETING,
  'Toy workshop': 'Small hands. Big magic.',
  'Wish map': 'Every wish has a destination.',
  'Elf team': 'Good things happen together.',
  Settings: 'Make yourself at ho-ho-home.',
};

function navigationItem(page: Page, name: Section): Locator {
  return page
    .getByRole('link', { name, exact: true })
    .or(page.getByRole('button', { name, exact: true }))
    .first();
}

async function openSection(page: Page, name: Section): Promise<void> {
  await expect(page.getByRole('main')).toBeVisible();
  const item = navigationItem(page, name);

  if (!(await item.isVisible())) {
    const menu = page.getByRole('button', { name: MENU_NAME }).first();
    await expect(menu).toBeVisible();
    await menu.click();
  }

  await expect(item).toBeVisible();
  await item.click();

  await expect(
    page.getByRole('main').getByRole('heading', { name: SECTION_HEADINGS[name], level: 1, exact: true }),
  ).toBeVisible();

  if (name === 'Toy workshop') {
    await expect(page.getByRole('button', { name: 'Create batch', exact: true })).toBeVisible();
  }
}

function batchCard(page: Page): Locator {
  // Workshop toy names are spans; each article is named "toy name, stage".
  return page.getByRole('article', { name: new RegExp(`^${BATCH_NAME}, `) });
}

function batchAction(page: Page, action: BatchAction): Locator {
  return batchCard(page).getByRole('button', { name: new RegExp(`^${action}: `) });
}

function feedback(page: Page): Locator {
  return page.getByRole('status');
}

async function firstAvailableOption(control: Locator, excluded: readonly string[] = []): Promise<string | null> {
  // Read native options through locators instead of evaluating an option-node
  // array in the page; that main-world inspection crashes the bundled Firefox.
  for (const option of await control.getByRole('option', { includeHidden: true }).all()) {
    const value = (await option.getAttribute('value')) ?? (await option.textContent())?.trim();
    if (value && !excluded.includes(value) && (await option.isEnabled())) return value;
  }
  return null;
}

async function selectDefaultOption(control: Locator): Promise<string> {
  await expect(control).toBeVisible();
  const selected = await control.inputValue();
  if (selected) return selected;

  const value = await firstAvailableOption(control);

  expect(value, 'A required select needs at least one available option').not.toBeNull();
  await control.selectOption(value!);
  return value!;
}

async function openBatchForm(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Create batch', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'A new little wonder', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillBatchForm(dialog: Locator, quantity = '75'): Promise<string> {
  // Required labels contain aria-hidden "*" markers. Role/name selectors use
  // the computed accessible name instead of getByLabel's raw label text.
  await dialog.getByRole('textbox', { name: 'Toy name', exact: true }).fill(BATCH_NAME);
  const category = await selectDefaultOption(dialog.getByLabel('Toy category', { exact: true }));
  await dialog.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill(quantity);
  await dialog.getByRole('textbox', { name: 'Destination', exact: true }).fill(DESTINATION);
  await selectDefaultOption(dialog.getByLabel('Assigned elf', { exact: true }));
  await selectDefaultOption(dialog.getByLabel('Priority', { exact: true }));
  return category;
}

async function submitBatch(page: Page, dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: 'Create batch', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    feedback(page)
      .filter({ hasText: /Aurora Music Box|batch.*(?:created|added)|(?:created|added).*batch/i })
      .first(),
  ).toBeVisible();
  await expect(batchCard(page)).toBeVisible();
  await expect(batchCard(page).getByText(BATCH_NAME, { exact: true })).toBeVisible();
}

async function createBatch(page: Page): Promise<string> {
  await openSection(page, 'Toy workshop');
  const dialog = await openBatchForm(page);
  const category = await fillBatchForm(dialog);
  await submitBatch(page, dialog);
  return category;
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
        ),
      { message: 'The page must fit the viewport without horizontal scrolling' },
    )
    .toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  // Clear once, not in an init script: later reloads must retain app changes.
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: GREETING, level: 1, exact: true })).toBeVisible();
});

test('shows the initial dashboard and its task checklist', async ({ page }) => {
  await expect(page.getByRole('main').getByRole('checkbox').first()).toBeVisible();
  await openSection(page, 'Overview');
  await expectNoHorizontalOverflow(page);
});

test('navigates to every main section and back to Overview', async ({ page }) => {
  for (const section of ['Toy workshop', 'Wish map', 'Elf team', 'Settings'] as const) {
    await openSection(page, section);
  }
  await openSection(page, 'Overview');
});

test('filters the elf team, sends a cheer, and recovers from an empty search', async ({ page }) => {
  await openSection(page, 'Elf team');
  const main = page.getByRole('main');
  const departments = main.getByRole('group', { name: 'Filter elves by department', exact: true });
  await departments.getByRole('button', { name: 'Quality', exact: true }).click();
  await expect(departments.getByRole('button', { name: 'Quality', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const cards = main.getByRole('article');
  await expect(cards.first()).toBeVisible();
  const memberName = (await cards.first().getByRole('heading', { level: 2 }).innerText()).trim();
  const member = main.getByRole('article', { name: memberName, exact: true });
  const search = main.getByLabel('Search elves', { exact: true });
  await search.fill(memberName);
  await expect(cards).toHaveCount(1);
  await expect(member).toContainText('Quality');
  await member.getByRole('button', { name: `Send cheer to ${memberName}`, exact: true }).click();
  await expect(feedback(page).filter({ hasText: `A little cheer sent to ${memberName}.` }).first()).toBeVisible();
  await expect(member.getByRole('button', { name: `Cheer sent to ${memberName}`, exact: true })).toBeDisabled();

  await search.fill('this-elf-does-not-exist-elfos');
  await expect(cards).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'No elves found. No magic lost.', exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Show all elves', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(departments.getByRole('button', { name: 'All elves', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(member).toBeVisible();
  await expect(member.getByRole('button', { name: `Cheer sent to ${memberName}`, exact: true })).toBeDisabled();
});

test('persists a workspace preference after reload', async ({ page }) => {
  await openSection(page, 'Settings');
  const preference = page.getByRole('switch', { name: 'Sound effects', exact: true });
  const initial = await preference.getAttribute('aria-checked');
  expect(initial).toMatch(/^(?:true|false)$/);
  const toggled = initial === 'true' ? 'false' : 'true';

  await preference.click();
  await expect(preference).toHaveAttribute('aria-checked', toggled);
  await page.reload();
  await openSection(page, 'Settings');
  await expect(preference).toHaveAttribute('aria-checked', toggled);
});

test('persists a dashboard task toggle after reload', async ({ page }) => {
  const firstTask = page.getByRole('main').getByRole('checkbox').first();
  await expect(firstTask).toBeVisible();
  const taskName = await firstTask.getAttribute('aria-label');
  expect(taskName, 'Dashboard tasks expose their title as an accessible name').toBeTruthy();
  const task = page.getByRole('main').getByRole('checkbox', { name: taskName!, exact: true });
  const wasChecked = await task.isChecked();

  await task.setChecked(!wasChecked);
  await expect(task).toBeChecked({ checked: !wasChecked });
  await page.reload();
  await openSection(page, 'Overview');
  await expect(task).toBeChecked({ checked: !wasChecked });

  // Verify that the persisted checkbox still supports toggling back.
  await task.setChecked(wasChecked);
  await page.reload();
  await openSection(page, 'Overview');
  await expect(task).toBeChecked({ checked: wasChecked });
});

test('creates a batch from a filtered workshop and persists its details', async ({ page }) => {
  await openSection(page, 'Toy workshop');
  const search = page.getByLabel('Search toy batches', { exact: true });
  const categoryFilter = page.getByLabel('Toy category', { exact: true });
  await search.fill('this-batch-does-not-exist-elfos');
  await categoryFilter.selectOption('tech');
  await expect(page.getByRole('heading', { name: EMPTY_BATCHES, exact: true })).toBeVisible();

  const dialog = await openBatchForm(page);
  await fillBatchForm(dialog);
  await submitBatch(page, dialog);
  // App remounts Workshop on creation, so the new batch cannot stay filtered out.
  await expect(search).toHaveValue('');
  await expect(categoryFilter).toHaveValue('all');
  await expect(batchCard(page).getByText(DESTINATION, { exact: true })).toBeVisible();
  await expect(batchCard(page).getByText(/\b75\b/).first()).toBeVisible();
  await expect(batchCard(page)).toHaveAccessibleName(`${BATCH_NAME}, Queued`);

  await page.reload();
  await openSection(page, 'Toy workshop');
  await expect(batchCard(page)).toBeVisible();
  await expect(batchCard(page).getByText(DESTINATION, { exact: true })).toBeVisible();
  await expect(batchAction(page, 'Start crafting')).toBeVisible();
});

test('rejects zero quantity and allows correcting the form', async ({ page }) => {
  await openSection(page, 'Toy workshop');
  const dialog = await openBatchForm(page);
  await fillBatchForm(dialog, '0');
  const quantity = dialog.getByRole('spinbutton', { name: 'Quantity', exact: true });

  await dialog.getByRole('button', { name: 'Create batch', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(batchCard(page)).toHaveCount(0);
  await expect
    .poll(
      async () => {
        const invalid = await quantity.evaluate(
          (element) =>
            (element instanceof HTMLInputElement && !element.validity.valid) ||
            element.getAttribute('aria-invalid') === 'true',
        );
        const error = dialog
          .getByRole('alert')
          .filter({ hasText: /quantity|positive|at least (?:one|1)|greater than (?:zero|0)/i })
          .first();
        return invalid || (await error.isVisible());
      },
      { message: 'Zero quantity must expose native invalidity, aria-invalid, or an accessible error' },
    )
    .toBe(true);

  await quantity.fill('75');
  await submitBatch(page, dialog);
  await expect(batchCard(page)).toHaveCount(1);
});

test('advances a batch through crafting, quality, and ready with reload persistence', async ({ page }) => {
  await createBatch(page);

  for (const [action, nextAction, stage] of [
    ['Start crafting', 'Send to quality', 'In production'],
    ['Send to quality', 'Mark ready', 'Quality check'],
    ['Mark ready', 'View batch', 'Ready to go'],
  ] as const) {
    await batchAction(page, action).click();
    await expect(batchCard(page)).toHaveAccessibleName(`${BATCH_NAME}, ${stage}`);
    await expect(batchAction(page, nextAction)).toBeVisible();
    await page.reload();
    await openSection(page, 'Toy workshop');
    await expect(batchCard(page)).toHaveAccessibleName(`${BATCH_NAME}, ${stage}`);
    await expect(batchAction(page, nextAction)).toBeVisible();
  }

  await expect(batchCard(page)).toHaveAccessibleName(`${BATCH_NAME}, Ready to go`);
  await batchAction(page, 'View batch').click();
  const details = page.getByRole('dialog');
  await expect(details).toBeVisible();
  await expect(details.getByText(BATCH_NAME, { exact: true }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
});

test('searches and filters batches, including an empty result and recovery', async ({ page }) => {
  const category = await createBatch(page);
  const search = page.getByLabel('Search toy batches', { exact: true });
  const filter = page.getByLabel('Toy category', { exact: true });
  const emptyState = page.getByRole('main').getByRole('heading', { name: EMPTY_BATCHES, exact: true });

  await search.fill(BATCH_NAME);
  await expect(batchCard(page)).toBeVisible();
  await search.fill('this-batch-does-not-exist-elfos');
  await expect(batchCard(page)).toHaveCount(0);
  await expect(emptyState).toBeVisible();

  await search.fill(BATCH_NAME);
  await filter.selectOption(category);
  await expect(batchCard(page)).toBeVisible();

  const otherCategory = await firstAvailableOption(filter, [category, 'all']);

  expect(otherCategory, 'The workshop needs at least two categories to exercise filtering').not.toBeNull();
  await filter.selectOption(otherCategory!);
  await expect(batchCard(page)).toHaveCount(0);
  await expect(emptyState).toBeVisible();

  await page.getByRole('button', { name: 'Reset workshop filters', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(filter).toHaveValue('all');
  await expect(batchCard(page)).toBeVisible();
  await expect(emptyState).toBeHidden();
});

test('switches between accessible list and board views without losing the batch', async ({ page }) => {
  await createBatch(page);
  const listButton = page.getByRole('button', { name: 'List view', exact: true });
  const boardButton = page.getByRole('button', { name: 'Board view', exact: true });

  await listButton.click();
  await expect(listButton).toHaveAttribute('aria-pressed', 'true');
  await expect(boardButton).toHaveAttribute('aria-pressed', 'false');
  const table = page.getByRole('table', { name: 'Toy batches in the current workshop view', exact: true });
  const row = table.getByRole('row').filter({ has: page.getByText(BATCH_NAME, { exact: true }) });
  await expect(table).toBeVisible();
  await expect(row).toHaveCount(1);
  await expect(row.getByText(BATCH_NAME, { exact: true })).toBeVisible();
  await expect(row.getByText(DESTINATION, { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: /^Start crafting: / })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Toy batch board', exact: true })).toBeHidden();

  await boardButton.click();
  await expect(boardButton).toHaveAttribute('aria-pressed', 'true');
  await expect(listButton).toHaveAttribute('aria-pressed', 'false');
  await expect(table).toBeHidden();
  await expect(page.getByRole('region', { name: 'Toy batch board', exact: true })).toBeVisible();
  await expect(batchAction(page, 'Start crafting')).toBeVisible();
});

test('finds a created batch in global search and closes the palette with Escape', async ({ page }) => {
  await createBatch(page);
  await page.getByRole('button', { name: 'Search ElfOS', exact: true }).click();
  const palette = page.getByRole('dialog');
  await expect(palette).toBeVisible();
  await palette.getByLabel('Search everything', { exact: true }).fill(BATCH_NAME);
  await expect(palette.getByText(BATCH_NAME, { exact: true }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
});

test('closes creation and notification panels with Escape', async ({ page }) => {
  await openSection(page, 'Toy workshop');
  const creation = await openBatchForm(page);
  await page.keyboard.press('Escape');
  await expect(creation).toBeHidden();
  await expect(batchCard(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  const notifications = page.getByRole('dialog', { name: 'Notifications', exact: true });
  await expect(notifications).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notifications).toBeHidden();
});

test('plans the route from the dashboard and optimizes the simulated sleigh journey', async ({ page }) => {
  await page.getByRole('button', { name: 'Plan the route', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: SECTION_HEADINGS['Wish map'], level: 1, exact: true }),
  ).toBeVisible();

  const flightPlan = page.getByRole('region', { name: 'The Christmas Eve flight plan', exact: true });
  const itinerary = page.getByRole('complementary', { name: 'Santa’s little itinerary', exact: true });
  await expect(flightPlan.getByText('Ready for takeoff', { exact: true })).toBeVisible();
  await expect(flightPlan.getByText('28,640', { exact: true })).toBeVisible();
  await itinerary.getByRole('button', { name: 'Optimize sleigh route', exact: true }).click();

  await expect(
    feedback(page).filter({ hasText: 'Simulated route optimized — 4,120 stardust miles saved!' }).first(),
  ).toBeVisible();
  await expect(flightPlan.getByText('Route optimized', { exact: true })).toBeVisible();
  await expect(flightPlan.getByText('24,520', { exact: true })).toBeVisible();
  await expect(itinerary).toContainText('4,120');
  await expect(itinerary.getByText('stardust miles saved', { exact: true })).toBeVisible();
  await expect(itinerary.getByRole('button', { name: 'Route optimized', exact: true })).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('supports mobile navigation and keeps every main page within the viewport', async ({ page, isMobile }) => {
  if (isMobile) {
    await expect(page.getByRole('button', { name: MENU_NAME }).first()).toBeVisible();
  }

  await expectNoHorizontalOverflow(page);
  for (const section of ['Toy workshop', 'Wish map', 'Elf team', 'Settings', 'Overview'] as const) {
    await openSection(page, section);
    await expectNoHorizontalOverflow(page);
  }
});
